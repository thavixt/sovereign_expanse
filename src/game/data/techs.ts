import type { PlanetType, TechId } from '../types'

export const TECH_BRANCHES = ['economy', 'military', 'expansion', 'superweapons'] as const
export type TechBranch = (typeof TECH_BRANCHES)[number]

/** Research cost by tier (1–4). */
export const TIER_COSTS = [60, 150, 300, 500] as const
/** The superweapons cost more, by their own tiers (1–3). */
export const SUPERWEAPON_COSTS = [300, 500, 800] as const
/** A branch's first tier normally needs nothing; the superweapons need Targeting Computers. */
export const BRANCH_REQUIRES: Partial<Record<TechBranch, TechId>> = { superweapons: 'targetingComputers' }

export interface TechDef {
  branch: TechBranch
  /** 1–4. Each tier needs the one before it in the same branch. */
  tier: number
  cost: number
  requires: TechId | null
}

/** The tree, branch by branch, in tier order. */
export const TECH_TREE: Record<TechBranch, readonly TechId[]> = {
  economy: ['efficientMining', 'orbitalTrade', 'arcologyDesign', 'automatedLabs'],
  military: ['hardenedHulls', 'targetingComputers', 'cruiserDesign', 'planetaryShields'],
  expansion: ['improvedDrives', 'longRangeSensors', 'frontierMedicine', 'xenoterraforming'],
  superweapons: ['suicideBomber', 'planetaryLaser', 'atomicBomb'],
}

export const TECHS = Object.fromEntries(
  Object.entries(TECH_TREE).flatMap(([branch, ids]) =>
    ids.map((id, i) => [
      id,
      {
        branch: branch as TechBranch,
        tier: i + 1,
        cost: branch === 'superweapons' ? SUPERWEAPON_COSTS[i] : TIER_COSTS[i],
        requires: i === 0 ? (BRANCH_REQUIRES[branch as TechBranch] ?? null) : ids[i - 1],
      },
    ]),
  ),
) as Record<TechId, TechDef>

/** What each tech does (see research.ts → modifiersOf). */
export const TECH_EFFECTS = {
  /** efficientMining: extra alloys per staffed Mine. */
  mineBonus: 1,
  /** orbitalTrade: extra credits per staffed Trade Hub. */
  tradeBonus: 1,
  /** arcologyDesign: extra population cap per Habitat Dome. */
  domeBonus: 2,
  /** automatedLabs: Research Labs need no workers. */
  /** hardenedHulls: ship hull multiplier. */
  hullMultiplier: 1.2,
  /** targetingComputers: ship attack multiplier. */
  attackMultiplier: 1.2,
  /** cruiserDesign: unlocks the Cruiser (see SHIPS.cruiser.requires). */
  /** planetaryShields: planetary defense multiplier. */
  defenseMultiplier: 1.5,
  /** improvedDrives: fleet speed multiplier. */
  speedMultiplier: 1.25,
  /** longRangeSensors: extra lanes of sensor range for colonies and ships. */
  sensorBonus: 1,
  /** frontierMedicine: population of new colonies… */
  colonyStartPopulation: 2,
  /** …and extra daily growth (on top of GROWTH_RATE). */
  growthBonus: 0.01,
  /** xenoterraforming: extra habitability for these planet types. */
  habitabilityBonus: 0.2,
  terraformedTypes: ['barren', 'ice'] as readonly PlanetType[],
} as const
