import { GlassLens } from './liquid-glass'
import Spinner from './Spinner'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  count?: number
  // Something is running in this view: it is told before the view is chosen.
  running?: boolean
}

// A choice between a few views of one list (Open / Completed). The same travelling lens of glass
// as the sidebar: one gesture for "where you are", repeated (DESIGN.md, identity). Idle, it is a
// flat highlight and costs nothing; the glass only draws while it moves.
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
}) {
  function onKey(event: React.KeyboardEvent, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = options[(index + step + options.length) % options.length]
    onChange(next.value)
    ;(
      event.currentTarget.parentElement?.querySelector(
        `[data-value="${next.value}"]`,
      ) as HTMLElement | null
    )?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      data-glass-host=""
      className="relative isolate inline-flex shrink-0 gap-0.5 rounded-[10px] bg-white/5 p-0.5"
    >
      <GlassLens value={value} />
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            data-value={option.value}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKey(event, index)}
            className={`relative flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-brand ${
              selected
                ? 'text-ink [[data-glass-traveling]_&]:text-ink-2'
                : 'text-muted hover:text-ink'
            }`}
          >
            {selected && (
              <span
                aria-hidden="true"
                data-glass-highlight=""
                className="absolute inset-0 rounded-lg bg-[#262a30] [[data-glass-moving]_&]:opacity-0"
              />
            )}
            <span className="relative z-20">{option.label}</span>
            {option.count !== undefined && (
              <span className="relative z-20 text-xs text-muted tabular-nums">{option.count}</span>
            )}
            {option.running && (
              <span title="Something is running" className="relative z-20 flex text-brand-soft">
                <Spinner className="size-3.5" />
                <span className="sr-only">Something is running</span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
