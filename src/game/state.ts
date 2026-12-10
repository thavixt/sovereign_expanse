// Small immutable-update helpers shared by the simulation modules.
import { LOG_LIMIT } from './data/economy'
import { SHIPS } from './data/ships'
import { maxHull } from './economy/modifiers'
import { atWar } from './diplomacy/relations'
import type { EmpireId, RememberedOrders, Fleet, FleetId, GameMessage, GameState, Planet, Ship, ShipId, ShipType, SystemId } from './types'

export const isDocked = (fleet: Fleet): boolean => fleet.path.length === 0

/** Fleets currently docked at a system. */
export const fleetsAt = (state: GameState, systemId: SystemId): Fleet[] =>
  Object.values(state.fleets).filter((f) => f.systemId === systemId && isDocked(f))

export const coloniesOf = (state: GameState, empireId: EmpireId): Planet[] =>
  Object.values(state.planets).filter((p) => p.colony?.owner === empireId)

export const fleetAttack = (fleet: Fleet): number => fleet.ships.reduce((sum, s) => sum + SHIPS[s.type].attack, 0)

/** True if an empire at war with this one has an armed fleet docked at the system. */
export const hostileArmedFleetAt = (state: GameState, systemId: SystemId, empireId: EmpireId): boolean =>
  fleetsAt(state, systemId).some((f) => atWar(state, f.owner, empireId) && fleetAttack(f) > 0)

/** True if an empire at war with this one has any fleet docked at the system. */
export const enemyFleetAt = (state: GameState, systemId: SystemId, empireId: EmpireId): boolean =>
  fleetsAt(state, systemId).some((f) => atWar(state, f.owner, empireId))

/** A colony is besieged when its defense is down and an enemy fleet is in orbit: it produces nothing and can be invaded. */
export const isBesieged = (state: GameState, planet: Planet): boolean =>
  planet.colony !== null && planet.colony.defense <= 0 && enemyFleetAt(state, planet.systemId, planet.colony.owner)

/**
 * Keeps a colony's shipyard orders (ship queue, continuous production, rally point) for its
 * owner, who is about to lose it: given again if they take it back (see colonyOrders.ts).
 */
export function rememberOrders(state: GameState, planet: Planet): GameState {
  const colony = planet.colony!
  const orders: RememberedOrders = { shipQueue: colony.shipQueue.map((o) => o.ship), repeatShip: colony.repeatShip, rallyPoint: colony.rallyPoint }
  const kept = { ...state.rememberedOrders[planet.id] }
  if (orders.shipQueue.length > 0 || orders.repeatShip || orders.rallyPoint) kept[colony.owner] = orders
  else delete kept[colony.owner]
  const rememberedOrders = { ...state.rememberedOrders }
  if (Object.keys(kept).length > 0) rememberedOrders[planet.id] = kept
  else delete rememberedOrders[planet.id]
  return { ...state, rememberedOrders }
}

/** Remembers that a planet's owner is losing its colony to `taker`, who in turn has it back if it was theirs before. */
export function noteLostColony(state: GameState, planet: Planet, taker: EmpireId): GameState {
  const losers: Partial<Record<EmpireId, EmpireId>> = { ...state.lostColonies?.[planet.id], [planet.colony!.owner]: taker }
  delete losers[taker]
  return { ...state, lostColonies: { ...state.lostColonies, [planet.id]: losers } }
}

export function withPlanet(state: GameState, planet: Planet): GameState {
  return { ...state, planets: { ...state.planets, [planet.id]: planet } }
}

export function withFleet(state: GameState, fleet: Fleet): GameState {
  return { ...state, fleets: { ...state.fleets, [fleet.id]: fleet } }
}

export function withoutFleet(state: GameState, fleetId: FleetId): GameState {
  const fleets = { ...state.fleets }
  delete fleets[fleetId]
  return { ...state, fleets }
}

/** Appends a log entry for `empireId`, dropping the oldest beyond LOG_LIMIT (none for the pirates). */
export function logEvent(state: GameState, empireId: EmpireId, message: GameMessage, systemId?: SystemId): GameState {
  // Nobody reads the pirates' log: it would only crowd out real entries.
  if (state.empires[empireId]?.pirate) return state
  const entry = { id: state.nextId, tick: state.tick, empireId, message, ...(systemId ? { systemId } : {}) }
  const log = [...state.log, entry]
  return { ...state, nextId: state.nextId + 1, log: log.length > LOG_LIMIT ? log.slice(-LOG_LIMIT) : log }
}

/** New ships for `owner` at full hull (its techs included), with fresh ids. */
export function newShips(state: GameState, types: readonly ShipType[], owner: EmpireId): [Ship[], GameState] {
  const ships = types.map((type, i) => ({ id: `sh${state.nextId + i}` as ShipId, type, hull: maxHull(type, state.empires[owner]) }))
  return [ships, { ...state, nextId: state.nextId + types.length }]
}

/** A new docked fleet holding `ships`. */
export function addFleet(state: GameState, owner: EmpireId, systemId: SystemId, ships: Ship[]): [FleetId, GameState] {
  const id = `f${state.nextId}` as FleetId
  const fleet: Fleet = { id, owner, ships, systemId, path: [], progress: 0 }
  return [id, withFleet({ ...state, nextId: state.nextId + 1 }, fleet)]
}
