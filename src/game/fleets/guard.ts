// Defending an area: a standing order for a fleet to guard its post and what is near it. Once
// a day it decides for itself where to be: it fights what it can beat, falls back from what it
// can't, goes for repairs, retakes lost colonies (an option), and otherwise returns to its post.
// Like the AI, it knows only what its empire sees. It moves fleets directly: a move order would
// end the standing order.
import { colonyStrength, fleetsStrength, fleetStrength, isWarship } from '../ai/strength'
import { bombardBlocker, orderBombard } from '../combat/bombard'
import { defendingTroops, invasionTroops } from '../combat/combat'
import { applyCommand } from '../commands'
import { GUARD_ATTACK_RATIO, GUARD_RANGE, GUARD_REPAIR, GUARD_RETREAT_RATIO } from '../data/guard'
import { atWar } from '../diplomacy/relations'
import { maxHull, modifiersOf } from '../economy/modifiers'
import { hopDistances, systemsInRange } from '../galaxy/graph'
import { coloniesOf, isDocked, withFleet } from '../state'
import type { EmpireId, Fleet, GameState, Planet, SystemId } from '../types'
import { routeTo } from './movement'

/** What an empire sees that its defending fleets decide by. */
interface View {
  state: GameState
  empireId: EmpireId
  /** Strength of the enemy fleets in sight, by system (those in flight: where they arrive next). */
  enemies: Map<SystemId, number>
  /** Systems of its own colonies, and of those with a Shipyard. */
  own: Set<SystemId>
  shipyards: Set<SystemId>
}

const sees = (state: GameState, empireId: EmpireId, systemId: SystemId) => state.empires[empireId].knowledge[systemId] === 'visible'

function viewOf(state: GameState, empireId: EmpireId): View {
  const groups = new Map<SystemId, Map<EmpireId, Fleet[]>>()
  for (const fleet of Object.values(state.fleets)) {
    if (!atWar(state, empireId, fleet.owner) || !fleet.ships.some((s) => isWarship(s.type))) continue
    const next = fleet.path[0]
    const at = next && sees(state, empireId, next) ? next : fleet.systemId
    if (!sees(state, empireId, at)) continue
    const here = groups.get(at) ?? new Map<EmpireId, Fleet[]>()
    here.set(fleet.owner, [...(here.get(fleet.owner) ?? []), fleet])
    groups.set(at, here)
  }
  const enemies = new Map<SystemId, number>()
  for (const [at, owners] of groups) enemies.set(at, [...owners.values()].reduce((sum, fleets) => sum + fleetsStrength(state, fleets), 0))
  const colonies = coloniesOf(state, empireId)
  return {
    state,
    empireId,
    enemies,
    own: new Set(colonies.map((p) => p.systemId)),
    shipyards: new Set(colonies.filter((p) => p.surface.some((t) => t.building === 'shipyard')).map((p) => p.systemId)),
  }
}

/** The colonies an empire has lost and could get back now: to an empire it is at war with, as far as it knows. */
export function lostColonies(state: GameState, empireId: EmpireId): Planet[] {
  return Object.entries(state.lostColonies ?? {}).flatMap(([planetId, byLoser]) => {
    const planet = state.planets[planetId as Planet['id']]
    const taker = byLoser?.[empireId]
    if (!taker || planet.ruin) return []
    // In sight it is as it is; otherwise it is taken to be as it was.
    const holder = sees(state, empireId, planet.systemId) ? planet.colony?.owner : taker
    return holder && holder !== empireId && atWar(state, empireId, holder) ? [planet] : []
  })
}

/** Whether the fleet could take the colony: strong enough for what guards it, and with troops or lances for its people. */
function canRetake(view: View, fleet: Fleet, planet: Planet, strength: number): boolean {
  const { state, empireId } = view
  const troops = invasionTroops(fleet)
  const { lances } = modifiersOf(state.empires[empireId])
  if (!sees(state, empireId, planet.systemId)) return troops > 0 || lances
  if ((view.enemies.get(planet.systemId) ?? 0) + colonyStrength(planet.colony!.defense) > strength * GUARD_ATTACK_RATIO) return false
  return troops > defendingTroops(planet) || (lances && !modifiersOf(state.empires[planet.colony!.owner]).lanceProof)
}

/** Where a defending fleet should be now (see docs/FLEETS.md for the rules, in this order). */
function goalOf(view: View, fleet: Fleet): SystemId {
  const { state, enemies, own } = view
  const { post, retake } = fleet.guard!
  const empire = state.empires[fleet.owner]
  const strength = fleetStrength(state, fleet)
  const here = fleet.path[0] && fleet.progress > 0 ? fleet.path[0] : fleet.systemId
  const stopped = isDocked(fleet)
  const hops = hopDistances(state.systems, here)
  const nearest = (ids: Iterable<SystemId>): SystemId | null =>
    [...ids].sort((a, b) => (hops.get(a) ?? Infinity) - (hops.get(b) ?? Infinity) || a.localeCompare(b))[0] ?? null
  const enemyAt = (id: SystemId) => enemies.get(id) ?? 0
  const beats = (id: SystemId) => enemyAt(id) <= strength * GUARD_ATTACK_RATIO
  const safe = (ids: Iterable<SystemId>) => [...ids].filter(beats)
  const refuge = () => nearest(safe(own)) ?? here

  // An armed enemy here: fight, unless it is far too strong.
  if (stopped && enemyAt(here) > 0) return enemyAt(here) > strength * GUARD_RETREAT_RATIO ? refuge() : here

  // Repairs.
  const hull = fleet.ships.reduce((n, s) => n + s.hull, 0) / fleet.ships.reduce((n, s) => n + maxHull(s.type, empire), 0)
  const repairing = stopped && view.shipyards.has(here) && hull < GUARD_REPAIR.until
  if (hull < GUARD_REPAIR.below || repairing) {
    const yard = nearest(safe(view.shipyards))
    if (yard) return yard
  }

  // Enemies in the area that it can beat: those at its empire's colonies first. Not at their own.
  const area = systemsInRange(state, [post], GUARD_RANGE)
  const enemyColony = (id: SystemId) =>
    state.systems[id].planetIds.some((pid) => {
      const owner = state.planets[pid].colony?.owner
      return owner !== undefined && atWar(state, fleet.owner, owner)
    })
  const targets = [...enemies.keys()].filter((id) => area.has(id) && beats(id) && !enemyColony(id))
  const target = nearest(targets.filter((id) => own.has(id))) ?? nearest(targets)
  if (target) return target

  // Lost colonies in the area.
  if (retake) {
    const lost = nearest(lostColonies(state, fleet.owner).filter((p) => area.has(p.systemId) && canRetake(view, fleet, p, strength)).map((p) => p.systemId))
    if (lost) return lost
  }
  return beats(post) ? post : refuge()
}

/** At a lost colony that is besieged: land the troops if there are enough, or else bombard it. */
function takeColony(state: GameState, fleet: Fleet, groundEmpire: EmpireId | null): GameState {
  for (const planet of lostColonies(state, fleet.owner)) {
    if (planet.systemId !== fleet.systemId) continue
    if (invasionTroops(fleet) > defendingTroops(planet)) {
      const tactical = groundEmpire !== null && (fleet.owner === groundEmpire || planet.colony?.owner === groundEmpire)
      const s = applyCommand(state, { type: 'invade', empireId: fleet.owner, fleetId: fleet.id, planetId: planet.id, tactical })
      if (s !== state) return s
    }
    if (fleet.bombarding !== planet.id && bombardBlocker(state, fleet, planet) === null) return orderBombard(state, fleet, planet.id)
  }
  return state
}

/**
 * Daily, after the AI: defending fleets move where they should be, and take lost colonies.
 * `groundEmpire` fights its ground battles in 2D (see step.ts).
 */
export function dailyGuards(state: GameState, groundEmpire: EmpireId | null = null): GameState {
  let s = state
  const views = new Map<EmpireId, View>()
  for (const { id } of Object.values(state.fleets)) {
    const fleet = s.fleets[id]
    if (!fleet?.guard) continue
    // Fighting on a lane, or waiting for a 2D battle: it can't go anywhere.
    if (s.laneBattles.some((b) => b.lane.fleetIds.includes(id))) continue
    if (isDocked(fleet) && s.pendingBattles.includes(fleet.systemId)) continue
    if (s.pendingInvasions.some((p) => p.fleetId === id)) continue
    // Its warships are gone: nothing left to defend with.
    if (!fleet.ships.some((ship) => isWarship(ship.type))) {
      s = withFleet(s, { ...fleet, guard: null })
      continue
    }
    const view = views.get(fleet.owner) ?? viewOf(s, fleet.owner)
    views.set(fleet.owner, view)
    const goal = goalOf({ ...view, state: s }, fleet)
    const destination = fleet.path.at(-1) ?? fleet.systemId
    if (goal !== destination) {
      const route = routeTo(s, fleet, goal)
      if (route) s = withFleet(s, { ...fleet, ...route, bombarding: null })
    } else if (isDocked(fleet) && fleet.guard.retake) s = takeColony(s, fleet, groundEmpire)
  }
  return s
}
