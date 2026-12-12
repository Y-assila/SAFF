// The "your turn" web push (decision D-26), in the customer's language. Runtime-neutral (no Deno APIs).
// Same facts as the WhatsApp template queue_turn_approaching: shop, ticket, grace minutes, ticket link.
import { formatTicketNumber } from './whatsappMessages.ts'

export interface ClaimedPush {
  id: string
  ticket_id: string
  ticket_number: number
  ticket_code?: string | null
  token_version: number
  shop_name: string
  grace_period_minutes: number
  locale: string
  endpoint: string
  p256dh: string
  auth: string
}

const BODY: Record<string, (ticket: string, minutes: number) => string> = {
  fr: (t, m) => `C’est bientôt votre tour (ticket ${t}). Venez au salon dans les ${m} minutes.`,
  ar: (t, m) => `اقترب دورك (التذكرة ${t}). يرجى الحضور إلى الصالون خلال ${m} دقيقة.`,
  en: (t, m) => `It’s almost your turn (ticket ${t}). Please come to the shop within ${m} minutes.`,
}

/** What the service worker shows. The payload is end-to-end encrypted to the customer's browser. */
export function buildPushPayload(n: ClaimedPush, ticketLink: string) {
  const ticket = n.ticket_code ?? formatTicketNumber(n.ticket_number)
  const body = (BODY[n.locale] ?? BODY.fr)(ticket, n.grace_period_minutes)
  return { title: n.shop_name, body, url: ticketLink, tag: `saff-${n.ticket_id}`, lang: n.locale in BODY ? n.locale : 'fr' }
}
