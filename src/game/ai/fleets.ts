// AI decisions about fleets: exploring, colonising, defending, attacking and invading.
import { AI_AGGRESSION, AI_BOLD_CREDITS, AI_MIN_ATTACK_RATIO, AI_RETREAT_RATIO, AI_SIEGE_BREAK_RATIO } from '../data/ai'
import { AI_PRIZE_COST } from '../data/megaprojects'
import { TICKS_PER_DAY } from '../data/time'
import { bombardBlocker } from '../combat/bombard'
import { defendingTroops, invasionTroops } from '../combat/combat'
import { findPath } from '../fleets/movement'
import { funds } from '../economy/money'
import { siteAt } from '../megaprojects/sites'
import { isBesieged } from '../state'
import type { AiMemory, Fleet, GameState, PlanetId, SystemId } from '../types'
import { act, canBombardTarget, colonyTargets, contextFor, destinationOf, frontier, isIdle, type AiContext } from './context'
import { colonyStrength, fleetStrength, isWarship } from './strength'

const hopsBetween = (state: GameState, a: SystemId, b: SystemId) => findPath(state.systems, a, b)?.length ?? Infinity

const move = (state: GameState, fleet: Fleet, to: SystemId) =>
  fleet.systemId === to && isIdle(fleet) ? state : act(state, { type: 'moveFleet', empireId: fleet.owner, fleetId: fleet.id, to })

/**
 * Idle scouts go to the nearest uncharted system no other scout is heading for. With nothing
 * left to chart, they keep watch on known enemy colonies from a neighbouring system: close
 * enough to see them, out of reach of their planetary defenses.
 */
export function planScouts(ctx: AiContext): GameState {
  let s = ctx.state
  const claimed = new Set(ctx.fleets.scouts.filter((f) => !isIdle(f)).map(destinationOf))
  const unexplored = frontier(ctx)
  const enemySystems = new Set(Object.values(ctx.memory.colonies).map((c) => c.systemId))
  const lookouts = [
    ...new Set(
      Object.values(ctx.memory.colonies)
        .sort((a, b) => a.tick - b.tick)
        .flatMap((c) => s.systems[c.systemId].neighbours)
        .filter((id) => !enemySystems.has(id) && !ctx.memory.threats[id]),
    ),
  ]
  for (const fleet of ctx.fleets.scouts) {
    if (!isIdle(fleet)) continue
    // Already keeping watch where it is: stay.
    if (unexplored.length === 0 && lookouts.includes(fleet.systemId)) continue
    const options = (unexplored.length > 0 ? unexplored : lookouts).filter((id) => !claimed.has(id) && id !== fleet.systemId)
    const target = options
      .map((id) => ({ id, hops: hopsBetween(s, fleet.systemId, id) }))
      .filter((o) => o.hops < Infinity)
      .sort((a, b) => a.hops - b.hops || a.id.localeCompare(b.id))[0]
    if (!target) continue
    claimed.add(target.id)
    s = move(s, fleet, target.id)
  }
  return s
}

/** Colony ships head for the best planet no other colony ship is heading for, and settle it on arrival. */
export function planColonyShips(ctx: AiContext): GameState {
  let s = ctx.state
  const targets = colonyTargets(ctx)
  const claimed = new Set(ctx.fleets.colonyShips.filter((f) => !isIdle(f)).map(destinationOf))
  for (const fleet of ctx.fleets.colonyShips) {
    if (!isIdle(fleet)) continue
    const here = targets.find((p) => p.systemId === fleet.systemId)
    if (here) {
      s = act(s, { type: 'colonise', empireId: fleet.owner, fleetId: fleet.id, planetId: here.id })
      continue
    }
    const target = targets.find((p) => !claimed.has(p.systemId))
    if (!target) continue
    claimed.add(target.systemId)
    s = move(s, fleet, target.systemId)
  }
  return s
}

/** Estimated strength defending an enemy colony: its defense plus the owner's forces seen nearby. */
function targetStrength(ctx: AiContext, planetId: PlanetId): number {
  const seen = ctx.memory.colonies[planetId]
  const near = new Set([seen.systemId, ...ctx.state.systems[seen.systemId].neighbours])
  const fleets = Object.entries(ctx.memory.threats)
    .filter(([id, t]) => near.has(id as SystemId) && t.owner === seen.owner)
    .reduce((sum, [, t]) => sum + t.strength, 0)
  return colonyStrength(seen.defense) + fleets
}

/** The strength it needs over a target's: its difficulty's ratio, falling as its credits pile up. */
export function attackRatio(ctx: AiContext): number {
  const base = AI_AGGRESSION[ctx.state.options.difficulty].attackRatio
  const wealth = Math.min(1, Math.max(0, funds(ctx.empire)) / AI_BOLD_CREDITS)
  return Math.min(base, base - (base - AI_MIN_ATTACK_RATIO) * wealth)
}

/**
 * Keeps the current target while it is still a known enemy colony and a fleet is on its way
 * there or besieging it; otherwise picks the cheapest one it knows of (so it doesn't wait
 * forever on a target that has grown too strong).
 */
function chooseTarget(ctx: AiContext): PlanetId | null {
  const { memory } = ctx
  const committed = (id: PlanetId) => ctx.fleets.military.some((f) => destinationOf(f) === memory.colonies[id].systemId)
  if (memory.target && memory.colonies[memory.target] && committed(memory.target)) return memory.target
  if (ctx.state.tick / TICKS_PER_DAY < AI_AGGRESSION[ctx.state.options.difficulty].firstAttackDay) return null
  // Cheapest first: little defense, few defenders to outnumber (each needs a share of a transport), close by.
  // A megaproject there makes it well worth the trouble.
  const cost = (id: PlanetId) =>
    (targetStrength(ctx, id) + memory.colonies[id].population + 2 * (ctx.hops.get(memory.colonies[id].systemId) ?? Infinity)) *
    (siteAt(ctx.state, id) ? AI_PRIZE_COST : 1)
  const options = (Object.keys(memory.colonies) as PlanetId[])
    .map((id) => ({ id, cost: cost(id) }))
    .filter((o) => o.cost < Infinity)
    .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))
  return options[0]?.id ?? null
}

const setMemory = (state: GameState, ctx: AiContext, change: Partial<AiMemory>): GameState => ({
  ...state,
  ai: { ...state.ai, [ctx.empire.id]: { ...state.ai[ctx.empire.id], ...change } },
})

/** Merges idle military fleets that share a system into one. */
function mergeMilitary(state: GameState, ctx: AiContext): GameState {
  let s = state
  const bySystem = new Map<SystemId, Fleet[]>()
  for (const fleet of ctx.fleets.military) {
    if (!isIdle(fleet)) continue
    bySystem.set(fleet.systemId, [...(bySystem.get(fleet.systemId) ?? []), fleet])
  }
  for (const fleets of bySystem.values()) {
    const [keep, ...rest] = [...fleets].sort((a, b) => a.id.localeCompare(b.id))
    for (const other of rest) s = act(s, { type: 'mergeFleets', empireId: ctx.empire.id, fleetId: keep.id, otherFleetId: other.id })
  }
  return s
}

/**
 * Warships and transports: gather at the capital, defend threatened colonies, and attack
 * the chosen enemy colony once clearly stronger than it — besiege it, then invade with
 * enough troops. A fleet that finds itself outmatched falls back to the capital.
 */
export function planMilitary(ctxIn: AiContext): GameState {
  let s = mergeMilitary(ctxIn.state, ctxIn)
  let ctx = contextFor(s, ctxIn.empire.id, ctxIn.groundEmpire)
  const aggression = AI_AGGRESSION[s.options.difficulty]
  const ownSystems = new Set(ctx.colonies.map((p) => p.systemId))

  const target = chooseTarget(ctx)
  if (target !== ctx.memory.target) {
    s = setMemory(s, ctx, { target })
    ctx = contextFor(s, ctx.empire.id, ctx.groundEmpire)
  }
  const seen = target ? ctx.memory.colonies[target] : null

  for (const fleet of ctx.fleets.military) {
    if (!isIdle(fleet)) continue
    const current = s.fleets[fleet.id]
    if (!current) continue
    const strength = fleetStrength(s, current)

    // Outmatched where it stands: fall back.
    const threat = ctx.memory.threats[current.systemId]
    if (threat && threat.tick === s.tick && strength < AI_RETREAT_RATIO * threat.strength && current.systemId !== ctx.capital) {
      s = move(s, current, ctx.capital)
      continue
    }

    // At the target with its defenses down and troops enough: invade now, before anything
    // can call the fleet away.
    const atTarget = seen !== null && target !== null && current.systemId === seen.systemId
    if (atTarget) {
      const planet = s.planets[target]
      if (planet.colony && planet.colony.owner !== ctx.empire.id && isBesieged(s, planet) && invasionTroops(current) > defendingTroops(planet)) {
        // Against an empire that fights on the ground in 2D, the battle waits for it.
        const tactical = planet.colony.owner === ctx.groundEmpire
        s = act(s, { type: 'invade', empireId: ctx.empire.id, fleetId: current.id, planetId: target, tactical })
        // Time stands still until it is fought.
        if (tactical) break
        continue
      }
    }

    // Orbital Lances do without troops.
    if (atTarget && current.bombarding !== target && bombardBlocker(s, current, s.planets[target]) === null) {
      s = act(s, { type: 'bombard', empireId: ctx.empire.id, fleetId: current.id, planetId: target })
    }

    // An enemy force in one of its own colony systems (a siege): go and break it if strong
    // enough, since a besieged Shipyard builds nothing. A fleet already there stays and fights.
    const siege = besiegedSystems(ctx).find((b) => strength >= AI_SIEGE_BREAK_RATIO * b.strength)
    if (siege && current.systemId !== siege.systemId) {
      s = move(s, current, siege.systemId)
      continue
    }
    if (siege) continue

    // At the target without enough troops yet: keep up the siege until reinforcements arrive.
    if (atTarget) continue

    // Defend a threatened colony if strong enough.
    const threatenedSystem = [...ctx.threatened]
      .map((id) => ({ id, threat: nearestThreat(ctx, id) }))
      .filter((t) => t.threat > 0 && strength >= 1.2 * t.threat)
      .sort((a, b) => b.threat - a.threat || a.id.localeCompare(b.id))[0]
    if (threatenedSystem && current.systemId !== threatenedSystem.id) {
      s = move(s, current, threatenedSystem.id)
      continue
    }

    // Attack: from one of its colonies (the capital, or one it is guarding), with enough
    // warships, troops and strength.
    if (seen && target && ownSystems.has(current.systemId)) {
      const warships = current.ships.filter((sh) => isWarship(sh.type)).length
      const troopsOk = invasionTroops(current) > seen.population || canBombardTarget(ctx)
      const strongEnough = strength >= attackRatio(ctx) * targetStrength(ctx, target)
      if (warships >= aggression.minAttackShips && troopsOk && strongEnough) {
        s = move(s, current, seen.systemId)
        continue
      }
    }

    // Reinforce a siege in progress with anything idle at the capital, troops included (they
    // are what the siege is waiting for).
    const besieging = seen && ctx.fleets.military.some((f) => f.id !== current.id && destinationOf(f) === seen.systemId)
    if (seen && besieging && current.systemId === ctx.capital && (strength > 0 || invasionTroops(current) > 0)) {
      s = move(s, current, seen.systemId)
      continue
    }

    // Otherwise wait at the capital.
    if (current.systemId !== ctx.capital && !ctx.threatened.has(current.systemId)) s = move(s, current, ctx.capital)
  }
  return s
}

/**
 * Its colony systems with an enemy force in them right now that the colonies can't hold off
 * alone: their defenses are down, or the force is stronger than them. The capital first,
 * then the strongest force. (A raid its planetary defenses can handle doesn't call the fleet home.)
 */
function besiegedSystems(ctx: AiContext): { systemId: SystemId; strength: number }[] {
  const recent = ctx.state.tick - 2 * TICKS_PER_DAY
  const own = [...new Set(ctx.colonies.map((p) => p.systemId))]
  const losing = (systemId: SystemId, strength: number) =>
    ctx.colonies
      .filter((p) => p.systemId === systemId)
      .some((p) => p.colony!.defense <= 0 || colonyStrength(p.colony!.defense) < strength)
  return own
    .map((systemId) => ({ systemId, threat: ctx.memory.threats[systemId] }))
    .filter((b) => b.threat && b.threat.tick >= recent && losing(b.systemId, b.threat.strength))
    .map((b) => ({ systemId: b.systemId, strength: b.threat!.strength }))
    .sort((a, b) => Number(b.systemId === ctx.capital) - Number(a.systemId === ctx.capital) || b.strength - a.strength || a.systemId.localeCompare(b.systemId))
}

/** Strength of the strongest recent enemy force within reach of one of its systems. */
function nearestThreat(ctx: AiContext, systemId: SystemId): number {
  const recent = ctx.state.tick - 10 * TICKS_PER_DAY
  const near = new Set([systemId, ...ctx.state.systems[systemId].neighbours])
  return Object.entries(ctx.memory.threats)
    .filter(([id, t]) => near.has(id as SystemId) && t.tick >= recent)
    .reduce((max, [, t]) => Math.max(max, t.strength), 0)
}

