// step(state): advances the simulation by one tick (0.1 game day).
// Movement runs every tick; battles, repairs, the economy and the computer rivals once a
// day (every TICKS_PER_DAY-th tick: combat, economy, merchants leaving, random events, unrest, retaken colonies' orders, espionage, AI, pirates, defending fleets), combat first so a colony besieged today produces
// nothing today. A finished game (state.outcome set) no longer changes.
import { runAi } from './ai'
import { restoreOrders } from './economy/colonyOrders'
import { dailyCombat, engageOnLanes } from './combat/combat'
import { TICKS_PER_DAY } from './data/time'
import { dailyEconomy } from './economy/economy'
import { dailyEvents } from './events/events'
import { expireProposals } from './diplomacy/diplomacy'
import { dailyEspionage } from './espionage/espionage'
import { expireOffers } from './events/merchants'
import { syncMegaprojects } from './megaprojects/megaprojects'
import { moveFleets } from './fleets/movement'
import { dailyGuards } from './fleets/guard'
import { patrolFleets } from './fleets/patrol'
import { dailyPirates } from './events/pirates'
import { dailyUnrest } from './events/unrest'
import type { Empire, EmpireId, GameState } from './types'
import { checkVictory } from './victory'
import { updateVisibility, visibilityInputsChanged } from './galaxy/visibility'

/** 1-based day number of a tick. */
export const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY) + 1

/** A battle waits to be fought in 2D (in space or on the ground): time stands still. */
export const isWaiting = (state: GameState): boolean => state.pendingBattles.length > 0 || state.pendingInvasions.length > 0

/**
 * One tick. `aiControls` picks the empires the computer plays (the rivals by default;
 * simulations can hand it every empire). `tacticalEmpire`: the empire that fights its ship
 * battles in 2D (the player, when simulated fleet battles are off); its battles wait in
 * `pendingBattles`, and time stands still until they are resolved. `groundEmpire`: the empire
 * that fights its ground battles in 2D; the AI's invasions of it wait in `pendingInvasions`.
 */
export function step(
  state: GameState,
  aiControls?: (empire: Empire) => boolean,
  tacticalEmpire: EmpireId | null = null,
  groundEmpire: EmpireId | null = null,
): GameState {
  if (state.outcome || isWaiting(state)) return state
  let s: GameState = { ...state, tick: state.tick + 1 }
  // Stopped patrolling fleets set off on their next leg, then every fleet moves.
  s = engageOnLanes(state, moveFleets(patrolFleets(s)))
  if (s.tick % TICKS_PER_DAY === 0) {
    s = dailyCombat(s, tacticalEmpire)
    s = restoreOrders(dailyUnrest(dailyEvents(expireProposals(expireOffers(dailyEconomy(s))))))
    // (The AI's commands keep megaprojects in line themselves.)
    s = checkVictory(updateVisibility(syncMegaprojects(state, dailyEspionage(s))))
    s = dailyGuards(dailyPirates(runAi(s, aiControls, groundEmpire)), groundEmpire)
  }
  // Most ticks only move fleets along their lanes, which changes nobody's sight.
  return checkVictory(visibilityInputsChanged(state, s) ? updateVisibility(s) : s)
}

export function stepMany(
  state: GameState,
  ticks: number,
  aiControls?: (empire: Empire) => boolean,
  tacticalEmpire: EmpireId | null = null,
  groundEmpire: EmpireId | null = null,
): GameState {
  let s = state
  for (let i = 0; i < ticks && !s.outcome && !isWaiting(s); i++) s = step(s, aiControls, tacticalEmpire, groundEmpire)
  return s
}
