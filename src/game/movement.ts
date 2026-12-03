// Fleet movement along hyperlanes. Speeds are in lanes per day, so every lane takes the
// same time whatever its drawn length; routes minimise the number of lanes.
import { shipSpeed } from './modifiers'
import { TICKS_PER_DAY } from './data/time'
import { fleetAttack, logEvent, withFleet } from './state'
import type { Empire, EmpireId, Fleet, FleetId, GameState, StarSystem, SystemId } from './types'

/** Lanes per day: the speed of the slowest ship, with its empire's techs. */
export const fleetSpeed = (fleet: Fleet, empire: Pick<Empire, 'techs'>): number => Math.min(...fleet.ships.map((s) => shipSpeed(s.type, empire)))

/**
 * Shortest route by lane count (A*; ties go to the shorter distance on the map).
 * Returns the systems after `from`, ending with `to`; [] if from === to; null if unreachable.
 */
export function findPath(systems: Readonly<Record<SystemId, StarSystem>>, from: SystemId, to: SystemId): SystemId[] | null {
  if (from === to) return []
  if (!systems[from] || !systems[to]) return null
  const goal = systems[to]
  const dist = (a: StarSystem, b: StarSystem) => Math.hypot(a.x - b.x, a.y - b.y)
  // No route can cover more than the longest lane per hop, so this never overestimates.
  let longestLane = 1
  for (const s of Object.values(systems)) for (const n of s.neighbours) longestLane = Math.max(longestLane, dist(s, systems[n]))
  const h = (id: SystemId) => dist(systems[id], goal) / longestLane
  // Cost: lanes, plus a tiny distance term to break ties deterministically.
  const laneCost = (a: SystemId, b: SystemId) => 1 + Math.hypot(systems[a].x - systems[b].x, systems[a].y - systems[b].y) / 1e6
  const g = new Map<SystemId, number>([[from, 0]])
  const cameFrom = new Map<SystemId, SystemId>()
  const open = new Set<SystemId>([from])
  while (open.size > 0) {
    let current: SystemId | null = null
    let best = Infinity
    for (const id of open) {
      const f = g.get(id)! + h(id)
      if (f < best) [current, best] = [id, f]
    }
    if (current === to) {
      const path: SystemId[] = []
      for (let at: SystemId = to; at !== from; at = cameFrom.get(at)!) path.unshift(at)
      return path
    }
    open.delete(current!)
    for (const next of systems[current!].neighbours) {
      const cost = g.get(current!)! + laneCost(current!, next)
      if (cost < (g.get(next) ?? Infinity)) {
        g.set(next, cost)
        cameFrom.set(next, current!)
        open.add(next)
      }
    }
  }
  return null
}

/**
 * The fleet's new position fields for an order to go to `to`, or null if there is no route.
 * A fleet in the middle of a lane first finishes it, unless `to` is where it came from:
 * then it turns around.
 */
export function routeTo(state: GameState, fleet: Fleet, to: SystemId): Pick<Fleet, 'systemId' | 'path' | 'progress'> | null {
  if (fleet.path.length === 0 || fleet.progress === 0) {
    const path = findPath(state.systems, fleet.systemId, to)
    return path && { systemId: fleet.systemId, path, progress: 0 }
  }
  const next = fleet.path[0]
  if (to === fleet.systemId) return { systemId: next, path: [fleet.systemId], progress: 1 - fleet.progress }
  const rest = findPath(state.systems, next, to)
  return rest && { systemId: fleet.systemId, path: [next, ...rest], progress: fleet.progress }
}

/**
 * One tick of movement for every fleet.
 *
 * Interception: a fleet passing through a system (not stopping there) is stopped in it when
 * an armed enemy fleet is there: stopped in the system, or reaching it in the same tick.
 * Both then stay, and the daily combat makes them fight, so fleets can't slip past each
 * other at a system. Unarmed fleets stop nobody (a Scout can't blockade a fleet).
 */
export function moveFleets(state: GameState): GameState {
  let s = state
  // Fleets fighting on a lane hold their position until the battle is over.
  const engaged = new Set(state.laneBattles.flatMap((b) => b.lane.fleetIds))
  const moved: Fleet[] = []
  /** Fleets that reached a system this tick and would carry on through it. */
  const passing = new Set<FleetId>()
  /** Fleets that came to a system this tick (to stop or to pass), by system. */
  const reached = new Map<SystemId, Fleet[]>()
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.path.length === 0 || engaged.has(fleet.id)) continue
    let { systemId, progress } = fleet
    const path = [...fleet.path]
    progress += fleetSpeed(fleet, state.empires[fleet.owner]) / TICKS_PER_DAY
    let reachedSystem = false
    while (progress >= 1 && path.length > 0) {
      systemId = path.shift()!
      progress -= 1
      reachedSystem = true
    }
    const next: Fleet = { ...fleet, systemId, path, progress: path.length === 0 ? 0 : progress }
    moved.push(next)
    if (reachedSystem) {
      reached.set(systemId, [...(reached.get(systemId) ?? []), next])
      if (path.length > 0) passing.add(fleet.id)
    }
  }

  // An armed enemy at the system: one stopped there before this tick, or one reaching it now.
  const blockedBy = (fleet: Fleet): EmpireId | null => {
    const there = [
      ...Object.values(state.fleets).filter((f) => f.path.length === 0 && f.systemId === fleet.systemId),
      ...(reached.get(fleet.systemId) ?? []),
    ]
    return there.find((f) => f.owner !== fleet.owner && fleetAttack(f) > 0)?.owner ?? null
  }

  for (const fleet of moved) {
    let next = fleet
    let intercepted = false
    if (passing.has(fleet.id)) {
      const enemy = blockedBy(fleet)
      if (enemy) {
        next = { ...fleet, path: [], progress: 0 }
        intercepted = true
        s = logEvent(s, fleet.owner, { key: 'log.fleetIntercepted', params: { system: fleet.systemId, empire: enemy } }, fleet.systemId)
        s = logEvent(s, enemy, { key: 'log.fleetBlockaded', params: { system: fleet.systemId, empire: fleet.owner } }, fleet.systemId)
      }
    }
    if (next.path.length === 0) s = logArrival(state, s, next, intercepted)
    s = withFleet(s, next)
  }
  return s
}

/** Log entries for a fleet that has just stopped in a system. */
function logArrival(before: GameState, state: GameState, fleet: Fleet, intercepted: boolean): GameState {
  const { systemId } = fleet
  // An intercepted fleet's owner already has its own entry.
  let s = intercepted ? state : logEvent(state, fleet.owner, { key: 'log.fleetArrived', params: { system: systemId } }, systemId)
  // Every other empire with a colony there sees it come in.
  const owners = new Set(before.systems[systemId].planetIds.map((id) => before.planets[id].colony?.owner))
  for (const owner of owners) {
    if (owner && owner !== fleet.owner) s = logEvent(s, owner, { key: 'log.enemyFleetArrived', params: { system: systemId, empire: fleet.owner } }, systemId)
  }
  return s
}
