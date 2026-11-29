import { describe, expect, it } from 'vitest'
import { nextRandom, Rng, seedFromString } from '../rng'

describe('rng', () => {
  it('hashes seeds deterministically and spreads similar strings', () => {
    expect(seedFromString('abc')).toBe(seedFromString('abc'))
    expect(seedFromString('abc')).not.toBe(seedFromString('abd'))
    expect(seedFromString('')).toBeGreaterThanOrEqual(0)
  })

  it('replays the same sequence from the same state', () => {
    const a = new Rng(42)
    const b = new Rng(42)
    const seqA = Array.from({ length: 20 }, () => a.next())
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(seqA)
    expect(a.state).toBe(b.state)
    expect(nextRandom(42)[0]).toBe(seqA[0])
  })

  it('stays in range', () => {
    const rng = new Rng(7)
    for (let i = 0; i < 1000; i++) {
      const f = rng.next()
      expect(f).toBeGreaterThanOrEqual(0)
      expect(f).toBeLessThan(1)
      const n = rng.int(2, 5)
      expect(n).toBeGreaterThanOrEqual(2)
      expect(n).toBeLessThanOrEqual(5)
    }
  })

  it('picks weighted keys roughly in proportion and never zero-weight ones', () => {
    const rng = new Rng(1)
    const counts = { a: 0, b: 0, c: 0 }
    for (let i = 0; i < 3000; i++) counts[rng.weighted({ a: 1, b: 2, c: 0 })]++
    expect(counts.c).toBe(0)
    expect(counts.b / counts.a).toBeGreaterThan(1.6)
    expect(counts.b / counts.a).toBeLessThan(2.4)
  })

  it('shuffles into a permutation without touching the input', () => {
    const input = [1, 2, 3, 4, 5, 6]
    const out = new Rng(3).shuffle(input)
    expect(input).toEqual([1, 2, 3, 4, 5, 6])
    expect([...out].sort()).toEqual(input)
  })
})
