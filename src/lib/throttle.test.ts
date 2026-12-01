import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { throttle } from './throttle'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('throttle (F8)', () => {
  it('runs the first call at once and folds a burst into one trailing run', () => {
    const fn = vi.fn()
    const t = throttle(fn, 3000)
    t()
    expect(fn).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 1000; i++) t() // a flood of fake pings
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(3000)
    expect(fn).toHaveBeenCalledTimes(2) // the last change is never missed
    vi.advanceTimersByTime(10_000)
    expect(fn).toHaveBeenCalledTimes(2)
  })
  it('a steady flood refetches at most once per interval', () => {
    const fn = vi.fn()
    const t = throttle(fn, 3000)
    for (let ms = 0; ms < 30_000; ms += 10) { t(); vi.advanceTimersByTime(10) }
    expect(fn.mock.calls.length).toBeLessThanOrEqual(11)
  })
  it('cancel drops the pending run', () => {
    const fn = vi.fn()
    const t = throttle(fn, 3000)
    t(); t(); t.cancel()
    vi.advanceTimersByTime(5000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
