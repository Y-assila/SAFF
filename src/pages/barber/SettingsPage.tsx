import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { Button, Card, EmptyState, ErrorState, Input, LoadingState } from '../../components/ui'
import { useAuth } from '../../features/auth/authContext'
import { UsageMeter } from '../../features/billing/UsageMeter'
import { usageLevel } from '../../features/billing/usage'
import { errorMessageKey, toRpcError } from '../../features/queue/errors'
import { queueKeys } from '../../features/queue/useQueue'
import { useMembership } from '../../features/shops/useMemberships'
import { wifiError } from '../../features/shops/wifi'
import { getSupabase } from '../../lib/supabase'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

interface Settings {
  grace_period_minutes: number
  default_service_minutes: number
  max_active_tickets: number
  whatsapp_enabled: boolean
  wifi_name: string | null
  wifi_password: string | null
}

const COLUMNS = 'grace_period_minutes, default_service_minutes, max_active_tickets, whatsapp_enabled, wifi_name, wifi_password'


/** Same ranges as the CHECK constraints on public.shop_settings (the database re-validates). */
const LIMITS = {
  grace_period_minutes: { min: 1, max: 60 },
  default_service_minutes: { min: 5, max: 180 },
  max_active_tickets: { min: 1, max: 500 },
} as const
type NumericField = keyof typeof LIMITS

const settingsKey = (shopId: string) => ['settings', shopId] as const

export function SettingsPage() {
  const { t } = useTranslation()
  useDocumentTitle(t('settings.title'))
  const { shopId = '' } = useParams()
  const { membership, isPending: membershipPending } = useMembership(shopId)
  const settings = useQuery({
    queryKey: settingsKey(shopId),
    enabled: Boolean(shopId),
    queryFn: async (): Promise<Settings> => {
      const { data, error } = await getSupabase()
        .from('shop_settings')
        .select(COLUMNS)
        .eq('shop_id', shopId)
        .single()
      if (error) throw toRpcError(error)
      return data
    },
  })

  if (membershipPending || settings.isPending) return <LoadingState />
  if (!membership) return <EmptyState title={t('errors.not_authorized')} />
  if (settings.isError) return <ErrorState onRetry={() => void settings.refetch()} />

  // Keyed by shop only: saving updates the cache without remounting (which would drop "saved").
  return <SettingsForm key={shopId} shopId={shopId} initial={settings.data} canEdit={membership.role === 'owner'} />
}

function SettingsForm({ shopId, initial, canEdit }: { shopId: string; initial: Settings; canEdit: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Record<NumericField, string>>({
    grace_period_minutes: String(initial.grace_period_minutes),
    default_service_minutes: String(initial.default_service_minutes),
    max_active_tickets: String(initial.max_active_tickets),
  })
  const [whatsapp, setWhatsapp] = useState(initial.whatsapp_enabled)
  const [wifiName, setWifiName] = useState(initial.wifi_name ?? '')
  const [wifiPassword, setWifiPassword] = useState(initial.wifi_password ?? '')
  const wifiProblem = wifiError(wifiName, wifiPassword)
  const [saved, setSaved] = useState(false)

  const invalid = (field: NumericField) => {
    const raw = values[field].trim()
    const n = Number(raw)
    const { min, max } = LIMITS[field]
    return !/^\d+$/.test(raw) || n < min || n > max
  }
  const hasErrors = (Object.keys(LIMITS) as NumericField[]).some(invalid) || wifiProblem !== null

  const save = useMutation({
    mutationFn: async () => {
      // Only the columns the owner grant allows; RLS restricts the row to owners of this shop.
      const { data, error } = await getSupabase()
        .from('shop_settings')
        .update({
          grace_period_minutes: Number(values.grace_period_minutes),
          default_service_minutes: Number(values.default_service_minutes),
          max_active_tickets: Number(values.max_active_tickets),
          whatsapp_enabled: whatsapp,
          wifi_name: wifiName.trim() || null,
          wifi_password: wifiName.trim() ? wifiPassword || null : null,
        })
        .eq('shop_id', shopId)
        .select(COLUMNS)
        .single()
      if (error) throw toRpcError(error)
      return data
    },
    onSuccess: (data) => {
      setSaved(true)
      queryClient.setQueryData(settingsKey(shopId), data)
      void queryClient.invalidateQueries({ queryKey: [...settingsKey(shopId), 'wifi'] }) // the QR poster
      void queryClient.invalidateQueries({ queryKey: queueKeys.all(shopId) })
    },
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    if (!hasErrors) save.mutate()
  }

  const field = (name: NumericField, label: string, hint: string) => (
    <Input label={label} hint={hint} name={name} type="number" inputMode="numeric" dir="ltr"
      min={LIMITS[name].min} max={LIMITS[name].max} step={1} disabled={!canEdit}
      value={values[name]} onChange={(e) => { setSaved(false); setValues((v) => ({ ...v, [name]: e.target.value })) }}
      error={canEdit && invalid(name) ? t('settings.invalid', LIMITS[name]) : undefined} />
  )

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tighter">{t('settings.title')}</h1>
      <DisplayNameCard />
      {canEdit && <WhatsAppUsageCard shopId={shopId} />}
      {!canEdit && <p className="rounded-2xl border border-line px-4 py-3 text-sm text-muted">{t('settings.readOnly')}</p>}
      <Card padding="lg">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          {field('grace_period_minutes', t('settings.grace'), t('settings.graceHint'))}
          {field('default_service_minutes', t('settings.service'), t('settings.serviceHint'))}
          {field('max_active_tickets', t('settings.maxActive'), t('settings.maxActiveHint'))}
          <label className="flex items-start gap-4 rounded-2xl border border-line bg-midnight px-4 py-3.5">
            <input type="checkbox" role="switch" name="whatsapp_enabled" disabled={!canEdit}
              className="press relative mt-0.5 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors checked:bg-signal disabled:cursor-not-allowed disabled:opacity-50 before:absolute before:start-1 before:top-1 before:size-5 before:rounded-full before:bg-soft before:transition-transform checked:before:translate-x-5 checked:before:bg-midnight rtl:checked:before:-translate-x-5"
              checked={whatsapp} onChange={(e) => { setSaved(false); setWhatsapp(e.target.checked) }} />
            <span>
              <span className="block text-sm font-medium">{t('settings.whatsapp')}</span>
              <span className="block text-sm text-muted">{t('settings.whatsappHint')}</span>
            </span>
          </label>
          <fieldset className="flex flex-col gap-4 rounded-2xl border border-line px-4 pb-4 pt-3">
            <legend className="px-1 text-sm font-medium">{t('settings.wifiTitle')}</legend>
            <p className="-mt-1 text-sm text-muted">{t('settings.wifiHint')}</p>
            <Input label={t('settings.wifiName')} name="wifi_name" autoComplete="off" dir="auto" maxLength={32} disabled={!canEdit}
              value={wifiName} onChange={(e) => { setSaved(false); setWifiName(e.target.value) }}
              error={canEdit && wifiProblem && wifiProblem !== 'wifiPasswordLength' ? t(`settings.${wifiProblem}`) : undefined} />
            <Input label={t('settings.wifiPassword')} hint={t('settings.wifiPasswordHint')} name="wifi_password" autoComplete="off"
              dir="ltr" maxLength={63} disabled={!canEdit} spellCheck={false}
              value={wifiPassword} onChange={(e) => { setSaved(false); setWifiPassword(e.target.value) }}
              error={canEdit && wifiProblem === 'wifiPasswordLength' ? t('settings.wifiPasswordLength') : undefined} />
          </fieldset>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" loading={save.isPending} disabled={hasErrors}>{t('settings.save')}</Button>
              <span role="status" className="text-sm text-muted">{saved ? t('settings.saved') : ''}</span>
            </div>
          )}
          {save.isError && <p role="alert" className="text-sm text-danger">{t(errorMessageKey(save.error))}</p>}
        </form>
      </Card>
    </div>
  )
}

interface WhatsAppUsage {
  plan: 'basic' | 'plus'
  barbers: number
  limit: number
  sent: number
  held_back: number
  unpaid: boolean
}

/** This month's WhatsApp messages against the shop's plan (decision D-22). Owners only; no costs shown. */
function WhatsAppUsageCard({ shopId }: { shopId: string }) {
  const { t } = useTranslation()
  const usage = useQuery({
    queryKey: ['whatsapp-usage', shopId],
    queryFn: async (): Promise<WhatsAppUsage> => {
      const { data, error } = await getSupabase().rpc('get_whatsapp_usage', { p_shop_id: shopId })
      if (error) throw toRpcError(error)
      return data as unknown as WhatsAppUsage
    },
  })
  if (!usage.data) return null
  const u = usage.data
  const level = usageLevel(u.sent, u.limit)
  return (
    <Card padding="lg">
      <section aria-labelledby="wa-usage-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="wa-usage-title" className="text-base font-semibold">{t('settings.usage.title')}</h2>
          {u.limit > 0 && <span className="text-sm font-medium" dir="auto">{t('settings.usage.count', { sent: u.sent, limit: u.limit })}</span>}
        </div>
        {u.limit > 0 && <UsageMeter sent={u.sent} limit={u.limit} label={t('settings.usage.title')} />}
        <p className="text-sm text-muted">
          {t('settings.usage.plan', { plan: t(`settings.usage.plans.${u.plan}`), barbers: u.barbers })}
        </p>
        {u.unpaid && u.limit === 0
          ? <p className="text-sm text-danger">{t('settings.usage.unpaid')}</p>
          : u.limit === 0
          ? <p className="text-sm text-muted">{t('settings.usage.basic')}</p>
          : level !== 'ok' && <p role="status" className="text-sm text-danger">{t(level === 'reached' ? 'settings.usage.reached' : 'settings.usage.almost')}</p>}
        {u.held_back > 0 && <p className="text-sm text-muted">{t('settings.usage.heldBack', { count: u.held_back })}</p>}
        {u.limit > 0 && <p className="text-xs text-muted">{t('settings.usage.resets')}</p>}
      </section>
    </Card>
  )
}

/** The name customers see when they choose a barber and on their ticket (decision D-19). Every member edits his own. */
function DisplayNameCard() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const profile = useQuery({
    queryKey: ['profile-name', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await getSupabase().from('profiles').select('full_name').eq('id', userId!).single()
      if (error) throw toRpcError(error)
      return data.full_name ?? ''
    },
  })
  const [draft, setDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const value = draft ?? profile.data ?? ''
  const valid = value.trim().length >= 1 && value.trim().length <= 40
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc('set_display_name', { p_name: value.trim() })
      if (error) throw toRpcError(error)
    },
    onSuccess: () => {
      setSaved(true)
      setDraft(null)
      void queryClient.invalidateQueries({ queryKey: ['profile-name', userId] })
      void queryClient.invalidateQueries({ queryKey: ['queue'] })
    },
  })
  if (profile.isPending) return null
  return (
    <Card padding="lg">
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}>
        <Input label={t('settings.displayName')} hint={t('settings.displayNameHint')} name="display_name" maxLength={40}
          autoComplete="nickname" value={value} onChange={(e) => { setSaved(false); setDraft(e.target.value) }}
          error={draft !== null && !valid ? t('errors.invalid_name') : undefined} />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="secondary" loading={save.isPending} disabled={!valid || draft === null}>{t('settings.displayNameSave')}</Button>
          <span aria-live="polite" className="text-sm text-muted">{saved ? t('settings.displayNameSaved') : ''}</span>
        </div>
        {save.isError && <p role="alert" className="text-sm text-danger">{t(errorMessageKey(save.error))}</p>}
      </form>
    </Card>
  )
}
