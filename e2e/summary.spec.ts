import { expect, test, type Page } from '@playwright/test'
import { createShopWithStaff, createUser, grantPlatformAdmin, joinQueue, openShop, PASSWORD, resetRateLimits } from './fixtures'
import { freshTotp } from './totp'

/** Free trials in the SAFF console and the owner's monthly summary (decision D-25). */

test.beforeEach(async () => {
  await resetRateLimits()
})

async function signIn(page: Page, path: string, email: string) {
  await page.goto(path)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('SAFF console: shops on a free trial, with their owner and recent use', async ({ page }) => {
  const { shop, owner } = await createShopWithStaff()
  const admin = await createUser('admin')
  grantPlatformAdmin(admin.id)
  await signIn(page, '/admin/login', admin.email)
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim()
  await page.getByLabel('Code').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verify' }).click()

  const trials = page.getByRole('list', { name: 'Free trials' })
  await expect(trials).toBeVisible()
  const more = page.getByRole('button', { name: /^Show all/ }) // only the 10 ending soonest are shown at first
  if (await more.count()) await more.click()
  const row = trials.getByRole('listitem').filter({ hasText: shop.name })
  await expect(row).toContainText('Trial ends')
  await expect(row).toContainText('Last 7 days: open 0/7 · 0 served')
  await expect(row).toContainText(owner.email)

  await page.goto('/admin/shops')
  await expect(page.getByRole('listitem').filter({ hasText: shop.name })).toContainText('Free trial')
})

test('the owner sees the month in numbers; a barber has no Summary', async ({ page, browser }) => {
  const { shop, owner, barber, barberRpc, sessionId } = await openShop()
  await joinQueue(shop.slug, 'Amine', '+212600009501')
  await joinQueue(shop.slug, 'Hamza', '+212600009502')
  const called = await barberRpc.rpc('call_next_customer', { p_session_id: sessionId })
  if (called.error) throw called.error
  const ticketId = (called.data as { ticket_id: string }).ticket_id
  for (const [fn, args] of [
    ['start_service', { p_session_id: sessionId, p_ticket_id: ticketId, p_skip_arrival: true }],
    ['complete_service', { p_session_id: sessionId, p_ticket_id: ticketId }],
  ] as const) {
    const { error } = await barberRpc.rpc(fn, args)
    if (error) throw error
  }

  await signIn(page, '/barber/login', owner.email)
  await expect(page).not.toHaveURL(/\/barber\/login/)
  await page.goto(`/barber/${shop.id}`)
  await page.getByRole('link', { name: 'Summary' }).click()
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible()
  const stats = page.getByRole('list', { name: 'Summary' })
  await expect(stats.getByRole('listitem').filter({ hasText: 'Customers served' })).toContainText('1')
  await expect(stats.getByRole('listitem').filter({ hasText: 'Days open' })).toContainText('1')
  await expect(stats.getByRole('listitem').filter({ hasText: 'Customers served' })).toContainText('Month before: 0')
  await expect(page.getByRole('list', { name: 'By barber' })).toContainText('Karim')
  await expect(page.getByRole('list', { name: 'By barber' })).toContainText('1 served')
  await expect(page.getByText('Amine')).toHaveCount(0) // no customer names

  // Last month: the queue was not opened.
  await page.getByLabel('Month').selectOption({ index: 1 })
  await expect(page.getByText('The queue was not opened this month.')).toBeVisible()

  // The barber, in his own browser.
  const barberPage = await (await browser.newContext()).newPage()
  await signIn(barberPage, '/barber/login', barber.email)
  await expect(barberPage).not.toHaveURL(/\/barber\/login/)
  await barberPage.goto(`/barber/${shop.id}`)
  await expect(barberPage.getByRole('button', { name: 'Call next' })).toBeVisible()
  await expect(barberPage.getByRole('link', { name: 'Summary' })).toHaveCount(0)
  await barberPage.goto(`/barber/${shop.id}/summary`)
  await expect(barberPage.getByText('You do not have access to this shop.')).toBeVisible()
  await expect(barberPage.getByRole('list', { name: 'Summary' })).toHaveCount(0)
})
