// Small immutable-update helpers shared by the simulation modules.
import { LOG_LIMIT } from './data/economy'
import { SHIPS } from './data/ships'
import { maxHull } from './modifiers'
import type { EmpireId, Fleet, FleetId, GameMessage, GameState, Planet, Ship, ShipId, ShipType, SystemId } from './types'

export const isDocked = (fleet: Fleet): boolean => fleet.path.length === 0

/** Fleets currently docked at a system. */
export const fleetsAt = (state: GameState, systemId: SystemId): Fleet[] =>
  Object.values(state.fleets).filter((f) => f.systemId === systemId && isDocked(f))

export const coloniesOf = (state: GameState, empireId: EmpireId): Planet[] =>
  Object.values(state.planets).filter((p) => p.colony?.owner === empireId)

export const fleetAttack = (fleet: Fleet): number => fleet.ships.reduce((sum, s) => sum + SHIPS[s.type].attack, 0)

/** True if another empire has an armed fleet docked at the system (every empire is at war in v1). */
export const hostileArmedFleetAt = (state: GameState, systemId: SystemId, empireId: EmpireId): boolean =>
  fleetsAt(state, systemId).some((f) => f.owner !== empireId && fleetAttack(f) > 0)

/** True if another empire has any fleet docked at the system. */
export const enemyFleetAt = (state: GameState, systemId: SystemId, empireId: EmpireId): boolean =>
  fleetsAt(state, systemId).some((f) => f.owner !== empireId)

/** A colony is besieged when its defense is down and an enemy fleet is in orbit: it produces nothing and can be invaded. */
export const isBesieged = (state: GameState, planet: Planet): boolean =>
  planet.colony !== null && planet.colony.defense <= 0 && enemyFleetAt(state, planet.systemId, planet.colony.owner)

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
