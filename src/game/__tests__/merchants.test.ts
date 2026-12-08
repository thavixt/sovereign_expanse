import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { planOffers } from '../ai/economy'
import { validateCommand } from '../commands'
import { MERCHANT_ALLOY_PRICE, MERCHANT_ALLOYS, MERCHANT_SHIP_MARKUP, OFFER_DAYS } from '../data/events'
import { dailyIncome } from '../economy/economy'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { possibleEvents } from '../events/events'
import { createOffer, expireOffers, offerOf } from '../events/merchants'
import { Rng } from '../rng'
import { deserializeGame, serializeGame } from '../save'
import type { EmpireId, GameState, OfferKind, TradeOffer } from '../types'
import { edit, homeworld, newGame, playerFleets, run, stepMany } from './helpers'

/** A game where a merchant of `kind` waits at the player's homeworld. */
function withOffer(kind: OfferKind, empireId?: EmpireId): { s: GameState; offer: TradeOffer } {
  const base = edit(newGame(), (d) => {
    d.empires[d.playerId].alloys = 500
  })
  const who = empireId ?? base.playerId
  // Seeds until the merchant brings the wanted deal.
  for (let seed = 1; seed < 200; seed++) {
    const [offer, s] = createOffer(base, homeworld(base, who), new Rng(seed))
    if (offer.kind === kind) return { s, offer }
  }
  throw new Error(`no ${kind} offer`)
}

const accept = (_s: GameState, offer: TradeOffer) => ({ type: 'acceptOffer' as const, empireId: offer.empireId, offerId: offer.id })

describe('merchants', () => {
  it('sell a ship the empire cannot build yet, at a markup', () => {
    const { s, offer } = withOffer('ship')
    expect(offer.ship).not.toBeNull()
    const def = SHIPS[offer.ship!]
    expect(def.requires).not.toBeNull()
    expect(s.empires[s.playerId].techs).not.toContain(def.requires)
    expect(offer).toMatchObject({ credits: Math.round(MERCHANT_SHIP_MARKUP * (def.credits + def.alloys)), alloys: 0, expiresAt: s.tick + OFFER_DAYS * TICKS_PER_DAY })

    const rich = edit(s, (d) => void (d.empires[d.playerId].credits = 2000))
    const fleets = playerFleets(rich).length
    const after = run(rich, accept(rich, offer))
    expect(after.empires[s.playerId].credits).toBe(2000 - offer.credits)
    expect(playerFleets(after)).toHaveLength(fleets + 1)
    expect(playerFleets(after).at(-1)).toMatchObject({ systemId: homeworld(s).systemId, ships: [{ type: offer.ship }] })
    expect(after.offers).toEqual([])
    expect(after.log.at(-1)!.message.key).toBe('log.merchantDeal.ship')
  })

  it('trade alloys for credits both ways', () => {
    const buy = withOffer('buyAlloys')
    // Sized to the empire: days of its alloy output, in tens.
    const amount = Math.max(MERCHANT_ALLOYS.minimum, Math.round((MERCHANT_ALLOYS.days * dailyIncome(buy.s, buy.s.playerId).alloys) / 10) * 10)
    expect(buy.offer).toMatchObject({ alloys: amount, credits: Math.round(amount * MERCHANT_ALLOY_PRICE.buy) })
    const bought = run(buy.s, accept(buy.s, buy.offer)).empires[buy.s.playerId]
    expect(bought.alloys).toBe(500 + amount)
    expect(bought.credits).toBe(buy.s.empires[buy.s.playerId].credits - buy.offer.credits)

    const sell = withOffer('sellAlloys')
    expect(sell.offer).toMatchObject({ alloys: amount, credits: Math.round(amount * MERCHANT_ALLOY_PRICE.sell) })
    const sold = run(sell.s, accept(sell.s, sell.offer)).empires[sell.s.playerId]
    expect(sold.alloys).toBe(500 - amount)
    expect(sold.credits).toBe(sell.s.empires[sell.s.playerId].credits + sell.offer.credits)
  })

  it('only buy alloys from an empire that has plenty', () => {
    const poor = edit(newGame(), (d) => void (d.empires[d.playerId].alloys = 2 * MERCHANT_ALLOYS.minimum - 1))
    for (let seed = 1; seed < 50; seed++) expect(createOffer(poor, homeworld(poor), new Rng(seed))[0].kind).not.toBe('sellAlloys')
  })

  it('refuse a deal the empire cannot pay for, or one that is gone', () => {
    const { s, offer } = withOffer('ship')
    const broke = edit(s, (d) => void (d.empires[d.playerId].credits = 0))
    expect(validateCommand(broke, accept(broke, offer))?.key).toBe('error.notEnoughCredits')
    const declined = run(s, { type: 'declineOffer', empireId: s.playerId, offerId: offer.id })
    expect(declined.offers).toEqual([])
    expect(validateCommand(declined, accept(declined, offer))?.key).toBe('error.offerGone')
    // Nobody else can take it.
    const rival = s.empireOrder[1]
    expect(validateCommand(s, { type: 'acceptOffer', empireId: rival, offerId: offer.id })?.key).toBe('error.offerGone')
  })

  it('leave when their time is up, or when the colony changes hands', () => {
    const { s, offer } = withOffer('buyAlloys')
    const waited = stepMany(s, OFFER_DAYS * TICKS_PER_DAY - 1)
    expect(waited.offers).toHaveLength(1)
    const left = stepMany(waited, TICKS_PER_DAY)
    expect(left.offers).toEqual([])
    expect(left.log.some((e) => e.message.key === 'log.merchantLeft' && e.empireId === s.playerId)).toBe(true)

    const lost = edit(s, (d) => void (d.planets[offer.planetId].colony!.owner = d.empireOrder[1]))
    expect(validateCommand(lost, accept(lost, offer))?.key).toBe('error.offerGone')
    // (Directly: losing the only colony ends the game, and time with it.)
    expect(expireOffers(lost).offers).toEqual([])
    expect(expireOffers(lost).log).toEqual(lost.log)
  })

  it('come one at a time', () => {
    const { s } = withOffer('buyAlloys')
    expect(possibleEvents(newGame(), newGame().playerId).has('merchant')).toBe(true)
    expect(possibleEvents(s, s.playerId).has('merchant')).toBe(false)
  })

  it('are answered by the AI when the deal pays off', () => {
    const rival = newGame().empireOrder[1]
    const { s, offer } = withOffer('ship', rival)
    const rich = edit(s, (d) => void (d.empires[rival].credits = 5000))
    expect(offerOf(planOffers(contextFor(rich, rival)), rival)).toBeUndefined()
    expect(planOffers(contextFor(rich, rival)).empires[rival].credits).toBe(5000 - offer.credits)
    // Too poor: it lets the merchant go.
    const poor = edit(s, (d) => void (d.empires[rival].credits = 100))
    expect(offerOf(planOffers(contextFor(poor, rival)), rival)).toBeDefined()
  })

  it('are kept in saved games', () => {
    const { s, offer } = withOffer('ship')
    expect(deserializeGame(serializeGame(s))?.offers).toEqual([offer])
    expect(deserializeGame(serializeGame(edit(s, (d) => void (d.offers[0].ship = null))))).toBeNull()
  })
})
