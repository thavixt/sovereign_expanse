// Drawing the 2D ground battle on a canvas: the planet's surface (terrain and buildings),
// tanks, militia, hit bars, selection, orders, shots and explosions.
import { BUILDING_ICON } from '../components/icons'
import type { EmpireId, Terrain } from '../game/types'
import { fitView, type View } from './draw'
import { ARENA } from './engine'
import { GROUND_UNITS, tileCentre, type GroundBattle } from './ground'

const TERRAIN_FILL: Record<Terrain, string> = { plain: '#14352a', ore: '#3d2c12', rough: '#292524' }
const TERRAIN_LINE: Record<Terrain, string> = { plain: '#1f4d3c', ore: '#6b4d1c', rough: '#44403c' }

const css = (color: number, alpha = 1) => `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`

function drawSurface(ctx: CanvasRenderingContext2D, battle: GroundBattle): void {
  const w = ARENA.width / battle.side
  const h = ARENA.height / battle.side
  battle.tiles.forEach((tile, i) => {
    const x = (i % battle.side) * w
    const y = Math.floor(i / battle.side) * h
    ctx.fillStyle = TERRAIN_FILL[tile.terrain]
    ctx.fillRect(x, y, w, h)
    if (tile.terrain === 'rough') {
      // Hatching: slow ground.
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
      ctx.lineWidth = 4
      for (let d = -h; d < w; d += 16) {
        ctx.beginPath()
        ctx.moveTo(x + d, y + h)
        ctx.lineTo(x + d + h, y)
        ctx.stroke()
      }
      ctx.restore()
    }
    ctx.strokeStyle = TERRAIN_LINE[tile.terrain]
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
  })
  // Buildings, faded so the fighting stays readable.
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.font = `${Math.round(Math.min(w, h) * 0.38)}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  battle.tiles.forEach((tile, i) => {
    if (!tile.building) return
    const c = tileCentre(battle, i)
    ctx.fillText(BUILDING_ICON[tile.building], c.x, c.y)
  })
  ctx.restore()
}

export function drawGroundBattle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  battle: GroundBattle,
  colors: ReadonlyMap<EmpireId, number>,
  selected: ReadonlySet<string>,
  box: { x1: number; y1: number; x2: number; y2: number } | null,
): View {
  const view = fitView(width, height)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#020617'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(view.offsetX, view.offsetY)
  ctx.scale(view.scale, view.scale)
  drawSurface(ctx, battle)

  // Orders of the selected units.
  ctx.setLineDash([6, 6])
  ctx.lineWidth = 1.2
  for (const u of battle.units) {
    if (!selected.has(u.id) || !u.order) continue
    const order = u.order
    const target = order.kind === 'attack' ? battle.units.find((t) => t.id === order.target) : order
    if (!target) continue
    ctx.strokeStyle = order.kind === 'attack' ? 'rgba(248, 113, 113, 0.7)' : 'rgba(125, 211, 252, 0.6)'
    ctx.beginPath()
    ctx.moveTo(u.x, u.y)
    ctx.lineTo(target.x, target.y)
    ctx.stroke()
  }
  ctx.setLineDash([])

  // Shots: tank shells are thick tracers, militia fire thin ones.
  for (const shot of battle.shots) {
    ctx.strokeStyle = shot.kind === 'tank' ? `rgba(253, 224, 71, ${1 - shot.age / 0.2})` : css(colors.get(shot.owner) ?? 0xffffff, 1 - shot.age / 0.2)
    ctx.lineWidth = shot.kind === 'tank' ? 3 : 1.2
    ctx.beginPath()
    ctx.moveTo(shot.x1, shot.y1)
    ctx.lineTo(shot.x2, shot.y2)
    ctx.stroke()
  }

  for (const u of battle.units) {
    const color = colors.get(u.owner) ?? 0xffffff
    const size = GROUND_UNITS[u.kind].size
    ctx.save()
    ctx.translate(u.x, u.y)
    if (selected.has(u.id)) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(0, 0, size + 5, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.rotate(u.heading)
    if (u.kind === 'tank') {
      // Hull with tracks, then the turret and its barrel.
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-size, -size * 0.75, size * 2, size * 1.5)
      ctx.fillStyle = css(color)
      ctx.fillRect(-size * 0.85, -size * 0.55, size * 1.7, size * 1.1)
      ctx.fillStyle = css(color, 0.6)
      ctx.beginPath()
      ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(size * 0.3, -1.5, size * 1.1, 3)
    } else {
      ctx.fillStyle = css(color)
      ctx.beginPath()
      ctx.arc(0, 0, size, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(size * 0.4, -1, size, 2)
    }
    ctx.restore()
    const share = Math.max(0, u.hp / u.maxHp)
    const barWidth = size * 2.2
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
    ctx.fillRect(u.x - barWidth / 2, u.y - size - 8, barWidth, 3)
    ctx.fillStyle = share > 0.5 ? '#4ade80' : share > 0.25 ? '#facc15' : '#f87171'
    ctx.fillRect(u.x - barWidth / 2, u.y - size - 8, barWidth * share, 3)
  }

  for (const blast of battle.blasts) {
    const t = blast.age / 0.8
    ctx.fillStyle = `rgba(251, 146, 60, ${0.65 * (1 - t)})`
    ctx.beginPath()
    ctx.arc(blast.x, blast.y, blast.size * (1 + 2 * t), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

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
