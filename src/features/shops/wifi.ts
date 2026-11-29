/** Same rules as the CHECK constraints (migration 20261129100100_shop_wifi.sql). */
export function wifiError(name: string, password: string): 'wifiNameLong' | 'wifiPasswordLength' | 'wifiNeedsName' | null {
  if (name.trim().length > 32) return 'wifiNameLong'
  if (password && (password.length < 8 || password.length > 63)) return 'wifiPasswordLength'
  if (password && !name.trim()) return 'wifiNeedsName'
  return null
}
