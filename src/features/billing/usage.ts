/** How full a shop's WhatsApp month is (decision D-22). The text next to a meter always carries the numbers. */
export function usageLevel(sent: number, limit: number): 'ok' | 'almost' | 'reached' {
  if (limit <= 0 || sent >= limit) return 'reached'
  return sent / limit >= 0.8 ? 'almost' : 'ok'
}
