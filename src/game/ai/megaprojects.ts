// A computer rival's megaprojects: once rich enough it starts one at its capital, where its
// fleets gather anyway, and later ones nearby. How it reacts to others' is in attitude.ts and fleets.ts.
import { AI_MEGAPROJECT_ORDER, AI_MEGAPROJECTS, MEGAPROJECTS } from '../data/megaprojects'
import { TICKS_PER_DAY } from '../data/time'
import { empireReport } from '../economy/economy'
import { siteShare } from '../megaprojects/sites'
import { isBesieged } from '../state'
import type { GameState, SystemId } from '../types'
import { act, type AiContext } from './context'
import { canAfford } from './economy'

export function planMegaproject(ctx: AiContext): GameState {
  const s = ctx.state
  if (!s.options.megaprojects || s.tick < AI_MEGAPROJECTS.fromDay * TICKS_PER_DAY) return s
  if (ctx.colonies.some((p) => isBesieged(s, p))) return s
  const me = ctx.empire.id
  if (empireReport(s, me).research < AI_MEGAPROJECTS.minResearch) return s
  // Each planet has room for one: the next goes to the colony nearest the capital.
  const distance = (systemId: SystemId) => ctx.hops.get(systemId) ?? Infinity
  const byDistance = [...ctx.colonies].sort((a, b) => distance(a.systemId) - distance(b.systemId) || a.id.localeCompare(b.id))
  for (const project of AI_MEGAPROJECT_ORDER[ctx.empire.temperament]) {
    if (!canAfford(ctx, MEGAPROJECTS[project])) continue
    if (s.megaprojects.some((m) => m.project === project && siteShare(m) > AI_MEGAPROJECTS.rivalShare)) continue
    for (const planet of byDistance) {
      const next = act(s, { type: 'startMegaproject', empireId: me, project, planetId: planet.id })
      if (next !== s) return next
    }
  }
  return s
}
