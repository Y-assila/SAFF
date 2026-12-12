# SAFF — Deployment

*v0.1 · 20 Nov 2026 · Workflow: `.github/workflows/deploy.yml` (manual: Actions → Deploy → choose staging or production)*

Production is **Cloudflare Pages** (frontend) plus **Supabase** (database, Auth, Realtime, Edge Functions). GitHub Pages is not used: SAFF needs response headers and SPA rewrites (TD issue 10).

## Environments in use (28 Nov 2026)

| Environment | Address | Notes |
|---|---|---|
| staging | **https://staging.joinsaff.app** (also `https://staging.saff-6np.pages.dev`) | Pages branch `staging`; custom domain CNAME → `staging.saff-6np.pages.dev`; Turnstile hostname added; `APP_ORIGINS` lists both origins, `APP_BASE_URL` and `VITE_PUBLIC_APP_URL` = `https://staging.joinsaff.app` (QR posters printable). Tested end to end on 28 Nov 2026: QR scan → join → call → lime. |
| production | `https://joinsaff.app` (planned) | **Temporary (29 Nov 2026):** apex `joinsaff.app` has a placeholder proxied A record (`192.0.2.1`) and a Cloudflare Redirect Rule "joinsaff to staging" (302 → `https://staging.joinsaff.app` + path, query kept), so Meta's reviewers see the site. **Delete both when production goes live.** Not set up yet: separate Supabase project, own Turnstile keys, GitHub `production` environment with reviewers. |

**Adding a domain to an environment** (the steps used for staging): Pages → Custom domains → add it, then point its CNAME to the branch alias (`<branch>.<project>.pages.dev`); add the hostname to the Turnstile widget; add the origin to the `APP_ORIGINS` secret (comma-separated, no spaces) and set `APP_BASE_URL`; set `VITE_PUBLIC_APP_URL` in the GitHub environment; run Deploy.

## 1. One-time setup (per environment: staging first, then production)

**Supabase**
1. Create a project in an EU region, close to Morocco.
2. **Auth:** disable public sign-ups (barber accounts are created in the SAFF console, `/admin`). Check that **Multi-Factor → TOTP** is enabled (default on hosted projects): the console requires it.
3. **Realtime:** check that public broadcast channels are allowed (open blocker B-5: re-check on hosted).
4. **Edge Function secrets** (`supabase secrets set --project-ref <ref> KEY=value`). Use long random values (`openssl rand -base64 48`) and never reuse local ones:

| Secret | Value |
|---|---|
| `TICKET_HMAC_SECRET_V1` | random, ≥ 32 bytes |
| `RATE_LIMIT_PEPPER` | random, ≥ 32 bytes |
| `DISPATCH_SECRET` | random, ≥ 32 bytes (also stored in Vault, step 6) |
| `APP_ORIGINS` | the site origin(s), e.g. `https://saff.ma` |
| `APP_BASE_URL` | the site origin used in WhatsApp links |
| `TURNSTILE_SECRET` | from Cloudflare Turnstile (real keys) |
| `TRUSTED_PROXY_HOPS` / `TRUST_CF_CONNECTING_IP` | after verifying the platform's proxy chain (see SECURITY-REVIEW) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | from Meta, once onboarded |
| `WHATSAPP_GRAPH_VERSION` | the Graph API version in use |

   **Never set** `SAFF_ENVIRONMENT=local`, `TURNSTILE_VERIFY_URL` or `WHATSAPP_API_BASE` outside local development.
5. After the first deploy, run once as the service role (SQL editor):
   `select public.admin_configure_whatsapp_dispatch('https://<ref>.supabase.co/functions/v1/whatsapp-dispatch', '<DISPATCH_SECRET>');`
6. **First SAFF admin:** create your login (Authentication → Users → Add user, auto-confirm), then add it to `platform_admins` (OPERATIONS.md, "SAFF team console"). Sign in at `/admin/login` and link your authenticator app.
7. **Backups:** enable daily backups, plus Point-in-Time Recovery for production (plan-dependent; see OPERATIONS.md).

**Web push (D-26)**, once per environment, on your own computer:
1. `npm run push:keys` prints a new key pair and the exact `npx supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=…` command. Use `https://<your domain>` (or a `mailto:` address you are happy to share with push services) as the subject.
2. Run that command for the environment's project, and put the public key in the GitHub variable `VITE_VAPID_PUBLIC_KEY`.
3. Never reuse the development key pair from `.env.example`, and never share the private key. A new pair only means customers must turn alerts on again.
Until this is done, the button on the ticket page keeps working (sound, vibration, notification while the page is open) and WhatsApp stays the alert.

**Cloudflare**
1. Create a Pages project (direct upload). Add the custom domain once decided (D-04).
2. Turnstile: create a widget for the domain, which gives a site key (public) and a secret (step 4 above).
3. Create an API token with *Cloudflare Pages: Edit*.

**GitHub** → Settings → Environments → `staging` and `production` (protect **production** with required reviewers):

| Kind | Name |
|---|---|
| Secret | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `CLOUDFLARE_API_TOKEN` |
| Variable | `SUPABASE_PROJECT_REF`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_PROJECT`, `VITE_SUPABASE_URL` (https), `VITE_SUPABASE_ANON_KEY` (public), `VITE_TURNSTILE_SITE_KEY`, `VITE_PUBLIC_APP_URL` (the final https domain; leave empty until decided, which keeps QR posters watermarked), `VITE_VAPID_PUBLIC_KEY` (web push public key, below; empty = no push) |

## 2. Deploying

Actions → **Deploy** → *Run workflow* → environment. The workflow:
1. checks every required setting is present (it fails with a clear message otherwise);
2. runs typecheck, lint and unit tests;
3. links the Supabase project, prints pending migrations (dry run), then applies them with `db push --remote`. Migrations are forward-only and reviewed in PRs.
4. deploys all Edge Functions, each authenticating itself (`verify_jwt = false` in `config.toml`);
5. builds the SPA with the environment's public variables. The CSP `connect-src` gets the Supabase origin automatically.
6. publishes `dist/` to Cloudflare Pages, including `_headers` (CSP, no-referrer, HSTS, noindex on `/t`) and `_redirects`.

Order matters: database first, then functions, then frontend. Old frontends keep working, because migrations only add.

## 3. First production launch checklist

- [ ] Staging soak: full barber day simulated (open → joins → calls → close), Realtime live, WhatsApp test number receiving all 3 templates in 3 languages.
- [ ] `VITE_PUBLIC_APP_URL` set to the final domain, and the QR poster shows no watermark.
- [ ] Consent text approved by a lawyer (B-6), its version bumped in `src/features/customer/consent.ts`.
- [ ] Meta templates approved; webhook registered and verified.
- [ ] Everything in SECURITY-REVIEW.md "Before launch" ticked.
- [ ] `select public.ops_health()` clean (OPERATIONS.md).
