// Orbital Lances (a megaproject): the warships of whoever holds them can bombard a besieged
// enemy colony from orbit, killing its people day by day until it surrenders, with no troops
// landed. Colonies of whoever holds the Aegis can't be bombarded.
import { LANCES } from '../data/megaprojects'
import { atWar, noteCapture } from '../diplomacy/relations'
import { modifiersOf, shipAttack } from '../economy/modifiers'
import { fleetAttack, hostileArmedFleetAt, isBesieged, isDocked, logEvent, noteLostColony, rememberOrders, withFleet, withPlanet } from '../state'
import type { Colony, EmpireId, Fleet, GameMessage, GameState, Planet, PlanetId } from '../types'

const err = (key: string): GameMessage => ({ key: `error.${key}` })

/** Why this fleet can't bombard the planet now, or null if it can. */
export function bombardBlocker(state: GameState, fleet: Fleet, planet: Planet): GameMessage | null {
  if (!modifiersOf(state.empires[fleet.owner]).lances) return err('noLances')
  if (!isDocked(fleet) || fleet.systemId !== planet.systemId) return err('notInSystem')
  if (fleetAttack(fleet) <= 0) return err('noWarships')
  if (!planet.colony || planet.colony.owner === fleet.owner) return err('notEnemyColony')
  if (!atWar(state, fleet.owner, planet.colony.owner)) return err('notAtWar')
  if (modifiersOf(state.empires[planet.colony.owner]).lanceProof) return err('aegisProtected')
  if (!isBesieged(state, planet)) return err('notBesieged')
  return null
}

/** The fleets bombarding a planet now. */
export const bombardersOf = (state: GameState, planet: Planet): Fleet[] =>
  Object.values(state.fleets).filter((f) => f.bombarding === planet.id && bombardBlocker(state, f, planet) === null)

/** Those of them firing today: not while an armed enemy of theirs is in the system (help has come). */
export const firingOn = (state: GameState, planet: Planet): Fleet[] =>
  bombardersOf(state, planet).filter((f) => !hostileArmedFleetAt(state, f.systemId, f.owner))

/** Population a colony loses a day to these fleets. */
export function bombardLoss(state: GameState, fleets: readonly Fleet[]): number {
  const attack = fleets.reduce((sum, f) => sum + f.ships.reduce((n, ship) => n + shipAttack(ship.type, state.empires[f.owner]), 0), 0)
  return Math.min(LANCES.maxPerDay, attack * LANCES.perAttack)
}

/** Days until a colony surrenders to these fleets (null: none bombard it). */
export function daysToSurrender(state: GameState, planet: Planet, fleets: readonly Fleet[]): number | null {
  const loss = bombardLoss(state, fleets)
  if (loss <= 0 || !planet.colony) return null
  return Math.max(1, Math.floor((planet.colony.population - LANCES.surrenderBelow) / loss + 1e-9) + 1)
}

/** Orders a fleet to bombard a planet (already validated), or to stop (null). The colony's owner hears when it begins. */
export function orderBombard(state: GameState, fleet: Fleet, planetId: PlanetId | null): GameState {
  const s = withFleet(state, { ...fleet, bombarding: planetId, ...(planetId ? { patrol: null } : {}) })
  if (!planetId) return s
  const planet = state.planets[planetId]
  if (bombardersOf(state, planet).length > 0) return s
  return logEvent(s, planet.colony!.owner, { key: 'log.colonyBombarded', params: { planet: planetId, empire: fleet.owner } }, planet.systemId)
}

/** The colony becomes `taker`'s, with this population: its buildings stay, its queues and orders don't (they are kept for its old owner). */
export function captureColony(state: GameState, planet: Planet, taker: EmpireId, population: number): GameState {
  const colony: Colony = {
    owner: taker,
    population,
    construction: [],
    shipQueue: [],
    repeatShip: null,
    rallyPoint: null,
    defense: 0,
    unrest: 0,
    agitatedUntil: null,
  }
  return noteCapture(withPlanet(noteLostColony(rememberOrders(state, planet), planet, taker), { ...planet, colony }), taker, planet.colony!.owner)
}

/**
 * Daily: bombarded colonies lose population; one left with too little surrenders to whoever
 * hits it hardest. Bombardment waits while an armed enemy of the bombarder is in the system
 * (help has come), and ends for good when it is no longer possible.
 */
export function dailyBombardment(state: GameState): GameState {
  let s = state
  const bombed = new Set<PlanetId>()
  for (const fleet of Object.values(state.fleets)) {
    if (!fleet.bombarding) continue
    if (bombardBlocker(s, fleet, s.planets[fleet.bombarding])) s = withFleet(s, { ...fleet, bombarding: null })
    else bombed.add(fleet.bombarding)
  }
  for (const planetId of bombed) {
    const planet = s.planets[planetId]
    const firing = firingOn(s, planet)
    const loss = bombardLoss(s, firing)
    if (loss <= 0) continue
    const population = planet.colony!.population - loss
    if (population >= LANCES.surrenderBelow) {
      s = withPlanet(s, { ...planet, colony: { ...planet.colony!, population } })
      continue
    }
    const loser = planet.colony!.owner
    const taker = firing.reduce((best, f) => (bombardLoss(s, [f]) > bombardLoss(s, [best]) ? f : best)).owner
    s = captureColony(s, planet, taker, LANCES.surrenderBelow)
    for (const f of firing) s = withFleet(s, { ...s.fleets[f.id], bombarding: null })
    s = logEvent(s, taker, { key: 'log.colonySurrendered', params: { planet: planetId, empire: loser } }, planet.systemId)
    s = logEvent(s, loser, { key: 'log.colonyLost', params: { planet: planetId } }, planet.systemId)
  }
  return s
}
