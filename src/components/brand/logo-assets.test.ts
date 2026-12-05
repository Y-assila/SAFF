import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Guards the brand rule "preserve the logo exactly": every logo file served by the app must be
 * byte-identical to the approved brand kit (v2).
 */
const root = process.cwd() // vitest runs from the project root
const kit = resolve(root, 'SAFF_Brand_Kit_v2')

const pairs: Array<[served: string, source: string]> = [
  ...[
    'lockup-horizontal-white', 'lockup-horizontal-arabic-first-white', 'lockup-stacked-white', 'symbol-white',
    'wordmark-white', 'lockup-horizontal-midnight', 'symbol-midnight',
  ].map((n): [string, string] => [`public/brand/saff-${n}.svg`, `01-logo/svg/saff-${n}.svg`]),
  ...['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
    'og-image-1200x630.png', 'site.webmanifest'].map((n): [string, string] => [`public/${n}`, `02-icons/${n}`]),
]

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

describe('brand assets', () => {
  it.each(pairs)('%s is byte-identical to the brand kit', (served, source) => {
    expect(sha256(resolve(root, served))).toBe(sha256(resolve(kit, source)))
  })
})
