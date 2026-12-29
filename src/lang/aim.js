// Slopes through a flow. When one is needed, the flow is computed on the tape, in much the same way as in
// flows.js. Its result can then be differentiated with respect to its starting values and to the
// numbers in its equation, including through bounces.
import { Fault } from "./lex.js";

const FPS = 60;
const SUB = 4;
const ROOM = 4e6; // the largest number of values on the tape

export class Followed {
  constructor(R, spec) {
    Object.assign(this, { R, T: R.tape, spec, w: Array.from({ length: 5 }, () => new Array(spec.s.length)), parts: SUB, sides: spec.events.map(() => undefined), halted: false, jumped: true, answer: undefined });
    this.states = [this.note(spec.s)];
    this.T.kept.push(this);
  }
  note(s) {
    return { s, end: this.T.n, sides: this.sides.slice(), halted: this.halted, jumped: this.jumped, parts: this.parts };
  }
  // Goes back to the state that was recorded after k frames.
  back({ s, sides, halted, jumped, parts }) {
    Object.assign(this, { sides: sides.slice(), halted, jumped, parts });
    return s;
  }
  // The tape was rewound to n, so drop the states that were recorded after it.
  forget(n) {
    while (this.states.length > 1 && this.states.at(-1).end > n) this.states.pop();
  }
  value(e, s) {
    return this.T.aside(() => this.T.V[e.g(s)]);
  }
  // The rates of change in state s, as plain numbers.
  rates(s) {
    if (this.halted) return s.map(() => 0);
    const { T } = this;
    return T.aside(() => {
      const d = [];
      this.spec.d(s, d);
      return d.map((i) => T.V[i]);
    });
  }
  // The rate of change of g in state s.
  slope(g, s) {
    const { T } = this,
      v = this.rates(s),
      h = 1e-6 / FPS;
    return T.aside(() => (T.V[g(s.map((x, i) => T.c(T.V[x] + h * v[i])))] - T.V[g(s)]) / h);
  }
  sideOf(e, was, s) {
    const g = this.value(e, s),
      v = this.slope(e.g, s);
    return Math.abs(g) > Math.abs(v) * 1e-7 ? Math.sign(g) : Math.sign(v) || was || 1;
  }
  rk4(s, h) {
    const { T, spec, w } = this,
      [a, b, c, d, t] = w,
      out = new Array(s.length);
    spec.d(s, a);
    spec.d(T.along(t, s, a, h / 2), b);
    spec.d(T.along(t, s, b, h / 2), c);
    spec.d(T.along(t, s, c, h), d);
    T.along(out, s, a, h / 6);
    T.along(out, out, b, h / 3);
    T.along(out, out, c, h / 3);
    return T.along(out, out, d, h / 6);
  }
  // The moment in a step at which a condition becomes true: g is above 0 before it and not after it.
  instant(g, s, h) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (this.T.aside(() => g(this.rk4(s, h * mid))) > 0) lo = mid;
      else hi = mid;
    }
    return hi;
  }
  // The number that made a condition true, and its rate of change.
  turned(e, s) {
    if (e.cross) return { g: e.g, speed: this.slope(e.g, s) };
    let best = null;
    for (const g of e.turns) {
      const speed = this.slope(g, s),
        off = Math.abs(this.T.aside(() => this.T.V[g(s)]) / speed);
      if (off < 1e-6 && !(off > best?.off)) best = { g, speed, off };
    }
    return best;
  }
  step(s, h) {
    const { T, spec, sides } = this;
    const on = (e, s) => T.aside(() => e.g(s));
    let left = h;
    for (let tries = 0; tries < 6 && left > 1e-12; tries++) {
      if (this.halted) return s;
      const from = T.n;
      let first = null,
        when = 1,
        sudden = false;
      if (this.jumped) {
        this.jumped = false;
        spec.events.forEach((e, i) => {
          if (e.cross) return;
          if (!on(e, s)) sides[i] = -1;
          else if (sides[i] !== 1) (first ||= e), (when = 0);
        });
      }
      if (!first) {
        const next = this.rk4(s, left);
        spec.events.forEach((e, i) => {
          let at;
          if (e.cross) {
            sides[i] ??= this.sideOf(e, undefined, s);
            if (this.value(e, next) * sides[i] < 0) at = this.instant((s) => T.V[e.g(s)] * sides[i], s, left);
          } else if (sides[i] < 0 && on(e, next)) at = this.instant((s) => (e.g(s) ? -1 : 1), s, left);
          if (at != null && (at < when || !first)) (when = at), (first = e), (sudden = true);
        });
        if (!first) {
          spec.events.forEach((e, i) => !e.cross && sides[i] > 0 && !on(e, next) && (sides[i] = -1));
          return next;
        }
      }
      T.rewind(from);
      const i = spec.events.indexOf(first);
      let hit = this.rk4(s, left * when),
        late = null;
      const turn = sudden && this.turned(first, hit);
      // It is already moving back, so it rests here.
      if (first.cross && turn.speed * sides[i] > 0) return s;
      if (turn) {
        // A change in anything before this moment also moves the moment itself.
        const v = this.rates(hit);
        late = T.put(0, turn.g(hit), -1 / turn.speed, -1, 0);
        hit = hit.map((x, j) => T.put(T.V[x], x, 1, late, v[j]));
      }
      first.snap?.(hit);
      if (!first.cross) sides[i] = 1;
      this.jumped = true;
      const v = first.act(hit, spec.s);
      if (first.stop) return (this.answer = v), hit;
      if (first.halt) this.halted = true;
      else if (first.cross && Math.abs(this.slope(first.g, hit)) > 1e-3 * Math.abs(turn.speed)) sides[i] = this.sideOf(first, sides[i], hit);
      // The time that is left in the step changes by the opposite amount.
      const w = this.rates(hit);
      s = late == null ? hit : hit.map((x, j) => T.put(T.V[x], x, 1, late, -w[j]));
      left *= 1 - when;
    }
    return s;
  }
  // The error of a frame that is computed in n steps, compared with twice as many.
  off(s, n) {
    const { T } = this;
    return T.aside(() => {
      const [a, b] = [n, 2 * n].map((n) => {
        let x = s;
        for (let i = 0; i < n; i++) x = this.rk4(x, 1 / FPS / n);
        return x;
      });
      return Math.max(...a.map((x, i) => Math.abs(T.V[x] - T.V[b[i]]) / (1 + Math.abs(T.V[x]))));
    });
  }
  // The number of steps to use for a frame. For most equations one is as accurate as four, and a fast change needs more.
  // If more of them don't help, the equation has a jump in it.
  ease(s) {
    if (this.off(s, 1) <= 1e-10) return 1;
    let n = SUB;
    for (let was = Infinity, off; n < 4096 && (off = this.off(s, n)) > 1e-7 && off < was / 3; n *= 2) was = off;
    return n;
  }
  // Computes the frame after k frames, or part of it. The number of steps is checked again every eight frames.
  go(s, k, part = 1) {
    if (k % 8 === 0) this.parts = this.ease(s);
    const n = Math.ceil(this.parts * part);
    for (let i = 0; i < n && this.answer === undefined; i++) s = this.step(s, part / FPS / n);
    if (this.T.n > ROOM) throw new Fault("This flow runs for too long to take a slope through it.", null, "If it should stop, check that one of its “when … => stop” lines comes true.");
    return s;
  }
  // The state at time t, which can itself be on the tape.
  at(t) {
    const { T, states } = this;
    const end = Math.max(0, T.V[t]),
      k = Math.floor(end * FPS + 1e-6);
    while (states.length <= k) {
      const s = this.back(states.at(-1));
      states.push(this.note(this.go(s, states.length - 1)));
    }
    const s = this.back(states[k]),
      rest = end - k / FPS,
      now = rest > 1e-12 ? this.go(s, k, rest * FPS) : s;
    if (!T.loose(t)) return now;
    const v = this.rates(now);
    return now.map((x, i) => T.put(T.V[x], x, 1, t, v[i]));
  }
  // Runs until an event stops the flow, and returns the value it stopped with.
  end() {
    for (let { s } = this.states[0]; this.answer === undefined; ) this.states.push(this.note((s = this.go(s, this.states.length - 1))));
    return this.answer;
  }
}
// The state of an ordinary flow at a time that is on the tape.
export function askAlong(T, flow, t) {
  const s = flow.at(T.V[t]),
    v = flow.speeds(s, T.V[t]);
  return s.map((x, i) => T.put(x, t, v[i], -1, 0));
}
