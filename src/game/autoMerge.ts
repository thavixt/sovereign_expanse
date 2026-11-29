// "Merge fleets that meet" (an option): when one of an empire's fleets arrives at a system
// where another of its fleets is stopped, they join. Only arrivals count, so a fleet split
// on purpose at a system stays split. Produces ordinary merge commands.
import type { Command, EmpireId, FleetId, GameState } from './types'

/** Merge orders for the empire's fleets that arrived somewhere between `before` and `after`. */
export function arrivalMerges(before: GameState, after: GameState, empireId: EmpireId): Command[] {
  const commands: Command[] = []
  const mergedAway = new Set<FleetId>()
  const own = Object.values(after.fleets)
    .filter((f) => f.owner === empireId)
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
