import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { EmptyState, LoadingState } from '../../components/ui'
import { ShopQrPoster } from '../../features/shops/ShopQrPoster'
import { useMembership } from '../../features/shops/useMemberships'
import { getSupabase } from '../../lib/supabase'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/** /barber/:shopId/qr — the shop's permanent QR poster (decisions D-02, D-04). */
export function ShopQrPage() {
  const { t } = useTranslation()
  useDocumentTitle(t('qr.title'))
  const { shopId = '' } = useParams()
  const { membership, isPending } = useMembership(shopId)
  // Optional Wi-Fi from the shop settings (members can read them; RLS). A failure just hides the Wi-Fi block.
  const wifi = useQuery({
    queryKey: ['settings', shopId, 'wifi'],
    enabled: Boolean(membership),
    queryFn: async () => {
      const { data, error } = await getSupabase().from('shop_settings')
        .select('wifi_name, wifi_password').eq('shop_id', shopId).single()
      if (error) throw error
      return data
    },
  })
  if (isPending || (membership && wifi.isPending)) return <LoadingState />
  if (!membership) return <EmptyState title={t('errors.not_authorized')} />
  return <ShopQrPoster shop={{ ...membership.shop, ...wifi.data }} />
}
