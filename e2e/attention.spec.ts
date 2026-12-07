import { execSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { createUser, grantPlatformAdmin, localStack, openShop, PASSWORD } from './fixtures'
import { freshTotp } from './totp'

/** "Needs attention" in the SAFF console, and no WhatsApp when the day closes (decision D-24). */

function psql(sql: string): string {
  return execSync(`psql "${localStack().dbUrl}" -v ON_ERROR_STOP=1 -Atqc "${sql}"`, { encoding: 'utf8' }).trim()
}

/** Adds n waiting tickets to an open shop day directly (local stack only), as a flood of fake joins would. */
function addTickets(sessionId: string, n: number) {
  if (!/^[0-9a-f-]{36}$/.test(sessionId) || !Number.isInteger(n)) throw new Error('bad input')
  psql(`with s as (update public.queue_sessions set last_ticket_number = last_ticket_number + ${n} where id = '${sessionId}'
                   returning id, shop_id, last_ticket_number - ${n} as base)
        insert into public.tickets (shop_id, queue_session_id, line_id, ticket_number, customer_name, customer_phone,
                                    whatsapp_consent, consent_at, consent_text_version)
        select s.shop_id, s.id, (select id from public.queue_lines where queue_session_id = s.id limit 1), s.base + i,
               'Fake', '+2126' || lpad((s.base + i)::text, 8, '0'), true, now(), 'e2e'
          from s, generate_series(1, ${n}) i`)
}

async function signInAdmin(page: Page) {
  const admin = await createUser('admin')
  grantPlatformAdmin(admin.id)
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(admin.email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim()
  await page.getByLabel('Code').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
}

test('a flood of tickets shows under "Needs attention"; closing the day sends no WhatsApp', async ({ page }) => {
  const { shop, ownerRpc, sessionId } = await openShop()
  addTickets(sessionId, 30)

  await signInAdmin(page)
  const attention = page.getByRole('list', { name: 'Needs attention' })
  const row = attention.getByRole('listitem').filter({ hasText: shop.name })
  await expect(row).toContainText('Tickets today: 30 (usual 0)')
  await expect(row).toContainText('WhatsApp today: 0 (usual 0)')
  await row.getByRole('link', { name: shop.name }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/shops/${shop.id}$`))

  // The owner closes the day: the 30 waiting tickets expire without a single message.
  const { data, error } = await ownerRpc.rpc('close_queue', { p_session_id: sessionId })
  if (error) throw error
  expect((data as { expired_count: number }).expired_count).toBe(30)
  expect(psql(`select count(*) from public.notifications n join public.tickets t on t.id = n.ticket_id
                where t.queue_session_id = '${sessionId}'`)).toBe('0')
})
