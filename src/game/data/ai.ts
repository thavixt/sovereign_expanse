import type { Difficulty, ShipType, TechId } from '../types'

/** Each AI empire makes its decisions every this many game days (each on its own day of the cycle). */
export const AI_TURN_DAYS = 5

/** Credits an AI keeps in hand: it doesn't start anything that would leave it with less. */
export const AI_CREDIT_RESERVE = 25
/** Alloys an AI keeps in hand. */
export const AI_ALLOY_RESERVE = 10
/** It wants this many credits for each alloy (stock and income): below, it builds Trade Hubs rather than Mines. */
export const AI_ALLOYS_PER_CREDIT = 0.8
/** Below this many credits a day it builds Trade Hubs first and no more warships. */
export const AI_MIN_INCOME = 1.5

/** Scouts it keeps while there is uncharted space. */
export const AI_SCOUTS = 2
/** Ships each Shipyard keeps queued. */
export const AI_SHIP_QUEUE = 2
/** …or this many with AI_RUSH_CREDITS in hand (more to rush). */
export const AI_SHIP_QUEUE_RICH = 4
/** Shipyards it builds at most (the homeworld has one from the start). */
export const AI_SHIPYARDS = 2
/** …or this many with AI_RUSH_CREDITS in hand. */
export const AI_SHIPYARDS_RICH = 4
/** It stops founding colonies at this many. */
export const AI_MAX_COLONIES = 8
/** Defense Batteries it builds at a colony with an enemy nearby. */
export const AI_BATTERIES_WHEN_THREATENED = 2
/** Enemy fleets seen within this many lanes of a colony count as a threat to it. */
export const AI_THREAT_RANGE = 2
/** Sightings of enemy fleets are forgotten after this many days. */
export const AI_THREAT_MEMORY_DAYS = 30

/** How bold each difficulty is. */
export const AI_AGGRESSION: Record<
  Difficulty,
  {
    /** It attacks only with at least this × the target's estimated strength. */
    attackRatio: number
    /** Warships it keeps at most (plus `warshipsPerColony` per colony). */
    warships: number
    warshipsPerColony: number
    /** Warships it needs before it attacks at all. */
    minAttackShips: number
    /** No attacks before this game day. */
    firstAttackDay: number
  }
> = {
  easy: { attackRatio: 2, warships: 4, warshipsPerColony: 1, minAttackShips: 4, firstAttackDay: 150 },
  normal: { attackRatio: 1.5, warships: 6, warshipsPerColony: 2, minAttackShips: 4, firstAttackDay: 90 },
  hard: { attackRatio: 1.2, warships: 8, warshipsPerColony: 3, minAttackShips: 3, firstAttackDay: 50 },
}

/**
 * A rich AI grows bolder: as its credits approach AI_BOLD_CREDITS, the strength it needs to
 * attack falls from its difficulty's `attackRatio` to AI_MIN_ATTACK_RATIO. Credits pile up
 * when the war stands still, so this breaks stalemates between equal rivals.
 */
export const AI_BOLD_CREDITS = 3000
export const AI_MIN_ATTACK_RATIO = 0.9
/** One more warship over its cap for every this many credits in hand (as long as it can pay their upkeep). */
export const AI_CREDITS_PER_EXTRA_WARSHIP = 750
/**
 * Rush buying: with at least this many credits, it rushes the heads of its queues (ships
 * first), as long as it keeps AI_RUSH_RESERVE. Spends the treasury of a long game on its wars.
 */
export const AI_RUSH_CREDITS = 800
export const AI_RUSH_RESERVE = 400

/** Bankrupt, it disbands ships until it makes enough to pay off its debt in this many days. */
export const AI_DEBT_DAYS = 60

/** Merchants: it buys alloys below this many, sells them above `high`; ships only keeping AI_RUSH_RESERVE. */
export const AI_MERCHANT_ALLOYS = { low: 100, high: 600 } as const

/** A fleet goes back to break a siege of one of its colonies when at least this × the besieging force. */
export const AI_SIEGE_BREAK_RATIO = 0.8
/** A fleet on the attack turns back when it is weaker than this × the enemy force where it is. */
export const AI_RETREAT_RATIO = 0.7

/** Research order: the first one it can research is chosen. */
export const AI_RESEARCH_ORDER: readonly TechId[] = [
  'efficientMining',
  'hardenedHulls',
  'improvedDrives',
  'orbitalTrade',
  'targetingComputers',
  'destroyerDesign',
  'longRangeSensors',
  'cruiserDesign',
  'arcologyDesign',
  'frontierMedicine',
  'planetaryShields',
  'siegeMonitors',
  'compositeArmor',
  'automatedLabs',
  'fleetLogistics',
  'plasmaWeapons',
  'xenoterraforming',
  'battleshipDesign',
  'fieldRepairs',
]

/**
 * The fleet it aims for, as shares by warship type (among the ones it can build): it builds
 * whichever type is furthest below its share, so its fleets mix escorts, line ships and siege ships.
 */
export const AI_WARSHIP_MIX: Partial<Record<ShipType, number>> = { frigate: 2, destroyer: 2, cruiser: 3, monitor: 1, battleship: 2 }
