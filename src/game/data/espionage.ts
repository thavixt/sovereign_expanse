// Espionage (see docs/ESPIONAGE.md and espionage/): spy networks and what they reveal. Part
// of diplomacy: no espionage with diplomacy off.

/** How much is spent on a network. */
export const SPY_FUNDINGS = ['none', 'low', 'high'] as const
export type SpyFunding = (typeof SPY_FUNDINGS)[number]

/** A network on low funding costs this many credits a day, plus this many per colony of its target… */
export const NETWORK_COST = { base: 2, perColony: 0.5 } as const
/** …and on high funding this many times as much. */
export const HIGH_FUNDING_COST = 3

/** Strength (0–100) a network gains a day, and the most it reaches, by funding. */
export const NETWORK_GROWTH: Record<SpyFunding, { perDay: number; max: number }> = {
  none: { perDay: 0, max: 0 },
  low: { perDay: 0.25, max: 50 },
  high: { perDay: 0.5, max: 100 },
}
/** Strength a network above its maximum loses a day (down to that maximum). */
export const NETWORK_DECAY = 0.5

/** Strength from which a network reveals the target's finances, its colonies and its fleets (levels 1 to 3). */
export const INTEL_LEVELS = [15, 40, 70] as const

/** A computer rival funds a network from this many credits (high funding from `high`), and keeps funding it down to `keep` × that. */
export const AI_SPY_CREDITS = { low: 400, high: 1600, keep: 0.25 } as const
