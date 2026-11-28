import { useId, type InputHTMLAttributes, type Ref } from 'react'
import { cn } from '../../lib/cn'
import { AlertIcon } from './icons'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  /** Helper text shown under the field. */
  hint?: string
  /** Error message. Marks the field invalid and is announced via aria-describedby. */
  error?: string
  id?: string
  ref?: Ref<HTMLInputElement>
}

/**
 * Labelled input: label and value in one tappable box whose border turns lime while typing.
 * Logical properties, so it mirrors in RTL. Pass `dir="ltr"` for values that are always LTR
 * (phone numbers, emails, codes); names keep the default `dir="auto"`.
 */
export function Input({ label, hint, error, id, className, dir = 'auto', required, disabled, ref, ...props }: InputProps) {
  const autoId = useId()
  const inputId = id ?? `in-${autoId}`
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div
        className={cn(
          'flex flex-col gap-1 rounded-2xl border bg-midnight px-4 py-3 transition-colors focus-within:border-signal',
          error ? 'border-danger' : 'border-line hover:border-graphite',
          disabled && 'opacity-50',
        )}
      >
        <label htmlFor={inputId} className="text-xs font-semibold text-muted">
          {label}
          {required && <span aria-hidden="true" className="ms-1">*</span>}
        </label>
        <input
          ref={ref}
          id={inputId}
          dir={dir}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-7 w-full bg-transparent p-0 text-[1.0625rem] text-soft placeholder:text-graphite focus:outline-none disabled:cursor-not-allowed"
          {...props}
        />
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 px-1 text-sm text-danger">
          <AlertIcon className="size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {hint && (
        <p id={hintId} className="px-1 text-[0.8125rem] leading-relaxed text-graphite">
          {hint}
        </p>
      )}
    </div>
  )
}
