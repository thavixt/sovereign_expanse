// Fullscreen for the browser tab. The installed app (PWA) already opens full screen
// (`display: 'fullscreen'` in the manifest), so it needs no button for it.
import { gameLog } from './game/logger'

const INSTALLED_DISPLAY_MODES = ['fullscreen', 'standalone', 'minimal-ui'] as const

/** Running as the installed app rather than in a browser tab. */
export function isInstalledApp(): boolean {
  // iOS Safari's home-screen apps report it here instead of in display-mode.
  if ((navigator as Navigator & { standalone?: boolean }).standalone) return true
  if (typeof matchMedia !== 'function') return false
  // A tab put in fullscreen with this API also matches display-mode: fullscreen.
  const modes = isFullscreen() ? INSTALLED_DISPLAY_MODES.filter((m) => m !== 'fullscreen') : INSTALLED_DISPLAY_MODES
  return modes.some((mode) => matchMedia(`(display-mode: ${mode})`).matches)
}

/** The page can be put in fullscreen (the API exists and the browser allows it). */
export const canFullscreen = (): boolean => document.fullscreenEnabled === true

export const isFullscreen = (): boolean => document.fullscreenElement !== null

/** Calls `onChange` whenever fullscreen is entered or left; returns the unsubscribe. */
export function onFullscreenChange(onChange: () => void): () => void {
  document.addEventListener('fullscreenchange', onChange)
  return () => document.removeEventListener('fullscreenchange', onChange)
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch (e) {
    gameLog('debug', 'Fullscreen request refused', e)
  }
}
