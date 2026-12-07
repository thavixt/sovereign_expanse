// The 2D ship battle (when "Simulated fleet battles" is off). A small real-time simulation
// that runs in the UI, outside the game's deterministic simulation: the player gives orders,
// the computer steers everyone else, and the final hull of each ship goes back to the game
// as a 'resolveBattle' command. For speed it updates its own objects in place.
import { damageAgainst, SHIPS } from '../game/data/ships'
import { maxHull, shipAttack, shipSpeed } from '../game/modifiers'
import { atWar, pairKey } from '../game/relations'
import { fleetsAt } from '../game/state'
import type { EmpireId, GameState, ShipId, ShipType, SystemId } from '../game/types'

/** The battlefield, in its own units (the view scales it to the screen). */
export const ARENA = { width: 1200, height: 720 } as const

/** Ship speed on the battlefield: units per second per lane-per-day. */
const SPEED_SCALE = 400
/** Seconds between shots. */
const FIRE_INTERVAL = 1
/** Damage per shot, as a share of the ship's daily attack in the simulated battles. */
const DAMAGE_PER_SHOT = 0.6
/** Weapon range by ship type (unarmed ships have none). */
const RANGE: Partial<Record<ShipType, number>> = { frigate: 230, destroyer: 240, cruiser: 270, monitor: 250, battleship: 300 }
/** Unarmed ships keep at least this far from armed enemies. */
const FLEE_DISTANCE = 320
/** Ships closer than this push each other apart. */
const SPACING = 26
/** Size of each ship type on screen (radius). */
export const SHIP_SIZE: Record<ShipType, number> = {
  scout: 8,
  colonyShip: 12,
  frigate: 11,
  destroyer: 12,
  cruiser: 16,
  monitor: 16,
  battleship: 21,
  troopTransport: 11,
  suicideBomber: 8,
  planetCracker: 18,
}

export type Order = { kind: 'move'; x: number; y: number } | { kind: 'hold'; x: number; y: number } | { kind: 'attack'; target: ShipId }

export interface Unit {
  id: ShipId
  owner: EmpireId
  type: ShipType
  x: number
  y: number
  /** Facing, in radians (0 = right). */
  heading: number
  hull: number
  maxHull: number
  /** Damage per shot, before its bonus against the target's size (SHIPS[…].damageVs). */
  damage: number
  range: number
  speed: number
  cooldown: number
  /** The player's order; computer-steered units (and idle player units) have none. */
  order: Order | null
}

export interface Shot {
  x1: number
  y1: number
  x2: number
  y2: number
  owner: EmpireId
  age: number
}

export interface Blast {
  x: number
  y: number
  size: number
  age: number
}

export type BattleEnd = 'victory' | 'defeat' | 'draw'

export interface TacticalBattle {
  systemId: SystemId
  playerId: EmpireId
  /** Pairs of empires here at war with each other (`pairKey`): only they fight. */
  wars: string[]
  units: Unit[]
  /** Ships destroyed so far (they keep hull 0 in the result). */
  destroyed: Unit[]
  shots: Shot[]
  blasts: Blast[]
  time: number
  ended: BattleEnd | null
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Sets up the battle from the ships stopped in the system: the player's on the left, each
 * other empire's in its own group on the right, armed ships in front.
 */
export function createBattle(state: GameState, systemId: SystemId): TacticalBattle {
  const present = new Map<EmpireId, { id: ShipId; type: ShipType; hull: number }[]>()
  for (const fleet of fleetsAt(state, systemId)) {
    const list = present.get(fleet.owner) ?? []
    list.push(...fleet.ships)
    present.set(fleet.owner, list)
  }
  // Only empires at war with someone here take part (a bystander at peace with all stays out).
  const owners = [...present.keys()]
  const wars = owners.flatMap((a) => owners.filter((b) => a < b && atWar(state, a, b)).map((b) => pairKey(a, b)))
  const byOwner = new Map([...present].filter(([id]) => owners.some((other) => atWar(state, id, other))))
  const playerId = state.playerId
  const others = [...byOwner.keys()].filter((id) => id !== playerId)
  const units: Unit[] = []
  const place = (owner: EmpireId, ships: { id: ShipId; type: ShipType; hull: number }[], x0: number, y0: number, y1: number, facing: number) => {
    // Armed ships in the front column (towards the enemy), the rest behind.
    const sorted = [...ships].sort((a, b) => Number(SHIPS[b.type].attack > 0) - Number(SHIPS[a.type].attack > 0) || a.id.localeCompare(b.id))
    const perColumn = Math.max(1, Math.floor((y1 - y0) / 40))
    const empire = state.empires[owner]
    sorted.forEach((ship, i) => {
      const column = Math.floor(i / perColumn)
      const row = i % perColumn
      const inColumn = Math.min(perColumn, sorted.length - column * perColumn)
      const spacing = (y1 - y0) / inColumn
      units.push({
        id: ship.id,
        owner,
        type: ship.type,
        x: x0 - Math.cos(facing) * column * 45,
        y: y0 + spacing * (row + 0.5),
        heading: facing,
        hull: ship.hull,
        maxHull: maxHull(ship.type, empire),
        damage: shipAttack(ship.type, empire) * DAMAGE_PER_SHOT,
        range: RANGE[ship.type] ?? 0,
        speed: shipSpeed(ship.type, empire) * SPEED_SCALE,
        cooldown: FIRE_INTERVAL * (0.3 + 0.7 * (i % 3) / 3),
        order: null,
      })
    })
  }
  place(playerId, byOwner.get(playerId) ?? [], 240, 80, ARENA.height - 80, 0)
  others.forEach((owner, i) => {
    const band = (ARENA.height - 120) / others.length
    place(owner, byOwner.get(owner)!, ARENA.width - 240, 60 + band * i, 60 + band * (i + 1), Math.PI)
  })
  return { systemId, playerId, wars, units, destroyed: [], shots: [], blasts: [], time: 0, ended: null }
}

const isArmed = (u: Unit) => u.damage > 0
const hostile = (battle: TacticalBattle, a: Unit, b: Unit) => a.owner !== b.owner && battle.wars.includes(pairKey(a.owner, b.owner))

function nearestHostile(battle: TacticalBattle, unit: Unit, onlyArmed = false): Unit | null {
  let best: Unit | null = null
  let bestDist = Infinity
  for (const other of battle.units) {
    if (!hostile(battle, unit, other) || (onlyArmed && !isArmed(other))) continue
    const d = dist(unit, other)
    if (d < bestDist) [best, bestDist] = [other, d]
  }
  return best
}

/** Moves a unit towards a point (or away from it, with a negative step), turning to face where it goes. */
function steer(unit: Unit, x: number, y: number, step: number): void {
  const d = Math.hypot(x - unit.x, y - unit.y)
  if (d < 1e-6) return
  const move = Math.min(Math.abs(step), d) * Math.sign(step)
  unit.heading = Math.atan2(y - unit.y, x - unit.x) + (step < 0 ? Math.PI : 0)
  unit.x += ((x - unit.x) / d) * move
  unit.y += ((y - unit.y) / d) * move
}

/** Advances the battle by `dt` seconds. */
export function updateBattle(battle: TacticalBattle, dt: number): void {
  if (battle.ended) return
  battle.time += dt
  const byId = new Map(battle.units.map((u) => [u.id, u]))

  for (const unit of battle.units) {
    const step = unit.speed * dt
    const order = unit.order
    // Who to shoot at: the ordered target, else the nearest enemy.
    let target: Unit | null = order?.kind === 'attack' ? (byId.get(order.target) ?? null) : null
    if (target && !hostile(battle, unit, target)) target = null
    if (order?.kind === 'attack' && !target) unit.order = null
    target ??= nearestHostile(battle, unit)

    if (order?.kind === 'move') {
      steer(unit, order.x, order.y, step)
      if (dist(unit, order) < 4) unit.order = { kind: 'hold', x: order.x, y: order.y }
    } else if (order?.kind === 'hold') {
      // Stays put and fires at whatever comes in range.
    } else if (!isArmed(unit)) {
      // Unarmed ships keep out of reach.
      const threat = nearestHostile(battle, unit, true)
      if (threat && dist(unit, threat) < FLEE_DISTANCE) steer(unit, threat.x, threat.y, -step)
    } else if (target && dist(unit, target) > unit.range * 0.85) {
      steer(unit, target.x, target.y, step)
    } else if (target) {
      unit.heading = Math.atan2(target.y - unit.y, target.x - unit.x)
    }

    // Fire at the target if in range, else at anything in range.
    unit.cooldown -= dt
    if (isArmed(unit) && unit.cooldown <= 0) {
      const inRange = target && dist(unit, target) <= unit.range ? target : nearestInRange(battle, unit)
      if (inRange) {
        inRange.hull -= unit.damage * damageAgainst(unit.type, inRange.type)
        battle.shots.push({ x1: unit.x, y1: unit.y, x2: inRange.x, y2: inRange.y, owner: unit.owner, age: 0 })
        unit.cooldown = FIRE_INTERVAL
      }
    }
  }

  // Keep ships apart and inside the battlefield.
  for (const a of battle.units) {
    for (const b of battle.units) {
      if (a === b) continue
      const d = dist(a, b)
      const min = SPACING + (SHIP_SIZE[a.type] + SHIP_SIZE[b.type]) / 3
      if (d > 0 && d < min) {
        const push = ((min - d) / d) * 0.5
        a.x += (a.x - b.x) * push * 0.5
        a.y += (a.y - b.y) * push * 0.5
      }
    }
    a.x = Math.max(20, Math.min(ARENA.width - 20, a.x))
    a.y = Math.max(20, Math.min(ARENA.height - 20, a.y))
  }

  // Wrecks.
  for (const unit of battle.units) {
    if (unit.hull <= 0) {
      battle.blasts.push({ x: unit.x, y: unit.y, size: SHIP_SIZE[unit.type], age: 0 })
      battle.destroyed.push({ ...unit, hull: 0 })
    }
  }
  battle.units = battle.units.filter((u) => u.hull > 0)

  // Effects fade.
  for (const shot of battle.shots) shot.age += dt
  for (const blast of battle.blasts) blast.age += dt
  battle.shots = battle.shots.filter((s) => s.age < 0.25)
  battle.blasts = battle.blasts.filter((b) => b.age < 0.8)

  battle.ended = endOf(battle)
}

function nearestInRange(battle: TacticalBattle, unit: Unit): Unit | null {
  const nearest = nearestHostile(battle, unit)
  return nearest && dist(unit, nearest) <= unit.range ? nearest : null
}

/** Over when the player has no ships left, no enemy ships are left, or nobody can shoot. */
function endOf(battle: TacticalBattle): BattleEnd | null {
  const mine = battle.units.filter((u) => u.owner === battle.playerId)
  const theirs = battle.units.filter((u) => battle.wars.includes(pairKey(u.owner, battle.playerId)))
  if (mine.length === 0) return theirs.length === 0 ? 'draw' : 'defeat'
  if (theirs.length === 0) return 'victory'
  // Both sides still have ships: it goes on while anyone can shoot (an armed side hunts
  // down unarmed ships, and different enemy empires fight each other too).
  return battle.units.some(isArmed) ? null : 'draw'
}

/** Player orders for some of their ships: move to a point (spread around it), or attack a ship. */
export function orderMove(battle: TacticalBattle, ids: readonly ShipId[], x: number, y: number): void {
  const units = battle.units.filter((u) => ids.includes(u.id) && u.owner === battle.playerId)
  const side = Math.ceil(Math.sqrt(units.length))
  units.forEach((u, i) => {
    const dx = ((i % side) - (side - 1) / 2) * 34
    const dy = (Math.floor(i / side) - (side - 1) / 2) * 34
    u.order = { kind: 'move', x: Math.max(20, Math.min(ARENA.width - 20, x + dx)), y: Math.max(20, Math.min(ARENA.height - 20, y + dy)) }
  })
}

export function orderAttack(battle: TacticalBattle, ids: readonly ShipId[], target: ShipId): void {
  for (const u of battle.units) if (ids.includes(u.id) && u.owner === battle.playerId && isArmed(u)) u.order = { kind: 'attack', target }
}

/** Fights the rest of the battle out with every ship on its own (for "Auto-resolve"). */
export function autoResolve(battle: TacticalBattle, maxSeconds = 600): void {
  for (const u of battle.units) u.order = null
  while (!battle.ended && battle.time < maxSeconds) updateBattle(battle, 0.1)
  if (!battle.ended) battle.ended = 'draw'
}

/** The battle's result for the game: final hull of every ship that took part (0 = destroyed). */
export function battleResult(battle: TacticalBattle): Record<ShipId, number> {
  const hulls: Record<ShipId, number> = {}
  for (const u of battle.destroyed) hulls[u.id] = 0
  for (const u of battle.units) hulls[u.id] = Math.max(0, u.hull)
  return hulls
}

/** The unit under a battlefield point, if any. */
export function unitAt(battle: TacticalBattle, x: number, y: number): Unit | null {
  let best: Unit | null = null
  let bestDist = Infinity
  for (const u of battle.units) {
    const d = dist(u, { x, y })
    if (d <= SHIP_SIZE[u.type] + 8 && d < bestDist) [best, bestDist] = [u, d]
  }
  return best
}
