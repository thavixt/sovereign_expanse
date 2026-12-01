// Drag and drop helpers (@dnd-kit) for dropping things on what is under the pointer, which
// matters on touch screens, where the finger hides the target.
import type { Modifier } from '@dnd-kit/core'

/** Gap (px) between a finger and the bottom of the dragged item shown above it. */
const ABOVE_FINGER = 28

/** Where a mouse or touch event happened, in viewport coordinates. */
function pointOf(event: Event): { x: number; y: number; touch: boolean } | null {
  if (typeof TouchEvent !== 'undefined' && event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0]
    return touch ? { x: touch.clientX, y: touch.clientY, touch: true } : null
  }
  if (event instanceof MouseEvent) return { x: event.clientX, y: event.clientY, touch: false }
  return null
}

/**
 * Keeps the drag overlay with the pointer instead of where the dragged button was grabbed:
 * centred on a mouse pointer, and just above a finger so it stays visible.
 */
export const followPointer: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const point = activatorEvent && pointOf(activatorEvent)
  if (!point || !draggingNodeRect) return transform
  const centreY = point.touch ? point.y - draggingNodeRect.height / 2 - ABOVE_FINGER : point.y
  return {
    ...transform,
    x: transform.x + point.x - draggingNodeRect.left - draggingNodeRect.width / 2,
    y: transform.y + centreY - draggingNodeRect.top - draggingNodeRect.height / 2,
  }
}
