// The runtime. Compiled programs call the methods of R.
import { Fault } from "./lex.js";
import { TIME, digits, handy } from "./types.js";
import { wide } from "./type.js";
import * as K from "./color.js";
import { paced } from "./fields.js";
import { FPS, HAIR, flowApi } from "./flows.js";
import { explain } from "./why.js";
import { Tape, flat, tree1, tree2, unflat } from "./tape.js";
import { Followed, askAlong } from "./aim.js";

const { PI, abs, min, max, floor, round, hypot, sqrt, cos, sin } = Math;
const TAU = 2 * PI;
// Two numbers are equal if they differ by less than a billionth. Whole numbers are exact, up to the size at which
// the computer rounds them.
const near = (a, b, grain = 1) => {
  const size = max(abs(a), abs(b)),
    whole = size < 2 ** 53 && Number.isInteger(a) && Number.isInteger(b);
  return abs(a - b) <= (whole ? min(1e-9 * max(grain, size), 4e-15 * size) : 1e-9 * max(grain, size)) || abs(a - b) < 1e-300;
};
// Whether x is a whole number except for rounding errors.
const almost = (x) => abs(x - round(x)) <= min(1e-6, max(1e-9, 1e-15 * abs(x)));

function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Runtime {
  constructor(program) {
    this.program = program;
    this.L = Float64Array.from(program.lits);
    this.k = "";
    this.clock = 0;
    this.shift = 0;
    this.mouse = [0, 0];
    this.theme = { ink: [0.09, 0.09, 0.1, 1], paper: [1, 1, 1, 1] };
    this.dials = new Map();
    this.checks = new Map();
    this.firm = new Map(); // the claims in code that no frame changes
    this.cache = new Map();
    this.flows = new Map();
    this.books = new Map();
    this.frameNo = 0;
    this.touched = null;
    this.trails = new Map();
    this.extents = new Map();
    this.turns = new Map();
    this.call = null;
    this.made = new WeakMap();
    this.sigs = new WeakMap();
    this.count_ = 0;
    this.aspect = 1.5;
    this.epoch = 0; // increases when something is changed from outside
    this.builds = 0;
    this.building = false; // true while the code that no frame changes is running
    this.glance = false; // true while only the size of the picture matters
  }
  get tape() {
    return (this._tape ??= new Tape());
  }
  // A large list is identified by a number that it gets when it is made, so that it isn't read in every frame.
  epochOf(x) {
    let id = this.made.get(x);
    if (!id) this.made.set(x, (id = ++this.count_));
    return id;
  }
  get now() {
    return max(0, this.clock + this.shift);
  }
  at(dt, f) {
    const was = this.shift;
    this.shift = was + dt;
    try {
      return f();
    } finally {
      this.shift = was;
    }
  }

  // ---------------------------------------------------------------- ranges
  // Each range that is used as a value has a clock, which can be held.
  clockOf(id, dur, ends) {
    let c = this.dials.get(id);
    if (!c) {
      const info = this.program.dials.get(id);
      const span = ends && ends.length === 2 ? abs(ends[1] - ends[0]) : 0;
      const turns = info?.d === "" && span > 0 && near(span / TAU, round(span / TAU));
      this.dials.set(id, (c = { id, mode: info?.d === TIME ? "once" : turns ? "loop" : "swing", start: this.clock, held: null, steps: (ends?.length ?? 2) - 1 }));
    }
    c.dur = dur || (c.mode === "once" ? 8 : c.mode === "loop" ? 8 : 3.6) * max(1, c.steps * 0.8);
    return c;
  }
  period(c) {
    return c.mode === "loop" ? c.dur : c.mode === "once" ? c.dur + 1.6 : c.mode === "tell" ? c.dur + c.rest : 2 * c.dur + 0.9;
  }
  // The time since the current run started, in seconds.
  elapsed(c) {
    const p = this.period(c);
    const t = this.clock - c.start;
    return ((t % p) + p) % p;
  }
  position(c) {
    if (c.film) return c.film(this.shift);
    if (c.held != null) {
      if (!this.shift || this.cast?.steady) return c.held;
      const k = c.held + this.shift / c.dur;
      return c.mode === "loop" ? ((k % 1) + 1) % 1 : min(1, max(0, k));
    }
    const u = max(0, this.elapsed(c) + this.shift);
    if (c.mode === "loop") return u / c.dur;
    if (c.mode === "once" || c.mode === "tell") return min(1, u / c.dur);
    const rest = 0.45;
    // In steps, each step gets the same time.
    if (c.even) {
      const j = floor((u < c.dur ? u : max(0, 2 * c.dur + rest - u)) * ((c.even + 1) / c.dur));
      return min(c.even, j) / c.even;
    }
    if (u < c.dur) return 0.5 - 0.5 * cos((PI * u) / c.dur);
    if (u < c.dur + rest) return 1;
    if (u < 2 * c.dur + rest) return 0.5 + 0.5 * cos((PI * (u - c.dur - rest)) / c.dur);
    return 0;
  }
  // Continues from the state of an earlier version of the same program.
  resume(was) {
    const old = [...was.dials.values()];
    let i = 0;
    for (const c of this.dials.values()) {
      const o = old[i++];
      if (o?.mode !== c.mode) continue;
      c.held = o.held;
      c.start = o.start;
    }
    this.clock = was.clock;
    this.epoch++;
  }
  hold(id, k) {
    const c = this.dials.get(id);
    if (!c) return;
    c.held = c.mode === "open" ? max(0, k) : min(1, max(0, k));
    this.epoch++;
  }
  release(id) {
    const c = this.dials.get(id);
    if (!c || c.held == null) return;
    const k = c.held;
    c.held = null;
    this.epoch++;
    if (c.mode === "open") return void (c.start = this.clock - k);
    c.start = this.clock - (c.mode === "swing" && !c.even ? (Math.acos(1 - 2 * k) / PI) * c.dur : k * c.dur);
  }
  dial(id, dur, by, ...ends) {
    const c = this.clockOf(id, dur, ends),
      [a, b] = ends,
      n = ends.length - 1;
    // The number of steps.
    c.even = by && n === 1 ? floor(abs((b - a) / by) + 1e-6) : 0;
    const p = this.position(c),
      i = min(n - 1, floor(p * n));
    let x = p >= 1 ? ends[n] : ends[i] + (ends[i + 1] - ends[i]) * (p * n - i);
    if (by && n === 1) {
      x = a + Math.sign(b - a) * abs(by) * round(p * c.even);
      if (abs(x - a) > abs(b - a)) x = b; // the last step can miss the end by a rounding error
    } else if (by) {
      x = a + round((x - a) / by) * by;
      if (x > max(...ends)) x -= abs(by);
      if (x < min(...ends)) x += abs(by);
    }
    if (!this.shift) (c.value = x), (c.ends = ends), (c.by = by);
    this.touched?.add(c);
    return x;
  }
  // 0.. counts up without an end, by one unit per second.
  onward(id, from, unit, dur, by) {
    let c = this.dials.get(id);
    if (!c) this.dials.set(id, (c = { id, mode: "open", start: this.clock, held: null }));
    c.dur = dur || 1;
    const u = max(0, (c.held ?? this.clock - c.start) + this.shift);
    let x = from + (unit * u) / c.dur;
    if (by) x = from + floor((x - from) / by + 1e-9) * by;
    if (!this.shift) c.value = x;
    this.touched?.add(c);
    return x;
  }
  phase(id, dur, steps) {
    const c = this.clockOf(id, dur, null);
    c.steps = steps;
    const k = this.position(c);
    if (!this.shift) c.value = k;
    this.touched?.add(c);
    return k * steps;
  }
  between(k, xs, f) {
    const i = min(xs.length - 2, max(0, floor(k)));
    return f(xs[i], xs[i + 1], k - i);
  }
  mixv(k, ps) {
    return this.between(k, ps, (a, b, t) => a.map((x, i) => x + (b[i] - x) * t));
  }
  mixv2(a, b, k) {
    return a.map((x, i) => x + (b[i] - x) * k);
  }
  // Lists and records are blended number by number.
  mixt(k, xs, span) {
    return this.between(k, xs, (a, b, t) => this.blend(a, b, t, span));
  }
  blend(a, b, t, span) {
    if (typeof a === "number") return a + (b - a) * t;
    if (!Array.isArray(a)) return Object.fromEntries(Object.entries(a).map(([k, x]) => [k, k === "_k" ? x : this.blend(x, b[k], t, span)]));
    if (a.length !== b.length) throw new Fault(`One of these lists has ${a.length} in it, and the other has ${b.length}.`, span, "Both lists need the same number of items.");
    return a.map((x, i) => this.blend(x, b[i], t, span));
  }
  mixcs(k, cs) {
    return this.between(k, cs, K.mixc);
  }
  morph(k, ps) {
    return this.between(k, ps, (a, b, t) => (t <= 0 ? a : t >= 1 ? b : { m: "morph", a, b, t }));
  }

  // ---------------------------------------------------------------- numbers and lists
  say(x, f, name) {
    [f, name] = handy(x, f, name);
    const tight = name === "°" || name === "%";
    return digits(x / f, 3, !!name) + (name ? (tight ? "" : " ") + name : "");
  }
  hex = (c) => "#" + c.slice(0, 3).map((x) => round(255 * min(1, max(0, x))).toString(16).padStart(2, "0")).join("");
  same = near;
  equal(a, b, grain) {
    if (typeof a === "number") return near(a, b, grain);
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => this.equal(x, b[i], grain));
    if (a && typeof a === "object") return Object.keys(a).every((k) => k === "_k" || this.equal(a[k], b?.[k]));
    return a === b;
  }
  // 360° / 120° is computed as slightly less than 3, but should count as 3.
  floor = (x) => (almost(x) ? round(x) : floor(x));
  ceil = (x) => (almost(x) ? round(x) : Math.ceil(x));
  round = (x) => this.floor(x + 0.5);
  // Adding 0 turns -0 into 0, so that the angle of (-1, -0) is 180° and not -180°.
  angle = (x, y) => Math.atan2(y + 0, x + 0);
  mod = (a, b) => {
    const r = ((a % b) + b) % b;
    return (Number.isInteger(a) && Number.isInteger(b)) || abs(b - r) > 1e-9 * abs(b) ? r : 0;
  };
  mix = (a, b, k) => a + (b - a) * k;
  smooth(a, b, x) {
    const t = min(1, max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  unit(p) {
    const l = hypot(...p) || 1;
    return p.map((x) => x / l);
  }
  // A loop from lo to hi runs once more than this.
  steps(lo, hi, by, at) {
    const n = floor((hi - lo) / by + 1e-6);
    if (n < 3e6) return n;
    if (n !== n || by === 0) throw new Fault(by === 0 ? "This range counts in steps of 0, so it never gets anywhere." : "One end of this range is undefined.", at);
    throw new Fault(n === Infinity ? "This range never ends." : `This range has ${digits(n + 1)} numbers in it.`, at, "The limit is 3 million. Use bigger steps, or paint the picture one pixel at a time.");
  }
  // The time that a dial takes, if it is computed.
  lasting(time, at) {
    if (time > 0) return time;
    throw new Fault(`A dial can’t move in ${digits(time)} s.`, at, "The time after in has to be more than 0.");
  }
  count(lo, hi, by, at) {
    const n = this.steps(lo, hi, by, at),
      out = [];
    for (let i = 0; i <= n; i++) out.push(lo + i * by);
    return out;
  }
  range = (...ends) => ends;
  nth(xs, i, at) {
    if (!almost(i)) throw new Fault(i === i ? `Items have whole numbers, so there is no item ${digits(i)}.` : "The number of this item is undefined.", at, i === i ? "To round it, write xs[round(k)]. A dial moves in whole numbers with by 1, like k = 1..5 by 1." : undefined);
    const x = xs[round(i) - 1];
    if (x === undefined) throw new Fault(xs.length ? `This list has ${xs.length} items, so there is no item ${round(i)}.` : "This list is empty.", at, xs.length && round(i) === 0 ? "The first item is number 1." : undefined);
    return x;
  }
  // [a, b] = xs: one of the n names in a pattern. With "...", the list can have more items than that.
  part(xs, i, n, more, at) {
    if (more ? xs.length < n : xs.length !== n) this.unfit(xs, n, more, at);
    return xs[i < 0 ? xs.length + i : i];
  }
  unfit(xs, n, more, at) {
    const items = (k) => `${k} item${k === 1 ? "" : "s"}`;
    const fits = Array.isArray(xs) && (more ? xs.length >= n : xs.length === n);
    throw new Fault(fits ? "A list inside this one doesn’t fit this pattern." : `This pattern is for a list of ${more ? "at least " : ""}${items(n)}, and this one has ${xs.length}.`, at, !fits && !more && xs.length > n ? "To take the other items as well, end the pattern with ...rest." : undefined);
  }
  keyOf(x, i) {
    return typeof x === "number" ? +x.toPrecision(12) : typeof x === "string" ? x : (x?._k ?? i);
  }
  map(xs, f) {
    const k0 = this.k;
    const out = xs.map((x, i) => {
      const k = this.keyOf(x, i);
      this.k = k0 + "/" + k;
      const y = f(x);
      if (y && typeof y === "object" && !Array.isArray(y) && !y.m) y._k = k;
      return y;
    });
    this.k = k0;
    return out;
  }
  sort(xs, f) {
    return f ? xs.map((x) => [f(x), x]).sort((a, b) => a[0] - b[0]).map((p) => p[1]) : [...xs].sort((a, b) => a - b);
  }
  sum(xs, n) {
    if (!n) return xs.reduce((a, b) => a + b, 0);
    return Array.from({ length: n }, (_, i) => xs.reduce((a, b) => a + b[i], 0));
  }
  mean(xs, n) {
    return n ? this.sum(xs, n).map((x) => x / xs.length) : this.sum(xs) / xs.length;
  }
  max = (xs) => xs.reduce((a, b) => max(a, b), -Infinity);
  min = (xs) => xs.reduce((a, b) => min(a, b), Infinity);
  keep1(id, parts, make) {
    const key = id + ":" + parts.join();
    let c = this.cache.get(id);
    if (!c || c.key !== key) this.cache.set(id, (c = { key, v: make() }));
    return c.v;
  }
  random(id, seed, n, lo, hi, by, at) {
    return this.keep1(id, [n, lo, hi, by], () => {
      const r = rng(seed * 101 + 11),
        steps = by ? this.steps(lo, hi, by, at) + 1 : 0;
      return Array.from({ length: max(0, round(n)) }, () => (by ? lo + by * floor(steps * r()) : lo + (hi - lo) * r()));
    });
  }
  shuffle(id, seed, xs) {
    return this.keep1(id, xs.length < 5000 ? xs.map((x) => (typeof x === "number" ? x : (x?._k ?? 0))) : [xs.length], () => {
      const r = rng(seed * 101 + 7),
        a = [...xs];
      for (let i = a.length - 1; i > 0; i--) {
        const j = floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    });
  }
  // A string or number that identifies a value. Values are never modified after they are made.
  sig(x) {
    if (typeof x !== "object" || !x) return x;
    let s = this.sigs.get(x);
    if (s === undefined) this.sigs.set(x, (s = JSON.stringify(x)));
    return s;
  }
  // A function together with the values that it was made with.
  signed(f, made) {
    const g = (...xs) => f(...xs);
    g.made = made.join();
    return g;
  }
  noCase(name, args, s, e) {
    const text = args.map((a) => (typeof a === "number" ? digits(a) : Array.isArray(a) ? "[" + a.slice(0, 4).map((x) => (typeof x === "number" ? digits(x) : "…")).join(", ") + (a.length > 4 ? ", …" : "") + "]" : String(a))).join(", ");
    throw new Fault(`None of the cases of ${name} covers ${name}(${text}).`, [s, e], `Add a case that does, like ${name}(${args.map(() => "x").join(", ")}) = …`);
  }

  // ---------------------------------------------------------------- color
  mixc = K.mixc;
  hue = K.hue;
  fire = K.fire;
  spectrum = K.spectrum;
  noise = K.noise;
  stars = K.stars;
  rgb = (r, g, b) => [r, g, b, 1];
  addc = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], 1];
  subc = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], 1];
  mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k, a[3] ?? 1];
  tintc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2], 1];

  // ---------------------------------------------------------------- claims
  keep(id, ok, l, r, f, u) {
    this.claimed(id, { ok, l, r, f, u });
  }
  // A claim can be checked many times in one frame. If it fails once, it has failed.
  claimed(id, c) {
    const checks = this.building ? this.firm : this.checks,
      was = checks.get(id);
    if (!was || (was.ok && !(c.ok && was.to > c.to))) checks.set(id, c);
  }

  // ---------------------------------------------------------------- pictures
  leaf(m, i, more) {
    if (++this.leaves > 3e6) throw new Fault("This picture has more than 3 million parts.", null, "Paint it one pixel at a time instead, with paint(p => …).");
    return { m, i, k: this.k, ...more };
  }
  toomany(name, at) {
    throw new Fault(`${name} was called more than 100 million times for one picture.`, at, "If each call makes two more, their number doubles with every step. Carry the results along as inputs instead, like f(n, a, b) = if n == 0 then a else f(n - 1, b, a + b).");
  }
  group = (items) => (items.length === 1 ? items[0] : { m: "group", items });
  // The pictures of a loop. Their first lines are drawn together, then their second lines, and so on.
  many = (items) => (items.length === 1 ? items[0] : { m: "group", items, many: true });
  dot(i, p) {
    return this.leaf("dot", i, { p });
  }
  circle(i, r) {
    return this.leaf("circle", i, { r: abs(r), fill: true });
  }
  ring(i, r) {
    return this.leaf("circle", i, { r: abs(r), fill: false });
  }
  poly(i, pts, closed = true, fill = true, more) {
    return this.leaf("path", i, { pts, closed, fill, ...more });
  }
  rect(i, w, h) {
    const x = w / 2,
      y = h / 2;
    return this.poly(i, [[-x, -y], [x, -y], [x, y], [-x, y]]);
  }
  box(i, w, h) {
    return this.poly(i, [[0, 0], [w, 0], [w, h], [0, h]]);
  }
  ramp(i, w, h) {
    return this.poly(i, [[0, 0], [w, 0], [w, h]], true, true, { slope: h / w });
  }
  polygon(i, pts) {
    return this.poly(i, pts);
  }
  path(i, pts) {
    return this.poly(i, pts, false, false);
  }
  line(i, a, b) {
    return this.poly(i, [a, b], false, false, { slope: (b[1] - a[1]) / (b[0] - a[0]) });
  }
  arrow(i, a, b) {
    return this.poly(i, [a, b], false, false, { head: true, slope: (b[1] - a[1]) / (b[0] - a[0]) });
  }
  arc(i, r, from, to) {
    const n = max(2, Math.ceil((abs(to - from) / TAU) * 120));
    return this.poly(i, Array.from({ length: n + 1 }, (_, j) => {
      const a = from + ((to - from) * j) / n;
      return [r * cos(a), r * sin(a)];
    }), false, false);
  }
  // at: the numbers to use, if they are given with by.
  curve(i, f, a, b, at) {
    const pts = at ? at.map((x) => f(x)) : along(f, a, b, (all) => {
      const box = bounds([{ m: "path", pts: all.filter((p) => p.every(Number.isFinite)) }]) || [0, 0, 0, 0];
      const far = 0.002 * hypot(box[2] - box[0], box[3] - box[1]);
      return (p, q, r) => hypot(p[0] - (q[0] + r[0]) / 2, p[1] - (q[1] + r[1]) / 2) > far;
    });
    return this.poly(i, pts, false, false);
  }
  // A graph keeps its own coordinates, so that a dot at (x, f(x)) is on the curve. Its box never shrinks, so
  // that the graph doesn't move while the curve does.
  // If one line draws several graphs, they are told apart by their order, which is the same in every
  // frame.
  turn(id) {
    if (this.turns.frame !== this.frameNo) (this.turns = new Map()), (this.turns.frame = this.frameNo);
    const n = this.turns.get(id) || 0;
    this.turns.set(id, n + 1);
    return id + "|" + this.k + "|" + n;
  }
  extent(id, box) {
    let c = this.extents.get(id);
    if (!c || c.epoch !== this.epoch) this.extents.set(id, (c = { epoch: this.epoch, box: [...box] }));
    const b = c.box;
    for (const k of [0, 1]) (b[k] = min(b[k], box[k])), (b[k + 2] = max(b[k + 2], box[k + 2]));
    return b;
  }
  plot(i, f, a, b, both, at) {
    const ys = at ? at.map((x) => f(x)) : along(f, a, b, (all) => {
        const s = all.filter(Number.isFinite).sort((p, q) => p - q);
        const far = 0.004 * (s[floor(s.length * 0.98)] - s[floor(s.length * 0.02)]);
        return (p, q, r) => abs(p - (q + r) / 2) > far;
      }),
      n = ys.length - 1,
      xs = at || ys.map((_, j) => a + ((b - a) * j) / n);
    const ok = ys.filter(Number.isFinite).sort((p, q) => p - q);
    let lo = min(0, ok[0] ?? 0),
      hi = max(0, ok.at(-1) ?? 0);
    // Near a pole, such as 1/x at 0, the function goes to infinity. Show only a part of that.
    const far = ok.length && 40 * (abs(ok[floor(ok.length / 2)]) + abs(ok[floor(ok.length * 0.75)] - ok[floor(ok.length * 0.25)]));
    const pole = (j) => !Number.isFinite(ys[j]) || (j < n && ys[j] * ys[j + 1] < 0 && min(abs(ys[j]), abs(ys[j + 1])) > far);
    if (far > 0 && ys.some((y, j) => pole(j) || abs(y) === Infinity) && max(hi, -lo) > far / 4) {
      const p = ok[floor(ok.length * 0.1)],
        q = ok[floor(ok.length * 0.9)],
        room = (q - p) * 0.4;
      (lo = max(lo, min(0, p - room))), (hi = min(hi, max(0, q + room)));
    }
    if (hi - lo < 1e-12) hi = lo + 1;
    const runs = [];
    let run = null;
    const cut = (j, k) => {
      // The point between two samples where the curve leaves the graph.
      const edge = ys[k] > hi ? hi : lo,
        t = (edge - ys[j]) / (ys[k] - ys[j]);
      return [xs[j] + (xs[k] - xs[j]) * t, edge];
    };
    const inside = (y) => Number.isFinite(y) && y >= lo && y <= hi;
    for (let j = 0; j <= n; j++) {
      if (inside(ys[j])) {
        if (!run) {
          runs.push((run = []));
          if (j && Number.isFinite(ys[j - 1]) && !pole(j - 1)) run.push(cut(j, j - 1));
        }
        run.push([xs[j], ys[j]]);
        if (j < n && pole(j)) run = null;
        else if (j < n && Number.isFinite(ys[j + 1]) && !inside(ys[j + 1])) run.push(cut(j, j + 1)), (run = null);
      } else run = null;
    }
    return { m: "graph", both, box: this.extent(this.turn(i), [min(a, b), lo, max(a, b), hi]), a: this.group([this.style(this.path(-i - 1, [[a, 0], [b, 0]]), { fade: 0.3 }), ...runs.map((r) => this.path(i, r))]) };
  }
  axes(i, a, fx, ux, fy, uy) {
    const list = graphs(a);
    let b = null;
    for (const g of list) if (g.box) b = b ? [min(b[0], g.box[0]), min(b[1], g.box[1]), max(b[2], g.box[2]), max(b[3], g.box[3])] : g.box;
    b ||= this.extent(this.turn("axes" + i), bounds(flatten(a, ID, RAW)) || [0, 0, 1, 1]);
    const row = list.some((g) => g.free);
    const marks = [];
    const put = (at, s, ox, oy, k) => marks.push(this.style(this.at0({ ...this.text(-i - 1, s, 0.72), k: this.k + k, ox, oy }, at), { fade: 0.62 }));
    const X = row ? ticks(1, b[2] - 0.4, 1, "", 12, 1) : ticks(b[0], b[2], fx, ux, 6),
      Y = ticks(b[1], b[3], fy, uy, 5);
    X.forEach((t, j) => put([t.at, b[1]], t.s + (j === X.length - 1 && ux && !row ? unitTail(ux) : ""), 0, -1, "x" + t.s));
    Y.forEach((t, j) => {
      marks.push(this.style({ ...this.path(-i - 1, [[b[0], t.at], [b[2], t.at]]), k: this.k + "y" + t.s }, { fade: 0.12 }));
      put([b[0], t.at], t.s + (j === Y.length - 1 && uy ? unitTail(uy) : ""), -1, 0, "l" + t.s);
    });
    return this.group([...marks, a]);
  }
  // A graph as a picture that can be placed beside others.
  graph(i, a) {
    if (a.m === "graph") return { ...a, both: true };
    const id = this.turn("graph" + i);
    return { m: "graph", both: true, a, grow: (box) => this.extent(id, box) };
  }
  text(i, s, size = 1, runs) {
    return this.leaf("text", i, { s: String(s), size, ox: 0, oy: 0, runs });
  }
  cells(i, strings) {
    const n = strings.length;
    return this.group(strings.map((s, j) => {
      const k0 = this.k;
      this.k = k0 + "/" + j;
      // The text in a box scales with the box, and is never wider than it.
      const size = min(0.42, 0.74 / wide(s));
      const g = this.group([this.style(this.at0(this.rect(i, 0.9, 0.9), [j - (n - 1) / 2, 0]), { outline: true, fade: 0.5 }), this.at0({ ...this.text(i, s, size), set: true, wide: wide(s) * size }, [j - (n - 1) / 2, 0])]);
      this.k = k0;
      return g;
    }));
  }
  // Bar number k is at x = k, and its height is the value.
  bars(i, xs, both) {
    const k0 = this.k;
    const seen = new Map();
    const out = xs.map((x, j) => {
      const c = (seen.get(x) || 0) + 1;
      seen.set(x, c);
      this.k = k0 + "/" + x + (c > 1 ? "#" + c : "");
      return this.poly(i, [[j + 0.6, 0], [j + 1.4, 0], [j + 1.4, x], [j + 0.6, x]]);
    });
    this.k = k0;
    return { m: "graph", both, free: true, box: this.extent(this.turn(i), [0.6, min(0, ...xs), max(1, xs.length) + 0.4, max(1e-12, ...xs)]), a: this.group(out) };
  }
  at0(a, p) {
    return p.length === 3 ? { m: "xf", a, x: [1, 0, 0, 1, p[0], p[1]], z: p[2] } : { m: "xf", a, x: [1, 0, 0, 1, p[0], p[1]] };
  }
  xat = this.at0;
  spin(a, t) {
    return { m: "xf", a, x: [cos(t), sin(t), -sin(t), cos(t), 0, 0] };
  }
  scale(a, k, ky = k) {
    return { m: "xf", a, x: [k, 0, 0, ky, 0, 0] };
  }
  flip(a) {
    return { m: "xf", a, x: [-1, 0, 0, 1, 0, 0] };
  }
  style = (a, s) => ({ m: "style", a, ...s });
  ink = (a, ink) => ({ m: "style", a, ink });
  fade = (a, fade) => ({ m: "style", a, fade: min(1, max(0, fade)) });
  thick = (a, thick) => ({ m: "style", a, thick });
  outline = (a) => ({ m: "style", a, outline: true });
  dashed = (a) => ({ m: "style", a, dash: true });
  glow = (a) => ({ m: "style", a, glow: true });
  fit(a, w, h) {
    return { m: "fit", a, w: abs(w), h: abs(h) };
  }
  place(a, ref, dx, dy, gap = null) {
    return { m: "place", a, ref, dx, dy, gap };
  }
  row(pics, gap, down) {
    // A column that contains only text is set as lines of text.
    if (down && pics.length && pics.every((p) => bare(p).m === "text")) return this.stack(pics, gap ?? 0);
    return { m: "row", items: pics, gap, down };
  }
  // Text and numbers without a position are stacked.
  stack(items, gap = 0) {
    const dress = (p, more) => (p.m === "style" ? { ...p, a: dress(p.a, more) } : { ...p, ...more });
    const word = items.map(bare);
    if (word.every((w) => w.m === "text")) {
      // Labels have a fixed size on screen, so the distance between lines is measured in letters and not in the
      // units of the picture.
      const tall = word.map((w) => 1.36 * w.size + gap);
      let y = tall.reduce((a, b) => a + b, 0) / 2;
      return this.group(items.map((p, i) => {
        y -= tall[i];
        return dress(p, { oy: (y + tall[i] / 2) / (0.85 * word[i].size) });
      }));
    }
    return { m: "row", items: items.map((p, i) => (word[i].m === "text" ? dress(p, { set: true, wide: wide(word[i].s) * word[i].size }) : p)), gap: 1.1, down: true, left: true };
  }
  // These two are for slopes: through a flow, and with respect to the moment.
  followed(spec) {
    return new Followed(this, spec);
  }
  askAlong(flow, t) {
    return askAlong(this.tape, flow, t);
  }
  // The past doesn't change, so a trail only computes what is new since the last frame. A function that draws
  // a trail is written inline at each call, so each call has its own key. If the trail was given a function of
  // the time since each moment, ago is 1. If that function also depends on earlier values, ago is 2, and
  // nothing can be kept from one frame to the next.
  trail(i, call, f, last, ago) {
    const key = call + "|" + this.k;
    const set = (this.touched = new Set()),
      cast = (this.cast = { list: [], read: new Set(), playing: false, steady: false, at: 0 });
    const head = ago ? f()(0) : f();
    this.touched = null;
    const flows = [...cast.read],
      born = min(...flows.map((g) => this.now - g.from));
    cast.playing = true;
    // If the path also depends on a flow, a dial that is held counts as a plain number.
    cast.steady = flows.length > 0 || [...set].some((c) => c.mode === "open");
    let span = last;
    if (!span) {
      span = born;
      for (const c of set) {
        if (flows.length && c.mode !== "open") continue;
        if (c.film) span = min(span, c.dur * c.film(0));
        else if (c.mode === "open") span = min(span, c.held ?? this.clock - c.start);
        else {
          const u = c.held != null ? c.held * c.dur : this.elapsed(c);
          span = min(span, c.mode === "swing" ? (u > c.dur ? 0 : u) : min(u, c.dur));
        }
      }
      if (span === Infinity) span = min(this.now, 30);
      span = min(span, flows.length ? 30 : 90);
    } else if (!set.size || flows.length) span = min(span, this.now, born);
    // To find out how far it goes, 40 points are enough.
    const step = this.glance ? max(span / 40, 1 / 60) : span > 20 ? 1 / 30 : span > 6 || !last ? 1 / 60 : 1 / 120;
    const from = Math.ceil((this.clock - span) / step),
      to = Math.ceil(this.clock / step) - 1;
    let c = this.trails.get(key);
    const known = c && c.epoch === this.epoch && c.step === step && from >= c.from && to >= c.to && from <= c.to + 1 && c.past.length === flows.length && c.past.every(([g, v], j) => g === flows[j] && v === g.version);
    if (!known) this.trails.set(key, (c = { epoch: this.epoch, step, from, to: from - 1, pts: [], past: flows.map((g) => [g, g.version]) }));
    for (const g of flows) g.room = max(g.room, Math.ceil((span + 1) * FPS));
    while (c.to < to) (cast.at = 0), ++c.to, c.pts.push(ago > 1 ? c.to : this.at(c.to * step - this.clock, f));
    if (from > c.from) c.pts.splice(0, from - c.from), (c.from = from);
    c.seen = this.frameNo;
    const since = (j) => this.clock - (c.from + j) * step;
    const pts = !ago ? c.pts.slice() : ago > 1 ? c.pts.map((_, j) => ((cast.at = 0), this.at(-since(j), () => f()(since(j))))) : c.pts.map((g, j) => g(since(j)));
    this.cast = null;
    pts.push(head);
    const fades = !!last || !set.size || flows.length > 0;
    // Where an event moved the point, the path has a gap.
    const cuts = [...new Set(flows.flatMap((g) => g.cuts.map((q) => Math.ceil((g.from + (q - HAIR) / FPS) / step) - c.from)))].filter((j) => j > 0 && j < pts.length).sort((a, b) => a - b);
    if (!cuts.length) return this.leaf("path", i, { pts, closed: false, fill: false, trail: fades });
    const ends = [0, ...cuts, pts.length];
    return this.group(cuts.concat(0).map((_, n) => ({ ...this.leaf("path", i, { pts: pts.slice(ends[n], ends[n + 1]), closed: false, fill: false, trail: fades && [ends[n] / pts.length, ends[n + 1] / pts.length] }), k: this.k + "~" + n })).filter((l) => l.pts.length > 1));
  }
  paint(i, shader, u, fields) {
    return this.leaf("gpu", i, { shader, u, fields: fields.map(paced) });
  }
  view(i, shader, u, fields, from, to, zoom, fn) {
    return this.leaf("gpu", i, { shader, u, fields: fields.map(paced), cam: { from, to, zoom, fn } });
  }
  sound(i, f, wide) {
    return this.leaf("sound", i, { f, wide });
  }
  pack(xs, wide, f) {
    const out = new Float32Array(max(1, xs.length) * wide * 4);
    xs.forEach((x, i) => out.set(f(x), i * wide * 4));
    return { data: out, w: max(1, xs.length) * wide };
  }
  measure(pic, what) {
    return measure(pic, what);
  }
  boundsOf(pic) {
    return bounds(flatten(pic));
  }

  // ---------------------------------------------------------------- film
  film(shots) {
    const { plan } = this;
    const t = this.now % plan.total;
    this.says = shots.map((s) => s.say);
    let i = plan.shots.findIndex((s) => t < s.start + s.dur);
    if (i < 0) i = shots.length - 1;
    this.shot = i;
    // A shot that has only words keeps the picture before it.
    const seen = (i) => {
      while (i >= 0 && !shots[i].pic) i--;
      return i;
    };
    const now = seen(i),
      was = shots[i].pic ? seen(i - 1) : -1;
    if (now < 0) return this.group([]);
    const u = (t - plan.shots[i].start) / 0.8;
    const b = shots[now].pic();
    if (was < 0 || u >= 1) return b;
    const k = u * u * (3 - 2 * u);
    return { m: "morph", a: shots[was].pic(), b, t: k };
  }

  // ---------------------------------------------------------------- why
  see(id, v, t) {
    const { seen } = this.call;
    const had = seen.get(id);
    had ? had.push([v, t]) : seen.set(id, [[v, t]]);
  }
  chose(i) {
    this.call.clause = i;
  }
  enter(node, def, args, t, run) {
    const up = this.call;
    if (++this.calls > 2e4) throw new Fault("This call has too many steps to show.", null, "Try it with smaller inputs.");
    const c = (this.call = { node, def, args, seen: new Map(), kids: [], clause: 0, depth: up.depth + 1 });
    up.kids.push(c);
    c.result = [run(), t];
    this.call = up;
    return c.result[0];
  }
  trace(run) {
    const was = this.call;
    this.calls = 0;
    const root = (this.call = { node: null, def: null, args: [], seen: new Map(), kids: [], depth: -1 });
    root.value = run();
    this.call = was;
    return root;
  }
  why(id, node, dyn, run) {
    let c = this.cache.get("why" + id);
    // An explanation is kept until something that it could depend on changes.
    const sig = dyn ? [...this.dials.entries()].filter(([k]) => k !== id).map(([, d]) => d.value).join() + (this.flows.size ? "|" + this.clock : "") + this.mouse : "";
    if (!c || c.epoch !== this.epoch || c.sig !== sig || c.aspect !== this.aspect) {
      const told = explain(this.trace(run), node, this);
      this.cache.set("why" + id, (c = { epoch: this.epoch, sig, aspect: this.aspect, told }));
    }
    const k = this.clockOf(id, c.told.time, null);
    k.mode = "tell";
    k.rest = c.told.rest ?? 4;
    k.steps = 1;
    const at = this.position(k);
    if (!this.shift) k.value = at;
    // The space that it needs at the end.
    const { told } = c;
    return { m: "group", items: [told.draw(at, id)], room: () => (told.room ??= bounds(flatten(told.draw(1, id)))) };
  }
}
Runtime.prototype.at0 = function (a, p) {
  return { m: "xf", a, x: [1, 0, 0, 1, p[0], p[1]], z: p[2] || 0 };
};
// R.at is called with a function to shift the clock, and with a point to move a picture.
const shiftClock = Runtime.prototype.at;
Runtime.prototype.at = function (a, b) {
  return typeof b === "function" ? shiftClock.call(this, a, b) : this.at0(a, b);
};
Object.assign(Runtime.prototype, flowApi, { flat, unflat, tree1, tree2 });

// ------------------------------------------------------------------ flattening
// A picture is a tree. This walks through it once and returns marks in one set of coordinates, each with a
// key by which it can be recognized in another picture.
const ID = [1, 0, 0, 1, 0, 0];
export const moved = (m, [x, y]) => (m ? [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] : [x, y]);
export const undo = (m) => {
  if (!m) return ID;
  const d = m[0] * m[3] - m[1] * m[2] || 1e-30;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const PLAIN = { ink: null, alpha: 1, thick: 1, outline: false, dash: false, glow: false, z: 0, graph: undefined };

const unitTail = (u) => (u === "°" || u === "%" ? u : " " + u);
// Round numbers between two ends, in the unit that is printed.
function ticks(a, b, f, unit, most, least = 0) {
  const lo = a / f,
    hi = b / f;
  const steps = unit === "°" ? [1, 5, 15, 30, 45, 90, 180, 360, 720] : unit === "h" ? [1, 2, 3, 6, 12, 24] : /^(s|min)$/.test(unit) ? [1, 2, 5, 10, 15, 30, 60] : [];
  let step = steps.find((s) => (hi - lo) / s <= most && (hi - lo) / s >= 1.5);
  if (!step) {
    const p = 10 ** floor(Math.log10((hi - lo) / most));
    step = max(least, [1, 2, 5, 10].map((k) => k * p).find((s) => (hi - lo) / s <= most) || p * 10);
  }
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-6); k * step <= hi + step * 1e-6; k++) out.push({ at: k * step * f, s: digits(+(k * step).toPrecision(10)) });
  return out;
}
// The graphs that share a space with this picture, which are the ones that haven't been moved or turned.
function graphs(pic, out = []) {
  if (pic.m === "graph") out.push(pic);
  else if (pic.m === "group") for (const p of pic.items) graphs(p, out);
  else if (pic.m === "style") graphs(pic.a, out);
  else if (pic.m === "morph") graphs(pic.a, out), graphs(pic.b, out);
  return out;
}
// A graph is drawn to scale if that gives a good shape. If it would be too flat, or if the axes have
// different units, it is stretched together with everything that is drawn on it.
function space(list) {
  let box = null;
  for (const g of list) {
    const b = g.box || (g.grow ? g.grow(bounds(flatten(g.a, ID, RAW)) || [0, 0, 1, 1]) : null);
    if (b) box = box ? [min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3])] : b;
  }
  return box;
}
function stretch(list) {
  const box = space(list);
  if (!box) return [ID, 1];
  const w = box[2] - box[0] || 1,
    h = box[3] - box[1] || 1;
  if (list.some((g) => g.both)) {
    const x = 4 / w,
      y = 2.4 / h;
    return [[x, 0, 0, y, (-x * (box[0] + box[2])) / 2, (-y * (box[1] + box[3])) / 2], sqrt(x * y)];
  }
  const y = w / h / (list.some((g) => g.free) ? 5 / 3 : min(3.2, max(0.8, w / h)));
  return abs(y - 1) < 1e-9 ? [ID, 1] : [[1, 0, 0, y, 0, 0], sqrt(y)];
}
const onGraph = (list, m, st) => {
  const [x, s] = stretch(list);
  return [x === ID ? m : mul(m, x), { ...st, graph: "on", thick: st.thick / s }];
};
const RAW = { ...PLAIN, graph: "on" };

// The first line of a program is at the back. Ink and light are drawn differently, so the marks are in
// layers: even layers are ink and odd layers are light. Light is added to the layers under it.
const lit = (m) => !!m.glow && m.m !== "text";
const seat = (level, light) => level + ((level & 1) === +light ? 0 : 1);
function put(out, m) {
  if (m.m !== "gpu" && m.m !== "sound") m.level = out.level = seat(out.level ?? 0, lit(m));
  out.push(m);
}
export function flatten(pic, m = ID, st = PLAIN, out = []) {
  switch (pic.m) {
    case "group": {
      if (!st.graph) {
        const list = graphs(pic);
        if (list.length) [m, st] = onGraph(list, m, st);
        else st = { ...st, graph: "none" };
      }
      const from = out.level ?? 0;
      let top = from;
      for (const p of pic.items) {
        if (pic.many) out.level = from;
        flatten(p, m, st, out);
        top = max(top, out.level ?? 0);
      }
      out.level = top;
      return out;
    }
    case "graph":
      // This is around a whole picture, so it includes the graphs in it.
      if (st.graph !== "on") [m, st] = onGraph(pic.grow ? [pic, ...graphs(pic.a).map((g) => ({ ...g, both: true }))] : [pic], m, st);
      return flatten(pic.a, m, st, out);
    case "xf": {
      const n = mul(m, pic.x);
      return flatten(pic.a, n, pic.z || st.graph === "none" ? { ...st, z: st.z + (pic.z || 0), graph: st.graph === "none" ? undefined : st.graph } : st, out);
    }
    case "style":
      return flatten(pic.a, m, {
        ...st, ink: pic.ink ?? st.ink, alpha: st.alpha * (pic.fade ?? 1), thick: st.thick * (pic.thick ?? 1),
        outline: st.outline || !!pic.outline, dash: st.dash || !!pic.dash, glow: st.glow || !!pic.glow,
      }, out);
    case "morph":
      if (!st.graph) {
        const list = graphs(pic);
        if (list.length) [m, st] = onGraph(list, m, st);
      }
      const under = seat(out.level ?? 0, false);
      for (const x of morph(flatten(pic.a, m, st), flatten(pic.b, m, st), pic.t)) {
        x.level = under + (x.level ?? 0);
        out.level = max(out.level ?? 0, x.level);
        out.push(x);
      }
      return out;
    case "fit": {
      // The size of a graph is the size of its axes, wherever the curve is.
      const [x0, y0, x1, y1] = space(graphs(pic.a)) || bounds(flatten(pic.a, ID, RAW)) || [-1, -1, 1, 1],
        x = pic.w / (x1 - x0 || 1),
        y = pic.h / (y1 - y0 || 1);
      return flatten(pic.a, mul(m, [x, 0, 0, y, (-x * (x0 + x1)) / 2, (-y * (y0 + y1)) / 2]), { ...st, graph: "on", thick: st.thick / (sqrt(x * y) || 1) }, out);
    }
    case "place":
      return place(pic, m, st, out);
    case "row":
      return row(pic, m, st, out);
  }
  const s = sqrt(abs(m[0] * m[3] - m[1] * m[2]));
  const X = (p) => (p.length === 3 ? [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5], p[2] * s + st.z] : st.z ? [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5], st.z] : [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]);
  const f = { m: pic.m, i: pic.i, k: pic.k, ink: st.ink ?? pic.auto ?? null, alpha: st.alpha * (pic.alpha ?? 1), thick: st.thick * s, dash: st.dash, glow: st.glow };
  if (pic.m === "dot") f.p = X(pic.p);
  else if (pic.m === "circle") {
    f.fill = pic.fill && !st.outline;
    if (near(abs(m[0]), abs(m[3])) && near(abs(m[1]), abs(m[2]))) (f.p = X([0, 0])), (f.r = pic.r * s);
    else {
      f.m = "path";
      f.closed = true;
      f.pts = around([0, 0], pic.r, 96).map(X);
    }
  } else if (pic.m === "path") {
    f.pts = m === ID && !st.z ? pic.pts : pic.pts.map(X);
    f.closed = pic.closed;
    f.fill = pic.fill && !st.outline;
    f.head = pic.head;
    f.trail = pic.trail;
  } else if (pic.m === "text") {
    Object.assign(f, { p: X([0, 0]), s: pic.s, size: pic.size * st.thick * s, ox: pic.ox, oy: pic.oy, thick: 1, set: pic.set, wide: (pic.wide || 0) * s, bold: pic.bold, code: pic.code, runs: pic.runs });
  } else Object.assign(f, pic, { alpha: f.alpha, move: m === ID ? null : m });
  // A dot at (0, 1/0) has no place in the picture, so it isn't drawn. A line stops at such a point and goes on after it.
  if (f.p && !(placed(f.p) && (f.r === undefined || f.r - f.r === 0))) return lose(out, f);
  if (f.pts && !settled(f.pts)) {
    lose(out, f);
    const runs = f.head ? [] : f.closed ? [f.pts.filter(placed)] : f.pts.reduce((all, p) => (placed(p) ? all.at(-1).push(p) : all.push([]), all), [[]]);
    runs.filter((pts) => pts.length > 1).forEach((pts, j) => put(out, { ...f, pts, k: `${f.k}~${j}` }));
    return out;
  }
  put(out, f);
  return out;
}
const placed = (p) => p[0] - p[0] === 0 && p[1] - p[1] === 0;
// Whether all points of a path are placed. A picture can have 50,000 of them in each frame, so this is a plain loop.
function settled(pts) {
  for (let i = 0; i < pts.length; i++) if (!placed(pts[i])) return false;
  return true;
}
function lose(out, f) {
  (out.lost ||= new Set()).add(f.i);
  return out;
}
// Samples f from a to b, close enough that the curve looks smooth. Every second value is compared with its
// two neighbors, and if it is far from their middle, more samples are taken.
function along(f, a, b, rule) {
  let off = null;
  for (let n = 480, had = null; ; n *= 2) {
    const all = [];
    for (let j = 0; j <= n; j++) all.push(had && j % 2 === 0 ? had[j / 2] : f(a + ((b - a) * j) / n));
    off ||= rule(all);
    let rough = 0;
    for (let j = 1; j < n; j += 2) if (off(all[j], all[j - 1], all[j + 1])) rough++;
    if (n >= 7680 || rough < n / 100) return all;
    had = all;
  }
}
export const around = ([x, y], r, n) => Array.from({ length: n }, (_, i) => [x + r * cos((TAU * i) / n), y + r * sin((TAU * i) / n)]);

// The picture inside its styles.
const bare = (p) => (p.m === "style" ? bare(p.a) : p);
export function bounds(marks, text) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => {
    if (x - x !== 0 || y - y !== 0) return; // infinite or undefined
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const a of marks) {
    if (a.m === "circle") add(a.p[0] - a.r, a.p[1] - a.r), add(a.p[0] + a.r, a.p[1] + a.r);
    else if (a.m === "text" && a.set) add(a.p[0] - a.wide / 2, a.p[1] - a.size * 0.55), add(a.p[0] + a.wide / 2, a.p[1] + a.size * 0.55);
    else if (a.m === "dot" || (a.m === "text" && text !== false)) add(a.p[0], a.p[1]);
    else if (a.m === "path") for (const p of a.pts) add(p[0], p[1]);
  }
  return x0 > x1 ? null : [x0, y0, x1, y1];
}
function place(pic, m, st, out) {
  if (st.graph === "none") st = { ...st, graph: undefined };
  const on = st.graph ? RAW : PLAIN;
  const beside = flatten(pic.ref, ID, on),
    ref = bounds(beside) || [0, 0, 0, 0];
  const cx = (ref[0] + ref[2]) / 2,
    cy = (ref[1] + ref[3]) / 2,
    w = ref[2] - ref[0],
    h = ref[3] - ref[1];
  const marks = flatten(pic.a, ID, on);
  const own = bounds(marks.filter((x) => x.m !== "text"));
  const gap = pic.gap ?? 0;
  if (!own) {
    // There is only text, so put it at the edge and leave the exact distance to the renderer.
    const p = [cx + pic.dx * (w / 2 + gap), cy + pic.dy * (h / 2 + gap)];
    const all = flatten(pic.a, mul(m, [1, 0, 0, 1, p[0], p[1]]), st);
    // Several lines keep their order, with the nearest one at the edge.
    const half = max(0, ...all.map((t) => (t.m === "text" ? abs(t.oy) : 0)));
    // If there is text at that edge already, go past it. The distance is measured in letters.
    const edge = beside.filter((t) => t.m === "text" && !t.set && (pic.dy ? near(t.p[1], pic.dy > 0 ? ref[3] : ref[1]) : near(t.p[0], pic.dx > 0 ? ref[2] : ref[0])));
    const past = max(0, ...edge.map((t) => (pic.dy ? pic.dy * t.oy * 0.85 * t.size + 0.68 * t.size : pic.dx * ((t.ox || 0) * 0.5 * t.size + (t.sx || 0)) + wide(t.s, t.bold) * t.size * (t.ox ? (t.ox === pic.dx ? 1 : 0) : 0.5))));
    for (const t of all)
      put(out, t.m !== "text" ? t : { ...t, ox: pic.dx, ...(pic.dy ? { oy: t.oy + pic.dy * (half + (past ? past / (0.85 * t.size) + 0.8 : 1)) } : { sx: pic.dx * past }) });
    return out;
  }
  const g = pic.gap ?? 0.12 * max(own[2] - own[0], own[3] - own[1]);
  const x = pic.dx ? cx + pic.dx * (w / 2 + g + (own[2] - own[0]) / 2) - (own[0] + own[2]) / 2 : cx - (own[0] + own[2]) / 2,
    y = pic.dy ? cy + pic.dy * (h / 2 + g + (own[3] - own[1]) / 2) - (own[1] + own[3]) / 2 : cy - (own[1] + own[3]) / 2;
  return flatten(pic.a, mul(m, [1, 0, 0, 1, x, y]), st, out);
}
function row(pic, m, st, out) {
  if (st.graph === "none") st = { ...st, graph: undefined };
  const bs = pic.items.map((p) => p.room?.() || bounds(flatten(p, ID, st.graph ? RAW : PLAIN)) || [0, 0, 1, 1]);
  const size = bs.map((b) => (pic.down ? b[3] - b[1] : b[2] - b[0]) || 0.6);
  const gap = pic.gap ?? 0.18 * max(...size);
  const total = size.reduce((a, b) => a + b, 0) + gap * (size.length - 1);
  let at = -total / 2;
  pic.items.forEach((p, i) => {
    const b = bs[i];
    const x = pic.left ? -b[0] : pic.down ? -(b[0] + b[2]) / 2 : at - (size[i] === 0.6 && b[2] === b[0] ? b[0] - 0.3 : b[0]),
      y = pic.down ? -at - b[3] : -(b[1] + b[3]) / 2;
    flatten(p, mul(m, [1, 0, 0, 1, x, y]), st, out);
    at += size[i] + gap;
  });
  return out;
}
export function measure(pic, what) {
  const marks = flatten(pic, ID, RAW).filter((x) => x.m !== "text" && x.m !== "gpu" && x.m !== "sound");
  if (what === "slope") {
    const p = marks.find((x) => x.m === "path");
    const [a, b] = p.closed ? [p.pts[0], p.pts[2]] : [p.pts[0], p.pts.at(-1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  }
  if (what === "area")
    return marks.reduce((t, x) => {
      if (x.m === "circle") return t + PI * x.r ** 2;
      if (x.m !== "path" || !x.closed) return t;
      let s = 0;
      for (let i = 0; i < x.pts.length; i++) {
        const [a, b] = x.pts[i],
          [c, d] = x.pts[(i + 1) % x.pts.length];
        s += a * d - b * c;
      }
      return t + abs(s) / 2;
    }, 0);
  const b = bounds(marks) || [0, 0, 0, 0];
  const cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2;
  return { width: b[2] - b[0], height: b[3] - b[1], center: [cx, cy], top: [cx, b[3]], bottom: [cx, b[1]], left: [b[0], cy], right: [b[2], cy] }[what];
}

// ------------------------------------------------------------------ between two pictures
const family = (x) => (x.m === "circle" || (x.m === "path" && x.closed) ? "shape" : x.m);
export function morph(A, B, t) {
  const out = [];
  const index = (list) => {
    const seen = new Map();
    return list.map((x) => {
      const id = (x.k || "#" + x.i) + "|" + family(x);
      const n = seen.get(id) || 0;
      seen.set(id, n + 1);
      return id + "|" + n;
    });
  };
  const ka = index(A),
    kb = index(B);
  const byKey = new Map(kb.map((k, i) => [k, i]));
  const pairs = [],
    loneA = [],
    used = new Set();
  ka.forEach((k, i) => {
    const j = byKey.get(k);
    if (j !== undefined) pairs.push([A[i], B[j], j]), used.add(j);
    else loneA.push(i);
  });
  const loneB = kb.map((_, j) => j).filter((j) => !used.has(j));
  // Marks that weren't recognized are paired in order, by kind.
  for (const i of [...loneA]) {
    const j = loneB.findIndex((j) => family(B[j]) === family(A[i]) && !(A[i].m === "text"));
    if (j >= 0) {
      pairs.push([A[i], B[loneB[j]], loneB[j]]);
      loneB.splice(j, 1);
      loneA.splice(loneA.indexOf(i), 1);
    }
  }
  const ease = (x) => x * x * (3 - 2 * x);
  const lag = pairs.length > 24 ? 0.42 : 0;
  pairs.sort((a, b) => a[2] - b[2]);
  for (const i of loneA) if (t < 1) out.push({ ...A[i], alpha: A[i].alpha * max(0, 1 - 2 * t) });
  pairs.forEach(([a, b], n) => {
    const r = lag ? ((n * 0.61803398875) % 1) : 0;
    const k = lag ? ease(min(1, max(0, (t * (1 + lag) - r * lag)))) : t;
    out.push(...lerp(a, b, k));
  });
  for (const j of loneB) if (t > 0) out.push({ ...B[j], alpha: B[j].alpha * max(0, 2 * t - 1) });
  return out;
}
const L = (a, b, k) => a + (b - a) * k;
const Lp = (a, b, k) => a.map((x, i) => L(x, b[i] ?? 0, k));
function lerp(a, b, k) {
  if (k <= 0) return [a];
  if (k >= 1) return [b];
  const base = { ...(k < 0.5 ? a : b), i: b.i, k: b.k, alpha: L(a.alpha, b.alpha, k), thick: L(a.thick, b.thick, k), ink: a.ink === b.ink ? a.ink : { mix: [a.ink, b.ink, k, a.i, b.i] }, from: a.i };
  if (a.m === "dot" && b.m === "dot") return [{ ...base, p: Lp(a.p, b.p, k) }];
  if (a.m === "text") {
    const p = Lp(a.p, b.p, k);
    if (a.s === b.s) return [{ ...base, p, size: L(a.size, b.size, k), ox: L(a.ox, b.ox, k), oy: L(a.oy, b.oy, k) }];
    return [{ ...a, p, alpha: a.alpha * max(0, 1 - 2 * k) }, { ...b, p, alpha: b.alpha * max(0, 2 * k - 1) }];
  }
  if (a.m === "circle" && b.m === "circle" && a.fill === b.fill) return [{ ...base, p: Lp(a.p, b.p, k), r: L(a.r, b.r, k) }];
  if (a.m === "gpu" || a.m === "sound") return k < 0.5 ? [a] : [b];
  const closed = family(a) === "shape";
  if (!closed && a.pts.length === b.pts.length && a.pts.length < 6) return [{ ...base, pts: a.pts.map((p, i) => Lp(p, b.pts[i], k)) }];
  if (closed && a.m === "path" && b.m === "path" && a.pts.length === b.pts.length && a.pts.length < 6) return [{ ...base, pts: a.pts.map((p, i) => Lp(p, b.pts[i], k)) }];
  const n = 160;
  const p = resample(a, n, closed);
  let r = resample(b, n, closed);
  if (closed) r = align(p, r);
  return [{ ...base, m: "path", closed, fill: a.fill && b.fill ? true : k < 0.5 ? a.fill : b.fill, pts: p.map((x, i) => Lp(x, r[i], k)) }];
}
function resample(x, n, closed) {
  const pts = x.m === "circle" ? around(x.p, x.r, 120) : x.pts;
  const ring = closed ? [...pts, pts[0]] : pts;
  const cum = [0];
  for (let i = 1; i < ring.length; i++) cum.push(cum[i - 1] + hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const total = cum.at(-1) || 1;
  const out = [];
  for (let i = 0, j = 1; i < n; i++) {
    const d = (total * i) / (closed ? n : n - 1);
    while (j < ring.length - 1 && cum[j] < d) j++;
    const t = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1);
    out.push(Lp(ring[j - 1], ring[j], t));
  }
  return out;
}
function align(p, r) {
  // Rotate (and if needed reverse) the second outline so that the points travel as little as possible.
  const c = (q) => q.reduce((a, b) => [a[0] + b[0] / q.length, a[1] + b[1] / q.length], [0, 0]);
  const area = (q) => q.reduce((s, a, i) => s + a[0] * q[(i + 1) % q.length][1] - a[1] * q[(i + 1) % q.length][0], 0);
  if (area(p) * area(r) < 0) r = [...r].reverse();
  const a = c(p),
    b = c(r),
    n = p.length;
  let best = 0,
    score = Infinity;
  for (let s = 0; s < n; s += 2) {
    let d = 0;
    for (let i = 0; i < n; i += 8) d += (p[i][0] - a[0] - r[(i + s) % n][0] + b[0]) ** 2 + (p[i][1] - a[1] - r[(i + s) % n][1] + b[1]) ** 2;
    if (d < score) (score = d), (best = s);
  }
  return r.map((_, i) => r[(i + best) % n]);
}
export { TAU, near };
