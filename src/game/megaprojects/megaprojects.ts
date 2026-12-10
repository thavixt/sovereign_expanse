// Megaprojects (see docs/MEGAPROJECTS.md): starting a site, the research put into it, and what
// happens when its planet changes hands or is destroyed. What the finished machines do is in
// modifiers.ts and visibility.ts, read from each empire's `machines`.
import { ABANDONED_REFUND, MAX_DAILY_SHARE, MEGAPROJECTS, NEWS_SHARES, type MegaprojectId } from '../data/megaprojects'
import { hasTech } from '../economy/modifiers'
import { isBesieged, logEvent } from '../state'
import type { EmpireId, GameMessage, GameState, Megaproject, PlanetId } from '../types'
import { activeSite, machineOf, siteAt, siteOwner, siteShare, unfinishedSites } from './sites'

const err = (key: string, params?: GameMessage['params']): GameMessage => ({ key: `error.${key}`, ...(params ? { params } : {}) })

/** Why the empire can't start this project anywhere now, or null. */
export function projectBlocker(state: GameState, empireId: EmpireId, project: MegaprojectId): GameMessage | null {
  if (!state.options.megaprojects) return err('noMegaprojects')
  const def = MEGAPROJECTS[project]
  const empire = state.empires[empireId]
  if (!def) return err('notFound')
  if (state.lostMegaprojects.includes(project)) return err('projectLost')
  if (machineOf(state, project)) return err('projectDone')
  if (unfinishedSites(state, empireId).length > 0) return err('projectUnderway')
  if (!hasTech(empire, def.requires)) return err('needsTech', { tech: def.requires })
  if (empire.credits < def.credits) return err('notEnoughCredits', { cost: def.credits })
  if (empire.alloys < def.alloys) return err('notEnoughAlloys', { cost: def.alloys })
  return null
}

export function validateStartMegaproject(state: GameState, empireId: EmpireId, project: MegaprojectId, planetId: PlanetId): GameMessage | null {
  const problem = projectBlocker(state, empireId, project)
  if (problem) return problem
  const planet = state.planets[planetId]
  if (!planet) return err('notFound')
  if (planet.colony?.owner !== empireId) return err('notYourColony')
  if (siteAt(state, planetId)) return err('siteTaken')
  if (!planet.surface.some((t) => t.building === 'researchLab')) return err('noResearchLab')
  if (isBesieged(state, planet)) return err('siteBesieged')
  return null
}

/** Tells every empire (`empire`: whose it is). */
function announce(state: GameState, what: string, site: Megaproject, empire?: EmpireId): GameState {
  const params = { project: site.project, planet: site.planetId, ...(empire ? { empire } : {}) }
  return state.empireOrder.reduce((s, id) => logEvent(s, id, { key: `log.megaproject.${what}`, params }, s.planets[site.planetId].systemId), state)
}

export function startMegaproject(state: GameState, empireId: EmpireId, project: MegaprojectId, planetId: PlanetId): GameState {
  const { credits, alloys } = MEGAPROJECTS[project]
  const empire = state.empires[empireId]
  const site: Megaproject = { project, planetId, progress: 0, startedAt: state.tick, finishedAt: null, paid: { credits, alloys } }
  const s: GameState = {
    ...state,
    megaprojects: [...state.megaprojects, site],
    empires: { ...state.empires, [empireId]: { ...empire, credits: empire.credits - credits, alloys: empire.alloys - alloys, megaprojectFocus: true } },
  }
  return announce(s, 'started', site, empireId)
}

/** Turns an empire's labs to its site (true) or back to its techs. */
export const focusMegaproject = (state: GameState, empireId: EmpireId, on: boolean): GameState => ({
  ...state,
  empires: { ...state.empires, [empireId]: { ...state.empires[empireId], megaprojectFocus: on } },
})

/** The project is finished: other sites of it are abandoned, part of their price given back. */
function finish(state: GameState, site: Megaproject, owner: EmpireId): GameState {
  const others = state.megaprojects.filter((m) => m.project === site.project && m !== site)
  const done: Megaproject = { ...site, progress: MEGAPROJECTS[site.project].cost, finishedAt: state.tick }
  let s: GameState = { ...state, megaprojects: state.megaprojects.filter((m) => !others.includes(m)).map((m) => (m === site ? done : m)) }
  s = announce(s, 'finished', done, owner)
  for (const other of others) {
    const loser = siteOwner(s, other)
    if (!loser) continue
    const credits = Math.round(other.paid.credits * ABANDONED_REFUND)
    const alloys = Math.round(other.paid.alloys * ABANDONED_REFUND)
    const empire = s.empires[loser]
    s = { ...s, empires: { ...s.empires, [loser]: { ...empire, credits: empire.credits + credits, alloys: empire.alloys + alloys } } }
    s = logEvent(s, loser, { key: 'log.megaproject.abandoned', params: { project: other.project, planet: other.planetId, credits, alloys } }, s.planets[other.planetId].systemId)
  }
  return s
}

/**
 * A day's research for the empire's site, if it is working on one. Returns the points left for
 * its techs.
 */
export function researchMegaproject(state: GameState, empireId: EmpireId, points: number): [GameState, number] {
  const site = activeSite(state, empireId)
  if (!site || points <= 0) return [state, points]
  const { cost } = MEGAPROJECTS[site.project]
  const used = Math.min(points, cost * MAX_DAILY_SHARE, cost - site.progress)
  const worked: Megaproject = { ...site, progress: site.progress + used }
  let s: GameState = { ...state, megaprojects: state.megaprojects.map((m) => (m === site ? worked : m)) }
  // Rounding aside, all of it.
  if (worked.progress >= cost - 1e-6) return [finish(s, worked, empireId), points - used]
  for (const [what, share] of Object.entries(NEWS_SHARES)) {
    if (siteShare(site) < share && siteShare(worked) >= share) s = announce(s, what, worked, empireId)
  }
  return [s, points - used]
}

/**
 * Brings megaprojects in line with who holds their planets, since `before`: everyone hears of
 * one that changed hands, those on ruined planets are gone (a finished one for good), and each
 * empire's `machines` list is refreshed.
 */
export function syncMegaprojects(before: GameState, state: GameState): GameState {
  if (before.planets === state.planets && before.megaprojects === state.megaprojects) return state
  let s = state
  for (const site of state.megaprojects) {
    const owner = siteOwner(s, site)
    if (owner === null) {
      const finished = site.finishedAt !== null
      s = { ...s, megaprojects: s.megaprojects.filter((m) => m !== site), lostMegaprojects: finished ? [...s.lostMegaprojects, site.project] : s.lostMegaprojects }
      s = announce(s, finished ? 'destroyed' : 'siteLost', site)
    } else {
      const old = siteOwner(before, site)
      if (old !== null && old !== owner) s = announce(s, 'taken', site, owner)
    }
  }
  for (const id of s.empireOrder) {
    const machines = s.megaprojects.filter((m) => m.finishedAt !== null && siteOwner(s, m) === id).map((m) => m.project)
    const empire = s.empires[id]
    if (machines.join() !== empire.machines.join()) s = { ...s, empires: { ...s.empires, [id]: { ...empire, machines } } }
  }
  return s
}
