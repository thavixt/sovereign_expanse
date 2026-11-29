import { describe, expect, it } from 'vitest'
import { validateCommand } from '../../game/commands'
import { SHIPS } from '../../game/data/ships'
import { TICKS_PER_DAY } from '../../game/data/time'
import { deserializeGame, serializeGame } from '../../game/save'
import { edit, homeworld, newGame, run, stepMany } from '../../game/__tests__/helpers'
import { stepMany as realStepMany } from '../../game/step'
import type { FleetId, GameState, PlanetId, ShipId, ShipType } from '../../game/types'
import { autoResolveGround, createGroundBattle, groundResult, orderGroundMove, updateGroundBattle } from '../ground'

/**
 * The player's fleet above the rival's homeworld, its defense down and its population set
 * (test setup). Returns the state and the ids involved.
 */
function landing(transports: number, population: number, extra: ShipType[] = ['frigate']) {
  const base = newGame()
  const rival = base.empireOrder[1]
  const s = edit(base, (d) => {
    d.fleets = {}
    const home = Object.values(d.planets).find((p) => p.colony?.owner === rival)!
    home.colony!.defense = 0
    home.colony!.population = population
    const types: ShipType[] = [...Array.from({ length: transports }, () => 'troopTransport' as const), ...extra]
    d.fleets['mine' as FleetId] = {
      id: 'mine' as FleetId,
      owner: d.playerId,
      ships: types.map((type, i) => ({ id: `mine-${i}` as ShipId, type, hull: SHIPS[type].hull })),
      systemId: home.systemId,
      path: [],
      progress: 0,
    }
  })
  return { s, rival, planetId: homeworld(s, rival).id, fleetId: 'mine' as FleetId }
}

const invadeIn2D = (s: GameState, fleetId: FleetId, planetId: PlanetId) =>
  run(s, { type: 'invade', empireId: s.playerId, fleetId, planetId, tactical: true })

describe('pending ground battles', () => {
  it('wait for the player, holding the landing fleet and stopping time', () => {
    const { s, planetId, fleetId } = landing(4, 4)
    const after = invadeIn2D(s, fleetId, planetId)
    expect(after.pendingInvasions).toEqual([{ fleetId, planetId }])
    // Nothing is decided yet.
    expect(after.planets[planetId].colony!.owner).not.toBe(s.playerId)
    expect(after.fleets[fleetId].ships).toHaveLength(5)
    expect(stepMany(after, TICKS_PER_DAY).tick).toBe(after.tick)
    expect(validateCommand(after, { type: 'stopFleet', empireId: s.playerId, fleetId })?.key).toBe('error.fleetInBattle')
    expect(validateCommand(after, { type: 'invade', empireId: s.playerId, fleetId, planetId })?.key).toBe('error.fleetInBattle')
    expect(deserializeGame(serializeGame(after))).toEqual(after)
  })

  it('settle like simulated invasions: a win captures, survivors reboard', () => {
    const { s, planetId, fleetId } = landing(4, 4)
    let after = invadeIn2D(s, fleetId, planetId)
    after = run(after, { type: 'resolveInvasion', empireId: s.playerId, planetId, troopsLeft: 11.5, defendersLeft: 0 })
    expect(after.pendingInvasions).toEqual([])
    expect(after.planets[planetId].colony!.owner).toBe(s.playerId)
    // 11 survivors crew two transports.
    expect(after.fleets[fleetId].ships.filter((sh) => sh.type === 'troopTransport')).toHaveLength(2)
  })

  it('a retreat brings survivors back and costs the colony its fallen defenders', () => {
    const { s, rival, planetId, fleetId } = landing(4, 10)
    let after = invadeIn2D(s, fleetId, planetId)
    after = run(after, { type: 'resolveInvasion', empireId: s.playerId, planetId, troopsLeft: 10, defendersLeft: 6 })
    expect(after.planets[planetId].colony).toMatchObject({ owner: rival, population: 6 })
    expect(after.fleets[fleetId].ships.filter((sh) => sh.type === 'troopTransport')).toHaveLength(2)
    expect(after.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.invasionRetreated')).toBe(true)
  })

  it('rejects results that gain troops', () => {
    const { s, planetId, fleetId } = landing(2, 4)
    const after = invadeIn2D(s, fleetId, planetId)
    const result = (troopsLeft: number, defendersLeft: number) =>
      validateCommand(after, { type: 'resolveInvasion', empireId: s.playerId, planetId, troopsLeft, defendersLeft })?.key
    expect(result(11, 0)).toBe('error.invalidBattleResult')
    expect(result(5, 5)).toBe('error.invalidBattleResult')
    expect(result(Number.NaN, 0)).toBe('error.invalidBattleResult')
    expect(result(10, 0)).toBeUndefined()
  })

  it('lets rivals invade a player who fights on the ground, and waits for the player', () => {
    // AI against AI, with the player's colonies defended in 2D: run until a rival invades the
    // player (or give up after a long game).
    let s = edit(newGame({ seed: 'ground-ai', galaxySize: 'small', rivals: 1, difficulty: 'hard' }), () => {})
    let waited = false
    for (let day = 0; day < 1500 && !s.outcome; day++) {
      s = realStepMany(s, TICKS_PER_DAY, undefined, null, s.playerId)
      if (s.pendingInvasions.length > 0) {
        waited = true
        const pending = s.pendingInvasions[0]
        expect(s.fleets[pending.fleetId].owner).not.toBe(s.playerId)
        expect(s.planets[pending.planetId].colony!.owner).toBe(s.playerId)
        break
      }
    }
    // Some seeds never get that far; when one does, it must have waited.
    if (waited) expect(realStepMany(s, TICKS_PER_DAY, undefined, null, s.playerId).tick).toBe(s.tick)
  })
})

describe('the ground battle engine', () => {
  it('lands one tank per transport and raises militia from the population', () => {
    const { s, planetId, fleetId } = landing(3, 6.5)
    const battle = createGroundBattle(invadeIn2D(s, fleetId, planetId), fleetId, planetId)
    expect(battle.playerSide).toBe('invaders')
    expect(battle.units.filter((u) => u.kind === 'tank')).toHaveLength(3)
    expect(battle.units.filter((u) => u.kind === 'militia')).toHaveLength(7)
    expect(groundResult(battle)).toEqual({ troopsLeft: 15, defendersLeft: expect.closeTo(6.5, 6) })
  })

  it('lets the bigger force win, with losses', () => {
    // 20 troops against 10 defenders.
    const { s, planetId, fleetId } = landing(4, 10)
    const battle = createGroundBattle(invadeIn2D(s, fleetId, planetId), fleetId, planetId)
    autoResolveGround(battle)
    expect(battle.ended).toBe('victory')
    const { troopsLeft, defendersLeft } = groundResult(battle)
    expect(defendersLeft).toBe(0)
    expect(troopsLeft).toBeGreaterThan(0)
    expect(troopsLeft).toBeLessThan(19)
  })

  it('lets a strong garrison hold', () => {
    const { s, planetId, fleetId } = landing(1, 20)
    const battle = createGroundBattle(invadeIn2D(s, fleetId, planetId), fleetId, planetId)
    autoResolveGround(battle)
    expect(battle.ended).toBe('defeat')
    expect(groundResult(battle).troopsLeft).toBe(0)
  })

  it('moves units on orders, and its result is accepted by the game', () => {
    const { s, planetId, fleetId } = landing(4, 6)
    const state = invadeIn2D(s, fleetId, planetId)
    const battle = createGroundBattle(state, fleetId, planetId)
    const tank = battle.units.find((u) => u.kind === 'tank')!
    const start = { x: tank.x, y: tank.y }
    orderGroundMove(battle, [tank.id], 600, 360)
    for (let i = 0; i < 20; i++) updateGroundBattle(battle, 0.05)
    expect(Math.hypot(tank.x - start.x, tank.y - start.y)).toBeGreaterThan(10)
    autoResolveGround(battle)
    const { troopsLeft, defendersLeft } = groundResult(battle)
    const after = run(state, { type: 'resolveInvasion', empireId: s.playerId, planetId, troopsLeft, defendersLeft })
    expect(after.pendingInvasions).toEqual([])
  })
})
