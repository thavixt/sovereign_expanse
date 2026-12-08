// Rough combat strength, for comparing forces: √(total attack × total hull). Doubling a
// fleet doubles its strength, and a fleet with no guns has none.
import { PLANET_ATTACK_PER_DEFENSE } from '../data/combat'
import { SHIPS } from '../data/ships'
import { shipAttack } from '../economy/modifiers'
import type { Fleet, GameState, Ship, ShipType } from '../types'

export const isWarship = (type: ShipType): boolean => SHIPS[type].attack > 0

/** Strength of a group of ships (all of one empire, whose techs apply). */
export function shipsStrength(state: GameState, ships: readonly Ship[], owner: Fleet['owner']): number {
  const empire = state.empires[owner]
  let attack = 0
  let hull = 0
  for (const ship of ships) {
    attack += shipAttack(ship.type, empire)
    hull += ship.hull
  }
  return Math.sqrt(attack * hull)
}

export const fleetStrength = (state: GameState, fleet: Fleet): number => shipsStrength(state, fleet.ships, fleet.owner)

export const fleetsStrength = (state: GameState, fleets: readonly Fleet[]): number => {
  // Strength isn't additive per fleet (√ of a product), so pool the ships first.
  if (fleets.length === 0) return 0
  return shipsStrength(state, fleets.flatMap((f) => f.ships), fleets[0].owner)
}

/** A colony's strength from its planetary defense (it shoots back with a share of it). */
export const colonyStrength = (defense: number): number => Math.sqrt(defense * PLANET_ATTACK_PER_DEFENSE * defense)
