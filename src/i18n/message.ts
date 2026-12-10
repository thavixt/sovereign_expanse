import type { TFunction } from 'i18next'
import type { Empire, EmpireId, Fleet, GameMessage, GameState, Planet, PlanetId, SystemId } from '../game/types'

/**
 * Translates a simulation message. Params are translated by name: `building`, `ship`, `tech`
 * and megaproject (`project`) ids become their display names, `planet`, `system` and `empire` ids their names; the rest
 * pass through.
 */
/** The parts of the state that names come from (they rarely change, unlike the whole state). */
export type NameSource = Pick<GameState, 'planets' | 'systems' | 'empires'>

export function formatMessage(t: TFunction, msg: GameMessage, game: NameSource): string {
  const params: Record<string, string | number> = {}
  for (const [name, value] of Object.entries(msg.params ?? {})) {
    if (name === 'building' || name === 'ship' || name === 'tech') params[name] = t(`${name}.${value}`)
    else if (name === 'project') params[name] = t(`megaproject.${value}`)
    else if (name === 'planet') params.planet = game.planets[value as PlanetId] ? planetName(game, game.planets[value as PlanetId]) : value
    else if (name === 'system') params.system = game.systems[value as SystemId]?.name ?? value
    else if (name === 'empire') params.empire = game.empires[value as EmpireId] ? empireName(t, game.empires[value as EmpireId]) : value
    else params[name] = value
  }
  return t(msg.key, params)
}

/** Display name of an empire: the typed name, or "<name> <title>" (the pirates have one of their own). */
export const empireName = (t: TFunction, empire: Empire): string =>
  empire.pirate ? t('pirates.name') : empire.title ? t(`empireTitle.${empire.title}`, { name: empire.name }) : empire.name

/** "Scout" for a single ship, "Frigate ×3" for one ship type, otherwise "Fleet of 5 ships". */
export function fleetLabel(t: TFunction, fleet: Fleet): string {
  const types = new Set(fleet.ships.map((s) => s.type))
  if (fleet.ships.length === 1) return t('fleet.single', { ship: t(`ship.${fleet.ships[0].type}`) })
  if (types.size === 1) return t('fleet.shipCount', { ship: t(`ship.${fleet.ships[0].type}`), count: fleet.ships.length })
  return t('fleet.group', { count: fleet.ships.length })
}

const ROMAN: [number, string][] = [
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

export function romanNumeral(n: number): string {
  let out = ''
  for (const [value, digits] of ROMAN) {
    while (n >= value) {
      out += digits
      n -= value
    }
  }
  return out
}

/** "Velorax III": the system name and the planet's orbit (not translated). */
export const planetName = (state: Pick<GameState, 'systems'>, planet: Planet): string =>
  `${state.systems[planet.systemId].name} ${romanNumeral(planet.orbit + 1)}`

/** A daily rate with its sign: "+3.2", "−0.5", "0". */
export function formatRate(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded === 0) return '0'
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`
}

/** 0xRRGGBB → "#rrggbb" for CSS. */
export const cssColor = (color: number): string => `#${color.toString(16).padStart(6, '0')}`
