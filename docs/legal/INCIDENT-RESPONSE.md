# SAFF — Data breach and security incident plan

*1 Dec 2026. Short on purpose: in an incident, follow the steps in order. Not legal advice: check the CNDP's current guidance (www.cndp.ma) when it happens.*

## What counts as an incident
Anything that may expose, change or destroy personal data, or block the service. For example: a leaked secret or password, an account used by someone else, customer names or numbers visible where they should not be, a lost or stolen phone that is signed in to SAFF, a provider (Supabase, Cloudflare, Meta, GitHub) announcing a breach, or the database deleted by mistake.

## The steps

**1. Contain (first hour)**
| Situation | Action |
|---|---|
| A barber account is misused, or a signed-in phone is lost | Console → shop → account → **Disable**, then **Reset password**. Sessions already open end within 1 hour. |
| A SAFF admin account is misused | Remove it from `platform_admins` (OPERATIONS.md), reset its password, remove its authenticator. |
| A secret leaked (service-role key, `TICKET_HMAC_SECRET_V1`, `RATE_LIMIT_PEPPER`, `DISPATCH_SECRET`, WhatsApp token, Cloudflare or GitHub token) | Rotate it now in the provider, update the Supabase secret or the GitHub secret, redeploy. Rotating `TICKET_HMAC_SECRET_V1` ends every open ticket link (customers rejoin). |
| Data visible where it should not be (a bug) | Pause the affected shops' queues, or roll back to the previous deploy (Actions → Deploy with the previous commit). |
| The database is damaged or deleted | Stop deploys; restore from the newest encrypted backup (OPERATIONS.md, "Backups and restore"). |

**2. Write it down (same day)**
In a private note: when it started and was found, what happened, which data (names, numbers, how many people, which shops), who could have seen it, what you did. Keep screenshots and log extracts. Do not copy customers' numbers into the note.

**3. Assess the risk (within 1–2 days)**
- What data: name and phone number only (SAFF stores nothing more sensitive).
- How many people and shops.
- Was it really seen or taken, or only possibly exposed? Was it encrypted (backups are)?
- Can it harm people (spam, harassment, someone learning where a person was)?

**4. Inform**
- **CNDP:** inform it promptly when personal data may have been exposed, with the facts from step 2 and what you did. Law 09-08 sets security duties (articles 23–24); check on www.cndp.ma whether a specific notification form or deadline applies when it happens.
- **Shops concerned:** tell the owners what happened and what it means for their customers.
- **Customers concerned:** when there is a real risk for them, tell them plainly (template below), by WhatsApp or through the shop.
- **Providers:** if the cause is on their side, open a ticket with them.

**5. Fix and learn (within 1–2 weeks)**
Fix the cause, add a test that would have caught it, and update `docs/SECURITY-REVIEW.md` with what happened and what changed.

## Message to customers (template)
**FR:** « Bonjour, ici SAFF, la file d'attente du salon [nom]. Le [date], un incident a pu exposer votre prénom et votre numéro de téléphone. [Ce qui s'est passé, en une phrase.] Nous avons [mesure prise]. Vous n'avez rien à faire. Pour toute question : contact@joinsaff.app. Nous sommes désolés. »

**AR:** «السلام عليكم، معكم صفّ، طابور صالون [الاسم]. في [التاريخ]، يمكن أن يكون حادث قد كشف اسمك ورقم هاتفك. [ما حدث في جملة واحدة.] قمنا بـ[الإجراء]. لا تحتاج إلى فعل أي شيء. لأي سؤال: contact@joinsaff.app. نعتذر لكم.»

## Contacts to keep at hand
SAFF contact: contact@joinsaff.app · CNDP: www.cndp.ma · Supabase, Cloudflare, Meta, GitHub support: from each dashboard.
