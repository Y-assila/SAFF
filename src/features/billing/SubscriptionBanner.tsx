import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getSupabase } from '../../lib/supabase'
import { toRpcError } from '../queue/errors'
import { formatDay, type Billing } from './date'

/** Reminds the owner before the subscription or free trial ends, and after (D-23, D-25). Owners only. */
export function SubscriptionBanner({ shopId }: { shopId: string }) {
  const { t, i18n } = useTranslation()
  const sub = useQuery({
    queryKey: ['subscription', shopId],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Billing & { plan: string }> => {
      const { data, error } = await getSupabase().rpc('get_subscription', { p_shop_id: shopId })
      if (error) throw toRpcError(error)
      return data as unknown as Billing & { plan: string }
    },
  })
  const s = sub.data
  if (!s || s.status === 'paid' || s.plan !== 'plus') return null
  const text = t(`barber.subscription.${s.on_trial ? 'trial' : 'paid'}.${s.status}`, {
    date: formatDay(s.paid_until, i18n.language),
    off: formatDay(s.whatsapp_off_on, i18n.language),
  })
  return (
    <div role="status" data-print-hide
      className={s.status === 'ending'
        ? 'mb-6 rounded-2xl border border-line bg-graphite/40 px-4 py-3 text-sm'
        : 'mb-6 rounded-2xl border border-danger/60 px-4 py-3 text-sm text-danger'}>
      {text}
    </div>
  )
}
