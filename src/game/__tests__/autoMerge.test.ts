import { describe, expect, it } from 'vitest'
import { arrivalMerges, newShipMerges } from '../fleets/autoMerge'
import { applyCommand } from '../commands'
import type { FleetId, GameState, ShipId, SystemId } from '../types'
import { edit, newGame, playerFleets, run, stepMany } from './helpers'

/** The player's starting scout sent one lane on, plus a frigate fleet waiting there. */
function meeting(): { s: GameState; scout: FleetId; there: SystemId } {
  const base = newGame()
  const scout = playerFleets(base)[0]
  const there = base.systems[scout.systemId].neighbours[0]
  let s = edit(base, (d) => {
    d.fleets['waiting' as FleetId] = {
      id: 'waiting' as FleetId,
      owner: d.playerId,
      ships: [{ id: 'fr' as ShipId, type: 'frigate', hull: 40 }],
      systemId: there,
      path: [],
      progress: 0,
    }
  })
  s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: there })
  return { s, scout: scout.id, there }
}

describe('new ships joining a fleet', () => {
  /** The homeworld with fleets `ids` stopped above it, and a scout ordered at its Shipyard. */
  function yard(ids: string[]) {
    let s = edit(newGame(), (d) => {
      d.fleets = {}
      const home = d.empires[d.playerId].homeSystemId
      for (const id of ids) {
        d.fleets[id as FleetId] = { id: id as FleetId, owner: d.playerId, ships: [{ id: `${id}-s` as ShipId, type: 'frigate', hull: 40 }], systemId: home, path: [], progress: 0 }
      }
    })
    const planetId = Object.values(s.planets).find((p) => p.colony?.owner === s.playerId)!.id
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'scout' })
    return { before: s, after: stepMany(s, 50) }
  }

  it('join the last fleet in the list above their planet', () => {
    const { before, after } = yard(['first', 'second', 'third'])
    const built = Object.keys(after.fleets).find((id) => !before.fleets[id as FleetId])!
    expect(newShipMerges(before, after, before.playerId)).toEqual([
      { type: 'mergeFleets', empireId: before.playerId, fleetId: 'third', otherFleetId: built },
    ])
  })

  it('stay a fleet of their own when no fleet is there', () => {
    const { before, after } = yard([])
    expect(Object.keys(after.fleets)).toHaveLength(1)
    expect(newShipMerges(before, after, before.playerId)).toEqual([])
  })

  it('leave old fleets and other empires’ new ships alone', () => {
    const { before, after } = yard(['first'])
    expect(newShipMerges(after, after, after.playerId)).toEqual([])
    expect(newShipMerges(before, after, after.empireOrder[1])).toEqual([])
  })
})

describe('merging fleets that meet', () => {
  it('merges a fleet that arrives where another of the empire’s fleets is stopped', () => {
    const { s: before, scout } = meeting()
    const after = stepMany(before, 30)
    expect(after.fleets[scout].path).toEqual([])
    const merges = arrivalMerges(before, after, before.playerId)
    expect(merges).toEqual([{ type: 'mergeFleets', empireId: before.playerId, fleetId: 'waiting', otherFleetId: scout }])
    const merged = merges.reduce(applyCommand, after)
    expect(merged.fleets[scout]).toBeUndefined()
    expect(merged.fleets['waiting' as FleetId].ships.map((sh) => sh.type).sort()).toEqual(['frigate', 'scout'])
  })

  it('leaves fleets that were already together alone (a split stays split)', () => {
    const { s } = meeting()
    const after = stepMany(s, 30)
    // No movement since `after`: nothing arrived.
    expect(arrivalMerges(after, after, after.playerId)).toEqual([])
  })

  it('never merges with another empire’s fleet, or while still moving', () => {
    const { s: before } = meeting()
    const rivalWaiting = edit(before, (d) => {
      d.fleets['waiting' as FleetId].owner = d.empireOrder[1]
    })
    expect(arrivalMerges(rivalWaiting, stepMany(rivalWaiting, 30), before.playerId)).toEqual([])
    expect(arrivalMerges(before, stepMany(before, 5), before.playerId)).toEqual([])
  })
})
