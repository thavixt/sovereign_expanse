// Parameters for each tech's effect text (`techEffect.<id>`), from the game's numbers.
import { ATOMIC_BOMBS, SHIP_LIMITS } from '../../game/data/ships'
import { TECH_EFFECTS } from '../../game/data/techs'
import type { TechId } from '../../game/types'

const percent = (multiplier: number) => Math.round((multiplier - 1) * 100)

export const TECH_EFFECT_PARAMS: Record<TechId, Record<string, number>> = {
  efficientMining: { value: TECH_EFFECTS.mineBonus },
  orbitalTrade: { value: TECH_EFFECTS.tradeBonus },
  arcologyDesign: { value: TECH_EFFECTS.domeBonus },
  automatedLabs: {},
  hardenedHulls: { value: percent(TECH_EFFECTS.hullMultiplier) },
  targetingComputers: { value: percent(TECH_EFFECTS.attackMultiplier) },
  cruiserDesign: {},
  planetaryShields: { value: percent(TECH_EFFECTS.defenseMultiplier) },
  improvedDrives: { value: percent(TECH_EFFECTS.speedMultiplier) },
  longRangeSensors: { value: TECH_EFFECTS.sensorBonus },
  frontierMedicine: { value: TECH_EFFECTS.colonyStartPopulation, growth: Math.round(TECH_EFFECTS.growthBonus * 100) },
  xenoterraforming: { value: Math.round(TECH_EFFECTS.habitabilityBonus * 100) },
  suicideBomber: { limit: SHIP_LIMITS.suicideBomber! },
  planetaryLaser: { limit: SHIP_LIMITS.planetCracker! },
  atomicBomb: { value: ATOMIC_BOMBS },
}
