// Measures text, in ems. It uses the canvas in a browser, a glyph table in Node (measureWith), or an estimate.
import { FACES } from "./faces.js";

export const FAMILY = '"Exhibit Sans", "Helvetica Neue", Arial, sans-serif';
export const MONO = '"Exhibit Mono", ui-monospace, Menlo, monospace';
// ------------------------------------------------------------------ typefaces
// A typeface is chosen by a name with its weight, such as "Archivo Condensed ExtraBold" or "Archivo Condensed 850". Each
// style is a file of its own, and its name on the page is that of the file: archivo-condensed-800.
const WEIGHTS = { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };
export const weightName = (w) => ({ 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" })[w] ?? `${w}`;
export const FAMILIES = { "Exhibit Sans": ["sans", 0.66, [500, 700], 0.202], "Exhibit Mono": ["mono", 0.66, [500, 700], 0.25], ...FACES };
const byName = new Map(Object.keys(FAMILIES).map((f) => [f.toLowerCase(), f]));
const faces = new Map();
// What a name stands for, or null. If there is no such weight, weight is null.
export function faceOf(name) {
  if (faces.has(name)) return faces.get(name);
  let weight = 0,
    italic = false;
  const rest = name.trim().toLowerCase().replace(/\b(semi|extra) bold\b/, "$1bold").split(/\s+/).filter((w) => {
    if (w === "italic") return !(italic = true);
    const n = WEIGHTS[w] ?? (/^[1-9]\d\d$/.test(w) ? +w : 0);
    return !n || !!weight || !(weight = n);
  });
  const family = byName.get(rest.join(" ") + (italic ? " italic" : ""));
  let face = null;
  if (family) {
    const [kind, capital, weights, deep] = FAMILIES[family],
      own = /^Exhibit/.test(family);
    const make = (weight) => ({ family, weight, weights, capital, deep, mono: kind === "mono", own, id: own ? family : `${family.toLowerCase().replaceAll(" ", "-")}-${weight}` });
    face = make(!weight ? weights[0] : weights.includes(weight) ? weight : null);
    face.heavy = face.weight >= 700 ? face : make(weights.find((w) => w >= 700) ?? weights.at(-1));
  }
  faces.set(name, face);
  return face;
}
const SANS = faceOf("Exhibit Sans");
// The style that a text is written in
export const styleOf = (font, bold) => ((f) => (bold ? f.heavy : f))((font && faceOf(font)) || SANS);
export function fontOf(font, bold, size) {
  const f = styleOf(font, bold),
    rest = f.mono ? MONO : FAMILY;
  return f.own ? `${f.weight} ${size}px ${rest}` : `400 ${size}px "${f.id}", ${rest}`;
}
// Half the height of a capital, by which text is centered
export const middleOf = (font) => ((font && faceOf(font)) || SANS).capital / 2;
// Half the height of the box behind some words of a text. Letters like g fit into it, and it has as much room above capitals.
export const halfBox = (font) => ((f) => f.capital / 2 + f.deep + 0.035)((font && faceOf(font)) || SANS);

// The letters and digits of a word, for comparing what is written with what is said
export const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// ------------------------------------------------------------------ widths
let ctx,
  begun = false; // whether something has been measured
const cache = new Map();
const guess = (s) => [...s].reduce((w, c) => w + (/[ilj.,:'|·]/.test(c) ? 0.28 : /[mwMW—=+×]/.test(c) ? 0.82 : /[A-Z]/.test(c) ? 0.66 : / /.test(c) ? 0.24 : 0.56), 0);
let ruler = null;
export const measureWith = (f) => (ruler = f);
export function wide(s, bold, font) {
  const k = (font || "") + (bold ? "|b|" : "|r|") + s;
  if (cache.has(k)) return cache.get(k);
  if (ruler) return ruler(s, styleOf(font, bold));
  begun = true;
  if (ctx === undefined) ctx = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(8, 8).getContext("2d") : null;
  let w;
  if (ctx) {
    ctx.font = fontOf(font, bold, 100);
    w = ctx.measureText(s).width / 100;
  } else w = styleOf(font, bold).mono ? 0.6 * [...s].length : guess(s);
  if (cache.size > 9999) cache.clear(); // a changing number adds an entry for every value
  cache.set(k, w);
  return w;
}
// Whether a part of a text is bold, and its typeface. look has what is different from the rest of the text.
export const dressOf = (m, look) => (look?.font ? [look.bold, look.font] : [look?.bold || m.bold, m.font]);
// A part of a text can have a box behind it (see boxed). This is the room between its letters and the sides of the box, in
// ems, and the radius of its corners. In a picture they are written in its units, and there local is the size of its letters.
export const roomOf = (m, look) => (look?.box ? [look.box[1] ?? 0.15 * (m.local ?? 1), look.box[2] ?? 0.12 * (m.local ?? 1)].map((x) => x / (m.local ?? 1)) : [0, 0]);
// The letters after _ and ^ in a formula are small. This is their size, where that of the others is 1, how far up they stand,
// in ems, and the room behind them. Small capitals reach a little above the large ones, or a little below them.
export const sizeIn = (look) => (look?.small ? 0.56 : 1);
export const upOf = (m, look) => (look?.small === "high" ? 0.07 + 2 * (1 - sizeIn(look)) * middleOf(dressOf(m, look)[1]) : look?.small ? -0.15 : 0);
export const roomAfter = (look) => (look?.small ? 0.04 : 0);
// The width of a text mark. The space that .spaced adds is between its letters, and between its words.
export const widthOf = (m) => (m.mixed ? longOf(m) : wide(m.s, m.bold, m.font) + (m.spaced ? m.spaced[0] * ([...m.s].length - 1) : 0)) + (m.spaced ? m.spaced[1] * blanks(m.s) : 0);
function longOf(m) {
  const gap = m.spaced?.[0] ?? 0;
  let from = 0,
    to = -gap;
  for (const [s, , look] of m.runs) {
    if (!look?.above) from = to + gap; // In Q_L^T, the T begins where the L does.
    to = Math.max(to, from + sizeIn(look) * wide(s, ...dressOf(m, look)) + roomAfter(look) + 2 * roomOf(m, look)[0] + gap * ([...s].length - 1));
  }
  return to;
}
export const blanks = (s) => s.split(" ").length - 1;
// Call this when a typeface has loaded. What was measured before that isn't right any more.
let rulings = 0;
export const remeasure = () => ((begun = false), rulings++, cache.clear());
export const measured = () => begun;
export const ruling = () => rulings;

// ------------------------------------------------------------------ boxes
// A box is a piece of typeset math: its width, its height above and below the baseline, and its parts.
// Each part records which part of the program it came from, so that it can be matched with the next
// line of a calculation.
export const box = (w, up, down, items = []) => ({ w, up, down, items });
const shift = (b, x, y, k = 1) => b.items.map((i) => (i.s != null ? { ...i, x: x + i.x * k, y: y + i.y * k, size: i.size * k } : { ...i, pts: i.pts.map(([a, c]) => [x + a * k, y + c * k]), thick: (i.thick || 1) * k }));
const UPS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁻·";
export function word(s, more = {}) {
  const { key = null, ink = null, bold = false, dim = 1 } = more;
  // 10²⁴ is typeset as a 10 with a small 24.
  const m = /([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]{2,}|⁻)/.exec(s);
  if (m) {
    const plain = [...m[0]].map((c) => (c === "⁻" ? "−" : UPS.indexOf(c))).join("");
    const after = s.slice(m.index + m[0].length);
    const parts = [raised(word(s.slice(0, m.index), more), plain, more)];
    if (after) parts.push(word(after, more));
    return beside(parts);
  }
  const w = wide(s, bold);
  return box(w, 0.72, 0.2, [{ s, x: w / 2, y: 0.26, size: 1, w, key, ink, bold, dim }]);
}
export function beside(parts, gap = 0) {
  let x = 0,
    up = 0,
    down = 0;
  const items = [];
  parts.forEach((b, i) => {
    if (i) x += Array.isArray(gap) ? gap[i - 1] : gap;
    items.push(...shift(b, x, 0));
    x += b.w;
    up = Math.max(up, b.up);
    down = Math.max(down, b.down);
  });
  return box(x, up, down, items);
}
export const small = (b, k) => box(b.w * k, b.up * k, b.down * k, shift(b, 0, 0, k));
export function over(a, b, key) {
  const w = Math.max(a.w, b.w) + 0.24,
    mid = 0.27,
    g = 0.17;
  return box(w, mid + g + a.down + a.up, g + b.up + b.down - mid, [
    ...shift(a, (w - a.w) / 2, mid + g + a.down),
    { pts: [[0, mid], [w, mid]], key, rule: true },
    ...shift(b, (w - b.w) / 2, mid - g - b.up),
  ]);
}
export function raised(a, s, more) {
  const e = small(word(s, more), 0.62);
  const lift = Math.max(0.36, a.up - 0.36);
  return box(a.w + 0.03 + e.w, lift + e.up, a.down, [...a.items, ...shift(e, a.w + 0.03, lift)]);
}
export function wrapped(a, l = "(", r = ")") {
  const h = a.up + a.down;
  const k = Math.max(1, h / 1.12);
  const L = small(word(l), k),
    R = small(word(r), k);
  const y = (a.up - a.down) / 2 - 0.26 * k;
  return box(L.w + a.w + R.w, Math.max(a.up, y + 0.72 * k), Math.max(a.down, 0.2 * k - y), [...shift(L, 0, y), ...shift(a, L.w, 0), ...shift(R, L.w + a.w, y)]);
}
export function rooted(a, key) {
  const x = 0.5,
    h = a.up + 0.12;
  return box(x + a.w + 0.1, h + 0.06, a.down, [{ pts: [[0.04, 0.26], [0.16, 0.34], [0.3, -a.down * 0.7], [0.46, h], [x + a.w + 0.08, h]], key, rule: true }, ...shift(a, x, 0)]);
}
export { shift };
