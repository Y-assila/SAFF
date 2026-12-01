import { describe, expect, it } from 'vitest'
import { rateLimitAddress, readJsonBody, readTextBody } from './http'

function chunked(parts: string[]): Request {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(encoder.encode(p))
      controller.close()
    },
  })
  // No Content-Length, like a chunked upload.
  return new Request('https://x.test/', { method: 'POST', body, duplex: 'half' } as RequestInit)
}

describe('rateLimitAddress (F12)', () => {
  it('keeps IPv4 addresses whole', () => {
    expect(rateLimitAddress('203.0.113.7')).toBe('203.0.113.7')
  })
  it('groups an IPv6 address by its /64, whatever the rest', () => {
    expect(rateLimitAddress('2001:db8:abcd:12:1:2:3:4')).toBe('2001:db8:abcd:12::/64')
    expect(rateLimitAddress('2001:db8:abcd:12:ffff::9')).toBe('2001:db8:abcd:12::/64')
    expect(rateLimitAddress('2001:0db8:ABCD:0012::1')).toBe('2001:db8:abcd:12::/64')
    expect(rateLimitAddress('[2001:db8:abcd:12::1]:443')).toBe('2001:db8:abcd:12::/64')
  })
  it('expands :: correctly at the start', () => {
    expect(rateLimitAddress('::1')).toBe('0:0:0:0::/64')
    expect(rateLimitAddress('2001:db8::1')).toBe('2001:db8:0:0::/64')
  })
})

describe('readTextBody (F6, F7, F10)', () => {
  it('reads a small body', async () => {
    expect(await readTextBody(chunked(['{"a":', '1}']), 100)).toBe('{"a":1}')
  })
  it('stops a chunked body that grows past the limit, without trusting Content-Length', async () => {
    expect(await readTextBody(chunked(['x'.repeat(60), 'y'.repeat(60)]), 100)).toBe('too_large')
  })
  it('refuses at once when Content-Length already says too large', async () => {
    const req = new Request('https://x.test/', { method: 'POST', body: 'x'.repeat(10), headers: { 'Content-Length': '5000' } })
    expect(await readTextBody(req, 100)).toBe('too_large')
  })
  it('readJsonBody returns null for invalid JSON and the value otherwise', async () => {
    expect(await readJsonBody(chunked(['not json']), 100)).toBeNull()
    expect(await readJsonBody(chunked(['{"action":"cancel"}']), 100)).toEqual({ action: 'cancel' })
  })
})
