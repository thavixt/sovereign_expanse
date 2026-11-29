import { useTranslation } from 'react-i18next'
import { coloniesOf } from '../game/state'
import { dayOf } from '../game/step'
import type { GameState } from '../game/types'
import { cssColor, empireName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'

/** The saved game on the start screen, with a button to resume it. */
export default function ContinueCard({ saved }: { saved: GameState }) {
  const { t } = useTranslation()
  const continueGame = useGameStore((s) => s.continueGame)
  const player = saved.empires[saved.playerId]

  return (
    <div className="flex items-center gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3">
      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: cssColor(player.color) }} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{empireName(t, player)}</p>
        <p className="text-xs text-slate-400">
          {t('start.savedSummary', {
            day: dayOf(saved.tick),
            size: t(`galaxySize.${saved.options.galaxySize}`),
            count: coloniesOf(saved, saved.playerId).length,
          })}
        </p>
      </div>
      <button
        type="button"
        onClick={() => continueGame(saved)}
        className="rounded-lg bg-sky-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-sky-400"
      >
        {t('start.continue')}
      </button>
    </div>
  )
}
