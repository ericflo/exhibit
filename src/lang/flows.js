// Trajectories. A flow is integrated in fixed steps and its recent past is kept, so that an earlier
// moment only has to be looked up.
//
// When a number in the equation changes, the flow goes on from where it is. When its starting value
// changes, it starts again.
import { Fault } from "./lex.js";
import { unflat } from "./tape.js";

export const FPS = 60;
export const HAIR = 1e-6; // as a fraction of a step: a moment this close to a step counts as that step
const SUB = 4;
const LONG = 90 * FPS; // how many steps of the past are kept, if there is room

let flows = 0;

export class Flow {
  constructor(spec, R = null, from = 0, make = null) {
    this.R = R;
    this.make = make;
    this.no = ++flows;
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
    this.path = new Float64Array(n * 256);
    this.path.set(s, 0);
    this.s = Float64Array.from(s);
    this.cuts = []; // the steps in which it jumped
    this.bends = new Map(); // the steps with an event, and the sides that all its events were on at the start of the step
    this.laws = [this.rule(0)]; // the equations it has followed, and from which step
    this.still = 0; // the step at which it stopped for good, or 0
    this.base = this.s.slice(); // the state that claims are measured from, and its step (mark)
    this.mark = 0;
    this.version++;
    for (const e of spec.events) e.side = undefined;
    const make = () => new Float64Array(n);
    this.w = [make(), make(), make(), make(), make(), make()];
  }
  // Goes on from the current state with a new equation.
  carry(spec) {
    const i = Math.max(this.first, Math.ceil(Math.max(0, this.R.now - this.from) * FPS));
    if (i < this.count - 1) {
      // It was computed ahead of what has been shown, so go back to the frame on screen.
      const a = (i - this.first) * this.n;
      this.s.set(this.path.subarray(a, a + this.n));
      this.count = i + 1;
      this.time = this.from + i / FPS;
      this.cuts = this.cuts.filter((q) => q <= i);
      for (const q of this.bends.keys()) if (q > i) this.bends.delete(q);
      if (this.still > i) this.still = 0;
    }
    spec.events.forEach((e, j) => (e.side = this.spec.events[j]?.side));
    this.spec = spec;
    this.rate = spec.rate ?? 1;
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
    return this.R.flow(this.id + "~", [k, ...this.sig], () => ({ ...this.make(), rate: k }), this.once);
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
  // One step, interrupted at each moment when a condition becomes true.
  step(h) {
    const { spec, s, w } = this;
    if (this.still) return;
    const next = w[5];
    let left = h,
      done = null;
    for (let tries = 0; tries < 6 && left > 1e-12; tries++) {
      this.rk4(s, left, next);
      let first = null,
        when = 1;
      for (const e of spec.events) {
        if (e.cross) {
          e.side ??= this.sideOf(e, s);
          if (this.when(left, () => e.g(next)) * e.side < 0) {
            const at = this.instant((s) => e.g(s) * e.side, s, left, next);
            if (at < when || !first) (when = at), (first = e);
          }
        } else if (e !== done && this.when(left, () => e.g(next))) {
          // A condition that stays true triggers once per step.
          const at = this.R?.brisk || this.when(0, () => e.g(s)) ? 1 : this.instant((s) => (e.g(s) ? -1 : 1), s, left, next);
          if (at < when || !first) (when = at), (first = e);
        }
      }
      if (!first) {
        s.set(next);
        this.time += left / this.rate;
        return;
      }
      this.bent = true;
      this.rk4(s, left * when, next);
      // It is already moving back, so the hop is too small to see. It rests here.
      this.time += (left * when) / this.rate;
      const speed = first.cross ? this.slope(first, next) : 0;
      if (speed * first.side > 0) return;
      s.set(next);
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
      left *= 1 - when;
      if (!first.cross) done = first;
    }
  }
  upto(step) {
    const { n } = this,
      { events } = this.spec;
    while (this.count <= step) {
      const sub = this.spec.sub || SUB,
        sides = events.map((e) => e.side);
      this.bent = false;
      this.time = this.from + (this.count - 1) / FPS;
      for (let i = 0; i < sub; i++) this.step(this.rate / FPS / sub);
      if (this.bent) this.bends.set(this.count, sides);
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
  // The state now, or t seconds after the start.
  at(t) {
    if (t != null) {
      const twin = (this.twin ||= Object.assign(new Flow(this.make(), this.R, this.from, this.make), { room: Infinity })),
        x = Math.min(Math.max(0, t / this.rate) * FPS, 60 * 60 * 20),
        out = twin.look(x);
      if (this.spec.keeps.length) twin.vouch(Math.floor(x + HAIR));
      return out;
    }
    this.R.running?.add(this);
    this.R.cast?.read.add(this);
    this.seen = this.R.frameNo;
    const x = Math.max(0, this.R.now - this.from) * FPS;
    const out = this.look(x);
    if (this.spec.keeps.length) this.check(Math.floor(x + HAIR));
    return out;
  }
  look(x) {
    const i = Math.floor(x + HAIR),
      { n } = this;
    // This is further back than what is stored, so compute it again from the start.
    if (i < this.first && this.make) this.begin(this.make());
    this.upto(i + 1);
    const p = this.path,
      a = Math.max(0, i - this.first) * n,
      out = new Array(n),
      f = x - i;
    for (let k = 0; k < n; k++) out[k] = p[a + k];
    // A trail ends at a jump and starts again after it, so there is nothing to interpolate.
    if (f <= HAIR || i < this.first || (this.R?.cast && this.cuts.includes(i + 1))) return out;
    let j = this.laws.length - 1;
    while (j && this.laws[j].at > i) j--;
    const law = this.laws[j],
      { spec } = law,
      sides = this.bends.get(i + 1);
    if (sides && law.make) return this.under(law, () => this.within(law, out, i, f, sides));
    if (sides || spec.like || spec.sub || (this.still && i + 1 >= this.still)) {
      for (let k = 0; k < n; k++) out[k] += (p[a + n + k] - out[k]) * f;
      return out;
    }
    // Between two steps, use a cubic with the right position and speed at both ends.
    const [u, v] = this.w,
      h = (spec.rate ?? 1) / FPS,
      g = 1 - f;
    this.time = this.from + i / FPS;
    this.under(law, () => {
      this.when(0, () => spec.d(p.subarray(a, a + n), u, spec));
      this.when(h, () => spec.d(p.subarray(a + n, a + 2 * n), v, spec));
    });
    for (let k = 0; k < n; k++) out[k] = g * g * ((1 + 2 * f) * out[k] + f * h * u[k]) + f * f * ((3 - 2 * f) * p[a + n + k] - g * h * v[k]);
    return out;
  }
  // In a step with an event, run the step again and stop at the right moment.
  within(law, s, i, f, sides) {
    const g = (law.ghost ||= new Flow(law.make(), this.R)),
      sub = law.spec.sub || SUB;
    g.s.set(s);
    g.time = this.from + i / FPS;
    g.still = 0;
    g.spec.events.forEach((e, j) => (e.side = sides[j]));
    for (let left = f * sub; left > 1e-9; left--) g.step((g.rate / FPS / sub) * Math.min(1, left));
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
    const was = (k.was ??= this.worth(k, this.base, this.from + this.mark / FPS).v);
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
    for (const k of this.spec.keeps) this.R.claimed(k.id, this.stands(k, this.state(i), this.from + i / FPS));
  }
  // If only one moment is asked for, a claim still has to be true at every step up to it.
  vouch(step) {
    this.upto(step);
    const at = (i) => (i / FPS) * this.rate;
    for (const k of this.spec.keeps) {
      for (k.seen ??= 0; k.seen <= step && !k.broke; k.seen++) {
        const c = this.stands(k, this.state(k.seen), this.from + k.seen / FPS);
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

export const same = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export const flowApi = {
  // sig holds every number the flow is made with, in its equation and in its starting value.
  flow(id, sig, make, once) {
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
    const f = this.find(id, sig, make, once);
    cast?.list.push(f);
    return f;
  },
  // The same calls usually come in the same order as in the last frame, with the same numbers.
  find(id, sig, make, building = this.building) {
    // A flow that doesn't depend on a dial is made once, before the first frame. It is stored apart from
    // the ones that are requested in every frame.
    const shelf = building ? id + "!" : id,
      turn = building ? this.builds : this.frameNo;
    let book = this.books.get(shelf);
    if (!book) this.books.set(shelf, (book = { list: [], at: 0, last: null, turn, before: turn }));
    if (book.turn !== turn) (book.before = book.turn), (book.turn = turn), (book.at = 0);
    const next = book.list[book.at];
    let f = next && same(next.sig, sig) ? next : null;
    if (f) book.at++;
    else if (book.last && same(book.last.sig, sig)) f = book.last;
    else {
      const key = shelf + "|" + sig.join();
      f = this.flows.get(key);
      if (f) book.at = book.list.indexOf(f) + 1;
      else if (next && next.turn === book.before && next.turn !== turn) {
        // This is the flow that was here in the last frame, with a number in it changed.
        f = next;
        book.at++;
        if (!this.peek) {
          this.flows.delete(f.key);
          this.flows.set((f.key = key), f);
          this.change(f, sig, make);
        }
      } else {
        f = Object.assign(new Flow(make(), this, this.now, make), { id, sig, key, once: building });
        if (this.peek) return f;
        this.flows.set(key, f);
        book.list.push(f);
        book.at = book.list.length;
      }
    }
    f.seen = this.frameNo;
    f.turn = turn;
    return (book.last = f);
  },
  change(f, sig, make) {
    const { now } = this,
      spec = make(),
      old = f.spec.s;
    // A flow that is asked for a fixed moment, such as b(2s), has to follow one equation from start to end, so
    // it starts again after any change. The same goes for a flow that depends on another flow that has
    // started again.
    const seen = (x, j) => typeof x === "string" && x[0] === "~" && x !== f.sig[j];
    const again = f.twin || sig.some(seen) || spec.s.length !== old.length || !same(spec.s, old) || f.strands(spec);
    Object.assign(f, { sig, make, twin: null });
    if (!again) return f.carry(spec);
    // While the starting value is being dragged, the flow is recomputed for as long as it had been running,
    // so that a whole path can be dragged into shape.
    if (now - f.touched > 1 || now - f.from > 60) f.from = now;
    f.touched = now;
    f.begin(spec);
  },
  // Runs something without leaving any flows behind.
  aside(run) {
    const { flows, books, trails, clock } = this;
    Object.assign(this, { flows: new Map(), books: new Map(), trails: new Map() });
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
    if (path) f.told = (e, before) => path.marks.push({ at: path.states.length, id: e.id, stop: e.stop, before, after: Array.from(f.s) });
    // A picture needs thousands of these, so the steps are as large as on the GPU: long when
    // nothing is near, and 400 at most.
    if (this.brisk) {
      const lead = vars.find((v) => v.moves) || vars[0];
      const size = (s, at) => {
        let t = 0;
        for (let i = 0; i < lead.size; i++) t += s[at + i] ** 2;
        return Math.sqrt(t);
      };
      const [a] = f.w;
      // Near a surface the steps get shorter, as in flowOnGpu in flow.js.
      const lands = spec.events.filter((e) => e.cross && e.stop).map((e) => ({ e, g: e.g(f.s), rate: 0 }));
      const stride = lands.length && !vars.some((v) => v.moves) ? 0.2 : 0.085;
      for (let i = 0; i < 400; i++) {
        spec.d(f.s, a, spec);
        const far = size(f.s, lead.at) / Math.max(1e-6, size(a, lead.at));
        let h = Math.min(2.5, Math.max(0.012, stride * far));
        for (const l of lands) if (l.rate) h = Math.min(h, Math.max((0.9 * Math.abs(l.g)) / l.rate, 0.003 * far + 0.001));
        const v = f.step(h);
        for (const l of lands) {
          const g = l.e.g(f.s);
          l.rate = Math.max(l.rate, Math.abs(g - l.g) / h);
          l.g = g;
        }
        if (path) path.states.push(Array.from(f.s));
        if (v !== undefined) return v;
      }
    }
    for (let i = 0; i < 2e5; i++) {
      const v = f.step(1 / FPS / SUB);
      if (spec.keeps.length) swear();
      if (path) path.states.push(Array.from(f.s));
      if (v !== undefined) return v;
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
