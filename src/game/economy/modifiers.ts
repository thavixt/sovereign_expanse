// How finished techs and megaprojects change the rules, for one empire. Every rule that a tech affects reads
// its number from here (no imports from other simulation modules, so anything can use it).
import { COLONY_START_POPULATION, GROWTH_RATE } from '../data/economy'
import { SENSOR_RANGE } from '../data/empires'
import { SHIPS } from '../data/ships'
import { MEGAPROJECT_EFFECTS, type MegaprojectId } from '../data/megaprojects'
import { TECH_EFFECTS } from '../data/techs'
import type { Empire, PlanetType, ShipType, TechId } from '../types'

type HasTechs = Pick<Empire, 'techs'> & Partial<Pick<Empire, 'machines'>>

export interface Modifiers {
  mineBonus: number
  tradeBonus: number
  domeBonus: number
  labsNeedWorkers: boolean
  hullMultiplier: number
  attackMultiplier: number
  defenseMultiplier: number
  /** Share of max hull repaired per day when stopped outside battle, away from a Shipyard (0: none). */
  fieldRepairRate: number
  shipUpkeepMultiplier: number
  speedMultiplier: number
  /** Travel on the map only, not speed in 2D battles. */
  travelMultiplier: number
  /** Sees the whole galaxy. */
  seesAll: boolean
  /** Pays for everything in alloys, its credits frozen (money.ts). */
  paysInAlloys: boolean
  /** Its warships can bombard besieged colonies (combat/bombard.ts)… */
  lances: boolean
  /** …and its colonies can't be bombarded. */
  lanceProof: boolean
  sensorBonus: number
  colonyStartPopulation: number
  growthRate: number
  habitabilityBonus: (type: PlanetType) => number
}

export const hasTech = (empire: HasTechs, tech: TechId): boolean => empire.techs.includes(tech)

export function modifiersOf(empire: HasTechs): Modifiers {
  const has = (tech: TechId) => hasTech(empire, tech)
  const holds = (machine: MegaprojectId) => empire.machines?.includes(machine) ?? false
  const e = TECH_EFFECTS
  return {
    mineBonus: has('efficientMining') ? e.mineBonus : 0,
    tradeBonus: has('orbitalTrade') ? e.tradeBonus : 0,
    domeBonus: has('arcologyDesign') ? e.domeBonus : 0,
    labsNeedWorkers: !has('automatedLabs'),
    hullMultiplier: (has('hardenedHulls') ? e.hullMultiplier : 1) * (has('compositeArmor') ? e.armorMultiplier : 1),
    attackMultiplier: (has('targetingComputers') ? e.attackMultiplier : 1) * (has('plasmaWeapons') ? e.plasmaMultiplier : 1),
    defenseMultiplier: (has('planetaryShields') ? e.defenseMultiplier : 1) * (holds('aegis') ? MEGAPROJECT_EFFECTS.defenseMultiplier : 1),
    fieldRepairRate: has('fieldRepairs') ? e.fieldRepairRate : 0,
    shipUpkeepMultiplier: has('fleetLogistics') ? e.shipUpkeepMultiplier : 1,
    speedMultiplier: has('improvedDrives') ? e.speedMultiplier : 1,
    travelMultiplier: holds('lightspeed') ? MEGAPROJECT_EFFECTS.travelMultiplier : 1,
    seesAll: holds('deepSpaceArray'),
    paysInAlloys: holds('cryptocurrency'),
    lances: holds('orbitalLances'),
    lanceProof: holds('aegis'),
    sensorBonus: has('longRangeSensors') ? e.sensorBonus : 0,
    colonyStartPopulation: has('frontierMedicine') ? e.colonyStartPopulation : COLONY_START_POPULATION,
    growthRate: GROWTH_RATE + (has('frontierMedicine') ? e.growthBonus : 0),
    habitabilityBonus: (type) => (has('xenoterraforming') && e.terraformedTypes.includes(type) ? e.habitabilityBonus : 0),
  }
}

/** A ship's full hull for its empire (Hardened Hulls, Composite Armor). */
export const maxHull = (type: ShipType, empire: HasTechs): number => SHIPS[type].hull * modifiersOf(empire).hullMultiplier

/** A ship's daily attack for its empire (Targeting Computers, Plasma Weapons). */
export const shipAttack = (type: ShipType, empire: HasTechs): number => SHIPS[type].attack * modifiersOf(empire).attackMultiplier

/** A ship's daily upkeep in credits for its empire (Fleet Logistics). */
export const shipUpkeep = (type: ShipType, empire: HasTechs): number => SHIPS[type].upkeep * modifiersOf(empire).shipUpkeepMultiplier

/** A ship's speed in 2D battles, as lanes per day (Improved Drives). */
export const battleSpeed = (type: ShipType, empire: HasTechs): number => SHIPS[type].speed * modifiersOf(empire).speedMultiplier

/** Lanes per day of one ship type for its empire (Improved Drives, Lightspeed Travel). */
export const shipSpeed = (type: ShipType, empire: HasTechs): number => battleSpeed(type, empire) * modifiersOf(empire).travelMultiplier

/** How many lanes a ship sees (Long-Range Sensors). */
export const shipSensorRange = (type: ShipType, empire: HasTechs): number => SHIPS[type].sensorRange + modifiersOf(empire).sensorBonus

/** How many lanes a colony sees (Long-Range Sensors). */
export const colonySensorRange = (empire: HasTechs): number => SENSOR_RANGE + modifiersOf(empire).sensorBonus

/** Planetary Shields and the Aegis: multiplies a colony's whole planetary defense (base and batteries). */
export const defenseMultiplier = (empire: HasTechs): number => modifiersOf(empire).defenseMultiplier

