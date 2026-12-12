// POST /ticket-action (RPC-SPEC §7.4): what a customer can do — on_the_way, cancel, and turn the
// "your turn" web push on or off (D-26).
import { DbError, rpc } from '../_shared/db.ts'
import { isLocal } from '../_shared/env.ts'
import { error, json, preflight, readJsonBody, serve } from '../_shared/http.ts'
import { authenticateTicket, notFound } from '../_shared/ticketAuth.ts'
import { hasValidKeys, isAllowedEndpoint } from '../_shared/webpush.ts'

const ACTIONS = {
  on_the_way: 'customer_confirm_on_the_way', cancel: 'customer_cancel_ticket',
  push_on: 'customer_save_push', push_off: 'customer_delete_push',
} as const

/** A browser push subscription ({ endpoint, keys: { p256dh, auth } }) on a known push service, or null. */
function pushArgs(sub: unknown): Record<string, string> | null {
  const s = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  const endpoint = s?.endpoint, p256dh = s?.keys?.p256dh, auth = s?.keys?.auth
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') return null
  const testOrigin = isLocal() ? Deno.env.get('PUSH_TEST_ORIGIN')?.trim() || null : null
  if (!isAllowedEndpoint(endpoint, testOrigin) || !hasValidKeys({ p256dh, auth })) return null
  return { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight(req)
  if (req.method !== 'POST') return error(req, 405, 'method_not_allowed')
  // An action is a few dozen bytes, a push subscription a few hundred: never buffer more than 2 KB
  // before authentication (F6).
  const body = await readJsonBody(req, 2048)
  if (body === 'too_large') return error(req, 413, 'payload_too_large')
  const action = body?.action as keyof typeof ACTIONS
  if (!Object.hasOwn(ACTIONS, action)) return error(req, 400, 'invalid_request')
  const extra = action === 'push_on' ? pushArgs(body?.subscription) : {}
  if (!extra) return error(req, 400, 'invalid_request')
  const auth = await authenticateTicket(req)
  if (!auth.ok) return auth.response
  try {
    const result = await rpc(ACTIONS[action], { p_ticket_id: auth.ticketId, p_token_version: auth.tokenVersion, ...extra })
    return json(req, 200, result)
  } catch (e) {
    if (e instanceof DbError && e.code === 'not_found') return notFound(req)
    if (e instanceof DbError && e.code === 'invalid_transition') return error(req, 409, 'invalid_transition')
    throw e
  }
})
