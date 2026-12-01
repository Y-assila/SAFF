// HTTP helpers: CORS allow-list, safe JSON responses, client IP.
import { ConfigError } from './env.ts'

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

function allowedOrigins(): string[] {
  return (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((o) => o.trim()).filter(Boolean)
}

/** True when the request comes from one of the app's own origins. */
export function originAllowed(req: Request): boolean {
  const origin = req.headers.get('Origin')
  return origin !== null && allowedOrigins().includes(origin)
}

function corsHeaders(req: Request): Record<string, string> {
  if (!originAllowed(req)) return {}
  return {
    'Access-Control-Allow-Origin': req.headers.get('Origin')!,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

export function json(req: Request, status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...corsHeaders(req), ...extra } })
}

export function error(req: Request, status: number, code: string, extra: Record<string, string> = {}): Response {
  return json(req, status, { error: code }, extra)
}

export function preflight(req: Request): Response {
  return new Response(null, { status: originAllowed(req) ? 204 : 403, headers: { ...corsHeaders(req) } })
}

/**
 * Client IP for rate limiting (hashed before storage). Client-sent headers can be forged, so:
 *  - X-Forwarded-For is read from the RIGHT: proxies append, so the entry added by the nearest
 *    trusted proxy is authoritative. TRUSTED_PROXY_HOPS (default 1) = how many trusted proxies
 *    sit in front of the function.
 *  - CF-Connecting-IP is ignored unless TRUST_CF_CONNECTING_IP=true (only when Cloudflare is
 *    verified to be the edge in front of the platform, which overwrites the header).
 * Verify the platform's proxy chain on staging (docs/IMPLEMENTATION-PLAN.md).
 */
export function clientIp(req: Request): string {
  if (Deno.env.get('TRUST_CF_CONNECTING_IP') === 'true') {
    const cf = req.headers.get('cf-connecting-ip')?.trim()
    if (cf) return rateLimitAddress(cf)
  }
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  const hops = Math.max(1, Number.parseInt(Deno.env.get('TRUSTED_PROXY_HOPS') ?? '1', 10) || 1)
  return chain.length >= hops ? rateLimitAddress(chain[chain.length - hops]) : 'unknown'
}

/**
 * IPv4 addresses are used whole. An IPv6 address is reduced to its /64 network, because one
 * host usually controls a whole /64 and could otherwise rotate through 2^64 addresses to escape
 * per-IP limits (scan finding F12).
 */
export function rateLimitAddress(ip: string): string {
  if (!ip.includes(':')) return ip
  const bare = ip.replace(/^\[|\](:\d+)?$/g, '').split('%')[0].toLowerCase()
  const [head, tail] = bare.includes('::') ? bare.split('::', 2) : [bare, null]
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === null ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  if (groups.length < 4 || groups.slice(0, 4).some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return bare
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/**
 * Reads at most maxBytes of the request body, counting the bytes actually received. The
 * Content-Length header alone cannot be trusted: a chunked body has none (scan findings F6, F7, F10).
 */
export async function readTextBody(req: Request, maxBytes: number): Promise<string | 'too_large'> {
  if (Number(req.headers.get('Content-Length') ?? 0) > maxBytes) return 'too_large'
  if (!req.body) return ''
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      return 'too_large'
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) { bytes.set(c, offset); offset += c.byteLength }
  return new TextDecoder().decode(bytes)
}

/** readTextBody + JSON.parse: the parsed value, null when it is not JSON, or 'too_large'. */
// deno-lint-ignore no-explicit-any
export async function readJsonBody(req: Request, maxBytes: number): Promise<any | null | 'too_large'> {
  const text = await readTextBody(req, maxBytes)
  if (text === 'too_large') return text
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Wraps a handler: unexpected errors become a generic 500 without leaking details. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    try {
      return await handler(req)
    } catch (e) {
      // Log the class of failure and, for database errors, the database's code/message (e.g.
      // "permission denied for table tickets"). Never tokens, phone numbers or names.
      const code = (e as { code?: unknown })?.code
      console.error(e instanceof ConfigError ? `config: ${e.message}`
        : typeof code === 'string' ? `db: ${code.slice(0, 200)}`
        : `internal: ${(e as Error)?.name ?? 'Error'}`)
      return error(req, 500, 'internal')
    }
  })
}
