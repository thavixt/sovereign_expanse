import { describe, expect, it } from 'vitest'
import { applyCommand, validateCommand } from '../../game/commands'
import { SHIPS } from '../../game/data/ships'
import { TICKS_PER_DAY } from '../../game/data/time'
import { edit, newGame, stepMany } from '../../game/__tests__/helpers'
import { stepMany as realStepMany } from '../../game/step'
import type { EmpireId, FleetId, GameState, ShipId, ShipType, SystemId } from '../../game/types'
import { autoResolve, battleResult, createBattle, orderAttack, orderMove, updateBattle } from '../engine'

/** The player's and a rival's ships stopped together in an empty system (test setup). */
function clash(mine: ShipType[], theirs: ShipType[]): { s: GameState; at: SystemId; rival: EmpireId } {
  const base = newGame()
  const rival = base.empireOrder[1]
  const at = (Object.keys(base.systems) as SystemId[]).find(
    (id) => base.systems[id].planetIds.every((p) => !base.planets[p].colony) && !Object.values(base.fleets).some((f) => f.systemId === id),
  )!
  const s = edit(base, (d) => {
    d.fleets = {}
    const add = (id: string, owner: EmpireId, types: ShipType[]) => {
      d.fleets[id as FleetId] = {
        id: id as FleetId,
        owner,
        ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
        systemId: at,
        path: [],
        progress: 0,
      }
    }
    add('mine', d.playerId, mine)
    add('theirs', rival, theirs)
  })
  return { s, at, rival }
}

describe('2D battles in the simulation', () => {
  it('wait for the player instead of being simulated, and stop time until resolved', () => {
    const { s, at } = clash(['frigate', 'frigate'], ['frigate'])
    const waiting = realStepMany(s, TICKS_PER_DAY, () => false, s.playerId)
    expect(waiting.pendingBattles).toEqual([at])
    expect(waiting.fleets['theirs' as FleetId].ships[0].hull).toBe(SHIPS.frigate.hull) // nobody was shot
    expect(waiting.log.some((e) => e.empireId === s.playerId && e.message.key === 'log.battleStarted')).toBe(true)
    // Frozen: no time passes while the battle waits.
    expect(realStepMany(waiting, 50, () => false, s.playerId)).toBe(waiting)
  })

  it('hold every fleet in the system until resolved (no slipping away, AI or player)', () => {
    const { s, at, rival } = clash(['frigate'], ['frigate'])
    const waiting = realStepMany(s, TICKS_PER_DAY, () => false, s.playerId)
    const away = waiting.systems[at].neighbours[0]
    expect(validateCommand(waiting, { type: 'moveFleet', empireId: rival, fleetId: 'theirs' as FleetId, to: away })?.key).toBe('error.fleetInBattle')
    expect(validateCommand(waiting, { type: 'moveFleet', empireId: s.playerId, fleetId: 'mine' as FleetId, to: away })?.key).toBe('error.fleetInBattle')
    // With the rivals' AI running too, the battle still has both sides when the player gets to it.
    const withAi = realStepMany(s, TICKS_PER_DAY * 5, undefined, s.playerId)
    expect(withAi.pendingBattles).toEqual([at])
    expect(withAi.fleets['theirs' as FleetId].path).toEqual([])
  })

  it('are simulated as before when nobody fights in 2D', () => {
    const { s } = clash(['frigate', 'frigate'], ['frigate'])
    const after = stepMany(s, TICKS_PER_DAY)
    expect(after.pendingBattles).toEqual([])
    expect(after.battleReports.length + Object.keys(after.battles).length).toBeGreaterThan(0)
  })

  it('apply the 2D result: losses, damage, a battle report, and time moves on', () => {
    const { s, at, rival } = clash(['frigate', 'frigate'], ['frigate', 'scout'])
    const waiting = realStepMany(s, TICKS_PER_DAY, () => false, s.playerId)
    const hulls = { 'mine-0': 12, 'theirs-0': 0, 'theirs-1': -5 } as Record<ShipId, number>
    const cmd = { type: 'resolveBattle', empireId: s.playerId, systemId: at, hulls } as const
    expect(validateCommand(waiting, cmd)).toBeNull()
    const after = applyCommand(waiting, cmd)
    expect(after.pendingBattles).toEqual([])
    expect(after.fleets['mine' as FleetId].ships.map((sh) => sh.hull)).toEqual([12, SHIPS.frigate.hull])
    expect(after.fleets['theirs' as FleetId]).toBeUndefined()
    expect(after.empires[rival].shipsLost).toBe(2)
    const report = after.battleReports.at(-1)!
    expect(report.outcomes).toEqual(['victory', 'defeat'])
    expect(report.sides.find((x) => x.empireId === rival)!.lost).toEqual({ frigate: 1, scout: 1 })
    expect(realStepMany(after, 5, () => false, s.playerId).tick).toBe(after.tick + 5)
  })

  it('reject results that heal ships, name ships elsewhere, or come with no battle waiting', () => {
    const { s, at } = clash(['frigate'], ['frigate'])
    const waiting = realStepMany(s, TICKS_PER_DAY, () => false, s.playerId)
    const result = (hulls: Record<string, number>) => ({ type: 'resolveBattle', empireId: s.playerId, systemId: at, hulls: hulls as Record<ShipId, number> }) as const
    expect(validateCommand(waiting, result({ 'mine-0': 99 }))?.key).toBe('error.invalidBattleResult')
    expect(validateCommand(waiting, result({ nowhere: 0 }))?.key).toBe('error.invalidBattleResult')
    expect(validateCommand(s, result({ 'mine-0': 0 }))?.key).toBe('error.noPendingBattle')
  })
})

describe('the 2D battle engine', () => {
  it('sets up both sides facing each other, with the ships’ real hull', () => {
    const { s, at } = clash(['frigate', 'scout'], ['cruiser'])
    const battle = createBattle(s, at)
    const mine = battle.units.filter((u) => u.owner === s.playerId)
    const theirs = battle.units.filter((u) => u.owner !== s.playerId)
    expect(mine).toHaveLength(2)
    expect(theirs).toHaveLength(1)
    expect(Math.max(...mine.map((u) => u.x))).toBeLessThan(Math.min(...theirs.map((u) => u.x)))
    expect(theirs[0].hull).toBe(SHIPS.cruiser.hull)
    expect(mine.find((u) => u.type === 'scout')!.damage).toBe(0)
  })

  it('fights to a finish, and the stronger side wins', () => {
    const { s, at } = clash(['frigate', 'frigate', 'frigate'], ['frigate'])
    const battle = createBattle(s, at)
    autoResolve(battle)
    expect(battle.ended).toBe('victory')
    const result = battleResult(battle)
    expect(result['theirs-0' as ShipId]).toBe(0)
    expect(Object.keys(result).sort()).toEqual(['mine-0', 'mine-1', 'mine-2', 'theirs-0'])
  })

  it('is a draw when nobody can shoot', () => {
    const { s, at } = clash(['scout'], ['colonyShip'])
    const battle = createBattle(s, at)
    updateBattle(battle, 0.1)
    expect(battle.ended).toBe('draw')
  })

  it('follows the player’s orders: move, then hold; focus fire on a target', () => {
    const { s, at } = clash(['frigate', 'frigate'], ['frigate', 'frigate'])
    const battle = createBattle(s, at)
    const [a, b] = battle.units.filter((u) => u.owner === s.playerId)
    orderMove(battle, [a.id], a.x, a.y - 50)
    for (let i = 0; i < 20; i++) updateBattle(battle, 0.1)
    expect(a.order?.kind).toBe('hold')
    const target = battle.units.find((u) => u.owner !== s.playerId)!
    orderAttack(battle, [b.id], target.id)
    expect(b.order).toEqual({ kind: 'attack', target: target.id })
    // Orders for enemy ships are ignored.
    orderMove(battle, [target.id], 0, 0)
    expect(target.order).toBeNull()
  })
})
