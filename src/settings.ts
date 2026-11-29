// Player options (the in-game Options dialog). Kept in the browser by persistence.ts, not in
// the saved game: they belong to the player, not to one game.

/** How often the game saves itself, in game days. */
export const AUTOSAVE_INTERVALS = [10, 25, 100] as const
export type AutosaveDays = (typeof AUTOSAVE_INTERVALS)[number]

export interface Settings {
  /** The game saves itself every this many game days. */
  autosaveDays: AutosaveDays
  /** Save when the window loses focus or the page is hidden (closing the page always saves). */
  saveOnFocusLoss: boolean
  /** Fleets of yours that meet at a system join into one. */
  autoMergeFleets: boolean
  /** Battles between your ships and enemy ships are simulated; off: you fight them in 2D. */
  simulatedFleetBattles: boolean
  /** Invasions (yours, and rivals' of your colonies) are simulated; off: you fight them on the ground in 2D. */
  simulatedGroundBattles: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  autosaveDays: 25,
  saveOnFocusLoss: true,
  autoMergeFleets: true,
  simulatedFleetBattles: false,
  simulatedGroundBattles: false,
}

/** Settings from stored JSON: every valid field is kept, anything missing or wrong falls back to its default. */
export function parseSettings(text: string | null): Settings {
  const settings = { ...DEFAULT_SETTINGS }
  if (!text) return settings
  try {
    const data: unknown = JSON.parse(text)
    if (typeof data !== 'object' || data === null) return settings
    const stored = data as Record<string, unknown>
    if (typeof stored.autoMergeFleets === 'boolean') settings.autoMergeFleets = stored.autoMergeFleets
    if (typeof stored.simulatedFleetBattles === 'boolean') settings.simulatedFleetBattles = stored.simulatedFleetBattles
    if (typeof stored.simulatedGroundBattles === 'boolean') settings.simulatedGroundBattles = stored.simulatedGroundBattles
    if (typeof stored.saveOnFocusLoss === 'boolean') settings.saveOnFocusLoss = stored.saveOnFocusLoss
    if ((AUTOSAVE_INTERVALS as readonly unknown[]).includes(stored.autosaveDays)) settings.autosaveDays = stored.autosaveDays as AutosaveDays
  } catch {
    // unreadable: defaults
  }
  return settings
}
