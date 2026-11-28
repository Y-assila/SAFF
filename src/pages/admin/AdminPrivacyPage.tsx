import { useMutation } from '@tanstack/react-query'
import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, Dialog, Input } from '../../components/ui'
import { AdminError, adminApi } from '../../features/admin/api'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/** /admin/privacy — data deletion requests (Law 09-08): erase a customer's name and number everywhere. */
export function AdminPrivacyPage() {
  const { t } = useTranslation()
  useDocumentTitle(t('admin.privacy.title'))
  const [phone, setPhone] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const parsed = parsePhoneNumberFromString(phone.trim(), 'MA')
  const e164 = parsed?.isValid() ? parsed.number : null

  const erase = useMutation({
    mutationFn: (value: string) => adminApi.eraseCustomer(value),
    onSuccess: () => { setConfirming(null); setPhone('') },
    onError: () => setConfirming(null),
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (e164) { erase.reset(); setConfirming(e164) }
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tighter">{t('admin.privacy.title')}</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{t('admin.privacy.body')}</p>
      </div>
      <Card padding="lg">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Input label={t('admin.privacy.phone')} hint={t('admin.privacy.phoneHint')} type="tel" name="erase-phone" dir="ltr"
            autoComplete="off" value={phone} onChange={(e) => { erase.reset(); setPhone(e.target.value) }}
            error={phone.trim() && !e164 ? t('join.errors.invalid_phone') : undefined} />
          <Button type="submit" variant="secondary" disabled={!e164}>{t('admin.privacy.submit')}</Button>
          <span role="status" className="text-sm text-muted">
            {erase.isSuccess ? t('admin.privacy.done', { count: erase.data.tickets }) : ''}
          </span>
          {erase.isError && (
            <p role="alert" className="text-sm text-danger">
              {t(`admin.errors.${erase.error instanceof AdminError ? erase.error.code : 'generic'}`)}
            </p>
          )}
        </form>
      </Card>
      <Dialog open={confirming !== null} onClose={() => setConfirming(null)} title={t('admin.privacy.confirmTitle')}
        description={t('admin.privacy.confirmBody', { phone: confirming ?? '' })}
        footer={<>
          <Button variant="ghost" onClick={() => setConfirming(null)}>{t('admin.cancel')}</Button>
          <Button loading={erase.isPending} onClick={() => confirming && erase.mutate(confirming)}>{t('admin.privacy.submit')}</Button>
        </>} />
    </div>
  )
}
