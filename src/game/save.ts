// Save-game format: versioned JSON of the whole GameState. Pure: storage lives in
// src/persistence.ts. Loading validates the structure and every id reference, so a damaged
// or outdated save is ignored rather than crashing the game later.
import { TEMPERAMENTS } from './data/diplomacy'
import { INTEL_LEVELS, SPY_FUNDINGS } from './data/espionage'
import { MAX_RIVALS_BY_SIZE, MIN_RIVALS } from './data/empires'
import { MEGAPROJECT_IDS } from './data/megaprojects'
import { PLANET_SIZE_SIDE } from './data/planets'
import {
  BUILDING_TYPES,
  DIFFICULTIES,
  EMPIRE_TITLES,
  GALAXY_SIZES,
  PLANET_SIZES,
  PLANET_TYPES,
  OFFER_KINDS,
  SHIP_TYPES,
  STAR_TYPES,
  TECH_IDS,
  TERRAINS,
  type GameState,
} from './types'

const OUTCOMES = ['victory', 'defeat', 'draw'] as const

/** Bump whenever GameState's shape changes; saves with another version are ignored. */
export const SAVE_VERSION = 22 // 22: megaprojects (GameState.megaprojects / lostMegaprojects, Empire.machines / megaprojectFocus); 21: espionage stage 2 (Empire.counterIntel / alertUntil, SpyNetwork.warnedAt, Colony.agitatedUntil, Relation.incidents); 20: espionage (Empire.networks); 19: trade agreements and gifts (Relation.trade, tradeCancelled, gifts; trade proposals); 18: 18: diplomacy stage 2 (Relation history, Empire.temperament, GameState.proposals); 17: 17: GameState.relations, GameOptions.diplomacy; 16: GameState.rememberedOrders; 15: pirates (Empire.pirate, GameState.pirates); 14: GameState.offers; 13: Colony.unrest; 12: Colony.rallyPoint; 11: Empire.researchQueue; 10: pendingInvasions; 9: superweapons (Planet.ruin, Empire.superweaponsBuilt / atomicBombs); 8: laneBattles; 7: Colony.repeatShip; 2: combat; 3: Empire.eliminatedAt, GameState.outcome; 4: research; 5: AI memory; 6: pendingBattles

export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state })
}

/** Parses a saved game; null for missing, outdated or malformed data. */
export function deserializeGame(text: string | null): GameState | null {
  if (!text) return null
  try {
    const data: unknown = JSON.parse(text)
    if (!isObject(data) || data.version !== SAVE_VERSION) return null
    return isGameState(data.state) ? data.state : null
  } catch {
    return null
  }
}

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0
const isString = (v: unknown): v is string => typeof v === 'string'
const isOneOf = (values: readonly string[]) => (v: unknown) => typeof v === 'string' && values.includes(v)
const isArrayOf = (v: unknown, check: (x: unknown) => boolean): v is unknown[] => Array.isArray(v) && v.every(check)
/** A record whose values pass `check` and whose keys match each value's `id`. */
const isRecordOf = (v: unknown, check: (x: Obj) => boolean): v is Record<string, Obj> =>
  isObject(v) && Object.entries(v).every(([key, value]) => isObject(value) && value.id === key && check(value))

function isGameState(s: unknown): s is GameState {
  if (!isObject(s)) return false
  const { options, systems, planets, empires, fleets } = s
  if (!isRecordOf(systems, () => true) || !isRecordOf(planets, () => true) || !isRecordOf(empires, () => true)) return false
  if (!isRecordOf(fleets, () => true)) return false

  const isSystemId = (v: unknown) => isString(v) && v in systems
  const isPlanetId = (v: unknown) => isString(v) && v in planets
  const isEmpireId = (v: unknown) => isString(v) && v in empires

  const validOptions =
    isObject(options) &&
    isString(options.seed) &&
    isOneOf(GALAXY_SIZES)(options.galaxySize) &&
    Number.isInteger(options.rivals) &&
    (options.rivals as number) >= MIN_RIVALS &&
    (options.rivals as number) <= MAX_RIVALS_BY_SIZE[options.galaxySize as keyof typeof MAX_RIVALS_BY_SIZE] &&
    isOneOf(DIFFICULTIES)(options.difficulty) &&
    isString(options.empireName) &&
    isCount(options.empireColor) &&
    (options.randomEvents === undefined || typeof options.randomEvents === 'boolean') &&
    (options.diplomacy === undefined || typeof options.diplomacy === 'boolean') &&
    (options.megaprojects === undefined || typeof options.megaprojects === 'boolean')

  const validSystem = (sys: Obj) =>
    isString(sys.name) &&
    isNumber(sys.x) &&
    isNumber(sys.y) &&
    isOneOf(STAR_TYPES)(sys.star) &&
    isArrayOf(sys.planetIds, (id) => isPlanetId(id) && (planets[id as string] as Obj).systemId === sys.id) &&
    isArrayOf(sys.neighbours, isSystemId)

  /** An order's price, if it isn't the usual one. */
  const validPaid = (v: unknown) => v === undefined || (isObject(v) && isNumber(v.credits) && isNumber(v.alloys))

  const validTile = (t: unknown) =>
    isObject(t) && isOneOf(TERRAINS)(t.terrain) && (t.building === null || isOneOf(BUILDING_TYPES)(t.building)) && isCount(t.builtAt)

  const validPlanet = (p: Obj) => {
    if (!isSystemId(p.systemId) || !isCount(p.orbit) || !isOneOf(PLANET_TYPES)(p.type) || !isOneOf(PLANET_SIZES)(p.size)) return false
    const side = PLANET_SIZE_SIDE[p.size as keyof typeof PLANET_SIZE_SIDE]
    // A shattered planet has no surface left, and no colony.
    if (!(p.ruin === null || p.ruin === 'irradiated' || p.ruin === 'shattered')) return false
    const tiles = p.type === 'gas' || p.ruin === 'shattered' ? 0 : side * side
    if (!isArrayOf(p.surface, validTile) || p.surface.length !== tiles) return false
    if (p.colony === null) return true
    if (p.ruin !== null) return false
    const c = p.colony
    return (
      isObject(c) &&
      isEmpireId(c.owner) &&
      isNumber(c.population) &&
      isNumber(c.defense) &&
      c.defense >= 0 &&
      c.population >= 0 &&
      isArrayOf(
        c.construction,
        (o) => isObject(o) && isCount(o.tile) && o.tile < tiles && isOneOf(BUILDING_TYPES)(o.building) && isCount(o.daysLeft) && o.daysLeft > 0 && validPaid(o.paid),
      ) &&
      isArrayOf(c.shipQueue, (o) => isObject(o) && isOneOf(SHIP_TYPES)(o.ship) && isCount(o.daysLeft) && o.daysLeft > 0 && validPaid(o.paid)) &&
      (c.repeatShip === null || isOneOf(SHIP_TYPES)(c.repeatShip)) &&
      (c.rallyPoint === null || isPlanetId(c.rallyPoint)) &&
      isCount(c.unrest) &&
      (c.agitatedUntil === null || isCount(c.agitatedUntil))
    )
  }

  const validEmpire = (e: Obj) =>
    isString(e.name) &&
    (e.title === null || isOneOf(EMPIRE_TITLES)(e.title)) &&
    isCount(e.color) &&
    typeof e.isPlayer === 'boolean' &&
    typeof e.pirate === 'boolean' &&
    isOneOf(TEMPERAMENTS)(e.temperament) &&
    isSystemId(e.homeSystemId) &&
    isNumber(e.credits) &&
    isNumber(e.alloys) &&
    isArrayOf(e.techs, isOneOf(TECH_IDS)) &&
    (e.researching === null || (isOneOf(TECH_IDS)(e.researching) && !(e.techs as unknown[]).includes(e.researching))) &&
    isObject(e.researchProgress) &&
    Object.entries(e.researchProgress).every(([tech, points]) => isOneOf(TECH_IDS)(tech) && isNumber(points) && points >= 0) &&
    isArrayOf(e.researchQueue, isOneOf(TECH_IDS)) &&
    new Set(e.researchQueue).size === e.researchQueue.length &&
    e.researchQueue.every((tech) => tech !== e.researching && !(e.techs as unknown[]).includes(tech)) &&
    typeof e.bankrupt === 'boolean' &&
    isCount(e.shipsBuilt) &&
    isCount(e.shipsLost) &&
    isObject(e.superweaponsBuilt) &&
    Object.entries(e.superweaponsBuilt).every(([ship, n]) => isOneOf(SHIP_TYPES)(ship) && isCount(n)) &&
    isCount(e.atomicBombs) &&
    (e.eliminatedAt === null || isCount(e.eliminatedAt)) &&
    isObject(e.knowledge) &&
    Object.entries(e.knowledge).every(([id, k]) => isSystemId(id) && (k === 'explored' || k === 'visible')) &&
    isObject(e.networks) &&
    Object.entries(e.networks).every(
      ([id, n]) =>
        isEmpireId(id) &&
        id !== e.id &&
        isObject(n) &&
        isOneOf(SPY_FUNDINGS)(n.funding) &&
        isNumber(n.strength) &&
        n.strength >= 0 &&
        n.strength <= 100 &&
        isCount(n.reached) &&
        n.reached <= INTEL_LEVELS.length &&
        (n.warnedAt === null || isCount(n.warnedAt)),
    ) &&
    isOneOf(SPY_FUNDINGS)(e.counterIntel) &&
    (e.alertUntil === null || isCount(e.alertUntil)) &&
    isArrayOf(e.machines, isOneOf(MEGAPROJECT_IDS)) &&
    typeof e.megaprojectFocus === 'boolean'

  const validFleet = (f: Obj) =>
    isEmpireId(f.owner) &&
    isArrayOf(f.ships, (sh) => isObject(sh) && isString(sh.id) && isOneOf(SHIP_TYPES)(sh.type) && isNumber(sh.hull)) &&
    (f.ships as unknown[]).length > 0 &&
    isSystemId(f.systemId) &&
    isArrayOf(f.path, isSystemId) &&
    isNumber(f.progress) &&
    f.progress >= 0 &&
    f.progress < 1 &&
    // Optional (absent in saves from before patrols, so those still load).
    (f.patrol === undefined ||
      f.patrol === null ||
      (isObject(f.patrol) &&
        isArrayOf(f.patrol.systems, isSystemId) &&
        f.patrol.systems.length === 2 &&
        (f.patrol.heading === 0 || f.patrol.heading === 1))) &&
    // Optional too.
    (f.guard === undefined || f.guard === null || (isObject(f.guard) && isSystemId(f.guard.post) && typeof f.guard.retake === 'boolean')) &&
    (f.bombarding === undefined || f.bombarding === null || isPlanetId(f.bombarding))

  const isShipCounts = (v: unknown) => isObject(v) && Object.entries(v).every(([type, n]) => SHIP_TYPES.includes(type as never) && isCount(n))
  const validBattle = (b: Obj) =>
    isSystemId(b.systemId) &&
    isCount(b.startTick) &&
    isCount(b.rounds) &&
    isArrayOf(b.shipIds, isString) &&
    isArrayOf(
      b.sides,
      (side) =>
        isObject(side) &&
        isEmpireId(side.empireId) &&
        isShipCounts(side.ships) &&
        isShipCounts(side.lost) &&
        isArrayOf(side.planetIds, isPlanetId) &&
        isNumber(side.defenseLost),
    )

  const validAiMemory = (m: unknown) =>
    isObject(m) &&
    isObject(m.colonies) &&
    Object.entries(m.colonies).every(
      ([id, c]) =>
        isPlanetId(id) && isObject(c) && isSystemId(c.systemId) && isEmpireId(c.owner) && isNumber(c.population) && isNumber(c.defense) && isCount(c.tick),
    ) &&
    isObject(m.threats) &&
    Object.entries(m.threats).every(([id, t]) => isSystemId(id) && isObject(t) && isEmpireId(t.owner) && isNumber(t.strength) && isCount(t.tick)) &&
    (m.target === null || isPlanetId(m.target))

  const validLogEntry = (e: unknown) =>
    isObject(e) &&
    isCount(e.id) &&
    isCount(e.tick) &&
    isEmpireId(e.empireId) &&
    isObject(e.message) &&
    isString(e.message.key) &&
    (e.message.params === undefined || isObject(e.message.params)) &&
    (e.systemId === undefined || isSystemId(e.systemId))

  return (
    validOptions &&
    isCount(s.rng) &&
    isCount(s.tick) &&
    isCount(s.nextId) &&
    Object.values(systems).every(validSystem) &&
    Object.values(planets).every(validPlanet) &&
    isArrayOf(s.lanes, (l) => Array.isArray(l) && l.length === 2 && isSystemId(l[0]) && isSystemId(l[1])) &&
    Object.values(empires).every(validEmpire) &&
    Object.values(fleets).every(validFleet) &&
    isArrayOf(s.empireOrder, isEmpireId) &&
    // Every empire is in the turn order once, except the pirates (never in it).
    new Set(s.empireOrder).size === (s.empireOrder as unknown[]).length &&
    Object.values(empires).every((e) => (s.empireOrder as unknown[]).includes(e.id) !== (e.pirate === true)) &&
    isEmpireId(s.playerId) &&
    isArrayOf(s.log, validLogEntry) &&
    (s.outcome === null || (isObject(s.outcome) && (s.outcome.result === 'victory' || s.outcome.result === 'defeat') && isCount(s.outcome.tick))) &&
    isArrayOf(s.pendingBattles, isSystemId) &&
    isArrayOf(
      s.pendingInvasions,
      (p) =>
        isObject(p) &&
        isString(p.fleetId) &&
        p.fleetId in fleets &&
        isPlanetId(p.planetId) &&
        (planets[p.planetId as string] as Obj).colony !== null,
    ) &&
    isArrayOf(
      s.laneBattles,
      (b) =>
        isObject(b) &&
        validBattle(b) &&
        isObject(b.lane) &&
        isArrayOf(b.lane.systems, isSystemId) &&
        (b.lane.systems as unknown[]).length === 2 &&
        isNumber(b.lane.at) &&
        isArrayOf(b.lane.fleetIds, isString),
    ) &&
    isArrayOf(
      s.offers,
      (o) =>
        isObject(o) &&
        isCount(o.id) &&
        isEmpireId(o.empireId) &&
        isPlanetId(o.planetId) &&
        isOneOf(OFFER_KINDS)(o.kind) &&
        (o.kind === 'ship' ? isOneOf(SHIP_TYPES)(o.ship) : o.ship === null) &&
        isCount(o.credits) &&
        isCount(o.alloys) &&
        isCount(o.expiresAt),
    ) &&
    isObject(s.relations) &&
    Object.entries(s.relations).every(([key, r]) => {
      const [a, b] = key.split('|')
      return (
        isEmpireId(a) &&
        isEmpireId(b) &&
        a < b &&
        isObject(r) &&
        (r.status === 'war' || r.status === 'peace') &&
        isCount(r.since) &&
        (r.truceUntil === null || isCount(r.truceUntil)) &&
        (r.lastBattle === null || isCount(r.lastBattle)) &&
        isObject(r.captured) &&
        Object.entries(r.captured).every(([id, n]) => (id === a || id === b) && isCount(n)) &&
        typeof r.treaty === 'boolean' &&
        (r.declaredBy === null || r.declaredBy === a || r.declaredBy === b) &&
        (r.warEndedAt === null || isCount(r.warEndedAt)) &&
        isArrayOf(r.broken, (x) => isObject(x) && (x.by === a || x.by === b) && isCount(x.tick)) &&
        (r.lastProposal === null || isCount(r.lastProposal)) &&
        typeof r.trade === 'boolean' &&
        (r.tradeCancelled === null || (isObject(r.tradeCancelled) && (r.tradeCancelled.by === a || r.tradeCancelled.by === b) && isCount(r.tradeCancelled.tick))) &&
        isArrayOf(r.gifts, (g) => isObject(g) && (g.from === a || g.from === b) && isCount(g.credits) && isCount(g.tick)) &&
        isArrayOf(r.incidents, (x) => isObject(x) && (x.by === a || x.by === b) && isCount(x.tick))
      )
    }) &&
    isArrayOf(
      s.proposals,
      (p) => isObject(p) && isCount(p.id) && isEmpireId(p.from) && isEmpireId(p.to) && (p.kind === 'peace' || p.kind === 'trade') && isCount(p.expiresAt),
    ) &&
    isArrayOf(
      s.megaprojects,
      (m) =>
        isObject(m) &&
        isOneOf(MEGAPROJECT_IDS)(m.project) &&
        isPlanetId(m.planetId) &&
        (planets[m.planetId as string] as Obj).colony !== null &&
        isNumber(m.progress) &&
        m.progress >= 0 &&
        isCount(m.startedAt) &&
        (m.finishedAt === null || isCount(m.finishedAt)) &&
        isObject(m.paid) &&
        isNumber(m.paid.credits) &&
        isNumber(m.paid.alloys),
    ) &&
    isArrayOf(s.lostMegaprojects, isOneOf(MEGAPROJECT_IDS)) &&
    (s.lostColonies === undefined ||
      (isObject(s.lostColonies) &&
        Object.entries(s.lostColonies).every(
          ([id, losers]) => isPlanetId(id) && isObject(losers) && Object.entries(losers).every(([loser, taker]) => isEmpireId(loser) && isEmpireId(taker)),
        ))) &&
    isObject(s.rememberedOrders) &&
    Object.entries(s.rememberedOrders).every(
      ([id, byEmpire]) =>
        isPlanetId(id) &&
        isObject(byEmpire) &&
        Object.entries(byEmpire).every(
          ([owner, o]) =>
            isEmpireId(owner) &&
            isObject(o) &&
            isArrayOf(o.shipQueue, isOneOf(SHIP_TYPES)) &&
            (o.repeatShip === null || isOneOf(SHIP_TYPES)(o.repeatShip)) &&
            (o.rallyPoint === null || isPlanetId(o.rallyPoint)),
        ),
    ) &&
    isObject(s.pirates) &&
    Object.entries(s.pirates).every(
      ([id, o]) =>
        id in fleets &&
        isObject(o) &&
        isEmpireId(o.victim) &&
        (o.target === null || isPlanetId(o.target)) &&
        isCount(o.leavesAt) &&
        typeof o.plundered === 'boolean',
    ) &&
    isObject(s.ai) &&
    Object.entries(s.ai).every(([id, m]) => isEmpireId(id) && validAiMemory(m)) &&
    isObject(s.battles) &&
    Object.entries(s.battles).every(([id, b]) => isObject(b) && b.systemId === id && validBattle(b)) &&
    isArrayOf(s.battleReports, (r) => isObject(r) && validBattle(r) && isCount(r.id) && isCount(r.endTick) && isArrayOf(r.outcomes, isOneOf(OUTCOMES)) && (r.outcomes as unknown[]).length === (r.sides as unknown[]).length)
  )
}
