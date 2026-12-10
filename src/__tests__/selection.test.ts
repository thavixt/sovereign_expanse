import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHIPS } from '../game/data/ships'
import type { FleetId, ShipId, SystemId } from '../game/types'
import { DEFAULT_SETTINGS } from '../settings'
import { useGameStore } from '../store/gameStore'
import { refreshSelection, selectedIds, selectionOf } from '../store/selection'

const options = { seed: 'group', galaxySize: 'small', rivals: 1, difficulty: 'normal', empireName: 'Groups', empireColor: 0x38bdf8, randomEvents: false } as const
const [A, B, C, FOE] = ['a', 'b', 'c', 'foe'] as FleetId[]

const store = () => useGameStore.getState()
const game = () => store().game!
const selected = () => [...selectedIds(store())]
let home: SystemId
let next: SystemId

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
  store().newGame(options)
  useGameStore.setState({ settings: { ...DEFAULT_SETTINGS, autoMergeFleets: false } })
  const g = structuredClone(game())
  home = g.empires[g.playerId].homeSystemId
  next = g.systems[home].neighbours[0]
  g.fleets = {}
  for (const id of [A, B, C, FOE]) {
    const owner = id === FOE ? g.empireOrder[1] : g.playerId
    g.fleets[id] = { id, owner, ships: [{ id: `${id}-0` as ShipId, type: 'scout', hull: SHIPS.scout.hull }], systemId: id === FOE ? g.empires[owner].homeSystemId : home, path: [], progress: 0 }
  }
  useGameStore.setState({ game: g, ...selectionOf([]) })
})
afterEach(() => vi.unstubAllGlobals())

describe('selecting several fleets', () => {
  it('adds and takes out fleets of the player’s', () => {
    store().toggleFleet(A)
    expect(store()).toMatchObject({ selectedFleetId: A, fleetGroup: [] })
    store().toggleFleet(B)
    expect(selected()).toEqual([A, B])
    store().toggleFleet(FOE)
    expect(selected()).toEqual([A, B])
    store().toggleFleet(A)
    expect(store()).toMatchObject({ selectedFleetId: B, fleetGroup: [] })
    store().toggleFleet(B)
    expect(selected()).toEqual([])
  })

  it('adds those in a box, and leaves a selected rival’s fleet out', () => {
    store().selectFleet(FOE)
    store().addFleets([FOE])
    expect(selected()).toEqual([FOE])
    store().addFleets([A, FOE, C])
    expect(selected()).toEqual([A, C])
    store().addFleets([A, B])
    expect(selected()).toEqual([A, C, B])
  })

  it('ends with a plain click on a fleet or a system', () => {
    store().addFleets([A, B])
    store().selectFleet(C)
    expect(selected()).toEqual([C])
    store().addFleets([A])
    store().selectSystem(next)
    expect(selected()).toEqual([])
    // A tap on a touch screen keeps them.
    store().addFleets([A, B])
    store().selectSystem(next, true)
    expect(selected()).toEqual([A, B])
  })
})

describe('orders to several fleets', () => {
  const destinations = () => [A, B, C].map((id) => game().fleets[id].path.at(-1) ?? game().fleets[id].systemId)

  it('go to all of them', () => {
    store().addFleets([A, B])
    store().sendFleets(next)
    expect(destinations()).toEqual([next, next, home])
    expect(store().notice).toBeNull()
  })

  it('go to those that can, with a notice only if none can', () => {
    store().selectFleet(A)
    store().sendFleets(next)
    store().addFleets([A, B])
    store().sendFleets(home) // B is already there
    expect(destinations()).toEqual([home, home, home])
    expect(store().notice).toBeNull()
    store().selectFleet(B)
    store().sendFleets(home)
    expect(store().notice?.message.key).toBe('error.alreadyThere')
  })

  it('F sends those not already on their way', () => {
    store().addFleets([A, B])
    useGameStore.setState({ hoveredSystemId: next })
    store().sendSelectedFleet()
    store().sendSelectedFleet()
    expect(destinations()).toEqual([next, next, home])
    expect(store().notice).toBeNull()
  })
})

describe('a group', () => {
  it('follows fleets that merge', () => {
    store().addFleets([A, B, C])
    store().issue({ type: 'mergeFleets', empireId: game().playerId, fleetId: C, otherFleetId: A })
    expect(selected()).toEqual([C, B])
    store().issueAll([{ type: 'mergeFleets', empireId: game().playerId, fleetId: B, otherFleetId: C }])
    expect(store()).toMatchObject({ selectedFleetId: B, fleetGroup: [] })
  })

  it('loses fleets that are gone, and stays the same array otherwise', () => {
    store().addFleets([A, B, C])
    const group = store().fleetGroup
    store().advance(5)
    expect(store().fleetGroup).toBe(group)
    const { [A]: _, ...fleets } = game().fleets
    expect(refreshSelection(store(), { ...game(), fleets })).toEqual({ selectedFleetId: B, fleetGroup: [B, C] })
  })
})
