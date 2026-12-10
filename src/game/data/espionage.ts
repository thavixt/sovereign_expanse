// Espionage (see docs/ESPIONAGE.md and espionage/): spy networks, what they reveal, missions
// and counter-intelligence. Part of diplomacy: no espionage with diplomacy off.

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

/** Missions: the network strength each needs and uses up, and its cost in days of the empire's own income (at least `minCredits`). */
export const SPY_MISSIONS = ['stealResearch', 'sabotage', 'inciteUnrest'] as const
export type SpyMission = (typeof SPY_MISSIONS)[number]
export const MISSIONS: Record<SpyMission, { needs: number; uses: number; incomeDays: number; minCredits: number }> = {
  stealResearch: { needs: 40, uses: 30, incomeDays: 3, minCredits: 100 },
  sabotage: { needs: 50, uses: 30, incomeDays: 2, minCredits: 80 },
  inciteUnrest: { needs: 60, uses: 40, incomeDays: 4, minCredits: 120 },
}
/** The weakest network any mission can be run with: from then on, its target suspects something. */
export const MISSION_MIN_STRENGTH = Math.min(...SPY_MISSIONS.map((m) => MISSIONS[m].needs))
/** Share of a tech's cost that stolen research is worth. */
export const STEAL_SHARE = 0.4
/** Days a colony's people stay agitated (MORALE.agitators). */
export const AGITATION_DAYS = 40

/** The chance a mission works: `base`, plus `perStrength` for each point of strength above what it needs, less the target's defense. */
export const MISSION_SUCCESS = { base: 0.6, perStrength: 0.005, min: 0.1, max: 0.9 } as const
/** The chance of being caught: `base` plus the target's defense, and `failed` more if the mission failed. */
export const MISSION_CAUGHT = { base: 0.2, failed: 0.2 } as const
/** Strength a network loses when caught. */
export const CAUGHT_STRENGTH = 20

/** After a mission against an empire, nobody can run another on it for this many days. */
export const ALERT_DAYS = 30
/** A network's target is warned of it at most once in this many days. */
export const SUSPICION_DAYS = 100

/** Counter-intelligence on low funding costs this many credits a day, plus this many per own colony. */
export const COUNTER_INTEL_COST = { base: 1, perColony: 0.5 } as const
/** What it does to every foreign network: slows its growth, hinders its missions (`defense`), and may uncover it (chance a day). */
export const COUNTER_INTEL: Record<SpyFunding, { growth: number; defense: number; uncover: number }> = {
  none: { growth: 1, defense: 0, uncover: 0 },
  low: { growth: 0.75, defense: 0.1, uncover: 0.0025 },
  high: { growth: 0.5, defense: 0.2, uncover: 0.005 },
}
/** After being struck, a computer rival spends high on counter-intelligence for this many days. */
export const AI_ALARM_DAYS = 100
