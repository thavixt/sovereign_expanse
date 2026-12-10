import type { BuildingType, GalaxySize, ShipType } from '../types'

/** Empire colours to choose from (0xRRGGBB); rivals take the ones the player didn't. There must be at least MAX_RIVALS + 1 (a test checks it). */
/** Ordered by hue, so the picker reads as a colour wheel. */
export const EMPIRE_COLORS = [
  0xf87171, // red
  0xfb923c, // orange
  0xd4a373, // tan
  0xfacc15, // yellow
  0xa3e635, // lime
  0x4ade80, // green
  0x2dd4bf, // teal
  0x38bdf8, // sky
  0x818cf8, // indigo
  0xc084fc, // purple
  0xf472b6, // pink
] as const

/** The player's colour unless they pick another. */
export const DEFAULT_EMPIRE_COLOR: number = 0xf87171

export const MIN_RIVALS = 1
export const MAX_RIVALS = 10
/** Fewer rivals fit on small maps: on a tiny one, more would start next door to each other. */
export const MAX_RIVALS_BY_SIZE: Record<GalaxySize, number> = { tiny: 1, small: 3, medium: 4, large: 7, galactic: 10 }
/** The rival count the start screen picks for each size (about 12–14 systems per empire); the player can change it. */
export const DEFAULT_RIVALS_BY_SIZE: Record<GalaxySize, number> = { tiny: 1, small: 2, medium: 3, large: 5, galactic: 8 }

/** The longest name a player can give their empire. */
export const EMPIRE_NAME_MAX = 32

export const START_CREDITS = 200
export const START_ALLOYS = 100

export const HOMEWORLD_POPULATION = 4
/** Pre-built on every homeworld. The Mine goes on an ore tile. */
export const HOMEWORLD_BUILDINGS: readonly BuildingType[] = ['habitatDome', 'mine', 'tradeHub', 'shipyard']
/** Homeworlds are rerolled until they have at least this many plain tiles and one ore. */
export const HOMEWORLD_MIN_PLAIN = 15

/** How many lanes away colonies see (ships: see SHIPS[…].sensorRange). */
export const SENSOR_RANGE = 1

/** Ships every empire starts with, as one fleet at its homeworld. */
export const START_SHIPS: readonly ShipType[] = ['scout']
