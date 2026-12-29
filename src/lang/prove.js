// Claims (keep lines): whether they are true, and how that is known.
//
// “Proved” needs exact arithmetic, or bounds that are rounded outward. There are eight ways, tried in
// this order:
//   algebra     both sides are the same expression, for all values of all dials
//   induction   for a sum up to n: it is true at the start, and adding a term keeps it true
//   remainders  for divisibility: it is enough to check each possible remainder
//   stillness   both sides are equal at one point, and their difference has slope 0 everywhere
//   calculus    in a flow: the rate of change is exactly 0, and the events don't change it either
//   intervals   for an inequality: it holds on every piece of the range, using bounds for whole pieces
//   growth      for an inequality: it is true at one end, and from there the difference only grows
//   cases       a whole number has a limited number of values, so check them one at a time
// If none of those work, the claim is tested at thousands of settings, and the answer says how many.
import { Field, Frac, Stuck, poly } from "./algebra.js";
import { UNITS, digits, unitOf } from "./types.js";
import { Program } from "./program.js";

const stuck = (why) => {
  throw new Stuck(why);
};
const N = (x) => ({ k: "num", x });
const isNum = (v) => v?.k === "num";

// ------------------------------------------------------------------ evaluation with symbols
class Reader {
  constructor(program, fixed = new Map(), grain) {
    this.program = program;
    this.wholes = new Map(); // letters that stand for whole numbers, with their ranges
    this.fixed = fixed; // the ones that have a fixed value in this case
    this.F = new Field(grain);
    this.dials = new Map(); // symbol number -> [low, high]
    this.names = new Map();
    this.root = new Env(null, program.ast.defs);
    this.steps = 0;
  }
  free(key, text, range, more) {
    if (more?.whole && range) {
      this.wholes.set(key, { text, range });
      if (this.fixed.has(key)) return Frac.of(BigInt(this.fixed.get(key)));
    }
    const s = this.F.symbol(key, { kind: "var", text, ...more });
    const i = this.F.byKey.get(key);
    if (range) this.dials.set(i, range);
    return s;
  }
  num(n, env) {
    const v = this.ev(n, env);
    return isNum(v) ? v.x : stuck("not a number");
  }
  ev(n, env) {
    if (++this.steps > 60000) stuck("too long");
    const f = this["x_" + n.k];
    if (!f) stuck(n.k);
    return f.call(this, n, env);
  }
  x_num(n) {
    return N(Frac.of(n.raw ? n.raw.replaceAll("_", "") : n.n));
  }
  unit(name) {
    if (name === "°" || name === "deg") return N(this.F.pi.div(Frac.of(180n)));
    return N(Frac.of(UNITS[name].f));
  }
  x_name(n, env) {
    for (let e = env; e; e = e.up) {
      if (e.vals.has(n.name)) return e.vals.get(n.name);
      const d = e.defs.get(n.name);
      if (!d) continue;
      if (d[0].params) return { k: "fn", clauses: d.map((c) => ({ params: c.params, body: c.a })), env: e };
      if (d[0].pattern) {
        this.take(d[0].pattern, this.ev(d[0].a, e), e);
        return e.vals.get(n.name) || stuck("pattern");
      }
      const was = this.naming;
      this.naming = n.name;
      const v = this.ev(d[0].a, e);
      this.naming = was;
      e.vals.set(n.name, v);
      return v;
    }
    if (n.name === "yes" || n.name === "no") return { k: "bool", v: n.name === "yes" };
    if (n.name === "pi" || n.name === "π") return N(this.F.pi);
    if (n.name === "tau" || n.name === "τ") return N(this.F.pi.mul(Frac.of(2n)));
    if (n.name === "phi" || n.name === "φ") return N(this.F.sqrt(Frac.of(5n)).add(Frac.of(1n)).div(Frac.of(2n)));
    if (UNITS[n.name]) return this.unit(n.name);
    return { k: "std", name: n.name };
  }
  x_range(n, env) {
    if (n.open) stuck("open range");
    const name = this.naming || "it";
    const ends = n.stops.map((s) => this.ev(s, env));
    if (ends.every(isNum)) {
      const e = ends.map((v) => this.value(v.x));
      let lo = Math.min(...e), hi = Math.max(...e);
      const whole = !!n.by && this.num(n.by, env).whole() === 1 && ends[0].x.whole() != null;
      if (whole) (lo = Math.ceil(lo)), (hi = Math.floor(hi));
      const from = [...ends].sort((a, b) => this.value(a.x) - this.value(b.x));
      return N(this.free("dial" + n.id, name, [lo, hi], { positive: lo >= 0, whole, id: n.id, ends: [from[0].x, from.at(-1).x] }));
    }
    // A point that moves: prove the claim for the whole box around its path.
    if (ends.every((v) => v.k === "vec"))
      return {
        k: "vec",
        xs: ends[0].xs.map((_, i) => {
          const e = ends.map((v) => this.value(v.xs[i]));
          return this.free("dial" + n.id + "xyz"[i], name + "." + "xyz"[i], [Math.min(...e), Math.max(...e)], { id: n.id });
        }),
      };
    return stuck("range");
  }
  value(f) {
    const [a, b] = this.F.bounds(f, this.dials);
    return (a + b) / 2;
  }
  // The names that are visible inside all of these nodes. The variable of a loop stands for all its values,
  // and the input of a function for all possible inputs.
  seen(path, loops) {
    let env = this.root;
    for (const x of [...path, ...loops]) {
      if (x.k === "block") env = new Env(env, x.defs);
      else if (x.k === "for") env = this.turn(x, env);
      else if (x.params) {
        env = new Env(env, []);
        for (const p of x.params) {
          if (p.k === "pname") env.vals.set(p.name, N(this.free("given" + x.s + p.name, p.name)));
          else if (p.k !== "pnum") stuck("pattern");
        }
      } else if (x.k === "film" || x.k === "flow") stuck(x.k);
      if (!env) return null;
    }
    return env;
  }
  turn(n, env) {
    for (const c of n.clauses) {
      const to = new Env(env, []),
        { over, pattern } = c;
      if (over.k === "range" && !over.open && pattern.k === "pname") {
        const ends = over.stops.map((s) => this.num(s, env)),
          at = ends.flatMap((x) => this.F.bounds(x, this.dials)),
          by = over.by ? this.num(over.by, env) : Frac.of(1n),
          zero = N(Frac.of(0n));
        let lo = Math.min(...at), hi = Math.max(...at);
        // A range from 1 to 0 is empty.
        if (ends.length === 2 && ends.every((x) => x.rational()) && this.decide(this.decide("<", N(by), zero) ? "<" : ">", N(ends[0]), N(ends[1]))) return null;
        const whole = Math.abs(by.whole()) === 1 && this.integral(ends[0]);
        if (whole) (lo = Math.ceil(lo - 1e-9)), (hi = Math.floor(hi + 1e-9));
        to.vals.set(pattern.name, N(this.free("turn" + over.id, pattern.name, [lo, hi], { whole, positive: lo >= 0 })));
      } else {
        const { items } = this.ev(over, env);
        if (!items) stuck("loop");
        if (!items.length) return null;
        const key = "item" + over.id;
        this.wholes.set(key, { text: names(pattern), range: [0, items.length - 1], item: true });
        if (!this.fixed.has(key)) stuck("which item");
        this.take(pattern, items[this.fixed.get(key)], to);
      }
      env = to;
    }
    if (n.test) {
      let go = true;
      try {
        go = this.sure(n.test, env);
      } catch (e) {
        if (!(e instanceof Stuck)) throw e;
      }
      if (!go) return null;
    }
    return env;
  }
  // The same names, with a different value for one of them.
  again(env, name, v) {
    if (!env) return null;
    const mine = name != null && (env.defs.has(name) || env.vals.has(name));
    const e = new Env(this.again(env.up, mine ? null : name, v), []);
    for (const [k, d] of env.defs) if (!mine || k !== name) e.defs.set(k, d);
    // The names of loops and functions have fixed values. The others are evaluated again.
    if (!env.defs.size) for (const [k, x] of env.vals) e.vals.set(k, x);
    if (mine) e.vals.set(name, v);
    return e;
  }
  // Whether this is a whole number for all values of the letters.
  integral(x) {
    x = this.F.tidy(x);
    return poly.number(x.q) === 1n && [...x.p.keys()].every((k) => !k || k.split(" ").every((s) => this.F.symbols[+s.split(":")[0]].whole));
  }
  parts(v) {
    if (isNum(v)) return [v.x];
    if (v.k === "vec") return v.xs;
    if (v.k === "list") return v.items.flatMap((x) => this.parts(x));
    return stuck("compare");
  }
  // Decides a comparison: true, false, or stuck if it can't be decided.
  decide(op, a, b) {
    if (!isNum(a) || !isNum(b)) {
      if (op !== "==" && op !== "!=") stuck("compare");
      if (a.k === "bool" && b.k === "bool") return (a.v === b.v) === (op === "==");
      const p = this.parts(a), q = this.parts(b);
      return (p.length === q.length && p.every((x, i) => this.decide("==", N(x), N(q[i])))) === (op === "==");
    }
    const d = a.x.sub(b.x);
    if (this.F.isZero(d)) return op === "==" || op === "<=" || op === ">=";
    const [lo, hi] = this.F.bounds(d, this.dials);
    if (hi < 0) return op === "<" || op === "<=" || op === "!=";
    if (lo > 0) return op === ">" || op === ">=" || op === "!=";
    if ((op === "<=" || op === ">") && hi <= 0) return op === "<=";
    if ((op === ">=" || op === "<") && lo >= 0) return op === ">=";
    return stuck("undecided");
  }
  // Rounds down. If the result can't be determined, it becomes a new letter for a whole number.
  floor(x) {
    x = this.F.tidy(x);
    const r = x.rational();
    if (r) return Frac.of((r[0] - (((r[0] % r[1]) + r[1]) % r[1])) / r[1]);
    if (this.integral(x)) return x;
    const [a, b] = this.F.bounds(x, this.dials);
    if (!Number.isFinite(a) || !Number.isFinite(b)) stuck("floor");
    const lo = Math.floor(a);
    return this.free("floor" + poly.key(x.p) + "/" + poly.key(x.q), this.naming || "it", [lo, Math.floor(b + 1e-12 * Math.abs(b))], { whole: true, positive: lo >= 0 });
  }
  x_tint(n, env) {
    return this.ev(n.a, env);
  }
  x_neg(n, env) {
    return this.map(this.ev(n.a, env), (x) => x.neg());
  }
  map(v, f) {
    if (isNum(v)) return N(f(v.x));
    if (v.k === "vec") return { k: "vec", xs: v.xs.map(f) };
    return stuck("arithmetic");
  }
  x_bin(n, env) {
    const { op } = n;
    if (op === "and" || op === "or") {
      const stop = op === "or";
      return { k: "bool", v: this.sure(n.a, env) === stop ? stop : this.sure(n.b, env) };
    }
    const a = this.ev(n.a, env),
      b = n.tight && n.b.k === "name" && UNITS[n.b.name] ? this.unit(n.b.name) : this.ev(n.b, env);
    if (op === "++") return a.k === "list" && b.k === "list" ? { k: "list", items: [...a.items, ...b.items] } : stuck("++");
    if (op === "+" || op === "-") {
      const f = (x, y) => (op === "+" ? x.add(y) : x.sub(y));
      if (isNum(a) && isNum(b)) return N(f(a.x, b.x));
      if (a.k === "vec" && b.k === "vec") return { k: "vec", xs: a.xs.map((x, i) => f(x, b.xs[i])) };
    }
    if (op === "*") {
      if (isNum(b)) return this.map(a, (x) => x.mul(b.x));
      if (isNum(a)) return this.map(b, (x) => x.mul(a.x));
    }
    if (op === "/" && isNum(b)) return this.map(a, (x) => x.div(b.x));
    if (op === "mod" && isNum(a) && isNum(b)) return N(a.x.sub(b.x.mul(this.floor(a.x.div(b.x)))));
    if (op === "·" && a.k === "vec") return N(a.xs.map((x, i) => x.mul(b.xs[i])).reduce((p, q) => p.add(q)));
    if (op === "×" && a.k === "vec") {
      const [p, q] = [a.xs, b.xs];
      const c = (i, j) => p[i].mul(q[j]).sub(p[j].mul(q[i]));
      return p.length === 2 ? N(c(0, 1)) : { k: "vec", xs: [c(1, 2), c(2, 0), c(0, 1)] };
    }
    return stuck(op);
  }
  x_pow(n, env) {
    if (!n.b) return N(this.num(n.a, env).pow(n.n));
    const e = this.F.tidy(this.num(n.b, env));
    const p = e.whole();
    return N(p == null ? this.growth(this.num(n.a, env).whole(), e) : this.num(n.a, env).pow(p));
  }
  // 12^(n + 1) becomes 2^2n * 3^n * 12, with a symbol for each prime to the power of each term.
  growth(b, e) {
    if (b == null || b < 1 || poly.number(e.q) !== 1n) stuck("power");
    let out = Frac.of(1n);
    for (const [k, v] of e.p) {
      if (!k) out = out.mul(Frac.of(BigInt(b)).pow(Number(v)));
      else
        for (let p = 2, left = b; left > 1; p++)
          for (; left % p === 0; left /= p) out = out.mul(this.F.symbol(`${p}^${k}`, { kind: "power", base: p, of: new Frac(new Map([[k, 1n]])), positive: true }).pow(Number(v)));
    }
    return out;
  }
  x_sqrt(n, env) {
    return N(this.F.sqrt(this.num(n.a, env)));
  }
  x_norm(n, env) {
    const v = this.ev(n.a, env);
    if (v.k === "list") return N(Frac.of(BigInt(v.items.length)));
    if (v.k === "vec") return N(this.F.sqrt(v.xs.map((x) => x.mul(x)).reduce((a, b) => a.add(b))));
    return N(this.size(v.x));
  }
  // |x|, if the sign of x can be determined.
  size(x) {
    const [a, b] = this.F.bounds(x, this.dials);
    if (a >= 0) return x;
    if (b <= 0) return x.neg();
    return this.F.sqrt(x.mul(x));
  }
  x_tuple(n, env) {
    return { k: "vec", xs: n.fields.map((f) => this.num(f.a, env)) };
  }
  x_record(n, env) {
    return { k: "rec", f: Object.fromEntries(n.fields.map((f) => [f.name, this.ev(f.a, env)])) };
  }
  x_list(n, env) {
    return {
      k: "list",
      items: n.list.flatMap((x) => {
        if (x.k === "range") return this.count(x, env).map(N);
        if (x.k === "spread") return this.ev(x.a, env).items;
        return [this.ev(x, env)];
      }),
    };
  }
  count(n, env) {
    const lo = this.num(n.stops[0], env).whole(),
      hi = this.num(n.stops.at(-1), env).whole(),
      by = n.by ? this.num(n.by, env).whole() : 1;
    if (lo == null || hi == null || by == null || (hi - lo) / by > 3000) stuck("loop");
    const out = [];
    for (let i = lo; i <= hi; i += by) out.push(Frac.of(BigInt(i)));
    return out;
  }
  // A sum up to n as a formula in n, for sums of powers of k.
  total(n, env, mean) {
    const loop = loopOf(n);
    const over = loop?.clauses[0].over;
    if (!loop || over.by || over.open || over.stops.length !== 2) return null;
    const lo = this.num(over.stops[0], env).whole(),
      hi = this.F.tidy(this.num(over.stops[1], env));
    if (lo == null || hi.whole() != null) return null;
    if (!this.integral(hi) || this.F.bounds(hi, this.dials)[0] < lo - 1) stuck("where the sum ends");
    const key = "term" + this.F.symbols.length;
    const k = this.F.symbol(key, { kind: "var" }),
      id = this.F.byKey.get(key);
    const e = new Env(env, []);
    e.vals.set(loop.clauses[0].pattern.name, N(k));
    const body = this.F.tidy(this.num(loop.body, e));
    const uses = (s) => [this.F.symbols[s].of, this.F.symbols[s].and].some((f) => f && JSON.stringify([...f.p.keys(), ...f.q.keys()]).match(new RegExp(`[" ]${id}:`)));
    const powers = new Map();
    for (const [m, v] of body.p) {
      let p = 0;
      const rest = (m ? m.split(" ") : []).filter((x) => {
        const [i, n] = x.split(":").map(Number);
        if (i === id) return (p = n), false;
        if (uses(i)) stuck("the terms");
        return true;
      });
      powers.set(p, (powers.get(p) || Frac.of(0n)).add(new Frac(new Map([[rest.join(" "), v]]))));
    }
    if ([...body.q.keys()].some((m) => m.split(" ").some((x) => +x.split(":")[0] === id)) || Math.max(...powers.keys()) > 12) return null;
    const one = Frac.of(1n),
      low = Frac.of(BigInt(lo) - 1n);
    let t = Frac.of(0n);
    for (const [p, c] of powers) t = t.add(c.mul(upTo(p, hi).sub(upTo(p, low))));
    t = t.div(new Frac(body.q));
    return mean ? t.div(hi.sub(low)) : t.mul(one);
  }
  x_for(n, env) {
    if (n.clauses.length !== 1) stuck("nested loops");
    const c = n.clauses[0];
    const xs = c.over.k === "range" ? this.count(c.over, env).map(N) : this.ev(c.over, env).items;
    if (!xs) stuck("loop");
    const out = [];
    for (const x of xs) {
      const e = new Env(env, []);
      this.take(c.pattern, x, e);
      if (n.test && !this.sure(n.test, e)) continue;
      out.push(this.ev(n.body, e));
    }
    return { k: "list", items: out };
  }
  // A condition that can be decided for all values.
  sure(n, env) {
    const v = this.ev(n, env);
    return v.k === "bool" ? v.v : stuck("undecided");
  }
  x_compare(n, env) {
    return { k: "bool", v: n.ops.every((op, i) => this.decide(op, this.ev(n.chain[i], env), this.ev(n.chain[i + 1], env))) };
  }
  x_not(n, env) {
    return { k: "bool", v: !this.sure(n.a, env) };
  }
  x_if(n, env) {
    return this.sure(n.test, env) ? this.ev(n.yes, env) : this.ev(n.no, env);
  }
  x_block(n, env) {
    const e = new Env(env, n.defs);
    return this.ev(n.shown.at(-1), e);
  }
  x_lambda(n, env) {
    return { k: "fn", clauses: [{ params: n.params, body: n.body }], env };
  }
  x_grad(n, env) {
    return { k: "slope", of: this.ev(n.a, env) };
  }
  // Replaces x by a letter, differentiates, and puts x back.
  slope(f, x) {
    const { F } = this;
    const letters = this.parts(x).map((v) => {
      const key = "letter" + F.symbols.length;
      return [F.symbol(key, { kind: "letter" }), F.byKey.get(key), v];
    });
    const xs = letters.map(([l]) => l);
    const y = this.apply(f, [isNum(x) ? N(xs[0]) : { k: "vec", xs }]);
    if (!isNum(y)) stuck("slope");
    const r = letters.map(([, i]) => letters.reduce((r, [, j, v]) => F.at(r, j, v), F.rate(y.x, new Map([[i, Frac.of(1n)]]))));
    return isNum(x) ? N(r[0]) : { k: "vec", xs: r };
  }
  x_section(n, env) {
    return { k: "test", op: n.op, by: this.ev(n.a, env) };
  }
  x_index(n, env) {
    const i = this.num(n.b, env).whole();
    return this.ev(n.a, env).items?.[i - 1] || stuck("index");
  }
  take(p, v, e) {
    if (p.k === "pname") return e.vals.set(p.name, v), true;
    if (p.k === "pnum") {
      const d = v.x.sub(this.num(p.a, e));
      if (this.F.isZero(d)) return true;
      const [a, b] = this.F.bounds(d, this.dials);
      return a > 0 || b < 0 ? false : stuck("which case");
    }
    if (p.k === "ptuple") return p.list.every((x, i) => this.take(x, N(v.xs[i]), e));
    if (p.k === "plist") {
      if (p.rest ? v.items.length < p.list.length : v.items.length !== p.list.length) return false;
      if (!p.list.every((x, i) => this.take(x, v.items[i], e))) return false;
      if (p.rest) e.vals.set(p.rest, { k: "list", items: v.items.slice(p.list.length) });
      return true;
    }
    return stuck("pattern");
  }
  apply(f, args) {
    if (f.k === "test") return { k: "bool", v: this.decide(f.op, args[0], f.by) };
    if (f.k === "slope") return this.slope(f.of, args[0]);
    if (f.k !== "fn") stuck("call");
    // Remember the results, because fib(30) would take a million steps otherwise.
    const key = args.every(isNum) && f.clauses[0].body.id + "|" + args.map(({ x }) => poly.key(x.p) + "/" + poly.key(x.q)).join();
    const known = (f.env.answers ||= new Map());
    if (key && known.has(key)) return known.get(key);
    for (const c of f.clauses) {
      const e = new Env(f.env, []);
      if (!c.params.every((p, i) => this.take(p, args[i], e))) continue;
      const v = this.ev(c.body, e);
      if (key) known.set(key, v);
      return v;
    }
    return stuck("no case");
  }
  x_call(n, env) {
    const f = this.ev(n.fn, env);
    if (f.k === "std") return this.std(f.name, n.args, env);
    if (n.args.some((a) => a.name)) stuck("named inputs");
    return this.apply(f, n.args.map((a) => this.ev(a.a, env)));
  }
  x_dot(n, env) {
    const v = this.ev(n.a, env);
    if (v.k === "rec" && v.f[n.name]) return v.f[n.name];
    if (v.k === "vec" && "xyz".includes(n.name)) return N(v.xs["xyz".indexOf(n.name)]);
    const f = this.x_name({ name: n.name }, env);
    if (f.k === "std") return this.std(f.name, n.args || [], env, v);
    return this.apply(f, [v, ...(n.args || []).map((a) => this.ev(a.a, env))]);
  }
  std(name, args, env, self) {
    const F = this.F;
    const vals = () => [...(self ? [self] : []), ...args.map((a) => this.ev(a.a, env))];
    const one = Frac.of(1n), two = Frac.of(2n);
    switch (name) {
      case "sum": case "mean": {
        const total = !self && this.total(args[0]?.a, env, name === "mean");
        if (total) return N(total);
        const xs = vals()[0].items || stuck("sum");
        const t = xs.reduce((a, b) => (isNum(b) ? N(a.x.add(b.x)) : { k: "vec", xs: b.xs.map((x, i) => (a.xs ? a.xs[i].add(x) : x)) }), N(Frac.of(0n)));
        return name === "mean" ? this.map(t, (x) => x.div(Frac.of(BigInt(xs.length)))) : t;
      }
      case "cos": case "sin": return N(F.trig(vals()[0].x, name));
      case "tan": {
        const [a] = vals();
        return N(F.trig(a.x, "sin").div(F.trig(a.x, "cos")));
      }
      case "exp": return N(F.exp(vals()[0].x));
      case "ln": {
        const [{ x }] = vals();
        if (F.bounds(x, this.dials)[0] >= 0 && x.p.size) return N(F.ln(x));
        // In a flow, the caller has to show that x never reaches 0.
        if (!this.logs || !x.p.size) return stuck(name);
        this.logs.push(x);
        return N(F.ln(x));
      }
      case "asin": case "acos": {
        const [{ x }] = vals();
        // asin and acos have no value outside of -1 to 1.
        const [a, b] = F.bounds(x, this.dials);
        return a >= -1 - 1e-12 && b <= 1 + 1e-12 && (this.decide(">=", N(x), N(one.neg())), this.decide("<=", N(x), N(one))) ? N(F[name](x)) : stuck(name);
      }
      case "angle": {
        const [p] = vals();
        if (p.xs?.length !== 2) stuck(name);
        const [right] = F.bounds(p.xs[0], this.dials),
          [low, high] = F.bounds(p.xs[1], this.dials);
        return N(F.angle(...p.xs, !(right > 0 || low > 0 || high < 0)));
      }
      case "tanh": {
        const e = F.exp(vals()[0].x.mul(two));
        return N(e.sub(one).div(e.add(one)));
      }
      case "polar": {
        const [r, a] = vals();
        return { k: "vec", xs: [r.x.mul(F.trig(a.x, "cos")), r.x.mul(F.trig(a.x, "sin"))] };
      }
      case "turn": {
        const [p, a] = vals();
        if (p.xs.length !== 2) stuck("turn");
        const c = F.trig(a.x, "cos"), s = F.trig(a.x, "sin"), [x, y] = p.xs;
        return { k: "vec", xs: [x.mul(c).sub(y.mul(s)), x.mul(s).add(y.mul(c))] };
      }
      case "floor": case "ceil": case "round": {
        const before = F.symbols.length;
        const [x, to = N(one)] = vals();
        // Letters that were only needed to round something don't appear in the answer.
        for (const s of F.symbols.slice(before)) if (s.kind === "var") s.inner = true;
        const y = x.x.div(to.x);
        return N(to.x.mul(name === "floor" ? this.floor(y) : name === "ceil" ? this.floor(y.neg()).neg() : this.floor(y.add(one.div(two)))));
      }
      case "max": case "min": {
        const got = vals(),
          xs = got.length === 1 ? got[0].items : got;
        if (!xs?.length) stuck(name);
        return xs.reduce((a, b) => (this.decide(name === "max" ? ">=" : "<=", a, b) ? a : b));
      }
      case "clamp": {
        const [x, lo, hi] = vals();
        return this.decide("<=", x, lo) ? lo : this.decide(">=", x, hi) ? hi : x;
      }
      case "sign": {
        const [x] = vals();
        return N(Frac.of(this.decide(">", x, N(Frac.of(0n))) ? 1n : this.decide("<", x, N(Frac.of(0n))) ? -1n : 0n));
      }
      case "mix": {
        const [a, b, k] = vals();
        const f = (x, y) => x.add(y.sub(x).mul(k.x));
        return isNum(a) ? N(f(a.x, b.x)) : { k: "vec", xs: a.xs.map((x, i) => f(x, b.xs[i])) };
      }
      case "unit": {
        const [p] = vals();
        const l = F.sqrt(p.xs.map((x) => x.mul(x)).reduce((a, b) => a.add(b)));
        return this.map(p, (x) => x.div(l));
      }
      case "all": case "any": {
        const xs = vals()[0].items || stuck(name),
          stop = name === "any";
        for (const x of xs) if ((x.k === "bool" ? x.v : stuck(name)) === stop) return { k: "bool", v: stop };
        return { k: "bool", v: !stop };
      }
      case "first": return vals()[0].items?.[0] || stuck(name);
      case "last": return vals()[0].items?.at(-1) || stuck(name);
      case "reverse": return { k: "list", items: [...(vals()[0].items || stuck(name))].reverse() };
      case "take": case "drop": {
        const [xs, k] = vals(),
          i = k.x.whole();
        if (!xs.items || i == null || i < 0) stuck(name);
        return { k: "list", items: name === "take" ? xs.items.slice(0, i) : xs.items.slice(i) };
      }
      case "map": {
        const [xs, f] = vals();
        return { k: "list", items: (xs.items || stuck(name)).map((x) => this.apply(f, [x])) };
      }
      case "sort": {
        const [xs, by] = vals();
        const keyed = (xs.items || stuck(name)).map((x) => [x, by ? this.apply(by, [x]) : x]);
        // An insertion sort, because it has to stop at the first two items whose order can't be decided.
        const out = [];
        for (const x of keyed) {
          let i = out.length;
          while (i > 0 && this.decide(">", out[i - 1][1], x[1])) i--;
          out.splice(i, 0, x);
        }
        return { k: "list", items: out.map(([x]) => x) };
      }
      case "count": return N(Frac.of(BigInt(vals()[0].items.length)));
      case "where": {
        const [xs, f] = vals();
        return { k: "list", items: xs.items.filter((x) => this.apply(f, [x]).v) };
      }
      // Pictures, as far as their size and position are concerned.
      case "rect": { const [w, h] = vals(); return { k: "pic", area: this.size(w.x.mul(h.x)), width: this.size(w.x), height: this.size(h.x) }; }
      case "box": { const [w, h] = vals(); return { k: "pic", area: this.size(w.x.mul(h.x)), width: this.size(w.x), height: this.size(h.x) }; }
      case "square": { const [s] = vals(); return { k: "pic", area: s.x.mul(s.x), width: this.size(s.x), height: this.size(s.x) }; }
      case "ramp": { const [w, h] = vals(); return { k: "pic", area: this.size(w.x.mul(h.x)).div(two), width: this.size(w.x), height: this.size(h.x), slope: h.x.div(w.x) }; }
      case "circle": { const [r] = vals(); const d = this.size(r.x).mul(two); return { k: "pic", area: F.pi.mul(r.x.mul(r.x)), width: d, height: d }; }
      case "polygon": {
        const ps = vals()[0].items.map((p) => p.xs);
        let s = Frac.of(0n);
        ps.forEach((p, i) => {
          const q = ps[(i + 1) % ps.length];
          s = s.add(p[0].mul(q[1]).sub(q[0].mul(p[1])));
        });
        return { k: "pic", area: this.size(F.tidy(s).div(two)) };
      }
      case "line": { const [a, b] = vals(); return { k: "pic", area: Frac.of(0n), slope: b.xs[1].sub(a.xs[1]).div(b.xs[0].sub(a.xs[0])) }; }
      case "at": case "ink": case "fade": case "thick": case "outline": case "dashed": case "glow": case "label": return vals()[0].k === "pic" || self ? self || vals()[0] : stuck(name);
      case "spin": return self?.k === "pic" ? { k: "pic", area: self.area } : stuck(name);
      case "scale": {
        const [p, k] = vals();
        const f = (x, n) => x && x.mul(this.size(k.x).pow(n));
        return { k: "pic", area: f(p.area, 2), width: f(p.width, 1), height: f(p.height, 1), slope: p.slope };
      }
      case "area": case "width": case "height": case "slope": return vals()[0][name] ? N(vals()[0][name]) : stuck(name);
    }
    return stuck(one && name);
  }
}
class Env {
  constructor(up, defs) {
    this.up = up;
    this.vals = new Map();
    this.defs = new Map();
    for (const d of defs || []) {
      if (d.pattern) (function names(p) {
        if (p.k === "pname") return void this.defs.set(p.name, [d]);
        (p.list || []).forEach((x) => names.call(this, x));
        if (p.rest) this.defs.set(p.rest, [d]);
      }).call(this, d.pattern);
      else this.defs.has(d.name) ? this.defs.get(d.name).push(d) : this.defs.set(d.name, [d]);
    }
  }
}

const names = (p) => (p.k === "pname" ? p.name : [...(p.list || []).map(names), ...(p.rest ? [p.rest] : [])].join(" and "));

// 1^p + 2^p + … + n^p as a formula, computed from the smaller powers.
function upTo(p, n) {
  const one = Frac.of(1n),
    S = [n];
  for (let d = 1; d <= p; d++) {
    let s = n.add(one).pow(d + 1).sub(one),
      c = 1n;
    for (let j = 0; j < d; j++) (s = s.sub(S[j].mul(Frac.of(c)))), (c = (c * BigInt(d + 1 - j)) / BigInt(j + 1));
    S.push(s.div(Frac.of(BigInt(d + 1))));
  }
  return S[p];
}
// sum(1..n) is short for sum(k for k in 1..n).
function loopOf(a) {
  if (a?.k === "range") return { clauses: [{ pattern: { k: "pname", name: "k" }, over: a }], body: { k: "name", name: "k" } };
  return a?.k === "for" && a.clauses.length === 1 && !a.test && a.clauses[0].over.k === "range" && a.clauses[0].pattern.k === "pname" ? a : null;
}

// ------------------------------------------------------------------ the methods
// "a == b < c" and "p and q" are two claims each, and all(p for k in 1..9) is p inside a loop. Each part is
// proved separately.
function pieces(n, loops = []) {
  if (n.k === "compare" && n.ops.length > 1) return n.ops.map((op, i) => ({ n: { ...n, ops: [op], chain: n.chain.slice(i, i + 2) }, loops }));
  if (n.k === "bin" && n.op === "and") return [...pieces(n.a, loops), ...pieces(n.b, loops)];
  const a = n.k === "call" && n.fn.name === "all" && n.args.length === 1 ? n.args[0].a : null;
  return a?.k === "for" ? pieces(a.body, [...loops, a]) : [{ n, loops }];
}
// All nodes that contain this one, from the outside in.
function around(ast, node) {
  const path = [];
  const walk = (x) => {
    if (x === node) return true;
    if (!x || typeof x !== "object") return false;
    path.push(x);
    for (const k in x) if (typeof x[k] === "object" && walk(x[k])) return true;
    path.pop();
    return false;
  };
  walk(ast);
  return path.slice(1).filter((x) => !Array.isArray(x));
}
const list = (names) => (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0]);
const every = (R) => {
  const vars = R.F.symbols.filter((s) => s.kind === "var" && s.text && !s.inner);
  const seen = [...new Set(vars.map((s) => s.text.split(".")[0]))];
  const whole = vars.length && vars.every((s) => s.whole) ? "whole " : "";
  return seen.length ? `for every ${whole}${list(seen)}` : "";
};
function byAlgebra(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const [a, b] = n.chain.map((x) => R.parts(R.ev(x, env)));
  return a.length === b.length && a.every((x, i) => R.F.isZero(x.sub(b[i]))) ? { how: "algebra", every: every(R) } : null;
}
function byInduction(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const summed = (x) => (x.k === "call" && x.fn.name === "sum" ? loopOf(x.args[0]?.a) : null);
  const i = n.chain.findIndex(summed);
  if (i < 0) return null;
  const loop = summed(n.chain[i]),
    over = loop.clauses[0].over,
    other = n.chain[1 - i];
  if (over.by || over.stops[1].k !== "name") return null;
  const name = over.stops[1].name;
  const top = R.ev(over.stops[1], env);
  if (!R.integral(top.x) || top.x.whole() != null) return null;
  const lo = R.num(over.stops[0], env);
  // Everything that is defined from n is evaluated again with the new n.
  const with_ = (x, n) => R.num(n, R.again(env, name, N(x)));
  const term = (k) => {
    const e = new Env(env, []);
    e.vals.set(loop.clauses[0].pattern.name, N(k));
    return R.num(loop.body, e);
  };
  // For the first value, add up the terms.
  let sum = Frac.of(0n);
  const a = lo.whole(),
    b = Math.floor(R.F.bounds(top.x, R.dials)[0] + 1e-9);
  if (a == null || !(b >= a - 1) || b - a > 200) return null;
  for (let k = a; k <= b; k++) sum = sum.add(term(Frac.of(BigInt(k))));
  if (!R.F.isZero(sum.sub(with_(Frac.of(BigInt(b)), other)))) return null;
  // Going from n to n + 1 has to add exactly one term.
  const next = top.x.add(Frac.of(1n));
  if (!R.F.isZero(with_(next, other).sub(with_(top.x, other)).sub(term(next)))) return null;
  return { how: "induction", every: `for every whole ${name} from ${b}`, name, start: b };
}
// The remainder of a polynomial in n divided by m depends only on the remainder of n, and there are only m
// of those.
function byRemainders(R, env, n) {
  if (n.k !== "compare" || !["==", "!="].includes(n.ops[0])) return null;
  const i = n.chain.findIndex((x) => x.k === "bin" && x.op === "mod");
  if (i < 0) return null;
  const m = R.num(n.chain[i].b, env).whole(),
    c = R.num(n.chain[1 - i], env).whole();
  if (m == null || c == null || m < 1 || m > 2000 || c < 0 || c >= m) return null;
  const f = R.F.tidy(R.num(n.chain[i].a, env));
  const terms = [...f.p].map(([k, v]) => [k ? k.split(" ").map((x) => x.split(":").map(Number)) : [], v]);
  const ids = [...new Set(terms.flatMap(([m]) => m.map(([i]) => i)))];
  if (poly.number(f.q) !== 1n || ids.length !== 1 || !R.F.symbols[ids[0]].whole) return null;
  for (let r = 0; r < m; r++) {
    const left = terms.reduce((t, [k, v]) => t + v * k.reduce((x, [, p]) => x * BigInt(r) ** BigInt(p), 1n), -BigInt(c));
    if ((left % BigInt(m) === 0n) !== (n.ops[0] === "==")) return null;
  }
  return { how: "remainders", every: `for every whole ${R.F.symbols[ids[0]].text}, by its remainder mod ${m}` };
}
// Conditions of any other kind, which may only need to be evaluated.
function byWorking(R, env, n) {
  return R.sure(n, env) ? { how: "algebra", every: every(R) } : null;
}
function byCalculus(program, keep) {
  const flow = keep.flow;
  const R = new Reader(program);
  const path = around(program.ast, flow);
  const home = R.seen(path, []);
  const from = R.ev(flow.from, home);
  const eq = new Map(flow.body.defs.filter((d) => d.name).map((d) => [d.name, d]));
  const helpers = flow.body.defs.filter((d) => !/'$/.test(d.name));
  const inside = (vals, more = []) => {
    const e = new Env(home, [...helpers, ...more]);
    for (const [k, v] of vals) e.vals.set(k, v);
    return e;
  };
  const vars = from.k === "rec" ? Object.keys(from.f).filter((k) => !k.endsWith("'")) : [keep.name];
  const shape = (id) => (from.k === "rec" ? from.f[id] : from);
  const make = (id, text) => {
    const v = shape(id);
    if (isNum(v)) return N(R.free("flow" + text, text));
    if (v.k === "vec") return { k: "vec", xs: v.xs.map((_, i) => R.free("flow" + text + i, text + "xyz"[i])) };
    return stuck("flow");
  };
  const now = new Map(),
    start = new Map();
  for (const id of vars) {
    now.set(id, make(id, id));
    start.set(id, shape(id));
    if (!eq.has(id + "''")) continue;
    now.set(id + "'", make(id, id + "'"));
    start.set(id + "'", from.f?.[id + "'"] ?? R.map(shape(id), () => Frac.of(0n)));
  }
  const e = inside(now);
  const list = (v) => (isNum(v) ? [v.x] : v.xs);
  const moves = new Map();
  const symbol = (x) => +[...x.p.keys()][0].split(":")[0];
  for (const id of vars) {
    const at = list(now.get(id));
    if (eq.has(id + "''")) {
      const v = list(now.get(id + "'")),
        a = list(R.ev(eq.get(id + "''").a, e));
      at.forEach((x, i) => (moves.set(symbol(x), v[i]), moves.set(symbol(v[i]), a[i])));
    } else if (eq.has(id + "'")) {
      const v = list(R.ev(eq.get(id + "'").a, e));
      at.forEach((x, i) => moves.set(symbol(x), v[i]));
    } else at.forEach((x) => moves.set(symbol(x), Frac.of(0n)));
  }
  const worth = (vals) => R.num(keep.node.a, inside(vals));
  R.logs = [];
  const total = worth(now);
  if (!R.F.isZero(R.F.rate(total, moves))) return null;
  // An expression that is divided by a dial has no value where the dial is 0.
  const below = R.F.symbols.map((_, i) => i).filter((i) => [...total.q.keys()].some((k) => k.split(" ").some((x) => +x.split(":")[0] === i)));
  if (below.length && below.every((i) => R.dials.has(i))) {
    const [lo, hi] = R.F.bounds(new Frac(total.q), R.dials);
    if (!(lo > 0 || hi < 0)) return null;
  }
  // ln(s) needs s > 0. If s starts above 0 and s' = g * s with a finite g, then s never
  // reaches 0.
  const { logs } = R;
  R.logs = null;
  if (logs.length) {
    if (flow.body.whens.length) return null;
    const first = new Map([...now].flatMap(([id, v]) => list(v).map((x, i) => [symbol(x), list(start.get(id))[i]])));
    for (const x of logs) {
      const begins = [...first].reduce((f, [i, v]) => R.F.at(f, i, v), x);
      if (!(R.F.bounds(begins, R.dials)[0] > 0) || !R.F.smooth(R.F.tidy(R.F.rate(x, moves).div(x)), R.dials)) return null;
    }
  }
  // The equation doesn't change it. Each event has to leave it unchanged or set it back to its first value.
  let resets = false,
    changes = 0;
  for (const w of flow.body.whens) {
    if (!w.set?.length && !w.again) continue;
    changes++;
    const before = new Map(now);
    // At the instant y == 0, y is exactly 0.
    if (w.a.k === "compare" && w.a.ops.length === 1 && w.a.ops[0] === "==") {
      const [a, b] = w.a.chain;
      if (now.has(a.name)) before.set(a.name, R.ev(b, e));
      else if (now.has(b.name)) before.set(b.name, R.ev(a, e));
    }
    const env = inside(before, w.defs);
    const after = new Map(w.again ? start : before);
    for (const x of w.set) {
      if (!now.has(x.name)) return null;
      const v = R.ev(x.a, env);
      if (x.op === "=") after.set(x.name, v);
      else if (x.op === "+=") {
        const add = list(v);
        after.set(x.name, isNum(v) ? N(before.get(x.name).x.add(v.x)) : { k: "vec", xs: before.get(x.name).xs.map((y, i) => y.add(add[i])) });
      } else return null;
    }
    const q = worth(after);
    if (R.F.isZero(q.sub(worth(before)))) continue;
    if (!R.F.isZero(q.sub(worth(start)))) return null;
    resets = true;
  }
  return { how: "calculus", every: resets || logs.length ? "from where it starts" : "for every starting point", say: `proved: its rate of change is exactly 0${changes ? `, and ${resets ? "“when” sets it back to where it started" : "“when” doesn’t change it"}` : ""}` };
}
// ln(2x) == ln(2) + ln(x): the difference has slope 0, so it is constant, and at x = 1 it is 0. This is only
// valid if the difference is finite and continuous in between.
function byStillness(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const [a, b] = n.chain.map((x) => R.parts(R.ev(x, env)));
  const vars = R.F.symbols.map((s, i) => [s, i]).filter(([s, i]) => s.kind === "var" && R.dials.has(i));
  if (a.length !== b.length || !vars.length || vars.length > 3 || vars.some(([s]) => s.whole || !s.ends)) return null;
  R.F.careful = true;
  const F = R.F,
    one = Frac.of(1n);
  const calm = (f, box, seen = new Set()) =>
    F.bounds(f, box).every(Number.isFinite) &&
    [...f.p.keys(), ...f.q.keys()].flatMap((k) => (k ? k.split(" ").map((x) => +x.split(":")[0]) : [])).every((i) => {
      if (seen.has(i)) return true;
      seen.add(i);
      const s = F.symbols[i];
      return s.kind !== "power" && [s.of, s.and, s.inside && new Frac(s.inside)].every((g) => !g || calm(g, box, seen));
    });
  // Points to start from: all letters at their first value, at their last, at 1, or at 0.
  const inside = (v, [s]) => R.value(v) >= R.value(s.ends[0]) && R.value(v) <= R.value(s.ends[1]);
  const starts = [one, Frac.of(0n), 0, 1].map((v) => vars.map((x) => (typeof v === "number" ? x[0].ends[v] : inside(v, x) ? v : x[0].ends[0])));
  let from = null;
  for (let i = 0; i < a.length; i++) {
    const gap = F.tidy(a[i].sub(b[i]));
    if (F.isZero(gap)) continue;
    if (vars.some(([, j]) => !F.isZero(F.rate(gap, new Map([[j, one]]))))) return null;
    // Cut the box into pieces, because the bounds for the whole box can be too wide.
    const steps = vars.length === 1 ? 32 : vars.length === 2 ? 8 : 4;
    for (let c = 0; c < steps ** vars.length; c++) {
      const box = new Map(vars.map(([, j], d) => {
        const [lo, hi] = R.dials.get(j),
          k = Math.floor(c / steps ** d) % steps;
        return [j, [lo + ((hi - lo) * k) / steps, k === steps - 1 ? hi : lo + ((hi - lo) * (k + 1)) / steps]];
      }));
      if (!calm(gap, box)) return null;
    }
    const at = starts.find((s) => {
      try {
        return F.isZero(vars.reduce((g, [, j], d) => F.at(g, j, s[d]), gap));
      } catch (e) {
        if (e instanceof Stuck) return false;
        throw e;
      }
    });
    if (!at) return null;
    from ??= at;
  }
  const where = from && vars.length === 1 ? digits(R.value(from[0])) : null;
  return { how: "stillness", every: every(R), say: `proved ${every(R)}: equal at ${where ?? "one point"}, and the difference never changes` };
}
function byIntervals(R, env, n) {
  if (n.k !== "compare" || !["<", "<=", ">", ">="].includes(n.ops[0])) return null;
  const [x, y] = n.chain.map((x) => R.num(x, env)),
    strict = n.ops[0].length === 1,
    gap = R.F.tidy(n.ops[0][0] === "<" ? y.sub(x) : x.sub(y));
  // Sums of squares can touch zero, where cutting up the range never succeeds.
  if (!strict && squares(R, gap)) return { how: "squares", every: every(R) };
  const enough = (box) => {
    const [a] = R.F.bounds(gap, box);
    return strict ? a > 0 : a >= 0;
  };
  // If the difference is monotonic in a letter, its minimum is at one of the ends.
  R.F.careful = true;
  let slopes = null;
  const corner = (box) => {
    slopes ??= [...R.dials.keys()].map((i) => {
      try {
        return [i, R.F.tidy(R.F.rate(gap, new Map([[i, Frac.of(1n)]])))];
      } catch (e) {
        if (e instanceof Stuck) return [i, null];
        throw e;
      }
    });
    const at = new Map(box);
    for (const [i, slope] of slopes) {
      if (!slope) continue;
      const [a, b] = box.get(i),
        [down, up] = R.F.bounds(slope, box);
      if (down >= 0) at.set(i, [a, a]);
      else if (up <= 0) at.set(i, [b, b]);
    }
    return at;
  };
  let boxes = [new Map(R.dials)],
    count = 0;
  while (boxes.length) {
    const box = boxes.pop();
    if (++count > 6000) return null;
    if (enough(box) || enough(corner(box))) continue;
    // Halve the widest side and try again. There is nothing between two neighboring whole numbers.
    let at = null,
      size = 0;
    for (const [i, [a, b]] of box) {
      const w = (b - a) / (R.dials.get(i)[1] - R.dials.get(i)[0] || 1);
      if (w > size) (size = w), (at = i);
    }
    if (at == null || size < 1e-6 || !Number.isFinite(size)) return null;
    const [lo, hi] = box.get(at),
      whole = R.F.symbols[at].whole,
      m = whole ? Math.floor((lo + hi) / 2) : (lo + hi) / 2;
    boxes.push(new Map(box).set(at, [lo, m]), new Map(box).set(at, [whole ? m + 1 : m, hi]));
  }
  return { how: "intervals", every: every(R), pieces: count };
}
// Starts where the two sides are easy to compare and follows their difference. If the difference isn't
// negative at one end and never shrinks from there, it is never negative. That it never shrinks is a claim
// about its slope, of the same kind: sin(x) <= x because 0 <= 0 and cos(x) <= 1.
function byGrowth(R, env, n) {
  if (n.k !== "compare" || !["<", "<=", ">", ">="].includes(n.ops[0])) return null;
  const [x, y] = n.chain.map((x) => R.num(x, env)),
    gap = R.F.tidy(n.ops[0][0] === "<" ? y.sub(x) : x.sub(y));
  R.F.careful = true;
  const vars = R.F.symbols.map((s, i) => [s, i]).filter(([s]) => s.kind === "var");
  if (vars.length !== 1 || vars[0][0].whole || !vars[0][0].ends) return null;
  const [[{ ends, text }, i]] = vars,
    zero = Frac.of(0n);
  const least = (f, v) => {
    const x = R.F.tidy(R.F.at(f, i, v));
    return R.F.isZero(x) ? 0 : R.F.bounds(x, new Map())[0];
  };
  const bounds = (f, from, to) => {
    const boxes = [[from, to]];
    for (let k = 0; boxes.length; k++) {
      const [a, b] = boxes.pop();
      if (R.F.bounds(f, new Map([[i, [a, b]]]))[0] >= 0) continue;
      if (k > 60 || b - a < 1e-6 * (to - from)) return false;
      boxes.push([a, (a + b) / 2], [(a + b) / 2, b]);
    }
    return true;
  };
  // Whether f is at least 0 from a to b. Returns the end to start from.
  const grows = (f, a, b, depth, strict) => {
    if (!depth) return null;
    const slope = R.F.tidy(R.F.rate(f, new Map([[i, Frac.of(1n)]])));
    for (const [end, sign] of [[a, 1], [b, -1]]) {
      const at = least(f, end);
      if (strict ? !(at > 0) : !(at >= 0)) continue;
      const g = sign > 0 ? slope : slope.neg();
      if (bounds(g, R.value(a), R.value(b)) || grows(g, a, b, depth - 1)) return end;
    }
    return null;
  };
  // Where to start: an end, or zero, or the simple number where the difference is smallest.
  const strict = n.ops[0].length === 1,
    [lo, hi] = ends.map((x) => R.value(x));
  let low = [lo, Infinity];
  for (let k = 0; k <= 240; k++) {
    const x = lo + ((hi - lo) * k) / 240,
      [y] = R.F.bounds(gap, new Map([[i, [x, x]]]));
    if (y < low[1]) low = [x, y];
  }
  const near = [1, 2, 3, 4, 5, 10].map((q) => [Math.round(low[0] * q), q]).find(([p, q]) => Math.abs(p / q - low[0]) <= (hi - lo) / 200);
  const splits = [null, zero, near && Frac.of(BigInt(near[0])).div(Frac.of(BigInt(near[1])))].filter((c) => c === null || (c && R.value(c) > lo && R.value(c) < hi));
  let starts = null;
  for (const c of splits) {
    const all = (c ? [[ends[0], c], [c, ends[1]]] : [ends]).map(([a, b]) => grows(gap, a, b, 4, strict));
    if (all.every(Boolean)) {
      starts = all;
      break;
    }
  }
  if (!starts) return null;
  const at = [...new Set(starts.map((x) => digits(R.value(x))))];
  return { how: "growth", every: `for every ${text}`, say: `proved for every ${text}${at.length === 1 ? `: it is true at ${at[0]}, and the difference only grows from there` : ""}` };
}
const RANK = ["algebra", "remainders", "induction", "squares", "stillness", "intervals", "growth", "cases"];
// Tries with letters first. If that isn't enough, the whole numbers in it are checked one at a time.
function settle(program, keep) {
  const from = around(program.ast, keep),
    t0 = Date.now();
  let left = 10000;
  const once = ({ n, loops }, fixed) => {
    const wholes = new Map();
    const attempt = (way, grain) => {
      const R = new Reader(program, fixed, grain);
      try {
        const env = R.seen(from, loops);
        // A loop with an "if" may skip this value.
        const v = env ? way(R, env, n) : { how: "algebra", every: "" };
        if (v) return v;
      } catch (e) {
        if (!(e instanceof Stuck || e instanceof RangeError || e instanceof TypeError)) throw e;
      }
      for (const [k, w] of R.wholes) wholes.set(k, w);
      const finer = R.F.finer();
      return finer && attempt(way, finer);
    };
    for (const way of [byAlgebra, byInduction, byRemainders, byStillness, byIntervals, byGrowth, byWorking]) {
      const v = attempt(way);
      if (v) return { v };
    }
    return { wholes };
  };
  const go = (piece, fixed, newest) => {
    const { v, wholes } = once(piece, fixed);
    if (v) return v;
    const open = [...wholes].filter(([key]) => !fixed.has(key));
    const next = newest ? open.at(-1) : open[0];
    if (!next || !next[1].range.every(Number.isFinite)) return null;
    const [key, { text, range, item }] = next,
      [lo, hi] = range;
    let last = { every: "", each: [] };
    for (let x = lo; x <= hi; x++) {
      if (--left < 0 || Date.now() - t0 > 900) return null;
      last = go(piece, new Map(fixed).set(key, x), newest);
      if (!last) return null;
    }
    return { how: "cases", every: last.every, each: [[text, item ? "" : ` from ${lo} to ${hi}`], ...(last.each || [])] };
  };
  const all = [];
  // |a| <= b means that a <= b and that -a <= b.
  const halves = ({ n, loops }) => {
    const i = n.k === "compare" ? (n.ops[0][0] === "<" ? 0 : n.ops[0][0] === ">" ? 1 : -1) : -1;
    return n.chain?.[i]?.k === "norm" ? [n.chain[i].a, { k: "neg", a: n.chain[i].a }].map((x) => ({ n: { ...n, chain: n.chain.map((c, j) => (j === i ? x : c)) }, loops })) : null;
  };
  const both = (p) => {
    const vs = halves(p)?.map((h) => go(h, new Map(), true));
    return vs?.every(Boolean) && { ...vs.sort((a, b) => RANK.indexOf(b.how) - RANK.indexOf(a.how))[0], say: undefined };
  };
  for (const p of pieces(keep.a)) {
    const v = go(p, new Map(), true) || go(p, new Map(), false) || both(p);
    if (!v) return null;
    all.push(v);
  }
  const v = all.sort((a, b) => RANK.indexOf(b.how) - RANK.indexOf(a.how) || (b.every || "").length - (a.every || "").length)[0];
  if (all.length > 1) delete v.say;
  if (v.each) {
    // A whole number without a name, such as the result of a floor, is only mentioned if there is nothing
    // else to say.
    const each = [...new Set(v.each.map(([text]) => text))].filter((text) => text !== "it");
    v.every = `${v.every ? v.every + ", and " : ""}for each ${each.length ? list(each) : "whole number it can be"}${each.length === 1 && v.each.length === 1 ? v.each[0][1] : ""}, one at a time`;
  }
  return v;
}

// Whether this is never negative. If the numerator is quadratic, complete the square, exactly.
function squares(R, f) {
  const [a] = R.F.boundsWith(new Frac(f.q), (p) => R.F.bounds(new Frac(p), R.dials));
  if (!(a > 0)) return false;
  const ids = new Set([-1]);
  const terms = [...f.p].map(([k, v]) => [k ? k.split(" ").map((x) => x.split(":").map(Number)) : [], v]);
  for (const [m] of terms) {
    if (m.reduce((t, [, p]) => t + p, 0) > 2) return false;
    m.forEach(([i]) => ids.add(i));
  }
  const at = [...ids],
    n = at.length;
  const M = at.map(() => at.map(() => Frac.of(0n)));
  const half = Frac.of(1n).div(Frac.of(2n));
  for (const [m, v] of terms) {
    const e = m.flatMap(([i, p]) => Array(p).fill(at.indexOf(i)));
    while (e.length < 2) e.push(0);
    const x = new Frac(poly.of(v));
    if (e[0] === e[1]) M[e[0]][e[0]] = M[e[0]][e[0]].add(x);
    else (M[e[0]][e[1]] = M[e[0]][e[1]].add(x.mul(half))), (M[e[1]][e[0]] = M[e[1]][e[0]].add(x.mul(half)));
  }
  for (let i = 0; i < n; i++) {
    const [p, q] = M[i][i].rational();
    if (p * q < 0n) return false;
    if (p === 0n) {
      if (M[i].some((x, j) => j > i && x.p.size)) return false;
      continue;
    }
    for (let j = i + 1; j < n; j++) for (let k = i + 1; k < n; k++) M[j][k] = M[j][k].sub(M[j][i].mul(M[i][k]).div(M[i][i]));
  }
  return true;
}

// Whether a claim is certainly false. This is only for claims that contain nothing variable.
function refute(program, keep) {
  for (const { n, loops } of pieces(keep.a)) {
    if (loops.length) continue;
    const R = new Reader(program),
      env = R.seen(around(program.ast, keep), []);
    if (!env || R.ev(n, env).v !== false || R.F.symbols.some((s) => s.kind === "var")) continue;
    const [l, r] = n.k === "compare" ? n.chain.map((x) => R.ev(x, env)) : [];
    if (!l || !isNum(l) || !isNum(r)) return { at: [], dials: [] };
    // Whole numbers are shown with all of their digits.
    const full = [l, r].map((v) => (v.x.rational()?.[1] === 1n ? v.x.rational()[0].toLocaleString("en-US").replace("-", "−") : null));
    return { at: [], dials: [], l: R.value(l.x), r: R.value(r.x), f: 1, u: "", full: full.every(Boolean) && full, gap: Math.abs(R.value(l.x.sub(r.x))) };
  }
  return null;
}
// Two numbers with as many digits as are needed to tell them apart.
function apart(l, r, measured) {
  for (let n = 4; n < 16; n++) {
    const a = digits(l, n, measured),
      b = digits(r, n, measured);
    if (a !== b) return [a, b];
  }
  return [String(l), String(r)];
}

// ------------------------------------------------------------------ testing
function trial(program) {
  const p = new Program(program.src);
  const { R } = p;
  p.frame();
  const dials = [...p.dials.values()];
  const run = (ks) => {
    dials.forEach((d, i) => (R.dials.has(d.id) || R.clockOf(d.id, 1, null), (R.dials.get(d.id).held = ks[i])));
    R.aside(() => p.frame());
    return new Map(R.checks);
  };
  const tries = [];
  const D = dials.length;
  // If the dials move in steps, there may be few enough settings to test all of them.
  const stops = dials.map((d) => {
    const c = R.dials.get(d.id);
    return c?.by && c.ends?.length === 2 ? Math.floor(Math.abs(c.ends[1] - c.ends[0]) / Math.abs(c.by) + 1e-9) + 1 : Infinity;
  });
  const whole = D ? stops.reduce((a, b) => a * b, 1) : Infinity;
  if (!D) tries.push([]);
  else if (whole <= 6000)
    for (let i = 0; i < whole; i++) {
      let j = i;
      tries.push(stops.map((n) => ((j % n) / Math.max(1, n - 1) + ((j = Math.floor(j / n)), 0))));
    }
  else if (D === 1) {
    // Try simple values first, so that a counterexample is easy to read.
    tries.push([0], [1], [0.5], [0.25], [0.75]);
    for (let i = 1; i < 600; i++) tries.push([i / 600]);
  }
  else {
    const side = D === 2 ? 24 : D === 3 ? 8 : 0;
    if (side) for (let i = 0; i < (side + 1) ** D; i++) tries.push(Array.from({ length: D }, (_, d) => (Math.floor(i / (side + 1) ** d) % (side + 1)) / side));
    let s = 9301;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 500; i++) tries.push(Array.from({ length: D }, rnd));
  }
  const bad = new Map(),
    tally = new Map(); // how many settings reached each claim
  const t0 = Date.now();
  let count = 0;
  for (const t of tries) {
    let got;
    try {
      got = run(t);
    } catch {
      continue;
    }
    count++;
    for (const [id, c] of got) {
      tally.set(id, (tally.get(id) || 0) + 1);
      if (!c.ok && !bad.has(id)) bad.set(id, { ...c, at: t, t: c.at, dials: dials.map((d) => [d.id, d.name, R.dials.get(d.id)?.value, d]) });
    }
    if (Date.now() - t0 > 1500) break;
  }
  return { count, tally, bad, dials, complete: count === whole };
}

// A claim about a flow can't always be proved, so run the flow for 30 seconds as well.
function rehearse(program) {
  const p = new Program(program.src);
  const { R } = p;
  const broke = new Map(),
    went = new Map(); // the last result for each claim
  const look = (t) => {
    for (const [id, c] of R.checks) {
      went.set(id, c);
      if (!c.ok && !broke.has(id)) broke.set(id, { ...c, t: c.at ?? t });
    }
  };
  const live = () => [...R.flows.values()].filter((f) => f.spec.keeps.length && f.live === R.frameNo);
  const names = () => live().map((f) => f.key).join("\n");
  p.frame();
  look(0);
  const before = names();
  R.clock = 7.3;
  p.frame();
  look(7.3);
  // If the flow has the same equation throughout, it can be run without drawing the frames in between.
  if (names() === before) {
    R.clock = 30;
    p.frame();
    for (const f of live())
      for (let i = f.first; i <= 1800; i++) {
        f.check(i);
        look(i / 60);
      }
    return { broke, went, t: 30 };
  }
  const t0 = Date.now();
  let t = 0;
  R.forget();
  while (t < 30 && Date.now() - t0 < 1500) {
    R.clock = t;
    p.frame();
    look(t);
    t += 1 / 60;
  }
  return { broke, went, t };
}

// The settings of the dials that broke a claim.
const when = (bad) => {
  const all = bad.dials.filter(([, name]) => name).map(([, name, v, d]) => (typeof v === "number" ? `${name} = ${digits(v / d.f, 3, !!d.unit)}${d.unit ? (d.unit === "°" ? "°" : " " + d.unit) : ""}` : null));
  return all.some(Boolean) ? ` when ${all.filter(Boolean).join(", ")}` : "";
};
const untried = (k) => ({ status: "untried", how: "never", say: typeof k.idle === "string" ? `not tested, because nothing uses ${k.idle}` : "not tested, because the program never gets this far" });
// For the tests: the result of the prover alone, without looking for a counterexample first.
export function argue(program) {
  const [k] = program.keeps.values();
  try {
    return settle(program, k.node);
  } catch (e) {
    if (e instanceof Stuck || e instanceof RangeError || e instanceof TypeError) return null;
    throw e;
  }
}
export function prove(program) {
  const out = new Map();
  if (!program.keeps.size) return out;
  const attempt = (f) => {
    try {
      return f();
    } catch (e) {
      if (e instanceof Stuck || e instanceof RangeError || e instanceof TypeError) return null;
      throw e;
    }
  };
  let t = null;
  try {
    t = trial(program);
  } catch {
    t = { count: 0, tally: new Map(), bad: new Map(), dials: [] };
  }
  let run = null;
  for (const [id, k] of program.keeps) {
    const n = k.node.a;
    if (k.flow) {
      const v = (k.conserved || k.idle) && attempt(() => byCalculus(program, k));
      if (v) {
        out.set(id, { status: "proved", ...v });
        continue;
      }
      if (!k.idle) run ??= attempt(() => rehearse(program)) || { broke: new Map(), went: new Map(), t: 0 };
      const b = run?.broke.get(id) || t.bad.get(id),
        w = run?.went.get(id);
      // The program may only ask for one moment, or run the flow until something stops it.
      const asked = b?.at != null || w?.to != null || w?.ends;
      const f = (x) => digits(x / b.f, 3, !!b.u) + (b.u ? " " + b.u : "");
      const second = asked && !k.timed ? "" : " s";
      if (b) out.set(id, { status: "broken", how: "running", at: b.dials && b.at, dials: b.dials, l: b.l, r: b.r, t: b.t, say: `${b.conserved ? `it started at ${f(b.r)} and was ${f(b.l)}` : "not true"} after ${digits(b.t, 2)}${second}${b.dials ? when(b) : ""}` });
      else if (!w) out.set(id, untried(k));
      else if (!asked) out.set(id, { status: "held", how: "running", count: run.t, say: `true for the ${Math.round(run.t)} seconds that were tested` });
      else {
        const n = t.tally.get(id) || 0;
        out.set(id, { status: "held", how: "sampling", count: n || 1, say: `true all the way to ${w.ends ? "where it stops" : digits(w.to, 3) + second}${n > 1 ? `, at all ${n.toLocaleString("en-US")} settings tested` : ""}` });
      }
      continue;
    }
    // In a function or a loop, a claim that looks constant can still depend on an input.
    const fixed = !k.dyn && (!t.dials.length || !around(program.ast, k.node).some((x) => x.params || x.k === "for"));
    // A constant claim is computed exactly, because two numbers can agree to nine digits and still differ.
    const bad = t.bad.get(id) || (!k.dyn && attempt(() => refute(program, k.node)));
    // If the two sides are this close, rounding can make a true claim look false.
    const v = (!bad || (bad.l != null && Math.abs(bad.l - bad.r) <= 1e-9 * Math.max(Math.abs(bad.l), Math.abs(bad.r)))) && attempt(() => settle(program, k.node));
    if (bad && !v) {
      const unit = bad.u ? " " + bad.u : "";
      const [l, r] = bad.full || (bad.l != null ? apart(bad.l / bad.f, bad.r / bad.f, !!bad.u) : []);
      // for example asin(2)
      const none = ["left", "right"].filter((_, i) => Number.isNaN(i ? bad.r : bad.l));
      out.set(id, { status: "broken", at: bad.at, dials: bad.dials, l: bad.l, r: bad.r, say: (none.length ? `the ${none.join(" and the ")} side has no value` : l === r && bad.gap ? `not equal: they differ by ${digits(bad.gap, 3, true)}` : l ? `${l + unit} is not ${{ "==": "", "<": "less than ", ">": "more than ", "<=": "at most ", ">=": "at least " }[k.op] ?? ""}${r + unit}` : "not true") + when(bad) });
      continue;
    }
    const got = t.tally.get(id) || 0,
      all = got.toLocaleString("en-US");
    if (v) out.set(id, { status: "proved", ...v, say: v.say || `proved${v.every ? " " + v.every : ""}` });
    else if (!got) out.set(id, untried(k));
    else if (fixed) out.set(id, { status: "held", how: "sampling", count: 1, say: `true${k.op === "==" ? " to 9 digits" : ""}, and nothing in it depends on a dial` });
    else if (got < t.count) out.set(id, { status: "held", how: "sampling", count: got, say: `true at all ${all} settings that reach this line` });
    else if (t.complete) out.set(id, { status: "held", how: "sampling", count: got, say: `true at all ${all} possible settings` });
    else out.set(id, { status: "held", how: "sampling", count: got, say: `true at all ${all} settings tested` });
  }
  return out;
}
export { unitOf };
