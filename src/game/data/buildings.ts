import type { BuildingType } from '../types'

export interface BuildingDef {
  credits: number
  alloys: number
  days: number
  /** Population needed to staff it. */
  workers: number
  /** At most this many per colony (Infinity: no limit). */
  maxPerColony: number
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  habitatDome: { credits: 40, alloys: 20, days: 10, workers: 0, maxPerColony: Infinity },
  mine: { credits: 30, alloys: 10, days: 8, workers: 1, maxPerColony: Infinity },
  tradeHub: { credits: 40, alloys: 15, days: 8, workers: 1, maxPerColony: Infinity },
  researchLab: { credits: 50, alloys: 20, days: 12, workers: 1, maxPerColony: Infinity },
  shipyard: { credits: 80, alloys: 40, days: 20, workers: 1, maxPerColony: 1 },
  defenseBattery: { credits: 60, alloys: 40, days: 15, workers: 1, maxPerColony: Infinity },
}

/** Daily output of one staffed building (before research bonuses). */
export const BUILDING_OUTPUT = {
  habitatDomeHousing: 3,
  mineAlloys: 1.5,
  mineAlloysOnOre: 2.25,
  tradeHubCredits: 3,
  researchLabResearch: 2,
  defenseBatteryDefense: 20,
} as const

/** Credits per building per day. */
export const BUILDING_UPKEEP = 0.5

/**
 * Adjacency bonuses: a working building next to (sharing a side with) at least one finished
 * building of the `next` type gets `bonus` more output a day (alloys, credits, research or
 * defense, by building). Once per building, however many such neighbours it has.
 */
export const ADJACENCY: Record<BuildingType, { next: BuildingType; bonus: number } | null> = {
  mine: { next: 'mine', bonus: 0.5 },
  tradeHub: { next: 'habitatDome', bonus: 1 },
  researchLab: { next: 'researchLab', bonus: 1 },
  defenseBattery: { next: 'defenseBattery', bonus: 10 },
  habitatDome: null,
  shipyard: null,
}
