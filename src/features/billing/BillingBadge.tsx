import { useTranslation } from 'react-i18next'
import { Badge } from '../../components/ui'
import type { BillingStatus } from './date'

const TONE: Record<BillingStatus, 'neutral' | 'outline' | 'danger'> = {
  paid: 'neutral', ending: 'outline', grace: 'danger', lapsed: 'danger',
}

/** A shop's payment status for the SAFF console (decisions D-23, D-25: a shop with no payment is on trial). */
export function BillingBadge({ status, onTrial = false }: { status: BillingStatus; onTrial?: boolean }) {
  const { t } = useTranslation()
  const ended = status === 'grace' || status === 'lapsed'
  const label = onTrial ? (ended ? 'trialEnded' : 'trial') : status
  return <Badge tone={TONE[status]} dot>{t(`admin.billing.status.${label}`)}</Badge>
}
