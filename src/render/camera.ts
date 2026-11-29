// Map camera: the world point at the centre of the screen and the zoom (screen px per map
// unit). Render-only state, so it is a plain mutable object rather than part of the store.

export const MIN_ZOOM = 0.3
export const MAX_ZOOM = 2.5
/** How far beyond the outermost stars the camera centre may go (map units). */
const BOUNDS_MARGIN = 150

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export class Camera {
  x = 0
  y = 0
  zoom = 1
  width = 1
  height = 1
  bounds: Bounds | null = null
  /** A point the camera is gliding to (see `glide`), or null. */
  target: { x: number; y: number } | null = null

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: (wx - this.x) * this.zoom + this.width / 2, y: (wy - this.y) * this.zoom + this.height / 2 }
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.width / 2) / this.zoom + this.x, y: (sy - this.height / 2) / this.zoom + this.y }
  }

  /** Moves the view by a screen-space drag. */
  panBy(dx: number, dy: number): void {
    this.target = null
    this.x -= dx / this.zoom
    this.y -= dy / this.zoom
    this.clamp()
  }

  /** Zooms by `factor`, keeping the world point under (sx, sy) in place. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.screenToWorld(sx, sy)
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor))
    const after = this.screenToWorld(sx, sy)
    this.x += before.x - after.x
    this.y += before.y - after.y
    this.clamp()
  }

  /** Eases towards `target` (call every frame). */
  glide(deltaMs: number): void {
    if (!this.target) return
    const k = 1 - Math.exp(-deltaMs / 120)
    this.x += (this.target.x - this.x) * k
    this.y += (this.target.y - this.y) * k
    if (Math.hypot(this.target.x - this.x, this.target.y - this.y) * this.zoom < 0.5) {
      this.x = this.target.x
      this.y = this.target.y
      this.target = null
    }
    this.clamp()
  }

  private clamp(): void {
    if (!this.bounds) return
    const b = this.bounds
    this.x = Math.max(b.minX - BOUNDS_MARGIN, Math.min(b.maxX + BOUNDS_MARGIN, this.x))
    this.y = Math.max(b.minY - BOUNDS_MARGIN, Math.min(b.maxY + BOUNDS_MARGIN, this.y))
  }
}
