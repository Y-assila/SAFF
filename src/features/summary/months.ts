/** The months an owner can open, newest first: thisMonth ("2026-12-01") and the n − 1 before it. */
export function monthOptions(thisMonth: string, n: number): string[] {
  const [y, m] = thisMonth.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
  })
}

/** "December 2026" in the app language, Latin digits. */
export function formatMonth(month: string, language: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(`${language}-u-nu-latn`, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)))
}
