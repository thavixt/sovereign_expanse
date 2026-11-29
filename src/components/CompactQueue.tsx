import { useTranslation } from 'react-i18next'

interface Item {
  icon: string
  name: string
  daysLeft: number
  /** 0–1, for the item under construction. */
  progress: number
}

interface Props {
  items: Item[]
  /** Omitted for planets the player can't change. */
  onCancel?: (index: number) => void
}

/**
 * A build queue (construction or shipyard) in one row: the item being built with its
 * progress meter and days left, then the waiting items as icons. Each can be cancelled
 * (full refund).
 */
export default function CompactQueue({ items, onCancel }: Props) {
  const { t } = useTranslation()
  if (items.length === 0) return <p className="text-xs text-slate-500">{t('planet.queueEmpty')}</p>
  const [head, ...rest] = items
  const cancelLabel = (item: Item) => t('planet.cancelOrder', { name: item.name })

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto">
      <div className="flex min-w-36 shrink-0 items-center gap-2 rounded-md bg-slate-800/70 px-2 py-1">
        <span className="text-lg">{head.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-2 text-xs">
            <span className="truncate">{head.name}</span>
            <span className="text-slate-400 tabular-nums">{t('planet.daysShort', { count: head.daysLeft })}</span>
          </span>
          <span
            className="mt-1 block h-1 rounded-full bg-slate-950"
            role="progressbar"
            aria-label={head.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(head.progress * 100)}
          >
            <span className="block h-full rounded-full bg-sky-400" style={{ width: `${head.progress * 100}%` }} />
          </span>
        </span>
        {onCancel && (
          <button
            type="button"
            onClick={() => onCancel(0)}
            title={cancelLabel(head)}
            aria-label={cancelLabel(head)}
            className="text-xs text-slate-500 hover:text-red-300"
          >
            ✕
          </button>
        )}
      </div>
      {rest.map((item, i) =>
        onCancel ? (
          <button
            key={i}
            type="button"
            onClick={() => onCancel(i + 1)}
            title={`${item.name}: ${cancelLabel(item)}`}
            aria-label={cancelLabel(item)}
            className="group relative flex size-8 shrink-0 items-center justify-center rounded-md bg-slate-800/50 text-lg hover:bg-red-500/20 focus-visible:bg-red-500/20"
          >
            <span className="group-hover:opacity-30 group-focus-visible:opacity-30">{item.icon}</span>
            <span className="absolute inset-0 hidden items-center justify-center text-xs text-red-200 group-hover:flex group-focus-visible:flex">✕</span>
          </button>
        ) : (
          <span key={i} title={item.name} className="flex size-8 shrink-0 items-center justify-center rounded-md bg-slate-800/50 text-lg">
            {item.icon}
          </span>
        ),
      )}
    </div>
  )
}
