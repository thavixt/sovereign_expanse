import { applyCommand, validateCommand } from '../commands'
import { createGame } from '../galaxy/setup'
import { step as realStep, stepMany as realStepMany } from '../step'
import { coloniesOf } from '../state'
import { ADJACENCY } from '../data/buildings'
import { colonyReport, hasAdjacencyBonus, moraleOutput } from '../economy/economy'
import type { BuildingType, Command, Fleet, GameOptions, GameState, Planet } from '../types'

export const OPTIONS: GameOptions = {
  seed: 'test-seed',
  galaxySize: 'medium',
  rivals: 3,
  difficulty: 'normal',
  empireName: 'Test Republic',
  empireColor: 0x38bdf8,
  // Rule tests see only the rules: no random events (events.test.ts turns them on).
  randomEvents: false,
  // …and no diplomacy: every empire at war with every other (diplomacy.test.ts turns it on).
  diplomacy: false,
}

export const newGame = (overrides: Partial<GameOptions> = {}): GameState => createGame({ ...OPTIONS, ...overrides })

/** Seeds for property-style tests over many generated galaxies. */
export const SEEDS = Array.from({ length: 40 }, (_, i) => `seed-${i}`)

export const homeworld = (s: GameState, empireId = s.playerId): Planet => coloniesOf(s, empireId)[0]

export const playerFleets = (s: GameState): Fleet[] => Object.values(s.fleets).filter((f) => f.owner === s.playerId)

/** No empire is computer-controlled: rule tests see only the rules, not AI decisions. */
const NO_AI = () => false

/** One tick without AI (see step.ts). */
export const step = (s: GameState): GameState => realStep(s, NO_AI)

/** `ticks` ticks without AI. */
export const stepMany = (s: GameState, ticks: number): GameState => realStepMany(s, ticks, NO_AI)

/** Applies a command that must be valid (fails the test with its error otherwise). */
export function run(s: GameState, cmd: Command): GameState {
  const error = validateCommand(s, cmd)
  if (error) throw new Error(`${cmd.type} rejected: ${error.key} ${JSON.stringify(error.params ?? {})}`)
  return applyCommand(s, cmd)
}

/** Edits a GameState for test setup (tests only; the game itself never mutates state). */
export function edit(s: GameState, change: (draft: GameState) => void): GameState {
  const draft = structuredClone(s)
  change(draft)
  return draft
}

/**
 * Expected daily output of the colony's working buildings of one type, each `base` plus its
 * adjacency bonus, at the colony's morale (for tests of other rules, which morale and
 * adjacency would otherwise blur).
 */
export function expectedOutput(s: GameState, planet: Planet, building: BuildingType, base: number): number {
  const report = colonyReport(s, planet)
  const total = planet.surface.reduce((sum, t, i) => {
    if (t.building !== building || !report.working[i]) return sum
    return sum + base + (hasAdjacencyBonus(planet, i) ? ADJACENCY[building]!.bonus : 0)
  }, 0)
  return total * moraleOutput(report.morale)
}
