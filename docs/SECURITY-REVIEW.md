# SAFF — Security review checklist

*v0.1 · 20 Nov 2026 · Scope: Milestones 0–6. Each control lists how it is verified ("CI" means it runs on every PR).*

## Verified controls

| Area | Control | Verified by |
|---|---|---|
| Tenant isolation | RLS on every table; members read only their shop; anon reads nothing | pgTAP 04 (as real roles), REST checks (M1) · CI |
| Least privilege | Exact function-exposure table (anon: 1 function; authenticated: 16 barber + 10 console; customer RPCs and jobs: service role only); every SECURITY DEFINER function pins `search_path` | pgTAP 08, 09, 11, 12 · CI |
| Phone privacy | Phone column not granted to barbers; reveal is audited, scoped to 24 h, limited to 30/h; never in Realtime, ticket view, audit metadata or logs; redacted from stored WhatsApp errors | pgTAP 04, 06, 07, 11; E2E · CI |
| State integrity | Transitions as data, plus trigger, plus actor checks; partial unique indexes; lock-first RPCs | pgTAP 02, 03, 05, 06; 14 concurrency checks · CI |
| Ticket links | HMAC-SHA256 tokens, constant-time verify, revocable (`token_version`), token in fragment, removed from the address bar, never in query strings; generic 404 for every failure, rate-limited | Unit (token), E2E api-security · CI |
| Bot / abuse | Turnstile (fails closed); per-IP/phone/shop limits keyed by HMAC; client IP from the trusted proxy hop (forged XFF/CF headers can't bypass) | E2E api-security · CI |
| Input validation | Edge validation plus database re-validation (names, E.164 mobile only, consent, lengths) | pgTAP 07, E2E · CI |
| Web | CSP (`'self'` plus Supabase and Turnstile only), `no-referrer`, HSTS, `nosniff`, frame-ancestors none, `noindex` + `no-store` on `/t`; no third-party scripts on the ticket page | `public/_headers`, E2E (ticket page scripts) |
| SAFF console | Admin = listed in `platform_admins` AND two-factor (aal2), re-checked by every admin RPC and by `admin-users` (via the caller's own JWT); admins never see customer names or phones; append-only audit log; temporary passwords shown once, never stored or logged, and they open no shop data until replaced (enforced in `is_shop_member`); SAFF admins cannot be modified through the console | pgTAP 08, 13; E2E admin · CI |
| Auth | Public sign-up disabled; generic login error; safe post-login redirect; session detection from URL off | Unit, E2E, Auth API check (M1) |
| WhatsApp | Official Cloud API only; UTILITY templates only; dispatcher shared secret (constant-time); webhook HMAC signature; secrets in Vault/function secrets; failure never affects tickets | Unit, pgTAP 11, E2E whatsapp · CI |
| Test doubles | Turnstile and Meta URL overrides accepted only when `SAFF_ENVIRONMENT=local`; the dev gallery is not in production builds | Code review, build check (M0) |
| Data retention | Anonymisation after `pii_retention_days`; statistics kept | pgTAP 12 · CI |
| Dependencies | Production `npm audit`: 0 vulnerabilities (20 Nov 2026); Edge Functions import nothing at runtime (vendored, pinned) | `npm audit --omit=dev` |
| Secrets in repo | `.env*` ignored (only `.env.example` files with public or dev-only values); service key never in `VITE_*`; the bundle checked for service-role strings (M3) | `.gitignore`, build check |

## Supabase Security Advisor (staging, 22 Nov 2026)

| Finding | Decision |
|---|---|
| `extension_in_public` (pg_net) | **Fixed**: re-created in schema `extensions` (migration `20261122200100`; pgTAP 14) |
| `anon/authenticated_security_definer_function_executable` (29 functions) | **By design** (RPC-SPEC §2). They are the API: each one checks the caller inside (`is_shop_member`, `is_platform_admin` + aal2, ticket token). The exact list callable by each role is pinned by pgTAP 08, so a new one cannot appear unnoticed. `public_get_shop` returns only a shop's public name and queue state |
| `auth_leaked_password_protection` | Turn on in Auth settings (HaveIBeenPwned check; needs a paid plan). Set the minimum password length to 10 there too, to match the app |

## Claude Security scan (1 Dec 2026)

Whole-repository scan at medium effort (258 files, 16 components, 56 of 59 researchers returned; 3 follow-ups lost to a usage limit). Every finding was confirmed by an independent verifier panel. Result: **12 findings, all LOW; no critical, high or medium.** Report: `CLAUDE-SECURITY-20261130-184725/CLAUDE-SECURITY-RESULTS.md` (kept out of git).

| # | Finding | Status |
|---|---|---|
| F1 | Replaying a join's request id gave back a token after the barber revoked the link | ✅ Fixed: a replay returns a token only for the first version and within 10 minutes (migration `20261201100100`) |
| F2 | A stranger could block a phone number at every shop through the shared per-phone limit | ✅ Fixed: the per-phone limit is keyed per phone **and** shop |
| F3 | The join answer showed whether a phone number is in a shop's queue | 🟡 Reduced: capacity is checked first, so `queue_full` reveals nothing. The `existing` vs `created` difference remains until phone ownership is verified (WhatsApp code, after Meta verification). Probing needs Turnstile and is limited to 3 tries per phone and shop per 10 minutes. |
| F4 | Changing the password needed only a session | ✅ Fixed: current password required (except right after a temporary password); accounts with two-factor need an aal2 session |
| F5 | A barber could re-send the WhatsApp link without limit | ✅ Fixed: 1 per ticket per 2 minutes, 20 per barber per hour |
| F6, F7, F10 | Public endpoints read bodies of any size before checking them | ✅ Fixed: bodies are read through a byte-counting reader (1 KB / 4 KB / 1 MB) whatever Content-Length says; the webhook rejects a missing or malformed signature before reading |
| F8 | Fake `queue_changed` pings on the public Realtime channel could cause refetch storms | 🟡 Reduced: every screen refetches at most once per 3 seconds, whatever the number of pings. Channels stay public because customers have no account; a private channel with a short-lived customer token is a later improvement. Pings carry no personal data. |
| F9 | The 30-per-hour phone reveal cap could be exceeded with parallel calls | ✅ Fixed: per-barber advisory lock before counting |
| F11 | The shared per-shop join limit could be used up by failed attempts | ✅ Fixed: the cap (120 per 10 minutes) counts only tickets actually created, inside `join_queue` |
| F12 | Per-IP limits could be escaped by rotating IPv6 addresses | ✅ Fixed: IPv6 addresses are grouped by /64 |

Tests added: `supabase/tests/database/17_security_hardening.test.sql` (12 assertions), `supabase/functions/_shared/http.test.ts`, `src/lib/throttle.test.ts`, an E2E test for the password rules. Totals: 305 pgTAP assertions, 117 unit tests, 55 E2E tests, concurrency suite, all green.

## CNDP manual review (1 Dec 2026)

- **Logs:** application logs hold no personal data (only the error class, `_shared/http.ts`); rate-limit keys are HMAC hashes, deleted after 1 day. Providers keep short technical logs (IPs), now stated in the privacy policy.
- **Backups:** retention cut from 30 to **7 days** (`backup.yml`), so a name or number exists at most ~37 days in total, and an erased customer leaves the backups within 7 days. Privacy policy updated (version `2026-12-01`, barbers re-accept).
- **Transfers:** GitHub (encrypted backups, code) added to the provider list in the privacy policy and the CNDP guide, next to Supabase, Cloudflare and Meta.
- **Incident plan:** `docs/legal/INCIDENT-RESPONSE.md` (contain, record, assess, inform CNDP/shops/customers, fix), with FR/AR customer message.
- **CNDP answers:** "Mesures de sécurité" and retention updated in `docs/legal/CNDP-DECLARATION-GUIDE.md`.

## Before launch (open)

- [ ] **Proxy chain on hosted Supabase:** set `TRUSTED_PROXY_HOPS` / `TRUST_CF_CONNECTING_IP` so per-IP limits see real client IPs (test from two networks).
- [ ] **CORS on hosted functions:** confirm only the allow-listed origin is returned (the local gateway adds `*`).
- [ ] **Realtime public channels** allowed on the hosted project (B-5).
- [ ] **Real Turnstile keys** end to end on the production domain.
- [ ] **Production secrets** generated randomly and stored in a password manager; none reused from `.env.example`.
- [ ] **Legal:** consent text and 30-day retention approved (Law 09-08); CNDP declaration filed (TD issue 9; B-6).
- [ ] **Meta:** templates approved; webhook verified; token is a system-user permanent token with minimal permissions.
- [ ] **GitHub:** the `production` environment requires reviewers; branch protection on `master` requires CI.
- [ ] **External penetration test** or independent review of the Edge Functions and RLS (recommended before scaling past pilot shops).
- [ ] **Auth settings:** leaked password protection on; minimum password length 10.
- [ ] **DPAs:** accept the data processing agreements of Supabase, Cloudflare and GitHub (Meta's come with the WhatsApp Business terms) and keep copies.
- [ ] **Legal texts:** privacy policy and terms (drafts in `src/features/legal/content.ts`) approved by a lawyer; company details filled in; CNDP number added; DPAs accepted with Supabase and Cloudflare.
- [ ] **Monitoring** calling `ops_health` with alerting (OPERATIONS.md).

## Accepted risks (documented)

- An accidental *Start service* can't be undone in the MVP (TD §1 note a; v1.1 candidate).
- Phone ownership isn't verified in the MVP (TD issue 6, approved). Mitigations: Turnstile, rate limits (per IP, per phone and shop, per shop on created tickets), utility-only templates. Consequence (scan F3): someone who knows a number can learn whether it is in a given shop's queue. Planned fix: verify the number by a WhatsApp code once Meta verification is done.
- Realtime queue channels are public (scan F8): pings carry only a version number, and clients throttle refetches to one per 3 seconds.
- Disabling an account blocks new sign ins; a session token already issued stays valid until it expires (at most 1 hour).
- Ticket tokens use one secret version (`v1`). Rotation needs a small code change (OPERATIONS.md).
