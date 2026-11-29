import { applyCommand, validateCommand } from '../commands'
import { createGame } from '../setup'
import { step as realStep, stepMany as realStepMany } from '../step'
import { coloniesOf } from '../state'
import type { Command, Fleet, GameOptions, GameState, Planet } from '../types'

export const OPTIONS: GameOptions = {
  seed: 'test-seed',
  galaxySize: 'medium',
  rivals: 3,
  difficulty: 'normal',
  empireName: 'Test Republic',
  empireColor: 0x38bdf8,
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
