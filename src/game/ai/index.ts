// Computer-controlled empires. Every day each AI empire takes in what it can see (memory.ts);
// every AI_TURN_DAYS days, each on its own day of the cycle, it decides what to do. It acts
// only through applyCommand, exactly like the player, and only on what it knows.
import { AI_RUSH_CREDITS, AI_TURN_DAYS } from '../data/ai'
import { TICKS_PER_DAY } from '../data/time'
import type { Empire, EmpireId, GameState } from '../types'
import { funds } from '../economy/money'
import { contextFor } from './context'
import { planConstruction, planDisband, planOffers, planResearch, planRush, planShipyards } from './economy'
import { planDiplomacy } from './diplomacy'
import { planMegaproject } from './megaprojects'
import { planEspionage } from './espionage'
import { planColonyShips, planMilitary, planScouts } from './fleets'
import { observe } from './memory'
import { offerOf } from '../events/merchants'

const PLANS = [planDisband, planResearch, planMegaproject, planConstruction, planShipyards, planRush, planScouts, planColonyShips, planEspionage, planDiplomacy, planMilitary]

/** One AI empire's decisions, in order (each sees the result of the previous one). */
export function aiTurn(state: GameState, empireId: EmpireId, groundEmpire: EmpireId | null = null): GameState {
  let s = state
  for (const plan of PLANS) {
    if (s.outcome) break
    s = plan(contextFor(s, empireId, groundEmpire))
  }
  return s
}

/**
 * The daily AI update (call on day boundaries). `controlled` picks the empires the computer
 * plays: the rivals, normally; every empire in AI-vs-AI simulations. `groundEmpire` fights
 * its ground battles in 2D: invading it leaves the battle pending.
 */
export function runAi(
  state: GameState,
  controlled: (empire: Empire) => boolean = (e) => !e.isPlayer,
  groundEmpire: EmpireId | null = null,
): GameState {
  let s = state
  const day = Math.floor(state.tick / TICKS_PER_DAY)
  state.empireOrder.forEach((id, index) => {
    const empire = s.empires[id]
    if (!controlled(empire) || empire.eliminatedAt !== null || s.outcome) return
    s = observe(s, id)
    // Spread the empires' turns over the cycle so they don't all act on the same day.
    if (day % AI_TURN_DAYS === index % AI_TURN_DAYS) s = aiTurn(s, id, groundEmpire)
    else {
      // Between turns: a finished project is followed at once (points made with none are lost),
      // and a rich empire still rushes what its queues hold.
      if (s.empires[id].researching === null) s = planResearch(contextFor(s, id, groundEmpire))
      if (funds(s.empires[id]) >= AI_RUSH_CREDITS) s = planRush(contextFor(s, id, groundEmpire))
    }
    // A merchant waits only so long: answered every day.
    if (offerOf(s, id)) s = planOffers(contextFor(s, id, groundEmpire))
  })
  return s
}
