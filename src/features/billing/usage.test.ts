import { describe, expect, it } from 'vitest'
import { usageLevel } from './usage'

describe('usageLevel', () => {
  it('is ok below 80%', () => expect(usageLevel(239, 300)).toBe('ok'))
  it('warns from 80%', () => expect(usageLevel(240, 300)).toBe('almost'))
  it('is reached at the limit', () => expect(usageLevel(300, 300)).toBe('reached'))
  it('counts a plan without messages (Basic) as reached', () => expect(usageLevel(0, 0)).toBe('reached'))
})
