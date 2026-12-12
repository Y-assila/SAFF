import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { adminClient, localStack, openShop, resetRateLimits } from './fixtures'
import { deliveredPushes, fakeBrowser } from './push'
import { functionsEnv, sentMessages, waitFor } from './whatsapp'

/** Free web push for "your turn" (decision D-26), end to end through the real Edge Functions. */

const ORIGIN = 'http://127.0.0.1:5174'
const { url, anonKey } = localStack()
const fn = (name: string) => `${url}/functions/v1/${name}`

function uniquePhone() {
  const local = `0662${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`
  return { e164: `+212${local.slice(1)}`, wa: `212${local.slice(1)}` }
}

async function join(slug: string, phone: string, locale = 'fr') {
  const res = await fetch(fn('join-queue'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Origin: ORIGIN },
    body: JSON.stringify({ shop_slug: slug, name: 'Client', phone, locale, consent: true,
      consent_text_version: 'draft-2026-11', client_request_id: randomUUID(), turnstile_token: 'XXXX.DUMMY.TOKEN.XXXX' }),
  })
  expect(res.status).toBe(201)
  return (await res.json()) as { ticket_number: number; token: string }
}

function action(token: string, body: object) {
  return fetch(fn('ticket-action'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${token}`, Origin: ORIGIN },
    body: JSON.stringify(body),
  })
}

async function channels(shopId: string) {
  const { data } = await adminClient().from('notifications').select('channel, status, error_code')
    .eq('shop_id', shopId).order('created_at')
  return (data ?? []).map((n) => `${n.channel}:${n.status}${n.error_code ? `:${n.error_code}` : ''}`).join(' ')
}

test.beforeEach(async () => {
  await resetRateLimits()
})

test('a customer with notifications on gets a free push instead of the WhatsApp message', async () => {
  const { shop, barberRpc, sessionId } = await openShop()
  const phone = uniquePhone()
  const { token } = await join(shop.slug, phone.e164)
  const browser = await fakeBrowser('ok')
  const on = await action(token, { action: 'push_on', subscription: browser.subscription })
  expect(on.status).toBe(200)
  expect(await on.json()).toEqual({ result: 'push_on' })

  const { error } = await barberRpc.rpc('call_next_customer', { p_session_id: sessionId })
  if (error) throw error

  const push = await waitFor(async () => (await deliveredPushes()).find((p) => p.id === browser.id))
  expect(push.encoding).toBe('aes128gcm')
  expect(push.urgency).toBe('high')
  expect(push.authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${functionsEnv('VAPID_PUBLIC_KEY')}$`))
  const shown = await browser.read(push)
  expect(shown.title).toBe(shop.name)
  expect(shown.body).toMatch(/^C’est bientôt votre tour \(ticket [A-Z]-001\)\. Venez au salon dans les \d+ minutes\.$/)
  expect(shown.url).toMatch(/\/t#v1\./)

  await expect.poll(() => channels(shop.id)).toBe('push:sent')
  expect((await sentMessages()).some((m) => m.to === phone.wa)).toBe(false)
})

test('when the push cannot be delivered, the WhatsApp message goes out at once', async () => {
  const { shop, barberRpc, sessionId } = await openShop()
  const phone = uniquePhone()
  const { token } = await join(shop.slug, phone.e164)
  const browser = await fakeBrowser('gone') // the customer uninstalled the browser, or cleared its data
  expect((await action(token, { action: 'push_on', subscription: browser.subscription })).status).toBe(200)

  const { error } = await barberRpc.rpc('call_next_customer', { p_session_id: sessionId })
  if (error) throw error

  const message = await waitFor(async () => (await sentMessages()).find((m) => m.to === phone.wa))
  expect(message.template).toBe('queue_turn_approaching')
  await expect.poll(() => channels(shop.id)).toBe('push:failed:push_gone whatsapp:sent')
})

test('only real push services are accepted, and only for a valid ticket', async () => {
  const { shop } = await openShop()
  const { token } = await join(shop.slug, uniquePhone().e164)
  const { subscription } = await fakeBrowser('ok')
  const refused = async (sub: object) => (await action(token, { action: 'push_on', subscription: sub })).status

  expect(await refused({ ...subscription, endpoint: 'http://supabase_db_saff:5432/' })).toBe(400) // server-side request forgery
  expect(await refused({ ...subscription, endpoint: 'https://evil.example/push' })).toBe(400)
  expect(await refused({ ...subscription, keys: { ...subscription.keys, p256dh: 'short' } })).toBe(400)
  expect(await refused({ endpoint: subscription.endpoint })).toBe(400)

  const forged = await fetch(fn('ticket-action'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: 'Bearer v1.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    body: JSON.stringify({ action: 'push_on', subscription }),
  })
  expect(forged.status).toBe(404)

  expect(await (await action(token, { action: 'push_off' })).json()).toEqual({ result: 'push_off' })
})

test('the ticket page turns alerts on, and the service worker is served and registers', async ({ page }) => {
  // Headless Chromium always denies notifications, so the browser half of the push (permission and
  // PushManager.subscribe) is covered by the unit tests; the server half by the tests above.
  const { shop } = await openShop()
  const { token } = await join(shop.slug, uniquePhone().e164, 'en') // the page opens in the customer's language (D-06)
  await page.goto(`/t#${token}`)
  await page.getByRole('button', { name: 'Alert me when it’s my turn' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Alerts on' })).toBeVisible()
  const sw = await page.evaluate(async () => ({
    type: (await fetch('/sw.js')).headers.get('content-type'),
    registered: await navigator.serviceWorker.register('/sw.js').then(() => true, () => false),
  }))
  expect(sw).toEqual({ type: expect.stringContaining('javascript'), registered: true })
})
