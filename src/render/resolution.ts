// How many canvas pixels the map and 2D battles draw per CSS pixel: the screen's full
// density with "Sharp graphics" on, 1 with it off (far fewer pixels for the GPU on
// high-density screens, a little softer to look at).
import { useGameStore } from '../store/gameStore'

export const renderResolution = (): number => (useGameStore.getState().settings.sharpGraphics ? window.devicePixelRatio || 1 : 1)
