// What the mix of a film needs to know about sound, and does to it: how loud it is, what is in it between two pitches, and what
// is left of it above or below one. A sound is a list of samples, and there is one list for each ear.
import { RATE } from "./sound.js";

export const factor = (db) => 10 ** (db / 20),
  decibels = (x) => 20 * Math.log10(Math.max(x, 1e-9));
// The value below which this share of the numbers is, half of them if it isn't given
export function quantile(xs, share = 0.5) {
  const s = Float64Array.from(xs).sort(),
    at = share * (s.length - 1),
    i = Math.floor(at);
  return s.length ? s[i] + (at - i) * ((s[i + 1] ?? s[i]) - s[i]) : 0;
}
// The mean square of each block of so many seconds, over all ears
export function power(ears, step) {
  const wide = Math.round(step * RATE),
    out = new Float64Array(Math.floor(ears[0].length / wide));
  for (const y of ears) for (let k = 0; k < out.length; k++) for (let i = k * wide; i < (k + 1) * wide; i++) out[k] += (y[i] * y[i]) / wide / ears.length;
  return out;
}

// A filter of the second order
function biquad(x, [b0, b1, b2], [a1, a2]) {
  const out = new Float64Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = v);
    out[i] = v;
  }
  return out;
}
// Loudness is measured as in ITU-R BS.1770: with the head, which makes high sounds louder, and without what is below 38 Hz. The
// numbers are for 48,000 samples a second.
export const weighted = (x) =>
  biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
const lufs = (p) => -0.691 + 10 * Math.log10(p + 1e-12);
// How loud a sound is, in LUFS. What is much softer than the rest doesn't count.
export function loudness(ears) {
  const tenths = ears.map((y) => power([weighted(y)], 0.1)),
    blocks = Array.from({ length: Math.max(0, tenths[0].length - 3) }, (_, k) => tenths.reduce((sum, p) => sum + (p[k] + p[k + 1] + p[k + 2] + p[k + 3]) / 4, 0)).filter((p) => lufs(p) > -70),
    mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return blocks.length ? lufs(mean(blocks.filter((p) => lufs(p) > lufs(mean(blocks)) - 10))) : -70;
}
// How loud the loudest 0.4 seconds of a sound are, also if it is shorter than that
export function loudest(ears) {
  const long = 0.4 * RATE,
    heard = ears.map((y) => {
      const more = new Float64Array(y.length + long);
      more.set(y);
      return weighted(more);
    });
  let sum = 0,
    most = 0;
  for (let i = 0; i < heard[0].length; i++) {
    for (const y of heard) sum += y[i] * y[i] - (i >= long ? y[i - long] * y[i - long] : 0);
    if (sum > most) most = sum;
  }
  return lufs(most / long);
}

// The Fourier transform of a list whose length is a power of two, in place
const turns = new Map();
export function fft(re, im, back = false) {
  const n = re.length;
  if (!turns.has(n)) turns.set(n, [Math.cos, Math.sin].map((f) => Float64Array.from({ length: n / 2 }, (_, k) => f((2 * Math.PI * k) / n))));
  const [cos, sin] = turns.get(n),
    sign = back ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) for (const a of [re, im]) [a[i], a[j]] = [a[j], a[i]];
  }
  for (let half = 1; half < n; half <<= 1) {
    const skip = n / (2 * half);
    for (let a = 0; a < n; a += 2 * half)
      for (let k = 0; k < half; k++) {
        const c = cos[k * skip],
          s = sign * sin[k * skip],
          i = a + k,
          j = i + half,
          x = re[j] * c - im[j] * s,
          y = re[j] * s + im[j] * c;
        (re[j] = re[i] - x), (im[j] = im[i] - y), (re[i] += x), (im[i] += y);
      }
  }
  if (back) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}
// What is between two pitches, and not moved in time by that, because it goes through the filters forward and then backward
export function band(y, low, high) {
  const pass = (x) =>
    [[low, true], [high, false]].reduce((x, [hz, above]) => {
      const w = Math.tan((Math.PI * hz) / RATE),
        a0 = 1 + Math.SQRT2 * w + w * w,
        b = above ? [1, -2, 1] : [w * w, 2 * w * w, w * w];
      return biquad(x, b.map((v) => v / a0), [(2 * (w * w - 1)) / a0, (1 - Math.SQRT2 * w + w * w) / a0]);
    }, x);
  return pass(pass(y).reverse()).reverse();
}
// Leaves of a sound only what is above or below a pitch, in place. The pitch can move. pitch(i): in octaves above 1 Hz, at the
// sample i. amount(i): from 0 to 1, how much of the sound is replaced. These are two state variable filters one after the other,
// 24 dB for each octave, because they stay calm when the pitch moves.
export function only(y, above, pitch, amount = () => 1, from = 0, to = y.length) {
  const stages = [0.5412, 1.3066].map((q) => ({ k: 1 / q, a: 0, b: 0 }));
  let g = 0;
  for (let i = from; i < to; i++) {
    if ((i - from) % 16 === 0) g = Math.tan((Math.PI * Math.min(20000, 2 ** pitch(i))) / RATE);
    const m = amount(i);
    let x = y[i];
    for (const s of stages) {
      const v3 = x - s.b,
        v1 = (s.a + g * v3) / (1 + g * (g + s.k)),
        v2 = s.b + g * v1;
      (s.a = 2 * v1 - s.a), (s.b = 2 * v2 - s.b);
      x = above ? x - s.k * v1 - v2 : v2;
    }
    if (m > 0) y[i] += m * (x - y[i]);
  }
}
