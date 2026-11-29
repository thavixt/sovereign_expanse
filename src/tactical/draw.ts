// Drawing the 2D battle on a canvas (2D context): background, ships, hull bars, selection,
// orders, laser shots and explosions.
import { Rng } from '../game/rng'
import type { EmpireId, ShipId } from '../game/types'
import { ARENA, SHIP_SIZE, type TacticalBattle } from './engine'

export interface View {
  /** Screen px per battlefield unit, and where the battlefield starts on screen. */
  scale: number
  offsetX: number
  offsetY: number
}

/** Fits the battlefield into a canvas of the given size (centred, keeping its shape). */
export function fitView(width: number, height: number): View {
  const scale = Math.min(width / ARENA.width, height / ARENA.height)
  return { scale, offsetX: (width - ARENA.width * scale) / 2, offsetY: (height - ARENA.height * scale) / 2 }
}

export const toArena = (view: View, sx: number, sy: number) => ({ x: (sx - view.offsetX) / view.scale, y: (sy - view.offsetY) / view.scale })

/** Background stars (fixed seed: the same every battle). */
const STARS = (() => {
  const rng = new Rng(4242)
  return Array.from({ length: 160 }, () => ({ x: rng.range(0, ARENA.width), y: rng.range(0, ARENA.height), r: rng.range(0.4, 1.3), a: rng.range(0.2, 0.7) }))
})()

const css = (color: number, alpha = 1) =>
  `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`

export function drawBattle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  battle: TacticalBattle,
  colors: ReadonlyMap<EmpireId, number>,
  selected: ReadonlySet<ShipId>,
  box: { x1: number; y1: number; x2: number; y2: number } | null,
): View {
  const view = fitView(width, height)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#020617'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(view.offsetX, view.offsetY)
  ctx.scale(view.scale, view.scale)

  // The battlefield.
  const glow = ctx.createRadialGradient(ARENA.width / 2, ARENA.height / 2, 50, ARENA.width / 2, ARENA.height / 2, ARENA.width * 0.7)
  glow.addColorStop(0, 'rgba(30, 58, 138, 0.25)')
  glow.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, ARENA.width, ARENA.height)
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)'
  ctx.lineWidth = 1 / view.scale
  ctx.strokeRect(0, 0, ARENA.width, ARENA.height)
  for (const s of STARS) {
    ctx.fillStyle = `rgba(226, 232, 240, ${s.a})`
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Orders of the selected ships.
  ctx.setLineDash([6, 6])
  ctx.lineWidth = 1.2
  for (const u of battle.units) {
    if (!selected.has(u.id) || !u.order) continue
    const target = u.order.kind === 'attack' ? battle.units.find((t) => t.id === (u.order as { target: ShipId }).target) : u.order
    if (!target) continue
    ctx.strokeStyle = u.order.kind === 'attack' ? 'rgba(248, 113, 113, 0.6)' : 'rgba(125, 211, 252, 0.5)'
    ctx.beginPath()
    ctx.moveTo(u.x, u.y)
    ctx.lineTo(target.x, target.y)
    ctx.stroke()
  }
  ctx.setLineDash([])

  // Laser shots.
  for (const shot of battle.shots) {
    ctx.strokeStyle = css(colors.get(shot.owner) ?? 0xffffff, 1 - shot.age / 0.25)
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(shot.x1, shot.y1)
    ctx.lineTo(shot.x2, shot.y2)
    ctx.stroke()
  }

  // Ships.
  for (const u of battle.units) {
    const color = colors.get(u.owner) ?? 0xffffff
    const size = SHIP_SIZE[u.type]
    ctx.save()
    ctx.translate(u.x, u.y)
    if (selected.has(u.id)) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(0, 0, size + 6, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.rotate(u.heading)
    ctx.beginPath()
    ctx.moveTo(size, 0)
    ctx.lineTo(-size * 0.8, size * 0.7)
    ctx.lineTo(-size * 0.45, 0)
    ctx.lineTo(-size * 0.8, -size * 0.7)
    ctx.closePath()
    if (u.damage > 0) {
      ctx.fillStyle = css(color)
      ctx.fill()
    } else {
      // Unarmed ships: outlined.
      ctx.fillStyle = css(color, 0.25)
      ctx.fill()
      ctx.strokeStyle = css(color)
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.restore()
    // Hull bar.
    const share = Math.max(0, u.hull / u.maxHull)
    const barWidth = size * 2.2
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
    ctx.fillRect(u.x - barWidth / 2, u.y - size - 9, barWidth, 3)
    ctx.fillStyle = share > 0.5 ? '#4ade80' : share > 0.25 ? '#facc15' : '#f87171'
    ctx.fillRect(u.x - barWidth / 2, u.y - size - 9, barWidth * share, 3)
  }

  // Explosions.
  for (const blast of battle.blasts) {
    const t = blast.age / 0.8
    ctx.fillStyle = `rgba(251, 191, 36, ${0.6 * (1 - t)})`
    ctx.beginPath()
    ctx.arc(blast.x, blast.y, blast.size * (1 + 2.5 * t), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // The selection box (screen space).
  if (box) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)'
    ctx.fillStyle = 'rgba(125, 211, 252, 0.1)'
    ctx.lineWidth = 1
    const x = Math.min(box.x1, box.x2)
    const y = Math.min(box.y1, box.y2)
    ctx.fillRect(x, y, Math.abs(box.x2 - box.x1), Math.abs(box.y2 - box.y1))
    ctx.strokeRect(x, y, Math.abs(box.x2 - box.x1), Math.abs(box.y2 - box.y1))
  }
  return view
}
