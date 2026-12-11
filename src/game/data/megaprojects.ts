// Megaprojects (see docs/MEGAPROJECTS.md and megaprojects/): huge research projects, each worked
// on at one planet every empire can see. A new-game option (GameOptions.megaprojects).
import type { TechId, Temperament } from '../types'

export const MEGAPROJECT_IDS = ['aegis', 'deepSpaceArray', 'lightspeed', 'orbitalLances', 'cryptocurrency'] as const
export type MegaprojectId = (typeof MEGAPROJECT_IDS)[number]

export interface MegaprojectDef {
  requires: TechId
  /** Research points. */
  cost: number
  /** Paid when it is started. */
  credits: number
  alloys: number
}

export const MEGAPROJECTS: Record<MegaprojectId, MegaprojectDef> = {
  aegis: { requires: 'planetaryShields', cost: 1500, credits: 5000, alloys: 5000 },
  deepSpaceArray: { requires: 'longRangeSensors', cost: 2000, credits: 10_000, alloys: 10_000 },
  lightspeed: { requires: 'xenoterraforming', cost: 3000, credits: 20_000, alloys: 20_000 },
  orbitalLances: { requires: 'plasmaWeapons', cost: 3000, credits: 20_000, alloys: 20_000 },
  cryptocurrency: { requires: 'automatedLabs', cost: 3000, credits: 20_000, alloys: 20_000 },
}

/** What a finished machine does for whoever holds its planet. */
export const MEGAPROJECT_EFFECTS = {
  /** aegis: multiplies the defense of all its colonies. */
  defenseMultiplier: 3,
  /** lightspeed: multiplies the travel speed of its fleets (not in 2D battles). */
  travelMultiplier: 3,
} as const

/**
 * orbitalLances: a bombarded colony loses `perAttack` population per point of the fleets' attack a
 * day, up to `maxPerDay`, and surrenders once it has less than `surrenderBelow`.
 */
export const LANCES = { perAttack: 0.01, maxPerDay: 2, surrenderBelow: 1 } as const

/** A site takes at most this share of its project's cost a day: at least 100 days of work. */
export const MAX_DAILY_SHARE = 0.01
/** Everyone is told when a site reaches these shares of its cost. */
export const NEWS_SHARES = { halfway: 0.5, nearlyDone: 0.9 } as const
/** Share of the price given back for a site abandoned because someone else finished first. */
export const ABANDONED_REFUND = 0.5
/** Share of the project's cost a site loses when sabotaged. */
export const SABOTAGE_SHARE = 0.1

/** How a computer rival feels about an empire with a site (worse the nearer it is to done) and with machines. */
export const MEGAPROJECT_ATTITUDE = { site: -20, siteDone: -20, machine: -15, machinesMin: -45 } as const

/** When a computer rival starts one: from this day, with this much research a day, unless someone else is this far on. */
export const AI_MEGAPROJECTS = { fromDay: 300, minResearch: 10, rivalShare: 0.5 } as const
/** A site or machine makes a colony this much cheaper in a computer rival's eyes when it picks a target. */
export const AI_PRIZE_COST = 0.5
/** Which it prefers. */
export const AI_MEGAPROJECT_ORDER: Record<Temperament, readonly MegaprojectId[]> = {
  aggressive: ['orbitalLances', 'lightspeed', 'deepSpaceArray', 'aegis', 'cryptocurrency'],
  balanced: ['deepSpaceArray', 'lightspeed', 'orbitalLances', 'aegis', 'cryptocurrency'],
  peaceful: ['aegis', 'cryptocurrency', 'deepSpaceArray', 'lightspeed', 'orbitalLances'],
}
