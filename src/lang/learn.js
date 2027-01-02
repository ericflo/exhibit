// ∇f(x) is the slope of f at x, in the shape of x. This file also has flows whose state is a structure.
//
// Automatic differentiation. On the CPU, a number whose slope is needed is a place on a tape
// (tape.js), and the tape is read backwards at the end. On the GPU it is a vec4 with the value and
// its derivatives in x, y and z (SLOPES in shaders.js). The arithmetic below is written once for both.
import { Compiler, float, numberOf } from "./check.js";
import { STD } from "./std.js";
import { BOOL, NUM, describe, dmul, list, num, rec, umul, vecT } from "./types.js";

const P = Compiler.prototype;
const inside = (f) => (t) => (t.k === "list" ? list(inside(f)(t.of)) : t.k === "rec" ? rec(Object.fromEntries(Object.entries(t.f).map(([k, x]) => [k, inside(f)(x)]))) : t.k === "num" || t.k === "vec" ? f(t) : t);
export const traced = inside((t) => ({ ...t, ad: true }));
const plain = inside(({ ad, ...t }) => t);
const numbers = (t) => t.k === "num" || t.k === "vec" || (t.k === "list" && numbers(t.of)) || (t.k === "rec" && Object.values(t.f).every(numbers));
export const isTraced = (t) => !!t && (!!t.ad || ((t.k === "list" || t.k === "range") && isTraced(t.of)) || (t.k === "rec" && Object.values(t.f).some(isTraced)));
// One arithmetic operation on such numbers.
const step = (S, op, ...xs) => (S.gl ? `s_${op}(${xs.join(", ")})` : `R.tape.${op}(${xs.join(", ")})`);

P.x_grad = function (n, S) {
  const f = this.ev(n.a, S);
  if (f.t.k !== "fn" || f.t.std) this.fail(n.a, "∇ needs a function that is defined in the program.", "For example: ∇loss(w)");
  // ∇f without an argument is a function too, as in plot(∇f, 0..3).
  const def = (f.t.def.slope ||= {
    uid: ++this.ids, name: "∇" + f.t.def.name, scope: S, inst: new Map(), node: n,
    clauses: [{ params: [{ k: "pname", name: "x", s: n.s, e: n.e }], node: n, body: { k: "call", s: n.s, e: n.e, id: n.id, fn: { k: "ready", val: { t: { k: "fn", grad: f }, dyn: false }, s: n.s, e: n.e }, args: [{ a: { k: "name", name: "x", s: n.s, e: n.e } }] } }],
  });
  return { t: { k: "fn", def, grad: f }, dyn: false };
};
P.gradCall = function (g, n, S) {
  const f = g.t.grad,
    def = f.t.def;
  if (n.args.length !== 1) this.fail(n, "∇ differentiates with respect to one thing at a time.");
  const x = this.one(n.args[0].a, S);
  if (!numbers(x.t)) this.fail(n.args[0].a, `Slopes are taken with respect to numbers, and this is ${describe(x.t)}.`);
  if (isTraced(x.t)) this.fail(n, "This is the derivative of a derivative, which isn’t supported yet.");
  const over = (ret) => inside((t) => ({ ...t, d: dmul(ret.d === "*" ? "" : ret.d, t.d === "*" ? "" : t.d, -1), u: "", tint: "" }))(x.t);
  const number = (t) => t.k !== "num" && this.fail(n, `∇ needs a function that gives one number, and this gives ${describe(t)}.`);
  if ((S.gl || this.reads) && this.isField(def)) return this.gradField(def, x, over, number, n, S);
  if (!S.gl) {
    const inst = this.instantiate(def, [traced(x.t)], n);
    number(inst.ret);
    return this.bind(this.val(over(inst.ret), inst.ret.ad ? `R.tape.slope(${f.param ? this.handed(f, inst) : inst.name}, ${this.js(x)})` : `R.tree1(${this.js(x)}, () => 0)`, x.dyn || inst.dyn), S);
  }
  if (x.t.k !== "num" && !(x.t.k === "vec" && x.t.n <= 3)) this.fail(n.args[0].a, `In code that runs for every pixel, ∇ differentiates with respect to a number or a point, and this is ${describe(x.t)}.`);
  const at = this.bind(x, S);
  const parts = x.t.k === "num" ? [this.js(at)] : this.coords(at);
  const c = parts.map((e, i) => `vec4(${e}, ${[0, 1, 2].map((k) => (k === i ? "1." : "0.")).join(", ")})`);
  const start = this.bind(x.t.k === "num" ? { t: traced(x.t), e: c[0], dyn: true, gl: true } : { t: traced(x.t), e: null, c, dyn: true, gl: true }, S);
  const r = this.settle(this.apply({ t: { k: "fn", def } }, [start], n, S), n, S);
  number(r.t);
  const t = over(r.t);
  if (!r.t.ad) return this.val(t, t.k === "num" ? "0." : `vec${t.n}(0.)`, false, { gl: true });
  const e = this.js(this.bind(r, S));
  return this.val(t, `${e}.${t.k === "num" ? "y" : t.n === 2 ? "yz" : "yzw"}`, true, { gl: true });
};
// A running field is a grid of numbers, so its slope is the difference between neighboring cells.
P.gradField = function (def, x, over, number, n, S) {
  if (x.t.k !== "vec" || x.t.n !== 2) this.fail(n, `${def.name} is a function of a point, so take its gradient at a point.`);
  const at = this.bind(x, S),
    [a, b] = this.coords(at);
  const h = "0.00555555";
  const read = (p, q) => {
    const v = this.apply({ t: { k: "fn", def } }, [this.val(plain(x.t), S.gl ? `vec2(${p}, ${q})` : null, true, S.gl ? { gl: true } : { c: [p, q] })], n, S);
    number(v.t);
    return v;
  };
  const by = (lo, hi) => `((${this.js(hi)} - ${this.js(lo)}) / ${2 * +h})`;
  const ends = [read(`${a} - ${h}`, b), read(`${a} + ${h}`, b), read(a, `${b} - ${h}`), read(a, `${b} + ${h}`)];
  const c = [by(ends[0], ends[1]), by(ends[2], ends[3])];
  return S.gl ? this.val(over(ends[0].t), `vec2(${c.join(", ")})`, true, { gl: true }) : this.val(over(ends[0].t), null, true, { c });
};

// A field read at a point whose slope is needed.
P.followField = function (def, [p], n, S) {
  const at = this.bind(p, S),
    fixed = this.bind(this.worth(at, S), S);
  const number = (t) => t.k !== "num" && this.fail(n, `Can’t differentiate through ${def.name} yet, because it gives ${describe(t)}.`);
  const v = this.apply({ t: { k: "fn", def } }, [fixed], n, S);
  number(v.t);
  const g = this.bind(this.gradField(def, fixed, () => vecT(2), number, n, S), S);
  return { t: { ...v.t, ad: true }, e: step(S, "link", this.js(v), ...this.coords(g), ...this.coords(at)), dyn: true, gl: S.gl };
};

// ------------------------------------------------------------------ traced and plain numbers
// Gives a value the type of the place where it's stored. A plain number becomes a traced one with slope 0.
P.lift = function (v, t, S, n) {
  if (t.k === "pick" && v.t.k === "fn") return this.val(t, numberOf(v.t), false);
  v = this.drawn(v, t, n || this.ast, S);
  if (S.gl && t.sheer && v.t.k === "color" && !v.t.sheer) return { ...v, t, e: `vec4(${this.js(v)}, 1.)` };
  if (!isTraced(t) || v.t.k === "never") return v;
  const c = (e) => step(S, "c", e);
  if (v.f) return { ...v, t, f: Object.fromEntries(Object.entries(v.f).map(([k, x]) => [k, t.f[k] ? this.lift(x, t.f[k], S) : x])) };
  if (t.k === "num") return v.t.ad ? v : { ...v, t: { ...v.t, ad: true }, e: c(this.js(v)), lit: undefined };
  if (t.k === "vec") return v.t.ad ? v : { ...v, t: { ...v.t, ad: true }, e: null, c: this.coords(v).map(c) };
  const code = (from, to, e) => {
    if (!isTraced(to) || from.k === "never") return e;
    if (to.k === "num" || to.k === "vec") return from.ad ? e : `R.tape.lift(${e})`;
    if (to.k === "list") return `${e}.map((x) => ${code(from.of, to.of, "x")})`;
    return `((o) => ({ ...o, ${Object.keys(to.f).map((k) => `${JSON.stringify(k)}: ${code(from.f[k], to.f[k], `o[${JSON.stringify(k)}]`)}`).join(", ")} }))(${e})`;
  };
  return { ...v, t, e: code(v.t, t, this.js(v)) };
};
// The plain values of traced numbers, for comparing, counting and printing.
P.worth = function (v, S) {
  if (!isTraced(v.t)) return v;
  this.weighed = (this.weighed || 0) + 1;
  const t = plain(v.t);
  const one = (e) => (S?.gl || v.gl ? `${e}.x` : `R.tape.V[${e}]`);
  if (t.k === "num") return this.val(t, one(this.js(v)), true, { gl: v.gl });
  if (t.k === "vec") return v.gl ? this.val(t, `vec${t.n}(${this.coords(v).map(one).join(", ")})`, true, { gl: true }) : this.val(t, null, true, { c: this.coords(v).map(one) });
  return this.val(t, `R.tree1(${this.js(v)}, (i) => R.tape.V[i])`, true);
};
P.step = step;
P.countable = numbers;
P.fixed = function (v, n, what) {
  return isTraced(v.t) ? this.fail(n, `Can’t differentiate through ${what} yet.`) : v;
};

// ------------------------------------------------------------------ arithmetic
P.adArith = function (op, a, b, n, S) {
  // The type of the result, and the type errors, are the same as for plain numbers.
  const { t } = this.arith(op, { ...a, t: plain(a.t) }, { ...b, t: plain(b.t) }, n, { ...S, out: { lines: [] } });
  const go = (op, ...xs) => step(S, op, ...xs);
  const one = (op, x, ax, y, ay) => {
    if (ax && ay) return go({ "+": "add", "-": "sub", "*": "mul", "/": "div", mod: "mod" }[op], x, y);
    if (op === "mod") return ax ? go("mod", x, go("c", y)) : go("mod", go("c", x), y);
    if (!ax && !ay) return go("c", `(${x} ${op} ${y})`);
    if (op === "+") return ax ? go("addc", x, y) : go("addc", y, x);
    if (op === "-") return ax ? go("addc", x, `-(${y})`) : go("addc", go("mulc", y, S.gl ? "-1." : "-1"), x);
    if (op === "*") return ax ? go("mulc", x, y) : go("mulc", y, x);
    return ax ? go("mulc", x, `${S.gl ? "1." : "1"} / (${y})`) : go("cdiv", x, y);
  };
  const dyn = a.dyn || b.dyn;
  const mk = (e) => ({ t: { ...t, ad: true }, e, dyn, gl: S.gl });
  const vec = (c) => ({ t: { ...t, ad: true }, c, e: null, dyn, gl: S.gl });
  const plus = (p, q) => go("add", p, q);
  if (a.t.k === "num" && b.t.k === "num") return mk(one(op === "·" || op === "×" ? "*" : op, this.js(a), a.t.ad, this.js(b), b.t.ad));
  if (a.t.k === "vec" && b.t.k === "num") {
    const y = this.js(this.bind(b, S));
    return vec(this.coords(a).map((x) => one(op, x, a.t.ad, y, b.t.ad)));
  }
  if (a.t.k === "num" && b.t.k === "vec") return this.adArith(op, b, a, { ...n, a: n.b, b: n.a }, S);
  if (a.t.k === "vec" && b.t.k === "vec") {
    const each = ["+", "-", "mod"].includes(op),
      x = this.coords(each ? a : this.bind(a, S)),
      y = this.coords(each ? b : this.bind(b, S));
    const times = (i, j) => one("*", x[i], a.t.ad, y[j], b.t.ad);
    if (each) return vec(x.map((p, i) => one(op, p, a.t.ad, y[i], b.t.ad)));
    if (op === "·") return mk(x.map((_, i) => times(i, i)).reduce(plus));
    if (a.t.n === 2) return mk(go("sub", times(0, 1), times(1, 0)));
    return vec([0, 1, 2].map((i) => go("sub", times((i + 1) % 3, (i + 2) % 3), times((i + 2) % 3, (i + 1) % 3))));
  }
  return this.fail(n, "Can’t differentiate this yet.");
};
const arith = P.arith;
P.arith = function (op, a, b, n, S) {
  const flat = (t) => t.k === "num" || t.k === "vec";
  if ((a.t.ad || b.t.ad) && flat(a.t) && flat(b.t)) return this.adArith(op, a, b, n, S);
  return arith.call(this, op, a, b, n, S);
};
const mapNum = P.mapNum;
P.mapNum = function (v, f, n) {
  const minus = (e) => step(v, "mulc", e, v.gl ? "-1." : "-1");
  if (v.t.ad) return v.t.k === "num" ? { ...v, e: minus(this.js(v)) } : { ...v, e: null, c: this.coords(v).map(minus) };
  if ((v.t.k === "list" || v.t.k === "rec") && numbers(v.t)) {
    if (isTraced(v.t)) (v = this.lift(v, traced(v.t), v)), (v = { ...v, f: undefined, e: this.js(v) });
    return this.val(v.t, `R.tree1(${this.js(v)}, (x) => ${isTraced(v.t) ? "R.tape.mulc(x, -1)" : "-x"})`, v.dyn);
  }
  return mapNum.call(this, v, f, n);
};
const power = P.power;
P.power = function (a, p, S) {
  if (!a.t.ad) return power.call(this, a, p, S);
  const { t } = power.call(this, { ...a, t: plain(a.t) }, p, { ...S, out: { lines: [] } });
  return { t: { ...t, ad: true }, e: step(S, "pow", this.js(a), S.gl ? float(String(p)) : p), dyn: a.dyn, gl: S.gl };
};
const xpow = P.x_pow;
P.x_pow = function (n, S) {
  if (!n.b) return xpow.call(this, n, S);
  const a = this.one(n.a, S),
    b = this.one(n.b, S);
  const ready = (v, at) => ({ k: "ready", val: { ...v, t: plain(v.t) }, s: at.s, e: at.e });
  if (!a.t.ad && !b.t.ad) return xpow.call(this, { ...n, a: { ...ready(a, n.a), val: a }, b: { ...ready(b, n.b), val: b } }, S);
  if (a.t.ad && Number.isInteger(b.lit) && Math.abs(b.lit) <= 8 && b.lit) return this.power(a, b.lit, S);
  const { t } = xpow.call(this, { ...n, a: ready(a, n.a), b: ready(b, n.b) }, { ...S, out: { lines: [] } });
  const [x, y] = [a, b].map((v) => this.js(this.lift(v, traced(v.t), S)));
  return { t: { ...t, ad: true }, e: step(S, "raise", x, y), dyn: a.dyn || b.dyn, gl: S.gl };
};
for (const k of ["x_sqrt", "x_norm"]) {
  const was = P[k];
  P[k] = function (n, S) {
    const v = this.one(n.a, S);
    const ready = (val) => ({ ...n, a: { k: "ready", val, s: n.a.s, e: n.a.e } });
    if (!v.t.ad) return was.call(this, ready(v), S);
    const { t } = was.call(this, ready({ ...v, t: plain(v.t) }), { ...S, out: { lines: [] } });
    const mk = (e) => ({ t: { ...t, ad: true }, e, dyn: v.dyn, gl: S.gl });
    if (v.t.k === "num") return mk(step(S, k === "x_sqrt" ? "sqrt" : "abs", this.js(v)));
    return mk(step(S, "sqrt", this.coords(this.bind(v, S)).map((c) => step(S, "pow", c, S.gl ? "2." : 2)).reduce((a, b) => step(S, "add", a, b))));
  };
}

// ------------------------------------------------------------------ the library
// The derivative of each library function. Functions that only move or inspect values are marked in
// std.js.
const RULES = {
  angle: (s, { p }) => s("angle", p.c[1], p.c[0]),
  clamp: (s, { x, low, high }) => s("min", s("max", x.e, low.e), high.e),
  smooth: (s, { x, from, to }) => s("smooth", x.e, from ? from.e : s("c", s.n(0)), to ? to.e : s("c", s.n(1))),
  mix: (s, { a, b, k }, S) => {
    if (k) return a.c ? a.c.map((x, i) => s("mix", x, b.c[i], k.e)) : s("mix", a.e, b.e, k.e);
    // mix(xs, 2.5): between two items the slope is the difference of the two, and outside of the list it is 0.
    if (S.gl || a.of !== "num") return null;
    const at = s.tmp();
    S.out.lines.push(`const ${at} = R.amid(${a.e}, ${s.worth(b.e)});`);
    return s("mix", `${a.e}[${at}[0]]`, `${a.e}[${at}[1]]`, s("min", s("max", s("sub", b.e, s("c", `${at}[0] + 1`)), s("c", 0)), s("c", 1)));
  },
  noise: (s, { p }) => s("noise", ...[0, 1, 2].map((i) => (p.c ? p.c[i] : i ? null : p.e) ?? s("c", s.n(0)))),
  polar: (s, { r, angle, up }) => {
    const flat = up ? s("mul", r.e, s("cos", up.e)) : r.e;
    return [s("mul", flat, s("cos", angle.e)), s("mul", flat, s("sin", angle.e)), ...(up ? [s("mul", r.e, s("sin", up.e))] : [])];
  },
  unit: (s, { p }) => p.c.map((x) => s("div", x, s("far", ...p.c, ...(p.c.length < 3 ? [s("c", s.n(0))] : [])))),
  turn: (s, { p, angle }) => {
    const [x, y, z] = p.c,
      C = s("cos", angle.e),
      N = s("sin", angle.e);
    const both = (op, a, b, c, d) => s(op, s("mul", a, b), s("mul", c, d));
    return [both("sub", x, C, y, N), both("add", x, N, y, C), ...(z ? [z] : [])];
  },
};
for (const name of ["sin", "cos", "tan", "asin", "acos", "exp", "tanh"]) RULES[name] = (s, { x }) => s(name, x.e);
RULES.ln = (s, { x }) => s("log", x.e);
// A rounded number has slope 0 between its jumps.
for (const name of ["floor", "ceil", "round", "sign"])
  RULES[name] = (s, { x, to }, S) => {
    const f = (e) => (!S.gl ? `Math.${name}(${e})` : name === "round" ? `floor(${e} + .5)` : `${name}(${e})`),
      one = (e) => s("c", to ? `${s.worth(to.e)} * ${f(`${s.worth(e)} / ${s.worth(to.e)}`)}` : f(s.worth(e)));
    return x.c ? x.c.map(one) : one(x.e);
  };
RULES.chance = (s, { k, nth }, S) => {
  const c = (k.c ?? [k.e]).map(s.worth);
  while (c.length < 3) c.push(S.gl ? "0." : "0");
  if (nth) c[2] += ` + 101. * ${s.worth(nth.e)}`;
  return s("c", S.gl ? `chance(vec3(${c.join(", ")}))` : `R.chance(${c.join(", ")})`);
};

P.slopeStd = function (f, args, n, S) {
  const rule = RULES[f.name];
  if (!rule) this.fail(n, `Can’t differentiate through ${f.name} yet.`);
  const each = (g) => Object.fromEntries(Object.entries(args).map(([k, v]) => [k, v && g(v)]));
  const t = f.make(this, { ...S, out: { lines: [] } }, n, each((v) => ({ ...v, t: plain(v.t) }))).t;
  const s = (op, ...xs) => step(S, op, ...xs);
  s.n = (x) => (S.gl ? float(String(x)) : x);
  s.worth = (e) => (S.gl ? `${e}.x` : `R.tape.V[${e}]`);
  s.tmp = () => this.tmp();
  const up = each((v) => {
    if (!numbers(v.t)) this.fail(n, `Can’t differentiate through ${f.name} yet.`);
    const b = this.bind(this.lift(this.settle(v, n, S), traced(v.t), S), S);
    return b.t.k === "vec" ? { c: this.coords(b) } : { e: this.js(b), of: b.t.of?.k };
  });
  const r = rule(s, up, S);
  if (!r) this.fail(n, `Can’t differentiate through this ${f.name} yet.`);
  const dyn = Object.values(args).some((v) => v?.dyn);
  return { t: { ...t, ad: true }, ...(Array.isArray(r) ? { e: null, c: r } : { e: r }), dyn, gl: S.gl };
};
// Called by callStd after the inputs have been checked.
P.viaSlope = function (f, args, n, S) {
  const some = Object.values(args).some((v) => v && isTraced(v.t));
  if (!some) return null;
  if (f.moves) {
    for (const p of f.params) if (p.kind === "plain" && args[p.name]) args[p.name] = this.worth(args[p.name], S);
    return null;
  }
  return this.slopeStd(f, args, n, S);
};

// Structures of the same shape can be added and subtracted, and any structure can be scaled.
P.algebra = function (op, a, b, n, S) {
  if (S.gl) return null;
  const tree = (t) => (t.k === "list" || t.k === "rec") && numbers(t);
  const alike = (x, y) => x.k === y.k && (x.k === "num" ? this.sameDim(x.d, y.d) : x.k === "vec" ? x.n === y.n && this.sameDim(x.d, y.d) : x.k === "list" ? alike(x.of, y.of) : Object.keys(x.f).length === Object.keys(y.f).length && Object.keys(x.f).every((k) => y.f[k] && alike(x.f[k], y.f[k])));
  const followed = (isTraced(a.t) || isTraced(b?.t)) && numbers(a.t) && (typeof b !== "object" || numbers(b.t));
  if (followed && typeof b === "object") (a = this.lift(a, traced(a.t), S)), (b = this.lift(b, traced(b.t), S));
  const A = a.t,
    B = b.t;
  if ((op === "+" || op === "-") && tree(A) && tree(B)) {
    if (!alike(A, B)) this.fail(n, "Only things of the same shape can be added.");
    return this.val(A, `R.tree2(${this.js(a)}, ${this.js(b)}, ${followed ? `R.tape.${op === "+" ? "add" : "sub"}` : `(x, y) => x ${op} y`})`, a.dyn || b.dyn);
  }
  if ((op === "*" || op === "/") && tree(A) && B.k === "num") {
    const k = this.bind(b, S);
    const by = inside((t) => ({ ...t, d: dmul(t.d, B.d, op === "/" ? -1 : 1), u: umul(t.u, B.u, op === "/" ? -1 : 1) }));
    return this.val(by(A), `R.tree1(${this.js(a)}, (x) => ${followed ? `R.tape.${op === "/" ? "div" : "mul"}(x, ${this.js(k)})` : `x ${op} ${this.js(k)}`})`, a.dyn || b.dyn);
  }
  if (op === "*" && A.k === "num" && tree(B)) return this.algebra(op, b, a, n, S);
  return null;
};

// ------------------------------------------------------------------ flows of a structure
P.flowWhole = function (n, S, from, name) {
  const eq2 = n.body.defs.find((d) => d.name === name + "''"),
    eq1 = n.body.defs.find((d) => d.name === name + "'");
  const eq = eq2 || eq1;
  if (!numbers(from.t)) this.fail(n.from, "Only things made of numbers can flow.");
  const uses = new Map();
  this.trackers.push(uses);
  const out = { lines: [] };
  const bound = [[name, this.val(from.t, "w", false)], ...(eq2 ? [[name + "'", this.val(from.t, "v", false)]] : [])];
  const inner = this.flowScope(n, (uses.home = this.scope(S, S)), out, bound);
  const e = this.one(eq.a, inner);
  if (e.t.k !== from.t.k) this.fail(eq, `${name} is ${describe(from.t)}, so its rate of change should be too, but this is ${describe(e.t)}.`);
  this.trackers.pop();
  const src = this.js(this.bind(from, S));
  for (const [k, v] of uses) this.used(k, v);
  const caught = [...uses.values()];
  const sig = this.signature(uses);
  const moves = caught.some((v) => v.t.k === "flow" || (v.t.k === "never" && v.dyn)) ? "live: true, " : "";
  const spec = `(() => { const like = ${src}, s = R.flat(like), m = s.length; return { ${moves}like, m, n: ${eq2 ? "2 * m" : "m"}, s: ${eq2 ? "s.concat(s.map(() => 0))" : "s"}, sub: 1, events: [], keeps: [],
    d: (s, d) => { const at = { i: 0 }; const w = R.unflat(like, s, at); ${eq2 ? "const v = R.unflat(like, s, at);" : ""}
      ${out.lines.join("\n")}
      const e = R.flat(${this.js(e)});
      ${eq2 ? "for (let i = 0; i < m; i++) d[i] = s[m + i], d[m + i] = e[i];" : "for (let i = 0; i < m; i++) d[i] = e[i];"} } }; })()`;
  const t = { k: "flow", uid: n.id, whole: from.t, tau: "" },
    // In a film it is asked for in every frame, and then its first state has to be the same object each time.
    dyn = caught.some((v) => v.dyn) || from.dyn || (!!this.filming && src === this.js(from));
  return this.bind(this.val(t, `R.flow(${n.id}, [${sig.join(", ")}${sig.length ? ", " : ""}R.epochOf(${src})], () => ${spec})`, dyn), S);
};
export { BOOL, NUM, num, vecT };
