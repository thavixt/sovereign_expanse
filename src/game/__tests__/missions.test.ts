import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { planEspionage } from '../ai/espionage'
import { observe } from '../ai/memory'
import { applyCommand, validateCommand } from '../commands'
import { ESPIONAGE_ATTITUDE, TRADE_ATTITUDE_BONUS } from '../data/diplomacy'
import { AGITATION_DAYS, ALERT_DAYS, CAUGHT_STRENGTH, COUNTER_INTEL, MISSIONS, MISSION_CAUGHT, MISSION_SUCCESS, NETWORK_GROWTH, STEAL_SHARE, SUSPICION_DAYS, type SpyFunding, type SpyMission } from '../data/espionage'
import { MORALE } from '../data/morale'
import { SHIPS } from '../data/ships'
import { TECHS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { attitudeOf } from '../diplomacy/attitude'
import { pairKey } from '../diplomacy/relations'
import { colonyReport, empireReport } from '../economy/economy'
import { caughtSpying, dailyEspionage } from '../espionage/espionage'
import { missionCost, missionOdds } from '../espionage/missions'
import { counterIntelCost } from '../espionage/networks'
import { secede } from '../events/unrest'
import { updateVisibility } from '../galaxy/visibility'
import { deserializeGame, serializeGame } from '../save'
import type { Command, EmpireId, GameState, RelationStatus } from '../types'
import { edit, homeworld, newGame, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** The player spies on the first rival with a network of this strength, with credits to spare. */
function game(strength = 100, status: RelationStatus = 'peace'): GameState {
  const s = edit(newGame({ diplomacy: true }), (d) => {
    d.fleets = {}
    const [me, rival] = d.empireOrder
    d.relations[pairKey(me, rival)] = { status, since: 0, truceUntil: null, lastBattle: null, captured: {}, treaty: status === 'peace', declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }
    d.empires[me].credits = 5000
    d.empires[me].networks[rival] = { funding: 'low', strength, reached: 3, warnedAt: null }
  })
  return updateVisibility(s)
}

const rivalOf = (s: GameState) => s.empireOrder[1]
const target = (s: GameState) => homeworld(s, rivalOf(s))
const strengthOf = (s: GameState) => s.empires[s.playerId].networks[rivalOf(s)]!.strength
const order = (s: GameState, mission: SpyMission): Command => ({
  type: 'spyMission',
  empireId: s.playerId,
  target: rivalOf(s),
  mission,
  ...(mission === 'stealResearch' ? {} : { planetId: target(s).id }),
})
const keys = (s: GameState, empireId: EmpireId) => s.log.filter((e) => e.empireId === empireId).map((e) => e.message.key)
const withCounter = (s: GameState, counterIntel: SpyFunding) => edit(s, (d) => void (d.empires[rivalOf(d)].counterIntel = counterIntel))

/** Runs the mission with one RNG state after another until it ends with this log entry for the player, caught or not. */
function runUntil(s: GameState, mission: SpyMission, outcome: string, caught: boolean): GameState {
  expect(validateCommand(s, order(s, mission))).toBeNull()
  for (let rng = 1; rng < 500; rng++) {
    const after = applyCommand({ ...s, rng: rng * 7919 }, order(s, mission))
    const mine = keys(after, s.playerId)
    if (mine.includes(`log.mission.${outcome}`) && mine.includes('log.ourSpiesCaught') === caught) return after
  }
  throw new Error(`${mission} never ended in ${outcome}`)
}

describe('spy missions', () => {
  it('need strength, credits, something to steal and no alert', () => {
    const reason = (s: GameState, mission: SpyMission) => validateCommand(s, order(s, mission))?.key
    for (const mission of ['sabotage', 'inciteUnrest'] as const) {
      expect(reason(game(MISSIONS[mission].needs - 1), mission)).toBe('error.networkTooWeak')
      expect(reason(game(MISSIONS[mission].needs), mission)).toBeUndefined()
    }
    expect(reason(edit(game(), (d) => void (d.empires[d.playerId].credits = 10)), 'sabotage')).toBe('error.notEnoughCredits')
    expect(reason(edit(game(), (d) => void (d.empires[rivalOf(d)].alertUntil = d.tick + 1)), 'sabotage')).toBe('error.onAlert')
    expect(reason(game(), 'stealResearch')).toBe('error.nothingToSteal')
    // Not a superweapon, even one it could research.
    const superweapon = edit(game(), (d) => {
      d.empires[rivalOf(d)].techs = ['suicideBomber']
      d.empires[d.playerId].techs = ['hardenedHulls', 'targetingComputers']
    })
    expect(reason(superweapon, 'stealResearch')).toBe('error.nothingToSteal')
  })

  it('on a colony need one of theirs, in sight', () => {
    const s = game()
    const on = (planetId: string) => validateCommand(s, { ...order(s, 'sabotage'), planetId } as Command)?.key
    expect(on(homeworld(s).id)).toBe('error.notTheirColony')
    expect(on(homeworld(s, s.empireOrder[2]).id)).toBe('error.colonyNotSeen')
    const unseen = edit(s, (d) => void (d.empires[d.playerId].knowledge[target(d).systemId] = 'explored'))
    expect(validateCommand(unseen, order(s, 'sabotage'))?.key).toBe('error.colonyNotSeen')
    const bare = edit(s, (d) => {
      for (const t of d.planets[target(d).id].surface) t.building = null
    })
    expect(validateCommand(bare, order(s, 'sabotage'))?.key).toBe('error.nothingToSabotage')
  })

  it('use up strength and credits and raise the alarm, even when they fail', () => {
    const s = game()
    const after = runUntil(s, 'sabotage', 'failed', false)
    expect(strengthOf(after)).toBe(100 - MISSIONS.sabotage.uses)
    expect(after.empires[s.playerId].credits).toBe(5000 - missionCost(s, s.playerId, 'sabotage'))
    expect(after.empires[rivalOf(s)].alertUntil).toBe(s.tick + ALERT_DAYS * DAY)
    expect(target(after)).toEqual(target(s))
  })

  it('steal research on the current project, never finishing it', () => {
    let s = edit(game(), (d) => {
      d.empires[rivalOf(d)].techs = ['efficientMining', 'hardenedHulls']
      d.empires[d.playerId].researching = 'hardenedHulls'
    })
    const { cost } = TECHS.hardenedHulls
    expect(runUntil(s, 'stealResearch', 'stealResearch', false).empires[s.playerId].researchProgress).toEqual({ hardenedHulls: STEAL_SHARE * cost })
    s = edit(s, (d) => void (d.empires[d.playerId].researchProgress = { hardenedHulls: cost - 2 }))
    const after = runUntil(s, 'stealResearch', 'stealResearch', false)
    expect(after.empires[s.playerId].researchProgress.hardenedHulls).toBe(cost - 1)
    expect(after.empires[s.playerId].techs).toEqual([])
  })

  it('sabotage a building, never a Shipyard, or the ship being built', () => {
    const s = edit(game(), (d) => void (d.planets[target(d).id].colony!.shipQueue = [{ ship: 'frigate', daysLeft: 2 }]))
    const count = (x: GameState, yards: boolean) => target(x).surface.filter((t) => t.building && (t.building === 'shipyard') === yards).length
    const wrecked = runUntil(s, 'sabotage', 'sabotageBuilding', false)
    expect(count(wrecked, false)).toBe(count(s, false) - 1)
    expect(count(wrecked, true)).toBe(count(s, true))
    expect(target(runUntil(s, 'sabotage', 'sabotageShip', false)).colony!.shipQueue[0].daysLeft).toBe(SHIPS.frigate.days)
  })

  it('incite unrest, which wears off and doesn’t outlast the owner', () => {
    const s = game()
    const after = runUntil(s, 'inciteUnrest', 'inciteUnrest', false)
    const agitators = (x: GameState) => colonyReport(x, target(x)).moraleFactors.find((f) => f.reason === 'agitators')?.points
    expect(agitators(after)).toBe(MORALE.agitators)
    expect(agitators({ ...after, tick: after.tick + AGITATION_DAYS * DAY })).toBeUndefined()
    expect(secede(after, target(after), s.playerId).planets[target(s).id].colony!.agitatedUntil).toBeNull()
  })

  it('tell the victim, but not by whom unless caught', () => {
    const s = game()
    const quiet = runUntil(s, 'inciteUnrest', 'inciteUnrest', false)
    const told = quiet.log.filter((e) => e.empireId === rivalOf(s))
    expect(told.map((e) => e.message.key)).toContain('log.agentsStruck.inciteUnrest')
    expect(JSON.stringify(told.filter((e) => e.message.key.startsWith('log.agentsStruck')))).not.toContain(`"empire":`)
    expect(keys(quiet, rivalOf(s))).not.toContain('log.spiesCaught')
    expect(quiet.relations).toEqual(s.relations)

    const loud = runUntil(s, 'inciteUnrest', 'inciteUnrest', true)
    expect(keys(loud, rivalOf(s))).toContain('log.spiesCaught')
    expect(strengthOf(loud)).toBe(100 - MISSIONS.inciteUnrest.uses - CAUGHT_STRENGTH)
    // It isn't an act of war, and the treaty stands.
    expect(loud.relations[pairKey(s.playerId, rivalOf(s))]).toMatchObject({ status: 'peace', treaty: true, incidents: [{ by: s.playerId }] })
  })

  it('have odds that follow strength and the target’s defense, within limits', () => {
    const odds = (s: GameState) => missionOdds(s, s.playerId, rivalOf(s), 'sabotage')
    const s = game(MISSIONS.sabotage.needs)
    expect(odds(s)).toMatchObject({ success: MISSION_SUCCESS.base, caughtIfDone: MISSION_CAUGHT.base, caughtIfFailed: MISSION_CAUGHT.base + MISSION_CAUGHT.failed })
    expect(odds(game(MISSIONS.sabotage.needs + 10)).success).toBeCloseTo(MISSION_SUCCESS.base + 10 * MISSION_SUCCESS.perStrength)
    const guarded = odds(withCounter(s, 'high'))
    expect(guarded.success).toBeCloseTo(MISSION_SUCCESS.base - COUNTER_INTEL.high.defense)
    expect(guarded.caughtIfDone).toBeCloseTo(MISSION_CAUGHT.base + COUNTER_INTEL.high.defense)
    expect(odds(game(10_000)).success).toBe(MISSION_SUCCESS.max)
  })
})

describe('counter-intelligence', () => {
  it('slows networks, costs credits, and goes unpaid when broke', () => {
    const s = game(10)
    expect(strengthOf(dailyEspionage(withCounter(s, 'none')))).toBeCloseTo(10 + NETWORK_GROWTH.low.perDay)
    expect(strengthOf(dailyEspionage(withCounter(s, 'high')))).toBeCloseTo(10 + NETWORK_GROWTH.low.perDay * COUNTER_INTEL.high.growth)
    const rival = rivalOf(s)
    expect(empireReport(withCounter(s, 'high'), rival).espionage).toBe(counterIntelCost(s, rival, 'high'))
    const broke = stepMany(edit(withCounter(s, 'high'), (d) => void (d.empires[rival].credits = -1000)), DAY)
    expect(broke.empires[rival].counterIntel).toBe('none')
  })

  it('uncovers networks now and then', () => {
    let s = withCounter(game(100), 'high')
    const unwatched = withCounter(s, 'none')
    expect(dailyEspionage(unwatched).rng).toBe(unwatched.rng)
    for (let day = 0; day < 2000 && s.log.every((e) => e.message.key !== 'log.spiesCaught'); day++) s = dailyEspionage(s)
    expect(keys(s, rivalOf(s))).toContain('log.spiesCaught')
  })

  it('has its target suspect a network that could strike, and names it when well funded', () => {
    const s = game(39.9)
    expect(keys(dailyEspionage(s), rivalOf(s))).toContain('log.agentsSuspected')
    const named = dailyEspionage(withCounter(s, 'high')).log.find((e) => e.message.key === 'log.agentsSuspectedFrom')
    expect(named).toMatchObject({ empireId: rivalOf(s), message: { params: { empire: s.playerId } } })
    // Not again for a while.
    const lately = edit(s, (d) => void (d.empires[d.playerId].networks[rivalOf(d)]!.warnedAt = 0))
    expect(keys(dailyEspionage(lately), rivalOf(s))).not.toContain('log.agentsSuspected')
    expect(keys(dailyEspionage({ ...lately, tick: SUSPICION_DAYS * DAY }), rivalOf(s))).toContain('log.agentsSuspected')
  })
})

describe('being caught', () => {
  it('sours the victim for a while, up to a limit', () => {
    const points = (s: GameState) => attitudeOf(s, rivalOf(s), s.playerId).factors.find((f) => f.reason === 'espionage')?.points
    let s = game()
    expect(points(s)).toBeUndefined()
    s = caughtSpying(s, s.playerId, rivalOf(s))
    expect(points(s)).toBe(ESPIONAGE_ATTITUDE.points)
    expect(points({ ...s, tick: s.tick + ESPIONAGE_ATTITUDE.days * DAY })).toBeUndefined()
    for (let i = 0; i < 5; i++) s = caughtSpying(s, s.playerId, rivalOf(s))
    expect(points(s)).toBe(ESPIONAGE_ATTITUDE.min)
    expect(-ESPIONAGE_ATTITUDE.points).toBeGreaterThanOrEqual(TRADE_ATTITUDE_BONUS)
  })
})

describe('computer rivals', () => {
  /** The rival has a network on the player, in a game old enough for missions. */
  function plotting(status: RelationStatus, strength: number, funding: SpyFunding = 'low') {
    const s = edit(game(0, status), (d) => {
      const rival = rivalOf(d)
      d.tick = 500 * DAY
      d.empires[rival].credits = 5000
      d.empires[rival].temperament = 'balanced'
      d.empires[rival].networks[d.playerId] = { funding, strength, reached: 3, warnedAt: null }
      d.planets[homeworld(d, rival).id].colony!.population = 40
    })
    return observe(updateVisibility(s), rivalOf(s))
  }
  const plan = (s: GameState) => keys(planEspionage(contextFor(s, rivalOf(s))), rivalOf(s)).filter((k) => k.startsWith('log.mission'))

  it('strike enemies, not empires they get on with, and not early on', () => {
    const war = plotting('war', 55)
    expect(plan(war)).toHaveLength(1)
    expect(plan(plotting('peace', 55))).toEqual([])
    expect(plan({ ...war, tick: 10 * DAY })).toEqual([])
    expect(plan(edit(war, (d) => void (d.empires[rivalOf(d)].credits = 450)))).toEqual([])
  })

  it('answer a strike with more counter-intelligence', () => {
    const s = plotting('peace', 0)
    const counter = (x: GameState) => planEspionage(contextFor(x, rivalOf(x))).empires[rivalOf(x)].counterIntel
    expect(counter(s)).toBe('low')
    expect(counter(edit(s, (d) => void (d.empires[rivalOf(d)].alertUntil = d.tick + DAY)))).toBe('high')
    expect(counter(edit(s, (d) => void (d.empires[rivalOf(d)].credits = 50)))).toBe('none')
  })
})

describe('saves', () => {
  it('keep it all, and refuse damage', () => {
    let s = runUntil(withCounter(game(), 'low'), 'inciteUnrest', 'inciteUnrest', true)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    const bad = (change: (d: GameState) => void) => deserializeGame(serializeGame(edit(s, change)))
    expect(bad((d) => void (d.empires[d.playerId].counterIntel = 'lots' as SpyFunding))).toBeNull()
    expect(bad((d) => void (d.empires[rivalOf(d)].alertUntil = -1))).toBeNull()
    expect(bad((d) => void (d.planets[target(d).id].colony!.agitatedUntil = -1))).toBeNull()
    expect(bad((d) => void (d.relations[pairKey(d.playerId, rivalOf(d))].incidents[0].by = 'x' as EmpireId))).toBeNull()
    s = game()
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })
})
