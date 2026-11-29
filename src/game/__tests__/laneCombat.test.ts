import { describe, expect, it } from 'vitest'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { deserializeGame, serializeGame } from '../save'
import type { EmpireId, FleetId, GameState, ShipId, ShipType, SystemId } from '../types'
import { edit, newGame, stepMany } from './helpers'

/**
 * Two fleets heading for each other along one lane: the player's from `a` to `b`, the
 * rival's from `b` to `a` (or from `a` too, with `sameDirection`).
 */
function headOn(mine: ShipType[], theirs: ShipType[], options: { sameOwner?: boolean; theirsAt?: number } = {}) {
  const base = newGame()
  const rival = base.empireOrder[1]
  // A lane between two systems without colonies.
  const free = (id: SystemId) => base.systems[id].planetIds.every((p) => !base.planets[p].colony)
  const a = (Object.keys(base.systems) as SystemId[]).find((id) => free(id) && base.systems[id].neighbours.some(free))!
  const b = base.systems[a].neighbours.find(free)!
  const s = edit(base, (d) => {
    d.fleets = {}
    const add = (id: string, owner: EmpireId, types: ShipType[], from: SystemId, to: SystemId, progress: number) => {
      d.fleets[id as FleetId] = {
        id: id as FleetId,
        owner,
        ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
        systemId: from,
        path: [to],
        progress,
      }
    }
    add('mine', d.playerId, mine, a, b, 0)
    add('theirs', options.sameOwner ? d.playerId : rival, theirs, b, a, options.theirsAt ?? 0)
  })
  return { s, a, b, rival }
}

/** Where a fleet is along the lane from `a` (0) to `b` (1). */
const along = (s: GameState, id: string, a: SystemId) => {
  const f = s.fleets[id as FleetId]
  return f.systemId === a ? f.progress : 1 - f.progress
}

describe('battles on hyperlanes', () => {
  it('stops hostile fleets that meet in flight, at the meeting point', () => {
    const { s, a } = headOn(['frigate', 'frigate'], ['frigate'])
    // Frigates do 0.3 lanes a day each: they meet halfway after about 1.7 days.
    const met = stepMany(s, 20)
    expect(met.laneBattles).toHaveLength(1)
    const battle = met.laneBattles[0]
    expect(battle.lane.fleetIds.sort()).toEqual(['mine', 'theirs'])
    expect(along(met, 'mine', a)).toBeCloseTo(battle.lane.at)
    expect(along(met, 'theirs', a)).toBeCloseTo(battle.lane.at)
    expect(battle.lane.at).toBeGreaterThan(0.4)
    expect(battle.lane.at).toBeLessThan(0.6)
    // Engaged fleets hold their position.
    const later = stepMany(met, 3)
    expect(along(later, 'mine', a)).toBeCloseTo(battle.lane.at)
  })

  it('fights a round a day until one side is gone, then the winner carries on', () => {
    const { s, a, b, rival } = headOn(['frigate', 'frigate', 'frigate'], ['frigate'])
    let state = stepMany(s, 20)
    expect(state.log.some((e) => e.empireId === state.playerId && e.message.key === 'log.laneBattleStarted')).toBe(true)
    state = stepMany(state, TICKS_PER_DAY * 10)
    expect(state.laneBattles).toEqual([])
    expect(state.fleets['theirs' as FleetId]).toBeUndefined()
    expect(state.empires[rival].shipsLost).toBe(1)
    const report = state.battleReports.at(-1)!
    expect([a, b]).toContain(report.systemId)
    expect(report.outcomes).toEqual(['victory', 'defeat'])
    // The survivors resume their trip.
    state = stepMany(state, TICKS_PER_DAY * 10)
    expect(state.fleets['mine' as FleetId]).toMatchObject({ systemId: b, path: [] })
  })

  it('lets unarmed fleets pass each other, and never stops fleets of the same empire', () => {
    const unarmed = headOn(['scout'], ['colonyShip'])
    expect(stepMany(unarmed.s, 30).laneBattles).toEqual([])
    const friends = headOn(['frigate'], ['frigate'], { sameOwner: true })
    expect(stepMany(friends.s, 30).laneBattles).toEqual([])
  })

  it('catches an unarmed fleet that meets an armed enemy', () => {
    const { s } = headOn(['frigate'], ['troopTransport'])
    expect(stepMany(s, 30).laneBattles).toHaveLength(1)
  })

  it('brings in a fleet that reaches a battle already going on', () => {
    const { s, a } = headOn(['frigate'], ['cruiser'])
    let state = stepMany(s, 20)
    expect(state.laneBattles).toHaveLength(1)
    // A second fleet of the player's comes down the same lane.
    state = edit(state, (d) => {
      d.fleets['late' as FleetId] = {
        id: 'late' as FleetId,
        owner: d.playerId,
        ships: [{ id: 'late-0' as ShipId, type: 'frigate', hull: 40 }],
        systemId: a,
        path: [d.fleets['mine' as FleetId].path[0]],
        progress: 0,
      }
    })
    state = stepMany(state, 25)
    expect(state.laneBattles.length).toBeLessThanOrEqual(1)
    const all = state.laneBattles[0]?.lane.fleetIds ?? []
    if (state.laneBattles.length === 1) expect(all).toContain('late')
    else expect(state.battleReports.at(-1)!.sides.find((x) => x.empireId === state.playerId)!.ships.frigate).toBe(2)
  })

  it('saves and loads a battle in progress', () => {
    const { s } = headOn(['frigate'], ['frigate'])
    const state = stepMany(s, 20)
    expect(state.laneBattles).toHaveLength(1)
    expect(deserializeGame(serializeGame(state))).toEqual(state)
  })
})
