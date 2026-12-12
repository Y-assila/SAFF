/** A calendar date ("2027-01-05", shop-local) as a short local date, Latin digits in every language. */
export function formatDay(day: string | null | undefined, language: string): string {
  if (!day) return '—'
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat(`${language}-u-nu-latn`, { dateStyle: 'medium' }).format(new Date(y, m - 1, d))
}

/** paid · ending (5 days or less left) · grace (ended up to 7 days ago) · lapsed (WhatsApp off on Plus). D-23. */
export type BillingStatus = 'paid' | 'ending' | 'grace' | 'lapsed'

export interface Billing {
  paid_until: string
  status: BillingStatus
  days_left: number
  /** The first day without WhatsApp if nothing is paid: paid_until + 8. */
  whatsapp_off_on: string
  /** No payment recorded yet: the free trial, ending on paid_until (D-25). */
  on_trial: boolean
}
