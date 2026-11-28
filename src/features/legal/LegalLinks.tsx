import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'

/** Privacy · Terms. Opens in a new tab on customer screens so a half-filled form is never lost. */
export function LegalLinks({ className, newTab = false }: { className?: string; newTab?: boolean }) {
  const { t } = useTranslation()
  const target = newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {}
  const link = 'underline underline-offset-4 hover:text-soft'
  return (
    <p className={cn('flex items-center gap-2 text-[0.8125rem] text-graphite', className)}>
      <a href="/privacy" className={link} {...target}>{t('legal.privacy')}</a>
      <span aria-hidden="true">·</span>
      <a href="/terms" className={link} {...target}>{t('legal.terms')}</a>
    </p>
  )
}
