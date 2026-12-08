import { describe, expect, it } from 'vitest'
import { arrivalMerges, newShipMerges } from '../fleets/autoMerge'
import { SHIPS } from '../data/ships'
import { TICKS_PER_DAY } from '../data/time'
import { deserializeGame, serializeGame } from '../save'
import type { EmpireId, Fleet, FleetId, GameState, ShipId, ShipType, SystemId } from '../types'
import { edit, newGame, run, stepMany } from './helpers'

const MINE = 'f-mine' as FleetId

const fleet = (id: string, owner: EmpireId, types: ShipType[], systemId: SystemId): Fleet => ({
  id: id as FleetId,
  owner,
  ships: types.map((type, i) => ({ id: `${id}-${i}` as ShipId, type, hull: SHIPS[type].hull })),
  systemId,
  path: [],
  progress: 0,
})

/** Three colony-free systems in a row (a – x – b), one Frigate of the player's at `a`, and no other fleets. */
function setup() {
  const base = newGame()
  const free = (id: SystemId) => base.systems[id].planetIds.every((p) => !base.planets[p].colony)
  const x = (Object.keys(base.systems) as SystemId[]).find((id) => {
    const ends = base.systems[id].neighbours.filter(free)
    return free(id) && ends.some((p) => ends.some((q) => q !== p && !base.systems[p].neighbours.includes(q)))
  })!
  const ends = base.systems[x].neighbours.filter(free)
  // Two ends with no lane between them: every route from one to the other is 2 lanes long.
  const [a, b] = ends.flatMap((p) => ends.filter((q) => q !== p && !base.systems[p].neighbours.includes(q)).map((q) => [p, q]))[0]
  const s = edit(base, (d) => {
    d.fleets = {}
    d.fleets[MINE] = fleet('f-mine', d.playerId, ['frigate'], a)
  })
  return { s, a, b, x, rival: base.empireOrder[1] }
}

/** Ticks for a Frigate to cross `lanes` lanes. */
const ticksFor = (lanes: number) => Math.ceil((lanes / SHIPS.frigate.speed) * TICKS_PER_DAY)

const patrol = (s: GameState, systems: [SystemId, SystemId] | null) => run(s, { type: 'setPatrol', empireId: s.playerId, fleetId: MINE, systems })

describe('patrols', () => {
  it('sails back and forth between the two systems', () => {
    const { s: start, a, b } = setup()
    let s = patrol(start, [a, b])
    // Already at the first end: off to the second.
    expect(s.fleets[MINE]).toMatchObject({ patrol: { systems: [a, b], heading: 1 } })
    expect(s.fleets[MINE].path).toHaveLength(2)
    expect(s.fleets[MINE].path.at(-1)).toBe(b)
    s = stepMany(s, ticksFor(2))
    expect(s.fleets[MINE].systemId).toBe(b)
    // At the next tick it turns back towards the first end, and gets there.
    s = stepMany(s, 1)
    expect(s.fleets[MINE].patrol?.heading).toBe(0)
    expect(s.fleets[MINE].path.at(-1)).toBe(a)
    // One tick of this leg is already sailed.
    s = stepMany(s, ticksFor(2) - 1)
    expect(s.fleets[MINE]).toMatchObject({ systemId: a, path: [] })
  })

  it('goes to the first end first when it starts elsewhere', () => {
    const { s: start, b, x } = setup()
    const s = patrol(start, [x, b])
    expect(s.fleets[MINE]).toMatchObject({ path: [x], patrol: { heading: 0 } })
  })

  it('ends with a move or stop order, or when cancelled', () => {
    const { s: start, a, b, x } = setup()
    let s = patrol(start, [a, b])
    s = run(s, { type: 'moveFleet', empireId: s.playerId, fleetId: MINE, to: x })
    expect(s.fleets[MINE].patrol).toBeNull()

    s = patrol(start, [a, b])
    s = run(s, { type: 'stopFleet', empireId: s.playerId, fleetId: MINE })
    expect(s.fleets[MINE].patrol).toBeNull()

    s = patrol(start, [a, b])
    s = patrol(s, null)
    // It goes on to where it was heading, and stops there.
    expect(s.fleets[MINE]).toMatchObject({ patrol: null })
    expect(s.fleets[MINE].path.at(-1)).toBe(b)
    s = stepMany(s, ticksFor(2) + 5)
    expect(s.fleets[MINE]).toMatchObject({ systemId: b, path: [] })
  })

  it('rejects the same system twice, and ending a patrol that does not exist', () => {
    const { s, a } = setup()
    expect(() => patrol(s, [a, a])).toThrow('error.patrolSameSystem')
    expect(() => patrol(s, null)).toThrow('error.notPatrolling')
  })

  it('stays to fight an armed enemy fleet where it stopped', () => {
    const { s: start, a, b, rival } = setup()
    let s = patrol(start, [a, b])
    s = stepMany(s, ticksFor(2))
    expect(s.fleets[MINE].systemId).toBe(b)
    s = edit(s, (d) => void (d.fleets['f-enemy' as FleetId] = fleet('f-enemy', rival, ['battleship'], b)))
    s = stepMany(s, 1)
    expect(s.fleets[MINE]?.path ?? []).toEqual([])
  })

  it('takes no part in automatic merges', () => {
    const { s: start, a, b } = setup()
    let s = patrol(start, [a, b])
    s = stepMany(s, ticksFor(2))
    // Another fleet of the player's arrives where the patroller stopped, and a new ship is built there.
    const before = edit(s, (d) => {
      d.fleets['f-other' as FleetId] = { ...fleet('f-other', d.playerId, ['frigate'], a), path: [b], progress: 0.99 }
    })
    const after = edit(before, (d) => {
      d.fleets['f-other' as FleetId] = fleet('f-other', d.playerId, ['frigate'], b)
      d.fleets['f-new' as FleetId] = fleet('f-new', d.playerId, ['scout'], b)
    })
    const merges = [...arrivalMerges(before, after, after.playerId), ...newShipMerges(before, after, after.playerId)]
    expect(merges.some((m) => m.type === 'mergeFleets' && (m.fleetId === MINE || m.otherFleetId === MINE))).toBe(false)
  })

  it('survives a save round trip', () => {
    const { s: start, a, b } = setup()
    const s = patrol(start, [a, b])
    expect(deserializeGame(serializeGame(s))?.fleets[MINE].patrol).toEqual({ systems: [a, b], heading: 1 })
  })
})
