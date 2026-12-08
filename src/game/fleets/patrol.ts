// Patrols: a standing order to sail back and forth between two systems. A patrolling fleet
// that has stopped sets off again for the end it is heading to (turning back at each end),
// unless it is held where it is: a battle there, or an armed enemy fleet in the system
// (so it stays to fight, and can't slip away from an interception).
import { routeTo } from './movement'
import { hostileArmedFleetAt, isDocked, withFleet } from '../state'
import type { Fleet, GameState, Patrol, SystemId } from '../types'

/** The patrol and route for a fleet starting a patrol between two systems: first to the first, or to the second if it is already there. */
export function startPatrol(state: GameState, fleet: Fleet, systems: [SystemId, SystemId]): Fleet | null {
  const heading = isDocked(fleet) && fleet.systemId === systems[0] ? 1 : 0
  const route = routeTo(state, fleet, systems[heading])
  return route && { ...fleet, ...route, patrol: { systems, heading } }
}

/** A stopped patrolling fleet can't set off while a battle is fought in its system or an armed enemy is there. */
const held = (state: GameState, fleet: Fleet): boolean => Boolean(state.battles[fleet.systemId]) || hostileArmedFleetAt(state, fleet.systemId, fleet.owner)

/** The next leg of a stopped patrolling fleet: on to the end it heads for, or back to the other once there. */
function nextLeg(state: GameState, fleet: Fleet, patrol: Patrol): Fleet {
  let heading = patrol.heading
  if (fleet.systemId === patrol.systems[heading]) heading = heading === 0 ? 1 : 0
  const route = routeTo(state, fleet, patrol.systems[heading])
  // No route (the lane map never changes, so this shouldn't happen): the patrol ends.
  if (!route) return { ...fleet, patrol: null }
  return { ...fleet, ...route, patrol: { ...patrol, heading } }
}

/** Every tick, before movement: stopped patrolling fleets set off on their next leg. */
export function patrolFleets(state: GameState): GameState {
  let s = state
  for (const fleet of Object.values(state.fleets)) {
    if (!fleet.patrol || !isDocked(fleet) || held(state, fleet)) continue
    s = withFleet(s, nextLeg(state, fleet, fleet.patrol))
  }
  return s
}
