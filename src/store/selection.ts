// Which fleets are selected: one (any empire's), or a group of two or more of the player's.
// `selectedFleetId` is always set with either; `fleetGroup` is empty for a single fleet.
import type { Fleet, FleetId, GameState } from '../game/types'

export interface FleetSelection {
  selectedFleetId: FleetId | null
  /** Two or more of the player's fleets selected together, or none. */
  fleetGroup: readonly FleetId[]
}

const NO_GROUP: readonly FleetId[] = []

/** The ids of every selected fleet. */
export const selectedIds = ({ selectedFleetId, fleetGroup }: FleetSelection): readonly FleetId[] =>
  fleetGroup.length > 0 ? fleetGroup : selectedFleetId ? [selectedFleetId] : NO_GROUP

/** The selection of exactly these fleets. */
export function selectionOf(ids: readonly FleetId[]): FleetSelection {
  const unique = [...new Set(ids)]
  return { selectedFleetId: unique[0] ?? null, fleetGroup: unique.length > 1 ? unique : NO_GROUP }
}

/** The player's fleets that are selected: those an order is for. */
export const ownSelected = (game: GameState, selection: FleetSelection): Fleet[] =>
  selectedIds(selection).flatMap((id) => (game.fleets[id]?.owner === game.playerId ? [game.fleets[id]] : []))

/**
 * The selection once fleets are gone, or merged into others (`merged`: from, into). The same
 * group stays the same array.
 */
export function refreshSelection(selection: FleetSelection, game: GameState, merged: ReadonlyMap<FleetId, FleetId> = new Map()): FleetSelection {
  const now = (id: FleetId): FleetId => (merged.has(id) ? now(merged.get(id)!) : id)
  const old = selectedIds(selection)
  const ids = old.map(now).filter((id) => game.fleets[id])
  // (Only these fields: what is passed in may be the whole store.)
  const { selectedFleetId, fleetGroup } = selection
  return ids.length === old.length && ids.every((id, i) => id === old[i]) ? { selectedFleetId, fleetGroup } : selectionOf(ids)
}
