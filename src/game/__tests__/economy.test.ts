import { describe, expect, it } from 'vitest'
import { BUILDING_OUTPUT, BUILDING_UPKEEP, BUILDINGS } from '../data/buildings'
import { BASE_DEFENSE } from '../data/combat'
import { AI_PRODUCTION, COLONY_START_POPULATION, TAX_PER_POP } from '../data/economy'
import { HOMEWORLD_BUILDINGS, HOMEWORLD_POPULATION } from '../data/empires'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { applyCommand } from '../commands'
import { colonyReport, empireReport, housingOf } from '../economy'
import { createGame } from '../setup'
import type { Command, GameState, PlanetId, ShipId } from '../types'
import { edit, homeworld, newGame, OPTIONS, playerFleets, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const freeTile = (s: GameState, terrain: 'plain' | 'ore' | 'rough' = 'plain') => {
  const tile = homeworld(s).surface.findIndex((t) => t.terrain === terrain && !t.building)
  if (tile < 0) throw new Error(`no free ${terrain} tile`)
  return tile
}

describe('daily economy', () => {
  it('staffs every homeworld building and produces the expected income', () => {
    const s = newGame()
    const report = colonyReport(s, homeworld(s))
    expect(report.workers).toBe(HOMEWORLD_POPULATION)
    expect(report.jobs).toBe(HOMEWORLD_BUILDINGS.length - 1) // the dome needs no workers
    expect(report.alloys).toBe(BUILDING_OUTPUT.mineAlloysOnOre)
    expect(report.credits).toBe(BUILDING_OUTPUT.tradeHubCredits)

    const empire = empireReport(s, s.playerId)
    const expected =
      HOMEWORLD_POPULATION * TAX_PER_POP + BUILDING_OUTPUT.tradeHubCredits - HOMEWORLD_BUILDINGS.length * BUILDING_UPKEEP - SHIPS.scout.upkeep
    expect(empire.credits).toBeCloseTo(expected)

    const after = stepMany(s, DAY)
    expect(after.empires[s.playerId].credits).toBeCloseTo(s.empires[s.playerId].credits + expected)
    expect(after.empires[s.playerId].alloys).toBeCloseTo(s.empires[s.playerId].alloys + BUILDING_OUTPUT.mineAlloysOnOre)
    // Nothing happens between days.
    expect(stepMany(s, DAY - 1).empires[s.playerId].credits).toBe(s.empires[s.playerId].credits)
  })

  it('grows population by 2% a day (at least 0.05) up to the housing cap', () => {
    let s = newGame()
    s = stepMany(s, DAY)
    expect(homeworld(s).colony!.population).toBeCloseTo(HOMEWORLD_POPULATION * 1.02)
    const cap = housingOf(homeworld(s), s.empires[s.playerId])
    expect(cap).toBe(homeworld(s).surface.filter((t) => t.terrain !== 'rough').length + BUILDING_OUTPUT.habitatDomeHousing)
    s = stepMany(s, DAY * 300)
    expect(homeworld(s).colony!.population).toBeCloseTo(cap)

    const small = edit(newGame(), (d) => {
      Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!.colony!.population = 1
    })
    expect(homeworld(stepMany(small, DAY)).colony!.population).toBeCloseTo(1.05)
  })

  it('leaves the newest buildings unstaffed when workers run short', () => {
    const s = edit(newGame(), (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      home.colony!.population = 1.9
      home.surface.find((t) => t.building === 'shipyard')!.builtAt = 40
      home.surface.find((t) => t.building === 'tradeHub')!.builtAt = 50
    })
    const report = colonyReport(s, homeworld(s))
    expect(report.workers).toBe(1)
    const working = homeworld(s).surface.flatMap((t, i) => (t.building && report.working[i] ? [t.building] : []))
    // The dome needs no workers; the one worker goes to the oldest building (the mine).
    expect(working.sort()).toEqual(['habitatDome', 'mine'])
    expect(report.credits).toBe(0)
  })

  it('applies the AI production multiplier to rivals only', () => {
    const s = createGame({ ...OPTIONS, difficulty: 'hard' })
    const rival = s.empireOrder[1]
    expect(colonyReport(s, homeworld(s, rival)).alloys).toBeCloseTo(BUILDING_OUTPUT.mineAlloysOnOre * AI_PRODUCTION.hard)
    expect(colonyReport(s, homeworld(s)).alloys).toBe(BUILDING_OUTPUT.mineAlloysOnOre)
  })

  it('cuts production and pauses construction while bankrupt', () => {
    let s = newGame()
    s = run(s, { type: 'build', empireId: s.playerId, planetId: homeworld(s).id, tile: freeTile(s), building: 'researchLab' })
    s = edit(s, (d) => {
      d.empires[d.playerId].credits = -1000
    })
    const daysLeft = homeworld(s).colony!.construction[0].daysLeft
    s = stepMany(s, DAY)
    expect(s.empires[s.playerId].bankrupt).toBe(true)
    expect(s.log.some((e) => e.message.key === 'log.bankrupt')).toBe(true)
    expect(homeworld(s).colony!.construction[0].daysLeft).toBe(daysLeft)
    // Idling buildings left the day's credits balance non-negative.
    expect(s.empires[s.playerId].credits).toBeGreaterThanOrEqual(-1000)
    s = edit(s, (d) => {
      d.empires[d.playerId].credits = 100
    })
    s = stepMany(s, DAY)
    expect(s.empires[s.playerId].bankrupt).toBe(false)
    expect(s.log.some((e) => e.message.key === 'log.solvent')).toBe(true)
    expect(homeworld(s).colony!.construction[0].daysLeft).toBe(daysLeft - 1)
  })
})

describe('construction', () => {
  it('charges when queued, builds one at a time, and logs completion', () => {
    let s = newGame()
    const planetId = homeworld(s).id
    const [a, b] = homeworld(s).surface.flatMap((t, i) => (t.terrain === 'plain' && !t.building ? [i] : [])).slice(0, 2)
    const credits = s.empires[s.playerId].credits
    s = run(s, { type: 'build', empireId: s.playerId, planetId, tile: a, building: 'tradeHub' })
    s = run(s, { type: 'build', empireId: s.playerId, planetId, tile: b, building: 'researchLab' })
    expect(s.empires[s.playerId].credits).toBe(credits - BUILDINGS.tradeHub.credits - BUILDINGS.researchLab.credits)
    s = stepMany(s, DAY * BUILDINGS.tradeHub.days)
    expect(homeworld(s).surface[a]).toMatchObject({ building: 'tradeHub', builtAt: s.tick })
    expect(homeworld(s).surface[b].building).toBeNull()
    expect(s.log.at(-1)!.message).toEqual({ key: 'log.buildingComplete', params: { building: 'tradeHub', planet: planetId } })
    s = stepMany(s, DAY * BUILDINGS.researchLab.days)
    expect(homeworld(s).surface[b].building).toBe('researchLab')
    expect(homeworld(s).colony!.construction).toEqual([])
  })

  it('refunds cancelled orders in full', () => {
    let s = newGame()
    const before = s.empires[s.playerId]
    s = run(s, { type: 'build', empireId: s.playerId, planetId: homeworld(s).id, tile: freeTile(s), building: 'mine' })
    s = run(s, { type: 'cancelConstruction', empireId: s.playerId, planetId: homeworld(s).id, index: 0 })
    expect(s.empires[s.playerId]).toMatchObject({ credits: before.credits, alloys: before.alloys })
    expect(homeworld(s).colony!.construction).toEqual([])
  })

  it('rejects invalid builds', () => {
    const s = newGame()
    const planetId = homeworld(s).id
    const build = (tile: number, building: 'mine' | 'shipyard' = 'mine'): Command => ({ type: 'build', empireId: s.playerId, planetId, tile, building })
    const occupied = homeworld(s).surface.findIndex((t) => t.building)
    expect(() => run(s, build(occupied))).toThrow(/tileOccupied/)
    const rough = homeworld(s).surface.findIndex((t) => t.terrain === 'rough')
    if (rough >= 0) expect(() => run(s, build(rough))).toThrow(/roughTerrain/)
    expect(() => run(s, build(freeTile(s), 'shipyard'))).toThrow(/maxPerColony/)
    const queued = run(s, build(freeTile(s)))
    expect(() => run(queued, build(freeTile(s)))).toThrow(/tileQueued/)
    const poor = edit(s, (d) => {
      d.empires[d.playerId].credits = 5
    })
    expect(() => run(poor, build(freeTile(s)))).toThrow(/notEnoughCredits/)
    const rival = s.empireOrder[1]
    expect(() => run(s, { ...build(freeTile(s)), empireId: rival } as Command)).toThrow(/notYourColony/)
    // Invalid commands leave the state untouched.
    expect(applyCommand(s, build(occupied))).toBe(s)
  })

  it('demolishes without refund', () => {
    let s = newGame()
    const tile = homeworld(s).surface.findIndex((t) => t.building === 'tradeHub')
    const credits = s.empires[s.playerId].credits
    s = run(s, { type: 'demolish', empireId: s.playerId, planetId: homeworld(s).id, tile })
    expect(homeworld(s).surface[tile].building).toBeNull()
    expect(s.empires[s.playerId].credits).toBe(credits)
  })
})

describe('shipbuilding', () => {
  it('builds queued ships at the Shipyard as new fleets', () => {
    let s = newGame()
    const planetId = homeworld(s).id
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'scout' })
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'frigate' })
    s = stepMany(s, DAY * SHIPS.scout.days)
    expect(playerFleets(s)).toHaveLength(2)
    expect(s.empires[s.playerId].shipsBuilt).toBe(1)
    expect(s.log.at(-1)!.message.key).toBe('log.shipBuilt')
    s = stepMany(s, DAY * SHIPS.frigate.days)
    expect(playerFleets(s)).toHaveLength(3)
    const frigate = playerFleets(s).find((f) => f.ships[0].type === 'frigate')!
    expect(frigate).toMatchObject({ systemId: homeworld(s).systemId, path: [] })
    expect(frigate.ships[0].hull).toBe(SHIPS.frigate.hull)
  })

  it('builds the repeated ship continuously, paying for each, until stopped', () => {
    let s = edit(newGame(), (d) => {
      d.empires[d.playerId].credits = 1000
      d.empires[d.playerId].alloys = 1000
    })
    const planetId = homeworld(s).id
    s = run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: 'scout' })
    expect(homeworld(s).colony!.repeatShip).toBe('scout')
    const credits = s.empires[s.playerId].credits
    // Day 1: an empty queue gets a scout (paid); every 5 days another is finished and the next queued.
    s = stepMany(s, DAY)
    expect(homeworld(s).colony!.shipQueue.map((o) => o.ship)).toEqual(['scout'])
    s = stepMany(s, DAY * SHIPS.scout.days * 3)
    expect(s.empires[s.playerId].shipsBuilt).toBe(3)
    expect(s.empires[s.playerId].credits).toBeLessThan(credits - 3 * SHIPS.scout.credits + 50)
    s = run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: null })
    s = stepMany(s, DAY * SHIPS.scout.days * 2)
    expect(homeworld(s).colony!.shipQueue).toEqual([])
    expect(s.empires[s.playerId].shipsBuilt).toBe(4)
  })

  it('waits with continuous production while it can’t pay, and needs a Shipyard and the tech', () => {
    let s = edit(newGame(), (d) => {
      d.empires[d.playerId].credits = 5
    })
    const planetId = homeworld(s).id
    s = run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: 'frigate' })
    s = stepMany(s, DAY)
    expect(homeworld(s).colony!.shipQueue).toEqual([])
    s = edit(s, (d) => {
      d.empires[d.playerId].credits = 500
    })
    s = stepMany(s, DAY)
    expect(homeworld(s).colony!.shipQueue.map((o) => o.ship)).toEqual(['frigate'])
    expect(() => run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: 'cruiser' })).toThrow(/needsTech/)
    const tile = homeworld(s).surface.findIndex((t) => t.building === 'shipyard')
    const noYard = run(s, { type: 'demolish', empireId: s.playerId, planetId, tile })
    expect(() => run(noYard, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: 'scout' })).toThrow(/noShipyard/)
  })

  it('needs a Shipyard, and Cruiser Design for cruisers', () => {
    const s = newGame()
    const planetId = homeworld(s).id
    expect(() => run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'cruiser' })).toThrow(/needsTech/)
    const tile = homeworld(s).surface.findIndex((t) => t.building === 'shipyard')
    const noYard = run(s, { type: 'demolish', empireId: s.playerId, planetId, tile })
    expect(() => run(noYard, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'scout' })).toThrow(/noShipyard/)
  })
})

describe('colonising', () => {
  /** The player's scout fleet turned into a colony ship, placed at a system with a free colonisable planet. */
  function withColonyShip(): { s: GameState; planetId: PlanetId } {
    const base = newGame()
    const home = homeworld(base).systemId
    const target = Object.values(base.planets).find((p) => p.systemId !== home && p.type !== 'gas' && !p.colony)!
    const s = edit(base, (d) => {
      const fleet = Object.values(d.fleets).find((f) => f.owner === d.playerId)!
      fleet.ships = [{ id: 'cs' as ShipId, type: 'colonyShip', hull: 20 }, { id: 'sc' as ShipId, type: 'scout', hull: 10 }]
      fleet.systemId = target.systemId
    })
    return { s, planetId: target.id }
  }

  it('founds a colony and uses up the colony ship', () => {
    const { s, planetId } = withColonyShip()
    const fleet = playerFleets(s)[0]
    const after = run(s, { type: 'colonise', empireId: s.playerId, fleetId: fleet.id, planetId })
    expect(after.planets[planetId].colony).toEqual({
      owner: s.playerId,
      population: COLONY_START_POPULATION,
      construction: [],
      shipQueue: [],
      repeatShip: null,
      defense: BASE_DEFENSE,
    })
    expect(after.fleets[fleet.id].ships.map((x) => x.type)).toEqual(['scout'])
    expect(after.log.at(-1)!.message.key).toBe('log.colonyFounded')
  })

  it('removes a fleet whose only ship was the colony ship', () => {
    const { s, planetId } = withColonyShip()
    const fleet = playerFleets(s)[0]
    const solo = edit(s, (d) => {
      d.fleets[fleet.id].ships = d.fleets[fleet.id].ships.slice(0, 1)
    })
    expect(run(solo, { type: 'colonise', empireId: s.playerId, fleetId: fleet.id, planetId }).fleets[fleet.id]).toBeUndefined()
  })

  it('rejects gas giants, colonised planets, other systems and hostile systems', () => {
    const { s, planetId } = withColonyShip()
    const fleet = playerFleets(s)[0]
    const cmd = (p: PlanetId): Command => ({ type: 'colonise', empireId: s.playerId, fleetId: fleet.id, planetId: p })
    const gas = Object.values(s.planets).find((p) => p.type === 'gas')!
    const gasHere = edit(s, (d) => {
      d.fleets[fleet.id].systemId = gas.systemId
    })
    expect(() => run(gasHere, cmd(gas.id))).toThrow(/notColonisable/)
    expect(() => run(s, cmd(homeworld(s).id))).toThrow(/notInSystem/)
    const colonised = run(s, cmd(planetId))
    const again = edit(colonised, (d) => {
      d.fleets[fleet.id].ships.push({ id: 'cs2' as ShipId, type: 'colonyShip', hull: 20 })
    })
    expect(() => run(again, cmd(planetId))).toThrow(/alreadyColonised/)
    const hostile = edit(s, (d) => {
      const rival = d.empireOrder[1]
      d.fleets['fx' as never] = { id: 'fx' as never, owner: rival, ships: [{ id: 'fr' as ShipId, type: 'frigate', hull: 40 }], systemId: d.planets[planetId].systemId, path: [], progress: 0 }
    })
    expect(() => run(hostile, cmd(planetId))).toThrow(/hostilesPresent/)
  })
})

describe('determinism', () => {
  it('replays identically with the same seed and commands', () => {
    const play = () => {
      let s = newGame()
      const planetId = homeworld(s).id
      s = run(s, { type: 'build', empireId: s.playerId, planetId, tile: freeTile(s), building: 'researchLab' })
      s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'scout' })
      const scout = playerFleets(s)[0]
      s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: scout.id, to: s.systems[scout.systemId].neighbours[0] })
      return stepMany(s, 600)
    }
    expect(play()).toEqual(play())
  })

  it('runs a long game without invalid numbers', () => {
    const s = stepMany(newGame({ galaxySize: 'large' }), DAY * 200)
    for (const e of Object.values(s.empires)) {
      expect(Number.isFinite(e.credits)).toBe(true)
      expect(Number.isFinite(e.alloys)).toBe(true)
    }
    for (const p of Object.values(s.planets)) if (p.colony) expect(Number.isFinite(p.colony.population)).toBe(true)
  })
})
