import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKS_PER_DAY } from '../game/data/time'
import { SHIPS } from '../game/data/ships'
import { newRandomEvent, shouldAutoPause, useGameStore } from '../store/gameStore'
import { logEvent } from '../game/state'
import type { EmpireId } from '../game/types'
import { DEFAULT_SETTINGS } from '../settings'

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

describe('auto-pause', () => {
  it('pauses only for the events turned on in the options', () => {
    useGameStore.getState().newGame(options)
    const before = useGameStore.getState().game!
    const after = logEvent(before, before.playerId, { key: 'log.techResearched', params: { tech: 'efficientMining' } })
    expect(shouldAutoPause(before, after, DEFAULT_SETTINGS.autoPause)).toBe(true)
    expect(shouldAutoPause(before, after, { ...DEFAULT_SETTINGS.autoPause, techResearched: false })).toBe(false)
    // Rivals' events never pause the game.
    const rival = Object.keys(before.empires).find((id) => id !== before.playerId) as EmpireId
    const theirs = logEvent(before, rival, { key: 'log.techResearched', params: { tech: 'efficientMining' } })
    expect(shouldAutoPause(before, theirs, DEFAULT_SETTINGS.autoPause)).toBe(false)
  })
})

describe('random events', () => {
  it('pause the game and are shown, if the option is on', () => {
    useGameStore.getState().newGame(options)
    const before = useGameStore.getState().game!
    const after = logEvent(before, before.playerId, { key: 'log.event.tradeWindfall', params: { amount: 50 } })
    expect(shouldAutoPause(before, after, DEFAULT_SETTINGS.autoPause)).toBe(true)
    expect(shouldAutoPause(before, after, { ...DEFAULT_SETTINGS.autoPause, randomEvent: false })).toBe(false)
    expect(newRandomEvent(before, after)).toBe(after.log.at(-1)!.id)
    // Not other entries, nor rivals' events.
    expect(newRandomEvent(before, logEvent(before, before.playerId, { key: 'log.techResearched', params: { tech: 'efficientMining' } }))).toBeNull()
    const rival = Object.keys(before.empires).find((id) => id !== before.playerId) as EmpireId
    expect(newRandomEvent(before, logEvent(before, rival, { key: 'log.event.tradeWindfall', params: { amount: 50 } }))).toBeNull()
  })

  it('close their dialog, resuming time only when asked', () => {
    useGameStore.getState().newGame(options)
    useGameStore.setState({ speed: 0, resumeSpeed: 2, randomEventId: 7 })
    useGameStore.getState().closeRandomEvent(false)
    expect(useGameStore.getState()).toMatchObject({ randomEventId: null, speed: 0 })
    useGameStore.setState({ randomEventId: 7 })
    useGameStore.getState().closeRandomEvent(true)
    expect(useGameStore.getState()).toMatchObject({ randomEventId: null, speed: 2 })
  })
})

describe('selection', () => {
  it('keeps the player’s fleet selected when a system is tapped on a touch screen', () => {
    useGameStore.getState().newGame(options)
    const game = useGameStore.getState().game!
    const fleet = Object.values(game.fleets).find((f) => f.owner === game.playerId)!
    const other = game.systems[fleet.systemId].neighbours[0]
    useGameStore.getState().selectFleet(fleet.id)
    useGameStore.getState().selectSystem(other, true)
    expect(useGameStore.getState()).toMatchObject({ selectedSystemId: other, selectedFleetId: fleet.id })
    // A click (mouse) selects the system alone.
    useGameStore.getState().selectSystem(other)
    expect(useGameStore.getState().selectedFleetId).toBeNull()
    // Rivals' fleets are never kept.
    const rivalFleet = Object.values(game.fleets).find((f) => f.owner !== game.playerId)!
    useGameStore.getState().selectFleet(rivalFleet.id)
    useGameStore.getState().selectSystem(other, true)
    expect(useGameStore.getState().selectedFleetId).toBeNull()
  })
})

describe('keyboard actions', () => {
  it('F sends the selected fleet to the hovered system, or else to the open system panel', () => {
    useGameStore.getState().newGame(options)
    const game = useGameStore.getState().game!
    const fleet = Object.values(game.fleets).find((f) => f.owner === game.playerId)!
    const [a, b] = game.systems[fleet.systemId].neighbours
    const destination = () => {
      const f = useGameStore.getState().game!.fleets[fleet.id]
      return f.path.at(-1) ?? f.systemId
    }
    useGameStore.setState({ selectedFleetId: fleet.id, selectedSystemId: a, hoveredSystemId: b ?? a })
    useGameStore.getState().sendSelectedFleet()
    expect(destination()).toBe(b ?? a)
    useGameStore.setState({ hoveredSystemId: null })
    useGameStore.getState().sendSelectedFleet()
    expect(destination()).toBe(a)
    // No fleet selected: nothing happens.
    useGameStore.setState({ selectedFleetId: null, hoveredSystemId: fleet.systemId })
    useGameStore.getState().sendSelectedFleet()
    expect(destination()).toBe(a)
  })

  it('P opens and closes the planet of the selected system, never an uncharted one', () => {
    useGameStore.getState().newGame(options)
    const game = useGameStore.getState().game!
    const home = Object.values(game.planets).find((p) => p.colony?.owner === game.playerId)!
    useGameStore.setState({ selectedSystemId: home.systemId, selectedPlanetId: null })
    useGameStore.getState().togglePlanet()
    expect(useGameStore.getState().selectedPlanetId).toBe(home.id)
    useGameStore.getState().togglePlanet()
    expect(useGameStore.getState().selectedPlanetId).toBeNull()

    const player = game.empires[game.playerId]
    const uncharted = Object.keys(game.systems).find((id) => !(id in player.knowledge))!
    useGameStore.setState({ selectedSystemId: uncharted as typeof home.systemId })
    useGameStore.getState().togglePlanet()
    expect(useGameStore.getState().selectedPlanetId).toBeNull()
  })
})
