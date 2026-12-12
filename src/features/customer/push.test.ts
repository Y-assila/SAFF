import { afterEach, describe, expect, it, vi } from 'vitest'
import { pushAvailability } from './push'

const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1'

function env(userAgent: string, { standalone = false, push = true } = {}) {
  const nav = { userAgent, platform: '', maxTouchPoints: 5, ...(push ? { serviceWorker: {} } : {}) } as unknown as Navigator
  const win = {
    matchMedia: () => ({ matches: standalone }),
    ...(push ? { PushManager: class {}, Notification: class {} } : {}),
  } as unknown as Window
  return [nav, win] as const
}

describe('pushAvailability (D-26)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is ready on Android when the push key is configured', () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BKey')
    expect(pushAvailability(...env(android))).toBe('ready')
  })

  it('asks iPhone users to add SAFF to the home screen first', () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BKey')
    expect(pushAvailability(...env(iphone, { push: false }))).toBe('ios_install')
    expect(pushAvailability(...env(iphone, { standalone: true }))).toBe('ready')
  })

  it('is off without a push key or browser support', () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '')
    expect(pushAvailability(...env(android))).toBe('none')
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BKey')
    expect(pushAvailability(...env(android, { push: false }))).toBe('none')
  })
})
