import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { validateCommand } from '../../game/commands'
import { MEGAPROJECT_IDS, MEGAPROJECTS, type MegaprojectId } from '../../game/data/megaprojects'
import { priceFor } from '../../game/economy/money'
import { projectBlocker } from '../../game/megaprojects/megaprojects'
import { isPaused, machineOf, siteOwner, siteShare, unfinishedSites } from '../../game/megaprojects/sites'
import { coloniesOf } from '../../game/state'
import type { GameState, PlanetId } from '../../game/types'
import { cssColor, empireName, formatMessage, planetName } from '../../i18n/message'
import { useGameStore } from '../../store/gameStore'
import { MEGAPROJECT_ICON, RESEARCH_ICON } from '../icons'
import Cost from '../ui/Cost'
import { MEGAPROJECT_EFFECT_PARAMS } from './techText'

/**
 * The megaprojects: what each does, who is working on it or holds it, and starting one:
 * pick the project, then the planet, then confirm (everyone will see it).
 */
export default function MegaprojectSection({ game }: { game: GameState }) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const [picking, setPicking] = useState<MegaprojectId | null>(null)
  // The planet clicked once (a second click confirms).
  const [arming, setArming] = useState<PlanetId | null>(null)
  const me = game.playerId
  const empire = game.empires[me]
  const site = unfinishedSites(game, me)[0]
  const button = 'rounded-lg border px-3 py-1.5 text-xs transition disabled:opacity-45'
  const idle = 'border-amber-600/70 text-amber-200 enabled:hover:border-amber-400'

  const pick = (project: MegaprojectId | null) => {
    setPicking(project)
    setArming(null)
  }
  const start = (project: MegaprojectId, planetId: PlanetId) => ({ type: 'startMegaproject', empireId: me, project, planetId }) as const

  return (
    <section className="border-t border-slate-700/70 pt-4" aria-labelledby="megaprojects-title">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h3 id="megaprojects-title" className="text-sm font-semibold text-amber-300">
          <span aria-hidden="true">{MEGAPROJECT_ICON}</span> {t('megaprojects.title')}
        </h3>
        <p className="min-w-0 flex-1 text-xs text-slate-400">{t('megaprojects.hint')}</p>
        {site && !game.outcome && (
          <button type="button" onClick={() => issue({ type: 'focusMegaproject', empireId: me, on: !empire.megaprojectFocus })} className={`${button} ${idle}`}>
            {t(empire.megaprojectFocus ? 'megaprojects.workOnTechs' : 'megaprojects.workOnSite')}
          </button>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {MEGAPROJECT_IDS.map((project) => {
          const def = MEGAPROJECTS[project]
          const machine = machineOf(game, project)
          const lost = game.lostMegaprojects.includes(project)
          const sites = game.megaprojects.filter((m) => m.project === project)
          const blocker = projectBlocker(game, me, project)
          const open = picking === project && !blocker
          const planets = open ? coloniesOf(game, me).filter((p) => validateCommand(game, start(project, p.id)) === null) : []
          return (
            <li key={project} className={`rounded-lg border p-3 text-sm ${machine ? 'border-amber-500/60 bg-amber-500/10' : 'border-slate-700 bg-slate-800/40'}`}>
              <p className="font-semibold">{t(`megaproject.${project}`)}</p>
              <p className="mt-0.5 text-xs text-slate-300">{t(`megaprojectEffect.${project}`, MEGAPROJECT_EFFECT_PARAMS[project])}</p>
              {sites.map((m) => {
                const owner = siteOwner(game, m)
                if (!owner) return null
                const where = { empire: empireName(t, game.empires[owner]), planet: planetName(game, game.planets[m.planetId]) }
                return (
                  <div key={m.planetId} className="mt-2 text-xs">
                    <p style={{ color: cssColor(game.empires[owner].color) }}>
                      {m.finishedAt !== null ? t('megaprojects.heldBy', where) : t('megaprojects.workedOnBy', where)}
                    </p>
                    {m.finishedAt === null && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-950">
                          <div className="h-full rounded-full bg-amber-400" style={{ width: `${siteShare(m) * 100}%` }} />
                        </div>
                        <span className="text-slate-400 tabular-nums">
                          {t('megaprojects.percent', { value: Math.floor(siteShare(m) * 100) })}
                          {isPaused(game, m) && ` · ${t('megaprojects.paused')}`}
                        </span>
                      </div>
                    )}
                  </div>
                )
              })}
              {lost ? (
                <p className="mt-2 text-xs text-red-300">{t('error.projectLost')}</p>
              ) : (
                !machine && (
                  <>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-400 flex flex-col gap-1">
                        <Cost {...priceFor(empire, def)} have={empire} />
                        <span role="img" aria-label={t('topBar.research')}>
                          {RESEARCH_ICON} {def.cost}
                        </span>{' '}
                      </span>
                      <button type="button" disabled={blocker !== null} aria-expanded={open} onClick={() => pick(open ? null : project)} className={`${button} ${idle}`}>
                        {t('megaprojects.start')}
                      </button>
                    </div>
                    {blocker && <p className="mt-1 text-xs text-slate-400">{formatMessage(t, blocker, game)}</p>}
                    {open && (
                      <div className="mt-2 text-xs">
                        <p className="text-amber-200">{t(planets.length > 0 ? 'megaprojects.choosePlanet' : 'megaprojects.noPlanet')}</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {planets.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                if (arming !== p.id) {
                                  setArming(p.id)
                                  return
                                }
                                issue(start(project, p.id))
                                pick(null)
                              }}
                              className={`${button} ${arming === p.id ? 'border-red-400 bg-red-900/60 text-red-100' : idle}`}
                            >
                              {arming === p.id ? t('megaprojects.confirm') : planetName(game, p)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
