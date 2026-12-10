// Player options (the in-game Options dialog). Kept in the browser by persistence.ts, not in
// the saved game: they belong to the player, not to one game.
import { RANDOM_EVENTS } from './game/types'

/** How often the game saves itself, in game days. */
export const AUTOSAVE_INTERVALS = [10, 25, 100] as const
export type AutosaveDays = (typeof AUTOSAVE_INTERVALS)[number]

/** What foreign agents did (or failed to do), each in `log.agentsStruck.<name>`. */
export const AGENTS_STRUCK = ['stealResearch', 'sabotageBuilding', 'sabotageShip', 'sabotageProject', 'inciteUnrest', 'failed'] as const

/** Events that can pause the game for the player, each with its own option. */
export const AUTO_PAUSE_OPTIONS = ['enemyFleetArrived', 'battleStarted', 'colonyBesieged', 'colonyLost', 'techResearched', 'randomEvent', 'warDeclared', 'proposal', 'agentsStruck', 'megaproject'] as const
export type AutoPauseOption = (typeof AUTO_PAUSE_OPTIONS)[number]

/** The log entries behind each auto-pause option. */
export const AUTO_PAUSE_EVENTS: Record<AutoPauseOption, readonly string[]> = {
  enemyFleetArrived: ['log.enemyFleetArrived'],
  battleStarted: ['log.battleStarted', 'log.laneBattleStarted'],
  colonyBesieged: ['log.colonyBesieged', 'log.colonyBombarded'],
  colonyLost: ['log.colonyLost', 'log.colonySeceded'],
  techResearched: ['log.techResearched'],
  randomEvent: RANDOM_EVENTS.map((event) => `log.event.${event}`),
  warDeclared: ['log.warDeclared'],
  proposal: ['log.peaceProposed', 'log.tradeProposed'],
  agentsStruck: [...AGENTS_STRUCK.map((outcome) => `log.agentsStruck.${outcome}`), 'log.spiesCaught'],
  megaproject: ['log.megaproject.started', 'log.megaproject.nearlyDone', 'log.megaproject.finished'],
}

export interface Settings {
  /** The game saves itself every this many game days. */
  autosaveDays: AutosaveDays
  /** Save when the window loses focus or the page is hidden (closing the page always saves). */
  saveOnFocusLoss: boolean
  /** Fleets of yours that meet at a system join into one. */
  autoMergeFleets: boolean
  /** Your fleets at a besieged enemy colony invade it on their own once their troops outnumber its defenders. */
  autoInvade: boolean
  /** Battles between your ships and enemy ships are simulated; off: you fight them in 2D. */
  simulatedFleetBattles: boolean
  /** Invasions (yours, and rivals' of your colonies) are simulated; off: you fight them on the ground in 2D. */
  simulatedGroundBattles: boolean
  /** Which events pause the game. */
  autoPause: Record<AutoPauseOption, boolean>
  /** The map and 2D battles draw at the screen's full pixel density; off: 1 canvas pixel per CSS pixel. */
  sharpGraphics: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  autosaveDays: 25,
  saveOnFocusLoss: true,
  autoMergeFleets: true,
  autoInvade: false,
  simulatedFleetBattles: false,
  simulatedGroundBattles: false,
  autoPause: { enemyFleetArrived: true, battleStarted: true, colonyBesieged: true, colonyLost: true, techResearched: true, randomEvent: true, warDeclared: true, proposal: true, agentsStruck: true, megaproject: true },
  sharpGraphics: true,
}

/** Settings from stored JSON: every valid field is kept, anything missing or wrong falls back to its default. */
export function parseSettings(text: string | null): Settings {
  const settings = { ...DEFAULT_SETTINGS, autoPause: { ...DEFAULT_SETTINGS.autoPause } }
  if (!text) return settings
  try {
    const data: unknown = JSON.parse(text)
    if (typeof data !== 'object' || data === null) return settings
    const stored = data as Record<string, unknown>
    if (typeof stored.autoMergeFleets === 'boolean') settings.autoMergeFleets = stored.autoMergeFleets
    if (typeof stored.autoInvade === 'boolean') settings.autoInvade = stored.autoInvade
    if (typeof stored.simulatedFleetBattles === 'boolean') settings.simulatedFleetBattles = stored.simulatedFleetBattles
    if (typeof stored.simulatedGroundBattles === 'boolean') settings.simulatedGroundBattles = stored.simulatedGroundBattles
    if (typeof stored.saveOnFocusLoss === 'boolean') settings.saveOnFocusLoss = stored.saveOnFocusLoss
    if (typeof stored.sharpGraphics === 'boolean') settings.sharpGraphics = stored.sharpGraphics
    if (typeof stored.autoPause === 'object' && stored.autoPause !== null) {
      const pause = stored.autoPause as Record<string, unknown>
      for (const option of AUTO_PAUSE_OPTIONS) if (typeof pause[option] === 'boolean') settings.autoPause[option] = pause[option]
    }
    if ((AUTOSAVE_INTERVALS as readonly unknown[]).includes(stored.autosaveDays)) settings.autosaveDays = stored.autosaveDays as AutosaveDays
  } catch {
    // unreadable: defaults
  }
  return settings
}
