import { useTranslation } from 'react-i18next'
import { MEGAPROJECTS } from '../../game/data/megaprojects'
import { TECH_BRANCHES, TECH_TREE, TECHS } from '../../game/data/techs'
import { empireReport } from '../../game/economy/economy'
import { hasTech } from '../../game/economy/modifiers'
import { researchBlocker, researchDaysLeft, researchProgress } from '../../game/economy/research'
import { activeSite, siteShare } from '../../game/megaprojects/sites'
import type { TechId } from '../../game/types'
import { useGameStore } from '../../store/gameStore'
import { RESEARCH_ICON } from '../icons'
import MegaprojectSection from './MegaprojectSection'
import TechCard, { type TechStatus } from './TechCard'

/** The tech tree: the current project and its progress, then the branches. */
export default function ResearchPanel() {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { setResearchOpen, setBombTargetingOpen, issue } = useGameStore.getState()
  if (!game) return null

  const empire = game.empires[game.playerId]
  const perDay = empireReport(game, empire.id).research
  const current = empire.researching
  const site = activeSite(game, empire.id)
  const daysLeft = researchDaysLeft(empire, perDay)
  const editable = !game.outcome
  const close = () => setResearchOpen(false)
  const choose = (tech: TechId | null) => issue({ type: 'setResearch', empireId: empire.id, tech })
  const queue = (tech: TechId) => issue({ type: 'queueResearch', empireId: empire.id, tech })
  const unqueue = (tech: TechId) => issue({ type: 'unqueueResearch', empireId: empire.id, tech })
  const queuePosition = (tech: TechId) => {
    const i = empire.researchQueue.indexOf(tech)
    return i < 0 ? undefined : i + 1
  }

  const statusOf = (tech: TechId): TechStatus =>
    hasTech(empire, tech) ? 'researched' : tech === current ? 'researching' : researchBlocker(empire, tech) ? 'locked' : 'available'

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 pad-safe-0 sm:pad-safe-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="research-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden border-slate-700 bg-slate-900 text-slate-200 shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-6xl sm:rounded-2xl sm:border"
      >
        <header className="flex items-start gap-3 border-b border-slate-700/70 px-5 py-4">
          <div className="flex-1">
            <h2 id="research-title" className="text-xl font-semibold">
              <span className="text-violet-300">{RESEARCH_ICON}</span> {t('research.title')}
            </h2>
            <p className="text-sm text-slate-400">{t('research.perDay', { value: Math.round(perDay * 10) / 10 })}</p>
          </div>
          {empire.atomicBombs > 0 && editable && (
            <button
              type="button"
              onClick={() => {
                setResearchOpen(false)
                setBombTargetingOpen(true)
              }}
              className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-600"
            >
              ☢ {t('bomb.open', { count: empire.atomicBombs })}
            </button>
          )}
          <button type="button" onClick={close} aria-label={t('research.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        <section className="border-b border-slate-700/70 px-5 py-3" aria-label={t('research.current')}>
          <h3 className="mb-1 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('research.current')}</h3>
          {site ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-amber-300">{t(`megaproject.${site.project}`)}</span>
              <div className="h-2 min-w-40 flex-1 rounded-full bg-slate-950">
                <div className="h-full rounded-full bg-amber-400" style={{ width: `${siteShare(site) * 100}%` }} />
              </div>
              <span className="text-sm text-slate-400 tabular-nums">
                {t('research.progress', { points: Math.floor(site.progress), cost: MEGAPROJECTS[site.project].cost })}
                {current && ` · ${t('megaprojects.techWaits', { tech: t(`tech.${current}`) })}`}
              </span>
            </div>
          ) : current ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-sky-200">{t(`tech.${current}`)}</span>
              <div className="h-2 min-w-40 flex-1 rounded-full bg-slate-950">
                <div
                  className="h-full rounded-full bg-sky-400"
                  style={{ width: `${Math.min(1, researchProgress(empire, current) / TECHS[current].cost) * 100}%` }}
                />
              </div>
              <span className="text-sm text-slate-400 tabular-nums">
                {t('research.progress', { points: Math.floor(researchProgress(empire, current)), cost: TECHS[current].cost })}
                {' · '}
                {daysLeft !== null ? t('research.daysLeft', { count: daysLeft }) : t('research.stalled')}
              </span>
            </div>
          ) : (
            <p className={`text-sm ${perDay > 0 ? 'text-amber-300' : 'text-slate-400'}`}>
              {t('research.none')}. {perDay > 0 ? t('research.noneWarning') : t('research.noLabs')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('research.queueTitle')}</span>
            {empire.researchQueue.length === 0 ? (
              <span className="text-xs text-slate-500">{t('research.queueEmpty')}</span>
            ) : (
              <ol className="flex flex-wrap items-center gap-1.5">
                {empire.researchQueue.map((tech, i) => (
                  <li key={tech} className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 py-0.5 pr-1 pl-2">
                    <span className="text-slate-500 tabular-nums">{i + 1}.</span>
                    <span>{t(`tech.${tech}`)}</span>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => unqueue(tech)}
                        aria-label={t('research.unqueue', { tech: t(`tech.${tech}`) })}
                        className="px-1 text-slate-500 hover:text-white"
                      >
                        ✕
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
            {TECH_BRANCHES.map((branch) => (
              <section key={branch} aria-labelledby={`branch-${branch}`}>
                <h3 id={`branch-${branch}`} className="mb-2 text-sm font-semibold text-violet-300">
                  {t(`researchBranch.${branch}`)}
                </h3>
                <ol className="space-y-2">
                  {TECH_TREE[branch].map((tech) => {
                    const status = statusOf(tech)
                    return (
                      <li key={tech}>
                        <TechCard
                          tech={tech}
                          status={status}
                          progress={researchProgress(empire, tech)}
                          onResearch={editable ? () => choose(tech) : undefined}
                          onStop={editable ? () => choose(null) : undefined}
                          queuePosition={queuePosition(tech)}
                          onQueue={editable ? () => queue(tech) : undefined}
                          onUnqueue={editable ? () => unqueue(tech) : undefined}
                        />
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
          {game.options.megaprojects && <MegaprojectSection game={game} />}
        </div>
      </div>
    </div>
  )
}
