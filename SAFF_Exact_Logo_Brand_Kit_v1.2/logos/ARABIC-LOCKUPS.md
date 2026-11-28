# Arabic lockups (added 28 Nov 2026, approved: decision D-07)

| File | What |
|---|---|
| `saff-primary-ar.svg` | Horizontal Arabic lockup: the colour queue symbol, صفّ, and the tagline «دورك، في الوقت المناسب لك.» («دورك،» in Signal Lime) |
| `saff-stacked-ar.svg` | Stacked: the monochrome symbol above صفّ |

How they are made (`scripts/build-arabic-logos.py`):
- the queue symbol is this kit's own artwork (`saff-symbol.svg`, `saff-symbol-monochrome.svg`), embedded **unchanged**;
- صفّ and the tagline are set in **IBM Plex Sans Arabic** (Bold for the wordmark, Medium for the tagline; the approved Arabic typeface, SIL OFL 1.1), shaped with HarfBuzz and converted to outlines, so the files need no font;
- layout follows the brand showcase: wordmark and tagline the same width, together the height of the symbol.

The same rules apply as for every logo: never redraw, recolour, stretch or mirror; regenerate with the script, never edit by hand. The served copies in `public/brand/` are checked byte for byte against these files.
