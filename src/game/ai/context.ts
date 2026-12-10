// An AI empire's view of its situation, rebuilt for each decision. Only uses what the empire
// knows: its own state, its fog of war (knowledge) and its memory of others.
import { AI_THREAT_MEMORY_DAYS, AI_THREAT_RANGE } from '../data/ai'
import { TICKS_PER_DAY } from '../data/time'
import { applyCommand } from '../commands'
import { habitabilityFor } from '../economy/economy'
import { hopDistances, systemsInRange } from '../galaxy/graph'
import { modifiersOf } from '../economy/modifiers'
import { atWar } from '../diplomacy/relations'
import { coloniesOf, isDocked } from '../state'
import type { AiMemory, Command, Empire, EmpireId, Fleet, GameState, Planet, PlanetId, SystemId } from '../types'
import { emptyMemory } from './memory'
import { isWarship } from './strength'

export interface AiContext {
  state: GameState
  empire: Empire
  memory: AiMemory
  colonies: Planet[]
  /** Where its fleets gather: the homeworld system, or its most populous colony's. */
  capital: SystemId
  /** Lane hops from the capital. */
  hops: Map<SystemId, number>
  /** Own colony systems with a recently seen enemy force within AI_THREAT_RANGE lanes. */
  threatened: Set<SystemId>
  fleets: { scouts: Fleet[]; colonyShips: Fleet[]; military: Fleet[] }
  /** The empire that fights its ground battles in 2D (the player, with that option), or null. */
  groundEmpire: EmpireId | null
}

export function contextFor(state: GameState, empireId: EmpireId, groundEmpire: EmpireId | null = null): AiContext {
  const empire = state.empires[empireId]
  // What it remembers of empires it is at war with: at peace, others' colonies and fleets
  // are neither targets nor threats (the memory itself keeps everything it saw).
  const raw = state.ai[empireId] ?? emptyMemory()
  const hostile = (owner: EmpireId) => atWar(state, empireId, owner)
  const memory: AiMemory = {
    ...raw,
    colonies: Object.fromEntries(Object.entries(raw.colonies).filter(([, c]) => hostile(c.owner))),
    threats: Object.fromEntries(Object.entries(raw.threats).filter(([, t]) => hostile(t.owner))),
  }
  const colonies = coloniesOf(state, empireId)
  const homeOwned = colonies.some((p) => p.systemId === empire.homeSystemId)
  const capital = homeOwned
    ? empire.homeSystemId
    : [...colonies].sort((a, b) => b.colony!.population - a.colony!.population || a.id.localeCompare(b.id))[0]?.systemId ?? empire.homeSystemId

  const recent = state.tick - (AI_THREAT_MEMORY_DAYS / 3) * TICKS_PER_DAY
  const threatSystems = (Object.entries(memory.threats) as [SystemId, AiMemory['threats'][SystemId]][])
    .filter(([, t]) => t.tick >= recent)
    .map(([id]) => id)
  const nearThreats = systemsInRange(state, threatSystems, AI_THREAT_RANGE)
  const threatened = new Set(colonies.map((p) => p.systemId).filter((id) => nearThreats.has(id)))

  const fleets: AiContext['fleets'] = { scouts: [], colonyShips: [], military: [] }
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner !== empireId) continue
    if (fleet.ships.some((s) => isWarship(s.type) || s.type === 'troopTransport')) fleets.military.push(fleet)
    else if (fleet.ships.some((s) => s.type === 'colonyShip')) fleets.colonyShips.push(fleet)
    else fleets.scouts.push(fleet)
  }

  return { state, empire, memory, colonies, capital, hops: hopDistances(state.systems, capital), threatened, fleets, groundEmpire }
}

/** Applies a command if it is valid (the AI only acts through commands, like the player). */
export const act = (state: GameState, command: Command): GameState => applyCommand(state, command)

/** It can take its target from orbit, with no troops (Orbital Lances, unless the Aegis shields it; who holds those is no secret). */
export function canBombardTarget(ctx: AiContext): boolean {
  const seen = ctx.memory.target && ctx.memory.colonies[ctx.memory.target]
  return Boolean(seen) && modifiersOf(ctx.empire).lances && !modifiersOf(ctx.state.empires[(seen as { owner: EmpireId }).owner]).lanceProof
}

export const isIdle = (fleet: Fleet): boolean => isDocked(fleet)

/** Where a fleet is going (or is). */
export const destinationOf = (fleet: Fleet): SystemId => fleet.path[fleet.path.length - 1] ?? fleet.systemId

/** Uncharted systems next to charted ones: where scouts go next. */
export function frontier(ctx: AiContext): SystemId[] {
  const { state, empire } = ctx
  const found = new Set<SystemId>()
  for (const id of Object.keys(empire.knowledge) as SystemId[]) {
    for (const n of state.systems[id].neighbours) if (!empire.knowledge[n]) found.add(n)
  }
  return [...found]
}

/**
 * Planets worth colonising that it knows of, best first: free as far as it can tell, not
 * gas giants, in systems with no known enemy colony or fleet. Better habitability and more
 * room score higher; distance from the capital lowers the score.
 */
export function colonyTargets(ctx: AiContext): Planet[] {
  const { state, empire, memory, hops } = ctx
  const enemySystems = new Set<SystemId>([
    ...Object.values(memory.colonies).map((c) => c.systemId),
    ...(Object.keys(memory.threats) as SystemId[]),
  ])
  const scored: { planet: Planet; score: number }[] = []
  for (const [systemId, knowledge] of Object.entries(empire.knowledge) as [SystemId, string][]) {
    if (enemySystems.has(systemId) || !hops.has(systemId)) continue
    for (const pid of state.systems[systemId].planetIds) {
      const planet = state.planets[pid]
      const habitability = habitabilityFor(planet.type, empire)
      if (habitability <= 0 || planet.ruin) continue
      // It only knows whether a planet is taken while it can see the system.
      if (planet.colony?.owner === empire.id || (knowledge === 'visible' && planet.colony)) continue
      if (memory.colonies[pid as PlanetId]) continue
      const room = planet.surface.filter((t) => t.terrain !== 'rough').length
      scored.push({ planet, score: (habitability * room) / (1 + 0.3 * hops.get(systemId)!) })
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.planet.id.localeCompare(b.planet.id)).map((s) => s.planet)
}
