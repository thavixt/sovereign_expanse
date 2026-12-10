// AI decisions about research, buildings and ships.
import {
  AI_AGGRESSION,
  AI_CREDITS_PER_EXTRA_WARSHIP,
  AI_ALLOY_RESERVE,
  AI_ALLOYS_PER_CREDIT,
  AI_BATTERIES_WHEN_THREATENED,
  AI_CREDIT_RESERVE,
  AI_DEBT_DAYS,
  AI_MERCHANT_ALLOYS,
  AI_MAX_COLONIES,
  AI_MIN_INCOME,
  AI_RESEARCH_ORDER,
  AI_RUSH_CREDITS,
  AI_RUSH_RESERVE,
  AI_SCOUTS,
  AI_SHIP_QUEUE,
  AI_SHIP_QUEUE_RICH,
  AI_SHIPYARDS,
  AI_SHIPYARDS_RICH,
  AI_WARSHIP_MIX,
} from '../data/ai'
import { ADJACENCY, BUILDINGS } from '../data/buildings'
import { TROOPS_PER_TRANSPORT, DEFENDERS_PER_POP } from '../data/combat'
import { SHIPS } from '../data/ships'
import { colonyReport, empireReport, neighbourTiles, rushCost } from '../economy/economy'
import { offerOf } from '../events/merchants'
import { dailyCost, funds, fundsChange, paysInAlloys, priceFor } from '../economy/money'
import { hasTech, shipUpkeep } from '../economy/modifiers'
import { siteAt } from '../megaprojects/sites'
import { researchBlocker } from '../economy/research'
import type { BuildingType, GameState, Planet, ShipType } from '../types'
import { act, canBombardTarget, colonyTargets, contextFor, frontier, type AiContext } from './context'
import { isWarship } from './strength'

export function canAfford(ctx: AiContext, cost: { credits: number; alloys: number }): boolean {
  const empire = ctx.state.empires[ctx.empire.id]
  const price = priceFor(empire, cost)
  return (paysInAlloys(empire) || empire.credits - price.credits >= AI_CREDIT_RESERVE) && empire.alloys - price.alloys >= AI_ALLOY_RESERVE
}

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

  // A megaproject draws attackers.
  const threatened = ctx.threatened.has(planet.systemId) || siteAt(state, planet.id) !== undefined
  if (threatened && count('defenseBattery') < AI_BATTERIES_WHEN_THREATENED) return 'defenseBattery'
  // Unrest (low morale): a Defense Battery cheers people up, room to grow even more.
  if (colony.unrest > 0) {
    if (count('defenseBattery') === 0) return 'defenseBattery'
    if (report.moraleFactors.some((f) => f.reason === 'crowded')) return 'habitatDome'
  }
  if (fundsChange(empire, income) < AI_MIN_INCOME) return 'tradeHub'
  if (freeWorkers <= 0) return colony.population >= report.housing - 0.5 ? 'habitatDome' : null
  const colonies = ctx.colonies.length
  if (income.research < colonies) return 'researchLab'
  const stock = state.empires[empire.id]
  // More Shipyards, at sizeable colonies, once the empire has grown.
  const shipyards = ctx.colonies.reduce((n, p) => {
    const c = state.planets[p.id]
    return n + c.surface.filter((t) => t.building === 'shipyard').length + (c.colony?.construction.filter((o) => o.building === 'shipyard').length ?? 0)
  }, 0)
  // A rich empire builds more of them, to turn its treasury into ships faster.
  const maxShipyards = funds(stock) >= AI_RUSH_CREDITS ? AI_SHIPYARDS_RICH : AI_SHIPYARDS
  if (shipyards < maxShipyards && colonies >= 3 && colony.population >= 4 && count('shipyard') === 0) return 'shipyard'
  // Credits pay for almost everything (and all upkeep), alloys only for the build itself:
  // keep alloys from piling up while credits run short.
  const short = (credits: number, alloys: number) => credits < alloys * AI_ALLOYS_PER_CREDIT
  if (!paysInAlloys(stock) && (short(income.credits, income.alloys) || short(stock.credits, stock.alloys))) return 'tradeHub'
  if (income.research < 2 * colonies) return 'researchLab'
  return 'mine'
}

/** A free tile for the building: ore for mines, plain for the rest (either if that's all there is), next to a neighbour that gives it a bonus if possible. */
function freeTile(planet: Planet, building: BuildingType): number | null {
  const queued = new Set(planet.colony!.construction.map((o) => o.tile))
  const rule = ADJACENCY[building]
  const bonus = (i: number) => rule !== null && neighbourTiles(planet, i).some((n) => planet.surface[n].building === rule.next)
  // A free tile of that terrain, preferably one where the building gets its adjacency bonus.
  const free = (terrain: 'plain' | 'ore') => {
    const tiles = planet.surface.flatMap((t, i) => (t.terrain === terrain && !t.building && !queued.has(i) ? [i] : []))
    return tiles.find(bonus) ?? tiles[0] ?? -1
  }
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
  if (!target || canBombardTarget(ctx)) return 0
  return Math.ceil((target.population * DEFENDERS_PER_POP + 1) / TROOPS_PER_TRANSPORT) + 1
}

/** Warships it may have at most, for its difficulty and size. */
export const warshipCap = (ctx: AiContext): number => {
  const a = AI_AGGRESSION[ctx.state.options.difficulty]
  // Money in hand buys more: a war chest is no use unspent (upkeep is the only limit).
  const extra = Math.floor(Math.max(0, funds(ctx.empire)) / AI_CREDITS_PER_EXTRA_WARSHIP)
  return a.warships + a.warshipsPerColony * ctx.colonies.length + extra
}

/**
 * The warship to build next: of the types it can build and afford, the one furthest below its
 * share of the fleet (AI_WARSHIP_MIX). Frigates, which need no research, are the fallback.
 */
function chooseWarship(ctx: AiContext, counts: Partial<Record<ShipType, number>>): ShipType {
  const types = (Object.keys(AI_WARSHIP_MIX) as ShipType[]).filter((type) => {
    const tech = SHIPS[type].requires
    return (!tech || hasTech(ctx.empire, tech)) && canAfford(ctx, SHIPS[type])
  })
  const total = types.reduce((n, type) => n + (counts[type] ?? 0), 0)
  const weights = types.reduce((n, type) => n + AI_WARSHIP_MIX[type]!, 0)
  // How far below its share each type is (ties: the order of AI_WARSHIP_MIX).
  const gap = (type: ShipType) => (AI_WARSHIP_MIX[type]! / weights) * (total + 1) - (counts[type] ?? 0)
  return types.reduce<ShipType | null>((best, type) => (best === null || gap(type) > gap(best) ? type : best), null) ?? 'frigate'
}

/** What a shipyard with an empty queue should build next, or null. */
function chooseShip(ctx: AiContext): ShipType | null {
  const { state, empire } = ctx
  const counts: Partial<Record<ShipType, number>> = {}
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner === empire.id) for (const ship of fleet.ships) counts[ship.type] = (counts[ship.type] ?? 0) + 1
  }
  for (const p of ctx.colonies) for (const o of state.planets[p.id].colony!.shipQueue) counts[o.ship] = (counts[o.ship] ?? 0) + 1
  const warships = (Object.keys(counts) as ShipType[]).reduce((n, type) => n + (isWarship(type) ? counts[type]! : 0), 0)
  const income = fundsChange(empire, empireReport(state, empire.id))
  const warship = chooseWarship(ctx, counts)
  const canPayUpkeep = income - shipUpkeep(warship, empire) >= AI_MIN_INCOME / 2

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

/** Each Shipyard keeps up to AI_SHIP_QUEUE ships queued (more when rich), as far as it can afford. */
export function planShipyards(ctx: AiContext): GameState {
  let s = ctx.state
  const queued = funds(ctx.empire) >= AI_RUSH_CREDITS ? AI_SHIP_QUEUE_RICH : AI_SHIP_QUEUE
  for (const planet of ctx.colonies) {
    if (!s.planets[planet.id].surface.some((t) => t.building === 'shipyard')) continue
    while ((s.planets[planet.id].colony?.shipQueue.length ?? queued) < queued) {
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


/** A merchant's deal is taken when it pays off: a ship while rich, alloys when short, selling them when piled up. Otherwise it lets the merchant leave. */
export function planOffers(ctx: AiContext): GameState {
  const offer = offerOf(ctx.state, ctx.empire.id)
  if (!offer) return ctx.state
  const empire = ctx.state.empires[ctx.empire.id]
  const { credits, alloys } = empire
  const take =
    offer.kind === 'ship'
      ? funds(empire) - offer.credits >= AI_RUSH_RESERVE
      : offer.kind === 'buyAlloys'
        ? alloys < AI_MERCHANT_ALLOYS.low && credits - offer.credits >= AI_CREDIT_RESERVE
        : alloys - offer.alloys >= AI_MERCHANT_ALLOYS.high
  return take ? act(ctx.state, { type: 'acceptOffer', empireId: ctx.empire.id, offerId: offer.id }) : ctx.state
}

/** A bankrupt AI disbands ships, those with the least attack for their upkeep first, until it earns enough to get out of debt. */
export function planDisband(ctx: AiContext): GameState {
  let s = ctx.state
  const empire = s.empires[ctx.empire.id]
  const debt = -funds(empire)
  if (debt <= 0) return s
  const upkeep = (type: ShipType) => fundsChange(empire, { credits: shipUpkeep(type, empire), alloys: dailyCost(empire, shipUpkeep(type, empire)) })
  let short = debt / AI_DEBT_DAYS - fundsChange(empire, empireReport(s, empire.id))
  const ships = Object.values(s.fleets)
    .filter((f) => f.owner === empire.id)
    .flatMap((f) => f.ships.map((ship) => ({ ship, fleetId: f.id })))
    .sort((a, b) => SHIPS[a.ship.type].attack / SHIPS[a.ship.type].upkeep - SHIPS[b.ship.type].attack / SHIPS[b.ship.type].upkeep || a.ship.id.localeCompare(b.ship.id))
  for (const { ship, fleetId } of ships) {
    if (short <= 0) break
    const next = act(s, { type: 'disbandShips', empireId: empire.id, fleetId, shipIds: [ship.id] })
    if (next === s) continue
    s = next
    short -= upkeep(ship.type)
  }
  return s
}

/** A rich AI rushes its shipyards' ships, then its construction, keeping AI_RUSH_RESERVE (every day, not just on its turns). */
export function planRush(ctx: AiContext): GameState {
  let s = ctx.state
  if (funds(s.empires[ctx.empire.id]) < AI_RUSH_CREDITS) return s
  for (const queue of ['ships', 'construction'] as const) {
    for (const planet of ctx.colonies) {
      const colony = s.planets[planet.id].colony
      const cost = colony && rushCost(colony, queue)
      if (!cost || funds(s.empires[ctx.empire.id]) - cost < AI_RUSH_RESERVE) continue
      s = act(s, { type: 'rush', empireId: ctx.empire.id, planetId: planet.id, queue })
    }
  }
  return s
}
