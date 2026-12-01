/**
 * Runs fn at most once per minMs. The first call runs at once; calls during the wait are folded
 * into one trailing run at the end of it, so the last change is never missed.
 *
 * Used for Realtime pings: the queue channels are public (customers have no account), so anyone
 * can send fake "queue_changed" pings. Throttling caps what each open screen refetches, whatever
 * the number of pings (scan finding F8). The pings carry no data; every refetch reads the truth.
 */
export function throttle(fn: () => void, minMs: number): { (): void; cancel(): void } {
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    timer = null
    last = Date.now()
    fn()
  }
  const call = () => {
    if (timer) return
    const wait = last + minMs - Date.now()
    if (wait <= 0) run()
    else timer = setTimeout(run, wait)
  }
  call.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  return call
}

/** Minimum time between two Realtime-triggered refetches of the same screen. */
export const REALTIME_REFETCH_MS = 3000
