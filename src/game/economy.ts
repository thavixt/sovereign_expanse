// The daily economy: staffing, production, tax and upkeep, bankruptcy, population growth,
// and the construction and shipyard queues. Runs once per game day (see step.ts).
import { BUILDING_OUTPUT, BUILDING_UPKEEP, BUILDINGS } from './data/buildings'
import { AI_PRODUCTION, MIN_GROWTH, TAX_PER_POP } from './data/economy'
import { HABITABILITY } from './data/planets'
import { SHIPS } from './data/ships'
import { countLimitedShip, shipLimitReached } from './superweapons'
import { Rng } from './rng'
import { addFleet, coloniesOf, isBesieged, logEvent, newShips, withPlanet } from './state'
import { modifiersOf, type Modifiers } from './modifiers'
import { addResearch } from './research'
import type { BuildingType, Colony, Empire, EmpireId, GameState, Planet, PlanetId, PlanetType } from './types'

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
}

export interface EmpireReport {
  population: number
  tax: number
  /** From buildings. */
  production: { credits: number; alloys: number; research: number }
  buildingUpkeep: number
  shipUpkeep: number
  /** Net daily change. */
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

export function colonyReport(state: GameState, planet: Planet, idled: ReadonlySet<number> = NOTHING_IDLED): ColonyReport {
  const colony = planet.colony!
  const empire = state.empires[colony.owner]
  const mods = modifiersOf(empire)
  // A besieged colony's buildings produce nothing (its Defense Batteries still count).
  const multiplier = isBesieged(state, planet) ? 0 : empire.isPlayer ? 1 : AI_PRODUCTION[state.options.difficulty]
  const workers = Math.floor(colony.population + 1e-9)

  // Staffing: the oldest buildings get workers first.
  const needWorkers = planet.surface
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.building && needsWorker(t.building, mods))
    .sort((a, b) => a.t.builtAt - b.t.builtAt || a.i - b.i)
  const staffed = new Set(needWorkers.slice(0, workers).map(({ i }) => i))

  const report: ColonyReport = {
    workers,
    jobs: needWorkers.length,
    working: planet.surface.map(() => false),
    housing: housingOf(planet, empire),
    tax: colony.population * TAX_PER_POP,
    credits: 0,
    alloys: 0,
    research: 0,
    defense: 0,
    upkeep: 0,
  }
  planet.surface.forEach((tile, i) => {
    if (!tile.building || idled.has(i)) return
    report.upkeep += BUILDING_UPKEEP
    const working = !needsWorker(tile.building, mods) || staffed.has(i)
    report.working[i] = working
    if (!working) return
    switch (tile.building) {
      case 'mine':
        report.alloys += ((tile.terrain === 'ore' ? BUILDING_OUTPUT.mineAlloysOnOre : BUILDING_OUTPUT.mineAlloys) + mods.mineBonus) * multiplier
        break
      case 'tradeHub':
        report.credits += (BUILDING_OUTPUT.tradeHubCredits + mods.tradeBonus) * multiplier
        break
      case 'researchLab':
        report.research += BUILDING_OUTPUT.researchLabResearch * multiplier
        break
      case 'defenseBattery':
        report.defense += BUILDING_OUTPUT.defenseBatteryDefense
        break
      case 'habitatDome':
      case 'shipyard':
        break
    }
  })
  return report
}

export function empireReport(state: GameState, empireId: EmpireId, idled: IdledBuildings = new Map()): EmpireReport {
  const report: EmpireReport = {
    population: 0,
    tax: 0,
    production: { credits: 0, alloys: 0, research: 0 },
    buildingUpkeep: 0,
    shipUpkeep: 0,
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
    if (fleet.owner === empireId) for (const ship of fleet.ships) report.shipUpkeep += SHIPS[ship.type].upkeep
  }
  report.credits = report.tax + report.production.credits - report.buildingUpkeep - report.shipUpkeep
  report.alloys = report.production.alloys
  report.research = report.production.research
  return report
}

/**
 * Bankruptcy: with negative credits, buildings (except Trade Hubs, which earn credits) are
 * switched off in a random order until the day's credits balance is no longer negative.
 */
function idleForBankruptcy(state: GameState, empireId: EmpireId, rng: Rng): IdledBuildings {
  const idled = new Map<PlanetId, Set<number>>()
  if (empireReport(state, empireId).credits >= 0) return idled
  const candidates = coloniesOf(state, empireId).flatMap((p) =>
    p.surface.flatMap((t, i) => (t.building && t.building !== 'tradeHub' ? [[p.id, i] as const] : [])),
  )
  for (const [planetId, tile] of rng.shuffle(candidates)) {
    if (!idled.has(planetId)) idled.set(planetId, new Set())
    idled.get(planetId)!.add(tile)
    if (empireReport(state, empireId, idled).credits >= 0) break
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
      ;[, s] = addFleet(s1, owner, planet.systemId, ships)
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
    if (allowed && empire.credits >= def.credits && empire.alloys >= def.alloys) {
      s = { ...s, empires: { ...s.empires, [owner]: { ...empire, credits: empire.credits - def.credits, alloys: empire.alloys - def.alloys } } }
      s = countLimitedShip(s, owner, repeat, 1)
      colony = { ...colony, shipQueue: [{ ship: repeat, daysLeft: def.days }] }
    }
  }

  return withPlanet(s, { ...planet, surface, colony })
}

/** The once-a-day economy update for every empire. */
export function dailyEconomy(state: GameState): GameState {
  let s = state
  const rng = new Rng(state.rng)
  for (const empireId of state.empireOrder) {
    const before = s.empires[empireId]
    const wasBroke = before.credits < 0
    const idled = wasBroke ? idleForBankruptcy(s, empireId, rng) : new Map<PlanetId, Set<number>>()
    const report = empireReport(s, empireId, idled)
    const credits = before.credits + report.credits
    const bankrupt = credits < 0
    s = { ...s, empires: { ...s.empires, [empireId]: { ...before, credits, alloys: before.alloys + report.alloys, bankrupt } } }
    s = addResearch(s, empireId, report.research)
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
