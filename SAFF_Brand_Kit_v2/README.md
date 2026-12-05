# SAFF صفّ — Brand v2.0 developer handoff

**Date:** 5 Dec 2026 · **Owner:** Yassine · **Applies to:** joinsaff.app (staging.joinsaff.app), the customer ticket page, the barber dashboard, WhatsApp messages.

The name and the product stay the same. What changes: a new logo (the **Shadda Queue** symbol + a drawn **SAFF** wordmark), a stricter colour system, rounded shapes everywhere, and Darija-first copy.

Open `05-website/index.html` in a browser first. It is the reference for how the new site should look.

---

## 1. What's in this package

| Folder | What | Use it for |
|---|---|---|
| `01-logo/svg` | 25 logo files: 5 shapes × 5 colourways | Use SVG wherever you can |
| `01-logo/png` | The same files as transparent PNGs (1000 / 2400 px wide; symbol 512 / 1024) | Email, docs, places that can't take SVG |
| `01-logo/pdf` | The same files as vector PDF | Print, sending to printers |
| `02-icons` | favicon (.ico + .svg), apple-touch-icon, PWA icons + maskable, app-store 1024, WhatsApp & Instagram profile pictures, OG share image, `site.webmanifest` | `<head>`, app stores, social profiles |
| `03-animation` | Animated SVG loader and intro (+ preview page) | Loading / download screens, splash |
| `04-design-tokens` | `tokens.css`, `tokens.json`, `tailwind.preset.js`, self-hosted fonts (OFL licensed) | Your styles |
| `05-website` | The redesigned landing page, with every asset wired in | Reference build; can be deployed as-is |

### Logo shapes and colourways

Shapes: `lockup-horizontal` (default), `lockup-horizontal-arabic-first` (Arabic pages), `lockup-stacked` (square spaces), `wordmark`, `symbol`.

| Colourway | Looks like | Use on |
|---|---|---|
| `white` | White + lime bar, transparent | Midnight / dark backgrounds (**default for the site**) |
| `midnight` | All midnight, transparent | White, paper or lime backgrounds |
| `white-mono` | All white, transparent | Photos, one-colour print |
| `on-midnight` | Same as `white`, with midnight background | Avatars, quick use |
| `on-lime` | Midnight on lime background | Loud moments, stickers |

The lime bar is never shown on white: lime on white has no contrast. On light backgrounds use `midnight`.

---

## 2. Do this, in order

1. **Fonts and tokens.** Copy `04-design-tokens/fonts/` and `tokens.css` into the project and load `tokens.css` globally. If you use Tailwind, add `tailwind.preset.js` to `presets`. Remove the Google Fonts request: fonts are now self-hosted.
2. **Swap the logo.** Remove the old logo (the three people icons with the old wordmark) everywhere: header, footer, barber login, dashboard, ticket page, emails. Use `saff-lockup-horizontal-white.svg`, or the inline SVG from `05-website/index.html` (header markup). Arabic pages use `…arabic-first…`.
3. **Head tags.** Replace favicons and add the manifest and OG tags. Copy the block from `05-website/index.html` `<head>` and put all files from `02-icons/` at the site root.
4. **Landing page.** Rebuild the sections to match `05-website/index.html`. The section order and the existing product copy are unchanged; the specs are in section 3.
5. **Loader.** Use `03-animation/saff-loader-on-dark.svg` for page and ticket loading states and inside buttons while submitting (`saff-loader-mono.svg` on lime buttons).
6. **Customer ticket page and barber dashboard.** Apply the same tokens: ticket number in `ticket-number` style and lime, queue graphic (section 3), rounded cards.
7. **Arabic and French.** Arabic pages need `dir="rtl"`, the Arabic-first lockup, and `--saff-font-arabic` for all text. The page already ships language switching; the new copy for AR/FR is still to come (see section 6).

---

## 3. Specs

### Colour (use the tokens, never raw hex in components)

| Token | Dark (default) | Light | Rule |
|---|---|---|---|
| `--saff-lime` | #A6FF00 | #A6FF00 | One lime moment per screen: primary CTA, ticket number, the "you" bar |
| `--saff-on-lime` | #0B0B0F | #0B0B0F | Anything on lime |
| `--saff-surface` | #0B0B0F | #F5F5F5 | Page background |
| `--saff-surface-raised` | #14151B | #FFFFFF | Cards |
| `--saff-ink` | #F5F5F5 | #0B0B0F | Text |
| `--saff-muted` | #9A9EA7 | #5B5F68 | Secondary text (passes 4.5:1) |
| `--saff-graphite` | #777B84 | #777B84 | Queue bars of people waiting; **never small text** (fails 4.5:1) |
| `--saff-border` | #1E1F26 | #DCDDE2 | Hairlines |
| `--saff-lime-ink` | #A6FF00 | #3D6600 | Lime as text or links. On paper it must be the deep green |

No gradients, no glows, no drop shadows. The old hero glow behind the ticket goes away.

### Type

Plus Jakarta Sans (Latin) and IBM Plex Sans Arabic (Arabic/Darija). The classes are in `tokens.css`.

| Style | Spec | Where |
|---|---|---|
| `saff-display` | 800, 44–84 px fluid, line-height .95, −4.5% | H1 |
| `saff-ar-display` | Arabic 700, 40–76 px fluid, 1.15 | Darija line above the H1, in lime |
| `saff-headline` | 800, 32/36, −2% | H2 on cards |
| H2 (section) | 800, 36–56 px fluid, 1.0, −3.5% | Section titles |
| `saff-body` | 400, 16/24 | Body |
| `saff-label` | 700, 13/16, +10%, uppercase | Eyebrows, ticket fields |
| `saff-ticket-number` | 800, 104 px, −5%, **tabular figures** | Ticket numbers everywhere |

### Shape and spacing

- Radius: buttons and pills `999px`; cards `24px`; inner cards `20px`; small chips `16px`. No square corners.
- Container: `max-width: 1200px`, side padding `24px`. Section padding `96px` (72 on mobile).
- Grid gaps: 16 between step cards, 56 between hero columns.

### Components (all in `05-website/index.html`)

**Buttons.** Height 48 (40 for small), full pill, weight 800 at 15 px.
- Primary: lime background, midnight text, hover `#B8FF33`.
- Secondary: `surface-raised` background, 1 px border, ink text.
- On a lime section: midnight background, lime text.
- Focus ring on everything: `3px solid lime`, offset 3 px.

**Queue graphic** (the signature element; reuse it for progress, empty states and loaders):
- A row of pills, 22×44 px, gap 8, `graphite` for people waiting.
- The user's pill is lime, with an extra 12 px gap to the left, raised 12 px.
- It may hop gently (`translateY(-6px)`, 2.4 s loop), and must stop when `prefers-reduced-motion` is set.

**Ticket card:**
- Raised outer card, radius 28, padding 10.
- Inner midnight card, radius 20, with a dashed perforation (2 px, `#2C2E36`) and two 28 px notch circles in the outer card's colour on each end.
- Top: label row, number (`ticket-number`, lime), name.
- Bottom: queue graphic, then two facts (people ahead, status).

**Step cards:** raised, radius 24, padding 28, minimum height 260. A mini queue counter at the top (12×28 pills, filled = steps done). Title 22/800, body muted, one Darija line right-aligned. **The last step is a lime card.**

**Dashboard preview:** an "In service" block on midnight with the primary CTA "Call next · 018". Queue rows are separated by hairlines, ticket numbers in tabular figures, the next ticket in lime. The row must wrap on mobile.

### Motion

- Use `--saff-ease-out` for UI transitions (240 ms) and `--saff-ease-bounce` for playful pops (the lime bar).
- Loader: 1.6 s loop. Intro: about 1.2 s, plays once.
- Everything respects `prefers-reduced-motion`.

### Logo usage

- Minimum size: symbol 16 px; wordmark 42 px wide; horizontal lockup 120 px wide.
- Clear space: one bar width (about 20% of the symbol height) on all sides.
- Don't recolour, stretch, outline, rotate, add effects, or put the lime bar on white.

---

## 4. Accessibility checklist

- Text contrast passes 4.5:1 in both themes with the tokens above. Never use graphite for small text.
- Touch targets are at least 44 px (the language buttons are 36 px tall inside a 42 px pill; keep them that size or larger).
- Decorative SVGs get `aria-hidden="true"`; the logo link has `aria-label="SAFF صفّ home"`.
- Arabic text blocks carry `lang="ar"` and `dir="rtl"`.
- The skip link stays.

## 5. What's new on the landing page vs staging

- The new logo in the header and footer, plus favicon, manifest and OG tags
- A Darija hero line «دورك… فوقتك» above the H1
- Trust row under the CTAs: No app to download · No account · Free for customers
- The ticket became a perforated ticket with the queue graphic, with no glow
- Step cards got the queue counter, a Darija line each, and a lime last step
- The privacy block got an icon tile and a button linking to /privacy
- **A new closing section**, "Bring SAFF to your shop". Its **Get set up** button needs the real link (contact form or WhatsApp `https://wa.me/<number>`)
- The footer adds @joinsaff

## 6. Open items (not developer blockers, but don't ship without them)

- The Darija copy needs a native-speaker review before going live.
- Arabic and French versions of all new copy.
- The real link for the Get set up button.
- The language switcher in the reference page only toggles its own state; wire it to your i18n routes.
- The Arabic wordmark صفّ is outlined from IBM Plex Sans Arabic Bold; a custom drawn version may replace it later. File names will stay the same.
- The full brand canvas (Instagram templates, WhatsApp ticket, window sticker) and the design system live in Claude. Ask Yassine for access.
