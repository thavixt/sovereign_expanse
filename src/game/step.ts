// step(state): advances the simulation by one tick (0.1 game day).
// Movement runs every tick; battles, repairs, the economy and the computer rivals once a
// day (every TICKS_PER_DAY-th tick), combat first so a colony besieged today produces
// nothing today. A finished game (state.outcome set) no longer changes.
import { runAi } from './ai'
import { dailyCombat } from './combat'
import { TICKS_PER_DAY } from './data/time'
import { dailyEconomy } from './economy'
import { moveFleets } from './movement'
import type { Empire, GameState } from './types'
import { checkVictory } from './victory'
import { updateVisibility } from './visibility'

/** 1-based day number of a tick. */
export const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY) + 1

/**
 * One tick. `aiControls` picks the empires the computer plays (the rivals by default;
 * simulations can hand it every empire).
 */
export function step(state: GameState, aiControls?: (empire: Empire) => boolean): GameState {
  if (state.outcome) return state
  let s: GameState = { ...state, tick: state.tick + 1 }
  s = moveFleets(s)
  if (s.tick % TICKS_PER_DAY === 0) {
    s = dailyCombat(s)
    s = dailyEconomy(s)
    s = checkVictory(updateVisibility(s))
    s = runAi(s, aiControls)
  }
  return checkVictory(updateVisibility(s))
}

export function stepMany(state: GameState, ticks: number, aiControls?: (empire: Empire) => boolean): GameState {
  let s = state
  for (let i = 0; i < ticks && !s.outcome; i++) s = step(s, aiControls)
  return s
}
