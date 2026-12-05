import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { cn } from '../../lib/cn'
import { Logo } from '../brand/Logo'
import { buttonClasses } from '../ui'
import { CloseIcon, MenuIcon } from '../ui/icons'
import { LanguageSelect } from './LanguageSelect'
import { barberEntry, primaryNav } from './navigation'

export function SiteHeader() {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()

  const closeMenu = () => setMenuOpen(false)

  const linkClass = 'press inline-flex min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-semibold text-muted hover:text-soft'

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-midnight/85 backdrop-blur-xl">
      <div className="mx-auto flex h-18 max-w-[75rem] items-center gap-4 px-6">
        <Link to="/" onClick={closeMenu} aria-label={t('common.homeLink')} className="-m-1 shrink-0 rounded-[0.75rem] p-1">
          {/* Horizontal lockup (brand v2 default); ≥ 120 px wide, clear space from the padding. */}
          <Logo variant="primary" alt="" className="h-7 w-auto sm:h-8" />
        </Link>

        <nav aria-label={t('nav.primary')} className="hidden flex-1 items-center justify-center gap-1 md:flex">
          {primaryNav.map((item) => (
            <Link key={item.to} to={item.to} className={linkClass}>
              {t(item.labelKey)}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <LanguageSelect />
          <Link to={barberEntry.to} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            {t(barberEntry.labelKey)}
          </Link>
        </div>

        <button
          type="button"
          className="press ms-auto inline-flex size-11 items-center justify-center rounded-full text-soft hover:bg-surface md:hidden"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <CloseIcon /> : <MenuIcon />}
        </button>
      </div>

      <div id={menuId} hidden={!menuOpen} className={cn('border-t border-line md:hidden')}>
        <nav aria-label={t('nav.primary')} className="mx-auto flex max-w-[75rem] flex-col gap-1 px-6 py-4">
          {primaryNav.map((item) => (
            <Link key={item.to} to={item.to} onClick={closeMenu} className={cn(linkClass, 'py-3 text-base')}>
              {t(item.labelKey)}
            </Link>
          ))}
          <Link to={barberEntry.to} onClick={closeMenu} className={cn(linkClass, 'py-3 text-base')}>
            {t(barberEntry.labelKey)}
          </Link>
          <div className="mt-3 border-t border-line pt-4">
            <LanguageSelect className="w-fit" />
          </div>
        </nav>
      </div>
    </header>
  )
}
