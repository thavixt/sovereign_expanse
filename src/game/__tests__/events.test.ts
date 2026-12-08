import { describe, expect, it } from 'vitest'
import {
  ALLOY_CACHE,
  BREAKTHROUGH_SHARE,
  EMBEZZLEMENT_CAP,
  EMBEZZLEMENT_MIN_CREDITS,
  EMBEZZLEMENT_SHARE,
  EPIDEMIC_LOSS,
  EVENT_CHANCE,
  EVENT_GRACE_DAYS,
  SETTLERS,
  SOLAR_FLARE_DAMAGE,
  MUTINY_MIN_LANES,
  RUINS,
  REFUGEES,
  WINDFALL,
} from '../data/events'
import { SHIPS } from '../data/ships'
import { TECHS } from '../data/techs'
import { TICKS_PER_DAY } from '../data/time'
import { dailyIncome, housingOf } from '../economy/economy'
import { applyEvent, possibleEvents } from '../events/events'
import { hopDistances } from '../galaxy/graph'
import { Rng } from '../rng'
import { deserializeGame, serializeGame } from '../save'
import { RANDOM_EVENTS, type FleetId, type GameState, type ShipId, type SystemId } from '../types'
import { edit, homeworld, newGame, playerFleets, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const eventEntries = (s: GameState) => s.log.filter((e) => e.message.key.startsWith('log.event.'))
const apply = (s: GameState, event: (typeof RANDOM_EVENTS)[number]) => applyEvent(s, s.playerId, event, new Rng(1))

describe('random events', () => {
  it('happen now and then after the first days, and never when switched off', () => {
    const on = newGame({ randomEvents: true })
    expect(on.options.randomEvents).toBe(true)
    expect(eventEntries(stepMany(on, (EVENT_GRACE_DAYS - 1) * DAY))).toHaveLength(0)
    const days = 1000
    const later = stepMany(on, days * DAY)
    const count = eventEntries(later).length
    const expected = (days - EVENT_GRACE_DAYS) * EVENT_CHANCE * on.empireOrder.length
    expect(count).toBeGreaterThan(expected * 0.5)
    expect(count).toBeLessThan(expected * 1.5)
    // The state stays valid (every id still resolves).
    expect(deserializeGame(serializeGame(later))).toEqual(later)

    expect(eventEntries(stepMany(newGame({ randomEvents: false }), days * DAY))).toHaveLength(0)
  })

  it('gives credits, alloys and research', () => {
    let s = newGame()
    const { credits, alloys } = s.empires[s.playerId]
    const income = dailyIncome(s, s.playerId)
    const days = (perDay: number, rule: { days: number; minimum: number }) => Math.max(rule.minimum, Math.round(rule.days * perDay))
    s = apply(apply(s, 'tradeWindfall'), 'alloyCache')
    expect(s.empires[s.playerId].credits).toBe(credits + days(income.credits, WINDFALL))
    expect(s.empires[s.playerId].alloys).toBe(alloys + days(income.alloys, ALLOY_CACHE))
    // They grow with the empire: days of its income.
    const rich = edit(newGame(), (d) => {
      for (const t of d.planets[homeworld(d).id].surface) if (t.terrain !== 'rough' && !t.building) [t.building, t.builtAt] = ['tradeHub', 0]
      d.planets[homeworld(d).id].colony!.population = 30
    })
    const richIncome = dailyIncome(rich, rich.playerId).credits
    expect(richIncome).toBeGreaterThan(income.credits)
    expect(apply(rich, 'tradeWindfall').empires[rich.playerId].credits - rich.empires[rich.playerId].credits).toBe(days(richIncome, WINDFALL))

    expect(possibleEvents(s, s.playerId).has('breakthrough')).toBe(false)
    s = edit(s, (d) => void (d.empires[d.playerId].researching = 'efficientMining'))
    s = apply(s, 'breakthrough')
    expect(s.empires[s.playerId].researchProgress.efficientMining).toBe(Math.ceil(TECHS.efficientMining.cost * BREAKTHROUGH_SHARE))
    expect(s.log.at(-1)!.message.key).toBe('log.event.breakthrough')
  })

  it('changes colonies: ore, settlers, epidemics and meteors', () => {
    let s = newGame()
    const home = homeworld(s)
    const ores = (p = homeworld(s)) => p.surface.filter((t) => t.terrain === 'ore').length
    const before = ores()
    s = apply(s, 'oreDiscovery')
    expect(ores()).toBe(before + 1)

    const population = homeworld(s).colony!.population
    const settlers = Math.max(SETTLERS.minimum, Math.round(SETTLERS.shareOfCap * housingOf(homeworld(s), s.empires[s.playerId]) * 10) / 10)
    s = apply(s, 'settlers')
    expect(homeworld(s).colony!.population).toBeCloseTo(population + settlers)
    s = apply(s, 'epidemic')
    expect(homeworld(s).colony!.population).toBeCloseTo((population + settlers) * (1 - EPIDEMIC_LOSS))

    const buildings = (p = homeworld(s)) => p.surface.filter((t) => t.building).length
    const built = buildings()
    s = apply(s, 'meteorStrike')
    expect(buildings()).toBe(built - 1)
    // The Shipyard is never hit.
    expect(homeworld(s).surface.some((t) => t.building === 'shipyard')).toBe(true)
    expect(s.log.at(-1)).toMatchObject({ systemId: home.systemId, message: { key: 'log.event.meteorStrike' } })
  })

  it('finds a ship, and takes credits only from a rich treasury', () => {
    let s = newGame()
    const fleets = playerFleets(s).length
    s = apply(s, 'derelictShip')
    expect(playerFleets(s)).toHaveLength(fleets + 1)
    // The best warship it can build: a Frigate at first…
    expect(playerFleets(s).at(-1)!.ships[0].type).toBe('frigate')
    const advanced = apply(edit(s, (d) => void d.empires[d.playerId].techs.push('destroyerDesign', 'cruiserDesign', 'battleshipDesign')), 'derelictShip')
    expect(playerFleets(advanced).at(-1)!.ships[0].type).toBe('battleship')
    // The log names the new fleet, so the event can show it.
    expect(s.log.at(-1)!.message.params).toMatchObject({ fleet: playerFleets(s).at(-1)!.id })

    expect(possibleEvents(s, s.playerId).has('embezzlement')).toBe(false)
    s = edit(s, (d) => void (d.empires[d.playerId].credits = EMBEZZLEMENT_MIN_CREDITS * 2))
    s = apply(s, 'embezzlement')
    // A share of the treasury, but at most some days of income (early on, the minimum cap).
    const earlyCap = Math.max(EMBEZZLEMENT_CAP.minimum, Math.round(EMBEZZLEMENT_CAP.days * dailyIncome(s, s.playerId).credits))
    expect(s.empires[s.playerId].credits).toBe(EMBEZZLEMENT_MIN_CREDITS * 2 - Math.min(earlyCap, EMBEZZLEMENT_MIN_CREDITS * 2 * EMBEZZLEMENT_SHARE))
    // A full treasury loses at most some days of income.
    const hoard = edit(s, (d) => void (d.empires[d.playerId].credits = 100_000))
    const cap = Math.max(EMBEZZLEMENT_CAP.minimum, Math.round(EMBEZZLEMENT_CAP.days * dailyIncome(hoard, hoard.playerId).credits))
    expect(apply(hoard, 'embezzlement').empires[hoard.playerId].credits).toBe(100_000 - cap)
  })

  it('scorches every ship where a star flares, but destroys none', () => {
    const base = newGame()
    const at = playerFleets(base)[0].systemId
    const rival = base.empireOrder[1]
    let s = edit(base, (d) => {
      d.fleets = {}
      const ships = (id: string, hull: number) => [{ id: id as ShipId, type: 'cruiser' as const, hull }]
      d.fleets['mine' as FleetId] = { id: 'mine' as FleetId, owner: d.playerId, ships: ships('m', SHIPS.cruiser.hull), systemId: at, path: [], progress: 0 }
      d.fleets['worn' as FleetId] = { id: 'worn' as FleetId, owner: rival, ships: ships('w', 10), systemId: at, path: [], progress: 0 }
    })
    expect(possibleEvents(s, s.playerId).has('solarFlare')).toBe(true)
    s = apply(s, 'solarFlare')
    expect(s.fleets['mine' as FleetId].ships[0].hull).toBeCloseTo(SHIPS.cruiser.hull * (1 - SOLAR_FLARE_DAMAGE))
    // Whoever owns them, and never below 1 hull.
    expect(s.fleets['worn' as FleetId].ships[0].hull).toBe(1)
    expect(s.log.at(-1)!.message).toEqual({ key: 'log.event.solarFlare', params: { system: at } })
    // No fleet stopped anywhere: no flare.
    expect(possibleEvents(edit(s, (d) => void (d.fleets = {})), s.playerId).has('solarFlare')).toBe(false)
  })

  it('lets a crew desert far from home, never from a lone ship or near a colony', () => {
    const base = newGame()
    const hops = hopDistances(base.systems, homeworld(base).systemId)
    const far = [...hops].find(([, d]) => d >= MUTINY_MIN_LANES)![0]
    const near = [...hops].find(([, d]) => d === MUTINY_MIN_LANES - 1)![0]
    const place = (systemId: SystemId, count: number) =>
      edit(base, (d) => {
        d.fleets = {}
        const ships = Array.from({ length: count }, (_, i) => ({ id: `s${i}` as ShipId, type: 'frigate' as const, hull: SHIPS.frigate.hull }))
        d.fleets['away' as FleetId] = { id: 'away' as FleetId, owner: d.playerId, ships, systemId, path: [], progress: 0 }
      })
    expect(possibleEvents(place(far, 1), base.playerId).has('mutiny')).toBe(false)
    expect(possibleEvents(place(near, 2), base.playerId).has('mutiny')).toBe(false)
    const s = place(far, 2)
    expect(possibleEvents(s, s.playerId).has('mutiny')).toBe(true)
    const after = apply(s, 'mutiny')
    expect(after.fleets['away' as FleetId].ships).toHaveLength(1)
    expect(after.empires[s.playerId].shipsLost).toBe(s.empires[s.playerId].shipsLost + 1)
    expect(after.log.at(-1)!.message).toEqual({ key: 'log.event.mutiny', params: { fleet: 'away', ship: 'frigate' } })
  })

  it('uncovers ruins on rough ground: a buildable tile and credits', () => {
    const base = newGame()
    const home = homeworld(base)
    const rough = home.surface.filter((t) => t.terrain === 'rough').length
    const s = rough > 0 ? base : edit(base, (d) => void (d.planets[home.id].surface.find((t) => !t.building)!.terrain = 'rough'))
    const before = s.planets[home.id].surface.filter((t) => t.terrain === 'rough').length
    const after = apply(s, 'ancientRuins')
    expect(after.planets[home.id].surface.filter((t) => t.terrain === 'rough')).toHaveLength(before - 1)
    const relics = Math.max(RUINS.minimum, Math.round(RUINS.days * dailyIncome(s, s.playerId).credits))
    expect(after.empires[s.playerId].credits).toBe(s.empires[s.playerId].credits + relics)
    const flat = edit(s, (d) => d.planets[home.id].surface.forEach((t) => void (t.terrain === 'rough' && (t.terrain = 'plain'))))
    expect(possibleEvents(flat, s.playerId).has('ancientRuins')).toBe(false)
  })

  it('brings refugees to any colony, even a full one, which then shrinks back', () => {
    const base = newGame()
    const home = homeworld(base)
    const full = edit(base, (d) => void (d.planets[home.id].colony!.population = housingOf(d.planets[home.id], d.empires[d.playerId])))
    const cap = full.planets[home.id].colony!.population
    const after = apply(full, 'refugees')
    expect(after.planets[home.id].colony!.population).toBeCloseTo(cap + Math.max(REFUGEES.minimum, Math.round(REFUGEES.shareOfCap * cap * 10) / 10))
    expect(stepMany(after, 200 * DAY).planets[home.id].colony!.population).toBeCloseTo(cap)
  })
})
