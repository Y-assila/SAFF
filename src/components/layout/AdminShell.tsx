import { useTranslation } from 'react-i18next'
import { Link, Outlet, useNavigate } from 'react-router'
import { useAuth } from '../../features/auth/authContext'
import { Logo } from '../brand/Logo'
import { Badge, Button } from '../ui'
import { AppTabs } from './AppTabs'
import { LanguageSelect } from './LanguageSelect'
import { SignOutIcon } from '../ui/icons'

/** Shell for the SAFF team console (/admin): same structure as the barber area. */
export function AdminShell() {
  const { t } = useTranslation()
  const { signOut, session } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-signal focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-midnight">
        {t('common.skipToContent')}
      </a>
      <header data-print-hide className="sticky top-0 z-40 border-b border-line/70 bg-midnight/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link to="/admin" aria-label={t('admin.home')} className="-m-1 shrink-0 rounded-control p-1">
            <Logo variant="symbol" alt="" className="h-7 w-auto" />
          </Link>
          <Badge tone="outline">{t('admin.badge')}</Badge>
          <span dir="ltr" className="hidden min-w-0 truncate text-sm text-muted md:inline">{session?.user.email}</span>
          <div className="ms-auto flex shrink-0 items-center gap-2">
            <LanguageSelect />
            <Button variant="ghost" size="sm" aria-label={t('auth.signOut')} className="max-sm:w-11 max-sm:px-0"
              onClick={async () => { await signOut(); navigate('/admin/login', { replace: true }) }}>
              <SignOutIcon className="size-5 sm:hidden" />
              <span className="max-sm:sr-only">{t('auth.signOut')}</span>
            </Button>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <AppTabs label={t('admin.nav')} items={[
            { to: '/admin', end: true, children: t('admin.overview.nav') },
            { to: '/admin/shops', children: t('admin.shops.nav') },
            { to: '/admin/privacy', children: t('admin.privacy.nav') },
          ]} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
