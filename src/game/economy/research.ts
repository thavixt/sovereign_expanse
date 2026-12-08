// Research: one project at a time per empire, fed daily by its Research Labs. What finished
// techs do is in modifiers.ts.
import { ATOMIC_BOMBS } from '../data/ships'
import { TECH_EFFECTS, TECHS } from '../data/techs'
import { hasTech } from './modifiers'
import { logEvent } from '../state'
import type { Empire, EmpireId, GameState, TechId } from '../types'

export type ResearchBlocker = 'unknownTech' | 'techResearched' | 'techLocked'

/** Why the empire can't research `tech` now (an error code), or null if it can. */
export function researchBlocker(empire: Empire, tech: TechId): ResearchBlocker | null {
  const def = TECHS[tech]
  if (!def) return 'unknownTech'
  if (hasTech(empire, tech)) return 'techResearched'
  if (def.requires && !hasTech(empire, def.requires)) return 'techLocked'
  return null
}

/**
 * What researching `tech` takes: its prerequisites the empire doesn't have yet, the deepest
 * first, then the tech itself ([] if it is already researched).
 */
export function researchPath(empire: Empire, tech: TechId): TechId[] {
  const path: TechId[] = []
  for (let t: TechId | null = tech; t && !hasTech(empire, t); t = TECHS[t].requires) path.unshift(t)
  return path
}

/** Starts the first queued tech that can be researched now (prerequisites come first in the queue), or none. */
function startNext(empire: Empire): Empire {
  const i = empire.researchQueue.findIndex((tech) => researchBlocker(empire, tech) === null)
  if (i < 0) return { ...empire, researching: null }
  return { ...empire, researching: empire.researchQueue[i], researchQueue: empire.researchQueue.filter((_, j) => j !== i) }
}

const withEmpire = (state: GameState, empire: Empire): GameState => ({ ...state, empires: { ...state.empires, [empire.id]: empire } })

/** Makes `tech` the current project (null: none). The queue stays, without that tech. */
export function setResearch(state: GameState, empireId: EmpireId, tech: TechId | null): GameState {
  const empire = state.empires[empireId]
  return withEmpire(state, { ...empire, researching: tech, researchQueue: empire.researchQueue.filter((t) => t !== tech) })
}

/**
 * Adds `tech` to the end of the queue, after its prerequisites that are neither researched
 * nor planned. With no current project, the first of them starts at once.
 */
export function queueResearch(state: GameState, empireId: EmpireId, tech: TechId): GameState {
  const empire = state.empires[empireId]
  const planned = new Set<TechId | null>([empire.researching, ...empire.researchQueue])
  const queued = { ...empire, researchQueue: [...empire.researchQueue, ...researchPath(empire, tech).filter((t) => !planned.has(t))] }
  return withEmpire(state, queued.researching ? queued : startNext(queued))
}

/** Takes `tech` out of the queue, together with the queued techs that need it. */
export function unqueueResearch(state: GameState, empireId: EmpireId, tech: TechId): GameState {
  const empire = state.empires[empireId]
  const researchQueue = empire.researchQueue.filter((t) => !researchPath(empire, t).includes(tech))
  return withEmpire(state, { ...empire, researchQueue })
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
 * points reach its cost; the next tech in its queue then becomes the project. Points made
 * with no project selected are lost, as is any surplus beyond a finished project's cost. A finished tech applies at once; Hardened Hulls also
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
    empires: { ...state.empires, [empireId]: startNext({ ...empire, techs: [...empire.techs, tech], researchProgress: remaining }) },
  }
  // Atomic Bomb research gives the bombs themselves.
  if (tech === 'atomicBomb') {
    const e = s.empires[empireId]
    s = { ...s, empires: { ...s.empires, [empireId]: { ...e, atomicBombs: e.atomicBombs + ATOMIC_BOMBS } } }
  }
  // Hull techs also strengthen the ships already built.
  const hullGain = tech === 'hardenedHulls' ? TECH_EFFECTS.hullMultiplier : tech === 'compositeArmor' ? TECH_EFFECTS.armorMultiplier : 1
  if (hullGain !== 1) {
    const fleets = { ...s.fleets }
    for (const fleet of Object.values(fleets)) {
      if (fleet.owner !== empireId) continue
      fleets[fleet.id] = { ...fleet, ships: fleet.ships.map((ship) => ({ ...ship, hull: ship.hull * hullGain })) }
    }
    s = { ...s, fleets }
  }
  return logEvent(s, empireId, { key: 'log.techResearched', params: { tech } })
}
