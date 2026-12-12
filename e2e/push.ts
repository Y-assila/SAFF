import { randomUUID } from 'node:crypto'
import { b64urlEncode, deriveKeys } from '../supabase/functions/_shared/webpush'
import { startMockContainer, stopMockContainer } from './turnstile'

/** Offline push service double: reachable by the Edge Functions as http://saff-push-mock:8080 (D-26). */
export const PUSH_MOCK = 'saff-push-mock'
const PUSH_MOCK_PORT = 28331 // below Linux's ephemeral port range, like the WhatsApp double
const HOST_URL = `http://127.0.0.1:${PUSH_MOCK_PORT}`

export async function startPushMock() {
  startMockContainer(PUSH_MOCK, 'e2e/push-mock', `127.0.0.1:${PUSH_MOCK_PORT}:8080`)
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`${HOST_URL}/_pushes`)).ok) return
    } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('push mock did not start')
}

export function stopPushMock() {
  stopMockContainer(PUSH_MOCK)
}

export interface MockPush { id: string; authorization: string; encoding: string; ttl: string; urgency: string; body: string }

export async function deliveredPushes(): Promise<MockPush[]> {
  return (await fetch(`${HOST_URL}/_pushes`)).json()
}

/**
 * A browser's push subscription, as PushManager.subscribe() returns it, pointing at the double.
 * `kind` picks the double's answer: ok (201), gone (410) or fail (500). `read` decrypts what arrived.
 */
export async function fakeBrowser(kind: 'ok' | 'gone' | 'fail' = 'ok') {
  const id = `${kind}-${randomUUID()}`
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const subscription = { endpoint: `http://${PUSH_MOCK}:8080/push/${id}`, keys: { p256dh: b64urlEncode(publicRaw), auth: b64urlEncode(auth) } }

  async function read(push: MockPush): Promise<{ title: string; body: string; url: string; lang: string }> {
    const body = Uint8Array.from(Buffer.from(push.body, 'base64'))
    const salt = body.slice(0, 16)
    const asPublic = body.slice(21, 21 + body[20])
    const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, pair.privateKey, 256))
    const { cek, nonce } = await deriveKeys(ecdh, auth, publicRaw, asPublic, salt)
    const key = await crypto.subtle.importKey('raw', cek as Uint8Array<ArrayBuffer>, 'AES-GCM', false, ['decrypt'])
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer> }, key, body.slice(21 + body[20])))
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)))
  }

  return { id, subscription, read }
}
