// Exact arithmetic for proofs: fractions of polynomials with whole-number coefficients. Roots, sines,
// cosines, π and other functions are symbols with their own rules.
export class Stuck extends Error {}
// Something that has no value, such as 1/0 or the root of -1.
export class Missing extends Stuck {}

// Formulas can grow without end, so the work that a proof may take is limited. It is counted in steps and not in
// seconds, so that a claim gets the same answer on a slow computer.
let left = Infinity;
export const allow = (steps) => (left = steps);
const spend = (steps) => {
  if ((left -= steps) < 0) throw new Stuck("too much work");
};

const abs = (n) => (n < 0n ? -n : n);
const gcd = (a, b) => {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
// A polynomial is a Map from a product of symbols, "2:1 5:3", to a whole number. The symbols are in the order of their
// numbers. The same products come up all the time, so the list of [symbol, power] for each one is kept for a while.
let read = new Map();
const factors = (k) => {
  let f = read.get(k);
  if (!f) {
    if (read.size > 50000) read = new Map();
    read.set(k, (f = k ? k.split(" ").map((x) => x.split(":").map(Number)) : []));
  }
  return f;
};
const join = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const x = factors(a),
    y = factors(b);
  let k = "";
  for (let i = 0, j = 0; i < x.length || j < y.length; ) {
    const d = i === x.length ? 1 : j === y.length ? -1 : x[i][0] - y[j][0],
      [n] = d > 0 ? y[j] : x[i],
      p = (d <= 0 ? x[i++][1] : 0) + (d >= 0 ? y[j++][1] : 0);
    k += (k && " ") + n + ":" + p;
  }
  return k;
};
const put = (m, k, v) => {
  const x = (m.get(k) || 0n) + v;
  x ? m.set(k, x) : m.delete(k);
};
export const poly = {
  of: (n) => (n ? new Map([["", n]]) : new Map()),
  sym: (i) => new Map([[i + ":1", 1n]]),
  add: (a, b, k = 1n) => {
    const m = new Map(a);
    for (const [x, v] of b) put(m, x, v * k);
    return m;
  },
  mul: (a, b) => {
    if (a.size * b.size > 40000) throw new Stuck("too big");
    spend(a.size * b.size);
    const m = new Map();
    for (const [x, v] of a) for (const [y, w] of b) put(m, join(x, y), v * w);
    return m;
  },
  key: (a) => [...a].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([k, v]) => v + "*" + k).join("+"),
  number: (a) => (a.size === 0 ? 0n : a.size === 1 && a.has("") ? a.get("") : null),
};
// Reducing a fraction with hundreds of digits takes longer than everything else, and the result of a
// proof doesn't depend on it, so long fractions stay as they are.
const HUGE = 1n << 1500n;
const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

// The terms of a polynomial in a form that is quicker to go through: bounds for the number in front, and the symbols with
// their powers.
const known = new WeakMap();
function termsOf(p) {
  if (!known.has(p)) known.set(p, [...p].map(([k, v]) => [whole(v), factors(k)]));
  return known.get(p);
}
// The symbols that divide all the terms of these polynomials, with their powers.
function shared(ps) {
  let common;
  for (const p of ps) {
    for (const k of p.keys()) {
      const f = factors(k),
        both = [];
      let j = 0;
      for (const x of common ?? f) {
        while (j < f.length && f[j][0] < x[0]) j++;
        if (f[j]?.[0] === x[0]) both.push(f[j][1] < x[1] ? f[j] : x);
      }
      if (!both.length) return both;
      common = both;
    }
  }
  return common;
}
function without(p, common) {
  if (!common.length) return p;
  const cut = common.map(([i, n]) => i + ":" + -n).join(" ");
  return new Map([...p].map(([k, v]) => [join(k, cut).split(" ").filter((x) => !x.endsWith(":0")).join(" "), v]));
}

export class Frac {
  constructor(p, q = poly.of(1n)) {
    if (!q.size) throw new Missing("division by zero");
    if (!p.size) {
      this.p = p;
      this.q = poly.of(1n);
      return;
    }
    let g = 0n;
    const [x, y] = [poly.number(p), poly.number(q)];
    if (x == null || y == null) spend(p.size + q.size);
    if (x != null && y != null && abs(x) > HUGE && abs(y) > HUGE) g = 1n;
    else {
      for (const v of p.values()) g = gcd(g, v);
      for (const v of q.values()) g = gcd(g, v);
    }
    // Cancel each symbol that divides all the terms.
    const common = shared([p, q]);
    p = without(p, common);
    q = without(q, common);
    const lead = [...q.values()].at(-1);
    if (lead < 0n) g = -g;
    if (g !== 1n && g !== 0n) {
      p = new Map([...p].map(([k, v]) => [k, v / g]));
      q = new Map([...q].map(([k, v]) => [k, v / g]));
    }
    this.p = p;
    this.q = q;
  }
  static of(x) {
    if (typeof x === "bigint") return new Frac(poly.of(x));
    // Decimals are exact: 0.72 is 72/100.
    let [m, e = "0"] = String(x).toLowerCase().split("e");
    const neg = m.startsWith("-");
    const [w, f = ""] = m.replace("-", "").split(".");
    let n = BigInt(w + f || "0"),
      d = 1n;
    const s = Number(e) - f.length;
    if (s >= 0) n *= 10n ** BigInt(s);
    else d = 10n ** BigInt(-s);
    return new Frac(poly.of(neg ? -n : n), poly.of(d));
  }
  add(b) {
    return same(this.q, b.q) ? new Frac(poly.add(this.p, b.p), this.q) : new Frac(poly.add(poly.mul(this.p, b.q), poly.mul(b.p, this.q)), poly.mul(this.q, b.q));
  }
  neg() {
    return new Frac(new Map([...this.p].map(([k, v]) => [k, -v])), this.q);
  }
  sub(b) {
    return this.add(b.neg());
  }
  mul(b) {
    return new Frac(poly.mul(this.p, b.p), poly.mul(this.q, b.q));
  }
  div(b) {
    if (!b.p.size) throw new Missing("division by zero");
    return new Frac(poly.mul(this.p, b.q), poly.mul(this.q, b.p));
  }
  pow(n) {
    if (n < 0) return Frac.of(1n).div(this.pow(-n));
    // A plain fraction is already in its lowest terms.
    const x = this.rational();
    if (x && n > 1 && x[0] && n * (String(x[0]).length + String(x[1]).length) < 4e5) return Object.assign(Object.create(Frac.prototype), { p: poly.of(x[0] ** BigInt(n)), q: poly.of(x[1] ** BigInt(n)) });
    if (n > 12) throw new Stuck("high power");
    let r = Frac.of(1n);
    for (let i = 0; i < n; i++) r = r.mul(this);
    return r;
  }
  // The exact value, if this is a plain fraction.
  rational() {
    const a = poly.number(this.p),
      b = poly.number(this.q);
    return a == null || b == null ? null : [a, b];
  }
  whole() {
    const r = this.rational();
    return r && r[1] === 1n ? Number(r[0]) : null;
  }
}

// The symbols, and what is known about each.
export class Field {
  // grain: for each letter in an angle, the largest angle that all the others are whole multiples of.
  constructor(grain) {
    this.symbols = [];
    this.byKey = new Map();
    this.grain = grain;
    this.angles = new Map(); // what each letter was multiplied by in angles
    this.box = new Map(); // symbol number -> [low, high], for the letters with a range
    // What has to be true for the expressions so far to have a value: ["≠", a] for a divisor, ["≥", a] for a root and
    // [">", a] for a logarithm. The algebra loses this, because it cancels x / x and (√x)².
    this.needs = [];
    this.jumps = false; // whether slopes are taken across the jump of an angle from 180° to -180°
    this.lighters = new WeakMap(); // results of lighter
  }
  need(kind, f) {
    const r = f.rational();
    if (!r) return void this.needs.push([kind, f]);
    if (kind === "≠" ? !r[0] : kind === "≥" ? r[0] < 0n : r[0] <= 0n) throw new Missing(kind);
  }
  // sin(a) and sin(a / 2) are unrelated symbols unless both are written with a / 2. This returns a finer
  // grain if starting again with it could help.
  finer() {
    const out = new Map();
    let some = false;
    for (const [k, all] of this.angles) {
      let p = 0n,
        q = 1n;
      for (const [v, d] of all.values()) (p = gcd(p * d, v * q)), (q *= d);
      const g = gcd(p, q);
      out.set(k, [p / g, q / g]);
      some ||= new Set([...all.values()].map(([v, d]) => (!k || abs(v) > 8n ? v + "/" + d : "1/" + d))).size > 1;
    }
    return some && !this.grain ? out : null;
  }
  symbol(key, more) {
    if (!this.byKey.has(key)) this.byKey.set(key, this.symbols.length), this.symbols.push({ key, ...more });
    return new Frac(poly.sym(this.byKey.get(key)));
  }
  name(i) {
    return this.symbols[i];
  }
  get pi() {
    return this.symbol("π", { kind: "pi", text: "π" });
  }
  sqrt(x) {
    x = this.tidy(x);
    // √(p/q) = √(pq)/|q|
    const inside = poly.mul(x.p, x.q),
      over = poly.number(x.q) != null ? new Frac(x.q) : this.size(new Frac(x.q));
    if (!inside.size) return Frac.of(0n);
    let g = 0n;
    for (const v of inside.values()) g = gcd(g, v);
    let out = 1n;
    for (let k = 2n; k * k <= g && k < 2000n; k++) while (g % (k * k) === 0n) (g /= k * k), (out *= k);
    const rest = new Map([...inside].map(([k, v]) => [k, v / (out * out)]));
    const n = poly.number(rest);
    if (n != null) {
      if (n < 0n) throw new Missing("root of a negative number");
      const r = BigInt(Math.round(Math.sqrt(Number(n))));
      if (r * r === n) return new Frac(poly.of(out * r)).div(over);
    }
    // The square of a symbol that is known not to be negative.
    if (rest.size === 1) {
      const [[k, v]] = rest;
      const parts = k.split(" ").map((p) => p.split(":").map(Number));
      if (v === 1n && parts.every(([i, p]) => p % 2 === 0 && this.symbols[i].positive)) return new Frac(new Map([[parts.map(([i, p]) => i + ":" + p / 2).join(" "), out]])).div(over);
    }
    const r = this.symbol("√" + poly.key(rest), { kind: "root", inside: rest, positive: true });
    return r.mul(new Frac(poly.of(out))).div(over);
  }
  // |x|, without the bars if the sign of x is known.
  size(x) {
    const [least, most] = this.sides(x);
    return least >= 0 ? x : most <= 0 ? x.neg() : this.sqrt(x.mul(x));
  }
  // cos and sin of an angle that is a sum of whole multiples of symbols and fractions of π.
  trig(x, which) {
    x = this.tidy(x);
    const d = poly.number(x.q),
      whole = () => this.pair(x.p, x.q)[which === "cos" ? 0 : 1];
    if (d == null) return whole();
    const pi = this.pi && this.byKey.get("π") + ":1",
      turns = []; // [cos, sin, how often]
    for (const [k, v] of x.p) {
      const alone = () => turns.push([...this.pair(new Map([[k, v]]), poly.of(d)), 1]);
      if (k === pi) {
        // An exact fraction of a turn.
        const t = (v * 12n) / d;
        if (t * d === v * 12n) turns.push([...this.exact(Number(((t % 24n) + 24n) % 24n)), 1]);
        else alone();
        continue;
      }
      const g = gcd(v, d),
        times = v / g,
        part = d / g;
      if (!this.angles.has(k)) this.angles.set(k, new Map());
      this.angles.get(k).set(abs(times) + "/" + part, [abs(times), part]);
      const several = (p, q, n) => {
        const [c, s] = this.pair(new Map([[k, p]]), poly.of(q));
        turns.push([c, n < 0n ? s.neg() : s, Number(abs(n))]);
      };
      const fine = this.grain?.get(k),
        n = fine && (times * fine[1]) / (part * fine[0]);
      if (fine && n * part * fine[0] === times * fine[1] && abs(n) <= 12n) several(...fine, n);
      else if (abs(times) > (k ? 8n : 1n)) alone();
      else several(1n, part, times);
    }
    // The sine of a long sum has a term for each combination of its parts, and there is nothing to gain from that.
    if (turns.reduce((t, [, , n]) => t * (n + 1), 1) > 400) return whole();
    let c = Frac.of(1n),
      s = Frac.of(0n);
    for (const [c1, s1, n] of turns) for (let i = 0; i < n; i++) [c, s] = [c.mul(c1).sub(s.mul(s1)), s.mul(c1).add(c.mul(s1))];
    return which === "cos" ? c : s;
  }
  pair(p, q) {
    // If the sine of an angle is h, its cosine is √(1 - h²).
    const back = p.size === 1 && poly.number(q) === 1n && [...p][0];
    const s = back && back[1] === 1n && /^\d+:1$/.test(back[0]) && this.symbols[+back[0].split(":")[0]];
    if (s?.kind === "asin" || s?.kind === "acos") {
      const other = this.sqrt(Frac.of(1n).sub(s.of.mul(s.of)));
      return s.kind === "asin" ? [other, s.of] : [s.of, other];
    }
    if (s?.kind === "angle") {
      const square = s.of.mul(s.of).add(s.and.mul(s.and)),
        far = this.sqrt(square);
      this.need("≠", square);
      return [s.of.div(far), s.and.div(far)];
    }
    const k = poly.key(p) + "/" + poly.key(q);
    const of = new Frac(p, q);
    return [this.symbol("cos " + k, { kind: "cos", of, mate: "sin " + k }), this.symbol("sin " + k, { kind: "sin", of, mate: "cos " + k })];
  }
  // e to the power of a sum is a product with one factor for each term.
  exp(x) {
    x = this.tidy(x);
    const d = poly.number(x.q);
    const one = (of) => this.symbol("exp" + poly.key(of.p) + "/" + poly.key(of.q), { kind: "exp", of, positive: true });
    if (d == null) return one(x);
    let out = Frac.of(1n);
    for (const [k, v] of x.p) {
      const g = gcd(v, d),
        times = v / g;
      const s = /^\d+:1$/.test(k) && this.symbols[+k.split(":")[0]];
      if (s?.kind === "ln" && d === g && abs(times) <= 12n) {
        out = out.mul(s.of.pow(Number(times)));
        continue;
      }
      out = out.mul(abs(times) > 8n ? one(new Frac(new Map([[k, v]]), poly.of(d))) : one(new Frac(new Map([[k, 1n]]), poly.of(d / g))).pow(Number(times)));
    }
    return out;
  }
  ln(x) {
    x = this.tidy(x);
    if (x.whole() === 1) return Frac.of(0n);
    // The logarithm of a power of e is the exponent.
    const [[k, v]] = x.p,
      d = poly.number(x.q),
      parts = k ? k.split(" ").map((s) => s.split(":").map(Number)) : [];
    if (x.p.size === 1 && d != null && parts.length && parts.every(([i]) => this.symbols[i].kind === "exp")) return parts.reduce((t, [i, n]) => t.add(this.symbols[i].of.mul(Frac.of(BigInt(n)))), this.ln(new Frac(poly.of(v), poly.of(d))));
    return this.symbol("ln" + poly.key(x.p) + "/" + poly.key(x.q), { kind: "ln", of: x });
  }
  asin(x) {
    return this.angled("asin", x);
  }
  acos(x) {
    return this.angled("acos", x);
  }
  angled(kind, x) {
    x = this.tidy(x);
    const t = this.known(x) ? Array.from({ length: 13 }, (_, i) => i - 6).find((t) => this.isZero(x.sub(this.exact(t)[1]))) : undefined;
    if (t !== undefined) return this.turns(kind === "asin" ? t : 6 - t);
    return this.symbol(kind + poly.key(x.p) + "/" + poly.key(x.q), { kind, of: x });
  }
  turns(t) {
    return this.pi.mul(Frac.of(BigInt(t))).div(Frac.of(12n));
  }
  // Whether f is finite and continuous in the box: nothing is divided by something that could be 0, and
  // there are no roots, logarithms or jumps.
  smooth(f, box, seen = new Set()) {
    const [lo, hi] = this.bounds(new Frac(f.q), box);
    if (!(lo > 0 || hi < 0)) return false;
    return [...f.p.keys(), ...f.q.keys()].flatMap((k) => (k ? k.split(" ").map((x) => +x.split(":")[0]) : [])).every((i) => {
      if (seen.has(i)) return true;
      seen.add(i);
      const s = this.symbols[i];
      if (s.kind === "root") return poly.number(s.inside) != null;
      return s.kind === "var" || s.kind === "pi" || (["cos", "sin", "exp"].includes(s.kind) && this.smooth(s.of, box, seen));
    });
  }
  // Whether x consists only of whole numbers and their roots.
  known(x) {
    const plain = (p) => [...p.keys()].every((k) => !k || k.split(" ").every((s) => ((s = this.symbols[+s.split(":")[0]]), s.kind === "root" && plain(s.inside))));
    return plain(x.p) && plain(x.q);
  }
  // An angle jumps from 180° to -180° when the point crosses the axis on the left. jumps says whether that
  // can happen, for the methods that use its rate of change.
  angle(x, y, jumps = true) {
    x = this.tidy(x);
    y = this.tidy(y);
    if (this.known(x) && this.known(y) && (x.p.size || y.p.size)) {
      const far = this.sqrt(x.mul(x).add(y.mul(y)));
      const t = Array.from({ length: 24 }, (_, i) => i - 11).find((t) => {
        const [c, s] = this.exact(((t % 24) + 24) % 24);
        return this.isZero(x.div(far).sub(c)) && this.isZero(y.div(far).sub(s));
      });
      if (t !== undefined) return this.turns(t);
    }
    return this.symbol("angle" + [x.p, x.q, y.p, y.q].map(poly.key).join("/"), { kind: "angle", of: x, and: y, jumps });
  }
  // The same expression with a value in place of one letter.
  at(f, i, v) {
    const known = new Map([[i, v]]);
    const worth = (j) => {
      if (known.has(j)) return known.get(j);
      const s = this.symbols[j];
      let r = new Frac(poly.sym(j));
      if (s.kind === "cos" || s.kind === "sin") r = this.trig(whole(s.of), s.kind);
      else if (["exp", "ln", "asin", "acos"].includes(s.kind)) r = this[s.kind](whole(s.of));
      else if (s.kind === "angle") r = this.angle(whole(s.of), whole(s.and), s.jumps);
      else if (s.kind === "root") r = this.sqrt(top(s.inside));
      else if (s.kind === "power") throw new Stuck("power");
      known.set(j, r);
      return r;
    };
    const top = (p) => {
      let t = Frac.of(0n);
      for (const [k, c] of p) {
        let m = Frac.of(c);
        for (const x of k ? k.split(" ") : []) {
          const [j, n] = x.split(":").map(Number);
          m = m.mul(worth(j).pow(n));
        }
        t = t.add(m);
      }
      return t;
    };
    const whole = (f) => top(f.p).div(top(f.q));
    return whole(f);
  }
  // Multiples of 15°.
  exact(t) {
    const one = Frac.of(1n), half = one.div(Frac.of(2n)), r2 = this.sqrt(Frac.of(2n)), r3 = this.sqrt(Frac.of(3n)), r6 = this.sqrt(Frac.of(6n)), four = Frac.of(4n);
    const table = [one, r6.add(r2).div(four), r3.mul(half), r2.mul(half), half, r6.sub(r2).div(four), Frac.of(0n)];
    const cos = (n) => {
      n = ((n % 24) + 24) % 24;
      if (n > 12) n = 24 - n;
      return n <= 6 ? table[n] : table[12 - n].neg();
    };
    return [cos(t), cos(t - 6)];
  }
  // Simplifies with √x·√x = x, sin² = 1 − cos² and √2·√3 = √6.
  tidy(f) {
    for (let round = 0; round < 40; round++) {
      const p = this.rewrite(f.p),
        q = this.rewrite(f.q);
      if (!p && !q) return f;
      f = (p || new Frac(f.p)).div(q || new Frac(f.q));
    }
    throw new Stuck("no end in sight");
  }
  rewrite(p) {
    let out = null;
    const keep = new Map();
    for (const [k, v] of p) {
      const parts = k ? k.split(" ").map((x) => x.split(":").map(Number)) : [];
      const hit = parts.find(([i, n]) => n >= 2 && (this.symbols[i].kind === "root" || this.symbols[i].kind === "sin"));
      const roots = hit ? [] : parts.filter(([i]) => this.symbols[i].kind === "root" && poly.number(this.symbols[i].inside) != null);
      if (!hit && roots.length < 2) {
        keep.set(k, v);
        continue;
      }
      let rest, by;
      if (hit) {
        const [i, n] = hit;
        const s = this.symbols[i];
        rest = parts.map(([j, m]) => (j === i ? [j, m % 2] : [j, m])).filter(([, m]) => m);
        by = s.kind === "root" ? new Frac(s.inside) : Frac.of(1n).sub(new Frac(poly.sym(this.byKey.get(s.mate))).pow(2));
        by = by.pow(Math.floor(n / 2));
      } else {
        const [[a], [b]] = roots;
        rest = parts.filter(([i]) => i !== a && i !== b);
        by = this.sqrt(new Frac(poly.mul(this.symbols[a].inside, this.symbols[b].inside)));
      }
      const term = new Frac(new Map([[rest.map(([i, n]) => i + ":" + n).join(" "), v]])).mul(by);
      out = out ? out.add(term) : term;
    }
    return out && (keep.size ? out.add(new Frac(keep)) : out);
  }
  isZero(f) {
    const p = this.tidy(f).p;
    if (!p.size) return true;
    return false;
  }
  // d/dt, given the derivatives of the symbols that change.
  rate(f, moves) {
    const d = (p) => {
      let out = Frac.of(0n);
      for (const [k, v] of p) {
        const parts = k ? k.split(" ").map((x) => x.split(":").map(Number)) : [];
        parts.forEach(([i, n], at) => {
          const r = this.rateOf(i, moves);
          if (!r.p.size) return;
          const rest = parts.map(([j, m], b) => (b === at ? [j, m - 1] : [j, m])).filter(([, m]) => m);
          out = out.add(new Frac(new Map([[rest.map(([j, m]) => j + ":" + m).join(" "), v * BigInt(n)]])).mul(r));
        });
      }
      return out;
    };
    const P = new Frac(f.p),
      Q = new Frac(f.q);
    return d(f.p).mul(Q).sub(P.mul(d(f.q))).div(Q.mul(Q));
  }
  rateOf(i, moves) {
    if (moves.has(i)) return moves.get(i);
    const s = this.symbols[i];
    const me = () => new Frac(poly.sym(i));
    let r = Frac.of(0n);
    if (s.kind === "root") r = this.rate(new Frac(s.inside), moves).div(me().mul(Frac.of(2n)));
    else if (s.kind === "cos") r = new Frac(poly.sym(this.byKey.get(s.mate))).neg().mul(this.rate(s.of, moves));
    else if (s.kind === "sin") r = new Frac(poly.sym(this.byKey.get(s.mate))).mul(this.rate(s.of, moves));
    else if (s.kind === "exp") r = me().mul(this.rate(s.of, moves));
    else if (s.kind === "ln") r = this.rate(s.of, moves).div(s.of);
    else if (s.kind === "asin" || s.kind === "acos") {
      r = this.rate(s.of, moves).div(this.sqrt(Frac.of(1n).sub(s.of.mul(s.of))));
      if (s.kind === "acos") r = r.neg();
    } else if (s.kind === "angle" && s.jumps && !this.jumps) throw new Stuck("a jump");
    else if (s.kind === "angle") r = s.of.mul(this.rate(s.and, moves)).sub(s.and.mul(this.rate(s.of, moves))).div(s.of.mul(s.of).add(s.and.mul(s.and)));
    else if (s.kind === "power") throw new Stuck("power");
    moves.set(i, r);
    return r;
  }
  // All symbols in f, and in them, and so on.
  inner(f, seen = new Set()) {
    for (const k of [...f.p.keys(), ...f.q.keys()])
      for (const x of k ? k.split(" ") : []) {
        const i = +x.split(":")[0];
        if (seen.has(i)) continue;
        seen.add(i);
        const s = this.symbols[i];
        for (const g of [s.of, s.and, s.inside && new Frac(s.inside)]) if (g) this.inner(g, seen);
      }
    return seen;
  }
  // ---- intervals ----
  // Two numbers with the value of f between them, for all values of the letters in the box. Every step is
  // rounded outward.
  bounds(f, box = this.box) {
    const r = f.rational();
    if (r) return fraction(...r);
    const memo = new Map();
    const of = (i) => {
      if (memo.has(i)) return memo.get(i);
      const s = this.symbols[i];
      let r;
      if (s.kind === "var" || s.kind === "letter") r = box.get(i) || this.box.get(i) || [-Infinity, Infinity];
      else if (s.kind === "pi") r = [3.141592653589793, 3.1415926535897936];
      else if (s.kind === "root") {
        const [a, b] = sum(s.inside);
        r = [a > 0 ? root(a)[0] : 0, b > 0 ? root(b)[1] : 0];
      } else if (s.kind === "cos") r = cosine(this.over(s.of, sum));
      else if (s.kind === "sin") {
        const [a, b] = this.over(s.of, sum);
        r = cosine([a - Math.PI / 2, b - Math.PI / 2]);
      } else if (s.kind === "exp" || s.kind === "power") {
        const [a, b] = this.over(s.of, sum).map((x) => (s.kind === "exp" ? Math.exp(x) : s.base ** x));
        r = [Math.max(0, below(a, 4 * LOOSE)), above(b, 4 * LOOSE)];
      } else if (s.kind === "ln") {
        const [a, b] = this.over(s.of, sum);
        r = [a > 0 ? below(Math.log(a), LOOSE) : -Infinity, above(Math.log(Math.max(0, b)), LOOSE)];
      } else if (s.kind === "asin" || s.kind === "acos") {
        const [a, b] = this.over(s.of, sum).map((x) => Math.min(1, Math.max(-1, x)));
        r = s.kind === "asin" ? [Math.asin(a) - LOOSE, Math.asin(b) + LOOSE] : [Math.acos(b) - LOOSE, Math.acos(a) + LOOSE];
      } else if (s.kind === "angle") {
        // If the box is on one side of the cut, the extreme angles are at its corners.
        const [a, b] = this.over(s.of, sum),
          [c, d] = this.over(s.and, sum),
          at = [[a, c], [a, d], [b, c], [b, d]].map(([x, y]) => Math.atan2(y, x));
        r = a > 0 || c > 0 || d < 0 ? [Math.min(...at) - LOOSE, Math.max(...at) + LOOSE] : [-3.1415926535897936, 3.1415926535897936];
      } else r = [-Infinity, Infinity];
      memo.set(i, r);
      return r;
    };
    const sum = (p) => {
      spend(2 * p.size);
      let lo = 0,
        hi = 0;
      for (let [t, parts] of termsOf(p)) {
        for (const [i, n] of parts) t = product(t, power(of(i), n));
        lo = plus(lo, t[0])[0];
        hi = plus(hi, t[1])[1];
      }
      return [lo, hi];
    };
    return this.over(f, sum);
  }
  over(f, sum) {
    const [a, b] = sum(f.p),
      [c, d] = sum(f.q);
    if (c <= 0 && d >= 0) return [-Infinity, Infinity];
    const all = [ratio(a, c), ratio(a, d), ratio(b, c), ratio(b, d)];
    return [Math.min(...all.map((x) => x[0])), Math.max(...all.map((x) => x[1]))];
  }
  // Which signs f can have in the box, from the least to the most. [0, 1] means 0 or more, and [1, 1] more than 0.
  sides(f, box = this.box) {
    const sign = (p) => {
      p = this.lighter(p);
      const n = poly.number(p);
      if (n != null) return n > 0n ? [1, 1] : n < 0n ? [-1, -1] : [0, 0];
      return this.bounds(new Frac(p), box).map(Math.sign);
    };
    const [a, b] = sign(f.p),
      [c, d] = sign(f.q);
    // A divisor is never 0 where f has a value.
    return c >= 0 ? [a, b] : d <= 0 ? [-b, -a] : !a && !b ? [0, 0] : [-1, 1];
  }
  // p without the exponentials that divide all of its terms. They are positive, so p keeps its sign. Bounds alone
  // can't tell e^-1000 from 0.
  lighter(p) {
    if (!p.size) return p;
    if (!this.lighters.has(p)) {
      const common = shared([p]).filter(([i]) => ["exp", "power"].includes(this.symbols[i].kind));
      this.lighters.set(p, without(p, common));
    }
    return this.lighters.get(p);
  }
}

// ------------------------------------------------------------------ rounding
// Each of these returns two floats with the exact result between them. The rounding error of a sum or a product
// is itself a float and can be computed (Knuth, Dekker), so if there is none, both are the result.
const LEAST = Number.MIN_VALUE,
  MOST = Number.MAX_VALUE,
  LOOSE = 1e-15; // for functions such as exp, whose last digits can be wrong
// A float below x. A result that is too large for a float is still finite, and one that is too small still isn't 0.
const below = (x, by = 2 ** -52) => (x === Infinity ? MOST : x - Math.max(LEAST, Math.abs(x) * by));
const above = (x, by) => -below(-x, by);
const rounded = (x, error) => [error >= 0 ? x : below(x), error <= 0 ? x : above(x)];
// The same if the sign is known.
const signed = (x, error, plus) => {
  const [a, b] = rounded(x, error);
  return plus ? [Math.max(0, a), b] : [a, Math.min(0, b)];
};
const plus = (a, b) => {
  const x = a + b,
    c = x - a;
  return rounded(x, a - (x - c) + (b - c));
};
const halves = (x) => {
  const c = 134217729 * x,
    high = c - (c - x);
  return [high, x - high];
};
function times(a, b) {
  // This includes 0 times infinity, because infinity is a bound and the numbers below it are finite.
  if (!a || !b) return [0, 0];
  const x = a * b,
    [p, q] = halves(a),
    [r, s] = halves(b);
  const fine = [a, b, x].every((x) => Math.abs(x) > 1e-290 && Math.abs(x) < 1e290);
  return signed(x, fine ? q * s - (x - p * r - q * r - p * s) : NaN, a > 0 === b > 0);
}
function ratio(a, b) {
  const x = a / b;
  if (!a || Number.isNaN(x)) return [0, 0];
  return signed(x, times(x, b).every((y) => y === a) ? 0 : NaN, a > 0 === b > 0);
}
function root(a) {
  const x = Math.sqrt(a);
  return signed(x, times(x, x).every((y) => y === a) ? 0 : NaN, true);
}
function product([a, b], [c, d]) {
  const all = [times(a, c), times(a, d), times(b, c), times(b, d)];
  return [Math.min(...all.map((x) => x[0])), Math.max(...all.map((x) => x[1]))];
}
function power([a, b], n) {
  if (n === 1) return [a, b];
  if (n % 2 === 0 && a < 0) [a, b] = b <= 0 ? [-b, -a] : [0, Math.max(-a, b)];
  const pow = (x, end) => {
    let y = x;
    for (let i = 1; i < n; i++) y = times(y, x)[end];
    return y;
  };
  return [a < 0 ? -pow(-a, 1) : pow(a, 0), b < 0 ? -pow(-b, 0) : pow(b, 1)];
}
// A whole number with any number of digits.
function whole(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return rounded(x, NaN);
  const error = n - BigInt(x);
  return rounded(x, error > 0n ? 1 : error < 0n ? -1 : 0);
}
// A fraction with any number of digits. Of long numbers, only the first 64 bits or so are used.
function fraction(p, q) {
  if (p < 0n) return fraction(-p, q).map((x) => -x).reverse();
  const cut = (n) => {
    const bits = Math.max(0, n.toString(16).length * 4 - 64),
      top = n >> BigInt(bits);
    return [whole(top)[0], whole(bits ? top + 1n : top)[1], bits];
  };
  const [a, b, i] = cut(p),
    [c, d, j] = cut(q),
    half = Math.trunc((i - j) / 2);
  const scaled = (x, end) => times(times(x, 2 ** half)[end], 2 ** (i - j - half))[end];
  return [scaled(ratio(a, d)[0], 0), scaled(ratio(b, c)[1], 1)];
}
function cosine([a, b]) {
  if (!(b - a < 2 * Math.PI)) return [-1, 1];
  const e = LOOSE * (1 + Math.max(Math.abs(a), Math.abs(b)));
  const has = (x) => Math.floor((b - x) / (2 * Math.PI)) >= Math.ceil((a - x) / (2 * Math.PI));
  const x = Math.cos(a),
    y = Math.cos(b);
  return [has(Math.PI) ? -1 : Math.max(-1, Math.min(x, y) - e), has(0) ? 1 : Math.min(1, Math.max(x, y) + e)];
}
