// Fog of war. Each empire's `knowledge` maps systems to "explored" (seen once) or "visible"
// (in sensor range of its colonies now). Systems never seen are absent: "unknown".
import { colonySensorRange, modifiersOf, shipSensorRange } from '../economy/modifiers'
import { updateContacts } from '../diplomacy/diplomacy'
import { intelLevel, networksOf, sameIntel } from '../espionage/networks'
import { coloniesOf } from '../state'
import { systemsInRange } from './graph'
import type { Empire, EmpireId, GameState, Knowledge, SystemId } from '../types'

export type SystemKnowledge = Knowledge | 'unknown'

export const knowledgeOf = (empire: Empire, id: SystemId): SystemKnowledge => empire.knowledge[id] ?? 'unknown'

/**
 * Systems the empire currently sees: in sensor range of its colonies and fleets (a fleet
 * between two systems sees from both ends of its lane), and those its spy networks show it:
 * where the empires they spy on have colonies, or with more intel also fleets. Everyone sees
 * the systems with a megaproject, and the holder of the Deep-Space Array sees all.
 */
export function visibleSystems(state: GameState, empireId: EmpireId): Set<SystemId> {
  const colonies = new Set<SystemId>()
  for (const planet of Object.values(state.planets)) {
    if (planet.colony?.owner === empireId) colonies.add(planet.systemId)
  }
  const empire = state.empires[empireId]
  if (modifiersOf(empire).seesAll) return new Set(Object.keys(state.systems) as SystemId[])
  const visible = systemsInRange(state, colonies, colonySensorRange(empire))
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner !== empireId) continue
    const range = Math.max(...fleet.ships.map((s) => shipSensorRange(s.type, empire)))
    const at = fleet.path.length > 0 ? [fleet.systemId, fleet.path[0]] : [fleet.systemId]
    for (const id of systemsInRange(state, at, range)) visible.add(id)
  }
  // Megaprojects can't be hidden.
  for (const { planetId } of state.megaprojects) visible.add(state.planets[planetId].systemId)
  for (const [target, network] of networksOf(empire)) {
    const level = intelLevel(network)
    if (level >= 2) for (const planet of coloniesOf(state, target)) visible.add(planet.systemId)
    if (level < 3) continue
    for (const fleet of Object.values(state.fleets)) {
      if (fleet.owner !== target) continue
      visible.add(fleet.systemId)
      if (fleet.path.length > 0) visible.add(fleet.path[0])
    }
  }
  return visible
}

/**
 * False when nothing `visibleSystems` depends on differs between the two states: the
 * colonies (planets), megaprojects, the empires' techs (sensor ranges) and intel, and each fleet's owner, ships and
 * where it sees from (its system and, in flight, the end of its lane). Then the knowledge
 * from `before` still holds and needn't be recomputed (fleets only moving along a lane, the
 * usual tick, change nothing).
 */
export function visibilityInputsChanged(before: GameState, after: GameState): boolean {
  if (before.planets !== after.planets || before.megaprojects !== after.megaprojects || before.empireOrder !== after.empireOrder) return true
  for (const id of after.empireOrder) {
    const [old, now] = [before.empires[id], after.empires[id]]
    if (old?.techs !== now.techs || !sameIntel(old.networks, now.networks)) return true
  }
  if (before.fleets === after.fleets) return false
  const fleets = Object.values(after.fleets)
  if (fleets.length !== Object.keys(before.fleets).length) return true
  for (const f of fleets) {
    const b = before.fleets[f.id]
    if (!b || b.owner !== f.owner || b.ships !== f.ships || b.systemId !== f.systemId || b.path[0] !== f.path[0]) return true
  }
  return false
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
  // What an empire sees can mean first contact (diplomacy).
  return updateContacts(changed ? { ...state, empires } : state)
}
