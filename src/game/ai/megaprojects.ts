// A computer rival's megaprojects: once rich enough it starts one at its capital, where its
// fleets gather anyway. How it reacts to others' is in attitude.ts and fleets.ts.
import { AI_ALLOY_RESERVE, AI_CREDIT_RESERVE } from '../data/ai'
import { AI_MEGAPROJECT_ORDER, AI_MEGAPROJECTS, MEGAPROJECTS } from '../data/megaprojects'
import { TICKS_PER_DAY } from '../data/time'
import { empireReport } from '../economy/economy'
import { siteShare } from '../megaprojects/sites'
import { isBesieged } from '../state'
import type { GameState } from '../types'
import { act, type AiContext } from './context'

export function planMegaproject(ctx: AiContext): GameState {
  const s = ctx.state
  if (!s.options.megaprojects || s.tick < AI_MEGAPROJECTS.fromDay * TICKS_PER_DAY) return s
  if (ctx.colonies.some((p) => isBesieged(s, p))) return s
  const me = ctx.empire.id
  if (empireReport(s, me).research < AI_MEGAPROJECTS.minResearch) return s
  for (const project of AI_MEGAPROJECT_ORDER[ctx.empire.temperament]) {
    const { credits, alloys } = MEGAPROJECTS[project]
    if (s.empires[me].credits - credits < AI_CREDIT_RESERVE || s.empires[me].alloys - alloys < AI_ALLOY_RESERVE) continue
    if (s.megaprojects.some((m) => m.project === project && siteShare(m) > AI_MEGAPROJECTS.rivalShare)) continue
    for (const planet of ctx.colonies) {
      if (planet.systemId !== ctx.capital) continue
      const next = act(s, { type: 'startMegaproject', empireId: me, project, planetId: planet.id })
      if (next !== s) return next
    }
  }
  return s
}
