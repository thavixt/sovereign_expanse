import { NAME_ENDS, NAME_MIDDLE_CHANCE, NAME_MIDDLES, NAME_STARTS } from '../data/names'
import type { Rng } from '../rng'

/** A random name from the syllable tables, e.g. "Velorax". */
export function generateName(rng: Rng): string {
  const middle = rng.chance(NAME_MIDDLE_CHANCE) ? rng.pick(NAME_MIDDLES) : ''
  return rng.pick(NAME_STARTS) + middle + rng.pick(NAME_ENDS)
}

/** `count` distinct names, none of them in `taken` (which is not modified). */
export function uniqueNames(rng: Rng, count: number, taken: ReadonlySet<string> = new Set()): string[] {
  const used = new Set(taken)
  const names: string[] = []
  while (names.length < count) {
    const name = generateName(rng)
    if (used.has(name)) continue
    used.add(name)
    names.push(name)
  }
  return names
}
