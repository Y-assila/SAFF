import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { createShopWithStaff, createUser, grantPlatformAdmin, joinQueue, localStack, openShop, PASSWORD, resetRateLimits } from './fixtures'
import { freshTotp } from './totp'

/** Plans and the monthly WhatsApp limit (decision D-22). */

test.beforeEach(async () => {
  await resetRateLimits()
})

async function signIn(page: Page, path: string, email: string) {
  await page.goto(path)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** A SAFF admin API client that passed two-factor (aal2), as the console uses it. */
async function adminRpcClient() {
  const admin = await createUser('admin')
  grantPlatformAdmin(admin.id)
  const { url, anonKey } = localStack()
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  await client.auth.signInWithPassword({ email: admin.email, password: PASSWORD })
  const { data: factor, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'e2e' })
  if (error) throw error
  const verify = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: await freshTotp(factor.totp.secret) })
  if (verify.error) throw verify.error
  return client
}

test('SAFF console: a shop\'s plan, paid barbers, a pack of messages, and the pricing', async ({ page }) => {
  const { shop } = await createShopWithStaff()
  const admin = await createUser('admin')
  grantPlatformAdmin(admin.id)
  await signIn(page, '/admin/login', admin.email)
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim()
  await page.getByLabel('Code').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verify' }).click()

  // The pricing applies to every shop; saving it unchanged keeps other tests unaffected.
  await expect(page.getByRole('heading', { name: 'WhatsApp pricing' })).toBeVisible()
  await expect(page.getByLabel('Price per message (MAD)')).toHaveValue('0.23')
  await expect(page.getByLabel('Messages per paid barber (Plus)')).toHaveValue('300')
  await page.getByLabel('Price per message (MAD)').fill('-1')
  await expect(page.getByRole('button', { name: 'Save pricing' })).toBeDisabled()
  await page.getByLabel('Price per message (MAD)').fill('0.23')
  await page.getByRole('button', { name: 'Save pricing' }).click()
  await expect(page.getByText('Pricing saved.')).toBeVisible()

  // A new shop is on Plus with one paid barber and a 30-day trial.
  await page.goto(`/admin/shops/${shop.id}`)
  const card = page.getByRole('region', { name: 'Plan and WhatsApp' })
  await expect(card).toContainText('0 / 300 messages')
  await expect(card).toContainText('Cost: 0.00 MAD')
  await expect(page.getByRole('region', { name: 'Subscription' })).toContainText('Free trial until') // D-25

  await card.getByLabel('Paid barbers').fill('2')
  await card.getByRole('button', { name: 'Save plan' }).click()
  await expect(card).toContainText('Plan saved.')
  await expect(card).toContainText('0 / 600 messages')

  await card.getByRole('button', { name: 'Add 100 messages' }).click()
  await expect(card).toContainText('100 messages added for this month.')
  await expect(card).toContainText('0 / 700 messages')

  await card.getByLabel('Plan', { exact: true }).selectOption('basic')
  await card.getByRole('button', { name: 'Save plan' }).click()
  await expect(card).toContainText('0 / 100 messages') // Basic includes none; the pack stays for this month

  await page.goto('/admin/shops')
  await expect(page.getByRole('listitem').filter({ hasText: shop.name })).toContainText('Basic · WhatsApp 0 / 100')

  await page.goto('/admin')
  const audit = page.getByRole('listitem').filter({ hasText: shop.name })
  await expect(audit.filter({ hasText: 'Plan changed' }).first()).toBeVisible()
  await expect(audit.filter({ hasText: 'WhatsApp messages added' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'WhatsApp pricing changed' }).first()).toBeVisible()
})

test('the owner sees this month\'s WhatsApp messages; a barber does not; Basic explains there are none', async ({ page, browser }) => {
  const { shop, owner, barber, barberRpc, sessionId } = await openShop()
  await joinQueue(shop.slug, 'Amine', '+212600009301')
  const { error } = await barberRpc.rpc('call_next_customer', { p_session_id: sessionId })
  if (error) throw error

  await signIn(page, '/barber/login', owner.email)
  await expect(page).not.toHaveURL(/\/barber\/login/)
  await page.goto(`/barber/${shop.id}/settings`)
  const usage = page.getByRole('region', { name: 'WhatsApp this month' })
  await expect(usage).toContainText('1 / 300 messages')
  await expect(usage).toContainText('Plan: Plus · paid barbers: 1')
  await expect(usage.getByRole('meter')).toHaveAttribute('aria-valuenow', '1')
  await expect(usage).not.toContainText('MAD') // owners never see SAFF's costs

  const admin = await adminRpcClient()
  const { error: planError } = await admin.rpc('admin_set_shop_plan', { p_shop_id: shop.id, p_plan: 'basic', p_barbers: 1 })
  if (planError) throw planError
  await page.reload()
  await expect(usage).toContainText('doesn’t include WhatsApp messages')
  await expect(usage.getByRole('meter')).toHaveCount(0)

  // The barber, in his own browser.
  const barberPage = await (await browser.newContext()).newPage()
  await signIn(barberPage, '/barber/login', barber.email)
  await expect(barberPage).not.toHaveURL(/\/barber\/login/)
  await barberPage.goto(`/barber/${shop.id}/settings`)
  await expect(barberPage.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(barberPage.getByRole('region', { name: 'WhatsApp this month' })).toHaveCount(0)
})
