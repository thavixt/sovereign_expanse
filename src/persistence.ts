// Browser storage for the game in progress. The only code that touches storage. Every call
// is guarded: storage can be unavailable (private mode, blocked site data) or full, and the
// game must keep working without it.
import { DEFAULT_EMPIRE_COLOR, EMPIRE_COLORS } from './game/data/empires'
import { TICKS_PER_DAY } from './game/data/time'
import { gameLog } from './game/logger'
import { deserializeGame, SAVE_VERSION, serializeGame } from './game/save'
import { dayOf } from './game/step'
import { DIFFICULTIES, type Difficulty, type GameState } from './game/types'
import { DEFAULT_SETTINGS, parseSettings, type Settings } from './settings'

const KEY = 'sovereign-expanse.savedGame'

/** True if a step from `before` to `after` crossed an autosave point (every `days` game days, an option). */
export const isAutosaveDue = (before: GameState, after: GameState, days: number): boolean => {
  const interval = days * TICKS_PER_DAY
  return Math.floor(after.tick / interval) > Math.floor(before.tick / interval)
}

const summary = (s: GameState) => `day ${dayOf(s.tick)}, seed "${s.options.seed}", ${s.options.galaxySize} galaxy`

/** The saved game, or null if there is none, it is outdated or invalid, or storage is unavailable. */
export function loadSavedGame(): GameState | null {
  try {
    const text = localStorage.getItem(KEY)
    const state = deserializeGame(text)
    if (state) gameLog('info', `Loaded saved game (${summary(state)})`)
    else if (text) gameLog('warn', `Ignored saved game: outdated or invalid (expects save version ${SAVE_VERSION})`)
    return state
  } catch (e) {
    gameLog('warn', 'Could not read saved game (storage unavailable)', e)
    return null
  }
}

/**
 * `reason` only labels the debug log line (e.g. "autosave"). Returns false if it failed.
 * A finished game is not kept: saving one clears the save, so "Continue" never offers it.
 */
export function saveGame(state: GameState, reason?: string): boolean {
  if (state.outcome) {
    clearSavedGame()
    return true
  }
  try {
    const text = serializeGame(state)
    localStorage.setItem(KEY, text)
    gameLog('info', `Saved game${reason ? ` (${reason})` : ''}: ${summary(state)}, ${(text.length / 1024).toFixed(0)} KB`)
    return true
  } catch (e) {
    gameLog('warn', 'Could not save game (storage unavailable or full); continuing in memory', e)
    return false
  }
}

const SETTINGS_KEY = 'sovereign-expanse.settings'

/** The player's options; the defaults if none are stored or storage is unavailable. */
export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch (e) {
    gameLog('warn', 'Could not save options (storage unavailable or full)', e)
  }
}

const EMPIRE_COLOR_KEY = 'sovereign-expanse.empireColor'

/** The empire colour last picked on the start screen; the default if none is stored or it is no longer offered. */
export function loadEmpireColor(): number {
  try {
    const color = Number(localStorage.getItem(EMPIRE_COLOR_KEY))
    return (EMPIRE_COLORS as readonly number[]).includes(color) ? color : DEFAULT_EMPIRE_COLOR
  } catch {
    return DEFAULT_EMPIRE_COLOR
  }
}

export function saveEmpireColor(color: number): void {
  try {
    localStorage.setItem(EMPIRE_COLOR_KEY, String(color))
  } catch (e) {
    gameLog('warn', 'Could not save empire colour (storage unavailable or full)', e)
  }
}

const DIFFICULTY_KEY = 'sovereign-expanse.difficulty'
const DEFAULT_DIFFICULTY: Difficulty = 'normal'

/** The difficulty last picked on the start screen; the default if none is stored or it is invalid. */
export function loadDifficulty(): Difficulty {
  try {
    const stored = localStorage.getItem(DIFFICULTY_KEY)
    return DIFFICULTIES.find((d) => d === stored) ?? DEFAULT_DIFFICULTY
  } catch {
    return DEFAULT_DIFFICULTY
  }
}

export function saveDifficulty(difficulty: Difficulty): void {
  try {
    localStorage.setItem(DIFFICULTY_KEY, difficulty)
  } catch (e) {
    gameLog('warn', 'Could not save difficulty (storage unavailable or full)', e)
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(KEY)
    gameLog('info', 'Cleared saved game')
  } catch {
    // nothing to clear
  }
}

/**
 * Saves the current game whenever the app may be about to stop running: the window loses
 * focus (desktop), the page is hidden (switching apps or tabs, locking a tablet) or
 * unloaded. `visibilitychange` → hidden is the last event a mobile browser reliably gets
 * before it may freeze or kill the page; `pagehide` covers closing and the back/forward
 * cache. localStorage writes are synchronous, so the save completes inside the handler.
 * `current` returns the game at that moment (null: nothing to save).
 *
 * `onFocusLoss` (an option, read at the moment) can turn off saving when the window loses
 * focus or the page is hidden; closing or reloading the page (`pagehide`) always saves, so
 * no progress is lost. Returns a cleanup.
 */
export function saveWhenLeaving(current: () => GameState | null, onFocusLoss: () => boolean = () => true): () => void {
  const save = (reason: string) => {
    const game = current()
    if (game) saveGame(game, reason)
  }
  const onHidden = () => {
    if (document.visibilityState === 'hidden' && onFocusLoss()) save('app hidden')
  }
  const onBlur = () => {
    if (onFocusLoss()) save('window lost focus')
  }
  const onPageHide = () => save('page hidden')
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('blur', onBlur)
  window.addEventListener('pagehide', onPageHide)
  return () => {
    document.removeEventListener('visibilitychange', onHidden)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('pagehide', onPageHide)
  }
}
