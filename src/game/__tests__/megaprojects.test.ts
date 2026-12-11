import { describe, expect, it } from 'vitest'
import { contextFor } from '../ai/context'
import { planMegaproject } from '../ai/megaprojects'
import { planMilitary } from '../ai/fleets'
import { observe } from '../ai/memory'
import { maxDefense } from '../combat/combat'
import { applyCommand, validateCommand } from '../commands'
import { ABANDONED_REFUND, AI_MEGAPROJECTS, MAX_DAILY_SHARE, MEGAPROJECT_ATTITUDE, MEGAPROJECT_EFFECTS, MEGAPROJECT_IDS, MEGAPROJECTS, SABOTAGE_SHARE, type MegaprojectId } from '../data/megaprojects'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { attitudeOf } from '../diplomacy/attitude'
import { relationOf } from '../diplomacy/relations'
import { battleSpeed, shipSpeed } from '../economy/modifiers'
import { secede } from '../events/unrest'
import { updateVisibility, visibilityInputsChanged } from '../galaxy/visibility'
import { researchMegaproject, syncMegaprojects } from '../megaprojects/megaprojects'
import { activeSite, siteOwner } from '../megaprojects/sites'
import { deserializeGame, serializeGame } from '../save'
import { withPlanet } from '../state'
import { step as realStep } from '../step'
import type { Command, EmpireId, GameOptions, GameState, PlanetId } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const ALL_TECHS = ['planetaryShields', 'longRangeSensors', 'xenoterraforming'] as const

/** Everyone is rich, has the techs, and a Research Lab at home; no fleets. */
function game(options: Partial<GameOptions> = {}): GameState {
  return edit(newGame({ megaprojects: true, ...options }), (d) => {
    d.fleets = {}
    for (const id of d.empireOrder) {
      Object.assign(d.empires[id], { credits: 100_000, alloys: 100_000, techs: [...ALL_TECHS] })
      const { surface } = d.planets[homeworld(d, id).id]
      surface.find((t) => t.terrain === 'plain' && !t.building)!.building = 'researchLab'
    }
  })
}

const home = (s: GameState, owner = s.playerId): PlanetId => homeworld(s, owner).id
const order = (s: GameState, project: MegaprojectId = 'aegis', owner = s.playerId, planetId = home(s, owner)): Command => ({ type: 'startMegaproject', empireId: owner, project, planetId })
const rivalOf = (s: GameState) => s.empireOrder[1]
const start = (s: GameState, project: MegaprojectId = 'aegis', owner = s.playerId) => run(s, order(s, project, owner))
/** Works on the owner's site until it is done. */
function finish(s: GameState, owner = s.playerId): GameState {
  for (let i = 0; i < 200 && activeSite(s, owner); i++) [s] = researchMegaproject(s, owner, 1000)
  return updateVisibility(syncMegaprojects({ ...s, megaprojects: [] }, s))
}
const build = (s: GameState, project: MegaprojectId, owner = s.playerId) => finish(start(s, project, owner), owner)
const progress = (s: GameState, i = 0) => s.megaprojects[i].progress
/** The planet changes hands, with everything on it. */
const handOver = (s: GameState, planetId: PlanetId, owner: EmpireId) => {
  const planet = s.planets[planetId]
  return syncMegaprojects(s, withPlanet(s, { ...planet, colony: { ...planet.colony!, owner } }))
}
const logged = (s: GameState, key: string) => s.log.filter((e) => e.message.key === key).map((e) => e.empireId)

describe('starting a megaproject', () => {
  it('costs its price and tells everyone', () => {
    const s = game()
    const after = start(s)
    expect(after.megaprojects).toMatchObject([{ project: 'aegis', planetId: home(s), progress: 0, finishedAt: null }])
    expect(after.empires[s.playerId]).toMatchObject({ credits: 100_000 - MEGAPROJECTS.aegis.credits, alloys: 100_000 - MEGAPROJECTS.aegis.alloys })
    expect(logged(after, 'log.megaproject.started').sort()).toEqual([...s.empireOrder].sort())
  })

  it('is refused without what it needs', () => {
    const s = game()
    const reason = (x: GameState, cmd = order(x)) => validateCommand(x, cmd)?.key
    const me = (x: GameState) => x.empires[x.playerId]
    expect(reason(s)).toBeUndefined()
    expect(reason(game({ megaprojects: false }))).toBe('error.noMegaprojects')
    expect(reason(edit(s, (d) => void (me(d).techs = [])))).toBe('error.needsTech')
    expect(reason(edit(s, (d) => void (me(d).credits = 10)))).toBe('error.notEnoughCredits')
    expect(reason(edit(s, (d) => void (me(d).alloys = 10)))).toBe('error.notEnoughAlloys')
    expect(reason(s, order(s, 'aegis', s.playerId, home(s, rivalOf(s))))).toBe('error.notYourColony')
    expect(reason(newLab(s, null))).toBe('error.noResearchLab')
    expect(reason(besiege(s))).toBe('error.siteBesieged')
    expect(reason(start(s), order(s, 'lightspeed'))).toBe('error.projectUnderway')
    const built = build(s, 'aegis')
    expect(reason(built, order(s, 'lightspeed'))).toBe('error.siteTaken')
    expect(reason(built, order(s, 'aegis', rivalOf(s)))).toBe('error.projectDone')
    expect(reason(edit(s, (d) => void (d.lostMegaprojects = ['aegis'])))).toBe('error.projectLost')
    // The same project, at the same time, by someone else: a race.
    expect(reason(start(s), order(s, 'aegis', rivalOf(s)))).toBeUndefined()
  })
})

/** The player's home loses its Research Lab. */
function newLab(s: GameState, building: null): GameState {
  return edit(s, (d) => void d.planets[home(d)].surface.forEach((t) => t.building === 'researchLab' && (t.building = building)))
}
/** A rival's warship besieges the player's home. */
function besiege(s: GameState): GameState {
  return edit(s, (d) => {
    d.planets[home(d)].colony!.defense = 0
    d.fleets['siege' as never] = { id: 'siege', owner: rivalOf(d), ships: [{ id: 'siege-0', type: 'frigate', hull: 40 }], systemId: homeworld(d).systemId, path: [], progress: 0 } as never
  })
}

describe('working on it', () => {
  it('takes the labs’ points, at most 1% a day, and leaves the rest to techs', () => {
    const s = start(game())
    const limit = MEGAPROJECTS.aegis.cost * MAX_DAILY_SHARE
    const [some, none] = researchMegaproject(s, s.playerId, 4)
    expect([progress(some), none]).toEqual([4, 0])
    const [most, left] = researchMegaproject(s, s.playerId, limit + 5)
    expect([progress(most), left]).toEqual([limit, 5])
    // In the game itself.
    const researching = edit(s, (d) => void (d.empires[d.playerId].researching = 'hardenedHulls'))
    const after = stepMany(researching, 5 * DAY)
    expect(progress(after)).toBeGreaterThan(0)
    expect(after.empires[s.playerId].researchProgress).toEqual({})
  })

  it('can be left for techs and taken up again', () => {
    const s = start(game())
    const off = run(s, { type: 'focusMegaproject', empireId: s.playerId, on: false })
    expect(researchMegaproject(off, s.playerId, 4)).toEqual([off, 4])
    const on = run(off, { type: 'focusMegaproject', empireId: s.playerId, on: true })
    expect(researchMegaproject(on, s.playerId, 4)[1]).toBe(0)
  })

  it('pauses while besieged or without a lab', () => {
    const s = start(game())
    for (const paused of [besiege(s), newLab(s, null)]) expect(researchMegaproject(paused, s.playerId, 4)).toEqual([paused, 4])
  })

  it('tells everyone at half and nearly done', () => {
    const at = (share: number) => edit(start(game()), (d) => void (d.megaprojects[0].progress = MEGAPROJECTS.aegis.cost * share - 1))
    for (const [share, key] of [[0.5, 'halfway'], [0.9, 'nearlyDone']] as const) {
      const [after] = researchMegaproject(at(share), at(share).playerId, 5)
      expect(logged(after, `log.megaproject.${key}`)).toHaveLength(after.empireOrder.length)
    }
  })

  it('is finished by the first; the others get part of their price back', () => {
    let s = game()
    const rival = rivalOf(s)
    s = start(start(s), 'aegis', rival)
    const after = finish(s)
    expect(after.megaprojects).toHaveLength(1)
    expect(after.megaprojects[0].finishedAt).toBe(s.tick)
    expect(after.empires[s.playerId].machines).toEqual(['aegis'])
    expect(after.empires[rival].machines).toEqual([])
    expect(after.empires[rival].credits).toBe(100_000 - MEGAPROJECTS.aegis.credits * (1 - ABANDONED_REFUND))
    expect(logged(after, 'log.megaproject.abandoned')).toEqual([rival])
  })
})

describe('its planet', () => {
  it('takes an unfinished one along, progress and all', () => {
    const s = edit(start(game()), (d) => void (d.megaprojects[0].progress = 700))
    const rival = rivalOf(s)
    const taken = handOver(s, home(s), rival)
    expect(siteOwner(taken, taken.megaprojects[0])).toBe(rival)
    expect(logged(taken, 'log.megaproject.taken')).toHaveLength(s.empireOrder.length)
    expect(progress(researchMegaproject(taken, rival, 4)[0])).toBe(704)
    expect(activeSite(taken, s.playerId)).toBeNull()
    // With one of its own, the conqueror works on the one nearest to done.
    const own = start(s, 'lightspeed', rival)
    expect(activeSite(handOver(own, home(s), rival), rival)?.project).toBe('aegis')
  })

  it('takes a finished one along, effect and all', () => {
    const s = build(game(), 'aegis')
    const rival = rivalOf(s)
    const taken = handOver(s, home(s), rival)
    expect(taken.empires[s.playerId].machines).toEqual([])
    expect(taken.empires[rival].machines).toEqual(['aegis'])
  })

  it('takes it along when it breaks away', () => {
    const s = build(game(), 'aegis')
    const gone = syncMegaprojects(s, secede(s, s.planets[home(s)], rivalOf(s)))
    expect(gone.empires[rivalOf(s)].machines).toEqual(['aegis'])
  })

  it('destroyed: an unfinished one can be started again, a finished one never', () => {
    const bomb = (s: GameState) => {
      const armed = edit(s, (d) => {
        d.empires[rivalOf(d)].atomicBombs = 1
        d.empires[rivalOf(d)].knowledge[homeworld(d).systemId] = 'visible'
        // The player lives on elsewhere, so the game goes on.
        const other = Object.values(d.planets).find((p) => !p.colony && p.type !== 'gas')!
        other.colony = { ...d.planets[home(d)].colony! }
      })
      return applyCommand(armed, { type: 'dropAtomicBomb', empireId: rivalOf(s), planetId: home(s) })
    }
    const unfinished = bomb(start(game()))
    expect(unfinished.megaprojects).toEqual([])
    expect(unfinished.lostMegaprojects).toEqual([])
    expect(logged(unfinished, 'log.megaproject.siteLost').length).toBeGreaterThan(0)
    const finished = bomb(build(game(), 'aegis'))
    expect(finished.megaprojects).toEqual([])
    expect(finished.lostMegaprojects).toEqual(['aegis'])
    expect(finished.empires[finished.playerId].machines).toEqual([])
  })

  it('is seen by everyone, as long as it stands', () => {
    const s = start(game({ diplomacy: true }))
    const { systemId } = homeworld(s)
    for (const id of s.empireOrder) expect(s.empires[id].knowledge[systemId]).toBe('visible')
    // Which is first contact.
    expect(relationOf(s, s.playerId, rivalOf(s))).toBeDefined()
    const gone = updateVisibility({ ...s, megaprojects: [] })
    expect(gone.empires[rivalOf(s)].knowledge[systemId]).toBe('explored')
    expect(visibilityInputsChanged(s, { ...s, megaprojects: [] })).toBe(true)
  })

  it('can be sabotaged until it is finished', () => {
    const spied = (s: GameState) =>
      edit(s, (d) => {
        const [me, rival] = d.empireOrder
        d.relations[`${me}|${rival}`] ??= { status: 'peace', since: 0, truceUntil: null, lastBattle: null, captured: {}, treaty: false, declaredBy: null, warEndedAt: null, broken: [], lastProposal: null, trade: false, tradeCancelled: null, gifts: [], incidents: [] }
        d.empires[rival].networks[me] = { funding: 'low', strength: 100, reached: 3, warnedAt: null }
        // Nothing else there to wreck.
        for (const t of d.planets[home(d)].surface) if (t.building !== 'shipyard') t.building = null
      })
    const strike = (s: GameState): Command => ({ type: 'spyMission', empireId: rivalOf(s), target: s.playerId, mission: 'sabotage', planetId: home(s) })
    const site = spied(edit(start(game({ diplomacy: true })), (d) => void (d.megaprojects[0].progress = 700)))
    let after = site
    for (let rng = 1; rng < 100 && progress(after) === 700; rng++) after = applyCommand({ ...site, rng: rng * 7919 }, strike(site))
    expect(progress(after)).toBe(700 - SABOTAGE_SHARE * MEGAPROJECTS.aegis.cost)
    const machine = spied(build(game({ diplomacy: true }), 'aegis'))
    expect(validateCommand(machine, strike(machine))?.key).toBe('error.nothingToSabotage')
  })
})

describe('the machines', () => {
  it('Aegis: all its holder’s colonies are better defended', () => {
    const s = game()
    const before = maxDefense(s, homeworld(s))
    const built = build(s, 'aegis')
    expect(maxDefense(built, homeworld(built))).toBe(before * MEGAPROJECT_EFFECTS.defenseMultiplier)
    expect(maxDefense(built, homeworld(built, rivalOf(s)))).toBe(maxDefense(s, homeworld(s, rivalOf(s))))
  })

  it('Deep-Space Array: its holder sees everything', () => {
    const built = build(game(), 'deepSpaceArray')
    const seen = (id: EmpireId) => Object.values(built.empires[id].knowledge).filter((k) => k === 'visible').length
    expect(seen(built.playerId)).toBe(Object.keys(built.systems).length)
    expect(seen(rivalOf(built))).toBeLessThan(Object.keys(built.systems).length)
  })

  it('Lightspeed Travel: its fleets are faster on the map, not in battle', () => {
    const s = game()
    const slow = s.empires[s.playerId]
    const fast = build(s, 'lightspeed').empires[s.playerId]
    expect(shipSpeed('frigate', fast)).toBeCloseTo(shipSpeed('frigate', slow) * MEGAPROJECT_EFFECTS.travelMultiplier)
    expect(battleSpeed('frigate', fast)).toBe(battleSpeed('frigate', slow))
    // Even the fastest ship can't skip a system in one tick.
    for (const { speed } of Object.values(SHIPS)) expect((speed * 1.25 * MEGAPROJECT_EFFECTS.travelMultiplier) / DAY).toBeLessThan(1)
  })
})

describe('computer rivals', () => {
  const late = (s: GameState) =>
    edit(s, (d) => {
      d.tick = AI_MEGAPROJECTS.fromDay * DAY
      const planet = d.planets[home(d, rivalOf(d))]
      planet.colony!.population = 40
      for (const t of planet.surface) if (t.terrain !== 'rough' && !t.building) t.building = 'researchLab'
    })
  const plan = (s: GameState) => planMegaproject(contextFor(s, rivalOf(s)))

  it('start one at their capital, once rich and late enough', () => {
    const s = late(game())
    expect(plan(s).megaprojects).toMatchObject([{ planetId: home(s, rivalOf(s)) }])
    expect(plan({ ...s, tick: 0 }).megaprojects).toEqual([])
    expect(plan(edit(s, (d) => void (d.empires[rivalOf(d)].credits = 100))).megaprojects).toEqual([])
    // Not one that someone else has nearly finished.
    const ahead = edit(start(s), (d) => void (d.megaprojects[0].progress = MEGAPROJECTS.aegis.cost * 0.6))
    expect(plan(ahead).megaprojects.filter((m) => m.project === 'aegis')).toHaveLength(1)
  })

  it('resent whoever has one', () => {
    const s = game({ diplomacy: true })
    const points = (x: GameState) => attitudeOf(x, rivalOf(x), x.playerId).factors.find((f) => f.reason === 'megaproject')?.points
    expect(points(s)).toBeUndefined()
    const started = start(s)
    expect(points(started)).toBe(MEGAPROJECT_ATTITUDE.site)
    expect(points(edit(started, (d) => void (d.megaprojects[0].progress = MEGAPROJECTS.aegis.cost - 1)))).toBe(MEGAPROJECT_ATTITUDE.site + MEGAPROJECT_ATTITUDE.siteDone)
    expect(points(finish(started))).toBe(MEGAPROJECT_ATTITUDE.machine)
  })

  it('go for it first', () => {
    // Two colonies of the player's, the one without a megaproject weaker.
    const s0 = late(start(game({ rivals: 1 })))
    let s = edit(s0, (d) => {
      // As far from the rival as the player's home.
      const { hops } = contextFor(s0, rivalOf(s0))
      const distance = hops.get(homeworld(d).systemId)!
      const other = Object.values(d.planets).find((p) => !p.colony && p.type !== 'gas' && hops.get(p.systemId) === distance)!
      other.colony = { ...structuredClone(d.planets[home(d)].colony!), population: 3 }
      for (const id of Object.keys(d.systems)) d.empires[rivalOf(d)].knowledge[id as never] = 'visible'
      d.planets[home(d)].colony!.population = 4
    })
    s = observe(s, rivalOf(s))
    const target = (x: GameState) => planMilitary(contextFor(x, rivalOf(x))).ai[rivalOf(x)].target
    expect(target(s)).toBe(home(s))
    expect(target({ ...s, megaprojects: [] })).not.toBe(home(s))
  })
})

describe('games with megaprojects', () => {
  it('keep them through a save, and refuse damage', () => {
    const s = start(build(game(), 'aegis'), 'lightspeed', rivalOf(game()))
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    const bad = (change: (d: GameState) => void) => deserializeGame(serializeGame(edit(s, change)))
    expect(bad((d) => void (d.megaprojects[0].progress = -1))).toBeNull()
    expect(bad((d) => void (d.megaprojects[0].project = 'nothing' as MegaprojectId))).toBeNull()
    expect(bad((d) => void (d.megaprojects[0].planetId = 'x' as PlanetId))).toBeNull()
    expect(bad((d) => void (d.empires[d.playerId].machines = ['nothing' as MegaprojectId]))).toBeNull()
  })

  it('play on correctly: machines and sight stay right, and the same seed plays the same game', { timeout: 30_000 }, () => {
    const play = () => {
      let s = newGame({ seed: 'mega', galaxySize: 'small', rivals: 2, diplomacy: true, megaprojects: true })
      for (let tick = 0; tick < 700 * DAY && !s.outcome; tick++) {
        s = realStep(s, () => true)
        if (tick % 9 !== 0) continue
        expect(updateVisibility(s), `tick ${s.tick}`).toBe(s)
        for (const id of s.empireOrder) {
          const held = s.megaprojects.filter((m) => m.finishedAt !== null && siteOwner(s, m) === id).map((m) => m.project)
          expect(s.empires[id].machines).toEqual(held)
        }
      }
      return s
    }
    const s = play()
    expect(s.megaprojects.length + s.lostMegaprojects.length).toBeGreaterThan(0)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(play()).toEqual(s)
  })

  it('have none when switched off', () => {
    let s = newGame({ seed: 'mega', galaxySize: 'small', rivals: 2, diplomacy: true })
    for (let tick = 0; tick < 500 * DAY && !s.outcome; tick++) s = realStep(s, () => true)
    expect(s.megaprojects).toEqual([])
    expect(MEGAPROJECT_IDS.length).toBeGreaterThan(0)
  })
})

describe('a computer rival with one project done', () => {
  it('starts the next at another colony', () => {
    let s = edit(build(game({ rivals: 1 }), 'aegis', rivalOf(game({ rivals: 1 }))), (d) => {
      d.tick = AI_MEGAPROJECTS.fromDay * DAY
      const rival = rivalOf(d)
      const capital = d.planets[home(d, rival)]
      capital.colony!.population = 40
      for (const t of capital.surface) if (t.terrain !== 'rough' && !t.building) t.building = 'researchLab'
      const other = Object.values(d.planets).find((p) => !p.colony && p.type !== 'gas')!
      other.colony = structuredClone(capital.colony!)
      other.surface.find((t) => t.terrain !== 'rough')!.building = 'researchLab'
    })
    const before = s.megaprojects.map((m) => m.planetId)
    s = planMegaproject(contextFor(s, rivalOf(s)))
    expect(s.megaprojects).toHaveLength(2)
    expect(before).not.toContain(s.megaprojects[1].planetId)
  })
})
