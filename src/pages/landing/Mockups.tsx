import { useTranslation } from 'react-i18next'
import { QueueGraphic } from '../../components/brand/QueueGraphic'
import { cn } from '../../lib/cn'

/**
 * Product previews for the landing page, drawn with the app's real styles (not screenshots, so they
 * follow the language and direction). Decorative: the page text says the same thing.
 */

/** Brand v2 ticket: raised outer card, midnight inner card, dashed perforation with two notches. */
export function TicketMockup() {
  const { t } = useTranslation()
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-[25rem] select-none rounded-[1.75rem] border border-line bg-surface p-2.5">
      <div className="overflow-hidden rounded-[1.25rem] bg-midnight">
        <div className="flex flex-col px-6 pt-7 pb-6">
          <div className="flex items-center justify-between text-[0.75rem] leading-4 font-bold tracking-[0.1em] text-muted uppercase">
            <span>{t('ticket.title')}</span>
            <span>Salon Atlas</span>
          </div>
          <span dir="ltr" className="mt-3 self-start text-[6.5rem] leading-none font-extrabold tracking-[-0.05em] text-signal tabular-nums">
            017
          </span>
          <span className="mt-2 text-lg font-bold">Amine</span>
        </div>
        <Perforation />
        <div className="flex flex-col gap-6 px-6 pt-6 pb-7">
          <QueueGraphic waiting={3} hop />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-[0.8125rem] text-muted">{t('landing.mock.aheadLabel')}</p>
              <p className="mt-1 text-2xl leading-8 font-extrabold tracking-[-0.02em] sm:text-[1.75rem]">
                {t('landing.mock.ahead', { count: 3 })}
              </p>
            </div>
            <div>
              <p className="text-[0.8125rem] text-muted">{t('landing.mock.status')}</p>
              <p className="mt-1 text-2xl leading-8 font-extrabold tracking-[-0.02em] sm:text-[1.75rem]">{t('landing.mock.waiting')}</p>
            </div>
          </div>
        </div>
      </div>
      <p className="flex items-center gap-2 px-3 pt-3 pb-1.5 text-[0.8125rem] text-muted">
        <span className="size-1.5 animate-live rounded-full bg-signal" /> {t('ticket.live')}
      </p>
    </div>
  )
}

/** Dashed tear line with a notch on each end, cut in the outer card's colour. */
export function Perforation({ notch = 'bg-surface' }: { notch?: string }) {
  return (
    <div className="flex h-7 items-center">
      <span className={cn('-ms-3.5 size-7 shrink-0 rounded-full', notch)} />
      <span className="mx-2 flex-1 border-t-2 border-dashed border-perforation" />
      <span className={cn('-me-3.5 size-7 shrink-0 rounded-full', notch)} />
    </div>
  )
}

export function BarberMockup() {
  const { t } = useTranslation()
  const rows = [['018', 'Karim', '22'], ['019', 'Yassine', '14'], ['020', 'Omar', '6']] as const
  return (
    <div aria-hidden="true" className="select-none rounded-[1.5rem] border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4 px-1 text-[0.75rem] leading-4 font-bold tracking-[0.1em] text-muted uppercase">
        <span>Salon Atlas · {t('landing.mock.today')}</span>
        <span>
          {t('queue.waiting')} <span dir="ltr" className="tabular-nums">3</span>
        </span>
      </div>
      <div className="mt-4 flex flex-col gap-5 rounded-[1.25rem] bg-midnight p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-2 text-[0.75rem] font-bold tracking-[0.06em] text-signal uppercase">
            <span className="size-1.5 rounded-full bg-signal" />
            {t('queue.inService')}
          </span>
          <p className="mt-1 flex items-baseline gap-3">
            <span dir="ltr" className="text-5xl font-extrabold tracking-[-0.05em] tabular-nums">017</span>
            <span className="text-xl font-bold text-muted">Amine</span>
          </p>
        </div>
        <span className="flex h-12 w-fit items-center rounded-full bg-signal px-6 text-[0.9375rem] font-extrabold text-midnight">
          {t('queue.callNext')} · <span dir="ltr" className="ms-1 tabular-nums">018</span>
        </span>
      </div>
      <div className="mt-4 flex justify-between px-1 pb-2 text-[0.8125rem] font-semibold text-muted">
        <span>{t('landing.mock.queue')}</span>
        <span>{t('landing.mock.waitingFor')}</span>
      </div>
      <ul>
        {rows.map(([n, name, min], i) => (
          <li key={n} className="flex h-13 items-center gap-6 border-t border-line px-1">
            <span dir="ltr" className={cn('w-10 text-lg font-extrabold tabular-nums', i === 0 && 'text-signal')}>{n}</span>
            <span className="flex-1 font-semibold">{name}</span>
            <span className="text-sm font-semibold text-muted">{t('queue.waitedMinutes', { minutes: min })}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
