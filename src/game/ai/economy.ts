// AI decisions about research, buildings and ships.
import {
  AI_AGGRESSION,
  AI_CREDITS_PER_EXTRA_WARSHIP,
  AI_ALLOY_RESERVE,
  AI_ALLOYS_PER_CREDIT,
  AI_BATTERIES_WHEN_THREATENED,
  AI_CREDIT_RESERVE,
  AI_MAX_COLONIES,
  AI_MIN_INCOME,
  AI_RESEARCH_ORDER,
  AI_SCOUTS,
  AI_SHIP_QUEUE,
  AI_SHIPYARDS,
} from '../data/ai'
import { BUILDINGS } from '../data/buildings'
import { TROOPS_PER_TRANSPORT, DEFENDERS_PER_POP } from '../data/combat'
import { SHIPS } from '../data/ships'
import { colonyReport, empireReport } from '../economy'
import { researchBlocker } from '../research'
import type { BuildingType, GameState, Planet, ShipType } from '../types'
import { act, colonyTargets, contextFor, frontier, type AiContext } from './context'
import { isWarship } from './strength'

const canAfford = (ctx: AiContext, cost: { credits: number; alloys: number }) =>
  ctx.state.empires[ctx.empire.id].credits - cost.credits >= AI_CREDIT_RESERVE &&
  ctx.state.empires[ctx.empire.id].alloys - cost.alloys >= AI_ALLOY_RESERVE

/** Always have a research project: the first available one in AI_RESEARCH_ORDER. */
export function planResearch(ctx: AiContext): GameState {
  if (ctx.empire.researching) return ctx.state
  const tech = AI_RESEARCH_ORDER.find((t) => researchBlocker(ctx.empire, t) === null)
  return tech ? act(ctx.state, { type: 'setResearch', empireId: ctx.empire.id, tech }) : ctx.state
}

/** What one colony should build next, or null to wait. */
function chooseBuilding(ctx: AiContext, planet: Planet): BuildingType | null {
  const { state, empire } = ctx
  const report = colonyReport(state, planet)
  const income = empireReport(state, empire.id)
  const colony = planet.colony!
  const count = (b: BuildingType) =>
    planet.surface.filter((t) => t.building === b).length + colony.construction.filter((o) => o.building === b).length
  const queuedJobs = colony.construction.filter((o) => BUILDINGS[o.building].workers > 0).length
  const freeWorkers = report.workers - report.jobs - queuedJobs

  if (ctx.threatened.has(planet.systemId) && count('defenseBattery') < AI_BATTERIES_WHEN_THREATENED) return 'defenseBattery'
  if (income.credits < AI_MIN_INCOME) return 'tradeHub'
  if (freeWorkers <= 0) return colony.population >= report.housing - 0.5 ? 'habitatDome' : null
  const colonies = ctx.colonies.length
  if (income.research < colonies) return 'researchLab'
  // A second Shipyard, at a sizeable colony, once the empire has grown.
  const shipyards = ctx.colonies.reduce((n, p) => {
    const c = state.planets[p.id]
    return n + c.surface.filter((t) => t.building === 'shipyard').length + (c.colony?.construction.filter((o) => o.building === 'shipyard').length ?? 0)
  }, 0)
  if (shipyards < AI_SHIPYARDS && colonies >= 3 && colony.population >= 4 && count('shipyard') === 0) return 'shipyard'
  // Credits pay for almost everything (and all upkeep), alloys only for the build itself:
  // keep alloys from piling up while credits run short.
  const stock = state.empires[empire.id]
  const short = (credits: number, alloys: number) => credits < alloys * AI_ALLOYS_PER_CREDIT
  if (short(income.credits, income.alloys) || short(stock.credits, stock.alloys)) return 'tradeHub'
  if (income.research < 2 * colonies) return 'researchLab'
  return 'mine'
}

/** A free tile for the building: ore for mines, plain for the rest (either if that's all there is). */
function freeTile(planet: Planet, building: BuildingType): number | null {
  const queued = new Set(planet.colony!.construction.map((o) => o.tile))
  const free = (terrain: 'plain' | 'ore') =>
    planet.surface.findIndex((t, i) => t.terrain === terrain && !t.building && !queued.has(i))
  const first = building === 'mine' ? free('ore') : free('plain')
  if (first >= 0) return first
  const other = building === 'mine' ? free('plain') : free('ore')
  return other >= 0 ? other : null
}

/** Each colony with an empty construction queue starts one building, if it can afford it. */
export function planConstruction(ctx: AiContext): GameState {
  let s = ctx.state
  for (const planet of ctx.colonies) {
    const current = s.planets[planet.id]
    if (!current.colony || current.colony.construction.length > 0) continue
    const building = chooseBuilding({ ...ctx, state: s }, current)
    if (!building || !canAfford({ ...ctx, state: s }, BUILDINGS[building])) continue
    const tile = freeTile(current, building)
    if (tile === null) continue
    s = act(s, { type: 'build', empireId: ctx.empire.id, planetId: planet.id, tile, building })
  }
  return s
}

/** Troop Transports needed to take the target colony as last seen (with one to spare). */
export function transportsNeeded(ctx: AiContext): number {
  const target = ctx.memory.target && ctx.memory.colonies[ctx.memory.target]
  if (!target) return 0
  return Math.ceil((target.population * DEFENDERS_PER_POP + 1) / TROOPS_PER_TRANSPORT) + 1
}

/** Warships it may have at most, for its difficulty and size. */
export const warshipCap = (ctx: AiContext): number => {
  const a = AI_AGGRESSION[ctx.state.options.difficulty]
  // Money in hand buys more: a war chest is no use unspent.
  const extra = Math.min(a.warships, Math.floor(Math.max(0, ctx.empire.credits) / AI_CREDITS_PER_EXTRA_WARSHIP))
  return a.warships + a.warshipsPerColony * ctx.colonies.length + extra
}

/** What a shipyard with an empty queue should build next, or null. */
function chooseShip(ctx: AiContext): ShipType | null {
  const { state, empire } = ctx
  const counts: Partial<Record<ShipType, number>> = {}
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner === empire.id) for (const ship of fleet.ships) counts[ship.type] = (counts[ship.type] ?? 0) + 1
  }
  for (const p of ctx.colonies) for (const o of state.planets[p.id].colony!.shipQueue) counts[o.ship] = (counts[o.ship] ?? 0) + 1
  const warships = (counts.frigate ?? 0) + (counts.cruiser ?? 0)
  const income = empireReport(state, empire.id).credits
  const warship: ShipType = researchBlocker(empire, 'cruiserDesign') === 'techResearched' && canAfford(ctx, SHIPS.cruiser) ? 'cruiser' : 'frigate'
  const canPayUpkeep = income - SHIPS[warship].upkeep >= AI_MIN_INCOME / 2

  if (ctx.threatened.size > 0 && warships < warshipCap(ctx) && canPayUpkeep) return warship
  if ((counts.scout ?? 0) < AI_SCOUTS && frontier(ctx).length > 0) return 'scout'
  // Troops for the attack come before more colonies, once there are warships to escort them.
  const escorted = warships >= AI_AGGRESSION[state.options.difficulty].minAttackShips
  if (escorted && (counts.troopTransport ?? 0) < transportsNeeded(ctx)) return 'troopTransport'
  const colonyShips = counts.colonyShip ?? 0
  if (colonyShips === 0 && ctx.colonies.length < AI_MAX_COLONIES && colonyTargets(ctx).length > 0) return 'colonyShip'
  if (warships < warshipCap(ctx) && canPayUpkeep) return warship
  return null
}

/** Each Shipyard keeps up to AI_SHIP_QUEUE ships queued, as far as it can afford. */
export function planShipyards(ctx: AiContext): GameState {
  let s = ctx.state
  for (const planet of ctx.colonies) {
    if (!s.planets[planet.id].surface.some((t) => t.building === 'shipyard')) continue
    while ((s.planets[planet.id].colony?.shipQueue.length ?? AI_SHIP_QUEUE) < AI_SHIP_QUEUE) {
      const ship = chooseShip(contextFor(s, ctx.empire.id))
      if (!ship || !canAfford({ ...ctx, state: s }, SHIPS[ship])) break
      const next = act(s, { type: 'buildShip', empireId: ctx.empire.id, planetId: planet.id, ship })
      if (next === s) break
      s = next
    }
  }
  return s
}

/** For tests and tuning: how many warships an empire has. */
export const warshipCount = (state: GameState, empireId: string): number =>
  Object.values(state.fleets)
    .filter((f) => f.owner === empireId)
    .reduce((n, f) => n + f.ships.filter((s) => isWarship(s.type)).length, 0)

