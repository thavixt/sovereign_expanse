// Fleets defending an area on their own (fleets/guard.ts).

/** They look after everything within this many lanes of their post. */
export const GUARD_RANGE = 3
/** They go for enemies at most this × as strong as they are… */
export const GUARD_ATTACK_RATIO = 1
/** …and fall back from ones more than this × as strong. */
export const GUARD_RETREAT_RATIO = 2
/** Below this share of their full hull they go for repairs, and stay until they have `until`. */
export const GUARD_REPAIR = { below: 0.5, until: 0.95 } as const
