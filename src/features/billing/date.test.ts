import { describe, expect, it } from 'vitest'
import { formatDay } from './date'

describe('formatDay', () => {
  it('shows the calendar day without a time-zone shift', () => expect(formatDay('2027-01-05', 'en')).toBe('Jan 5, 2027'))
  it('uses Latin digits in Arabic', () => expect(formatDay('2027-01-05', 'ar')).toMatch(/5/))
  it('shows a dash when there is no date', () => expect(formatDay(null, 'fr')).toBe('—'))
})
