// Where the bars of a piece of music begin. Its tempo is known, because the program asked for it, but a recording can begin
// anywhere, and it is never exactly as fast.
import { RATE } from "./sound.js";
import { fft } from "./levels.js";

const WIDE = 2048, // samples in a block
  HOP = 256, // from one block to the next
  BANDS = 40, // from 40 Hz to 10 kHz
  EDGE = 4; // seconds at the beginning and at the end that don't count, because a piece can begin and end slowly
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// What begins in each block, in all bands and in the low ones, and how strong each of the twelve notes is in it
function notes(ears) {
  const n = Math.max(0, Math.floor((ears[0].length - WIDE) / HOP)),
    shape = Float64Array.from({ length: WIDE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIDE)),
    edges = Array.from({ length: BANDS + 1 }, (_, b) => Math.round((40 * 250 ** (b / BANDS) * WIDE) / RATE)),
    note = Int8Array.from({ length: WIDE / 2 }, (_, i) => {
      const hz = (i * RATE) / WIDE;
      return hz < 90 || hz > 2000 ? -1 : ((Math.round(12 * Math.log2(hz / 440)) % 12) + 12) % 12;
    }),
    starts = new Float64Array(n),
    low = new Float64Array(n),
    tones = Array.from({ length: n }, () => new Float32Array(12)),
    re = new Float64Array(WIDE),
    im = new Float64Array(WIDE);
  let was = null;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < WIDE; i++) (re[i] = (sum(ears.map((y) => y[k * HOP + i])) / ears.length) * shape[i]), (im[i] = 0);
    fft(re, im);
    const now = Float64Array.from({ length: BANDS }, (_, b) => {
      let p = 0;
      for (let i = edges[b]; i < Math.max(edges[b] + 1, edges[b + 1]); i++) p += re[i] ** 2 + im[i] ** 2;
      return Math.log10(1 + 1e3 * Math.sqrt(p));
    });
    for (let i = 0; i < WIDE / 2; i++) if (note[i] >= 0) tones[k][note[i]] += Math.hypot(re[i], im[i]);
    if (was)
      for (let b = 0; b < BANDS; b++) {
        const more = Math.max(0, now[b] - was[b]);
        starts[k] += more;
        if (b < 10) low[k] += more;
      }
    was = now;
  }
  return { starts, low, tones };
}
// { first, bar }: when the first bar begins and how long one is, in seconds. On a beat many notes begin at once, and a bar begins
// on the beat where the bass begins and the harmony changes most. sure: how much clearer that beat is than the others
export function bars(ears, tempo, beats = 4) {
  const { starts, low, tones } = notes(ears),
    long = ears[0].length / RATE,
    spot = (t) => (t * RATE - 0.9 * WIDE) / HOP, // the block that first shows a note of this moment, with its end
    at = (f, t) => {
      const a = spot(t),
        i = Math.floor(a);
      return i < 0 || i + 1 >= f.length ? 0 : f[i] + (a - i) * (f[i + 1] - f[i]);
    },
    // The mean of something over moments with this distance
    mean = (f, first, step) => {
      let all = 0,
        n = 0;
      for (let t = first + Math.ceil((EDGE - first) / step) * step; t < long - EDGE; t += step) (all += f(t)), n++;
      return n ? all / n : 0;
    },
    around = (x, by, k) => Array.from({ length: 2 * k + 1 }, (_, i) => x + (i - k) * by);
  let beat = 60 / tempo,
    first = 0,
    most = -1;
  // Only a little around the tempo is tried, first coarsely and then finely.
  const search = (lengths, shifts) => {
    for (const b of lengths)
      for (const t of shifts(b)) {
        const s = mean((t) => at(starts, t), t, b);
        if (s > most) (most = s), (beat = b), (first = t);
      }
  };
  search(around(beat, beat * 2e-4, 12), (b) => Array.from({ length: Math.ceil(b / 0.008) }, (_, i) => i * 0.008));
  for (const fine of [4, 1, 0.25]) {
    const near = around(first, 0.001 * fine, 5);
    search(around(beat, beat * 1e-5 * fine, 5), () => near);
  }
  const bar = beats * beat,
    harmony = (from, to) => {
      const all = new Float64Array(12);
      for (let k = Math.max(0, Math.round(spot(from))); k < Math.min(tones.length, spot(to)); k++) for (let i = 0; i < 12; i++) all[i] += tones[k][i];
      const size = Math.hypot(...all) || 1;
      return all.map((x) => x / size);
    },
    changes = (t) => {
      const before = harmony(t - 2 * beat, t),
        after = harmony(t, t + 2 * beat);
      return 1 - sum(before.map((x, i) => x * after[i]));
    },
    share = (xs) => xs.map((x) => (sum(xs) ? (x * xs.length) / sum(xs) - 1 : 0)),
    each = (f) => share(Array.from({ length: beats }, (_, k) => mean(f, first + k * beat, bar))),
    bass = each((t) => at(low, t)),
    clear = each(changes).map((x, k) => x + bass[k]),
    one = clear.indexOf(Math.max(...clear));
  return { first: (((first + one * beat) % bar) + bar) % bar, bar, sure: clear[one] - Math.max(0, ...clear.filter((_, k) => k !== one)) };
}
