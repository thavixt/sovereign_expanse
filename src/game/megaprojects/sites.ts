// Lookups about megaproject sites and machines. A site has no owner of its own: it belongs to
// whoever owns the colony on its planet. Few imports, so every module can use it.
import { MEGAPROJECTS, type MegaprojectId } from '../data/megaprojects'
import { isBesieged } from '../state'
import type { EmpireId, GameState, Megaproject, PlanetId } from '../types'

type Sites = Pick<GameState, 'megaprojects' | 'planets'>

export const siteOwner = (state: Pick<GameState, 'planets'>, site: Megaproject): EmpireId | null => state.planets[site.planetId].colony?.owner ?? null

/** The site or machine on a planet. */
export const siteAt = (state: Pick<GameState, 'megaprojects'>, planetId: PlanetId): Megaproject | undefined =>
  state.megaprojects.find((m) => m.planetId === planetId)

/** The finished machine of a project, if there is one. */
export const machineOf = (state: Pick<GameState, 'megaprojects'>, project: MegaprojectId): Megaproject | undefined =>
  state.megaprojects.find((m) => m.project === project && m.finishedAt !== null)

/** How far along a site is, 0 to 1. */
export const siteShare = (site: Megaproject): number => Math.min(1, site.progress / MEGAPROJECTS[site.project].cost)

/** The unfinished sites an empire holds, the furthest along first. */
export const unfinishedSites = (state: Sites, empireId: EmpireId): Megaproject[] =>
  state.megaprojects.filter((m) => m.finishedAt === null && siteOwner(state, m) === empireId).sort((a, b) => siteShare(b) - siteShare(a))

/** Work stops while the planet is besieged or has no Research Lab. */
export const isPaused = (state: GameState, site: Megaproject): boolean => {
  const planet = state.planets[site.planetId]
  return isBesieged(state, planet) || !planet.surface.some((t) => t.building === 'researchLab')
}

/** The site an empire's research goes into now (null: its techs). */
export const activeSite = (state: GameState, empireId: EmpireId): Megaproject | null =>
  state.empires[empireId].megaprojectFocus ? (unfinishedSites(state, empireId).find((m) => !isPaused(state, m)) ?? null) : null
