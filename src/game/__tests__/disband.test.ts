import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { planDisband } from '../ai/economy'
import { validateCommand } from '../commands'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { empireReport } from '../economy/economy'
import { step } from '../step'
import type { Command, FleetId, GameState, ShipId, ShipType } from '../types'
import { edit, homeworld, newGame, run } from './helpers'

const FLEET = 'f-test' as FleetId

/** One fleet of the player's, at home. */
const fleet = (types: ShipType[]): GameState =>
  edit(newGame(), (d) => {
    d.fleets = {}
    const ships = types.map((type, i) => ({ id: `sh-${i}` as ShipId, type, hull: SHIPS[type].hull }))
    d.fleets[FLEET] = { id: FLEET, owner: d.playerId, ships, systemId: homeworld(d).systemId, path: [], progress: 0 }
  })

const disband = (s: GameState, ...ids: string[]): Command => ({ type: 'disbandShips', empireId: s.playerId, fleetId: FLEET, shipIds: ids as ShipId[] })

describe('disbanding ships', () => {
  it('gets rid of them, and of the fleet with the last one', () => {
    const s = fleet(['frigate', 'frigate', 'cruiser'])
    const after = run(s, disband(s, 'sh-0', 'sh-2'))
    expect(after.fleets[FLEET].ships.map((x) => x.id)).toEqual(['sh-1'])
    const { credits, alloys, shipsLost } = s.empires[s.playerId]
    expect(after.empires[s.playerId]).toMatchObject({ credits, alloys, shipsLost })
    expect(empireReport(after, s.playerId).shipUpkeep).toBeLessThan(empireReport(s, s.playerId).shipUpkeep)
    expect(run(after, disband(after, 'sh-1')).fleets).toEqual({})
  })

  it('needs ships of the fleet, and no battle', () => {
    const s = fleet(['frigate'])
    const reason = (x: GameState, ...ids: string[]) => validateCommand(x, disband(x, ...ids))?.key
    expect(reason(s)).toBe('error.invalidDisband')
    expect(reason(s, 'sh-0', 'sh-9')).toBe('error.invalidDisband')
    const { systemId } = s.fleets[FLEET]
    const battle = { systemId, startTick: 0, rounds: 1, sides: [], shipIds: [] }
    expect(reason(edit(s, (d) => void (d.battles[systemId] = battle)), 'sh-0')).toBe('error.fleetInBattle')
    const lane = { ...battle, lane: { systems: [systemId, s.systems[systemId].neighbours[0]] as [typeof systemId, typeof systemId], at: 0.5, fleetIds: [FLEET] } }
    const flying = edit(s, (d) => {
      d.laneBattles = [lane]
      d.fleets[FLEET].path = [d.systems[systemId].neighbours[0]]
    })
    expect(reason(flying, 'sh-0')).toBe('error.fleetInBattle')
  })
})

describe('a computer rival in debt', () => {
  const plan = (s: GameState) => planDisband(contextFor(s, s.playerId))
  const navy = (credits: number) =>
    edit(fleet([...Array.from({ length: 30 }, () => 'cruiser' as const), 'troopTransport', 'scout']), (d) => {
      d.empires[d.playerId].credits = credits
      // People enough to pay for some of it.
      d.planets[homeworld(d).id].colony!.population = 60
    })

  it('disbands what it can’t pay for, the least useful first, and recovers', () => {
    const s = navy(-60)
    let after = plan(s)
    const left = after.fleets[FLEET].ships.map((x) => x.type)
    expect(left).not.toContain('troopTransport')
    expect(left.length).toBeLessThan(32)
    expect(empireReport(after, s.playerId).credits).toBeGreaterThanOrEqual(1)
    // Every few days, as on its turns.
    for (let t = 0; t < 90 * TICKS_PER_DAY; t++) {
      after = step(after, () => false)
      if (t % (5 * TICKS_PER_DAY) === 0) after = plan(after)
    }
    expect(after.empires[s.playerId].credits).toBeGreaterThan(0)
  })

  it('keeps its fleet while it has credits', () => {
    const s = navy(10)
    expect(plan(s)).toBe(s)
  })
})
