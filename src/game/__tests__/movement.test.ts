import { describe, expect, it } from 'vitest'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { hopDistances } from '../graph'
import { findPath, fleetSpeed } from '../movement'
import type { SystemId } from '../types'
import { knowledgeOf } from '../visibility'
import { edit, homeworld, newGame, playerFleets, run, SEEDS, stepMany } from './helpers'

/** A system exactly `hops` lanes from `from`. */
function systemAtHops(s: ReturnType<typeof newGame>, from: SystemId, hops: number): SystemId {
  const found = [...hopDistances(s.systems, from)].find(([, d]) => d === hops)
  if (!found) throw new Error(`no system ${hops} hops away`)
  return found[0]
}

describe('findPath', () => {
  it('finds shortest routes by lane count, ending at the target', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const s = newGame({ seed })
      const from = Object.keys(s.systems)[0] as SystemId
      for (const [to, hops] of hopDistances(s.systems, from)) {
        const path = findPath(s.systems, from, to)!
        expect(path).toHaveLength(hops)
        if (hops > 0) expect(path[path.length - 1]).toBe(to)
        // Every step follows a lane.
        let at = from
        for (const next of path) {
          expect(s.systems[at].neighbours).toContain(next)
          at = next
        }
      }
    }
  })

  it('returns [] for the same system and null for unknown ones', () => {
    const s = newGame()
    const id = Object.keys(s.systems)[0] as SystemId
    expect(findPath(s.systems, id, id)).toEqual([])
    expect(findPath(s.systems, id, 'nowhere' as SystemId)).toBeNull()
  })
})

describe('fleet movement', () => {
  it('moves at the slowest ship’s speed and arrives on schedule', () => {
    let s = newGame()
    const scout = playerFleets(s)[0]
    const target = systemAtHops(s, scout.systemId, 3)
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: target })
    expect(s.fleets[scout.id].path).toHaveLength(3)
    // Scouts do 0.5 lanes/day: 3 lanes take 6 days = 60 ticks.
    const ticks = (3 / SHIPS.scout.speed) * TICKS_PER_DAY
    s = stepMany(s, ticks - 1)
    expect(s.fleets[scout.id].path.length).toBeGreaterThan(0)
    s = stepMany(s, 1)
    expect(s.fleets[scout.id]).toMatchObject({ systemId: target, path: [], progress: 0 })
    expect(s.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.fleetArrived')).toBe(true)
    expect(knowledgeOf(s.empires[s.playerId], target)).toBe('visible')
  })

  it('tells an empire when another empire’s fleet arrives at one of its colonies', () => {
    let s = newGame()
    const home = homeworld(s)
    const next = s.systems[home.systemId].neighbours[0]
    const rival = Object.keys(s.empires).find((id) => id !== s.playerId)!
    const fleet = Object.values(s.fleets).find((f) => f.owner === rival)!
    s = edit(s, (d) => {
      d.fleets[fleet.id] = { ...fleet, systemId: next, path: [home.systemId], progress: 0.95 }
    })
    s = stepMany(s, 1)
    const entry = s.log.find((e) => e.message.key === 'log.enemyFleetArrived')
    expect(entry).toMatchObject({ empireId: s.playerId, systemId: home.systemId, message: { params: { empire: rival } } })
  })

  it('uses the slowest ship', () => {
    const s = newGame()
    const fleet = { ...playerFleets(s)[0] }
    fleet.ships = [...fleet.ships, { id: 'x' as never, type: 'colonyShip', hull: 20 }]
    expect(fleetSpeed(fleet, s.empires[s.playerId])).toBe(SHIPS.colonyShip.speed)
  })

  it('turns around mid-lane, and finishes the lane when redirected elsewhere', () => {
    let s = newGame()
    const scout = playerFleets(s)[0]
    const home = scout.systemId
    const next = s.systems[home].neighbours[0]
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: next })
    s = stepMany(s, 6) // 0.3 of the lane
    expect(s.fleets[scout.id].progress).toBeCloseTo(0.3)
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: home })
    expect(s.fleets[scout.id]).toMatchObject({ systemId: next, path: [home] })
    expect(s.fleets[scout.id].progress).toBeCloseTo(0.7)
    s = stepMany(s, 6)
    expect(s.fleets[scout.id]).toMatchObject({ systemId: home, path: [] })
  })

  it('stops at the next system when ordered to stop', () => {
    let s = newGame()
    const scout = playerFleets(s)[0]
    const far = systemAtHops(s, scout.systemId, 3)
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: far })
    s = stepMany(s, 3)
    const next = s.fleets[scout.id].path[0]
    s = run(s, { type: 'stopFleet', empireId: s.playerId, fleetId: scout.id })
    s = stepMany(s, 20)
    expect(s.fleets[scout.id]).toMatchObject({ systemId: next, path: [], progress: 0 })
  })

  it('rejects moving to where the fleet already is, and other empires’ fleets', () => {
    const s = newGame()
    const scout = playerFleets(s)[0]
    expect(() => run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: scout.systemId })).toThrow(/alreadyThere/)
    const rival = s.empireOrder[1]
    expect(() => run(s, { type: 'moveFleet', empireId: rival, fleetId: scout.id, to: s.systems[scout.systemId].neighbours[0] })).toThrow(
      /notYourFleet/,
    )
  })

  it('reveals systems along the way and keeps them explored afterwards', () => {
    let s = newGame()
    const scout = playerFleets(s)[0]
    const far = systemAtHops(s, scout.systemId, 4)
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: far })
    s = stepMany(s, 80)
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: s.empires[s.playerId].homeSystemId })
    s = stepMany(s, 80)
    expect(knowledgeOf(s.empires[s.playerId], far)).toBe('explored')
  })

  it('splits and merges docked fleets', () => {
    let s = edit(newGame(), (d) => {
      const f = Object.values(d.fleets).find((x) => x.owner === d.playerId)!
      f.ships.push({ id: 'shA' as never, type: 'frigate', hull: 40 }, { id: 'shB' as never, type: 'frigate', hull: 40 })
    })
    const fleet = playerFleets(s)[0]
    s = run(s, { type: 'splitFleet', empireId: s.playerId, fleetId: fleet.id, shipIds: ['shA', 'shB'] as never })
    expect(playerFleets(s).map((f) => f.ships.length).sort()).toEqual([1, 2])
    const other = playerFleets(s).find((f) => f.id !== fleet.id)!
    expect(() => run(s, { type: 'splitFleet', empireId: s.playerId, fleetId: fleet.id, shipIds: fleet.ships.map((x) => x.id) })).toThrow(
      /invalidSplit/,
    )
    s = run(s, { type: 'mergeFleets', empireId: s.playerId, fleetId: fleet.id, otherFleetId: other.id })
    expect(playerFleets(s)).toHaveLength(1)
    expect(s.fleets[fleet.id].ships).toHaveLength(3)
  })
})
