// The silhouette of each ship type in 2D battles. Every shape is drawn around the origin, nose
// towards +x, in units of the ship's size (SHIP_SIZE): the caller translates and rotates.
// Plain canvas code with no game state, so the ship gallery (scripts/ship-gallery.mjs) can
// draw the same ships outside the game.
import type { ShipType } from '../game/types'

/** Size of each ship type on the battlefield (about its half-length, in battlefield units). */
export const SHIP_SIZE: Record<ShipType, number> = {
  scout: 8,
  suicideBomber: 8,
  frigate: 11,
  troopTransport: 13,
  destroyer: 14,
  colonyShip: 16,
  monitor: 18,
  cruiser: 20,
  planetCracker: 22,
  battleship: 28,
}

type Point = readonly [number, number]

interface Shape {
  /** The hull outline (closed). */
  hull: readonly Point[]
  /** Extra filled parts drawn with the hull: side pods, wings, a ring. */
  parts?: readonly (readonly Point[])[]
  /** Turrets, gun mounts, domes: circles drawn on top [x, y, radius]. */
  mounts?: readonly (readonly [number, number, number])[]
  /** Panel lines drawn on top, each a polyline. */
  lines?: readonly (readonly Point[])[]
  /** Engine glows at the stern [x, y, radius]. */
  engines: readonly (readonly [number, number, number])[]
}

/** Mirrors the top half of an outline (y ≥ 0, from nose to stern) into a closed hull. */
const mirrored = (top: readonly Point[]): Point[] => [
  ...top,
  ...top
    .slice()
    .reverse()
    .filter(([, y]) => y !== 0)
    .map(([x, y]): Point => [x, -y]),
]

/** A ring segment (polygon) between radii r1 and r2, open towards the nose by `gap` radians each side. */
const ring = (cx: number, r1: number, r2: number, gap: number): Point[] => {
  const steps = 24
  const outer: Point[] = []
  const inner: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const a = gap + ((Math.PI * 2 - 2 * gap) * i) / steps
    outer.push([cx + Math.cos(a) * r2, Math.sin(a) * r2])
    inner.push([cx + Math.cos(a) * r1, Math.sin(a) * r1])
  }
  return [...outer, ...inner.reverse()]
}

const SHAPES: Record<ShipType, Shape> = {
  // A needle with a long sensor nose and small fins.
  scout: {
    hull: mirrored([[1.25, 0], [0.2, 0.18], [-0.35, 0.28], [-0.8, 0.62], [-0.65, 0.2], [-0.8, 0]]),
    mounts: [[0.55, 0, 0.09]],
    engines: [[-0.8, 0, 0.16]],
  },
  // A spiked warhead on a small drive.
  suicideBomber: {
    hull: mirrored([[1.05, 0], [0.55, 0.22], [0.35, 0.55], [0.1, 0.3], [-0.55, 0.32], [-0.85, 0.12], [-0.85, 0]]),
    mounts: [[0.35, 0, 0.26]],
    engines: [[-0.85, 0, 0.14]],
  },
  // The classic arrowhead: cheap and many.
  frigate: {
    hull: mirrored([[1, 0], [0.15, 0.3], [-0.8, 0.75], [-0.55, 0.25], [-0.45, 0]]),
    lines: [[[0.55, 0], [-0.35, 0]]],
    engines: [[-0.62, 0.28, 0.1], [-0.62, -0.28, 0.1]],
  },
  // A boxy hull with cargo pods on both sides.
  troopTransport: {
    hull: mirrored([[1, 0], [0.75, 0.28], [-0.85, 0.28], [-0.95, 0.18], [-0.95, 0]]),
    parts: [
      [[0.35, 0.35], [-0.65, 0.35], [-0.65, 0.68], [0.35, 0.68]],
      [[0.35, -0.35], [-0.65, -0.35], [-0.65, -0.68], [0.35, -0.68]],
    ],
    lines: [[[-0.15, 0.35], [-0.15, 0.68]], [[-0.15, -0.35], [-0.15, -0.68]], [[0.6, 0.15], [0.6, -0.15]]],
    engines: [[-0.95, 0.12, 0.1], [-0.95, -0.12, 0.1]],
  },
  // Long and lean with swept-back wings: the quick escort.
  destroyer: {
    hull: mirrored([[1.15, 0], [0.45, 0.16], [0.0, 0.2], [-0.3, 0.62], [-0.6, 0.66], [-0.5, 0.22], [-0.9, 0.2], [-0.9, 0]]),
    mounts: [[0.35, 0, 0.1], [0.05, 0, 0.1]],
    lines: [[[-0.2, 0.3], [-0.45, 0.55]], [[-0.2, -0.3], [-0.45, -0.55]]],
    engines: [[-0.9, 0.1, 0.11], [-0.9, -0.1, 0.11]],
  },
  // A round hull with a habitat dome: slow and precious.
  colonyShip: {
    hull: mirrored([[0.95, 0], [0.85, 0.3], [0.55, 0.55], [0.0, 0.68], [-0.55, 0.62], [-0.85, 0.4], [-0.95, 0]]),
    mounts: [[0.15, 0, 0.42]],
    lines: [[[-0.4, 0.55], [-0.4, -0.55]]],
    engines: [[-0.95, 0.22, 0.12], [-0.95, -0.22, 0.12]],
  },
  // A squat armoured block behind one huge siege gun.
  monitor: {
    hull: mirrored([[1.2, 0], [1.2, 0.11], [0.45, 0.11], [0.45, 0.48], [0.2, 0.72], [-0.75, 0.72], [-0.92, 0.52], [-0.92, 0]]),
    mounts: [[0.08, 0, 0.3]],
    lines: [[[-0.45, 0.72], [-0.45, -0.72]], [[0.45, 0.48], [-0.75, 0.48]], [[0.45, -0.48], [-0.75, -0.48]]],
    engines: [[-0.92, 0.3, 0.13], [-0.92, -0.3, 0.13]],
  },
  // A broad wedge with two turrets.
  cruiser: {
    hull: mirrored([[1, 0], [0.6, 0.24], [0.1, 0.42], [-0.35, 0.55], [-0.9, 0.48], [-0.75, 0.2], [-0.85, 0]]),
    parts: [
      [[-0.1, 0.42], [-0.3, 0.75], [-0.6, 0.78], [-0.55, 0.5]],
      [[-0.1, -0.42], [-0.3, -0.75], [-0.6, -0.78], [-0.55, -0.5]],
    ],
    mounts: [[0.35, 0, 0.13], [-0.2, 0, 0.15]],
    lines: [[[0.75, 0], [0.5, 0]]],
    engines: [[-0.82, 0.3, 0.12], [-0.82, -0.3, 0.12], [-0.85, 0, 0.1]],
  },
  // A lance through an open ring: the planet-breaking emitter.
  planetCracker: {
    hull: mirrored([[1.2, 0], [1.05, 0.12], [-0.95, 0.12], [-0.95, 0]]),
    parts: [ring(-0.15, 0.48, 0.72, 0.7)],
    mounts: [[1.05, 0, 0.16], [-0.15, 0, 0.2]],
    engines: [[-0.95, 0, 0.14]],
  },
  // The long stepped hull of the line, with three turrets.
  battleship: {
    hull: mirrored([
      [1.05, 0], [0.8, 0.14], [0.55, 0.22], [0.4, 0.22], [0.3, 0.36], [-0.2, 0.36], [-0.3, 0.48], [-0.7, 0.48], [-0.8, 0.34], [-0.95, 0.3], [-0.95, 0],
    ]),
    mounts: [[0.6, 0, 0.1], [0.2, 0, 0.13], [-0.25, 0, 0.13]],
    lines: [[[0.3, 0.36], [0.3, -0.36]], [[-0.55, 0.38], [-0.55, -0.38]], [[-0.3, 0.36], [-0.75, 0.36]], [[-0.3, -0.36], [-0.75, -0.36]]],
    engines: [[-0.95, 0.2, 0.09], [-0.95, 0, 0.1], [-0.95, -0.2, 0.09]],
  },
}

const css = (color: number, alpha = 1) => `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`

/** The colour mixed towards white by `amount` (0–1). */
const lighter = (color: number, amount: number) => {
  const mix = (c: number) => Math.round(c + (255 - c) * amount)
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255)
}

function path(ctx: CanvasRenderingContext2D, points: readonly Point[], size: number) {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * size, y * size) : ctx.lineTo(x * size, y * size)))
  ctx.closePath()
}

/**
 * Draws a ship at the origin, nose towards +x, in its empire's colour. Armed ships are solid;
 * unarmed ones (scouts, colony ships, transports, superweapon carriers) are outlined.
 */
export function drawShip(ctx: CanvasRenderingContext2D, type: ShipType, size: number, color: number, armed: boolean) {
  const shape = SHAPES[type]
  const line = Math.max(1, size * 0.07)
  ctx.save()
  ctx.lineJoin = 'round'

  // Engines first, so the hull covers their inner half.
  for (const [x, y, r] of shape.engines) {
    const glow = ctx.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size * 2.2)
    glow.addColorStop(0, 'rgba(224, 242, 254, 0.95)')
    glow.addColorStop(0.4, 'rgba(125, 211, 252, 0.55)')
    glow.addColorStop(1, 'rgba(125, 211, 252, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x * size, y * size, r * size * 2.2, 0, Math.PI * 2)
    ctx.fill()
  }

  const fill = armed ? css(color) : css(color, 0.25)
  const edge = armed ? css(lighter(color, 0.45)) : css(color)
  for (const part of [...(shape.parts ?? []), shape.hull]) {
    path(ctx, part, size)
    ctx.fillStyle = armed ? '#020617' : 'rgba(2, 6, 23, 0.6)' // so outlined ships don't show what's beneath
    ctx.fill()
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = edge
    ctx.lineWidth = line
    ctx.stroke()
  }

  // Panel lines and mounts: dark on solid hulls, in colour on outlined ones.
  const detail = armed ? 'rgba(2, 6, 23, 0.55)' : css(color, 0.8)
  ctx.strokeStyle = detail
  ctx.lineWidth = line
  for (const polyline of shape.lines ?? []) {
    ctx.beginPath()
    polyline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * size, y * size) : ctx.lineTo(x * size, y * size)))
    ctx.stroke()
  }
  for (const [x, y, r] of shape.mounts ?? []) {
    ctx.beginPath()
    ctx.arc(x * size, y * size, r * size, 0, Math.PI * 2)
    ctx.fillStyle = armed ? css(lighter(color, 0.25)) : css(lighter(color, 0.5), 0.5)
    ctx.fill()
    ctx.strokeStyle = detail
    ctx.stroke()
  }
  ctx.restore()
}
