// Measures text, in ems. It uses the canvas in a browser, a glyph table in Node (measureWith), or an estimate.
const FAMILY = '"Exhibit Sans", "Helvetica Neue", Arial, sans-serif';
let ctx;
const cache = new Map();
const guess = (s) => [...s].reduce((w, c) => w + (/[ilj.,:'|·]/.test(c) ? 0.28 : /[mwMW—=+×]/.test(c) ? 0.82 : /[A-Z]/.test(c) ? 0.66 : / /.test(c) ? 0.24 : 0.56), 0);
let ruler = null;
export const measureWith = (f) => (ruler = f);
export function wide(s, bold) {
  const k = (bold ? "b" : "r") + s;
  if (cache.has(k)) return cache.get(k);
  if (ruler) return ruler(s, bold);
  if (ctx === undefined) ctx = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(8, 8).getContext("2d") : null;
  let w;
  if (ctx) {
    ctx.font = `${bold ? 700 : 500} 100px ${FAMILY}`;
    w = ctx.measureText(s).width / 100;
  } else w = guess(s);
  if (cache.size > 9999) cache.clear(); // a changing number adds an entry for every value
  cache.set(k, w);
  return w;
}
// Call this when the typeface has loaded.
export const remeasure = () => cache.clear();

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
