import { describe, expect, it } from 'vitest'
import { createBattle, autoResolve } from '../../tactical/engine'
import { validateCommand } from '../commands'
import { contextFor } from '../ai/context'
import { planDiplomacy } from '../ai/diplomacy'
import { attitudeOf, attitudeWord } from '../diplomacy/attitude'
import { ATTITUDE, GIFTS, TRADE_ATTITUDE, TRADE_ATTITUDE_BONUS, TRADE_CANCELLED, TRADE_CREDITS, TRADE_PER_COLONY, CONTENT_WAR_DAYS, EXHAUSTED_WAR_DAYS, MIN_WAR_DAYS, PEACE_ATTITUDE_MIN, PROPOSAL_DAYS, TRUCE_DAYS, WAR_ATTITUDE } from '../data/diplomacy'
import { makePeace, warWeariness } from '../diplomacy/diplomacy'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { atWar, pairKey, relationOf } from '../diplomacy/relations'
import { deserializeGame, serializeGame } from '../save'
import { createGame } from '../galaxy/setup'
import { coloniesOf, isBesieged } from '../state'
import { empireReport } from '../economy/economy'
import { stepMany as realStepMany } from '../step'
import type { Command, EmpireId, FleetId, GameState, RelationStatus, ShipId, ShipType, SystemId } from '../types'
import { updateVisibility } from '../galaxy/visibility'
import { edit, homeworld, newGame, OPTIONS, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** A game with diplomacy on and no fleets. */
const diplomatic = () => edit(newGame({ diplomacy: true }), (d) => void (d.fleets = {}))

/** The two empires have met, with this status (and no truce). */
const meet = (s: GameState, a: EmpireId, b: EmpireId, status: RelationStatus, since = s.tick) =>
  edit(s, (d) => void (d.relations[pairKey(a, b)] = { status, since, truceUntil: null, lastBattle: null, captured: {}, treaty: false, declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }))

function place(s: GameState, owner: EmpireId, systemId: SystemId, types: ShipType[], id: string): GameState {
  return edit(s, (d) => {
    d.fleets[id as FleetId] = {
      id: id as FleetId,
      owner,
      ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
      systemId,
      path: [],
      progress: 0,
    }
  })
}

/** A system with no colony. */
const emptySystem = (s: GameState): SystemId =>
  (Object.keys(s.systems) as SystemId[]).find((id) => s.systems[id].planetIds.every((p) => !s.planets[p].colony))!

describe('relations', () => {
  it('begin at first contact, at peace', () => {
    const s = diplomatic()
    const rival = s.empireOrder[1]
    expect(relationOf(s, s.playerId, rival)).toBeUndefined()
    expect(atWar(s, s.playerId, rival)).toBe(false)
    const seen = updateVisibility(place(s, s.playerId, homeworld(s, rival).systemId, ['scout'], 'eyes'))
    expect(relationOf(seen, s.playerId, rival)).toMatchObject({ status: 'peace', treaty: false })
    expect(seen.log.filter((e) => e.message.key === 'log.firstContact').map((e) => e.empireId).sort()).toEqual([s.playerId, rival].sort())
  })

  it('are always war without diplomacy, and with the pirates', () => {
    const off = newGame()
    expect(atWar(off, off.playerId, off.empireOrder[1])).toBe(true)
    const s = meet(diplomatic(), diplomatic().playerId, diplomatic().empireOrder[1], 'peace')
    expect(atWar(s, s.playerId, s.empireOrder[1])).toBe(false)
    expect(atWar({ ...s, empires: { ...s.empires, ['pirates' as EmpireId]: { ...s.empires[s.playerId], pirate: true } } }, s.playerId, 'pirates' as EmpireId)).toBe(true)
  })
})

describe('declaring war', () => {
  it('needs diplomacy, a met empire at peace and no truce', () => {
    const s = diplomatic()
    const rival = s.empireOrder[1]
    const declare: Command = { type: 'declareWar', empireId: s.playerId, target: rival }
    expect(validateCommand(s, declare)?.key).toBe('error.notMet')
    expect(validateCommand(meet(s, s.playerId, rival, 'war'), declare)?.key).toBe('error.alreadyAtWar')
    expect(validateCommand(meet(newGame(), s.playerId, rival, 'peace'), declare)?.key).toBe('error.noDiplomacy')
    const truce = edit(meet(s, s.playerId, rival, 'peace'), (d) => void (d.relations[pairKey(d.playerId, rival)].truceUntil = d.tick + 10 * DAY))
    expect(validateCommand(truce, declare)).toEqual({ key: 'error.truce', params: { count: 10 } })

    const after = run(meet(s, s.playerId, rival, 'peace'), declare)
    expect(relationOf(after, s.playerId, rival)).toMatchObject({ status: 'war', since: s.tick, truceUntil: null })
    expect(after.log.filter((e) => e.message.key === 'log.warDeclared').map((e) => e.empireId).sort()).toEqual([s.playerId, rival].sort())
  })
})

describe('at peace', () => {
  it('fleets share a system without fighting', () => {
    let s = diplomatic()
    const rival = s.empireOrder[1]
    const at = emptySystem(s)
    s = place(place(meet(s, s.playerId, rival, 'peace'), s.playerId, at, ['frigate'], 'mine'), rival, at, ['frigate'], 'theirs')
    const after = stepMany(s, 2 * DAY)
    expect(after.fleets['mine' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull)
    expect(after.fleets['theirs' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull)
    expect(after.battles).toEqual({})
    // At war, the same meeting is a battle.
    const war = stepMany(edit(s, (d) => void (d.relations[pairKey(d.playerId, rival)].status = 'war')), DAY)
    expect(Object.keys(war.battles).length + war.battleReports.length).toBeGreaterThan(0)
  })

  it('colonies are not besieged and cannot be invaded or bombed', () => {
    let s = diplomatic()
    const rival = s.empireOrder[1]
    const home = homeworld(s, rival)
    s = place(meet(s, s.playerId, rival, 'peace'), s.playerId, home.systemId, ['troopTransport', 'frigate'], 'mine')
    s = edit(s, (d) => {
      d.planets[home.id].colony!.defense = 0
      d.empires[d.playerId].atomicBombs = 1
    })
    expect(isBesieged(s, s.planets[home.id])).toBe(false)
    expect(validateCommand(s, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId: home.id })?.key).toBe('error.notAtWar')
    expect(validateCommand(s, { type: 'dropAtomicBomb', empireId: s.playerId, planetId: home.id })?.key).toBe('error.notAtWar')
    // At war, the same colony is besieged.
    expect(isBesieged(meet(s, s.playerId, rival, 'war'), s.planets[home.id])).toBe(true)
  })

  it('in a battle of three, only empires at war shoot each other', () => {
    let s = diplomatic()
    const [player, a, b] = s.empireOrder
    const at = emptySystem(s)
    s = meet(meet(meet(s, player, a, 'war'), player, b, 'war'), a, b, 'peace')
    s = place(place(place(s, player, at, ['scout'], 'prey'), a, at, ['frigate'], 'a'), b, at, ['frigate'], 'b')
    const after = stepMany(s, 3 * DAY)
    expect(after.fleets['prey' as FleetId]).toBeUndefined()
    expect(after.fleets['a' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull)
    expect(after.fleets['b' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull)
    // The 2D engine leaves them alone too.
    const battle = createBattle(meet(s, player, b, 'peace'), at)
    expect(battle.units.map((u) => u.owner).sort()).toEqual([player, a].sort())
    autoResolve(battle)
    expect(battle.ended).toBe('defeat')
  })
})

describe('making peace', () => {
  it('a computer rival accepts only when war-weary', () => {
    const s = diplomatic()
    const rival = s.empireOrder[1]
    const offer: Command = { type: 'proposePeace', empireId: s.playerId, target: rival }
    const fresh = run(meet(s, s.playerId, rival, 'war'), offer)
    expect(relationOf(fresh, s.playerId, rival)?.status).toBe('war')
    expect(fresh.log.at(-1)!.message).toEqual({ key: 'log.peaceRefused', params: { empire: rival } })

    // A long war in which the player took one of its colonies: it gives in.
    const losing = edit(meet({ ...s, tick: MIN_WAR_DAYS * DAY }, s.playerId, rival, 'war', 0), (d) => {
      d.relations[pairKey(d.playerId, rival)].captured = { [d.playerId]: 1 }
      d.relations[pairKey(d.playerId, rival)].lastBattle = d.tick
    })
    const peace = run(losing, offer)
    expect(relationOf(peace, s.playerId, rival)).toMatchObject({ status: 'peace', truceUntil: losing.tick + TRUCE_DAYS * DAY })
    expect(validateCommand(peace, { type: 'declareWar', empireId: rival, target: s.playerId })?.key).toBe('error.truce')
  })

  it('lifts a siege and ends the battle', () => {
    let s = diplomatic()
    const rival = s.empireOrder[1]
    const home = homeworld(s, rival)
    s = place(meet(s, s.playerId, rival, 'war'), s.playerId, home.systemId, ['frigate', 'frigate', 'frigate'], 'mine')
    s = edit(s, (d) => void (d.planets[home.id].colony!.defense = 0))
    expect(isBesieged(s, s.planets[home.id])).toBe(true)
    const peace = meet(s, s.playerId, rival, 'peace')
    expect(isBesieged(peace, peace.planets[home.id])).toBe(false)
    const after = stepMany(peace, 2 * DAY)
    expect(after.battles).toEqual({})
    expect(after.fleets['mine' as FleetId].ships).toHaveLength(3)
  })
})

describe('diplomacy in whole games', () => {
  it('keeps the rivals’ games running and the state saveable', () => {
    let s = createGame({ ...OPTIONS, seed: 'diplomacy', diplomacy: true })
    for (let day = 0; day < 400 && !s.outcome; day += 50) {
      s = realStepMany(s, 50 * DAY, () => true)
      expect(deserializeGame(serializeGame(s))).toEqual(s)
    }
    expect(Object.keys(s.relations).length).toBeGreaterThan(0)
    const broken = edit(s, (d) => void (Object.values(d.relations)[0].status = 'friends' as never))
    expect(deserializeGame(serializeGame(broken))).toBeNull()
  })
})

describe('attitudes', () => {
  it('add up from their reasons', () => {
    let s = diplomatic()
    const [player, rival, third] = s.empireOrder
    s = edit(meet(s, player, rival, 'peace'), (d) => void (d.empires[rival].temperament = 'aggressive'))
    const reasons = (state: GameState) => Object.fromEntries(attitudeOf(state, rival, player).factors.map((f) => [f.reason, f.points]))
    expect(reasons(s)).toMatchObject({ temperament: ATTITUDE.temperament.aggressive })
    expect(reasons(meet(s, player, rival, 'war'))).toMatchObject({ atWar: ATTITUDE.atWar })
    // A common enemy.
    const common = meet(meet(s, player, third, 'war'), rival, third, 'war')
    expect(reasons(common)).toMatchObject({ commonEnemy: ATTITUDE.commonEnemy })
    // A war that ended a while ago still rankles, less and less.
    const ended = edit(s, (d) => void (d.relations[pairKey(player, rival)].warEndedAt = d.tick - (ATTITUDE.grudgeDays / 2) * DAY))
    expect(reasons({ ...ended, tick: s.tick })).toMatchObject({ grudge: ATTITUDE.grudge / 2 })
    expect(attitudeWord(-60)).toBe('hostile')
    expect(attitudeWord(0)).toBe('neutral')
    expect(attitudeWord(45)).toBe('warm')
  })

  it('remember a broken treaty: the victim most, everyone else a little', () => {
    let s = diplomatic()
    const [player, rival, third] = s.empireOrder
    s = meet(meet(s, player, rival, 'war'), player, third, 'peace')
    s = makePeace(s, player, rival)
    s = { ...s, tick: s.tick + TRUCE_DAYS * DAY }
    s = run(s, { type: 'declareWar', empireId: player, target: rival })
    expect(relationOf(s, player, rival)!.broken).toEqual([{ by: player, tick: s.tick }])
    expect(attitudeOf(s, rival, player).factors).toContainEqual({ reason: 'betrayal', points: ATTITUDE.betrayal })
    expect(attitudeOf(s, third, player).factors).toContainEqual({ reason: 'reputation', points: ATTITUDE.reputation })
    // Declaring war on an empire only met (no treaty) breaks nothing.
    const plain = run(meet(diplomatic(), player, rival, 'peace'), { type: 'declareWar', empireId: player, target: rival })
    expect(relationOf(plain, player, rival)!.broken).toEqual([])
  })
})

describe('computer rivals', () => {
  /** A rival at peace with the player, with a strong fleet and a known, weakly held colony of the player's. */
  function ready(temperament: 'aggressive' | 'peaceful') {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    const home = homeworld(s, player)
    s = meet(s, player, rival, 'peace')
    s = place(s, rival, homeworld(s, rival).systemId, Array(10).fill('cruiser'), 'armada')
    s = edit(s, (d) => {
      d.tick = 200 * DAY
      d.empires[rival].temperament = temperament
      d.ai[rival].colonies[home.id] = { systemId: home.systemId, owner: player, population: 4, defense: 10, tick: d.tick }
    })
    return { s, player, rival }
  }
  const declared = (s: GameState, rival: EmpireId, player: EmpireId) => relationOf(planDiplomacy(contextFor(s, rival)), rival, player)?.status

  it('declare war on an empire they dislike enough, once their fleets are ready', () => {
    // Aggressive, sharing a border and land-hungry: low enough.
    const hostile = ready('aggressive')
    const low = edit(hostile.s, (d) => {
      for (const p of Object.values(d.planets)) if (!p.colony) p.ruin = 'irradiated'
    })
    expect(attitudeOf(low, hostile.rival, hostile.player).attitude).toBeLessThanOrEqual(WAR_ATTITUDE.aggressive)
    expect(declared(low, hostile.rival, hostile.player)).toBe('war')
    // Not during a truce, nor when it likes them, nor before its first attack day.
    const truce = edit(low, (d) => void (d.relations[pairKey(hostile.player, hostile.rival)].truceUntil = d.tick + DAY))
    expect(declared(truce, hostile.rival, hostile.player)).toBe('peace')
    const calm = ready('peaceful')
    expect(declared(calm.s, calm.rival, calm.player)).toBe('peace')
    expect(declared({ ...low, tick: 10 * DAY }, hostile.rival, hostile.player)).toBe('peace')
  })

  it('offer the player peace when war-weary, and the player can answer', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet({ ...s, tick: MIN_WAR_DAYS * DAY }, player, rival, 'war', 0), (d) => {
      d.relations[pairKey(player, rival)].captured = { [player]: 2 }
      d.relations[pairKey(player, rival)].lastBattle = d.tick
    })
    const offered = planDiplomacy(contextFor(s, rival))
    expect(offered.proposals).toMatchObject([{ from: rival, to: player, kind: 'peace', expiresAt: s.tick + PROPOSAL_DAYS * DAY }])
    expect(offered.log.at(-1)).toMatchObject({ empireId: player, message: { key: 'log.peaceProposed' } })
    // Not again right away.
    expect(planDiplomacy(contextFor(offered, rival)).proposals).toHaveLength(1)
    const id = offered.proposals[0].id
    const accepted = run(offered, { type: 'answerProposal', empireId: player, proposalId: id, accept: true })
    expect(relationOf(accepted, player, rival)?.status).toBe('peace')
    expect(accepted.proposals).toEqual([])
    const refused = run(offered, { type: 'answerProposal', empireId: player, proposalId: id, accept: false })
    expect(relationOf(refused, player, rival)?.status).toBe('war')
    expect(refused.log.at(-1)).toMatchObject({ empireId: rival, message: { key: 'log.peaceRefused' } })
    // Unanswered, it lapses.
    expect(stepMany(offered, PROPOSAL_DAYS * DAY).proposals).toEqual([])
  })

  it('refuse peace from an empire they loathe, however weary', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet({ ...s, tick: 1000 * DAY }, player, rival, 'war', 0), (d) => {
      d.relations[pairKey(player, rival)].captured = { [player]: 2 }
      d.relations[pairKey(player, rival)].lastBattle = d.tick
      d.relations[pairKey(player, rival)].broken = [{ by: player, tick: d.tick }]
    })
    expect(attitudeOf(s, rival, player).attitude).toBeLessThanOrEqual(PEACE_ATTITUDE_MIN)
    expect(relationOf(run(s, { type: 'proposePeace', empireId: player, target: rival }), player, rival)?.status).toBe('war')
  })

  it('tire of long wars: content with gains, or exhausted', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    const war = (days: number, captured: Partial<Record<EmpireId, number>>) =>
      edit(meet({ ...s, tick: days * DAY }, player, rival, 'war', 0), (d) => {
        d.relations[pairKey(player, rival)].captured = captured
        d.relations[pairKey(player, rival)].lastBattle = d.tick
      })
    s = edit(s, (d) => void (d.ai[rival].threats = {}))
    expect(warWeariness(war(CONTENT_WAR_DAYS - 1, { [rival]: 1 }), rival, player)).toBeNull()
    expect(warWeariness(war(CONTENT_WAR_DAYS, { [rival]: 1 }), rival, player)).toBe('content')
    expect(warWeariness(war(EXHAUSTED_WAR_DAYS - 1, {}), rival, player)).toBeNull()
    expect(warWeariness(war(EXHAUSTED_WAR_DAYS, {}), rival, player)).toBe('exhausted')
  })
})

describe('trade and gifts', () => {
  it('an agreement pays both sides every day, until war ends it', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet(s, player, rival, 'peace'), (d) => void (d.empires[rival].temperament = 'peaceful'))
    expect(attitudeOf(s, rival, player).attitude).toBeGreaterThanOrEqual(TRADE_ATTITUDE.accept)
    const signed = run(s, { type: 'proposeTrade', empireId: player, target: rival })
    expect(relationOf(signed, player, rival)?.trade).toBe(true)
    const income = TRADE_CREDITS + TRADE_PER_COLONY * coloniesOf(s, rival).length
    expect(empireReport(signed, player).trade).toBe(income)
    expect(empireReport(signed, player).credits).toBeCloseTo(empireReport(s, player).credits + income)
    expect(attitudeOf(signed, rival, player).factors).toContainEqual({ reason: 'trade', points: TRADE_ATTITUDE_BONUS })
    expect(validateCommand(signed, { type: 'proposeTrade', empireId: player, target: rival })?.key).toBe('error.alreadyTrading')
    // War ends it.
    const war = run({ ...signed, tick: signed.tick + 1 }, { type: 'declareWar', empireId: player, target: rival })
    expect(relationOf(war, player, rival)?.trade).toBe(false)
    expect(empireReport(war, player).trade).toBe(0)
  })

  it('a rival that dislikes you turns it down; ending one sours it', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet(s, player, rival, 'peace'), (d) => void (d.empires[rival].temperament = 'aggressive'))
    const refused = run(s, { type: 'proposeTrade', empireId: player, target: rival })
    expect(relationOf(refused, player, rival)?.trade).toBe(false)
    expect(refused.log.at(-1)!.message).toEqual({ key: 'log.tradeRefused', params: { empire: rival } })
    const trading = edit(s, (d) => void (d.relations[pairKey(player, rival)].trade = true))
    const ended = run(trading, { type: 'cancelTrade', empireId: player, target: rival })
    expect(relationOf(ended, player, rival)).toMatchObject({ trade: false, tradeCancelled: { by: player, tick: s.tick } })
    expect(attitudeOf(ended, rival, player).factors).toContainEqual({ reason: 'tradeCancelled', points: TRADE_CANCELLED.points })
  })

  it('gifts move credits and warm attitudes, fading with time', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet(s, player, rival, 'peace'), (d) => void (d.empires[player].credits = 1000))
    expect(validateCommand(s, { type: 'giveCredits', empireId: player, target: rival, credits: 5000 })?.key).toBe('error.notEnoughCredits')
    expect(validateCommand(s, { type: 'giveCredits', empireId: player, target: rival, credits: 0 })?.key).toBe('error.invalidAmount')
    const given = run(s, { type: 'giveCredits', empireId: player, target: rival, credits: 200 })
    expect(given.empires[player].credits).toBe(800)
    expect(given.empires[rival].credits).toBe(s.empires[rival].credits + 200)
    expect(attitudeOf(given, rival, player).factors).toContainEqual({ reason: 'gifts', points: 200 / GIFTS.creditsPerPoint })
    const later = { ...given, tick: given.tick + (GIFTS.days / 2) * DAY }
    expect(attitudeOf(later, rival, player).factors).toContainEqual({ reason: 'gifts', points: 200 / GIFTS.creditsPerPoint / 2 })
  })

  it('a rival that likes the player offers trade', () => {
    let s = diplomatic()
    const [player, rival] = s.empireOrder
    s = edit(meet(s, player, rival, 'peace'), (d) => {
      d.empires[rival].temperament = 'peaceful'
      d.relations[pairKey(player, rival)].gifts = [{ from: player, credits: 400, tick: d.tick }]
    })
    expect(attitudeOf(s, rival, player).attitude).toBeGreaterThanOrEqual(TRADE_ATTITUDE.offer)
    const offered = planDiplomacy(contextFor(s, rival))
    expect(offered.proposals).toMatchObject([{ from: rival, to: player, kind: 'trade' }])
    const accepted = run(offered, { type: 'answerProposal', empireId: player, proposalId: offered.proposals[0].id, accept: true })
    expect(relationOf(accepted, player, rival)?.trade).toBe(true)
    expect(deserializeGame(serializeGame(accepted))).toEqual(accepted)
  })
})
