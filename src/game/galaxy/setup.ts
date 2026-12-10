// createGame(options): a new galaxy with the player and rival empires on their homeworlds.
import {
  DEFAULT_EMPIRE_COLOR,
  EMPIRE_COLORS,
  HOMEWORLD_BUILDINGS,
  HOMEWORLD_MIN_PLAIN,
  HOMEWORLD_POPULATION,
  MAX_RIVALS_BY_SIZE,
  MIN_RIVALS,
  START_ALLOYS,
  START_CREDITS,
  START_SHIPS,
} from '../data/empires'
import { BASE_DEFENSE } from '../data/combat'
import { generateGalaxy, generateSurface, type Galaxy } from './generate'
import { generateName } from './names'
import { hopDistances } from './graph'
import { Rng, seedFromString } from '../rng'
import { TEMPERAMENTS } from '../data/diplomacy'
import { emptyMemory } from '../ai/memory'
import { addFleet, newShips } from '../state'
import { EMPIRE_TITLES, type Empire, type EmpireId, type GameOptions, type GameState, type Planet, type SystemId, type Tile } from '../types'
import { updateVisibility } from './visibility'

export const empireId = (index: number) => `e${index}` as EmpireId

/** How many random starting systems pickHomeSystems tries before keeping the best spread. */
const HOME_PLACEMENT_TRIES = 12

/**
 * `count` systems spread as far apart as possible: greedy farthest-point picks by lane
 * hops (ties broken by straight-line distance), from several random starts.
 */
export function pickHomeSystems(rng: Rng, galaxy: Galaxy, count: number): SystemId[] {
  const ids = Object.keys(galaxy.systems) as SystemId[]
  const hops = new Map(ids.map((id) => [id, hopDistances(galaxy.systems, id)]))
  const euclid = (a: SystemId, b: SystemId) =>
    Math.hypot(galaxy.systems[a].x - galaxy.systems[b].x, galaxy.systems[a].y - galaxy.systems[b].y)
  // Score of a candidate: its closest chosen system, by hops then by distance.
  const spread = (id: SystemId, chosen: SystemId[]) => ({
    hops: Math.min(...chosen.map((c) => hops.get(id)!.get(c)!)),
    dist: Math.min(...chosen.map((c) => euclid(id, c))),
  })
  const better = (a: { hops: number; dist: number }, b: { hops: number; dist: number }) =>
    a.hops > b.hops || (a.hops === b.hops && a.dist > b.dist)

  let best: { homes: SystemId[]; score: { hops: number; dist: number } } | null = null
  for (let attempt = 0; attempt < HOME_PLACEMENT_TRIES; attempt++) {
    const homes = [rng.pick(ids)]
    while (homes.length < count) {
      let pick: SystemId | null = null
      let pickScore = { hops: -1, dist: -1 }
      for (const id of ids) {
        if (homes.includes(id)) continue
        const score = spread(id, homes)
        if (better(score, pickScore)) [pick, pickScore] = [id, score]
      }
      homes.push(pick!)
    }
    const score = homes.reduce(
      (min, id, i) => {
        const s = spread(id, homes.filter((_, j) => j !== i))
        return better(min, s) ? s : min
      },
      { hops: Infinity, dist: Infinity },
    )
    if (!best || better(score, best.score)) best = { homes, score }
  }
  return best!.homes
}

/** A medium terran surface with room to grow and the homeworld buildings already placed. */
export function homeworldSurface(rng: Rng): Tile[] {
  let surface = generateSurface(rng, 'terran', 'medium')
  const count = (s: Tile[], t: Tile['terrain']) => s.filter((tile) => tile.terrain === t).length
  for (let i = 0; i < 50 && (count(surface, 'plain') < HOMEWORLD_MIN_PLAIN || count(surface, 'ore') < 1); i++) {
    surface = generateSurface(rng, 'terran', 'medium')
  }
  if (count(surface, 'ore') < 1) surface[0] = { terrain: 'ore', building: null, builtAt: 0 }

  const tiles = surface.map((t) => ({ ...t }))
  const free = (terrain: Tile['terrain']) =>
    rng.shuffle(tiles.map((t, i) => (t.terrain === terrain && !t.building ? i : -1)).filter((i) => i >= 0))
  for (const building of HOMEWORLD_BUILDINGS) {
    const index = (building === 'mine' ? free('ore') : [])[0] ?? free('plain')[0] ?? free('ore')[0]
    if (index !== undefined) tiles[index].building = building
  }
  return tiles
}

export function normalizeOptions(options: GameOptions): GameOptions {
  return {
    ...options,
    rivals: Math.max(MIN_RIVALS, Math.min(MAX_RIVALS_BY_SIZE[options.galaxySize], Math.round(options.rivals))),
    empireName: options.empireName.trim(),
    randomEvents: options.randomEvents !== false,
    empireColor: (EMPIRE_COLORS as readonly number[]).includes(options.empireColor) ? options.empireColor : DEFAULT_EMPIRE_COLOR,
  }
}

export function createGame(rawOptions: GameOptions): GameState {
  const options = normalizeOptions(rawOptions)
  const rng = new Rng(seedFromString(options.seed))
  const galaxy = generateGalaxy(rng, options.galaxySize)
  const empireCount = options.rivals + 1
  const homes = pickHomeSystems(rng, galaxy, empireCount)

  const planets = { ...galaxy.planets }
  const usedNames = new Set(Object.values(galaxy.systems).map((s) => s.name))
  const titles = rng.shuffle(EMPIRE_TITLES)
  const rivalColors = rng.shuffle(EMPIRE_COLORS.filter((c) => c !== options.empireColor))
  // Rivals' temperaments from a stream of their own, so the rest of the galaxy is as before.
  const temperaments = new Rng(seedFromString(`${options.seed}:temperament`))
  const empires: Record<EmpireId, Empire> = {}
  const empireOrder: EmpireId[] = []

  homes.forEach((homeSystemId, i) => {
    const id = empireId(i)
    const isPlayer = i === 0
    let name = isPlayer ? options.empireName : ''
    while (!name || (!isPlayer && usedNames.has(name))) name = generateName(rng)
    usedNames.add(name)
    empires[id] = {
      id,
      name,
      title: isPlayer && options.empireName ? null : titles[i % titles.length],
      color: isPlayer ? options.empireColor : rivalColors[i - 1],
      isPlayer,
      pirate: false,
      temperament: isPlayer ? 'balanced' : temperaments.pick(TEMPERAMENTS),
      homeSystemId,
      credits: START_CREDITS,
      alloys: START_ALLOYS,
      techs: [],
      researching: null,
      researchProgress: {},
      researchQueue: [],
      bankrupt: false,
      shipsBuilt: 0,
      shipsLost: 0,
      superweaponsBuilt: {},
      atomicBombs: 0,
      eliminatedAt: null,
      knowledge: {},
      networks: {},
      counterIntel: 'none',
      alertUntil: null,
      machines: [],
      megaprojectFocus: true,
    }
    empireOrder.push(id)

    // The homeworld replaces the planet nearest the middle orbit.
    const system = galaxy.systems[homeSystemId]
    const pid = system.planetIds[Math.floor((system.planetIds.length - 1) / 2)]
    const homeworld: Planet = {
      ...planets[pid],
      type: 'terran',
      size: 'medium',
      surface: homeworldSurface(rng),
      colony: { owner: id, population: HOMEWORLD_POPULATION, construction: [], shipQueue: [], repeatShip: null, rallyPoint: null, defense: BASE_DEFENSE, unrest: 0, agitatedUntil: null },
    }
    planets[pid] = homeworld
  })

  let state: GameState = {
    options,
    rng: rng.state,
    tick: 0,
    nextId: 1,
    systems: galaxy.systems,
    planets,
    lanes: galaxy.lanes,
    empires,
    fleets: {},
    empireOrder,
    playerId: empireOrder[0],
    log: [],
    battles: {},
    battleReports: [],
    outcome: null,
    pendingBattles: [],
    pendingInvasions: [],
    laneBattles: [],
    offers: [],
    pirates: {},
    rememberedOrders: {},
    relations: {},
    proposals: [],
    megaprojects: [],
    lostMegaprojects: [],
    ai: Object.fromEntries(empireOrder.filter((id) => !empires[id].isPlayer).map((id) => [id, emptyMemory()])),
  }
  for (const id of empireOrder) {
    if (START_SHIPS.length === 0) break
    const [ships, withShips] = newShips(state, START_SHIPS, id)
    state = addFleet(withShips, id, empires[id].homeSystemId, ships)[1]
  }
  return updateVisibility(state)
}
