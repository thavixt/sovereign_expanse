import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/** How often the numbers refresh (ms). */
const REFRESH_MS = 500

/**
 * Frames per second and the slowest frame of the last half second (debug builds only, see
 * debug.ts). It writes to the DOM itself, so measuring doesn't cost React renders.
 */
export default function FpsCounter() {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let windowStart = last
    let frames = 0
    let worst = 0
    const onFrame = (now: number) => {
      const elapsed = now - last
      last = now
      frames++
      worst = Math.max(worst, elapsed)
      if (now - windowStart >= REFRESH_MS) {
        const fps = Math.round((frames * 1000) / (now - windowStart))
        if (ref.current) ref.current.textContent = t('dev.fps', { fps, worst: Math.round(worst) })
        windowStart = now
        frames = 0
        worst = 0
      }
      frame = requestAnimationFrame(onFrame)
    }
    frame = requestAnimationFrame(onFrame)
    return () => cancelAnimationFrame(frame)
  }, [t])

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed right-0 bottom-0 z-50 pad-safe-1 font-mono text-[11px] text-lime-300/80 tabular-nums"
    />
  )
}
