import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button, Card, ErrorState, LoadingState } from '../../components/ui'
import { getSupabase } from '../../lib/supabase'
import { useAuth } from '../auth/authContext'
import { LegalLinks } from './LegalLinks'
import { LEGAL_VERSION } from './version'

type TermsStatus = { accepted: boolean }

/**
 * Barbers accept the current terms of use and privacy policy once per version; the database
 * records who accepted which version and when (public.terms_acceptances).
 */
export function RequireTerms({ children }: { children: ReactNode }) {
  const { session, mustChangePassword } = useAuth()
  const userId = session?.user.id
  const status = useQuery({
    queryKey: ['terms', userId, LEGAL_VERSION],
    enabled: Boolean(userId) && !mustChangePassword,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('terms_status' as never, { p_version: LEGAL_VERSION } as never)
      if (error) throw error
      return data as unknown as TermsStatus
    },
  })
  if (mustChangePassword) return children // the temporary password is replaced first
  if (status.isPending) return <LoadingState />
  if (status.isError) return <ErrorState onRetry={() => void status.refetch()} />
  if (!status.data.accepted) return <AcceptTerms onAccepted={() => void status.refetch()} />
  return children
}

function AcceptTerms({ onAccepted }: { onAccepted: () => void }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [checked, setChecked] = useState(false)
  const accept = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc('accept_terms' as never, { p_version: LEGAL_VERSION } as never)
      if (error) throw error
    },
    onSuccess: onAccepted,
  })
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tighter">{t('legal.acceptTitle')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t('legal.acceptBody')}</p>
      </div>
      <Card padding="lg" className="flex flex-col gap-5">
        <LegalLinks newTab className="text-base text-soft" />
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-0.5 size-[1.375rem] shrink-0 accent-signal" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span className="text-sm leading-relaxed">{t('legal.acceptCheckbox')}</span>
        </label>
        {accept.isError && <p role="alert" className="text-sm text-danger">{t('errors.generic')}</p>}
        <Button size="lg" fullWidth className="rounded-2xl" disabled={!checked} loading={accept.isPending} onClick={() => accept.mutate()}>
          {t('legal.acceptSubmit')}
        </Button>
      </Card>
      <Button variant="ghost" onClick={async () => { await signOut(); navigate('/barber/login', { replace: true }) }}>{t('auth.signOut')}</Button>
    </div>
  )
}
