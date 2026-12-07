import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TICKS_PER_DAY } from '../game/data/time'
import { metEmpires } from '../game/diplomacy'
import { relationOf } from '../game/relations'
import type { EmpireId } from '../game/types'
import { cssColor, empireName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'

/**
 * Relations with every empire the player has met: war, peace or truce, since when, and
 * buttons to declare war (two clicks) or offer peace.
 */
export default function DiplomacyPanel() {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { setDiplomacyOpen, issue } = useGameStore.getState()
  // The empire whose Declare war button was clicked once (a second click confirms).
  const [arming, setArming] = useState<EmpireId | null>(null)
  if (!game) return null

  const close = () => setDiplomacyOpen(false)
  const playerId = game.playerId
  const met = metEmpires(game, playerId)
  const days = (ticks: number) => Math.max(0, Math.ceil(ticks / TICKS_PER_DAY))
  const button = 'rounded-lg border px-3 py-1.5 text-sm transition disabled:opacity-45'

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 pad-safe-0 sm:pad-safe-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="diplomacy-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden border-slate-700 bg-slate-900 text-slate-200 shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-2xl sm:border"
      >
        <header className="flex items-start gap-3 border-b border-slate-700/70 px-5 py-4">
          <div className="flex-1">
            <h2 id="diplomacy-title" className="text-xl font-semibold">
              <span aria-hidden="true">🤝</span> {t('diplomacy.title')}
            </h2>
            <p className="text-sm text-slate-400">{t('diplomacy.subtitle')}</p>
          </div>
          <button type="button" onClick={close} aria-label={t('system.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        <ul className="space-y-3 overflow-y-auto px-5 py-4">
          {met.length === 0 && <li className="text-sm text-slate-400">{t('diplomacy.noneMet')}</li>}
          {met.map((id) => {
            const empire = game.empires[id]
            const relation = relationOf(game, playerId, id)!
            const atWar = relation.status === 'war'
            const truce = relation.truceUntil !== null && game.tick < relation.truceUntil ? days(relation.truceUntil - game.tick) : 0
            const colonies = Object.values(game.planets).filter((p) => p.colony?.owner === id && game.empires[playerId].knowledge[p.systemId]).length
            const out = empire.eliminatedAt !== null
            return (
              <li key={id} className="rounded-xl border border-slate-700 bg-slate-800/40 p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="size-3 rounded-full" style={{ backgroundColor: cssColor(empire.color) }} />
                  <span className="flex-1 font-semibold">{empireName(t, empire)}</span>
                  {out ? (
                    <span className="rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-300">{t('diplomacy.eliminated')}</span>
                  ) : (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${atWar ? 'bg-red-500/20 text-red-200' : truce > 0 ? 'bg-sky-500/20 text-sky-200' : 'bg-emerald-500/20 text-emerald-200'}`}
                    >
                      {atWar ? t('diplomacy.war') : truce > 0 ? t('diplomacy.truce', { count: truce }) : t('diplomacy.peace')}
                    </span>
                  )}
                </div>
                {!out && (
                  <>
                    <p className="mt-1 text-xs text-slate-400">
                      {t(atWar ? 'diplomacy.atWarFor' : 'diplomacy.atPeaceFor', { count: days(game.tick - relation.since) })} ·{' '}
                      {t('diplomacy.knownColonies', { count: colonies })}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {atWar ? (
                        <button
                          type="button"
                          onClick={() => issue({ type: 'proposePeace', empireId: playerId, target: id })}
                          className={`${button} border-emerald-600/70 text-emerald-200 hover:border-emerald-400`}
                        >
                          {t('diplomacy.proposePeace')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={truce > 0}
                          onClick={() => {
                            if (arming !== id) {
                              setArming(id)
                              return
                            }
                            setArming(null)
                            issue({ type: 'declareWar', empireId: playerId, target: id })
                          }}
                          onBlur={() => setArming(null)}
                          className={`${button} ${arming === id ? 'border-red-400 bg-red-900/60 text-red-100' : 'border-red-600/70 text-red-200 enabled:hover:border-red-400'}`}
                        >
                          {arming === id ? t('diplomacy.confirmWar') : t('diplomacy.declareWar')}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
