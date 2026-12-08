import { describe, expect, it } from 'vitest'
import { restoreOrders } from '../economy/colonyOrders'
import { SHIPS } from '../data/ships'
import { deserializeGame, serializeGame } from '../save'
import type { GameState, PlanetId } from '../types'
import { secede } from '../events/unrest'
import { edit, homeworld, newGame, run } from './helpers'

/** The player's homeworld with two ships queued, continuous Frigates and a rally point, then lost to a rival. */
function lost(): { s: GameState; home: PlanetId; rally: PlanetId } {
  let s = edit(newGame(), (d) => void (d.empires[d.playerId].credits = 1000))
  const home = homeworld(s).id
  const rally = s.systems[s.systems[homeworld(s).systemId].neighbours[0]].planetIds[0]
  s = edit(s, (d) => void (d.empires[d.playerId].knowledge[d.planets[rally].systemId] = 'explored'))
  s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: home, ship: 'scout' })
  s = run(s, { type: 'buildShip', empireId: s.playerId, planetId: home, ship: 'frigate' })
  s = run(s, { type: 'setRepeatShip', empireId: s.playerId, planetId: home, ship: 'frigate' })
  s = run(s, { type: 'setRallyPoint', empireId: s.playerId, planetId: home, target: rally })
  s = secede(s, s.planets[home], s.empireOrder[1])
  return { s, home, rally }
}

describe('retaken colonies', () => {
  it('remember the shipyard orders of the empire that lost them', () => {
    const { s, home, rally } = lost()
    expect(s.rememberedOrders[home]).toEqual({ [s.playerId]: { shipQueue: ['scout', 'frigate'], repeatShip: 'frigate', rallyPoint: rally } })
    expect(s.planets[home].colony).toMatchObject({ shipQueue: [], repeatShip: null, rallyPoint: null })
    // The new owner gets nothing of it.
    expect(restoreOrders(s)).toBe(s)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
  })

  it('get them back, paid again, when their old owner retakes them', () => {
    const { s, home, rally } = lost()
    const back = secede(s, s.planets[home], s.playerId)
    const credits = back.empires[s.playerId].credits
    const after = restoreOrders(back)
    expect(after.planets[home].colony).toMatchObject({ repeatShip: 'frigate', rallyPoint: rally })
    expect(after.planets[home].colony!.shipQueue.map((o) => o.ship)).toEqual(['scout', 'frigate'])
    expect(after.empires[s.playerId].credits).toBe(credits - SHIPS.scout.credits - SHIPS.frigate.credits)
    expect(after.rememberedOrders).toEqual({})
    expect(after.log.at(-1)!.message).toEqual({ key: 'log.ordersRestored', params: { planet: home, ships: 2, of: 2 } })
  })

  it('queue only what the empire can pay for', () => {
    const { s, home } = lost()
    const poor = edit(secede(s, s.planets[home], s.playerId), (d) => void (d.empires[d.playerId].credits = SHIPS.scout.credits))
    const after = restoreOrders(poor)
    expect(after.planets[home].colony!.shipQueue.map((o) => o.ship)).toEqual(['scout'])
    expect(after.log.at(-1)!.message.params).toMatchObject({ ships: 1, of: 2 })
  })

  it('keep nothing for a colony without orders', () => {
    const s = newGame()
    expect(secede(s, homeworld(s), s.empireOrder[1]).rememberedOrders).toEqual({})
  })
})
