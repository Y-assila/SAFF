// POST /account-password { password, current_password? }: the signed-in user replaces their password
// and, in the same step, clears app_metadata.must_change_password (set when the SAFF team gave a
// temporary one). Users cannot edit app_metadata themselves, so this runs server side. The app then
// signs in again, because Supabase Auth ends the account's sessions when the password changes.
//
// Proof required (scan finding F4): a stolen or borrowed session alone must not be enough to take
// over the account. The current password is checked, except on the first change after a temporary
// password (the user has just signed in with it). An account with a verified second factor (every
// SAFF admin) also needs a two-factor (aal2) session, so the password alone cannot replace it.
import { AuthApiError, authAdmin, authUser, bearer, passwordIsCorrect, verifiedJwtAal } from '../_shared/authApi.ts'
import { error, json, preflight, readJsonBody, serve } from '../_shared/http.ts'
import { passwordProblem } from '../_shared/password.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight(req)
  if (req.method !== 'POST') return error(req, 405, 'method_not_allowed')
  const jwt = bearer(req)
  const user = jwt ? await authUser(jwt) : null
  if (!user || !jwt) return error(req, 401, 'unauthenticated')
  if (user.hasVerifiedFactor && verifiedJwtAal(jwt) !== 'aal2') return error(req, 403, 'mfa_required')

  const body = await readJsonBody(req, 4096)
  if (body === 'too_large') return error(req, 413, 'payload_too_large')
  const problem = passwordProblem(body?.password)
  if (problem) return error(req, 400, problem)

  if (!user.mustChangePassword) {
    const current = body?.current_password
    if (typeof current !== 'string' || current.length === 0 || current.length > 200 || !user.email) {
      return error(req, 400, 'current_password_required')
    }
    const ok = await passwordIsCorrect(user.email, current)
    if (ok === 'rate_limited') return error(req, 429, 'rate_limited')
    if (!ok) return error(req, 400, 'wrong_password')
  }

  try {
    await authAdmin('PUT', `users/${user.id}`, { password: body.password, app_metadata: { must_change_password: false } })
  } catch (e) {
    if (e instanceof AuthApiError && e.status === 422) return error(req, 400, 'weak_password')
    throw e
  }
  return json(req, 200, { result: 'changed' })
})
