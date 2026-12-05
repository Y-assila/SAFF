# SAFF — Launch plan (saved 28 Nov 2026)

Where we stopped, what is decided, and what comes next, so the work can resume at any time.
See also `docs/BUSINESS-PLAN.md` (plans and pricing, one platform for every business type, vision, risks, WhatsApp costs and the 3-level flow).
Not legal advice: nobody in this project is a lawyer; double-check with official sources (CNDP, OMPIC, auto-entrepreneur portal).

## 1. Where the project is

| Area | Status |
|---|---|
| App (customer, barber, admin console) | ✅ Built, tested, on staging: **https://staging.joinsaff.app** |
| Design (Apple clarity + Linear dark) | ✅ Every screen redesigned |
| Brand | ✅ French tagline approved (D-08); Arabic logos made and approved (D-07) |
| Legal texts | ✅ Drafts in `src/features/legal/content.ts` (privacy, terms), company details as `[placeholders]` |
| Privacy tools | ✅ Terms acceptance recorded; customer data erasure in the admin console |
| Security | ✅ Security Advisor checked; open items in `docs/SECURITY-REVIEW.md` |
| WhatsApp | ⏳ Blocked until Meta business verification (B-7); the app works without it |
| Domain | ✅ `joinsaff.app` bought 28 Nov 2026 (Cloudflare); `staging.joinsaff.app` connected and tested; email `contact@joinsaff.app` forwards to the owner's inbox |
| Production | ⏳ Not set up yet |

## 2. Decisions taken

- **Domain: `joinsaff.app`** (available on 28 Nov 2026; `saff.app` and the .com options were taken). The brand stays SAFF / صفّ; the domain is only the address. Buy on Cloudflare Registrar: 2–3 years, auto-renew on, WHOIS privacy on.
- **Name check:** WIPO Global Brand Database, "saff": 139 marks worldwide, **none filed in Morocco**; closest software marks are Brazil (Softplan, class 9), Indonesia (class 9), Italy (classes 2, 42), Japan, Australia. Morocco filter for "saff" / "صف": nothing found. The OMPIC site was down; to be checked when filing.
- **Business form:** auto-entrepreneur to start (free); SARL AU later if turnover, partners or big clients require it.
- **No lawyer for now:** everything is done step by step in this project; free help from incubators (Technopark, CRI, Maroc PME, university incubators) and direct questions to the CNDP when unsure; a paid review later when SAFF earns money.
- **Supabase:** Free plan for the pilot (with the nightly encrypted backup, `.github/workflows/backup.yml`, setup in `docs/OPERATIONS.md`), Pro (~$25/month) before more shops.

## 2b. Change of order (29 Nov 2026): pilot first, registration later

- The owner currently has an ANAPEC insertion contract (Idmaj). Whether this allows auto-entrepreneur registration in parallel is **not confirmed**: ask the ANAPEC agency (and check the contract for exclusivity / non-compete clauses) before registering. Fallbacks if not allowed: entreprise individuelle or SARL AU (ask the CRI).
- Decision: **free pilot first** (target: ready by Fri 4 Dec 2026), no money taken, no WhatsApp. **Register when the first barber agrees to pay.** Registration then unlocks Meta verification, CNDP in the business name, OMPIC and billing.
- Pilot kept small (1–2 shops), barbers told it is a test; the CNDP declaration is reviewed before the pilot grows.
- Meta side prepared on 29 Nov 2026: business portfolio "SAFF" with 2FA (admins), domain `joinsaff.app` added; use case for verification will be "Setting up a WhatsApp Business account"; do **not** start verification before the registration papers exist. Do not enable "Remove users with public email domains" (it would remove the only admin).

## 2c. CNDP contact (3 Dec 2026)

- Questions sent through the CNDP's contact form on **3 Dec 2026** (reply expected at `contact@joinsaff.app`, forwarded to the owner's Gmail; check spam): who is the controller, declaring as a natural person under the ANAPEC contract, EU hosting and Meta transfers (declaration or F118 authorisation), F214 or F211, pilot during processing.
- Ready to attach when they answer: `docs/legal/SAFF-presentation-CNDP.pdf`. Visit sheet if needed: `docs/legal/CNDP-VISIT-SHEET.md`.
- Procedure (from official page titles, to confirm on cndp.ma): declaration F214 (simplified) or F211; transfer abroad F118, granted only after the declaration is accepted; answer within 2 months once the file is complete; free.
- If no answer within 2–3 weeks: send again, call, or go to the Rabat office.

## 2d. Meta business verification: rejected (Dec 2026)

- Tried before registration with the owner's name, address and a water bill. Result: **Rejected**, "Meta can't determine that this portfolio belongs to an actual business" (no business registration document).
- Expected; WhatsApp is not needed for the pilot.
- Keep the business portfolio, the verified domain `joinsaff.app` and the WhatsApp app as they are.
- Retry **once**, after registration, with the registration certificate (ICE), a utility bill with the same name and address, and the website showing the same name and ICE. Check the portfolio for a "Request review" / retry date before resubmitting.

## 3. The order (when ready)

1. ✅ **`joinsaff.app` bought** on 28 Nov 2026 (Cloudflare Registrar, 1 year, auto-renew on, WHOIS privacy on; renews around 28 Nov 2027). Same day: email routing for `contact@joinsaff.app`, and **staging connected at `staging.joinsaff.app`** (QR posters printable on staging; tested QR → join → call). The apex `joinsaff.app` stays reserved for production (step 6).
2. **Register as auto-entrepreneur** (free). Check that a software / IT / digital services activity is allowed. Gives the official identity every next step needs.
3. **CNDP declaration** (free, online), in the business's name: data collected, purposes, 30-day retention, access, sub-processors (Supabase EU, Cloudflare, Meta), **transfer outside Morocco**, security measures. Claude prepares every answer to copy.
4. **OMPIC trademark**: logo + "SAFF" + "صفّ", classes **9 and 42** (35 optional), filed online (~1,000–2,500 MAD). Filing in Morocco starts a **6-month priority window** to extend abroad (Madrid system).
5. **Fill the company details** in `COMPANY` (`src/features/legal/content.ts`): legal name, address, contact email (`contact@joinsaff.app`), auto-entrepreneur / ICE number, CNDP number, city for courts.
6. **Production setup** (guided step by step): connect `joinsaff.app` to Cloudflare Pages; production Supabase project; real Turnstile keys; GitHub `production` environment with approval; first admin; nightly backup; monitoring; then the QR posters stop being watermarked.
7. **Pilot**: 1–2 friendly barbershops for 2 weeks, accounts made in the admin console, posters printed (A5), first day on site, fixes as they come.
8. **Meta business verification** → WhatsApp on. Before the pilot, build the **3-level WhatsApp flow** (customer writes first → free; button reply → free; otherwise paid) and the end-of-conversation rules: `docs/BUSINESS-PLAN.md` §5.

## 4. Budget (estimates, Nov 2026)

| Item | Cost |
|---|---|
| CNDP declaration | free |
| Auto-entrepreneur | free (then ~1% of turnover + small quarterly social contribution) |
| OMPIC trademark, 2 classes | ~1,000–2,500 MAD |
| Domain `joinsaff.app` | ~150 MAD/year |
| Supabase | free for the pilot; ~250 MAD/month on Pro |
| Optional paid legal review later | ~3,000–10,000 MAD |
| **Minimum to start** | **~1,200–2,700 MAD** |

## 5. Later: going global

- Already ready: global domain, multi-shop, per-shop time zone, translation files, RTL, WhatsApp worldwide, EU hosting (GDPR-friendly).
- To add when needed (a few days each): phone country per shop (today Morocco only), time zone and language choice when creating a shop, WhatsApp templates per language, payments and currencies.
- Trademark: extend from the Moroccan filing within 6 months via Madrid; "SAFF" is taken in class 9 in Brazil and Indonesia, so a variant or the full logo may be needed there. Decide target countries before the window closes.

## 6. Ready-made guides

- `docs/legal/CNDP-DECLARATION-GUIDE.md`: every answer for the CNDP form (and the key question: who is the data controller).
- `docs/legal/OMPIC-TRADEMARK-GUIDE.md`: what to file, classes 9/42 (35), descriptions, steps, the 6-month priority.
- `docs/pilot/SALES-KIT.md`: pitch, value, offer, objections (FR + Darija), demo, follow-up, visit checklist.
- `docs/pilot/BARBER-GUIDE.md`: SAFF in 5 steps for barbers (FR + Darija), exact button labels.

## 7. Open items to remember

- WhatsApp: Meta verification (B-7) needs the registered business and the domain website.
- Security before launch: proxy hops and CORS check on hosted, monitoring with alerts, Auth settings (password length 10, leaked-password protection if the plan allows) — `docs/SECURITY-REVIEW.md`.
- Native-speaker review of Arabic and French texts.
- Code clean-up (optional): customer page size, shared building blocks — not urgent.
