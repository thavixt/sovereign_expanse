// Pirate raiders (part of random events). The `pirateRaid` event puts a pirate fleet in a
// free system near one of the victim's colonies. Every day `dailyPirates` sends each raid
// at the victim's weakest colony in range, plunders it while besieged, and has it slip
// away after PIRATE_STAY_DAYS. They fight by the ordinary rules (every empire is at war),
// and each pirate ship destroyed pays a bounty (see combat.ts → endBattle).
//
// The pirates are one pseudo-empire (PIRATE_ID) in `state.empires`, created with the first
// raid. It is never in `empireOrder`, so it has no economy, AI, sight or events, can't be
// eliminated and doesn't count as a rival. It never owns colonies.
import {
  PIRATE_COLOR,
  PIRATE_ID,
  PIRATE_POINTS,
  PIRATE_RANGE,
  PIRATE_SHIPS,
  PIRATE_SPAWN_LANES,
  PIRATE_STAY_DAYS,
  PLUNDER_PER_POP,
} from '../data/pirates'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { fleetsStrength } from '../ai/strength'
import { hopDistances } from '../galaxy/graph'
import { routeTo } from '../fleets/movement'
import type { Rng } from '../rng'
import { addFleet, coloniesOf, isBesieged, isDocked, logEvent, newShips, withFleet, withoutFleet } from '../state'
import type { Empire, EmpireId, Fleet, FleetId, GameState, PirateOrders, PlanetId, ShipType, SystemId } from '../types'

const dayOfTick = (tick: number) => Math.floor(tick / TICKS_PER_DAY)

/** Free systems (no colony, no fleet) PIRATE_SPAWN_LANES from the nearest of the empire's colonies, in a stable order. */
export function raidSystems(state: GameState, empireId: EmpireId): SystemId[] {
  const nearest = new Map<SystemId, number>()
  for (const colony of coloniesOf(state, empireId)) {
    for (const [id, hops] of hopDistances(state.systems, colony.systemId)) nearest.set(id, Math.min(hops, nearest.get(id) ?? Infinity))
  }
  const occupied = new Set(Object.values(state.fleets).map((f) => f.systemId))
  return [...nearest]
    .filter(([id, hops]) => hops >= PIRATE_SPAWN_LANES.min && hops <= PIRATE_SPAWN_LANES.max && !occupied.has(id))
    .filter(([id]) => !state.systems[id].planetIds.some((p) => state.planets[p].colony))
    .map(([id]) => id)
    .sort()
}

/** A raid's strength in points against this victim now (see PIRATE_POINTS). */
export function raidPoints(state: GameState, victim: EmpireId): number {
  const day = dayOfTick(state.tick)
  const frigate = Math.sqrt(SHIPS.frigate.attack * SHIPS.frigate.hull)
  const navy = fleetsStrength(state, Object.values(state.fleets).filter((f) => f.owner === victim)) / frigate
  return Math.min(PIRATE_POINTS.max, Math.max(PIRATE_POINTS.base + day / PIRATE_POINTS.daysPerPoint, PIRATE_POINTS.victimShare * navy))
}

/** A raid's ships: `points` spent at random (bigger ships likelier) on the ships pirates have by this day. */
export function raidShips(points: number, day: number, rng: Rng): ShipType[] {
  const ships: ShipType[] = []
  let left = points
  for (;;) {
    const options = PIRATE_SHIPS.filter((s) => s.fromDay <= day && s.points <= left)
    if (options.length === 0) return ships
    // Bigger ships are likelier (weighted by their points), so big raids are fewer, heavier ships.
    const type = rng.weighted(Object.fromEntries(options.map((o) => [o.type, o.points])) as Record<ShipType, number>)
    ships.push(type)
    left -= options.find((o) => o.type === type)!.points
  }
}

/** The pirates' pseudo-empire (created the first time). */
function withPirates(state: GameState, systemId: SystemId): GameState {
  if (state.empires[PIRATE_ID]) return state
  const pirates: Empire = {
    id: PIRATE_ID,
    name: '',
    title: null,
    color: PIRATE_COLOR,
    isPlayer: false,
    pirate: true,
    temperament: 'aggressive',
    homeSystemId: systemId,
    credits: 0,
    alloys: 0,
    techs: [],
    researching: null,
    researchProgress: {},
    researchQueue: [],
    bankrupt: false,
    shipsBuilt: 0,
    shipsLost: 0,
    superweaponsBuilt: {},
    atomicBombs: 0,
    eliminatedAt: null,
    knowledge: {},
    networks: {},
    counterIntel: 'none',
    alertUntil: null,
    machines: [],
    megaprojectFocus: true,
  }
  return { ...state, empires: { ...state.empires, [PIRATE_ID]: pirates } }
}

/** The `pirateRaid` event (it must be possible: see raidSystems): a pirate fleet appears near the victim. */
export function spawnRaid(state: GameState, victim: EmpireId, rng: Rng): GameState {
  const systemId = rng.pick(raidSystems(state, victim))
  let s = withPirates(state, systemId)
  const [ships, s1] = newShips(s, raidShips(raidPoints(s, victim), dayOfTick(s.tick), rng), PIRATE_ID)
  const [fleetId, s2] = addFleet(s1, PIRATE_ID, systemId, ships)
  const orders: PirateOrders = { victim, target: null, leavesAt: s2.tick + PIRATE_STAY_DAYS * TICKS_PER_DAY, plundered: false }
  s = { ...s2, pirates: { ...s2.pirates, [fleetId]: orders } }
  // A sighting report: the victim hears of it even without sight of the system.
  return logEvent(s, victim, { key: 'log.event.pirateRaid', params: { system: systemId, ships: ships.length } }, systemId)
}

/** The victim's colony with the lowest defense within PIRATE_RANGE lanes of the fleet (nearer first on a tie), or null. */
function chooseTarget(state: GameState, fleet: Fleet, victim: EmpireId): PlanetId | null {
  const hops = hopDistances(state.systems, fleet.systemId)
  const inRange = coloniesOf(state, victim).filter((p) => (hops.get(p.systemId) ?? Infinity) <= PIRATE_RANGE)
  inRange.sort((a, b) => a.colony!.defense - b.colony!.defense || hops.get(a.systemId)! - hops.get(b.systemId)! || a.id.localeCompare(b.id))
  return inRange[0]?.id ?? null
}

/** The fleet is fighting (a battle in its system, or on its lane): it neither moves nor leaves. */
const fighting = (state: GameState, fleet: Fleet): boolean =>
  (isDocked(fleet) && (Boolean(state.battles[fleet.systemId]) || state.pendingBattles.includes(fleet.systemId))) ||
  state.laneBattles.some((b) => b.lane.fleetIds.includes(fleet.id))

function withOrders(state: GameState, fleetId: FleetId, orders: PirateOrders | null): GameState {
  const pirates = { ...state.pirates }
  if (orders) pirates[fleetId] = orders
  else delete pirates[fleetId]
  return { ...state, pirates }
}

/** Every pirate fleet's day: leave when its time is up, else sail at its target, and plunder it while besieged. */
export function dailyPirates(state: GameState): GameState {
  let s = state
  for (const [id, orders] of Object.entries(state.pirates) as [FleetId, PirateOrders][]) {
    const fleet = s.fleets[id]
    if (!fleet) {
      s = withOrders(s, id, null) // destroyed
      continue
    }
    if (fighting(s, fleet)) continue
    if (s.tick >= orders.leavesAt) {
      const seen = s.empires[orders.victim]?.knowledge[fleet.systemId] === 'visible'
      s = withOrders(withoutFleet(s, id), id, null)
      if (seen) s = logEvent(s, orders.victim, { key: 'log.piratesLeft', params: { system: fleet.systemId } }, fleet.systemId)
      continue
    }
    if (!isDocked(fleet)) continue
    const current = orders.target && s.planets[orders.target].colony?.owner === orders.victim ? orders.target : null
    const target = current ?? chooseTarget(s, fleet, orders.victim)
    if (!target) {
      s = withOrders(s, id, { ...orders, target: null, leavesAt: s.tick }) // nothing left to raid: gone tomorrow
      continue
    }
    let next = { ...orders, target }
    const planet = s.planets[target]
    if (fleet.systemId !== planet.systemId) {
      const route = routeTo(s, fleet, planet.systemId)
      if (route) s = withFleet(s, { ...fleet, ...route })
    } else if (isBesieged(s, planet)) {
      const owner = s.empires[orders.victim]
      const loot = Math.min(Math.max(0, owner.credits), PLUNDER_PER_POP * planet.colony!.population)
      s = { ...s, empires: { ...s.empires, [owner.id]: { ...owner, credits: owner.credits - loot } } }
      if (!orders.plundered) s = logEvent(s, owner.id, { key: 'log.piratesPlunder', params: { planet: target } }, planet.systemId)
      next = { ...next, plundered: true }
    }
    s = withOrders(s, id, next)
  }
  return s
}
