import type { PlanetSize, PlanetType, Terrain } from '../types'

/** Width (and height) of the surface grid. */
export const PLANET_SIZE_SIDE: Record<PlanetSize, number> = { small: 4, medium: 5, large: 6 }

export const PLANET_SIZE_WEIGHTS: Record<PlanetSize, number> = { small: 4, medium: 4, large: 2 }

/** Max population per buildable tile. Gas giants can't be colonised in v1. */
export const HABITABILITY: Record<PlanetType, number> = {
  terran: 1.0,
  ocean: 0.8,
  desert: 0.6,
  ice: 0.4,
  barren: 0.2,
  gas: 0,
}

export const COLONISABLE: Record<PlanetType, boolean> = {
  terran: true,
  ocean: true,
  desert: true,
  ice: true,
  barren: true,
  gas: false,
}

/**
 * Planet type odds by orbit zone: hot inner orbits, a temperate middle and cold outer
 * orbits. A system's orbits are spread over the three zones by position.
 */
export const PLANET_TYPE_WEIGHTS: Record<'inner' | 'middle' | 'outer', Record<PlanetType, number>> = {
  inner: { terran: 0.5, ocean: 0.3, desert: 4, ice: 0, barren: 4, gas: 0.5 },
  middle: { terran: 2.5, ocean: 2, desert: 2, ice: 1, barren: 1.5, gas: 1 },
  outer: { terran: 0.2, ocean: 0.5, desert: 0.3, ice: 3.5, barren: 2, gas: 4 },
}

export const TERRAIN_WEIGHTS: Record<Exclude<PlanetType, 'gas'>, Record<Terrain, number>> = {
  terran: { plain: 7, ore: 1.5, rough: 1.5 },
  ocean: { plain: 6, ore: 1, rough: 3 },
  desert: { plain: 6, ore: 2.5, rough: 2 },
  ice: { plain: 5.5, ore: 2, rough: 3 },
  barren: { plain: 4.5, ore: 3.5, rough: 3 },
}

/** Map / UI colour of each planet type (0xRRGGBB). */
export const PLANET_COLORS: Record<PlanetType, number> = {
  terran: 0x4ade80,
  ocean: 0x38bdf8,
  desert: 0xfbbf24,
  ice: 0xe0f2fe,
  barren: 0xa8a29e,
  gas: 0xc4b5fd,
}
