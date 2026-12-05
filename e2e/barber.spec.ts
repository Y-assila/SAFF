import { expect, test, type Page } from '@playwright/test'
import { createShopWithStaff, joinQueue, PASSWORD } from './fixtures'

async function submitSignIn(page: Page, email: string, password: string) {
  await page.goto('/barber/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** Signs in and waits until the app has left the sign-in page (session stored). */
async function signIn(page: Page, email: string) {
  await submitSignIn(page, email, PASSWORD)
  await expect(page).not.toHaveURL(/\/barber\/login/)
}

async function openQueue(page: Page) {
  await page.getByRole('button', { name: 'Open my queue' }).click()
  await expect(page.getByRole('heading', { name: 'My queue' })).toBeVisible()
}

test('wrong credentials show one generic error', async ({ page }) => {
  const { owner } = await createShopWithStaff()
  await submitSignIn(page, owner.email, 'not-the-password')
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password.')
})

test('unauthenticated visitors are sent to sign in', async ({ page }) => {
  await page.goto('/barber')
  await expect(page).toHaveURL(/\/barber\/login$/)
})

test('a full service cycle, with live updates and no reloads', async ({ page }) => {
  const { shop, barber } = await createShopWithStaff()
  await signIn(page, barber.email)

  // One shop → straight to its dashboard; no queue yet.
  await expect(page.getByRole('heading', { name: 'The queue is closed' })).toBeVisible()
  await openQueue(page)

  // Customers join from outside the app; the Realtime ping refreshes the list (well before the 20 s poll).
  await joinQueue(shop.slug, 'Amine', '+212600000101')
  await joinQueue(shop.slug, 'Badr', '+212600000102')
  const waiting = page.getByRole('region', { name: 'Waiting' })
  await expect(waiting.getByRole('listitem')).toHaveCount(2, { timeout: 5_000 })
  await expect(waiting).toContainText('Amine')
  await expect(page.locator('body')).not.toContainText('+212600000101') // phones never on screen

  // CALL NEXT → called slot; then arrived → start → complete.
  await page.getByRole('button', { name: /Call next/ }).click()
  const called = page.getByRole('region', { name: 'Called' })
  await expect(called).toContainText('K-001')
  await expect(page.getByRole('button', { name: /Call next/ })).toBeHidden() // one called customer at a time
  await called.getByRole('button', { name: 'Mark arrived' }).click()
  await called.getByRole('button', { name: 'Start service' }).click()
  const inService = page.getByRole('region', { name: 'In service' })
  await expect(inService).toContainText('Amine')

  // Next customer called while the first is in service.
  await page.getByRole('button', { name: /Call next/ }).click()
  await expect(called).toContainText('K-002')
  await inService.getByRole('button', { name: 'Complete service' }).click()
  await expect(inService).toHaveCount(0) // the chair is free: no empty box
  await expect(page.getByText('The chair is free')).toBeVisible()

  // Phone reveal is explicit and audited.
  await called.getByRole('button', { name: 'More actions for ticket K-002' }).click()
  await page.getByRole('button', { name: 'Show phone' }).click()
  await page.getByRole('button', { name: 'Show number' }).click()
  await expect(page.getByRole('link', { name: '+212600000102' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()

  // A barber closes only his own queue (with confirmation); closing the shop is the owner's job (D-19).
  await expect(page.getByRole('button', { name: 'Close the shop' })).toHaveCount(0)
  await called.getByRole('button', { name: 'Mark arrived' }).click()
  await called.getByRole('button', { name: 'Start service' }).click()
  await page.getByRole('region', { name: 'In service' }).getByRole('button', { name: 'Complete service' }).click()
  await expect(page.getByText('The chair is free')).toBeVisible()
  await page.getByRole('button', { name: 'Close my queue' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close my queue' }).click()
  await expect(page.getByRole('heading', { name: 'Your queue is closed' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open my queue' })).toBeVisible()
})

test('database refusals are shown as translated messages', async ({ page }) => {
  const { shop, barber } = await createShopWithStaff()
  await signIn(page, barber.email)
  await openQueue(page)
  await joinQueue(shop.slug, 'Chama', '+212600000201')
  await page.getByRole('button', { name: /Call next/ }).click()
  const called = page.getByRole('region', { name: 'Called' })
  await expect(called).toContainText('K-001')
  // Skipping before the grace period with a non-override reason is refused by the database.
  await called.getByRole('button', { name: 'Skip' }).click()
  await page.getByLabel('Unreachable').check()
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByRole('alert')).toContainText('The grace period is not over yet')
  await expect(called).toContainText('K-001') // nothing changed
})

test('settings: owners edit, barbers read only', async ({ page }) => {
  const { shop, owner, barber } = await createShopWithStaff()

  await signIn(page, barber.email)
  await page.goto(`/barber/${shop.id}/settings`)
  await expect(page.getByText('Only the shop owner can change these settings.')).toBeVisible()
  await expect(page.getByLabel('Grace period (minutes)')).toBeDisabled()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/barber\/login$/)

  await signIn(page, owner.email)
  await page.goto(`/barber/${shop.id}/settings`)
  const grace = page.getByLabel('Grace period (minutes)')
  await grace.fill('99')
  await expect(page.getByText('Enter a whole number between 1 and 60.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  await grace.fill('15')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByRole('status')).toHaveText('Settings saved.')
  await page.reload()
  await expect(page.getByLabel('Grace period (minutes)')).toHaveValue('15')
})

test('the dashboard works in Arabic (RTL)', async ({ page }) => {
  const { shop, barber } = await createShopWithStaff()
  await signIn(page, barber.email)
  await openQueue(page)
  await joinQueue(shop.slug, 'Amine', '+212600000301')
  await page.getByLabel('Language').selectOption('ar')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { name: 'طابوري' })).toBeVisible()
  await expect(page.getByRole('button', { name: /نادِ التالي/ })).toBeVisible({ timeout: 25_000 })
})

test('the shop QR poster encodes /s/<slug> and cannot be printed before the domain is set (D-04)', async ({ page }) => {
  const { shop, owner } = await createShopWithStaff()
  await signIn(page, owner.email)
  await page.goto(`/barber/${shop.id}/qr`)
  await expect(page.getByRole('alert')).toContainText('Not ready for printing')
  await expect(page.getByRole('button', { name: 'Print poster' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Download QR (SVG)' })).toBeDisabled()
  await expect(page.getByRole('img', { name: new RegExp(`/s/${shop.slug}$`) })).toBeVisible()
  await expect(page.getByText('NOT FOR PRINTING')).toBeVisible()
  // Brand v2 poster: Darija headline, French by default, with the format and language chosen by the owner.
  await expect(page.getByText('ما تبقاش واقف.')).toBeVisible()
  await expect(page.getByText('Ne restez pas debout.')).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByText('Don’t just stand there.')).toBeVisible()
  await page.getByRole('button', { name: 'Window sticker 20 × 20 cm' }).click()
  await expect(page.locator('[data-print-root]')).toHaveAttribute('data-format', 'sticker')
  await expect(page.getByRole('img', { name: new RegExp(`/s/${shop.slug}$`) })).toBeVisible()
})

test('stay signed in: remembered by default, forgotten in a new tab when unticked', async ({ page, context }) => {
  const { owner } = await createShopWithStaff()
  await signIn(page, owner.email) // box ticked by default
  const second = await context.newPage()
  await second.goto('/barber')
  await expect(second).not.toHaveURL(/\/barber\/login/) // the session survives a new tab / browser restart
  await second.close()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/barber\/login$/) // sign out finished before signing in again

  await page.getByLabel('Email').fill(owner.email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('checkbox', { name: 'Stay signed in on this device' }).uncheck()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/\/barber\/login/)
  const third = await context.newPage()
  await third.goto('/barber')
  await expect(third).toHaveURL(/\/barber\/login/) // kept only in this tab's session
  await expect(third.getByRole('checkbox', { name: 'Stay signed in on this device' })).not.toBeChecked() // choice remembered
})

test('optional shop Wi-Fi: owners set it and it appears on the QR poster', async ({ page }) => {
  const { shop, owner } = await createShopWithStaff()
  await signIn(page, owner.email)
  await page.goto(`/barber/${shop.id}/qr`)
  await expect(page.getByTestId('poster-wifi')).toHaveCount(0) // off by default

  await page.goto(`/barber/${shop.id}/settings`)
  await page.getByLabel('Wi-Fi password').fill('short')
  await expect(page.getByText('Between 8 and 63 characters.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  await page.getByLabel('Wi-Fi name').fill('Salon Atlas')
  await page.getByLabel('Wi-Fi password').fill('atlas-2026')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByRole('status')).toHaveText('Settings saved.')

  await page.goto(`/barber/${shop.id}/qr`)
  const wifi = page.getByTestId('poster-wifi')
  await expect(wifi).toContainText('Salon Atlas')
  await expect(wifi).toContainText('atlas-2026')
  await expect(wifi.getByRole('img', { name: 'Wi-Fi' })).toBeVisible()

  // Even with the longest Wi-Fi name (32) and password (63), the A4 page still holds everything (no cut steps).
  await page.goto(`/barber/${shop.id}/settings`)
  await page.getByLabel('Wi-Fi name').fill('W'.repeat(32))
  await page.getByLabel('Wi-Fi password').fill('M'.repeat(63))
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByRole('status')).toHaveText('Settings saved.')
  await page.goto(`/barber/${shop.id}/qr`)
  await expect(page.getByTestId('poster-wifi')).toContainText('W'.repeat(10))
  for (const language of ['العربية', 'Français', 'English']) {
    await page.getByRole('button', { name: language, exact: true }).click()
    const overflow = await page.locator('[data-print-root] section').evaluate((el) => el.scrollHeight - el.clientHeight)
    expect(overflow).toBeLessThanOrEqual(0)
  }
  // The window sticker is read from the street: no Wi-Fi on it.
  await page.getByRole('button', { name: 'Window sticker 20 × 20 cm' }).click()
  await expect(page.getByTestId('poster-wifi')).toHaveCount(0)
})
