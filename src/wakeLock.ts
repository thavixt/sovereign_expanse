// Keeps a tablet or phone screen from dimming and locking while a game is on screen, with
// the Screen Wake Lock API. The browser releases the lock whenever the page is hidden (tab
// switched, app in the background, screen off), so it is requested again on coming back.
// Touch devices only: a desktop monitor sleeping is the user's own setting. Where the API
// is missing or the request is refused (e.g. battery saver), the screen behaves as usual.
import { gameLog } from './game/logger'

/** A device whose main pointer is a finger. */
const isTouchDevice = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Holds the wake lock until the returned function is called. */
export function keepScreenOn(): () => void {
  if (!('wakeLock' in navigator) || !isTouchDevice()) return () => {}
  let lock: WakeLockSentinel | null = null
  let stopped = false

  const acquire = async () => {
    if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return
    try {
      const sentinel = await navigator.wakeLock.request('screen')
      // Stopped while the request was pending: let go straight away.
      if (stopped) void sentinel.release()
      else lock = sentinel
    } catch (e) {
      gameLog('debug', 'Screen wake lock refused', e)
    }
  }
  const onVisibility = () => void acquire()

  void acquire()
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', onVisibility)
    if (lock && !lock.released) void lock.release()
    lock = null
  }
}
