import { describe, expect, it } from 'vitest'
import { ATOMIC_BOMBS, SHIP_LIMITS, SHIPS } from '../data/ships'
import { TECHS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { addResearch } from '../economy/research'
import { deserializeGame, serializeGame } from '../save'
import { isShipBattle } from '../combat/combat'
import { validateCommand } from '../commands'
import type { EmpireId, FleetId, GameState, PlanetId, ShipId, ShipType, SystemId, TechId } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

function placeFleet(d: GameState, owner: EmpireId, systemId: SystemId, types: ShipType[], id: string): FleetId {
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

const emptySystem = (s: GameState): SystemId =>
  (Object.keys(s.systems) as SystemId[]).find(
    (id) => s.systems[id].planetIds.every((p) => !s.planets[p].colony) && !Object.values(s.fleets).some((f) => f.systemId === id),
  )!

/** No starting fleets, plenty of money, and the given techs for the player. */
const setup = (techs: TechId[] = []) =>
  edit(newGame(), (d) => {
    d.fleets = {}
    const p = d.empires[d.playerId]
    p.techs = [...techs]
    p.credits = 10_000
    p.alloys = 10_000
  })

const rivalOf = (s: GameState) => s.empireOrder[1]

describe('the superweapons branch', () => {
  it('opens after Targeting Computers, in three tiers', () => {
    expect(TECHS.suicideBomber.requires).toBe('targetingComputers')
    expect(TECHS.planetaryLaser.requires).toBe('suicideBomber')
    expect(TECHS.atomicBomb.requires).toBe('planetaryLaser')
  })

  it('needs the tech to build the ships', () => {
    const s = setup()
    const planetId = homeworld(s).id
    expect(validateCommand(s, { type: 'buildShip', empireId: s.playerId, planetId, ship: 'suicideBomber' })?.key).toBe('error.needsTech')
  })
})

describe('build limits', () => {
  it('allows only so many Suicide Bombers per game, and cancelling gives one back', () => {
    let s = setup(['targetingComputers', 'suicideBomber'])
    const planetId = homeworld(s).id
    const order = { type: 'buildShip', empireId: s.playerId, planetId, ship: 'suicideBomber' } as const
    for (let i = 0; i < SHIP_LIMITS.suicideBomber!; i++) s = run(s, order)
    expect(validateCommand(s, order)?.key).toBe('error.shipLimit')
    s = run(s, { type: 'cancelShip', empireId: s.playerId, planetId, index: 0 })
    expect(validateCommand(s, order)).toBeNull()
  })

  it('counts continuous production against the limit', () => {
    let s = setup(['targetingComputers', 'suicideBomber'])
    const planetId = homeworld(s).id
    s = run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId, ship: 'suicideBomber' })
    s = stepMany(s, DAY * (SHIPS.suicideBomber.days + 1) * (SHIP_LIMITS.suicideBomber! + 2))
    const built = Object.values(s.fleets).flatMap((f) => f.ships).filter((sh) => sh.type === 'suicideBomber')
    expect(built).toHaveLength(SHIP_LIMITS.suicideBomber!)
    expect(s.planets[planetId].colony!.shipQueue).toHaveLength(0)
  })
})

describe('Suicide Bomber', () => {
  it('destroys every enemy ship in the battle, and itself', () => {
    let s = setup()
    const rival = rivalOf(s)
    const at = emptySystem(s)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, at, ['suicideBomber', 'frigate'], 'mine')
      placeFleet(d, rival, at, ['cruiser', 'cruiser', 'frigate'], 'theirs')
    })
    expect(isShipBattle(s, at, s.playerId)).toBe(false)
    s = stepMany(s, DAY)
    expect(s.fleets['theirs' as FleetId]).toBeUndefined()
    expect(s.fleets['mine' as FleetId].ships.map((sh) => sh.type)).toEqual(['frigate'])
    expect(s.empires[rival].shipsLost).toBe(3)
    expect(s.empires[s.playerId].shipsLost).toBe(1)
    const report = s.battleReports.at(-1)!
    expect(report.sides.find((side) => side.empireId === rival)!.lost).toEqual({ cruiser: 2, frigate: 1 })
    expect(report.outcomes[0]).toBe('victory')
    expect(s.log.some((e) => e.message.key === 'log.bomberDetonated' && e.empireId === rival)).toBe(true)
  })

  it('does not go off without enemy ships', () => {
    let s = setup()
    const rival = rivalOf(s)
    const enemyHome = homeworld(s, rival)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, enemyHome.systemId, ['suicideBomber', 'frigate'], 'mine')
    })
    s = stepMany(s, DAY)
    expect(s.fleets['mine' as FleetId].ships.some((sh) => sh.type === 'suicideBomber')).toBe(true)
  })
})

describe('Planet Cracker', () => {
  it('shatters an enemy colony and is used up', () => {
    let s = setup(['planetaryLaser'])
    const rival = rivalOf(s)
    const target = homeworld(s, rival)
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, target.systemId, ['planetCracker', 'frigate'], 'mine')
    })
    s = run(s, { type: 'firePlanetLaser', empireId: s.playerId, fleetId: 'mine' as FleetId, planetId: target.id })
    const planet = s.planets[target.id]
    expect(planet).toMatchObject({ colony: null, ruin: 'shattered', surface: [] })
    expect(s.fleets['mine' as FleetId].ships.map((sh) => sh.type)).toEqual(['frigate'])
    expect(s.log.some((e) => e.empireId === rival && e.message.key === 'log.colonyShattered')).toBe(true)
    // The rival had one colony: it is out of the game.
    expect(s.empires[rival].eliminatedAt).not.toBeNull()
    // A shattered planet can't be settled or shattered again.
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, target.systemId, ['colonyShip', 'planetCracker'], 'second')
    })
    expect(validateCommand(s, { type: 'colonise', empireId: s.playerId, fleetId: 'second' as FleetId, planetId: target.id })?.key).toBe(
      'error.planetRuined',
    )
    expect(validateCommand(s, { type: 'firePlanetLaser', empireId: s.playerId, fleetId: 'second' as FleetId, planetId: target.id })?.key).toBe(
      'error.planetShattered',
    )
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('must be in the system, and not fire at its own colonies', () => {
    let s = setup(['planetaryLaser'])
    const mine = homeworld(s)
    const target = homeworld(s, rivalOf(s))
    s = edit(s, (d) => {
      placeFleet(d, d.playerId, mine.systemId, ['planetCracker'], 'cracker')
    })
    const fire = (planetId: PlanetId) => validateCommand(s, { type: 'firePlanetLaser', empireId: s.playerId, fleetId: 'cracker' as FleetId, planetId })
    expect(fire(target.id)?.key).toBe('error.notInSystem')
    expect(fire(mine.id)?.key).toBe('error.ownColony')
  })
})

describe('atomic bombs', () => {
  it('come with the research', () => {
    let s = setup(['planetaryLaser'])
    s = edit(s, (d) => {
      d.empires[d.playerId].researching = 'atomicBomb'
    })
    s = addResearch(s, s.playerId, TECHS.atomicBomb.cost)
    expect(s.empires[s.playerId].atomicBombs).toBe(ATOMIC_BOMBS)
  })

  it('wipe out a known enemy colony and leave the planet uninhabitable', () => {
    let s = setup()
    const rival = rivalOf(s)
    const target = homeworld(s, rival)
    s = edit(s, (d) => {
      d.empires[d.playerId].atomicBombs = 1
    })
    const bomb = { type: 'dropAtomicBomb', empireId: s.playerId, planetId: target.id } as const
    expect(validateCommand(s, bomb)?.key).toBe('error.systemUnknown')
    s = edit(s, (d) => {
      d.empires[d.playerId].knowledge[target.systemId] = 'explored'
    })
    s = run(s, bomb)
    const planet = s.planets[target.id]
    expect(planet.colony).toBeNull()
    expect(planet.ruin).toBe('irradiated')
    expect(planet.surface.every((t) => t.building === null)).toBe(true)
    expect(s.empires[s.playerId].atomicBombs).toBe(0)
    expect(s.empires[rival].eliminatedAt).not.toBeNull()
    expect(validateCommand(s, bomb)?.key).toBe('error.noAtomicBombs')
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('can’t hit your own colonies', () => {
    const s = edit(setup(), (d) => {
      d.empires[d.playerId].atomicBombs = 1
    })
    expect(validateCommand(s, { type: 'dropAtomicBomb', empireId: s.playerId, planetId: homeworld(s).id })?.key).toBe('error.notBombTarget')
  })
})
