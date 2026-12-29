"""Build the two typefaces the site uses from their open-licensed sources.

    uv run --with fonttools --with brotli tools/make-fonts.py SchibstedGrotesk.ttf Recursive.ttf

Both are variable fonts under the SIL Open Font License. They are reduced to the characters that the
language and the site use. Recursive has no gradient sign, so one is made from its Greek delta,
upside down.
"""
import sys
from io import BytesIO
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent
from fontTools.varLib.instancer import instantiateVariableFont

OUT = Path(__file__).resolve().parent.parent / "src" / "fonts"
CHARS = (
    "".join(chr(c) for c in range(0x20, 0x7F))
    + "".join(chr(c) for c in range(0xA0, 0x180))
    + "⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺₀₁₂₃′″‘’“”‹›–—…•←→↑↓↗−×÷·≤≥≠≈√∇π∞∂∑∫µ°ıφθλαβγδΔ∆Ωστω✓"
)


def add_nabla(font):
    cmap = font.getBestCmap()
    delta = cmap.get(0x394) or cmap[0x2206]
    part = GlyphComponent()
    part.glyphName = delta
    part.x, part.y = 0, font["OS/2"].sCapHeight or 700
    part.flags = 0x4 | 0x2
    part.transform = [[1, 0], [0, -1]]
    g = Glyph()
    g.numberOfContours = -1
    g.components = [part]
    font.setGlyphOrder(font.getGlyphOrder() + ["nabla.flip"])
    font["glyf"]["nabla.flip"] = g
    font["hmtx"]["nabla.flip"] = font["hmtx"][delta]
    font["gvar"].variations["nabla.flip"] = []
    if "HVAR" in font:
        del font["HVAR"]
    for t in font["cmap"].tables:
        if t.isUnicode():
            t.cmap[0x2207] = "nabla.flip"
    g.recalcBounds(font["glyf"])


def cut(font, name, features):
    o = Options()
    o.layout_features = features
    o.flavor = "woff2"
    o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 25]
    o.notdef_outline = True
    s = Subsetter(o)
    s.populate(text=CHARS)
    s.subset(font)
    font.flavor = "woff2"
    path = OUT / name
    font.save(path)
    print(name, path.stat().st_size)


sans, mono = map(TTFont, sys.argv[1:3])
cut(sans, "exhibit-sans.woff2", ["kern", "liga", "mark", "mkmk", "ccmp", "locl", "tnum", "ss01"])
mono = instantiateVariableFont(mono, {"MONO": 1, "wght": (400, 800), "CRSV": 0.5})
buf = BytesIO()
mono.save(buf)
mono = TTFont(buf, lazy=False)
for name in mono.getGlyphOrder():
    mono["gvar"].variations.get(name)
mono["gvar"].variations = dict(mono["gvar"].variations.items())
add_nabla(mono)
cut(mono, "exhibit-mono.woff2", ["kern", "mark", "mkmk", "ccmp", "locl", "rvrn", "rlig"])
