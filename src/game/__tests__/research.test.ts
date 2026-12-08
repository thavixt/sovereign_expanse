import { describe, expect, it } from 'vitest'
import { BUILDING_OUTPUT } from '../data/buildings'
import { BASE_DEFENSE } from '../data/combat'
import { GROWTH_RATE } from '../data/economy'
import { HABITABILITY } from '../data/planets'
import { SHIPS } from '../data/ships'
import { SHIPBUILDING_COSTS, TECH_EFFECTS, TECH_TREE, TECHS, TIER_COSTS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { maxDefense } from '../combat/combat'
import { colonyReport, empireReport, habitabilityFor, housingOf, moraleOutput } from '../economy/economy'
import { maxHull, modifiersOf, shipAttack, shipSpeed, shipUpkeep } from '../economy/modifiers'
import { fleetSpeed } from '../fleets/movement'
import { deserializeGame, serializeGame } from '../save'
import { TECH_IDS, type GameState, type PlanetId, type ShipId, type TechId } from '../types'
import { visibleSystems } from '../galaxy/visibility'
import { edit, expectedOutput, homeworld, newGame, playerFleets, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY

/** The player knows `techs` (test setup). */
const withTechs = (s: GameState, techs: TechId[]) =>
  edit(s, (d) => {
    d.empires[d.playerId].techs = techs
  })

/** Replaces a free plain tile of the homeworld with `count` Research Labs (test setup). */
const withLabs = (s: GameState, count: number) =>
  edit(s, (d) => {
    const home = Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!
    home.surface.filter((t) => t.terrain === 'plain' && !t.building).slice(0, count).forEach((t) => (t.building = 'researchLab'))
    home.colony!.population = 10
  })

describe('tech tree', () => {
  it('has economy and expansion at four tiers, military at six, and shipbuilding after Hardened Hulls', () => {
    expect(Object.keys(TECHS).sort()).toEqual([...TECH_IDS].sort())
    for (const [branch, tiers] of [['economy', 4], ['military', 6], ['expansion', 4]] as const) {
      const ids = TECH_TREE[branch]
      expect(ids).toHaveLength(tiers)
      ids.forEach((id, i) => {
        expect(TECHS[id]).toMatchObject({ tier: i + 1, cost: TIER_COSTS[i], requires: i === 0 ? null : ids[i - 1] })
      })
    }
    TECH_TREE.shipbuilding.forEach((id, i) => {
      expect(TECHS[id]).toMatchObject({ cost: SHIPBUILDING_COSTS[i], requires: i === 0 ? 'hardenedHulls' : TECH_TREE.shipbuilding[i - 1] })
    })
    // Every ship that needs research names a tech in the tree.
    for (const ship of Object.values(SHIPS)) if (ship.requires) expect(TECHS[ship.requires]).toBeDefined()
  })
})

describe('research projects', () => {
  it('only allows techs whose previous tier is done, and not done ones', () => {
    const s = newGame()
    const set = (tech: TechId | null) => ({ type: 'setResearch', empireId: s.playerId, tech }) as const
    expect(() => run(s, set('orbitalTrade'))).toThrow(/techLocked/)
    expect(run(s, set('efficientMining')).empires[s.playerId].researching).toBe('efficientMining')
    const done = withTechs(s, ['efficientMining'])
    expect(() => run(done, set('efficientMining'))).toThrow(/techResearched/)
    expect(run(done, set('orbitalTrade')).empires[s.playerId].researching).toBe('orbitalTrade')
    expect(run(run(done, set('orbitalTrade')), set(null)).empires[s.playerId].researching).toBeNull()
  })

  it('adds the labs’ daily points and finishes the project at its cost', () => {
    let s = withLabs(newGame(), 3)
    const perDay = empireReport(s, s.playerId).research
    expect(perDay).toBeCloseTo(expectedOutput(s, homeworld(s), 'researchLab', BUILDING_OUTPUT.researchLabResearch))
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: 'efficientMining' })
    s = stepMany(s, DAY * 2)
    expect(s.empires[s.playerId].researchProgress.efficientMining).toBeCloseTo(2 * perDay)

    s = stepMany(s, DAY * Math.ceil(TECHS.efficientMining.cost / perDay))
    const player = s.empires[s.playerId]
    expect(player.techs).toContain('efficientMining')
    expect(player.researching).toBeNull()
    expect(player.researchProgress.efficientMining).toBeUndefined()
    expect(s.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.techResearched' && e.message.params?.tech === 'efficientMining')).toBe(true)
  })

  it('keeps points when switching projects, and loses them with no project', () => {
    let s = withLabs(newGame(), 2)
    const perDay = empireReport(s, s.playerId).research
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: 'efficientMining' })
    s = stepMany(s, DAY * 3)
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: 'hardenedHulls' })
    s = stepMany(s, DAY * 2)
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: null })
    s = stepMany(s, DAY * 4)
    expect(s.empires[s.playerId].researchProgress).toEqual({ efficientMining: 3 * perDay, hardenedHulls: 2 * perDay })
  })

  it('saves and loads research in progress', () => {
    let s = withLabs(newGame(), 2)
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: 'improvedDrives' })
    s = stepMany(s, DAY * 3)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })
})

describe('tech effects', () => {
  const base = newGame()
  const home = (s: GameState) => colonyReport(s, homeworld(s))

  it('Efficient Mining and Orbital Trade raise mine and trade hub output', () => {
    const s = withTechs(base, ['efficientMining', 'orbitalTrade'])
    // Bonuses are output, so morale scales them too.
    const morale = moraleOutput(home(base).morale)
    expect(home(s).alloys).toBeCloseTo(home(base).alloys + TECH_EFFECTS.mineBonus * morale)
    expect(home(s).credits).toBeCloseTo(home(base).credits + TECH_EFFECTS.tradeBonus * morale)
  })

  it('Arcology Design raises Habitat Dome housing', () => {
    const s = withTechs(base, ['arcologyDesign'])
    expect(housingOf(homeworld(s), s.empires[s.playerId])).toBe(housingOf(homeworld(base), base.empires[base.playerId]) + TECH_EFFECTS.domeBonus)
  })

  it('Automated Labs frees Research Labs from needing workers', () => {
    const labs = edit(withLabs(base, 2), (d) => {
      Object.values(d.planets).find((p) => p.colony?.owner === d.playerId)!.colony!.population = 3
    })
    expect(home(labs).jobs).toBe(5)
    const automated = withTechs(labs, ['automatedLabs'])
    expect(home(automated).jobs).toBe(3)
    expect(home(automated).research).toBeCloseTo(expectedOutput(automated, homeworld(automated), 'researchLab', BUILDING_OUTPUT.researchLabResearch))
  })

  it('Hardened Hulls strengthens new ships and the ones already built', () => {
    let s = withLabs(base, 4)
    const scout = playerFleets(s)[0]
    s = edit(s, (d) => {
      d.empires[d.playerId].researching = 'hardenedHulls'
      d.empires[d.playerId].researchProgress = { hardenedHulls: TECHS.hardenedHulls.cost - 1 }
      d.fleets[scout.id].ships[0].hull = 5
      // Away from the Shipyard, so no repairs mix in.
      d.fleets[scout.id].systemId = d.systems[scout.systemId].neighbours[0]
    })
    s = stepMany(s, DAY)
    expect(s.empires[s.playerId].techs).toContain('hardenedHulls')
    expect(s.fleets[scout.id].ships[0].hull).toBeCloseTo(5 * TECH_EFFECTS.hullMultiplier)
    expect(maxHull('frigate', s.empires[s.playerId])).toBeCloseTo(SHIPS.frigate.hull * TECH_EFFECTS.hullMultiplier)
    s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: homeworld(s).id, ship: 'scout' })
    s = stepMany(s, DAY * SHIPS.scout.days)
    const built = playerFleets(s).find((f) => f.id !== scout.id)!
    expect(built.ships[0].hull).toBeCloseTo(SHIPS.scout.hull * TECH_EFFECTS.hullMultiplier)
  })

  it('Targeting Computers and Improved Drives raise attack and speed', () => {
    const s = withTechs(base, ['targetingComputers', 'improvedDrives'])
    const player = s.empires[s.playerId]
    expect(shipAttack('frigate', player)).toBeCloseTo(SHIPS.frigate.attack * TECH_EFFECTS.attackMultiplier)
    expect(shipSpeed('scout', player)).toBeCloseTo(SHIPS.scout.speed * TECH_EFFECTS.speedMultiplier)
    expect(fleetSpeed(playerFleets(s)[0], player)).toBeCloseTo(SHIPS.scout.speed * TECH_EFFECTS.speedMultiplier)
  })

  it('Composite Armor and Plasma Weapons stack on Hardened Hulls and Targeting Computers', () => {
    let s = withTechs(base, ['hardenedHulls', 'targetingComputers', 'plasmaWeapons'])
    const scout = playerFleets(s)[0]
    s = edit(s, (d) => {
      d.empires[d.playerId].researching = 'compositeArmor'
      d.empires[d.playerId].researchProgress = { compositeArmor: TECHS.compositeArmor.cost }
      d.fleets[scout.id].ships[0].hull = 5
      d.fleets[scout.id].systemId = d.systems[scout.systemId].neighbours[0]
    })
    s = withLabs(s, 1)
    s = stepMany(s, DAY)
    const player = s.empires[s.playerId]
    expect(player.techs).toContain('compositeArmor')
    expect(s.fleets[scout.id].ships[0].hull).toBeCloseTo(5 * TECH_EFFECTS.armorMultiplier)
    expect(maxHull('cruiser', player)).toBeCloseTo(SHIPS.cruiser.hull * TECH_EFFECTS.hullMultiplier * TECH_EFFECTS.armorMultiplier)
    expect(shipAttack('cruiser', player)).toBeCloseTo(SHIPS.cruiser.attack * TECH_EFFECTS.attackMultiplier * TECH_EFFECTS.plasmaMultiplier)
  })

  it('Fleet Logistics lowers ship upkeep', () => {
    const s = withTechs(base, ['fleetLogistics'])
    expect(shipUpkeep('battleship', s.empires[s.playerId])).toBeCloseTo(SHIPS.battleship.upkeep * TECH_EFFECTS.shipUpkeepMultiplier)
    // The starting scout's upkeep, in the empire's daily credits.
    expect(empireReport(s, s.playerId).shipUpkeep).toBeCloseTo(SHIPS.scout.upkeep * TECH_EFFECTS.shipUpkeepMultiplier)
  })

  it('the Shipbuilding techs unlock their ships', () => {
    const planetId = homeworld(base).id
    const rich = edit(base, (d) => {
      d.empires[d.playerId].credits = 1000
      d.empires[d.playerId].alloys = 1000
    })
    const unlocks = { destroyerDesign: 'destroyer', siegeMonitors: 'monitor', battleshipDesign: 'battleship' } as const
    for (const [tech, ship] of Object.entries(unlocks) as [TechId, (typeof unlocks)[keyof typeof unlocks]][]) {
      const cmd = { type: 'buildShip', empireId: base.playerId, planetId, ship } as const
      expect(() => run(rich, cmd)).toThrow(/needsTech/)
      expect(run(withTechs(rich, [tech]), cmd).planets[planetId].colony!.shipQueue[0].ship).toBe(ship)
    }
  })

  it('Cruiser Design unlocks the Cruiser', () => {
    const planetId = homeworld(base).id
    const cmd = { type: 'buildShip', empireId: base.playerId, planetId, ship: 'cruiser' } as const
    expect(() => run(base, cmd)).toThrow(/needsTech/)
    const s = edit(withTechs(base, ['cruiserDesign']), (d) => {
      d.empires[d.playerId].alloys = 500
    })
    expect(run(s, cmd).planets[planetId].colony!.shipQueue[0].ship).toBe('cruiser')
  })

  it('Planetary Shields multiplies planetary defense', () => {
    const s = withTechs(base, ['planetaryShields'])
    expect(maxDefense(s, homeworld(s))).toBe(BASE_DEFENSE * TECH_EFFECTS.defenseMultiplier)
    // The colony's defense regenerates up to the new maximum.
    expect(homeworld(stepMany(s, DAY * 3)).colony!.defense).toBe(BASE_DEFENSE * TECH_EFFECTS.defenseMultiplier)
  })

  it('Long-Range Sensors extends colony and ship sensor range by a lane', () => {
    const noShips = edit(base, (d) => {
      d.fleets = {}
    })
    const before = visibleSystems(noShips, noShips.playerId).size
    const after = visibleSystems(withTechs(noShips, ['longRangeSensors']), noShips.playerId).size
    expect(after).toBeGreaterThan(before)
  })

  it('Frontier Medicine starts colonies bigger and speeds up growth', () => {
    const player = withTechs(base, ['frontierMedicine']).empires[base.playerId]
    expect(modifiersOf(player).colonyStartPopulation).toBe(TECH_EFFECTS.colonyStartPopulation)
    expect(modifiersOf(player).growthRate).toBeCloseTo(GROWTH_RATE + TECH_EFFECTS.growthBonus)
    // A new colony starts with the bigger population.
    const target = Object.values(base.planets).find((p) => p.systemId !== homeworld(base).systemId && p.type !== 'gas' && !p.colony)!
    let s = edit(withTechs(base, ['frontierMedicine']), (d) => {
      const fleet = Object.values(d.fleets).find((f) => f.owner === d.playerId)!
      fleet.ships = [{ id: 'cs' as ShipId, type: 'colonyShip', hull: 20 }]
      fleet.systemId = target.systemId
    })
    s = run(s, { type: 'colonise', empireId: s.playerId, fleetId: playerFleets(s)[0].id, planetId: target.id as PlanetId })
    expect(s.planets[target.id].colony!.population).toBe(TECH_EFFECTS.colonyStartPopulation)
  })

  it('Xenoterraforming makes barren and ice worlds more habitable', () => {
    const player = withTechs(base, ['xenoterraforming']).empires[base.playerId]
    expect(habitabilityFor('ice', player)).toBeCloseTo(HABITABILITY.ice + TECH_EFFECTS.habitabilityBonus)
    expect(habitabilityFor('barren', player)).toBeCloseTo(HABITABILITY.barren + TECH_EFFECTS.habitabilityBonus)
    expect(habitabilityFor('terran', player)).toBe(HABITABILITY.terran)
    expect(habitabilityFor('gas', player)).toBe(0)
  })
})

describe('research queue', () => {
  const queue = (s: GameState, tech: TechId) => run(s, { type: 'queueResearch', empireId: s.playerId, tech })
  const unqueue = (s: GameState, tech: TechId) => run(s, { type: 'unqueueResearch', empireId: s.playerId, tech })
  const player = (s: GameState) => s.empires[s.playerId]

  it('queues a tech after its missing prerequisites, starting the first if nothing is researched', () => {
    let s = queue(newGame(), 'arcologyDesign')
    expect(player(s).researching).toBe('efficientMining')
    expect(player(s).researchQueue).toEqual(['orbitalTrade', 'arcologyDesign'])
    // Already planned techs aren't added twice; others go to the end.
    s = queue(s, 'hardenedHulls')
    expect(player(s).researchQueue).toEqual(['orbitalTrade', 'arcologyDesign', 'hardenedHulls'])
    expect(() => queue(s, 'orbitalTrade')).toThrow(/techQueued/)
    expect(() => queue(s, 'efficientMining')).toThrow(/techQueued/)
    expect(() => queue(withTechs(s, ['hardenedHulls']), 'hardenedHulls')).toThrow(/techResearched/)
  })

  it('starts the next queued tech when the current one is done', () => {
    let s = withLabs(newGame(), 3)
    s = queue(queue(s, 'efficientMining'), 'hardenedHulls')
    const perDay = empireReport(s, s.playerId).research
    s = stepMany(s, Math.ceil(TECHS.efficientMining.cost / perDay) * DAY)
    expect(player(s).techs).toContain('efficientMining')
    expect(player(s).researching).toBe('hardenedHulls')
    expect(player(s).researchQueue).toEqual([])
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('removes a tech with the queued techs that need it', () => {
    let s = queue(queue(newGame(), 'arcologyDesign'), 'hardenedHulls')
    s = unqueue(s, 'orbitalTrade')
    expect(player(s).researchQueue).toEqual(['hardenedHulls'])
    expect(() => unqueue(s, 'orbitalTrade')).toThrow(/notFound/)
  })

  it('choosing a queued tech now takes it out of the queue', () => {
    let s = queue(queue(newGame(), 'efficientMining'), 'hardenedHulls')
    s = run(s, { type: 'setResearch', empireId: s.playerId, tech: 'hardenedHulls' })
    expect(player(s)).toMatchObject({ researching: 'hardenedHulls', researchQueue: [] })
  })
})
