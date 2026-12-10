import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKS_PER_DAY } from '../game/data/time'
import { newGame } from '../game/__tests__/helpers'
import { stepMany } from '../game/step'
import type { GameState } from '../game/types'
import { DEFAULT_EMPIRE_COLOR, DEFAULT_RIVALS_BY_SIZE, EMPIRE_COLORS, EMPIRE_NAME_MAX } from '../game/data/empires'
import {
  DEFAULT_START_OPTIONS,
  clearSavedGame,
  isAutosaveDue,
  loadSavedGame,
  loadSettings,
  loadStartOptions,
  saveGame,
  saveSettings,
  saveStartOptions,
  saveWhenLeaving,
  type StartOptions,
} from '../persistence'
import { DEFAULT_SETTINGS } from '../settings'
import { useGameStore } from '../store/gameStore'

const KEY = 'sovereign-expanse.savedGame'

/** A minimal in-memory Storage. */
function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const broken = {
  getItem: () => {
    throw new Error('SecurityError')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
  removeItem: () => {
    throw new Error('SecurityError')
  },
}

let storage: ReturnType<typeof memoryStorage>
beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
})
afterEach(() => vi.unstubAllGlobals())

describe('persistence', () => {
  it('saves, loads and clears a game', () => {
    const game = stepMany(newGame(), 25)
    expect(loadSavedGame()).toBeNull()
    expect(saveGame(game)).toBe(true)
    expect(loadSavedGame()).toEqual(game)
    clearSavedGame()
    expect(loadSavedGame()).toBeNull()
  })

  it('drops the save instead of keeping a finished game', () => {
    const game = newGame()
    saveGame(game)
    expect(saveGame({ ...game, outcome: { result: 'victory', tick: 0 } })).toBe(true)
    expect(loadSavedGame()).toBeNull()
  })

  it('ignores a damaged save', () => {
    storage.setItem(KEY, '{"version":1,"state":{"tick":"soon"}}')
    expect(loadSavedGame()).toBeNull()
  })

  it('keeps working when storage is unavailable or full', () => {
    vi.stubGlobal('localStorage', broken)
    expect(saveGame(newGame())).toBe(false)
    expect(loadSavedGame()).toBeNull()
    expect(() => clearSavedGame()).not.toThrow()
  })

  it('with saving on focus loss turned off, still saves when the page closes', () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
    const win = new EventTarget()
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', win)
    const game = newGame()
    let onFocusLoss = false
    const stop = saveWhenLeaving(
      () => game,
      () => onFocusLoss,
    )
    doc.dispatchEvent(new Event('visibilitychange'))
    win.dispatchEvent(new Event('blur'))
    expect(storage.data.has(KEY)).toBe(false)
    win.dispatchEvent(new Event('pagehide'))
    expect(loadSavedGame()).toEqual(game)
    // The option is read at the moment: turned back on, focus loss saves again.
    storage.data.clear()
    onFocusLoss = true
    win.dispatchEvent(new Event('blur'))
    expect(storage.data.has(KEY)).toBe(true)
    stop()
  })

  it('saves the current game when the app is hidden, the window blurs or the page unloads', () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    const win = new EventTarget()
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', win)
    let current: GameState | null = newGame()
    const stop = saveWhenLeaving(() => current)

    doc.dispatchEvent(new Event('visibilitychange')) // became visible: nothing to do
    expect(storage.data.has(KEY)).toBe(false)
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(loadSavedGame()).toEqual(current)

    for (const type of ['blur', 'pagehide']) {
      storage.data.clear()
      current = stepMany(current!, 5) // the latest state is saved, not the first one
      win.dispatchEvent(new Event(type))
      expect(loadSavedGame(), type).toEqual(current)
    }

    storage.data.clear()
    current = null // no game in progress: nothing to save
    win.dispatchEvent(new Event('blur'))
    expect(storage.data.has(KEY)).toBe(false)

    stop()
    current = newGame()
    win.dispatchEvent(new Event('blur'))
    expect(storage.data.has(KEY)).toBe(false)
  })

  it(`is due for an autosave every few game days (an option)`, () => {
    const s = newGame()
    const interval = 25 * TICKS_PER_DAY
    expect(isAutosaveDue(s, { ...s, tick: interval - 1 }, 25)).toBe(false)
    expect(isAutosaveDue(s, { ...s, tick: interval }, 25)).toBe(true)
    expect(isAutosaveDue({ ...s, tick: interval }, { ...s, tick: interval + 5 }, 25)).toBe(false)
    expect(isAutosaveDue({ ...s, tick: interval - 3 }, { ...s, tick: 3 * interval }, 25)).toBe(true)
    expect(isAutosaveDue(s, { ...s, tick: 10 * TICKS_PER_DAY }, 10)).toBe(true)
    expect(isAutosaveDue(s, { ...s, tick: 99 * TICKS_PER_DAY }, 100)).toBe(false)
  })
})

describe('game store saving', () => {
  const options = { seed: 'store', galaxySize: 'small', rivals: 1, difficulty: 'normal', empireName: 'Savers', empireColor: 0x38bdf8 } as const

  it('saves a new game at once, autosaves, saves on quitting, and continues a loaded game', () => {
    const store = useGameStore.getState()
    store.newGame(options)
    expect(loadSavedGame()).toEqual(useGameStore.getState().game)

    const interval = DEFAULT_SETTINGS.autosaveDays * TICKS_PER_DAY
    // Autosaves wait for idle time (a timer here, without requestIdleCallback).
    vi.useFakeTimers()
    useGameStore.getState().advance(interval - 1)
    vi.runAllTimers()
    expect(loadSavedGame()!.tick).toBe(0)
    useGameStore.getState().advance(1)
    expect(loadSavedGame()!.tick).toBe(0)
    vi.runAllTimers()
    expect(loadSavedGame()!.tick).toBe(interval)
    vi.useRealTimers()

    useGameStore.getState().advance(7)
    const beforeQuit = useGameStore.getState().game
    useGameStore.getState().quitToMenu()
    expect(useGameStore.getState().game).toBeNull()
    const saved = loadSavedGame()!
    expect(saved).toEqual(beforeQuit)

    useGameStore.getState().continueGame(saved)
    const s = useGameStore.getState()
    expect(s.game).toBe(saved)
    expect(s.speed).toBe(0)
    expect(s.selectedSystemId).toBe(saved.empires[saved.playerId].homeSystemId)
  })

  it('stops, shows the end screen and drops the save when the game ends', () => {
    useGameStore.getState().newGame({ ...options, rivals: 1 })
    const game = useGameStore.getState().game!
    // Take the rival's last colony away, then let one tick pass at speed 2.
    const rival = game.empireOrder[1]
    const planets = Object.fromEntries(
      Object.entries(game.planets).map(([id, p]) => [id, p.colony?.owner === rival ? { ...p, colony: null } : p]),
    )
    useGameStore.setState({ game: { ...game, planets }, speed: 2 })
    useGameStore.getState().advance(1)
    const s = useGameStore.getState()
    expect(s.game!.outcome?.result).toBe('victory')
    expect(s.speed).toBe(0)
    expect(s.endScreenOpen).toBe(true)
    expect(loadSavedGame()).toBeNull()

    s.setEndScreenOpen(false)
    expect(useGameStore.getState().endScreenOpen).toBe(false)
    useGameStore.getState().quitToMenu()
    expect(loadSavedGame()).toBeNull()
    expect(useGameStore.getState().endScreenOpen).toBe(false)
  })
})

describe('options', () => {
  it('are saved and loaded, with defaults for anything missing or invalid', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    saveSettings({ ...DEFAULT_SETTINGS, autoMergeFleets: false })
    expect(loadSettings().autoMergeFleets).toBe(false)
    saveSettings({ ...DEFAULT_SETTINGS, autoInvade: true })
    expect(loadSettings().autoInvade).toBe(true)
    saveSettings({ ...DEFAULT_SETTINGS, autosaveDays: 100 })
    expect(loadSettings().autosaveDays).toBe(100)
    storage.setItem('sovereign-expanse.settings', '{"autosaveDays":7}')
    expect(loadSettings().autosaveDays).toBe(DEFAULT_SETTINGS.autosaveDays)
    storage.setItem('sovereign-expanse.settings', '{"autoMergeFleets":"yes"}')
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    storage.setItem('sovereign-expanse.settings', 'not json')
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    // Auto-pause options: each one on its own, anything invalid falls back.
    storage.setItem('sovereign-expanse.settings', '{"autoPause":{"techResearched":false,"colonyLost":"no"}}')
    expect(loadSettings().autoPause).toEqual({ ...DEFAULT_SETTINGS.autoPause, techResearched: false })
    storage.setItem('sovereign-expanse.settings', '{"autoPause":null}')
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    vi.stubGlobal('localStorage', broken)
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow()
  })
})

describe('start screen options', () => {
  const KEY = 'sovereign-expanse.startOptions'
  const chosen: StartOptions = { empireName: 'Testers', empireColor: EMPIRE_COLORS.find((c) => c !== DEFAULT_EMPIRE_COLOR)!, galaxySize: 'large', rivals: 2, difficulty: 'hard', randomEvents: false, diplomacy: false, megaprojects: false }

  it('are remembered as they were left', () => {
    expect(loadStartOptions()).toEqual(DEFAULT_START_OPTIONS)
    saveStartOptions(chosen)
    expect(loadStartOptions()).toEqual(chosen)
  })

  it('fall back to the default one by one when missing or invalid', () => {
    const load = (stored: unknown) => {
      storage.setItem(KEY, JSON.stringify(stored))
      return loadStartOptions()
    }
    expect(load({ galaxySize: 'small' })).toEqual({ ...DEFAULT_START_OPTIONS, galaxySize: 'small', rivals: DEFAULT_RIVALS_BY_SIZE.small })
    expect(load({ ...chosen, empireColor: 123, difficulty: 'impossible', diplomacy: 'no' })).toEqual({
      ...chosen,
      empireColor: DEFAULT_EMPIRE_COLOR,
      difficulty: DEFAULT_START_OPTIONS.difficulty,
      diplomacy: true,
    })
    // More rivals than fit the galaxy.
    expect(load({ ...chosen, galaxySize: 'tiny', rivals: 5 }).rivals).toBe(DEFAULT_RIVALS_BY_SIZE.tiny)
    expect(load({ ...chosen, empireName: 'x'.repeat(100) }).empireName).toHaveLength(EMPIRE_NAME_MAX)
    for (const bad of [null, 7, 'text']) expect(load(bad)).toEqual(DEFAULT_START_OPTIONS)
    storage.setItem(KEY, '{broken')
    expect(loadStartOptions()).toEqual(DEFAULT_START_OPTIONS)
  })

  it('do without storage', () => {
    vi.stubGlobal('localStorage', broken)
    expect(loadStartOptions()).toEqual(DEFAULT_START_OPTIONS)
    expect(() => saveStartOptions(chosen)).not.toThrow()
  })
})
