import type { Difficulty } from '../types'

/** Credits per unit of population per day. */
export const TAX_PER_POP = 0.2
/** Daily population growth: this share of the current value… */
export const GROWTH_RATE = 0.02
/** …but at least this much. Over the cap, population shrinks by the same amount. */
export const MIN_GROWTH = 0.05
/** Population of a newly founded colony. */
export const COLONY_START_POPULATION = 1
/** AI production multiplier by difficulty. */
export const AI_PRODUCTION: Record<Difficulty, number> = { easy: 0.75, normal: 1, hard: 1.25 }
/** The event log keeps this many entries (all empires together). */
export const LOG_LIMIT = 200
/**
 * Administration: every colony beyond the first `freeColonies` costs credits a day, and more
 * the bigger the empire: `perExcessSquared` × (colonies − freeColonies)². Big empires pay for
 * their size, so a large treasury keeps having a use.
 */
export const ADMINISTRATION = { freeColonies: 5, perExcessSquared: 0.3 } as const
/**
 * Rush buying: the item at the head of a queue is finished at the next daily update for
 * credits: RUSH_COST_FACTOR × (its credits + alloys) × the share of its days still left.
 */
export const RUSH_COST_FACTOR = 2
/** For an empire that pays in alloys only (money.ts): what one credit is worth. */
export const ALLOYS_PER_CREDIT = 0.5
