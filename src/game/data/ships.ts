import type { ShipType, TechId } from '../types'

export interface ShipDef {
  credits: number
  alloys: number
  days: number
  hull: number
  attack: number
  /** Lanes per day. */
  speed: number
  /** Credits per day. */
  upkeep: number
  /** Lanes away this ship sees. */
  sensorRange: number
  /** Needs this tech before it can be built. */
  requires: TechId | null
}

export const SHIPS: Record<ShipType, ShipDef> = {
  scout: { credits: 20, alloys: 10, days: 5, hull: 10, attack: 0, speed: 0.5, upkeep: 0.2, sensorRange: 2, requires: null },
  colonyShip: { credits: 80, alloys: 60, days: 15, hull: 20, attack: 0, speed: 0.2, upkeep: 0.5, sensorRange: 1, requires: null },
  frigate: { credits: 40, alloys: 40, days: 10, hull: 40, attack: 8, speed: 0.3, upkeep: 0.5, sensorRange: 1, requires: null },
  cruiser: { credits: 90, alloys: 100, days: 20, hull: 120, attack: 20, speed: 0.2, upkeep: 1.2, sensorRange: 1, requires: 'cruiserDesign' },
  troopTransport: { credits: 50, alloys: 40, days: 10, hull: 30, attack: 0, speed: 0.25, upkeep: 0.5, sensorRange: 1, requires: null },
  suicideBomber: { credits: 60, alloys: 40, days: 8, hull: 10, attack: 0, speed: 0.5, upkeep: 0.3, sensorRange: 1, requires: 'suicideBomber' },
  planetCracker: { credits: 200, alloys: 200, days: 30, hull: 80, attack: 0, speed: 0.15, upkeep: 2, sensorRange: 1, requires: 'planetaryLaser' },
}

/** Superweapon ships an empire may build per game. */
export const SHIP_LIMITS: Partial<Record<ShipType, number>> = { suicideBomber: 3, planetCracker: 3 }

/** Atomic bombs the Atomic Bomb research gives. */
export const ATOMIC_BOMBS = 3
