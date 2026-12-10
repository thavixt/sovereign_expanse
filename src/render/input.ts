// Map input: drag to pan, wheel or pinch to zoom, click to select, right-click (or a long press
// on a touch screen) to order the selected fleets, Shift to select several, and WASD (held) to move the camera.
import type { FleetId, SystemId } from '../game/types'
import type { GalaxyRenderer, PanDirection } from './galaxyRenderer'

/** Camera keys, by physical position (KeyboardEvent.code), so non-QWERTY layouts get the same block. */
const PAN_KEYS: Record<string, PanDirection> = { KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right' }

const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement

/** A press that moves less than this (screen px) is a click, not a drag. */
const CLICK_SLOP = 5
/** Holding a finger still on a system this long (ms) orders the selected fleet there. */
const LONG_PRESS_MS = 450

export interface ScreenBox {
  left: number
  top: number
  width: number
  height: number
}

export interface MapInputHandlers {
  /** Left click or tap: a fleet marker if one is under the pointer, else a system or empty space. `add`: with Shift held. */
  onSelect: (target: { fleetId: FleetId } | { systemId: SystemId | null }, touch: boolean, add: boolean) => void
  /** A selection box is being dragged with Shift (screen px; null: no longer). */
  onBox: (box: ScreenBox | null) => void
  /** The fleets in a finished selection box. */
  onBoxSelect: (fleetIds: FleetId[]) => void
  /** Right click or long press on a system. */
  onCommand: (systemId: SystemId) => void
  /** The system under a mouse pointer changed (null: none, or the pointer left the map). */
  onHover: (systemId: SystemId | null) => void
}

/** Attaches the listeners; returns a function that removes them. */
export function attachMapInput(canvas: HTMLCanvasElement, renderer: GalaxyRenderer, handlers: MapInputHandlers): () => void {
  const pointers = new Map<number, { x: number; y: number }>()
  let dragged = false
  let pressStart = { x: 0, y: 0 }
  let pinchDistance = 0
  /** Dragging a selection box (Shift held when the mouse button went down) rather than the map. */
  let boxing = false
  let longPress: ReturnType<typeof setTimeout> | undefined
  /** The long press already gave its order: the release does nothing. */
  let ordered = false
  const cancelLongPress = () => clearTimeout(longPress)

  const local = (e: PointerEvent | WheelEvent) => {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const pinch = () => {
    const [a, b] = [...pointers.values()]
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }

  const boxTo = (p: { x: number; y: number }): ScreenBox => ({
    left: Math.min(p.x, pressStart.x),
    top: Math.min(p.y, pressStart.y),
    width: Math.abs(p.x - pressStart.x),
    height: Math.abs(p.y - pressStart.y),
  })

  const onPointerDown = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId)
    const p = local(e)
    pointers.set(e.pointerId, p)
    if (pointers.size === 1) {
      dragged = false
      ordered = false
      pressStart = p
      boxing = e.pointerType === 'mouse' && e.button === 0 && e.shiftKey
      if (e.pointerType !== 'mouse') {
        longPress = setTimeout(() => {
          const systemId = renderer.systemAt(p.x, p.y, true)
          if (dragged || pointers.size !== 1 || !systemId) return
          ordered = true
          navigator.vibrate?.(15)
          handlers.onCommand(systemId)
        }, LONG_PRESS_MS)
      }
    } else if (pointers.size === 2) {
      cancelLongPress()
      dragged = true // a pinch is never a click
      pinchDistance = pinch().distance
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    const p = local(e)
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      const hovered = renderer.systemAt(p.x, p.y)
      renderer.hoveredSystemId = hovered
      handlers.onHover(hovered)
      canvas.style.cursor = hovered || renderer.fleetAt(p.x, p.y) ? 'pointer' : 'default'
      return
    }
    pointers.set(e.pointerId, p)
    if (pointers.size === 2) {
      const { distance, mid } = pinch()
      if (pinchDistance > 0) renderer.camera.zoomAt(mid.x, mid.y, distance / pinchDistance)
      pinchDistance = distance
      renderer.camera.panBy((p.x - prev.x) / 2, (p.y - prev.y) / 2)
      return
    }
    if (!dragged && Math.hypot(p.x - pressStart.x, p.y - pressStart.y) > CLICK_SLOP) {
      dragged = true
      cancelLongPress()
    }
    if (dragged && boxing) {
      handlers.onBox(boxTo(p))
    } else if (dragged) {
      canvas.style.cursor = 'grabbing'
      renderer.camera.panBy(p.x - prev.x, p.y - prev.y)
    }
  }

  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return
    if (pointers.size > 0) return
    cancelLongPress()
    canvas.style.cursor = 'default'
    const p = local(e)
    if (boxing && dragged) {
      handlers.onBox(null)
      if (e.type !== 'pointercancel') handlers.onBoxSelect(renderer.fleetsIn(boxTo(p)))
      return
    }
    if (dragged || ordered || e.type === 'pointercancel') return
    const touch = e.pointerType !== 'mouse'
    if (e.button === 0) {
      const fleetId = renderer.fleetAt(p.x, p.y, touch)
      handlers.onSelect(fleetId ? { fleetId } : { systemId: renderer.systemAt(p.x, p.y, touch) }, touch, e.shiftKey)
    } else if (e.button === 2) {
      const systemId = renderer.systemAt(p.x, p.y)
      if (systemId) handlers.onCommand(systemId)
    }
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const p = local(e)
    renderer.camera.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015))
  }

  const onPointerLeave = () => {
    renderer.hoveredSystemId = null
    handlers.onHover(null)
  }
  const onContextMenu = (e: Event) => e.preventDefault()

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContextMenu)

  // Held keys pan the camera every frame (see GalaxyRenderer.panWithKeys).
  const onKeyDown = (e: KeyboardEvent) => {
    const direction = PAN_KEYS[e.code]
    if (!direction || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return
    renderer.heldPan.add(direction)
  }
  const onKeyUp = (e: KeyboardEvent) => {
    const direction = PAN_KEYS[e.code]
    if (direction) renderer.heldPan.delete(direction)
  }
  // Key-up events are lost when the window loses focus: stop rather than keep scrolling.
  const releaseAll = () => renderer.heldPan.clear()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', releaseAll)
  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerUp)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('contextmenu', onContextMenu)
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', releaseAll)
    releaseAll()
    cancelLongPress()
  }
}
