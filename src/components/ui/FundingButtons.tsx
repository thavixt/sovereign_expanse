import { useTranslation } from 'react-i18next'
import { SPY_FUNDINGS, type SpyFunding } from '../../game/data/espionage'
import { formatRate } from '../../i18n/message'

interface Props {
  label: string
  value: SpyFunding
  /** Credits a day of each funding, in the order of SPY_FUNDINGS. */
  costs: readonly number[]
  onChange: (funding: SpyFunding) => void
}

/** None / Low / High spending, each with its daily cost. */
export default function FundingButtons({ label, value, costs, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={label} className="mt-2 flex flex-wrap items-center gap-2">
      <span className="text-xs text-slate-400">{label}</span>
      {SPY_FUNDINGS.map((funding, i) => (
        <button
          key={funding}
          type="button"
          aria-pressed={value === funding}
          onClick={() => onChange(funding)}
          className={`rounded-lg border px-3 py-1.5 text-xs transition ${value === funding ? 'border-violet-400 bg-violet-500/20 text-white' : 'border-slate-600 text-slate-300 hover:border-slate-400'}`}
        >
          {t(`espionage.fund.${funding}`)}
          {costs[i] > 0 && <span className="ml-1.5 text-slate-400 tabular-nums">{t('espionage.perDay', { value: formatRate(-costs[i]) })}</span>}
        </button>
      ))}
    </div>
  )
}
