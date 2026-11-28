import type { TicketView } from './api'

/**
 * Turn alerts on the ticket page: a sound, a vibration and a notification when the customer's
 * turn comes. Free: no server, no WhatsApp. They work while the page is open (also in the
 * background on most phones); WhatsApp stays the alert when the page is closed.
 */
export type TurnAlert = 'next' | 'called'

type Snapshot = Pick<TicketView, 'status' | 'people_ahead'>

/** Which alert (if any) a change from `prev` to `next` deserves. Never on first load. */
export function alertFor(prev: Snapshot | undefined, next: Snapshot): TurnAlert | null {
  if (!prev) return null
  const wasCalled = prev.status === 'getting_ready' || prev.status === 'on_the_way'
  if (next.status === 'getting_ready' && !wasCalled) return 'called'
  if (next.status === 'waiting' && next.people_ahead === 0 && !(prev.status === 'waiting' && prev.people_ahead === 0)) return 'next'
  return null
}

export const ALERTS_KEY = 'saff.alerts'

export function alertsEnabled(): boolean {
  try {
    return localStorage.getItem(ALERTS_KEY) === 'on'
  } catch {
    return false
  }
}

let audio: AudioContext | null = null

/** Must run inside a tap: browsers only allow sound and vibration after a user gesture. */
export async function enableAlerts(): Promise<void> {
  try {
    localStorage.setItem(ALERTS_KEY, 'on')
  } catch {
    /* private mode: alerts still work for this visit */
  }
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (Ctx && !audio) audio = new Ctx()
  await audio?.resume().catch(() => undefined)
  navigator.vibrate?.(40) // a small tick confirms the tap
  if ('Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission().catch(() => undefined)
  }
}

/** Two short rising tones, generated on the device (no audio file to download). */
function chime(strong: boolean) {
  if (!audio || audio.state !== 'running') return
  const now = audio.currentTime
  const notes = strong ? [660, 880, 1100] : [660, 880]
  notes.forEach((freq, i) => {
    const osc = audio!.createOscillator()
    const gain = audio!.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const t = now + i * 0.18
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
    osc.connect(gain).connect(audio!.destination)
    osc.start(t)
    osc.stop(t + 0.3)
  })
}

export function playAlert(kind: TurnAlert, text: { title: string; body: string }) {
  const strong = kind === 'called'
  chime(strong)
  navigator.vibrate?.(strong ? [300, 120, 300, 120, 300] : [200])
  if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
    try {
      new Notification(text.title, { body: text.body, tag: 'saff-turn', icon: '/brand/saff-app-icon-512.png' })
    } catch {
      /* some mobile browsers only allow notifications from a service worker */
    }
  }
}
