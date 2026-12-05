import { expect, test, type Browser, type Page } from '@playwright/test'
import { adminClient, createShopWithStaff, joinQueue, PASSWORD, resetRateLimits } from './fixtures'
import { stubTurnstileWidget } from './turnstile'

/** Per-barber queues (decision D-19): one shop, one QR code, one line per barber who opened his queue. */

test.beforeEach(async () => {
  await resetRateLimits()
})

async function staffPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/barber/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/\/barber\/login/)
  return page
}

async function openMyQueue(page: Page) {
  await page.getByRole('button', { name: 'Open my queue' }).click()
  await expect(page.getByRole('heading', { name: 'My queue' })).toBeVisible()
}

async function lineIds(shopId: string) {
  const { data, error } = await adminClient().from('queue_lines').select('id, display_name, status').eq('shop_id', shopId)
  if (error) throw error
  return Object.fromEntries(data.map((l) => [l.display_name, l.id])) as Record<string, string>
}

test('two barbers: the customer chooses one, each barber sees only his customers, the owner closes the shop', async ({ browser }) => {
  const { shop, owner, barber } = await createShopWithStaff() // owner "Youssef", barber "Karim"
  const youssef = await staffPage(browser, owner.email)
  const karim = await staffPage(browser, barber.email)
  await openMyQueue(karim)
  await openMyQueue(youssef)

  // The owner sees every barber's line.
  const team = youssef.getByRole('region', { name: 'All barbers' })
  await expect(team.getByRole('listitem')).toHaveCount(2)
  await expect(team).toContainText('Karim')
  // A plain barber has no team view and no "close the shop".
  await expect(karim.getByRole('region', { name: 'All barbers' })).toHaveCount(0)
  await expect(karim.getByRole('button', { name: 'Close the shop' })).toHaveCount(0)

  // The customer scans the one shop QR code and must choose a barber.
  const customer = await (await browser.newContext()).newPage()
  await stubTurnstileWidget(customer)
  await customer.goto(`/s/${shop.slug}`)
  const picker = customer.getByRole('group', { name: 'Choose your barber' })
  await expect(picker.getByRole('radio')).toHaveCount(2)
  await customer.getByLabel('Your name').fill('Amine')
  await customer.getByLabel(/Mobile number/).fill('0612347001')
  await customer.getByRole('checkbox').check()
  await customer.getByRole('button', { name: 'Join the queue' }).click()
  await expect(customer.getByText('Choose your barber.')).toBeVisible() // no silent default
  await picker.getByRole('radio', { name: /Karim/ }).check()
  await customer.getByRole('button', { name: 'Join the queue' }).click()
  await expect(customer).toHaveURL(/\/t$/)
  await expect(customer.getByText('With Karim')).toBeVisible()
  await expect(customer.getByText('K-001')).toBeVisible() // Karim's own count, not the shop's (D-20)
  await expect(customer.getByText('You are next')).toBeVisible()

  // Another customer picks Youssef: numbers stay shop-wide, places are per barber.
  const lines = await lineIds(shop.id)
  await joinQueue(shop.slug, 'Badr', '+212600007002', lines.Youssef)
  await joinQueue(shop.slug, 'Chama', '+212600007003', lines.Karim)

  const karimWaiting = karim.getByRole('region', { name: 'Waiting' })
  await expect(karimWaiting.getByRole('listitem')).toHaveCount(2, { timeout: 5_000 })
  await expect(karimWaiting).toContainText('Amine')
  await expect(karimWaiting).not.toContainText('Badr')
  const youssefWaiting = youssef.getByRole('region', { name: 'Waiting' })
  await expect(youssefWaiting.getByRole('listitem')).toHaveCount(1, { timeout: 5_000 })
  await expect(youssefWaiting).toContainText('Badr')

  // Both barbers call at the same time: each gets the first of his own line.
  await Promise.all([
    karim.getByRole('button', { name: /Call next/ }).click(),
    youssef.getByRole('button', { name: /Call next/ }).click(),
  ])
  await expect(karim.getByRole('region', { name: 'Called' })).toContainText('K-001')
  await expect(youssef.getByRole('region', { name: 'Called' })).toContainText('Y-001') // Badr is Youssef's first customer, though the shop's second
  await expect(customer.getByRole('heading', { name: 'It’s your turn' })).toBeVisible({ timeout: 5_000 })

  // The owner's overview follows live.
  const karimCard = team.getByRole('listitem').filter({ hasText: 'Karim' })
  await expect(karimCard).toContainText('K-001')

  // The owner closes the shop: every line closes, the barber sees the day is over.
  await youssef.getByRole('button', { name: 'Close the shop' }).click()
  await youssef.getByRole('dialog').getByRole('button', { name: 'Close the shop' }).click()
  await expect(youssef.getByRole('heading', { name: 'Today’s queue is closed' })).toBeVisible()
  await expect(karim.getByRole('heading', { name: 'The shop is closed for today' })).toBeVisible({ timeout: 25_000 })
  await expect(karim.getByRole('button', { name: 'Reopen queue' })).toHaveCount(0)
  const { data: open } = await adminClient().from('queue_lines').select('id').eq('shop_id', shop.id).neq('status', 'closed')
  expect(open).toEqual([])
})

test('a barber who leaves moves his waiting customers to a colleague, who keeps their numbers', async ({ browser }) => {
  const { shop, owner, barber } = await createShopWithStaff()
  const youssef = await staffPage(browser, owner.email)
  const karim = await staffPage(browser, barber.email)
  await openMyQueue(karim)
  await openMyQueue(youssef)
  const lines = await lineIds(shop.id)
  await joinQueue(shop.slug, 'Amine', '+212600007101', lines.Karim)
  await joinQueue(shop.slug, 'Badr', '+212600007102', lines.Karim)
  await joinQueue(shop.slug, 'Chama', '+212600007103', lines.Youssef)
  await expect(karim.getByRole('region', { name: 'Waiting' }).getByRole('listitem')).toHaveCount(2, { timeout: 5_000 })

  // Karim closes his queue: customers wait, so he must choose who takes them.
  await karim.getByRole('button', { name: 'Close my queue' }).click()
  const dialog = karim.getByRole('dialog')
  await expect(dialog).toContainText('Customers waiting: 2')
  await dialog.getByRole('radio', { name: /Youssef/ }).check()
  await dialog.getByRole('button', { name: 'Move and close' }).click()
  await expect(karim.getByRole('heading', { name: 'Your queue is closed' })).toBeVisible()

  // Youssef now has all three in join order; the moved customers keep their tickets (K-001, K-002).
  const waiting = youssef.getByRole('region', { name: 'Waiting' })
  await expect(waiting.getByRole('listitem')).toHaveCount(3, { timeout: 5_000 })
  await expect(waiting.getByRole('listitem').first()).toContainText('K-001')
  await expect(waiting.getByRole('listitem').last()).toContainText('Y-001')
  await expect(youssef.getByRole('region', { name: 'All barbers' }).getByRole('listitem')).toHaveCount(1)

  // With one barber left, customers join him directly: no picker.
  const customer = await (await browser.newContext()).newPage()
  await stubTurnstileWidget(customer)
  await customer.goto(`/s/${shop.slug}`)
  await expect(customer.getByRole('group', { name: 'Choose your barber' })).toHaveCount(0)
  await expect(customer.getByRole('button', { name: 'Join the queue' })).toBeVisible()
})

test('the owner closes the queue of a barber who left without closing it', async ({ browser }) => {
  const { shop, owner, barber } = await createShopWithStaff()
  const youssef = await staffPage(browser, owner.email)
  const karim = await staffPage(browser, barber.email)
  await openMyQueue(karim)
  await openMyQueue(youssef)
  const lines = await lineIds(shop.id)
  await joinQueue(shop.slug, 'Amine', '+212600007201', lines.Karim)

  const card = youssef.getByRole('region', { name: 'All barbers' }).getByRole('listitem').filter({ hasText: 'Karim' })
  await expect(card).toContainText('1', { timeout: 5_000 })
  await card.getByRole('button', { name: 'Close queue' }).click()
  await youssef.getByRole('dialog').getByRole('radio', { name: /Youssef/ }).check()
  await youssef.getByRole('dialog').getByRole('button', { name: 'Move and close' }).click()
  await expect(youssef.getByRole('region', { name: 'Waiting' })).toContainText('Amine', { timeout: 5_000 })
  await expect(karim.getByRole('heading', { name: 'Your queue is closed' })).toBeVisible({ timeout: 25_000 })
})

test('first time: a barber without a name is asked for one before opening his queue', async ({ browser }) => {
  const { shop, barber } = await createShopWithStaff({ barber: null })
  const page = await staffPage(browser, barber.email)
  await page.getByRole('button', { name: 'Open my queue' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Your name for customers')
  await dialog.getByLabel('Name').fill('Hamza')
  await dialog.getByRole('button', { name: 'Save and open' }).click()
  await expect(page.getByRole('heading', { name: 'My queue' })).toBeVisible()

  // The name can be changed later in Settings, and customers see the new one.
  await page.goto(`/barber/${shop.id}/settings`)
  const name = page.getByLabel('Name shown to customers')
  await expect(name).toHaveValue('Hamza')
  await name.fill('Hamza B.')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByText('Name saved.')).toBeVisible()
  const { data } = await adminClient().from('queue_lines').select('display_name').eq('shop_id', shop.id).single()
  expect(data?.display_name).toBe('Hamza B.')
})
