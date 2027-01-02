// Tests the claims of a program by running it, at many settings of its dials and for 30 seconds.
import { Program } from "./program.js";
import { around, judge, middle } from "./ways.js";

const LONG = 1500, // how long this may take, in milliseconds
  FEW = 6000; // if the dials have no more settings than this, all of them are tested
const { abs, max, min, floor, round } = Math;
const clamp = (x) => min(1, max(0, x));
// Whether two results are equal except for rounding errors. f is the size of the unit.
const close = (a, b, f = 1) => abs(a - b) <= max(1e-6 * max(abs(a), abs(b)), 1e-9 * f);
const finite = (c) => Number.isFinite(c.l) && Number.isFinite(c.r);
function random(seed) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

// A setting has the position of each dial by id: { k } from 0 to 1, or { x } for a value. For a dial that has no end, k is
// in seconds.
// The position of a dial for a number from 0 to 1
const position = (k, steps, open) => {
  // Without an end: the first 10 seconds, and then up to 1000.
  if (open) return k <= 0.5 ? 20 * k : 10 ** (4 * k - 1);
  return steps === Infinity ? k : steps ? round(k * steps) / steps : 0;
};
export class Trial {
  constructor(program) {
    this.program = program;
    this.p = new Program(program.src, { files: program.files });
    this.count = 0; // how many settings were tested
    this.complete = false; // whether there are no others
    this.tally = new Map(); // how many of them reached each claim
    this.bad = new Map(); // for each claim, a setting at which it is false
    this.samples = new Map(); // for each claim, its results at a few settings
    this.near = new Map(); // for each inequality, the setting at which it was closest to being false
    this.spent = new Map(); // how long exact arithmetic took for each claim, in milliseconds
    this.end = Date.now() + LONG;
    this.watch();
    if (this.p.film) this.show();
    else if (!(this.complete = this.all())) this.some();
  }
  // The program asks for the position of each dial while it computes a frame. The answer comes from here and not from
  // the clock.
  watch() {
    const { R } = this.p,
      { dial, phase, onward, claimed } = R;
    const place = (id, c, steps, spot, open) => {
      let s = this.used.get(id);
      // In a film the clock moves the dials.
      if (c.film) return s || (this.used.set(id, (s = { k: c.film(0), steps, open })), s);
      if (!s) this.used.set(id, (s = { k: spot ?? this.setting?.get(id)?.k ?? this.choose(id, steps, open), steps, open }));
      // In a function, a dial can have different ends in each call. Then the number of settings isn't known.
      else if (s.steps !== steps) this.loose = true;
      c.held = s.k;
      return s;
    };
    R.dial = (id, dur, by, ...ends) => {
      const [a, b] = ends,
        two = ends.length === 2,
        x = this.setting?.get(id)?.x,
        paced = typeof by === "function",
        steps = by && !paced && two ? floor(abs((b - a) / by) + 1e-6) : Infinity;
      // The position at which the dial has this value.
      let spot = x == null || !two || paced ? NaN : steps === Infinity ? (x - a) / (b - a) : round((x - a) / by) / steps;
      if (!(spot >= 0 && spot <= 1)) spot = null;
      const s = place(id, R.clockOf(id, dur, ends), steps, spot),
        y = dial.call(R, id, dur, by, ...ends);
      if (R.shift) return y;
      return (s.x = spot === s.k && steps === Infinity ? (R.dials.get(id).value = x) : y);
    };
    R.phase = (id, dur, steps) => (place(id, R.clockOf(id, dur, null), Infinity), phase.call(R, id, dur, steps));
    R.onward = (id, ...more) => {
      if (!R.dials.has(id)) R.dials.set(id, { id, mode: "open", start: 0, held: 0 });
      const s = place(id, R.dials.get(id), Infinity, null, true);
      return (s.x = onward.call(R, id, ...more));
    };
    R.claimed = (id, c) => {
      const op = this.program.keeps.get(id)?.op;
      const gap = c.l == null || !op ? NaN : op[0] === "<" ? c.r - c.l : op[0] === ">" ? c.l - c.r : op === "!=" ? abs(c.l - c.r) : NaN;
      if (this.gaps && gap < (this.gaps.get(id) ?? Infinity)) this.gaps.set(id, gap);
      claimed.call(R, id, c);
    };
  }
  // Computes one frame and looks at its claims. For a dial that isn't in the setting, choose says where it is. An extra
  // setting isn't counted.
  run(setting, choose = () => 0, extra = false) {
    const { p } = this;
    Object.assign(this, { setting, choose });
    this.begin();
    if (p.points) p.R.mouse = this.point();
    try {
      p.R.aside(() => p.frame());
    } catch {
      return false; // This setting leads to an error, such as an item that isn't in a list.
    }
    this.look(extra);
    return true;
  }
  begin() {
    Object.assign(this, { used: new Map(), gaps: new Map(), loose: false });
  }
  look(extra) {
    const { used, count } = this;
    if (!extra) this.count++;
    for (const [id, c] of this.p.R.checks) {
      if (!extra) {
        this.tally.set(id, (this.tally.get(id) || 0) + 1);
        if ([0, 1, 2, 7, 60, 350].includes(count)) this.samples.set(id, [...(this.samples.get(id) || []), { c, used }]);
      }
      const gap = this.gaps.get(id);
      if (gap < (this.near.get(id)?.gap ?? Infinity)) this.near.set(id, { gap, used });
      if (!c.ok) this.fail(id, c);
    }
  }
  // Where the pointer is. The first time it is in the middle.
  point() {
    if (!this.count) return [0, 0];
    this.chance ??= random(77);
    const size = this.count % 2 ? 3 : 20;
    return [0, 0].map(() => (this.chance() - 0.5) * size);
  }

  // ---------------------------------------------------------------- settings
  // All settings, if there aren't too many. The dials work like the digits of a counter, in the order in which the program
  // asks for them, because the end of one dial can depend on another.
  all() {
    if (this.p.points) return void this.run();
    const digits = []; // the position and the number of steps of each dial
    while (this.count < FEW && Date.now() < this.end) {
      let i = 0,
        endless = false;
      this.run(null, (_, steps) => {
        if (steps === Infinity) return (endless = true), 0;
        const d = (digits[i++] ??= [0, steps]);
        return steps ? d[0] / steps : 0;
      });
      if (endless || this.loose) return false;
      while (digits.length && digits.at(-1)[0] >= digits.at(-1)[1]) digits.pop();
      if (!digits.length) return true;
      digits.at(-1)[0]++;
    }
    return false;
  }
  // Settings all over the range.
  some() {
    const ids = [...this.program.dials.keys()],
      D = ids.length,
      tries = [],
      chance = random(9301);
    // Simple positions come first, so that a counterexample is easy to read. The very first one has been tested already.
    if (D < 2) {
      tries.push([1], [0.5], [0.25], [0.75]);
      for (let i = 1; i < 600; i++) tries.push([i / 600]);
    } else {
      const side = D === 2 ? 24 : D === 3 ? 8 : 0;
      for (let i = 1; side && i < (side + 1) ** D; i++) tries.push(ids.map((_, d) => (floor(i / (side + 1) ** d) % (side + 1)) / side));
      // An inequality is most likely to be false when some of the dials are at an end.
      for (let i = 0; i < 500; i++) tries.push(ids.map(() => clamp(chance() * 1.5 - 0.25)));
    }
    for (const t of tries) {
      this.run(null, (id, steps, open) => position(t[ids.indexOf(id)] ?? 0, steps, open));
      if (Date.now() > this.end) break;
    }
  }
  // In a film, the clock moves the dials, except for those that only a claim uses.
  show() {
    const { p } = this,
      { R } = p,
      chance = random(9301);
    R.aside(() => {
      const at = (t) => {
        R.clock = t;
        this.begin();
        const simple = [0, 1, 0.5][this.count];
        this.choose = (_, steps, open) => position(simple ?? chance(), steps, open);
        try {
          p.frame();
        } catch {
          return;
        }
        this.look();
      };
      at(0);
      const { total, shots } = p.film.plan;
      const times = [...Array.from({ length: 239 }, (_, i) => (total * (i + 1)) / 240), ...shots.map((s) => s.start + s.dur - 1e-6)];
      for (const t of times.sort((a, b) => a - b)) if (Date.now() < this.end) at(t);
    });
  }

  // ---------------------------------------------------------------- failures
  judge(id, used) {
    const { node, flow } = this.program.keeps.get(id),
      spent = this.spent.get(id) || 0,
      from = performance.now();
    if (flow || spent > LONG / 4) return null;
    const j = judge(this.program, node, new Map([...used].map(([id, { k }]) => [id, k])));
    this.spent.set(id, spent + performance.now() - from);
    return j;
  }
  // The program says that a claim is false. This can also be a rounding error, or a number that is too large for the
  // computer, so exact arithmetic has to agree. If it can't decide, sure is false for a result like that.
  fail(id, c) {
    const was = this.bad.get(id),
      numbers = c.l != null;
    // One with two numbers to show is better than one where a side has no value.
    if (was?.sure && (!numbers || finite(was.c) || !finite(c))) return;
    const { used } = this,
      j = this.judge(id, used);
    let sure = !numbers || (finite(c) && !close(c.l, c.r, c.f)),
      touch = false;
    if (j?.ok === false) sure = true;
    else if (j?.ok) {
      const fits = numbers && (!finite(c) || this.fits(c, j));
      // The two sides aren't quite equal here, but the program can't tell them apart. If a dial moves without steps, they
      // may be equal at some number close to this one.
      touch = finite(c) && ["<", ">", "!="].includes(this.program.keeps.get(id).op) && [...used.values()].some((s) => s.steps === Infinity);
      if (fits && !touch) return;
      sure = !fits && numbers && !!j.sides;
    } else if (numbers && j?.sides && abs(c.l - c.r) <= 8 * (j.errors[0] + j.errors[1])) sure = false;
    if (!was || sure) this.bad.set(id, { c, used, sure, touch: touch && !sure, exact: j?.ok === false && this.fits(c, j) ? j : null, mouse: this.p.points && [...this.p.R.mouse] });
  }
  // Whether the two sides only touch at this setting. If they are also too close to tell apart next to it, as with
  // 1 - exp(-x) and 1 when x is large, that says nothing.
  touches(id) {
    const bad = this.bad.get(id);
    if (!bad?.touch) return true;
    const apart = [...bad.used].every(([d, s]) => {
      if (s.steps !== Infinity || s.open) return true;
      return [s.k - 0.003, s.k + 0.003].every((k) => k < 0 || k > 1 || (this.run(new Map(bad.used).set(d, { k }), undefined, true), this.gaps.get(id) !== 0));
    });
    this.bad.set(id, bad);
    return apart;
  }
  // Whether a claim is inside a function or a loop.
  inside(id) {
    return around(this.program.ast, this.program.keeps.get(id).node).some((x) => x.params || x.k === "for");
  }
  // Whether the program and exact arithmetic have the same numbers, except for the errors that rounding can cause.
  fits(c, j) {
    return c.l != null && !!j.sides && [c.l, c.r].every((x, i) => ((y) => close(x, y, c.f) || abs(x - y) <= 8 * j.errors[i])(middle(j.F, j.sides[i])));
  }
  // Compares the program with exact arithmetic at a few settings. Numbers that differ by less than a billionth count as
  // equal when a program runs, so a claim can be false without failing. If the numbers differ by more, the prover has
  // misunderstood the program, and a proof means nothing. The result says whether they agree.
  check(id) {
    let agree = true;
    for (const { c, used } of this.samples.get(id) || []) {
      const j = this.judge(id, used);
      if (!j || (c.l != null && !finite(c))) continue;
      if (c.l != null && j.sides) {
        if (!this.fits(c, j)) agree = false;
        else if (j.ok === false && !this.bad.get(id)?.sure) this.bad.set(id, { c, used, sure: true, exact: j });
      } else if (c.ok != null && j.ok != null && c.ok !== j.ok) agree = false;
    }
    return agree;
  }
  // An inequality can be false in a part of the range that is so small that no setting was inside, such as a narrow peak.
  // This searches from the setting where it was closest to being false.
  search(id) {
    let { gap, used } = this.near.get(id) || {},
      step = 0.01;
    const end = Date.now() + LONG / 5;
    if (gap == null || this.p.film || this.p.points) return;
    while (step > 1e-11 && Date.now() < end) {
      let moved = false;
      for (const [d, s] of used)
        for (const sign of [step, -step]) {
          const by = s.steps === Infinity ? sign * (s.open ? 1 + s.k : 1) : (Math.sign(sign) * max(1, round(step * s.steps))) / s.steps;
          const k = s.open ? max(0, s.k + by) : clamp(s.k + by);
          if (moved || k === s.k || (s.steps !== Infinity && step * s.steps < 0.5)) continue;
          this.run(new Map(used).set(d, { k }), undefined, true);
          if (this.bad.get(id)?.sure) return;
          if (this.gaps.get(id) < gap) (gap = this.gaps.get(id)), (used = this.used), (moved = true);
        }
      if (!moved) step /= 2;
    }
    // It may only be false for one number, and then that is probably a short one.
    for (let n = 1; n < 10; n++) {
      const setting = this.rounded(used, n);
      if (!setting) return;
      if ([...setting].some(([d, { x }]) => abs(x - used.get(d).x) > 1e-3 * max(1e-9, abs(x)))) continue;
      this.run(setting, undefined, true);
      if (this.bad.get(id)?.sure) return;
    }
  }
  // The same setting with n digits for each dial that moves without steps, or null if there is none.
  rounded(used, n) {
    const free = [...used].filter(([, s]) => s.steps === Infinity && !s.open && typeof s.x === "number"),
      out = new Map(used);
    for (const [d, { x }] of free) {
      const { f } = this.program.dials.get(d);
      out.set(d, { x: +(x / f).toPrecision(n) * f });
    }
    return free.length ? out : null;
  }
  // Runs the program where one of these conditions isn't met, for example where a divisor is 0.
  probe(id, doubts) {
    const end = Date.now() + LONG / 5;
    for (const { R, kind, f } of doubts)
      for (const at of exceptions(R.F, kind, f, end)) {
        const setting = new Map();
        for (const [i, x] of at) {
          const s = R.F.symbols[i];
          if (s.id != null) setting.set(s.id, s.part ? { k: x } : s.item ? { k: x / R.F.box.get(i)[1] } : { x });
        }
        if (!setting.size) continue;
        this.run(setting, undefined, true);
        const bad = this.bad.get(id);
        if (bad && (bad.sure || !finite(bad.c))) return;
      }
  }
  // What to say about a counterexample: the roundest numbers for which the claim is still false, and only the dials that
  // make a difference.
  round(id) {
    if (this.p.film || this.bad.get(id).mouse) return this.bad.get(id);
    const bad = this.short(id),
      { c } = bad,
      used = new Map(bad.used);
    if (c.l != null && used.size > 1)
      for (const [d, { k }] of bad.used) {
        const same = [k > 0.5 ? 0 : 1, 0.37, 0.71].every((k) => {
          const now = this.run(new Map(bad.used).set(d, { k }), undefined, true) && this.p.R.checks.get(id);
          return now && Object.is(now.l, c.l) && Object.is(now.r, c.r);
        });
        if (same) used.delete(d);
      }
    return { ...bad, used };
  }
  short(id) {
    const bad = this.bad.get(id);
    for (let n = 1; n < 12; n++) {
      const setting = this.rounded(bad.used, n);
      if (!setting) return bad;
      this.bad.delete(id);
      this.run(setting, undefined, true);
      const now = this.bad.get(id);
      const kept = now && [...setting].every(([d, { x }]) => typeof x !== "number" || abs(now.used.get(d)?.x - x) <= 1e-12 * abs(x));
      if (kept && now.sure >= bad.sure && finite(now.c) === finite(bad.c)) return Object.assign(now, { places: n });
    }
    this.bad.set(id, bad);
    return bad;
  }
}

// Values of the letters in f at which f is 0, or negative if that isn't allowed. The search ends at the time end.
function* exceptions(F, kind, f, end) {
  const ids = [...F.inner(f)].filter((i) => F.box.has(i)),
    chance = random(5);
  const ends = (i) => F.box.get(i).map((x, j) => (Number.isFinite(x) ? x : j ? 1e3 : -1e3));
  const worth = (at) => {
    const [a, b] = F.bounds(f, new Map([...at].map(([i, x]) => [i, [x, x]])));
    return (a + b) / 2;
  };
  for (const i of ids) {
    const others = ids.filter((j) => j !== i),
      [lo, hi] = ends(i),
      { whole } = F.symbols[i],
      n = whole ? min(1000, hi - lo) : 240;
    for (let turn = 0; turn < (others.length ? 8 : 1); turn++) {
      const rest = others.map((j) => {
        const [a, b] = ends(j),
          x = a + (b - a) * ([0, 1, 0.5][turn] ?? chance());
        return [j, F.symbols[j].whole ? round(x) : x];
      });
      const at = (x) => new Map([...rest, [i, x]]),
        g = (x) => worth(at(x));
      const xs = Array.from({ length: n + 1 }, (_, j) => lo + ((hi - lo) * j) / max(1, n)),
        ys = xs.map((x) => (Date.now() < end ? g(x) : NaN));
      let found = 0;
      for (let j = 0; j <= n && found < 6 && Date.now() < end; j++) {
        const wrong = kind === "≠" ? ys[j] === 0 : kind === ">" ? ys[j] <= 0 : ys[j] < 0;
        if (wrong) {
          found++;
          yield at(xs[j]);
          continue;
        }
        if (whole || j === n) continue;
        // Between two points, f passes 0 or comes close to it.
        let [a, b] = [xs[j], xs[j + 1]];
        const size = kind === "≠" ? abs : (y) => y;
        if (ys[j] * ys[j + 1] < 0) for (let r = 0; r < 60; r++) ((m) => (g(m) * ys[j] > 0 ? (a = m) : (b = m)))((a + b) / 2);
        else if (j && size(ys[j]) <= size(ys[j - 1]) && size(ys[j]) <= size(ys[j + 1])) {
          a = xs[j - 1];
          for (let r = 0; r < 90; r++) ((p, q) => (size(g(p)) < size(g(q)) ? (b = q) : (a = p)))(a + (b - a) / 3, b - (b - a) / 3);
          if (size(g(a)) > 1e-6 * max(...ys.slice(j - 1, j + 2).map(abs))) continue;
        } else continue;
        found++;
        // If it is close to a short decimal, it is that one.
        const short = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [+a.toFixed(n), +a.toPrecision(n + 1)]).find((x) => abs(x - a) < 1e-7 * (hi - lo));
        for (const x of [short, a, b]) if (x != null && x >= lo && x <= hi) yield at(x);
      }
    }
  }
}

// Runs the program for 30 seconds at some settings of its dials, for the claims about flows. most is the number of
// settings. If claims outside of the flows matter too, each moment has to be computed.
export function rehearse(program, most, outside) {
  const p = new Program(program.src, { files: program.files }),
    { R } = p,
    { clockOf } = R,
    end = Date.now() + LONG,
    went = new Map(); // the last result for each claim
  // The dials stay where they are. Only those without an end go on, because they show the time.
  let held;
  R.clockOf = (...input) => {
    const c = clockOf.apply(R, input);
    if (c.mode !== "open" && !c.film) c.held = held.get(c.id) ?? 0;
    return c;
  };
  R.running = new Set(); // the flows that this frame shows
  const frame = (t) => {
    R.clock = t;
    R.running.clear();
    p.frame();
  };
  const live = () => [...R.running].filter((f) => f.spec.keeps.length);
  const names = () => live().map((f) => f.key).join("\n");
  const start = () => {
    R.forget();
    R.dials.clear();
    frame(0);
  };
  let seconds = 0;
  // One run with these positions of the dials. The result has the first failure of each claim.
  const run = (positions) => {
    held = positions;
    const broke = new Map(),
      used = () => new Map([...R.dials].filter(([, d]) => d.mode !== "open").map(([id, d]) => [id, { x: d.value }]));
    const look = (t) => {
      for (const [id, c] of R.checks) {
        went.set(id, c);
        if (c.ok || !(program.keeps.get(id).flow || c.l == null || !close(c.l, c.r, c.f))) continue;
        // If something should stay the same, a moment when it is clearly different says more than the first small change.
        const was = broke.get(id)?.c;
        if (!was || (c.drift > was.drift && was.drift < 0.1)) broke.set(id, { c, t: c.at ?? t, used: used() });
      }
      R.checks.clear();
    };
    start();
    const before = names();
    frame(7.3);
    // If the flow has the same equation throughout, it can be run without computing the frames in between. This goes in
    // steps of 5 seconds, because the past of a flow with many numbers isn't kept for longer.
    if (!outside && names() === before) {
      start();
      for (seconds = 5; seconds <= 30; seconds += 5) {
        frame(seconds);
        // This frame has a result for its own time as well, but the loop below gets to that.
        for (const [id, c] of R.checks) if (c.at == null && c.to == null) R.checks.delete(id);
        look(seconds);
        for (const f of live())
          for (let i = max(f.first, (seconds - 5) * 60); i <= seconds * 60; i++) {
            f.check(i);
            look(i / 60);
          }
      }
      seconds = 30;
      return broke;
    }
    // If the equation of a flow depends on the time, it is a new equation in every frame, and a claim only compares the
    // moments since the last one. So this compares them with the first moment as well.
    const kept = new Map();
    start();
    for (seconds = 0; seconds < 30 && Date.now() < end; seconds += 1 / 60) {
      frame(seconds);
      look(seconds);
      for (const f of live())
        for (const k of f.spec.keeps) {
          const i = max(floor((R.clock - f.from) * 60 + 1e-6), f.mark, f.first),
            now = f.worth(k, f.state(i), f.from + i / 60);
          if (!now.v) continue;
          const key = f.eye + "|" + k.id,
            was = kept.get(key) || { id: k.id, first: now.v, size: 0, all: [], f: now.f, u: now.u };
          kept.set(key, was);
          was.size = max(was.size, now.size ?? 0, ...now.v.map(abs));
          was.all.push([seconds, now.v[0], max(...now.v.map((x, j) => abs(x - was.first[j])))]);
        }
    }
    for (const { id, first, size, all, f, u } of kept.values()) {
      // The time stands still during each frame, so these numbers aren't very exact.
      const far = all.find(([, , drift]) => drift > 0.05 * size);
      if (far && !broke.has(id)) broke.set(id, { c: { ok: false, l: far[1], r: first[0], f, u, conserved: true }, t: far[0], used: used() });
    }
    return broke;
  };
  const chance = random(31),
    dials = [...program.dials.keys()],
    broke = new Map();
  let count = 0;
  do {
    const setting = new Map(dials.map((id) => [id, count < 3 ? [0, 0.5, 1][count] : chance()]));
    count++;
    for (const [id, b] of run(setting)) {
      if (broke.has(id)) continue;
      // Only the dials that make a difference are worth mentioning.
      for (const d of dials) {
        if (!b.used.has(d) || Date.now() > end) continue;
        const other = run(new Map(setting).set(d, setting.get(d) > 0.5 ? 0 : 1)).get(id);
        if (other && other.t === b.t && Object.is(other.c.l, b.c.l)) b.used.delete(d);
      }
      broke.set(id, b);
    }
  } while (p.film == null && dials.length && Date.now() < end && count < most && [...program.keeps.keys()].some((id) => !broke.has(id)));
  return { broke, went, t: count > 1 ? 30 : seconds, count };
}
