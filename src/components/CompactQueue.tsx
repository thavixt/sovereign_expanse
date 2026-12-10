import { useRef, useState } from 'react'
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
  /** Rush buying for the head item: its price (null: nothing to rush), in credits or alloys, and the order. Omitted for planets the player can't change. */
  rush?: { cost: number | null; inAlloys: boolean; affordable: boolean; onRush: () => void }
}

/**
 * A build queue (construction or shipyard) in one row: the item being built with its
 * progress meter and days left, then the waiting items as icons. Each can be cancelled
 * (full refund). A waiting item shows its cancel mark on hover; on a touch screen (no hover)
 * the first tap shows it and a second tap cancels, so a stray tap cancels nothing.
 */
export default function CompactQueue({ items, onCancel, rush }: Props) {
  const { t } = useTranslation()
  // The waiting item whose cancel mark a tap revealed, and the kind of pointer that pressed last.
  const [armed, setArmed] = useState<number | null>(null)
  // On touch, the rush button needs a second tap too (it spends credits).
  const [rushArmed, setRushArmed] = useState(false)
  const pointer = useRef('')
  if (items.length === 0) return <p className="text-xs text-slate-500">{t('planet.queueEmpty')}</p>
  const [head, ...rest] = items
  const rushLabel = rush && t(rush.inAlloys ? 'planet.rushHintAlloys' : 'planet.rushHint', { name: head.name, cost: rush.cost })
  const cancelLabel = (item: Item) => t('planet.cancelOrder', { name: item.name })

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto">
      <div className="flex min-w-36 shrink-0 items-center gap-2 rounded-md bg-slate-800/70 px-2 py-1">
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
        {rush && rush.cost !== null && (
          <button
            type="button"
            disabled={!rush.affordable}
            onPointerDown={(e) => (pointer.current = e.pointerType)}
            onClick={() => {
              const touch = pointer.current === 'touch' || pointer.current === 'pen'
              pointer.current = ''
              if (touch && !rushArmed) {
                setRushArmed(true)
                return
              }
              setRushArmed(false)
              rush.onRush()
            }}
            onBlur={() => setRushArmed(false)}
            title={rushLabel}
            aria-label={rushLabel}
            className={`shrink-0 rounded px-1.5 py-0.5 text-xs tabular-nums transition enabled:hover:bg-amber-400/20 disabled:opacity-40 ${rushArmed ? 'bg-amber-400/30 text-amber-100 ring-1 ring-amber-300' : 'text-amber-300'}`}
          >
            ⚡{rush.cost}
          </button>
        )}
      </div>
      {rest.map((item, i) =>
        onCancel ? (
          <button
            key={i}
            type="button"
            onPointerDown={(e) => (pointer.current = e.pointerType)}
            onClick={() => {
              const touch = pointer.current === 'touch' || pointer.current === 'pen'
              pointer.current = ''
              if (touch && armed !== i) {
                setArmed(i)
                return
              }
              setArmed(null)
              onCancel(i + 1)
            }}
            onBlur={() => setArmed((a) => (a === i ? null : a))}
            title={`${item.name}: ${cancelLabel(item)}`}
            aria-label={cancelLabel(item)}
            className={`group relative flex size-8 shrink-0 items-center justify-center rounded-md text-lg hover:bg-red-500/20 focus-visible:bg-red-500/20 ${armed === i ? 'bg-red-500/30 ring-1 ring-red-400' : 'bg-slate-800/50'}`}
          >
            <span className={`group-hover:opacity-30 group-focus-visible:opacity-30 ${armed === i ? 'opacity-30' : ''}`}>{item.icon}</span>
            <span
              className={`absolute inset-0 items-center justify-center text-xs text-red-200 group-hover:flex group-focus-visible:flex ${armed === i ? 'flex' : 'hidden'}`}
            >
              ✕
            </span>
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
