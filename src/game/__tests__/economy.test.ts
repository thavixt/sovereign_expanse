import { describe, expect, it } from 'vitest'
import { ADJACENCY, BUILDING_OUTPUT, BUILDING_UPKEEP, BUILDINGS } from '../data/buildings'
import { BASE_DEFENSE } from '../data/combat'
import { ADMINISTRATION, AI_PRODUCTION, COLONY_START_POPULATION, RUSH_COST_FACTOR, TAX_PER_POP } from '../data/economy'
import { HOMEWORLD_BUILDINGS, HOMEWORLD_POPULATION } from '../data/empires'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { applyCommand, validateCommand } from '../commands'
import { administrationCost, colonyReport, empireReport, hasAdjacencyBonus, housingOf, moraleOutput, neighbourTiles, rushCost } from '../economy/economy'
import { createGame } from '../galaxy/setup'
import type { BuildingType, Command, GameState, PlanetId, ShipId } from '../types'
import { BASE_MORALE, MORALE, MORALE_OUTPUT_PER_POINT } from '../data/morale'
import { edit, expectedOutput, homeworld, newGame, OPTIONS, playerFleets, run, stepMany } from './helpers'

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
    // The capital, with room to grow.
    expect(report.morale).toBe(BASE_MORALE + MORALE.capital + MORALE.roomy)
    const alloys = expectedOutput(s, homeworld(s), 'mine', BUILDING_OUTPUT.mineAlloysOnOre)
    const hub = expectedOutput(s, homeworld(s), 'tradeHub', BUILDING_OUTPUT.tradeHubCredits)
    expect(report.alloys).toBeCloseTo(alloys)
    expect(report.credits).toBeCloseTo(hub)

    const empire = empireReport(s, s.playerId)
    const expected =
      HOMEWORLD_POPULATION * TAX_PER_POP + hub - HOMEWORLD_BUILDINGS.length * BUILDING_UPKEEP - SHIPS.scout.upkeep
    expect(empire.credits).toBeCloseTo(expected)

    const after = stepMany(s, DAY)
    expect(after.empires[s.playerId].credits).toBeCloseTo(s.empires[s.playerId].credits + expected)
    expect(after.empires[s.playerId].alloys).toBeCloseTo(s.empires[s.playerId].alloys + alloys)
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
    // Both homeworlds have the same morale; only the rival's output is multiplied.
    expect(colonyReport(s, homeworld(s, rival)).alloys).toBeCloseTo(expectedOutput(s, homeworld(s, rival), 'mine', BUILDING_OUTPUT.mineAlloysOnOre) * AI_PRODUCTION.hard)
    expect(colonyReport(s, homeworld(s)).alloys).toBeCloseTo(expectedOutput(s, homeworld(s), 'mine', BUILDING_OUTPUT.mineAlloysOnOre))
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
      rallyPoint: null,
      defense: BASE_DEFENSE,
      unrest: 0,
      agitatedUntil: null,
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

describe('rally points', () => {
  it('sends ships finished at the colony to the rally point on their own', () => {
    let s = newGame()
    const home = homeworld(s)
    const neighbour = s.systems[home.systemId].neighbours[0]
    const target = s.systems[neighbour].planetIds[0]
    s = run(s, { type: 'setRallyPoint', empireId: s.playerId, planetId: home.id, target })
    expect(homeworld(s).colony!.rallyPoint).toBe(target)
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: home.id, ship: 'scout' })
    s = stepMany(s, DAY * SHIPS.scout.days)
    const scout = playerFleets(s).find((f) => f.ships.some((sh) => sh.type === 'scout') && f.path.length > 0)!
    expect(scout.path.at(-1)).toBe(neighbour)
    // Turned off: the next ship stays at the Shipyard.
    s = run(s, { type: 'setRallyPoint', empireId: s.playerId, planetId: home.id, target: null })
    const before = new Set(Object.keys(s.fleets))
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: home.id, ship: 'scout' })
    s = stepMany(s, DAY * SHIPS.scout.days)
    const fresh = playerFleets(s).filter((f) => !before.has(f.id))
    expect(fresh).toHaveLength(1)
    expect(fresh[0]).toMatchObject({ systemId: home.systemId, path: [] })
  })

  it('needs a charted system other than the colony’s own', () => {
    const s = newGame()
    const home = homeworld(s)
    const player = s.empires[s.playerId]
    const unknown = Object.values(s.planets).find((p) => !player.knowledge[p.systemId])!
    const rally = (target: PlanetId | null) => validateCommand(s, { type: 'setRallyPoint', empireId: s.playerId, planetId: home.id, target })
    expect(rally(unknown.id)?.key).toBe('error.systemUnknown')
    expect(rally(home.id)?.key).toBe('error.rallyHere')
    expect(rally(null)).toBeNull()
    // Someone else's colony can't be given a rally point.
    const rivalHome = homeworld(s, s.empireOrder.find((id) => id !== s.playerId)!)
    expect(validateCommand(s, { type: 'setRallyPoint', empireId: s.playerId, planetId: rivalHome.id, target: null })?.key).toBe('error.notYourColony')
  })
})

describe('late-game economy', () => {
  it('rushes the head of a queue: paid in credits, finished at the next daily update', () => {
    let s = edit(newGame(), (d) => void (d.empires[d.playerId].credits = 1000))
    const planetId = homeworld(s).id
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'frigate' })
    const def = SHIPS.frigate
    const cost = rushCost(homeworld(s).colony!, 'ships')!
    expect(cost).toBe(Math.ceil((RUSH_COST_FACTOR * (def.credits + def.alloys) * (def.days - 1)) / def.days))
    const credits = s.empires[s.playerId].credits
    s = run(s, { type: 'rush', empireId: s.playerId, planetId, queue: 'ships' })
    expect(s.empires[s.playerId].credits).toBe(credits - cost)
    expect(homeworld(s).colony!.shipQueue[0].daysLeft).toBe(1)
    // Nothing left to rush, and it is done tomorrow.
    expect(validateCommand(s, { type: 'rush', empireId: s.playerId, planetId, queue: 'ships' })?.key).toBe('error.nothingToRush')
    s = stepMany(s, DAY)
    expect(playerFleets(s).some((f) => f.ships.some((sh) => sh.type === 'frigate'))).toBe(true)

    // Construction too, and only with the credits for it.
    s = run(s, { type: 'build', empireId: s.playerId, planetId, tile: freeTile(s), building: 'researchLab' })
    expect(rushCost(homeworld(s).colony!, 'construction')).toBeGreaterThan(0)
    s = edit(s, (d) => void (d.empires[d.playerId].credits = 1))
    expect(validateCommand(s, { type: 'rush', empireId: s.playerId, planetId, queue: 'construction' })?.key).toBe('error.notEnoughCredits')
  })

  it('charges administration for every colony beyond the first few, more the bigger the empire', () => {
    const free = ADMINISTRATION.freeColonies
    expect(administrationCost(free)).toBe(0)
    expect(administrationCost(free + 1)).toBeCloseTo(ADMINISTRATION.perExcessSquared)
    expect(administrationCost(free + 4)).toBeCloseTo(ADMINISTRATION.perExcessSquared * 16)
    const s = newGame()
    const report = empireReport(s, s.playerId)
    expect(report.administration).toBe(0)
    expect(report.credits).toBeCloseTo(report.tax + report.production.credits - report.buildingUpkeep - report.shipUpkeep)
  })
})

describe('adjacency bonuses', () => {
  /** The homeworld's surface cleared, with these buildings placed (test setup). */
  const layout = (buildings: Record<number, BuildingType>) =>
    edit(newGame(), (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      home.surface = home.surface.map((_, i) => ({ terrain: 'plain', building: buildings[i] ?? null, builtAt: 0 }))
      home.colony!.population = 10
    })

  it('finds the tiles sharing a side, on the edges too', () => {
    const planet = homeworld(newGame()) // 5×5
    expect(neighbourTiles(planet, 0).sort((a, b) => a - b)).toEqual([1, 5])
    expect(neighbourTiles(planet, 12).sort((a, b) => a - b)).toEqual([7, 11, 13, 17])
    expect(neighbourTiles(planet, 4).sort((a, b) => a - b)).toEqual([3, 9])
  })

  it('gives each building its bonus once, for a matching neighbour', () => {
    // Mines 0, 1 and 6 touch (1 is next to both others); the mine at 24 is alone.
    const s = layout({ 0: 'mine', 1: 'mine', 6: 'mine', 24: 'mine', 10: 'habitatDome', 15: 'tradeHub', 20: 'researchLab' })
    const home = homeworld(s)
    expect([0, 1, 6, 24].map((i) => hasAdjacencyBonus(home, i))).toEqual([true, true, true, false])
    expect(hasAdjacencyBonus(home, 15)).toBe(true) // the Trade Hub next to the dome
    expect(hasAdjacencyBonus(home, 20)).toBe(false) // a lab alone
    const report = colonyReport(s, home)
    const m = moraleOutput(report.morale)
    expect(report.alloys).toBeCloseTo((4 * BUILDING_OUTPUT.mineAlloys + 3 * ADJACENCY.mine!.bonus) * m)
    expect(report.credits).toBeCloseTo((BUILDING_OUTPUT.tradeHubCredits + ADJACENCY.tradeHub!.bonus) * m)
  })

  it('adds to planetary defense, which morale leaves alone', () => {
    const s = layout({ 0: 'defenseBattery', 1: 'defenseBattery' })
    expect(colonyReport(s, homeworld(s)).defense).toBe(2 * (BUILDING_OUTPUT.defenseBatteryDefense + ADJACENCY.defenseBattery!.bonus))
  })
})

describe('morale', () => {
  const morale = (s: GameState) => colonyReport(s, homeworld(s))
  const reasons = (s: GameState) => morale(s).moraleFactors.map((f) => f.reason)

  it('starts high on the capital and scales output', () => {
    const s = newGame()
    expect(reasons(s)).toEqual(['capital', 'roomy'])
    expect(moraleOutput(BASE_MORALE)).toBe(1)
    expect(moraleOutput(100)).toBeCloseTo(1 + 50 * MORALE_OUTPUT_PER_POINT)
    expect(moraleOutput(0)).toBeCloseTo(1 - 50 * MORALE_OUTPUT_PER_POINT)
  })

  it('falls when crowded, with idle people, enemies in orbit or a sprawling empire', () => {
    const base = newGame()
    const crowded = edit(base, (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      home.colony!.population = 100
    })
    // Far more people than housing and jobs.
    expect(reasons(crowded)).toEqual(expect.arrayContaining(['crowded', 'unemployment']))
    expect(morale(crowded).morale).toBe(BASE_MORALE + MORALE.capital + MORALE.crowded + MORALE.unemployment)

    const rival = base.empireOrder[1]
    const besieging = edit(base, (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      const fleet = Object.values(d.fleets).find((f) => f.owner === rival)!
      d.fleets[fleet.id] = { ...fleet, systemId: home.systemId, path: [], progress: 0, ships: [{ id: 'x' as ShipId, type: 'frigate', hull: 40 }] }
    })
    expect(reasons(besieging)).toContain('enemyFleet')
    const sieged = edit(besieging, (d) => {
      Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!.colony!.defense = 0
    })
    expect(reasons(sieged)).toContain('besieged')
    expect(reasons(sieged)).not.toContain('enemyFleet')

    // Every colony over the free number lowers morale everywhere.
    const sprawl = edit(base, (d) => {
      const free = Object.values(d.planets).filter((p) => !p.colony && p.surface.length > 0).slice(0, ADMINISTRATION.freeColonies + 2)
      for (const p of free) p.colony = { owner: d.playerId, population: 1, construction: [], shipQueue: [], repeatShip: null, rallyPoint: null, defense: 10, unrest: 0, agitatedUntil: null }
    })
    expect(morale(sprawl).moraleFactors).toContainEqual({ reason: 'sprawl', points: (ADMINISTRATION.freeColonies + 3 - ADMINISTRATION.freeColonies) * MORALE.sprawlPerColony })
  })
})
