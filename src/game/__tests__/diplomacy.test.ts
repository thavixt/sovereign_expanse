import { describe, expect, it } from 'vitest'
import { createBattle, autoResolve } from '../../tactical/engine'
import { validateCommand } from '../commands'
import { MIN_WAR_DAYS, TRUCE_DAYS } from '../data/diplomacy'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { atWar, pairKey, relationOf } from '../relations'
import { deserializeGame, serializeGame } from '../save'
import { createGame } from '../setup'
import { isBesieged } from '../state'
import { stepMany as realStepMany } from '../step'
import type { Command, EmpireId, FleetId, GameState, RelationStatus, ShipId, ShipType, SystemId } from '../types'
import { updateVisibility } from '../visibility'
import { edit, homeworld, newGame, OPTIONS, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** A game with diplomacy on and no fleets. */
const diplomatic = () => edit(newGame({ diplomacy: true }), (d) => void (d.fleets = {}))

/** The two empires have met, with this status (and no truce). */
const meet = (s: GameState, a: EmpireId, b: EmpireId, status: RelationStatus, since = s.tick) =>
  edit(s, (d) => void (d.relations[pairKey(a, b)] = { status, since, truceUntil: null, lastBattle: null, captured: {} }))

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
  it('begin at first contact, at war (stage 1)', () => {
    const s = diplomatic()
    const rival = s.empireOrder[1]
    expect(relationOf(s, s.playerId, rival)).toBeUndefined()
    const seen = updateVisibility(place(s, s.playerId, homeworld(s, rival).systemId, ['scout'], 'eyes'))
    expect(relationOf(seen, s.playerId, rival)?.status).toBe('war')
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
