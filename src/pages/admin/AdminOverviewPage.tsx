import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button, Card, ErrorState, Input, LoadingState } from '../../components/ui'
import { AdminError, adminApi, adminKeys, type AdminAttention, type AdminOverview, type AdminTrial, type WhatsAppPricing } from '../../features/admin/api'
import { formatDateTime } from '../../features/admin/format'
import { formatDay } from '../../features/billing/date'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/** /admin — numbers across all shops, system health and the latest admin actions. */
export function AdminOverviewPage() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('admin.overview.title'))
  const overview = useQuery({ queryKey: adminKeys.overview, queryFn: adminApi.overview, refetchInterval: 60_000 })
  if (overview.isPending) return <LoadingState />
  if (overview.isError) return <ErrorState onRetry={() => void overview.refetch()} />
  const o = overview.data
  const warnings = healthWarnings(o, t)

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tighter">{t('admin.overview.title')}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t('admin.overview.shops')} value={`${o.shops_active} / ${o.shops_total}`} hint={t('admin.overview.shopsHint')} />
        <Stat label={t('admin.overview.liveQueues')} value={String(o.queues_live)} />
        <Stat label={t('admin.overview.ticketsToday')} value={String(o.tickets_today)} />
        <Stat label={t('admin.overview.whatsapp')} value={`${o.health.outbox.sent_24h} / ${o.health.outbox.failed_24h}`} hint={t('admin.overview.whatsappHint')} />
      </div>

      <Card padding="lg">
        <h2 className="text-base font-semibold">{t('admin.overview.health')}</h2>
        {warnings.length === 0
          ? <p className="mt-2 text-sm text-muted">{t('admin.overview.healthOk')}</p>
          : <ul className="mt-2 flex flex-col gap-1.5 text-sm text-danger">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      </Card>

      <AttentionCard items={o.attention} />

      <TrialsCard items={o.trials} />

      <PricingSection />

      <Card padding="lg">
        <h2 className="text-base font-semibold">{t('admin.overview.recent')}</h2>
        {o.recent_actions.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t('admin.overview.noActions')}</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {o.recent_actions.map((a, i) => (
              <li key={`${a.created_at}-${i}`} className="flex flex-col gap-0.5 py-2.5 text-sm sm:flex-row sm:items-baseline sm:gap-3">
                <span dir="ltr" className="shrink-0 text-xs text-muted sm:w-40">{formatDateTime(a.created_at, i18n.language)}</span>
                <span className="font-medium">{t(`admin.actions.${a.action}`, { defaultValue: a.action })}</span>
                {a.shop_id && a.shop_name && <Link to={`/admin/shops/${a.shop_id}`} className="text-soft underline-offset-2 hover:underline" dir="auto">{a.shop_name}</Link>}
                {a.target_email && <span dir="ltr" className="text-muted">{a.target_email}</span>}
                {a.actor_email && <span className="text-xs text-muted sm:ms-auto">{t('admin.overview.by')} <span dir="ltr">{a.actor_email}</span></span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/** Shops whose day looks unusual: fake tickets, or a barber calling over and over (decision D-24). */
function AttentionCard({ items }: { items: AdminAttention[] }) {
  const { t } = useTranslation()
  return (
    <Card padding="lg">
      <section aria-labelledby="attention-title">
        <h2 id="attention-title" className="text-base font-semibold">{t('admin.attention.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('admin.attention.body')}</p>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('admin.attention.none')}</p>
        ) : (
          <ul aria-labelledby="attention-title" className="mt-3 flex flex-col divide-y divide-line">
            {items.map((a) => (
              <li key={a.shop_id} className="flex flex-col gap-0.5 py-2.5 text-sm sm:flex-row sm:items-baseline sm:gap-4">
                <Link to={`/admin/shops/${a.shop_id}`} className="font-medium underline-offset-2 hover:underline" dir="auto">{a.shop_name}</Link>
                <span className={a.tickets_unusual ? 'text-danger' : 'text-muted'}>
                  {t('admin.attention.tickets', { today: a.tickets_today, usual: a.tickets_usual })}
                </span>
                <span className={a.messages_unusual ? 'text-danger' : 'text-muted'}>
                  {t('admin.attention.messages', { today: a.messages_today, usual: a.messages_usual })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Card>
  )
}

/** Shops on their free trial, ending soonest first: whom to call, and whether they use SAFF (D-25). */
function TrialsCard({ items }: { items: AdminTrial[] }) {
  const { t, i18n } = useTranslation()
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? items : items.slice(0, 10)
  return (
    <Card padding="lg">
      <section aria-labelledby="trials-title">
        <h2 id="trials-title" className="text-base font-semibold">{t('admin.trials.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('admin.trials.body')}</p>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('admin.trials.none')}</p>
        ) : (
          <ul aria-labelledby="trials-title" className="mt-3 flex flex-col divide-y divide-line">
            {shown.map((s) => (
              <li key={s.shop_id} className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:items-baseline sm:gap-4">
                <Link to={`/admin/shops/${s.shop_id}`} className="font-medium underline-offset-2 hover:underline" dir="auto">{s.shop_name}</Link>
                <span className={s.days_left < 0 ? 'text-danger' : s.days_left <= 5 ? 'font-medium' : 'text-muted'}>
                  {t(s.days_left < 0 ? 'admin.trials.ended' : 'admin.trials.ends', { date: formatDay(s.paid_until, i18n.language) })}
                </span>
                <span className={s.days_open_7d === 0 ? 'text-danger' : 'text-muted'}>
                  {t('admin.trials.usage', { days: s.days_open_7d, served: s.served_7d })}
                </span>
                <span className="text-xs text-muted sm:ms-auto" dir="ltr">{[s.owner_email, s.shop_phone].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
        {items.length > 10 && (
          <Button variant="ghost" size="sm" className="mt-2" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
            {showAll ? t('admin.trials.showFewer') : t('admin.trials.showAll', { count: items.length })}
          </Button>
        )}
      </section>
    </Card>
  )
}

function PricingSection() {
  const pricing = useQuery({ queryKey: adminKeys.pricing, queryFn: adminApi.getWhatsAppPricing })
  if (!pricing.data) return null
  return <PricingCard initial={pricing.data} />
}

/** The price per WhatsApp message and the messages each paid barber gets on Plus (decision D-22). */
function PricingCard({ initial }: { initial: WhatsAppPricing }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [price, setPrice] = useState(String(initial.price_mad))
  const [perBarber, setPerBarber] = useState(String(initial.per_barber))
  const priceInvalid = !/^\d+([.,]\d{1,3})?$/.test(price.trim()) || Number(price.replace(',', '.')) > 100
  const perBarberInvalid = !/^\d+$/.test(perBarber.trim()) || Number(perBarber) > 100000
  const save = useMutation({
    mutationFn: () => adminApi.setWhatsAppPricing(Number(price.replace(',', '.')), Number(perBarber)),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.pricing }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'shop'] }),
      queryClient.invalidateQueries({ queryKey: adminKeys.shops }),
      queryClient.invalidateQueries({ queryKey: adminKeys.overview }),
    ]),
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!priceInvalid && !perBarberInvalid) save.mutate()
  }

  return (
    <Card padding="lg">
      <h2 className="text-base font-semibold">{t('admin.pricing.title')}</h2>
      <p className="mt-2 text-sm text-muted">{t('admin.pricing.body')}</p>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('admin.pricing.price')} name="price" inputMode="decimal" dir="ltr" value={price}
            onChange={(e) => { save.reset(); setPrice(e.target.value) }} error={priceInvalid ? t('admin.pricing.priceInvalid') : undefined} />
          <Input label={t('admin.pricing.perBarber')} name="per_barber" type="number" inputMode="numeric" dir="ltr" min={0} step={1} value={perBarber}
            onChange={(e) => { save.reset(); setPerBarber(e.target.value) }} error={perBarberInvalid ? t('admin.pricing.perBarberInvalid') : undefined} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="secondary" loading={save.isPending} disabled={priceInvalid || perBarberInvalid}>{t('admin.pricing.save')}</Button>
          <span role="status" className="text-sm text-muted">{save.isSuccess ? t('admin.pricing.saved') : ''}</span>
        </div>
        {save.isError && (
          <p role="alert" className="text-sm text-danger">{t(`admin.errors.${save.error instanceof AdminError ? save.error.code : 'generic'}`)}</p>
        )}
      </form>
    </Card>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card padding="md">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p dir="ltr" className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  )
}

function healthWarnings(o: AdminOverview, t: TFunction): string[] {
  const h = o.health
  const out: string[] = []
  if (!h.outbox.dispatch_configured) out.push(t('admin.health.dispatchMissing'))
  if (h.outbox.pending_overdue > 0) out.push(t('admin.health.pendingOverdue', { count: h.outbox.pending_overdue }))
  if (h.outbox.sending_stuck > 0) out.push(t('admin.health.sendingStuck', { count: h.outbox.sending_stuck }))
  if (h.queues.stale > 0) out.push(t('admin.health.staleQueues', { count: h.queues.stale }))
  if (h.retention.overdue_anonymisation > 0) out.push(t('admin.health.retention', { count: h.retention.overdue_anonymisation }))
  for (const [name, job] of Object.entries(h.jobs ?? {})) {
    if (!job.active || job.failures_24h > 0) out.push(t('admin.health.job', { name }))
  }
  return out
}
