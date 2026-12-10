// What an empire pays with. Normally credits and alloys; an empire that pays in alloys only
// (the holder of the Cryptocurrency megaproject, `Modifiers.paysInAlloys`) pays no credits for what it builds, and alloys (ALLOYS_PER_CREDIT)
// for everything else that costs credits. Its credits are frozen, and what would earn credits
// earns it alloys. Everything that uses an empire's money goes through here.
import { ALLOYS_PER_CREDIT } from '../data/economy'
import type { Empire, EmpireId, GameMessage, GameState } from '../types'
import { modifiersOf } from './modifiers'

export interface Price {
  credits: number
  alloys: number
}

type Payer = Pick<Empire, 'techs' | 'machines'>
type Purse = Payer & Pick<Empire, 'credits' | 'alloys'>

/** It pays in alloys only, and its credits are frozen. */
export const paysInAlloys = (empire: Payer): boolean => modifiersOf(empire).paysInAlloys

/** What something built (with a price in credits and alloys) costs the empire. */
export const priceFor = (empire: Payer, { credits, alloys }: Price): Price => (paysInAlloys(empire) ? { credits: 0, alloys } : { credits, alloys })

/** What something else that costs credits (rushing, spies, merchants) costs the empire. */
export const creditPrice = (empire: Payer, credits: number): Price =>
  paysInAlloys(empire) ? { credits: 0, alloys: Math.ceil(credits * ALLOYS_PER_CREDIT) } : { credits, alloys: 0 }

/** Why the empire can't pay this, or null if it can. */
export function cantPay(empire: Purse, price: Price): GameMessage | null {
  if (price.credits > 0 && empire.credits < price.credits) return { key: 'error.notEnoughCredits', params: { cost: price.credits } }
  if (price.alloys > 0 && empire.alloys < price.alloys) return { key: 'error.notEnoughAlloys', params: { cost: price.alloys } }
  return null
}

/** The empire pays this price. */
export function charge(state: GameState, empireId: EmpireId, price: Price): GameState {
  const empire = state.empires[empireId]
  const paid = { ...empire, credits: empire.credits - price.credits, alloys: empire.alloys - price.alloys }
  return { ...state, empires: { ...state.empires, [empireId]: paid } }
}

/** The empire gets back what it paid. */
export const refund = (state: GameState, empireId: EmpireId, price: Price): GameState =>
  charge(state, empireId, { credits: -price.credits, alloys: -price.alloys })

/** The empire gets (or with a negative number, loses) credits, or their worth in alloys. */
export const earn = (state: GameState, empireId: EmpireId, credits: number): GameState =>
  charge(state, empireId, paysInAlloys(state.empires[empireId]) ? { credits: 0, alloys: -credits * ALLOYS_PER_CREDIT } : { credits: -credits, alloys: 0 })

/** What the empire can spend, in credits. Below 0 it is bankrupt. */
export const funds = (empire: Purse): number => (paysInAlloys(empire) ? empire.alloys / ALLOYS_PER_CREDIT : empire.credits)

/** How its funds change a day, in credits, given its daily change of credits and alloys. */
export const fundsChange = (empire: Payer, daily: Price): number => (paysInAlloys(empire) ? daily.alloys / ALLOYS_PER_CREDIT : daily.credits)

/** A cost in credits a day as the empire pays it: in credits, or in alloys. */
export const dailyCost = (empire: Payer, credits: number): number => (paysInAlloys(empire) ? credits * ALLOYS_PER_CREDIT : credits)
