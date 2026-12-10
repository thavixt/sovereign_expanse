import type { PlanetType, TechId } from '../types'

export const TECH_BRANCHES = ['economy', 'military', 'shipbuilding', 'expansion', 'superweapons'] as const
export type TechBranch = (typeof TECH_BRANCHES)[number]

/** Research cost by tier (economy and expansion have 4 tiers, military 6). */
export const TIER_COSTS = [60, 150, 300, 500, 800, 1200] as const
/** The shipbuilding branch: each tier unlocks a ship or helps a fleet, so it starts dearer. */
export const SHIPBUILDING_COSTS = [150, 300, 500, 800, 1500] as const
/** The superweapons cost more, by their own tiers (1–3). */
export const SUPERWEAPON_COSTS = [300, 500, 800] as const
/** Research cost by branch and tier. */
export const BRANCH_COSTS: Record<TechBranch, readonly number[]> = {
  economy: TIER_COSTS,
  military: TIER_COSTS,
  shipbuilding: SHIPBUILDING_COSTS,
  expansion: TIER_COSTS,
  superweapons: SUPERWEAPON_COSTS,
}
/** A branch's first tier normally needs nothing; these need a tech from another branch. */
export const BRANCH_REQUIRES: Partial<Record<TechBranch, TechId>> = { shipbuilding: 'hardenedHulls', superweapons: 'targetingComputers' }

export interface TechDef {
  branch: TechBranch
  /** 1–6. Each tier needs the one before it in the same branch. */
  tier: number
  cost: number
  requires: TechId | null
}

/** The tree, branch by branch, in tier order. */
export const TECH_TREE: Record<TechBranch, readonly TechId[]> = {
  economy: ['efficientMining', 'orbitalTrade', 'arcologyDesign', 'automatedLabs'],
  military: ['hardenedHulls', 'targetingComputers', 'planetaryShields', 'compositeArmor', 'plasmaWeapons', 'fieldRepairs'],
  shipbuilding: ['destroyerDesign', 'cruiserDesign', 'siegeMonitors', 'fleetLogistics', 'battleshipDesign'],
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
        cost: BRANCH_COSTS[branch as TechBranch][i],
        requires: i === 0 ? (BRANCH_REQUIRES[branch as TechBranch] ?? null) : ids[i - 1],
      },
    ]),
  ),
) as Record<TechId, TechDef>

/** What each tech does (see research.ts → modifiersOf). */
export const TECH_EFFECTS = {
  /** efficientMining: extra alloys per staffed Mine. */
  mineBonus: 0.5,
  /** orbitalTrade: extra credits per staffed Trade Hub. */
  tradeBonus: 1,
  /** arcologyDesign: extra population cap per Habitat Dome. */
  domeBonus: 2,
  /** automatedLabs: Research Labs need no workers. */
  /** hardenedHulls: ship hull multiplier. */
  hullMultiplier: 1.2,
  /** targetingComputers: ship attack multiplier. */
  attackMultiplier: 1.2,
  /** planetaryShields: planetary defense multiplier. */
  defenseMultiplier: 1.5,
  /** compositeArmor: a further ship hull multiplier (on top of Hardened Hulls). */
  armorMultiplier: 1.25,
  /** plasmaWeapons: a further ship attack multiplier (on top of Targeting Computers). */
  plasmaMultiplier: 1.25,
  /** fieldRepairs: share of max hull repaired per day when stopped outside battle, anywhere. */
  fieldRepairRate: 0.05,
  /** destroyerDesign, cruiserDesign, siegeMonitors, battleshipDesign: unlock ships (see SHIPS[…].requires). */
  /** fleetLogistics: ship upkeep multiplier. */
  shipUpkeepMultiplier: 0.75,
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
