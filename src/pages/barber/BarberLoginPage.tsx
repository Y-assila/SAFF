import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button, Card, ErrorState, Input, LoadingState } from '../../components/ui'
import { AlertIcon } from '../../components/ui/icons'
import { useAuth } from '../../features/auth/authContext'
import { safeReturnPath, type AuthArea } from '../../features/auth/returnPath'
import { getRememberMe } from '../../lib/authStorage'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/** Email + password sign in. Shared by the barber area and the SAFF team console (area="admin"). */
export function BarberLoginPage({ area = 'barber' }: { area?: AuthArea }) {
  const { t } = useTranslation()
  const title = area === 'admin' ? t('admin.loginTitle') : t('auth.title')
  useDocumentTitle(title)
  const { configured, loading, session, signIn } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(getRememberMe)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const destination = safeReturnPath((location.state as { from?: unknown } | null)?.from, area)

  if (!configured) {
    return <ErrorState title={t('auth.notConfiguredTitle')} description={t('auth.notConfiguredBody')} />
  }
  if (loading) return <LoadingState />
  if (session) return <Navigate to={destination} replace />

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    setSubmitting(true)
    setError(null)
    const result = await signIn(email, password, remember)
    setSubmitting(false)
    if (result.ok) {
      if (remember) await offerToSavePassword(form)
      navigate(destination, { replace: true })
    }
    else setError(result.reason === 'invalid_credentials' ? t('auth.invalidCredentials') : t('errors.network'))
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tighter">{title}</h1>
        <p className="mt-2 text-sm text-muted">{area === 'admin' ? t('admin.loginSubtitle') : t('auth.subtitle')}</p>
      </div>
      <Card padding="lg">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Input label={t('auth.email')} type="email" name="email" autoComplete="username" dir="ltr" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label={t('auth.password')} type="password" name="password" autoComplete="current-password" dir="ltr" required
                 value={password} onChange={(e) => setPassword(e.target.value)} />
          <label className="flex cursor-pointer items-center gap-3 px-0.5 text-sm text-soft/90">
            <input type="checkbox" name="remember" className="size-[1.375rem] shrink-0 accent-signal"
                   checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>{t('auth.remember')}</span>
          </label>
          {error && (
            <p role="alert" className="flex items-center gap-2 text-sm text-danger">
              <AlertIcon className="size-4 shrink-0" /> <span>{error}</span>
            </p>
          )}
          <Button type="submit" fullWidth size="lg" loading={submitting} disabled={!email || !password}>
            {t('auth.submit')}
          </Button>
        </form>
      </Card>
      {area === 'barber' && <p className="text-center text-sm text-muted">{t('landing.shops.access')}</p>}
    </div>
  )
}

/**
 * Single-page apps never "submit" a form to the server, so some browsers (Chrome, Edge) do not offer
 * to save the password on their own. The Credential Management API asks them explicitly; other
 * browsers (Safari, Firefox) rely on the autocomplete attributes above. Never throws.
 */
async function offerToSavePassword(form: HTMLFormElement): Promise<void> {
  const Credential = (window as unknown as { PasswordCredential?: new (form: HTMLFormElement) => Credential }).PasswordCredential
  if (!Credential || !navigator.credentials?.store) return
  try {
    await navigator.credentials.store(new Credential(form))
  } catch {
    /* the user declined or the browser refused: nothing to do */
  }
}
