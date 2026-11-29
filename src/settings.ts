// Player options (the in-game Options dialog). Kept in the browser by persistence.ts, not in
// the saved game: they belong to the player, not to one game.

export interface Settings {
  /** Fleets of yours that meet at a system join into one. */
  autoMergeFleets: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  autoMergeFleets: true,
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
  } catch {
    // unreadable: defaults
  }
  return settings
}
