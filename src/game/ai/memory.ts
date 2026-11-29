// What an AI empire sees and remembers. Called every day: anything in a system it can see
// right now updates its memory; everything else stays as last seen (or is forgotten after a
// while, for fleets). This is the only way an AI learns about other empires.
import { AI_THREAT_MEMORY_DAYS } from '../data/ai'
import { TICKS_PER_DAY } from '../data/time'
import type { AiMemory, EmpireId, GameState, PlanetId, SystemId } from '../types'
import { fleetsStrength, isWarship } from './strength'

export const emptyMemory = (): AiMemory => ({ colonies: {}, threats: {}, target: null })

export function observe(state: GameState, empireId: EmpireId): GameState {
  const empire = state.empires[empireId]
  const old = state.ai[empireId] ?? emptyMemory()
  const colonies = { ...old.colonies }
  const threats: AiMemory['threats'] = {}
  const forgetBefore = state.tick - AI_THREAT_MEMORY_DAYS * TICKS_PER_DAY
  for (const [systemId, threat] of Object.entries(old.threats) as [SystemId, AiMemory['threats'][SystemId]][]) {
    if (threat.tick >= forgetBefore) threats[systemId] = threat
  }

  // Armed enemy fleets in sight, grouped by system and owner (moving fleets count at their next system).
  const sightings = new Map<SystemId, Map<EmpireId, typeof state.fleets[keyof typeof state.fleets][]>>()
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner === empireId || !fleet.ships.some((s) => isWarship(s.type))) continue
    const at = fleet.path.length > 0 && empire.knowledge[fleet.path[0]] === 'visible' ? fleet.path[0] : fleet.systemId
    if (empire.knowledge[at] !== 'visible') continue
    if (!sightings.has(at)) sightings.set(at, new Map())
    const byOwner = sightings.get(at)!
    byOwner.set(fleet.owner, [...(byOwner.get(fleet.owner) ?? []), fleet])
  }

  for (const [systemId, knowledge] of Object.entries(empire.knowledge) as [SystemId, string][]) {
    if (knowledge !== 'visible') continue
    // Colonies: record enemy ones, forget planets that are no longer enemy colonies.
    for (const planetId of state.systems[systemId].planetIds) {
      const colony = state.planets[planetId].colony
      if (colony && colony.owner !== empireId) {
        colonies[planetId] = { systemId, owner: colony.owner, population: colony.population, defense: colony.defense, tick: state.tick }
      } else {
        delete colonies[planetId as PlanetId]
      }
    }
    // Fleets: the strongest enemy force seen here now, or nothing.
    delete threats[systemId]
    for (const [owner, fleets] of sightings.get(systemId) ?? []) {
      const strength = fleetsStrength(state, fleets)
      if (strength > (threats[systemId]?.strength ?? 0)) threats[systemId] = { owner, strength, tick: state.tick }
    }
  }

  return { ...state, ai: { ...state.ai, [empireId]: { ...old, colonies, threats } } }
}
