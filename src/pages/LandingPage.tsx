import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { buttonClasses } from '../components/ui'
import { ArrowForwardIcon, CheckIcon, ShieldIcon } from '../components/ui/icons'
import { cn } from '../lib/cn'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { BarberMockup, TicketMockup } from './landing/Mockups'

const stepKeys = ['scan', 'details', 'ticket', 'track'] as const
const pointKeys = ['fair', 'control', 'calm'] as const
const trustKeys = ['noApp', 'noAccount', 'free'] as const

/** "Get set up": the SAFF team sets shops up, so the button opens an email to the team. */
const SETUP_HREF = 'mailto:contact@joinsaff.app?subject=SAFF%20%E2%80%94%20salon'

/** Brand v2 page rhythm (8-point grid): 1200 px container, 24 px gutters, 96 px sections (72 on phones). */
const container = 'mx-auto w-full max-w-[75rem] px-6'
const section = 'py-18 sm:py-24'
/** Section titles: 800, 36–56 px fluid, line-height 1, −3.5 % (brand v2). */
const h2 = 'text-[clamp(2.25rem,4.6vw,3.5rem)] leading-none font-extrabold tracking-[-0.035em]'

/** A Darija line: always Arabic script, right to left, in IBM Plex Sans Arabic, whatever the page language. */
function Darija({ children, className }: { children: string; className?: string }) {
  return (
    <p lang="ar" dir="rtl" className={className}>
      {children}
    </p>
  )
}

/** Mini queue counter on the step cards: filled bars = steps done (brand v2). */
function StepCounter({ step, lime }: { step: number; lime: boolean }) {
  return (
    <span aria-hidden="true" className="flex items-end gap-1">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            'h-7 w-3 rounded-full',
            lime ? 'bg-midnight' : i <= step ? 'bg-soft' : 'bg-line',
            lime && i === 3 && '-translate-y-2',
          )}
        />
      ))}
    </span>
  )
}

/** Public landing page. Describes only agreed MVP behaviour; contains no business data and calls no backend. */
export function LandingPage() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('landing.title'))

  return (
    <>
      {/* Hero: the promise on one side, the ticket on the other. */}
      <section className={cn(container, 'grid items-center gap-14 pt-14 pb-18 sm:pt-24 sm:pb-24 lg:grid-cols-[minmax(0,1fr)_25rem]')}>
        <div className="animate-rise">
          <p className="flex items-center gap-2.5 text-[0.8125rem] leading-4 font-bold tracking-[0.1em] text-muted uppercase">
            <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
            {t('landing.eyebrow')}
          </p>
          {/* In Arabic the title already says it (دورك…), so the Darija line is for the FR/EN pages. */}
          {i18n.resolvedLanguage !== 'ar' && <Darija className="mt-6 w-fit text-[clamp(2.5rem,6vw,4.75rem)] leading-[1.15] font-bold text-signal">
            {t('landing.heroDarija')}
          </Darija>}
          <h1 className="mt-6 max-w-[16ch] text-[clamp(2.75rem,6.4vw,5.25rem)] leading-[0.95] font-extrabold tracking-[-0.045em] text-soft">
            {t('landing.heroLead')} <span className="text-signal">{t('landing.heroTail')}</span>
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted sm:text-xl">{t('landing.heroBody')}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/#how-it-works" className={buttonClasses({ size: 'md' })}>
              {t('landing.ctaHow')}
              <ArrowForwardIcon />
            </Link>
            <Link to="/#for-shops" className={buttonClasses({ size: 'md', variant: 'secondary' })}>
              {t('landing.ctaShops')}
            </Link>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            {trustKeys.map((key) => (
              <li key={key} className="flex items-center gap-2 text-sm font-semibold text-muted">
                <CheckIcon className="size-4 text-signal" />
                {t(`landing.trust.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <TicketMockup />
      </section>

      {/* How it works: four step cards, the last one lime. */}
      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 border-t border-line">
        <div className={cn(container, section)}>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 id="how-title" className={h2}>{t('landing.how.title')}</h2>
              <p className="mt-4 max-w-xl text-lg text-muted">{t('landing.how.intro')}</p>
            </div>
            <Darija className="text-[clamp(1.75rem,3vw,2.5rem)] leading-tight font-bold text-signal">{t('landing.how.darija')}</Darija>
          </div>
          <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stepKeys.map((key, index) => {
              const lime = index === stepKeys.length - 1
              return (
                <li
                  key={key}
                  className={cn(
                    'flex min-h-[16.25rem] flex-col gap-4 rounded-[1.5rem] p-7',
                    lime ? 'bg-signal text-midnight' : 'border border-line bg-surface text-soft',
                  )}
                >
                  <StepCounter step={index} lime={lime} />
                  <h3 className="mt-2 text-[1.375rem] leading-tight font-extrabold tracking-[-0.02em]">{t(`landing.how.steps.${key}.title`)}</h3>
                  <p className={cn('text-[0.9375rem] leading-relaxed', lime ? 'text-midnight/80' : 'text-muted')}>
                    {t(`landing.how.steps.${key}.body`)}
                  </p>
                  <Darija className="mt-auto text-[0.9375rem] font-bold">{t(`landing.how.steps.${key}.darija`)}</Darija>
                </li>
              )
            })}
          </ol>
        </div>
      </section>

      {/* For barbershops: what the barber sees. */}
      <section id="for-shops" aria-labelledby="shops-title" className="scroll-mt-20 border-t border-line">
        <div className={cn(container, section, 'grid items-center gap-14 lg:grid-cols-2')}>
          <div>
            <h2 id="shops-title" className={h2}>{t('landing.shops.title')}</h2>
            <p className="mt-4 max-w-lg text-lg text-muted">{t('landing.shops.body')}</p>
            <ul className="mt-10 flex flex-col gap-7">
              {pointKeys.map((key) => (
                <li key={key} className="flex gap-4">
                  <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-[1rem] border border-line bg-surface">
                    <span className="h-4 w-1.5 rounded-full bg-signal" />
                  </span>
                  <div>
                    <h3 className="text-lg font-extrabold tracking-[-0.01em]">{t(`landing.shops.points.${key}.title`)}</h3>
                    <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{t(`landing.shops.points.${key}.body`)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
              <Link to="/barber/login" className={buttonClasses({ variant: 'secondary' })}>
                {t('nav.barberSignIn')}
              </Link>
              <p className="flex items-center gap-2 text-sm text-muted">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-signal" />
                {t('landing.shops.access')}
              </p>
            </div>
          </div>
          <BarberMockup />
        </div>
      </section>

      {/* Privacy: one clear statement and the policy. */}
      <section aria-labelledby="privacy-title" className="border-t border-line">
        <div className={cn(container, section)}>
          <div className="flex flex-col gap-6 rounded-[1.5rem] border border-line bg-surface p-7 sm:flex-row sm:items-center sm:gap-8 sm:p-10">
            <span aria-hidden="true" className="flex size-[4.5rem] shrink-0 items-center justify-center rounded-[1.25rem] bg-signal text-midnight">
              <ShieldIcon className="size-7" />
            </span>
            <div className="flex-1">
              <h2 id="privacy-title" className="text-[2rem] leading-9 font-extrabold tracking-[-0.02em]">{t('landing.privacy.title')}</h2>
              <p className="mt-2 max-w-2xl leading-relaxed text-muted">{t('landing.privacy.body')}</p>
            </div>
            <Link to="/privacy" className={buttonClasses({ variant: 'secondary', className: 'shrink-0' })}>
              {t('landing.privacy.cta')}
            </Link>
          </div>
        </div>
      </section>

      {/* Closing call: bring SAFF to your shop (the one lime section). */}
      <section aria-labelledby="join-title" className={cn(container, 'pb-18 sm:pb-24')}>
        <div className="flex flex-col gap-8 rounded-[1.5rem] bg-signal p-8 text-midnight sm:p-12 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Darija className="w-fit text-[clamp(1.75rem,3vw,2.5rem)] leading-tight font-bold">{t('landing.join.darija')}</Darija>
            <h2 id="join-title" className={cn(h2, 'mt-3')}>{t('landing.join.title')}</h2>
            <p className="mt-4 max-w-[30rem] text-lg leading-relaxed">{t('landing.join.body')}</p>
          </div>
          <a href={SETUP_HREF} className={buttonClasses({ variant: 'onLime', className: 'shrink-0' })}>
            {t('landing.join.cta')}
          </a>
        </div>
      </section>
    </>
  )
}
