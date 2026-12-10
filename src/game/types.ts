// The game's data model. Plain data only: everything here must survive JSON round-trips,
// because the whole GameState is the save file.

import type { SpyFunding, SpyMission } from './data/espionage'
import type { MegaprojectId } from './data/megaprojects'

declare const brand: unique symbol
type Brand<T, B extends string> = T & { readonly [brand]: B }

export type SystemId = Brand<string, 'SystemId'>
export type PlanetId = Brand<string, 'PlanetId'>
export type EmpireId = Brand<string, 'EmpireId'>
export type FleetId = Brand<string, 'FleetId'>
export type ShipId = Brand<string, 'ShipId'>

export const GALAXY_SIZES = ['tiny', 'small', 'medium', 'large', 'galactic'] as const
export type GalaxySize = (typeof GALAXY_SIZES)[number]

export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const STAR_TYPES = ['yellow', 'orange', 'red', 'white', 'blue'] as const
export type StarType = (typeof STAR_TYPES)[number]

export const PLANET_TYPES = ['terran', 'ocean', 'desert', 'ice', 'barren', 'gas'] as const
export type PlanetType = (typeof PLANET_TYPES)[number]

export const PLANET_SIZES = ['small', 'medium', 'large'] as const
export type PlanetSize = (typeof PLANET_SIZES)[number]

export const TERRAINS = ['plain', 'ore', 'rough'] as const
export type Terrain = (typeof TERRAINS)[number]

export const BUILDING_TYPES = ['habitatDome', 'mine', 'tradeHub', 'researchLab', 'shipyard', 'defenseBattery'] as const
export type BuildingType = (typeof BUILDING_TYPES)[number]

export const SHIP_TYPES = [
  'scout',
  'colonyShip',
  'frigate',
  'destroyer',
  'cruiser',
  'monitor',
  'battleship',
  'troopTransport',
  'suicideBomber',
  'planetCracker',
] as const
export type ShipType = (typeof SHIP_TYPES)[number]

/** Random events (see events.ts); each has a log entry `log.event.<name>`. */
export const RANDOM_EVENTS = [
  'oreDiscovery',
  'tradeWindfall',
  'alloyCache',
  'breakthrough',
  'settlers',
  'derelictShip',
  'epidemic',
  'meteorStrike',
  'embezzlement',
  'merchant',
  'solarFlare',
  'mutiny',
  'ancientRuins',
  'refugees',
  'pirateRaid',
] as const
export type RandomEvent = (typeof RANDOM_EVENTS)[number]

export const TECH_IDS = [
  'efficientMining',
  'orbitalTrade',
  'arcologyDesign',
  'automatedLabs',
  'hardenedHulls',
  'targetingComputers',
  'planetaryShields',
  'compositeArmor',
  'plasmaWeapons',
  'fieldRepairs',
  'destroyerDesign',
  'cruiserDesign',
  'siegeMonitors',
  'fleetLogistics',
  'battleshipDesign',
  'improvedDrives',
  'longRangeSensors',
  'frontierMedicine',
  'xenoterraforming',
  'suicideBomber',
  'planetaryLaser',
  'atomicBomb',
] as const
export type TechId = (typeof TECH_IDS)[number]

/** Generated empire names are "<name> <title>"; the title is translated in the UI. */
export const EMPIRE_TITLES = ['concord', 'directorate', 'union', 'dominion', 'compact', 'league', 'empire', 'separatists', 'kingdom', 'state'] as const
export type EmpireTitle = (typeof EMPIRE_TITLES)[number]

/** Game speed: 0 is paused; otherwise a multiplier of 10 ticks per second. */
export type GameSpeed = 0 | 1 | 2 | 4

export interface Tile {
  terrain: Terrain
  building: BuildingType | null
  /** Tick the building was completed (staffing order: the newest go unstaffed first). */
  builtAt: number
}

/** A building waiting for (or under) construction. Its cost was paid when it was queued. */
export interface ConstructionOrder {
  tile: number
  building: BuildingType
  daysLeft: number
  /** What it cost, if not the usual price (given back if it is cancelled). */
  paid?: { credits: number; alloys: number }
}

/** A ship waiting for (or under) construction at the colony's Shipyard. Paid when queued. */
export interface ShipOrder {
  ship: ShipType
  daysLeft: number
  /** What it cost, if not the usual price (given back if it is cancelled). */
  paid?: { credits: number; alloys: number }
}

/** The two queues of a colony, for rush buying. */
export type RushQueue = 'construction' | 'ships'

export interface Colony {
  owner: EmpireId
  /** Fractional; shown as millions. Each whole unit can staff one building. */
  population: number
  /** Head first; only the head makes progress. */
  construction: ConstructionOrder[]
  shipQueue: ShipOrder[]
  /** Continuous production: the Shipyard queues another of these whenever its queue is empty (null: off). */
  repeatShip: ShipType | null
  /** Rally point: ships finished here set off for this planet's system on their own (null: they stay). */
  rallyPoint: PlanetId | null
  /** Current planetary defense (max: BASE_DEFENSE + staffed Defense Batteries). At 0 with an enemy fleet present, the colony is besieged. */
  defense: number
  /** Days of unrest (see unrest.ts): rises while morale is low, falls otherwise. Long unrest can end in secession. */
  unrest: number
  /** Foreign agents keep its morale down until this tick, or null. */
  agitatedUntil: number | null
}

export interface Planet {
  id: PlanetId
  systemId: SystemId
  /** Orbit index from the star, 0-based; the UI shows it as a roman numeral. */
  orbit: number
  type: PlanetType
  size: PlanetSize
  /** Row-major, `side × side` (see PLANET_SIZE_SIDE). Empty for gas giants. */
  surface: Tile[]
  colony: Colony | null
  /** Ruined by a superweapon: 'irradiated' (atomic bomb) or 'shattered' (planetary laser). Uninhabitable for good. */
  ruin: PlanetRuin | null
}

export type PlanetRuin = 'irradiated' | 'shattered'

export interface StarSystem {
  id: SystemId
  name: string
  /** Galaxy coordinates (map units; ~100 between neighbouring stars). */
  x: number
  y: number
  star: StarType
  planetIds: PlanetId[]
  /** Systems connected by a hyperlane, sorted by id. */
  neighbours: SystemId[]
}

export type Lane = readonly [SystemId, SystemId]

export interface Ship {
  id: ShipId
  type: ShipType
  hull: number
}

/**
 * A group of ships. Docked at `systemId` when `path` is empty; otherwise travelling from
 * `systemId` towards `path[0]`, `progress` (0–1) of the way along that lane.
 */
export interface Fleet {
  id: FleetId
  owner: EmpireId
  ships: Ship[]
  systemId: SystemId
  /** Systems still to reach, next first; the last one is the destination. */
  path: SystemId[]
  progress: number
  /** Standing order to sail back and forth between two systems (see patrol.ts); absent or null: none. */
  patrol?: Patrol | null
  /** Standing order to defend an area on its own (see guard.ts); absent or null: none. */
  guard?: Guard | null
  /** The colony it bombards (Orbital Lances, see bombard.ts); absent or null: none. */
  bombarding?: PlanetId | null
}

/** Defending an area: the system at its centre, and whether to retake lost colonies there. */
export interface Guard {
  post: SystemId
  retake: boolean
}

/** A patrol: the two systems a fleet sails between, and the one it is heading for now (0 or 1). */
export interface Patrol {
  systems: [SystemId, SystemId]
  heading: 0 | 1
}

/** What an empire knows of a system. Systems it has never seen are absent ("unknown"). */
export type Knowledge = 'explored' | 'visible'

export interface Empire {
  id: EmpireId
  name: string
  /** null for the player's own typed name. */
  title: EmpireTitle | null
  /** 0xRRGGBB */
  color: number
  isPlayer: boolean
  /** The pirates' pseudo-empire (see data/pirates.ts): it owns raiders, never colonies, and is not in `empireOrder`. */
  pirate: boolean
  /** A computer rival's temperament (diplomacy): it shifts attitudes and readiness for war. */
  temperament: Temperament
  homeSystemId: SystemId
  credits: number
  alloys: number
  techs: TechId[]
  /** The tech its Research Labs are working on, or null (research points are then lost). */
  researching: TechId | null
  /** Points already put into unfinished techs (kept when switching projects). */
  researchProgress: Partial<Record<TechId, number>>
  /** Techs to research after the current one, in order: the first is started when it is done. */
  researchQueue: TechId[]
  /** Credits were negative at the last daily update: production is cut back. */
  bankrupt: boolean
  shipsBuilt: number
  shipsLost: number
  /** Superweapon ships ordered so far this game (queued or built), by type: each is limited per game. */
  superweaponsBuilt: Partial<Record<ShipType, number>>
  /** Atomic bombs left to drop (Atomic Bomb research gives some). */
  atomicBombs: number
  /** Tick it lost its last colony (it is out of the game), or null. */
  eliminatedAt: number | null
  knowledge: Record<SystemId, Knowledge>
  /** Its spy networks, by the empire they spy on (see espionage/). */
  networks: Partial<Record<EmpireId, SpyNetwork>>
  /** Spending on counter-intelligence, against every foreign network. */
  counterIntel: SpyFunding
  /** Until this tick no mission can be run against it (one was lately), or null. */
  alertUntil: number | null
  /** Finished megaprojects on its planets (kept up to date by syncMegaprojects). */
  machines: MegaprojectId[]
  /** Its labs work on its megaproject site, if it has one, rather than on techs. */
  megaprojectFocus: boolean
}

/** A spy network on another empire. */
export interface SpyNetwork {
  funding: SpyFunding
  /** 0–100: what it reveals (intelLevel) and can do. */
  strength: number
  /** The highest intel level it has reached (each is announced once). */
  reached: number
  /** Tick its target was last warned of it, or null. */
  warnedAt: number | null
}

export interface GameOptions {
  seed: string
  galaxySize: GalaxySize
  /** Number of computer rivals, 1–3. */
  rivals: number
  difficulty: Difficulty
  empireName: string
  /** 0xRRGGBB, one of EMPIRE_COLORS. */
  empireColor: number
  /** Random events (events.ts); on unless switched off. */
  randomEvents?: boolean
  /** Diplomacy (relations.ts, diplomacy.ts); off (everyone always at war) unless switched on. */
  diplomacy?: boolean
  /** Megaprojects (megaprojects/); off unless switched on. */
  megaprojects?: boolean
}

/** A translatable message from the simulation: an i18n key plus its parameters. */
export interface GameMessage {
  key: string
  params?: Record<string, string | number>
}

export interface LogEntry {
  id: number
  tick: number
  /** The empire this entry is for. */
  empireId: EmpireId
  message: GameMessage
  /** Where it happened, so the UI can centre the map on it. */
  systemId?: SystemId
}

export type ShipCounts = Partial<Record<ShipType, number>>

export type BattleOutcome = 'victory' | 'defeat' | 'draw'

/** One empire's part in a battle. */
export interface BattleSide {
  empireId: EmpireId
  /** Ships that took part (including ones that arrived later), by type. */
  ships: ShipCounts
  lost: ShipCounts
  /** Its colonies in the system. */
  planetIds: PlanetId[]
  /** Planetary defense its colonies lost. */
  defenseLost: number
}

/** A battle in progress: one per system, fought once a day until no side can hurt another. */
export interface Battle {
  systemId: SystemId
  startTick: number
  rounds: number
  sides: BattleSide[]
  /** Every ship already counted in `sides[].ships`. */
  shipIds: ShipId[]
}

/** A battle on a hyperlane, between fleets that met in flight. Its `systemId` is the nearer end. */
export interface LaneBattle extends Battle {
  lane: {
    /** The lane's two systems, in id order. */
    systems: [SystemId, SystemId]
    /** Where along the lane (0 at the first system, 1 at the second). */
    at: number
    /** The fleets fighting there (they don't move until it is over). */
    fleetIds: FleetId[]
  }
}

export interface BattleReport extends Battle {
  id: number
  endTick: number
  /** Outcome per empire, in `sides` order. */
  outcomes: BattleOutcome[]
}

/** What a merchant offers: a ship or alloys for credits, or credits for alloys. */
export const OFFER_KINDS = ['ship', 'buyAlloys', 'sellAlloys'] as const
export type OfferKind = (typeof OFFER_KINDS)[number]

/** A merchant's deal, waiting at one of an empire's colonies until taken, declined or expired (see merchants.ts). */
export interface TradeOffer {
  id: number
  empireId: EmpireId
  /** The colony the merchant docked at (a bought ship appears there). */
  planetId: PlanetId
  kind: OfferKind
  /** The ship sold ('ship' offers only). */
  ship: ShipType | null
  /** Credits the empire pays ('ship', 'buyAlloys') or gets ('sellAlloys'). */
  credits: number
  /** Alloys the empire gets ('buyAlloys') or pays ('sellAlloys'); 0 for a ship. */
  alloys: number
  /** Tick the merchant leaves. */
  expiresAt: number
}

/** An invasion waiting to be fought in 2D: the landing fleet and the colony it attacks. */
export interface PendingInvasion {
  fleetId: FleetId
  planetId: PlanetId
}

export interface GameState {
  options: GameOptions
  /** Current state of the seeded RNG (see rng.ts). */
  rng: number
  /** 1 tick = 0.1 game day. */
  tick: number
  /** Next number for generated ids (fleets, ships, log entries). */
  nextId: number
  systems: Record<SystemId, StarSystem>
  planets: Record<PlanetId, Planet>
  lanes: Lane[]
  empires: Record<EmpireId, Empire>
  fleets: Record<FleetId, Fleet>
  /** Turn order for AI decisions and display: the player first. */
  empireOrder: EmpireId[]
  playerId: EmpireId
  /** Newest last, capped at LOG_LIMIT entries. */
  log: LogEntry[]
  /** Battles in progress, by system. */
  battles: Record<SystemId, Battle>
  /** Finished battles, newest last, capped at BATTLE_REPORT_LIMIT. */
  battleReports: BattleReport[]
  /** Set when the game ends; from then on the state no longer changes. */
  outcome: { result: GameResult; tick: number } | null
  /** Memory of each computer-controlled empire. */
  ai: Record<EmpireId, AiMemory>
  /**
   * Ship battles waiting for the player to fight them in 2D (when simulated fleet battles
   * are turned off). Time stands still until they are resolved ('resolveBattle').
   */
  pendingBattles: SystemId[]
  /**
   * Invasions waiting to be fought on the ground in 2D (when the player invades, or is
   * invaded, with simulated ground battles off). Time stands still until they are resolved.
   */
  pendingInvasions: PendingInvasion[]
  /** Battles on hyperlanes, between fleets that met in flight. */
  laneBattles: LaneBattle[]
  /** Merchants' deals waiting for an answer (at most one per empire). */
  offers: TradeOffer[]
  /** Orders of the pirate fleets, by fleet (see pirates.ts). */
  pirates: Record<FleetId, PirateOrders>
  /**
   * Shipyard orders of colonies their owner lost, by planet and former owner: given again
   * if that empire takes the colony back (see colonyOrders.ts).
   */
  rememberedOrders: Record<PlanetId, Partial<Record<EmpireId, RememberedOrders>>>
  /** Relations between empires that have met, by pair (`pairKey` in relations.ts). */
  relations: Record<string, Relation>
  /** Offers from computer rivals to the player, waiting for an answer. */
  proposals: Proposal[]
  /** Megaproject sites and finished machines. Each belongs to whoever holds its planet. */
  megaprojects: Megaproject[]
  /** Megaprojects whose machine was destroyed: they can't be built again. */
  lostMegaprojects: MegaprojectId[]
  /** Colonies empires have lost and not got back: by planet and loser, who took it (or who it joined). */
  lostColonies?: Record<PlanetId, Partial<Record<EmpireId, EmpireId>>>
}

/** A megaproject being worked on at a planet (a site), or finished (a machine). */
export interface Megaproject {
  project: MegaprojectId
  planetId: PlanetId
  /** Research points so far. */
  progress: number
  startedAt: number
  /** Tick it was finished, or null. */
  finishedAt: number | null
  /** What starting it cost. */
  paid: { credits: number; alloys: number }
}

export type RelationStatus = 'war' | 'peace'

export type Temperament = 'aggressive' | 'balanced' | 'peaceful'

/** How two empires stand (see relations.ts, diplomacy.ts). */
export interface Relation {
  status: RelationStatus
  /** Tick the status last changed (or they met). */
  since: number
  /** Until this tick neither side may declare war (after a peace treaty); null: no truce. */
  truceUntil: number | null
  /** Tick of the last battle between them (null: none yet). */
  lastBattle: number | null
  /** Colonies each has taken from the other in the current war, by taker. */
  captured: Partial<Record<EmpireId, number>>
  /** The peace is a signed treaty (not just never having fought): breaking it is a betrayal. */
  treaty: boolean
  /** Who declared the current war (null: at peace, or at war since they met). */
  declaredBy: EmpireId | null
  /** Tick their last war ended (null: never). */
  warEndedAt: number | null
  /** Peace treaties broken between them: who broke one, and when. */
  broken: { by: EmpireId; tick: number }[]
  /** Tick one of them last offered peace or trade (computer rivals wait a while before offering again). */
  lastProposal: number | null
  /** A trade agreement is in force (only at peace; war ends it). */
  trade: boolean
  /** The last agreement cancelled: by whom, when (it sours the other side for a while). */
  tradeCancelled: { by: EmpireId; tick: number } | null
  /** Credits given between them: by whom, how many, when. */
  gifts: { from: EmpireId; credits: number; tick: number }[]
  /** Spies caught: whose, when (it sours the other side for a while). */
  incidents: { by: EmpireId; tick: number }[]
}

export type ProposalKind = 'peace' | 'trade'

/** A computer rival's offer to the player, waiting for an answer (see diplomacy.ts). */
export interface Proposal {
  id: number
  from: EmpireId
  to: EmpireId
  kind: ProposalKind
  /** Tick it lapses unanswered. */
  expiresAt: number
}

/** A lost colony's shipyard orders, kept for its former owner. */
export interface RememberedOrders {
  /** The ships that were queued, in order. */
  shipQueue: ShipType[]
  /** Continuous production. */
  repeatShip: ShipType | null
  rallyPoint: PlanetId | null
}

/** What a pirate fleet is up to. */
export interface PirateOrders {
  /** The empire it raids. */
  victim: EmpireId
  /** The colony it raids (null: none chosen yet). */
  target: PlanetId | null
  /** Tick it slips away (once out of battle). */
  leavesAt: number
  /** It has plundered a colony (logged once). */
  plundered: boolean
}

export type GameResult = 'victory' | 'defeat'

/** An enemy colony as an AI empire last saw it. */
export interface SeenColony {
  systemId: SystemId
  owner: EmpireId
  population: number
  defense: number
  /** Tick it was last seen. */
  tick: number
}

/** An armed enemy force an AI empire saw in a system. */
export interface SeenThreat {
  owner: EmpireId
  /** Combat strength (see ai/strength.ts). */
  strength: number
  tick: number
}

/** What an AI empire remembers between decisions. It only ever learns things its fog of war shows it. */
export interface AiMemory {
  colonies: Record<PlanetId, SeenColony>
  threats: Record<SystemId, SeenThreat>
  /** The enemy colony it is attacking, or null. */
  target: PlanetId | null
}

/** Player and AI orders. Always validated (commands.ts) before they change the state. */
export type Command =
  | { type: 'build'; empireId: EmpireId; planetId: PlanetId; tile: number; building: BuildingType }
  | { type: 'cancelConstruction'; empireId: EmpireId; planetId: PlanetId; index: number }
  /** Rush buying: the head of the queue is finished at the next daily update, for credits (rushCost). */
  | { type: 'rush'; empireId: EmpireId; planetId: PlanetId; queue: RushQueue }
  | { type: 'demolish'; empireId: EmpireId; planetId: PlanetId; tile: number }
  | { type: 'buildShip'; empireId: EmpireId; planetId: PlanetId; ship: ShipType }
  | { type: 'cancelShip'; empireId: EmpireId; planetId: PlanetId; index: number }
  /** Continuous production of a ship type at a colony's Shipyard (null: stop). */
  | { type: 'setRepeatShip'; empireId: EmpireId; planetId: PlanetId; ship: ShipType | null }
  | { type: 'setRallyPoint'; empireId: EmpireId; planetId: PlanetId; target: PlanetId | null }
  | { type: 'moveFleet'; empireId: EmpireId; fleetId: FleetId; to: SystemId }
  | { type: 'stopFleet'; empireId: EmpireId; fleetId: FleetId }
  /** Sends a fleet back and forth between two systems until given another order (null: ends the patrol where it is). */
  | { type: 'setPatrol'; empireId: EmpireId; fleetId: FleetId; systems: [SystemId, SystemId] | null }
  /** The fleet defends an area on its own until given another order (null: no longer). */
  | { type: 'setGuard'; empireId: EmpireId; fleetId: FleetId; guard: Guard | null }
  | { type: 'colonise'; empireId: EmpireId; fleetId: FleetId; planetId: PlanetId }
  /** `tactical`: fought on the ground in 2D (it waits in `pendingInvasions`) instead of at once. */
  | { type: 'invade'; empireId: EmpireId; fleetId: FleetId; planetId: PlanetId; tactical?: boolean }
  /** The result of a ground battle fought in 2D: the troops and defenders left (in troops). */
  | { type: 'resolveInvasion'; empireId: EmpireId; planetId: PlanetId; troopsLeft: number; defendersLeft: number }
  /** Orbital Lances: the fleet bombards a besieged colony until it surrenders (null: it stops). */
  | { type: 'bombard'; empireId: EmpireId; fleetId: FleetId; planetId: PlanetId | null }
  /** A Planet Cracker in the system shatters the planet (and is used up). */
  | { type: 'firePlanetLaser'; empireId: EmpireId; fleetId: FleetId; planetId: PlanetId }
  /** Drops one of the empire's atomic bombs on an enemy colony it knows of. */
  | { type: 'dropAtomicBomb'; empireId: EmpireId; planetId: PlanetId }
  | { type: 'setResearch'; empireId: EmpireId; tech: TechId | null }
  /** Adds a tech to the end of the research queue, after any of its prerequisites not yet planned. */
  | { type: 'queueResearch'; empireId: EmpireId; tech: TechId }
  /** Takes a tech out of the research queue, with the queued techs that need it. */
  | { type: 'unqueueResearch'; empireId: EmpireId; tech: TechId }
  /** The result of a battle fought in 2D: the final hull of the ships that fought (0 or less: destroyed). */
  | { type: 'resolveBattle'; empireId: EmpireId; systemId: SystemId; hulls: Record<ShipId, number> }
  | { type: 'splitFleet'; empireId: EmpireId; fleetId: FleetId; shipIds: ShipId[] }
  | { type: 'mergeFleets'; empireId: EmpireId; fleetId: FleetId; otherFleetId: FleetId }
  /** Gets rid of ships of a fleet, for nothing (they no longer cost upkeep). */
  | { type: 'disbandShips'; empireId: EmpireId; fleetId: FleetId; shipIds: ShipId[] }
  /** Takes a merchant's deal (pays and gets what it offers). */
  | { type: 'acceptOffer'; empireId: EmpireId; offerId: number }
  /** Sends a merchant away. */
  | { type: 'declineOffer'; empireId: EmpireId; offerId: number }
  /** Ends a peace with an empire it has met (not during a truce). */
  | { type: 'declareWar'; empireId: EmpireId; target: EmpireId }
  /** Offers peace to an empire it is at war with; a computer rival answers at once. */
  | { type: 'proposePeace'; empireId: EmpireId; target: EmpireId }
  /** Offers a trade agreement to an empire at peace; a computer rival answers at once. */
  | { type: 'proposeTrade'; empireId: EmpireId; target: EmpireId }
  /** Ends a trade agreement. */
  | { type: 'cancelTrade'; empireId: EmpireId; target: EmpireId }
  /** Gives credits to an empire it has met. */
  | { type: 'giveCredits'; empireId: EmpireId; target: EmpireId; credits: number }
  /** Starts a megaproject at one of the empire's colonies. */
  | { type: 'startMegaproject'; empireId: EmpireId; project: MegaprojectId; planetId: PlanetId }
  /** Turns the empire's labs to its megaproject site, or back to its techs. */
  | { type: 'focusMegaproject'; empireId: EmpireId; on: boolean }
  /** Sets the daily spending on a spy network on an empire it has met. */
  | { type: 'fundNetwork'; empireId: EmpireId; target: EmpireId; funding: SpyFunding }
  /** Sets the daily spending on counter-intelligence. */
  | { type: 'fundCounterIntel'; empireId: EmpireId; funding: SpyFunding }
  /** Runs a spy mission with the network on `target` (`planetId`: the colony to strike, except to steal research). */
  | { type: 'spyMission'; empireId: EmpireId; target: EmpireId; mission: SpyMission; planetId?: PlanetId }
  /** The player's answer to a computer rival's offer. */
  | { type: 'answerProposal'; empireId: EmpireId; proposalId: number; accept: boolean }

export type CommandType = Command['type']
