import { ticketAction } from './api'

/**
 * Web push for "your turn" (decision D-26): the phone is notified even when the ticket page is
 * closed. Free; when a push cannot be delivered, the server sends the WhatsApp message instead.
 */
export type PushAvailability = 'ready' | 'ios_install' | 'none'

function vapidKey(): string | null {
  return import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() || null
}

/** iPhones and iPads get web push only once SAFF is added to the home screen (iOS 16.4+). */
export function pushAvailability(nav: Navigator = navigator, win: Window = window): PushAvailability {
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  const standalone = win.matchMedia?.('(display-mode: standalone)').matches || (nav as Navigator & { standalone?: boolean }).standalone === true
  const supported = Boolean(vapidKey()) && 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win
  if (supported && (!ios || standalone)) return 'ready'
  if (ios && !standalone) return 'ios_install'
  return 'none'
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = b64url.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/**
 * Subscribes this browser for this ticket (after notifications were allowed) and tells the server.
 * Safe to call again: the server keeps one subscription per ticket. Never throws; false = not on.
 */
export async function enablePush(token: string): Promise<boolean> {
  const key = vapidKey()
  if (!key || pushAvailability() !== 'ready' || Notification.permission !== 'granted') return false
  try {
    const registration = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    const subscription = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }))
    await ticketAction(token, 'push_on', subscription.toJSON())
    return true
  } catch {
    return false
  }
}
