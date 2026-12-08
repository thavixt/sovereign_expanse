// Hyperlane graph helpers.
import type { GameState, StarSystem, SystemId } from '../types'

type Systems = Readonly<Record<SystemId, StarSystem>>

/** Lane hops from `from` to every reachable system (breadth-first). */
export function hopDistances(systems: Systems, from: SystemId): Map<SystemId, number> {
  const distances = new Map<SystemId, number>([[from, 0]])
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const d = distances.get(queue[i])!
    for (const next of systems[queue[i]].neighbours) {
      if (distances.has(next)) continue
      distances.set(next, d + 1)
      queue.push(next)
    }
  }
  return distances
}

/** Every system at most `range` lanes from any of `sources` (including the sources). */
export function systemsInRange(state: Pick<GameState, 'systems'>, sources: Iterable<SystemId>, range: number): Set<SystemId> {
  const found = new Set<SystemId>(sources)
  let frontier = [...found]
  for (let hop = 0; hop < range; hop++) {
    const next: SystemId[] = []
    for (const id of frontier) {
      for (const n of state.systems[id].neighbours) {
        if (found.has(n)) continue
        found.add(n)
        next.push(n)
      }
    }
    frontier = next
  }
  return found
}
