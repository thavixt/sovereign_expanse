// Planet morale: how content a colony is, from 0 to 100. It follows the colony's conditions
// (worked out each day, nothing to keep) and scales what its buildings produce.

/** Every colony starts from this. At this morale, buildings produce exactly their output. */
export const BASE_MORALE = 50
/** Output multiplier: 1 + (morale − BASE_MORALE) × this, so 0 morale gives ×0.75 and 100 gives ×1.25. */
export const MORALE_OUTPUT_PER_POINT = 0.005

/** What raises or lowers morale (points), each in `morale.<name>` in the dictionary. */
export const MORALE = {
  /** The empire's homeworld. */
  capital: 10,
  /** Room to grow: population at most this share of the cap… */
  roomyShare: 0.8,
  roomy: 5,
  /** …or crowded: at (or over) the cap. */
  crowded: -15,
  /** Idle people: at least this many workers more than jobs. */
  idleWorkers: 2,
  unemployment: -10,
  /** A staffed Defense Battery makes people feel safe. */
  defended: 5,
  /** An enemy warship in orbit. */
  enemyFleet: -10,
  /** Besieged (production stops anyway). */
  besieged: -25,
  /** Foreign agents stirring up the people (espionage). */
  agitators: -15,
  /** Every colony of the empire beyond ADMINISTRATION.freeColonies, down to `sprawlMin`. */
  sprawlPerColony: -2,
  sprawlMin: -20,
} as const
