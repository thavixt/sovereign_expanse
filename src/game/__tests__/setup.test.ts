import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RIVALS_BY_SIZE,
  EMPIRE_COLORS,
  HOMEWORLD_BUILDINGS,
  HOMEWORLD_POPULATION,
  MAX_RIVALS,
  MAX_RIVALS_BY_SIZE,
  MIN_RIVALS,
  START_ALLOYS,
  START_CREDITS,
  START_SHIPS,
} from '../data/empires'
import { deserializeGame, serializeGame } from '../save'
import { hopDistances, systemsInRange } from '../galaxy/graph'
import { createGame } from '../galaxy/setup'
import { knowledgeOf } from '../galaxy/visibility'
import { GALAXY_SIZES, type SystemId } from '../types'
import { newGame, OPTIONS, SEEDS, step, stepMany } from './helpers'

describe('createGame', () => {
  it('creates the player and the rivals with distinct colours', () => {
    const s = newGame({ rivals: 2 })
    expect(s.empireOrder).toHaveLength(3)
    expect(s.playerId).toBe(s.empireOrder[0])
    const player = s.empires[s.playerId]
    expect(player.isPlayer).toBe(true)
    expect(player.name).toBe('Test Republic')
    expect(player.title).toBeNull()
    expect(player.color).toBe(OPTIONS.empireColor)
    expect(new Set(s.empireOrder.map((id) => s.empires[id].color)).size).toBe(3)
    for (const id of s.empireOrder.slice(1)) {
      expect(s.empires[id].isPlayer).toBe(false)
      expect(s.empires[id].title).not.toBeNull()
      expect(s.empires[id].credits).toBe(START_CREDITS)
      expect(s.empires[id].alloys).toBe(START_ALLOYS)
    }
  })

  it('gives every empire its own colour in the largest game of each size, whichever colour the player picks', () => {
    expect(EMPIRE_COLORS.length).toBeGreaterThanOrEqual(MAX_RIVALS + 1)
    for (const galaxySize of GALAXY_SIZES) {
      for (const empireColor of EMPIRE_COLORS) {
        const s = newGame({ galaxySize, rivals: MAX_RIVALS_BY_SIZE[galaxySize], empireColor })
        const colors = s.empireOrder.map((id) => s.empires[id].color)
        expect(colors.every((c) => (EMPIRE_COLORS as readonly number[]).includes(c)), galaxySize).toBe(true)
        expect(new Set(colors).size, galaxySize).toBe(colors.length)
        expect(colors[0]).toBe(empireColor)
      }
      // …and such a game can be saved and loaded.
      const big = newGame({ galaxySize, rivals: MAX_RIVALS_BY_SIZE[galaxySize] })
      expect(deserializeGame(serializeGame(big)), galaxySize).toEqual(big)
    }
  })

  it('clamps the number of rivals and falls back to a valid colour', () => {
    expect(newGame({ rivals: 99 }).empireOrder).toHaveLength(MAX_RIVALS_BY_SIZE.medium + 1)
    expect(newGame({ rivals: 0 }).empireOrder).toHaveLength(2)
    // Tiny maps take one rival at most.
    expect(newGame({ galaxySize: 'tiny', rivals: 3 }).empireOrder).toHaveLength(2)
    const s = newGame({ empireColor: 0x123456 })
    expect(s.empires[s.playerId].color).not.toBe(0x123456)
  })

  it('names the player empire when no name is typed', () => {
    const s = newGame({ empireName: '   ' })
    expect(s.empires[s.playerId].name.length).toBeGreaterThan(0)
    expect(s.empires[s.playerId].title).not.toBeNull()
  })

  it('starts every empire on a medium terran homeworld with its buildings', () => {
    for (const seed of SEEDS) {
      const s = newGame({ seed })
      for (const id of s.empireOrder) {
        const colonies = Object.values(s.planets).filter((p) => p.colony?.owner === id)
        expect(colonies).toHaveLength(1)
        const home = colonies[0]
        expect(home.systemId).toBe(s.empires[id].homeSystemId)
        expect(home.type).toBe('terran')
        expect(home.size).toBe('medium')
        expect(home.colony!.population).toBe(HOMEWORLD_POPULATION)
        const buildings = home.surface.filter((t) => t.building).map((t) => t.building)
        expect(buildings.sort()).toEqual([...HOMEWORLD_BUILDINGS].sort())
        expect(home.surface.find((t) => t.building === 'mine')!.terrain).toBe('ore')
        for (const t of home.surface) if (t.building) expect(t.terrain).not.toBe('rough')
      }
    }
  })

  it('spreads homeworlds apart', () => {
    const cases = [
      ['tiny', 1, 2],
      ['small', 1, 4],
      ['medium', 3, 3],
      ['large', 3, 4],
      ['galactic', 3, 6],
    ] as const
    for (const seed of SEEDS) {
      for (const [galaxySize, rivals, minHops] of cases) {
        const s = newGame({ seed, galaxySize, rivals })
        const homes = s.empireOrder.map((id) => s.empires[id].homeSystemId)
        for (const a of homes) {
          const hops = hopDistances(s.systems, a)
          for (const b of homes) if (a !== b) expect(hops.get(b), `${seed} ${galaxySize}`).toBeGreaterThanOrEqual(minHops)
        }
      }
    }
  })

  it('is deterministic for a seed', () => {
    expect(newGame()).toEqual(newGame())
    expect(newGame({ seed: 'other' })).not.toEqual(newGame())
  })
})

describe('fog of war', () => {
  it('shows what the homeworld (1 lane) and the starting scout (2 lanes) see, and nothing else', () => {
    const s = newGame()
    const player = s.empires[s.playerId]
    expect(Object.values(s.fleets).filter((f) => f.owner === s.playerId).map((f) => f.ships.map((sh) => sh.type))).toEqual([
      [...START_SHIPS],
    ])
    const visible = systemsInRange(s, [player.homeSystemId], 2)
    expect(visible.size).toBeGreaterThan(3)
    for (const id of Object.keys(s.systems) as SystemId[]) {
      expect(knowledgeOf(player, id)).toBe(visible.has(id) ? 'visible' : 'unknown')
    }
  })
})

describe('step', () => {
  it('advances one tick without changing the galaxy', () => {
    const s = newGame()
    const next = step(s)
    expect(next.tick).toBe(1)
    expect(next.systems).toBe(s.systems)
    expect(s.tick).toBe(0)
  })

  it('replays identically from the same seed', () => {
    expect(stepMany(createGame(OPTIONS), 500)).toEqual(stepMany(createGame(OPTIONS), 500))
  })
})

describe('rival presets', () => {
  it('suggest a rival count each galaxy size allows', () => {
    for (const size of GALAXY_SIZES) {
      expect(DEFAULT_RIVALS_BY_SIZE[size]).toBeGreaterThanOrEqual(MIN_RIVALS)
      expect(DEFAULT_RIVALS_BY_SIZE[size]).toBeLessThanOrEqual(MAX_RIVALS_BY_SIZE[size])
    }
  })
})
