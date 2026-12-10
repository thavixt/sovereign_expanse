// "Merge fleets that meet" (an option): when one of an empire's fleets arrives at a system
// where another of its fleets is stopped, they join. Only arrivals count, so a fleet split
// on purpose at a system stays split. Produces ordinary merge commands.
import type { Command, EmpireId, FleetId, GameState } from '../types'

/**
 * Merge orders for the empire's newly built ships (fleets that didn't exist in `before`):
 * each joins the last of the empire's fleets stopped in its system, in the order the
 * system panel lists them. With no such fleet, the new ship stays a fleet of its own.
 */
export function newShipMerges(before: GameState, after: GameState, empireId: EmpireId): Command[] {
  const commands: Command[] = []
  const mergedAway = new Set<FleetId>()
  // Object order: the order fleets were created, which is how the system panel lists them.
  const own = Object.values(after.fleets).filter((f) => f.owner === empireId && f.path.length === 0)
  for (const fleet of own) {
    if (before.fleets[fleet.id]) continue
    // A patrolling or defending fleet may be off again any day: new ships don't join it.
    const hosts = own.filter((f) => f.id !== fleet.id && !mergedAway.has(f.id) && f.systemId === fleet.systemId && !f.patrol && !f.guard)
    const host = hosts[hosts.length - 1]
    if (!host) continue
    commands.push({ type: 'mergeFleets', empireId, fleetId: host.id, otherFleetId: fleet.id })
    mergedAway.add(fleet.id)
  }
  return commands
}

/** Merge orders for the empire's fleets that arrived somewhere between `before` and `after`. */
export function arrivalMerges(before: GameState, after: GameState, empireId: EmpireId): Command[] {
  const commands: Command[] = []
  const mergedAway = new Set<FleetId>()
  // Patrolling and defending fleets keep to their orders: they neither merge into others nor take others in.
  const own = Object.values(after.fleets)
    .filter((f) => f.owner === empireId && !f.patrol && !f.guard)
    .sort((a, b) => a.id.localeCompare(b.id))
  for (const fleet of own) {
    const previous = before.fleets[fleet.id]
    const arrived = previous !== undefined && previous.path.length > 0 && fleet.path.length === 0
    if (!arrived || mergedAway.has(fleet.id)) continue
    const host = own.find(
      (f) => f.id !== fleet.id && !mergedAway.has(f.id) && f.path.length === 0 && f.systemId === fleet.systemId,
    )
    if (!host) continue
    commands.push({ type: 'mergeFleets', empireId, fleetId: host.id, otherFleetId: fleet.id })
    mergedAway.add(fleet.id)
  }
  return commands
}
