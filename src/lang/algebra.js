// Exact arithmetic for proofs: fractions of polynomials with whole-number coefficients. Roots, sines,
// cosines, π and other functions are symbols with their own rules.
export class Stuck extends Error {}

const abs = (n) => (n < 0n ? -n : n);
const gcd = (a, b) => {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
// A polynomial is a Map from a product of symbols, "2:1 5:3", to a whole number.
const join = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const m = new Map(a.split(" ").map((x) => x.split(":").map(Number)));
  for (const x of b.split(" ")) {
    const [i, p] = x.split(":").map(Number);
    m.set(i, (m.get(i) || 0) + p);
  }
  return [...m].sort((x, y) => x[0] - y[0]).map(([i, p]) => i + ":" + p).join(" ");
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

export class Frac {
  constructor(p, q = poly.of(1n)) {
    if (!q.size) throw new Stuck("division by zero");
    if (!p.size) {
      this.p = p;
      this.q = poly.of(1n);
      return;
    }
    let g = 0n;
    const [x, y] = [poly.number(p), poly.number(q)];
    if (x != null && y != null && abs(x) > HUGE && abs(y) > HUGE) g = 1n;
    else {
      for (const v of p.values()) g = gcd(g, v);
      for (const v of q.values()) g = gcd(g, v);
    }
    // Cancel each symbol that divides all the terms.
    {
      const all = [...p.keys(), ...q.keys()].map((k) => new Map(k ? k.split(" ").map((x) => x.split(":").map(Number)) : []));
      const common = new Map(all[0]);
      for (const m of all) for (const [i, n] of common) m.has(i) ? common.set(i, Math.min(n, m.get(i))) : common.delete(i);
      if (common.size) {
        const cut = [...common].map(([i, n]) => i + ":" + -n).join(" ");
        const strip = (a) => new Map([...a].map(([k, v]) => [join(k, cut).split(" ").filter((x) => !x.endsWith(":0")).join(" "), v]));
        p = strip(p);
        q = strip(q);
      }
    }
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
    if (!b.p.size) throw new Stuck("division by zero");
    return new Frac(poly.mul(this.p, b.q), poly.mul(this.q, b.p));
  }
  pow(n) {
    if (n < 0) return Frac.of(1n).div(this.pow(-n));
    // A plain fraction is already in its lowest terms.
    const x = this.rational();
    if (x && n > 1 && x[0] && n * (String(x[0]).length + String(x[1]).length) < 60000) return Object.assign(Object.create(Frac.prototype), { p: poly.of(x[0] ** BigInt(n)), q: poly.of(x[1] ** BigInt(n)) });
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
      some ||= new Set([...all.values()].map(([v, d]) => (abs(v) > 8n ? v + "/" + d : "1/" + d))).size > 1;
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
    // √(p/q) = √(pq)/q
    const inside = poly.mul(x.p, x.q);
    if (!inside.size) return Frac.of(0n);
    let g = 0n;
    for (const v of inside.values()) g = gcd(g, v);
    let out = 1n;
    for (let k = 2n; k * k <= g && k < 2000n; k++) while (g % (k * k) === 0n) (g /= k * k), (out *= k);
    const rest = new Map([...inside].map(([k, v]) => [k, v / (out * out)]));
    const n = poly.number(rest);
    if (n != null) {
      if (n < 0n) throw new Stuck("root of a negative number");
      const r = BigInt(Math.round(Math.sqrt(Number(n))));
      if (r * r === n) return new Frac(poly.of(out * r), x.q);
    }
    // The square of a symbol that is known not to be negative.
    if (rest.size === 1) {
      const [[k, v]] = rest;
      const parts = k.split(" ").map((p) => p.split(":").map(Number));
      if (v === 1n && parts.every(([i, p]) => p % 2 === 0 && this.symbols[i].positive)) return new Frac(new Map([[parts.map(([i, p]) => i + ":" + p / 2).join(" "), out]]), x.q);
    }
    const r = this.symbol("√" + poly.key(rest), { kind: "root", inside: rest, positive: true });
    return r.mul(new Frac(poly.of(out), x.q));
  }
  // cos and sin of an angle that is a sum of whole multiples of symbols and fractions of π.
  trig(x, which) {
    x = this.tidy(x);
    const d = poly.number(x.q);
    if (d == null) return this.pair(x.p, x.q)[which === "cos" ? 0 : 1];
    const pi = this.pi && this.byKey.get("π") + ":1";
    let c = Frac.of(1n),
      s = Frac.of(0n);
    const turn = (c1, s1) => ([c, s] = [c.mul(c1).sub(s.mul(s1)), s.mul(c1).add(c.mul(s1))]);
    for (const [k, v] of x.p) {
      if (k === pi) {
        // An exact fraction of a turn.
        let t = (v * 12n) / d;
        if (t * d !== v * 12n) {
          turn(...this.pair(new Map([[k, v]]), poly.of(d)));
          continue;
        }
        t = ((t % 24n) + 24n) % 24n;
        turn(...this.exact(Number(t)));
        continue;
      }
      const g = gcd(v, d),
        times = v / g,
        part = d / g;
      if (!this.angles.has(k)) this.angles.set(k, new Map());
      this.angles.get(k).set(abs(times) + "/" + part, [abs(times), part]);
      const fine = this.grain?.get(k);
      if (fine) {
        const n = (times * fine[1]) / (part * fine[0]);
        if (n * part * fine[0] === times * fine[1] && abs(n) <= 12n) {
          const [c1, s1] = this.pair(new Map([[k, fine[0]]]), poly.of(fine[1]));
          for (let i = 0n; i < abs(n); i++) turn(c1, n < 0n ? s1.neg() : s1);
          continue;
        }
      }
      if (abs(times) > 8n) {
        turn(...this.pair(new Map([[k, v]]), poly.of(d)));
        continue;
      }
      const [c1, s1] = this.pair(new Map([[k, 1n]]), poly.of(part));
      for (let i = 0n; i < abs(times); i++) turn(c1, times < 0n ? s1.neg() : s1);
    }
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
      const far = this.sqrt(s.of.mul(s.of).add(s.and.mul(s.and)));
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
    } else if (s.kind === "angle" && s.jumps && this.careful) throw new Stuck("a jump");
    else if (s.kind === "angle") r = s.of.mul(this.rate(s.and, moves)).sub(s.and.mul(this.rate(s.of, moves))).div(s.of.mul(s.of).add(s.and.mul(s.and)));
    else if (s.kind === "power") throw new Stuck("power");
    moves.set(i, r);
    return r;
  }
  // ---- intervals ----
  bounds(f, box) {
    const exact = f.rational();
    if (exact) return near(...exact);
    const memo = new Map();
    const of = (i) => {
      if (memo.has(i)) return memo.get(i);
      const s = this.symbols[i];
      let r;
      if (s.kind === "var") r = box.get(i) || [-Infinity, Infinity];
      else if (s.kind === "pi") r = [3.141592653589793, 3.1415926535897936];
      else if (s.kind === "root") {
        const [a, b] = sum(s.inside);
        r = [Math.sqrt(Math.max(0, a)) * (1 - 1e-15), Math.sqrt(Math.max(0, b)) * (1 + 1e-15)];
      } else if (s.kind === "cos") r = cosine(this.boundsWith(s.of, sum));
      else if (s.kind === "sin") {
        const [a, b] = this.boundsWith(s.of, sum);
        r = cosine([a - Math.PI / 2, b - Math.PI / 2]);
      } else if (s.kind === "exp") {
        const [a, b] = this.boundsWith(s.of, sum);
        r = [Math.exp(a) * (1 - 1e-15), Math.exp(b) * (1 + 1e-15)];
      } else if (s.kind === "ln") {
        const [a, b] = this.boundsWith(s.of, sum),
          f = (x, way) => (x > 0 ? Math.log(x) + way * 1e-15 * (1 + Math.abs(Math.log(x))) : -Infinity);
        r = [f(a, -1), f(b, 1)];
      } else if (s.kind === "asin" || s.kind === "acos") {
        const [a, b] = this.boundsWith(s.of, sum).map((x) => Math.min(1, Math.max(-1, x))),
          e = 1e-15;
        r = s.kind === "asin" ? [Math.asin(a) - e, Math.asin(b) + e] : [Math.acos(b) - e, Math.acos(a) + e];
      } else if (s.kind === "angle") {
        // If the box is on one side of the cut, the extreme angles are at its corners.
        const [a, b] = this.boundsWith(s.of, sum),
          [c, d] = this.boundsWith(s.and, sum),
          at = [[a, c], [a, d], [b, c], [b, d]].map(([x, y]) => Math.atan2(y, x));
        r = a > 0 || c > 0 || d < 0 ? [Math.min(...at) - 1e-15, Math.max(...at) + 1e-15] : [-3.1415926535897936, 3.1415926535897936];
      }
      else if (s.kind === "power") {
        const [a, b] = this.boundsWith(s.of, sum);
        r = [s.base ** a * (1 - 1e-15), s.base ** b * (1 + 1e-15)];
      } else r = [-Infinity, Infinity];
      memo.set(i, r);
      return r;
    };
    const sum = (p) => {
      let lo = 0,
        hi = 0;
      for (const [k, v] of p) {
        // Products of small whole numbers aren't rounded. The bounds of anything else are widened slightly.
        const exact = Number.isSafeInteger;
        let a = Number(v),
          b = a,
          A = exact(a),
          B = A;
        for (const x of k ? k.split(" ") : []) {
          const [i, n] = x.split(":").map(Number);
          const [c, d] = power(of(i), n);
          const all = [[a, A, c], [a, A, d], [b, B, c], [b, B, d]].map(([x, X, y]) => [Number.isNaN(x * y) ? 0 : x * y, X && exact(y) && exact(x * y)]);
          [a, A] = all.reduce((p, q) => (q[0] < p[0] || (q[0] === p[0] && !q[1]) ? q : p));
          [b, B] = all.reduce((p, q) => (q[0] > p[0] || (q[0] === p[0] && !q[1]) ? q : p));
        }
        const e = 1e-15 * Math.max(Math.abs(a), Math.abs(b));
        lo += A ? a : a - e;
        hi += B ? b : b + e;
      }
      return [lo, hi];
    };
    // A letter on its own has exactly the bounds of its range.
    const [[k, v]] = f.p;
    if (f.p.size === 1 && v === 1n && poly.number(f.q) === 1n && /^\d+:1$/.test(k)) return of(+k.split(":")[0]);
    return this.boundsWith(f, sum);
  }
  boundsWith(f, sum) {
    const [a, b] = sum(f.p),
      [c, d] = sum(f.q);
    if (c <= 0 && d >= 0) return [-Infinity, Infinity];
    const all = [a / c, a / d, b / c, b / d],
      lo = Math.min(...all),
      hi = Math.max(...all);
    return [lo - 4e-16 * Math.abs(lo), hi + 4e-16 * Math.abs(hi)];
  }
}
const power = ([a, b], n) => {
  if (n % 2) return [a ** n, b ** n];
  const x = a ** n,
    y = b ** n;
  return a <= 0 && b >= 0 ? [0, Math.max(x, y)] : [Math.min(x, y), Math.max(x, y)];
};
// Bounds for a fraction as floating-point numbers, however many digits it has. The sign is exact.
function near(p, q) {
  if (!p) return [0, 0];
  const top = (n) => {
    const bits = Math.max(0, abs(n).toString(16).length * 4 - 64);
    return [Number(n >> BigInt(bits)), bits];
  };
  const [x, i] = top(p),
    [y, j] = top(q);
  const v = Math.max(Math.abs(x / y) * 2 ** (i - j), 5e-324);
  const [a, b] = [v * (1 - 1e-15), v * (1 + 1e-15)];
  return x / y > 0 ? [a, b] : [-b, -a];
}
function cosine([a, b]) {
  if (!(b - a < 2 * Math.PI)) return [-1, 1];
  const e = 1e-15;
  const has = (x) => Math.floor((b - x) / (2 * Math.PI)) >= Math.ceil((a - x) / (2 * Math.PI));
  const x = Math.cos(a),
    y = Math.cos(b);
  return [has(Math.PI) ? -1 : Math.max(-1, Math.min(x, y) - e), has(0) ? 1 : Math.min(1, Math.max(x, y) + e)];
}
