import { describe, expect, it } from 'vitest'
import { MAX_LANES, MIN_LANES, MIN_STAR_DISTANCE, PLANETS_PER_SYSTEM, SYSTEM_COUNT } from '../data/galaxy'
import { PLANET_SIZE_SIDE } from '../data/planets'
import { generateGalaxy, type Galaxy } from '../galaxy/generate'
import { segmentsCross } from '../galaxy/lanes'
import { hopDistances } from '../galaxy/graph'
import { Rng, seedFromString } from '../rng'
import { GALAXY_SIZES, type GalaxySize, type SystemId } from '../types'
import { SEEDS } from './helpers'

const galaxyOf = (seed: string, size: GalaxySize = 'medium') => generateGalaxy(new Rng(seedFromString(seed)), size)

function eachGalaxy(check: (g: Galaxy, label: string) => void) {
  for (const size of GALAXY_SIZES) for (const seed of SEEDS.slice(0, 15)) check(galaxyOf(seed, size), `${size}/${seed}`)
}

describe('generateGalaxy', () => {
  it('has the system count of each size', () => {
    for (const size of GALAXY_SIZES) {
      expect(Object.keys(galaxyOf('x', size).systems)).toHaveLength(SYSTEM_COUNT[size])
    }
  })

  it('is deterministic for a seed and differs between seeds', () => {
    expect(galaxyOf('alpha')).toEqual(galaxyOf('alpha'))
    expect(galaxyOf('alpha')).not.toEqual(galaxyOf('beta'))
  })

  it('never places a star at -0 (JSON would save it as 0, so a loaded game would differ)', () => {
    eachGalaxy((g, label) => {
      for (const s of Object.values(g.systems)) {
        expect(Object.is(s.x, -0) || Object.is(s.y, -0), `${label} ${s.id}`).toBe(false)
      }
    })
    // bot-1 is a seed that used to put a star at x = -0.
    expect(Object.values(galaxyOf('bot-1', 'small').systems).some((s) => Object.is(s.x, -0) || Object.is(s.y, -0))).toBe(false)
  })

  it('keeps stars apart', () => {
    eachGalaxy((g, label) => {
      const systems = Object.values(g.systems)
      for (const a of systems) {
        for (const b of systems) {
          if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y), label).toBeGreaterThan(MIN_STAR_DISTANCE * 0.8)
        }
      }
    })
  })

  it(`gives every system ${MIN_LANES}-${MAX_LANES} lanes, symmetric with the lane list`, () => {
    eachGalaxy((g, label) => {
      for (const s of Object.values(g.systems)) {
        expect(s.neighbours.length, `${label} ${s.id}`).toBeGreaterThanOrEqual(MIN_LANES)
        expect(s.neighbours.length, `${label} ${s.id}`).toBeLessThanOrEqual(MAX_LANES)
        for (const n of s.neighbours) expect(g.systems[n].neighbours).toContain(s.id)
      }
      const fromNeighbours = Object.values(g.systems).reduce((sum, s) => sum + s.neighbours.length, 0)
      expect(fromNeighbours, label).toBe(g.lanes.length * 2)
    })
  })

  it('connects every system', () => {
    eachGalaxy((g, label) => {
      const first = Object.keys(g.systems)[0] as SystemId
      expect(hopDistances(g.systems, first).size, label).toBe(Object.keys(g.systems).length)
    })
  })

  it('never crosses lanes', () => {
    eachGalaxy((g, label) => {
      const pos = (id: SystemId) => g.systems[id]
      for (const [a, b] of g.lanes) {
        for (const [c, d] of g.lanes) {
          if (a === c || a === d || b === c || b === d) continue
          expect(segmentsCross(pos(a), pos(b), pos(c), pos(d)), `${label} ${a}-${b} x ${c}-${d}`).toBe(false)
        }
      }
    })
  })

  it('gives systems unique names and 1-5 planets with matching surfaces', () => {
    eachGalaxy((g, label) => {
      const names = Object.values(g.systems).map((s) => s.name)
      expect(new Set(names).size, label).toBe(names.length)
      for (const s of Object.values(g.systems)) {
        expect(s.planetIds.length).toBeGreaterThanOrEqual(PLANETS_PER_SYSTEM.min)
        expect(s.planetIds.length).toBeLessThanOrEqual(PLANETS_PER_SYSTEM.max)
        s.planetIds.forEach((pid, orbit) => {
          const p = g.planets[pid]
          expect(p.systemId).toBe(s.id)
          expect(p.orbit).toBe(orbit)
          expect(p.colony).toBeNull()
          expect(p.surface).toHaveLength(p.type === 'gas' ? 0 : PLANET_SIZE_SIDE[p.size] ** 2)
        })
      }
    })
  })

  it('produces every planet type somewhere', () => {
    const planets = SEEDS.slice(0, 5).flatMap((seed) => Object.values(galaxyOf(seed, 'large').planets))
    expect([...new Set(planets.map((p) => p.type))].sort()).toEqual(['barren', 'desert', 'gas', 'ice', 'ocean', 'terran'])
  })
})
