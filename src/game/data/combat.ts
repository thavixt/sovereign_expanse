// Combat, siege and invasion numbers.

/** Planetary defense of every colony, before Defense Batteries. */
export const BASE_DEFENSE = 10
/** Defense a colony regains per day while no enemy fleet is in its system. */
export const DEFENSE_REGEN = 5
/** A colony with defense left shoots back with this × its current defense per day. */
export const PLANET_ATTACK_PER_DEFENSE = 0.2
/** Each side's daily damage varies by ±this share. */
export const DAMAGE_SPREAD = 0.2
/** Share of max hull repaired per day in a system with one of your Shipyards. */
export const REPAIR_RATE = 0.1
/** Troops landed by each Troop Transport (the transports are used up). */
export const TROOPS_PER_TRANSPORT = 5
/** Defending troops per unit of population. */
export const DEFENDERS_PER_POP = 1
/** Share of population a captured colony keeps. */
export const CAPTURED_POPULATION_SHARE = 0.5
/** A failed invasion still kills this much population per landed troop (never below MIN_POPULATION_AFTER_INVASION). */
export const POPULATION_LOSS_PER_TROOP = 1
export const MIN_POPULATION_AFTER_INVASION = 1
/** The game keeps this many battle reports (all empires together). */
export const BATTLE_REPORT_LIMIT = 30
