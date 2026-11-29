import { describe, expect, it } from 'vitest'
import { TICKS_PER_DAY } from '../data/time'
import { deserializeGame, serializeGame } from '../save'
import { step, stepMany } from '../step'
import type { EmpireId, FleetId, GameState, ShipId } from '../types'
import { empireSummary } from '../victory'
import { edit, homeworld, newGame, run } from './helpers'

/** Removes every colony of the given empires (test setup). */
const withoutColonies = (s: GameState, empires: EmpireId[]) =>
  edit(s, (d) => {
    for (const p of Object.values(d.planets)) if (p.colony && empires.includes(p.colony.owner)) p.colony = null
  })

const rivals = (s: GameState) => s.empireOrder.filter((id) => id !== s.playerId)

describe('elimination and victory', () => {
  it('eliminates an empire that has lost its last colony, and tells everyone', () => {
    const s0 = newGame()
    const [first] = rivals(s0)
    const s = step(withoutColonies(s0, [first]))
    expect(s.empires[first].eliminatedAt).toBe(s.tick)
    expect(s.outcome).toBeNull()
    const entries = s.log.filter((e) => e.message.key === 'log.empireEliminated')
    expect(entries.map((e) => e.empireId).sort()).toEqual([...s.empireOrder].sort())
    expect(entries[0].message.params).toEqual({ empire: first })
    // Recorded once only.
    expect(stepMany(s, 20).log.filter((e) => e.message.key === 'log.empireEliminated')).toHaveLength(entries.length)
    // Its fleets disband, and it can't give orders any more.
    const scout = Object.values(s0.fleets).find((f) => f.owner === first)!
    expect(Object.values(s.fleets).some((f) => f.owner === first)).toBe(false)
    expect(() => run(s, { type: 'moveFleet', empireId: first, fleetId: scout.id, to: s.systems[scout.systemId].neighbours[0] })).toThrow(
      /eliminated/,
    )
  })

  it('ends in victory when every rival is out, and freezes the game', () => {
    const s = step(withoutColonies(newGame(), rivals(newGame())))
    expect(s.outcome).toEqual({ result: 'victory', tick: s.tick })
    expect(step(s)).toBe(s)
    expect(stepMany(s, 50)).toBe(s)
    const scout = Object.values(s.fleets).find((f) => f.owner === s.playerId)!
    expect(() => run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: s.systems[scout.systemId].neighbours[0] })).toThrow(
      /gameOver/,
    )
  })

  it('ends in defeat when the player has no colonies left, even if rivals fall at the same time', () => {
    const s0 = newGame()
    expect(step(withoutColonies(s0, [s0.playerId])).outcome?.result).toBe('defeat')
    expect(step(withoutColonies(s0, s0.empireOrder)).outcome?.result).toBe('defeat')
  })

  it('ends at once when an invasion takes the last rival colony', () => {
    const base = newGame({ rivals: 1 })
    const [rival] = rivals(base)
    const s = edit(base, (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === rival)!
      home.colony!.defense = 0
      home.colony!.population = 2
      d.fleets['inv' as FleetId] = {
        id: 'inv' as FleetId,
        owner: d.playerId,
        ships: [{ id: 'tt' as ShipId, type: 'troopTransport', hull: 30 }],
        systemId: home.systemId,
        path: [],
        progress: 0,
      }
    })
    const after = run(s, { type: 'invade', empireId: s.playerId, fleetId: 'inv' as FleetId, planetId: homeworld(s, rival).id })
    expect(after.empires[rival].eliminatedAt).toBe(s.tick)
    expect(after.outcome).toEqual({ result: 'victory', tick: s.tick })
  })

  it('summarises an empire for the end screen', () => {
    let s = newGame()
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: homeworld(s).id, ship: 'scout' })
    s = stepMany(s, TICKS_PER_DAY * 5)
    expect(empireSummary(s, s.playerId)).toEqual({
      systems: 1,
      colonies: 1,
      population: homeworld(s).colony!.population,
      shipsBuilt: 1,
      shipsLost: 0,
      ships: 2,
    })
  })

  it('saves and loads a finished game', () => {
    const s = step(withoutColonies(newGame(), rivals(newGame())))
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })
})
