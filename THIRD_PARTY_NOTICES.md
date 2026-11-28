# Third-party notices

What the SAFF web app ships to browsers, and under which licence. The same list is published at
`/licenses/THIRD-PARTY-NOTICES.txt`, with the font licences next to it.

| Component | Version | Licence | Obligation |
|---|---|---|---|
| Plus Jakarta Sans (variable) | 5.3.0 | SIL OFL 1.1 | Ship the licence with the font files: `public/licenses/OFL-Plus-Jakarta-Sans.txt` |
| IBM Plex Sans Arabic | 5.3.0 | SIL OFL 1.1 | Same: `public/licenses/OFL-IBM-Plex-Sans-Arabic.txt` |
| react, react-dom | 19.3.1 | MIT | Keep copyright notices (kept in the bundled code) |
| react-router | 8.5.2 | MIT | Same |
| @tanstack/react-query | 5.108.1 | MIT | Same |
| @supabase/supabase-js | 2.119.2 | MIT | Same |
| i18next, react-i18next | 27.2.2, 18.0.3 | MIT | Same |
| libphonenumber-js | 1.12.10 | MIT (metadata from Google libphonenumber, Apache-2.0) | Same; also vendored in `supabase/functions/_vendor` |
| qrcode-generator | 2.0.4 | MIT | Same |

Development-only tools (Vite, Tailwind, Vitest, Playwright, oxlint, Supabase CLI) are not shipped.
`.claude/skills/apple-design` (Emil Kowalski, MIT) is design guidance for development, not shipped.

No dependency is under a copyleft licence (GPL, AGPL) that would require publishing SAFF's source code.

**Keep current:** after changing dependencies, run
`node -e "const p=require('./package.json');for(const d of Object.keys(p.dependencies)){const m=require('./node_modules/'+d+'/package.json');console.log(d,m.version,m.license)}"`
and update both files.
