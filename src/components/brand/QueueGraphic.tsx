import { cn } from '../../lib/cn'

/**
 * The brand v2 signature: a row of rounded bars, one per person waiting (graphite), and the
 * customer's own bar in lime, stepped out with an extra gap and raised. Reused for the ticket,
 * progress, empty states and the loader. Decorative: the same information is always in text.
 *
 * Mirrors in RTL (flex follows the reading direction), so "you" stays at the end of the line.
 */
export function QueueGraphic({
  waiting,
  max = 5,
  size = 'lg',
  hop = false,
  className,
}: {
  /** People ahead of "you" (drawn up to `max`). */
  waiting: number
  max?: number
  size?: 'lg' | 'sm'
  /** Gentle hop of the lime bar (stops with prefers-reduced-motion, see index.css). */
  hop?: boolean
  className?: string
}) {
  const bars = Math.max(0, Math.min(waiting, max))
  const bar = size === 'lg' ? 'h-11 w-[1.375rem]' : 'h-7 w-3'
  return (
    <div aria-hidden="true" className={cn('flex items-end', size === 'lg' ? 'gap-2 pt-3' : 'gap-1.5 pt-2', className)}>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className={cn('rounded-full bg-graphite', bar)} />
      ))}
      <span
        className={cn(
          'rounded-full bg-signal',
          bar,
          size === 'lg' ? '-translate-y-3' : '-translate-y-2',
          bars > 0 && (size === 'lg' ? 'ms-3' : 'ms-2'),
          hop && 'animate-hop',
        )}
      />
    </div>
  )
}

/**
 * Brand loader (SAFF_Brand_Kit_v2/03-animation/saff-loader-on-dark.svg), drawn in React with the
 * app's own keyframes so it follows the strict style CSP and prefers-reduced-motion.
 */
export function QueueLoader({ className }: { className?: string }) {
  const part = '[transform-box:fill-box] origin-bottom'
  return (
    <svg viewBox="0 -8 100 108" aria-hidden="true" focusable="false" className={cn('size-10', className)}>
      <rect className={part} x="12" y="64" width="46" height="24" rx="10" fill="#F5F5F5" />
      <rect className={cn(part, 'animate-shuffle')} x="12" y="20" width="20" height="68" rx="10" fill="#F5F5F5" />
      <rect className={cn(part, 'animate-shuffle [animation-delay:120ms]')} x="38" y="20" width="20" height="68" rx="10" fill="#F5F5F5" />
      <rect className={cn(part, 'animate-loader-hop')} x="68" y="12" width="20" height="68" rx="10" fill="#A6FF00" />
    </svg>
  )
}
