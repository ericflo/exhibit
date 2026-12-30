// Trajectories. A flow is computed frame by frame and its recent past is kept, so that an earlier
// moment only has to be looked up. A frame takes four Runge-Kutta steps, or more if something changes fast.
//
// When a number in the equation changes, the flow goes on from where it is. When its starting value
// changes, it starts again.
import { Fault } from "./lex.js";
import { unflat } from "./tape.js";

export const FPS = 60;
export const HAIR = 1e-6; // as a fraction of a step: a moment this close to a step counts as that step
const SUB = 4;
const FINE = 6; // how often a step is halved without asking whether it helps
const FINEST = 20;
const PATIENCE = 2e7; // the largest number of steps in one go
const LONG = 90 * FPS; // how many steps of the past are kept, if there is room

// The steps of a flow in a pixel: how many there can be, and the largest error that one can have (off in judge).
export const ROUNDS = 1000;
export const ROUGH = 0.005;

let flows = 0;

export class Flow {
  constructor(spec, R = null, from = 0, make = null) {
    this.R = R;
    this.make = make;
    this.no = ++flows;
    this.fps = FPS;
    this.from = from; // when it started, on the program's clock
    this.touched = -Infinity; // when its starting value last changed
    this.version = 0; // increases when its past becomes invalid
    this.room = Math.max(10 * FPS, Math.min(LONG, Math.ceil(3e6 / spec.n)));
    this.begin(spec);
  }
  // Identifies this past, for another flow that depends on it.
  get eye() {
    return `~${this.no}.${this.version}`;
  }
  begin(spec) {
    const { n, s } = spec;
    this.spec = spec;
    this.rate = spec.rate ?? 1;
    this.n = n;
    this.time = this.from; // the time of this.s, on the program's clock
    this.first = 0; // the oldest step that is still stored
    this.count = 1; // the number of steps so far
    this.shown = 0; // the last of them that was needed for a picture
    this.path = new Float64Array(n * 256);
    this.path.set(s, 0);
    this.s = Float64Array.from(s);
    this.cuts = []; // the steps in which it jumped
    this.bends = new Map(); // the frames with an event or with finer steps, and what is needed to run them again (note)
    this.laws = [this.rule(0)]; // the equations it has followed, and from which step
    this.still = 0; // the step at which it stopped for good, or 0
    this.read = null; // the last moment that was asked for, and the state at that moment
    this.base = this.s.slice(); // the state that claims are measured from, and its step (mark)
    this.mark = 0;
    this.version++;
    const make = () => new Float64Array(n);
    this.w = [make(), make(), make(), make(), make(), make()];
    this.top = make(); // the largest size of each number so far, which its errors are compared with
    this.top0 = make(); // the same at the start of the frame
    this.fresh();
    for (const e of spec.events) e.side = undefined;
  }
  fresh() {
    this.fine = this.spec.sub ? 0 : FINE; // how often the steps are halved at the moment. The first ones are short.
    this.wild = 0; // how many steps have gone the wrong way because even the shortest one is too long
    this.held = null; // the numbers whose equation has no value any further
    this.jumped = true; // whether to look at the conditions again before the next step
  }
  // Goes on from the current state with a new equation.
  carry(spec) {
    this.read = null;
    const i = Math.max(this.first, Math.min(this.shown, Math.ceil(Math.max(0, this.R.now - this.from) * this.fps)));
    if (i < this.count - 1) {
      // It was computed ahead of what has been shown, so go back to the frame on screen.
      this.shown = i;
      const a = (i - this.first) * this.n;
      this.s.set(this.path.subarray(a, a + this.n));
      this.count = i + 1;
      this.time = this.from + i / this.fps;
      this.cuts = this.cuts.filter((q) => q <= i);
      for (const q of this.bends.keys()) if (q > i) this.bends.delete(q);
      if (this.still > i) this.still = 0;
    }
    spec.events.forEach((e, j) => (e.side = this.spec.events[j]?.side));
    this.spec = spec;
    this.rate = spec.rate ?? 1;
    this.fresh();
    this.base = this.s.slice();
    this.mark = this.count - 1;
    this.laws = this.laws.filter((l) => l.at < this.mark);
    this.laws.push(this.rule(this.mark));
  }
  // The equation from this step on, with the current numbers of the program.
  rule(at) {
    return { at, spec: this.spec, make: this.make, lits: this.R?.L.slice() };
  }
  // Runs f with the numbers that an older equation had.
  under(law, f) {
    if (law === this.laws.at(-1) || !law.lits) return f();
    const { L } = this.R,
      now = L.slice();
    L.set(law.lits);
    try {
      return f();
    } finally {
      L.set(now);
    }
  }
  // Whether the new equation would put it on the other side of something that stops it.
  strands(spec) {
    return spec.events.some((e, j) => {
      const { side } = this.spec.events[j] || {};
      return e.cross && side && this.when(0, () => e.g(this.s)) * side < -1e-6 * (1 + Math.abs(this.slope(e, this.s)));
    });
  }
  // The same flow at another speed is stored as a separate flow.
  faster(k) {
    return this.R.flow(this.id + "~", [k, ...this.sig], () => ({ ...this.make(), rate: k }), this.once, this.start);
  }
  // Runs f as of h seconds later in this step, with everything else that moves at its position for that moment.
  when(h, f) {
    if (!this.spec.live) return f();
    const { R } = this,
      { shift } = R;
    R.shift = this.time + h / this.rate - R.clock;
    try {
      return f();
    } finally {
      R.shift = shift;
    }
  }
  law(s, d, h = 0) {
    this.when(h, () => this.spec.d(s, d, this.spec));
    if (this.held) for (const i of this.held) d[i] = 0;
  }
  // The rates of change in state s, t seconds after the start.
  speeds(s, t) {
    const d = new Float64Array(this.n);
    this.time = this.from + t / this.rate;
    this.law(Float64Array.from(s), d);
    return Array.from(d);
  }
  rk4(s, h, out) {
    const { n, w } = this;
    const [a, b, c, d, t] = w;
    this.law(s, a);
    for (let i = 0; i < n; i++) t[i] = s[i] + (h / 2) * a[i];
    this.law(t, b, h / 2);
    for (let i = 0; i < n; i++) t[i] = s[i] + (h / 2) * b[i];
    this.law(t, c, h / 2);
    for (let i = 0; i < n; i++) t[i] = s[i] + h * c[i];
    this.law(t, d, h);
    for (let i = 0; i < n; i++) out[i] = s[i] + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]);
  }
  // The rate of change of a watched quantity in state s.
  slope(e, s) {
    const { n, w } = this;
    const [a, , , , t] = w;
    this.law(s, a);
    const h = 1e-6 / FPS;
    for (let i = 0; i < n; i++) t[i] = s[i] + h * a[i];
    return (this.when(h, () => e.g(t)) - this.when(0, () => e.g(s))) / h;
  }
  // Which side of a condition the state is on. If it is exactly on the line, take the side it is moving to.
  sideOf(e, s) {
    const g = this.when(0, () => e.g(s)),
      v = this.slope(e, s);
    return Math.abs(g) > Math.abs(v) * 1e-7 ? Math.sign(g) : Math.sign(v) || e.side || 1;
  }
  // The moment in a step at which a condition becomes true: g is above 0 before it and not after it.
  instant(g, s, h, next) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      this.rk4(s, h * mid, next);
      if (this.when(h * mid, () => g(next)) > 0) lo = mid;
      else hi = mid;
    }
    this.rk4(s, h, next);
    return hi;
  }
  // Compares the four slopes of the last step, which had length h, to see whether it was too long.
  //   off   an estimate of the error, compared with the size that each number has had
  //   bend  how much the slope changes the slope, which is half the angle for something that goes around
  judge(h, next) {
    const { n, s, top } = this,
      [a, b, c, d] = this.w;
    let off = 0,
      p = 0,
      q = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.abs(s[i]);
      if (x > top[i] && x < Infinity) top[i] = x;
      // Something that starts at 0 is compared with how far it gets in the next few steps.
      const size = Math.max(top[i], 16 * h * Math.abs(a[i]));
      if (!size) continue;
      off = Math.max(off, Math.abs(a[i] - b[i] - c[i] + d[i]) / size);
      p = Math.max(p, Math.abs(b[i] - a[i]) / size);
      q = Math.max(q, Math.abs(c[i] - b[i]) / size);
    }
    this.off = off * h;
    this.bend = q * h > 1e-13 ? q / p : 0;
    this.lost = false;
    for (let i = 0; i < n; i++) if (!Number.isFinite(next[i]) && Number.isFinite(s[i])) this.lost = true;
  }
  // Something that is too small to see, like a fast change that has died down, only has to stay stable. The same goes for
  // an equation that contains a slope, because its steps are expensive.
  fits(off, bend) {
    if (this.spec.sub) return off <= 0.1 && bend <= 1;
    return off <= 2e-4 && (bend <= 0.05 || (bend <= 0.5 && off <= 2e-7));
  }
  // Tries a step from s that is as long as it can be, and returns its length. The new state is left in "next".
  stride(left, h, next) {
    const { s } = this;
    for (let off = Infinity, bend = Infinity; ; ) {
      const len = Math.min(left, h / 2 ** this.fine);
      if (++this.work > PATIENCE) this.fast();
      this.rk4(s, len, next);
      this.judge(len, next);
      if (this.lost) {
        // The equation has no value there, like the root of a negative number. Get as close as possible, then hold on.
        if (this.fine < FINEST) this.fine++;
        else this.hold(next, len);
        continue;
      }
      if (this.fits(this.off, this.bend)) {
        if (this.fine && this.fits(8.8 * this.off, 2.2 * this.bend)) this.fine--;
        this.wild = 0;
        return len;
      }
      // Shorter steps help if the change is fast, but not if the equation has a jump in it, like a switch.
      if (this.fine >= FINE && !(this.off < off / 3 || this.bend < bend / 1.5)) return (this.fine = FINE), len;
      if (this.fine >= FINEST) {
        // At a point where the equation is infinite, one such step gets past it. But if the state keeps going the opposite
        // way of its slope, the errors are growing.
        if (this.w[0].reduce((sum, v, i) => sum + v * (next[i] - s[i]), 0) < 0 && ++this.wild > 8) this.fast();
        return len;
      }
      ({ off, bend } = this);
      this.fine++;
    }
  }
  fast() {
    throw new Fault("This flow changes too fast to be computed this far.", null, "Ask for an earlier moment, or slow the flow down with .speed.");
  }
  // Stops changing the variables that would lose their value in the next step, which is the shortest one there is.
  hold(next, len) {
    const { spec, s, n, top, w } = this,
      { parts = [[0]] } = spec,
      m = spec.parts ? (spec.m ?? n) : 1;
    this.held ||= new Set();
    for (let o = 0; o < n; o += m)
      for (const part of parts) {
        const own = part.map((i) => o + i);
        if (!own.some((i) => !Number.isFinite(next[i]) && Number.isFinite(s[i]))) continue;
        for (const i of own) {
          this.held.add(i);
          if (Math.abs(s[i]) < 1e-9 * top[i]) s[i] = 0;
          else if (Math.abs(w[0][i]) * len > Math.abs(s[i])) s[i] = w[0][i] * Infinity;
        }
      }
  }
  // One step, interrupted at each moment when a condition becomes true.
  step(h) {
    const { spec, s, w } = this,
      { events } = spec,
      next = w[5];
    let left = h,
      tries = 0;
    while (left > 1e-9 * h && !this.still) {
      let first = null,
        when = 1,
        len = left;
      // A condition can be true from the start, and a jump or a new number in the program can make it true.
      if (this.jumped) {
        this.jumped = false;
        for (const e of events) {
          if (e.cross) continue;
          if (!this.when(0, () => e.g(s))) e.side = -1;
          else if (e.side !== 1) (first ||= e), (when = 0);
        }
      }
      if (!first) {
        len = this.stride(left, h, next);
        if (this.fine || this.held) this.bent = true;
        for (const e of events) {
          let at;
          if (e.cross) {
            e.side ??= this.sideOf(e, s);
            if (this.when(len, () => e.g(next)) * e.side < 0) at = this.instant((s) => e.g(s) * e.side, s, len, next);
          } else if (e.side < 0 && this.when(len, () => e.g(next))) at = this.instant((s) => (e.g(s) ? -1 : 1), s, len, next);
          if (at != null && (at < when || !first)) (when = at), (first = e);
        }
      }
      if (!first) {
        s.set(next);
        this.time += len / this.rate;
        left -= len;
        for (const e of events) if (!e.cross && e.side > 0 && !this.when(0, () => e.g(s))) e.side = -1;
        continue;
      }
      if (++tries > 6) return;
      this.bent = true;
      this.rk4(s, len * when, next);
      this.time += (len * when) / this.rate;
      left -= len * when;
      // It is already moving back, so the hop is too small to see. It rests here.
      const speed = first.cross ? this.slope(first, next) : 0;
      if (speed * first.side > 0) return;
      s.set(next);
      if (!first.cross) first.side = 1;
      this.jumped = true;
      this.when(0, () => first.snap?.(s));
      const before = this.told && Array.from(s),
        { stays } = spec;
      if (stays) for (let i = 0; i < stays.length; i++) w[0][i] = s[stays[i]];
      const v = this.when(0, () => first.act(s, spec.s));
      if (stays?.some((j, i) => s[j] !== w[0][i]) && this.cuts.at(-1) !== this.count) this.cuts.push(this.count);
      this.told?.(first, before);
      if (first.stop) return v;
      if (first.halt) return void (this.still = this.count);
      // If the event stopped it, it stays on the side it came from.
      if (first.cross && Math.abs(this.slope(first, s)) > 1e-3 * Math.abs(speed)) first.side = this.sideOf(first, s);
    }
  }
  upto(step) {
    const { n, top, top0 } = this,
      { events } = this.spec;
    this.work = 0;
    while (this.count <= step) {
      const sub = this.spec.sub || SUB,
        sides = events.map((e) => e.side),
        { fine } = this;
      top0.set(top);
      this.bent = false;
      this.held = null;
      this.time = this.from + (this.count - 1) / this.fps;
      for (let i = 0; i < sub; i++) this.step(this.rate / this.fps / sub);
      if (this.bent) this.bends.set(this.count, { sides, fine, top: top0.slice() });
      let here = this.count - this.first;
      if ((here + 1) * n > this.path.length) {
        const old = here - this.room;
        if (old >= this.room) {
          // Drop the oldest steps.
          this.path.copyWithin(0, old * n, here * n);
          this.first += old;
          here = this.room;
          this.cuts = this.cuts.filter((q) => q > this.first);
          for (const q of this.bends.keys()) if (q <= this.first) this.bends.delete(q);
          this.laws = this.laws.filter((l, j) => !(this.laws[j + 1]?.at <= this.first));
        } else {
          const p = new Float64Array(this.path.length * 2);
          p.set(this.path);
          this.path = p;
        }
      }
      this.path.set(this.s, here * n);
      this.count++;
    }
  }
  // Computes it up to a moment on the program's clock, before anything asks for that moment. If one line makes hundreds
  // of flows, only some of them are computed ahead. The others are spared, and stay where they are (see scout).
  ahead(clock) {
    this.upto(Math.floor(Math.max(0, clock - this.from) * this.fps + HAIR) + 1);
  }
  // The state now, or t seconds after the start.
  at(t) {
    if (t != null) {
      const end = Math.max(0, t / this.rate);
      if (!(end < 1e15)) return new Array(this.n).fill(NaN);
      // For a moment after more than 20 minutes the steps are longer, so that there are never more than 72,000.
      const fps = FPS / 2 ** Math.max(0, Math.ceil(Math.log2(end / 1200)));
      let twin = (this.twins ||= new Map()).get(fps);
      if (!twin) this.twins.set(fps, (twin = Object.assign(new Flow(this.make(), this.R, this.from, this.make), { room: Infinity, fps })));
      const out = twin.look(end * fps);
      if (this.spec.keeps.length) twin.vouch(Math.floor(end * fps + HAIR));
      return out;
    }
    this.R.running?.add(this);
    this.R.cast?.read.add(this);
    this.seen = this.R.frameNo;
    if (this.spared && this.R.glance) return Array.from(this.s);
    const x = Math.max(0, this.R.now - this.from) * this.fps;
    const out = this.look(x);
    if (this.spec.keeps.length) this.check(Math.floor(x + HAIR));
    return out;
  }
  // The state after x steps. A curve can ask for the same moment hundreds of times, so the last answer is kept.
  look(x) {
    const trailing = !!this.R?.cast;
    if (this.read?.x !== x || this.read.trailing !== trailing) this.read = { x, trailing, s: this.find(x, trailing) };
    return this.read.s;
  }
  find(x, trailing) {
    const i = Math.floor(x + HAIR),
      { n } = this;
    if (!this.R?.guests) this.shown = Math.max(this.shown, i + 1);
    // This is further back than what is stored, so compute it again from the start.
    if (i < this.first && this.make) this.begin(this.make());
    this.upto(i + 1);
    const p = this.path,
      a = Math.max(0, i - this.first) * n,
      out = new Array(n),
      f = x - i;
    for (let k = 0; k < n; k++) out[k] = p[a + k];
    // A trail ends at a jump and starts again after it, so there is nothing to interpolate.
    if (f <= HAIR || i < this.first || (trailing && this.cuts.includes(i + 1))) return out;
    let j = this.laws.length - 1;
    while (j && this.laws[j].at > i) j--;
    const law = this.laws[j],
      { spec } = law,
      before = this.bends.get(i + 1);
    if (before && law.make) return this.under(law, () => this.within(law, out, i, f, before));
    if (before || spec.like || spec.sub || (this.still && i + 1 >= this.still)) {
      for (let k = 0; k < n; k++) out[k] += (p[a + n + k] - out[k]) * f;
      return out;
    }
    // Between two steps, use a cubic with the right position and speed at both ends.
    const [u, v] = this.w,
      h = (spec.rate ?? 1) / this.fps,
      g = 1 - f;
    this.time = this.from + i / this.fps;
    this.under(law, () => {
      this.when(0, () => spec.d(p.subarray(a, a + n), u, spec));
      this.when(h, () => spec.d(p.subarray(a + n, a + 2 * n), v, spec));
    });
    for (let k = 0; k < n; k++) out[k] = g * g * ((1 + 2 * f) * out[k] + f * h * u[k]) + f * f * ((3 - 2 * f) * p[a + n + k] - g * h * v[k]);
    return out;
  }
  // Runs a frame again from its start and stops at the right moment.
  within(law, s, i, f, { sides, fine, top }) {
    const g = (law.ghost ||= Object.assign(new Flow(law.make(), this.R), { fps: this.fps })),
      sub = law.spec.sub || SUB;
    g.s.set(s);
    g.top.set(top);
    g.time = this.from + i / this.fps;
    g.still = 0;
    g.work = 0;
    g.fresh();
    g.fine = fine;
    g.spec.events.forEach((e, j) => (e.side = sides[j]));
    for (let left = f * sub; left > 1e-9; left--) g.step((g.rate / this.fps / sub) * Math.min(1, left));
    return Array.from(g.s);
  }
  // What a claim compares in state s, at a certain time.
  worth(k, s, time) {
    this.time = time;
    return this.when(0, () => k.f(s, this.spec));
  }
  // Whether a claim is true in state s.
  stands(k, s, time) {
    const now = this.worth(k, s, time);
    if (now.ok != null) return { ok: now.ok };
    const was = (k.was ??= this.worth(k, this.base, this.from + this.mark / this.fps).v);
    k.size = Math.max(k.size || 0, now.size || 0, ...was.map(Math.abs), ...now.v.map(Math.abs), 1e-9);
    const drift = Math.max(...now.v.map((x, j) => Math.abs(x - was[j])));
    return { ok: drift <= 2e-3 * k.size, drift: drift / k.size, l: now.v[0], r: was[0], f: now.f, u: now.u, conserved: true };
  }
  state(step) {
    const i = (step - this.first) * this.n;
    return this.path.subarray(i, i + this.n);
  }
  // Checks the claims for the current frame.
  check(step) {
    const i = Math.max(step, this.mark, this.first);
    this.upto(i);
    for (const k of this.spec.keeps) this.R.claimed(k.id, this.stands(k, this.state(i), this.from + i / this.fps));
  }
  // If only one moment is asked for, a claim still has to be true at every step up to it.
  vouch(step) {
    this.upto(step);
    const at = (i) => (i / this.fps) * this.rate;
    for (const k of this.spec.keeps) {
      for (k.seen ??= 0; k.seen <= step && !k.broke; k.seen++) {
        const c = this.stands(k, this.state(k.seen), this.from + k.seen / this.fps);
        if (!c.ok) k.broke = { ...c, step: k.seen, at: at(k.seen) };
      }
      this.R.claimed(k.id, k.broke?.step <= step ? k.broke : { ok: true, to: at(step) });
    }
  }
  list(t) {
    return this.spec.all(this.at(t));
  }
  whole(t) {
    return unflat(this.spec.like, this.at(t));
  }
}

// Runs a flow in the same steps as a shader does (flowOnGpu in flow.js, which explains them), so that what is said about a pixel
// is about the pixel that was drawn.
function brisk({ spec, s, w, told }, vars, path) {
  const [a, b, c, d, t, next] = w,
    { events, straight } = spec,
    { abs, max, min, sign, sqrt } = Math;
  const n = s.length,
    moving = vars.filter((v) => v.order),
    lead = vars.find((v) => v.lead);
  const size = (x, at, n) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += x[at + i] ** 2;
    return sqrt(sum);
  };
  const law = (s, d) => spec.d(s, d, spec);
  const along = (k, h) => {
    for (let i = 0; i < n; i++) t[i] = s[i] + h * k[i];
    return t;
  };
  const away = () => size(s, lead.at, lead.size);
  let far = away();
  const least = far > 0 ? min(0.012, 5e-4 * far) : 0.012,
    stride = straight && events.some((e) => e.land && e.cross) ? 0.2 : 0.085;
  const E = events.map((e) => ({ e, of: e.cross || e.gap ? (s) => (e.cross ? e.g(s) : e.gap(s)) : null, rate: 1e30, on: false }));
  let hit = null,
    last = 0,
    h = 0;
  const act = (x, s) => {
    x.e.snap?.(s);
    const before = told && Array.from(s),
      v = x.e.act(s, spec.s);
    told?.(x.e, before, s);
    return v;
  };
  for (const x of E) {
    const y = x.of ? (x.g = x.of(s)) : x.e.g(s),
      yes = x.of ? (x.e.strict ? y < 0 : y <= 0) : y;
    if (x.e.cross) x.side = sign(y);
    else if (yes && x.e.stop) hit ||= x;
    else if (yes) (x.on = true), act(x, s);
  }
  // The state at a moment inside the step
  const part = (f) => {
    const p = f * (1 + f * ((f * 2) / 3 - 1.5)),
      q = f * f * (1 - (f * 2) / 3),
      r = f * f * ((f * 2) / 3 - 0.5);
    for (let i = 0; i < n; i++) t[i] = s[i] + h * (p * a[i] + q * (b[i] + c[i]) + r * d[i]);
    return t;
  };
  const solve = (x) => {
    let lo = 0,
      hi = 1,
      m = 1;
    if (!x.of) {
      for (let k = 0; k < 12; k++) (m = (lo + hi) / 2), x.e.g(part(m)) ? (hi = m) : (lo = m);
      return hi;
    }
    for (let k = 0, before = abs(x.g), after = abs(x.end), way = 0; k < (x.e.land ? 7 : 3); k++) {
      m = lo + ((hi - lo) * before) / max(before + after, 1e-30);
      const y = x.of(part(m)) * (x.e.cross ? x.side : 1);
      if (y > 0) (lo = m), (before = y), way === 1 && (after *= 0.5), (way = 1);
      else (hi = m), (after = -y), way === 2 && (before *= 0.5), (way = 2);
    }
    return m;
  };
  for (let round = 0; round < ROUNDS && !hit; round++) {
    far = lead.size > 1 ? away() : max(far, away());
    law(s, a);
    const fast = max(size(a, lead.at, lead.size), 1e-30),
      len = max(stride * far, least);
    h = len / fast;
    if (lead.order === 2) h = min(h, 2 * sqrt((stride * len) / max(size(a, lead.at + lead.size, lead.size), 1e-30)));
    h = last > 0 ? min(h, 2 * last) : 0.125 * min(h, 1);
    for (const x of E) if (x.e.land && x.of) h = min(h, max(1.2 * abs(x.g) * x.rate, (0.003 * far + 0.1 * least) / fast));
    law(along(a, h / 2), b);
    law(along(b, h / 2), c);
    law(along(c, h), d);
    if (Number.isNaN(far)) break;
    let off = false;
    for (const v of moving)
      for (let k = 0; k < v.order; k++) {
        let [x, y, z] = [0, 0, 0];
        for (let i = v.at + k * v.size; i < v.at + (k + 1) * v.size; i++) (x += (a[i] - b[i] - c[i] + d[i]) ** 2), (y += s[i] ** 2), (z += a[i] ** 2);
        off ||= x * h * h > ROUGH ** 2 * max(y, 256 * h * h * z);
      }
    if (off) {
      last = 0.25 * h;
      continue;
    }
    for (let i = 0; i < n; i++) next[i] = s[i] + (h / 6) * (a[i] + 2 * (b[i] + c[i]) + d[i]);
    const seen = E.filter((x) => {
      x.end = x.of ? x.of(next) : x.e.g(next);
      return x.e.cross ? x.end * x.side < 0 : (x.of ? x.end < 0 : x.end) && !x.on;
    });
    if (seen.length > 1 && h * fast > 0.01 * least) {
      last = 0.25 * h;
      continue;
    }
    last = h;
    [hit = null] = seen;
    if (hit?.e.stop) break;
    for (const x of E) {
      if (x.e.cross) x.side ||= sign(x.end);
      else x.on = x.of ? x.end < 0 : x.end;
      if (x.of) x.rate = min(x.rate, h / max(abs(x.end - x.g), 1e-30));
    }
    let f = 1;
    if (hit) {
      f = solve(hit);
      if (hit.e.cross) hit.side = -hit.side;
      else hit.on = true;
      const there = Float64Array.from(part(f));
      act(hit, there);
      // If the event doesn't change the path, the step goes on to its end.
      if (spec.free) for (const v of vars) v.order || next.set(there.subarray(v.at, v.at + v.size), v.at);
      else next.set(there);
    }
    for (const x of E) if (x.of) x.g = spec.free ? x.end : x.g + (x.end - x.g) * f;
    hit = null;
    s.set(next);
    path?.states.push(Array.from(s));
  }
  // The end is inside the last step. If it ran out of steps, it ends where it is.
  h = last;
  if (hit && h) s.set(part(solve(hit)));
  const v = act(hit || E.find((x) => x.e.stop), s);
  path?.states.push(Array.from(s));
  return v;
}

export const apart = () => ({ flows: new Map(), books: new Map(), trails: new Map() });
export const same = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export const flowApi = {
  // sig holds every number the flow is made with, in its equation and in its starting value. In a film, start is the moment
  // when it starts. Without a film it starts when it is first used.
  flow(id, sig, make, once, start = this.begins(id)) {
    // A question about a running picture uses the flows of that picture.
    const lent = this.lend?.(id, sig, make);
    if (lent) return lent;
    // A trail asks for an earlier moment. That is in the past of the flow as it is now.
    const { cast } = this;
    if (cast?.playing) {
      const f = cast.list[cast.at++];
      if (f?.id === id) return f;
      const g = cast.list.find((f) => f.id === id);
      if (g) return g;
    }
    const f = this.find(id, sig, make, once, start);
    cast?.list.push(f);
    return f;
  },
  // The same calls usually come in the same order as in the last frame, with the same numbers.
  find(id, sig, make, building = this.building, start = null) {
    // A flow that doesn't depend on a dial is made once, before the first frame. It is stored apart from
    // the ones that are requested in every frame.
    const shelf = building ? id + "!" : id,
      turn = building ? this.builds : this.frameNo;
    let book = this.books.get(shelf);
    if (!book) this.books.set(shelf, (book = { list: [], at: 0, last: null, turn, before: turn }));
    if (book.turn !== turn) (book.before = book.turn), (book.turn = turn), (book.at = 0);
    const next = book.list[book.at],
      alike = (f) => f && f.start === start && same(f.sig, sig);
    let f = alike(next) ? next : null;
    if (f) book.at++;
    else if (alike(book.last)) f = book.last;
    else {
      const key = `${shelf}|${start ?? ""}|${sig.join()}`,
        guest = this.guests?.get(key);
      f = guest || this.flows.get(key);
      if (guest);
      else if (f) book.at = book.list.indexOf(f) + 1;
      else if (next && next.turn === book.before && next.turn !== turn && !(this.guests && next.twins)) {
        // This is the flow that was here in the last frame, with a number in it changed.
        f = next;
        book.at++;
        if (!this.guests) {
          this.flows.delete(f.key);
          this.flows.set((f.key = key), f);
          this.change(f, sig, make, start);
        }
      } else {
        f = Object.assign(new Flow(make(), this, start ?? this.now, make), { id, sig, key, start, once: building });
        if (this.guests) this.guests.set(key, f);
        else {
          this.flows.set(key, f);
          book.list.push(f);
          book.at = book.list.length;
        }
      }
    }
    f.seen = this.frameNo;
    f.turn = turn;
    return (book.last = f);
  },
  change(f, sig, make, start) {
    const { now } = this,
      spec = make(),
      old = f.spec.s;
    // A flow that is asked for a fixed moment, such as b(2s), has to follow one equation from start to end, so
    // it starts again after any change. The same goes for a flow that depends on another flow that has
    // started again.
    const seen = (x, j) => typeof x === "string" && x[0] === "~" && x !== f.sig[j];
    const again = f.twins || f.start !== start || sig.some(seen) || spec.s.length !== old.length || !same(spec.s, old) || f.strands(spec);
    Object.assign(f, { sig, make, start, twins: null });
    if (!again) return f.carry(spec);
    // While the starting value is being dragged, the flow is recomputed for as long as it had been running,
    // so that a whole path can be dragged into shape.
    if (start != null) f.from = start;
    else if (now - f.touched > 1 || now - f.from > 60) f.from = now;
    f.touched = now;
    f.begin(spec);
  },
  // Runs something at a later moment. The flows on screen go on to that moment with the equations they have now. New
  // ones that are needed then are guests, which are only kept until it is over.
  foresee(run) {
    const { trails, clock } = this;
    Object.assign(this, { guests: new Map(), trails: new Map() });
    try {
      return run();
    } finally {
      Object.assign(this, { guests: null, trails, clock });
      for (const b of this.books.values()) b.last = null;
    }
  },
  // Runs something without leaving any flows behind. The flows are kept in "own", to go on with them later.
  aside(run, own = apart()) {
    const { flows, books, trails, clock } = this;
    Object.assign(this, own);
    try {
      return run();
    } finally {
      Object.assign(this, { flows, books, trails, clock });
    }
  },
  others: (all, i) => all.filter((_, j) => j !== i),
  // A flow that runs until an event stops it, and has the value it stopped with. If its steps are
  // being explained, it also records its path and its events.
  follow(id, spec, vars) {
    const f = new Flow(spec, this);
    const { call } = this;
    const swear = () => {
      const { time } = f;
      for (const k of spec.keeps) this.claimed(k.id, { ...f.stands(k, f.s, time), at: time, ends: true });
      f.time = time;
    };
    const path = call && (call.path = { id, vars, states: [Array.from(spec.s)], marks: [] });
    if (path) f.told = (e, before, s = f.s) => path.marks.push({ at: path.states.length, id: e.id, stop: e.stop, before, after: Array.from(s) });
    if (this.brisk) {
      const v = brisk(f, vars, path);
      if (v !== undefined) return v;
    }
    f.work = 0;
    // The time until it stops can be seconds or years, so the steps get longer the more of them there are.
    for (let i = 1, h = 1 / FPS / SUB; i <= 8e5 && f.work < 4e6; i++) {
      const v = f.step(h);
      if (spec.keeps.length) swear();
      if (path) path.states.push(Array.from(f.s));
      if (v !== undefined) return v;
      if (i % 2e4 === 0) h *= 2;
    }
    throw new Fault("This flow never stops.", null, "None of its “when … => stop” lines ever comes true.");
  },
  forget() {
    this.flows.clear();
    this.books.clear();
    this.trails.clear();
    this.epoch++;
  },
  sweep() {
    if (this.frameNo % 120) return;
    for (const [k, f] of this.flows) if (this.frameNo - f.seen > 240) this.flows.delete(k);
    for (const b of this.books.values()) b.list = b.list.filter((f) => this.frameNo - f.seen <= 240), (b.at = 0);
    for (const [k, c] of this.trails) if (this.frameNo - c.seen > 240) this.trails.delete(k);
  },
};
