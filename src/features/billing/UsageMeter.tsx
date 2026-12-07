import { cn } from '../../lib/cn'
import { usageLevel } from './usage'

/** A bar showing how much of the month's WhatsApp messages is used; red from 80%. */
export function UsageMeter({ sent, limit, label }: { sent: number; limit: number; label: string }) {
  const level = usageLevel(sent, limit)
  const pct = limit > 0 ? Math.min(100, Math.round((sent / limit) * 100)) : 100
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(limit, 0)} aria-valuenow={Math.min(sent, Math.max(limit, 0))}
      className="h-2 w-full overflow-hidden rounded-full bg-line">
      <div className={cn('h-full rounded-full', level === 'ok' ? 'bg-signal' : 'bg-danger')} style={{ width: `${pct}%` }} />
    </div>
  )
}
