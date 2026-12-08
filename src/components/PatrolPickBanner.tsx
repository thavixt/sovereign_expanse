import { useTranslation } from 'react-i18next'
import { useGameStore } from '../store/gameStore'

/** Shown while the player picks the two systems of a patrol on the map: what to pick next, and Cancel (or Esc). */
export default function PatrolPickBanner() {
  const { t } = useTranslation()
  const first = useGameStore((s) => s.patrolPick?.first ?? null)
  const firstName = useGameStore((s) => (first && s.game ? s.game.systems[first].name : null))
  const { cancelPatrolPick } = useGameStore.getState()

  return (
    <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-amber-500/60 bg-slate-900/90 px-4 py-2 text-sm text-amber-100 shadow-xl">
      <span>{firstName ? t('fleet.patrolPickSecond', { system: firstName }) : t('fleet.patrolPickFirst')}</span>
      <button type="button" onClick={cancelPatrolPick} className="rounded-md border border-slate-600 px-2 py-0.5 text-slate-200 hover:border-amber-400 hover:text-white">
        {t('fleet.patrolPickCancel')}
      </button>
    </div>
  )
}
