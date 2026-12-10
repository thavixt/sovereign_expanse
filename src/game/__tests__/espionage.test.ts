import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { planEspionage } from '../ai/espionage'
import { validateCommand } from '../commands'
import { AI_SPY_CREDITS, HIGH_FUNDING_COST, INTEL_LEVELS, NETWORK_COST, NETWORK_GROWTH, type SpyFunding } from '../data/espionage'
import { TICKS_PER_DAY } from '../data/time'
import { empireReport } from '../economy/economy'
import { dailyEspionage } from '../espionage/espionage'
import { networkCost } from '../espionage/networks'
import { updateVisibility, visibilityInputsChanged } from '../galaxy/visibility'
import { deserializeGame, serializeGame } from '../save'
import { coloniesOf } from '../state'
import { step as realStep } from '../step'
import type { EmpireId, FleetId, GameState, RelationStatus, ShipId, SystemId } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** A game with diplomacy on, no fleets, and the first two empires met. */
const game = () => meet(edit(newGame({ diplomacy: true }), (d) => void (d.fleets = {})), 1)

/** The player (or `a`) has met rival number `i`. */
const meet = (s: GameState, i: number, status: RelationStatus = 'peace', a: EmpireId = s.playerId) =>
  relate(s, a, s.empireOrder[i], status)
function relate(s: GameState, a: EmpireId, b: EmpireId, status: RelationStatus): GameState {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`
  return edit(s, (d) => {
    d.relations[key] = { status, since: s.tick, truceUntil: null, lastBattle: null, captured: {}, treaty: false, declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }
  })
}

const network = (s: GameState, strength: number, funding: SpyFunding = 'low', target = s.empireOrder[1], owner = s.playerId) =>
  edit(s, (d) => void (d.empires[owner].networks[target] = { funding, strength, reached: 0, warnedAt: null }))

const strengthOf = (s: GameState) => s.empires[s.playerId].networks[s.empireOrder[1]]?.strength

describe('spy networks', () => {
  it('need diplomacy and a living empire already met', () => {
    const s = game()
    const fund = (target: EmpireId) => ({ type: 'fundNetwork', empireId: s.playerId, target, funding: 'low' }) as const
    expect(validateCommand(s, fund(s.empireOrder[1]))).toBeNull()
    expect(validateCommand(s, fund(s.empireOrder[2]))?.key).toBe('error.notMet')
    expect(validateCommand(s, fund(s.playerId))?.key).toBe('error.notFound')
    expect(validateCommand(meet(newGame(), 1), fund(s.empireOrder[1]))?.key).toBe('error.noDiplomacy')
    const out = edit(s, (d) => void (d.empires[d.empireOrder[1]].eliminatedAt = 0))
    expect(validateCommand(out, fund(s.empireOrder[1]))?.key).toBe('error.eliminated')
  })

  it('grow with their funding up to its limit, and wither without', () => {
    const s = game()
    const rival = s.empireOrder[1]
    const funded = run(s, { type: 'fundNetwork', empireId: s.playerId, target: rival, funding: 'low' })
    expect(strengthOf(stepMany(funded, 4 * DAY))).toBeCloseTo(4 * NETWORK_GROWTH.low.perDay)
    expect(strengthOf(dailyEspionage(network(s, 10, 'high')))).toBeCloseTo(10 + NETWORK_GROWTH.high.perDay)
    expect(strengthOf(dailyEspionage(network(s, 50, 'low')))).toBe(50)
    expect(strengthOf(dailyEspionage(network(s, 60, 'low')))).toBe(59.5)
    expect(strengthOf(dailyEspionage(network(s, 100, 'high')))).toBe(100)
    expect(strengthOf(dailyEspionage(network(s, 10, 'none')))).toBe(9.5)
    expect(dailyEspionage(network(s, 0.5, 'none')).empires[s.playerId].networks).toEqual({})
  })

  it('cost credits every day, more the bigger the target', () => {
    const s = game()
    const rival = s.empireOrder[1]
    const low = NETWORK_COST.base + NETWORK_COST.perColony * coloniesOf(s, rival).length
    expect(networkCost(s, rival, 'low')).toBe(low)
    expect(networkCost(s, rival, 'high')).toBe(low * HIGH_FUNDING_COST)
    const before = empireReport(s, s.playerId).credits
    const report = empireReport(network(s, 0, 'high'), s.playerId)
    expect(report.espionage).toBe(low * HIGH_FUNDING_COST)
    expect(report.credits).toBeCloseTo(before - low * HIGH_FUNDING_COST)
  })

  it('go unpaid when the treasury is empty', () => {
    const s = edit(network(game(), 20, 'high'), (d) => void (d.empires[d.playerId].credits = -1000))
    const after = stepMany(s, DAY)
    expect(after.empires[s.playerId].networks[s.empireOrder[1]]).toMatchObject({ funding: 'none', strength: 19.5 })
    expect(after.log.filter((e) => e.message.key === 'log.spiesUnpaid').map((e) => e.empireId)).toEqual([s.playerId])
  })

  it('are gone once either empire is eliminated', () => {
    const s = network(game(), 20)
    for (const id of [s.playerId, s.empireOrder[1]]) {
      expect(dailyEspionage(edit(s, (d) => void (d.empires[id].eliminatedAt = 1))).empires[s.playerId].networks).toEqual({})
    }
  })
})

describe('intel', () => {
  const home = (s: GameState) => homeworld(s, s.empireOrder[1]).systemId
  const sees = (s: GameState, id: SystemId) => updateVisibility(s).empires[s.playerId].knowledge[id] === 'visible'
  /** The rival has a Scout in flight, far from everyone. */
  const withScout = (s: GameState) => {
    const systems = Object.values(s.systems).filter((sys) => sys.planetIds.every((p) => !s.planets[p].colony))
    const from = systems.find((sys) => !updateVisibility(s).empires[s.playerId].knowledge[sys.id])!
    const id = 'spied' as FleetId
    const fleet = { id, owner: s.empireOrder[1], ships: [{ id: 'spied-0' as ShipId, type: 'scout' as const, hull: 10 }], systemId: from.id, path: [from.neighbours[0]], progress: 0.5 }
    return { s: edit(s, (d) => void (d.fleets[id] = fleet)), ends: [from.id, from.neighbours[0]] }
  }

  it('shows the target’s colonies, then its fleets, and no longer once the network withers', () => {
    const { s, ends } = withScout(game())
    expect(sees(s, home(s))).toBe(false)
    expect(sees(network(s, INTEL_LEVELS[1] - 1), home(s))).toBe(false)
    const colonies = network(s, INTEL_LEVELS[1])
    expect(sees(colonies, home(s))).toBe(true)
    expect(sees(colonies, ends[0])).toBe(false)
    const fleets = network(s, INTEL_LEVELS[2])
    for (const id of ends) expect(sees(fleets, id)).toBe(true)
    const lost = edit(updateVisibility(colonies), (d) => void (d.empires[d.playerId].networks = {}))
    expect(updateVisibility(lost).empires[s.playerId].knowledge[home(s)]).toBe('explored')
  })

  it('is recomputed when its level changes, not with every bit of strength', () => {
    const s = game()
    // Everything else stays the same object, as in the game.
    const at = (strength: number): GameState => ({ ...s, empires: network(s, strength).empires })
    const same = (a: GameState, b: GameState) => {
      const empires = { ...b.empires }
      for (const id of s.empireOrder) empires[id] = { ...empires[id], techs: a.empires[id].techs }
      return !visibilityInputsChanged(a, { ...b, empires })
    }
    expect(same(at(20), at(21))).toBe(true)
    expect(same(at(39), at(40))).toBe(false)
    expect(same(at(40), s)).toBe(false)
  })

  it('is announced once per level', () => {
    const s = game()
    const gained = (x: GameState) => x.log.filter((e) => e.message.key.startsWith('log.intelGained')).map((e) => e.message.key)
    const up = dailyEspionage(network(s, 14.9))
    expect(gained(up)).toEqual(['log.intelGained.1'])
    const again = dailyEspionage(edit(up, (d) => void (d.empires[d.playerId].networks[s.empireOrder[1]]!.strength = 14.9)))
    expect(gained(again)).toHaveLength(1)
  })
})

describe('computer rivals', () => {
  /** The first rival has these credits, and people enough to pay taxes. */
  const rich = (s: GameState, credits = 1000) =>
    edit(s, (d) => {
      d.empires[d.empireOrder[1]].credits = credits
      d.planets[homeworld(s, s.empireOrder[1]).id].colony!.population = 40
    })
  const plan = (s: GameState) => planEspionage(contextFor(s, s.empireOrder[1]))
  const funded = (s: GameState) =>
    Object.entries(s.empires[s.empireOrder[1]].networks).filter(([, n]) => n!.funding !== 'none').map(([id, n]) => [id, n!.funding])

  it('spy on one empire, an enemy first, and stay with it', () => {
    let s = rich(game())
    const [player, me, other] = s.empireOrder
    s = relate(s, me, other, 'war')
    s = plan(s)
    expect(funded(s)).toEqual([[other, 'low']])
    // The enemy makes peace; someone else is liked less now, but the network is kept.
    const peace = relate(s, me, other, 'peace')
    expect(funded(plan(peace))).toEqual([[other, 'low']])
    // War with the player: it turns to them.
    expect(funded(plan(relate(peace, me, player, 'war')))).toEqual([[player, 'low']])
    // Never a trade partner.
    const trading = edit(relate(peace, me, player, 'peace'), (d) => {
      for (const r of Object.values(d.relations)) r.trade = true
    })
    expect(funded(plan(trading))).toEqual([])
  })

  it('spend by what they have', () => {
    const s = game()
    expect(funded(plan(rich(s, AI_SPY_CREDITS.low - 1)))).toEqual([])
    const low = plan(rich(s, AI_SPY_CREDITS.low))
    expect(funded(low)).toEqual([[s.playerId, 'low']])
    expect(funded(plan(rich(low, AI_SPY_CREDITS.low * AI_SPY_CREDITS.keep)))).toEqual([[s.playerId, 'low']])
    expect(funded(plan(rich(low, 0)))).toEqual([])
  })

  it('do nothing without diplomacy', () => {
    const s = rich(meet(newGame(), 1))
    expect(plan(s)).toBe(s)
  })
})

describe('in a long game', () => {
  it('saves round-trip, sight stays right and the same seed plays the same game', () => {
    const play = () => {
      let s = newGame({ seed: 'spies', galaxySize: 'small', rivals: 2, diplomacy: true })
      for (let tick = 0; tick < 400 * DAY && !s.outcome; tick++) {
        s = realStep(s, () => true)
        if (tick % 7 === 0) expect(updateVisibility(s), `tick ${s.tick}`).toBe(s)
      }
      return s
    }
    const s = play()
    expect(Object.values(s.empires).some((e) => Object.keys(e.networks).length > 0)).toBe(true)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(play()).toEqual(s)
  })

  it('damaged networks are refused', () => {
    const s = network(game(), 20)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    const bad = (change: Record<string, unknown>) =>
      deserializeGame(serializeGame(edit(s, (d) => void Object.assign(d.empires[d.playerId].networks[d.empireOrder[1]]!, change))))
    expect(bad({ strength: 101 })).toBeNull()
    expect(bad({ funding: 'lots' })).toBeNull()
    expect(bad({ reached: -1 })).toBeNull()
  })
})
