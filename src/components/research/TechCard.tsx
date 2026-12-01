import { useTranslation } from 'react-i18next'
import { TECHS } from '../../game/data/techs'
import type { TechId } from '../../game/types'
import { TECH_EFFECT_PARAMS } from './techText'

export type TechStatus = 'researched' | 'researching' | 'available' | 'locked'

interface Props {
  tech: TechId
  status: TechStatus
  /** Points already put into it. */
  progress: number
  /** Start (or switch to) this project; omitted where it can't be chosen. */
  onResearch?: () => void
  /** Stop researching it (only while it is the current project). */
  onStop?: () => void
  /** Its place in the research queue (1 = next), if it is queued. */
  queuePosition?: number
  /** Add it to the queue (with its missing prerequisites). */
  onQueue?: () => void
  /** Take it out of the queue. */
  onUnqueue?: () => void
}

const STATUS_CLASS: Record<TechStatus, string> = {
  researched: 'border-emerald-500/40 bg-emerald-500/10',
  researching: 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/50',
  available: 'border-slate-600 bg-slate-800/50',
  locked: 'border-slate-800 bg-slate-900/60 opacity-60',
}
/** A queued tech (available or locked): planned, so shown in full. */
const QUEUED_CLASS = 'border-dashed border-sky-500/60 bg-slate-800/50'

/** One technology in the tree: its name, effect, cost and what can be done with it. */
export default function TechCard({ tech, status, progress, onResearch, onStop, queuePosition, onQueue, onUnqueue }: Props) {
  const { t } = useTranslation()
  const def = TECHS[tech]
  const share = Math.min(1, progress / def.cost)

  const queued = queuePosition !== undefined
  const queueButton = 'rounded-md border border-slate-600 px-2 py-0.5 text-slate-300 hover:border-sky-400 hover:text-white'

  return (
    <div className={`rounded-lg border p-2.5 text-sm ${queued ? QUEUED_CLASS : STATUS_CLASS[status]}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-slate-100">{t(`tech.${tech}`)}</span>
        <span className="shrink-0 text-xs text-slate-500">{t('research.tier', { tier: def.tier })}</span>
      </div>
      <p className="mt-1 text-xs leading-snug text-slate-300">{t(`techEffect.${tech}`, TECH_EFFECT_PARAMS[tech])}</p>

      {status !== 'researched' && progress > 0 && (
        <div className="mt-2">
          <div
            className="h-1.5 rounded-full bg-slate-950"
            role="progressbar"
            aria-label={t(`tech.${tech}`)}
            aria-valuemin={0}
            aria-valuemax={def.cost}
            aria-valuenow={Math.floor(progress)}
          >
            <div className="h-full rounded-full bg-sky-400" style={{ width: `${share * 100}%` }} />
          </div>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-400 tabular-nums">
          {status === 'researched'
            ? `✓ ${t('research.researched')}`
            : progress > 0
              ? t('research.progress', { points: Math.floor(progress), cost: def.cost })
              : t('research.cost', { cost: def.cost })}
        </span>
        {status === 'locked' && def.requires && !queued && (
          <span className="text-slate-500">{t('research.locked', { tech: t(`tech.${def.requires}`) })}</span>
        )}
        {queued && (
          <span className="flex items-center gap-1.5">
            <span className="font-semibold text-sky-300">{t('research.queued', { position: queuePosition })}</span>
            {onUnqueue && (
              <button type="button" onClick={onUnqueue} aria-label={t('research.unqueue', { tech: t(`tech.${tech}`) })} className={queueButton}>
                ✕
              </button>
            )}
          </span>
        )}
        {(status === 'available' || status === 'locked') && (
          <span className="flex items-center gap-1.5">
            {!queued && onQueue && (
              <button type="button" onClick={onQueue} title={t('research.queueHint')} className={queueButton}>
                {t('research.queue')}
              </button>
            )}
            {status === 'available' && onResearch && (
              <button
                type="button"
                onClick={onResearch}
                className="rounded-md bg-sky-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-sky-400"
              >
                {progress > 0 ? t('research.resume') : t('research.start')}
              </button>
            )}
          </span>
        )}
        {status === 'researching' && (
          <span className="flex items-center gap-2">
            <span className="font-semibold text-sky-300">{t('research.researching')}</span>
            {onStop && (
              <button type="button" onClick={onStop} className="rounded-md border border-slate-600 px-2 py-0.5 text-slate-300 hover:border-slate-400">
                {t('research.pause')}
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  )
}
