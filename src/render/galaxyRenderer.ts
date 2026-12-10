// Draws the galaxy map with PixiJS. `update` runs every frame with the current store state,
// redraws only the layers whose inputs changed (compared by reference) and says whether the
// frame needs rendering at all: nothing is drawn while nothing changes.
import { Application, Container, Graphics, Rectangle, Text, TextStyle, TilingSprite, type Texture } from 'pixi.js'
import { STAR_COLORS } from '../game/data/galaxy'
import { fleetSpeed } from '../game/fleets/movement'
import { atWar } from '../game/diplomacy/relations'
import { TICKS_PER_DAY } from '../game/data/time'
import { Rng } from '../game/rng'
import type { Empire, EmpireId, Fleet, FleetId, GameState, Planet, PlanetId, StarSystem, SystemId } from '../game/types'
import { siteOwner, siteShare } from '../game/megaprojects/sites'
import { knowledgeOf, type SystemKnowledge } from '../game/galaxy/visibility'
import type { GameStore } from '../store/gameStore'
import { tickFraction } from '../loop'
import { selectedIds } from '../store/selection'
import { Camera } from './camera'
import type { ScreenBox } from './input'

const LANE_COLOR = 0x64748b
const UNKNOWN_STAR_COLOR = 0x475569
/** Unexplored systems next to charted space: worth sending a scout to. */
const FRONTIER_COLOR = 0xa5b4c8
const SELECTION_COLOR = 0x7dd3fc
const BATTLE_COLOR = 0xf87171
/** Rings marking the ends of a patrol (being picked, or of the selected fleet). */
const PATROL_COLOR = 0xfbbf24
const LABEL_VISIBLE = 0xe2e8f0
const LABEL_EXPLORED = 0x94a3b8
/** Ring segments of planets nobody holds. */
const FREE_PLANET_COLOR = 0x94a3b8
/** Clicks within this many screen px of a star select it. */
const HIT_RADIUS = 20
/** Hit areas grow by this much for taps: a finger is less precise than a mouse. */
const TOUCH_HIT_SCALE = 1.5
/** Fleet marker size (map units at zoom 1; scaled like the stars). Spacing, offset and click area follow it. */
const FLEET_SIZE = 15
/** Opacity of the markers of fleets whose empire is not at war with the player. */
const NEUTRAL_FLEET_ALPHA = 0.4
/** Clicks within this many screen px of a fleet marker select it (fleets win over stars). */
const FLEET_HIT_RADIUS = FLEET_SIZE * 1.4
/** Zoom when a game starts, centred on the homeworld. */
const START_ZOOM = 0.8
/**
 * While zooming, lanes scale with the map instead of being rebuilt every frame: they are
 * redrawn at the right width once the zoom has held still this long (ms), or at once when it
 * has changed by more than LANE_REDRAW_ZOOM since they were drawn.
 */
const LANE_SETTLE_MS = 150
const LANE_REDRAW_ZOOM = 1.25
/** With only pulsing rings animating, the map is drawn at most this often (ms): about 20 fps. */
const ANIMATION_FRAME_MS = 50
/** Keyboard panning speed, in screen px per second (the same at every zoom). */
const KEY_PAN_SPEED = 700

export type PanDirection = 'up' | 'down' | 'left' | 'right'

interface SystemView {
  container: Container
  body: Graphics
  label: Text
  /** What the body and label were last drawn for. */
  drawn: { knowledge: SystemKnowledge; frontier: boolean; owner: number | null; ring: string } | null
}

const labelStyle = new TextStyle({
  fontFamily: 'system-ui, "Segoe UI", sans-serif',
  fontSize: 12,
  fontWeight: '500',
  fill: 0xffffff,
  dropShadow: { color: 0x000000, alpha: 0.9, blur: 3, distance: 0 },
})

/** Owner of each system (its label colour): the empire of its first colony. */
function systemOwners(planets: Record<PlanetId, Planet>): Map<SystemId, EmpireId> {
  const owners = new Map<SystemId, EmpireId>()
  for (const p of Object.values(planets)) if (p.colony && !owners.has(p.systemId)) owners.set(p.systemId, p.colony.owner)
  return owners
}

export class GalaxyRenderer {
  readonly camera = new Camera()
  private readonly app: Application
  private readonly starfield: TilingSprite
  private readonly world = new Container()
  private readonly lanes = new Graphics()
  private readonly systemLayer = new Container()
  private readonly selection = new Graphics()
  private readonly fleetPaths = new Graphics()
  private readonly fleetLayer = new Graphics()
  /** Screen positions of the fleets drawn last frame, for hit testing. */
  private fleetMarkers: { id: FleetId; x: number; y: number }[] = []
  private views = new Map<SystemId, SystemView>()
  private time = 0
  hoveredSystemId: SystemId | null = null
  /** Camera directions held down on the keyboard (see input.ts), e.g. "up". */
  readonly heldPan = new Set<PanDirection>()

  // Inputs of the last redraw, compared by reference.
  private systems: Record<SystemId, StarSystem> | null = null
  private planets: Record<PlanetId, Planet> | null = null
  private player: Empire | null = null
  private knowledgeRef: Empire['knowledge'] | null = null
  private reveal = false
  private zoom = 0
  private owners = new Map<SystemId, EmpireId>()
  private focusNonce = -1
  /** What the last drawn frame showed, to tell whether anything changed since. */
  private drawn = {
    x: NaN,
    y: NaN,
    zoom: NaN,
    width: 0,
    height: 0,
    game: null as GameState | null,
    selectedSystemId: null as SystemId | null,
    selectedFleetId: null as FleetId | null,
    fleetGroup: null as GameStore['fleetGroup'] | null,
    hoveredSystemId: null as SystemId | null,
    revealMap: false,
    patrolPick: null as GameStore['patrolPick'],
  }
  /** Time since the last drawn frame (ms). */
  private sinceDrawn = Infinity
  /** The zoom the lanes were last drawn for, and how long the zoom has held still (ms). */
  private lanesZoom = 0
  private zoomStill = 0

  constructor(app: Application) {
    this.app = app
    this.starfield = new TilingSprite({ texture: this.makeStarfieldTexture(), width: 1, height: 1 })
    app.stage.addChild(this.starfield, this.world)
    this.world.addChild(this.lanes, this.fleetPaths, this.selection, this.systemLayer, this.fleetLayer)
  }

  /** Called every frame. Returns true if the frame changed and must be rendered. */
  update(store: GameStore, deltaMs: number): boolean {
    this.time += deltaMs
    this.sinceDrawn += deltaMs
    const cam = this.camera
    cam.width = this.app.screen.width
    cam.height = this.app.screen.height
    const game = store.game
    if (!game) return false

    if (game.systems !== this.systems) this.rebuild(game)
    if (store.focusRequest && store.focusRequest.nonce !== this.focusNonce) {
      this.focusNonce = store.focusRequest.nonce
      const s = game.systems[store.focusRequest.systemId]
      if (s) cam.target = { x: s.x, y: s.y }
    }
    cam.glide(deltaMs)
    this.panWithKeys(deltaMs)

    this.world.scale.set(cam.zoom)
    this.world.position.set(cam.width / 2 - cam.x * cam.zoom, cam.height / 2 - cam.y * cam.zoom)
    this.starfield.width = cam.width
    this.starfield.height = cam.height
    this.starfield.tilePosition.set(-cam.x * cam.zoom * 0.15, -cam.y * cam.zoom * 0.15)

    const player = game.empires[game.playerId]
    const zoomChanged = cam.zoom !== this.zoom
    this.zoomStill = zoomChanged ? 0 : this.zoomStill + deltaMs
    const knowledgeChanged = player.knowledge !== this.knowledgeRef || store.revealMap !== this.reveal || game.planets !== this.planets
    if (game.planets !== this.planets) this.owners = systemOwners(game.planets)
    this.player = player
    if (knowledgeChanged || zoomChanged) {
      this.knowledgeRef = player.knowledge
      this.reveal = store.revealMap
      this.planets = game.planets
      this.zoom = cam.zoom
      this.drawSystems(game, zoomChanged)
    }
    // Lanes: at once for new knowledge; while zooming only after a big step or once it settles.
    const zoomStep = Math.max(cam.zoom / this.lanesZoom, this.lanesZoom / cam.zoom)
    const lanesStale = this.lanesZoom !== cam.zoom && (zoomStep > LANE_REDRAW_ZOOM || this.zoomStill >= LANE_SETTLE_MS)
    const lanesRedrawn = knowledgeChanged || lanesStale
    if (lanesRedrawn) {
      this.lanesZoom = cam.zoom
      this.drawLanes(game)
    }

    // Anything new since the last drawn frame? Moving fleets glide between ticks, so while time
    // runs they need every frame; pulsing rings alone get a lower frame rate.
    const d = this.drawn
    const changed =
      lanesRedrawn ||
      d.x !== cam.x ||
      d.y !== cam.y ||
      d.zoom !== cam.zoom ||
      d.width !== cam.width ||
      d.height !== cam.height ||
      d.game !== game ||
      d.selectedSystemId !== store.selectedSystemId ||
      d.selectedFleetId !== store.selectedFleetId ||
      d.fleetGroup !== store.fleetGroup ||
      d.hoveredSystemId !== this.hoveredSystemId ||
      d.revealMap !== store.revealMap ||
      d.patrolPick !== store.patrolPick
    const gliding = store.speed > 0 && Object.values(game.fleets).some((f) => f.path.length > 0)
    const pulsing = store.selectedSystemId !== null || store.selectedFleetId !== null || Object.keys(game.battles).length > 0 || game.laneBattles.length > 0 || game.megaprojects.some((m) => m.finishedAt === null)
    if (!changed && !gliding && !(pulsing && this.sinceDrawn >= ANIMATION_FRAME_MS)) return false

    this.drawn = {
      x: cam.x,
      y: cam.y,
      zoom: cam.zoom,
      width: cam.width,
      height: cam.height,
      game,
      selectedSystemId: store.selectedSystemId,
      selectedFleetId: store.selectedFleetId,
      fleetGroup: store.fleetGroup,
      hoveredSystemId: this.hoveredSystemId,
      revealMap: store.revealMap,
      patrolPick: store.patrolPick,
    }
    this.sinceDrawn = 0
    this.drawSelection(game, store.selectedSystemId)
    this.drawPatrol(game, store.selectedFleetId, store.patrolPick)
    this.drawFleets(game, new Set(selectedIds(store)), store.speed > 0 ? tickFraction() : 0)
    return true
  }

  /** The next update draws the frame whatever changed (e.g. after the canvas was resized). */
  invalidate(): void {
    this.drawn = { ...this.drawn, game: null }
  }

  /** Moves the camera while direction keys are held (W = up, so the view scrolls up). */
  private panWithKeys(deltaMs: number): void {
    if (this.heldPan.size === 0) return
    const has = (d: PanDirection) => (this.heldPan.has(d) ? 1 : 0)
    const dx = has('right') - has('left')
    const dy = has('down') - has('up')
    if (dx === 0 && dy === 0) return
    // Same speed diagonally as straight.
    const step = (KEY_PAN_SPEED * Math.min(deltaMs, 100)) / 1000 / Math.hypot(dx, dy)
    // panBy takes a drag delta: dragging the map left moves the view right.
    this.camera.panBy(-dx * step, -dy * step)
  }

  /** The system under a screen point, if any. */
  systemAt(sx: number, sy: number, touch = false): SystemId | null {
    if (!this.systems) return null
    let best: SystemId | null = null
    let bestDist = HIT_RADIUS * (touch ? TOUCH_HIT_SCALE : 1)
    for (const s of Object.values(this.systems)) {
      const p = this.camera.worldToScreen(s.x, s.y)
      const d = Math.hypot(p.x - sx, p.y - sy)
      if (d < bestDist) [best, bestDist] = [s.id, d]
    }
    return best
  }

  /** The fleet marker under a screen point, if any. */
  fleetAt(sx: number, sy: number, touch = false): FleetId | null {
    let best: FleetId | null = null
    let bestDist = FLEET_HIT_RADIUS * (touch ? TOUCH_HIT_SCALE : 1)
    for (const m of this.fleetMarkers) {
      const d = Math.hypot(m.x - sx, m.y - sy)
      if (d < bestDist) [best, bestDist] = [m.id, d]
    }
    return best
  }

  /** The fleets whose markers are in a box on the screen. */
  fleetsIn({ left, top, width, height }: ScreenBox): FleetId[] {
    return this.fleetMarkers.filter((m) => m.x >= left && m.x <= left + width && m.y >= top && m.y <= top + height).map((m) => m.id)
  }

  /** Fleets the player can see: their own, and others in or next to a visible system. */
  private fleetVisible(game: GameState, fleet: Fleet): boolean {
    if (fleet.owner === game.playerId) return true
    if (this.knowledge(fleet.systemId) === 'visible') return true
    return fleet.path.length > 0 && this.knowledge(fleet.path[0]) === 'visible'
  }

  /**
   * Fleet markers (chevrons in the owner's colour) and the routes of the player's moving
   * fleets. Redrawn every frame: fleets move, and positions are interpolated between ticks.
   */
  private drawFleets(game: GameState, selected: ReadonlySet<FleetId>, fraction: number): void {
    const paths = this.fleetPaths.clear()
    const g = this.fleetLayer.clear()
    const scale = this.bodyScale
    const zoom = this.camera.zoom
    const markers: { id: FleetId; x: number; y: number }[] = []
    const dockedCount = new Map<SystemId, number>()
    const dockedIndex = new Map<SystemId, number>()
    const fleets = Object.values(game.fleets).filter((f) => this.fleetVisible(game, f))
    // Fleets fighting on a lane stand still (no interpolation).
    const engaged = new Set(game.laneBattles.flatMap((b) => b.lane.fleetIds))
    for (const f of fleets) if (f.path.length === 0) dockedCount.set(f.systemId, (dockedCount.get(f.systemId) ?? 0) + 1)

    for (const fleet of fleets) {
      const from = game.systems[fleet.systemId]
      let x: number
      let y: number
      let angle = -Math.PI / 2 // docked: pointing up
      if (fleet.path.length === 0) {
        // Docked fleets sit in a row above their star.
        const n = dockedCount.get(fleet.systemId)!
        const i = dockedIndex.get(fleet.systemId) ?? 0
        dockedIndex.set(fleet.systemId, i + 1)
        x = from.x + (i - (n - 1) / 2) * FLEET_SIZE * 1.9 * scale
        y = from.y - (17 + FLEET_SIZE * 1.4) * scale
      } else {
        const to = game.systems[fleet.path[0]]
        const ahead = engaged.has(fleet.id) ? 0 : (fraction * fleetSpeed(fleet, game.empires[fleet.owner])) / TICKS_PER_DAY
        const t = Math.min(1, fleet.progress + ahead)
        x = from.x + (to.x - from.x) * t
        y = from.y + (to.y - from.y) * t
        angle = Math.atan2(to.y - from.y, to.x - from.x)
        if (fleet.owner === game.playerId) {
          // The route ahead: dashes along each remaining lane.
          let [px, py] = [x, y]
          for (const id of fleet.path) {
            const s = game.systems[id]
            this.dashedLine(paths, px, py, s.x, s.y, selected.has(fleet.id) ? 0.85 : 0.35, game.empires[fleet.owner].color)
              ;[px, py] = [s.x, s.y]
          }
        }
      }
      const color = game.empires[fleet.owner].color
      const size = FLEET_SIZE * scale
      // Fleets of empires the player is not at war with are no threat: drawn faded.
      const neutral = fleet.owner !== game.playerId && !atWar(game, fleet.owner, game.playerId)
      const alpha = neutral ? NEUTRAL_FLEET_ALPHA : 1
      const point = (a: number, r: number) => [x + Math.cos(angle + a) * r, y + Math.sin(angle + a) * r]
      g.poly([...point(0, size), ...point(2.5, size * 0.85), ...point(Math.PI, size * 0.25), ...point(-2.5, size * 0.85)])
        .fill({ color, alpha })
        .stroke({ width: 1.2 / zoom, color: 0x020617, alpha: 0.9 * alpha })
      if (selected.has(fleet.id)) {
        const pulse = 0.7 + 0.3 * Math.sin(this.time / 250)
        g.circle(x, y, size * 1.7).stroke({ width: 1.6 / zoom, color: 0xffffff, alpha: pulse })
      }
      const screen = this.camera.worldToScreen(x, y)
      markers.push({ id: fleet.id, x: screen.x, y: screen.y })
    }
    this.fleetMarkers = markers
  }

  private dashedLine(g: Graphics, x1: number, y1: number, x2: number, y2: number, alpha: number, color: number): void {
    const zoom = this.camera.zoom
    const length = Math.hypot(x2 - x1, y2 - y1)
    const dash = 6 / zoom
    const gap = 5 / zoom
    for (let d = 0; d < length; d += dash + gap) {
      const a = d / length
      const b = Math.min(1, (d + dash) / length)
      g.moveTo(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a).lineTo(x1 + (x2 - x1) * b, y1 + (y2 - y1) * b)
    }
    g.stroke({ width: 1.6 / zoom, color, alpha })
  }

  destroy(): void {
    this.starfield.texture.destroy(true)
  }

  private knowledge(id: SystemId): SystemKnowledge {
    return this.reveal ? 'visible' : this.player ? knowledgeOf(this.player, id) : 'unknown'
  }

  /** Star and label size multiplier: stars shrink less than the map when zooming out. */
  private get bodyScale(): number {
    return 1 / Math.sqrt(this.camera.zoom)
  }

  /** New galaxy: one view per system, and reset the camera onto it. */
  private rebuild(game: GameState): void {
    for (const view of this.views.values()) view.container.destroy({ children: true })
    this.views = new Map()
    this.systems = game.systems
    this.knowledgeRef = null // force a redraw
    for (const s of Object.values(game.systems)) {
      const container = new Container()
      container.position.set(s.x, s.y)
      const body = new Graphics()
      const label = new Text({ text: s.name, style: labelStyle, anchor: { x: 0.5, y: 0 } })
      container.addChild(body, label)
      this.systemLayer.addChild(container)
      this.views.set(s.id, { container, body, label, drawn: null })
    }
    const xs = Object.values(game.systems).map((s) => s.x)
    const ys = Object.values(game.systems).map((s) => s.y)
    this.camera.bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
    const home = game.systems[game.empires[game.playerId].homeSystemId]
    this.camera.x = home.x
    this.camera.y = home.y
    this.camera.zoom = START_ZOOM
    this.camera.target = null
  }

  private drawLanes(game: GameState): void {
    const g = this.lanes.clear()
    const width = 1.5 / this.camera.zoom
    for (const [a, b] of game.lanes) {
      const ka = this.knowledge(a)
      const kb = this.knowledge(b)
      if (ka === 'unknown' && kb === 'unknown') continue
      const [sa, sb] = [game.systems[a], game.systems[b]]
      // Lanes into unexplored space are dashed: routes still to chart.
      if (ka === 'unknown' || kb === 'unknown') {
        this.dashedLine(g, sa.x, sa.y, sb.x, sb.y, 0.4, LANE_COLOR)
        continue
      }
      const alpha = ka === 'visible' || kb === 'visible' ? 0.6 : 0.4
      g.moveTo(sa.x, sa.y).lineTo(sb.x, sb.y).stroke({ width, color: LANE_COLOR, alpha })
    }
  }

  /**
   * The ring around a colonised system, split into one arc per planet, starting at the top:
   * each in its holder's colour, faint for planets nobody holds.
   */
  private drawRing(g: Graphics, colors: (number | null)[]): void {
    const radius = 12
    const n = colors.length
    const gap = n > 1 ? 0.22 : 0
    const span = (Math.PI * 2) / n
    colors.forEach((color, i) => {
      const start = -Math.PI / 2 + i * span + gap / 2
      const end = start + span - gap
      g.moveTo(Math.cos(start) * radius, Math.sin(start) * radius)
        .arc(0, 0, radius, start, end)
        .stroke(color === null ? { width: 1.5, color: FREE_PLANET_COLOR, alpha: 0.35 } : { width: 2.2, color, alpha: 0.95 })
    })
  }

  /** Unexplored systems with a lane to a charted one. */
  private frontier(game: GameState): Set<SystemId> {
    const frontier = new Set<SystemId>()
    for (const [a, b] of game.lanes) {
      const ka = this.knowledge(a)
      const kb = this.knowledge(b)
      if (ka === 'unknown' && kb !== 'unknown') frontier.add(a)
      if (kb === 'unknown' && ka !== 'unknown') frontier.add(b)
    }
    return frontier
  }

  /** A dashed circle: the marker of an unexplored frontier system. */
  private dashedRing(g: Graphics, radius: number, color: number): void {
    const dashes = 8
    const span = (Math.PI * 2) / dashes
    for (let i = 0; i < dashes; i++) {
      const start = i * span
      g.moveTo(Math.cos(start) * radius, Math.sin(start) * radius).arc(0, 0, radius, start, start + span * 0.55)
    }
    g.stroke({ width: 1.4, color, alpha: 0.75 })
  }

  private drawSystems(game: GameState, zoomChanged: boolean): void {
    const scale = this.bodyScale
    const frontierIds = this.frontier(game)
    for (const s of Object.values(game.systems)) {
      const view = this.views.get(s.id)!
      const knowledge = this.knowledge(s.id)
      const frontier = frontierIds.has(s.id)
      const ownerId = knowledge === 'visible' ? this.owners.get(s.id) : undefined
      const owner = ownerId ? game.empires[ownerId].color : null
      // The ring: one arc per planet (in orbit order), in the colour of the empire holding it.
      const holders = knowledge === 'visible' ? s.planetIds.map((pid) => game.planets[pid].colony?.owner ?? null) : []
      const ringColors = holders.map((id) => (id ? game.empires[id].color : null))
      const ring = ringColors.join(',')
      if (view.drawn?.knowledge !== knowledge || view.drawn.frontier !== frontier || view.drawn.owner !== owner || view.drawn.ring !== ring) {
        view.drawn = { knowledge, frontier, owner, ring }
        const g = view.body.clear()
        if (knowledge === 'unknown' && frontier) {
          g.circle(0, 0, 13).fill({ color: FRONTIER_COLOR, alpha: 0.06 })
          g.circle(0, 0, 3.5).fill({ color: FRONTIER_COLOR, alpha: 0.95 })
          this.dashedRing(g, 9, FRONTIER_COLOR)
        } else if (knowledge === 'unknown') {
          g.circle(0, 0, 2.5).fill({ color: UNKNOWN_STAR_COLOR, alpha: 0.9 })
        } else {
          const color = STAR_COLORS[s.star]
          g.circle(0, 0, 18).fill({ color, alpha: 0.07 })
          g.circle(0, 0, 10).fill({ color, alpha: 0.16 })
          g.circle(0, 0, 5).fill({ color })
          if (owner !== null) this.drawRing(g, ringColors)
        }
        view.label.visible = knowledge !== 'unknown'
        view.label.tint = owner ?? (knowledge === 'visible' ? LABEL_VISIBLE : LABEL_EXPLORED)
      }
      if (zoomChanged || view.drawn === null) {
        view.body.scale.set(scale)
        view.label.scale.set(1 / this.camera.zoom)
        view.label.position.set(0, 15 * scale)
      }
    }
  }

  private drawSelection(game: GameState, selected: SystemId | null): void {
    const g = this.selection.clear()
    const scale = this.bodyScale
    const width = 1.5 / this.camera.zoom
    // Battles the player can see (in sensor range) or is part of: a pulsing red ring with crossed blades.
    for (const battle of Object.values(game.battles)) {
      const involved = battle.sides.some((side) => side.empireId === game.playerId)
      if (!involved && this.knowledge(battle.systemId) !== 'visible') continue
      const b = game.systems[battle.systemId]
      const pulse = 0.55 + 0.45 * Math.sin(this.time / 180)
      const r = 23 * scale
      g.circle(b.x, b.y, r).stroke({ width: width * 1.6, color: BATTLE_COLOR, alpha: pulse })
      const d = 6 * scale
      const [cx, cy] = [b.x + r * 0.75, b.y - r * 0.75]
      g.moveTo(cx - d, cy - d).lineTo(cx + d, cy + d).moveTo(cx + d, cy - d).lineTo(cx - d, cy + d)
      g.stroke({ width: width * 1.6, color: BATTLE_COLOR, alpha: 0.95 })
    }
    // Megaprojects, seen by everyone: a beacon in the owner's colour. A site's ring fills with its
    // progress and pulses; a machine's is whole and still (a pulse keeps the map redrawing).
    for (const site of game.megaprojects) {
      const ownerId = siteOwner(game, site)
      if (!ownerId) continue
      const s = game.systems[game.planets[site.planetId].systemId]
      const { color } = game.empires[ownerId]
      const done = site.finishedAt !== null
      const r = 28 * scale
      g.circle(s.x, s.y, r).fill({ color, alpha: 0.08 }).stroke({ width, color, alpha: 0.35 })
      const start = -Math.PI / 2
      const alpha = done ? 0.95 : 0.65 + 0.3 * Math.sin(this.time / 350)
      g.moveTo(s.x, s.y - r)
        .arc(s.x, s.y, r, start, start + Math.PI * 2 * Math.min(0.9999, done ? 1 : siteShare(site)))
        .stroke({ width: width * 2.4, color, alpha })
      // A diamond on its left (fleets are drawn above the star).
      const d = 7 * scale
      const cx = s.x - r
      g.poly([cx, s.y - d, cx + d, s.y, cx, s.y + d, cx - d, s.y]).fill({ color, alpha: done ? 1 : 0.5 }).stroke({ width, color: 0xffffff, alpha: 0.9 })
    }
    // Battles on hyperlanes: a smaller pulsing ring where the fleets met.
    for (const battle of game.laneBattles) {
      const [lo, hi] = battle.lane.systems
      const involved = battle.sides.some((side) => side.empireId === game.playerId) || battle.lane.fleetIds.some((id) => game.fleets[id]?.owner === game.playerId)
      if (!involved && this.knowledge(lo) !== 'visible' && this.knowledge(hi) !== 'visible') continue
      const [a, b] = [game.systems[lo], game.systems[hi]]
      const x = a.x + (b.x - a.x) * battle.lane.at
      const y = a.y + (b.y - a.y) * battle.lane.at
      const pulse = 0.55 + 0.45 * Math.sin(this.time / 180)
      g.circle(x, y, 15 * scale).stroke({ width: width * 1.6, color: BATTLE_COLOR, alpha: pulse })
    }
    if (this.hoveredSystemId && this.hoveredSystemId !== selected) {
      const h = game.systems[this.hoveredSystemId]
      g.circle(h.x, h.y, 17 * scale).stroke({ width, color: SELECTION_COLOR, alpha: 0.35 })
    }
    if (selected) {
      const s = game.systems[selected]
      const pulse = 0.65 + 0.35 * Math.sin(this.time / 300)
      g.circle(s.x, s.y, 18 * scale).stroke({ width: width * 1.4, color: SELECTION_COLOR, alpha: pulse })
    }
  }

  /**
   * Patrol ends, drawn over the selection layer (after drawSelection cleared it): the first
   * system picked while picking a patrol, both ends of the selected fleet's patrol, or
   * the post it defends.
   */
  private drawPatrol(game: GameState, selectedFleetId: FleetId | null, pick: GameStore['patrolPick']): void {
    const fleet = selectedFleetId ? game.fleets[selectedFleetId] : undefined
    const ends = pick ? (pick.first ? [pick.first] : []) : fleet?.owner !== game.playerId ? [] : fleet.patrol ? fleet.patrol.systems : fleet.guard ? [fleet.guard.post] : []
    if (ends.length === 0) return
    const g = this.selection
    const scale = this.bodyScale
    const width = 1.5 / this.camera.zoom
    for (const id of ends) {
      const s = game.systems[id]
      g.circle(s.x, s.y, 21 * scale).stroke({ width: width * 1.4, color: PATROL_COLOR, alpha: 0.85 })
    }
  }

  /** A tile of faint background stars (fixed seed, so it looks the same every game). */
  private makeStarfieldTexture(): Texture {
    const size = 512
    const rng = new Rng(20261129)
    const g = new Graphics()
    g.rect(0, 0, size, size).fill({ color: 0x020617 })
    for (let i = 0; i < 260; i++) {
      const r = rng.chance(0.08) ? rng.range(0.9, 1.4) : rng.range(0.35, 0.8)
      const color = rng.pick([0xffffff, 0xcbd5e1, 0xbfdbfe, 0xfde68a])
      g.circle(rng.range(0, size), rng.range(0, size), r).fill({ color, alpha: rng.range(0.25, 0.8) })
    }
    const texture = this.app.renderer.generateTexture({ target: g, frame: new Rectangle(0, 0, size, size) })
    g.destroy()
    return texture
  }
}
