import { useTranslation } from 'react-i18next'
import { Logo } from '../brand/Logo'
import { LegalLinks } from '../../features/legal/LegalLinks'

// Computed once at load; a long-lived tab showing last year's © is acceptable.
const YEAR = new Date().getFullYear()

export function SiteFooter() {
  const { t } = useTranslation()
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[75rem] flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <Logo variant="primary" alt="SAFF" className="h-6 w-auto self-start sm:self-auto" />
        <LegalLinks />
        <p className="text-sm text-muted">{t('footer.rights', { year: YEAR })}</p>
      </div>
    </footer>
  )
}
