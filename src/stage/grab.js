// Dragging a mark. This finds the numbers in the source that would put the mark under the pointer. Dials are
// tried first. If no dial moves the mark, the numbers written in the program are changed instead. There are
// usually many ways to do that, and this chooses the one that changes the rest of the picture
// least. In space, only the dials count, because a place on the screen belongs to many places in space.
import { sight } from "../lang/space.js";

// The point of a mark that the pointer is holding, described so that it can be found again after the mark
// has moved.
export function handle(mark, wx, wy) {
  if (mark.m === "dot" || mark.m === "text") return () => (m) => m.p;
  if (mark.m === "circle") {
    const r = Math.hypot(wx - mark.p[0], wy - mark.p[1]);
    const a = Math.atan2(wy - mark.p[1], wx - mark.p[0]);
    const edge = !mark.fill || r > mark.r * 0.82;
    return () => (edge ? (m) => [m.p[0] + m.r * Math.cos(a), m.p[1] + m.r * Math.sin(a)] : (m) => m.p);
  }
  const p = mark.pts;
  let best = Infinity,
    at = 0,
    t = 0;
  const n = mark.closed ? p.length : p.length - 1;
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const k = l ? Math.min(1, Math.max(0, ((wx - a[0]) * dx + (wy - a[1]) * dy) / l)) : 0;
    const d = Math.hypot(wx - a[0] - k * dx, wy - a[1] - k * dy);
    if (d < best) (best = d), (at = i), (t = k);
  }
  // Near a corner, use the corner.
  if (t < 0.15) t = 0;
  if (t > 0.85) t = 1;
  const ends = p.length > 40 ? null : [at, (at + 1) % p.length];
  const frac = (at + t) / n;
  return () => (m) => {
    const q = m.pts;
    const i = ends ? ends[0] : Math.min(q.length - 2, Math.floor(frac * (m.closed ? q.length : q.length - 1)));
    const a = q[i],
      b = ends ? q[ends[1]] : q[i + 1];
    return a && b ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : null;
  };
}

export class Grab {
  // among: the marks that were on the stage when this one was pressed. By the time the pointer has moved far
  // enough to count as dragging, the stage may have drawn new ones.
  constructor(stage, mark, x, y, among = stage.marks) {
    this.stage = stage;
    const [wx, wy] = stage.cam.from(x, y);
    this.find = handle(mark, wx, wy)();
    const p = this.find(mark);
    this.offset = [wx - p[0], wy - p[1]];
    this.id = [mark.i, mark.k, mark.m];
    this.deep = !!mark.deep;
    this.nth = among.filter((m) => this.is(m)).indexOf(mark);
    this.pick();
  }
  // The program was compiled again while the mark was held, for example because a number changed its sign. Find
  // the mark that is now at the position of the pointer and continue with it.
  again() {
    if (!this.goal) return;
    const [gx, gy] = this.goal;
    let best = Infinity;
    const { marks } = sight(this.stage.program.frame(), this.stage.cam, this.stage.orbit);
    for (const m of marks) {
      if (m.m !== this.id[2]) continue;
      const p = this.find(m);
      const d = p ? Math.hypot(p[0] - gx, p[1] - gy) : Infinity;
      if (d < best) (best = d), (this.id = [m.i, m.k, m.m]), (this.nth = marks.filter((x) => this.is(x)).indexOf(m));
    }
    this.pick();
  }
  is(m) {
    return m.i === this.id[0] && m.k === this.id[1] && m.m === this.id[2];
  }
  // The position of the held point with the current numbers.
  where() {
    const { stage } = this;
    const { marks } = sight(stage.program.frame(), stage.cam, stage.orbit);
    this.marks = marks;
    const m = marks.filter((m) => this.is(m))[this.nth];
    return m ? this.find(m) : null;
  }
  // How far everything else has moved, on average.
  stir(before) {
    const { marks } = this;
    if (marks.length !== before.length) return 1e9;
    const by = Math.ceil(marks.length / 300);
    let t = 0,
      n = 0;
    for (let i = 0; i < marks.length; i += by) {
      const a = marks[i].p || marks[i].pts?.at(-1),
        b = before[i].p || before[i].pts?.at(-1);
      if (a && b) (t += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2), n++;
    }
    return Math.sqrt(t / Math.max(1, n));
  }
  // Changes each dial, or each number, slightly to find out which ones move this mark.
  pick() {
    const { R } = this.stage;
    // A dial that moves the camera would move all marks, so the cameras stand still here.
    if (this.deep) R.eyes = new Map();
    try {
      this.search();
    } finally {
      R.eyes = null;
    }
  }
  search() {
    const { program: p, R } = this.stage;
    const base = this.where(),
      rest = this.marks;
    let stir = 0;
    this.knobs = [];
    if (!base) return;
    const size = 1 / this.stage.cam.s; // one pixel
    let way = [0, 0]; // the direction it moved in after the last change
    const moves = (get, set, h) => {
      const v = get();
      try {
        set(v + h);
        const a = this.where();
        stir = this.stir(rest) / size;
        if (!a) return 0;
        const [dx, dy] = [a[0] - base[0], a[1] - base[1]],
          d = Math.hypot(dx, dy);
        if (d) way = [dx / d, dy / d];
        return d / size;
      } catch {
        return 0; // tree(8) works, but tree(8.0008) doesn't
      } finally {
        set(v);
      }
    };
    const dials = [...R.dials.values()].filter((c) => c.mode !== "tell" && !c.film);
    this.hold = new Map();
    for (const c of dials) {
      const was = c.held;
      const at = c.mode === "open" ? (c.held ?? R.clock - c.start) : R.position(c);
      const knob = { c, get: () => c.held ?? at, set: (v) => (R.hold(c.id, v), true), lo: 0, hi: c.mode === "open" ? Infinity : 1, scale: 1, loop: c.mode === "loop" };
      c.held = at;
      const h = at > 0.5 && c.mode !== "open" ? -1e-3 : 1e-3;
      if (moves(knob.get, knob.set, h) > 0.02) this.knobs.push(knob);
      c.held = was;
      R.epoch++;
    }
    this.knobs.forEach((k) => R.hold(k.c.id, k.get()));
    if (this.knobs.length || this.deep) return;
    const { L } = R;
    const ways = [];
    // Whether the numbers found so far can already move the mark in this direction.
    const covered = ([x, y]) => ways.some(([u, v]) => Math.abs(x * v - y * u) < 0.05) || ways.some(([a, b]) => ways.some(([c, d]) => Math.abs(a * d - b * c) > 0.05));
    const nudge = (i, h) => {
      const s = moves(() => L[i], (v) => ((L[i] = v), p.rebuild()), h);
      if (s < 1e-4 || covered(way)) return null;
      // The cost of a change is how far everything else moves. A number close to zero gets the size that would
      // move the mark by a hundred pixels.
      this.knobs.push({ lit: i, per: s / h, get: () => L[i], set: (v) => (L[i] = v), lo: -Infinity, hi: Infinity, size: Math.max(Math.abs(L[i]), (100 * h) / s), scale: h / Math.max(stir, s * 0.05, 1e-9) });
      return way;
    };
    // Counts and exponents are never changed. A zero is usually intended, so it is only changed if no other
    // number can move the mark in that direction. The zeros of (0, 0) come last, because the point is often used
    // in several places, and changing it in one of them would tear the picture apart.
    const kind = (i) => (L[i] !== 0 ? 0 : p.origins.has(i) ? 2 : 1);
    for (const k of [0, 1, 2]) {
      const found = [];
      for (let i = 0; i < L.length; i++) if (kind(i) === k && !p.fixed.has(i)) found.push(nudge(i, L[i] ? Math.abs(L[i]) * 1e-4 : 0.03 * size));
      ways.push(...found.filter(Boolean));
    }
    p.rebuild();
  }
  get free() {
    return this.knobs.length > 0;
  }
  // Damped least squares, with a few small Newton steps.
  drag(x, y) {
    const { stage, knobs } = this;
    const { program: p } = stage;
    const [wx, wy] = stage.cam.from(x, y);
    const goal = (this.goal = [wx - this.offset[0], wy - this.offset[1]]);
    const px = 1 / stage.cam.s;
    const lits = knobs[0]?.lit != null;
    for (let round = 0; round < 6; round++) {
      const at = this.where();
      if (!at) return;
      const e = [goal[0] - at[0], goal[1] - at[1]];
      const err = Math.hypot(...e);
      if (err < 0.15 * px) break;
      const J = knobs.map((k) => {
        const v = k.get(),
          d = (k.size ?? k.scale) * 1e-4,
          h = v + d > k.hi ? -d : d;
        k.set(v + h);
        if (lits) p.rebuild();
        const b = this.where();
        k.set(v);
        return b ? [((b[0] - at[0]) / h) * k.scale, ((b[1] - at[1]) / h) * k.scale] : [0, 0];
      });
      if (lits) p.rebuild();
      let a = 0, b = 0, c = 0;
      for (const [u, v] of J) (a += u * u), (b += u * v), (c += v * v);
      const damp = 1e-4 * (a + c) + 1e-300;
      a += damp;
      c += damp;
      const D = a * c - b * b;
      const lx = (c * e[0] - b * e[1]) / D,
        ly = (a * e[1] - b * e[0]) / D;
      const was = knobs.map((k) => k.get());
      const move = J.map(([u, v]) => u * lx + v * ly);
      // Change a number by at most a third at a time, and never take a step that makes the result worse.
      let step = Math.min(1, 0.33 / Math.max(1e-9, ...knobs.map((k, i) => Math.abs(move[i] * k.scale) / (k.size ?? k.scale)))),
        better = false;
      for (let tries = 0; tries < 7 && !better; tries++, step /= 2.5) {
        knobs.forEach((k, i) => {
          const v = was[i] + step * k.scale * move[i];
          k.set(k.loop ? ((v % 1) + 1) % 1 : Math.min(k.hi, Math.max(k.lo, v)));
        });
        if (lits) p.rebuild();
        const n = this.where();
        better = !!n && Math.hypot(goal[0] - n[0], goal[1] - n[1]) < err;
      }
      if (!better) {
        knobs.forEach((k, i) => k.set(was[i]));
        if (lits) p.rebuild();
        break;
      }
    }
    if (lits) stage.onNumbers?.(this.typed());
  }
  // The numbers as text, with only as many digits as make a visible difference.
  typed() {
    const { L } = this.stage.R;
    const out = new Map();
    for (const k of this.knobs) if (k.lit != null) out.set(k.lit, tidy(L[k.lit], k.per));
    return out;
  }
}
// per: how many pixels the mark moves when the number changes by one.
export function tidy(x, per = 0) {
  const a = Math.abs(x);
  if (a === 0) return "0";
  const places = per ? Math.min(6, Math.max(0, Math.ceil(Math.log10(per / 0.35)))) : a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  const s = x.toFixed(places);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}
