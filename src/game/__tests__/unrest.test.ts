import { describe, expect, it } from 'vitest'
import { SHIPS } from '../data/ships'
import { SECESSION_DAYS, UNREST_MORALE, UNREST_RECOVERY, UNREST_WARNING_DAYS } from '../data/unrest'
import { colonyReport, housingOf } from '../economy/economy'
import { hopDistances } from '../galaxy/graph'
import { deserializeGame, serializeGame } from '../save'
import { coloniesOf } from '../state'
import type { EmpireId, FleetId, GameState, PlanetId, ShipId, SystemId } from '../types'
import { canSecede, dailyUnrest, secede, secessionTarget } from '../events/unrest'
import { checkVictory } from '../victory'
import { edit, homeworld, newGame } from './helpers'

/**
 * The player with 15 extra colonies on free planets, each full (crowded) and without jobs:
 * with the sprawl of a large empire, their morale is far below UNREST_MORALE.
 */
function sprawling(): { s: GameState; colony: PlanetId } {
  const s = edit(newGame({ randomEvents: true }), (d) => {
    d.fleets = {}
    const home = d.empires[d.playerId].homeSystemId
    const free = Object.values(d.planets).filter((p) => !p.colony && p.surface.length > 0 && !p.ruin && p.systemId !== home)
    for (const p of free.slice(0, 15)) {
      p.colony = { owner: d.playerId, population: 0, construction: [], shipQueue: [], repeatShip: null, rallyPoint: null, defense: 10, unrest: 0, agitatedUntil: null }
      p.colony.population = Math.max(2, housingOf(p, d.empires[d.playerId]))
    }
  })
  const colony = coloniesOf(s, s.playerId).find((p) => p.systemId !== s.empires[s.playerId].homeSystemId)!.id
  return { s, colony }
}

/** The player's homeworld (`homeworld` picks the first colony, which here may be another). */
const capital = (s: GameState) => coloniesOf(s, s.playerId).find((p) => p.systemId === s.empires[s.playerId].homeSystemId)!

const withUnrest = (s: GameState, planetId: PlanetId, unrest: number) => edit(s, (d) => void (d.planets[planetId].colony!.unrest = unrest))

const placeArmed = (s: GameState, owner: EmpireId, systemId: SystemId) =>
  edit(s, (d) => {
    d.fleets['armed' as FleetId] = { id: 'armed' as FleetId, owner, ships: [{ id: 'armed-0' as ShipId, type: 'frigate', hull: SHIPS.frigate.hull }], systemId, path: [], progress: 0 }
  })

describe('unrest', () => {
  it('grows by a day while morale is low and falls faster once it recovers', () => {
    const { s, colony } = sprawling()
    expect(colonyReport(s, s.planets[colony]).morale).toBeLessThan(UNREST_MORALE)
    const after = dailyUnrest(dailyUnrest(s))
    expect(after.planets[colony].colony!.unrest).toBe(2)
    // The homeworld is content: no unrest, and any it had fades.
    const home = capital(s)
    expect(colonyReport(s, home).morale).toBeGreaterThanOrEqual(UNREST_MORALE)
    expect(dailyUnrest(withUnrest(s, home.id, 5)).planets[home.id].colony!.unrest).toBe(5 - UNREST_RECOVERY)
    expect(dailyUnrest(withUnrest(s, home.id, 1)).planets[home.id].colony!.unrest).toBe(0)
  })

  it('warns the owner once, when it has lasted long', () => {
    const { s, colony } = sprawling()
    const warned = (state: GameState) => state.log.filter((e) => e.message.key === 'log.colonyUnrest' && e.message.params?.planet === colony)
    const once = dailyUnrest(withUnrest(s, colony, UNREST_WARNING_DAYS - 1))
    expect(warned(once)).toHaveLength(1)
    expect(warned(once)[0].empireId).toBe(s.playerId)
    expect(warned(dailyUnrest(once))).toHaveLength(1)
  })

  it('does nothing without random events', () => {
    const { s } = sprawling()
    const off = { ...s, options: { ...s.options, randomEvents: false } }
    expect(dailyUnrest(off)).toBe(off)
  })
})

describe('secession', () => {
  it('sooner or later takes a colony in long unrest to the nearest other empire', () => {
    const { s, colony } = sprawling()
    const hops = hopDistances(s.systems, s.planets[colony].systemId)
    const distance = (id: EmpireId) => Math.min(...coloniesOf(s, id).map((p) => hops.get(p.systemId) ?? Infinity))
    const rivals = s.empireOrder.filter((id) => id !== s.playerId)
    const nearest = rivals.reduce((a, b) => (distance(b) < distance(a) ? b : a))

    let state = withUnrest(s, colony, SECESSION_DAYS)
    for (let day = 0; day < 300 && state.planets[colony].colony!.owner === s.playerId; day++) state = dailyUnrest(state)
    const planet = state.planets[colony]
    expect(planet.colony).toMatchObject({ owner: nearest, unrest: 0, defense: 0, construction: [], shipQueue: [] })
    expect(planet.colony!.population).toBe(s.planets[colony].colony!.population)
    const entries = state.log.filter((e) => e.message.params?.planet === colony && e.message.key !== 'log.colonyUnrest')
    expect(entries.map((e) => [e.empireId, e.message.key])).toEqual([
      [s.playerId, 'log.colonySeceded'],
      [nearest, 'log.colonyDefected'],
    ])
  })

  it('joins an empire with warships in orbit before the nearest one', () => {
    const { s, colony } = sprawling()
    const farthest = s.empireOrder.filter((id) => id !== s.playerId).at(-1)!
    expect(secessionTarget(placeArmed(s, farthest, s.planets[colony].systemId), s.planets[colony])).toBe(farthest)
  })

  it('never takes a homeworld, nor a colony its owner garrisons', () => {
    const { s, colony } = sprawling()
    expect(canSecede(s, s.planets[colony])).toBe(true)
    expect(canSecede(s, capital(s))).toBe(false)
    expect(canSecede(placeArmed(s, s.playerId, s.planets[colony].systemId), s.planets[colony])).toBe(false)
  })

  it('eliminates an empire that loses its last colony this way', () => {
    const s = newGame()
    const rival = s.empireOrder[1]
    const after = checkVictory(secede(s, homeworld(s, rival), s.playerId))
    expect(after.empires[rival].eliminatedAt).toBe(s.tick)
  })

  it('keeps unrest in saved games', () => {
    const { s, colony } = sprawling()
    const loaded = deserializeGame(serializeGame(withUnrest(s, colony, 42)))
    expect(loaded?.planets[colony].colony!.unrest).toBe(42)
    expect(deserializeGame(serializeGame(withUnrest(s, colony, -1)))).toBeNull()
  })
})
