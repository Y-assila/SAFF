# SAFF — Implementation Plan

*Status: Milestones 0–6 ✅ in code (M6 delivered for review). Launch now depends on outside parties: hosting accounts, domain, Meta, legal · 20 Nov 2026*

## 0. Sources of truth

| Document | Location | Status |
|---|---|---|
| Technical Design v1 (Foundation) | `BarberQueue — Technical Design v1 (Foundation).docx` | **Approved by the product owner on 19 Nov 2026**, including all 14 recommendations. Read in full. **Ends at §7.** It refers to §8 (remaining RPCs) and Phases 0–5, which are not in the file. |
| PRD v1.0 | **Not in the repository** | The technical design cites it (§3.2, §5.4, §6.1–6.6, §7, §8, §11.5, §13, §18), but the file isn't here. |
| Brand kit v2 (5 Dec 2026) | `SAFF_Brand_Kit_v2/` | Replaces v1.2 (in git history). Read `README.md` (developer handoff), tokens, logos, reference site. |

Where this plan says "TD §x", it means the technical design. Nothing below adds product behaviour beyond those documents. Open questions are listed in §10 and are not settled here.

## 1. Architecture overview

```
Customer phone ──► React SPA (Cloudflare Pages) ──► Edge Functions (Deno)
                                                     join-queue · ticket-get · ticket-action · whatsapp-webhook
                                                          │ service_role
                                                          ▼
Barber (Supabase Auth) ──► supabase-js ──► PostgreSQL (Supabase)
                                            ├─ queue engine: SECURITY DEFINER RPCs, lock-first (TD §6)
                                            ├─ tables with RLS: members read-only, anon nothing (TD §5)
                                            ├─ notifications = transactional outbox (TD §4.5)
                                            │    └─ pg_net + pg_cron ─► whatsapp-dispatch ─► WhatsApp Cloud API
                                            └─ realtime.send({v}) ping ─► clients refetch (TD §2, issue 4)
```

The six core decisions come from TD §0:
1. Every queue change takes one lock (`queue_sessions` row `FOR UPDATE`), and ticket numbers are allocated while that lock is held.
2. The state machine lives in the database: a `ticket_transitions` table, a trigger, and partial unique indexes.
3. Clients never write tables. Barbers write through RPCs. Customers write only through Edge Functions.
4. WhatsApp goes through a transactional outbox, so a failed message never rolls back a ticket.
5. Realtime carries only a version ping, never personal data.
6. Ticket tokens are stateless HMAC tokens, passed in the URL fragment (`/t#<token>`).

### Frontend (delivered in Milestone 0)

| Concern | Decision |
|---|---|
| Build | Vite 8, React 19, TypeScript 7 (strict, `tsc -b` with separate app/node/test projects) |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`). **The default palette is removed** (`--color-*: initial`), so only brand tokens exist as utilities: `midnight`, `surface`, `signal`, `soft`, `muted`, `line`, `graphite` (+ provisional `danger`). |
| Fonts | Self-hosted through `@fontsource` (Plus Jakarta Sans variable, IBM Plex Sans Arabic 400–700). There are no requests to third-party font services, which keeps ticket pages free of external calls (TD §7). |
| i18n | `i18next` + `react-i18next` (TD §2.3 approves "an i18n library"). Locales are `ar` (RTL), `fr`, `en`. FR and AR are type-checked against EN, so a missing key fails `tsc`. |
| Direction | `lang` and `dir` are set on `<html>` on every language change. Layout uses logical utilities only (`ms-*`, `pe-*`, `start-*`, `text-start`). Nothing is reversed by hand. Directional icons use `rtl:-scale-x-100`. Language options carry their own `lang`/`dir`. Inputs default to `dir="auto"`, and phone fields take `dir="ltr"`. `:lang(ar)` switches the font at any level. |
| Routing | `react-router` v8 (data router). **This is an addition to the listed stack**: SPA deep links (`/t`, `/barber`, shop pages) require a router. Please confirm. |
| Hosting | Cloudflare Pages: `public/_redirects` (SPA fallback) and `public/_headers` (CSP, `Referrer-Policy: no-referrer`, HSTS, `noindex` + `no-store` on `/t`). |
| Tests | Vitest + Testing Library + jsdom (TD §2.3). Playwright and pgTAP arrive with later milestones. |
| Lint | oxlint (the current Vite template default). |

Added in M3: `@supabase/supabase-js`, TanStack Query, Playwright. Added in M4: libphonenumber-js (browser + vendored for Edge Functions) and Cloudflare Turnstile. Zod was not needed: the Edge Functions use small hand-written validators, so they import nothing at runtime.

## 2. Milestones

Each milestone is reviewed before the next one starts.

| # | Milestone | Scope | Exit criteria |
|---|---|---|---|
| **0** | **Foundation** ✅ | Vite/React/TS, Tailwind tokens, fonts, i18n + RTL, app shell, UI primitives, exact logo, landing page, placeholder routes, Cloudflare headers | Build, typecheck, lint and tests all green. **Done; awaiting review.** |
| **1** | **Local backend + schema** ✅ | Supabase CLI project; migrations for TD §4.1–4.5 (types, tenant tables, sessions, tickets, transitions, outbox, events, rate limits); privileges + RLS (TD §5); seed script for **local only** | `supabase db reset` works; pgTAP tests pass for RLS isolation and all invariants (§5). **Done: 8 migrations, 74 pgTAP tests; see §12.** |
| **2** | **Queue engine RPCs** ✅ | `join_queue`, `start_queue`, `pause/resume`, `close_queue` (→ `expired`), `reopen_queue`, `call_next_customer`, `mark_arrived`, `start_service(p_skip_arrival)`, `complete_service`, `skip_ticket(reason)`, `cancel_ticket`, `reveal_phone`, `reissue_ticket_link`, `public_get_shop`; `bump_session` ping | pgTAP state-machine + concurrency tests (parallel joins, double CALL NEXT, etc., TD §6.1 table). **Done: 181 pgTAP assertions + 14 concurrency checks; see §13.** |
| **3** | **Barber app** ✅ | Supabase Auth sign-in (public sign-up disabled), shop membership, dashboard with *In service* / *Called* slots, waiting list (names only), settings (owner); Realtime ping + 20 s polling fallback | Vitest + Playwright E2E against local Supabase. **Done: see §14.** |
| **4** | **Customer flow** ✅ | Edge Functions `join-queue` (Turnstile, rate limits, E.164 normalisation, consent), `ticket-get`, `ticket-action`; HMAC tokens; shop page, join form, ticket page, on-the-way / cancel | E2E: join → track → call → serve; token tamper/guess tests return generic 404. **Done: see §15.** |
| **5** | **WhatsApp** ✅ (pipeline; live sending awaits Meta) | Outbox dispatcher, templates (FR/AR), webhook signature verification, delivery statuses, retries, suppression | Failed sends never affect tickets; idempotency verified. **Done: see §16.** |
| **6** | **Hardening + launch** ✅ (code; launch steps are external) | Retention/anonymisation job, nightly stale-session job, monitoring, backups, staging→prod, legal (CNDP), QR generation & print | Security review checklist complete; staging soak test |

> **The WhatsApp Business onboarding (TD issue 14) should start now, in parallel.** It is the longest lead-time item.

## 3. Dependencies

| Dependency | Needed by | Owner | Lead time |
|---|---|---|---|
| PRD v1.0 file in repo | M1 | Product | — |
| Missing TD §8+ (remaining RPC specs, phase plan) | M2 | Architect | — |
| Answers to §10 decisions | M1 (D-01, D-03, D-04, D-05), M4 (D-02, D-06) | Product / Security | — |
| Supabase projects (staging, prod) + CLI access | M1 | Ops | hours |
| Cloudflare account, Pages project, domain, Turnstile keys | M4 (Turnstile), M6 (domain) | Ops | days (domain) |
| Meta Business verification, WhatsApp number, FR/AR template approval | M5 | Business | **days–weeks** |
| Moroccan legal review (Law 09-08, CNDP declaration) | M6 | Legal | weeks |
| Native FR/AR copy review | M3–M6 | Content | days |

## 4. Database implementation sequence (Milestone 1–2)

Each step is a separate migration, with pgTAP tests written in the same PR.

1. `app` schema, extensions (`pgcrypto`, `citext` if the slug uses it, `pg_net`, `pg_cron`), enums (TD §4.1).
2. `shops`, `shop_settings`, `profiles`, `shop_members`, `app.is_shop_member` (TD §4.2).
3. `queue_sessions` with the one-live-session partial unique index (TD §4.3).
4. `tickets` with composite FKs, the uniqueness constraints and the partial unique indexes (TD §4.3).
5. `ticket_transitions` seed + `enforce_ticket_transition` trigger (TD §4.4).
6. `notifications` (outbox), `queue_events` (append-only), `rate_limits` + `check_rate_limit` (TD §4.5).
7. Revoke defaults, column grants, RLS policies (TD §5). **This lands before any RPC**, so the database is closed by default from the start.
8. Engine helpers: `app.bump_session`, `app.log_event`.
9. RPCs in dependency order: `start_queue` → `join_queue` → `call_next_customer` → `mark_arrived` → `start_service` → `complete_service` → `skip_ticket` → `cancel_ticket` → `pause/resume` → `close_queue` → `reopen_queue` → `reveal_phone` → `reissue_ticket_link` → `public_get_shop`.
10. Jobs: nightly stale-session finish, PII anonymisation after `pii_retention_days`, outbox sweeper.

Production migrations are applied only through CI from reviewed PRs, never by hand.

## 5. Security implementation sequence

1. **M0 (done):** CSP and security headers; `no-referrer`; `noindex`/`no-store` on `/t`; no third-party requests; no secrets in the frontend (`.env*` ignored; only `VITE_` public values will ever reach the bundle); the dev gallery is excluded from production builds.
2. **M1:** RLS enabled on every table; `revoke all` from `anon`/`authenticated`; column-level grants (no `customer_phone` for barbers); the `app` schema is not exposed; public sign-up disabled. pgTAP checks that a member of shop A cannot read shop B, and that anon can read nothing.
3. **M2:** every RPC is `SECURITY DEFINER` with `search_path = ''`, derives `shop_id` from rows (never from the client) and checks membership. Customer RPCs are granted to `service_role` only.
4. **M4:** Edge Functions validate with Zod, check Turnstile, rate limit (hashed IP / phone / shop), and verify HMAC tokens in constant time with a generic 404. Tokens travel in the `Authorization` header, never in query strings. `Cache-Control: no-store`. Secrets live only in Edge Function secrets.
5. **M5:** verify the WhatsApp webhook signature (`X-Hub-Signature-256`); utility templates only; at most one message per ticket event (dedupe keys); official Cloud API only.
6. **M6:** retention/anonymisation, audit review, dependency audit, a pen-test checklist, secret rotation procedure (token `v1`/`v2` prefix).

## 6. Testing strategy

| Layer | Tool | What |
|---|---|---|
| Unit / component | Vitest + Testing Library | UI primitives, i18n parity, RTL switching, validation schemas, token helpers |
| Brand integrity | Vitest | Served logo files are byte-identical to the brand kit (sha256), already in place |
| Database | pgTAP (Supabase CLI) | Every transition (allowed + rejected), invariants, RLS per role, column privileges, idempotency, concurrency (parallel sessions via `dblink` or scripted clients) |
| Edge Functions | Deno test | Validation, rate limits, token verification, error mapping (generic 404) |
| E2E | Playwright | Customer join/track, barber cycle, AR/FR/EN, mobile viewport, Realtime + polling fallback |
| Accessibility | Testing Library roles + axe in Playwright | Landmarks, labels, focus, contrast |
| CI | GitHub Actions (`.github/workflows/ci.yml`) ✅ | Frontend job: `typecheck`, `lint`, `test`, `build`. Database job: fresh local Supabase, pgTAP, concurrency suite. E2E is added in M3/M4. |

## 7. Deployment plan

- **Environments:** local (Supabase CLI), staging, production. Each has its own Supabase project, WhatsApp test/prod number and Turnstile keys (TD §2.3).
- **Frontend:** Cloudflare Pages connected to GitHub. Preview deploys per PR; `main` deploys to staging; tagged releases go to production. Build command `npm run build`, output `dist/`.
- **Backend:** `supabase db push` and `supabase functions deploy` from CI with environment-scoped secrets. Migrations are forward-only.
- **Headers:** `public/_headers`. Extend the CSP `connect-src` with the Supabase URL/WSS and add Turnstile in M3/M4.
- **Not GitHub Pages:** it cannot set response headers or SPA rewrites (TD issue 10).

## 8. Milestone 0 deliverables

```
docs/IMPLEMENTATION-PLAN.md       this document
public/brand/*                    exact brand-kit files (byte-identical, tested)
public/_headers, public/_redirects Cloudflare Pages config
src/styles/index.css              Tailwind v4 theme = brand tokens
src/i18n/                         config, detection, typed locales (en/fr/ar), document dir/lang
src/components/ui/                Button, Input, Card, Badge, Dialog, Spinner, Loading/Empty/Error states, icons
src/components/brand/             Logo (exact files), Tagline (localised text)
src/components/layout/            AppShell, SiteHeader (responsive nav + mobile menu), SiteFooter, LanguageSwitcher
src/pages/                        Landing, Placeholder (shop/ticket/barber), NotFound, RouteError, DesignSystem (dev only)
src/app/routes.tsx                route map
```

Routes: `/`, `/s/:slug` (provisional), `/t`, `/barber/login`, `/barber`, `/dev/ui` (dev only), and a 404 for everything else. Feature routes show an honest "coming soon" state. They call no backend and contain no fake data.

## 9. Blockers to resolve before database implementation (Milestone 1)

| # | Blocker | Impact | Suggested resolution |
|---|---|---|---|
| B-1 | **PRD v1.0 is missing from the repo.** | Ticket states, consent wording, retention and estimate rules can't be checked against the original. Risk of building on paraphrase. | Add the PRD (Markdown or docx) under `docs/`. |
| ~~B-2~~ | **Resolved:** the missing TD §8 was written as [`RPC-SPEC.md`](RPC-SPEC.md) and **approved** (all §9 defaults accepted). | — | — |
| ~~B-3~~ | **Resolved (TD approved):** the MVP ships without phone verification. Mitigations are Turnstile, rate limits, the per-shop cap and utility-only templates. `shop_settings.require_phone_verification` exists and defaults to `false`; inbound-WhatsApp verification is the next step after the MVP. | — | — |
| ~~B-4~~ | **Resolved:** TD v1 is approved as written, including the 14 PRD changes (status `expired`, extra transitions, `shop_settings`, HMAC tokens, `reveal_phone`, 30-day anonymisation, ticket-number ordering, and the rest). The TD state machine (§4.4) is authoritative. | — | — |
| ~~B-5~~ | **Resolved locally (M1):** an anonymous supabase-js client receives the public `qs:<session>` broadcast from `realtime.send(..., private => false)`. The payload is `{v, id}` (`id` is Realtime's message id), and the ping arrives only after commit. **Re-check once on the hosted staging project**, whose Realtime settings may restrict public channels. | — | — |
| B-6 | **Legal: Law 09-08 / CNDP.** | The consent text and the 30-day retention it promises. | **M4 ships a DRAFT consent text** (`draft-2026-11`, in AR/FR/EN, `src/features/customer/consent.ts`). **Must be approved by a Moroccan lawyer before launch.** Bump the version when the wording changes. Since 28 Nov 2026 (`draft-2026-11b`) it is a *layered* notice: a short checkbox label plus the full text one tap away; the lawyer must approve both layers together. Since 15 Dec 2026 (`draft-2026-12`, D-27) it follows the CNDP's model notice and names SAFF as the controller. |
| B-7 | **Meta business verification (WhatsApp).** | On 22 Nov 2026 the staging test WABA (`1592839862530624`) was found **restricted, permanently, until the business is verified**. Every send fails with error `131031` ("Business Account locked"), test messages included. Tickets are unaffected: sends fail, retry and stop, as designed. | Register the business (company or auto-entrepreneur), choose the domain (D-04) and publish a site showing the business name, then complete Meta business verification. Until then, WhatsApp can only be tested with the offline Meta double (local and CI E2E). |

## 10. Unresolved technical / product decisions

| ID | Decision | Current state | Needed by |
|---|---|---|---|
| D-01 | Approve TD v1 in full (see B-4) | **Approved 19 Nov 2026** | — |
| D-16 | Approve RPC-SPEC (TD §8) | **Approved 19 Nov 2026** | — |
| D-17 | **SAFF team admin console** (`/admin`) instead of creating shops and accounts in the Supabase dashboard. Admins: listed in `platform_admins` (initially the founder only); two-factor (authenticator app) required; accounts get a **temporary password shown once**, which must be replaced at first sign in; every admin change is in an append-only audit log; admins never see customer data. | **Approved 22 Nov 2026** (§18) | — |
| D-02 | **Permanent QR URL format** | **Decided 19 Nov 2026: `/s/<slug>`.** Slugs are immutable, enforced by a database trigger (migration `20261119230100`, pgTAP 10). | — |
| D-03 | Phone verification in MVP (B-3) | **No** (flag off; TD issue 6) | — |
| D-04 | Production domain | **Not decided (20 Nov 2026).** Configurable via `VITE_PUBLIC_APP_URL`; QR posters are watermarked and printing is disabled until it is a public https origin. | Before printing QR codes |
| D-05 | Default UI language. TD defaults shops to `fr`; the app falls back to `fr` when neither the stored choice nor the browser language matches. | `fr` | M3 |
| D-06 | Ticket page language | **Decided: the ticket's language** (the one the customer joined with); the customer can still switch. | — |
| D-07 | **Brand: localised lockups.** The kit's primary SVG embeds the English tagline, and there is no Arabic lockup (صفّ) or wordmark-only file, although the showcase image shows them. The AR/FR UI currently uses the English lockup in the hero, the symbol in compact places, and the localised tagline as live text. **28 Nov 2026: Arabic lockups made in-house and approved** (`logos/saff-primary-ar.svg`, `logos/saff-stacked-ar.svg`; official symbol unchanged, صفّ and tagline in IBM Plex Sans Arabic outlines; `scripts/build-arabic-logos.py`). The Arabic interface shows the Arabic lockup automatically. | **Resolved** | — |
| D-08 | **Brand: French tagline.** The kit gives only EN and AR. "Votre tour. À votre rythme." | **Approved 28 Nov 2026** | — |
| D-09 | **Brand: error colour.** The kit defines no functional colour for errors. A provisional `--color-danger: #FF6B6B` is used only for validation and errors, always with an icon and text. | Needs approval | M3 |
| D-10 | **Brand: token naming.** The user brief lists 6 colours. The kit's tokens also include Graphite `#777B84` (used inside the logo), which is kept as a supporting token. | Kept | — |
| D-18 | **Brand v2 rebrand (5 Dec 2026).** New "Shadda Queue" symbol and drawn wordmark by a designer; colours kept (lime/midnight) with a stricter system; rounded shapes; Darija-first lines. Applied as a style-only change: tokens mapped onto the existing Tailwind names, logos served byte-identical from the kit (hash test), landing page rebuilt from the reference in FR/AR/EN, ticket rebuilt as the perforated ticket with the queue graphic, brand loader in React (CSP-safe). Kept from our code: self-hosted fonts via fontsource (same families), the language picker (44 px), 44 px minimum targets (the kit's 40 px small button raised). Darija and new FR/AR copy need a native-speaker review. Supersedes D-07 and D-08's visual files. | **Done** | — |
| D-19 | **Per-barber queues (5 Dec 2026).** One shop, one QR code, one queue line per barber who opened his queue (`queue_lines`, `tickets.line_id`). With 2+ open lines the customer chooses a barber; with one, he joins it directly (no picker). Ticket numbers stay shop-wide; position, "now serving" and the estimate are per line. One called and one in-service ticket per line. A barber acts only on his own line's tickets; an owner on all. Only an owner closes or reopens the shop day, which closes every line. A barber who leaves closes his line and moves his waiting customers to an open colleague (they keep their number); the owner can do it for him. The name customers see is the staff profile name (set by the SAFF admin at account creation, by the barber in Settings, or asked the first time he opens his queue). Legacy tickets without a line keep the session-wide rules. Tests: pgTAP file 18, concurrency 6b (two barbers call at once), E2E `barbers.spec.ts`. | **Done** | — |
| D-20 | **Per-barber ticket numbers (6 Dec 2026).** Pilot feedback: with one shop-wide count, the first customer of a free barber could hold "009", which is confusing. Each barber's line gets a letter (first Latin letter of his name, else the first free letter; unique per shop day) and its own count, so customers see "S-001" for Simo and "A-001" for Assila (`queue_lines.code`, `queue_lines.last_number`, `tickets.ticket_code`, set by triggers). `ticket_number` stays the internal shop-wide sequence: it orders every line, gives a moved customer his place by join order, and stays unique. Moved customers keep their label. Shown on the ticket, the barber screen, the owner overview and in WhatsApp messages. Tests: pgTAP file 19, E2E updated. | **Done** | — |
| D-21 | **One WhatsApp message per customer (7 Dec 2026).** Meta charges every template message (Morocco ≈ 0.23 MAD, utility). Joining no longer sends `ticket_created`: the customer already has the ticket on screen. The paid message is `turn_approaching`, sent on CALL NEXT. Still sent because the customer has no other way to get them: a re-sent link (duplicate join, at most every 10 minutes, or a barber-issued new link) and `queue_closed` when the shop closes with him waiting (removed by D-24). Halves the cost per customer; prepares per-barber monthly limits (pricing: Basic / Plus). Migration `20261207100100_whatsapp_turn_only.sql`; pgTAP 07 and E2E `whatsapp.spec.ts` updated. | **Done** | — |
| D-22 | **Monthly WhatsApp limit per shop (7 Dec 2026).** Plans priced per barber: Basic (no WhatsApp) and Plus (300 messages per paid barber per month); packs of 100 add to the current month. Checked in the database when a message is queued (`app.enqueue_notification`), atomically, so Meta's bill per shop can never exceed what its plan covers; held-back messages stay in the outbox as `suppressed` (`quota_reached` / `plan_basic`). The SAFF team sets plan, paid barbers and packs per shop, and the price per message and messages per barber once for all shops (console, audited); the console shows each shop's messages and cost in MAD. Owners see their messages and limit in Settings (no costs), warned from 80%. New shops start on Plus with a 30-day trial date (enforcement comes with billing). Migration `20261207200100_whatsapp_limits.sql`; pgTAP 20, a concurrency case, E2E `plans.spec.ts`. | **Done** | — |
| D-23 | **Billing by hand (7 Dec 2026).** Each shop has a "paid until" date (30-day trial for new shops). The SAFF team records cash and bank-transfer payments (1, 3, 6 or 12 months; amount; method) in the console, which extend the date from its end, or from today if it already ended, and keep a history. The owner's dashboard reminds him from 5 days before the end. 7 days after it, a Plus shop gets no more WhatsApp messages until a payment is recorded; the queue never stops, so customers are not punished. Status is computed from the date (no job), so a payment takes effect at once. Basic stays free. Online card payment (CMI or a licensed provider) comes later, around 30 shops. Migration `20261207300100_billing.sql`; pgTAP 21, E2E `billing.spec.ts`. | **Done** | — |
| D-24 | **WhatsApp only when called, and "Needs attention" (7 Dec 2026).** Closing the day no longer sends `queue_closed` to every waiting customer (their ticket page shows it). A customer now gets a WhatsApp message only when a barber calls them or re-sends their link, so fake tickets cost nothing: the barber removes them, and closing the day expires the rest silently. The QR code stays permanent (D-02): with no message per join, rotating it is not worth reprinting posters. The console Overview lists shops with at least 30 tickets or WhatsApp messages today and 3 × their usual day (average of the last 28 days they opened): fake tickets, or a barber calling again and again. Computed on request, no job. Migration `20261207400100_attention.sql`; pgTAP 05 and 22, E2E `attention.spec.ts`. | **Done** | — |
| D-25 | **Free trials and the owner's monthly summary (12 Dec 2026).** A shop is on trial until its first recorded payment; the trial ends on its paid-until date (30 days for a new shop). The console Overview lists shops on trial, ending soonest first, with the owner's email, the shop phone and their use over the last 7 days (days open, customers served), so the team knows whom to call; badges say "Free trial" / "Trial ended", and the owner's reminder speaks of the trial. Owners get a Summary tab: customers served, average wait (joining → start of the haircut), days open, no-shows, cancellations, WhatsApp messages and per-barber numbers for any of the last 12 months, next to the month before. Computed on request; no customer data. The separate `trial_ends_at` is no longer shown (paid-until is the single date). Migration `20261212100100_trials_summary.sql`; pgTAP 23, E2E `summary.spec.ts`. | **Done** | — |
| D-26 | **Free web push for "your turn" (12 Dec 2026).** The ticket page's "Alert me" button also subscribes the phone to web push (service worker `public/sw.js`). When a barber calls a customer who turned it on, a push goes out instead of the WhatsApp message, on any plan (so Basic shops can notify customers too) and outside the monthly limit. If it cannot be delivered, the WhatsApp message is sent at once (within plan and limit). Android works in the browser; iPhone only once SAFF is added to the home screen (iOS 16.4+), which the page explains. Encryption and VAPID are implemented with WebCrypto only (no third-party package); endpoints are restricted to the browsers' push services (no request forgery). Keys per environment via `npm run push:keys` (DEPLOYMENT.md). Migration `20261212200100_web_push.sql`; pgTAP 24, unit tests for encryption (independent decryption), VAPID and the endpoint allowlist, E2E `push.spec.ts` with an offline push-service double. | **Done** | — |
| D-27 | **CNDP filing: SAFF is the controller (15 Dec 2026).** The CNDP replied that SAFF must notify its processing: a *déclaration normale* under Délibération 32-2015 (*gestion des clients*, form F214, no CIN collected) and a transfer request (Délibération 236-2015, form F118: the United States is not on its adequate-country list). SAFF declares once as the data controller for all shops; the privacy policy and the join-form notice now say so and follow the CNDP's model notice (controller, purpose, recipients in Morocco and abroad, CNDP number, rights contact). Consent text `draft-2026-12`, legal version `2026-12-15`. Ready-to-copy answers: `docs/legal/CNDP-FILE.md`. Filing needs the business registration (signing power). | **Prepared** (to file) | Business registration; lawyer review |
