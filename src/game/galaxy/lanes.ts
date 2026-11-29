// Hyperlane layout: a minimum spanning tree (so every system is reachable) plus extra
// short lanes. Lanes never cross, never pass right next to a third star, and every
// system ends up with MIN_LANES–MAX_LANES of them.
import {
  EXTRA_LANE_CHANCE,
  EXTRA_LANE_MAX_LENGTH,
  LANE_STAR_CLEARANCE,
  MAX_LANES,
  MIN_LANES,
  MIN_STAR_DISTANCE,
} from '../data/galaxy'
import type { Rng } from '../rng'

export interface Point {
  x: number
  y: number
}

/** Lanes as pairs of point indices, lower index first. */
export type IndexEdge = [number, number]

/** Two lanes meeting at a star must be at least this far apart (radians). */
const MIN_LANE_ANGLE = (22 * Math.PI) / 180

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** True if segments ab and cd intersect at a point inside both (touching endpoints don't count). */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(c, d, a)
  const d2 = cross(c, d, b)
  const d3 = cross(a, b, c)
  const d4 = cross(a, b, d)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function angleBetween(from: Point, a: Point, b: Point): number {
  const diff = Math.abs(Math.atan2(a.y - from.y, a.x - from.x) - Math.atan2(b.y - from.y, b.x - from.x))
  return diff > Math.PI ? 2 * Math.PI - diff : diff
}

export function buildLanes(points: readonly Point[], rng: Rng): IndexEdge[] {
  const n = points.length
  const dist = (i: number, j: number) => Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)

  // Every pair, shortest first (ties keep index order, so the result is deterministic).
  const candidates: IndexEdge[] = []
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) candidates.push([i, j])
  candidates.sort((e, f) => dist(e[0], e[1]) - dist(f[0], f[1]))

  const lanes: IndexEdge[] = []
  const adjacent: number[][] = points.map(() => [])
  const has = (i: number, j: number) => adjacent[i].includes(j)
  const add = ([i, j]: IndexEdge) => {
    lanes.push([i, j])
    adjacent[i].push(j)
    adjacent[j].push(i)
  }

  const fits = ([i, j]: IndexEdge, clearance: number, minAngle = MIN_LANE_ANGLE): boolean => {
    if (has(i, j) || adjacent[i].length >= MAX_LANES || adjacent[j].length >= MAX_LANES) return false
    const [a, b] = [points[i], points[j]]
    for (let k = 0; k < n; k++) {
      if (k !== i && k !== j && distanceToSegment(points[k], a, b) < clearance) return false
    }
    for (const [c, d] of lanes) {
      if (c === i || c === j || d === i || d === j) continue
      if (segmentsCross(a, b, points[c], points[d])) return false
    }
    if (adjacent[i].some((k) => angleBetween(a, b, points[k]) < minAngle)) return false
    if (adjacent[j].some((k) => angleBetween(b, a, points[k]) < minAngle)) return false
    return true
  }

  // 1. Minimum spanning tree (Kruskal). A Euclidean MST never crosses itself.
  const parent = points.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  for (const edge of candidates) {
    const [ri, rj] = [root(edge[0]), root(edge[1])]
    if (ri === rj) continue
    parent[ri] = rj
    add(edge)
  }

  // 2. Extra short lanes, some of them, so the map has loops and alternative routes.
  const clearance = LANE_STAR_CLEARANCE * MIN_STAR_DISTANCE
  const maxLength = EXTRA_LANE_MAX_LENGTH * MIN_STAR_DISTANCE
  for (const edge of candidates) {
    if (dist(edge[0], edge[1]) > maxLength) break
    if (fits(edge, clearance) && rng.chance(EXTRA_LANE_CHANCE)) add(edge)
  }

  // 3. No dead ends: give every system with too few lanes its shortest valid extra lane,
  //    relaxing the star clearance, and as a last resort the angle between lanes, if
  //    nothing else fits (small maps have few options). Lanes still never cross.
  const relaxed: [number, number][] = [
    [clearance, MIN_LANE_ANGLE],
    [clearance / 2, MIN_LANE_ANGLE],
    [0, MIN_LANE_ANGLE],
    [0, 0],
  ]
  for (let i = 0; i < n; i++) {
    for (const [c, angle] of relaxed) {
      if (adjacent[i].length >= MIN_LANES) break
      for (const edge of candidates) {
        if (adjacent[i].length >= MIN_LANES) break
        if ((edge[0] === i || edge[1] === i) && fits(edge, c, angle)) add(edge)
      }
    }
  }

  return lanes
}
