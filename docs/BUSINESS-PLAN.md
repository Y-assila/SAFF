# SAFF — Business plan (draft, saved 28 Nov 2026)

How SAFF makes money, how it grows to other businesses, and how the risks are handled.
Companion to `docs/LAUNCH-PLAN.md`. Prices and Meta rates are estimates to confirm with the pilot and Meta's pricing page.

## 1. Plans barbers will actually pay for

**Value in their own money:** a haircut is 30–50 MAD. Keeping **one** customer a day who would have walked away = 900–1,500 MAD a month. **99 MAD = 2–3 haircuts a month.** This is the line for the demo.

| Plan | Price | Includes | Purpose |
|---|---|---|---|
| **Free** | 0 MAD, forever | 1 barber, queue + QR + live ticket, "Powered by SAFF" | Easy adoption; SAFF seen everywhere |
| **Pro** | 99 MAD/month | WhatsApp "your turn is close", several barbers, monthly stats, custom poster | The real need: customers come back on time |
| **Pro yearly** | 990 MAD/year | Pro, 2 months free | Cash upfront, fewer cancellations |
| **Chain** | 79 MAD/month per shop | Several shops, one central dashboard | Groups and franchises |

What makes them pay:
- **Founding shops:** first 20 shops get 3 months free, then **49 MAD/month locked for life** (users, testimonials, feedback).
- **WhatsApp is the paid feature** (what they value most, and the only real running cost).
- **Monthly value report on WhatsApp:** "This month SAFF handled 312 customers for you."
- **Referral:** a shop that brings another gets 1 free month, both sides.
- **No contract, cancel anytime** (trust).
- **Simple payment:** cash collected monthly, Cash Plus / Wafacash, bank transfer; card (CMI) later.

The pilot sets the real price: ask the first shops what they would pay.

## 2. One platform for every business type (no "twins")

- **One shared core:** queue engine, tickets, QR, WhatsApp, admin console, security, legal.
- **Each business has a type** (barbershop, salon, car wash, clinic…) that sets the **vocabulary** ("barber" → "doctor", "desk"), the **defaults** (service time, grace period) and the **features** (several queues, party size, TV "now serving" screen).
- **One brand, SAFF / صفّ**, with marketing pages per sector (`joinsaff.app/barbers`, `joinsaff.app/clinics`).
- **Only exception:** health data (clinics) is more sensitive under Law 09-08; that sector may get its own database, same app and code.
- Why not twins: every fix and feature would be done several times; impossible to maintain alone.
- To build when the time comes (a few weeks in total): business type field, several queues per business, vocabulary files per sector, TV screen.

Good next sectors (walk-in queues): beauty salons and hammams (almost no change), phone repair and opticians, car washes and mechanics, restaurants (waitlist with party size), labs and clinics (several queues, stricter data), telecom agencies and banks (several desks, TV screen). Public administration much later.

## 3. Long-term vision in phases

| Phase | When | Goal | Signal to move on |
|---|---|---|---|
| 1. Prove | 0–6 months | Barbershops, one city | 30–50 paying shops, 80% still active after 3 months |
| 2. Grow | 6–18 months | All of Morocco, barbers + beauty salons; several barbers per shop; TV screen; appointments | 300+ shops; first hire (field sales) |
| 3. Widen | 18–36 months | Labs/clinics, car washes; **customer app with a live wait-time map** | Customers find shops through SAFF |
| 4. Region | 3+ years | North Africa and the Middle East (Arabic-first, WhatsApp-first) | Local partners or resellers |

Weekly numbers (mostly already in the admin console): active shops, tickets per day, cancellations, monthly revenue, WhatsApp cost per shop.
Edge: **صفّ literally means "queue"** in Arabic; global competitors (Qminder, Waitwhile) are expensive, English-first, not WhatsApp-first.

## 4. Real risks and how they are handled

| Risk | Early sign | What we do |
|---|---|---|
| Barbers won't pay | Pilot hesitates on price | Free plan, founding offer, value report, WhatsApp as the paid feature |
| Barber stops using it | Few tickets/day in the console | First day on site; weekly check; call quiet shops; WhatsApp support line |
| WhatsApp too expensive | Cost per shop rises | 3-level flow (§5), WhatsApp in paid plans with a quota, live ticket as default |
| Collecting money | Late payments | Yearly prepayment discount, mobile payments, later a collector |
| Copycats | A competitor appears | Speed, local relationships, the صفّ brand, OMPIC trademark |
| Technical outage | Monitoring alert | Backups, monitoring, paper fallback explained to barbers |
| Legal | CNDP or customer question | CNDP declaration, minimal data, privacy-requests tool (built) |
| Founder exhaustion | Too much at once | One city, one sector; build only on real demand; automate |

**Golden rule:** the pilot decides prices, features and the next sector.

## 5. WhatsApp: costs and the 3-level flow

**Meta pricing (since July 2025, per message):** utility messages (ticket link, "your turn is close") are paid per delivered message; **messages within 24 h after the customer writes are free** (no template needed); marketing is more expensive and never used. Price depends on the customer's country; estimate for Morocco ≈ **0.04–0.10 MAD per utility message** (confirm on https://developers.facebook.com/docs/whatsapp/pricing).
Today SAFF sends 2 messages per customer → a shop with 780 customers/month ≈ **60–155 MAD/month**, too much for a 99 MAD plan. Hence:

**Level 1 — the customer writes first (free).** After joining, the ticket page shows **"📲 Get your turn alert on WhatsApp"** with one honest line ("send us one message and we'll warn you when your turn comes"). It opens WhatsApp with a ready message (`SAFF · <shop> · ticket 017`, never the private link). Sending it opens the free 24 h window: every message for that ticket is free.

**Level 2 — one paid message with a button.** If nothing arrives after a few minutes, SAFF sends the ticket link once, with a reply button **"✅ Notify me here"**. Tapping it is a customer message → the free window opens → the "your turn" message is free. Cost: 1 message instead of 2.

**Level 3 — as today.** If neither happened, the "your turn is close" message goes out normally (paid). Everyone is still alerted.

Guiding, not tricking: the button has a real purpose (consent to alerts here), the benefit is explained, nothing is mandatory, nobody loses their alert, and only ticket messages are ever sent.
Estimate: if 50% write first and 30% tap the button, WhatsApp cost drops by ~70–75%.

**Free backups next to WhatsApp:** web notifications (Android; iPhone only from the home screen) and the live ticket with sound and vibration when the turn approaches.
**Never:** automating personal WhatsApp / WhatsApp Web / unofficial "free API" tools (against Meta's rules, numbers get banned, ruled out from the start).

**End-of-conversation rules (WhatsApp is an alert channel, not a chat):**
- When the ticket ends (completed, cancelled, skipped, expired), SAFF sends nothing more. Optional short "thanks" only if the free window is still open.
- If the customer writes later, SAFF answers **once, automatically, for free**: "This number only sends queue alerts. Scan the QR code in the shop to join again; for anything else, contact the shop." At most once per 24 h per number; no human support on this number.
- Customer messages are used only to match the ticket or the button; their text is not stored.
- SAFF only writes during an active ticket; never promotions, never "come back" messages.

**To build before the pilot (after Meta verification, B-7):** the WhatsApp button and ready message on the ticket page; inbound messages in `whatsapp-webhook` (ticket code, button reply); the free-window end time per ticket; the dispatcher choosing free vs paid automatically; the ticket template with the "Notify me here" button (Meta approval); the one-time auto-reply; tests for all three levels.
