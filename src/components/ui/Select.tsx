import { useId, type Ref, type SelectHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string
  hint?: string
  options: { value: string; label: string }[]
  id?: string
  ref?: Ref<HTMLSelectElement>
  /** Compact form without a visible label (the label stays available to screen readers). */
  hideLabel?: boolean
}

const Chevron = ({ className }: { className: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={cn('pointer-events-none size-4 text-muted', className)} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9l6 6 6-6" />
  </svg>
)

/** Labelled native select in the same box style as Input. */
export function Select({ label, hint, options, id, className, hideLabel, disabled, ref, ...props }: SelectProps) {
  const autoId = useId()
  const selectId = id ?? `sel-${autoId}`
  const hintId = hint ? `${selectId}-hint` : undefined
  const optionList = options.map((o) => <option key={o.value} value={o.value} className="bg-surface text-soft">{o.label}</option>)

  if (hideLabel) {
    return (
      <div className={cn('relative', className)}>
        <label htmlFor={selectId} className="sr-only">{label}</label>
        <select ref={ref} id={selectId} disabled={disabled}
          className="press h-11 w-full cursor-pointer appearance-none rounded-xl border border-line bg-midnight ps-3 pe-9 text-sm font-semibold text-soft hover:border-graphite disabled:opacity-50"
          {...props}>
          {optionList}
        </select>
        <Chevron className="absolute end-3 top-1/2 -translate-y-1/2" />
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className={cn('relative flex flex-col gap-1 rounded-2xl border border-line bg-midnight px-4 py-3 transition-colors focus-within:border-signal hover:border-graphite', disabled && 'opacity-50')}>
        <label htmlFor={selectId} className="text-xs font-semibold text-muted">{label}</label>
        <select ref={ref} id={selectId} aria-describedby={hintId} disabled={disabled}
          className="h-7 w-full cursor-pointer appearance-none bg-transparent pe-6 text-[1.0625rem] text-soft focus:outline-none"
          {...props}>
          {optionList}
        </select>
        <Chevron className="absolute end-4 bottom-4" />
      </div>
      {hint && <p id={hintId} className="px-1 text-[0.8125rem] text-graphite">{hint}</p>}
    </div>
  )
}
