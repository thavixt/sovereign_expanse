// Random events, once a day after the economy: with EVENT_CHANCE, an empire gets one of the
// events that can happen to it right now (weighted by EVENT_WEIGHTS). Every effect is
// immediate, so events keep no state of their own. Off when the game was started without
// them (GameOptions.randomEvents).
import {
  ALLOY_CACHE,
  BREAKTHROUGH_SHARE,
  DERELICT_SHIPS,
  EMBEZZLEMENT_CAP,
  EMBEZZLEMENT_MIN_CREDITS,
  EMBEZZLEMENT_SHARE,
  EPIDEMIC_LOSS,
  EPIDEMIC_MIN_POPULATION,
  EVENT_CHANCE,
  EVENT_GRACE_DAYS,
  EVENT_WEIGHTS,
  SETTLERS,
  SOLAR_FLARE_DAMAGE,
  MUTINY_MIN_LANES,
  RUINS,
  REFUGEES,
  WINDFALL,
} from '../data/events'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { TECHS } from '../data/techs'
import { dailyIncome, housingOf } from '../economy/economy'
import { earn, paysInAlloys } from '../economy/money'
import { systemsInRange } from '../galaxy/graph'
import { maxHull } from '../economy/modifiers'
import { createOffer, offerOf } from './merchants'
import { PIRATE_START_DAY } from '../data/pirates'
import { raidSystems, spawnRaid } from './pirates'
import { addResearch, researchProgress } from '../economy/research'
import { Rng } from '../rng'
import { addFleet, coloniesOf, isDocked, logEvent, newShips, withFleet, withPlanet } from '../state'
import { RANDOM_EVENTS, type EmpireId, type Fleet, type GameState, type Planet, type RandomEvent, type SystemId } from '../types'

interface EventRule {
  /** For an event about one colony: the colonies it could strike (none: it can't happen). */
  colonies?: (state: GameState, empireId: EmpireId) => Planet[]
  /** Whether it can happen at all (for events not about a colony). */
  possible?: (state: GameState, empireId: EmpireId) => boolean
  apply: (state: GameState, empireId: EmpireId, rng: Rng, planet: Planet | null) => GameState
}

const withEmpire = (state: GameState, empireId: EmpireId, change: Partial<GameState['empires'][EmpireId]>): GameState => ({
  ...state,
  empires: { ...state.empires, [empireId]: { ...state.empires[empireId], ...change } },
})

const log = (state: GameState, empireId: EmpireId, event: RandomEvent, params: Record<string, string | number>, planet: Planet | null) =>
  logEvent(state, empireId, { key: `log.event.${event}`, params }, planet?.systemId)

const RULES: Record<RandomEvent, EventRule> = {
  oreDiscovery: {
    colonies: (s, e) => coloniesOf(s, e).filter((p) => p.surface.some((t) => t.terrain === 'plain')),
    apply: (s, e, rng, planet) => {
      const plains = planet!.surface.flatMap((t, i) => (t.terrain === 'plain' ? [i] : []))
      const tile = rng.pick(plains)
      const surface = planet!.surface.map((t, i) => (i === tile ? { ...t, terrain: 'ore' as const } : t))
      return log(withPlanet(s, { ...planet!, surface }), e, 'oreDiscovery', { planet: planet!.id }, planet)
    },
  },
  tradeWindfall: {
    apply: (s, e) => {
      const amount = daysOf(dailyIncome(s, e).credits, WINDFALL)
      return log(earn(s, e, amount), e, 'tradeWindfall', { amount }, null)
    },
  },
  alloyCache: {
    apply: (s, e) => {
      const amount = daysOf(dailyIncome(s, e).alloys, ALLOY_CACHE)
      return log(withEmpire(s, e, { alloys: s.empires[e].alloys + amount }), e, 'alloyCache', { amount }, null)
    },
  },
  breakthrough: {
    possible: (s, e) => s.empires[e].researching !== null,
    apply: (s, e) => {
      const tech = s.empires[e].researching!
      const points = Math.ceil(TECHS[tech].cost * BREAKTHROUGH_SHARE)
      // Logged first: finishing the tech logs its own entry after this one.
      return addResearch(log(s, e, 'breakthrough', { tech }, null), e, Math.min(points, TECHS[tech].cost - researchProgress(s.empires[e], tech)))
    },
  },
  settlers: {
    colonies: (s, e) => coloniesOf(s, e).filter((p) => p.colony!.population + share(housingOf(p, s.empires[e]), SETTLERS) <= housingOf(p, s.empires[e])),
    apply: (s, e, _rng, planet) => {
      const colony = { ...planet!.colony!, population: planet!.colony!.population + share(housingOf(planet!, s.empires[e]), SETTLERS) }
      return log(withPlanet(s, { ...planet!, colony }), e, 'settlers', { planet: planet!.id }, planet)
    },
  },
  derelictShip: {
    colonies: (s, e) => coloniesOf(s, e),
    apply: (s, e, _rng, planet) => {
      // The best warship it can build: a find worth having at any stage.
      const empire = s.empires[e]
      const ship = DERELICT_SHIPS.filter((t) => SHIPS[t].requires === null || empire.techs.includes(SHIPS[t].requires)).at(-1)!
      const [ships, s1] = newShips(s, [ship], e)
      const [fleetId, s2] = addFleet(s1, e, planet!.systemId, ships)
      return log(s2, e, 'derelictShip', { ship, planet: planet!.id, fleet: fleetId }, planet)
    },
  },
  epidemic: {
    colonies: (s, e) => coloniesOf(s, e).filter((p) => p.colony!.population >= EPIDEMIC_MIN_POPULATION),
    apply: (s, e, _rng, planet) => {
      const colony = { ...planet!.colony!, population: planet!.colony!.population * (1 - EPIDEMIC_LOSS) }
      return log(withPlanet(s, { ...planet!, colony }), e, 'epidemic', { planet: planet!.id }, planet)
    },
  },
  meteorStrike: {
    // Shipyards are spared, so no ship queue is ever left without one.
    colonies: (s, e) => coloniesOf(s, e).filter((p) => p.surface.some((t) => t.building && t.building !== 'shipyard')),
    apply: (s, e, rng, planet) => {
      const hit = rng.pick(planet!.surface.flatMap((t, i) => (t.building && t.building !== 'shipyard' ? [i] : [])))
      const building = planet!.surface[hit].building!
      const surface = planet!.surface.map((t, i) => (i === hit ? { ...t, building: null, builtAt: 0 } : t))
      return log(withPlanet(s, { ...planet!, surface }), e, 'meteorStrike', { planet: planet!.id, building }, planet)
    },
  },
  ancientRuins: {
    colonies: (s, e) => coloniesOf(s, e).filter((p) => p.surface.some((t) => t.terrain === 'rough')),
    apply: (s, e, rng, planet) => {
      const rough = planet!.surface.flatMap((t, i) => (t.terrain === 'rough' ? [i] : []))
      const tile = rng.pick(rough)
      const surface = planet!.surface.map((t, i) => (i === tile ? { ...t, terrain: 'plain' as const } : t))
      const amount = daysOf(dailyIncome(s, e).credits, RUINS)
      const s1 = earn(withPlanet(s, { ...planet!, surface }), e, amount)
      return log(s1, e, 'ancientRuins', { planet: planet!.id, amount }, planet)
    },
  },
  refugees: {
    // Unlike settlers they come whether or not there is room: past the cap, the colony is
    // crowded (morale) and shrinks back by itself.
    colonies: (s, e) => coloniesOf(s, e),
    apply: (s, e, _rng, planet) => {
      const count = share(housingOf(planet!, s.empires[e]), REFUGEES)
      const colony = { ...planet!.colony!, population: planet!.colony!.population + count }
      return log(withPlanet(s, { ...planet!, colony }), e, 'refugees', { planet: planet!.id, count }, planet)
    },
  },
  pirateRaid: {
    possible: (s, e) => Math.floor(s.tick / TICKS_PER_DAY) >= PIRATE_START_DAY && raidSystems(s, e).length > 0,
    apply: (s, e, rng) => spawnRaid(s, e, rng),
  },
  merchant: {
    // One merchant at a time: none while one is waiting.
    colonies: (s, e) => (offerOf(s, e) ? [] : coloniesOf(s, e)),
    apply: (s, e, rng, planet) => {
      const [offer, s1] = createOffer(s, planet!, rng)
      return log(s1, e, 'merchant', { planet: planet!.id, offer: offer.id }, planet)
    },
  },
  solarFlare: {
    // A star flares where the empire has a fleet: every ship there is scorched, whoever owns it.
    possible: (s, e) => flareSystems(s, e).length > 0,
    apply: (s, e, rng) => {
      const system = rng.pick(flareSystems(s, e))
      let out = s
      for (const fleet of Object.values(s.fleets)) {
        if (fleet.systemId !== system || !isDocked(fleet)) continue
        const owner = s.empires[fleet.owner]
        const ships = fleet.ships.map((sh) => ({ ...sh, hull: Math.max(Math.min(1, sh.hull), sh.hull - SOLAR_FLARE_DAMAGE * maxHull(sh.type, owner)) }))
        out = withFleet(out, { ...fleet, ships })
      }
      return logEvent(out, e, { key: 'log.event.solarFlare', params: { system } }, system)
    },
  },
  mutiny: {
    // Far from home, a crew turns its ship and is gone.
    possible: (s, e) => mutinousFleets(s, e).length > 0,
    apply: (s, e, rng) => {
      const fleet = rng.pick(mutinousFleets(s, e))
      const ship = rng.pick(fleet.ships)
      const out = withFleet(s, { ...fleet, ships: fleet.ships.filter((sh) => sh.id !== ship.id) })
      const empire = out.empires[e]
      return log(withEmpire(out, e, { shipsLost: empire.shipsLost + 1 }), e, 'mutiny', { fleet: fleet.id, ship: ship.type }, null)
    },
  },
  embezzlement: {
    // (Nobody can get at frozen credits.)
    possible: (s, e) => !paysInAlloys(s.empires[e]) && s.empires[e].credits >= EMBEZZLEMENT_MIN_CREDITS,
    apply: (s, e) => {
      // A share of the treasury, but never more than some days of income.
      const cap = daysOf(dailyIncome(s, e).credits, EMBEZZLEMENT_CAP)
      const amount = Math.min(cap, Math.round(s.empires[e].credits * EMBEZZLEMENT_SHARE))
      return log(withEmpire(s, e, { credits: s.empires[e].credits - amount }), e, 'embezzlement', { amount }, null)
    },
  },
}

/** Some days of a daily amount, at least the minimum (rounded). */
const daysOf = (perDay: number, rule: { days: number; minimum: number }): number => Math.max(rule.minimum, Math.round(rule.days * perDay))

/** A share of a colony's population cap, at least the minimum (to one decimal, as population is shown). */
const share = (cap: number, rule: { shareOfCap: number; minimum: number }): number => Math.max(rule.minimum, Math.round(rule.shareOfCap * cap * 10) / 10)

/** Systems where the empire has a fleet stopped (where a solar flare can strike), in a stable order. */
const flareSystems = (s: GameState, e: EmpireId): SystemId[] =>
  [...new Set(Object.values(s.fleets).filter((f) => f.owner === e && isDocked(f)).map((f) => f.systemId))].sort()

/**
 * The empire's fleets of two or more ships at least MUTINY_MIN_LANES from all its colonies,
 * and not in a battle (one of them may lose a ship to mutiny).
 */
function mutinousFleets(s: GameState, e: EmpireId): Fleet[] {
  const home = systemsInRange(s, coloniesOf(s, e).map((p) => p.systemId), MUTINY_MIN_LANES - 1)
  const fighting = new Set([...s.laneBattles.flatMap((b) => b.lane.fleetIds), ...s.pendingInvasions.map((p) => p.fleetId)])
  return Object.values(s.fleets).filter(
    (f) =>
      f.owner === e &&
      f.ships.length >= 2 &&
      !home.has(f.systemId) &&
      !fighting.has(f.id) &&
      !(isDocked(f) && (s.battles[f.systemId] || s.pendingBattles.includes(f.systemId))),
  )
}

/** The events that can happen to the empire now, each with the colonies it could strike (null: not about a colony). */
export function possibleEvents(state: GameState, empireId: EmpireId): Map<RandomEvent, Planet[] | null> {
  const targets = new Map<RandomEvent, Planet[] | null>()
  for (const event of RANDOM_EVENTS) {
    const rule = RULES[event]
    if (rule.colonies) {
      const colonies = rule.colonies(state, empireId)
      if (colonies.length > 0) targets.set(event, colonies)
    } else if (!rule.possible || rule.possible(state, empireId)) {
      targets.set(event, null)
    }
  }
  return targets
}

/** Makes `event` happen to the empire (it must be possible: see possibleEvents). */
export function applyEvent(state: GameState, empireId: EmpireId, event: RandomEvent, rng: Rng): GameState {
  const colonies = possibleEvents(state, empireId).get(event)
  return RULES[event].apply(state, empireId, rng, colonies ? rng.pick(colonies) : null)
}

/** The day's random events for every empire still in the game. */
export function dailyEvents(state: GameState): GameState {
  if (state.options.randomEvents === false) return state
  if (Math.floor(state.tick / TICKS_PER_DAY) < EVENT_GRACE_DAYS) return state
  const rng = new Rng(state.rng)
  let s = state
  for (const empireId of state.empireOrder) {
    if (s.empires[empireId].eliminatedAt !== null || !rng.chance(EVENT_CHANCE)) continue
    const targets = possibleEvents(s, empireId)
    if (targets.size === 0) continue
    const weights = Object.fromEntries([...targets.keys()].map((e) => [e, EVENT_WEIGHTS[e]])) as Record<RandomEvent, number>
    s = applyEvent(s, empireId, rng.weighted(weights), rng)
  }
  return { ...s, rng: rng.state }
}
