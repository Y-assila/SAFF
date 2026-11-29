import { afterEach, describe, expect, it } from 'vitest'
import { authStorage, getRememberMe, setRememberMe } from './authStorage'

afterEach(() => { localStorage.clear(); sessionStorage.clear() })

describe('authStorage', () => {
  it('remembers by default and keeps the session in localStorage', () => {
    expect(getRememberMe()).toBe(true)
    authStorage.setItem('sb-token', 'abc')
    expect(localStorage.getItem('sb-token')).toBe('abc')
    expect(sessionStorage.getItem('sb-token')).toBeNull()
    expect(authStorage.getItem('sb-token')).toBe('abc')
  })

  it('keeps the session only for the browser session when not remembered', () => {
    authStorage.setItem('sb-token', 'old')
    setRememberMe(false)
    authStorage.setItem('sb-token', 'new')
    expect(sessionStorage.getItem('sb-token')).toBe('new')
    expect(localStorage.getItem('sb-token')).toBeNull() // nothing left behind after closing the browser
    expect(authStorage.getItem('sb-token')).toBe('new')
  })

  it('removes the session from both stores on sign out', () => {
    localStorage.setItem('sb-token', 'a')
    sessionStorage.setItem('sb-token', 'b')
    authStorage.removeItem('sb-token')
    expect(authStorage.getItem('sb-token')).toBeNull()
  })
})
