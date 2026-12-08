import { useEffect, useRef, type ReactNode } from 'react'

/** Holding the button: the first repeat comes after this long (ms)… */
const FIRST_REPEAT_MS = 400
/** …then repeats speed up from this interval… */
const REPEAT_MS = 120
/** …by this factor each time, down to this interval. */
const SPEED_UP = 0.85
const FASTEST_REPEAT_MS = 30

/**
 * A button that steps once when pressed and keeps stepping, faster and faster, while held
 * (mouse or touch). Enter and Space step once, as with any button. `onStep` should update
 * state from its previous value (setState with a function), since it runs from a timer.
 */
export default function HoldButton({
  onStep,
  disabled,
  className,
  title,
  label,
  children,
}: {
  onStep: () => void
  disabled?: boolean
  className?: string
  title?: string
  label: string
  children: ReactNode
}) {
  const timer = useRef<number | null>(null)
  const step = useRef(onStep)
  useEffect(() => {
    step.current = onStep
  })
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  // A disabled button gets no pointerup: stop when it reaches its limit. And on unmount.
  useEffect(() => {
    if (disabled) stop()
  }, [disabled])
  useEffect(() => stop, [])

  const repeat = (delay: number) => {
    timer.current = window.setTimeout(() => {
      step.current()
      repeat(Math.max(FASTEST_REPEAT_MS, delay * SPEED_UP))
    }, delay)
  }

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={label}
      className={`touch-none ${className ?? ''}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        stop()
        step.current()
        timer.current = window.setTimeout(() => repeat(REPEAT_MS), FIRST_REPEAT_MS - REPEAT_MS)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // A long press on a touch screen would open the context menu.
      onContextMenu={(e) => e.preventDefault()}
      // Pointer presses step on pointerdown; a click with no pointer (Enter, Space) steps here.
      onClick={(e) => {
        if (e.detail === 0) step.current()
      }}
    >
      {children}
    </button>
  )
}
