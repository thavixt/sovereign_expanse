import { describe, expect, it } from 'vitest'
import { deserializeGame, SAVE_VERSION, serializeGame } from '../save'
import type { GameState } from '../types'
import { edit, homeworld, newGame, playerFleets, run, stepMany } from './helpers'

/** A game with something in every part of the state: queues, a moving fleet, log entries. */
function playedGame(): GameState {
  let s = newGame()
  const planetId = homeworld(s).id
  const tile = homeworld(s).surface.findIndex((t) => t.terrain === 'plain' && !t.building)
  s = run(s, { type: 'build', empireId: s.playerId, planetId, tile, building: 'researchLab' })
  // A Scout launched in a few days gives the log an entry; the Colony Ship stays queued.
  s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'scout' })
  s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'colonyShip' })
  const scout = playerFleets(s)[0]
  s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: s.systems[scout.systemId].neighbours[0] })
  s = stepMany(s, 63)
  s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: s.systems[s.fleets[scout.id].systemId].neighbours[0] })
  return stepMany(s, 3)
}

/** Corrupts a copy of a valid save and returns the result of loading it. */
const loadEdited = (s: GameState, change: (draft: GameState) => void) => deserializeGame(serializeGame(edit(s, change)))

describe('save format', () => {
  it('round-trips a game in progress', () => {
    const s = playedGame()
    expect(s.fleets[playerFleets(s)[0].id].path.length).toBeGreaterThan(0)
    expect(homeworld(s).colony!.construction.length + homeworld(s).colony!.shipQueue.length).toBeGreaterThan(0)
    expect(s.log.length).toBeGreaterThan(0)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('continues identically after loading', () => {
    const s = playedGame()
    const loaded = deserializeGame(serializeGame(s))!
    expect(stepMany(loaded, 300)).toEqual(stepMany(s, 300))
  })

  it('stays small enough for localStorage, even for a galactic map', () => {
    const text = serializeGame(stepMany(newGame({ galaxySize: 'galactic' }), 100))
    expect(text.length).toBeLessThan(1024 * 1024)
  })

  it('ignores missing, malformed and outdated saves', () => {
    const s = newGame()
    expect(deserializeGame(null)).toBeNull()
    expect(deserializeGame('')).toBeNull()
    expect(deserializeGame('{not json')).toBeNull()
    expect(deserializeGame(JSON.stringify({ version: SAVE_VERSION + 1, state: s }))).toBeNull()
    expect(deserializeGame(JSON.stringify({ state: s }))).toBeNull()
    expect(deserializeGame(JSON.stringify({ version: SAVE_VERSION, state: null }))).toBeNull()
  })

  it('rejects saves with broken references or values', () => {
    const s = playedGame()
    const fleetId = playerFleets(s)[0].id
    const planetId = homeworld(s).id
    const corruptions: [string, (d: GameState) => void][] = [
      ['fleet in an unknown system', (d) => void (d.fleets[fleetId].systemId = 'nowhere' as never)],
      ['empty fleet', (d) => void (d.fleets[fleetId].ships = [])],
      ['fleet progress out of range', (d) => void (d.fleets[fleetId].progress = 1.5)],
      ['unknown building', (d) => void (d.planets[planetId].surface[0].building = 'castle' as never)],
      ['wrong surface size', (d) => void d.planets[planetId].surface.pop()],
      ['colony of an unknown empire', (d) => void (d.planets[planetId].colony!.owner = 'e9' as never)],
      ['NaN credits', (d) => void (d.empires[d.playerId].credits = NaN)],
      ['unknown tech', (d) => void (d.empires[d.playerId].techs = ['warpGates' as never])],
      ['player missing', (d) => void (d.playerId = 'e9' as never)],
      ['empire order incomplete', (d) => void d.empireOrder.pop()],
      ['id not matching its key', (d) => void (d.systems[d.empires[d.playerId].homeSystemId].id = 'other' as never)],
      ['lane to nowhere', (d) => void d.lanes.push([d.lanes[0][0], 'nowhere' as never])],
      ['log entry for nobody', (d) => void (d.log[0].empireId = 'e9' as never)],
    ]
    for (const [label, change] of corruptions) expect(loadEdited(s, change), label).toBeNull()
  })
})
