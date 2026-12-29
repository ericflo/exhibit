"""Makes the letter shapes for the command line tool, and a font with characters that the two main fonts lack.

    uv run --with fonttools --with brotli tools/make-glyphs.py [folder with the Noto fonts]

Writes src/node/glyphs.json with two weights. Each letter has its width and its outline, in thousandths
of an em. Kerning is in "kern", with one character for each pair: its code minus 85, times three, is the
distance to move the second letter, in thousandths of an em.

Also writes src/fonts/more-*.woff2 with Greek, Cyrillic, superscripts and signs from Noto Sans. A page
loads this font only if it uses one of its characters. The list is in MORE and also in site.css.
"""
import json
import sys
from io import BytesIO
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.basePen import BasePen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SRC = Path(__file__).resolve().parent.parent / "src"
PAIRS = "".join(chr(c) for c in range(0x20, 0x7F)) + "’“”–—…"
CHARS = "".join(chr(c) for c in range(0x20, 0x7F)) + "".join(chr(c) for c in range(0xA0, 0x100)) + "⁰¹²³⁴⁵⁶⁷⁸⁹⁻′″‘’“”–—…•←→↑↓−×÷·≤≥≠≈√∇π∞∂∑∫µ°φθλαβγδΔΩστω✓"

NOTO = Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/noto")


def span(a, b):
    return "".join(chr(c) for c in range(a, b + 1))


MORE = (
    span(0x391, 0x3A1) + span(0x3A3, 0x3C9) + "ϑϕϖϵ"
    + "ЁЄІЇ" + span(0x410, 0x44F) + "ёєіїҐґ"
    + "⁺⁻⁼⁽⁾ⁿⁱ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₙₘₖₚₛₜ"
    + "ℂℓℕℚℝℤ↔↕↖↗↘↙⇄⇌⇒⇔∀∃∅∇∈∉∎∘∝∠∥∧∨∩∪∴∵≡≪≫⊂⊃⊆⊇⊥⋅⋮⋯⌈⌉⌊⌋⟨⟩"
    + "■□▲△▶▷▼▽◆◇◀◁○●★☆☀☾♪♫♭♯✓✕✗"
)


def more(files, have, name, weight, wide=None):
    """A small typeface of the letters in MORE that "have" lacks, each from the first file with it."""
    fonts = [TTFont(NOTO / f"{f}.ttf") for f in files]
    shapes, widths, cmap = {}, {}, {}
    for c in MORE:
        if ord(c) in have:
            continue
        font = next((f for f in fonts if ord(c) in f.getBestCmap()), None)
        if font is None:
            print("nobody has", c, file=sys.stderr)
            continue
        glyphs, k = font.getGlyphSet(), 985 / font["head"].unitsPerEm
        g = glyphs[font.getBestCmap()[ord(c)]]
        pen, record = TTGlyphPen(None), DecomposingRecordingPen(glyphs)
        g.draw(record)
        # The code font is monospaced.
        w = wide or round(g.width * k)
        squeeze = min(1, wide / (g.width * k)) if wide else 1
        record.replay(TransformPen(pen, (k * squeeze, 0, 0, k, (w - g.width * k * squeeze) / 2, 0)))
        key = f"uni{ord(c):04X}"
        shapes[key], widths[key], cmap[ord(c)] = pen.glyph(), w, key
    order = [".notdef", *shapes]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf({".notdef": TTGlyphPen(None).glyph(), **shapes})
    fb.setupHorizontalMetrics({".notdef": (wide or 500, 0), **{g: (w, fb.font["glyf"][g].xMin if hasattr(fb.font["glyf"][g], "xMin") else 0) for g, w in widths.items()}})
    fb.setupHorizontalHeader(ascent=978, descent=-272)
    fb.setupNameTable({"familyName": "Exhibit More", "styleName": name, "copyright": "Copyright 2022 The Noto Project Authors. SIL Open Font License 1.1."})
    fb.setupOS2(sTypoAscender=978, sTypoDescender=-272, usWinAscent=1100, usWinDescent=400, usWeightClass=weight)
    fb.setupPost()
    fb.font.flavor = "woff2"
    path = SRC / "fonts" / f"more-{name}.woff2"
    fb.font.save(path)
    print(path.name, path.stat().st_size, "bytes,", len(shapes), "letters")
    fb.font.flavor = None
    return fb.font


class Out(BasePen):
    def __init__(self, glyphs, k):
        super().__init__(glyphs)
        self.k, self.d = k, []

    def put(self, op, *pts):
        self.d.append(op + " ".join(f"{round(x * self.k)} {round(y * self.k)}" for x, y in pts))

    def _moveTo(self, p):
        self.put("M", p)

    def _lineTo(self, p):
        self.put("L", p)

    def _qCurveToOne(self, a, b):
        self.put("Q", a, b)

    def _curveToOne(self, a, b, c):
        self.put("C", a, b, c)

    def _closePath(self):
        self.d.append("Z")


def pairs(font):
    """How far each letter in PAIRS pulls the next one toward it."""
    gpos, cmap = font["GPOS"].table, font.getBestCmap()
    k = 1000 / font["head"].unitsPerEm
    lookups = dict.fromkeys(i for f in gpos.FeatureList.FeatureRecord if f.FeatureTag == "kern" for i in f.Feature.LookupListIndex)
    out = ""
    for a in PAIRS:
        for b in PAIRS:
            a_, b_, v = cmap.get(ord(a)), cmap.get(ord(b)), 0
            for i in lookups:
                for st in gpos.LookupList.Lookup[i].SubTable:
                    if a_ not in st.Coverage.glyphs:
                        continue
                    if st.Format == 1:
                        hit = next((r for r in st.PairSet[st.Coverage.glyphs.index(a_)].PairValueRecord if r.SecondGlyph == b_), None)
                        if hit is None:
                            continue
                    else:
                        hit = st.Class1Record[st.ClassDef1.classDefs.get(a_, 0)].Class2Record[st.ClassDef2.classDefs.get(b_, 0)]
                    v += getattr(hit.Value1, "XAdvance", 0) if hit.Value1 else 0
                    break
            out += chr(max(35, min(126, round(v * k / 3) + 85)))
    return out


out = {"pairs": PAIRS, "kern": {}}
raw = TTFont(SRC / "fonts" / "exhibit-sans.woff2")
raw.flavor = None
buf = BytesIO()
raw.save(buf)
for weight in (500, 700):
    font = instantiateVariableFont(TTFont(BytesIO(buf.getvalue())), {"wght": weight})
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    k = 1000 / font["head"].unitsPerEm
    extra = more([f"NotoSans-{'Bold' if weight == 700 else 'Medium'}", "NotoSansSymbols2-Regular", "NotoSansMath-Regular"], cmap, str(weight), weight)
    table = {}
    for c in CHARS + MORE:
        g, m, scale = (glyphs, cmap, k) if ord(c) in cmap else (extra.getGlyphSet(), extra.getBestCmap(), 1)
        name = m.get(ord(c))
        if not name:
            continue
        pen = Out(g, scale)
        g[name].draw(pen)
        table[c] = [round(g[name].width * scale), "".join(pen.d)]
    out[str(weight)] = table
    out["kern"][str(weight)] = pairs(font)
more(["NotoSansMono-Medium", "NotoSansSymbols2-Regular", "NotoSansMath-Regular"], TTFont(SRC / "fonts" / "exhibit-mono.woff2").getBestCmap(), "mono", 500, wide=600)
path = SRC / "node" / "glyphs.json"
path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
print(path.stat().st_size, "bytes")
