import { describe, expect, it } from 'vitest'
import { buildPushPayload, type ClaimedPush } from './pushMessages'

const base: ClaimedPush = {
  id: 'n1', ticket_id: 't1', ticket_number: 14, ticket_code: 'S-014', token_version: 1, shop_name: 'Salon Amine',
  grace_period_minutes: 10, locale: 'fr', endpoint: 'https://fcm.googleapis.com/x', p256dh: 'k', auth: 'a',
}

describe('the "your turn" push (D-26)', () => {
  it('says the shop, the ticket and the minutes, in the customer’s language', () => {
    const p = buildPushPayload(base, 'https://saff.ma/t#v1.x')
    expect(p).toMatchObject({ title: 'Salon Amine', url: 'https://saff.ma/t#v1.x', tag: 'saff-t1', lang: 'fr' })
    expect(p.body).toBe('C’est bientôt votre tour (ticket S-014). Venez au salon dans les 10 minutes.')
    expect(buildPushPayload({ ...base, locale: 'ar' }, '').body).toContain('S-014')
    expect(buildPushPayload({ ...base, locale: 'en', ticket_code: null }, '').body).toContain('ticket 014')
  })

  it('falls back to French for an unknown language', () => {
    expect(buildPushPayload({ ...base, locale: 'xx' }, '').lang).toBe('fr')
  })
})
