"""Makes the typefaces that a program can ask for with font("Archivo Bold").

    uv run --with fonttools --with brotli --with skia-pathops tools/make-faces.py FOLDER

FOLDER has the original fonts, from https://github.com/google/fonts, and Old Standard with its Greek letters from
https://ctan.org/pkg/oldstandard. For each style in STYLES this writes
src/fonts/faces/NAME.woff2 with the letters of Western and Central European languages. Web pages load these files, and
so does the command line tool, through src/node/woff2.js. The list of names goes to src/lang/faces.js.

All of these fonts are under the SIL Open Font License. IBM Plex has a reserved name, so a smaller version couldn't have
the same name. Its files are the ones that IBM publishes for Western European languages, without a change. They come from
the packages @ibm/plex-sans, plex-mono and plex-serif on npm, unpacked in FOLDER/plex. The licenses are in
src/fonts/faces/LICENSES.txt.
"""
import json
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1])

# Family, kind, file, the other axes, weights, and the file with the license. A static font has one weight.
STYLES = [
    ("Archivo", "sans", "Archivo", {"wdth": 100}, [400, 500, 600, 650, 700, 750, 800], "Archivo-OFL"),
    ("Archivo Semi Condensed", "sans", "Archivo", {"wdth": 87.5}, [500, 600, 700, 750, 800], "Archivo-OFL"),
    ("Archivo Condensed", "sans", "Archivo", {"wdth": 75}, [500, 600, 700, 800, 850], "Archivo-OFL"),
    ("Archivo Expanded", "sans", "Archivo", {"wdth": 112.5}, [600, 800], "Archivo-OFL"),
    ("Atkinson Hyperlegible", "sans", "AtkinsonNext", {}, [400, 500, 700], "AtkinsonNext-OFL"),
    ("Barlow Semi Condensed", "sans", "BarlowSemiCondensed-Regular", {}, [400], "BarlowSemiCondensed-OFL"),
    ("Barlow Semi Condensed", "sans", "BarlowSemiCondensed-Medium", {}, [500], "BarlowSemiCondensed-OFL"),
    ("Barlow Semi Condensed", "sans", "BarlowSemiCondensed-SemiBold", {}, [600], "BarlowSemiCondensed-OFL"),
    ("Bricolage Grotesque", "sans", "BricolageGrotesque", {"opsz": 60, "wdth": 100}, [400, 500, 600, 700, 800], "BricolageGrotesque-OFL"),
    ("Figtree", "sans", "Figtree", {}, [400, 500, 600, 700, 800], "Figtree-OFL"),
    ("Funnel Display", "sans", "FunnelDisplay", {}, [500, 600, 700, 800], "Funnel-OFL"),
    ("Funnel Sans", "sans", "FunnelSans", {}, [400, 500, 600, 700, 800], "Funnel-OFL"),
    ("Gabarito", "sans", "Gabarito", {}, [400, 500, 600, 700, 800, 900], "Gabarito-OFL"),
    ("Hanken Grotesk", "sans", "HankenGrotesk", {}, [400, 500, 600, 700], "HankenGrotesk-OFL"),
    ("Hanken Grotesk Italic", "sans", "HankenGrotesk-Italic", {}, [400], "HankenGrotesk-OFL"),
    ("Instrument Sans", "sans", "InstrumentSans", {"wdth": 100}, [400, 500, 600, 700], "InstrumentSans-OFL"),
    ("Instrument Sans Italic", "sans", "InstrumentSans-Italic", {"wdth": 100}, [400], "InstrumentSans-OFL"),
    ("Bricolage Grotesque Display", "sans", "BricolageGrotesque", {"opsz": 96, "wdth": 100}, [600, 700, 800], "BricolageGrotesque-OFL"),
    ("Bricolage Grotesque Text", "sans", "BricolageGrotesque", {"opsz": 34, "wdth": 100}, [500, 600, 700, 800], "BricolageGrotesque-OFL"),
    ("Inter", "sans", "Inter", {"opsz": 28}, [400, 500, 600, 700, 800], "Inter"),
    ("Inter Italic", "sans", "Inter-Italic", {"opsz": 28}, [400], "Inter"),
    ("Jost", "sans", "Jost", {}, [400, 500, 600, 700, 800], "OFL-jost"),
    ("Jost Italic", "sans", "Jost-Italic", {}, [400], "OFL-jost"),
    ("League Gothic", "sans", "LeagueGothic", {"wdth": 100}, [400], "LeagueGothic-OFL"),
    ("National Park", "sans", "NationalPark", {}, [400, 500, 600, 700, 800], "NationalPark-OFL"),
    ("Overpass", "sans", "Overpass", {}, [400, 600, 700, 800, 900], "OFL-Overpass"),
    ("Schibsted Grotesk", "sans", "SchibstedGrotesk", {}, [400, 500, 600, 700, 800, 900], "SchibstedGrotesk-OFL"),
    ("Sofia Sans Extra Condensed", "sans", "SofiaXC", {}, [500, 600, 700, 800, 900], "OFL-sofia-sans"),
    ("Sofia Sans Semi Condensed", "sans", "SofiaSC", {}, [400, 500, 600, 700, 800], "OFL-sofia-sans"),
    ("Bodoni Moda", "serif", "BodoniModa", {"opsz": 28}, [400, 500, 600, 700, 800], "BodoniModa-OFL"),
    ("Bodoni Moda Text", "serif", "BodoniModa", {"opsz": 12}, [400, 500, 600, 700, 800], "BodoniModa-OFL"),
    ("Bodoni Moda Italic", "serif", "BodoniModa-Italic", {"opsz": 28}, [400, 600], "BodoniModa-OFL"),
    ("Caprasimo", "serif", "Caprasimo", {}, [400], "Caprasimo-OFL"),
    ("Fraunces", "serif", "Fraunces", {"opsz": 72, "SOFT": 0, "WONK": 0}, [400, 500, 600, 700, 900], "Fraunces-OFL"),
    ("Fraunces Italic", "serif", "Fraunces-Italic", {"opsz": 72, "SOFT": 0, "WONK": 0}, [400, 500, 600], "Fraunces-OFL"),
    ("Instrument Serif", "serif", "InstrumentSerif", {}, [400], "InstrumentSerif"),
    ("Instrument Serif Italic", "serif", "InstrumentSerif-Italic", {}, [400], "InstrumentSerif"),
    ("Libre Caslon Condensed", "serif", "LibreCaslonCondensed", {}, [400, 600, 700], "OFL-librecasloncondensed"),
    ("Libre Caslon Display", "serif", "LibreCaslonDisplay", {}, [400], "OFL-librecaslondisplay"),
    ("Libre Caslon Text", "serif", "LibreCaslonText", {}, [400], "OFL-librecaslontext"),
    ("Libre Caslon Text Italic", "serif", "LibreCaslonText-Italic", {}, [400], "OFL-librecaslontext"),
    ("Literata", "serif", "Literata", {"opsz": 24}, [400, 500, 600, 700], "Literata-OFL"),
    ("Literata Italic", "serif", "Literata-Italic", {"opsz": 24}, [400], "Literata-OFL"),
    ("Literata Display", "serif", "Literata", {"opsz": 72}, [400, 700], "Literata-OFL"),
    ("Newsreader", "serif", "Newsreader", {"opsz": 36}, [400, 500, 600, 700], "Newsreader-OFL"),
    ("Newsreader Italic", "serif", "Newsreader-Italic", {"opsz": 36}, [400, 500], "Newsreader-OFL"),
    ("Newsreader Display", "serif", "Newsreader", {"opsz": 72}, [400, 500, 600, 650, 700], "Newsreader-OFL"),
    ("Old Standard", "serif", "OldStandardCTAN-Regular", {}, [400], "OldStandardCTAN"),
    ("Old Standard", "serif", "OldStandard-Bold", {}, [700], "OldStandard-OFL"),
    ("Old Standard Italic", "serif", "OldStandardCTAN-Italic", {}, [400], "OldStandardCTAN"),
    ("Atkinson Hyperlegible Mono", "mono", "AtkinsonMono", {}, [400, 500, 700], "AtkinsonMono-OFL"),
    ("B612 Mono", "mono", "B612Mono-Regular", {}, [400], "B612Mono-OFL"),
    ("B612 Mono", "mono", "B612Mono-Bold", {}, [700], "B612Mono-OFL"),
    ("Chivo Mono", "mono", "ChivoMono", {}, [400, 500, 700], "ChivoMono-OFL"),
    ("Courier Prime", "mono", "CourierPrime", {}, [400], "OFL-courierprime"),
    ("Courier Prime", "mono", "CourierPrime-Bold", {}, [700], "OFL-courierprime"),
    ("DM Mono", "mono", "DMMono-Regular", {}, [400], "OFL-DMMono"),
    ("DM Mono", "mono", "DMMono-Medium", {}, [500], "OFL-DMMono"),
    ("JetBrains Mono", "mono", "JetBrainsMono", {}, [400, 500, 600, 700, 800], "JetBrainsMono"),
    ("Spline Sans Mono", "mono", "SplineSansMono", {}, [400, 500, 600, 700], "SplineSansMono-OFL"),
]
WHOLE = {
    "IBM Plex Sans": ("sans", "IBMPlexSans", {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}),
    "IBM Plex Sans Italic": ("sans", "IBMPlexSans", {400: "Italic", 500: "MediumItalic"}),
    "IBM Plex Mono": ("mono", "IBMPlexMono", {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}),
    "IBM Plex Serif": ("serif", "IBMPlexSerif", {400: "Regular", 500: "Medium", 600: "SemiBold"}),
    "IBM Plex Serif Italic": ("serif", "IBMPlexSerif", {400: "Italic", 500: "MediumItalic"}),
}
# The fonts whose license isn't in FOLDER, with the line that goes above the text of the license
OWNERS = {
    "Inter": "Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)",
    "InstrumentSerif": "Copyright 2022 The Instrument Serif Project Authors (https://github.com/Instrument/instrument-serif)",
    "OldStandardCTAN": "Copyright (c) 2006-2011 Alexey Kryukov, 2019-2023 Robert Alessi, 2023 Antonis Tsolomitis (https://ctan.org/pkg/oldstandard)",
    "JetBrainsMono": "Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)",
}
SIGNS = "‘’‚“”„†‡•–—…‰′″‹›⁄€№™Ω∂∆∏∑−∕∙√∞∫≈≠≤≥◊←↑→↓↗↘↔×÷·½¼¾⅓⅔⅛⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉fifl✓✗"
GREEK = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψωϑϕϵ"
CHARS = [chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x180)]] + list(SIGNS + GREEK)

fonts = ROOT / "src" / "fonts" / "faces"


def style(font, axes, weight):
    if "fvar" not in font:
        return font
    have = {a.axisTag for a in font["fvar"].axes}
    return instantiateVariableFont(font, {k: v for k, v in {**axes, "wght": weight}.items() if k in have})


def cut(font):
    opts = subset.Options(layout_features=["kern", "liga", "ccmp", "locl", "mark", "calt"], hinting=False, notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
    tool = subset.Subsetter(opts)
    tool.populate(text="".join(CHARS))
    tool.subset(font)


# Quadratic curves instead of cubic ones, because the command line tool reads only those
def quadratic(font):
    if "glyf" in font:
        return
    letters, order = font.getGlyphSet(), font.getGlyphOrder()
    outlines = {}
    for name in order:
        pen = TTGlyphPen(letters)
        letters[name].draw(Cu2QuPen(pen, 0.4, reverse_direction=True))
        outlines[name] = pen.glyph()
    font["loca"], font["glyf"] = newTable("loca"), newTable("glyf")
    font["glyf"].glyphOrder, font["glyf"].glyphs = order, outlines
    for name in order:
        outlines[name].recalcBounds(font["glyf"])
        font["hmtx"][name] = (font["hmtx"][name][0], getattr(outlines[name], "xMin", 0))
    most = font["maxp"]
    most.tableVersion = 0x00010000
    for name in "maxTwilightPoints maxStorage maxFunctionDefs maxInstructionDefs maxStackElements maxSizeOfInstructions maxComponentElements".split():
        setattr(most, name, 0)
    most.maxZones = 1
    font["post"].formatType = 3.0
    for name in ("CFF ", "VORG"):
        if name in font:
            del font[name]
    font.sfntVersion = "\x00\x01\x00\x00"


# The height of a capital, by which text is centered, and how far letters like g go below the line
def heights(font):
    glyph = lambda c: font["glyf"][font.getBestCmap()[ord(c)]]
    return [round(x / font["head"].unitsPerEm, 3) for x in (glyph("H").yMax, max(-glyph(c).yMin for c in "gjpqy"))]


def make(job):
    family, kind, file, axes, weight = job
    path = SRC / f"{file}.ttf"
    font = style(TTFont(path if path.exists() else path.with_suffix(".otf"), recalcTimestamp=False), axes, weight)
    cut(font)
    quadratic(font)
    high, deep = heights(font)
    # Many letters consist of pieces that overlap. In a large letter, browsers show the edge of one piece inside of the other.
    removeOverlaps(font)
    font.flavor = "woff2"
    font.save(fonts / f"{slug(family, weight)}.woff2")
    return family, kind, weight, high, deep


slug = lambda family, weight: "-".join(family.lower().split()) + f"-{weight}"
if __name__ == "__main__":
    fonts.mkdir(exist_ok=True)
    names = {}

    def add(family, kind, weight, high, deep):
        name = names.setdefault(family, {"kind": kind, "weights": [], "capital": high, "deep": 0})
        name["weights"].append(weight)
        name["deep"] = max(name["deep"], deep)

    with ProcessPoolExecutor(8) as pool:
        for made in pool.map(make, [(family, kind, file, axes, w) for family, kind, file, axes, weights, _ in STYLES for w in weights]):
            add(*made)
    for family, (kind, file, weights) in WHOLE.items():
        for weight, name in weights.items():
            found = next((SRC / "plex").rglob(f"split/woff2/{file}-{name}-Latin1.woff2"))
            shutil.copyfile(found, fonts / f"{slug(family, weight)}.woff2")
            add(family, kind, weight, *heights(TTFont(found)))
    # The command line tool draws the monospace typeface of the site from these.
    for weight in (500, 700):
        font = style(TTFont(ROOT / "src" / "fonts" / "exhibit-mono.woff2", recalcTimestamp=False), {}, weight)
        cut(font)
        removeOverlaps(font)
        font.flavor = "woff2"
        font.save(fonts / f"exhibit-mono-{weight}.woff2")

    lines = "\n".join(f"  {json.dumps(n)}: [{json.dumps(f['kind'])}, {f['capital']}, {json.dumps(sorted(f['weights']))}, {f['deep']}]," for n, f in sorted(names.items()))
    (ROOT / "src" / "lang" / "faces.js").write_text(f"""// The typefaces that a program can use, each with its kind, the height of its capitals in ems, its weights, and how far
// letters like g go below the line. This file is made by tools/make-faces.py.
export const FACES = {{
{lines}
}};
""")
    texts = {}
    for family, _, _, _, _, owner in STYLES:
        if owner in OWNERS:
            head = OWNERS[owner]
        else:
            head = next(line for line in (SRC / f"{owner}.txt").read_text().splitlines() if "opyright" in line)
        texts.setdefault(head.strip(), []).append(family)
    body = (SRC / "Archivo-OFL.txt").read_text()
    body = body[body.index("This Font Software is licensed"):]
    list_ = "\n".join(f"{', '.join(dict.fromkeys(fs))}\n  {head}\n" for head, fs in texts.items())
    (fonts / "LICENSES.txt").write_text(f"""{list_}
All of these have been cut down to fewer letters and to single weights.

{', '.join(WHOLE)}
  Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"

These are IBM's own web fonts, without a change.

{body}""")
    files = list(fonts.glob("*.woff2"))
    print(len(files), "files,", len(names), "families,", sum(f.stat().st_size for f in files), "bytes")
