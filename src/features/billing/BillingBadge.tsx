import { useTranslation } from 'react-i18next'
import { Badge } from '../../components/ui'
import type { BillingStatus } from './date'

const TONE: Record<BillingStatus, 'neutral' | 'outline' | 'danger'> = {
  paid: 'neutral', ending: 'outline', grace: 'danger', lapsed: 'danger',
}

/** A shop's payment status for the SAFF console (decision D-23). */
export function BillingBadge({ status }: { status: BillingStatus }) {
  const { t } = useTranslation()
  return <Badge tone={TONE[status]} dot>{t(`admin.billing.status.${status}`)}</Badge>
}
