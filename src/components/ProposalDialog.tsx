import { useTranslation } from 'react-i18next'
import { TICKS_PER_DAY } from '../game/data/time'
import { cssColor, empireName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'

/**
 * A computer rival's offer of peace or trade to the player (it paused the game): Accept, Decline, or
 * Later (the offer stays in the diplomacy panel until it lapses).
 */
export default function ProposalDialog({ proposalId }: { proposalId: number }) {
  const { t } = useTranslation()
  const proposal = useGameStore((s) => s.game?.proposals.find((p) => p.id === proposalId))
  const from = useGameStore((s) => (proposal ? s.game?.empires[proposal.from] : undefined))
  const tick = useGameStore((s) => s.game?.tick ?? 0)
  const { closeProposal, issue } = useGameStore.getState()
  if (!proposal || !from) {
    // Answered or lapsed meanwhile.
    return null
  }
  const answer = (accept: boolean) => {
    if (issue({ type: 'answerProposal', empireId: proposal.to, proposalId, accept })) closeProposal(false)
  }
  const button = 'rounded-lg px-4 py-2 text-sm transition'

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/50 pad-safe-4" onClick={() => closeProposal(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proposal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-emerald-700/70 bg-slate-900 p-5 text-slate-200 shadow-2xl"
      >
        <header className="mb-3 flex items-center gap-3">
          <span className="text-3xl" aria-hidden="true">
            {proposal.kind === 'peace' ? '🕊️' : '🤝'}
          </span>
          <h2 id="proposal-title" className="flex-1 text-lg font-semibold text-slate-100">
            {t(proposal.kind === 'peace' ? 'proposal.title' : 'proposal.tradeTitle')}
          </h2>
          <button type="button" onClick={() => closeProposal(false)} aria-label={t('system.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>
        <p className="mb-1 text-sm text-slate-300">
          <span className="font-semibold" style={{ color: cssColor(from.color) }}>
            {empireName(t, from)}
          </span>{' '}
          {t(proposal.kind === 'peace' ? 'proposal.peace' : 'proposal.trade')}
        </p>
        <p className="mb-5 text-xs text-slate-400">{t('proposal.lapses', { count: Math.max(1, Math.ceil((proposal.expiresAt - tick) / TICKS_PER_DAY)) })}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => closeProposal(true)} className={`${button} border border-slate-600 text-slate-200 hover:border-slate-400 hover:text-white`}>
            {t('proposal.later')}
          </button>
          <button type="button" onClick={() => answer(false)} className={`${button} border border-red-600/70 text-red-200 hover:border-red-400`}>
            {t('proposal.decline')}
          </button>
          <button type="button" autoFocus onClick={() => answer(true)} className={`${button} bg-emerald-500 font-semibold text-slate-950 hover:bg-emerald-400`}>
            {t(proposal.kind === 'peace' ? 'proposal.accept' : 'proposal.acceptTrade')}
          </button>
        </div>
      </div>
    </div>
  )
}
