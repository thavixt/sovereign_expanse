import { describe, expect, it } from 'vitest'
import { autoInvasions } from '../fleets/autoInvade'
import { applyCommand } from '../commands'
import { SHIPS } from '../data/ships'
import type { EmpireId, FleetId, GameState, PlanetId, ShipId, ShipType } from '../types'
import { edit, homeworld, newGame } from './helpers'

/** The rival homeworld with `population`, its defense `defense`, and the player's fleet `mine` above it. */
function siege(types: ShipType[], population: number, defense = 0): { s: GameState; rival: EmpireId; planetId: PlanetId } {
  const base = newGame()
  const rival = base.empireOrder[1]
  const planet = homeworld(base, rival)
  const s = edit(base, (d) => {
    d.fleets = {}
    d.planets[planet.id].colony!.population = population
    d.planets[planet.id].colony!.defense = defense
    d.fleets['mine' as FleetId] = {
      id: 'mine' as FleetId,
      owner: d.playerId,
      ships: types.map((type, i) => ({ id: `mine-${i}` as ShipId, type, hull: SHIPS[type].hull })),
      systemId: planet.systemId,
      path: [],
      progress: 0,
    }
  })
  return { s, rival, planetId: planet.id }
}

describe('auto-invasion', () => {
  it('invades a besieged colony once the troops outnumber the defenders', () => {
    const { s, planetId } = siege(['troopTransport', 'frigate'], 4)
    const commands = autoInvasions(s, s.playerId, false)
    expect(commands).toEqual([{ type: 'invade', empireId: s.playerId, fleetId: 'mine', planetId, tactical: false }])
    const after = applyCommand(s, commands[0])
    expect(after.planets[planetId].colony!.owner).toBe(s.playerId)
  })

  it('passes the 2D choice on', () => {
    const { s } = siege(['troopTransport'], 4)
    expect(autoInvasions(s, s.playerId, true)[0]).toMatchObject({ tactical: true })
  })

  it('waits while the troops are too few or the colony still has defense', () => {
    // 5 troops against 5 defenders: not more.
    const even = siege(['troopTransport'], 5).s
    expect(autoInvasions(even, even.playerId, false)).toEqual([])
    const defended = siege(['troopTransport', 'frigate'], 2, 10).s
    expect(autoInvasions(defended, defended.playerId, false)).toEqual([])
  })

  it('leaves fleets without troops, moving fleets and other empires alone', () => {
    const none = siege(['frigate'], 1).s
    expect(autoInvasions(none, none.playerId, false)).toEqual([])
    const moving = edit(siege(['troopTransport'], 1).s, (d) => {
      const fleet = d.fleets['mine' as FleetId]
      fleet.path = [d.systems[fleet.systemId].neighbours[0]]
    })
    expect(autoInvasions(moving, moving.playerId, false)).toEqual([])
    const { s, rival } = siege(['troopTransport'], 1)
    expect(autoInvasions(s, rival, false)).toEqual([])
  })

  it('sends one fleet per colony', () => {
    const { s, planetId } = siege(['troopTransport'], 1)
    const two = edit(s, (d) => {
      d.fleets['more' as FleetId] = { ...d.fleets['mine' as FleetId], id: 'more' as FleetId, ships: [{ id: 'more-0' as ShipId, type: 'troopTransport', hull: 30 }] }
    })
    expect(autoInvasions(two, two.playerId, false)).toEqual([{ type: 'invade', empireId: s.playerId, fleetId: 'mine', planetId, tactical: false }])
  })
})
