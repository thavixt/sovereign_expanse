// Icons only: every name comes from the dictionary.
import type { BuildingType, ShipType, Terrain } from '../game/types'

export const BUILDING_ICON: Record<BuildingType, string> = {
  habitatDome: '🏠',
  mine: '⛏️',
  tradeHub: '💱',
  researchLab: '🔬',
  shipyard: '🚀',
  defenseBattery: '🛡️',
}

export const SHIP_ICON: Record<ShipType, string> = {
  scout: '🛰️',
  colonyShip: '🌱',
  frigate: '⚔️',
  destroyer: '🗡️',
  cruiser: '🛡️',
  monitor: '🎯',
  battleship: '⚓',
  troopTransport: '🪖',
  suicideBomber: '💣',
  planetCracker: '🔱',
}

export const TERRAIN_CLASS: Record<Terrain, string> = {
  plain: 'bg-emerald-900/60 border-emerald-700/50',
  ore: 'bg-amber-900/60 border-amber-600/60',
  rough: 'bg-stone-800/80 border-stone-600/40 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgb(0_0_0/0.25)_6px_9px)]',
}

export const CREDITS_ICON = '🪙'
export const ALLOYS_ICON = '🔩'
export const RESEARCH_ICON = '🧬'
export const MEGAPROJECT_ICON = '◈'
