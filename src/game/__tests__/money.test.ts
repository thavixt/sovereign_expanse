import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { canAfford } from '../ai/economy'
import { validateCommand } from '../commands'
import { BUILDINGS } from '../data/buildings'
import { ALLOYS_PER_CREDIT } from '../data/economy'
import { MEGAPROJECTS } from '../data/megaprojects'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { pairKey } from '../diplomacy/relations'
import { dailyIncome, empireReport, rushCost } from '../economy/economy'
import { cantPay, charge, creditPrice, earn, funds, fundsChange, priceFor, refund } from '../economy/money'
import { missionCost } from '../espionage/missions'
import { networkCost } from '../espionage/networks'
import { createOffer, offerCost } from '../events/merchants'
import { possibleEvents } from '../events/events'
import { syncMegaprojects } from '../megaprojects/megaprojects'
import { Rng } from '../rng'
import { deserializeGame, serializeGame } from '../save'
import { updateVisibility } from '../galaxy/visibility'
import type { Command, GameState, TradeOffer } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const me = (s: GameState) => s.empires[s.playerId]
const home = (s: GameState) => homeworld(s).id
const rivalOf = (s: GameState) => s.empireOrder[1]

/** The player with these stockpiles, and no fleets. */
const game = (credits = 1000, alloys = 1000) =>
  edit(newGame({ diplomacy: true, megaprojects: true }), (d) => {
    d.fleets = {}
    Object.assign(d.empires[d.playerId], { credits, alloys })
    const [a, b] = d.empireOrder
    d.relations[pairKey(a, b)] = { status: 'peace', since: 0, truceUntil: null, lastBattle: null, captured: {}, treaty: false, declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }
  })

/** The player finishes Cryptocurrency on its homeworld. */
const crypto = (s: GameState) =>
  syncMegaprojects(s, edit(s, (d) => void d.megaprojects.push({ project: 'cryptocurrency', planetId: home(d), progress: 0, startedAt: 0, finishedAt: 0, paid: { credits: 0, alloys: 0 } })))
/** …and loses it. */
const lose = (s: GameState) => syncMegaprojects(s, { ...s, megaprojects: [] })
const rich = (credits?: number, alloys?: number) => crypto(game(credits, alloys))

const build = (s: GameState): Command => ({ type: 'build', empireId: s.playerId, planetId: home(s), tile: homeworld(s).surface.findIndex((t) => t.terrain === 'plain' && !t.building), building: 'researchLab' })
const ship = (s: GameState): Command => ({ type: 'buildShip', empireId: s.playerId, planetId: home(s), ship: 'frigate' })
const purse = (s: GameState) => [me(s).credits, me(s).alloys]

describe('prices', () => {
  it('are in credits and alloys for everyone else', () => {
    const e = me(game())
    expect(priceFor(e, BUILDINGS.mine)).toEqual({ credits: BUILDINGS.mine.credits, alloys: BUILDINGS.mine.alloys })
    expect(creditPrice(e, 100)).toEqual({ credits: 100, alloys: 0 })
    expect([funds(e), fundsChange(e, { credits: 3, alloys: 9 })]).toEqual([1000, 3])
  })

  it('are in alloys only with Cryptocurrency', () => {
    const e = me(rich())
    expect(priceFor(e, BUILDINGS.mine)).toEqual({ credits: 0, alloys: BUILDINGS.mine.alloys })
    expect(creditPrice(e, 101)).toEqual({ credits: 0, alloys: Math.ceil(101 * ALLOYS_PER_CREDIT) })
    expect([funds(e), fundsChange(e, { credits: 0, alloys: 9 })]).toEqual([1000 / ALLOYS_PER_CREDIT, 9 / ALLOYS_PER_CREDIT])
    expect(cantPay(e, { credits: 0, alloys: 1001 })?.key).toBe('error.notEnoughAlloys')
  })

  it('are charged, refunded and earned in the right money', () => {
    const price = { credits: 30, alloys: 20 }
    expect(purse(charge(game(), game().playerId, price))).toEqual([970, 980])
    expect(purse(refund(game(), game().playerId, price))).toEqual([1030, 1020])
    expect(purse(earn(game(), game().playerId, 100))).toEqual([1100, 1000])
    expect(purse(earn(rich(), game().playerId, 100))).toEqual([1000, 1000 + 100 * ALLOYS_PER_CREDIT])
  })
})

describe('with Cryptocurrency', () => {
  it('buildings and ships cost only their alloys, even with no credits at all', () => {
    const s = rich(-50)
    expect(purse(run(s, build(s)))).toEqual([-50, 1000 - BUILDINGS.researchLab.alloys])
    expect(purse(run(s, ship(s)))).toEqual([-50, 1000 - SHIPS.frigate.alloys])
    expect(validateCommand(rich(1000, 5), ship(s))?.key).toBe('error.notEnoughAlloys')
  })

  it('so does continuous production', () => {
    const s = edit(rich(0), (d) => void (d.planets[home(d)].colony!.repeatShip = 'frigate'))
    const after = stepMany(s, DAY)
    expect(homeworld(after).colony!.shipQueue).toMatchObject([{ ship: 'frigate', paid: { credits: 0, alloys: SHIPS.frigate.alloys } }])
  })

  it('so do megaprojects', () => {
    const s = edit(rich(0, 50_000), (d) => {
      d.empires[d.playerId].techs = ['longRangeSensors']
      const other = Object.values(d.planets).find((p) => !p.colony && p.type !== 'gas')!
      other.colony = { ...structuredClone(d.planets[home(d)].colony!) }
      other.surface[0] = { terrain: 'plain', building: 'researchLab', builtAt: 0 }
    })
    const taken = s.megaprojects[0].planetId
    const planetId = Object.values(s.planets).find((p) => p.colony?.owner === s.playerId && p.id !== taken)!.id
    const after = run(s, { type: 'startMegaproject', empireId: s.playerId, project: 'deepSpaceArray', planetId })
    expect(me(after).alloys).toBe(50_000 - MEGAPROJECTS.deepSpaceArray.alloys)
  })

  it('rushing costs alloys', () => {
    const s = run(rich(0), ship(rich()))
    const cost = rushCost(homeworld(s).colony!, 'ships')!
    const after = run(s, { type: 'rush', empireId: s.playerId, planetId: home(s), queue: 'ships' })
    expect(purse(after)).toEqual([0, me(s).alloys - Math.ceil(cost * ALLOYS_PER_CREDIT)])
  })

  it('spy missions cost alloys', () => {
    const s = updateVisibility(edit(rich(0), (d) => void (d.empires[d.playerId].networks[rivalOf(d)] = { funding: 'none', strength: 100, reached: 3, warnedAt: null })))
    const cost = missionCost(s, s.playerId, 'inciteUnrest')
    const after = run(s, { type: 'spyMission', empireId: s.playerId, target: rivalOf(s), mission: 'inciteUnrest', planetId: homeworld(s, rivalOf(s)).id })
    expect(purse(after)).toEqual([0, 1000 - Math.ceil(cost * ALLOYS_PER_CREDIT)])
  })

  it('what would earn or cost credits every day is in alloys, and credits stay frozen', () => {
    const plain = game()
    const s = crypto(plain)
    const before = empireReport(plain, plain.playerId)
    const report = empireReport(s, s.playerId)
    expect(report.credits).toBe(0)
    expect(report.alloys).toBeCloseTo(before.alloys + before.credits * ALLOYS_PER_CREDIT)
    const after = stepMany(s, DAY)
    expect(me(after).credits).toBe(1000)
    expect(me(after).alloys).toBeCloseTo(1000 + report.alloys)
    // Spies included.
    const spying = edit(s, (d) => void (d.empires[d.playerId].networks[rivalOf(d)] = { funding: 'high', strength: 0, reached: 0, warnedAt: null }))
    expect(empireReport(spying, s.playerId).alloys).toBeCloseTo(report.alloys - networkCost(s, rivalOf(s), 'high') * ALLOYS_PER_CREDIT)
    // Events still measure income in credits.
    expect(dailyIncome(s, s.playerId).credits).toBeCloseTo(dailyIncome(plain, s.playerId).credits)
  })

  it('bankruptcy comes of running out of alloys', () => {
    expect(me(stepMany(rich(-500), DAY)).bankrupt).toBe(false)
    const broke = stepMany(rich(5000, -500), DAY)
    expect(me(broke).bankrupt).toBe(true)
    expect(broke.log.some((e) => e.empireId === broke.playerId && e.message.key === 'log.bankrupt')).toBe(true)
  })

  it('credits can’t be given away, but gifts received are worth alloys', () => {
    const s = rich()
    const gift = (from: GameState['playerId'], to: GameState['playerId']): Command => ({ type: 'giveCredits', empireId: from, target: to, credits: 100 })
    expect(validateCommand(s, gift(s.playerId, rivalOf(s)))?.key).toBe('error.treasuryFrozen')
    expect(purse(run(s, gift(rivalOf(s), s.playerId)))).toEqual([1000, 1000 + 100 * ALLOYS_PER_CREDIT])
  })

  it('merchants only sell ships, for alloys', () => {
    const s = rich(0, 5000)
    for (let seed = 1; seed < 30; seed++) expect(createOffer(s, homeworld(s), new Rng(seed * 7919))[0].kind).toBe('ship')
    const offer: TradeOffer = { id: 1, empireId: s.playerId, planetId: home(s), kind: 'ship', ship: 'cruiser', credits: 300, alloys: 0, expiresAt: 1000 }
    const accept: Command = { type: 'acceptOffer', empireId: s.playerId, offerId: 1 }
    const waiting = (o: TradeOffer): GameState => ({ ...s, offers: [o] })
    expect(offerCost(offer, me(s))).toEqual({ credits: 0, alloys: 300 * ALLOYS_PER_CREDIT })
    expect(purse(run(waiting(offer), accept))).toEqual([0, 5000 - 300 * ALLOYS_PER_CREDIT])
    // Deals from before can't be taken: alloys for alloys would be a bargain.
    for (const kind of ['buyAlloys', 'sellAlloys'] as const) {
      expect(validateCommand(waiting({ ...offer, kind, ship: null, alloys: 100 }), accept)?.key).toBe('error.treasuryFrozen')
    }
    expect(validateCommand(waiting({ ...offer, kind: 'buyAlloys', ship: null }), { type: 'declineOffer', empireId: s.playerId, offerId: 1 })).toBeNull()
  })

  it('nobody can embezzle', () => {
    const events = (s: GameState) => [...possibleEvents(s, s.playerId).keys()]
    expect(events(game(5000))).toContain('embezzlement')
    expect(events(rich(5000))).not.toContain('embezzlement')
  })

  it('leaves other empires as they are', () => {
    const s = rich()
    const rival = rivalOf(s)
    expect(empireReport(s, rival)).toEqual(empireReport(game(), rival))
    expect(priceFor(s.empires[rival], SHIPS.frigate)).toMatchObject({ credits: SHIPS.frigate.credits })
  })

  it('a computer rival spends its alloys, not its credits', () => {
    const can = (s: GameState) => canAfford({ ...contextFor(s, s.playerId) }, SHIPS.cruiser)
    expect(can(rich(0))).toBe(true)
    expect(can(game(0))).toBe(false)
    expect(can(rich(1000, 50))).toBe(false)
  })
})

describe('cancelling', () => {
  const cancel = (s: GameState): Command => ({ type: 'cancelShip', empireId: s.playerId, planetId: home(s), index: 0 })
  const undo = (s: GameState): Command => ({ type: 'cancelConstruction', empireId: s.playerId, planetId: home(s), index: 0 })

  it('gives back what was paid, even if Cryptocurrency was gained or lost since', () => {
    for (const s of [game(), rich()]) {
      const change = s.megaprojects.length > 0 ? lose : crypto
      expect(purse(run(change(run(s, ship(s))), cancel(s)))).toEqual([1000, 1000])
      expect(purse(run(change(run(s, build(s))), undo(s)))).toEqual([1000, 1000])
    }
  })

  it('what was paid is kept in saves', () => {
    const s = run(rich(), ship(rich()))
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(deserializeGame(serializeGame(edit(s, (d) => void (d.planets[home(d)].colony!.shipQueue[0].paid = { credits: 0 } as never))))).toBeNull()
  })
})

describe('losing Cryptocurrency', () => {
  it('gives the frozen credits back', () => {
    const s = lose(rich(700))
    expect(funds(me(s))).toBe(700)
    expect(purse(run(s, ship(s)))).toEqual([700 - SHIPS.frigate.credits, 1000 - SHIPS.frigate.alloys])
  })
})
