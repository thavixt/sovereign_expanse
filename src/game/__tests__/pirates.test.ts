import { describe, expect, it } from 'vitest'
import { PIRATE_BOUNTY, PIRATE_ID, PIRATE_POINTS, PIRATE_SHIPS, PIRATE_SPAWN_LANES, PIRATE_START_DAY, PLUNDER_PER_POP } from '../data/pirates'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { possibleEvents } from '../events/events'
import { hopDistances } from '../galaxy/graph'
import { dailyPirates, raidPoints, raidShips, raidSystems, spawnRaid } from '../events/pirates'
import { Rng } from '../rng'
import { deserializeGame, serializeGame } from '../save'
import { createGame } from '../galaxy/setup'
import { logEvent } from '../state'
import { stepMany as realStepMany } from '../step'
import type { FleetId, GameState, ShipId, ShipType } from '../types'
import { checkVictory } from '../victory'
import { edit, homeworld, newGame, OPTIONS, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** A game on PIRATE_START_DAY with pirates raiding the player (random events on). */
function raided(): { s: GameState; fleetId: FleetId } {
  const base = { ...newGame({ randomEvents: true }), tick: PIRATE_START_DAY * DAY }
  const s = spawnRaid(base, base.playerId, new Rng(3))
  const fleetId = Object.keys(s.pirates)[0] as FleetId
  return { s, fleetId }
}

const pointsOf = (ships: ShipType[]) => ships.reduce((n, type) => n + PIRATE_SHIPS.find((p) => p.type === type)!.points, 0)

describe('pirate raids', () => {
  it('appear in a free system near the victim, as a faction outside the game', () => {
    const { s, fleetId } = raided()
    const pirates = s.empires[PIRATE_ID]
    expect(pirates).toMatchObject({ pirate: true, isPlayer: false })
    expect(s.empireOrder).not.toContain(PIRATE_ID)
    const fleet = s.fleets[fleetId]
    expect(fleet.owner).toBe(PIRATE_ID)
    const hops = hopDistances(s.systems, homeworld(s).systemId).get(fleet.systemId)!
    expect(hops).toBeGreaterThanOrEqual(PIRATE_SPAWN_LANES.min)
    expect(hops).toBeLessThanOrEqual(PIRATE_SPAWN_LANES.max)
    expect(s.systems[fleet.systemId].planetIds.every((p) => !s.planets[p].colony)).toBe(true)
    expect(s.pirates[fleetId]).toMatchObject({ victim: s.playerId, target: null, plundered: false })
    // The victim hears of it; the pirates keep no log.
    expect(s.log.at(-1)).toMatchObject({ empireId: s.playerId, message: { key: 'log.event.pirateRaid', params: { system: fleet.systemId } } })
    expect(logEvent(s, PIRATE_ID, { key: 'log.battleWon' })).toBe(s)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('come only from their start day on', () => {
    const early = newGame({ randomEvents: true })
    expect(raidSystems(early, early.playerId).length).toBeGreaterThan(0)
    expect(possibleEvents(early, early.playerId).has('pirateRaid')).toBe(false)
    expect(possibleEvents({ ...early, tick: PIRATE_START_DAY * DAY }, early.playerId).has('pirateRaid')).toBe(true)
  })

  it('grow stronger as the game goes on', () => {
    const early = raidShips(PIRATE_POINTS.base, 0, new Rng(1))
    expect(early).toEqual(Array(PIRATE_POINTS.base).fill('frigate'))
    const budget = PIRATE_POINTS.base + 1000 / PIRATE_POINTS.daysPerPoint
    const late = raidShips(budget, 1000, new Rng(1))
    expect(pointsOf(late)).toBeLessThanOrEqual(budget)
    expect(pointsOf(late)).toBeGreaterThan(budget - 1)
    // Only ships of their day: no cruisers before day 500.
    expect(raidShips(10, 400, new Rng(2))).not.toContain('cruiser')
    // Points by day…
    const s = newGame({ randomEvents: true })
    expect(raidPoints({ ...s, tick: 1000 * DAY }, s.playerId)).toBe(budget)
    // …or by the victim's navy, if that is more (up to the maximum).
    const navy = edit(s, (d) => {
      d.fleets['navy' as FleetId] = {
        id: 'navy' as FleetId,
        owner: d.playerId,
        ships: Array.from({ length: 100 }, (_, i) => ({ id: `n${i}` as ShipId, type: 'frigate' as const, hull: SHIPS.frigate.hull })),
        systemId: homeworld(d).systemId,
        path: [],
        progress: 0,
      }
    })
    // (The starting Scout adds a little hull.)
    expect(raidPoints(navy, s.playerId)).toBeCloseTo(PIRATE_POINTS.victimShare * 100, 0)
    expect(raidPoints(edit(navy, (d) => void d.fleets['navy' as FleetId].ships.push(...d.fleets['navy' as FleetId].ships.map((sh) => ({ ...sh, id: `${sh.id}b` as ShipId })), ...d.fleets['navy' as FleetId].ships.map((sh) => ({ ...sh, id: `${sh.id}c` as ShipId })))), s.playerId)).toBe(PIRATE_POINTS.max)
  })

  it('sail at the weakest colony of their victim in range', () => {
    const { s, fleetId } = raided()
    const after = dailyPirates(s)
    expect(after.pirates[fleetId].target).toBe(homeworld(s).id)
    expect(after.fleets[fleetId].path.at(-1)).toBe(homeworld(s).systemId)
  })

  it('plunder a besieged colony every day, and say so once', () => {
    const { s, fleetId } = raided()
    const home = homeworld(s)
    const sieged = edit(s, (d) => {
      d.fleets[fleetId].systemId = home.systemId
      d.planets[home.id].colony!.defense = 0
      d.empires[d.playerId].credits = 1000
    })
    const once = dailyPirates(sieged)
    const loot = PLUNDER_PER_POP * home.colony!.population
    expect(once.empires[s.playerId].credits).toBeCloseTo(1000 - loot)
    const twice = dailyPirates(once)
    expect(twice.empires[s.playerId].credits).toBeCloseTo(1000 - 2 * loot)
    expect(twice.log.filter((e) => e.message.key === 'log.piratesPlunder')).toHaveLength(1)
  })

  it('slip away when their time is up, and forget fleets that were destroyed', () => {
    const { s, fleetId } = raided()
    const due = edit(s, (d) => void (d.pirates[fleetId].leavesAt = d.tick))
    const gone = dailyPirates(due)
    expect(gone.fleets[fleetId]).toBeUndefined()
    expect(gone.pirates).toEqual({})
    const sunk = edit(s, (d) => void delete d.fleets[fleetId])
    expect(dailyPirates(sunk).pirates).toEqual({})
  })

  it('pay a bounty for every pirate ship destroyed', () => {
    const { s, fleetId } = raided()
    const at = s.fleets[fleetId].systemId
    const fight = edit(s, (d) => {
      d.fleets[fleetId].ships = [{ id: 'p0' as ShipId, type: 'frigate', hull: 5 }]
      d.fleets['hunters' as FleetId] = {
        id: 'hunters' as FleetId,
        owner: d.playerId,
        ships: Array.from({ length: 4 }, (_, i) => ({ id: `h${i}` as ShipId, type: 'frigate' as const, hull: SHIPS.frigate.hull })),
        systemId: at,
        path: [],
        progress: 0,
      }
    })
    const after = stepMany(fight, 3 * DAY)
    expect(after.fleets[fleetId]).toBeUndefined()
    expect(after.log.find((e) => e.message.key === 'log.pirateBounty')?.message.params).toEqual({ amount: PIRATE_BOUNTY, system: at })
  })

  it('never count as a rival', () => {
    const { s } = raided()
    const won = checkVictory(
      edit(s, (d) => {
        for (const p of Object.values(d.planets)) if (p.colony && p.colony.owner !== d.playerId) p.colony = null
      }),
    )
    expect(won.outcome?.result).toBe('victory')
    expect(won.empires[PIRATE_ID].eliminatedAt).toBeNull()
  })

  it('keep the computer rivals\' games running', { timeout: 30_000 }, () => {
    let s = createGame({ ...OPTIONS, seed: 'pirates', randomEvents: true })
    for (let day = 0; day < 600 && !s.outcome; day += 50) {
      s = realStepMany(s, 50 * DAY, () => true)
      expect(deserializeGame(serializeGame(s))).toEqual(s)
    }
    expect(s.empires[PIRATE_ID]).toBeDefined()
  })
})
