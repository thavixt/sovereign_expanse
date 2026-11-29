import { useTranslation } from 'react-i18next'
import { dayOf } from '../game/step'
import { SHIP_TYPES, type BattleOutcome } from '../game/types'
import { cssColor, empireName, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { SHIP_ICON } from './icons'

const OUTCOME_CLASS: Record<BattleOutcome, string> = {
  victory: 'bg-emerald-500/15 text-emerald-300',
  defeat: 'bg-red-500/15 text-red-300',
  draw: 'bg-slate-500/20 text-slate-300',
}

/** A finished battle: who fought, with what, what they lost, and how it ended. */
export default function BattleReportView({ reportId }: { reportId: number }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { openReport } = useGameStore.getState()
  if (!game) return null
  const report = game.battleReports.find((r) => r.id === reportId)
  const close = () => openReport(null)

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 pad-safe-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 shadow-2xl"
      >
        <header className="mb-4 flex items-start gap-3">
          <div className="flex-1">
            <h2 id="report-title" className="text-xl font-semibold">
              {report ? t('report.title', { system: game.systems[report.systemId].name }) : t('log.title')}
            </h2>
            {report && (
              <p className="text-sm text-slate-400">
                {t('report.when', { start: dayOf(report.startTick), end: dayOf(report.endTick), count: report.rounds })}
              </p>
            )}
          </div>
          <button type="button" onClick={close} aria-label={t('report.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        {!report ? (
          <p className="text-sm text-slate-400">{t('report.missing')}</p>
        ) : (
          <ul className="space-y-3">
            {report.sides.map((side, i) => {
              const empire = game.empires[side.empireId]
              const outcome = report.outcomes[i]
              const types = SHIP_TYPES.filter((type) => side.ships[type])
              return (
                <li key={side.empireId} className="rounded-lg bg-slate-800/60 p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="size-3 rounded-full" style={{ backgroundColor: cssColor(empire.color) }} />
                    <span className="flex-1 font-medium">{empireName(t, empire)}</span>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${OUTCOME_CLASS[outcome]}`}>{t(`report.outcome.${outcome}`)}</span>
                  </div>
                  {types.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('report.noShips')}</p>
                  ) : (
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {types.map((type) => (
                        <li key={type}>
                          {SHIP_ICON[type]} {t('fleet.shipCount', { ship: t(`ship.${type}`), count: side.ships[type] })}
                          {side.lost[type] ? <span className="ml-1 text-red-300">({t('report.lost', { count: side.lost[type] })})</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  {side.planetIds.length > 0 && (
                    <p className="mt-1 text-xs text-slate-400">
                      {side.planetIds.map((id) => planetName(game, game.planets[id])).join(', ')}
                      {side.defenseLost > 0 && ` · ${t('report.defenseLost', { value: Math.round(side.defenseLost) })}`}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
