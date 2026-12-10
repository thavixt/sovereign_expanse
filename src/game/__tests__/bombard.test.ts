import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { transportsNeeded } from '../ai/economy'
import { planMilitary } from '../ai/fleets'
import { observe } from '../ai/memory'
import { bombardersOf, bombardLoss, dailyBombardment, daysToSurrender, firingOn } from '../combat/bombard'
import { validateCommand } from '../commands'
import { LANCES, type MegaprojectId } from '../data/megaprojects'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { syncMegaprojects } from '../megaprojects/megaprojects'
import { deserializeGame, serializeGame } from '../save'
import type { Command, EmpireId, FleetId, GameState, PlanetId, ShipId, ShipType } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const rivalOf = (s: GameState) => s.empireOrder[1]
const target = (s: GameState) => homeworld(s, s.empireOrder[1])
const ids: FleetId = 'lancer' as FleetId

function place(s: GameState, owner: EmpireId, types: ShipType[], id: string): GameState {
  const { systemId } = target(s)
  return edit(s, (d) => {
    d.fleets[id as FleetId] = {
      id: id as FleetId,
      owner,
      ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
      systemId,
      path: [],
      progress: 0,
    }
  })
}

/** An empire holds this machine, on its homeworld. */
const give = (s: GameState, owner: EmpireId, project: MegaprojectId) => {
  const built = edit(s, (d) => void d.megaprojects.push({ project, planetId: homeworld(d, owner).id, progress: 0, startedAt: 0, finishedAt: 0, paid: { credits: 0, alloys: 0 } }))
  return syncMegaprojects(s, built)
}

/** The player holds the lances, and its warships besiege the rival's homeworld (population 10). */
function siege(types: ShipType[] = ['frigate', 'frigate']): GameState {
  const s = edit(newGame({ rivals: 2 }), (d) => {
    d.fleets = {}
    const colony = d.planets[target(d).id].colony!
    colony.defense = 0
    colony.population = 10
  })
  return place(give(s, s.playerId, 'orbitalLances'), s.playerId, types, 'lancer')
}

const order = (s: GameState, planetId: PlanetId | null = target(s).id): Command => ({ type: 'bombard', empireId: s.playerId, fleetId: ids, planetId })
const reason = (s: GameState) => validateCommand(s, order(s))?.key
const bombarding = (types?: ShipType[]) => {
  const s = siege(types)
  return run(s, order(s))
}
const flag = (s: GameState) => s.fleets[ids].bombarding ?? null
const population = (s: GameState) => target(s).colony!.population

describe('ordering a bombardment', () => {
  it('needs the lances, warships, a war and a siege', () => {
    const s = siege()
    expect(reason(s)).toBeUndefined()
    expect(reason(edit(s, (d) => void (d.empires[d.playerId].machines = [])))).toBe('error.noLances')
    expect(reason(siege(['scout']))).toBe('error.noWarships')
    expect(reason(edit(s, (d) => void (d.planets[target(d).id].colony!.defense = 5)))).toBe('error.notBesieged')
    expect(reason(edit(s, (d) => void (d.fleets[ids].systemId = homeworld(d).systemId)))).toBe('error.notInSystem')
    expect(reason(edit(s, (d) => void (d.options.diplomacy = true)))).toBe('error.notAtWar')
    expect(validateCommand(s, order(s, homeworld(s).id))?.key).toBe('error.notInSystem')
    expect(validateCommand(s, order(s, null))?.key).toBe('error.notBombarding')
  })

  it('doesn’t work against the Aegis', () => {
    const s = siege()
    expect(reason(give(s, rivalOf(s), 'aegis'))).toBe('error.aegisProtected')
  })

  it('warns the colony’s owner, once', () => {
    const s = siege()
    const warned = (x: GameState) => x.log.filter((e) => e.message.key === 'log.colonyBombarded').map((e) => e.empireId)
    const once = run(s, order(s))
    expect(warned(once)).toEqual([rivalOf(s)])
    expect(warned(run(once, order(s)))).toHaveLength(1)
  })
})

describe('bombardment', () => {
  it('kills people day by day, by the fleet’s attack up to a limit', () => {
    const s = bombarding()
    const loss = 2 * SHIPS.frigate.attack * LANCES.perAttack
    expect(bombardLoss(s, bombardersOf(s, target(s)))).toBeCloseTo(loss)
    expect(population(stepMany(s, 3 * DAY))).toBeCloseTo(10 - 3 * loss)
    const many = bombarding(Array.from({ length: 12 }, () => 'battleship' as const))
    expect(population(dailyBombardment(many))).toBe(10 - LANCES.maxPerDay)
  })

  it('ends in surrender, on the day foretold', () => {
    let s = bombarding(['battleship', 'battleship', 'battleship'])
    const rival = rivalOf(s)
    const planet = target(s)
    const buildings = planet.surface.filter((t) => t.building).length
    const days = daysToSurrender(s, planet, bombardersOf(s, planet))!
    for (let i = 1; i < days; i++) s = dailyBombardment(s)
    expect(s.planets[planet.id].colony!.owner).toBe(rival)
    s = dailyBombardment(s)
    const taken = s.planets[planet.id]
    expect(taken.colony).toMatchObject({ owner: s.playerId, population: LANCES.surrenderBelow, defense: 0, shipQueue: [] })
    expect(taken.surface.filter((t) => t.building)).toHaveLength(buildings)
    expect(flag(s)).toBeNull()
    const keys = (id: EmpireId) => s.log.filter((e) => e.empireId === id).map((e) => e.message.key)
    expect(keys(s.playerId)).toContain('log.colonySurrendered')
    expect(keys(rival)).toContain('log.colonyLost')
  })

  it('goes to whoever hits hardest', () => {
    let s = bombarding()
    const third = s.empireOrder[2]
    s = place(give(s, third, 'orbitalLances'), third, ['battleship'], 'other')
    // Allies of convenience: at peace with each other, at war with the rival.
    s = edit(s, (d) => {
      d.options.diplomacy = true
      const base = { since: 0, truceUntil: null, lastBattle: null, captured: {}, treaty: false, declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }
      const [me, rival] = d.empireOrder
      d.relations = { [`${me}|${rival}`]: { ...base, status: 'war' }, [`${rival}|${third}`]: { ...base, status: 'war' }, [`${me}|${third}`]: { ...base, status: 'peace' } }
      d.fleets['other' as FleetId].bombarding = target(d).id
      d.planets[target(d).id].colony!.population = 1
    })
    expect(dailyBombardment(s).planets[target(s).id].colony!.owner).toBe(third)
  })

  it('waits while help for the colony is there', () => {
    const s = place(bombarding(), rivalOf(siege()), ['frigate'], 'help')
    const after = dailyBombardment(s)
    expect(population(after)).toBe(10)
    expect(flag(after)).toBe(target(s).id)
    expect(daysToSurrender(s, target(s), firingOn(s, target(s)))).toBeNull()
    // Unarmed ships are no help.
    expect(population(dailyBombardment(place(bombarding(), rivalOf(s), ['scout'], 'help')))).toBeLessThan(10)
  })

  it('ends with another order, or once it is no longer possible', () => {
    const s = bombarding()
    expect(flag(run(s, order(s, null)))).toBeNull()
    const to = s.systems[target(s).systemId].neighbours[0]
    expect(flag(run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: ids, to }))).toBeNull()
    expect(flag(run(s, { type: 'setPatrol', empireId: s.playerId, fleetId: ids, systems: [target(s).systemId, to] }))).toBeNull()
    const ended = (change: (d: GameState) => void) => dailyBombardment(edit(s, change))
    for (const after of [
      ended((d) => void (d.planets[target(d).id].colony!.defense = 5)),
      ended((d) => void (d.empires[d.playerId].machines = [])),
      ended((d) => void (d.empires[rivalOf(d)].machines = ['aegis'])),
      ended((d) => void (d.options.diplomacy = true)),
    ]) {
      expect(flag(after)).toBeNull()
      expect(population(after)).toBe(10)
    }
    const gone = dailyBombardment(edit(s, (d) => void (d.planets[target(d).id].colony = null)))
    expect(flag(gone)).toBeNull()
  })

  it('goes on when fleets merge', () => {
    const s = place(bombarding(), siege().playerId, ['frigate'], 'more')
    const merged = run(s, { type: 'mergeFleets', empireId: s.playerId, fleetId: 'more' as FleetId, otherFleetId: ids })
    expect(merged.fleets['more' as FleetId].bombarding).toBe(target(s).id)
  })

  it('takes a megaproject along', () => {
    let s = bombarding(['battleship', 'battleship'])
    s = give(s, rivalOf(s), 'lightspeed')
    s = edit(s, (d) => void (d.planets[target(d).id].colony!.population = 1.1))
    const after = stepMany(s, DAY)
    expect(after.empires[s.playerId].machines).toContain('lightspeed')
  })

  it('is kept in saves', () => {
    const s = bombarding()
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(deserializeGame(serializeGame(edit(s, (d) => void (d.fleets[ids].bombarding = 'x' as PlanetId))))).toBeNull()
  })
})

describe('a computer rival with the lances', () => {
  /** The player's empire as a computer plays it, its target the besieged colony. */
  const planned = (s: GameState) => {
    const ready = edit({ ...s, tick: 500 * DAY }, (d) => void (d.ai[d.playerId] = { colonies: {}, threats: {}, target: null }))
    const seen = observe(edit(ready, (d) => void (d.empires[d.playerId].knowledge[target(d).systemId] = 'visible')), s.playerId)
    return planMilitary(contextFor(seen, s.playerId))
  }

  it('bombards the colony it besieges, and needs no transports', () => {
    const after = planned(siege())
    expect(flag(after)).toBe(target(after).id)
    expect(transportsNeeded(contextFor(after, after.playerId))).toBe(0)
    const without = planned(edit(siege(), (d) => void (d.empires[d.playerId].machines = [])))
    expect(flag(without)).toBeNull()
    expect(transportsNeeded(contextFor(without, without.playerId))).toBeGreaterThan(0)
    const shielded = planned(give(siege(), rivalOf(siege()), 'aegis'))
    expect(flag(shielded)).toBeNull()
    expect(transportsNeeded(contextFor(shielded, shielded.playerId))).toBeGreaterThan(0)
  })
})
