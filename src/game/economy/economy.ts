// The daily economy: staffing, production, tax and upkeep, bankruptcy, population growth,
// and the construction and shipyard queues. Runs once per game day (see step.ts).
import { TRADE_CREDITS, TRADE_PER_COLONY } from '../data/diplomacy'
import { ADJACENCY, BUILDING_OUTPUT, BUILDING_UPKEEP, BUILDINGS } from '../data/buildings'
import { ADMINISTRATION, AI_PRODUCTION, ALLOYS_PER_CREDIT, MIN_GROWTH, RUSH_COST_FACTOR, TAX_PER_POP } from '../data/economy'
import { HABITABILITY } from '../data/planets'
import { BASE_MORALE, MORALE, MORALE_OUTPUT_PER_POINT } from '../data/morale'
import { SHIPS } from '../data/ships'
import { researchMegaproject } from '../megaprojects/megaprojects'
import { stopFunding } from '../espionage/espionage'
import { espionageCost } from '../espionage/networks'
import { countLimitedShip, shipLimitReached } from '../combat/superweapons'
import { Rng } from '../rng'
import { routeTo } from '../fleets/movement'
import { addFleet, coloniesOf, hostileArmedFleetAt, isBesieged, logEvent, newShips, withFleet, withPlanet } from '../state'
import { cantPay, charge, funds, fundsChange, paysInAlloys, priceFor } from './money'
import { modifiersOf, shipUpkeep, type Modifiers } from './modifiers'
import { addResearch } from './research'
import type { BuildingType, Colony, Empire, EmpireId, FleetId, GameState, Planet, PlanetId, PlanetType, RushQueue } from '../types'

/** Tiles (by index) whose buildings are switched off for the day, per planet. */
export type IdledBuildings = ReadonlyMap<PlanetId, ReadonlySet<number>>

export interface ColonyReport {
  /** Whole population units: each staffs one building. */
  workers: number
  /** Buildings that need a worker. */
  jobs: number
  /** Per tile: true if its building is working today. */
  working: boolean[]
  /** Population cap. */
  housing: number
  tax: number
  /** Gross daily output of the buildings. */
  credits: number
  alloys: number
  research: number
  defense: number
  upkeep: number
  /** 0–100 (see data/morale.ts), and what made it so. */
  morale: number
  moraleFactors: MoraleFactor[]
}

/** One reason for a colony's morale, with its points. */
export interface MoraleFactor {
  reason: MoraleReason
  points: number
}
export type MoraleReason = 'capital' | 'roomy' | 'crowded' | 'unemployment' | 'defended' | 'enemyFleet' | 'besieged' | 'agitators' | 'sprawl'

export interface EmpireReport {
  population: number
  tax: number
  /** From buildings. */
  production: { credits: number; alloys: number; research: number }
  buildingUpkeep: number
  shipUpkeep: number
  /** For colonies beyond the first few (ADMINISTRATION). */
  administration: number
  /** From trade agreements (diplomacy). */
  trade: number
  /** Spent on spy networks and counter-intelligence. */
  espionage: number
  /** Net daily change, as the empire pays: all of it in alloys if it pays in those only. */
  credits: number
  alloys: number
  research: number
}

const NOTHING_IDLED: ReadonlySet<number> = new Set()

/** A planet type's habitability for an empire (Xenoterraforming raises barren and ice). */
export const habitabilityFor = (type: PlanetType, empire: Pick<Empire, 'techs'>): number =>
  HABITABILITY[type] > 0 ? HABITABILITY[type] + modifiersOf(empire).habitabilityBonus(type) : 0

/** Population cap for the given empire: habitability × buildable tiles, plus housing from Habitat Domes. */
export function housingOf(planet: Planet, empire: Pick<Empire, 'techs'>): number {
  const buildable = planet.surface.filter((t) => t.terrain !== 'rough').length
  const domes = planet.surface.filter((t) => t.building === 'habitatDome').length
  return habitabilityFor(planet.type, empire) * buildable + domes * (BUILDING_OUTPUT.habitatDomeHousing + modifiersOf(empire).domeBonus)
}

/** Whether a building needs a worker, for its empire (Automated Labs frees the labs). */
const needsWorker = (building: BuildingType, mods: Modifiers) =>
  BUILDINGS[building].workers > 0 && (building !== 'researchLab' || mods.labsNeedWorkers)

/** The tiles sharing a side with tile `index` of a square surface. */
export function neighbourTiles(planet: Planet, index: number): number[] {
  const side = Math.round(Math.sqrt(planet.surface.length))
  const [row, col] = [Math.floor(index / side), index % side]
  const out: number[] = []
  if (row > 0) out.push(index - side)
  if (row < side - 1) out.push(index + side)
  if (col > 0) out.push(index - 1)
  if (col < side - 1) out.push(index + 1)
  return out
}

/** Whether the building on tile `index` has a neighbour that gives it its adjacency bonus (ADJACENCY). */
export function hasAdjacencyBonus(planet: Planet, index: number): boolean {
  const building = planet.surface[index]?.building
  const rule = building ? ADJACENCY[building] : null
  return rule !== null && neighbourTiles(planet, index).some((n) => planet.surface[n].building === rule.next)
}

/** A colony's morale and its reasons (see data/morale.ts). */
function moraleOf(
  state: GameState,
  planet: Planet,
  people: { population: number; housing: number; workers: number; jobs: number; defended: boolean },
): { morale: number; factors: MoraleFactor[] } {
  const owner = planet.colony!.owner
  const factors: MoraleFactor[] = []
  const add = (reason: MoraleReason, points: number) => points !== 0 && factors.push({ reason, points })
  if (planet.systemId === state.empires[owner].homeSystemId) add('capital', MORALE.capital)
  if (people.population >= people.housing - 1e-9) add('crowded', MORALE.crowded)
  else if (people.population <= people.housing * MORALE.roomyShare) add('roomy', MORALE.roomy)
  if (people.workers - people.jobs >= MORALE.idleWorkers) add('unemployment', MORALE.unemployment)
  if (people.defended) add('defended', MORALE.defended)
  if (isBesieged(state, planet)) add('besieged', MORALE.besieged)
  else if (hostileArmedFleetAt(state, planet.systemId, owner)) add('enemyFleet', MORALE.enemyFleet)
  const { agitatedUntil } = planet.colony!
  if (agitatedUntil !== null && state.tick < agitatedUntil) add('agitators', MORALE.agitators)
  const excess = coloniesOf(state, owner).length - ADMINISTRATION.freeColonies
  if (excess > 0) add('sprawl', Math.max(MORALE.sprawlMin, MORALE.sprawlPerColony * excess))
  const morale = Math.max(0, Math.min(100, BASE_MORALE + factors.reduce((sum, f) => sum + f.points, 0)))
  return { morale, factors }
}

/** What a colony's buildings produce at this morale, as a multiplier. */
export const moraleOutput = (morale: number): number => 1 + (morale - BASE_MORALE) * MORALE_OUTPUT_PER_POINT

export function colonyReport(state: GameState, planet: Planet, idled: ReadonlySet<number> = NOTHING_IDLED): ColonyReport {
  const colony = planet.colony!
  const empire = state.empires[colony.owner]
  const mods = modifiersOf(empire)
  const workers = Math.floor(colony.population + 1e-9)

  // Staffing: the oldest buildings get workers first.
  const needWorkers = planet.surface
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.building && needsWorker(t.building, mods))
    .sort((a, b) => a.t.builtAt - b.t.builtAt || a.i - b.i)
  const staffed = new Set(needWorkers.slice(0, workers).map(({ i }) => i))
  const working = planet.surface.map((t, i) => t.building !== null && !idled.has(i) && (!needsWorker(t.building, mods) || staffed.has(i)))
  const housing = housingOf(planet, empire)
  const defended = planet.surface.some((t, i) => t.building === 'defenseBattery' && working[i])
  const { morale, factors } = moraleOf(state, planet, { population: colony.population, housing, workers, jobs: needWorkers.length, defended })

  // A besieged colony's buildings produce nothing (its Defense Batteries still count).
  const difficulty = empire.isPlayer ? 1 : AI_PRODUCTION[state.options.difficulty]
  const multiplier = isBesieged(state, planet) ? 0 : difficulty * moraleOutput(morale)

  const report: ColonyReport = {
    workers,
    jobs: needWorkers.length,
    working,
    housing,
    tax: colony.population * TAX_PER_POP,
    credits: 0,
    alloys: 0,
    research: 0,
    defense: 0,
    upkeep: 0,
    morale,
    moraleFactors: factors,
  }
  planet.surface.forEach((tile, i) => {
    if (!tile.building || idled.has(i)) return
    report.upkeep += BUILDING_UPKEEP
    if (!working[i]) return
    const adjacency = hasAdjacencyBonus(planet, i) ? ADJACENCY[tile.building]!.bonus : 0
    switch (tile.building) {
      case 'mine':
        report.alloys +=
          ((tile.terrain === 'ore' ? BUILDING_OUTPUT.mineAlloysOnOre : BUILDING_OUTPUT.mineAlloys) + mods.mineBonus + adjacency) * multiplier
        break
      case 'tradeHub':
        report.credits += (BUILDING_OUTPUT.tradeHubCredits + mods.tradeBonus + adjacency) * multiplier
        break
      case 'researchLab':
        report.research += (BUILDING_OUTPUT.researchLabResearch + adjacency) * multiplier
        break
      case 'defenseBattery':
        // Defense isn't production: morale doesn't change it.
        report.defense += BUILDING_OUTPUT.defenseBatteryDefense + adjacency
        break
      case 'habitatDome':
      case 'shipyard':
        break
    }
  })
  return report
}

/** Daily administration cost of an empire with this many colonies. */
export const administrationCost = (colonies: number): number =>
  ADMINISTRATION.perExcessSquared * Math.max(0, colonies - ADMINISTRATION.freeColonies) ** 2

/** What the empire makes a day before costs: credits (tax, buildings, trade) and alloys. Random events scale with it. */
export function dailyIncome(state: GameState, empireId: EmpireId): { credits: number; alloys: number } {
  const report = empireReport(state, empireId)
  return { credits: report.tax + report.production.credits + report.trade, alloys: report.production.alloys }
}

/** Daily credits from the empire's trade agreements: TRADE_CREDITS plus TRADE_PER_COLONY per colony of each partner. */
export function tradeIncome(state: GameState, empireId: EmpireId): number {
  let income = 0
  for (const [key, relation] of Object.entries(state.relations)) {
    if (!relation.trade) continue
    const [a, b] = key.split('|') as [EmpireId, EmpireId]
    if (a !== empireId && b !== empireId) continue
    income += TRADE_CREDITS + TRADE_PER_COLONY * coloniesOf(state, a === empireId ? b : a).length
  }
  return income
}

export function empireReport(state: GameState, empireId: EmpireId, idled: IdledBuildings = new Map()): EmpireReport {
  const report: EmpireReport = {
    population: 0,
    tax: 0,
    production: { credits: 0, alloys: 0, research: 0 },
    buildingUpkeep: 0,
    shipUpkeep: 0,
    administration: 0,
    trade: 0,
    espionage: 0,
    credits: 0,
    alloys: 0,
    research: 0,
  }
  for (const planet of coloniesOf(state, empireId)) {
    const c = colonyReport(state, planet, idled.get(planet.id))
    report.population += planet.colony!.population
    report.tax += c.tax
    report.production.credits += c.credits
    report.production.alloys += c.alloys
    report.production.research += c.research
    report.buildingUpkeep += c.upkeep
  }
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.owner === empireId) for (const ship of fleet.ships) report.shipUpkeep += shipUpkeep(ship.type, state.empires[empireId])
  }
  report.administration = administrationCost(coloniesOf(state, empireId).length)
  report.trade = tradeIncome(state, empireId)
  report.espionage = espionageCost(state, empireId)
  const net =
    report.tax + report.production.credits + report.trade - report.buildingUpkeep - report.shipUpkeep - report.administration - report.espionage
  const inAlloys = paysInAlloys(state.empires[empireId])
  report.credits = inAlloys ? 0 : net
  report.alloys = report.production.alloys + (inAlloys ? net * ALLOYS_PER_CREDIT : 0)
  report.research = report.production.research
  return report
}

/**
 * Bankruptcy: with negative funds, buildings (except those that earn money) are switched off
 * in a random order until the day's balance is no longer negative.
 */
function idleForBankruptcy(state: GameState, empireId: EmpireId, rng: Rng): IdledBuildings {
  const idled = new Map<PlanetId, Set<number>>()
  const empire = state.empires[empireId]
  if (fundsChange(empire, empireReport(state, empireId)) >= 0) return idled
  const earns = (building: BuildingType) => building === 'tradeHub' || (building === 'mine' && paysInAlloys(empire))
  const candidates = coloniesOf(state, empireId).flatMap((p) =>
    p.surface.flatMap((t, i) => (t.building && !earns(t.building) ? [[p.id, i] as const] : [])),
  )
  for (const [planetId, tile] of rng.shuffle(candidates)) {
    if (!idled.has(planetId)) idled.set(planetId, new Set())
    idled.get(planetId)!.add(tile)
    if (fundsChange(empire, empireReport(state, empireId, idled)) >= 0) break
  }
  return idled
}

function grow(population: number, housing: number, rate: number): number {
  const change = Math.max(MIN_GROWTH, population * rate)
  if (population < housing) return Math.min(housing, population + change)
  return Math.max(housing, population - change)
}

/** Construction and ship building for one colony; returns the new state. */
function advanceQueues(state: GameState, planet: Planet, report: ColonyReport): GameState {
  let s = state
  let colony: Colony = planet.colony!
  let surface = planet.surface
  const owner = colony.owner

  const head = colony.construction[0]
  if (head) {
    if (head.daysLeft > 1) {
      colony = { ...colony, construction: [{ ...head, daysLeft: head.daysLeft - 1 }, ...colony.construction.slice(1)] }
    } else {
      surface = surface.map((t, i) => (i === head.tile ? { ...t, building: head.building, builtAt: s.tick } : t))
      colony = { ...colony, construction: colony.construction.slice(1) }
      s = logEvent(s, owner, { key: 'log.buildingComplete', params: { building: head.building, planet: planet.id } }, planet.systemId)
    }
  }

  const shipyardWorking = planet.surface.some((t, i) => t.building === 'shipyard' && report.working[i])
  const order = colony.shipQueue[0]
  if (order && shipyardWorking) {
    if (order.daysLeft > 1) {
      colony = { ...colony, shipQueue: [{ ...order, daysLeft: order.daysLeft - 1 }, ...colony.shipQueue.slice(1)] }
    } else {
      colony = { ...colony, shipQueue: colony.shipQueue.slice(1) }
      const [ships, s1] = newShips(s, [order.ship], owner)
      let fleetId: FleetId
      ;[fleetId, s] = addFleet(s1, owner, planet.systemId, ships)
      // A rally point sends the new ship on its way at once.
      const rally = colony.rallyPoint ? s.planets[colony.rallyPoint] : undefined
      const route = rally && rally.systemId !== planet.systemId ? routeTo(s, s.fleets[fleetId], rally.systemId) : null
      if (route) s = withFleet(s, { ...s.fleets[fleetId], ...route })
      const empire = s.empires[owner]
      s = { ...s, empires: { ...s.empires, [owner]: { ...empire, shipsBuilt: empire.shipsBuilt + 1 } } }
      s = logEvent(s, owner, { key: 'log.shipBuilt', params: { ship: order.ship, planet: planet.id } }, planet.systemId)
    }
  }

  // Continuous production: with the queue empty, order another of the repeated ship if the
  // empire can pay for it now (otherwise try again tomorrow).
  const repeat = colony.repeatShip
  if (repeat && colony.shipQueue.length === 0 && planet.surface.some((t) => t.building === 'shipyard')) {
    const empire = s.empires[owner]
    const def = SHIPS[repeat]
    const allowed = (def.requires === null || empire.techs.includes(def.requires)) && !shipLimitReached(empire, repeat)
    const price = priceFor(empire, def)
    if (allowed && !cantPay(empire, price)) {
      s = countLimitedShip(charge(s, owner, price), owner, repeat, 1)
      colony = { ...colony, shipQueue: [{ ship: repeat, daysLeft: def.days, ...(paysInAlloys(empire) ? { paid: price } : {}) }] }
    }
  }

  return withPlanet(s, { ...planet, surface, colony })
}

/** The once-a-day economy update for every empire. */
export function dailyEconomy(state: GameState): GameState {
  let s = state
  const rng = new Rng(state.rng)
  for (const empireId of state.empireOrder) {
    const wasBroke = funds(s.empires[empireId]) < 0
    if (wasBroke) s = stopFunding(s, empireId)
    const before = s.empires[empireId]
    const idled = wasBroke ? idleForBankruptcy(s, empireId, rng) : new Map<PlanetId, Set<number>>()
    const report = empireReport(s, empireId, idled)
    const paid = { ...before, credits: before.credits + report.credits, alloys: before.alloys + report.alloys }
    const bankrupt = funds(paid) < 0
    s = { ...s, empires: { ...s.empires, [empireId]: { ...paid, bankrupt } } }
    const [worked, pointsLeft] = researchMegaproject(s, empireId, report.research)
    s = addResearch(worked, empireId, pointsLeft)
    if (bankrupt && !before.bankrupt) s = logEvent(s, empireId, { key: 'log.bankrupt' })
    if (!bankrupt && before.bankrupt) s = logEvent(s, empireId, { key: 'log.solvent' })

    for (const planet of coloniesOf(s, empireId)) {
      const colonyReportToday = colonyReport(s, planet, idled.get(planet.id))
      // A besieged colony neither grows nor builds; while broke, nothing new gets built.
      if (isBesieged(s, planet)) continue
      const grown: Planet = {
        ...planet,
        colony: { ...planet.colony!, population: grow(planet.colony!.population, colonyReportToday.housing, modifiersOf(s.empires[empireId]).growthRate) },
      }
      s = wasBroke ? withPlanet(s, grown) : advanceQueues(s, grown, colonyReportToday)
    }
  }
  return { ...s, rng: rng.state }
}

/**
 * Credits to rush the head of a colony's queue, so it is finished at the next daily update:
 * RUSH_COST_FACTOR × its full price (credits + alloys) × the share of its days still left
 * after tomorrow. Null when there is nothing to rush (empty, or done tomorrow anyway).
 */
export function rushCost(colony: Colony, queue: RushQueue): number | null {
  const head = queue === 'construction' ? colony.construction[0] : colony.shipQueue[0]
  if (!head || head.daysLeft <= 1) return null
  const def = 'building' in head ? BUILDINGS[head.building] : SHIPS[head.ship]
  return Math.ceil((RUSH_COST_FACTOR * (def.credits + def.alloys) * (head.daysLeft - 1)) / def.days)
}
