// Pirate raiders (a random event): a pirate fleet appears near an empire's space, raids its
// weakest colony nearby and leaves after a while. Rules in pirates.ts.
import type { EmpireId, ShipType } from '../types'

/** The pirates' pseudo-empire: in `state.empires` (fleets need an owner) but never in `empireOrder`. */
export const PIRATE_ID = 'pirates' as EmpireId
/** Their colour on the map and in battles (0xRRGGBB). */
export const PIRATE_COLOR = 0x9f1239
/** No raids before this day. */
export const PIRATE_START_DAY = 120
/** A raid appears this many lanes from one of the victim's colonies (at least, at most). */
export const PIRATE_SPAWN_LANES = { min: 2, max: 3 } as const
/** A raid's strength in points: base + day ÷ daysPerPoint, up to max. */
export const PIRATE_POINTS = { base: 3, daysPerPoint: 100, max: 20 } as const
/** Ships pirates use, what each costs in points, and from which day. */
export const PIRATE_SHIPS: readonly { type: ShipType; points: number; fromDay: number }[] = [
  { type: 'frigate', points: 1, fromDay: 0 },
  { type: 'destroyer', points: 1.5, fromDay: 300 },
  { type: 'cruiser', points: 3, fromDay: 500 },
]
/** They raid colonies at most this many lanes from where they appeared (or now are). */
export const PIRATE_RANGE = 4
/** Days a raid lasts before the pirates slip away. */
export const PIRATE_STAY_DAYS = 40
/** Credits a besieged colony's owner loses per day, per unit of population. */
export const PLUNDER_PER_POP = 2
/** Credits paid for every pirate ship destroyed, to each empire that fought them. */
export const PIRATE_BOUNTY = 40
