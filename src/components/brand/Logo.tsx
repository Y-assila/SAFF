import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'

/**
 * The SAFF logo (brand v2, "Shadda Queue"), rendered from the unmodified brand-kit SVGs copied to
 * /public/brand (byte-identical — enforced by src/components/brand/logo-assets.test.ts).
 *
 * Rules (SAFF_Brand_Kit_v2/README.md, "Logo usage"):
 * - never redraw, recolour, stretch, rotate or add effects; size it by height only;
 * - minimum sizes: symbol 16 px, wordmark 42 px wide, horizontal lockup 120 px wide;
 * - clear space of one bar width (about 20 % of the symbol height) on every side;
 * - the "white" colourway (white + lime bar) is for midnight backgrounds, the app's only theme;
 * - the artwork is never mirrored in RTL (an <img> is not affected by `dir`).
 */
export type LogoVariant = 'primary' | 'symbol' | 'stacked' | 'wordmark'

type Asset = { src: string; width: number; height: number }

const assets: Record<LogoVariant, Asset> = {
  // Horizontal lockup: symbol, SAFF wordmark, divider, صفّ (the default).
  primary: { src: '/brand/saff-lockup-horizontal-white.svg', width: 2406, height: 464 },
  // Symbol alone: the queue of bars, the lime bar stepping out.
  symbol: { src: '/brand/saff-symbol-white.svg', width: 400, height: 400 },
  // Symbol above the wordmark, for square spaces.
  stacked: { src: '/brand/saff-lockup-stacked-white.svg', width: 1087, height: 728 },
  // SAFF wordmark alone.
  wordmark: { src: '/brand/saff-wordmark-white.svg', width: 1540, height: 560 },
}

/** "midnight" colourway, for lime backgrounds (the customer's turn): the lime bar would vanish on lime. */
const onLight: Partial<Record<LogoVariant, Asset>> = {
  primary: { src: '/brand/saff-lockup-horizontal-midnight.svg', width: 2406, height: 464 },
  symbol: { src: '/brand/saff-symbol-midnight.svg', width: 400, height: 400 },
}

/** Arabic interface: the Arabic-first lockup (صفّ first, symbol on the reading end). */
const arabicPrimary: Asset = { src: '/brand/saff-lockup-horizontal-arabic-first-white.svg', width: 2406, height: 464 }

export interface LogoProps {
  variant?: LogoVariant
  /** Sizing classes, e.g. "h-8 w-auto" or "h-auto w-full". Always keep one axis on auto. */
  className?: string
  /** Accessible name. Pass "" when the logo sits inside a link that already has a label. */
  alt?: string
  /** "light" = on a lime or light background: uses the all-midnight artwork. */
  on?: 'dark' | 'light'
}

export function Logo({ variant = 'primary', className, alt = 'SAFF', on = 'dark' }: LogoProps) {
  const { i18n } = useTranslation()
  const asset = (on === 'light' && onLight[variant])
    || (variant === 'primary' && i18n.resolvedLanguage === 'ar' ? arabicPrimary : assets[variant])
  return (
    <img
      src={asset.src}
      width={asset.width}
      height={asset.height}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn('block select-none', className ?? 'h-8 w-auto')}
    />
  )
}
