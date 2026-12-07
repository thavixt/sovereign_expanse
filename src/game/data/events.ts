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

/** Trade windfall: credits, base plus per colony. */
export const WINDFALL_CREDITS = { base: 40, perColony: 15 } as const
/** Salvaged alloys, base plus per colony. */
export const ALLOY_CACHE = { base: 30, perColony: 10 } as const
/** A breakthrough adds this share of the current project's cost. */
export const BREAKTHROUGH_SHARE = 0.25
/** Settlers arriving at a colony with room (millions). */
export const SETTLERS_POPULATION = 1
/** The ship found adrift and taken over. */
export const DERELICT_SHIP: ShipType = 'frigate'
/** An epidemic strikes a colony of at least this population and kills this share of it. */
export const EPIDEMIC_MIN_POPULATION = 3
export const EPIDEMIC_LOSS = 0.2
/** An embezzlement needs at least this many credits and takes this share of them. */
export const EMBEZZLEMENT_MIN_CREDITS = 500
export const EMBEZZLEMENT_SHARE = 0.15

/** Solar flare: every ship in the system loses this share of its full hull (keeping at least 1 hull). */
export const SOLAR_FLARE_DAMAGE = 0.3

/** Mutiny: a ship deserts from a fleet of at least two ships this many lanes or more from every colony of its empire. */
export const MUTINY_MIN_LANES = 3

/** Ancient ruins: a rough tile is cleared (becomes plain) and these credits are found. */
export const RUINS_CREDITS = 60

/** Refugees: population arriving at a colony, even past its cap (it then shrinks back by itself). */
export const REFUGEES_POPULATION = 2

/** Merchants: a ship costs this many times its credits + alloys, in credits. */
export const MERCHANT_SHIP_MARKUP = 1.5
/** Alloys bought from a merchant, and their price in credits. */
export const MERCHANT_BUY_ALLOYS = { alloys: 100, credits: 150 } as const
/** Alloys sold to a merchant, and what it pays in credits (offered only with at least `minAlloys` in stock). */
export const MERCHANT_SELL_ALLOYS = { alloys: 100, credits: 120, minAlloys: 200 } as const
/** Days a merchant waits for an answer. */
export const OFFER_DAYS = 20
/** Ships merchants sell. */
export const MERCHANT_SHIPS: readonly ShipType[] = ['frigate', 'destroyer', 'cruiser', 'monitor', 'battleship']
