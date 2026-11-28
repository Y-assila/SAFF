"""
Builds the Arabic SAFF lockups (decision D-07, approved 28 Nov 2026).

- The queue symbol is the brand kit's own artwork, embedded unchanged (saff-symbol.svg for the
  colour lockup, saff-symbol-monochrome.svg for the stacked one): it is never redrawn.
- صفّ and the Arabic tagline are set in IBM Plex Sans Arabic Bold / Medium (the approved Arabic
  typeface, SIL OFL 1.1), shaped with HarfBuzz (correct joining and shadda) and converted to
  vector outlines, so the files need no font and stay sharp at any size.

Usage (dev tool, not shipped):
  python3 -m venv .venv && .venv/bin/pip install fonttools brotli uharfbuzz
  .venv/bin/python scripts/build-arabic-logos.py
"""
import io, re, sys
from pathlib import Path
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ROOT = Path(__file__).resolve().parent.parent
KIT = ROOT / 'SAFF_Exact_Logo_Brand_Kit_v1.2' / 'logos'
FONTS = ROOT / 'node_modules' / '@fontsource' / 'ibm-plex-sans-arabic' / 'files'
SOFT, LIME = '#F5F5F5', '#A6FF00'
WORDMARK = 'صفّ'
TAGLINE_LEAD, TAGLINE_TAIL = 'دورك،', ' في الوقت المناسب لك'
SYMBOL_W, SYMBOL_H = 365, 222


def load(weight, subset='arabic'):
    font = TTFont(str(FONTS / f'ibm-plex-sans-arabic-{subset}-{weight}-normal.woff2'))
    font.flavor = None
    buf = io.BytesIO(); font.save(buf)
    return font, hb.Font(hb.Face(buf.getvalue()))


def shape(text, font_pair, size, x0=0.0, baseline=0.0, colors=None):
    """Returns (svg path elements, bbox) for text drawn with its left edge at x0 on `baseline`."""
    tt, hbfont = font_pair
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    hb.shape(hbfont, buf, {})
    scale = size / tt['head'].unitsPerEm
    glyphset, order = tt.getGlyphSet(), tt.getGlyphOrder()
    pieces, pen_x = {}, 0.0
    bounds = BoundsPen(glyphset)
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        if info.codepoint == 0:
            sys.exit(f'missing glyph in {text!r}')
        name = order[info.codepoint]
        color = (colors or (lambda c: SOFT))(info.cluster)
        tx = x0 + (pen_x + pos.x_offset) * scale
        ty = baseline - pos.y_offset * scale
        svg = SVGPathPen(glyphset, lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
        glyphset[name].draw(TransformPen(svg, (scale, 0, 0, -scale, tx, ty)))
        glyphset[name].draw(TransformPen(bounds, (scale, 0, 0, -scale, tx, ty)))
        if svg.getCommands():
            pieces.setdefault(color, []).append(svg.getCommands())
        pen_x += pos.x_advance
    paths = [f'<path fill="{c}" d="{" ".join(d)}"/>' for c, d in pieces.items()]
    return paths, bounds.bounds  # bounds: (xmin, ymin, xmax, ymax), y down


def symbol_inner(name):
    svg = (KIT / name).read_text()
    inner = re.search(r'<svg[^>]*>(.*)</svg>', svg, re.S).group(1)
    return re.sub(r'<title>.*?</title>', '', inner, flags=re.S).strip()


def write(name, width, height, body, label):
    (KIT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.0f} {height:.0f}" role="img" aria-label="{label}">\n'
        f'<title>{label}</title>\n{body}\n</svg>\n')
    print('wrote', name, f'{width:.0f}x{height:.0f}')


bold, medium = load(700), load(500)

# ── Horizontal lockup: symbol | صفّ over the tagline (as in the brand showcase) ──
# Sizes are solved so that the wordmark and the tagline have the same width (as in the showcase)
# and together fill the symbol's height.
GAP, PAD, LINE_GAP = 58, 6, 16
lead_len = len(TAGLINE_LEAD)
latin_medium = load(500, 'latin')

def tagline(size):
    paths, (x0, y0, x1, y1) = shape(TAGLINE_LEAD + TAGLINE_TAIL, medium, size, baseline=0,
                                    colors=lambda cl: LIME if cl < lead_len else SOFT)
    # The full stop is not in the Arabic subset: take it from the Latin subset of the same family and
    # put it at the end of the line (visually left in RTL).
    dpaths, (dx0, _, dx1, _) = shape('.', latin_medium, size, baseline=0)
    shift = x0 - size * 0.06 - dx1
    paths = paths + [f'<g transform="translate({shift:.2f} 0)">' + ''.join(dpaths) + '</g>']
    return paths, (x0 - size * 0.06 - (dx1 - dx0), y0, x1, y1)

_, (a0, b0, a1, b1) = shape(WORDMARK, bold, 100)
_, (c0, d0, c1, d1) = tagline(100)
km, hm, kt, ht = (a1 - a0) / 100, (b1 - b0) / 100, (c1 - c0) / 100, (d1 - d0) / 100
s_mark = (SYMBOL_H - 2 * PAD - LINE_GAP) / (hm + ht * km / kt)
s_tag = s_mark * km / kt
mark_paths, (mx0, my0, mx1, my1) = shape(WORDMARK, bold, s_mark)
tag_paths, (tx0, ty0, tx1, ty1) = tagline(s_tag)
block_w = max(mx1 - mx0, tx1 - tx0)
x_right = SYMBOL_W + GAP + block_w
mark_dx, mark_dy = x_right - mx1, PAD - my0
tag_dx, tag_dy = x_right - tx1, (SYMBOL_H - PAD) - ty1
body = '\n'.join([
    f'<g>{symbol_inner("saff-symbol.svg")}</g>',
    f'<g transform="translate({mark_dx:.2f} {mark_dy:.2f})">' + ''.join(mark_paths) + '</g>',
    f'<g transform="translate({tag_dx:.2f} {tag_dy:.2f})">' + ''.join(tag_paths) + '</g>',
])
write('saff-primary-ar.svg', x_right + PAD, SYMBOL_H, body, 'صفّ — دورك، في الوقت المناسب لك.')

# ── Stacked: monochrome symbol above صفّ, centred ──
smark_paths, (sx0, sy0, sx1, sy1) = shape(WORDMARK, bold, 210, baseline=0)
sw = sx1 - sx0
width = max(SYMBOL_W, sw)
s_dx = (width - sw) / 2 - sx0
s_dy = SYMBOL_H + 40 - sy0
height = s_dy + sy1 + PAD
body = '\n'.join([
    f'<g transform="translate({(width - SYMBOL_W) / 2:.2f} 0)">{symbol_inner("saff-symbol-monochrome.svg")}</g>',
    f'<g transform="translate({s_dx:.2f} {s_dy:.2f})">' + ''.join(smark_paths) + '</g>',
])
write('saff-stacked-ar.svg', width, height, body, 'صفّ')
