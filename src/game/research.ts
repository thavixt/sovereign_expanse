// Research: one project at a time per empire, fed daily by its Research Labs. What finished
// techs do is in modifiers.ts.
import { ATOMIC_BOMBS } from './data/ships'
import { TECH_EFFECTS, TECHS } from './data/techs'
import { hasTech } from './modifiers'
import { logEvent } from './state'
import type { Empire, EmpireId, GameState, TechId } from './types'

export type ResearchBlocker = 'unknownTech' | 'techResearched' | 'techLocked'

/** Why the empire can't research `tech` now (an error code), or null if it can. */
export function researchBlocker(empire: Empire, tech: TechId): ResearchBlocker | null {
  const def = TECHS[tech]
  if (!def) return 'unknownTech'
  if (hasTech(empire, tech)) return 'techResearched'
  if (def.requires && !hasTech(empire, def.requires)) return 'techLocked'
  return null
}

/** Points the empire has put into a tech so far (kept when it switches projects). */
export const researchProgress = (empire: Empire, tech: TechId): number => empire.researchProgress[tech] ?? 0

/** Days until the current project is done at `perDay` points a day, or null if never. */
export function researchDaysLeft(empire: Empire, perDay: number): number | null {
  if (!empire.researching || perDay <= 0) return null
  return Math.ceil((TECHS[empire.researching].cost - researchProgress(empire, empire.researching)) / perDay)
}

/**
 * Adds a day's research points to the empire's current project and finishes it when the
 * points reach its cost. Points made with no project selected are lost, as is any surplus
 * beyond a finished project's cost. A finished tech applies at once; Hardened Hulls also
 * strengthens the empire's existing ships.
 */
export function addResearch(state: GameState, empireId: EmpireId, points: number): GameState {
  const empire = state.empires[empireId]
  const tech = empire.researching
  if (!tech || points <= 0) return state
  const progress = researchProgress(empire, tech) + points
  if (progress < TECHS[tech].cost) {
    const updated = { ...empire, researchProgress: { ...empire.researchProgress, [tech]: progress } }
    return { ...state, empires: { ...state.empires, [empireId]: updated } }
  }

  const remaining = { ...empire.researchProgress }
  delete remaining[tech]
  let s: GameState = {
    ...state,
    empires: { ...state.empires, [empireId]: { ...empire, techs: [...empire.techs, tech], researching: null, researchProgress: remaining } },
  }
  // Atomic Bomb research gives the bombs themselves.
  if (tech === 'atomicBomb') {
    const e = s.empires[empireId]
    s = { ...s, empires: { ...s.empires, [empireId]: { ...e, atomicBombs: e.atomicBombs + ATOMIC_BOMBS } } }
  }
  if (tech === 'hardenedHulls') {
    const fleets = { ...s.fleets }
    for (const fleet of Object.values(fleets)) {
      if (fleet.owner !== empireId) continue
      fleets[fleet.id] = { ...fleet, ships: fleet.ships.map((ship) => ({ ...ship, hull: ship.hull * TECH_EFFECTS.hullMultiplier })) }
    }
    s = { ...s, fleets }
  }
  return logEvent(s, empireId, { key: 'log.techResearched', params: { tech } })
}
