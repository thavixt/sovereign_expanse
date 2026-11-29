import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKS_PER_DAY } from '../game/data/time'
import { SHIPS } from '../game/data/ships'
import { useGameStore } from '../store/gameStore'

const options = { seed: 'log', galaxySize: 'small', rivals: 1, difficulty: 'normal', empireName: 'Readers', empireColor: 0x38bdf8 } as const

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

const playerEntries = () => {
  const game = useGameStore.getState().game!
  return game.log.filter((e) => e.empireId === game.playerId)
}
const unread = () => playerEntries().filter((e) => e.id > useGameStore.getState().logSeenId).length

describe('event log state', () => {
  it('counts events as unread until the log is opened or closed', () => {
    useGameStore.getState().newGame(options)
    useGameStore.setState({ eventLogOpen: false })
    expect(unread()).toBe(0)

    const game = useGameStore.getState().game!
    const home = Object.values(game.planets).find((p) => p.colony?.owner === game.playerId)!
    useGameStore.getState().issue({ type: 'buildShip', empireId: game.playerId, planetId: home.id, ship: 'scout' })
    useGameStore.getState().advance(SHIPS.scout.days * TICKS_PER_DAY)
    expect(unread()).toBe(1)

    useGameStore.getState().toggleEventLog() // open: everything seen
    expect(useGameStore.getState().eventLogOpen).toBe(true)
    expect(unread()).toBe(0)

    useGameStore.getState().issue({ type: 'buildShip', empireId: game.playerId, planetId: home.id, ship: 'scout' })
    useGameStore.getState().advance(SHIPS.scout.days * TICKS_PER_DAY)
    useGameStore.getState().toggleEventLog() // close: what arrived while open is seen too
    expect(useGameStore.getState().eventLogOpen).toBe(false)
    expect(unread()).toBe(0)
  })

  it('treats a continued game’s old events as seen', () => {
    useGameStore.getState().newGame(options)
    const game = useGameStore.getState().game!
    const home = Object.values(game.planets).find((p) => p.colony?.owner === game.playerId)!
    useGameStore.getState().issue({ type: 'buildShip', empireId: game.playerId, planetId: home.id, ship: 'scout' })
    useGameStore.getState().advance(SHIPS.scout.days * TICKS_PER_DAY)
    const saved = useGameStore.getState().game!
    useGameStore.getState().quitToMenu()
    useGameStore.getState().continueGame(saved)
    expect(playerEntries().length).toBeGreaterThan(0)
    expect(unread()).toBe(0)
  })
})
