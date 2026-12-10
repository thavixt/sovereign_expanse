import { describe, expect, it } from 'vitest'
import { captureColony } from '../combat/bombard'
import { validateCommand } from '../commands'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { secede } from '../events/unrest'
import { arrivalMerges, newShipMerges } from '../fleets/autoMerge'
import { dailyGuards, lostColonies } from '../fleets/guard'
import { hopDistances } from '../galaxy/graph'
import { updateVisibility } from '../galaxy/visibility'
import { deserializeGame, serializeGame } from '../save'
import { step as realStep } from '../step'
import type { Command, EmpireId, Fleet, FleetId, GameState, PlanetId, ShipId, ShipType, SystemId } from '../types'
import { edit, homeworld, newGame, run, stepMany } from './helpers'

const DAY = TICKS_PER_DAY
const MINE = 'f-mine' as FleetId
const FOE = 'f-foe' as FleetId

const fleet = (id: FleetId, owner: EmpireId, types: ShipType[], systemId: SystemId, hull = 1): Fleet => ({
  id,
  owner,
  ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull * hull })),
  systemId,
  path: [],
  progress: 0,
})

const frigates = (n: number): ShipType[] => Array.from({ length: n }, () => 'frigate')

/** Two of the player's, 4 Frigates of it at home, which it defends. `near`: a free system next to home, with a planet. */
function setup(types: ShipType[] = frigates(4), hull = 1) {
  const base = newGame({ rivals: 2 })
  const home = homeworld(base).systemId
  const rival = base.empireOrder[1]
  const hops = hopDistances(base.systems, home)
  const free = (Object.keys(base.systems) as SystemId[]).filter((id) => base.systems[id].planetIds.every((p) => !base.planets[p].colony && base.planets[p].type !== 'gas'))
  const near = free.find((id) => hops.get(id) === 1)!
  const far = free.find((id) => hops.get(id) === 5)!
  const s = updateVisibility(
    edit(base, (d) => {
      d.fleets = { [MINE]: { ...fleet(MINE, d.playerId, types, home, hull), guard: { post: home, retake: false } } } as GameState['fleets']
    }),
  )
  return { s, home, near, far, rival, planet: base.systems[near].planetIds[0] }
}

const add = (s: GameState, f: Fleet) => updateVisibility(edit(s, (d) => void (d.fleets[f.id] = f)))
const goal = (s: GameState, id = MINE) => {
  const f = dailyGuards(s).fleets[id]
  return f.path.at(-1) ?? f.systemId
}
const at = (s: GameState, systemId: SystemId) => updateVisibility(edit(s, (d) => void (d.fleets[MINE].systemId = systemId)))

describe('ordering a fleet to defend', () => {
  const order = (s: GameState, post: SystemId): Command => ({ type: 'setGuard', empireId: s.playerId, fleetId: MINE, guard: { post, retake: false } })

  it('needs warships and a system it knows', () => {
    const { s, home, far } = setup()
    expect(validateCommand(s, order(s, home))).toBeNull()
    expect(validateCommand(s, order(s, far))?.key).toBe('error.systemUnknown')
    const scout = setup(['scout']).s
    expect(validateCommand(scout, order(scout, home))?.key).toBe('error.noWarships')
    const none = run(s, { type: 'setGuard', empireId: s.playerId, fleetId: MINE, guard: null })
    expect(validateCommand(none, { type: 'setGuard', empireId: s.playerId, fleetId: MINE, guard: null })?.key).toBe('error.notDefending')
  })

  it('ends with any other order, and ends a patrol', () => {
    const { s, home, near } = setup()
    const id = { empireId: s.playerId, fleetId: MINE }
    expect(run(s, { type: 'moveFleet', ...id, to: near }).fleets[MINE].guard).toBeNull()
    const patrolling = run(s, { type: 'setPatrol', ...id, systems: [home, near] })
    expect(patrolling.fleets[MINE].guard).toBeNull()
    expect(run(patrolling, order(s, home)).fleets[MINE]).toMatchObject({ patrol: null, guard: { post: home } })
    expect(run(dailyGuards(at(s, near)), { type: 'stopFleet', ...id }).fleets[MINE].guard).toBeNull()
  })

  it('keeps it out of automatic merges', () => {
    const { s, home } = setup()
    const other = fleet('f-new' as FleetId, s.playerId, ['frigate'], home)
    expect(newShipMerges(s, add(s, other), s.playerId)).toEqual([])
    expect(arrivalMerges(add(s, { ...other, path: [home] }), add(s, other), s.playerId)).toEqual([])
  })

  it('is kept in saves', () => {
    const { s } = setup()
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(deserializeGame(serializeGame(edit(s, (d) => void (d.fleets[MINE].guard!.post = 'x' as SystemId))))).toBeNull()
  })
})

describe('a defending fleet', () => {
  it('waits at its post, and comes back to it', () => {
    const { s, home, near } = setup()
    expect(dailyGuards(s)).toBe(s)
    expect(goal(at(s, near))).toBe(home)
  })

  it('goes for enemies it can beat in its area, and no others', () => {
    const { s, home, near, rival } = setup()
    expect(goal(add(s, fleet(FOE, rival, frigates(3), near)))).toBe(near)
    expect(goal(add(s, fleet(FOE, rival, frigates(5), near)))).toBe(home)
    expect(goal(add(s, fleet(FOE, rival, ['scout'], near)))).toBe(home)
    // Coming its way: it meets them where they arrive.
    const coming = { ...fleet(FOE, rival, frigates(2), near), path: [home], progress: 0.4 }
    expect(goal(add(s, coming))).toBe(home)
  })

  it('knows only what its empire sees, and leaves what is too far', () => {
    const { s, home, far, rival } = setup()
    const s2 = add(s, fleet(FOE, rival, ['frigate'], far))
    expect(s2.empires[s.playerId].knowledge[far]).not.toBe('visible')
    expect(goal(s2)).toBe(home)
    const seen = edit(s2, (d) => void (d.empires[d.playerId].knowledge[far] = 'visible'))
    expect(goal(seen)).toBe(home)
  })

  it('doesn’t attack enemies at their own colonies, nor anyone at peace', () => {
    const { s, home, near, rival, planet } = setup()
    const foe = add(s, fleet(FOE, rival, ['frigate'], near))
    const colony = edit(foe, (d) => void (d.planets[planet].colony = { ...structuredClone(homeworld(d).colony!), owner: rival }))
    expect(goal(colony)).toBe(home)
    expect(goal(edit(foe, (d) => void (d.options.diplomacy = true)))).toBe(home)
  })

  it('goes for enemies at its colonies first', () => {
    const { s, home, near, rival } = setup()
    const [foe, raid] = [fleet(FOE, rival, ['frigate'], near), fleet('f-raid' as FleetId, rival, ['frigate'], home)]
    expect(goal(add(add(at(s, s.systems[home].neighbours.find((n) => n !== near)!), foe), raid))).toBe(home)
  })

  it('stays to fight, but falls back from a far stronger enemy', () => {
    const { s, home, near, rival } = setup()
    const here = at(s, near)
    expect(goal(add(here, fleet(FOE, rival, frigates(7), near)))).toBe(near)
    expect(goal(add(here, fleet(FOE, rival, frigates(9), near)))).toBe(home)
    // With its post held by them, and nowhere safe to go, it stays.
    expect(goal(add(s, fleet(FOE, rival, frigates(9), home)))).toBe(home)
  })

  it('goes for repairs when badly damaged, and stays until repaired', () => {
    const { s, home, near, rival } = setup(frigates(4), 0.4)
    const post = edit(s, (d) => void (d.fleets[MINE].guard!.post = near))
    expect(goal(at(post, near))).toBe(home)
    const hull = (share: number) => goal(edit(post, (d) => d.fleets[MINE].ships.forEach((x) => (x.hull = SHIPS.frigate.hull * share))))
    expect(hull(0.6)).toBe(home) // at the Shipyard already
    expect(hull(0.96)).toBe(near)
    expect(goal(add(post, fleet(FOE, rival, ['frigate'], near)))).toBe(home)
  })

  it('stops defending once it has no warships left', () => {
    const { s } = setup(['scout'])
    expect(dailyGuards(s).fleets[MINE].guard).toBeNull()
  })

  it('keeps still while a 2D battle or a battle on a lane holds it', () => {
    const { s, near } = setup()
    const away = at(s, near)
    expect(dailyGuards({ ...away, pendingBattles: [near] }).fleets[MINE].path).toEqual([])
  })

  it('drives off a raid on its own, and returns', () => {
    const { s, home, near, rival } = setup(frigates(8))
    let x = add(s, fleet(FOE, rival, frigates(2), near))
    for (let day = 0; day < 60; day++) x = stepMany(x, DAY)
    expect(x.fleets[FOE]).toBeUndefined()
    expect(x.fleets[MINE]).toMatchObject({ systemId: home, path: [], guard: { post: home } })
  })
})

describe('lost colonies', () => {
  /** A colony of the player's next to home, now the rival's. */
  function lost(types: ShipType[] = [...frigates(4), 'troopTransport', 'troopTransport'], by: 'capture' | 'revolt' = 'revolt') {
    const { s, home, near, rival, planet } = setup(types)
    const before = edit(s, (d) => {
      d.planets[planet].colony = { ...structuredClone(homeworld(d).colony!), population: 4, defense: 0 }
      d.fleets[MINE].guard!.retake = true
    })
    const after = by === 'revolt' ? secede(before, before.planets[planet], rival) : captureColony(before, before.planets[planet], rival, 4)
    return { s: updateVisibility(after), home, near, rival, planet }
  }

  it('are remembered until they are back, whoever took them', () => {
    for (const by of ['capture', 'revolt'] as const) {
      const { s, planet, rival } = lost(undefined, by)
      expect(lostColonies(s, s.playerId).map((p) => p.id)).toEqual([planet])
      expect(lostColonies(s, rival)).toEqual([])
      const back = updateVisibility(captureColony(s, s.planets[planet], s.playerId, 2))
      expect(lostColonies(back, s.playerId)).toEqual([])
      expect(lostColonies(back, rival).map((p) => p.id)).toEqual([planet])
      expect(deserializeGame(serializeGame(s))).toEqual(s)
    }
    const { s, planet } = lost()
    expect(deserializeGame(serializeGame(edit(s, (d) => void (d.lostColonies![planet][d.playerId] = 'x' as EmpireId))))).toBeNull()
  })

  it('are only remembered as far as they can be taken back', () => {
    const { s, planet } = lost()
    const none = (change: (d: GameState) => void) => expect(lostColonies(edit(s, change), s.playerId)).toEqual([])
    none((d) => void (d.options.diplomacy = true)) // at peace
    none((d) => void Object.assign(d.planets[planet], { colony: null, ruin: 'irradiated' }))
    none((d) => void (d.planets[planet].colony = null)) // seen to be gone
  })

  it('are retaken with troops enough', () => {
    const { s, near } = lost()
    expect(goal(s)).toBe(near)
    const stays = (types: ShipType[]) => {
      const x = lost(types)
      expect(goal(x.s)).toBe(x.home)
    }
    stays(frigates(4))
    const off = edit(s, (d) => void (d.fleets[MINE].guard!.retake = false))
    expect(goal(off)).not.toBe(near)
  })

  it('are not attempted against too strong a defense', () => {
    const { s, home, planet } = lost()
    expect(goal(edit(s, (d) => void (d.planets[planet].colony!.defense = 500)))).toBe(home)
  })

  it('come back in the game itself', () => {
    const { s, home, planet } = lost()
    let x = s
    for (let day = 0; day < 40; day++) x = stepMany(x, DAY)
    expect(x.planets[planet].colony!.owner).toBe(s.playerId)
    expect(x.fleets[MINE]).toMatchObject({ systemId: home, guard: { post: home, retake: true } })
  })

  it('are fought for in 2D if the player does that', () => {
    const { s, near, planet } = lost()
    let x = at(s, near)
    for (let t = 0; t < 10 * DAY && x.pendingInvasions.length === 0; t++) x = realStep(x, () => false, null, x.playerId)
    expect(x.pendingInvasions).toEqual([{ fleetId: MINE, planetId: planet as PlanetId }])
  })

  it('are bombarded with the Orbital Lances, without troops', () => {
    const { s, near, planet } = lost(frigates(4))
    const lances = edit(s, (d) => void (d.empires[d.playerId].machines = ['orbitalLances']))
    expect(goal(lances)).toBe(near)
    const x = dailyGuards(at(lances, near))
    expect(x.fleets[MINE]).toMatchObject({ bombarding: planet, guard: { retake: true } })
    // It keeps at it.
    expect(dailyGuards(x).fleets[MINE]).toMatchObject({ bombarding: planet, path: [] })
  })
})

describe('in a long game', () => {
  it('defending fleets keep working among rivals, and the same seed plays the same game', { timeout: 30_000 }, () => {
    const play = () => {
      let s = newGame({ seed: 'guards', galaxySize: 'small', rivals: 2, diplomacy: true, randomEvents: true, megaprojects: true })
      const home = homeworld(s).systemId
      s = edit(s, (d) => {
        for (let i = 0; i < 4; i++) {
          const id = `f-guard${i}` as FleetId
          d.fleets[id] = { ...fleet(id, d.playerId, [...frigates(6), 'troopTransport', 'troopTransport'], home), guard: { post: home, retake: true } }
        }
      })
      for (let tick = 0; tick < 300 * DAY && !s.outcome; tick++) s = realStep(s, (e) => !e.isPlayer)
      return s
    }
    const s = play()
    expect(s.tick).toBeGreaterThan(100 * DAY)
    expect(deserializeGame(serializeGame(s))).toEqual(s)
    expect(play()).toEqual(s)
  })
})
