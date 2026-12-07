// Random events: small surprises, good and bad, that happen to every empire (the computer
// rivals too) now and then. Rules in events.ts.
import type { RandomEvent, ShipType } from '../types'

/** Chance per empire per day that an event happens (about one every 50 days). */
export const EVENT_CHANCE = 0.02
/** No events before this day, so every empire gets going first. */
export const EVENT_GRACE_DAYS = 30

/** How likely each event is, among those that can happen to the empire right now. */
export const EVENT_WEIGHTS: Record<RandomEvent, number> = {
  oreDiscovery: 3,
  tradeWindfall: 3,
  alloyCache: 3,
  breakthrough: 2,
  settlers: 3,
  derelictShip: 1,
  epidemic: 2,
  meteorStrike: 2,
  embezzlement: 2,
  merchant: 3,
  solarFlare: 2,
  mutiny: 2,
  ancientRuins: 2,
  refugees: 2,
  pirateRaid: 6,
}

/** Events shown as warnings in the event log. */
export const BAD_EVENTS: readonly RandomEvent[] = ['epidemic', 'meteorStrike', 'embezzlement', 'solarFlare', 'mutiny', 'pirateRaid']

// Amounts follow the empire's size, so events matter late in a game too: days of its daily
// income (tax, building credits and trade) or alloy output, never less than a minimum.

/** Trade windfall: this many days of income in credits (at least `minimum`). */
export const WINDFALL = { days: 3, minimum: 40 } as const
/** Salvaged alloys: this many days of alloy output (at least `minimum`). */
export const ALLOY_CACHE = { days: 5, minimum: 30 } as const
/** A breakthrough adds this share of the current project's cost. */
export const BREAKTHROUGH_SHARE = 0.25
/** Settlers arriving at a colony with room (millions): this share of its population cap (at least `minimum`). */
export const SETTLERS = { shareOfCap: 0.1, minimum: 1 } as const
/** A derelict is the best of these warships the empire can build (the first needs no tech). */
export const DERELICT_SHIPS: readonly ShipType[] = ['frigate', 'destroyer', 'cruiser', 'battleship']
/** An epidemic strikes a colony of at least this population and kills this share of it. */
export const EPIDEMIC_MIN_POPULATION = 3
export const EPIDEMIC_LOSS = 0.2
/** An embezzlement needs at least this many credits and takes this share of them… */
export const EMBEZZLEMENT_MIN_CREDITS = 500
export const EMBEZZLEMENT_SHARE = 0.15
/** …but never more than this many days of income (at least `minimum` credits), so a full treasury isn't gutted. */
export const EMBEZZLEMENT_CAP = { days: 10, minimum: 75 } as const

/** Solar flare: every ship in the system loses this share of its full hull (keeping at least 1 hull). */
export const SOLAR_FLARE_DAMAGE = 0.3

/** Mutiny: a ship deserts from a fleet of at least two ships this many lanes or more from every colony of its empire. */
export const MUTINY_MIN_LANES = 3

/** Ancient ruins: a rough tile is cleared (becomes plain) and relics worth this many days of income are found (at least `minimum`). */
export const RUINS = { days: 2, minimum: 60 } as const

/** Refugees: population arriving at a colony, even past its cap (it then shrinks back by itself): this share of the cap, at least `minimum`. */
export const REFUGEES = { shareOfCap: 0.15, minimum: 2 } as const

/** Merchants: a ship costs this many times its credits + alloys, in credits. */
export const MERCHANT_SHIP_MARKUP = 1.5
/** Alloys a merchant trades: this many days of the empire's alloy output (at least `minimum`), rounded to tens. */
export const MERCHANT_ALLOYS = { days: 10, minimum: 100 } as const
/** Credits per alloy: what a merchant asks for its alloys, and what it pays for the empire's (offered only with twice the amount in stock). */
export const MERCHANT_ALLOY_PRICE = { buy: 1.5, sell: 1.2 } as const
/** Days a merchant waits for an answer. */
export const OFFER_DAYS = 20
/** Ships merchants sell. */
export const MERCHANT_SHIPS: readonly ShipType[] = ['frigate', 'destroyer', 'cruiser', 'monitor', 'battleship']
