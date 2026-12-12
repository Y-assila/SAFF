import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { Card, EmptyState, ErrorState, LoadingState, Select } from '../../components/ui'
import { toRpcError } from '../../features/queue/errors'
import { useMembership } from '../../features/shops/useMemberships'
import { formatMonth, monthOptions } from '../../features/summary/months'
import { getSupabase } from '../../lib/supabase'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

interface MonthStats {
  month: string
  days_open: number
  served: number
  avg_wait_min: number | null
  no_show: number
  cancelled: number
  whatsapp_sent: number
}

interface MonthSummary extends MonthStats {
  barbers: { name: string; served: number; avg_wait_min: number | null }[]
  previous: MonthStats
}

async function fetchSummary(shopId: string, month: string | null): Promise<MonthSummary> {
  const { data, error } = await getSupabase().rpc('get_month_summary', { p_shop_id: shopId, ...(month ? { p_month: month } : {}) })
  if (error) throw toRpcError(error)
  return data as unknown as MonthSummary
}

/** /barber/:shopId/summary: the month's numbers for the owner (decision D-25). */
export function SummaryPage() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('summary.title'))
  const { shopId = '' } = useParams()
  const { membership, isPending: membershipPending } = useMembership(shopId)
  const isOwner = membership?.role === 'owner'
  const [month, setMonth] = useState<string | null>(null)
  // This month (the shop's calendar) anchors the month list; another month is fetched on demand.
  const current = useQuery({ queryKey: ['month-summary', shopId, 'current'], enabled: isOwner, queryFn: () => fetchSummary(shopId, null) })
  const picked = useQuery({ queryKey: ['month-summary', shopId, month], enabled: isOwner && month !== null, queryFn: () => fetchSummary(shopId, month) })

  if (membershipPending) return <LoadingState />
  if (!isOwner) return <EmptyState title={t('errors.not_authorized')} />
  const query = month === null ? current : picked
  if (current.isPending || query.isPending) return <LoadingState />
  if (current.isError || query.isError) return <ErrorState onRetry={() => void (current.isError ? current : query).refetch()} />
  const s = query.data
  const minutes = (m: number | null) => (m === null ? '—' : t('summary.minutes', { min: m }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tighter">{t('summary.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('summary.body')}</p>
        </div>
        <Select label={t('summary.month')} name="month" className="w-56" value={s.month}
          onChange={(e) => setMonth(e.target.value === current.data.month ? null : e.target.value)}
          options={monthOptions(current.data.month, 12).map((m) => ({ value: m, label: formatMonth(m, i18n.language) }))} />
      </div>

      {s.days_open === 0 ? (
        <EmptyState title={t('summary.none')} />
      ) : (
        <>
          <ul aria-label={t('summary.title')} className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat label={t('summary.served')} value={String(s.served)} previous={String(s.previous.served)} />
            <Stat label={t('summary.avgWait')} value={minutes(s.avg_wait_min)} previous={minutes(s.previous.avg_wait_min)} />
            <Stat label={t('summary.daysOpen')} value={String(s.days_open)} previous={String(s.previous.days_open)} />
            <Stat label={t('summary.noShow')} value={String(s.no_show)} previous={String(s.previous.no_show)} />
            <Stat label={t('summary.cancelled')} value={String(s.cancelled)} previous={String(s.previous.cancelled)} />
            <Stat label={t('summary.whatsapp')} value={String(s.whatsapp_sent)} previous={String(s.previous.whatsapp_sent)} />
          </ul>
          <p className="-mt-3 text-xs text-muted">{t('summary.waitHint')}</p>

          <Card padding="lg">
            <section aria-labelledby="barbers-title">
              <h2 id="barbers-title" className="text-base font-semibold">{t('summary.barbers')}</h2>
              {s.barbers.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{t('summary.noBarbers')}</p>
              ) : (
                <ul aria-labelledby="barbers-title" className="mt-3 flex flex-col divide-y divide-line">
                  {s.barbers.map((b) => (
                    <li key={b.name} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                      <span className="font-medium" dir="auto">{b.name}</span>
                      <span className="text-muted">{t('summary.barberRow', { served: b.served, wait: minutes(b.avg_wait_min) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </Card>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, previous }: { label: string; value: string; previous: string }) {
  const { t } = useTranslation()
  return (
    <li>
      <Card padding="md">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p dir="ltr" className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
        <p className="mt-0.5 text-xs text-muted">{t('summary.previous', { value: previous })}</p>
      </Card>
    </li>
  )
}
