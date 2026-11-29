import { describe, expect, it } from 'vitest'
import { arrivalMerges } from '../autoMerge'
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
