// The game loop: a fixed-timestep accumulator on requestAnimationFrame. Runs as many
// simulation ticks as real time and the game speed require, capped per frame so a tab
// coming back from the background doesn't freeze the page catching up.
// Player commands are applied by the store as they are issued, which is always between
// frames, so always at a tick boundary.
import { MAX_TICKS_PER_FRAME, TICKS_PER_SECOND } from './game/data/time'
import { useGameStore } from './store/gameStore'

/** Fraction (0–1) of the next tick that real time has already covered. */
let pending = 0

/** For the renderer: how far between the last tick and the next one we are, for smooth movement. */
export const tickFraction = (): number => pending

/** Starts the loop; returns a function that stops it. */
export function startGameLoop(): () => void {
  let last = performance.now()
  let frame = 0

  const onFrame = (now: number) => {
    const elapsed = Math.min(now - last, 1000)
    last = now
    const { game, speed, advance } = useGameStore.getState()
    if (game && speed > 0) {
      pending += (elapsed / 1000) * TICKS_PER_SECOND * speed
      const ticks = Math.min(Math.floor(pending), MAX_TICKS_PER_FRAME)
      pending = ticks === MAX_TICKS_PER_FRAME ? 0 : pending - ticks
      advance(ticks)
    } else {
      pending = 0
    }
    frame = requestAnimationFrame(onFrame)
  }

  frame = requestAnimationFrame(onFrame)
  return () => {
    cancelAnimationFrame(frame)
    pending = 0
  }
}
