// Web Push (decision D-26): free "your turn" notifications to the customer's browser.
// Message encryption is RFC 8291 (aes128gcm, RFC 8188) and server identification is VAPID (RFC 8292),
// both built on WebCrypto only: no third-party package, the same code runs in Deno and in tests.

export interface PushSubscriptionKeys {
  endpoint: string
  p256dh: string // the browser's P-256 public key, uncompressed, base64url (65 bytes)
  auth: string // the browser's auth secret, base64url (16 bytes)
}

export interface VapidKeys {
  publicKey: string // uncompressed P-256 point, base64url (65 bytes)
  privateKey: string // the private scalar d, base64url (32 bytes)
  subject: string // contact for push services: an https: URL or mailto:
}

/**
 * The push services of the browsers we support. The dispatcher POSTs to the endpoint a customer gave us,
 * so it must never be an arbitrary host (server-side request forgery): only these, over https.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge, Samsung Internet, other Chromium browsers on Android
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari (macOS, and iOS home-screen apps)
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge on Windows (WNS)
]

/** True for an https endpoint on a known push service, or for the one test origin allowed locally. */
export function isAllowedEndpoint(endpoint: string, testOrigin?: string | null): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (endpoint.length > 1000 || url.username || url.password) return false
  if (testOrigin && url.origin === testOrigin) return true
  return url.protocol === 'https:' && url.port === '' && PUSH_HOSTS.some((h) => h.test(url.hostname))
}

export function b64urlEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(text: string): Uint8Array {
  const s = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** True when p256dh and auth decode to a P-256 point and a 16-byte secret. */
export function hasValidKeys(sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>): boolean {
  try {
    const key = b64urlDecode(sub.p256dh)
    return key.length === 65 && key[0] === 4 && b64urlDecode(sub.auth).length === 16
  } catch {
    return false
  }
}

const enc = new TextEncoder()

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

// TS 5.7+ types Uint8Array generically; WebCrypto wants an ArrayBuffer-backed view.
const buf = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', buf(ikm), 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: buf(salt), info: buf(info) }, key, bytes * 8))
}

/** The content key and nonce both sides derive (RFC 8291 §3.4). Exported for the tests' receiver. */
export async function deriveKeys(ecdhSecret: Uint8Array, authSecret: Uint8Array, uaPublic: Uint8Array,
  asPublic: Uint8Array, salt: Uint8Array): Promise<{ cek: Uint8Array; nonce: Uint8Array }> {
  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  return {
    cek: await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16),
    nonce: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12),
  }
}

/** Encrypts one message for one subscription: a single aes128gcm record (RFC 8188). */
export async function encryptPayload(sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>, plaintext: Uint8Array): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(sub.p256dh)
  const authSecret = b64urlDecode(sub.auth)
  const uaKey = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const as = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey))
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const { cek, nonce } = await deriveKeys(ecdh, authSecret, uaPublic, asPublic, salt)
  const key = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['encrypt'])
  // 0x02 marks the last (only) record; no padding.
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, key, buf(concat(plaintext, new Uint8Array([2])))))
  const header = new Uint8Array(21)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  return concat(header, asPublic, cipher)
}

/** The VAPID Authorization header for a push service origin (RFC 8292), valid 12 hours. */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const pub = b64urlDecode(vapid.publicKey)
  const jwk: JsonWebKey = {
    kty: 'EC', crv: 'P-256', d: vapid.privateKey,
    x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33, 65)), ext: false,
  }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const part = (o: object) => b64urlEncode(enc.encode(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 3600, sub: vapid.subject })}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)))
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${vapid.publicKey}`
}

export type PushResult = 'sent' | 'gone' | 'failed'

/**
 * Sends one notification. 'gone': the subscription no longer exists (404/410) and must be deleted.
 * Any other failure is 'failed'; the caller falls back to WhatsApp rather than retrying a push.
 */
export async function sendPush(sub: PushSubscriptionKeys, payload: object, vapid: VapidKeys,
  options: { ttlSeconds?: number; testOrigin?: string | null } = {}): Promise<{ result: PushResult; status: number }> {
  if (!isAllowedEndpoint(sub.endpoint, options.testOrigin) || !hasValidKeys(sub)) return { result: 'gone', status: 0 }
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(payload)))
  try {
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      redirect: 'manual', // never follow a push service elsewhere
      headers: {
        Authorization: await vapidAuthorization(sub.endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(options.ttlSeconds ?? 600),
        Urgency: 'high',
      },
      body: buf(body),
      signal: AbortSignal.timeout(10_000),
    })
    await res.body?.cancel()
    if (res.status >= 200 && res.status < 300) return { result: 'sent', status: res.status }
    return { result: res.status === 404 || res.status === 410 ? 'gone' : 'failed', status: res.status }
  } catch {
    return { result: 'failed', status: 0 }
  }
}
