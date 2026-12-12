import { useTranslation } from 'react-i18next'
import { Link, Outlet, useNavigate, useParams } from 'react-router'
import { useAuth } from '../../features/auth/authContext'
import { SubscriptionBanner } from '../../features/billing/SubscriptionBanner'
import { useMembership } from '../../features/shops/useMemberships'
import { Logo } from '../brand/Logo'
import { Button } from '../ui'
import { AppTabs } from './AppTabs'
import { LanguageSelect } from './LanguageSelect'
import { SignOutIcon } from '../ui/icons'

/** Shell for the authenticated barber area: the shop's name, its sections, language and sign out. */
export function BarberShell() {
  const { t } = useTranslation()
  const { shopId } = useParams()
  const { membership } = useMembership(shopId)
  const { signOut } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-signal focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-midnight">
        {t('common.skipToContent')}
      </a>
      <header data-print-hide className="sticky top-0 z-40 border-b border-line/70 bg-midnight/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link to="/barber" aria-label={t('barber.home')} className="-m-1 shrink-0 rounded-control p-1">
            <Logo variant="symbol" alt="" className="h-7 w-auto" />
          </Link>
          {membership && <span className="min-w-0 truncate text-base font-bold tracking-tight" dir="auto">{membership.shop.name}</span>}
          <div className="ms-auto flex shrink-0 items-center gap-2">
            <LanguageSelect />
            <Button variant="ghost" size="sm" aria-label={t('auth.signOut')} className="max-sm:w-11 max-sm:px-0"
              onClick={async () => { await signOut(); navigate('/barber/login', { replace: true }) }}>
              <SignOutIcon className="size-5 sm:hidden" />
              <span className="max-sm:sr-only">{t('auth.signOut')}</span>
            </Button>
          </div>
        </div>
        {shopId && (
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <AppTabs label={t('barber.nav')} items={[
              { to: `/barber/${shopId}`, end: true, children: t('barber.dashboard') },
              { to: `/barber/${shopId}/qr`, children: t('qr.nav') },
              ...(membership?.role === 'owner' ? [{ to: `/barber/${shopId}/summary`, children: t('summary.nav') }] : []),
              { to: `/barber/${shopId}/settings`, children: t('barber.settings') },
            ]} />
          </div>
        )}
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none sm:px-6">
        {shopId && membership?.role === 'owner' && <SubscriptionBanner shopId={shopId} />}
        <Outlet />
      </main>
    </div>
  )
}
