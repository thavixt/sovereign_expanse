// The superweapons (research branch "Superweapons"): Suicide Bombers that wipe out the
// enemy ships in a battle, Planet Crackers that shatter a planet, and atomic bombs that
// leave a colony irradiated. Each is limited per game.
import { SHIP_LIMITS } from '../data/ships'
import { logEvent, withFleet, withoutFleet, withPlanet } from '../state'
import type { Empire, EmpireId, Fleet, GameMessage, GameState, PlanetId, ShipType } from '../types'

/** Error code if the empire has used up its per-game allowance of this ship, else null. */
export function shipLimitReached(empire: Empire, ship: ShipType): GameMessage | null {
  const limit = SHIP_LIMITS[ship]
  if (limit === undefined || (empire.superweaponsBuilt[ship] ?? 0) < limit) return null
  return { key: 'error.shipLimit', params: { ship, limit } }
}

/** Ships of this type the empire may still order this game (Infinity: no limit). */
export function shipsLeft(empire: Empire, ship: ShipType): number {
  const limit = SHIP_LIMITS[ship]
  return limit === undefined ? Infinity : Math.max(0, limit - (empire.superweaponsBuilt[ship] ?? 0))
}

/** Counts an ordered (`+1`) or cancelled (`-1`) limited ship against the empire's allowance. */
export function countLimitedShip(state: GameState, empireId: EmpireId, ship: ShipType, change: 1 | -1): GameState {
  if (SHIP_LIMITS[ship] === undefined) return state
  const empire = state.empires[empireId]
  const superweaponsBuilt = { ...empire.superweaponsBuilt, [ship]: Math.max(0, (empire.superweaponsBuilt[ship] ?? 0) + change) }
  return { ...state, empires: { ...state.empires, [empireId]: { ...empire, superweaponsBuilt } } }
}

/** The fleet without one ship of this type (or removed, if that was its last ship). */
function withoutOneShip(state: GameState, fleet: Fleet, type: ShipType): GameState {
  const index = fleet.ships.findIndex((s) => s.type === type)
  const ships = fleet.ships.filter((_, i) => i !== index)
  return ships.length > 0 ? withFleet(state, { ...fleet, ships }) : withoutFleet(state, fleet.id)
}

/** A Planet Cracker shatters the planet: any colony and its buildings are gone, the planet is an asteroid field. */
export function firePlanetLaser(state: GameState, fleetId: Fleet['id'], planetId: PlanetId): GameState {
  const fleet = state.fleets[fleetId]
  const planet = state.planets[planetId]
  const victim = planet.colony?.owner ?? null
  let s = withoutOneShip(state, fleet, 'planetCracker')
  s = withPlanet(s, { ...planet, colony: null, surface: [], ruin: 'shattered' })
  s = logEvent(s, fleet.owner, { key: 'log.planetShattered', params: { planet: planetId } }, planet.systemId)
  if (victim && victim !== fleet.owner) s = logEvent(s, victim, { key: 'log.colonyShattered', params: { planet: planetId } }, planet.systemId)
  return s
}

/** An atomic bomb wipes out the colony and its buildings, and leaves the planet uninhabitable. */
export function dropAtomicBomb(state: GameState, empireId: EmpireId, planetId: PlanetId): GameState {
  const planet = state.planets[planetId]
  const victim = planet.colony!.owner
  const empire = state.empires[empireId]
  let s: GameState = { ...state, empires: { ...state.empires, [empireId]: { ...empire, atomicBombs: empire.atomicBombs - 1 } } }
  s = withPlanet(s, { ...planet, colony: null, surface: planet.surface.map((t) => ({ ...t, building: null, builtAt: 0 })), ruin: 'irradiated' })
  s = logEvent(s, empireId, { key: 'log.atomicBombDropped', params: { planet: planetId } }, planet.systemId)
  return logEvent(s, victim, { key: 'log.colonyBombed', params: { planet: planetId } }, planet.systemId)
}
