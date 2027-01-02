// Color arithmetic for the CPU. shaders.js has the same functions for the GPU.
import { PALETTE } from "./std.js";
const { min, max, sin, cos, exp, floor, cbrt, abs, sign } = Math;
export const clamp01 = (x) => min(1, max(0, x));
const toLin = (c) => (abs(c) <= 0.04045 ? c / 12.92 : sign(c) * ((abs(c) + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (abs(c) <= 0.0031308 ? c * 12.92 : sign(c) * (1.055 * abs(c) ** (1 / 2.4) - 0.055));
export function oklab(c) {
  const r = toLin(c[0]),
    g = toLin(c[1]),
    b = toLin(c[2]);
  const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function unlab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [toGam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toGam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toGam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
export function mixc(a, b, k) {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const p = a[3] ?? 1,
    q = b[3] ?? 1,
    o = p + (q - p) * k,
    // What is nearly transparent adds little of its color.
    by = o > 0 ? (k * q) / o : k;
  const x = oklab(a),
    y = oklab(b);
  for (let i = 0; i < 3; i++) x[i] += (y[i] - x[i]) * by;
  const c = unlab(x);
  return [c[0], c[1], c[2], o];
}
// The color of a sheet that lies on paper: lighter than light paper, and a little lighter than dark paper
export const sheetOf = (p) => {
  const k = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2] > 0.5 ? 0.75 : 0.08;
  return Object.assign([0, 1, 2].map((i) => p[i] + (1 - p[i]) * k).concat(1), { sheet: true });
};
export const LIGHT = [0.96, 0.945, 0.91, 1],
  DARK = [0.071, 0.075, 0.09, 1];
export const shade = ([r, g, b]) => r * 0.3 + g * 0.6 + b * 0.1;
// The color for text on a background of color c
export const readable = (c) => (shade(c) < 0.45 ? LIGHT : DARK);
// The color that an ink has on its paper. In a picture with a paper of its own, #ink, #paper and #sheet are the colors
// of that paper, and what was made from them is made again.
export function inkOf(ink, theme) {
  if (!ink) return theme.ink;
  if (ink.mix) return mixc(inkOf(ink.mix[0], theme), inkOf(ink.mix[1], theme), ink.mix[2]);
  if (ink.faded) return faded(inkOf(ink.faded[0], theme), ink.faded[1]);
  if (ink.side) return sided(ink.side[0] ? inkOf(ink.side[0], theme) : mixc(theme.paper, theme.ink, 0.4), ink.side[1]);
  if ("on" in ink) return readable(inkOf(ink.on, theme));
  if (!theme.page) return ink;
  return ink.sheet ? sheetOf(theme.paper) : ink === theme.page.ink ? theme.ink : ink === theme.page.paper ? theme.paper : ink;
}
// How bright a round thing is where its surface faces the light by k, which is from −1 to 1
export const bright = (k) => Math.sqrt(0.25 + 0.8 * max(0, k + 0.05));
// A side of a solid is lighter than its color by k, or darker if k is below 0. What is almost black can't get darker, so its
// sides are lighter as well. A solid without a color is gray, because the sides of a black one would all look the same.
function sided(c, k) {
  const black = min(1, max(0, 5 - 50 * shade(c)));
  return k > 0 ? mixc(c, [1, 1, 1, 1], k) : mixc(mixc(c, [1, 1, 1, 1], -0.6 * k * black), [0, 0, 0, 1], -k * (1 - black));
}
export const faded = (c, k) => [c[0], c[1], c[2], (c[3] ?? 1) * min(1, max(0, k))];
export function hue(k) {
  const h = 2 * Math.PI * (k + 0.07);
  // Lighter around yellow and darker around blue, as pure colors are.
  const l = 0.73 + 0.09 * cos(h - 1.75),
    c = 0.146 - 0.022 * cos(h - 3.5);
  return [...unlab([l, c * cos(h), c * sin(h)]).map(clamp01), 1];
}
export function fire(k) {
  const x = max(0, k);
  return [1.75 * x ** 1.05, 0.98 * x ** 2.1, 0.62 * x ** 3.6, 1];
}
const lobe = (x, mu, a, b) => exp(-0.5 * ((x - mu) * (x < mu ? a : b)) ** 2);
export function spectrum(nm) {
  const X = 1.056 * lobe(nm, 599.8, 0.0264, 0.0323) + 0.362 * lobe(nm, 442, 0.0624, 0.0374) - 0.065 * lobe(nm, 501.1, 0.049, 0.0382),
    Y = 0.821 * lobe(nm, 568.8, 0.0213, 0.0247) + 0.286 * lobe(nm, 530.9, 0.0613, 0.0322),
    Z = 1.217 * lobe(nm, 437, 0.0845, 0.0278) + 0.681 * lobe(nm, 459, 0.0385, 0.0725);
  const c = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  // Spectral colors are outside of what a screen can show. Add enough white to bring them in range.
  const m = min(0, ...c);
  return [...c.map((x) => toGam(max(0, x - 0.3 * m) * 0.55)), 1];
}
const mixed = (x, y, z) => {
  let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ Math.imul(z, 2798796415);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  n ^= n >>> 13;
  n = Math.imul(n, 3266489917);
  return (n ^ (n >>> 16)) >>> 0;
};
const hash = (x, y, z) => mixed(x, y, z) / 4294967295;
// The shader gets the same number, because it has 24 bits. 0.0001 is for a 3 that was computed as 2.9999999.
const cell = (x, by) => floor(x + 1e-4) + by;
export const chance = (x, y, z) => (mixed(cell(x, 37), cell(y, 71), cell(z, 53)) >>> 8) / 16777216;
export const hash3 = hash;
// Noise around a pitch, for sounds. Random numbers come `width` times a second, and smooth lines between them say how much there is
// of a sine and of a cosine of this pitch.
export function hiss(t, pitch, width, nth = 0) {
  const i = floor(width * t),
    x = width * t - i,
    k = x * x * (3 - 2 * x),
    line = (j) => 2 * ((1 - k) * chance(i, j, 7) + k * chance(i + 1, j, 7)) - 1,
    turn = 2 * Math.PI * pitch * t;
  return Math.SQRT1_2 * (line(2 * nth) * sin(turn) + line(2 * nth + 1) * cos(turn));
}
// Gradient noise: each corner of a grid gets a random slope, and the slopes are blended in between.
// Each layer is rotated as well as scaled, which hides the grid. The shader does the same arithmetic.
const lean = (h, x, y, z) => {
  h &= 15;
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
function hills(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z);
  x -= i; y -= j; z -= k;
  const ease = (f) => f * f * f * (f * (f * 6 - 15) + 10);
  const u = ease(x), v = ease(y), w = ease(z);
  const L = (a, b, t) => a + (b - a) * t;
  const g = (a, b, c) => lean(mixed(i + a, j + b, k + c), x - a, y - b, z - c);
  return L(L(L(g(0, 0, 0), g(1, 0, 0), u), L(g(0, 1, 0), g(1, 1, 0), u), v), L(L(g(0, 0, 1), g(1, 0, 1), u), L(g(0, 1, 1), g(1, 1, 1), u), v), w);
}
export function noise(x, y = 0, z = 0) {
  let a = 0.81, r = 0;
  x += 0.37; y += 0.71; z += 0.53;
  for (let i = 0; i < 4; i++) {
    r += a * hills(x, y, z);
    [x, y, z] = [(0.8 * y + 0.6 * z) * 2.03 + 17.1, (-0.8 * x + 0.36 * y - 0.48 * z) * 2.03 + 9.2, (-0.6 * x - 0.48 * y + 0.64 * z) * 2.03 + 5.4];
    a *= 0.5;
  }
  return r;
}
// The same noise and its slope in x, y and z.
function hillsSlope(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z);
  x -= i; y -= j; z -= k;
  const ease = (f) => f * f * f * (f * (f * 6 - 15) + 10),
    rate = (f) => 30 * f * f * (f - 1) * (f - 1);
  const E = [x, y, z].map(ease), D = [x, y, z].map(rate);
  let v = 0, a = 0, b = 0, c = 0;
  for (let n = 0; n < 8; n++) {
    const p = n & 1, q = (n >> 1) & 1, r = n >> 2;
    const h = mixed(i + p, j + q, k + r);
    const u = p ? E[0] : 1 - E[0], w = q ? E[1] : 1 - E[1], t = r ? E[2] : 1 - E[2];
    const g = lean(h, x - p, y - q, z - r);
    v += u * w * t * g;
    a += u * w * t * lean(h, 1, 0, 0) + (p ? D[0] : -D[0]) * w * t * g;
    b += u * w * t * lean(h, 0, 1, 0) + (q ? D[1] : -D[1]) * u * t * g;
    c += u * w * t * lean(h, 0, 0, 1) + (r ? D[2] : -D[2]) * u * w * g;
  }
  return [v, a, b, c];
}
export function noiseSlope(x, y = 0, z = 0) {
  let k = 0.81;
  const out = [0, 0, 0, 0];
  // The axes of each layer, in the coordinates of the first.
  let X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  x += 0.37; y += 0.71; z += 0.53;
  for (let i = 0; i < 4; i++) {
    const [v, a, b, c] = hillsSlope(x, y, z);
    out[0] += k * v;
    for (let n = 0; n < 3; n++) out[n + 1] += k * (a * X[n] + b * Y[n] + c * Z[n]);
    const turn = (a, b, c) => [0, 1, 2].map((n) => (a * X[n] + b * Y[n] + c * Z[n]) * 2.03);
    [X, Y, Z] = [turn(0, 0.8, 0.6), turn(-0.8, 0.36, -0.48), turn(-0.6, -0.48, 0.64)];
    [x, y, z] = [(0.8 * y + 0.6 * z) * 2.03 + 17.1, (-0.8 * x + 0.36 * y - 0.48 * z) * 2.03 + 9.2, (-0.6 * x - 0.48 * y + 0.64 * z) * 2.03 + 5.4];
    k *= 0.5;
  }
  return out;
}
// In the order x, z, y, a sky is the same as it was when y still pointed up.
export function stars([x, y, z]) {
  const l = Math.hypot(x, y, z) || 1;
  const v = [x / l, z / l, y / l];
  const g = [0, 0, 0, 1];
  for (let q = 0; q < 3; q++) {
    const s = [34, 61, 110][q];
    const p = v.map((x) => x * s), i = p.map(floor);
    const h = hash(i[0], i[1], i[2] + 77 * q);
    if (h > 0.93) {
      const c = [hash(i[1], i[2], i[0] + 5), hash(i[2], i[0], i[1] + 9), hash(i[0], i[2], i[1] + 3)];
      const e = Math.hypot(...p.map((x, n) => x - i[n] - 0.25 - 0.5 * c[n]));
      const b = max(0, 1 - e / 0.2) ** 2.5 * (h - 0.93) * 60;
      g[0] += b * (0.75 + 0.5 * c[0]); g[1] += b * 0.92; g[2] += b * (0.75 + 0.5 * c[1]);
    }
  }
  return g;
}
export const PAL = Object.fromEntries(Object.entries(PALETTE).map(([k, h]) => [k, [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)]));
// The name of a color for a canvas. Pictures ask for the same ones in each frame, so they are kept.
const names = new Map(),
  byte = (x) => Math.round(255 * clamp01(x));
export function css(c, a = 1) {
  const r = byte(c[0]),
    g = byte(c[1]),
    b = byte(c[2]),
    o = Math.round(1e4 * a * (c[3] ?? 1)),
    key = ((r * 256 + g) * 256 + b) * 65536 + o;
  let name = names.get(key);
  if (!name) {
    if (names.size > 5000) names.clear();
    names.set(key, (name = `rgba(${r},${g},${b},${o / 1e4})`));
  }
  return name;
}
