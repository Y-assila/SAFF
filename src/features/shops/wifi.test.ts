import { describe, expect, it } from 'vitest'
import { wifiError } from './wifi'

describe('wifiError', () => {
  it('accepts no Wi-Fi, an open network and a WPA network', () => {
    expect(wifiError('', '')).toBeNull()
    expect(wifiError('Salon Free', '')).toBeNull()
    expect(wifiError('Salon Atlas', 'atlas-2026')).toBeNull()
  })
  it('mirrors the database checks', () => {
    expect(wifiError('x'.repeat(33), '')).toBe('wifiNameLong')
    expect(wifiError('Salon', 'short')).toBe('wifiPasswordLength')
    expect(wifiError('Salon', 'x'.repeat(64))).toBe('wifiPasswordLength')
    expect(wifiError('  ', 'atlas-2026')).toBe('wifiNeedsName')
  })
})
