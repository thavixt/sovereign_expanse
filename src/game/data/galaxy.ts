import type { GalaxySize, StarType } from '../types'

export const SYSTEM_COUNT: Record<GalaxySize, number> = { tiny: 6, small: 24, medium: 40, large: 60, galactic: 100 }

/** Minimum distance between two stars (map units). */
export const MIN_STAR_DISTANCE = 100
/** Map area per star, in multiples of MIN_STAR_DISTANCEÂ˛: higher means a sparser map. */
export const AREA_PER_STAR = 3.2
/** Width / height of the galaxy's ellipse. */
export const GALAXY_ASPECT = 1.5

export const MIN_LANES = 2
export const MAX_LANES = 5
/** Extra lanes beyond the spanning tree: at most this many Ă— MIN_STAR_DISTANCE longâ€¦ */
export const EXTRA_LANE_MAX_LENGTH = 2.0
/** â€¦each kept with this probability, so maps differ in how connected they are. */
export const EXTRA_LANE_CHANCE = 0.75
/** A lane may not pass closer than this (Ă— MIN_STAR_DISTANCE) to a third star. */
export const LANE_STAR_CLEARANCE = 0.3

// One planet per system keeps the game simple: a system and its planet are one place.
export const PLANETS_PER_SYSTEM = { min: 1, max: 1 } as const

export const STAR_WEIGHTS: Record<StarType, number> = {
  yellow: 3,
  orange: 3,
  red: 4,
  white: 1.5,
  blue: 1,
}

/** Map colour of each star type (0xRRGGBB). */
export const STAR_COLORS: Record<StarType, number> = {
  yellow: 0xfde68a,
  orange: 0xfdba74,
  red: 0xfca5a5,
  white: 0xf1f5f9,
  blue: 0x93c5fd,
}
