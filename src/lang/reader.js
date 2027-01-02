// Evaluates a program with exact arithmetic. A dial, a loop variable or an input of a function becomes a letter, so
// one result covers all of its values. The rules for names, inputs and lists are those of check.js. Anything that
// can't be worked out this way throws Stuck.
import { Field, Frac, Stuck, poly } from "./algebra.js";
import { STD } from "./std.js";
import { tableOf } from "./table.js";
import { UNITS } from "./types.js";

export const stuck = (why) => {
  throw new Stuck(why);
};
const ZERO = Frac.of(0n),
  ONE = Frac.of(1n),
  TWO = Frac.of(2n),
  SLACK = Frac.of("0.000001"); // R.steps in run.js allows a loop to miss its end by this fraction of a step
const N = (x) => ({ k: "num", x });
const V = (xs) => ({ k: "vec", xs });
const L = (items) => ({ k: "list", items });
const B = (v) => ({ k: "bool", v });
const T = (v) => ({ k: "text", v });
const OTHER = { k: "other" }; // a value that isn't modeled here
export const isNum = (v) => v?.k === "num";
const num = (v) => (isNum(v) ? v.x : stuck("a number"));
const point = (v) => (v?.k === "vec" ? v.xs : stuck("a point"));
const listed = (v) => (v?.k === "list" ? v.items : stuck("a list"));
const keyOf = (x) => poly.key(x.p) + "/" + poly.key(x.q);
const big = (n) => Frac.of(BigInt(n));
const total = (xs) => xs.reduce((a, b) => a.add(b), ZERO);
const square = (x) => x.mul(x);

export class Env {
  constructor(up, defs = []) {
    this.up = up;
    this.vals = new Map();
    this.defs = new Map();
    const names = (p, d) => {
      if (p.k === "pname") this.defs.set(p.name, [d]);
      for (const x of p.list || []) names(x, d);
      if (p.rest) this.defs.set(p.rest, [d]);
    };
    for (const d of defs) {
      if (d.pattern) names(d.pattern, d);
      else this.defs.has(d.name) ? this.defs.get(d.name).push(d) : this.defs.set(d.name, [d]);
    }
  }
}
const names = (p) => (p.k === "pname" ? p.name : [...(p.list || []).map(names), ...(p.rest ? [p.rest] : [])].join(" and "));

// 1^p + 2^p + … + n^p as a formula, computed from the smaller powers.
function upTo(p, n) {
  const S = [n];
  for (let d = 1; d <= p; d++) {
    let s = n.add(ONE).pow(d + 1).sub(ONE),
      c = 1n;
    for (let j = 0; j < d; j++) (s = s.sub(S[j].mul(Frac.of(c)))), (c = (c * BigInt(d + 1 - j)) / BigInt(j + 1));
    S.push(s.div(big(d + 1)));
  }
  return S[p];
}
// sum(1..n) is short for sum(k for k in 1..n).
export function loopOf(a) {
  if (a?.k === "range") return { clauses: [{ pattern: { k: "pname", name: "k" }, over: a }], body: { k: "name", name: "k" } };
  return a?.k === "for" && a.clauses.length === 1 && !a.test && !a.clauses[0].nth && a.clauses[0].over.k === "range" && a.clauses[0].pattern.k === "pname" ? a : null;
}
// A position between 0 and 1 as a fraction. 0.3333333333333333 is taken as 1/3.
function simple(k) {
  for (let q = 1; q <= 1000; q++) {
    const p = Math.round(k * q);
    if (Math.abs(p / q - k) < 1e-15) return big(p).div(big(q));
  }
  return Frac.of(String(k));
}

export class Reader {
  // fixed: whole numbers that have one value in this case. pins: the position of each dial, for reading the program
  // at a single setting. Then there are no letters for the dials.
  constructor(program, { fixed = new Map(), grain, pins = null } = {}) {
    this.program = program;
    this.wholes = new Map(); // letters that stand for whole numbers, with their ranges
    this.fixed = fixed;
    this.pins = pins;
    this.F = new Field(grain);
    this.root = new Env(null, program.ast.defs);
    this.steps = 0;
    this.sloping = 0; // more than 0 while a function is read in order to take its slope
    this.errors = new WeakMap(); // with pins: about how far off each value is when the program computes it
    this.parts = []; // with pins: the values that the current expression is made of
  }
  free(key, text, range, more) {
    if (more?.whole) {
      this.wholes.set(key, { text, range, item: more.item, bound: more.bound });
      if (this.fixed.has(key)) return big(this.fixed.get(key));
    }
    const s = this.F.symbol(key, { kind: "var", text, ...more });
    this.F.box.set(this.F.byKey.get(key), range);
    return s;
  }
  ev(n, env) {
    if (++this.steps > 60000) stuck("too long");
    const f = this["x_" + n.k] || stuck(n.k);
    if (!this.pins) return f.call(this, n, env);
    const from = this.parts.length,
      v = f.call(this, n, env),
      parts = this.parts.splice(from);
    if (isNum(v) || v.k === "vec") {
      if (!this.errors.has(v)) this.errors.set(v, this.errorOf(n, v, parts));
      this.parts.push(v);
    }
    return v;
  }
  // How large a value is, and how far off it is. A computer rounds each result to about 16 digits, and some operations
  // make the errors of their inputs larger. For example, dividing by the small difference of two large numbers does.
  sizeOf(v) {
    return Math.max(...(isNum(v) ? [v.x] : v.xs).map((x) => Math.max(...this.F.bounds(x).map(Math.abs))));
  }
  errorOf(n, v, parts) {
    const EPS = 2.3e-16,
      size = this.sizeOf(v),
      error = (p) => this.errors.get(p) || 0,
      [p, q] = parts,
      all = parts.reduce((t, p) => t + error(p), 0),
      name = n.k === "call" ? n.fn.name : n.k === "dot" ? n.name : null;
    const a = p ? this.sizeOf(p) : 0,
      b = q ? this.sizeOf(q) : 0;
    if (n.k === "bin" && q) {
      if (n.op === "/") return (error(p) + size * error(q)) / b + EPS * size;
      if (n.op === "mod") return error(p) + (error(q) && (a / Math.min(...(isNum(q) ? [q.x] : q.xs).map((x) => Math.min(...this.F.bounds(x).map(Math.abs))))) * error(q)) + EPS * a;
      if (["*", "·", "×"].includes(n.op)) return a * error(q) + b * error(p) + EPS * a * b;
    }
    if (n.k === "pow" && p) return size * ((Math.abs(n.b ? b : n.n) * error(p)) / a + (q ? Math.abs(Math.log(a)) * error(q) : 0) + 4 * EPS);
    if (n.k === "sqrt" && p) return Math.min(Math.sqrt(error(p)), error(p) / (2 * size)) + EPS * size;
    if (name === "exp") return size * (all + EPS);
    if (name === "ln" || name === "angle" || name === "unit") return all / a + EPS * Math.max(1, size);
    if (name === "tan") return (1 + size * size) * all + EPS * size;
    if (name === "asin" || name === "acos") return Math.min(Math.sqrt(2 * all), all / Math.sqrt(Math.max(0, 1 - a * a))) + EPS * Math.max(1, size);
    if (["sin", "cos", "tanh"].includes(name)) return all + EPS;
    return all + EPS * size * (parts.length + 1);
  }
  num(n, env) {
    return num(this.ev(n, env));
  }
  // The result of something that may not be decidable, or null.
  maybe(f) {
    try {
      return f();
    } catch (e) {
      if (e instanceof Stuck) return null;
      throw e;
    }
  }
  over(a, b) {
    this.F.need("≠", b);
    return a.div(b);
  }

  // ---------------------------------------------------------------- numbers and names
  x_num(n) {
    return N(Frac.of(n.raw ? n.raw.replaceAll("_", "") : n.n));
  }
  unit(name) {
    if (name === "°" || name === "deg") return N(this.F.pi.div(big(180)));
    const { f, exact } = UNITS[name];
    return N(exact ? big(exact[0]).div(big(exact[1])) : Frac.of(f));
  }
  x_name(n, env) {
    for (let e = env; e; e = e.up) {
      if (e.vals.has(n.name)) return e.vals.get(n.name);
      const d = e.defs.get(n.name);
      if (!d) continue;
      if (d[0].params) return { k: "fn", clauses: d.map((c) => ({ params: c.params, body: c.a })), env: e };
      const was = this.naming;
      this.naming = n.name;
      const v = this.ev(d[0].a, e);
      this.naming = was;
      if (!d[0].pattern) e.vals.set(n.name, v);
      else if (!this.take(d[0].pattern, v, e)) stuck("pattern");
      return e.vals.get(n.name);
    }
    switch (n.name) {
      case "yes": case "no": return B(n.name === "yes");
      case "pi": case "π": return N(this.F.pi);
      case "tau": case "τ": return N(this.F.pi.mul(TWO));
      case "phi": case "φ": return N(this.F.sqrt(big(5)).add(ONE).div(TWO));
      case "e": return N(this.F.exp(ONE));
    }
    if (STD[n.name] && n.name !== "min") return { k: "std", name: n.name };
    return UNITS[n.name] ? this.unit(n.name) : stuck(n.name);
  }

  // ---------------------------------------------------------------- dials
  // All dials that are made by one piece of the program have the same position, but their ends can differ, for
  // example in a function. So a letter belongs to a range with certain ends.
  x_range(n, env) {
    const { F } = this,
      text = this.naming || "it",
      ends = n.stops.map((s) => this.ev(s, env)),
      by = n.by ? this.num(n.by, env) : null,
      id = n.id,
      at = this.pins?.get(id);
    if (this.pins && at == null) stuck("a dial that wasn’t reached");
    const all = ends.flatMap((v) => (v.k === "vec" ? v.xs : [num(v)])),
      key = `dial${id}|${[...all, ...(by ? [by] : [])].map(keyOf).join("|")}`;
    if (n.open) {
      // It counts by one unit per second, or per whatever “in” says.
      const from = num(ends[0]),
        rate = this.over(Frac.of(this.program.dials.get(id)?.f ?? 1), n.time ? this.num(n.time, env) : ONE);
      if (this.pins) {
        const gone = rate.mul(simple(at));
        return N(from.add(by ? by.mul(this.floor(this.over(gone, by))) : gone));
      }
      const [lo] = F.bounds(from),
        known = !by && this.program.dials.has(id);
      return N(this.free(key, text, [lo, Infinity], { id, positive: lo >= 0, whole: !!by && this.integral(from) && !!by.whole(), clock: known ? rate : null, open: true, ends: [from, null] }));
    }
    if (this.pins) return isNum(ends[0]) ? N(this.stop(all, by, at)) : V(point(ends[0]).map((_, i) => this.stop(ends.map((v) => v.xs[i]), null, at)));
    const between = (xs) => xs.map((x) => F.bounds(x)).reduce(([a, b], [c, d]) => [Math.min(a, c), Math.max(b, d)]),
      still = all.every((x) => this.constant(x)),
      [a, b] = ends;
    // How far along it is, from 0 to 1. A point that moves needs only one letter in this way, and a range whose end
    // moves too can't pass its end.
    const part = (key) => this.free(key, text, [0, 1], { id, positive: true, part: true, ends: [ZERO, ONE] });
    const along = (x, y, k) => x.add(y.sub(x).mul(k));
    if (ends.every((v) => v.k === "vec")) {
      if (ends.length === 2) return ((k) => V(a.xs.map((x, i) => along(x, b.xs[i], k))))(part(key));
      return V(a.xs.map((_, i) => this.free(key + "xyz"[i], text, between(ends.map((v) => v.xs[i])), { id })));
    }
    if (!ends.every(isNum)) stuck("range");
    const [lo, hi] = between(all),
      more = { id, positive: lo >= 0 };
    const wholes = () => N(this.free(key, text, [Math.ceil(lo), Math.floor(hi)], { ...more, whole: true, bound: !still }));
    if (by && this.ones(a.x, by)) return wholes();
    // In other steps, the letter is the number of steps.
    const last = by && still && ends.length === 2 && this.stepsTo(all, by);
    if (last) {
      const step = this.toward(all, by),
        end = a.x.add(step.mul(big(last)));
      // If the last step is past the end by a rounding error, the dial stops at the end. Then the steps aren't equal.
      if (this.maybe(() => this.decide("<=", N(F.size(end.sub(a.x))), N(F.size(b.x.sub(a.x)))))) return N(a.x.add(step.mul(this.free(key + "#", text, [0, last], { id, positive: true, whole: true, item: true }))));
    }
    if (by && this.integral(a.x) && by.whole()) return wholes();
    if (ends.length !== 2) return N(this.free(key, text, [lo, hi], more));
    if (!still) return N(along(a.x, b.x, part(key)));
    return N(this.free(key, text, [lo, hi], { ...more, ends: this.decide("<=", a, b) ? [a.x, b.x] : [b.x, a.x] }));
  }
  // Whether these steps go through whole numbers one by one.
  ones(from, by) {
    return this.integral(from) && Math.abs(by.whole()) === 1;
  }
  // The number of whole steps between two ends, or null if it can't be determined.
  stepsTo([a, b], by) {
    const n = this.maybe(() => this.floor(this.F.size(b.sub(a)).div(this.F.size(by)).add(SLACK)));
    return n?.whole() ?? null;
  }
  // A step in the direction from a to b.
  toward([a, b], by) {
    const step = this.F.size(by);
    return this.decide("<=", N(a), N(b)) ? step : step.neg();
  }
  // The value of a dial at one position, as R.dial in run.js computes it.
  stop(xs, by, at) {
    const k = simple(at),
      n = xs.length - 1;
    if (!by) {
      const i = Math.min(n - 1, Math.floor(at * n));
      return xs[i].add(xs[i + 1].sub(xs[i]).mul(k.mul(big(n)).sub(big(i))));
    }
    const last = n === 1 ? this.stepsTo(xs, by) : null;
    if (last == null) stuck("a dial with steps");
    const x = xs[0].add(this.toward(xs, by).mul(big(Math.round(at * last))));
    return this.decide(">", N(this.F.size(x.sub(xs[0]))), N(this.F.size(xs[1].sub(xs[0])))) ? xs[1] : x;
  }

  // ---------------------------------------------------------------- the place of a claim
  // The names that are visible at a claim, given the nodes around it. A loop variable stands for all its values, and
  // an input of a function for all possible inputs. The result is null if the claim is never reached.
  seen(path, loops, node) {
    let env = this.root;
    for (const [i, x] of [...path, ...loops].entries()) {
      if (x.k === "block") env = new Env(env, x.defs);
      else if (x.k === "for") env = this.turn(x, env);
      else if (x.k === "if") {
        const side = path[i + 1] || node;
        const test = side === x.test ? null : this.maybe(() => this.sure(x.test, env));
        if (test === (side === x.no)) return null;
      } else if (x.params) {
        env = new Env(env);
        for (const p of x.params) this.give(p, env);
      } else if (x.k === "film" || x.k === "flow") stuck(x.k);
      if (!env) return null;
    }
    return env;
  }
  // An input of a function. The compiler has recorded what it was called with. If it was never called, the input is
  // taken to be a number.
  give(p, env) {
    for (const x of p.list || []) this.give(x, env);
    if (p.rest) env.vals.set(p.rest, OTHER);
    if (p.k !== "pname") return;
    const kinds = [...(this.program.compiler?.given.get(p.id)?.values() ?? [])];
    const any = (t, key) => {
      const letter = (key) => this.free(key, p.name, [-Infinity, Infinity], { given: true });
      if (t.k === "num") return N(letter(key));
      if (t.k === "vec") return V(Array.from({ length: t.n }, (_, i) => letter(key + "." + i)));
      if (t.k === "rec") return { k: "rec", f: Object.fromEntries(Object.entries(t.f).map(([name, t]) => [name, any(t, key + "." + name)])) };
      return OTHER;
    };
    const shape = (t) => t.k + (t.n ?? "") + (t.f ? Object.keys(t.f).map((k) => k + shape(t.f[k])) : "");
    const same = kinds.every((t) => shape(t) === shape(kinds[0]));
    env.vals.set(p.name, same ? any(kinds[0] ?? { k: "num" }, `given${p.id}`) : OTHER);
  }
  // One value of a loop, as a letter. The result is null if the loop is empty.
  turn(n, env) {
    for (const { over, pattern, nth } of n.clauses) {
      const to = new Env(env);
      if (over.k === "range") {
        if (over.open || over.stops.length !== 2 || pattern.k !== "pname") stuck("loop");
        const [a, b] = over.stops.map((s) => this.num(s, env)),
          by = over.by ? this.num(over.by, env) : ONE,
          up = this.decide(">", N(by), N(ZERO)),
          key = "turn" + over.id,
          last = this.maybe(() => this.floor(this.over(b.sub(a), by).add(SLACK)))?.whole() ?? NaN;
        if (last < 0) return null;
        // It can miss its end by a rounding error, as in R.steps.
        const miss = this.F.bounds(this.F.size(by).mul(SLACK))[1],
          [lo, hi] = (up ? [a, b] : [b, a]).map((x, i) => this.F.bounds(x)[i]),
          range = up ? [lo, hi + miss] : [lo - miss, hi];
        let x;
        // The letter is the number of steps or, with steps of 1, the value. Those are different letters, because which one
        // it is can change when another letter is replaced with a number.
        if (last <= 3000 && !this.ones(a, by)) x = a.add(by.mul(this.free(key + "#", pattern.name, [0, last], { whole: true, item: true, positive: true })));
        else {
          const whole = this.integral(a) && !!by.whole(),
            [p, q] = whole ? [Math.ceil(range[0]), Math.floor(range[1])] : range;
          if (p > q) return null;
          x = this.free(key, pattern.name, [p, q], { whole, positive: p >= 0, bound: ![a, b].every((x) => this.constant(x)) });
        }
        to.vals.set(pattern.name, N(x));
        if (nth) to.vals.set(nth.name, N(this.over(x.sub(a), by).add(ONE)));
      } else {
        const xs = listed(this.ev(over, env));
        if (!xs.length) return null;
        const key = "item" + over.id;
        this.wholes.set(key, { text: names(pattern), range: [0, xs.length - 1], item: true });
        if (!this.fixed.has(key)) stuck("which item");
        if (!this.take(pattern, xs[this.fixed.get(key)], to)) stuck("pattern");
        if (nth) to.vals.set(nth.name, N(big(this.fixed.get(key) + 1)));
      }
      env = to;
    }
    return n.test && this.maybe(() => this.sure(n.test, env)) === false ? null : env;
  }
  // The same names, with a different value for one of them.
  again(env, name, v) {
    if (!env) return null;
    const mine = name != null && (env.defs.has(name) || env.vals.has(name));
    const e = new Env(this.again(env.up, mine ? null : name, v));
    for (const [k, d] of env.defs) if (!mine || k !== name) e.defs.set(k, d);
    // The names of loops and functions have fixed values. The others are evaluated again.
    if (!env.defs.size) for (const [k, x] of env.vals) e.vals.set(k, x);
    if (mine) e.vals.set(name, v);
    return e;
  }

  // ---------------------------------------------------------------- what is known about a number
  constant(x) {
    return [...this.F.inner(x)].every((i) => !["var", "letter"].includes(this.F.symbols[i].kind));
  }
  // Whether this is a whole number for all values of the letters.
  integral(x) {
    x = this.F.tidy(x);
    return poly.number(x.q) === 1n && [...x.p.keys()].every((k) => !k || k.split(" ").every((s) => this.F.symbols[+s.split(":")[0]].whole));
  }
  // The pairs of numbers that are equal if two values are equal, or null if the values have different lengths.
  pairs(a, b) {
    if (a.k !== b.k) stuck("compare");
    if (isNum(a)) return [[a.x, b.x]];
    const join = (xs) => (xs.every(Boolean) ? xs.flat() : null);
    if (a.k === "vec") return a.xs.length === b.xs.length ? a.xs.map((x, i) => [x, b.xs[i]]) : stuck("compare");
    if (a.k === "list") return a.items.length === b.items.length ? join(a.items.map((x, i) => this.pairs(x, b.items[i]))) : null;
    if (a.k === "rec") return join(Object.keys(a.f).map((k) => (b.f[k] ? this.pairs(a.f[k], b.f[k]) : stuck("compare"))));
    return stuck("compare");
  }
  // Decides a comparison: true, false, or stuck if it can't be decided.
  decide(op, a, b) {
    if (!isNum(a) || !isNum(b)) {
      if (op !== "==" && op !== "!=") stuck("compare");
      if (a.k === b.k && (a.k === "bool" || a.k === "text")) return (a.v === b.v) === (op === "==");
      const equal = this.pairs(a, b)?.map(([x, y]) => this.maybe(() => this.decide("==", N(x), N(y)))) ?? [false];
      return equal.includes(false) ? op === "!=" : equal.includes(null) ? stuck("undecided") : op === "==";
    }
    const d = this.F.tidy(a.x.sub(b.x));
    if (!d.p.size) return op === "==" || op === "<=" || op === ">=";
    const [least, most] = this.F.sides(d);
    if (most < 0) return op === "<" || op === "<=" || op === "!=";
    if (least > 0) return op === ">" || op === ">=" || op === "!=";
    if ((op === "<=" || op === ">") && most <= 0) return op === "<=";
    if ((op === ">=" || op === "<") && least >= 0) return op === ">=";
    return stuck("undecided");
  }
  // The larger or the smaller of two numbers. At the point where they are equal, the slope of the result is unknown.
  pick(op, a, b) {
    const first = this.maybe(() => this.decide(op, a, b)) ?? !this.decide(op === ">=" ? "<=" : ">=", a, b);
    if (this.sloping) this.F.need("≠", a.x.sub(b.x));
    return first ? a : b;
  }
  size(x) {
    if (this.sloping) this.F.need("≠", x);
    return this.F.size(x);
  }
  // Rounds down. If the result can't be determined, it becomes a new letter for a whole number.
  floor(x) {
    x = this.F.tidy(x);
    const r = x.rational();
    if (r) return Frac.of((r[0] - (((r[0] % r[1]) + r[1]) % r[1])) / r[1]);
    if (this.integral(x)) return x;
    const [lo, hi] = this.F.bounds(x).map(Math.floor);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) stuck("floor");
    return lo === hi ? big(lo) : this.free("floor" + keyOf(x), this.naming || "it", [lo, hi], { whole: true, positive: lo >= 0, of: x });
  }

  // ---------------------------------------------------------------- arithmetic
  x_tint(n, env) {
    return this.ev(n.a, env);
  }
  map(v, f) {
    return v?.k === "vec" ? V(v.xs.map(f)) : N(f(num(v)));
  }
  x_neg(n, env) {
    return this.map(this.ev(n.a, env), (x) => x.neg());
  }
  x_bin(n, env) {
    const { op } = n;
    if (op === "and" || op === "or") {
      const stop = op === "or";
      return B(this.sure(n.a, env) === stop ? stop : this.sure(n.b, env));
    }
    const a = this.ev(n.a, env),
      b = n.tight && n.b.k === "name" && UNITS[n.b.name] ? this.unit(n.b.name) : this.ev(n.b, env);
    if (op === "++") return L([...listed(a), ...listed(b)]);
    if (op === "+" || op === "-") {
      const f = (x, y) => (op === "+" ? x.add(y) : x.sub(y));
      if (isNum(a) && isNum(b)) return N(f(a.x, b.x));
      const [p, q] = [point(a), point(b)];
      return p.length === q.length ? V(p.map((x, i) => f(x, q[i]))) : stuck(op);
    }
    if (op === "*" || (isNum(a) && isNum(b) && (op === "·" || op === "×"))) return isNum(b) ? this.map(a, (x) => x.mul(b.x)) : this.map(b, (x) => x.mul(num(a)));
    if (op === "/") return this.map(a, (x) => this.over(x, num(b)));
    const rest = (x, y) => x.sub(y.mul(this.floor(this.over(x, y))));
    if (op === "mod" && isNum(b)) return this.map(a, (x) => rest(x, b.x));
    const [p, q] = [point(a), point(b)];
    if (p.length !== q.length) stuck(op);
    if (op === "mod") return V(p.map((x, i) => rest(x, q[i])));
    if (op === "·") return N(total(p.map((x, i) => x.mul(q[i]))));
    if (op !== "×") stuck(op);
    const c = (i, j) => p[i].mul(q[j]).sub(p[j].mul(q[i]));
    return p.length === 2 ? N(c(0, 1)) : V([c(1, 2), c(2, 0), c(0, 1)]);
  }
  x_pow(n, env) {
    const x = this.num(n.a, env),
      e = n.b ? this.F.tidy(this.num(n.b, env)) : big(n.n),
      p = e.whole();
    if (p != null) {
      if (p < 0) this.F.need("≠", x);
      return N(x.pow(p));
    }
    const r = e.rational();
    return N(r ? this.radical(x, r) : this.growth(x.whole(), e));
  }
  // x^(p/q), which has no value for a negative x.
  radical(x, [p, q]) {
    if (p < 0n) return this.over(ONE, this.radical(x, [-p, q]));
    this.F.need("≥", x);
    if (q === 2n) return this.F.sqrt(x).pow(Number(p));
    // For example 8^(2/3), where 8² = 64 is a cube.
    const r = (x.pow(Number(p)).rational() || stuck("a power")).map((n) => ((m) => (m ** q === n ? m : null))(BigInt(Math.round(Number(n) ** (1 / Number(q))))));
    if (!r.includes(null)) return Frac.of(r[0]).div(Frac.of(r[1]));
    const base = x.whole();
    return Number.isSafeInteger(base) ? this.F.symbol(`${base}^${p}/${q}`, { kind: "power", base, of: Frac.of(p).div(Frac.of(q)), positive: true }) : stuck("a power");
  }
  // 12^(n + 1) becomes 2^2n * 3^n * 12, with a symbol for each prime to the power of each term.
  growth(b, e) {
    if (b == null || b < 1 || poly.number(e.q) !== 1n) stuck("power");
    let out = ONE;
    for (const [k, v] of e.p) {
      if (!k) out = out.mul(big(b).pow(Number(v)));
      else
        for (let p = 2, left = b; left > 1; p++)
          for (; left % p === 0; left /= p) out = out.mul(this.F.symbol(`${p}^${k}`, { kind: "power", base: p, of: new Frac(new Map([[k, 1n]])), positive: true }).pow(Number(v)));
    }
    return out;
  }
  sqrt(x) {
    this.F.need("≥", x);
    if (this.sloping) this.F.need("≠", x);
    return this.F.sqrt(x);
  }
  x_sqrt(n, env) {
    return N(this.sqrt(this.num(n.a, env)));
  }
  // The length of a point, and what is under the root for its slope.
  long(xs) {
    const s = total(xs.map(square));
    if (this.sloping) this.F.need("≠", s);
    return this.F.sqrt(s);
  }
  x_norm(n, env) {
    const v = this.ev(n.a, env);
    return N(v.k === "list" ? big(v.items.length) : v.k === "vec" ? this.long(v.xs) : this.size(num(v)));
  }

  // ---------------------------------------------------------------- points, records and lists
  x_tuple(n, env) {
    // (p, 1) is the point p with one more coordinate.
    return V(n.fields.map((f) => this.ev(f.a, env)).flatMap((v) => (v.k === "vec" && n.fields.length === 2 ? v.xs : [num(v)])));
  }
  x_record(n, env) {
    const all = n.fields.flatMap((f) => {
      const v = this.ev(f.a, env);
      return !f.spread ? [[f.name, v]] : v.k === "rec" ? Object.entries(v.f) : stuck("record");
    });
    return { k: "rec", f: Object.fromEntries(all) };
  }
  // [1..9] and [f(x) for x in xs] are lists of the values, and [a, 1..9] has all of them after a. But in
  // [a, f(x) for x in xs] the loop is a list of its own.
  x_list(n, env) {
    if (n.list.length === 1 && n.list[0].k === "for") return this.ev(n.list[0], env);
    return L(n.list.flatMap((x) => (x.k === "range" || x.k === "spread" ? this.items(x.k === "spread" ? x.a : x, env) : [this.ev(x, env)])));
  }
  // Where a list is needed, a range is the list of its numbers.
  items(n, env) {
    return n.k === "range" ? this.count(n, env).map(N) : listed(this.ev(n, env));
  }
  count(n, env) {
    if (n.open || n.stops.length !== 2) stuck("range");
    const [a, b] = n.stops.map((s) => this.num(s, env)),
      by = n.by ? this.num(n.by, env) : ONE,
      last = this.floor(this.over(b.sub(a), by).add(SLACK)).whole();
    if (last == null || last > 3000) stuck("loop");
    return Array.from({ length: Math.max(0, last + 1) }, (_, i) => a.add(by.mul(big(i))));
  }
  x_index(n, env) {
    const i = this.num(n.b, env).whole();
    return listed(this.ev(n.a, env))[i - 1] || stuck("index");
  }
  // Calls f with the names of each turn of a loop.
  loop(n, env, f, i = 0) {
    if (i === n.clauses.length) {
      if (!n.test || this.sure(n.test, env)) f(env);
      return;
    }
    const { over, pattern, nth } = n.clauses[i];
    let turn = 0;
    for (const x of this.items(over, env)) {
      const e = new Env(env);
      if (!this.take(pattern, x, e)) stuck("pattern");
      if (nth) e.vals.set(nth.name, N(big(++turn)));
      this.loop(n, e, f, i + 1);
    }
  }
  x_for(n, env) {
    const out = [];
    this.loop(n, env, (e) => out.push(this.ev(n.body, e)));
    return L(out);
  }
  // A sum up to n as a formula in n, for sums of powers of k.
  total(n, env, mean) {
    const loop = loopOf(n),
      over = loop?.clauses[0].over;
    if (!loop || over.by || over.open || over.stops.length !== 2) return null;
    const { F } = this,
      lo = this.num(over.stops[0], env).whole(),
      hi = F.tidy(this.num(over.stops[1], env));
    if (lo == null || hi.whole() != null) return null;
    const [least, most] = F.bounds(hi);
    if (!this.integral(hi) || !(least >= lo - 1)) stuck("where the sum ends");
    const key = "term" + F.symbols.length,
      k = F.symbol(key, { kind: "var", whole: true, positive: lo >= 0 }),
      id = F.byKey.get(key);
    F.box.set(id, [lo, Math.max(lo, most)]);
    const e = new Env(env);
    e.vals.set(loop.clauses[0].pattern.name, N(k));
    const body = F.tidy(this.num(loop.body, e));
    // Whether k is somewhere inside another symbol, as in √k or cos(k).
    const hidden = (i) => i !== id && F.inner(new Frac(poly.sym(i))).has(id);
    const powers = new Map();
    for (const [m, v] of body.p) {
      let p = 0;
      const rest = (m ? m.split(" ") : []).filter((x) => {
        const [i, n] = x.split(":").map(Number);
        if (i === id) return (p = n), false;
        return hidden(i) ? stuck("the terms") : true;
      });
      powers.set(p, (powers.get(p) || ZERO).add(new Frac(new Map([[rest.join(" "), v]]))));
    }
    if (F.inner(new Frac(body.q)).has(id) || Math.max(...powers.keys()) > 12) return null;
    const low = big(lo - 1);
    let t = ZERO;
    for (const [p, c] of powers) t = t.add(c.mul(upTo(p, hi).sub(upTo(p, low))));
    t = t.div(new Frac(body.q));
    return mean ? this.over(t, hi.sub(low)) : t;
  }

  // ---------------------------------------------------------------- conditions
  // A condition that can be decided for all values.
  sure(n, env) {
    const v = this.ev(n, env);
    return v.k === "bool" ? v.v : stuck("undecided");
  }
  x_compare(n, env) {
    const vs = n.chain.map((x) => this.ev(x, env));
    return B(n.ops.every((op, i) => this.decide(op, vs[i], vs[i + 1])));
  }
  x_not(n, env) {
    return B(!this.sure(n.a, env));
  }
  x_if(n, env) {
    return this.ev(this.sure(n.test, env) ? n.yes : n.no, env);
  }
  // Several pictures are drawn on top of each other, and their areas are added up.
  x_block(n, env) {
    const e = new Env(env, n.defs),
      vs = n.shown.map((x) => this.ev(x, e));
    if (vs.length === 1) return vs[0];
    return vs.length && vs.every((v) => v.k === "pic") ? { k: "pic", area: total(vs.map((v) => v.area || stuck("area"))) } : stuck("block");
  }

  // ---------------------------------------------------------------- functions
  x_lambda(n, env) {
    return { k: "fn", clauses: [{ params: n.params, body: n.body }], env };
  }
  x_text(n) {
    return n.parts.every((p) => typeof p === "string") ? T(n.parts.join("")) : stuck("text");
  }
  x_section(n, env) {
    return { k: "test", op: n.op, by: this.ev(n.a, env) };
  }
  x_getter(n, env) {
    return { k: "getter", name: n.name, env };
  }
  x_grad(n, env) {
    return { k: "slope", of: this.ev(n.a, env) };
  }
  // Replaces x by a letter, takes the derivative, and puts x back.
  slope(f, x) {
    const { F } = this,
      before = F.needs.length;
    const letters = (isNum(x) ? [x.x] : point(x)).map((v) => {
      const key = "letter" + F.symbols.length,
        l = F.symbol(key, { kind: "letter" }),
        i = F.byKey.get(key);
      F.box.set(i, F.bounds(v));
      return [l, i, v];
    });
    const xs = letters.map(([l]) => l),
      back = (r) => letters.reduce((r, [, j, v]) => F.at(r, j, v), r),
      { jumps } = F;
    this.sloping++;
    try {
      const y = num(this.apply(f, [isNum(x) ? N(xs[0]) : V(xs)]));
      F.jumps = true;
      const r = letters.map(([, i]) => back(F.rate(y, new Map([[i, ONE]]))));
      for (const [kind, f] of F.needs.splice(before)) F.need(kind, back(f));
      return isNum(x) ? N(r[0]) : V(r);
    } finally {
      this.sloping--;
      F.jumps = jumps;
    }
  }
  take(p, v, e) {
    if (p.k === "pname") return e.vals.set(p.name, v), true;
    if (p.k === "pnum") return this.decide("==", v, N(this.num(p.a, e)));
    if (p.k === "ptuple") return point(v).length === p.list.length && p.list.every((x, i) => this.take(x, N(v.xs[i]), e));
    if (p.k !== "plist") stuck("pattern");
    const xs = listed(v),
      n = p.list.length;
    if (p.rest ? xs.length < n : xs.length !== n) return false;
    const after = p.rest ? n - p.before : 0; // the items after the rest
    if (p.rest) e.vals.set(p.rest, L(xs.slice(p.before, xs.length - after)));
    return p.list.every((x, i) => this.take(x, xs[i < n - after ? i : xs.length - n + i], e));
  }
  apply(f, args) {
    if (f.k === "test") return B(this.decide(f.op, args[0], f.by));
    if (f.k === "slope") return this.slope(f.of, args[0]);
    if (f.k === "getter") return this.dot(args[0], f.name, null, f.env);
    if (f.k === "std") return this.std(f.name, args.map((val) => ({ val })), this.root);
    if (f.k !== "fn") stuck("call");
    // An input that was left out has the value that the function gives it, which can depend on those before.
    const { params } = f.clauses[0],
      all = new Env(f.env);
    if (args.length > params.length) stuck("call");
    args = params.map((p, i) => {
      const v = args[i] ?? (p.init ? this.ev(p.init, all) : stuck("call"));
      if (p.name) all.vals.set(p.name, v);
      return v;
    });
    // Remember the results, because fib(30) would take a million steps otherwise. While a slope is taken, more
    // conditions apply.
    const key = !this.sloping && args.every(isNum) && f.clauses[0].body.id + "|" + args.map(({ x }) => keyOf(x)).join(),
      known = (f.env.answers ||= new Map());
    if (key && known.has(key)) return known.get(key);
    for (const c of f.clauses) {
      const e = new Env(f.env);
      if (!c.params.every((p, i) => this.take(p, args[i], e))) continue;
      const v = this.ev(c.body, e);
      if (key) known.set(key, v);
      return v;
    }
    return stuck("no case");
  }
  x_call(n, env) {
    let f = this.ev(n.fn, env);
    // min is a unit, and also a function.
    if (n.fn.k === "name" && n.fn.name === "min" && isNum(f)) f = { k: "std", name: "min" };
    return this.call(f, n.args, env);
  }
  // Assigns inputs to parameters: those with a name first, and the others in order.
  inputs(params, args) {
    const out = {};
    let at = 0;
    for (const a of args) {
      if (!a.name) while (params[at]?.name in out && !params[at].rest) at++;
      const { name, rest } = (a.name ? params.find((p) => p.name === a.name) : params[at]) || stuck("inputs");
      if (rest) (out[name] ??= []).push({ ...a });
      else out[name] = { ...a };
    }
    return out;
  }
  call(f, args, env, self) {
    const given = self ? [{ val: self }, ...args] : args;
    if (f.k === "std") return this.std(f.name, given, env);
    const value = (a) => a.val || this.ev(a.a, env);
    if (f.k !== "fn" || !given.some((a) => a.name)) return this.apply(f, given.map(value));
    // As in callWith in check.js, an input without a name goes by its position in the call.
    const { params } = f.clauses[0],
      vals = [];
    given.forEach((a, i) => {
      if (a.name) i = params.findIndex((p) => p.name === a.name);
      vals[i < 0 ? stuck("inputs") : i] = value(a);
    });
    return this.apply(f, vals);
  }
  x_dot(n, env) {
    return this.dot(this.ev(n.a, env), n.name, n.args, env);
  }
  // p.x is a coordinate and r.name a field. Any other x.f(y) is f(x, y). If f isn't a function of the program, and x is a
  // picture, it is the one in the library.
  dot(v, name, args, env) {
    const part = (v) => {
      const x = v.k === "vec" && name.length === 1 && v.xs["xyz".indexOf(name)];
      return v.k === "rec" ? v.f[name] : x && N(x);
    };
    // A column of a table, too
    const field = part(v) || (v.k === "list" && v.items.length > 0 && v.items.every(part) && L(v.items.map(part)));
    if (field) return args ? this.call(field, args, env) : field;
    const drawn = (v) => v.k === "pic" || (v.k === "list" && v.items.length > 0 && v.items.every(drawn));
    const ours = () => {
      for (let e = env; e; e = e.up) if (e.vals.has(name) || e.defs.has(name)) return e.vals.has(name) ? e.vals.get(name).k === "fn" : !!e.defs.get(name)[0].params || e.defs.get(name)[0].a?.k === "lambda";
    };
    const library = (drawn(v) && STD[name]?.params[0]?.kind === "pic" && !ours()) || name === "min";
    return this.call(library ? { k: "std", name } : this.x_name({ name }, env), args || [], env, v);
  }

  // ---------------------------------------------------------------- the library
  std(name, args, env) {
    const { F } = this,
      parts = name === "where" ? args.filter((a) => a.name) : [], // moves.where(from: 2)
      got = this.inputs(STD[name].params, args.filter((a) => !parts.includes(a)));
    const v = (k) => (got[k] ? (got[k].val ??= this.ev(got[k].a, env)) : null),
      x = (k = "x") => num(v(k)),
      list = (k = "xs") => (got[k].val ? listed(got[k].val) : this.items(got[k].a, env)),
      number = (k) => N(x(k));
    switch (name) {
      case "sum": case "mean": {
        const all = !got.xs.val && this.total(got.xs.a, env, name === "mean");
        if (all) return N(all);
        const xs = list();
        if (name === "mean") F.need("≠", big(xs.length));
        const t = xs.every(isNum) ? N(total(xs.map(num))) : V(point(xs[0]).map((_, i) => total(xs.map((p) => point(p)[i]))));
        return name === "mean" ? this.map(t, (x) => x.div(big(xs.length))) : t;
      }
      case "cos": case "sin": return N(F.trig(x(), name));
      case "tan": return N(this.over(F.trig(x(), "sin"), F.trig(x(), "cos")));
      case "exp": return N(F.exp(x()));
      case "ln": return F.need(">", x()), N(F.ln(x()));
      case "tanh": {
        const e = F.exp(x().mul(TWO));
        return N(e.sub(ONE).div(e.add(ONE)));
      }
      case "asin": case "acos":
        F.need(this.sloping ? ">" : "≥", ONE.sub(square(x())));
        return N(F[name](x()));
      case "angle": {
        const [a, b] = point(v("p")).length === 2 ? v("p").xs : stuck(name);
        if (this.sloping) F.need("≠", square(a).add(square(b)));
        const [right] = F.sides(a),
          [low, high] = F.sides(b);
        return N(F.angle(a, b, !(right > 0 || low > 0 || high < 0)));
      }
      case "polar": {
        const up = got.up && x("up"),
          flat = up ? x("r").mul(F.trig(up, "cos")) : x("r");
        return V([flat.mul(F.trig(x("angle"), "cos")), flat.mul(F.trig(x("angle"), "sin")), ...(up ? [x("r").mul(F.trig(up, "sin"))] : [])]);
      }
      case "turn": {
        const c = F.trig(x("angle"), "cos"),
          s = F.trig(x("angle"), "sin"),
          [p, q, r] = point(v("p"));
        return V([p.mul(c).sub(q.mul(s)), p.mul(s).add(q.mul(c)), ...(r ? [r] : [])]);
      }
      case "floor": case "ceil": case "round": {
        const before = F.symbols.length,
          to = got.to ? x("to") : ONE,
          y = this.over(x(), to);
        // Letters that were only needed to round something don't appear in the answer.
        for (const s of F.symbols.slice(before)) if (s.kind === "var") s.inner = true;
        return N(to.mul(name === "floor" ? this.floor(y) : name === "ceil" ? this.floor(y.neg()).neg() : this.floor(y.add(ONE.div(TWO)))));
      }
      case "max": case "min": {
        const xs = got.b ? [number("a"), number("b"), ...(got.more ?? []).map((a) => N(num(a.val ?? this.ev(a.a, env))))] : list("a").map((x) => N(num(x)));
        return xs.length ? xs.reduce((a, b) => this.pick(name === "max" ? ">=" : "<=", a, b)) : stuck(name);
      }
      case "clamp": return this.pick("<=", number("high"), this.pick(">=", number("low"), number("x")));
      case "smooth": {
        const from = got.from ? x("from") : ZERO,
          t = this.over(x().sub(from), (got.to ? x("to") : ONE).sub(from)),
          k = this.pick("<=", N(ONE), this.pick(">=", N(ZERO), N(t))).x;
        return N(square(k).mul(big(3).sub(k.mul(TWO))));
      }
      case "sign": return N(this.decide(">", number("x"), N(ZERO)) ? ONE : this.decide("<", number("x"), N(ZERO)) ? ONE.neg() : ZERO);
      case "mix": {
        const [a, b] = [v("a"), v("b")],
          f = (p, q) => p.add(q.sub(p).mul(x("k")));
        return isNum(a) ? N(f(a.x, num(b))) : V(point(a).map((p, i) => f(p, point(b)[i])));
      }
      case "unit": {
        const p = point(v("p")),
          s = total(p.map(square));
        F.need("≠", s);
        return V(p.map((x) => x.div(F.sqrt(s))));
      }
      case "all": case "any": {
        const stop = name === "any",
          xs = list("tests").map((t) => (t.k === "bool" ? t.v : stuck(name)));
        return B(xs.includes(stop) ? stop : !stop);
      }
      case "table": {
        const { a } = got.rows,
          { columns, rows } = tableOf(a.raw.includes("\n") ? a.raw : this.program.files(a.parts[0].trim()), () => stuck(name)),
          cell = ({ k, unit }, v) => (k === "num" ? N(unit ? Frac.of(v).mul(this.unit(unit).x) : Frac.of(v)) : k === "bool" ? B(v) : k === "text" ? T(v) : OTHER);
        return L(rows.map((r) => (columns[0].name != null ? { k: "rec", f: Object.fromEntries(columns.map((c, i) => [c.name, cell(c, r[i])])) } : r.length === 1 ? cell(columns[0], r[0]) : L(r.map((v, i) => cell(columns[i], v))))));
      }
      case "first": case "last": return list().at(name === "first" ? 0 : -1) || stuck(name);
      case "reverse": return L([...list()].reverse());
      case "take": case "drop": {
        const i = x("n").whole();
        if (i == null || i < 0) stuck(name);
        return L(name === "take" ? list().slice(0, i) : list().slice(i));
      }
      case "map": return L(list().map((x) => this.apply(v("f"), [x])));
      case "where": {
        const tests = parts.map(({ name, a }) => [name, this.ev(a, env)]),
          passes = (x) => (tests.length ? tests.every(([name, t]) => this.decide(t.op ?? "==", this.dot(x, name, null, env), t.by ?? t)) : this.apply(v("test"), [x]).v);
        return L(list().filter((x) => passes(x) ?? stuck(name)));
      }
      case "count": return N(big(list().length));
      case "sort": {
        // An insertion sort, because it has to stop at the first two items whose order can't be decided.
        const out = [];
        for (const x of list()) {
          const y = got.by ? this.apply(v("by"), [x]) : x;
          let i = out.length;
          while (i > 0 && this.decide(">", out[i - 1][1], y)) i--;
          out.splice(i, 0, [x, y]);
        }
        return L(out.map(([x]) => x));
      }
      // Pictures, as far as their size is concerned.
      case "rect": case "box": case "ramp": {
        if (got.corner) stuck("round corners");
        const [w, h] = [x("w"), x("h")],
          area = this.size(w.mul(h));
        return { k: "pic", width: this.size(w), height: this.size(h), ...(name === "ramp" ? { area: area.div(TWO), rise: [h, w] } : { area }) };
      }
      case "square": if (got.corner) stuck("round corners"); return { k: "pic", area: square(x("s")), width: this.size(x("s")), height: this.size(x("s")) };
      case "circle": case "ring": {
        const d = this.size(x("r")).mul(TWO);
        return { k: "pic", area: F.pi.mul(square(x("r"))), width: d, height: d };
      }
      case "polygon": {
        const ps = list("points").map(point),
          s = total(ps.map((p, i) => ((q) => p[0].mul(q[1]).sub(q[0].mul(p[1])))(ps[(i + 1) % ps.length])));
        return { k: "pic", area: this.size(F.tidy(s).div(TWO)) };
      }
      case "line": case "arrow": {
        const [a, b] = [point(v("a")), point(v("b"))];
        return { k: "pic", area: ZERO, rise: [b[1].sub(a[1]), b[0].sub(a[0])] };
      }
      case "at": case "ink": case "fade": case "thick": case "outline": case "dashed": case "glow": case "label": return v("p").k === "pic" ? v("p") : stuck(name);
      case "spin": case "flip": case "lean": return { k: "pic", area: v("p").area };
      case "scale": {
        const p = v("p"),
          [kx, ky] = [x("k"), got.ky ? x("ky") : x("k")],
          by = (a, k) => a && a.mul(this.size(k));
        return { k: "pic", area: by(p.area, kx.mul(ky)), width: by(p.width, kx), height: by(p.height, ky), rise: p.rise && [p.rise[0].mul(ky), p.rise[1].mul(kx)] };
      }
      case "area": case "width": case "height": return N((v("p").k === "pic" && v("p")[name]) || stuck(name));
      case "slope": return N(this.over(...(v("p").rise || stuck(name))));
    }
    return stuck(name);
  }
}
