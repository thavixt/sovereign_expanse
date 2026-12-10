// Spy missions: a network strong enough steals research, sabotages or incites unrest. Each
// uses up strength and credits whether or not it works, may be caught, and puts its victim on
// alert, so that nobody strikes it again for a while.
import { AGITATION_DAYS, ALERT_DAYS, COUNTER_INTEL, MISSION_CAUGHT, MISSION_SUCCESS, MISSIONS, STEAL_SHARE, type SpyMission } from '../data/espionage'
import { MEGAPROJECTS, SABOTAGE_SHARE } from '../data/megaprojects'
import { SHIPS } from '../data/ships'
import { TECHS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { diplomaticTarget } from '../diplomacy/diplomacy'
import { cantPay, charge, creditPrice } from '../economy/money'
import { dailyIncome } from '../economy/economy'
import { researchBlocker, researchProgress } from '../economy/research'
import { siteAt } from '../megaprojects/sites'
import { Rng } from '../rng'
import { logEvent, withPlanet } from '../state'
import type { Empire, EmpireId, GameMessage, GameState, Planet, PlanetId, TechId } from '../types'
import { caughtSpying, withEmpire } from './espionage'

const err = (key: string, params?: GameMessage['params']): GameMessage => ({ key: `error.${key}`, ...(params ? { params } : {}) })

/** Credits a mission costs the empire (see creditPrice): days of its own income, with a minimum. */
export function missionCost(state: GameState, empireId: EmpireId, mission: SpyMission): number {
  const { incomeDays, minCredits } = MISSIONS[mission]
  return Math.max(minCredits, Math.round(incomeDays * dailyIncome(state, empireId).credits))
}

/** The chance that a mission works, and that its agents are caught: given how it went, and over both outcomes (`caught`). */
export function missionOdds(state: GameState, empireId: EmpireId, target: EmpireId, mission: SpyMission) {
  const strength = state.empires[empireId].networks[target]?.strength ?? 0
  const { defense } = COUNTER_INTEL[state.empires[target].counterIntel]
  const raw = MISSION_SUCCESS.base + MISSION_SUCCESS.perStrength * (strength - MISSIONS[mission].needs) - defense
  const success = Math.max(MISSION_SUCCESS.min, Math.min(MISSION_SUCCESS.max, raw))
  const caughtIfDone = MISSION_CAUGHT.base + defense
  const caughtIfFailed = caughtIfDone + MISSION_CAUGHT.failed
  return { success, caughtIfDone, caughtIfFailed, caught: success * caughtIfDone + (1 - success) * caughtIfFailed }
}

/** Techs worth stealing: the target has them, and the empire could research them now and lacks points. No superweapons. */
export function stealableTechs(empire: Empire, target: Empire): TechId[] {
  return target.techs.filter(
    (tech) => TECHS[tech].branch !== 'superweapons' && researchBlocker(empire, tech) === null && researchProgress(empire, tech) < TECHS[tech].cost - 1,
  )
}

/** What agents could wreck on a colony: a building (by tile, never a Shipyard), the ship being built, or an unfinished megaproject. */
function sabotageTargets(state: GameState, planet: Planet): (number | 'ship' | 'project')[] {
  const targets: (number | 'ship' | 'project')[] = planet.surface.flatMap((t, i) => (t.building && t.building !== 'shipyard' ? [i] : []))
  const ship = planet.colony!.shipQueue[0]
  if (ship && ship.daysLeft < SHIPS[ship.ship].days) targets.push('ship')
  if (siteAt(state, planet.id)?.finishedAt === null) targets.push('project')
  return targets
}

/** Why the empire can't run this mission on the target at all now (whatever the colony), or null. */
export function missionBlocker(state: GameState, empireId: EmpireId, target: EmpireId, mission: SpyMission): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  const empire = state.empires[empireId]
  const { needs } = MISSIONS[mission]
  if ((empire.networks[target]?.strength ?? 0) < needs) return err('networkTooWeak', { strength: needs })
  const victim = state.empires[target]
  if (victim.alertUntil !== null && state.tick < victim.alertUntil) {
    return err('onAlert', { count: Math.ceil((victim.alertUntil - state.tick) / TICKS_PER_DAY) })
  }
  const unpaid = cantPay(empire, creditPrice(empire, missionCost(state, empireId, mission)))
  if (unpaid) return unpaid
  if (mission === 'stealResearch' && stealableTechs(empire, victim).length === 0) return err('nothingToSteal')
  return null
}

export function validateSpyMission(state: GameState, empireId: EmpireId, target: EmpireId, mission: SpyMission, planetId?: PlanetId): GameMessage | null {
  const problem = missionBlocker(state, empireId, target, mission)
  if (problem || mission === 'stealResearch') return problem
  const planet = planetId ? state.planets[planetId] : undefined
  if (!planet) return err('notFound')
  if (state.empires[empireId].knowledge[planet.systemId] !== 'visible') return err('colonyNotSeen')
  if (planet.colony?.owner !== target) return err('notTheirColony')
  if (mission === 'sabotage' && sabotageTargets(state, planet).length === 0) return err('nothingToSabotage')
  return null
}

/** Carries out a valid mission at once. */
export function spyMission(state: GameState, empireId: EmpireId, target: EmpireId, mission: SpyMission, planetId?: PlanetId): GameState {
  const rng = new Rng(state.rng)
  const odds = missionOdds(state, empireId, target, mission)
  const cost = missionCost(state, empireId, mission)
  const empire = state.empires[empireId]
  const network = empire.networks[target]!
  let s = withEmpire(charge(state, empireId, creditPrice(empire, cost)), empireId, {
    networks: { ...empire.networks, [target]: { ...network, strength: Math.max(0, network.strength - MISSIONS[mission].uses) } },
  })
  s = withEmpire(s, target, { alertUntil: s.tick + ALERT_DAYS * TICKS_PER_DAY })

  const planet = mission === 'stealResearch' ? null : s.planets[planetId!]
  // What happened, told to both sides (the victim isn't told by whom).
  const report = (outcome: string, params: Record<string, string | number> = {}) => {
    s = logEvent(s, empireId, { key: `log.mission.${outcome}`, params: { ...params, empire: target, cost } }, planet?.systemId)
    s = logEvent(s, target, { key: `log.agentsStruck.${outcome}`, params }, planet?.systemId)
  }

  const success = rng.chance(odds.success)
  if (!success) report('failed')
  else if (!planet) {
    const techs = stealableTechs(empire, state.empires[target])
    const tech = empire.researching && techs.includes(empire.researching) ? empire.researching : rng.pick(techs)
    // Never quite all of it, so the tech is still finished the usual way.
    const points = Math.min(TECHS[tech].cost - 1, researchProgress(empire, tech) + STEAL_SHARE * TECHS[tech].cost)
    s = withEmpire(s, empireId, { researchProgress: { ...empire.researchProgress, [tech]: points } })
    report('stealResearch', { tech })
  } else if (mission === 'sabotage') {
    const hit = rng.pick(sabotageTargets(s, planet))
    if (hit === 'ship') {
      const [head, ...rest] = planet.colony!.shipQueue
      s = withPlanet(s, { ...planet, colony: { ...planet.colony!, shipQueue: [{ ...head, daysLeft: SHIPS[head.ship].days }, ...rest] } })
      report('sabotageShip', { planet: planet.id, ship: head.ship })
    } else if (hit === 'project') {
      const site = siteAt(s, planet.id)!
      const progress = Math.max(0, site.progress - SABOTAGE_SHARE * MEGAPROJECTS[site.project].cost)
      s = { ...s, megaprojects: s.megaprojects.map((m) => (m === site ? { ...site, progress } : m)) }
      report('sabotageProject', { planet: planet.id, project: site.project })
    } else {
      const building = planet.surface[hit].building!
      s = withPlanet(s, { ...planet, surface: planet.surface.map((t, i) => (i === hit ? { ...t, building: null, builtAt: 0 } : t)) })
      report('sabotageBuilding', { planet: planet.id, building })
    }
  } else {
    s = withPlanet(s, { ...planet, colony: { ...planet.colony!, agitatedUntil: s.tick + AGITATION_DAYS * TICKS_PER_DAY } })
    report('inciteUnrest', { planet: planet.id })
  }
  if (rng.chance(success ? odds.caughtIfDone : odds.caughtIfFailed)) s = caughtSpying(s, empireId, target)
  return { ...s, rng: rng.state }
}
