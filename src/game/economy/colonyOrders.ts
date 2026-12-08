// A colony taken back gets its old shipyard orders again. When an empire loses a colony
// (captured or seceded), its ship queue, continuous production and rally point are kept for
// it (`rememberOrders` in state.ts). At the next daily update after it retakes the colony,
// they are given again as ordinary orders: ships are paid for as usual, as many as the
// empire can afford (stopping at the first refusal), and anything no longer allowed is
// skipped. Every empire is treated alike.
import { applyCommand, validateCommand } from '../commands'
import { logEvent } from '../state'
import type { Command, EmpireId, GameState, PlanetId, RememberedOrders } from '../types'

export function restoreOrders(state: GameState): GameState {
  let s = state
  for (const [planetId, byEmpire] of Object.entries(state.rememberedOrders) as [PlanetId, Partial<Record<EmpireId, RememberedOrders>>][]) {
    const owner = s.planets[planetId].colony?.owner
    const orders = owner && byEmpire[owner]
    if (!owner || !orders) continue
    // Used up, whatever comes of it.
    const kept = { ...byEmpire }
    delete kept[owner]
    const rememberedOrders = { ...s.rememberedOrders }
    if (Object.keys(kept).length > 0) rememberedOrders[planetId] = kept
    else delete rememberedOrders[planetId]
    s = { ...s, rememberedOrders }

    const give = (cmd: Command) => {
      if (validateCommand(s, cmd)) return false
      s = applyCommand(s, cmd)
      return true
    }
    const rally = orders.rallyPoint !== null && give({ type: 'setRallyPoint', empireId: owner, planetId, target: orders.rallyPoint })
    let ships = 0
    for (const ship of orders.shipQueue) {
      if (!give({ type: 'buildShip', empireId: owner, planetId, ship })) break
      ships++
    }
    const repeat = orders.repeatShip !== null && give({ type: 'setRepeatShip', empireId: owner, planetId, ship: orders.repeatShip })
    if (rally || ships > 0 || repeat) {
      s = logEvent(s, owner, { key: 'log.ordersRestored', params: { planet: planetId, ships, of: orders.shipQueue.length } }, s.planets[planetId].systemId)
    }
  }
  return s
}
