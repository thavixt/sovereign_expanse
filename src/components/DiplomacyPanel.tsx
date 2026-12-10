import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TICKS_PER_DAY } from '../game/data/time'
import { attitudeOf, attitudeWord } from '../game/diplomacy/attitude'
import { GIFT_AMOUNTS, TRADE_CREDITS, TRADE_PER_COLONY } from '../game/data/diplomacy'
import { dailyCost, paysInAlloys } from '../game/economy/money'
import { metEmpires } from '../game/diplomacy/diplomacy'
import { coloniesOf } from '../game/state'
import { relationOf } from '../game/diplomacy/relations'
import type { EmpireId } from '../game/types'
import { cssColor, empireName, formatRate } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { SPY_FUNDINGS } from '../game/data/espionage'
import { counterIntelCost } from '../game/espionage/networks'
import IntelSection from './IntelSection'
import FundingButtons from './ui/FundingButtons'

/**
 * Relations with every empire the player has met: war, peace or truce, since when, its
 * attitude toward the player (with the reasons), any offer it made, and buttons to declare
 * war (two clicks) or offer peace.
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
            <FundingButtons
              label={t('espionage.counterIntel')}
              value={game.empires[playerId].counterIntel}
              costs={SPY_FUNDINGS.map((f) => dailyCost(game.empires[playerId], counterIntelCost(game, playerId, f)))}
              onChange={(funding) => issue({ type: 'fundCounterIntel', empireId: playerId, funding })}
            />
            <p className="mt-1 text-xs text-slate-400">{t('espionage.counterIntelHint')}</p>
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
            const { attitude, factors } = attitudeOf(game, id, playerId)
            const word = attitudeWord(attitude)
            const offers = game.proposals.filter((p) => p.from === id && p.to === playerId)
            const tradeIncome = relation.trade ? TRADE_CREDITS + TRADE_PER_COLONY * coloniesOf(game, id).length : 0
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
                      {t('diplomacy.knownColonies', { count: colonies })} · {t(`temperament.${empire.temperament}`)}
                    </p>
                    <details className="mt-2 text-sm">
                      <summary className="flex cursor-pointer list-none justify-between gap-3">
                        <span className="text-slate-400">{t('diplomacy.attitude')} ▸</span>
                        <span className={`tabular-nums ${attitude < -9 ? 'text-red-300' : attitude >= 10 ? 'text-emerald-300' : 'text-slate-200'}`}>
                          {t(`attitude.${word}`)} ({attitude > 0 ? `+${attitude}` : attitude})
                        </span>
                      </summary>
                      <ul className="mt-1 space-y-0.5 rounded-md bg-slate-800/50 px-2 py-1 text-xs">
                        {factors.length === 0 && <li className="text-slate-400">{t('attitude.none')}</li>}
                        {factors.map((f) => (
                          <li key={f.reason} className="flex justify-between gap-3">
                            <span>{t(`attitudeReason.${f.reason}`)}</span>
                            <span className={`tabular-nums ${f.points < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{f.points > 0 ? `+${f.points}` : f.points}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                    {relation.trade && <p className="mt-2 text-xs text-amber-200">{t('diplomacy.trading', { value: formatRate(tradeIncome) })}</p>}
                    <IntelSection game={game} target={id} />
                    {offers.map((offer) => (
                      <div key={offer.id} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-3 py-2 text-sm">
                        <span className="flex-1">{t(offer.kind === 'peace' ? 'diplomacy.offersPeace' : 'diplomacy.offersTrade', { count: days(offer.expiresAt - game.tick) })}</span>
                        <button type="button" onClick={() => issue({ type: 'answerProposal', empireId: playerId, proposalId: offer.id, accept: false })} className={`${button} border-red-600/70 text-red-200 hover:border-red-400`}>
                          {t('proposal.decline')}
                        </button>
                        <button type="button" onClick={() => issue({ type: 'answerProposal', empireId: playerId, proposalId: offer.id, accept: true })} className={`${button} border-emerald-500 bg-emerald-500 font-semibold text-slate-950 hover:bg-emerald-400`}>
                          {t('proposal.accept')}
                        </button>
                      </div>
                    ))}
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
                      {!atWar &&
                        (relation.trade ? (
                          <button
                            type="button"
                            onClick={() => issue({ type: 'cancelTrade', empireId: playerId, target: id })}
                            className={`${button} border-slate-600 text-slate-300 hover:border-slate-400`}
                          >
                            {t('diplomacy.cancelTrade')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => issue({ type: 'proposeTrade', empireId: playerId, target: id })}
                            className={`${button} border-amber-600/70 text-amber-200 hover:border-amber-400`}
                          >
                            {t('diplomacy.proposeTrade')}
                          </button>
                        ))}
                      {GIFT_AMOUNTS.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          disabled={game.empires[playerId].credits < amount || paysInAlloys(game.empires[playerId])}
                          onClick={() => issue({ type: 'giveCredits', empireId: playerId, target: id, credits: amount })}
                          className={`${button} border-slate-600 text-slate-300 enabled:hover:border-slate-400`}
                        >
                          {t('diplomacy.gift', { amount })}
                        </button>
                      ))}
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
