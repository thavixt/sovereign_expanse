import type { ShipType, TechId } from '../types'

/** Light ships are small and nimble, heavy ones big; some ships deal bonus damage to one size. */
export type ShipSize = 'light' | 'heavy'

/** Damage multipliers by target: enemy light ships, enemy heavy ships, planetary defense. */
export interface DamageVs {
  light: number
  heavy: number
  planet: number
}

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
  size: ShipSize
  /** Its attack is multiplied by these against each kind of target (1 = plain). */
  damageVs: DamageVs
}

const PLAIN: DamageVs = { light: 1, heavy: 1, planet: 1 }

export const SHIPS: Record<ShipType, ShipDef> = {
  scout: { credits: 20, alloys: 10, days: 5, hull: 10, attack: 0, speed: 0.5, upkeep: 0.2, sensorRange: 2, requires: null, size: 'light', damageVs: PLAIN },
  colonyShip: { credits: 80, alloys: 60, days: 15, hull: 20, attack: 0, speed: 0.2, upkeep: 0.5, sensorRange: 1, requires: null, size: 'heavy', damageVs: PLAIN },
  // Cheap and many: its torpedoes hit big ships hardest.
  frigate: { credits: 40, alloys: 40, days: 10, hull: 40, attack: 8, speed: 0.3, upkeep: 0.5, sensorRange: 1, requires: null, size: 'light', damageVs: { light: 1, heavy: 1.5, planet: 1 } },
  // The escort: quick guns that shred light ships.
  destroyer: { credits: 60, alloys: 50, days: 12, hull: 55, attack: 10, speed: 0.35, upkeep: 0.7, sensorRange: 1, requires: 'destroyerDesign', size: 'light', damageVs: { light: 2, heavy: 1, planet: 1 } },
  cruiser: { credits: 90, alloys: 100, days: 20, hull: 120, attack: 20, speed: 0.2, upkeep: 1.2, sensorRange: 1, requires: 'cruiserDesign', size: 'heavy', damageVs: PLAIN },
  // A siege ship: its heavy guns break planetary defenses, but it is clumsy against ships.
  monitor: { credits: 80, alloys: 90, days: 18, hull: 100, attack: 14, speed: 0.2, upkeep: 1, sensorRange: 1, requires: 'siegeMonitors', size: 'heavy', damageVs: { light: 0.5, heavy: 0.5, planet: 3 } },
  battleship: { credits: 220, alloys: 260, days: 35, hull: 400, attack: 50, speed: 0.15, upkeep: 3, sensorRange: 1, requires: 'battleshipDesign', size: 'heavy', damageVs: PLAIN },
  troopTransport: { credits: 50, alloys: 40, days: 10, hull: 30, attack: 0, speed: 0.25, upkeep: 0.5, sensorRange: 1, requires: null, size: 'light', damageVs: PLAIN },
  suicideBomber: { credits: 60, alloys: 40, days: 8, hull: 10, attack: 0, speed: 0.5, upkeep: 0.3, sensorRange: 1, requires: 'suicideBomber', size: 'light', damageVs: PLAIN },
  planetCracker: { credits: 200, alloys: 200, days: 30, hull: 80, attack: 0, speed: 0.15, upkeep: 2, sensorRange: 1, requires: 'planetaryLaser', size: 'heavy', damageVs: PLAIN },
}

/** How much of its attack a ship deals to a target: an enemy ship of some type, or planetary defense. */
export const damageAgainst = (attacker: ShipType, target: ShipType | 'planet'): number =>
  SHIPS[attacker].damageVs[target === 'planet' ? 'planet' : SHIPS[target].size]

/** The kinds of target a ship's damage can be multiplied against. */
export const DAMAGE_TARGETS = ['light', 'heavy', 'planet'] as const satisfies readonly (keyof DamageVs)[]

/** A ship type's damage bonuses (and penalties): every target its attack is not plain against. None if unarmed. */
export const damageBonuses = (type: ShipType): { target: keyof DamageVs; value: number }[] =>
  SHIPS[type].attack > 0
    ? DAMAGE_TARGETS.filter((target) => SHIPS[type].damageVs[target] !== 1).map((target) => ({ target, value: SHIPS[type].damageVs[target] }))
    : []

/** Superweapon ships an empire may build per game. */
export const SHIP_LIMITS: Partial<Record<ShipType, number>> = { suicideBomber: 3, planetCracker: 3 }

/** Atomic bombs the Atomic Bomb research gives. */
export const ATOMIC_BOMBS = 3
