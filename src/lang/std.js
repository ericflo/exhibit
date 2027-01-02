// The standard library. Each entry has a signature, a description, and a function that writes the code.
// The signature is used for checking inputs and in error messages, and the reference is generated from it.
import {
  ANGLE, BOOL, CAMERA, COLOR, LETTER, NUM, SHEER, TEXT, TIME, LENGTH, UNITS,
  across, axes, describe, dmul, dpow, list, loosely, mixed, num, pic, rec, umul, unitOf, upow, vecT,
} from "./types.js";
import { Fault } from "./lex.js";
import { FAMILIES, faceOf, weightName } from "./type.js";

export const STD = Object.create(null);
export const SECTIONS = [];
let section;
const chapter = (title, about) => SECTIONS.push((section = { title, about, items: [] }));

function def(sig, doc, make, more = {}) {
  const [, name, inside] = /^([\w.]+)(?:\((.*)\))?$/.exec(sig);
  const params = (inside ? inside.split(/,\s*/) : []).map((p) => {
    const [, rest, id, kind, opt] = /^(\.\.\.)?([\w]+):\s*(\w+)(\?)?$/.exec(p);
    return { name: id, kind, optional: !!opt || !!rest, rest: !!rest };
  });
  const shown = (more.show || sig).replace(/: \w+/g, "").replace(/(\w+)\?/g, "$1?");
  STD[name] = { name, sig: shown, params, doc, make, ...more };
  if (!more.hidden) section.items.push({ name, sig: shown, doc, eg: more.eg });
}
const value = (name, doc, get, more) => def(name, doc, null, { value: get, gl: true, ...more });

// ---------------------------------------------------------------- constants and colors
const CONST = { pi: Math.PI, π: Math.PI, tau: 2 * Math.PI, τ: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2, φ: (1 + Math.sqrt(5)) / 2, e: Math.E };
export function constant(name) {
  if (name in CONST) return { t: NUM, e: String(CONST[name]), dyn: false, constant: true };
  if (name === "yes" || name === "no") return { t: BOOL, e: name === "yes" ? "true" : "false", dyn: false };
  return null;
}
export const PALETTE = {
  black: "000000", white: "ffffff", grey: "8b9098", gray: "8b9098", smoke: "c9ccd1", slate: "4b5563",
  red: "e23b3b", coral: "ff6a4a", orange: "ff8b21", gold: "ffbe2e", yellow: "ffe04a", sand: "ecca91",
  lime: "b6e23a", green: "2fae66", leaf: "5fbf5a", teal: "14a89a", mint: "8fe8c8", cyan: "35c9f5",
  sky: "7cc6ff", blue: "3a6bff", navy: "0c1a4b", night: "070a16", violet: "8a63f5", purple: "7a2fc0",
  plum: "4a1942", pink: "ff94b8", rose: "f0446e", brown: "7a4a26", umber: "2b1608", cream: "fff1d6",
};
export function COLORS(name) {
  if (["ink", "paper", "sheet"].includes(name)) return name;
  let h = PALETTE[name.toLowerCase()] || (/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(name) ? name : null);
  if (!h) return null;
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

// ---------------------------------------------------------------- helpers for writing entries
const any = (...vs) => vs.some((v) => v?.dyn);
// The type of what is a part of a picture. It stays where it is in that one, so a page moves it only if it moves the picture.
const within = (p) => ({ ...p.t, free: p.t.free ?? false, tint: "" });
const tintOf = (...vs) => {
  const t = [...new Set(vs.map((v) => v?.t.tint).filter(Boolean))];
  return t.length === 1 ? t[0] : "";
};
function math(name, sig, doc, js, gl, type) {
  def(sig, doc, (C, S, n, { x }) => {
    const e = C.js(x);
    return C.val(type ? type(x) : num("", "", x.t.tint), S.gl ? `${gl || js}(${e})` : `${js === "floor" || js === "ceil" ? "R" : "Math"}.${js}(${e})`, x.dyn);
  }, { gl: true, math: js, hidden: false });
}
// A point that is given as one value or as separate coordinates.
function point(C, S, n, p, y, z) {
  if (p.t.k === "range" || p.t.k === "flow") p = C.settle(p, n, S);
  if (p.t.k === "vec" && !y) return p;
  if (p.t.k !== "vec" && (p.t.k !== "num" || !y)) C.fail(n, `A point is needed here, like (3, 4), but this is ${describe(p.t)}.`, C.forPoints(n.args?.[0]?.a));
  // at(p, 3) is the same as at((p, 3)), which is 3 above p.
  const from = p.t.k === "vec" ? C.bind(p, S) : null,
    parts = [...(from ? C.coords(from).map((_, i) => C.item(from, i, n)) : [p]), y, ...(z ? [z] : [])];
  if (parts.length > 3) C.fail(n, "A point has two or three coordinates, and this would have more.");
  const { d, u } = C.unitsOf(parts, n);
  const c = parts.map((v) => C.js(v));
  return S.gl ? C.val(vecT(c.length, d, u), `vec${c.length}(${c.join(", ")})`, any(...parts), { gl: true }) : C.val(vecT(c.length, d, u), null, any(...parts), { c });
}
function shape(C, S, n, name, args, d, more = {}) {
  const tint = tintOf(...args);
  args = args.filter(Boolean);
  return C.val(pic(d, { tint, shape: more.shape, ...(more.loose != null && { loose: more.loose }), u: more.u ?? args.map((a) => a.t.u ?? a.t.of?.u).find(Boolean) ?? "" }), `R.${name}(${[n.id, ...args.map((a) => C.js(a, n)), ...(more.extra || [])].join(", ")})`, any(...args));
}
const joinDim = (C, n, a, b) => C.layers(pic(a), pic(b), n).d;
// A thing with a width and a height. If their units differ, it belongs on a graph.
const sized = (C, S, n, name, w, h, shape_, corner) => {
  if (corner && ![w, h].every((v) => C.sameDim(corner.t.d, v.t.d))) C.fail(n, `The radius of the corners is ${describe(corner.t)}, but the ${C.sameDim(corner.t.d, w.t.d) ? "height" : "width"} is ${describe((C.sameDim(corner.t.d, w.t.d) ? h : w).t)}.`);
  return shape(C, S, n, name, [w, h, corner], across(w.t.d, h.t.d), { shape: shape_, u: C.sameDim(w.t.d, h.t.d) ? w.t.u || h.t.u : `${w.t.u}|${h.t.u}` });
};
const change = (sig, doc, js, more) =>
  def(sig, doc, (C, S, n, a) => {
    const [p, ...rest] = Object.values(a);
    return C.val(p.t, `R.${js}(${[C.js(p), ...rest.map((v) => C.js(v))].join(", ")})`, any(p, ...rest));
  }, more);

// A length for a picture, such as the size of its letters. It has the units of the picture. The type of the result is that
// of the picture, and a text without units gets those of the length.
const sizedBy = (name, doc, what, more) =>
  def(`${name}(p: pic, ${what}: num)`, doc, (C, S, n, a) => {
    const h = a[what];
    return C.val(measured(C, n, a.p, h, name), `R.${name}(${C.js(a.p)}, ${C.js(h)})`, any(a.p, h));
  }, more);
function measured(C, n, p, h, name) {
  if (p.t.d === "*") return { ...p.t, d: h.t.d, u: p.t.u || h.t.u };
  if (!mixed(p.t.d) && !C.sameDim(p.t.d, h.t.d)) C.fail(n, `The number for ${name} is ${describe(h.t)}, but the picture is drawn in ${p.t.d === "" ? "plain numbers" : describe(num(p.t.d))}.`);
  return p.t;
}
const nearest = (s, all) => {
  const far = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const [best] = all.map((x) => [far(s.toLowerCase(), x.toLowerCase()), x]).sort((a, b) => a[0] - b[0]);
  return best[0] <= Math.max(2, best[1].length / 3) ? best[1] : null;
};

// ---------------------------------------------------------------- numbers
chapter("Numbers", "Angles are plain numbers, in radians. 1° is π/180.");
const ang = () => ANGLE;
math("sin", "sin(x: plain)", "Sine.", "sin");
math("cos", "cos(x: plain)", "Cosine.", "cos");
math("tan", "tan(x: plain)", "Tangent.", "tan");
math("asin", "asin(x: plain)", "The angle with this sine.", "asin", null, ang);
math("acos", "acos(x: plain)", "The angle with this cosine.", "acos", null, ang);
math("exp", "exp(x: plain)", "e to the power of x.", "exp");
math("ln", "ln(x: plain)", "Natural logarithm.", "log");
math("tanh", "tanh(x: plain)", "Hyperbolic tangent. The result is between −1 and 1.", "tanh");
const whole = (name, doc) => {
  const one = (C, S, n, { x, to }) => {
    const f = (e, over) => {
      if (!S.gl) return `R.${name}(${e})`;
      if (name === "round") return `floor(${e} + .5)`;
      return !over ? `${name}(${e})` : name === "floor" ? `whole(${over.join(", ")})` : `(-whole(-(${over[0]}), ${over[1]}))`;
    };
    if (to) {
      if (!C.sameDim(x.t.d, to.t.d)) C.fail(n, `${name} can’t go by ${describe(to.t)}, because what it rounds is ${describe(x.t)}.`);
      to = C.bind(to, S);
      // round(x, 1ft) gives whole feet, so it is shown in feet, whatever the unit of x is.
      const by = n.args?.at(-1)?.a,
        ones = by && /^1(?![\d.,])/.test(C.src.slice(by.s, by.e));
      const u = !x.t.u || (ones && unitOf(x.t).f !== unitOf(to.t).f) ? to.t.u.replace(/^([a-z]{3,}):1$/, (u, name) => (UNITS[name + "s"] ? name + "s:1" : u)) : x.t.u;
      return C.val({ ...x.t, u }, `(${C.js(to)} * ${f(`${C.js(x)} / ${C.js(to)}`, [C.js(x), C.js(to)])})`, any(x, to));
    }
    // 28.87% is 0.2887, which would round to 0, so rounding a number with a unit needs a step.
    const { name: unit } = unitOf(x.t);
    if (unit || !C.sameDim(x.t.d, "")) {
      const said = C.src.slice(n.s, n.e),
        one = "1" + unit.replace(/^([a-z]{3,})s$/, "$1");
      C.fail(n, `What should ${name} go by? This is ${describe(x.t)}.`, `To go by ones, write ${said.startsWith(name + "(") && said.endsWith(")") ? said.slice(0, -1) : name + "(…"}, ${one}).`);
    }
    return C.val({ ...x.t }, f(C.js(x), x.over?.[0] === C.js(x) && x.over.slice(1)), x.dyn);
  };
  def(`${name}(x: one, to: num?)`, doc, (C, S, n, { x, to }) => {
    if (x.t.k === "num") return one(C, S, n, { x, to });
    if (x.t.k === "color") C.fail(n, `${name} needs a number or a point.`);
    // Each coordinate of a point is rounded.
    const { n: _, k, ...t } = x.t,
      p = C.bind(x, S);
    to &&= C.bind(to, S);
    return point(C, S, n, ...C.coords(p).map((e) => one(C, S, n, { x: C.val({ ...t, k: "num" }, e, x.dyn, { gl: S.gl }), to })));
  }, { gl: true });
};
whole("floor", "Round down to a whole number. floor(x, 5) rounds down to a multiple of 5. x can also be a point.");
whole("ceil", "Round up to a whole number. ceil(x, 5) rounds up to a multiple of 5. x can also be a point.");
whole("round", "Round to the nearest whole number. round(x, 5%) rounds to the nearest multiple of 5%. x can also be a point.");
math("sign", "sign(x: num)", "1 for a positive number, −1 for a negative one, and 0 for zero.", "sign", null, () => NUM);
def("angle(p: point)", "The direction of a point, seen from the origin.", (C, S, n, { p }) => {
  const b = C.bind(p, S),
    c = C.coords(b);
  return C.val(ANGLE, S.gl ? `atan(${c[1]}, ${c[0]})` : `R.angle(${c[0]}, ${c[1]})`, p.dyn);
}, { gl: true });
const alike = (C, n, vs, what) => vs.reduce((t, v) => (v ? C.join(t, v.t ?? v, n, what) : t), vs[0].t);
def("clamp(x: num, low: num, high: num)", "x, but at least low and at most high.", (C, S, n, { x, low, high }) =>
  C.val(alike(C, n, [x, low, high], "A number and the ends it is held between"), S.gl ? `clamp(${C.js(x)}, ${C.js(low)}, ${C.js(high)})` : `Math.min(${C.js(high)}, Math.max(${C.js(low)}, ${C.js(x)}))`, any(x, low, high)), { gl: true });
def("smooth(x: num, from: num?, to: num?)", "Goes smoothly from 0 to 1 while x goes from one value to the other.", (C, S, n, { x, from, to }) => {
  // If all three are lengths, 5m..15m works like 0..1.
  alike(C, n, [x, from, to || NUM], "A number and the range it crosses");
  return C.val(NUM, `${S.gl ? "smoothstep" : "R.smooth"}(${from ? C.js(from) : S.gl ? "0." : 0}, ${to ? C.js(to) : S.gl ? "1." : 1}, ${C.js(x)})`, any(x, from, to));
}, { gl: true });
def("spring(k: plain)", "Goes from 0 to 1 while k does, a little too far and back. A range can go by it: 0..3 by spring.", (C, S, n, { k }) => {
  if (!S.gl) return C.val(NUM, `R.spring(${C.js(k)})`, k.dyn);
  // On a GPU, pow of a negative number is undefined.
  const u = C.js(C.bind(C.val(NUM, `1. - min(${C.js(k)}, 1.)`, k.dyn), S));
  return C.val(NUM, `(${u} >= 1. ? 0. : 1. - ${u} * ${u} * (2.70158 * ${u} - 1.70158))`, k.dyn);
}, { gl: true, eg: "circle(0..1 by spring)" });
def("mix(a: any, b: any, k: plain?)", "The value a fraction k of the way from a to b. Works for numbers, points, colors and pictures. mix(xs, 2.5) is half way from the second item of a list to the third.", (C, S, n, { a, b, k }) => {
  if (!k) {
    const xs = C.asList(a);
    b = C.settle(b, n, S);
    if (xs.t.k !== "list" || b.t.k !== "num" || !C.sameDim(b.t.d, "")) C.fail(n, "mix needs two values and a number from 0 to 1, or a list and the number of a place in it.", "It looks like this: mix(a, b, k) or mix(xs, 2.5)");
    const all = S.gl ? xs : C.bind(xs, S),
      at = C.bind(b, S);
    if (S.gl) [a, b, k] = [...["floor(@)", "(floor(@) + 1.)"].map((e) => C.nthOnGpu(all, C.val(NUM, e.replace("@", C.js(at)), at.dyn, { gl: true }), n, S)), C.val(NUM, `fract(${C.js(at)})`, at.dyn, { gl: true })];
    else {
      const i = C.tmp();
      S.out.lines.push(`const ${i} = R.amid(${C.js(all)}, ${C.js(at)}, [${n.s}, ${n.e}]);`);
      [a, b, k] = [...[0, 1].map((j) => C.val(all.t.of, `${C.js(all)}[${i}[${j}]]`, any(all, at))), C.val(NUM, `${i}[2]`, at.dyn)];
    }
  }
  const drawn = (v) => ["pic", "text"].includes(v.t.k) || (v.t.k === "list" && v.t.of.k === "pic");
  if (!S.gl && drawn(a) && drawn(b)) return C.val(pic(), `R.morph(${C.js(k)}, [${C.js(C.toPic(a, n, S))}, ${C.js(C.toPic(b, n, S))}])`, any(a, b, k));
  a = C.settle(a, n, S);
  b = C.settle(b, n, S);
  if (a.t.k !== b.t.k) C.fail(n, `Can’t mix ${describe(a.t)} with ${describe(b.t)}.`);
  const t = C.join(a.t, b.t, n, "The two values to mix");
  if (["list", "rec"].includes(t.k)) {
    if (S.gl || !C.countable(t)) C.fail(n, `Can’t mix ${describe(a.t)} with ${describe(b.t)}.`);
    return C.val(t, `R.blend(${C.js(a)}, ${C.js(b)}, ${C.js(k)}, [${n.s}, ${n.e}])`, any(a, b, k));
  }
  [a, b] = [a, b].map((v) => (t.sheer ? C.lift(v, t, S) : v));
  if (a.t.k === "vec" && !S.gl) {
    const [from, to, by] = [a, b, k].map((v) => C.bind(v, S)), end = C.coords(to);
    return C.val(t, null, any(a, b, k), { c: C.coords(from).map((x, i) => `(${x} + (${end[i]} - ${x}) * ${C.js(by)})`) });
  }
  const f = a.t.k === "color" ? (S.gl ? "mixc" : "R.mixc") : S.gl ? "mix" : "R.mix";
  return C.val(t, `${f}(${C.js(a)}, ${C.js(b)}, ${C.js(k)})`, any(a, b, k));
}, { gl: true, show: "mix(a, b, k)" });
def("noise(p: one)", "A smooth random value between −1 and 1 for each point, 0 on average. The same point always gives the same value.", (C, S, n, { p }) => {
  if (p.t.k === "color") C.fail(n, "noise needs a number or a point.");
  const c = p.t.k === "num" ? [C.js(p)] : C.coords(C.bind(p, S));
  while (c.length < 3) c.push(S.gl ? "0." : "0");
  return C.val(NUM, S.gl ? `noise(vec3(${c.join(", ")}))` : `R.noise(${c.join(", ")})`, p.dyn);
}, { gl: true });
def("chance(k: one, nth: plain?)", "A random number from 0 to 1 that belongs to the whole number k, or to a square of the grid if k is a point. Numbers in between are rounded down. chance(k, 2) is a second one for the same k.", (C, S, n, { k, nth }) => {
  if (k.t.k === "color") C.fail(n, "chance needs a number or a point.");
  const c = k.t.k === "num" ? [C.js(k)] : C.coords(C.bind(k, S));
  while (c.length < 3) c.push(S.gl ? "0." : "0");
  if (nth) c[2] += ` + 101. * ${C.js(nth)}`;
  return C.val(NUM, S.gl ? `chance(vec3(${c.join(", ")}))` : `R.chance(${c.join(", ")})`, any(k, nth));
}, { gl: true, eg: "chance(k) for k in 1..9" });

// ---------------------------------------------------------------- reducers
const reducers = {
  sum: { zero: () => "0", js: (r, x) => `${r} += ${x}`, gl: (r, x) => `${r} += ${x}` },
  max: { zero: () => "-1e300", js: (r, x) => `if (${x} > ${r}) ${r} = ${x}`, gl: (r, x) => `${r} = max(${r}, ${x})` },
  min: { zero: () => "1e300", js: (r, x) => `if (${x} < ${r}) ${r} = ${x}`, gl: (r, x) => `${r} = min(${r}, ${x})` },
};
function reduce(C, S, n, xs, kind, mean) {
  const R = reducers[kind];
  if (xs.k === "for") {
    let t;
    const count = mean && C.tmp();
    const v = C.fold(xs, S, (v) => {
      // The type of a function that calls itself isn't known until one of its cases is.
      t = v.t.k === "never" ? NUM : v.t;
      if (!["num", "vec", "color"].includes(t.k)) C.fail(xs.body, `Can’t add up ${describe(t)}.`);
      if (t.k !== "num" && kind !== "sum") C.fail(xs.body, `${kind} only works on numbers.`);
      if (t.ad) {
        const ids = Array.from({ length: t.k === "num" ? 1 : t.n }, () => C.tmp());
        const by = (e) => (mean ? C.step(S, "mulc", e, `${S.gl ? "1." : 1} / ${count}`) : e);
        const zero = S.gl ? R.zero().replace("e300", "e30").replace(/^0$/, "0.") : R.zero();
        const head = ids.map((id) => `${S.gl ? "vec4" : "let"} ${id} = ${C.step(S, "c", zero)};`);
        if (count) head.push(S.gl ? `float ${count} = 0.;` : `let ${count} = 0;`);
        return { head, ids, ad: true, done: () => (t.k === "num" ? { t, e: by(ids[0]), gl: S.gl } : { t, e: null, c: ids.map(by), gl: S.gl }) };
      }
      if (t.sheer && !mean) C.fail(xs.body, "Colors with an opacity can’t be added up.", "Use mean, or add up the colors and fade the sum.");
      const ids = t.k === "num" || S.gl ? [C.tmp()] : Array.from({ length: t.sheer ? 4 : t.k === "color" ? 3 : t.n }, () => C.tmp());
      const zero = S.gl ? (t.k === "num" ? R.zero().replace("e300", "e30").replace(/^0$/, "0.") : `${C.glType(t)}(0.)`) : R.zero();
      const head = ids.map((id) => (S.gl ? `${C.glType(t, n)} ${id} = ${zero};` : `let ${id} = ${zero};`));
      if (count) head.push(S.gl ? `float ${count} = 0.;` : `let ${count} = 0;`);
      return {
        head,
        ids,
        done: () => {
          const by = (e) => (mean ? `(${e} / ${count})` : e);
          if (t.sheer) return C.val(t, S.gl ? `blended(${by(ids[0])})` : `R.blended([${ids.map(by).join(", ")}])`, true, { gl: S.gl });
          if (t.k === "color" && !S.gl) return C.val(t, `[${ids.map(by).join(", ")}, 1]`, true);
          return t.k === "num" || S.gl ? C.val(t, by(ids[0]), true, { gl: S.gl }) : C.val(t, null, true, { c: ids.map(by) });
        },
      };
    }, (acc, v, inner) => {
      const b = C.bind(v, inner);
      const parts = v.t.sheer ? (S.gl ? [`sheer(${C.js(b)})`] : acc.ids.map((_, i) => (i < 3 ? `${C.js(b)}[${i}] * ` : "") + `${C.js(b)}[3]`)) : acc.ids.length === 1 ? [C.js(b)] : t.k === "color" ? acc.ids.map((_, i) => `${C.js(b)}[${i}]`) : C.coords(b);
      acc.ids.forEach((id, i) => inner.out.lines.push(acc.ad ? `${id} = ${C.step(S, kind === "sum" ? "add" : kind, id, parts[i])};` : (S.gl ? R.gl : R.js)(id, parts[i]) + ";"));
      if (count) inner.out.lines.push(`${count} += 1${S.gl ? "." : ""};`);
    });
    return v;
  }
  // The sum of a list is the same for all pixels, so it is computed once.
  if (S.gl) {
    const same = C.same(n, S);
    if (same) return same;
    const all = C.ev(xs, S);
    if (!all.cpu) C.fail(xs, `${mean ? "mean" : kind} needs a list or a loop, but this is ${describe(all.t)}.`);
    const { site } = S.unit,
      once = ((all.from.reduced ??= {})[mean ? "mean" : kind] ??= {});
    return C.uniform(reduce(C, C.scope(site, site, { gl: false, out: site.out }), n, { k: "ready", val: all.cpu, s: xs.s, e: xs.e }, kind, mean), S, once, n);
  }
  let v = C.ev(xs, S);
  if (v.t.k === "range") v = C.val(list(v.t.of), C.span(v, xs), v.dyn);
  if (v.t.k !== "list") C.fail(xs, `${mean ? "mean" : kind} needs a list or a range, but this is ${describe(v.t)}.`);
  const t = v.t.of.k === "never" ? NUM : v.t.of;
  if (!["num", "vec", "color"].includes(t.k)) C.fail(xs, `Can’t do arithmetic with ${describe(t)}.`);
  if (t.k === "color") {
    if (kind !== "sum") C.fail(xs, `${kind} only works on numbers.`);
    if (t.sheer) return mean ? C.val(t, `R.meanc(${C.js(v)})`, v.dyn) : C.fail(xs, "Colors with an opacity can’t be added up.", "Use mean, or add up the colors and fade the sum.");
    return C.val(t, `[...R.${mean ? "mean" : "sum"}(${C.js(v)}, 3), 1]`, v.dyn);
  }
  if (t.ad) {
    const b = C.js(C.bind(v, S));
    if (kind !== "sum") return t.k === "num" ? { t, e: `R.tape.most(${b}, R.tape.${kind})`, dyn: v.dyn } : C.fail(xs, `${kind} only works on numbers.`);
    const by = (e) => (mean ? `R.tape.mulc(${e}, 1 / ${b}.length)` : e);
    return t.k === "num" ? { t, e: by(`R.tape.sum(${b})`), dyn: v.dyn } : { t, e: null, c: Array.from({ length: t.n }, (_, i) => by(`R.tape.sum(${b}.map((p) => p[${i}]))`)), dyn: v.dyn };
  }
  return C.val(t, `R.${mean ? "mean" : kind}(${C.js(v)}${t.k === "vec" ? ", " + t.n : ""})`, v.dyn);
}
def("sum(xs: node)", "The sum of a list or a loop.", (C, S, n, { xs }) => reduce(C, S, n, xs, "sum"), { gl: true, eg: "sum(2k - 1 for k in 1..n)" });
def("mean(xs: node)", "The average of a list or a loop.", (C, S, n, { xs }) => reduce(C, S, n, xs, "sum", true), { gl: true });
for (const kind of ["max", "min"])
  def(`${kind}(a: node, b: node?, ...more: node)`, `The ${kind === "max" ? "largest" : "smallest"} of several numbers, or of those in a list.`, (C, S, n, { a, b, more = [] }) => {
    if (!b) return reduce(C, S, n, a, kind);
    return [b, ...more].reduce((x, at) => {
      const y = C.one(at, S),
        t = C.join(x.t, y.t, n, "These numbers");
      if (t.k !== "num") C.fail(at, `${kind} only works on numbers, and this is ${describe(t)}.`);
      if (t.ad) return { t, e: C.step(S, kind, C.js(C.lift(x, t, S)), C.js(C.lift(y, t, S))), dyn: true, gl: S.gl };
      return C.val(t, `${S.gl ? "" : "Math."}${kind}(${C.js(x)}, ${C.js(y)})`, any(x, y));
    }, C.one(a, S));
  }, { gl: true, show: `${kind}(a, b?, …)` });
for (const kind of ["all", "any"])
  def(`${kind}(tests: node)`, kind === "all" ? "True if all of the tests are true." : "True if at least one of the tests is true.", (C, S, n, { tests }) => {
    const yes = kind === "all";
    const check = (t, at) => t.k === "bool" || t.k === "never" || C.fail(at, `${kind} needs something that is true or false, like ${kind}(x > 0 for x in xs), but this is ${describe(t)}.`);
    if (tests.k === "for")
      return C.fold(tests, S, (v) => {
        check(v.t, tests.body);
        const id = C.tmp();
        return { head: [`${S.gl ? "bool" : "let"} ${id} = ${yes};`], id, done: () => C.val(BOOL, id, true, { gl: S.gl }) };
      }, (acc, v, inner) => inner.out.lines.push(`if (${yes ? "!" : ""}(${C.js(v)})) ${acc.id} = ${!yes};`));
    const same = S.gl && C.same(n, S);
    if (same) return same;
    const v = C.one(tests, S);
    if (v.t.k !== "list" || S.gl) C.fail(tests, `${kind} needs a list of tests, but this is ${describe(v.t)}.`);
    check(v.t.of, tests);
    return C.val(BOOL, `${C.js(v)}.${yes ? "every" : "some"}(Boolean)`, v.dyn);
  }, { gl: true, eg: `${kind}(n mod k != 0 for k in 2..n - 1)` });
// "18min" is a number and "min(a, b)" is a function. The two can't be confused.

// ---------------------------------------------------------------- lists
chapter("Lists", "[1..9] is a list of nine numbers. 1..9 without the brackets is a range.");
// These don't do any arithmetic, so numbers on the tape pass through them unchanged.
const onList = (sig, doc, make, more) => def(sig, doc, (C, S, n, a) => make(C, S, n, a), { moves: true, ...more });
onList("where(xs: list, test: fn)", "The items that pass a test. For records, it can name their parts: moves.where(from: 2, right: > 10).", (C, S, n, { xs, test }) => {
  if (xs.t.of.k === "never") return xs;
  const f = C.fnFor(test, [xs.t.of], n);
  if (f.ret.k !== "bool") C.fail(n, `The test in where should be true or false, but it gives ${describe(f.ret)}.`);
  return C.val(xs.t, `${C.js(xs)}.filter((x) => ${f.name}(x))`, any(xs, f));
}, { eg: "xs.where(< 5)" });
onList("map(xs: list, f: fn)", "Apply a function to every item.", (C, S, n, { xs, f }) => {
  if (xs.t.of.k === "never") return xs;
  const g = C.fnFor(f, [xs.t.of], n);
  return C.val(list(g.ret), `R.map(${C.js(xs)}, ${g.name})`, any(xs, g));
});
onList("sort(xs: list, by: fn?)", "Sort from small to large, or by a function of each item.", (C, S, n, { xs, by }) => {
  if (!by) {
    if (xs.t.of.k !== "num" && xs.t.of.k !== "never") C.fail(n, "Say what to sort these by, like riders.sort(.wait).");
    return C.val(xs.t, `R.sort(${C.js(xs)}${xs.t.of.ad ? ", (i) => R.tape.V[i]" : ""})`, xs.dyn);
  }
  if (xs.t.of.k === "never") return xs;
  const g = C.fnFor(by, [xs.t.of], n);
  if (g.ret.k !== "num") C.fail(n, `Sorting needs a number for each item, and this gives ${describe(g.ret)}.`);
  return C.val(xs.t, `R.sort(${C.js(xs)}, ${g.ret.ad ? `(x) => R.tape.V[${g.name}(x)]` : g.name})`, any(xs, g));
});
onList("shuffle(xs: list, nth: plain?)", "The items in a random order, which is the same on every run. shuffle(xs, 2) is a second one for the same list.", (C, S, n, { xs, nth }) => C.val(xs.t, `R.shuffle(${n.id}, ${C.seed(n)}, ${C.js(xs)}${nth ? `, ${C.js(nth)}` : ""})`, any(xs, nth)));
onList("reverse(xs: list)", "The items in the opposite order.", (C, S, n, { xs }) => C.val(xs.t, `[...${C.js(xs)}].reverse()`, xs.dyn));
onList("take(xs: list, n: plain)", "The first n items.", (C, S, n, a) => C.val(a.xs.t, `${C.js(a.xs)}.slice(0, Math.max(0, Math.round(${C.js(a.n)})))`, any(a.xs, a.n)));
onList("drop(xs: list, n: plain)", "Everything after the first n items.", (C, S, n, a) => C.val(a.xs.t, `${C.js(a.xs)}.slice(Math.max(0, Math.round(${C.js(a.n)})))`, any(a.xs, a.n)));
onList("first(xs: list)", "The first item.", (C, S, n, { xs }) => C.val(xs.t.of, `R.nth(${C.js(xs)}, 1, [${n.s}, ${n.e}])`, xs.dyn));
onList("last(xs: list)", "The last item.", (C, S, n, { xs }) => C.val(xs.t.of, `R.nth(${C.js(xs)}, ${C.js(xs)}.length, [${n.s}, ${n.e}])`, xs.dyn));
onList("count(xs: list)", "The number of items.", (C, S, n, { xs }) => C.val(NUM, `${C.js(xs)}.length`, xs.dyn));
onList("random(n: plain, within: range)", "n random numbers from a range, the same ones in every run. 1..6 by 1 gives whole numbers.", (C, S, n, a) => {
  const { stops, t } = a.within;
  if (t.of.k !== "num") C.fail(n, "random picks numbers, so it needs a range of numbers.");
  if (stops.length !== 2) C.fail(n, "random needs a range with two ends.");
  return C.val(list(t.of), `R.random(${n.id}, ${C.seed(n)}, ${C.js(a.n)}, ${C.js(stops[0])}, ${C.js(stops[1])}${a.within.by ? `, ${C.js(a.within.by)}, [${n.s}, ${n.e}]` : ""})`, any(a.n, a.within));
}, { eg: "random(1000, 0min..20min)", moves: false });

// ---------------------------------------------------------------- points
chapter("Points", "(x, y) is a point in the plane and (x, y, z) is a point in space, where z points up. Points can be added and scaled, and |p| is the length.");
def("polar(r: num, angle: plain, up: plain?)", "The point at distance r from the origin, in the direction of an angle. With a second angle, which goes up from the ground, it is a point in space: polar(1, long, lat) is a place on a globe.", (C, S, n, { r, angle, up }) => {
  const [a, b, u] = [angle, r, up].map((v) => v && C.js(C.bind(v, S))),
    t = vecT(up ? 3 : 2, r.t.d, r.t.u, r.t.tint),
    dyn = any(r, angle, up),
    m = S.gl ? "" : "Math.",
    c = [`${m}cos(${a})`, `${m}sin(${a})`];
  const all = up ? [...c.map((x) => `${m}cos(${u}) * ${x}`), `${m}sin(${u})`] : c;
  return S.gl ? C.val(t, `(${b} * vec${t.n}(${all.join(", ")}))`, dyn) : C.val(t, null, dyn, { c: all.map((x) => `(${b} * ${x})`) });
}, { gl: true, eg: "polar(1AU, 40°)" });
def("inRows(n: plain, across: plain, step: one?)", "The place of the nth thing in rows of so many, from left to right and then in the row below. The middle of the first row is (0, 0). step is how far apart they are: a number, or (across, down).", (C, S, n, { n: nth, across, step = C.val(NUM, S.gl ? "1." : "1", false, { gl: S.gl }) }) => {
  if (step.t.k === "color") C.fail(n, "The step of inRows is a number or a point.");
  const [i, w] = [nth, across].map((v) => C.js(C.bind(v, S))),
    by = C.bind(step, S),
    [x, y] = by.t.k === "vec" ? C.coords(by) : [C.js(by), C.js(by)],
    k = S.gl ? "1." : "1",
    c = [`${x} * (${S.gl ? `mod(${i} - 1., ${w})` : `R.mod(${i} - 1, ${w})`} - (${w} - ${k}) / ${S.gl ? "2." : 2})`, `-${y} * ${S.gl ? "" : "R."}floor((${i} - ${k}) / ${w})`];
  return C.val(vecT(2, by.t.d, by.t.u), S.gl ? `vec2(${c.join(", ")})` : null, any(nth, across, step), S.gl ? { gl: true } : { c });
}, { gl: true, eg: "dot(inRows(n, 5)) for n in 1..12" });
def("unit(p: point)", "The point in the same direction at distance 1.", (C, S, n, { p }) => {
  if (S.gl) return C.val(vecT(p.t.n), `normalize(${C.js(p)})`, p.dyn);
  const c = C.coords(C.bind(p, S)),
    far = C.js(C.bind(C.val(NUM, `(Math.sqrt(${c.map((x) => `${x} * ${x}`).join(" + ")}) || 1)`, p.dyn), S));
  return C.val(vecT(p.t.n), null, p.dyn, { c: c.map((x) => `(${x} / ${far})`) });
}, { gl: true });
def("turn(p: point, angle: plain)", "Turn a point around the origin. In space, it goes around the z axis, which points up.", (C, S, n, { p, angle }) => {
  const b = C.bind(p, S),
    a = C.js(C.bind(angle, S)),
    [x, y, z] = C.coords(b);
  const c = S.gl ? "cos" : "Math.cos",
    s = S.gl ? "sin" : "Math.sin";
  const out = [`(${x} * ${c}(${a}) - ${y} * ${s}(${a}))`, `(${x} * ${s}(${a}) + ${y} * ${c}(${a}))`, ...(z ? [z] : [])];
  return S.gl ? C.val(p.t, `vec${p.t.n}(${out.join(", ")})`, any(p, angle)) : C.val(p.t, null, any(p, angle), { c: out });
}, { gl: true });

// ---------------------------------------------------------------- pictures
chapter("Shapes", "A shape is a value that you can name, measure and pass to functions. Most shapes are centered on the origin until you move them. A box or a ramp has a corner there.");
def("dot(p: any, y: num?, z: num?)", "A dot at a point. It has the same size on screen at any zoom.", (C, S, n, { p, y, z }) => {
  const v = point(C, S, n, p, y, z);
  return shape(C, S, n, "dot", [v], v.t.d, { loose: v.t.loose });
}, { show: "dot(p)", eg: "dot((3, 4))" });
def("circle(r: num)", "A filled circle of radius r.", (C, S, n, { r }) => shape(C, S, n, "circle", [r], r.t.d, { shape: "circle" }), { eg: "circle(1..3)" });
def("ring(r: num)", "The outline of a circle.", (C, S, n, { r }) => shape(C, S, n, "ring", [r], r.t.d));
def("square(s: num, corner: num?)", "A square with sides of length s. With corner, its corners are round.", (C, S, n, { s, corner }) => sized(C, S, n, "rect", s, s, "rect", corner));
def("rect(w: num, h: num, corner: num?)", "A rectangle, w wide and h tall. With corner, its corners are round and have this radius.", (C, S, n, { w, h, corner }) => sized(C, S, n, "rect", w, h, "rect", corner), { eg: "rect(4, 2, 0.3)" });
def("box(w: num, h: num, corner: num?)", "A rectangle with its corner at the origin.", (C, S, n, { w, h, corner }) => sized(C, S, n, "box", w, h, "rect", corner));
def("ramp(w: num, h: num)", "A right triangle that climbs from the origin to (w, h).", (C, S, n, { w, h }) => sized(C, S, n, "ramp", w, h, "ramp"));
def("polygon(points: list)", "Connect a list of points and fill the inside.", (C, S, n, { points }) => {
  if (points.t.of.k !== "vec") C.fail(n, "polygon needs a list of points.");
  return shape(C, S, n, "polygon", [points], points.t.of.d, { shape: "polygon" });
});
def("path(points: list, corner: num?)", "A line through a list of points. With corner, its corners are round, and each arc begins this far from the corner. At a right angle that is also its radius.", (C, S, n, { points, corner }) => {
  if (points.t.of.k !== "vec") C.fail(n, "path needs a list of points.");
  if (corner && !C.sameDim(corner.t.d, points.t.of.d)) C.fail(n, `The radius of the corners is ${describe(corner.t)}, but the points are ${describe(points.t.of)}.`);
  return shape(C, S, n, "path", [points, corner], points.t.of.d);
}, { eg: "path([(0, 0), (4, 0), (4, 3)], 1)" });
def("svg(path: text)", "A shape from the path of an SVG file, which is what most drawing programs write. It is as large as the numbers in it, and its first point can be anywhere, so use fit to give it a width.", (C, S, n, { path }) =>
  shape(C, S, n, "svg", [path], "", { shape: "polygon" }), { eg: 'svg("M0 8 L8 0 L16 8 L8 16 Z").fit(2)', exact: true });
def("image(file: text, w: num, h: num?)", "A picture from a file next to the program or from the web, w wide. With h it is that tall too, and what doesn’t fit is cut off at both ends. The images in a list are all loaded at the start.", (C, S, n, { file, w, h }) => {
  const name = C.js(file);
  if (/^"[^"\\]+"$/.test(name)) C.images.add(name.slice(1, -1));
  return C.val(pic(w.t.d, { u: w.t.u, free: true }), `R.image(${n.id}, ${name}, ${C.js(w)}, ${h ? C.js(h) : "null"}, [${n.s}, ${n.e}])`, any(file, w, h));
}, { eg: 'image("card.png", 4)' });
change("pixelated(p: pic)", "Show an image without smoothing, so that its pixels are sharp squares when it is enlarged. sample then gives the color of the nearest pixel, which is what you want if the pixels hold numbers.", "pixelated", { eg: 'image("card.png", 4).pixelated' });
def("line(a: point, b: point)", "A straight line between two points.", (C, S, n, { a, b }) => shape(C, S, n, "line", [a, b], joinDim(C, n, a.t.d, b.t.d), { loose: loosely(a.t, b.t) }));
def("arrow(a: point, b: point)", "A line with an arrowhead at b.", (C, S, n, { a, b }) => shape(C, S, n, "arrow", [a, b], joinDim(C, n, a.t.d, b.t.d), { loose: loosely(a.t, b.t) }));
def("arc(r: num, from: plain, to: plain)", "The part of a ring between two angles.", (C, S, n, { r, from, to }) => shape(C, S, n, "arc", [r, from, to], r.t.d));
def("sector(r: num, from: plain, to: plain)", "A slice of a circle between two angles, like a piece of pie.", (C, S, n, { r, from, to }) => shape(C, S, n, "sector", [r, from, to], r.t.d));
// With by, a function is computed only at those steps.
const stepped = (C, over) => (over.by ? ", " + C.span(over, over.node) : "");
def("curve(f: any, over: range?)", "The curve that a function of one number draws as its input goes through a range. With by, it goes straight from step to step. From a list of points it makes a smooth curve through all of them.", (C, S, n, { f, over }) => {
  if (f.t.k === "list" && !over) {
    const { of } = f.t;
    if (of.k !== "vec") C.fail(n, "A curve goes through a list of points.", "For example: curve([(0, 0), (2, 3), (4, 1)]). For the graph of numbers, use plot or bars.");
    return shape(C, S, n, "through", [f, ...(/\|/.test(of.d) ? [C.val(num(), "true")] : [])], of.d);
  }
  if (!over) C.fail(n, "This curve has no range.", "It looks like this: curve(t => polar(t, 5t), 0..6)");
  if (f.t.k !== "fn") C.fail(n, `curve needs a function here, but this is ${describe(f.t)}.`, "It looks like this: curve(t => polar(t, 5t), 0..6)");
  const g = C.fnFor(f, [over.t.of], n);
  if (g.ret.k !== "vec") C.fail(n, `curve follows a point, but this function gives ${describe(g.ret)}.`, "To draw a number as a height, use plot.");
  return C.val(pic(g.ret.d, { u: g.ret.u }), `R.curve(${n.id}, ${g.name}, ${C.js(over.stops[0])}, ${C.js(over.stops.at(-1))}${stepped(C, over)})`, any(over, g));
}, { eg: "curve(t => polar(t, 5t), 0..6)" });

chapter("Text", "Text and numbers are pictures too. They have the same size on screen at any zoom. With a frame they are part of the picture, and a size of 1 is one twentieth of the frame’s width.");
def("label(p: pic, text: any)", "Write text in the middle of a picture.", (C, S, n, { p, text }) => {
  const t = C.toPic(text, n, S);
  return C.val(p.t, `R.group([${C.js(p)}, R.place(${C.js(t)}, ${C.js(p)}, 0, 0, 0)])`, any(p, text));
}, { eg: 'square(4).label("16")' });
def("letters(t: any)", "A list of the letters of a text. If the text has a size already, they are pictures, each at its place, to move them one by one.", (C, S, n, { t }) => {
  if (!["text", "pic", "never"].includes(t.t.k)) C.fail(n, `letters needs a text, but this is ${describe(t.t)}.`);
  return C.val(list(t.t.k === "pic" ? within(t) : LETTER), `R.letters(${C.js(t)})`, t.dyn);
}, { eg: 'letters("north")[k].at(k, 0) for k in 1..5' });
def("text(p: pic)", "What a picture of a text says, such as one of its words or letters.", (C, S, n, { p }) => C.val(TEXT, `R.printed(${C.js(p)})`, p.dyn), { eg: 'for x in "footnote".size(1).letters\n  if x.text == "o" then x #red else x' });
def("capital(t: text)", "The text with a capital letter at its beginning.", (C, S, n, { t }) => C.val(TEXT, `R.capital(${C.js(t)})`, t.dyn), { eg: '"mind the gap".capital' });
def("capitals(t: text)", "The text in capital letters.", (C, S, n, { t }) => C.val(TEXT, `R.capitals(${C.js(t)})`, t.dyn), { eg: '"mind the gap".capitals' });
def("formula(t: text)", "A text in which the letters and digits after _ are small and low, and those after ^ small and high. Parentheses say how far this goes, as in G^(T)G.", (C, S, n, { t }) => C.val(TEXT, `R.formula(${C.js(t)})`, t.dyn), { eg: 'formula("x_1^2 + x_2^2 = r^2")' });
def("digits(t: text)", "A list of the digits in a text, as numbers. This is a short way to write many small numbers.", (C, S, n, { t }) => C.val(list(NUM), `R.digits(${C.js(t)})`, t.dyn), { eg: 'bars(digits("3141592"))' });
def("table(rows: node)", "The rows of a table, as records with the names in its first line. A unit can stand behind a name, as in “radius (km)”. table(\"planets.csv\") reads a file, and planets.radius is a whole column.", (C, S, n, { rows }) => C.tableIn(rows, S), { eg: 'bars(table("\n  name   legs\n  ant    6\n  cat    4\n  crab   10").legs)' });
def("file(name: node)", "The text in a file next to the program or on the web. split, letters and digits take it apart.", (C, S, n, { name }) => C.val(TEXT, `R.file(${JSON.stringify(C.textOf(name, 'file("letter.txt")').name)})`, false), { eg: 'digits(file("pi.txt"))' });
def("split(t: text, at: text?)", "A list of the parts of a text that stand between commas, spaces or another text. Without one, the parts are its lines.", (C, S, n, { t, at }) => C.val(list(TEXT), `R.split(${[t, at].filter(Boolean).map((v) => C.js(v)).join(", ")})`, any(t, at)), { eg: 'bars([|word| for word in "once upon a time".split(" ")])' });
def("join(xs: list, between: text?)", "The texts of a list as one text. If between is given, it stands between them.", (C, S, n, { xs, between }) => {
  if (!["text", "never"].includes(xs.t.of.k)) C.fail(n, `join takes a list of texts, but an item of this one is ${describe(xs.t.of)}.`, 'Turn the items into texts first, like join(["{x}" for x in xs], ", ").');
  return C.val(TEXT, `${C.js(xs)}.join(${between ? C.js(between) : '""'})`, any(xs, between));
}, { eg: 'join(["red", "green", "blue"], ", ")' });
change("bold(p: pic)", "Text in bold.", "bold", { eg: '"heavy".bold' });
def("mono(p: pic)", "Text in letters that are all equally wide, for code.", (C, S, n, { p }) => C.val(p.t, `R.font(${C.js(p)}, "Exhibit Mono")`, p.dyn), { eg: '"f(x) = 2x".mono' });
// The name of a typeface as it is written in a program
export function typeface(C, n, name) {
  const at = name.k === "text" ? name : { s: name.s ?? n.s, e: name.e ?? n.e };
  if (name.k !== "text" || name.parts.length !== 1 || typeof name.parts[0] !== "string") C.fail(at, "The name of a typeface has to be written here in quotes, because it is loaded before the program runs.", 'Like this: "Hello".font("Literata Bold")');
  const said = name.parts[0].trim(),
    face = faceOf(said);
  if (!face) {
    const near = nearest(said.replace(/\b(light|regular|medium|(semi|extra) ?bold|bold|black|\d{3})\b/gi, "").trim(), Object.keys(FAMILIES));
    C.fail(at, `There is no typeface called “${said}”.`, near ? `Did you mean “${near}”?` : `Some of the names are ${["Archivo", "Bricolage Grotesque", "Fraunces", "Literata", "JetBrains Mono"].join(", ")}. The language page has all of them.`);
  }
  if (!face.weight) C.fail(at, `${face.family} doesn’t have this weight.`, `It has ${face.weights.map(weightName).join(", ")}.`);
  C.faces.add(said);
  return said;
}
def("font(p: node, name: node?, size: num?)", "Write text in a typeface, and with a number, with letters of that height. The name can end with a weight, like “Archivo Bold” or “Archivo 650”. On a line of its own, it is for all text that has no other typeface.", (C, S, n, { p, name, size }) => {
  const h = size && [size.t.d, C.js(size)];
  if (!name || (name.k !== "text" && !size)) {
    size = name && C.want("num", { a: name }, n, S, "font");
    return C.val(pic(), `R.type(${JSON.stringify(typeface(C, n, p))}${size ? ", " + C.js(size) : ""})`, !!size?.dyn);
  }
  p = C.want("pic", p.k === "ready" ? { val: p.val, a: p } : { a: p }, n, S, "font");
  const face = JSON.stringify(typeface(C, n, name));
  return h ? C.val(measured(C, n, p, size, "font"), `R.size(R.font(${C.js(p)}, ${face}), ${h[1]})`, any(p, size)) : C.val(p.t, `R.font(${C.js(p)}, ${face})`, p.dyn);
}, { show: "font(p, name, size?)", eg: '"Once upon a time".font("Fraunces Italic")' });
sizedBy("size", "Write text with letters of this height, in the units of the picture. The text is then a part of the picture and grows with it.", "h", { eg: 'rect(4, 1).label("4 m").size(0.5)' });
change("leading(p: pic, k: plain)", "The distance between the lines of a text, as a multiple of its size. A small one, such as 0.8, also lets other things come closer to large digits.", "leading", { eg: '"four streams\\nside by side".leading(1.1)' });
change("align(p: pic, k: plain)", "Where the lines of a text line up: 0 is the left, 0.5 the middle and 1 the right. Without it, they start at the left, and those of captions are centered.", "align", { eg: '"Mind\\nthe gap".align(0.5)' });
change("spaced(p: pic, letters: plain, words: plain?)", "Text with more room between its letters, as a fraction of their height. words is more room between the words.", "spaced", { eg: '"CHAPTER ONE".spaced(0.2)' });
def("spoken(p: pic, later: time?)", "In a film, each word of a text appears when the narrator says it. Words that aren’t in the narration come with the next one that is. With a time, all of them come that much later.", (C, S, n, { p, later }) => C.spoken(p, n, later), { eg: 'film { "A circle has a center." "a center".spoken }' });
def("wrap(p: pic, n: plain?, width: num?, height: num?)", "Break text into lines of at most n letters. With wrap(width: 9) they are at most that wide and about equally long, and with a height as well, the letters get smaller if they have to.", (C, S, n, { p, n: most, width: w, height: h }) => {
  if (most ? w || h : !w) C.fail(n, most ? "These lines have a number of letters and a size, but only one of them can say where they end." : "This doesn’t say how long the lines can be.", "Give the number of letters, as in t.wrap(30), or the width in the picture, as in t.wrap(width: 9).");
  if (most) return C.val(p.t, `R.wrap(${C.js(p)}, ${C.js(most)})`, any(p, most));
  const t = [w, h].reduce((t, x) => (x ? measured(C, n, { t }, x, "wrap") : t), p.t);
  return C.val(t, `R.wrapIn(${C.js(p)}, ${C.js(w)}, ${h ? C.js(h) : "null"}, [${n.s}, ${n.e}])`, any(p, w, h));
}, { show: "wrap(p, n)", eg: 'wrap("A paragraph is a long text on several short lines.", 20)' });
def("part(p: pic, words: text, n: num?)", "Some words of a text, or of a picture with several texts, at the place where they are, to mark or measure them. If they are there more than once, n says which of them. Capital letters and quotation marks may differ.", (C, S, n, { p, words, n: k }) =>
  C.val(within(p), `R.excerpt(${C.js(p)}, ${C.js(words)}, ${k ? C.js(k) : 1}, [${n.s}, ${n.e}])`, any(p, words, k)), { eg: 't = "Mind the gap".size(1)\nt; t.part("gap").boxed #gold' });
// The words are only known when the program runs, so a name that stands for them gets the look here.
def("with(t: text, words: text, look: node)", "A text in which these words look different from the rest. look is a color, or a function that changes how letters look, such as bold or one of your own. Capital letters and quotation marks may differ.", (C, S, n, { t, words, look }) => {
  const s = C.tmp(),
    ready = (val) => ({ k: "ready", val, s: look.s, e: look.e }),
    its = C.val(TEXT, s, false),
    styled = (as, S) => C.dressed({ k: "dot", a: ready(its), s: look.s, e: look.e, ...as }, S);
  let dressed;
  if (look.k === "name" && (C.defined(look.name, S) || ["bold", "mono", "boxed"].includes(look.name))) dressed = styled({ name: look.name }, S);
  else if (look.k === "lambda" && look.params.length === 1 && look.params[0].k === "pname") {
    const inner = C.scope(S, S);
    inner.vars.set(look.params[0].name, { val: its });
    dressed = C.dressed(look.body, inner);
  } else {
    const c = C.one(look, S);
    if (c.t.k !== "color") C.fail(look, `with needs a color or a function such as bold here, but this is ${describe(c.t)}.`, 'Like this: "Mind the gap".with("gap", #red)');
    dressed = styled({ name: "ink", args: [{ a: ready(c) }] }, S);
  }
  if (!dressed) C.fail(look, "This function does more than change how letters look.", "Here it can use bold, mono, font, ink, fade, boxed and a color, like key(s) = s.bold.boxed(0.4, 0) #gold");
  return C.val(TEXT, `R.with(${C.js(t)}, ${C.js(words)}, (${s}) => ${dressed.said}, [${n.s}, ${n.e}])`, any(t, words, dressed));
}, { eg: '"Mind the gap".with("gap", #red)' });
def("lines(p: pic)", "The lines of a text as a list, each at its place, to put a strip behind each of them or to move them one by one.", (C, S, n, { p }) => C.val(list(within(p)), `R.lines(${C.js(p)})`, p.dyn), { eg: 't = "one short\nand one longer line".size(1)\nrect(l.width + 0.6, 1.3).at(l.center) #gold for l in t.lines\nt' });
def("words(p: pic)", "The words of a text as a list, each at its place, to move them one by one.", (C, S, n, { p }) => C.val(list(within(p)), `R.words(${C.js(p)})`, p.dyn), { eg: 'w = "one after another".size(1).words\nw[k].at(0, 0.2 * (-1)^k) for k in 1..|w|' });
def("boxed(p: pic, pad: num?, corner: num?)", "Put a picture in a box. The color is that of the box, and text in it is light or dark. In a frame, pad is the room at the sides, half as much above and below, and corner is the radius. Words on two lines get two boxes.", (C, S, n, { p, pad, corner }) =>
  C.val({ ...p.t, free: p.t.free ?? true }, `R.boxed(${[n.id, C.js(p), ...(pad ? [C.js(pad)] : []), ...(corner ? [C.js(corner)] : [])].join(", ")})`, any(p, pad, corner)), { show: "boxed(p)", eg: '"56%".boxed #red' });

chapter("Graphs", "Graphs have their own coordinates, so a dot at (x, f(x)) lands on the curve. The two axes can have different units.");
const graphed = (over, up) => {
  const d = across(over.d === "*" ? "" : over.d, up.d === "*" ? "" : up.d);
  return pic(d, { u: over.u === up.u ? up.u : `${over.u}|${up.u}`, tint: up.tint });
};
def("plot(f: fn, over: range)", "The graph of a function. With by, it is computed only at those steps, and straight lines join them.", (C, S, n, { f, over }) => {
  const g = C.fnFor(f, [over.t.of], n);
  if (g.ret.k !== "num") C.fail(n, `plot draws a number as a height, but this function gives ${describe(g.ret)}.`);
  const t = graphed(over.t.of, g.ret);
  return C.val(t, `R.plot(${n.id}, ${g.name}, ${C.js(over.stops[0])}, ${C.js(over.stops.at(-1))}, ${mixed(t.d)}${stepped(C, over)})`, any(over, g));
}, { eg: "plot(x => sin(x), 0..360°)" });
def("bars(xs: list)", "One bar for each number in a list. Bar k is at x = k.", (C, S, n, { xs }) => {
  if (xs.t.of.k !== "num" && xs.t.of.k !== "never") C.fail(n, "bars needs a list of numbers.");
  const t = graphed(NUM, xs.t.of.k === "num" ? xs.t.of : NUM);
  return C.val(t, `R.bars(${n.id}, ${C.js(xs)}, ${mixed(t.d)})`, xs.dyn);
});
def("axes(p: pic)", "Write numbers along the axes of a graph.", (C, S, n, { p }) => {
  const [dx, dy] = axes(p.t.d),
    [ux, uy] = axes(p.t.u);
  const a = unitOf(num(dx === "*" ? "" : dx, ux)),
    b = unitOf(num(dy === "*" ? "" : dy, uy));
  return C.val(p.t, `R.axes(${n.id}, ${C.js(p)}, ${a.f}, ${JSON.stringify(a.name)}, ${b.f}, ${JSON.stringify(b.name)})`, p.dyn);
}, { eg: "plot(x => sin(x), 0..360°).axes" });

// A picture with its edges at the sides of the page
const UPRIGHT = new Set(["top", "bottom"]);
export const SIDES = new Set(["left", "right", "top", "bottom", "center"]);
function onPage(C, n, p, x, y) {
  const mid = C.val({ ...num("*"), side: "center" }, "0", false);
  // On a page, title.at(center) is a line of the page. Its height is that of the lines around it.
  if (!y && C.paged && !UPRIGHT.has(x.t.side)) return C.val({ ...p.t, free: true }, `R.lineAt(${C.js(p)}, "${x.t.side}", ${C.js(x)})`, any(p, x));
  if (!y) [x, y] = UPRIGHT.has(x.t.side) ? [mid, x] : [x, mid];
  if (UPRIGHT.has(x.t.side)) C.fail(n, `“${x.t.side}” is a height, so it comes second.`, `Like this: .at(${y.t.side && !UPRIGHT.has(y.t.side) ? y.t.side : 0}, ${x.t.side}).`);
  if (y.t.side && y.t.side !== "center" && !UPRIGHT.has(y.t.side)) C.fail(n, `“${y.t.side}” isn’t a height, so it comes first.`, `Like this: .at(${y.t.side}, 0).`);
  for (const v of [x, y]) if (v.t.k !== "num") C.fail(n, `A place on the page is a side or a number, but this is ${describe(v.t)}.`, "Like this: .at(left, 200).");
  const d = [x, y].map((v) => v.t.d).find((d) => d !== "*") ?? "*";
  return C.val({ ...p.t, d: p.t.d === "*" ? d : p.t.d, free: false }, `R.edged(${C.js(p)}, "${x.t.side ?? ""}", ${C.js(x)}, "${y.t.side ?? ""}", ${C.js(y)})`, any(p, x, y));
}
// at(left: 20, top: 300) says where the picture’s own edges go. Without a name for a direction, it is about the origin.
function byEdges(C, n, p, x, y, { left, right, top, bottom }) {
  const zero = C.val(num("*"), "0", false);
  // at(left, top: 40): one of the two can be a side of the page.
  [x, y] = [x, y].map((v) => v && C.sided(v, n));
  if (x && !y && UPRIGHT.has(x.t.side)) [x, y] = [undefined, x];
  for (const [v, off, like] of [[x, UPRIGHT, "left"], [y, new Set(["left", "right"]), "top"]]) if (off.has(v?.t.side)) C.fail(n, `“${v.t.side}” isn’t a place ${like === "left" ? "across" : "up"}.`, `Like this: .at(left, top: 40) or .at(left: 40, top).`);
  for (const [a, b, v] of [["left", left, right || x], ["right", right, x], ["top", top, bottom || y], ["bottom", bottom, y]]) if (b && v) C.fail(n, `This picture gets two places, and one of them is for its ${a} edge.`, "Give one place across and one up, like .at(left: 3, top: 5).");
  const [across, up] = [left ? "left" : right ? "right" : (x?.t.side ?? ""), top ? "top" : bottom ? "bottom" : (y?.t.side ?? "")];
  [x, y] = [left ?? right ?? x ?? zero, top ?? bottom ?? y ?? zero].map((v) => C.sided(v, n));
  for (const v of [x, y]) if (v.t.k !== "num") C.fail(n, `A place is a number here, but this is ${describe(v.t)}.`, "Like .at(left: 3, top: 5).");
  const d = joinDim(C, n, joinDim(C, n, p.t.d, x.t.d), y.t.d);
  return C.val({ ...p.t, d, u: p.t.u || x.t.u || y.t.u, loose: undefined, free: false }, `R.edged(${C.js(p)}, "${across}", ${C.js(x)}, "${up}", ${C.js(y)})`, any(p, x, y));
}
// Which side the pictures of a row or a column line up at. It can take the place of the distance: row(top)
function lineUp(C, S, n, gap, side, down, both) {
  [gap, side] = [gap, side].map((v) => v && C.sided(v.t.k === "range" ? C.settle(v, v.node ?? n, S) : v, n, true));
  if (gap?.t.side && !side) [gap, side] = [null, gap];
  if (gap && gap.t.k !== "num" && !(both && gap.t.k === "vec" && gap.t.n === 2)) C.fail(n, `The distance between pictures is a number, but this is ${describe(gap.t)}.`);
  const fits = down ? ["left", "center", "right"] : ["top", "center", "bottom"];
  if (side && !fits.includes(side.t.side)) C.fail(n, `Here pictures can line up at ${fits.join(", ").replace(/, (?=\w+$)/, " or ")}${side.t.side ? `, and not at “${side.t.side}”` : ""}.`);
  return { gap, side: side && side.t.side !== "center" ? `, "${side.t.side}"` : "" };
}

chapter("Changing pictures", "These take a picture and return a new one. The original stays the same.");
const EDGES = ["left", "right", "top", "bottom"].map((name) => ({ name, kind: "num", optional: true }));
def("at(p: pic, x: any?, y: any?, z: num?)", "Move a picture to a point. In a frame, left, right, top and bottom are the edges of the page, and a picture is placed there by its own: title.at(left, top). at(left, top: 5) puts its top edge at 5.", (C, S, n, { p, x, y, z, ...edges }) => {
  if (Object.keys(edges).length) return byEdges(C, n, p, x, y, edges);
  if (!x) C.fail(n, "at still needs a place.", "Like .at(3, 4), .at(left, top) or .at(left: 3, top: 5).");
  [x, y] = [x, y].map((v) => v && C.sided(v, n));
  if (x.t.side || y?.t.side) return onPage(C, n, p, x, y);
  if (y && y.t.k !== "num") y = C.want("num", { val: y, a: n.args?.at(-1)?.a }, n, S, "at");
  const v = point(C, S, n, x, y, z);
  const d = joinDim(C, n, p.t.d, v.t.d);
  return C.val({ ...p.t, d, u: p.t.u || v.t.u, loose: undefined, free: false }, `R.at(${C.js(p)}, ${C.js(v)})`, any(p, v));
}, { show: "at(p, point)", eg: "circle(1).at(3, 0)", named: EDGES });
// Changes that leave one point where it is: the origin, or the one that is given as around
const about = (sig, doc, js, more) =>
  def(sig.replace(/\)$/, ", around: point?)"), doc, (C, S, n, { p, around: c, ...rest }) => {
    const { k } = rest,
      d = c ? joinDim(C, n, p.t.d, c.t.d) : p.t.d,
      t = k ? { ...p.t, d: d === "*" ? "*" : dmul(d, k.t.d), u: umul(p.t.u, k.t.u, 1, dmul(d, k.t.d)) } : { ...p.t, d },
      inputs = [...STD[js].params.slice(1, -1).map((x) => rest[x.name]), c];
    while (inputs.length && !inputs.at(-1)) inputs.pop();
    return C.val(c ? { ...t, loose: undefined, free: false } : t, `R.${js}(${[p, ...inputs].map((v) => (v ? C.js(v) : "undefined")).join(", ")})`, any(p, ...inputs));
  }, more);
about("spin(p: pic, angle: plain)", "Turn a picture around the origin, or around another point.", "spin", { show: "spin(p, angle)", eg: "square(1).spin(45°)" });
about("scale(p: pic, k: num, ky: num?)", "Make a picture k times as large. scale(p, 2, 1) stretches it sideways. The point that stays where it is can be given as in p.scale(2, around: p.center).", "scale", { show: "scale(p, k)" });
def("fit(p: pic, w: num, h: num?)", "Stretch a picture to a width and a height. A graph keeps its own coordinates inside, so this is how to place one beside other pictures. With only a width, the picture is scaled as a whole.", (C, S, n, { p, w, h }) => {
  if (!h) return C.val(pic(w.t.d, { tint: p.t.tint, u: w.t.u, free: true }), `R.fit(${C.js(C.whole(p, n))}, ${C.js(w)})`, any(p, w));
  if (!C.sameDim(w.t.d, h.t.d)) C.fail(n, `The width here is ${describe(w.t)} and the height is ${describe(h.t)}.`, "Give both the same kind of number, like fit(10, 6).");
  return C.val(pic(w.t.d, { tint: p.t.tint, u: w.t.u || h.t.u, free: true }), `R.fit(${C.js(p)}, ${C.js(w)}, ${C.js(h)})`, any(p, w, h));
}, { eg: "plot(x => x² / 9000, 0..300).fit(5, 3)" });
def("atMost(p: pic, w: num, h: num?)", "Make a picture smaller if it is wider than w or higher than h. If it isn’t, it stays as it is.", (C, S, n, { p, w, h }) => {
  const t = [w, h].reduce((t, x) => (x ? measured(C, n, { t }, x, "atMost") : t), p.t);
  return C.val(t, `R.atMost(${C.js(p)}, ${C.js(w)}${h ? `, ${C.js(h)}` : ""})`, any(p, w, h));
}, { eg: '"A long headline".size(1).atMost(5)' });
about("flip(p: pic)", "Mirror a picture left to right.", "flip", { show: "flip(p)" });
about("lean(p: pic, angle: plain)", "Lean a picture to the right, like italic letters. Its points move sideways, and those at the height of the origin stay where they are.", "lean", { show: "lean(p, angle)", eg: "square(1).lean(20°)" });
def("fade(p: look, k: any)", "Set the opacity, from 0 for invisible to 1 for solid. A function of a point gives each part of the picture an opacity of its own. A color can be faded too, also in a function that colors points.", (C, S, n, { p, k }) => {
  if (k.t.k === "fn") {
    p = C.toPic(p, n, S);
    const by = C.paint(k, n, S, p.t, "fade");
    return C.val(p.t, `R.mask(${C.js(p)}, ${by.e})`, any(p, by));
  }
  k = C.want("plain", { val: k, a: n.args?.at(-1)?.a }, n, S, "fade");
  if (p.t.k === "color") return C.val(SHEER, `${S.gl ? "" : "R."}fadec(${C.js(p)}, ${C.js(k)})`, any(p, k));
  return C.val(p.t, `R.fade(${C.js(p)}, ${C.js(k)})`, any(p, k));
}, { gl: true, eg: "circle(1).fade(p => 1 - |p|)" });
change("thick(p: pic, k: plain)", "Make lines and dots k times as heavy.", "thick");
def("pen(p: pic, w: num, end: num?)", "Draw lines with this width, in the units of the picture. If end is given, they get narrower or wider and have that width at their end.", (C, S, n, { p, w, end }) => {
  const t = [w, end].filter(Boolean).reduce((t, v) => measured(C, n, { t }, v, "pen"), p.t);
  return C.val(t, `R.pen(${[p, w, end].filter(Boolean).map((v) => C.js(v)).join(", ")})`, any(p, w, end));
}, { eg: "line((0, 0), (3, 1)).pen(0.4)" });
def("tube(p: pic, r: num, end: num?)", "Draw lines as round bars with this radius, which have a light side and a dark one. If end is given, they get thinner or thicker and have that radius at their end.", (C, S, n, { p, r, end }) => {
  const t = [r, end].filter(Boolean).reduce((t, v) => measured(C, n, { t }, v, "tube"), p.t);
  return C.val(t, `R.tube(${[p, r, end].filter(Boolean).map((v) => C.js(v)).join(", ")})`, any(p, r, end));
}, { eg: "line((0, 0), (3, 1)).tube(0.2)" });
def("edged(p: pic, w: num, color: color?)", "A shape with a line around it. w is the width of the line, and without a color it has that of the ink. A boxed text gets the line around its box.", (C, S, n, { p, w, color }) =>
  C.val(measured(C, n, p, w, "edged"), `R.rimmed(${C.js(p)}, ${C.js(w)}${color ? `, ${C.js(color)}` : ""})`, any(p, w, color)), { eg: "square(2).edged(0.1) #gold" });
def("outline(p: pic, w: num?)", "Draw only the edge of a shape. w is the width of the line, in the units of the picture.", (C, S, n, { p, w }) =>
  w ? C.val(measured(C, n, p, w, "outline"), `R.pen(R.outline(${C.js(p)}), ${C.js(w)})`, any(p, w)) : C.val(p.t, `R.outline(${C.js(p)})`, p.dyn), { show: "outline(p, w)", eg: "square(2).outline" });
def("dashed(p: pic, on: num?, off: num?, from: num?, round: bool?, slant: plain?)", "Draw lines dashed. The length of the dashes and of the gaps between them can be given in the units of the picture, and so can the place on the line where the first dash starts. round: yes gives them round ends, and slant: 45° cuts those of a line with a pen at that angle.", (C, S, n, { p, on, off, from, round, slant }) => {
  const t = [on, off, from].filter(Boolean).reduce((t, v) => measured(C, n, { t }, v, "dashed"), p.t);
  return C.val(t, `R.dashed(${[p, on, off, from, round, slant].map((v) => (v ? C.js(v) : "undefined")).join(", ")})`, any(p, on, off, from, round, slant));
}, { eg: "line((0, 0), (4, 0)).dashed" });
def("fill(p: pic, f: fn)", "Color each point of a picture with a function of its position. The points are those of the picture, wherever it is moved to afterwards. On a ball they are points in space, and a second input says how much light falls there, from −1 to 1.", (C, S, n, { p, f }) => {
  const by = C.paint(f, n, S, p.t, "fill");
  return C.val({ ...p.t, tint: "" }, `R.fill(${C.js(p)}, ${by.e})`, any(p, by));
}, { eg: "square(2).fill(p => mix(#coral, #navy, p.y + 0.5))" });
def("lift(p: pic, h: one, k: plain?)", "Lift a picture off the paper by h, so that it casts a soft shadow below it. With a point like (3, -4), the shadow falls to that side. k makes it stronger or weaker.", (C, S, n, { p, h, k }) => C.val(measured(C, n, p, h, "lift"), `R.lift(${C.js(p)}, ${C.js(h)}${k ? ", " + C.js(k) : ""})`, any(p, h, k)), { eg: "square(2).lift(0.2) #gold" });
def("clip(p: pic, by: pic)", "Show only the part of a picture that is inside a shape. A line cuts with what its pen covers, and a text with its letters.", (C, S, n, { p, by }) => C.val({ ...p.t, d: joinDim(C, n, p.t.d, by.t.d) }, `R.clip(${C.js(p)}, ${C.js(by)})`, any(p, by)), { eg: "square(2).clip(circle(1.2))" });
sizedBy("blur", "Blur a picture. r is how far its edges spread, in the units of the picture.", "r", { eg: "circle(1).blur(0.2)" });
def("shutter(p: pic, open: time)", "Blur what moves in a picture, as on a film whose shutter is open for that long. What stands still stays sharp, and fast flicker gets weaker.", (C, S, n, { p, open }) =>
  C.val(p.t, `R.shutter(${n.id}, ${C.js(p)}, ${C.js(open)}, [${n.s}, ${n.e}])`, any(p, open)), { eg: "circle(0.5).at(3 * cos(5(0..)), 0).shutter(0.2s)" });
def("hold(p: pic, time: time)", "A picture that only changes every so often, as in stop motion. A large number that counts is easier to read if it changes four times a second.", (C, S, n, { p, time }) =>
  C.val(p.t, `R.pose(${n.id}, ${C.js(p)}, ${C.js(time)})`, any(p, time)), { eg: '"{0..100}".size(2).hold(0.25s)' });
change("draw(p: pic, k: plain)", "The first part of a picture, as if it were being drawn by hand. With k = 0 there is nothing yet, and with k = 1 it is finished. Text is typed.", "draw", { eg: 'draw("Hello, world.", 0..1)' });
change("pop(p: pic, k: plain)", "A picture that comes in: at k = 0 it isn’t there, on the way it grows a little too large, and at k = 1 it is complete. In circle(1) by pop, k goes from 0 to 1 when the circle comes.", "pop", { eg: 'circle(1).pop(0..1)' });
change("land(p: pic, k: plain)", "A picture that comes down onto the page like a stamp, as k goes from 0 to 1. At first it is too large, and in space it is too high. Write it as x by land.", "land", { eg: '"paid".size(1).land(0..1)' });
change("rise(p: pic, k: plain)", "A picture that comes in from a little further down, as k goes from 0 to 1. Write it as x by rise.", "rise", { eg: '"up".size(1).rise(0..1)' });
// Motions that have a side, as in by wipe(top)
const sideOf = (C, n, from, like) => {
  const { side } = from ? C.sided(from, n, true).t : {};
  if (from && (!side || side === "center")) C.fail(n, "This motion comes from the left, right, top or bottom.", `Like ${like}`);
  return side;
};
const sideways = (name, doc, more) =>
  def(`${name}(p: pic, k: plain, from: any?)`, doc, (C, S, n, { p, k, from }) => {
    const side = sideOf(C, n, from, `x by ${name}(top)`);
    return C.val(p.t, `R.${name}(${C.js(p)}, ${C.js(k)}${side ? `, "${side}"` : ""})`, any(p, k));
  }, more);
sideways("wipe", "A picture that is uncovered from left to right, as k goes from 0 to 1. Write it as x by wipe, or as x by wipe(top) to begin at another side.", { eg: '"left to right".size(1).wipe(0..1)' });
sideways("grow", "A picture that grows from its lower edge, or from its left edge if it is more than twice as wide as high, as k goes from 0 to 1. Write it as x by grow, or as x by grow(top) for another edge.", { eg: "rect(1, 3).grow(0..1)" });
def("slide(p: pic, k: plain, from: any?)", "A picture that comes from outside of the frame, as k goes from 0 to 1. Write it as x by slide if it comes from the right, or as x by slide(left).", (C, S, n, { p, k, from }) =>
  C.val(p.t, `R.slide(${n.id}, ${C.js(p)}, ${C.js(k)}, "${sideOf(C, n, from, "x by slide(left)") ?? "right"}", [${n.s}, ${n.e}])`, any(p, k)), { eg: "square(1).slide(0..1)" });
change("cut(p: pic, k: plain)", "A picture that is there at once, as soon as k is above 0. Write it as x by cut, or film by cut for the change between scenes.", "cut", { eg: '"now".size(1).cut(0..1)' });
def("push(old: pic, new: pic, k: plain, from: any?)", "For film by push: the next scene comes from the right and pushes the last one out of the frame. With film by push(bottom) it comes from below, and left and top work as well.", (C, S, n, { old, new: next, k, from }) =>
  C.val(C.layers(old.t, next.t, n), `R.push(${n.id}, ${C.js(old)}, ${C.js(next)}, ${C.js(k)}, "${sideOf(C, n, from, "film by push(bottom)") ?? "right"}", [${n.s}, ${n.e}])`, any(old, next, k)), { eg: "push(circle(1), square(2), 0..1)" });
change("glow(p: pic)", "Draw a picture as light, which is added to what was drawn before it.", "glow");
// With by, these get a k that speeds up and slows down again. The others above have a movement of their own.
for (const name of ["draw", "fade", "scale"]) STD[name].soft = true;
def("ink(p: pic, c: color)", "Color a picture. The same as writing a #color after it, but the color can be computed.", (C, S, n, { p, c }) => C.ink(p, c, S), { eg: "dot(p).ink(hue(0.3))" });
// Splits lines of code into those that don't depend on x and the rest.
function apart(lines, x) {
  // A loop counts as one piece, from its first line to its last.
  const parts = [];
  let depth = 0;
  for (const l of lines) {
    if (depth) parts.at(-1).push(l);
    else parts.push([l]);
    for (const c of l.replace(/"(\\.|[^"\\])*"/g, "")) depth += c === "{" ? 1 : c === "}" ? -1 : 0;
  }
  const all = parts.map((p) => {
    const text = p.join("\n"),
      made = /^(const|let) /.test(text) ? [...p[0].matchAll(/(?:^(?:const|let) |, )(_\w+) = /g)].map((m) => m[1]) : [];
    return { p, made, plain: made.length > 0 && p.length === 1, refs: new Set(text.match(/\b_\w+/g)) };
  });
  const near = new Set([x]),
    made = new Set(all.flatMap((a) => a.made));
  for (let was = 0; was !== near.size; ) {
    was = near.size;
    for (const a of all)
      if ([...a.refs].some((r) => near.has(r))) {
        a.made.forEach((m) => near.add(m));
        // A loop can write to variables that were made before it, so these have to be made again too.
        if (!a.plain) for (const r of a.refs) if (made.has(r)) near.add(r);
      }
  }
  const stays = (a) => [...a.refs].some((r) => near.has(r));
  return [all.filter((a) => !stays(a)), all.filter(stays)].map((list) => list.flatMap((a) => a.p));
}
def("trail(p: node, last: time?)", "The path a moving point has taken. If you give it a function, that function gets the time since each past moment and returns the point where it should be drawn: trail(ago => (-ago, y)).", (C, S, n, { p, last }) => {
  const out = { lines: [] };
  const inner = C.scope(S, S, { out });
  inner.replay = { memo: new Map(), out };
  let v = C.one(p, inner),
    code = "",
    ago = 0;
  if (v.t.k === "fn") {
    // The parts that don't depend on the time since that moment are computed once.
    const takes = v.t.def?.clauses[0].params.length ?? 1;
    if (takes !== 1) C.fail(p, `trail gives this function one value, the time since each moment, but the function takes ${takes}.`, "Write it like this: trail(ago => (-ago, y)).");
    const each = { lines: [] },
      x = C.tmp(),
      here = C.scope(inner, inner, { out: each });
    here.replay = { memo: new Map(inner.replay.memo), out: each };
    v = C.one({ k: "ready", val: C.apply(v, [C.val(num(TIME, "s:1"), x, true)], p, here), s: p.s, e: p.e }, here);
    const [once, again] = apart(each.lines, x);
    out.lines.push(...once);
    code = `(${x}) => { ${again.join("\n")}\nreturn ${v.t.k === "vec" ? C.js(v) : 0}; }`;
    ago = /\bR\.(flow|now|clock|mouse|dial|onward|phase|why|trail)\b|\.at\(/.test(code) ? 2 : 1;
  }
  if (v.t.k !== "vec") C.fail(p, `trail follows a point, but this is ${describe(v.t)}.`);
  return C.val(pic(v.t.d, { tint: v.t.tint, u: v.t.u }), `R.trail(${n.id}, "${C.tmp()}", () => { ${out.lines.join("\n")}\nreturn ${code || C.js(v)}; }, ${last ? C.js(last) : 0}${ago ? ", " + ago : ""})`, true);
}, { show: "trail(p, last?)", eg: "trail(planet.at)" });

def("sample(p: node, at: point)", "The color of a picture at a point, for a function that colors points. Where the picture is empty, it is white.", (C, S, n, { p, at }) => {
  if (!S.gl) C.fail(n, "sample only works in a function that colors each point, like the one for fill.", 'For example: rect(4, 2).fill(p => sample(photo, p))');
  if (at.t.n !== 2) C.fail(n, "sample needs a point with two coordinates.");
  return C.val(COLOR, C.sample(p, at, n, S), true);
}, { gl: true, show: "sample(picture, point)", eg: 'photo = image("card.png", 4)\nrect(4, 2).fill(p => sample(photo, (p.x, -p.y)))' });

chapter("Arranging pictures", "These place one picture relative to another, so that you don’t have to compute coordinates.");
const place = (name, doc, dx, dy) =>
  def(`${name}(p: pic, other: any, gap: any?, side: any?)`, doc, (C, S, n, { p, other, gap, side }) => {
    ({ gap, side } = lineUp(C, S, n, gap, side, dy !== 0));
    other = other.t.k === "vec" ? C.val(pic(other.t.d, { u: other.t.u }), `R.spot(${C.js(other)})`, other.dyn) : C.toPic(other, n, S);
    // In the units of the graph it is placed on the graph. Otherwise it is placed beside it.
    if (p.t.d !== other.t.d && p.t.d !== "*") (p = C.whole(p, n)), (other = C.whole(other, n));
    return C.val({ ...p.t, d: joinDim(C, n, p.t.d, other.t.d), u: p.t.u || other.t.u, free: false }, `R.place(${C.js(p)}, ${C.js(other)}, ${dx}, ${dy}, ${gap ? C.js(gap) : "null"}${side})`, any(p, other, gap));
  });
const rowOf = (C, S, n, pics, gap, side, down) => {
  ({ gap, side } = lineUp(C, S, n, gap, side, down));
  const { d, u } = pics.t.of;
  const e = mixed(d) ? `${C.js(pics)}.map((p) => R.graph(${n.id}, p))` : C.js(pics);
  return C.val(mixed(d) ? pic("*", { free: true }) : pic(d, { u, free: true }), `R.row(${e}, ${gap ? C.js(gap) : "null"}, ${down}${side})`, any(pics, gap));
};
place("above", "Place a picture above another one, or above a point. After the distance, left or right lines up those edges of the two.", 0, 1);
place("below", "Place a picture below another one, or below a point.", 0, -1);
place("leftOf", "Place a picture to the left of another one. Text to the left of a point ends there.", -1, 0);
place("rightOf", "Place a picture to the right of another one. Text to the right of a point starts there.", 1, 0);
place("inside", "Place a picture in the middle of another one.", 0, 0);
// Everything can be turned into a picture, so text and numbers can stand in a row too.
const drawn = (C, S, n, xs) => {
  if (["pic", "never"].includes(xs.t.of.k)) return xs;
  const x = C.tmp(),
    p = C.toPic(C.val(xs.t.of, x, xs.dyn), n, S);
  return C.val(list(p.t), `${C.js(xs)}.map((${x}) => ${C.js(p)})`, xs.dyn);
};
def("row(pics: list, gap: any?, side: any?)", "Pictures side by side. They can be given as a list, or as the lines of a block: row(0.4) { a; b }. With top or bottom, they line up at that edge, and with bottom, texts of different sizes stand on one line.", (C, S, n, { pics, gap, side }) => rowOf(C, S, n, drawn(C, S, n, pics), gap, side, 0));
def("column(pics: list, gap: any?, side: any?)", "Pictures from top to bottom. With left or right, as in column(0.4, left) { a; b }, they line up at that edge.", (C, S, n, { pics, gap, side }) => rowOf(C, S, n, drawn(C, S, n, pics), gap, side, 1));
def("grid(pics: list, columns: plain, gap: any?, side: any?)", "Pictures in rows of the same length. A column is as wide as its widest picture. The gap can be a pair, as in grid(3, (40, 10)). With left or right, pictures line up at that edge of their column.", (C, S, n, { pics, columns, gap, side }) => {
  pics = drawn(C, S, n, pics);
  ({ gap, side } = lineUp(C, S, n, gap, side, true, true));
  const { d, u } = pics.t.of,
    e = mixed(d) ? `${C.js(pics)}.map((p) => R.graph(${n.id}, p))` : C.js(pics);
  return C.val(mixed(d) ? pic("*", { free: true }) : pic(d, { u, free: true }), `R.grid(${e}, ${C.js(columns)}, ${gap ? C.js(gap) : "null"}${side || ", null"}, [${n.s}, ${n.e}])`, any(pics, columns, gap));
}, { eg: "grid(5) { circle(k / 25) for k in 1..20 }" });

def("group(p: pic)", "Several pictures as one. What stands behind it is for all of them: group.at(3, 0) #red, with the pictures in the lines below it.", (C, S, n, { p }) => p, { eg: "group.spin(20°)\n  square(1)\n  circle(0.3).at(1, 1) #coral" });
change("behind(p: pic)", "Draw a picture behind everything else on the page, like a wire that leads to a card that is there already. In a film, it stays in front of what stands above the sentences of its scene.", "behind", { eg: "square(1).behind" });
change("loose(p: pic)", "A picture that takes no room. What is around it or next to it is placed as if it weren’t there, so nothing else moves when it does.", "loose", { eg: "square(1).loose" });

chapter("Measuring pictures", "Measurements of a picture, for use in the rest of the program.");
// The slope of a distance over time is a speed, and the area under a speed is a distance.
const measure = (name, doc, f) =>
  def(`${name}(p: pic)`, doc, (C, S, n, { p: a }) => {
    const [dx, dy] = axes(a.t.d),
      [ux, uy] = axes(a.t.u);
    return C.val(f(dx, dy, ux, uy), `R.measure(${C.js(a)}, "${name}")`, a.dyn);
  }, { show: `p.${name}` });
def("along(p: pic, k: plain)", "The point on a line, a curve or an outline at a part k of its length, from 0 at the beginning to 1 at the end.", (C, S, n, { p, k }) =>
  C.val(vecT(2, p.t.d, p.t.u), `R.along(${C.js(p)}, ${C.js(k)}, [${n.s}, ${n.e}])`, any(p, k)), { eg: "dot(circle(1).along(0..1))" });
measure("area", "The area inside the outline of a shape. The areas of several shapes are added up, even where they overlap.", (dx, dy, ux, uy) => (dmul(dy, dx) === "" ? num() : num(dmul(dy, dx), umul(uy, ux, 1, dmul(dy, dx)))));
measure("width", "The width.", (dx, dy, ux) => num(dx, ux));
measure("height", "The height.", (dx, dy, ux, uy) => num(dy, uy));
def("opacity(p: look)", "How much a picture or a color covers what is behind it, from 0 to 1. While a picture fades in, it goes from 0 to 1.", (C, S, n, { p }) =>
  C.val(NUM, p.t.k !== "color" ? `R.measure(${C.js(p)}, "opacity")` : p.t.sheer ? `${C.js(p)}${S.gl ? ".a" : "[3]"}` : S.gl ? "1." : "1", p.dyn), { gl: true, show: "p.opacity" });
measure("slope", "The slope of a line or a ramp.", (dx, dy, ux, uy) => (dx === dy ? num() : num(dmul(dy, dx, -1), umul(uy, ux, -1, dmul(dy, dx, -1)))));
for (const [name, doc] of [["center", "The middle."], ["top", "The middle of the top edge."], ["bottom", "The middle of the bottom edge."], ["left", "The middle of the left edge."], ["right", "The middle of the right edge."]])
  def(`${name}(p: pic)`, doc, (C, S, n, { p }) => C.val(vecT(2, p.t.d, p.t.u), `R.measure(${C.js(p)}, "${name}")`, p.dyn), { show: `p.${name}` });

// ---------------------------------------------------------------- the view
chapter("The frame", "Without a frame, the view is as large as what is drawn. With one it is fixed, as in a video or a slide.");
def("frame(w: num, h: num, margin: num?, side: any?)", "Show the part of the picture that is w wide and h tall, with the origin in the middle. It can be moved and scaled like a picture, and works like a camera. With a margin it is a page, and text begins in its upper left corner, or at the top in the middle if center is given as well.", (C, S, n, { w, h, margin, side }) => {
  if (!C.sameDim(w.t.d, h.t.d)) C.fail(n, `The width here is ${describe(w.t)} and the height is ${describe(h.t)}.`, "Give both the same kind of number, like frame(8, 10).");
  side &&= C.sided(side, n, true).t.side;
  if (side !== undefined && !["left", "center", "right"].includes(side)) C.fail(n, "The lines of a page can stand at the left, at the center or at the right.", "Like frame(16, 9, 1, center).");
  return C.val(pic(w.t.d, { u: w.t.u || h.t.u }), `R.frame(${n.id}, ${C.js(w)}, ${C.js(h)}${margin ? ", " + C.js(margin) : ""}${side ? `, "${side}"` : ""})`, any(w, h, margin));
}, { eg: "frame(8, 10)" });
def("paper(c: color, ink: color?)", "Color the background. What has no color of its own is drawn in ink, which is dark on light paper and light on dark paper.", (C, S, n, { c, ink }) =>
  C.val(pic("*"), `R.paper(${n.id}, ${C.js(c)}${ink ? ", " + C.js(ink) : ""})`, any(c, ink)), { eg: "paper(#navy)" });

chapter("Films", "What a film says, and how far it has come.");
def("captions(most: num?, lines: num?, soon: any?)", "The words of a film as they are said, in one line with at most 30 letters unless you give other numbers. One of two lines can be longer if the sentence breaks better there. What is still to be said is half visible, or as soon says, with a color or a number. What the picture shows with said isn’t repeated.", (C, S, n, { most, lines, soon }) => {
  C.captioned = true;
  if (soon && soon.t.k !== "color" && !(soon.t.k === "num" && C.sameDim(soon.t.d, ""))) C.fail(n, `soon is a color or a number from 0 to 1, but this is ${describe(soon.t)}.`, "Like captions(30, 1, #gray), or captions(30, 1, 40%)");
  return C.val(pic("*", { free: "low" }), `R.captions(${n.id}, ${most ? C.js(most) : 30}, ${lines ? C.js(lines) : 1}${soon ? `, ${C.js(soon)}` : ""})`, true);
}, { eg: 'film { "Here is a circle." circle(1); captions(20).at(0, -2) }' });
def("now(p: pic)", "The word that the narrator is saying, at its place in captions or in a spoken text. While nothing is said, this is empty.", (C, S, n, { p }) => C.val(within(p), `R.uttered(${C.js(p)})`, true), { eg: 'film { "A circle has a center." words = captions(20).size(1); words; words.now.boxed #gold }' });
def("since(p: pic)", "How long ago the narrator said a word, as in since(\"three\"), how long ago captions came, or how long ago the word that now returns was said.", (C, S, n, { p }) => {
  const said = [n.args?.at(-1)?.a, n.a].find((x) => x?.k === "text");
  return C.val(num(TIME, "s:1"), said ? C.sinceSaid(n, said, S) : `R.since(${C.js(p)})`, true);
}, { eg: 'film { "A circle has a center." words = captions(20).size(1); rect(2 * smooth(words.now.since, 0s, 0.2s), 0.1).at(0, -1); words }' });
// These are about the film that the program shows.
const filmed = (C, n) => C.filming || C.fail(n, "There is no film in this program.", "progress and scenes say how far a film has come, and when its scenes begin.");
value("progress", "How much of the film is over, from 0 to 1.", (C, S, n) => {
  filmed(C, n);
  const v = C.val(NUM, "R.progress()", true);
  return S.gl ? C.uniform(v, S, n, n) : v;
}, { eg: 'film { "This line is as long as the film." rect(8 * progress, 0.2) }' });
value("scenes", "The scenes of the film, as a list of records. Each has a title, a start and an end, where 0 is the beginning of the film and 1 its end, as for progress.", (C, S, n) => {
  filmed(C, n);
  return C.val(list(rec({ title: TEXT, start: NUM, end: NUM })), "R.scenes()", true);
}, { gl: false, eg: 'film { scene "One" { "This is the first scene." } scene "Two" { "And this is the second." } row(1) { s.title for s in scenes if s.start <= progress } }' });

// ---------------------------------------------------------------- color
chapter("Color", "Colors start with #. In a painting, colors brighter than white glow.");
const COLOR_FN = (sig, doc, js) =>
  def(sig, doc, (C, S, n, a) => {
    const vs = Object.values(a);
    return C.val(COLOR, `${S.gl ? "" : "R."}${js}(${vs.map((v) => C.js(v)).join(", ")})`, any(...vs));
  }, { gl: true });
COLOR_FN("rgb(r: plain, g: plain, b: plain)", "Red, green and blue, each from 0 to 1.", "rgb");
COLOR_FN("hue(k: plain)", "A color from the color wheel, once around as k goes from 0 to 1.", "hue");
COLOR_FN("fire(k: plain)", "The color of a hot object. As k rises it goes from black through red, orange and white to blue.", "fire");
def("spectrum(wavelength: num)", "The color of light with this wavelength. It is black outside the visible range, about 400nm to 700nm.", (C, S, n, { wavelength: w }) => {
  if (w.t.d !== LENGTH) C.fail(n, "A wavelength is a length, like 550nm.");
  return C.val(COLOR, `${S.gl ? "" : "R."}spectrum(${C.js(w)} * ${S.gl ? "1e9" : "1e9"})`, w.dyn);
}, { gl: true, eg: "spectrum(550nm)" });
COLOR_FN("stars(look: space)", "The color of a starry sky in a given direction.", "stars");

// ---------------------------------------------------------------- pictures in space
// A camera is a place and where it looks. These can also be together in a record. flat: whether it can be one without a place
function cameraOf(C, S, n, { from, to, zoom, blur, light }, flat) {
  if (from?.t.k === "rec") {
    const { f } = from.t;
    for (const key of Object.keys(f)) if (!CAMERA.includes(key)) C.fail(n, `A camera has from, to, zoom, blur and light, but this record has “${key}”.`, "Like (from: (0, -8, 3), to: (0, 0, 1), zoom: 1.5).");
    const all = C.bind(from, S);
    [from, to, zoom, blur, light] = CAMERA.map((key, i) => (f[key] ? C.field(all, key, n) : [null, to, zoom, blur, light][i]));
  }
  if (from && flat && from.t.k === "vec" && from.t.n === 2) C.fail(n, "from is the place of a camera in space, and this is a flat point.", "In space it has three coordinates, like from: (0, -8, 3). To look at a point of a flat picture, write to: (3, 4).");
  if (!from && flat && (to ? to.t.n !== 3 : zoom)) {
    if (to && to.t.k !== "vec") C.fail(n, `to is a point of the picture, but this is ${describe(to.t)}.`, "Like to: (3, 4). That point comes to the middle of the page.");
    if (blur || light) C.fail(n, `A camera without a from looks straight at a flat picture, so it has no ${blur ? "blur" : "light"}.`, "Give it only to and zoom, like (to: (3, 4), zoom: 2).");
  } else if (!from) C.fail(n, "This doesn’t say where the camera is.", `It needs a from, like (from: (0, -8, 3))${flat ? ". For a part of a flat picture, give it to and zoom, like (to: (3, 4), zoom: 2)" : ""}.`);
  else for (const [name, v] of [["from", from], ["to", to]]) if (v && !(v.t.k === "vec" && v.t.n === 3)) C.fail(n, `${name} is a point in space, but this is ${describe(v.t)}.`, "Like from: (0, -8, 3). x goes to the right, y away from us, and z up.");
  if (zoom && !(zoom.t.k === "num" && C.sameDim(zoom.t.d, ""))) C.fail(n, `zoom is a number, but this is ${describe(zoom.t)}.`);
  if (blur && blur.t.k !== "num") C.fail(n, `blur is a length, but this is ${describe(blur.t)}.`);
  if (light && !(light.t.k === "vec" && light.t.n === 3)) C.fail(n, `light is a direction in space, but this is ${describe(light.t)}.`, "Like (-1, -1, 2), which points to the left, to the front and up.");
  return { from, to, zoom, blur, light };
}
chapter("Space", "In space, x goes to the right, y away from us and z up. A flat picture lies on the ground, where z is 0, so (p, 3) is 3 above the point p. Without seen, the reader looks at a picture in space from the front and can turn it.");
def("seen(p: any, from: any?, to: any?, zoom: plain?, blur: num?, light: space?)", "What a camera sees of a picture in space. It looks at the origin, or at the point to. With a blur, only what is as far away as that point is sharp, and the light comes from light. Without a from, the picture is flat, and to comes to the middle of the page. For a point, seen gives its place there.", (C, S, n, { p, ...eye }) => {
  const { from, to, zoom, blur, light } = cameraOf(C, S, n, eye, true),
    cam = `{ ${from ? `from: ${C.js(from)}, ` : ""}to: ${to ? C.js(to) : from ? "[0, 0, 0]" : "R.center()"}, zoom: ${zoom ? C.js(zoom) : 1}${blur ? `, blur: ${C.js(blur)}` : ""}${light ? `, light: ${C.js(light)}` : ""} }`,
    same = (d) => {
      const [unit, own] = [d, (from ?? to)?.t.d].map((x) => (x === "*" || C.sameDim(x, "") ? "with plain numbers" : `with ${describe(num(x))}`));
      if (d !== "*" && !mixed(d) && ![from, to, blur].every((v) => !v || C.sameDim(v.t.d, d))) C.fail(n, `The camera is placed ${own}, but the picture is drawn ${unit}.`, "Both need the same unit.");
    };
  if (!from) {
    if (p.t.k === "vec" && p.t.n === 3) C.fail(n, "This is a point in space, and a camera without a from sees only flat pictures.", "Give it a from, like (from: (0, -8, 3)).");
    if (p.t.k !== "vec") p = C.toPic(p, n, S);
    same(p.t.d);
    return p.t.k === "vec" ? C.val(p.t, `R.viewedAt(${C.js(p)}, ${cam})`, true) : C.val({ ...p.t, loose: undefined, free: false }, `R.viewed(${C.js(p)}, ${cam})`, any(p, to, zoom));
  }
  if (p.t.k === "vec") {
    same(p.t.d);
    const [x, y, z] = C.coords(C.bind(p, S)),
      at = C.js(C.bind(C.val(vecT(2), `R.spotted([${x}, ${y}, ${z ?? 0}], ${cam})`, true), S)); // the reader can turn the camera
    return C.val(vecT(2), null, true, { c: [`${at}[0]`, `${at}[1]`] });
  }
  p = C.toPic(p, n, S);
  same(p.t.d);
  return C.val(pic("*", { tint: p.t.tint }), `R.seen(${n.id}, ${C.js(p)}, ${cam})`, any(p, from, to, zoom, blur, light));
}, { eg: "square(2).raised(1).seen(from: (3, -8, 5))" });
def("raised(p: pic, h: num)", "The solid that a flat shape makes when it is raised to a height. A square makes a block and a circle a cylinder. Without a color it is gray.", (C, S, n, { p, h }) => C.val({ ...measured(C, n, p, h, "raised"), shape: undefined }, `R.raised(${C.js(p)}, ${C.js(h)})`, any(p, h)), { eg: "circle(1).raised(2)" });
def("ball(r: num)", "A ball of radius r. With fill, a function can color each point of it.", (C, S, n, { r }) => shape(C, S, n, "ball", [r], r.t.d, { shape: "ball" }), { eg: "ball(1).at(0, 0, 1)" });
def("tilt(p: pic, angle: plain)", "Tilt a picture up. It turns around the x axis, so a flat one stands upright at 90°.", (C, S, n, { p, angle }) => C.val(p.t, `R.tilt(${C.js(p)}, ${C.js(angle)})`, any(p, angle)), { eg: "square(2).tilt(90°)" });
def("shadow(p: pic, dark: plain?)", "The shadow that a picture in space throws on the ground, where z is 0. dark says how dark it is, from 0 to 1. The light comes from the upper left, or from where the camera’s light says.", (C, S, n, { p, dark }) => C.val({ ...p.t, tint: "", shape: undefined }, `R.shade(${C.js(p)}, ${dark ? C.js(dark) : 0.3})`, any(p, dark)), { eg: "{ ball(1).at(0, 0, 1).shadow; ball(1).at(0, 0, 1) }" });
def("facing(p: pic)", "Turn a flat picture towards the camera, wherever that is.", (C, S, n, { p }) => C.val(p.t, `R.facing(${n.id}, ${C.js(p)})`, p.dyn), { eg: '"north".size(1).facing.at(1, 2, 3)' });

// ---------------------------------------------------------------- functions of a pixel
chapter("Painting", "These run a function once for every pixel, on the GPU.");
def("paint(f: fn)", "Color every point of the picture with a function.", (C, S, n, { f }) => C.paint(f, n, S), { eg: "paint(p => mix(#navy, #cyan, |p|))", pixel: "paint fills the whole picture, so it can’t be used in code that runs for each pixel." });
def("view(f: fn, from: any, to: space?, zoom: plain?)", "A camera. For each pixel it calls f with the position of the eye and the direction it looks in.", (C, S, n, { f, ...eye }) => C.view({ f, ...cameraOf(C, S, n, eye) }, n, S), { eg: "view(light, from: (0, -14, 2))" });
def("lap(h: node)", "The Laplacian of a field, which compares a point with the average of its neighbors.", (C, S, n, { h }) => C.laplacian(h, n, S), { gl: true });

// ---------------------------------------------------------------- functions of time
chapter("Sound", "Sound is a function of time. A film can also ask for recordings of sounds, music and voices, and says what they are like.");
// What is heard takes no space in a picture.
const HEARD = { k: "pic", d: "*", tint: "" };
// Inputs that are given by their names
const inputs = (of) => Object.entries(of).map(([name, kind]) => ({ name, kind }));
// Those that are given, as an object for the running program
const given = (C, n, all) => {
  for (const name of ["above", "below"])
    if (all[name] && !C.sameDim(all[name].t.d, PITCH)) C.fail(n, `“${name}” is a pitch, but this is ${describe(all[name].t)}.`, `Write it with a unit: ${name}: 300Hz`);
  return `{ ${Object.entries(all).flatMap(([name, v]) => (v ? [`${name}: ${C.js(v)}`] : [])).join(", ")} }`;
};
const PITCH = UNITS.Hz.d;
// A recording can only be asked for by a film, because only a film has somebody who makes it.
const recorded = (C, n, what) => C.filming || C.loose || C.fail(n, `Only a film can have ${what}.`, "On a page, sound is a function of time: sound(t => sin(τ * 440Hz * t))");
def("sound(f: any, loud: plain?, pitch: plain?)", "Play a function of time. It should return numbers from −1 to 1, or pairs of them for the left and right ears. A film can describe a sound in words instead, and is then played with a recording of it. With pitch: 2 it is twice as fast and an octave higher.", (C, S, n, { f, ...how }) => {
  const more = how.loud || how.pitch;
  if (f.t.k === "text") {
    recorded(C, n, "a sound that is described in words");
    return C.val(HEARD, `R.sound(${n.id}, null, false, ${given(C, n, { about: f, ...how })})`, true);
  }
  if (f.t.k !== "fn") C.fail(n.args?.[0]?.a ?? n, `sound needs a function of time or a description here, but this is ${describe(f.t)}.`, "Like this: sound(t => sin(τ * 440Hz * t))");
  let g;
  try {
    g = C.fnFor(f, [num(TIME, "s:1")], n);
  } catch (e) {
    // This is usually caused by sin(440t).
    if (e instanceof Fault && /this is a time/.test(e.message)) e.hint = "The function is given a time, so a pitch needs a unit: sound(t => sin(τ * 440Hz * t)).";
    throw e;
  }
  const t = g.ret,
    wide = t.k === "vec" && t.n === 2;
  if ((t.k !== "num" && !wide) || (t.d && t.d !== "*")) C.fail(n, `A sound is a plain number for every moment, but this function gives ${describe(t)}.`, t.d ? "Divide by the most it can be, so that it stays between −1 and 1." : null);
  return C.val(HEARD, `R.sound(${n.id}, ${g.name}, ${wide}${more ? `, ${given(C, n, how)}` : ""})`, true);
}, { eg: "sound(t => sin(τ * 440Hz * t))", pixel: "A pixel can’t make a sound. Put sound on a line of its own." });
def("hiss(t: num, pitch: num, width: num, nth: plain?)", "Noise around a pitch, for sounds such as wind, rain or steam. t is the time, and width is how far the noise reaches, half of it below the pitch and half above. hiss(t, pitch, width, 2) is another one of the same kind.", (C, S, n, { t, pitch, width, nth }) => {
  for (const [x, d, needs] of [[t, TIME, "the time"], [pitch, PITCH, "a pitch in Hz"], [width, PITCH, "a width in Hz"]])
    if (!C.sameDim(x.t.d, d)) C.fail(n, `hiss needs ${needs} here, but this is ${describe(x.t)}.`, "Like this: sound(t => hiss(t, 600Hz, 300Hz))");
  return C.val(NUM, `R.hiss(${[t, pitch, width, ...(nth ? [nth] : [])].map((x) => C.js(x)).join(", ")})`, any(t, pitch, width, nth));
}, { eg: "sound(t => hiss(t, 600Hz, 300Hz))", pixel: "hiss is for sounds. In a picture, noise has a random value for each point." });
def("music(words: text?)", "Music for a film, described for whoever records it. It goes on until other music begins. take is the number of a recording, and bar says where it begins. Without words, this changes the music that is playing.", (C, S, n, { words, ...how }) => {
  recorded(C, n, "music");
  if (!words && !Object.keys(how).length) C.fail(n, "This doesn’t say anything about the music.", 'For example: music("a slow piano", tempo: 80), or music(loud: 0.5) for the one that is playing');
  const own = !words && ["key", "tempo", "beats", "take", "bar"].find((x) => how[x]);
  if (own) C.fail(n, `“${own}” is about new music, so this needs a description of it.`, 'For example: music("a slow piano", tempo: 80)');
  return C.val(HEARD, `R.sound(${n.id}, null, false, ${given(C, n, { about: words, ...how })}, true)`, true);
}, { show: "music(words?, key?, tempo?, beats?, take?, bar?, loud?, above?, below?)", named: inputs({ key: "text", tempo: "plain", beats: "plain", take: "plain", bar: "plain", loud: "plain", above: "num", below: "num" }), eg: 'music("a slow piano, a little sad", key: "D minor", tempo: 72)' });
def("voice(words: text?)", "How a film, a scene or a sentence is spoken. pace and loud are 1 for the usual voice. With a name it is another speaker: ai = voice(\"a friendly computer\") says ai: \"Hello.\"", (C, S, n, { words, ...how }) => C.val({ k: "voice" }, `R.voice(${given(C, n, { about: words, ...how })})`, any(words, ...Object.values(how))), { show: "voice(words?, pace?, loud?, mood?, above?, below?)", named: inputs({ pace: "plain", loud: "plain", mood: "text", above: "num", below: "num" }), eg: 'voice("a friendly computer", pace: 1.1, mood: "calm")' });

// ---------------------------------------------------------------- input
chapter("Input", "Values that depend on the reader.");
value("pixel", "The size of one pixel, in the units of the point that the function of a fill, fade or paint gets. An edge that is this wide looks smooth at any size of the picture. In view, it is the size at a distance of 1.", (C, S, n) => C.pixel(S, n), { eg: "stripes(p) = clamp(0.5 + sin(80p.x) / (80 * pixel), 0, 1)\ncircle(1).fill(p => mix(#navy, #cream, stripes(p)))" });
value("mouse", "The position of the reader’s pointer. Until the pointer is over the picture, this moves about by itself.", (C, S) => (S.gl ? C.builtinUniform(S, "vec2", "uMouse", vecT(2)) : C.val(vecT(2), "R.mouse", true)));

def("percent(x: plain)", "Write a fraction as a percentage.", (C, S, n, { x }) => C.val(num("", "%:1", x.t.tint), C.js(x), x.dyn), { gl: true, hidden: true });
def("speed(f: any, k: num)", "Run a flow faster or slower.", (C, S, n, { f, k }) => {
  if (f.t.k !== "flow") C.fail(n, `speed changes how fast a flow runs, but this is ${describe(f.t)}.`);
  return C.speed(f, k, n, S);
}, { hidden: true, moves: true });
export { TEXT, unitOf, umul, upow };
