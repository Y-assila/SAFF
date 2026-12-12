import { execSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { createShopWithStaff, createUser, grantPlatformAdmin, localStack, PASSWORD } from './fixtures'
import { freshTotp } from './totp'

/** Billing by hand (decision D-23): paid-until date, recorded payments, reminders, WhatsApp off when unpaid. */

/** Moves a test shop's "paid until" date relative to its today (local stack only). */
function setPaidUntil(shopId: string, daysFromToday: number) {
  if (!/^[0-9a-f-]{36}$/.test(shopId) || !Number.isInteger(daysFromToday)) throw new Error('bad input')
  execSync(`psql "${localStack().dbUrl}" -v ON_ERROR_STOP=1 -qc "update public.shop_plans set paid_until = app.shop_today('${shopId}') + (${daysFromToday}) where shop_id = '${shopId}'"`, { stdio: 'ignore' })
}

/** Records a payment row directly (local stack only), as the console does. */
function recordPayment(shopId: string) {
  if (!/^[0-9a-f-]{36}$/.test(shopId)) throw new Error('bad input')
  execSync(`psql "${localStack().dbUrl}" -v ON_ERROR_STOP=1 -qc "insert into public.payments (shop_id, months, amount_mad, method, paid_until_before, paid_until_after) select shop_id, 1, 149, 'cash', paid_until, paid_until from public.shop_plans where shop_id = '${shopId}'"`, { stdio: 'ignore' })
}

async function signIn(page: Page, path: string, email: string) {
  await page.goto(path)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('SAFF console: an unpaid shop, a cash payment, and the payment history', async ({ page }) => {
  const { shop } = await createShopWithStaff()
  setPaidUntil(shop.id, -10)
  const admin = await createUser('admin')
  grantPlatformAdmin(admin.id)
  await signIn(page, '/admin/login', admin.email)
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim()
  await page.getByLabel('Code').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()

  await page.goto('/admin/shops')
  await expect(page.getByRole('listitem').filter({ hasText: shop.name })).toContainText('Trial ended') // no payment yet (D-25)

  await page.goto(`/admin/shops/${shop.id}`)
  const card = page.getByRole('region', { name: 'Subscription' })
  await expect(card).toContainText('Trial ended')
  await expect(card).toContainText('WhatsApp is off until a payment is recorded')
  await expect(page.getByRole('region', { name: 'Plan and WhatsApp' })).toContainText('0 / 0 messages') // unpaid Plus

  await card.getByLabel('Amount (MAD)').fill('abc')
  await expect(card.getByRole('button', { name: 'Record payment' })).toBeDisabled()
  await card.getByLabel('Amount (MAD)').fill('149')
  await card.getByLabel('Method').selectOption('cash')
  await card.getByRole('button', { name: 'Record payment' }).click()
  await expect(card).toContainText('Payment recorded. Paid until')
  await expect(card).toContainText('Paid')
  await expect(card).not.toContainText('Trial')
  await expect(card.getByRole('list', { name: 'Payments' }).getByRole('listitem')).toHaveCount(1)
  await expect(card.getByRole('list', { name: 'Payments' })).toContainText('149 MAD · Cash · months: 1')
  await expect(page.getByRole('region', { name: 'Plan and WhatsApp' })).toContainText('0 / 300 messages') // WhatsApp back

  await page.goto('/admin')
  await expect(page.getByRole('listitem').filter({ hasText: shop.name }).filter({ hasText: 'Payment recorded' })).toBeVisible()
})

test('the owner is reminded before the trial ends and told when WhatsApp stops; barbers see nothing', async ({ page, browser }) => {
  const { shop, owner, barber } = await createShopWithStaff()
  setPaidUntil(shop.id, 3)
  await signIn(page, '/barber/login', owner.email)
  await expect(page).not.toHaveURL(/\/barber\/login/)
  await page.goto(`/barber/${shop.id}`)
  await expect(page.getByRole('status').filter({ hasText: 'Your free trial ends on' })).toBeVisible()

  setPaidUntil(shop.id, -3)
  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: 'WhatsApp messages stop on' })).toBeVisible()

  setPaidUntil(shop.id, -10)
  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: 'Your free trial has ended' })).toBeVisible()
  await page.goto(`/barber/${shop.id}/settings`)
  await expect(page.getByRole('region', { name: 'WhatsApp this month' })).toContainText('so WhatsApp messages are off')

  const barberPage = await (await browser.newContext()).newPage()
  await signIn(barberPage, '/barber/login', barber.email)
  await expect(barberPage).not.toHaveURL(/\/barber\/login/)
  await barberPage.goto(`/barber/${shop.id}`)
  await expect(barberPage.getByRole('button', { name: 'Open my queue' })).toBeVisible()
  await expect(barberPage.getByText('Your free trial has ended')).toHaveCount(0)

  // After a first payment, the same reminder speaks of the subscription.
  recordPayment(shop.id)
  setPaidUntil(shop.id, -3)
  await page.goto(`/barber/${shop.id}`)
  await expect(page.getByRole('status').filter({ hasText: 'Your subscription ended on' })).toBeVisible()

  setPaidUntil(shop.id, 60)
  await page.goto(`/barber/${shop.id}`)
  await expect(page.getByRole('button', { name: 'Open my queue' })).toBeVisible()
  await expect(page.getByText(/Your subscription|Your free trial/)).toHaveCount(0)
})
