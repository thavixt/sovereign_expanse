import { useTranslation } from 'react-i18next'
import { formatRate } from '../../i18n/message'

interface Props {
  icon: string
  /** Optional colour class (for text symbols; emoji keep their own colours). */
  iconClass?: string
  name: string
  value: number
  /** Net change per day. */
  rate: number
}

/** A stockpile with its daily change, e.g. "💰 214 +1.6/day". */
export default function Resource({ icon, iconClass, name, value, rate }: Props) {
  const { t } = useTranslation()
  const rateClass = rate < 0 ? 'text-red-400' : rate > 0 ? 'text-emerald-400' : 'text-slate-500'
  return (
    <span title={t('topBar.perDayTitle', { name, value: formatRate(rate) })}>
      <span className={iconClass} role="img" aria-label={name}>{icon}</span> <span className={value < 0 ? 'text-red-400' : ''}>{Math.floor(value)}</span>{' '}
      <span className={`text-xs ${rateClass}`}>{t('topBar.perDay', { value: formatRate(rate) })}</span>
    </span>
  )
}
