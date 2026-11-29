// Galaxy generation: star positions (Poisson-disc dart throwing in an ellipse),
// hyperlanes, names, and each system's planets and their surfaces.
import {
  AREA_PER_STAR,
  GALAXY_ASPECT,
  MIN_STAR_DISTANCE,
  PLANETS_PER_SYSTEM,
  STAR_WEIGHTS,
  SYSTEM_COUNT,
} from '../data/galaxy'
import { PLANET_SIZE_SIDE, PLANET_SIZE_WEIGHTS, PLANET_TYPE_WEIGHTS, TERRAIN_WEIGHTS } from '../data/planets'
import type { Rng } from '../rng'
import type { GalaxySize, Lane, Planet, PlanetId, PlanetSize, PlanetType, StarSystem, SystemId, Tile } from '../types'
import { buildLanes, type Point } from './lanes'
import { uniqueNames } from './names'

export interface Galaxy {
  systems: Record<SystemId, StarSystem>
  planets: Record<PlanetId, Planet>
  lanes: Lane[]
}

export const systemId = (index: number) => `s${index}` as SystemId
export const planetId = (system: SystemId, orbit: number) => `${system}-p${orbit}` as PlanetId

/**
 * `count` points in an ellipse centred on (0, 0), each at least MIN_STAR_DISTANCE from the
 * others (shrinking that slightly if the area turns out too crowded).
 */
export function placeStars(rng: Rng, count: number): Point[] {
  const area = count * AREA_PER_STAR * MIN_STAR_DISTANCE ** 2
  const ry = Math.sqrt(area / (Math.PI * GALAXY_ASPECT))
  const rx = ry * GALAXY_ASPECT
  const points: Point[] = []
  let minDistance = MIN_STAR_DISTANCE
  while (points.length < count) {
    for (let attempt = 0; attempt < 500 && points.length < count; attempt++) {
      const r = Math.sqrt(rng.next())
      const angle = rng.next() * 2 * Math.PI
      // `|| 0` turns -0 into 0, which JSON would do anyway (a save must load back identical).
      const p = { x: Math.round(rx * r * Math.cos(angle)) || 0, y: Math.round(ry * r * Math.sin(angle)) || 0 }
      if (points.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= minDistance)) {
        points.push(p)
        attempt = 0
      }
    }
    minDistance *= 0.95
  }
  return points
}

export function generateSurface(rng: Rng, type: PlanetType, size: PlanetSize): Tile[] {
  if (type === 'gas') return []
  const side = PLANET_SIZE_SIDE[size]
  return Array.from({ length: side * side }, () => ({ terrain: rng.weighted(TERRAIN_WEIGHTS[type]), building: null, builtAt: 0 }))
}

function orbitZone(orbit: number, planetCount: number): keyof typeof PLANET_TYPE_WEIGHTS {
  const position = (orbit + 0.5) / planetCount
  return position < 1 / 3 ? 'inner' : position < 2 / 3 ? 'middle' : 'outer'
}

export function generateGalaxy(rng: Rng, size: GalaxySize): Galaxy {
  const points = placeStars(rng, SYSTEM_COUNT[size])
  const names = uniqueNames(rng, points.length)
  const edges = buildLanes(points, rng)

  const systems: Record<SystemId, StarSystem> = {}
  const planets: Record<PlanetId, Planet> = {}
  points.forEach((p, i) => {
    const id = systemId(i)
    const planetCount = rng.int(PLANETS_PER_SYSTEM.min, PLANETS_PER_SYSTEM.max)
    const planetIds: PlanetId[] = []
    for (let orbit = 0; orbit < planetCount; orbit++) {
      const type = rng.weighted(PLANET_TYPE_WEIGHTS[orbitZone(orbit, planetCount)])
      const planetSize = rng.weighted(PLANET_SIZE_WEIGHTS)
      const pid = planetId(id, orbit)
      planets[pid] = {
        id: pid,
        systemId: id,
        orbit,
        type,
        size: planetSize,
        surface: generateSurface(rng, type, planetSize),
        colony: null,
        ruin: null,
      }
      planetIds.push(pid)
    }
    const neighbours = edges
      .flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : []))
      .sort((a, b) => a - b)
      .map(systemId)
    systems[id] = { id, name: names[i], x: p.x, y: p.y, star: rng.weighted(STAR_WEIGHTS), planetIds, neighbours }
  })

  return { systems, planets, lanes: edges.map(([a, b]) => [systemId(a), systemId(b)] as const) }
}
