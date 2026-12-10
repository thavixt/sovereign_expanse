import { useTranslation } from 'react-i18next'
import { TECHS } from '../game/data/techs'
import { empireReport } from '../game/economy/economy'
import { activeSite, siteShare } from '../game/megaprojects/sites'
import { researchProgress } from '../game/economy/research'
import { dayOf } from '../game/step'
import type { GameSpeed } from '../game/types'
import { cssColor, empireName, formatRate } from '../i18n/message'
import { useShallow } from 'zustand/react/shallow'
import { useGameStore } from '../store/gameStore'
import CreditsBreakdown from './CreditsBreakdown'
import { ALLOYS_ICON, RESEARCH_ICON, SHIP_ICON } from './icons'
import Resource from './ui/Resource'

const SPEEDS: Exclude<GameSpeed, 0>[] = [1, 2, 4]

export default function TopBar() {
  const { t } = useTranslation()
  const player = useGameStore((s) => (s.game ? s.game.empires[s.game.playerId] : null))
  // Narrow selections, so the bar re-renders when its numbers change, not on every tick.
  const daysPassed = useGameStore((s) => dayOf(s.game?.tick ?? 0))
  const outcome = useGameStore((s) => s.game?.outcome ?? null)
  const report = useGameStore(
    useShallow((s) => {
      if (!s.game) return { credits: 0, alloys: 0, research: 0 }
      const { credits, alloys, research } = empireReport(s.game, s.game.playerId)
      return { credits, alloys, research }
    }),
  )
  const site = useGameStore((s) => (s.game ? activeSite(s.game, s.game.playerId) : null))
  const speed = useGameStore((s) => s.speed)
  const revealMap = useGameStore((s) => s.revealMap)
  const diplomacy = useGameStore((s) => s.game?.options.diplomacy === true)
  const fleetListOpen = useGameStore((s) => s.fleetListOpen)
  const { setSpeed, togglePause, focusSystem, toggleRevealMap, setEndScreenOpen, setResearchOpen, setDiplomacyOpen, setFleetListOpen, setOptionsOpen } = useGameStore.getState()
  if (!player) return null

  const button = 'rounded-md px-2.5 py-1 text-sm transition'

  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-700/70 bg-slate-900/85 px-3 py-2 sm:px-4 text-slate-200">
      <button
        type="button"
        onClick={() => focusSystem(player.homeSystemId)}
        title={t('topBar.home')}
        className="flex items-center gap-2 font-semibold hover:text-white"
      >
        <span className="size-3 rounded-full" style={{ backgroundColor: cssColor(player.color) }} />
        {empireName(t, player)}
      </button>

      <div className="flex gap-5 text-sm tabular-nums">
        <CreditsBreakdown />
        <Resource icon={ALLOYS_ICON} name={t('topBar.alloys')} value={player.alloys} rate={report.alloys} />
        <button
          type="button"
          onClick={() => setResearchOpen(true)}
          title={t('research.open')}
          aria-keyshortcuts="R"
          className="-my-1 flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-slate-800"
        >
          <span className="text-violet-300" role="img" aria-label={t('topBar.research')}>
            {RESEARCH_ICON}
          </span>
          {t('topBar.perDay', { value: formatRate(report.research) })}
          {site ? (
            <span className="flex items-center gap-1.5 text-xs text-amber-200">
              · {t(`megaproject.${site.project}`)}
              <span className="h-1.5 w-10 rounded-full bg-slate-950">
                <span className="block h-full rounded-full bg-amber-400" style={{ width: `${siteShare(site) * 100}%` }} />
              </span>
            </span>
          ) : player.researching ? (
            <span className="flex items-center gap-1.5 text-xs text-slate-300">
              · {t(`tech.${player.researching}`)}
              <span className="h-1.5 w-10 rounded-full bg-slate-950">
                <span
                  className="block h-full rounded-full bg-violet-400"
                  style={{ width: `${Math.min(1, researchProgress(player, player.researching) / TECHS[player.researching].cost) * 100}%` }}
                />
              </span>
            </span>
          ) : (
            <span className={`text-xs ${report.research > 0 ? 'font-semibold text-amber-300' : 'text-slate-500'}`}>· {t('research.topBarNone')}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setFleetListOpen(!fleetListOpen)}
          title={t('fleetList.open')}
          aria-keyshortcuts="L"
          aria-pressed={fleetListOpen}
          className={`-my-1 flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-slate-800 ${fleetListOpen ? 'bg-slate-800' : ''}`}
        >
          <span aria-hidden="true">{SHIP_ICON.frigate}</span>
          {t('fleetList.title')}
        </button>
        {diplomacy && (
          <button
            type="button"
            onClick={() => setDiplomacyOpen(true)}
            title={t('diplomacy.open')}
            aria-keyshortcuts="T"
            className="-my-1 flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-slate-800"
          >
            <span aria-hidden="true">🤝</span>
            {t('diplomacy.title')}
          </button>
        )}
      </div>

      <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <span className="min-w-16 text-right text-sm tabular-nums text-slate-300">{t('topBar.day', { day: daysPassed })}</span>
        {import.meta.env.DEV && (
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <input type="checkbox" checked={revealMap} onChange={toggleRevealMap} />
            {t('dev.revealMap')}
          </label>
        )}
        <button
          type="button"
          onClick={() => setOptionsOpen(true)}
          title={t('topBar.options')}
          aria-label={t('topBar.options')}
          className={`${button} text-slate-400 hover:text-white`}
        >
          <span aria-hidden="true">⚙</span> {t('topBar.menu')}
        </button>
        {outcome ? (
          <>
            <span className="text-sm font-semibold text-amber-300">{t('topBar.gameOver')}</span>
            <button
              type="button"
              onClick={() => setEndScreenOpen(true)}
              className={`${button} bg-amber-400/20 text-amber-200 hover:bg-amber-400/30`}
            >
              {t('topBar.results')}
            </button>
          </>
        ) : (
          <div className="flex gap-1 rounded-lg bg-slate-950/70 p-0.5">
            <button
              type="button"
              onClick={togglePause}
              aria-pressed={speed === 0}
              title={speed === 0 ? t('topBar.resume') : t('topBar.pause')}
              aria-keyshortcuts={speed === 0 ? 'Space' : 'Space 0'}
              className={`${button} ${speed === 0 ? 'bg-amber-400/20 text-amber-200' : 'text-slate-400 hover:text-white'}`}
            >
              {speed === 0 ? t('topBar.paused') : '❚❚'}
            </button>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                aria-pressed={speed === s}
                title={t('topBar.speedLabel', { speed: s })}
                aria-keyshortcuts={String(s)}
                className={`${button} tabular-nums ${speed === s ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'}`}
              >
                {t('topBar.speed', { speed: s })}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
