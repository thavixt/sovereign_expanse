// "Invade when troops suffice" (an option): an empire's fleet stopped at a besieged enemy
// colony lands its troops on its own once they outnumber the defenders, as if the invade
// button were clicked. Produces ordinary invade commands.
import { defendingTroops, invasionTroops } from '../combat/combat'
import { validateCommand } from '../commands'
import type { Command, EmpireId, FleetId, GameState, PlanetId } from '../types'

/**
 * Invade orders for the empire's stopped fleets whose troops outnumber the defenders of a
 * besieged enemy colony in their system. Each fleet invades once, each planet is invaded by
 * one fleet (the first in creation order with enough troops). `tactical`: fought in 2D.
 */
export function autoInvasions(state: GameState, empireId: EmpireId, tactical: boolean): Command[] {
  const commands: Command[] = []
  const used = new Set<FleetId>()
  const taken = new Set<PlanetId>()
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner !== empireId || fleet.path.length > 0) continue
    const troops = invasionTroops(fleet)
    if (troops === 0) continue
    for (const planetId of state.systems[fleet.systemId].planetIds) {
      if (used.has(fleet.id) || taken.has(planetId)) continue
      if (troops <= defendingTroops(state.planets[planetId])) continue
      const command: Command = { type: 'invade', empireId, fleetId: fleet.id, planetId, tactical }
      if (validateCommand(state, command)) continue
      commands.push(command)
      used.add(fleet.id)
      taken.add(planetId)
    }
  }
  return commands
}
