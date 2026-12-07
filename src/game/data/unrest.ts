// Unrest and secession: a colony whose morale stays low for long breaks away and joins
// another empire. Rules in unrest.ts.

/** Below this morale, a colony's unrest grows by a day each day. */
export const UNREST_MORALE = 15
/** At or above it, unrest falls by this many days a day (to 0). */
export const UNREST_RECOVERY = 2
/** The owner is warned the day unrest reaches this many days. */
export const UNREST_WARNING_DAYS = 30
/** From this many days of unrest on, the colony may secede… */
export const SECESSION_DAYS = 60
/** …with this chance each day. */
export const SECESSION_CHANCE = 0.05
