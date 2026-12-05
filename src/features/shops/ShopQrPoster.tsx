import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '../../components/brand/Logo'
import { Button } from '../../components/ui'
import { AlertIcon } from '../../components/ui/icons'
import i18n from '../../i18n'
import { LOCALE_META, SUPPORTED_LOCALES, isLocale, type Locale } from '../../i18n/config'
import { cn } from '../../lib/cn'
import { qrBase, qrMatrix, qrPath, qrSvgFile, shopJoinUrl, wifiQrPayload } from './qr'

/** The standard 4-module white margin around the code: old phones scan much better with it. */
const QUIET = 4

/** Darija lines: the same on every poster language (brand v2). */
const DARIJA = {
  headline: 'ما تبقاش واقف.',
  scan: 'سكاني هنا',
  steps: ['سكاني الكود', 'خود التيكي ديالك', 'رجع ملي تقرب نوبتك'],
  tagline: 'دورك… فوقتك',
} as const

type Format = 'a4' | 'sticker'

/** The shop's permanent QR poster (decisions D-02, D-04). Used by the barber area and the SAFF console. */
export interface PosterShop {
  name: string
  slug: string
  /** Optional shop Wi-Fi (settings): printed so customers with a WhatsApp-only mobile pass can open their ticket. */
  wifi_name?: string | null
  wifi_password?: string | null
}

/**
 * Brand v2 poster (designer's A4 poster and 20 × 20 cm window sticker), drawn live so every shop gets
 * its own QR code, name and short link. Sizes are in container units (cqw), so the same layout
 * fills the screen preview and the printed page exactly.
 */
export function ShopQrPoster({ shop }: { shop: PosterShop }) {
  const { t } = useTranslation()
  const { base, printable } = qrBase()
  const url = shopJoinUrl(base, shop.slug)
  const [format, setFormat] = useState<Format>('a4')
  const [language, setLanguage] = useState<Locale>('fr')

  const download = () => {
    const blob = new Blob([qrSvgFile(url)], { type: 'image/svg+xml' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `saff-qr-${shop.slug}.svg`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const pill = (active: boolean) => cn(
    'press min-h-11 rounded-full px-4 text-sm font-bold',
    active ? 'bg-soft text-midnight' : 'text-muted hover:text-soft',
  )

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div data-print-hide className="flex max-w-xl flex-col gap-5">
        <h1 className="text-3xl font-extrabold tracking-tighter">{t('qr.title')}</h1>
        <p className="text-[0.9375rem] leading-relaxed text-muted">{t('qr.intro')}</p>
        {!printable && (
          <div role="alert" className="flex items-start gap-3 rounded-[1rem] border border-danger/60 px-4 py-3.5 text-sm">
            <AlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t('qr.notPrintableTitle')}</p>
              <p className="mt-1 text-muted">{t('qr.notPrintableBody')}</p>
            </div>
          </div>
        )}
        <div className="rounded-[1rem] bg-surface px-4 py-3.5 text-sm">
          <p className="text-xs font-semibold text-muted">{t('qr.permanent')}</p>
          <p dir="ltr" className="mt-1 break-all font-mono text-soft">{url}</p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('qr.format')}</legend>
          <div className="flex w-fit flex-wrap gap-1 rounded-full border border-line p-1">
            {(['a4', 'sticker'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={pill(format === f)}>
                {f === 'a4' ? t('qr.formatA4') : t('qr.formatSticker')}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('qr.posterLanguage')}</legend>
          <div className="flex w-fit gap-1 rounded-full border border-line p-1">
            {SUPPORTED_LOCALES.map((l) => (
              <button key={l} type="button" lang={l} dir={LOCALE_META[l].dir} aria-pressed={language === l}
                onClick={() => isLocale(l) && setLanguage(l)} className={pill(language === l)}>
                {LOCALE_META[l].nativeName}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" disabled={!printable} onClick={() => window.print()}>{t('qr.print')}</Button>
          <Button size="lg" variant="secondary" disabled={!printable} onClick={download}>{t('qr.download')}</Button>
        </div>
        <p className="text-sm leading-relaxed text-muted">{t('qr.printTip')}</p>
      </div>

      <div data-print-root data-format={format} className="@container relative mx-auto w-full max-w-[26rem]">
        {format === 'a4'
          ? <PosterA4 shop={shop} url={url} language={language} />
          : <Sticker shop={shop} url={url} language={language} />}
        {!printable && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="-rotate-30 select-none whitespace-nowrap rounded-[0.75rem] border-2 border-danger bg-midnight/85 px-4 py-2 text-xl font-bold tracking-widest text-danger">
              {t('qr.watermark')}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

interface PosterProps { shop: PosterShop; url: string; language: Locale }

function usePosterText(language: Locale) {
  return i18n.getFixedT(language)
}

/** Top bar: the midnight lockup (lime would vanish on lime) and the "free · no app" pill. */
function TopBar({ language, size }: { language: Locale; size: 'a4' | 'sticker' }) {
  const pt = usePosterText(language)
  return (
    <div className="flex items-center justify-between">
      <Logo variant="primary" on="light" alt="SAFF" className={size === 'a4' ? 'h-[5cqw] w-auto' : 'h-[5.5cqw] w-auto'} />
      <span lang={language} dir={LOCALE_META[language].dir}
        className={cn('rounded-full border-[0.35cqw] border-midnight font-extrabold tracking-[0.06em] uppercase',
          size === 'a4' ? 'px-[2.6cqw] py-[0.9cqw] text-[1.9cqw]' : 'px-[2.4cqw] py-[0.8cqw] text-[1.9cqw]')}>
        {pt('qr.poster.free')}
      </span>
    </div>
  )
}

/** The QR card: midnight frame, white tile (with the quiet zone), "scan here" in Darija and the poster language. */
function QrCard({ url, language, className, caption }: { url: string; language: Locale; className: string; caption: string }) {
  const pt = usePosterText(language)
  const matrix = useMemo(() => qrMatrix(url), [url])
  const size = matrix.length + QUIET * 2
  return (
    <div className={cn('flex flex-col items-center bg-midnight', className)}>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={url} shapeRendering="crispEdges" className="w-full rounded-[7%] bg-white">
        <rect width={size} height={size} fill="#FFFFFF" />
        <path fill="#000000" d={qrPath(matrix, QUIET)} />
      </svg>
      <p className={cn('flex items-center gap-[0.35em] font-extrabold text-signal', caption)}>
        <span lang="ar" dir="rtl">{DARIJA.scan}</span>
        <span aria-hidden="true">·</span>
        <span lang={language} dir={LOCALE_META[language].dir}>{pt('qr.poster.scan')}</span>
      </p>
    </div>
  )
}

/** The three steps, right to left as in the design: Darija first, the poster language under it. */
function Steps({ language, size }: { language: Locale; size: 'a4' | 'sticker' }) {
  const pt = usePosterText(language)
  const keys = ['qr.poster.step1', 'qr.poster.step2', 'qr.poster.step3'] as const
  return (
    <ol dir="rtl" className="grid grid-cols-3 gap-[3cqw] border-t-[0.4cqw] border-midnight pt-[3cqw]">
      {keys.map((key, i) => (
        <li key={key} className="flex flex-col">
          <span dir="ltr" className={cn('self-start font-extrabold leading-none tabular-nums', size === 'a4' ? 'text-[5cqw]' : 'text-[4.4cqw]')}>{i + 1}</span>
          <span lang="ar" className={cn('mt-[1cqw] font-bold leading-tight', size === 'a4' ? 'text-[2.9cqw]' : 'text-[2.5cqw]')}>{DARIJA.steps[i]}</span>
          <span lang={language} dir={LOCALE_META[language].dir} className={cn('mt-[0.4cqw] leading-tight', size === 'a4' ? 'text-[2cqw]' : 'text-[1.8cqw]')}>
            {pt(key)}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ShopLine({ shop, className }: { shop: PosterShop; className?: string }) {
  return <p dir="auto" className={cn('font-extrabold tracking-[0.04em] uppercase', className)}>{shop.name}</p>
}

function ShortLink({ url, className }: { url: string; className?: string }) {
  return <p dir="ltr" className={cn('font-mono font-semibold', className)}>{url.replace(/^https?:\/\//, '')}</p>
}

function PosterA4({ shop, url, language }: PosterProps) {
  const pt = usePosterText(language)
  const wifiName = shop.wifi_name?.trim() || null
  // With the Wi-Fi block the page must still hold everything: a slightly smaller QR and tighter gaps
  // (checked at the longest Wi-Fi name and password, in every language).
  const wifi = Boolean(wifiName)
  return (
    <section dir="ltr" aria-label={shop.name} className="flex aspect-[210/297] w-full flex-col overflow-hidden rounded-[3cqw] bg-signal p-[7cqw] text-midnight print:rounded-none">
      <TopBar language={language} size="a4" />
      <div className={cn('flex flex-col items-center text-center', wifi ? 'mt-[3.5cqw]' : 'mt-[6cqw]')}>
        <p lang="ar" dir="rtl" className={cn('leading-[1.1] font-bold', wifi ? 'text-[10cqw]' : 'text-[11.5cqw]')}>{DARIJA.headline}</p>
        <p lang={language} dir={LOCALE_META[language].dir} className={cn('mt-[0.5cqw] leading-tight font-extrabold tracking-[-0.02em]', wifi ? 'text-[4cqw]' : 'text-[4.6cqw]')}>
          {pt('qr.poster.sub')}
        </p>
        <ShopLine shop={shop} className={cn('text-[2.6cqw]', wifi ? 'mt-[1.6cqw]' : 'mt-[2.4cqw]')} />
        <QrCard url={url} language={language} caption={wifi ? 'text-[3cqw]' : 'text-[3.4cqw]'}
          className={cn('rounded-[4cqw]', wifi ? 'mt-[2.4cqw] w-[37cqw] gap-[1.8cqw] p-[2.4cqw] pb-[2cqw]' : 'mt-[3.6cqw] w-[46cqw] gap-[2.2cqw] p-[2.8cqw] pb-[2.4cqw]')} />
        <ShortLink url={url} className={cn('text-[2.2cqw]', wifi ? 'mt-[1.4cqw]' : 'mt-[2.2cqw]')} />
        {wifiName && <WifiBlock name={wifiName} password={shop.wifi_password || null} />}
      </div>
      <div className={cn('mt-auto', wifi ? 'pt-[2.4cqw]' : 'pt-[4cqw]')}>
        <Steps language={language} size="a4" />
        <div className={cn('flex items-center justify-between gap-[3cqw] text-[1.9cqw] font-semibold', wifi ? 'mt-[2.4cqw]' : 'mt-[4cqw]')}>
          <span dir="ltr">joinsaff.app</span>
          <span className="text-end">
            <span lang="ar" dir="rtl">{DARIJA.tagline}</span> · <span lang={language} dir={LOCALE_META[language].dir}>
              {pt('common.taglineLead')} {pt('common.taglineTail')}
            </span>
          </span>
        </div>
      </div>
    </section>
  )
}

/** The window sticker never carries the Wi-Fi block: it is read from the street, before anyone is inside. */
function Sticker({ shop, url, language }: PosterProps) {
  const pt = usePosterText(language)
  return (
    <section dir="ltr" aria-label={shop.name} className="flex aspect-square w-full flex-col overflow-hidden rounded-[3cqw] bg-signal p-[7cqw] text-midnight print:rounded-none">
      <TopBar language={language} size="sticker" />
      <div className="mt-[6cqw] grid flex-1 grid-cols-[minmax(0,1fr)_40cqw] items-center gap-[4cqw]">
        <div className="flex flex-col items-end text-end">
          <p lang="ar" dir="rtl" className="text-[9cqw] leading-[1.1] font-bold">{DARIJA.headline}</p>
          <p lang={language} dir={LOCALE_META[language].dir} className="mt-[1cqw] text-[3.6cqw] leading-tight font-extrabold tracking-[-0.02em]">
            {pt('qr.poster.sub')}
          </p>
          <ShopLine shop={shop} className="mt-[2.4cqw] text-[2.4cqw]" />
          <ShortLink url={url} className="mt-[1cqw] text-[1.9cqw]" />
        </div>
        <QrCard url={url} language={language} className="w-full gap-[2cqw] rounded-[4cqw] p-[2.6cqw] pb-[2.2cqw]" caption="text-[3cqw]" />
      </div>
      <div className="pt-[5cqw]">
        <Steps language={language} size="sticker" />
      </div>
    </section>
  )
}

/** Optional shop Wi-Fi: a small second QR (scan = join the network) with the name and password written out. */
function WifiBlock({ name, password }: { name: string; password: string | null }) {
  const payload = wifiQrPayload(name, password)
  const matrix = useMemo(() => qrMatrix(payload), [payload])
  const size = matrix.length + 2 * 2
  return (
    <div data-testid="poster-wifi" className="mt-[1.8cqw] flex max-w-[72cqw] items-center gap-[2.4cqw] rounded-[2.4cqw] border-[0.35cqw] border-midnight px-[2.4cqw] py-[1.4cqw] text-start">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Wi-Fi" shapeRendering="crispEdges" className="w-[10cqw] shrink-0 rounded-[1cqw] bg-white">
        <rect width={size} height={size} fill="#FFFFFF" />
        <path fill="#000000" d={qrPath(matrix, 2)} />
      </svg>
      <div dir="ltr" className="flex min-w-0 flex-col gap-[0.4cqw]">
        <p className="text-[1.7cqw] font-bold tracking-[0.08em] uppercase">
          Wi-Fi · <span lang="ar" dir="rtl">واي فاي</span>
        </p>
        <p className="break-all text-[2.4cqw] leading-tight font-extrabold">{name}</p>
        {password && <p className="break-all font-mono text-[2.1cqw] leading-tight font-semibold">{password}</p>}
      </div>
    </div>
  )
}
