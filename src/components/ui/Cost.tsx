import { useTranslation } from 'react-i18next'
import { ALLOYS_ICON, CREDITS_ICON } from '../icons'

interface Props {
  /** Not shown if 0 (an empire that pays in alloys only). */
  credits: number
  alloys: number
  /** Build time, if it has one. */
  days?: number
  /** What the empire has, to mark what it can't afford. */
  have: { credits: number; alloys: number }
}

/**
 * "💰 40 🔩 20 · 10 days", in red where the empire is short. In a narrow space it wraps only
 * between the price and the build time, never inside either.
 */
export default function Cost({ credits, alloys, days, have }: Props) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex flex-wrap gap-x-1.5 text-xs text-slate-400 tabular-nums">
      <span className="whitespace-nowrap">
        {credits > 0 && (
          <span className={have.credits < credits ? 'text-red-400' : ''}>
            <span role="img" aria-label={t('topBar.credits')}>
              {CREDITS_ICON}
            </span>{' '}
            {credits}
          </span>
        )}{' '}
        <span className={have.alloys < alloys ? 'text-red-400' : ''}>
          <span role="img" aria-label={t('topBar.alloys')}>
            {ALLOYS_ICON}
          </span>{' '}
          {alloys}
        </span>
      </span>
      {days !== undefined && <span className="whitespace-nowrap">· {t('planet.days', { count: days })}</span>}
    </span>
  )
}
