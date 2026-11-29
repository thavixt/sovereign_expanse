// Fog of war. Each empire's `knowledge` maps systems to "explored" (seen once) or "visible"
// (in sensor range of its colonies now). Systems never seen are absent: "unknown".
import { colonySensorRange, shipSensorRange } from './modifiers'
import { systemsInRange } from './graph'
import type { Empire, EmpireId, GameState, Knowledge, SystemId } from './types'

export type SystemKnowledge = Knowledge | 'unknown'

export const knowledgeOf = (empire: Empire, id: SystemId): SystemKnowledge => empire.knowledge[id] ?? 'unknown'

/**
 * Systems the empire currently sees: in sensor range of its colonies and fleets. A fleet
 * between two systems sees from both ends of its lane.
 */
export function visibleSystems(state: GameState, empireId: EmpireId): Set<SystemId> {
  const colonies = new Set<SystemId>()
  for (const planet of Object.values(state.planets)) {
    if (planet.colony?.owner === empireId) colonies.add(planet.systemId)
  }
  const empire = state.empires[empireId]
  const visible = systemsInRange(state, colonies, colonySensorRange(empire))
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner !== empireId) continue
    const range = Math.max(...fleet.ships.map((s) => shipSensorRange(s.type, empire)))
    const at = fleet.path.length > 0 ? [fleet.systemId, fleet.path[0]] : [fleet.systemId]
    for (const id of systemsInRange(state, at, range)) visible.add(id)
  }
  return visible
}

/** Recomputes every empire's knowledge. Empires whose knowledge didn't change keep their object. */
export function updateVisibility(state: GameState): GameState {
  let changed = false
  const empires = { ...state.empires }
  for (const id of state.empireOrder) {
    const empire = state.empires[id]
    const visible = visibleSystems(state, id)
    const knowledge: Record<SystemId, Knowledge> = {}
    for (const sid of Object.keys(empire.knowledge) as SystemId[]) knowledge[sid] = 'explored'
    for (const sid of visible) knowledge[sid] = 'visible'
    const old = Object.entries(empire.knowledge)
    const same = old.length === Object.keys(knowledge).length && old.every(([sid, k]) => knowledge[sid as SystemId] === k)
    if (same) continue
    empires[id] = { ...empire, knowledge }
    changed = true
  }
  return changed ? { ...state, empires } : state
}
