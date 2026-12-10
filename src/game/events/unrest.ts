// Unrest and secession (part of random events, GameOptions.randomEvents). Every day, after
// the economy: a colony whose morale is below UNREST_MORALE gains a day of unrest, others
// lose UNREST_RECOVERY. After SECESSION_DAYS of unrest it may break away and join another
// empire: the one with an armed fleet in its system, or else the nearest. A homeworld never
// secedes, and an armed fleet of its owner in orbit holds it.
import { SECESSION_CHANCE, SECESSION_DAYS, UNREST_MORALE, UNREST_RECOVERY, UNREST_WARNING_DAYS } from '../data/unrest'
import { colonyReport } from '../economy/economy'
import { hopDistances } from '../galaxy/graph'
import { atWar } from '../diplomacy/relations'
import { Rng } from '../rng'
import { coloniesOf, fleetAttack, fleetsAt, logEvent, noteLostColony, rememberOrders, withPlanet } from '../state'
import type { EmpireId, GameState, Planet } from '../types'

/** The empire a seceding colony joins: one at war with its owner with an armed fleet in its system, else the nearest by lanes (null: none left). */
export function secessionTarget(state: GameState, planet: Planet): EmpireId | null {
  const owner = planet.colony!.owner
  const others = state.empireOrder.filter((id) => id !== owner && state.empires[id].eliminatedAt === null)
  const armed = new Set(fleetsAt(state, planet.systemId).filter((f) => fleetAttack(f) > 0 && atWar(state, f.owner, owner)).map((f) => f.owner))
  const besieger = others.find((id) => armed.has(id))
  if (besieger) return besieger
  const hops = hopDistances(state.systems, planet.systemId)
  let best: EmpireId | null = null
  let bestHops = Infinity
  for (const id of others) {
    const nearest = Math.min(...coloniesOf(state, id).map((p) => hops.get(p.systemId) ?? Infinity))
    if (nearest < bestHops) [best, bestHops] = [id, nearest]
  }
  return best
}

/** Whether a colony in long unrest can break away now (not a homeworld, no armed fleet of its owner in orbit). */
export function canSecede(state: GameState, planet: Planet): boolean {
  const owner = planet.colony!.owner
  if (state.empires[owner].homeSystemId === planet.systemId) return false
  return !fleetsAt(state, planet.systemId).some((f) => f.owner === owner && fleetAttack(f) > 0)
}

/** The colony joins `to`, peacefully: people and buildings stay, queues and orders are cleared. */
export function secede(state: GameState, planet: Planet, to: EmpireId): GameState {
  const from = planet.colony!.owner
  const colony = { ...planet.colony!, owner: to, construction: [], shipQueue: [], repeatShip: null, rallyPoint: null, defense: 0, unrest: 0, agitatedUntil: null }
  let s = withPlanet(noteLostColony(rememberOrders(state, planet), planet, to), { ...planet, colony })
  s = logEvent(s, from, { key: 'log.colonySeceded', params: { planet: planet.id, empire: to } }, planet.systemId)
  return logEvent(s, to, { key: 'log.colonyDefected', params: { planet: planet.id, empire: from } }, planet.systemId)
}

export function dailyUnrest(state: GameState): GameState {
  if (state.options.randomEvents === false) return state
  const rng = new Rng(state.rng)
  let s = state
  for (const id of Object.keys(state.planets) as (keyof GameState['planets'])[]) {
    const planet = s.planets[id]
    const colony = planet.colony
    if (!colony) continue
    const morale = colonyReport(s, planet).morale
    const unrest = morale < UNREST_MORALE ? colony.unrest + 1 : Math.max(0, colony.unrest - UNREST_RECOVERY)
    if (unrest >= SECESSION_DAYS && canSecede(s, planet) && rng.chance(SECESSION_CHANCE)) {
      const to = secessionTarget(s, planet)
      if (to) {
        s = secede(s, planet, to)
        continue
      }
    }
    if (unrest === colony.unrest) continue
    s = withPlanet(s, { ...planet, colony: { ...colony, unrest } })
    if (unrest === UNREST_WARNING_DAYS && colony.unrest < unrest) {
      s = logEvent(s, colony.owner, { key: 'log.colonyUnrest', params: { planet: id, days: SECESSION_DAYS } }, planet.systemId)
    }
  }
  return { ...s, rng: rng.state }
}
