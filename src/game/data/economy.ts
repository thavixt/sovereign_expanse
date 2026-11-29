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
