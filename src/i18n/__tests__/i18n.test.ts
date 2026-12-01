import { describe, expect, it } from 'vitest'
import {
  BUILDING_TYPES,
  DIFFICULTIES,
  EMPIRE_TITLES,
  GALAXY_SIZES,
  PLANET_SIZES,
  PLANET_TYPES,
  SHIP_TYPES,
  STAR_TYPES,
  TECH_IDS,
  TERRAINS,
} from '../../game/types'
import { AUTO_PAUSE_OPTIONS } from '../../settings'
import enUS from '../en-us.json'
import { romanNumeral } from '../message'

type Dict = { [k: string]: string | Dict }

function flatten(dict: Dict, prefix = ''): string[] {
  return Object.entries(dict).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : flatten(v, `${prefix}${k}.`)))
}

const keys = new Set(flatten(enUS))
/** True if `key` exists directly or as a plural form. */
const hasKey = (key: string) => keys.has(key) || keys.has(`${key}_one`)

const components = Object.values(
  import.meta.glob<string>('../../components/**/*.tsx', { query: '?raw', import: 'default', eager: true }),
)
const gameSources = Object.values(import.meta.glob<string>('../../game/*.ts', { query: '?raw', import: 'default', eager: true }))

describe('en-us dictionary', () => {
  it('names every enumerated game value', () => {
    const groups: [string, readonly string[]][] = [
      ['star', STAR_TYPES],
      ['planetType', PLANET_TYPES],
      ['planetSize', PLANET_SIZES],
      ['terrain', TERRAINS],
      ['building', BUILDING_TYPES],
      ['planet.effect', BUILDING_TYPES],
      ['ship', SHIP_TYPES],
      ['tech', TECH_IDS],
      ['galaxySize', GALAXY_SIZES],
      ['difficulty', DIFFICULTIES],
      ['empireTitle', EMPIRE_TITLES],
      ['knowledge', ['unknown', 'explored', 'visible']],
      ['rules.tabs', ['overview', 'economy', 'research', 'colonies', 'fleets', 'combat', 'controls']],
      ['researchBranch', ['economy', 'military', 'expansion', 'superweapons']],
      ['techEffect', TECH_IDS],
      ['ground.outcome.invaders', ['victory', 'defeat', 'draw']],
      ['options.autoPauseEvent', AUTO_PAUSE_OPTIONS],
      ['ground.outcome.defenders', ['victory', 'defeat', 'draw']],
    ]
    for (const [group, values] of groups) for (const v of values) expect(hasKey(`${group}.${v}`), `${group}.${v}`).toBe(true)
  })

  it('contains every log and error key the simulation emits', () => {
    const used = gameSources.flatMap((s) => [
      ...[...s.matchAll(/key: '([\w.-]+)'/g)].map((m) => m[1]),
      ...[...s.matchAll(/\berr\('(\w+)'/g)].map((m) => `error.${m[1]}`),
    ])
    expect(used.length).toBeGreaterThan(25)
    expect(used.filter((k) => !hasKey(k))).toEqual([])
  })

  it('contains every literal key used in components', () => {
    const used = components.flatMap((s) => [...s.matchAll(/\bt\(\s*'([\w.-]+)'/g)].map((m) => m[1]))
    expect(used.length).toBeGreaterThan(30)
    expect(used.filter((k) => !hasKey(k))).toEqual([])
  })
})

describe('romanNumeral', () => {
  it('formats orbit numbers', () => {
    expect([1, 2, 3, 4, 5, 9, 14].map(romanNumeral)).toEqual(['I', 'II', 'III', 'IV', 'V', 'IX', 'XIV'])
  })
})
