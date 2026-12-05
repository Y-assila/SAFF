import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui'
import { AlertIcon } from '../../../components/ui/icons'
import { cn } from '../../../lib/cn'
import { errorMessageKey } from '../errors'
import { CALLED_STATUSES, formatTicketNumber, type QueueLine, type QueueSession, type QueueTicket } from '../types'
import { useQueueAction } from '../useQueue'
import { BarberChoiceDialog, ConfirmDialog } from './QueueDialogs'

/**
 * The owner's view of the shop day (decision D-19): every barber's line with who is in his chair,
 * who is called and how many wait; closing a line for a barber who left; closing the whole shop.
 */
export function TeamOverview({ shopId, session, lines, tickets, me }: {
  shopId: string; session: QueueSession; lines: QueueLine[]; tickets: QueueTicket[]; me: string | undefined
}) {
  const { t } = useTranslation()
  const action = useQueueAction(shopId)
  const [closing, setClosing] = useState<QueueLine | null>(null)
  const [closeShop, setCloseShop] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = lines.filter((l) => l.status !== 'closed')

  function run(name: 'close_line' | 'close_queue', args: Record<string, unknown>) {
    setError(null)
    action.mutate({ name, args }, {
      onSuccess: () => { setClosing(null); setCloseShop(false) },
      onError: (e) => { setClosing(null); setCloseShop(false); setError(t(errorMessageKey(e))) },
    })
  }

  const closingWaiting = closing ? tickets.filter((x) => x.line_id === closing.id && x.status === 'waiting').length : 0
  const targets = closing ? lines.filter((l) => l.id !== closing.id && l.status === 'open') : []

  return (
    <section aria-labelledby="team-title" className="flex flex-col gap-4 border-t border-line pt-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="team-title" className="text-xl font-extrabold tracking-tight">{t('queue.team')}</h2>
        <Button variant="secondary" size="sm" className="ms-auto" onClick={() => setCloseShop(true)}>{t('queue.closeShop')}</Button>
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/60 px-4 py-3 text-sm">
          <AlertIcon className="mt-0.5 size-4 shrink-0 text-danger" /> <span>{error}</span>
        </p>
      )}

      {live.length === 0 ? (
        <p className="text-sm text-muted">{t('queue.teamEmpty')}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {live.map((l) => {
            const mine = tickets.filter((x) => x.line_id === l.id)
            const inChair = mine.find((x) => x.status === 'in_service')
            const called = mine.find((x) => CALLED_STATUSES.includes(x.status))
            const waiting = mine.filter((x) => x.status === 'waiting').length
            const paused = l.status === 'paused'
            return (
              <li key={l.id} className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-lg font-extrabold"><bdi>{l.display_name}</bdi>
                    {l.barber_id === me && <span className="ms-2 text-sm font-semibold text-muted">· {t('queue.you')}</span>}
                  </span>
                  <span className={cn('inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold', paused ? 'bg-midnight text-muted' : 'bg-signal/12 text-signal')}>
                    <span aria-hidden="true" className={cn('size-1.5 rounded-full', paused ? 'bg-graphite' : 'bg-signal')} />
                    {t(`queue.lineStatus.${l.status}`)}
                  </span>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-muted">{t('queue.teamInChair')}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums" dir="ltr">{inChair ? formatTicketNumber(inChair.ticket_number) : '—'}</dd></div>
                  <div><dt className="text-muted">{t('queue.called')}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums" dir="ltr">{called ? formatTicketNumber(called.ticket_number) : '—'}</dd></div>
                  <div><dt className="text-muted">{t('queue.waiting')}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums" dir="ltr">{waiting}</dd></div>
                </dl>
                {l.barber_id !== me && (
                  <Button variant="ghost" size="sm" className="self-start" onClick={() => setClosing(l)}>{t('queue.closeLine')}</Button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog open={closeShop} busy={action.isPending}
        title={t('queue.confirm.closeShopTitle')} body={t('queue.confirm.closeShopBody')} confirmLabel={t('queue.closeShop')}
        onClose={() => setCloseShop(false)} onConfirm={() => run('close_queue', { p_session_id: session.id })} />

      <ConfirmDialog open={Boolean(closing) && closingWaiting === 0} busy={action.isPending}
        title={t('queue.confirm.closeLineTitle', { name: closing?.display_name ?? '' })} body={t('queue.confirm.closeMineBody')}
        confirmLabel={t('queue.closeLine')} onClose={() => setClosing(null)}
        onConfirm={() => closing && run('close_line', { p_session_id: session.id, p_line_id: closing.id })} />
      <BarberChoiceDialog open={Boolean(closing) && closingWaiting > 0} busy={action.isPending}
        title={t('queue.confirm.closeLineTitle', { name: closing?.display_name ?? '' })}
        body={t('queue.confirm.closeMoveBody', { count: closingWaiting })} emptyMessage={t('queue.confirm.closeNoTarget')}
        targets={targets} confirmLabel={t('queue.confirm.closeMoveConfirm')} onClose={() => setClosing(null)}
        onConfirm={(to) => closing && run('close_line', { p_session_id: session.id, p_line_id: closing.id, p_move_to_line_id: to })} />
    </section>
  )
}
