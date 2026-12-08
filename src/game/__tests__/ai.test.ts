import { describe, expect, it } from 'vitest'
import { AI_AGGRESSION, AI_BOLD_CREDITS, AI_CREDITS_PER_EXTRA_WARSHIP, AI_MIN_ATTACK_RATIO } from '../data/ai'
import { contextFor } from '../ai/context'
import { attackRatio } from '../ai/fleets'
import { TICKS_PER_DAY } from '../data/time'
import { warshipCap, warshipCount } from '../ai/economy'
import { isWarship } from '../ai/strength'
import { deserializeGame, serializeGame } from '../save'
import { createGame } from '../galaxy/setup'
import { step, stepMany } from '../step'
import { updateVisibility } from '../galaxy/visibility'
import { coloniesOf } from '../state'
import type { EmpireId, GameOptions, GameState } from '../types'

const DAY = TICKS_PER_DAY
const options = (overrides: Partial<GameOptions>): GameOptions => ({
  seed: 'ai',
  galaxySize: 'small',
  rivals: 1,
  difficulty: 'normal',
  empireName: 'Passive',
  empireColor: 0x38bdf8,
  ...overrides,
})

/** A game where the player gives no orders at all and the rivals play (the default). */
const passiveGame = (overrides: Partial<GameOptions>, days: number): GameState => stepMany(createGame(options(overrides)), days * DAY)

const rival = (s: GameState): EmpireId => s.empireOrder.find((id) => id !== s.playerId)!

describe('computer rivals', () => {
  it('explore, colonise, research and build warships', () => {
    const s = passiveGame({ seed: 'ai-dev' }, 150)
    const id = rival(s)
    const empire = s.empires[id]
    expect(Object.keys(empire.knowledge).length).toBeGreaterThan(Object.keys(s.systems).length / 2)
    expect(coloniesOf(s, id).length).toBeGreaterThanOrEqual(2)
    expect(empire.techs.length).toBeGreaterThanOrEqual(1)
    expect(empire.researching).not.toBeNull()
    expect(warshipCount(s, id)).toBeGreaterThanOrEqual(1)
    expect(empire.credits).toBeGreaterThan(0)
  })

  it('find a passive player and conquer them once strong enough', () => {
    const s = passiveGame({ seed: 'ai-1' }, 400)
    expect(s.outcome?.result).toBe('defeat')
    const conqueror = rival(s)
    expect(s.log.some((e) => e.empireId === conqueror && e.message.key === 'log.colonyCaptured')).toBe(true)
  })

  it('leave the player alone before their first attack day', () => {
    const { firstAttackDay } = AI_AGGRESSION.normal
    const s = passiveGame({ seed: 'ai-1' }, firstAttackDay - 1)
    expect(s.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.colonyBesieged')).toBe(false)
    expect(coloniesOf(s, s.playerId)).toHaveLength(1)
  })

  it('only remember colonies in systems they have seen', () => {
    let s = createGame(options({ seed: 'ai-sight', galaxySize: 'medium', rivals: 3 }))
    for (let day = 0; day < 200; day += 25) {
      s = stepMany(s, 25 * DAY)
      for (const id of s.empireOrder.filter((e) => e !== s.playerId)) {
        for (const seen of Object.values(s.ai[id].colonies)) {
          expect(s.empires[id].knowledge[seen.systemId], `${id} remembers ${seen.systemId}`).toBeDefined()
          expect(seen.owner).not.toBe(id)
        }
      }
    }
  })

  it('grow bolder and build more warships as credits pile up', () => {
    const s = createGame(options({ difficulty: 'normal' }))
    const id = rival(s)
    const withCredits = (credits: number) => contextFor({ ...s, empires: { ...s.empires, [id]: { ...s.empires[id], credits } } }, id)
    const { attackRatio: base } = AI_AGGRESSION.normal
    expect(attackRatio(withCredits(0))).toBe(base)
    expect(attackRatio(withCredits(AI_BOLD_CREDITS / 2))).toBeCloseTo((base + AI_MIN_ATTACK_RATIO) / 2)
    expect(attackRatio(withCredits(AI_BOLD_CREDITS * 10))).toBe(AI_MIN_ATTACK_RATIO)
    const cap = warshipCap(withCredits(0))
    expect(warshipCap(withCredits(AI_CREDITS_PER_EXTRA_WARSHIP * 2))).toBe(cap + 2)
    expect(warshipCap(withCredits(AI_CREDITS_PER_EXTRA_WARSHIP * 1000))).toBe(cap + 1000)
  })

  it('build a mix of the warships they can build', () => {
    let s = createGame(options({ seed: 'ai-mix' }))
    const id = rival(s)
    s = {
      ...s,
      empires: { ...s.empires, [id]: { ...s.empires[id], techs: ['hardenedHulls', 'destroyerDesign', 'cruiserDesign'], credits: 5000, alloys: 5000 } },
    }
    s = stepMany(s, 120 * DAY)
    const types = new Set(Object.values(s.fleets).filter((f) => f.owner === id).flatMap((f) => f.ships.map((sh) => sh.type)))
    expect([...types].filter(isWarship).sort()).toEqual(['cruiser', 'destroyer', 'frigate'])
  })

  it('play the same game from the same seed', () => {
    const play = () => passiveGame({ seed: 'ai-det', rivals: 2 }, 200)
    expect(play()).toEqual(play())
  })
})

describe('bot simulation (every empire computer-controlled)', () => {
  const everyone = () => true

  it.each([
    ['bot-1', 'small', 1, 'normal'],
    ['bot-2', 'small', 3, 'hard'],
    ['bot-3', 'tiny', 1, 'easy'],
    ['bot-4', 'medium', 2, 'normal'],
  ] as const)('%s (%s, %i rivals, %s) runs 500 days of AI vs AI without errors', (seed, galaxySize, rivals, difficulty) => {
    let s = createGame(options({ seed, galaxySize, rivals, difficulty }))
    const mostColonies = new Map<EmpireId, number>()
    for (let day = 0; day < 500 && !s.outcome; day += 50) {
      s = stepMany(s, 50 * DAY, everyone)
      for (const id of s.empireOrder) mostColonies.set(id, Math.max(mostColonies.get(id) ?? 0, coloniesOf(s, id).length))
      // The state stays valid (the save check covers every field and reference).
      expect(deserializeGame(serializeGame(s))).toEqual(s)
      for (const id of s.empireOrder) {
        expect(Number.isFinite(s.empires[id].credits)).toBe(true)
        expect(Number.isFinite(s.empires[id].alloys)).toBe(true)
      }
    }
    // Everyone developed (wars may take colonies away again later), and the empires fought.
    for (const id of s.empireOrder) expect(mostColonies.get(id), id).toBeGreaterThanOrEqual(2)
    expect(s.battleReports.length).toBeGreaterThan(0)
  })
})

describe('fog of war updates', () => {
  it('skipping the recomputation on quiet ticks never misses a change', () => {
    // Every empire computer-controlled, so fleets move, fight and colonise throughout.
    let s = createGame(options({ seed: 'fog-skip', galaxySize: 'small', rivals: 2 }))
    for (let tick = 0; tick < 300 * DAY && !s.outcome; tick++) {
      s = step(s, () => true)
      expect(updateVisibility(s), `tick ${s.tick}`).toBe(s)
    }
  })
})
