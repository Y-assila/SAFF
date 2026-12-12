import { describe, expect, it } from 'vitest'
import { formatMonth, monthOptions } from './months'

describe('monthOptions', () => {
  it('lists this month and the ones before, across the year', () => {
    expect(monthOptions('2027-02-01', 4)).toEqual(['2027-02-01', '2027-01-01', '2026-12-01', '2026-11-01'])
  })
})

describe('formatMonth', () => {
  it('names the month with Latin digits in every language', () => {
    expect(formatMonth('2026-12-01', 'en')).toBe('December 2026')
    expect(formatMonth('2026-12-01', 'fr')).toBe('décembre 2026')
    expect(formatMonth('2026-12-01', 'ar')).toContain('2026')
  })
})
