/**
 * Where the barber's session lives, chosen on the login page ("Stay signed in").
 * - remember = true  → localStorage: the session survives closing the browser (until "Sign out").
 * - remember = false → sessionStorage: the session ends when the tab / browser is closed.
 * Reads look in both stores so an existing session keeps working whichever was chosen.
 */
const PREF_KEY = 'saff.auth.remember'

function store(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null // storage blocked (private mode on some browsers)
  }
}

export function getRememberMe(): boolean {
  return store('local')?.getItem(PREF_KEY) !== '0'
}

/** Call before signing in: later writes of the session go to the chosen store only. */
export function setRememberMe(remember: boolean): void {
  store('local')?.setItem(PREF_KEY, remember ? '1' : '0')
}

export const authStorage = {
  getItem(key: string): string | null {
    return store('session')?.getItem(key) ?? store('local')?.getItem(key) ?? null
  },
  setItem(key: string, value: string): void {
    const [target, other] = getRememberMe() ? (['local', 'session'] as const) : (['session', 'local'] as const)
    store(target)?.setItem(key, value)
    store(other)?.removeItem(key)
  },
  removeItem(key: string): void {
    store('local')?.removeItem(key)
    store('session')?.removeItem(key)
  },
}
