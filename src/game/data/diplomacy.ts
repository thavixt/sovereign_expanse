// Diplomacy (see docs/DIPLOMACY.md and diplomacy.ts).

/** After a peace treaty, neither side can declare war for this many days. */
export const TRUCE_DAYS = 100
/** A computer rival accepts peace only after this many days at war… */
export const MIN_WAR_DAYS = 90
/** …and only when it is war-weary: weaker than this share of the enemy's strength it has seen, */
export const PEACE_STRENGTH_RATIO = 0.8
/** …or it has lost more colonies to them than it took, or nothing was fought for this many days. */
export const QUIET_WAR_DAYS = 120
