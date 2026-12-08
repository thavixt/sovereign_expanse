import { describe, expect, it } from 'vitest'
import { BUILDING_OUTPUT } from '../data/buildings'
import { BASE_DEFENSE, DEFENSE_REGEN, REPAIR_RATE, TROOPS_PER_TRANSPORT } from '../data/combat'
import { SHIPS } from '../data/ships'
import { TECH_EFFECTS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { colonyReport } from '../economy/economy'
import { maxDefense } from '../combat/combat'
import { isBesieged } from '../state'
import type { EmpireId, FleetId, GameState, ShipId, ShipType, SystemId, TechId } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** Adds a docked fleet (test setup only). Returns its id. */
function placeFleet(d: GameState, owner: EmpireId, systemId: SystemId, types: ShipType[], id = `t${Object.keys(d.fleets).length}`): FleetId {
  const fleetId = id as FleetId
  d.fleets[fleetId] = {
    id: fleetId,
    owner,
    ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
    systemId,
    path: [],
    progress: 0,
  }
  return fleetId
}

/** A system with no colonies and no fleets. */
const emptySystem = (s: GameState): SystemId =>
  (Object.keys(s.systems) as SystemId[]).find(
    (id) => s.systems[id].planetIds.every((p) => !s.planets[p].colony) && !Object.values(s.fleets).some((f) => f.systemId === id),
  )!

/** The base game with the starting scouts removed, so only the fleets a test places exist. */
const cleanGame = () =>
  edit(newGame(), (d) => {
    d.fleets = {}
  })

const rivalOf = (s: GameState) => s.empireOrder[1]

describe('fleet battles', () => {
  it('destroys an unarmed scout and reports the battle to both sides', () => {
    let s = cleanGame()
    const rival = rivalOf(s)
    const at = emptySystem(s)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, at, ['frigate', 'frigate'], 'mine')
      placeFleet(d, rival, at, ['scout'], 'theirs')
    })
    s = stepMany(s, DAY)
    expect(s.fleets['theirs' as FleetId]).toBeUndefined()
    expect(s.fleets['mine' as FleetId].ships).toHaveLength(2)
    expect(s.empires[rival].shipsLost).toBe(1)
    expect(s.battles[at]).toBeUndefined()
    const report = s.battleReports.at(-1)!
    expect(report).toMatchObject({ systemId: at, rounds: 1 })
    expect(report.sides.map((side) => [side.empireId, side.ships, side.lost])).toEqual([
      [s.playerId, { frigate: 2 }, {}],
      [rival, { scout: 1 }, { scout: 1 }],
    ])
    expect(report.outcomes).toEqual(['victory', 'defeat'])
    const keys = (empire: EmpireId) => s.log.filter((e) => e.empireId === empire).map((e) => e.message.key)
    expect(keys(s.playerId)).toEqual(expect.arrayContaining(['log.battleStarted', 'log.battleWon']))
    expect(keys(rival)).toEqual(expect.arrayContaining(['log.battleStarted', 'log.battleLost']))
    expect(s.log.find((e) => e.message.key === 'log.battleWon')!.message.params).toEqual({ system: at, report: report.id })
  })

  it('does not start a battle between unarmed fleets', () => {
    let s = cleanGame()
    const at = emptySystem(s)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, at, ['scout', 'colonyShip'])
      placeFleet(d, rivalOf(d), at, ['scout', 'troopTransport'])
    })
    s = stepMany(s, DAY * 3)
    expect(Object.keys(s.fleets)).toHaveLength(2)
    expect(s.battleReports).toEqual([])
  })

  it('spreads damage over the enemy ships in proportion to their hull (±20%)', () => {
    let s = cleanGame()
    const at = emptySystem(s)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, at, ['frigate'], 'mine')
      // Both light, so the frigate's bonus against heavy ships doesn't apply.
      placeFleet(d, rivalOf(d), at, ['destroyer', 'scout'], 'theirs')
    })
    s = stepMany(s, DAY)
    const [destroyer, scout] = s.fleets['theirs' as FleetId].ships
    const destroyerLoss = SHIPS.destroyer.hull - destroyer.hull
    const scoutLoss = SHIPS.scout.hull - scout.hull
    expect(destroyerLoss / scoutLoss).toBeCloseTo(SHIPS.destroyer.hull / SHIPS.scout.hull)
    const total = destroyerLoss + scoutLoss
    expect(total).toBeGreaterThanOrEqual(SHIPS.frigate.attack * 0.8 - 1e-9)
    expect(total).toBeLessThanOrEqual(SHIPS.frigate.attack * 1.2 + 1e-9)
    // The destroyer shot back at the same time.
    expect(s.fleets['mine' as FleetId].ships[0].hull).toBeLessThan(SHIPS.frigate.hull)
    expect(s.battles[at].rounds).toBe(1)
  })

  it('gives ships their bonus against light ships, heavy ships or planetary defense', () => {
    /** Damage dealt by one ship of `attacker` to a lone `target` (ship or a colony's defense) in one day. */
    const dealt = (attacker: ShipType, target: ShipType) => {
      let s = cleanGame()
      const at = emptySystem(s)
      s = edit(s, (d) => {
        placeFleet(d, d.playerId, at, [attacker], 'mine')
        const theirs = placeFleet(d, rivalOf(d), at, [target], 'theirs')
        d.fleets[theirs].ships[0].hull = 1000 // survives the day, whatever hits it
        d.rng = 7 // the same roll for every pairing
      })
      return 1000 - stepMany(s, DAY).fleets['theirs' as FleetId].ships[0].hull
    }
    // Against a plain target the destroyer deals its attack; against a light one, double.
    const plain = dealt('destroyer', 'colonyShip') / SHIPS.destroyer.attack
    expect(dealt('destroyer', 'scout') / SHIPS.destroyer.attack).toBeCloseTo(plain * SHIPS.destroyer.damageVs.light)
    expect(dealt('frigate', 'colonyShip') / SHIPS.frigate.attack).toBeCloseTo(plain * SHIPS.frigate.damageVs.heavy)
    expect(dealt('monitor', 'colonyShip') / SHIPS.monitor.attack).toBeCloseTo(plain * SHIPS.monitor.damageVs.heavy)

    // The monitor breaks planetary defense at triple its attack.
    const siege = (ship: ShipType) => {
      let s = cleanGame()
      const rival = rivalOf(s)
      const home = s.empires[rival].homeSystemId
      s = edit(s, (d) => {
        placeFleet(d, d.playerId, home, [ship], 'mine')
        // Plenty of defense, so no hit is cut short at 0.
        Object.values(d.planets).find((p) => p.colony?.owner === rival)!.colony!.defense = 1000
        d.rng = 7
      })
      // Read from the report (the colony's guns end the battle in a round, and its defense
      // is cut back to its maximum after it).
      const report = stepMany(s, DAY).battleReports.at(-1)!
      return report.sides.find((side) => side.empireId === rival)!.defenseLost
    }
    expect(siege('monitor') / SHIPS.monitor.attack).toBeCloseTo((siege('cruiser') / SHIPS.cruiser.attack) * SHIPS.monitor.damageVs.planet)
  })

  it('fights until one side is gone, deterministically', () => {
    const play = () => {
      let s = cleanGame()
      const at = emptySystem(s)
      s = edit(s, (d) => {
        placeFleet(d, d.playerId, at, ['frigate', 'frigate', 'frigate'], 'mine')
        placeFleet(d, rivalOf(d), at, ['frigate', 'frigate'], 'theirs')
      })
      return stepMany(s, DAY * 20)
    }
    const s = play()
    expect(s).toEqual(play())
    const report = s.battleReports.at(-1)!
    expect(report.rounds).toBeGreaterThan(1)
    expect(report.outcomes).toEqual(['victory', 'defeat'])
    expect(s.fleets['theirs' as FleetId]).toBeUndefined()
  })
})

describe('sieges', () => {
  /** The player's frigates at the rival homeworld. */
  function assault(frigates: number): { s: GameState; rival: EmpireId; target: SystemId } {
    const base = cleanGame()
    const rival = rivalOf(base)
    const target = homeworld(base, rival).systemId
    const s = edit(base, (d) => {
      placeFleet(d, d.playerId, target, Array.from({ length: frigates }, () => 'frigate' as const), 'mine')
    })
    return { s, rival, target }
  }

  it('wears planetary defense down while the planet shoots back, then besieges it', () => {
    const { s: start, rival } = assault(3)
    expect(homeworld(start, rival).colony!.defense).toBe(BASE_DEFENSE)
    let s = stepMany(start, DAY)
    const after1 = homeworld(s, rival).colony!.defense
    expect(after1).toBeLessThan(BASE_DEFENSE)
    expect(s.fleets['mine' as FleetId].ships.some((sh) => sh.hull < SHIPS.frigate.hull)).toBe(true)
    s = stepMany(s, DAY * 5)
    const home = homeworld(s, rival)
    expect(home.colony!.defense).toBe(0)
    expect(isBesieged(s, home)).toBe(true)
    expect(s.log.some((e) => e.empireId === rival && e.message.key === 'log.colonyBesieged')).toBe(true)
    expect(s.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.siegeBegun')).toBe(true)
    expect(s.battleReports.at(-1)!.outcomes).toEqual(['victory', 'defeat'])
    expect(s.battles).toEqual({})
  })

  it('stops a besieged colony’s production and construction, and lets defense regenerate once the enemy leaves', () => {
    const { s: start, rival } = assault(3)
    let s = edit(start, (d) => {
      Object.values(d.planets).find((p) => p.colony?.owner === rival)!.colony!.defense = 0
    })
    const tile = homeworld(s, rival).surface.findIndex((t) => t.terrain === 'plain' && !t.building)
    s = run(s, { type: 'build', empireId: rival, planetId: homeworld(s, rival).id, tile, building: 'mine' })
    const report = colonyReport(s, homeworld(s, rival))
    expect([report.credits, report.alloys, report.research]).toEqual([0, 0, 0])
    const alloys = s.empires[rival].alloys
    const population = homeworld(s, rival).colony!.population
    s = stepMany(s, DAY * 3)
    expect(s.empires[rival].alloys).toBe(alloys)
    expect(homeworld(s, rival).colony!.population).toBe(population)
    expect(homeworld(s, rival).colony!.construction[0].daysLeft).toBe(8)
    expect(homeworld(s, rival).colony!.defense).toBe(0)

    s = edit(s, (d) => {
      delete d.fleets['mine' as FleetId]
    })
    s = stepMany(s, DAY)
    expect(homeworld(s, rival).colony!.defense).toBe(DEFENSE_REGEN)
    s = stepMany(s, DAY * 10)
    expect(homeworld(s, rival).colony!.defense).toBe(BASE_DEFENSE)
  })

  it('raises max defense with staffed Defense Batteries', () => {
    const s = edit(newGame(), (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      home.surface.find((t) => t.terrain === 'plain' && !t.building)!.building = 'defenseBattery'
    })
    expect(maxDefense(s, homeworld(s))).toBe(BASE_DEFENSE + BUILDING_OUTPUT.defenseBatteryDefense)
    expect(homeworld(stepMany(s, DAY * 4), s.playerId).colony!.defense).toBe(BASE_DEFENSE + 4 * DEFENSE_REGEN)
  })

  it('repairs damaged ships elsewhere only with Field Repairs, and not in battle', () => {
    const damaged = (techs: TechId[], enemy: boolean) => {
      let s = edit(cleanGame(), (d) => {
        d.empires[d.playerId].techs = techs
        const at = emptySystem(d)
        const id = placeFleet(d, d.playerId, at, ['frigate'], 'mine')
        d.fleets[id].ships[0].hull = 10
        // An unarmed enemy: the frigate fights it, so it is in battle that day.
        if (enemy) placeFleet(d, rivalOf(d), at, ['colonyShip', 'colonyShip', 'colonyShip', 'colonyShip'], 'theirs')
      })
      s = stepMany(s, DAY)
      return s.fleets['mine' as FleetId].ships[0].hull
    }
    expect(damaged([], false)).toBe(10)
    expect(damaged(['fieldRepairs'], false)).toBeCloseTo(10 + SHIPS.frigate.hull * TECH_EFFECTS.fieldRepairRate)
    expect(damaged(['fieldRepairs'], true)).toBe(10)
  })

  it('repairs damaged ships at a system with their own Shipyard', () => {
    let s = edit(cleanGame(), (d) => {
      const id = placeFleet(d, d.playerId, d.empires[d.playerId].homeSystemId, ['frigate'], 'mine')
      d.fleets[id].ships[0].hull = 10
    })
    s = stepMany(s, DAY)
    expect(s.fleets['mine' as FleetId].ships[0].hull).toBeCloseTo(10 + SHIPS.frigate.hull * REPAIR_RATE)
    s = stepMany(s, DAY * 20)
    expect(s.fleets['mine' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull)
  })
})

describe('invasion', () => {
  /** Transports at the rival homeworld, with its defense already down. */
  function landing(transports: number, population: number) {
    const base = cleanGame()
    const rival = rivalOf(base)
    const s = edit(base, (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === rival)!
      home.colony!.defense = 0
      home.colony!.population = population
      placeFleet(d, d.playerId, home.systemId, [...Array.from({ length: transports }, () => 'troopTransport' as const), 'frigate'], 'mine')
    })
    return { s, rival, planetId: homeworld(s, rival).id }
  }

  it('captures a besieged colony with its buildings when the troops outnumber the defenders', () => {
    const { s, rival, planetId } = landing(1, 4)
    const buildings = s.planets[planetId].surface.map((t) => t.building)
    const after = run(s, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId })
    const planet = after.planets[planetId]
    expect(planet.colony).toMatchObject({ owner: s.playerId, population: 2, construction: [], shipQueue: [], defense: 0 })
    expect(planet.surface.map((t) => t.building)).toEqual(buildings)
    expect(after.fleets['mine' as FleetId].ships.map((sh) => sh.type)).toEqual(['frigate'])
    // 5 troops against 4: one survives, not enough to crew a transport.
    const params = { planet: planetId, troops: TROOPS_PER_TRANSPORT, defenders: 4, survivors: 1, transports: 0 }
    const invasionLog = after.log.filter((e) => e.message.key === 'log.colonyCaptured' || e.message.key === 'log.colonyLost')
    expect(invasionLog.map((e) => [e.empireId, e.message])).toEqual([
      [s.playerId, { key: 'log.colonyCaptured', params }],
      [rival, { key: 'log.colonyLost', params }],
    ])
    // It was the rival's only colony: the rival is out.
    expect(after.empires[rival].eliminatedAt).toBe(s.tick)
    // The captured system is now the player's to see.
    expect(after.empires[s.playerId].knowledge[planet.systemId]).toBe('visible')
  })

  it('brings survivors back aboard, more the bigger the edge over the defenders', () => {
    // 4 transports (20 troops) against 4 defenders: 16 survive, crewing 3 transports.
    const { s, planetId } = landing(4, 4)
    const damaged = edit(s, (d) => void (d.fleets['mine' as FleetId].ships[0].hull = 5))
    const after = run(damaged, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId })
    const ships = after.fleets['mine' as FleetId].ships
    expect(ships.filter((sh) => sh.type === 'troopTransport')).toHaveLength(3)
    // The damaged transport is the one left behind.
    expect(ships.some((sh) => sh.id === damaged.fleets['mine' as FleetId].ships[0].id)).toBe(false)
    expect(after.log.find((e) => e.message.key === 'log.colonyCaptured')!.message.params).toMatchObject({ survivors: 16, transports: 3 })
    // A narrow win leaves fewer: 20 troops against 14 defenders, 6 survive, one crew.
    const narrow = landing(4, 14)
    const close = run(narrow.s, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId: narrow.planetId })
    expect(close.fleets['mine' as FleetId].ships.filter((sh) => sh.type === 'troopTransport')).toHaveLength(1)
  })

  it('keeps a fleet of transports alone when survivors crew some of them', () => {
    const { s, planetId } = landing(3, 2)
    const only = edit(s, (d) => void (d.fleets['mine' as FleetId].ships = d.fleets['mine' as FleetId].ships.filter((sh) => sh.type === 'troopTransport')))
    const after = run(only, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId })
    // 15 troops against 2: 13 survive, two crews.
    expect(after.fleets['mine' as FleetId].ships).toHaveLength(2)
  })

  it('loses the troops when the defenders hold, but costs them population', () => {
    const { s, rival, planetId } = landing(1, 8)
    const after = run(s, { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId })
    expect(after.planets[planetId].colony).toMatchObject({ owner: rival, population: 3 })
    expect(after.fleets['mine' as FleetId].ships.map((sh) => sh.type)).toEqual(['frigate'])
    expect(after.log.at(-2)!.message.key).toBe('log.invasionFailed')
  })

  it('needs transports, an enemy colony, and a siege', () => {
    const { s, planetId } = landing(1, 4)
    const cmd = { type: 'invade', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId } as const
    const defended = edit(s, (d) => void (d.planets[planetId].colony!.defense = 5))
    expect(() => run(defended, cmd)).toThrow(/notBesieged/)
    const noTroops = edit(s, (d) => void (d.fleets['mine' as FleetId].ships = d.fleets['mine' as FleetId].ships.filter((sh) => sh.type !== 'troopTransport')))
    expect(() => run(noTroops, cmd)).toThrow(/noTroopTransports/)
    const own = edit(s, (d) => {
      const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
      d.fleets['mine' as FleetId].systemId = home.systemId
    })
    expect(() => run(own, { ...cmd, planetId: homeworld(own).id })).toThrow(/notEnemyColony/)
  })
})
