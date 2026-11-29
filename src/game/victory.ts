// Elimination, victory and defeat. An empire that has lost its last colony is out of the
// game, and its fleets disband. The player wins when every rival is out and loses when they are; the game then ends
// and its state no longer changes.
import { logEvent } from './state'
import type { EmpireId, GameState } from './types'

/** Marks empires that have just lost their last colony, then ends the game if that decides it. */
export function checkVictory(state: GameState): GameState {
  if (state.outcome) return state
  const owners = new Set<EmpireId>()
  for (const planet of Object.values(state.planets)) if (planet.colony) owners.add(planet.colony.owner)

  let s = state
  for (const id of state.empireOrder) {
    const empire = s.empires[id]
    if (empire.eliminatedAt !== null || owners.has(id)) continue
    // Its remaining fleets disband: with no worlds left they can't besiege or block anyone.
    const fleets = Object.fromEntries(Object.entries(s.fleets).filter(([, f]) => f.owner !== id))
    s = { ...s, fleets, empires: { ...s.empires, [id]: { ...empire, eliminatedAt: s.tick } } }
    for (const other of state.empireOrder) s = logEvent(s, other, { key: 'log.empireEliminated', params: { empire: id } })
  }

  const player = s.empires[s.playerId]
  if (player.eliminatedAt !== null) return { ...s, outcome: { result: 'defeat', tick: s.tick } }
  const rivalsLeft = s.empireOrder.some((id) => id !== s.playerId && s.empires[id].eliminatedAt === null)
  if (!rivalsLeft) return { ...s, outcome: { result: 'victory', tick: s.tick } }
  return s
}

export interface EmpireSummary {
  /** Systems with at least one of its colonies. */
  systems: number
  colonies: number
  population: number
  shipsBuilt: number
  shipsLost: number
  /** Ships it has now. */
  ships: number
}

/** End-screen numbers for one empire. */
export function empireSummary(state: GameState, empireId: EmpireId): EmpireSummary {
  const colonies = Object.values(state.planets).filter((p) => p.colony?.owner === empireId)
  const empire = state.empires[empireId]
  return {
    systems: new Set(colonies.map((p) => p.systemId)).size,
    colonies: colonies.length,
    population: colonies.reduce((sum, p) => sum + p.colony!.population, 0),
    shipsBuilt: empire.shipsBuilt,
    shipsLost: empire.shipsLost,
    ships: Object.values(state.fleets).reduce((sum, f) => sum + (f.owner === empireId ? f.ships.length : 0), 0),
  }
}
