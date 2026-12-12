import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, EmptyState, ErrorState, LoadingState } from '../../components/ui'
import { AlertIcon } from '../../components/ui/icons'
import { CustomerApiError, getTicket, ticketAction, type TicketView } from '../../features/customer/api'
import { loadTicketToken, takeTokenFromFragment } from '../../features/customer/ticketStorage'
import { useCustomerTone } from '../../features/customer/tone'
import { enablePush, pushAvailability } from '../../features/customer/push'
import { alertFor, alertsEnabled, enableAlerts, playAlert } from '../../features/customer/turnAlerts'
import { LegalLinks } from '../../features/legal/LegalLinks'
import { cn } from '../../lib/cn'
import { formatTicketNumber, ticketLabel } from '../../features/queue/types'
import { useNow } from '../../features/queue/useQueue'
import { getSupabase } from '../../lib/supabase'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import i18n from '../../i18n'
import { REALTIME_REFETCH_MS, throttle } from '../../lib/throttle'
import { QueueGraphic } from '../../components/brand/QueueGraphic'

const POLL_MS = 20_000
const ACTIVE: TicketView['status'][] = ['waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service']

/** /t — the customer's private ticket. The token comes from the URL fragment or this device's storage. */
export function TicketPage() {
  const { t } = useTranslation()
  useDocumentTitle(t('ticket.title'))
  const [token] = useState(() => takeTokenFromFragment() ?? loadTicketToken())
  const queryClient = useQueryClient()
  const now = useNow(15_000)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const localeApplied = useRef(false)
  const [alertsOn, setAlertsOn] = useState(false)
  const [pushOn, setPushOn] = useState(false)
  const [pushCheck] = useState(() => pushAvailability())
  const previous = useRef<TicketView | undefined>(undefined)

  const ticket = useQuery({
    queryKey: ['ticket', token],
    queryFn: () => getTicket(token!),
    enabled: Boolean(token),
    refetchInterval: POLL_MS, // fallback when Realtime is unavailable (TD issue 4)
    retry: (count, error) => !(error instanceof CustomerApiError && error.code === 'not_found') && count < 2,
  })
  const view = ticket.data
  const called = view?.status === 'getting_ready' || view?.status === 'on_the_way'
  useCustomerTone(called ? 'signal' : 'dark') // the whole screen turns lime when it is your turn

  // Sound, vibration and notification when the turn comes (free; while the page is open).
  useEffect(() => {
    if (!view) return
    const kind = alertFor(previous.current, view)
    previous.current = view
    if (!kind || !(alertsOn || alertsEnabled())) return
    const number = ticketLabel(view)
    playAlert(kind, kind === 'called'
      ? { title: t('ticket.calledTitle'), body: t('ticket.notifyCalled', { number }) }
      : { title: t('ticket.nobodyAhead'), body: t('ticket.notifyNext', { number }) })
  }, [view, alertsOn, t])

  // Web push (D-26): alerts were turned on earlier on this phone, so link this ticket too (no prompt:
  // the permission is already granted). Once per ticket page.
  const waitingTicket = view && ['waiting', 'getting_ready', 'on_the_way', 'arrived'].includes(view.status)
  useEffect(() => {
    if (!token || !waitingTicket || !alertsEnabled()) return
    let live = true
    void enablePush(token).then((on) => { if (live && on) setPushOn(true) })
    return () => { live = false }
  }, [token, waitingTicket])

  // D-06: open in the language the customer joined with (once; they can still switch).
  useEffect(() => {
    if (view && !localeApplied.current) {
      localeApplied.current = true
      if (i18n.resolvedLanguage !== view.locale) void i18n.changeLanguage(view.locale)
    }
  }, [view])

  // Realtime ping on the public per-session channel carries only {v}; refetch through ticket-get.
  const sessionId = view?.session_id
  useEffect(() => {
    if (!sessionId) return
    const supabase = getSupabase()
    // Throttled: the channel is public, so pings can be forged (scan finding F8).
    const refetch = throttle(() => void queryClient.invalidateQueries({ queryKey: ['ticket', token] }), REALTIME_REFETCH_MS)
    const channel = supabase.channel(`qs:${sessionId}`)
      .on('broadcast', { event: 'queue_changed' }, refetch)
      .subscribe((status) => status === 'SUBSCRIBED' && refetch())
    return () => {
      refetch.cancel()
      void supabase.removeChannel(channel)
    }
  }, [queryClient, sessionId, token])

  const act = useMutation({
    mutationFn: (action: 'on_the_way' | 'cancel') => ticketAction(token!, action),
    onSuccess: () => setConfirmCancel(false),
    onError: () => { setConfirmCancel(false); setActionError(t('ticket.actionFailed')) },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['ticket', token] }),
  })

  if (!token) return <EmptyState title={t('ticket.noTicketTitle')} description={t('ticket.noTicketBody')} />
  if (ticket.isPending) return <LoadingState />
  // Only a genuine 404 means the link is invalid or replaced; anything else (network, server,
  // misconfiguration) must not tell a customer their ticket is gone.
  if (ticket.isError && !(ticket.error instanceof CustomerApiError && ticket.error.code === 'not_found')) {
    return <ErrorState title={t('ticket.loadErrorTitle')} description={t('ticket.loadErrorBody')} onRetry={() => void ticket.refetch()} />
  }
  if (ticket.isError || !view) {
    return <EmptyState title={t('ticket.invalidTitle')} description={t('ticket.invalidBody')} />
  }

  const active = ACTIVE.includes(view.status)
  // Clamped: the device clock may be slightly behind the server's called_at.
  const minutesSinceCalled = view.called_at ? Math.max(0, Math.floor((now - Date.parse(view.called_at)) / 60_000)) : 0
  const graceLeft = view.grace_period_minutes - minutesSinceCalled
  const number = ticketLabel(view)
  const leave = active && view.status !== 'in_service' && (
    <button type="button" onClick={() => { setActionError(null); setConfirmCancel(true) }}
      className={`press h-11 self-center px-4 text-sm font-medium underline underline-offset-4 ${called ? 'text-midnight/70 hover:text-midnight' : 'text-muted hover:text-soft'}`}>
      {t('ticket.cancel')}
    </button>
  )

  return (
    <div className="flex flex-1 flex-col gap-5 px-5 pt-7 pb-5" aria-live="polite">
      {called ? (
        <section className="flex flex-1 flex-col animate-rise">
          <p className="text-[0.9375rem] font-semibold text-midnight/70">
            <span dir="auto">{view.shop.name}</span> · <span dir="ltr" className="tabular-nums">{number}</span> · <bdi>{view.customer_name}</bdi>
          </p>
          <h1 className="mt-3 text-[3.75rem] leading-[0.98] font-extrabold tracking-tighter">
            {view.status === 'on_the_way' ? t('ticket.onTheWayTitle') : t('ticket.calledTitle')}
          </h1>
          <p className="mt-4 max-w-xs text-lg leading-snug font-medium">
            {view.status === 'on_the_way' ? t('ticket.state.on_the_way') : t('ticket.calledBody')}
          </p>
          {view.called_at && (
            <p className="mt-7 flex items-baseline gap-2">
              {graceLeft > 0 ? (
                <>
                  <span className="display text-[2.75rem]"><span dir="ltr">{graceLeft}</span></span>
                  <span className="text-[0.9375rem] font-semibold text-midnight/70">{t('ticket.minLeft')}</span>
                </>
              ) : (
                <span className="text-xl font-bold">{t('ticket.graceOver')}</span>
              )}
            </p>
          )}
          <div className="mt-auto flex flex-col gap-2.5 pt-8">
            {actionError && <ActionError message={actionError} />}
            {view.status === 'getting_ready' ? (
              <Button size="lg" variant="inverse" fullWidth loading={act.isPending && act.variables === 'on_the_way'}
                onClick={() => { setActionError(null); act.mutate('on_the_way') }}
                className="h-15 text-lg">
                {t('ticket.onTheWay')}
              </Button>
            ) : (
              <p className="flex h-15 items-center justify-center gap-2.5 rounded-full border-2 border-midnight text-base font-bold">
                <CheckIcon /> {t('ticket.confirmed')}
              </p>
            )}
            {leave}
          </div>
        </section>
      ) : active ? (
        <>
          {/* Brand v2 ticket: raised outer card, midnight inner card, perforation with two notches. */}
          <section aria-labelledby="ticket-title" className="rounded-[1.75rem] border border-line bg-surface p-2.5 animate-rise">
            <div className="overflow-hidden rounded-[1.25rem] bg-midnight">
              <div className="flex flex-col px-6 pt-6 pb-5">
                <h1 id="ticket-title" className="flex items-center justify-between gap-4 text-[0.75rem] leading-4 font-bold tracking-[0.1em] text-muted uppercase">
                  <span>{t('ticket.title')}</span>
                  <span dir="auto" className="truncate normal-case tracking-normal">{view.shop.name}</span>
                </h1>
                {/* Digits are isolated LTR inside a block that keeps the page direction. */}
                <p className={cn('mt-3 self-start leading-none font-extrabold whitespace-nowrap tracking-[-0.05em] text-signal tabular-nums',
                  number.length <= 3 ? 'text-[6.5rem]' : number.length <= 5 ? 'text-[5rem]' : 'text-[4rem]')}>
                  <span dir="ltr">{number}</span>
                </p>
                <p className="mt-2 text-lg font-bold"><bdi>{view.customer_name}</bdi></p>
                {view.barber_name && (
                  <p className="mt-1 text-[0.9375rem] text-muted">{t('ticket.withBarber', { name: '' })}<bdi className="font-semibold text-soft">{view.barber_name}</bdi></p>
                )}
              </div>
              <Perforation />
              <div className="flex flex-col gap-5 px-6 pt-5 pb-6">
                {view.status === 'waiting' ? (
                  <>
                    <QueueGraphic waiting={view.people_ahead} max={6} hop={view.people_ahead === 0} />
                    {view.people_ahead > 0 ? (
                      <p className="flex items-baseline gap-2.5">
                        <span className="text-[2.75rem] leading-none font-extrabold tracking-[-0.04em] tabular-nums"><span dir="ltr">{view.people_ahead}</span></span>
                        <span className="text-[1.0625rem] leading-tight font-semibold">
                          {view.people_ahead === 1 ? t('ticket.aheadOne') : t('ticket.aheadMany')}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[2rem] leading-tight font-extrabold tracking-[-0.03em]">{t('ticket.nobodyAhead')}</p>
                    )}
                    <p className="text-[0.9375rem] leading-relaxed text-muted">
                      {view.estimate?.available ? t('ticket.estimate', { minutes: view.estimate.minutes }) : t('ticket.estimateUnavailable')}
                    </p>
                  </>
                ) : (
                  <p className="text-[1.375rem] leading-snug font-bold tracking-tight">{t(`ticket.state.${view.status}`)}</p>
                )}
                {view.now_serving_number !== null && view.status !== 'in_service' && (
                  <p className="border-t border-line pt-4 text-sm text-muted">
                    {t('ticket.nowServing', { number: '' })}<span dir="ltr" className="font-semibold tabular-nums text-soft">{view.now_serving_code ?? formatTicketNumber(view.now_serving_number)}</span>
                  </p>
                )}
              </div>
            </div>
          </section>

          {view.queue_status === 'paused' && (
            <p className="rounded-[1rem] border border-line px-4 py-3 text-sm">{t('ticket.queuePaused')}</p>
          )}
          <p className="flex items-center gap-2.5 px-1 text-sm text-muted">
            <span aria-hidden="true" className="size-2 shrink-0 animate-live rounded-full bg-signal" />
            {t('ticket.live')}
          </p>
          {alertsOn || pushOn ? (
            <p role="status" className="flex items-center gap-2.5 rounded-[1rem] border border-line px-4 py-3 text-sm">
              <BellIcon /> <span>{t(pushOn ? 'ticket.alertsOnPush' : 'ticket.alertsOn')}</span>
            </p>
          ) : (
            <Button variant="secondary" size="lg" fullWidth
              onClick={async () => {
                await enableAlerts()
                setAlertsOn(true)
                if (token && view.status !== 'in_service') setPushOn(await enablePush(token))
              }}>
              <BellIcon /> {t('ticket.alertsEnable')}
            </Button>
          )}
          {pushCheck === 'ios_install' && !pushOn && <p className="px-1 text-xs leading-relaxed text-muted">{t('ticket.iosPushHint')}</p>}
          <div className="mt-auto flex flex-col gap-2">
            {actionError && <ActionError message={actionError} />}
            {leave}
            <LegalLinks newTab className="justify-center" />
          </div>
        </>
      ) : (
        view.status === 'completed' ? (
          <section className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
            <TornTicket number={number} shop={view.shop.name} />
            <div className="flex flex-col items-center gap-2 animate-rise [animation-delay:1.4s]">
              <h1 className="max-w-xs text-[2rem] leading-tight font-extrabold tracking-[-0.03em]">{t('ticket.state.completed')}</h1>
              <p className="text-sm text-muted"><span dir="auto">{view.shop.name}</span></p>
            </div>
          </section>
        ) : (
          <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center animate-rise">
            <span className="flex size-16 items-center justify-center rounded-full bg-surface text-signal"><CheckIcon className="size-7" /></span>
            <h1 className="max-w-xs text-2xl leading-tight font-extrabold tracking-tight">{t(`ticket.state.${view.status}`)}</h1>
            <p className="text-sm text-muted">
              <span dir="ltr" className="tabular-nums">{number}</span> · <span dir="auto">{view.shop.name}</span>
            </p>
          </section>
        )
      )}

      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t('ticket.cancelTitle')} description={t('ticket.cancelBody')}
        footer={<>
          <Button variant="ghost" onClick={() => setConfirmCancel(false)}>{t('ticket.keep')}</Button>
          <Button loading={act.isPending && act.variables === 'cancel'} onClick={() => act.mutate('cancel')}>{t('ticket.cancelConfirm')}</Button>
        </>} />
    </div>
  )
}

function ActionError({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-center gap-2 rounded-2xl bg-midnight px-4 py-3 text-sm text-danger">
      <AlertIcon className="size-4 shrink-0" /> <span>{message}</span>
    </p>
  )
}

/**
 * Finished visit: the ticket's stub tears off along the perforation and falls away (CSS only, runs
 * once; with reduced motion it simply shows the torn ticket). Decorative: the heading says it.
 */
function TornTicket({ number, shop }: { number: string; shop: string }) {
  const { t } = useTranslation()
  return (
    <div aria-hidden="true" className="relative w-full max-w-[18rem] select-none">
      {/* Kept part: the head of the ticket, its lower edge now the torn perforation. */}
      <div className="relative rounded-t-[1.5rem] border border-b-0 border-line bg-surface px-6 pt-6 pb-7 text-start animate-tear-jolt">
        <div className="flex items-center justify-between gap-3 text-[0.75rem] leading-4 font-bold tracking-[0.1em] text-muted uppercase">
          <span>{t('ticket.title')}</span>
          <span dir="auto" className="truncate normal-case tracking-normal">{shop}</span>
        </div>
        <p className={cn('mt-2 leading-none font-extrabold whitespace-nowrap tracking-[-0.05em] text-signal tabular-nums',
          number.length <= 3 ? 'text-[4.5rem]' : 'text-[3.75rem]')}>
          <span dir="ltr">{number}</span>
        </p>
        <span className="absolute -start-3.5 -bottom-3.5 size-7 rounded-full bg-midnight" />
        <span className="absolute -end-3.5 -bottom-3.5 size-7 rounded-full bg-midnight" />
        <span className="absolute inset-x-5 bottom-0 border-t-2 border-dashed border-perforation" />
      </div>
      {/* Stub: torn off and falling. */}
      <div className="rounded-b-[1.5rem] border border-t-0 border-line bg-surface px-6 pt-6 pb-6 animate-tear-off">
        <QueueGraphic waiting={0} size="sm" />
      </div>
    </div>
  )
}

/** The tear line of a paper ticket: two notches cut in the outer card's colour and a dashed rule. */
function Perforation() {
  return (
    <div aria-hidden="true" className="flex h-7 items-center">
      <span className="-ms-3.5 size-7 shrink-0 rounded-full bg-surface" />
      <span className="mx-2 flex-1 border-t-2 border-dashed border-perforation" />
      <span className="-me-3.5 size-7 shrink-0 rounded-full bg-surface" />
    </div>
  )
}

function BellIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

function CheckIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}
