// Battles, sieges, repairs and invasion. Battles are fought once per game day (see step.ts)
// in every system where one empire can hurt another: every empire is at war with every
// other in v1. Fleets only fight while docked; fleets passing through are not intercepted.
import {
  BASE_DEFENSE,
  BATTLE_REPORT_LIMIT,
  CAPTURED_POPULATION_SHARE,
  DAMAGE_SPREAD,
  DEFENDERS_PER_POP,
  DEFENSE_REGEN,
  MIN_POPULATION_AFTER_INVASION,
  PLANET_ATTACK_PER_DEFENSE,
  POPULATION_LOSS_PER_TROOP,
  REPAIR_RATE,
  TROOPS_PER_TRANSPORT,
} from './data/combat'
import { defenseMultiplier, maxHull, shipAttack } from './modifiers'
import { colonyReport } from './economy'
import { Rng } from './rng'
import { enemyFleetAt, fleetsAt, isDocked, logEvent, withFleet, withoutFleet, withPlanet } from './state'
import type {
  Battle,
  BattleOutcome,
  BattleSide,
  EmpireId,
  Fleet,
  FleetId,
  GameState,
  Planet,
  PlanetId,
  ShipCounts,
  ShipId,
  SystemId,
} from './types'

/** Highest planetary defense of a colony: the base plus its staffed Defense Batteries, times Planetary Shields. */
export const maxDefense = (state: GameState, planet: Planet): number =>
  (BASE_DEFENSE + colonyReport(state, planet).defense) * defenseMultiplier(state.empires[planet.colony!.owner])

/** Daily damage a colony deals to enemy ships in its system. */
export const colonyAttack = (planet: Planet): number => (planet.colony ? planet.colony.defense * PLANET_ATTACK_PER_DEFENSE : 0)

/** Total daily attack of some fleets (all of one empire), with its techs. */
const fleetsAttack = (state: GameState, fleets: Fleet[]) =>
  fleets.reduce((sum, f) => sum + f.ships.reduce((a, s) => a + shipAttack(s.type, state.empires[f.owner]), 0), 0)

interface Presence {
  fleets: Fleet[]
  colonies: Planet[]
}

/** Who is in a system: docked fleets and colonies, per empire (in empire order). */
function presenceIn(state: GameState, systemId: SystemId): Map<EmpireId, Presence> {
  const found = new Map<EmpireId, Presence>()
  const get = (id: EmpireId) => {
    if (!found.has(id)) found.set(id, { fleets: [], colonies: [] })
    return found.get(id)!
  }
  for (const fleet of fleetsAt(state, systemId)) get(fleet.owner).fleets.push(fleet)
  for (const pid of state.systems[systemId].planetIds) {
    const planet = state.planets[pid]
    if (planet.colony) get(planet.colony.owner).colonies.push(planet)
  }
  const order = state.empireOrder
  return new Map([...found].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)))
}

type Target = { kind: 'ship'; fleetId: FleetId; shipIndex: number; weight: number } | { kind: 'colony'; planetId: PlanetId; weight: number }

interface Volley {
  empireId: EmpireId
  attack: number
  targets: Target[]
}

/**
 * Everything that fires this round. Ships fire at enemy ships and at enemy colonies that
 * still have defense; colonies fire at enemy ships only (two colonies never fight).
 */
function volleysIn(state: GameState, presence: Map<EmpireId, Presence>): Volley[] {
  const volleys: Volley[] = []
  for (const [empireId, own] of presence) {
    const enemyShips: Target[] = []
    const enemyColonies: Target[] = []
    for (const [other, theirs] of presence) {
      if (other === empireId) continue
      for (const f of theirs.fleets) f.ships.forEach((s, i) => enemyShips.push({ kind: 'ship', fleetId: f.id, shipIndex: i, weight: s.hull }))
      for (const p of theirs.colonies) if (p.colony!.defense > 0) enemyColonies.push({ kind: 'colony', planetId: p.id, weight: p.colony!.defense })
    }
    const fromShips = fleetsAttack(state, own.fleets)
    if (fromShips > 0 && enemyShips.length + enemyColonies.length > 0) {
      volleys.push({ empireId, attack: fromShips, targets: [...enemyShips, ...enemyColonies] })
    }
    const fromColonies = own.colonies.reduce((sum, p) => sum + colonyAttack(p), 0)
    if (fromColonies > 0 && enemyShips.length > 0) volleys.push({ empireId, attack: fromColonies, targets: enemyShips })
  }
  return volleys
}

const addCount = (counts: ShipCounts, type: keyof ShipCounts, n = 1): ShipCounts => ({ ...counts, [type]: (counts[type] ?? 0) + n })

/** The battle record with every empire and ship now present counted in. */
function joinBattle(battle: Battle, presence: Map<EmpireId, Presence>): Battle {
  const sides = [...battle.sides]
  const shipIds = new Set(battle.shipIds)
  for (const [empireId, own] of presence) {
    let index = sides.findIndex((s) => s.empireId === empireId)
    if (index < 0) {
      sides.push({ empireId, ships: {}, lost: {}, planetIds: [], defenseLost: 0 })
      index = sides.length - 1
    }
    let side: BattleSide = sides[index]
    for (const f of own.fleets) {
      for (const ship of f.ships) {
        if (shipIds.has(ship.id)) continue
        shipIds.add(ship.id)
        side = { ...side, ships: addCount(side.ships, ship.type) }
      }
    }
    const planetIds = [...new Set([...side.planetIds, ...own.colonies.map((p) => p.id)])]
    sides[index] = { ...side, planetIds }
  }
  return { ...battle, sides, shipIds: [...shipIds] }
}

/** Empires still able to fight in the system: armed ships, or a colony with defense left. */
function armedEmpires(state: GameState, presence: Map<EmpireId, Presence>): Set<EmpireId> {
  const armed = new Set<EmpireId>()
  for (const [id, own] of presence) {
    if (fleetsAttack(state, own.fleets) > 0 || own.colonies.some((p) => p.colony!.defense > 0)) armed.add(id)
  }
  return armed
}

function endBattle(state: GameState, battle: Battle): GameState {
  const armed = armedEmpires(state, presenceIn(state, battle.systemId))
  const survivors = battle.sides.filter((s) => armed.has(s.empireId))
  const outcomes: BattleOutcome[] = battle.sides.map((side) => {
    if (survivors.length === 1) return armed.has(side.empireId) ? 'victory' : 'defeat'
    if (survivors.length === 0) return 'draw'
    return armed.has(side.empireId) ? 'draw' : 'defeat'
  })
  const report = { ...battle, id: state.nextId, endTick: state.tick, outcomes }
  const battles = { ...state.battles }
  delete battles[battle.systemId]
  const reports = [...state.battleReports, report]
  let s: GameState = {
    ...state,
    nextId: state.nextId + 1,
    battles,
    battleReports: reports.length > BATTLE_REPORT_LIMIT ? reports.slice(-BATTLE_REPORT_LIMIT) : reports,
  }
  const key: Record<BattleOutcome, string> = { victory: 'log.battleWon', defeat: 'log.battleLost', draw: 'log.battleDraw' }
  battle.sides.forEach((side, i) => {
    s = logEvent(s, side.empireId, { key: key[outcomes[i]], params: { system: battle.systemId, report: report.id } }, battle.systemId)
  })
  return s
}

/** One day of battle in a system: every volley at once, then losses are applied. */
function fightRound(state: GameState, systemId: SystemId, rng: Rng): GameState {
  const presence = presenceIn(state, systemId)
  const volleys = volleysIn(state, presence)
  let battle = state.battles[systemId]

  if (volleys.length === 0) return battle ? endBattle(state, battle) : state

  let s = state
  if (!battle) {
    battle = { systemId, startTick: state.tick, rounds: 0, sides: [], shipIds: [] }
    for (const empireId of presence.keys()) s = logEvent(s, empireId, { key: 'log.battleStarted', params: { system: systemId } }, systemId)
  } else {
    for (const empireId of presence.keys()) {
      if (!battle.sides.some((side) => side.empireId === empireId)) {
        s = logEvent(s, empireId, { key: 'log.battleStarted', params: { system: systemId } }, systemId)
      }
    }
  }
  battle = joinBattle(battle, presence)

  // Each volley is split over its targets in proportion to their hull / defense.
  const shipDamage = new Map<string, number>()
  const colonyDamage = new Map<PlanetId, number>()
  for (const volley of volleys) {
    const damage = volley.attack * rng.range(1 - DAMAGE_SPREAD, 1 + DAMAGE_SPREAD)
    const total = volley.targets.reduce((sum, t) => sum + t.weight, 0)
    for (const t of volley.targets) {
      const share = (damage * t.weight) / total
      if (t.kind === 'ship') {
        const key = `${t.fleetId}#${t.shipIndex}`
        shipDamage.set(key, (shipDamage.get(key) ?? 0) + share)
      } else {
        colonyDamage.set(t.planetId, (colonyDamage.get(t.planetId) ?? 0) + share)
      }
    }
  }

  const sides = battle.sides.map((side) => ({ ...side }))
  const sideOf = (empireId: EmpireId) => sides.find((side) => side.empireId === empireId)!
  for (const [, own] of presence) {
    for (const fleet of own.fleets) {
      const survivors = []
      for (const [i, ship] of fleet.ships.entries()) {
        const hull = ship.hull - (shipDamage.get(`${fleet.id}#${i}`) ?? 0)
        if (hull > 0) {
          survivors.push(hull === ship.hull ? ship : { ...ship, hull })
        } else {
          const side = sideOf(fleet.owner)
          side.lost = addCount(side.lost, ship.type)
        }
      }
      const lost = fleet.ships.length - survivors.length
      if (lost > 0) {
        const empire = s.empires[fleet.owner]
        s = { ...s, empires: { ...s.empires, [fleet.owner]: { ...empire, shipsLost: empire.shipsLost + lost } } }
      }
      if (survivors.length === 0) s = withoutFleet(s, fleet.id)
      else if (survivors.some((ship, i) => ship !== fleet.ships[i]) || lost > 0) s = withFleet(s, { ...fleet, ships: survivors })
    }
    for (const planet of own.colonies) {
      const damage = colonyDamage.get(planet.id)
      if (!damage) continue
      const colony = planet.colony!
      const defense = Math.max(0, colony.defense - damage)
      sideOf(colony.owner).defenseLost += colony.defense - defense
      s = withPlanet(s, { ...planet, colony: { ...colony, defense } })
      if (defense === 0) {
        s = logEvent(s, colony.owner, { key: 'log.colonyBesieged', params: { planet: planet.id } }, systemId)
        for (const other of presence.keys()) {
          if (other !== colony.owner) s = logEvent(s, other, { key: 'log.siegeBegun', params: { planet: planet.id } }, systemId)
        }
      }
    }
  }

  battle = { ...battle, sides, rounds: battle.rounds + 1 }
  s = { ...s, battles: { ...s.battles, [systemId]: battle } }
  // Over as soon as nobody can hurt anybody any more (e.g. one side was destroyed).
  return volleysIn(s, presenceIn(s, systemId)).length === 0 ? endBattle(s, battle) : s
}

/** Defense regeneration (no enemy fleet in the system) and the cap after losing batteries. */
function regenerateDefenses(state: GameState): GameState {
  let s = state
  for (const planet of Object.values(state.planets)) {
    const colony = planet.colony
    if (!colony) continue
    const max = maxDefense(s, planet)
    const regen = enemyFleetAt(s, planet.systemId, colony.owner) ? 0 : DEFENSE_REGEN
    const defense = Math.min(max, colony.defense + regen)
    if (defense !== colony.defense) s = withPlanet(s, { ...planet, colony: { ...colony, defense } })
  }
  return s
}

/** Ships docked in a system with one of their empire's Shipyards repair a share of their hull. */
function repairShips(state: GameState): GameState {
  let s = state
  for (const fleet of Object.values(state.fleets)) {
    if (!isDocked(fleet)) continue
    const hasShipyard = s.systems[fleet.systemId].planetIds.some((pid) => {
      const p = s.planets[pid]
      return p.colony?.owner === fleet.owner && p.surface.some((t) => t.building === 'shipyard')
    })
    if (!hasShipyard) continue
    let changed = false
    const ships = fleet.ships.map((ship) => {
      const max = maxHull(ship.type, s.empires[fleet.owner])
      if (ship.hull >= max) return ship
      changed = true
      return { ...ship, hull: Math.min(max, ship.hull + max * REPAIR_RATE) }
    })
    if (changed) s = withFleet(s, { ...fleet, ships })
  }
  return s
}

/** The daily combat phase: battles everywhere, then defense regeneration and repairs. */
export function dailyCombat(state: GameState, tacticalEmpire: EmpireId | null = null): GameState {
  const rng = new Rng(state.rng)
  let s = state
  const systems = new Set<SystemId>(Object.keys(state.battles) as SystemId[])
  for (const fleet of Object.values(state.fleets)) if (isDocked(fleet)) systems.add(fleet.systemId)
  // Fixed order (by system id) so the RNG draws are always the same.
  const pending: SystemId[] = []
  for (const systemId of [...systems].sort()) {
    // The player fights ship battles in 2D (an option): leave this one for them.
    if (tacticalEmpire && isShipBattle(s, systemId, tacticalEmpire)) {
      pending.push(systemId)
      continue
    }
    s = fightRound(s, systemId, rng)
  }
  for (const systemId of pending) {
    for (const empireId of presenceIn(s, systemId).keys()) {
      s = logEvent(s, empireId, { key: 'log.battleStarted', params: { system: systemId } }, systemId)
    }
  }
  s = regenerateDefenses(s)
  s = repairShips(s)
  return { ...s, rng: rng.state, ...(pending.length > 0 ? { pendingBattles: [...s.pendingBattles, ...pending] } : {}) }
}

/**
 * True if the empire's ships meet another empire's ships in the system and someone among
 * them is armed: a ship battle, which the player may fight in 2D instead of simulated.
 */
export function isShipBattle(state: GameState, systemId: SystemId, empireId: EmpireId): boolean {
  const presence = presenceIn(state, systemId)
  const own = presence.get(empireId)
  if (!own || own.fleets.length === 0) return false
  let enemyShips = false
  let armed = fleetsAttack(state, own.fleets) > 0
  for (const [id, other] of presence) {
    if (id === empireId || other.fleets.length === 0) continue
    enemyShips = true
    if (fleetsAttack(state, other.fleets) > 0) armed = true
  }
  return enemyShips && armed
}

/**
 * The result of a battle fought in 2D: the final hull of the ships that fought (0 or less:
 * destroyed). Applies the losses, then records the battle like any other (report, log).
 */
export function resolveShipBattle(state: GameState, systemId: SystemId, hulls: Readonly<Record<ShipId, number>>): GameState {
  const presence = presenceIn(state, systemId)
  let battle = joinBattle(state.battles[systemId] ?? { systemId, startTick: state.tick, rounds: 0, sides: [], shipIds: [] }, presence)
  const sides = battle.sides.map((side) => ({ ...side }))
  let s = state
  for (const [owner, own] of presence) {
    const side = sides.find((x) => x.empireId === owner)!
    for (const fleet of own.fleets) {
      const survivors = []
      for (const ship of fleet.ships) {
        const hull = Math.min(ship.hull, hulls[ship.id] ?? ship.hull)
        if (hull > 0) survivors.push(hull === ship.hull ? ship : { ...ship, hull })
        else side.lost = addCount(side.lost, ship.type)
      }
      const lost = fleet.ships.length - survivors.length
      if (lost > 0) {
        const empire = s.empires[owner]
        s = { ...s, empires: { ...s.empires, [owner]: { ...empire, shipsLost: empire.shipsLost + lost } } }
      }
      if (survivors.length === 0) s = withoutFleet(s, fleet.id)
      else if (lost > 0 || survivors.some((ship, i) => ship !== fleet.ships[i])) s = withFleet(s, { ...fleet, ships: survivors })
    }
  }
  battle = { ...battle, sides, rounds: battle.rounds + 1 }
  s = { ...s, battles: { ...s.battles, [systemId]: battle }, pendingBattles: s.pendingBattles.filter((id) => id !== systemId) }
  return endBattle(s, battle)
}

/** Troops a fleet would land (every Troop Transport). */
export const invasionTroops = (fleet: Fleet): number =>
  fleet.ships.filter((s) => s.type === 'troopTransport').length * TROOPS_PER_TRANSPORT

/** Troops defending a colony. */
export const defendingTroops = (planet: Planet): number => (planet.colony ? planet.colony.population * DEFENDERS_PER_POP : 0)

/**
 * Lands every Troop Transport of the fleet on the planet (already validated: besieged
 * enemy colony). More troops than defenders captures the colony with its buildings;
 * otherwise the troops are lost, and the fighting still costs the defenders population.
 */
export function invade(state: GameState, fleetId: FleetId, planetId: PlanetId): GameState {
  const fleet = state.fleets[fleetId]
  const planet = state.planets[planetId]
  const colony = planet.colony!
  const attacker = fleet.owner
  const defender = colony.owner
  const troops = invasionTroops(fleet)
  const ships = fleet.ships.filter((sh) => sh.type !== 'troopTransport')
  let s = ships.length > 0 ? withFleet(state, { ...fleet, ships }) : withoutFleet(state, fleet.id)
  const params = { planet: planetId, troops, defenders: Math.floor(defendingTroops(planet)) }

  if (troops > defendingTroops(planet)) {
    const captured = {
      owner: attacker,
      population: colony.population * CAPTURED_POPULATION_SHARE,
      construction: [],
      shipQueue: [],
      repeatShip: null,
      defense: 0,
    }
    s = withPlanet(s, { ...planet, colony: captured })
    s = logEvent(s, attacker, { key: 'log.colonyCaptured', params }, planet.systemId)
    return logEvent(s, defender, { key: 'log.colonyLost', params }, planet.systemId)
  }
  const population = Math.max(MIN_POPULATION_AFTER_INVASION, colony.population - troops * POPULATION_LOSS_PER_TROOP)
  s = withPlanet(s, { ...planet, colony: { ...colony, population: Math.min(colony.population, population) } })
  s = logEvent(s, attacker, { key: 'log.invasionFailed', params }, planet.systemId)
  return logEvent(s, defender, { key: 'log.invasionRepelled', params }, planet.systemId)
}
