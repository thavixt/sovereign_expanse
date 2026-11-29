interface Option<T> {
  value: T
  label: string
  /** Small second line under the label. */
  hint?: string
  /** Shown but not selectable (with `title` explaining why, if given). */
  disabled?: boolean
  title?: string
}

interface Props<T> {
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}

/** A row of mutually exclusive buttons. */
export default function SegmentedControl<T extends string | number>({ value, options, onChange }: Props<T>) {
  return (
    <div className="overflow-auto flex rounded-lg border border-slate-600 bg-slate-950 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-35 ${o.value === value ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/60' : 'text-slate-400 enabled:hover:text-slate-200'}`}
        >
          {o.label}
          {o.hint && <span className="block text-[10px] text-slate-500">{o.hint}</span>}
        </button>
      ))}
    </div>
  )
}
