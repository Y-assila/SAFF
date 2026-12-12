import { describe, expect, it } from 'vitest'
import { b64urlDecode, b64urlEncode, deriveKeys, encryptPayload, hasValidKeys, isAllowedEndpoint, vapidAuthorization } from './webpush'

/** A browser's side: a P-256 key pair and an auth secret, as PushManager.subscribe() creates them. */
async function browserKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { pair, publicRaw, auth, sub: { p256dh: b64urlEncode(publicRaw), auth: b64urlEncode(auth) } }
}

/** What the browser does on receipt (RFC 8291 §3.4, RFC 8188 §2): an independent decryption. */
async function decrypt(body: Uint8Array, ua: Awaited<ReturnType<typeof browserKeys>>): Promise<string> {
  const salt = body.slice(0, 16)
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16)
  const idlen = body[20]
  const asPublic = body.slice(21, 21 + idlen)
  const cipher = body.slice(21 + idlen)
  expect(rs).toBe(4096)
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.pair.privateKey, 256))
  const { cek, nonce } = await deriveKeys(ecdh, ua.auth, ua.publicRaw, asPublic, salt)
  const key = await crypto.subtle.importKey('raw', cek as Uint8Array<ArrayBuffer>, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer> }, key, cipher))
  expect(plain[plain.length - 1]).toBe(2) // last-record delimiter
  return new TextDecoder().decode(plain.slice(0, -1))
}

async function vapidKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  return { pair, keys: { publicKey, privateKey: jwk.d!, subject: 'https://saff.example' } }
}

describe('web push encryption (RFC 8291)', () => {
  it('only the subscribed browser can read the message', async () => {
    const ua = await browserKeys()
    const message = JSON.stringify({ title: 'Salon Amine', body: 'C’est bientôt votre tour : S-014' })
    const body = await encryptPayload(ua.sub, new TextEncoder().encode(message))
    expect(await decrypt(body, ua)).toBe(message)
    expect(new TextDecoder().decode(body)).not.toContain('Salon')

    const other = await browserKeys()
    await expect(decrypt(body, { ...other, publicRaw: ua.publicRaw, auth: ua.auth })).rejects.toThrow()
  })

  it('every message uses fresh keys', async () => {
    const ua = await browserKeys()
    const a = await encryptPayload(ua.sub, new Uint8Array([1]))
    const b = await encryptPayload(ua.sub, new Uint8Array([1]))
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b))
  })

  it('checks the browser keys', async () => {
    const ua = await browserKeys()
    expect(hasValidKeys(ua.sub)).toBe(true)
    expect(hasValidKeys({ ...ua.sub, auth: b64urlEncode(new Uint8Array(8)) })).toBe(false)
    expect(hasValidKeys({ ...ua.sub, p256dh: 'not-a-key' })).toBe(false)
  })
})

describe('VAPID (RFC 8292)', () => {
  it('signs a JWT for the push service origin, verifiable with the public key', async () => {
    const { pair, keys } = await vapidKeys()
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 1_000_000)
    const [, jwt, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!
    expect(k).toBe(keys.publicKey)
    const [h, c, s] = jwt.split('.')
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(h)))).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c)))).toEqual({
      aud: 'https://fcm.googleapis.com', exp: 1_000_000 + 12 * 3600, sub: 'https://saff.example',
    })
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey,
      b64urlDecode(s) as Uint8Array<ArrayBuffer>, new TextEncoder().encode(`${h}.${c}`))
    expect(ok).toBe(true)
  })
})

describe('push endpoints (no request forgery)', () => {
  it('accepts the browsers’ push services over https only', () => {
    expect(isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
    expect(isAllowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true)
    expect(isAllowedEndpoint('https://web.push.apple.com/abc')).toBe(true)
    expect(isAllowedEndpoint('https://wns2-db5p.notify.windows.com/w/?token=abc')).toBe(true)
    expect(isAllowedEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false)
    expect(isAllowedEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false)
    expect(isAllowedEndpoint('https://evil.example/fcm.googleapis.com')).toBe(false)
    expect(isAllowedEndpoint('https://fcm.googleapis.com.evil.example/x')).toBe(false)
    expect(isAllowedEndpoint('https://user:pw@fcm.googleapis.com/x')).toBe(false)
    expect(isAllowedEndpoint('http://supabase_db_saff:5432/')).toBe(false)
    expect(isAllowedEndpoint('not a url')).toBe(false)
  })

  it('allows the local test double only when configured', () => {
    expect(isAllowedEndpoint('http://saff-push-mock:8080/push/1')).toBe(false)
    expect(isAllowedEndpoint('http://saff-push-mock:8080/push/1', 'http://saff-push-mock:8080')).toBe(true)
  })
})
