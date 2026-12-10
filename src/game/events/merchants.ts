// Merchants (a random event): a trader docks at one of an empire's colonies with one deal,
// a ship or alloys for credits, or credits for alloys, and waits OFFER_DAYS for an answer
// ('acceptOffer' / 'declineOffer'). At most one per empire at a time.
import {
  MERCHANT_ALLOY_PRICE,
  MERCHANT_ALLOYS,
  MERCHANT_SHIP_MARKUP,
  MERCHANT_SHIPS,
  OFFER_DAYS,
} from '../data/events'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { charge, creditPrice, earn, paysInAlloys, refund, type Price } from '../economy/money'
import { dailyIncome } from '../economy/economy'
import type { Rng } from '../rng'
import { addFleet, logEvent, newShips } from '../state'
import type { Empire, EmpireId, GameState, OfferKind, Planet, TradeOffer } from '../types'

/** The empire's open offer, if a merchant is waiting. */
export const offerOf = (state: GameState, empireId: EmpireId): TradeOffer | undefined => state.offers.find((o) => o.empireId === empireId)

/** What accepting costs the empire. */
export const offerCost = (offer: TradeOffer, empire: Empire): Price =>
  offer.kind === 'sellAlloys' ? { credits: 0, alloys: offer.alloys } : creditPrice(empire, offer.credits)

/** Days until the merchant leaves (at least 1 while it is there). */
export const offerDaysLeft = (tick: number, offer: TradeOffer): number => Math.max(1, Math.ceil((offer.expiresAt - tick) / TICKS_PER_DAY))

/** A merchant docks at `planet` with a deal for its owner (picked from those that make sense). */
export function createOffer(state: GameState, planet: Planet, rng: Rng): [TradeOffer, GameState] {
  const empire = state.empires[planet.colony!.owner]
  // Alloy deals sized to the empire: days of its alloy output, in tens.
  const alloys = Math.max(MERCHANT_ALLOYS.minimum, Math.round((MERCHANT_ALLOYS.days * dailyIncome(state, empire.id).alloys) / 10) * 10)
  // An empire with no use for credits can only be sold ships.
  const kinds: OfferKind[] = paysInAlloys(empire) ? ['ship'] : ['ship', 'buyAlloys']
  if (!paysInAlloys(empire) && empire.alloys >= 2 * alloys) kinds.push('sellAlloys')
  const kind = rng.pick(kinds)
  const base = { id: state.nextId, empireId: empire.id, planetId: planet.id, kind, expiresAt: state.tick + OFFER_DAYS * TICKS_PER_DAY }
  let offer: TradeOffer
  if (kind === 'ship') {
    // Preferably a ship the empire can't build yet.
    const locked = MERCHANT_SHIPS.filter((t) => SHIPS[t].requires !== null && !empire.techs.includes(SHIPS[t].requires))
    const ship = rng.pick(locked.length > 0 ? locked : MERCHANT_SHIPS)
    offer = { ...base, ship, credits: Math.round(MERCHANT_SHIP_MARKUP * (SHIPS[ship].credits + SHIPS[ship].alloys)), alloys: 0 }
  } else {
    const price = kind === 'buyAlloys' ? MERCHANT_ALLOY_PRICE.buy : MERCHANT_ALLOY_PRICE.sell
    offer = { ...base, ship: null, credits: Math.round(alloys * price), alloys }
  }
  return [offer, { ...state, nextId: state.nextId + 1, offers: [...state.offers, offer] }]
}

const withoutOffer = (state: GameState, id: number): GameState => ({ ...state, offers: state.offers.filter((o) => o.id !== id) })

/** Takes the deal (already validated): pays, gets the goods, and the merchant leaves. */
export function acceptOffer(state: GameState, id: number): GameState {
  const offer = state.offers.find((o) => o.id === id)!
  const empire = state.empires[offer.empireId]
  let s = charge(withoutOffer(state, id), empire.id, offerCost(offer, empire))
  if (offer.kind === 'sellAlloys') s = earn(s, empire.id, offer.credits)
  if (offer.kind === 'buyAlloys') s = refund(s, empire.id, { credits: 0, alloys: offer.alloys })
  const planet = s.planets[offer.planetId]
  if (offer.ship) {
    const [ships, s1] = newShips(s, [offer.ship], empire.id)
    s = addFleet(s1, empire.id, planet.systemId, ships)[1]
  }
  const params = { planet: planet.id, kind: offer.kind, credits: offer.credits, alloys: offer.alloys, ...(offer.ship ? { ship: offer.ship } : {}) }
  return logEvent(s, empire.id, { key: `log.merchantDeal.${offer.kind}`, params }, planet.systemId)
}

export const declineOffer = withoutOffer

/** Daily: merchants whose time is up, or whose colony changed hands, leave. */
export function expireOffers(state: GameState): GameState {
  let s = state
  for (const offer of state.offers) {
    const planet = s.planets[offer.planetId]
    const lost = planet.colony?.owner !== offer.empireId
    if (!lost && offer.expiresAt > s.tick) continue
    s = withoutOffer(s, offer.id)
    if (!lost) s = logEvent(s, offer.empireId, { key: 'log.merchantLeft', params: { planet: planet.id } }, planet.systemId)
  }
  return s
}
