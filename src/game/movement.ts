// Fleet movement along hyperlanes. Speeds are in lanes per day, so every lane takes the
// same time whatever its drawn length; routes minimise the number of lanes.
import { shipSpeed } from './modifiers'
import { TICKS_PER_DAY } from './data/time'
import { logEvent, withFleet } from './state'
import type { Empire, Fleet, GameState, StarSystem, SystemId } from './types'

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

/** One tick of movement for every fleet. */
export function moveFleets(state: GameState): GameState {
  let s = state
  // Fleets fighting on a lane hold their position until the battle is over.
  const engaged = new Set(state.laneBattles.flatMap((b) => b.lane.fleetIds))
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.path.length === 0 || engaged.has(fleet.id)) continue
    let { systemId, progress } = fleet
    const path = [...fleet.path]
    progress += fleetSpeed(fleet, state.empires[fleet.owner]) / TICKS_PER_DAY
    while (progress >= 1 && path.length > 0) {
      systemId = path.shift()!
      progress -= 1
    }
    if (path.length === 0) {
      progress = 0
      s = logEvent(s, fleet.owner, { key: 'log.fleetArrived', params: { system: systemId } }, systemId)
      // Every other empire with a colony there sees it come in.
      const owners = new Set(state.systems[systemId].planetIds.map((id) => state.planets[id].colony?.owner))
      for (const owner of owners) {
        if (owner && owner !== fleet.owner) s = logEvent(s, owner, { key: 'log.enemyFleetArrived', params: { system: systemId, empire: fleet.owner } }, systemId)
      }
    }
    s = withFleet(s, { ...fleet, systemId, path, progress })
  }
  return s
}
