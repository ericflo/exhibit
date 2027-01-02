// The ways to prove a claim. They are tried in this order:
//   algebra     both sides are the same expression, for all values of all dials
//   induction   for a sum up to n: it is true at the start, and adding a term keeps it true
//   remainders  for divisibility: it is enough to check each possible remainder
//   stillness   both sides are equal at one point, and their difference has slope 0 everywhere
//   intervals   for an inequality: it holds on every piece of the range, using bounds for whole pieces
//   growth      for an inequality: it is true at one end, and from there the difference only grows
//   cases       a whole number has a limited number of values, so check them one at a time
//   calculus    in a flow: the rate of change is exactly 0, and the events don't change it either
// The algebra cancels x / x and (√x)², so afterward each divisor has to be shown not to be 0, and so on.
import { Frac, Stuck, allow, poly } from "./algebra.js";
import { Env, Reader, isNum, loopOf, stuck } from "./reader.js";
import { tooDeep } from "./lex.js";
import { digits } from "./types.js";

const ZERO = Frac.of(0n),
  ONE = Frac.of(1n);
// Errors that mean that a proof wasn't found.
export const gaveUp = (e) => {
  if (e instanceof TypeError && slips.length < 9) slips.push(e);
  return e instanceof Stuck || e instanceof RangeError || e instanceof TypeError || tooDeep(e);
};
export const slips = []; // A TypeError is a mistake in the prover, so the tests look at these.
export const list = (names) => (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0]);

// "a == b < c" and "p and q" are two claims each, and all(p for k in 1..9) is p inside a loop. Each part is
// proved separately. own says whether the program has its own meaning for a name.
export function pieces(n, own, loops = []) {
  if (n.k === "compare" && n.ops.length > 1) return n.ops.map((op, i) => ({ n: { ...n, ops: [op], chain: n.chain.slice(i, i + 2) }, loops }));
  if (n.k === "bin" && n.op === "and") return [...pieces(n.a, own, loops), ...pieces(n.b, own, loops)];
  const a = n.k === "call" && n.fn.name === "all" && !own("all") && n.args.length === 1 ? n.args[0].a : null;
  return a?.k === "for" ? pieces(a.body, own, [...loops, a]) : [{ n, loops }];
}
// All nodes that contain this one, from the outside in.
export function around(ast, node) {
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
// Whether the program gives this name a meaning anywhere.
export function defines(ast, name) {
  const walk = (x) => x && typeof x === "object" && (((x.k === "def" || x.k === "pname") && x.name === name) || Object.values(x).some(walk));
  return !!walk(ast);
}
const every = (R) => {
  const vars = R.F.symbols.filter((s) => s.kind === "var" && s.text && !s.inner),
    seen = [...new Set(vars.map((s) => s.text))],
    whole = vars.every((s) => s.whole && !s.item);
  if (!seen.length) return "";
  return !whole ? `for every ${list(seen)}` : seen.length === 1 ? `for every whole number ${seen[0]}` : `for all whole numbers ${list(seen)}`;
};

// ------------------------------------------------------------------ ranges
// The letters in these expressions, with their ranges.
const rangeOf = (F, ...fs) => {
  const inside = new Set();
  for (const f of fs) F.inner(f, inside);
  return new Map([...F.box].filter(([i]) => inside.has(i)));
};
// Whether something is true everywhere in a box. If it can't be shown for the whole box, the box is cut in two.
// Returns the number of pieces, or 0.
function throughout(F, box, test, most = 6000) {
  const boxes = [box];
  let count = 0;
  while (boxes.length) {
    const box = boxes.pop();
    if (++count > most) return 0;
    if (test(box)) continue;
    // Cut the widest side. There is nothing between two neighboring whole numbers.
    let at = null,
      widest = 0;
    for (const [i, [a, b]] of box) {
      const [lo, hi] = F.box.get(i),
        size = Number.isFinite(b - a) ? (b - a) / (Number.isFinite(hi - lo) ? hi - lo : Math.max(1, Math.abs(a), Math.abs(b))) : 2;
      if (size > widest) (widest = size), (at = i);
    }
    if (at == null || widest < 1e-6) return 0;
    const [a, b] = box.get(at),
      { whole } = F.symbols[at];
    // A side without an end is cut at 0, 1, 2, 4 and so on.
    let m = (a + b) / 2;
    if (a === -Infinity && b === Infinity) m = 0;
    else if (b === Infinity) m = a < 1 ? 1 : 2 * a;
    else if (a === -Infinity) m = b > -1 ? -1 : 2 * b;
    if (Math.abs(m) > 1e9 && widest === 2) return 0;
    if (whole) m = Math.floor(m);
    boxes.push(new Map(box).set(at, [a, m]), new Map(box).set(at, [whole ? m + 1 : m, b]));
  }
  return count;
}
const symbolsOf = (f) => [...f.p.keys(), ...f.q.keys()].flatMap((k) => (k ? k.split(" ").map((x) => +x.split(":")[0]) : []));
// Whether f is continuous in a box: nothing is divided by something that can be 0, there is no logarithm of 0, and no
// angle that jumps from 180° to -180°. A function with a jump can have the same slope on both sides of it.
function calm(F, f, box, seen = new Set()) {
  const apart = ([a, b]) => a > 0 || b < 0;
  if (!apart(F.sides(new Frac(f.q), box))) return false;
  return symbolsOf(f).every((i) => {
    if (seen.has(i)) return true;
    seen.add(i);
    const s = F.symbols[i];
    if (s.kind === "var" || s.kind === "letter") return true;
    if (s.kind === "power") return false;
    if (![s.of, s.and, s.inside && new Frac(s.inside)].every((g) => !g || calm(F, g, box, seen))) return false;
    if (s.kind === "ln") return F.sides(s.of, box)[0] > 0;
    return s.kind !== "angle" || F.sides(s.of, box)[0] > 0 || apart(F.sides(s.and, box));
  });
}
const slopeOf = (F, f, i) => F.tidy(F.rate(f, new Map([[i, ONE]])));

// ------------------------------------------------------------------ conditions
const MEETS = { "≠": ([a, b]) => a > 0 || b < 0, "≥": ([a]) => a >= 0, ">": ([a]) => a > 0 };
// Everything that a claim divides by or takes the root of, for the settings at which it could be false.
export function edges(program, keep) {
  const from = around(program.ast, keep),
    out = [];
  allow(WORK / 10);
  try {
    for (const { n, loops } of pieces(keep.a, (name) => defines(program.ast, name))) {
      const R = new Reader(program);
      try {
        const env = R.seen(from, loops, keep);
        for (const x of env ? n.chain || [n] : []) R.ev(x, env);
      } catch (e) {
        if (!gaveUp(e)) throw e;
      }
      out.push(...R.F.needs.map(([kind, f]) => ({ R, kind, f })));
    }
    return out;
  } finally {
    allow(Infinity);
  }
}
// The conditions for both sides to have a value that can't be shown to be true everywhere.
function doubts(R) {
  const { F } = R,
    all = new Map(F.needs.map(([kind, f]) => ((f = F.tidy(f)), [kind + poly.key(f.p) + "/" + poly.key(f.q), { R, kind, f }])));
  return [...all.values()].filter(({ kind, f }) => !(kind === "≥" && squares(R, f)) && !throughout(F, rangeOf(F, f), (box) => MEETS[kind](F.sides(f, box)), 1000));
}

// ------------------------------------------------------------------ the ways
function byAlgebra(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const { F } = R,
    pairs = R.pairs(...n.chain.map((x) => R.ev(x, env)));
  // Two numbers with the same square and the same sign are equal.
  const signs = (x, y) => [x, y].map((x) => F.sides(x)).reduce(([a, b], [c, d]) => (a >= 0 && c >= 0) || (b <= 0 && d <= 0));
  return pairs?.every(([x, y]) => F.isZero(x.sub(y)) || (signs(x, y) && F.isZero(x.mul(x).sub(y.mul(y))))) ? { how: "algebra", every: every(R) } : null;
}
function byInduction(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const summed = (x) => (x.k === "call" && x.fn.name === "sum" && R.x_name(x.fn, env).k === "std" ? loopOf(x.args[0]?.a) : null);
  const i = n.chain.findIndex(summed);
  if (i < 0) return null;
  const loop = summed(n.chain[i]),
    over = loop.clauses[0].over,
    other = n.chain[1 - i];
  if (over.by || over.stops.length !== 2 || over.stops[1].k !== "name") return null;
  const { name } = over.stops[1],
    top = R.num(over.stops[1], env),
    next = top.add(ONE);
  if (!R.integral(top) || top.whole() != null) return null;
  // Everything that is defined from n is evaluated again with the new n.
  const at = (n) => R.again(env, name, { k: "num", x: n });
  const term = (k, home) => {
    const e = new Env(home);
    e.vals.set(loop.clauses[0].pattern.name, { k: "num", x: k });
    return R.num(loop.body, e);
  };
  // For the first value, add up the terms.
  const a = R.num(over.stops[0], env).whole(),
    b = R.F.bounds(top)[0];
  if (a == null || !(b >= a - 1) || b - a > 200 || !Number.isInteger(b)) return null;
  const least = at(Frac.of(BigInt(b)));
  let sum = ZERO;
  for (let k = a; k <= b; k++) sum = sum.add(term(Frac.of(BigInt(k)), least));
  if (!R.F.isZero(sum.sub(R.num(other, least)))) return null;
  // The terms can't depend on n, because then all of them would change from n to n + 1.
  const k = R.free("any" + loop.body.id, "", [a, Infinity], { whole: true, positive: a >= 0 });
  if (!R.F.isZero(term(k, at(next)).sub(term(k, at(top))))) return null;
  // Going from n to n + 1 has to add exactly one term.
  if (!R.F.isZero(R.num(other, at(next)).sub(R.num(other, at(top))).sub(term(next, at(next))))) return null;
  return { how: "induction", every: `for every whole number ${name} from ${b}`, name, start: b };
}
// The remainder of a polynomial in n divided by m depends only on the remainder of n, and there are only m
// of those.
function byRemainders(R, env, n) {
  if (n.k !== "compare" || !["==", "!="].includes(n.ops[0])) return null;
  const i = n.chain.findIndex((x) => x.k === "bin" && x.op === "mod");
  if (i < 0) return null;
  const m = R.num(n.chain[i].b, env).whole(),
    other = n.chain[1 - i];
  // a mod m == b mod m means that (a - b) mod m == 0.
  const both = other.k === "bin" && other.op === "mod" && R.num(other.b, env).whole() === m,
    c = both ? 0 : R.num(other, env).whole();
  if (m == null || c == null || m < 1 || m > 2000 || c < 0 || c >= m) return null;
  const f = R.F.tidy(both ? R.num(n.chain[i].a, env).sub(R.num(other.a, env)) : R.num(n.chain[i].a, env));
  const terms = [...f.p].map(([k, v]) => [k ? k.split(" ").map((x) => x.split(":").map(Number)) : [], v]);
  const ids = [...new Set(terms.flatMap(([m]) => m.map(([i]) => i)))],
    letter = R.F.symbols[ids[0]];
  if (poly.number(f.q) !== 1n || ids.length !== 1 || !letter.whole) return null;
  for (let r = 0; r < m; r++) {
    const left = terms.reduce((t, [k, v]) => t + v * k.reduce((x, [, p]) => x * BigInt(r) ** BigInt(p), 1n), -BigInt(c));
    if ((left % BigInt(m) === 0n) !== (n.ops[0] === "==")) return null;
  }
  return { how: "remainders", every: `for every ${letter.item ? "" : "whole number "}${letter.text}, by its remainder mod ${m}` };
}
// Conditions of any other kind, which may only need to be evaluated.
function byWorking(R, env, n) {
  return R.sure(n, env) ? { how: "algebra", every: every(R) } : null;
}
// ln(2x) == ln(2) + ln(x): the difference has slope 0, so it is constant, and at x = 1 it is 0. This is only
// valid if the difference is continuous in between.
function byStillness(R, env, n) {
  if (n.k !== "compare" || n.ops[0] !== "==") return null;
  const { F } = R,
    gaps = (R.pairs(...n.chain.map((x) => R.ev(x, env))) ?? stuck("compare")).map(([x, y]) => F.tidy(x.sub(y))),
    vars = [...rangeOf(F, ...gaps)].map(([i]) => [F.symbols[i], i]);
  if (!vars.length || vars.length > 3 || vars.some(([s]) => s.whole || !s.ends)) return null;
  // Points to start from: all letters at their first value, at their last, at 1, or at 0.
  const inside = (v, [{ ends }]) => [">=", "<="].every((op, i) => !ends[i] || R.maybe(() => R.decide(op, { k: "num", x: v }, { k: "num", x: ends[i] })));
  const starts = [ONE, ZERO, 0, 1].map((v) => vars.map((x) => (typeof v === "number" ? x[0].ends[v] || x[0].ends[0] : inside(v, x) ? v : x[0].ends[0])));
  let from = null;
  for (const gap of gaps) {
    if (F.isZero(gap)) continue;
    if (vars.some(([, i]) => slopeOf(F, gap, i).p.size)) return null;
    if (!throughout(F, rangeOf(F, gap), (box) => calm(F, gap, box), 1000)) return null;
    const at = starts.find((s) => R.maybe(() => F.isZero(vars.reduce((g, [, i], d) => F.at(g, i, s[d]), gap))));
    if (!at) return null;
    from ??= at;
  }
  const where = from && vars.length === 1 ? digits(middle(F, from[0])) : null;
  return { how: "stillness", every: every(R), say: `proved ${every(R)}: equal at ${where ?? "one point"}, and the difference never changes` };
}
export const middle = (F, x) => {
  const [a, b] = F.bounds(x);
  return a === b || !Number.isFinite(b - a) ? (Number.isFinite(a) ? b : a) : a + (b - a) / 2;
};
// The difference that has to be positive, or at least 0, for an inequality to be true.
function inequality(R, env, n) {
  if (n.k !== "compare" || !["<", "<=", ">", ">="].includes(n.ops[0])) return null;
  const [x, y] = n.chain.map((x) => R.num(x, env)),
    [op] = n.ops,
    strict = op.length === 1;
  return { gap: R.F.tidy(op[0] === "<" ? y.sub(x) : x.sub(y)), strict, enough: ([least]) => (strict ? least > 0 : least >= 0) };
}
function byIntervals(R, env, n) {
  const { gap, strict, enough } = inequality(R, env, n) || {};
  if (!gap) return null;
  // Sums of squares can touch zero, where cutting up the range never succeeds.
  if (!strict && squares(R, gap)) return { how: "squares", every: every(R) };
  const { F } = R,
    box = rangeOf(F, gap);
  // If the difference is continuous and monotonic in a letter, its minimum is at one of the ends.
  let slopes = null;
  const corner = (box) => {
    slopes ??= [...box.keys()].map((i) => [i, R.maybe(() => slopeOf(F, gap, i))]).filter(([, slope]) => slope);
    if (!slopes.length || !calm(F, gap, box)) return null;
    const at = new Map(box);
    for (const [i, slope] of slopes) {
      const [a, b] = box.get(i),
        [down, up] = F.bounds(slope, box);
      if (down >= 0 && a > -Infinity) at.set(i, [a, a]);
      else if (up <= 0 && b < Infinity) at.set(i, [b, b]);
    }
    return at;
  };
  const count = throughout(F, box, (box) => {
    if (enough(F.sides(gap, box))) return true;
    const at = corner(box);
    return !!at && enough(F.sides(gap, at));
  });
  return count ? { how: "intervals", every: every(R), pieces: count } : null;
}
// Starts where the two sides are easy to compare and follows their difference. If the difference isn't
// negative at one end and never shrinks from there, it is never negative. That it never shrinks is a claim
// about its slope, of the same kind: sin(x) <= x because 0 <= 0 and cos(x) <= 1. Each function that is followed
// in this way has to be continuous. The slope of |x - 1| jumps from -1 to 1, so it can't be followed past 1.
function byGrowth(R, env, n) {
  const { gap, strict, enough } = inequality(R, env, n) || {};
  if (!gap) return null;
  const { F } = R,
    box = rangeOf(F, gap);
  if (box.size !== 1) return null;
  const [[i, [lo, hi]]] = box,
    { ends, whole, text } = F.symbols[i];
  if (whole || !ends) return null;
  const at = (f, x) => F.sides(F.tidy(F.at(f, i, x)), new Map());
  const between = (a, b) => new Map([[i, [a ? F.bounds(a)[0] : -Infinity, b ? F.bounds(b)[1] : Infinity]]]);
  // Whether f is at least 0 from a to b. Returns the end to start from.
  const grows = (f, a, b, depth, enough) => {
    const box = between(a, b);
    if (!depth || !throughout(F, box, (box) => calm(F, f, box), 100)) return null;
    const slope = slopeOf(F, f, i);
    for (const [end, sign] of [[a, 1], [b, -1]]) {
      if (!end || !enough(at(f, end))) continue;
      const g = sign > 0 ? slope : slope.neg();
      if (throughout(F, box, (box) => F.sides(g, box)[0] >= 0, 100) || grows(g, a, b, depth - 1, ([least]) => least >= 0)) return end;
    }
    return null;
  };
  // Where to start: an end, or zero, or the simple number where the difference is smallest.
  const last = Number.isFinite(hi) ? hi : lo + 10;
  let low = [lo, Infinity];
  for (let k = 0; k <= 240; k++) {
    const x = lo + ((last - lo) * k) / 240,
      [y] = F.bounds(gap, new Map([[i, [x, x]]]));
    if (y < low[1]) low = [x, y];
  }
  const near = [1, 2, 3, 4, 5, 10].map((q) => [Math.round(low[0] * q), q]).find(([p, q]) => Math.abs(p / q - low[0]) <= (last - lo) / 200);
  const splits = [null, ZERO, near && Frac.of(BigInt(near[0])).div(Frac.of(BigInt(near[1])))].filter((c) => c === null || (c && middle(F, c) > lo && middle(F, c) < hi));
  let starts = null;
  for (const c of splits) {
    const all = (c ? [[ends[0], c], [c, ends[1]]] : [ends]).map(([a, b]) => R.maybe(() => grows(gap, a, b, 4, enough)));
    if (all.every(Boolean)) {
      starts = all;
      break;
    }
  }
  if (!starts) return null;
  const from = [...new Set(starts.map((x) => digits(middle(F, x))))];
  return { how: "growth", every: `for every ${text}`, say: `proved for every ${text}${from.length === 1 ? `: it is true at ${from[0]}, and the difference only grows from there` : ""}` };
}
// Whether this is never negative. If the numerator is quadratic, complete the square, exactly.
function squares(R, f) {
  if (R.F.sides(new Frac(f.q))[0] < 0) return false;
  const ids = new Set([-1]);
  const terms = [...f.p].map(([k, v]) => [k ? k.split(" ").map((x) => x.split(":").map(Number)) : [], v]);
  for (const [m] of terms) {
    if (m.reduce((t, [, p]) => t + p, 0) > 2) return false;
    m.forEach(([i]) => ids.add(i));
  }
  const at = [...ids],
    n = at.length;
  const M = at.map(() => at.map(() => ZERO));
  const half = ONE.div(Frac.of(2n));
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

const WAYS = [byAlgebra, byInduction, byRemainders, byStillness, byIntervals, byGrowth, byWorking];
const RANK = ["algebra", "remainders", "induction", "squares", "stillness", "intervals", "growth", "cases"];
const harder = (a, b) => RANK.indexOf(b.how) - RANK.indexOf(a.how) || (b.every || "").length - (a.every || "").length;
const WORK = 1.5e6; // how many steps of algebra a proof can take
// Tries with letters first. If that isn't enough, the whole numbers in it are checked one at a time. The result
// is null if there is no proof. open has the conditions for both sides to have a value that couldn't be shown. If the
// claim is never reached, the result has never: true.
export function settle(program, keep) {
  const from = around(program.ast, keep);
  let left; // how many cases may still be checked
  const once = ({ n, loops }, fixed) => {
    const wholes = new Map();
    let best = null;
    const attempt = (way, grain) => {
      const R = new Reader(program, { fixed, grain });
      try {
        // A loop with an "if" may skip this value.
        const env = R.seen(from, loops, keep);
        if (!env) return { how: "algebra", every: "", never: true, open: [] };
        const v = way(R, env, n);
        if (v) {
          const open = doubts(R);
          if (!open.length) return { ...v, open };
          best ??= { ...v, open };
        }
      } catch (e) {
        if (!gaveUp(e)) throw e;
      }
      for (const [k, w] of R.wholes) wholes.set(k, w);
      const finer = R.F.finer();
      return finer && attempt(way, finer);
    };
    for (const way of WAYS) {
      const v = attempt(way);
      if (v) return { v, wholes };
    }
    return { v: best, wholes };
  };
  const go = (piece, fixed, newest) => {
    const { v, wholes } = once(piece, fixed);
    if (v && !v.open.length) return v;
    // A letter whose range depends on another letter has to wait for that one.
    const waiting = [...wholes].filter(([key, { text, range: [a, b] }]) => text && !fixed.has(key) && b - a < left),
      free = waiting.filter(([, w]) => !w.bound),
      all = free.length ? free : waiting;
    const next = newest ? all.at(-1) : all[0];
    if (!next) return v;
    const [key, { text, range, item }] = next,
      [lo, hi] = range,
      cases = [];
    for (let x = lo; x <= hi; x++) {
      if (--left < 0) return v;
      const one = go(piece, new Map(fixed).set(key, x), newest);
      if (!one) return v;
      cases.push(one);
    }
    const last = cases.filter((c) => !c.never).at(-1);
    if (!last) return cases[0] || v;
    return { how: "cases", every: last.every, open: cases.flatMap((c) => c.open), each: [[text, item ? "" : ` from ${lo} to ${hi}`], ...(last.each || [])] };
  };
  // |a| <= b means that a <= b and that -a <= b.
  const halves = ({ n, loops }) => {
    const i = n.k === "compare" ? (n.ops[0][0] === "<" ? 0 : n.ops[0][0] === ">" ? 1 : -1) : -1;
    return n.chain?.[i]?.k === "norm" ? [n.chain[i].a, { k: "neg", a: n.chain[i].a }].map((x) => ({ n: { ...n, chain: n.chain.map((c, j) => (j === i ? x : c)) }, loops })) : null;
  };
  const both = (p) => {
    const vs = halves(p)?.map((h) => go(h, new Map(), true));
    return vs?.every(Boolean) ? { ...[...vs].sort(harder)[0], open: vs.flatMap((v) => v.open), say: undefined } : null;
  };
  const all = [];
  allow(WORK);
  try {
    for (const p of pieces(keep.a, (name) => defines(program.ast, name))) {
      let best = null;
      for (const f of [() => go(p, new Map(), true), () => go(p, new Map(), false), () => both(p)]) {
        left = 10000;
        const v = f();
        if (v) best = !best || v.open.length < best.open.length ? v : best;
        if (best && !best.open.length) break;
      }
      if (!best) return null;
      all.push(best);
    }
  } finally {
    allow(Infinity);
  }
  if (all.every((v) => v.never)) return { never: true };
  const v = { ...all.filter((v) => !v.never).sort(harder)[0], open: all.flatMap((v) => v.open) };
  if (all.length > 1 || v.open.length) delete v.say;
  if (v.each) {
    // A whole number without a name, such as the result of a floor, is only mentioned if there is nothing
    // else to say.
    const each = [...new Set(v.each.map(([text]) => text))].filter((text) => text !== "it");
    v.every = `${v.every ? v.every + ", and " : ""}for each ${each.length ? list(each) : "whole number it can be"}${each.length === 1 && v.each.length === 1 ? v.each[0][1] : ""}, one at a time`;
  }
  // Without letters, there is nothing that a condition could be about.
  return v.open.length && !v.every ? null : v;
}

// ------------------------------------------------------------------ one setting
// What exact arithmetic says about a claim at one setting of the dials. pins has the position of each dial. ok is
// whether the claim is true, and it isn't there if that can't be decided. sides are both sides of the comparison
// that decides it, if it is a single one. Claims in functions and loops are about many settings at once, so for them
// the result is null.
export function judge(program, keep, pins) {
  const path = around(program.ast, keep);
  if (path.some((x) => x.params || x.k === "for" || x.k === "flow" || x.k === "film")) return null;
  const R = new Reader(program, { pins });
  allow(WORK / 10);
  try {
    const env = R.seen(path, [], keep);
    if (!env) return null;
    let out = null;
    const parts = keep.a.k === "call" ? [{ n: keep.a }] : pieces(keep.a, () => true);
    for (const { n } of parts) {
      const sides = n.k === "compare" ? n.chain.map((x) => R.ev(x, env)) : null,
        ok = R.maybe(() => (sides ? R.decide(n.ops[0], ...sides) : R.sure(n, env)));
      const one = { ok, op: sides && n.ops[0], sides: sides?.every(isNum) ? sides.map((v) => v.x) : null, errors: sides?.map((v) => R.errors.get(v) || 0), F: R.F };
      if (ok === false) return one;
      if (!out || ok == null) out = one;
    }
    return parts.length > 1 ? { ...out, sides: null } : out;
  } catch (e) {
    if (gaveUp(e)) return null;
    throw e;
  } finally {
    allow(Infinity);
  }
}

// ------------------------------------------------------------------ flows
// A quantity stays the same if its rate of change is 0. That is only enough if it can't jump, so nothing in it may
// be divided by something that reaches 0, and so on.
export function byCalculus(program, keep) {
  allow(WORK);
  try {
    return conserved(program, keep);
  } finally {
    allow(Infinity);
  }
}
function conserved(program, keep) {
  const { flow } = keep,
    R = new Reader(program),
    { F } = R,
    home = R.seen(around(program.ast, flow), [], flow);
  if (!home) return null;
  const from = R.ev(flow.from, home),
    eq = new Map(flow.body.defs.filter((d) => d.name).map((d) => [d.name, d])),
    helpers = flow.body.defs.filter((d) => !/'$/.test(d.name));
  const inside = (vals, more = []) => {
    const e = new Env(home, [...helpers, ...more]);
    for (const [k, v] of vals) e.vals.set(k, v);
    return e;
  };
  const list = (v) => (isNum(v) ? [v.x] : v.k === "vec" ? v.xs : stuck("flow"));
  const vars = from.k === "rec" ? Object.keys(from.f).filter((k) => !k.endsWith("'")) : [keep.name],
    shape = (id) => (from.k === "rec" ? from.f[id] : from),
    now = new Map(),
    start = new Map();
  // The state is a list of letters. n numbers them, because at0 is a name and also the first number of at.
  let n = 0;
  const make = (id, v) => {
    const letters = list(v).map(() => F.symbol(`flow ${n++}`, { kind: "var", text: id }));
    return isNum(v) ? { k: "num", x: letters[0] } : { k: "vec", xs: letters };
  };
  for (const id of vars) {
    now.set(id, make(id, shape(id)));
    start.set(id, shape(id));
    if (!eq.has(id + "''")) continue;
    now.set(id + "'", make(id + "'", shape(id)));
    start.set(id + "'", from.f?.[id + "'"] ?? R.map(shape(id), () => ZERO));
  }
  const e = inside(now),
    symbol = (x) => symbolsOf(x)[0],
    state = new Set([...now.values()].flatMap(list).map(symbol)),
    moves = new Map(),
    speeds = []; // the right sides of the equations
  for (const id of vars) {
    const at = list(now.get(id)),
      two = eq.get(id + "''"),
      one = eq.get(id + "'"),
      v = two || one ? list(R.ev((two || one).a, e)) : at.map(() => ZERO),
      to = two ? list(now.get(id + "'")) : at;
    if (v.length !== at.length) stuck("flow");
    speeds.push(...v);
    if (two) at.forEach((x, i) => moves.set(symbol(x), to[i]));
    to.forEach((x, i) => moves.set(symbol(x), v[i]));
  }
  // The conditions for the equations to have a value also hold for as long as the flow runs.
  const lawful = [...F.needs];
  const worth = (vals) => R.num(keep.node.a, inside(vals));
  const total = worth(now);
  // The time isn't a part of the state, but it moves too.
  const everything = F.inner(total);
  for (const f of speeds) F.inner(f, everything);
  for (const i of everything) {
    const s = F.symbols[i];
    if (s.open) moves.set(i, s.clock || stuck("steps"));
    // A number that is rounded jumps.
    if (s.kind === "var" && s.of) stuck("floor");
  }
  if (!F.isZero(F.rate(total, new Map(moves)))) return null;

  // Whether g is 0 only where one of the equations has no value.
  const roots = (g) => {
    const p = F.lighter(g.p),
      of = symbolsOf(new Frac(p)).filter((i) => F.symbols[i].kind === "root");
    // √x is 0 where x is 0.
    if (p.size === 1) return [...p.keys()][0].split(" ").filter(Boolean).flatMap((x) => (of.includes(+x.split(":")[0]) ? roots(new Frac(F.symbols[+x.split(":")[0]].inside)) : [x.split(":")[0]]));
    return [poly.key(new Frac(p).p)];
  };
  const barred = new Set(lawful.filter(([kind]) => kind !== "≥").flatMap(([, g]) => ((r) => (r.length === 1 ? r : []))(roots(F.tidy(g)))));
  const first = new Map([...now].flatMap(([id, v]) => list(v).map((x, i) => [symbol(x), list(start.get(id))[i]])));
  let fixed = false, // whether it depends on where the flow starts
    open = false; // whether some inputs of the function could be numbers for which it has no value
  // Whether g never becomes 0, or never passes 0 if it has to be positive.
  const never = (g, positive) => {
    if (passes(g, positive)) return true;
    const letters = [...F.inner(g)].filter((i) => F.symbols[i].kind === "var");
    return letters.length > 0 && letters.every((i) => F.symbols[i].given) && (open = true);
  };
  const passes = (g, positive) => {
    g = F.tidy(g);
    const r = g.rational();
    if (r) return positive ? r[0] > 0n : r[0] !== 0n;
    const meets = positive ? MEETS[">"] : MEETS["≠"];
    if (throughout(F, rangeOf(F, g), (box) => meets(F.sides(g, box)), 500)) return true;
    const all = positive ? [] : roots(g);
    if (all.length && all.every((k) => barred.has(k))) return true;
    // If g starts above 0 and g' = h * g with a finite h, then g never reaches 0.
    if (flow.body.whens.length) return false;
    const begins = [...first].reduce((f, [i, v]) => F.at(f, i, v), g),
      h = F.tidy(F.rate(g, new Map(moves)).div(g));
    fixed = true;
    return throughout(F, rangeOf(F, begins), (box) => meets(F.sides(begins, box)), 500) > 0 && F.smooth(h, F.box);
  };
  const still = (g) => F.isZero(F.rate(g, new Map(moves)));
  const fine = (f, seen = new Set()) => {
    if (f.q.size > 1 || poly.number(f.q) == null) if (!never(new Frac(f.q))) return false;
    return symbolsOf(f).every((i) => {
      if (seen.has(i)) return true;
      seen.add(i);
      const s = F.symbols[i];
      if (s.kind === "root") {
        const g = new Frac(s.inside);
        return fine(g, seen) && (still(g) || never(g));
      }
      if (s.kind === "ln") return fine(s.of, seen) && never(s.of, true);
      if (s.kind === "asin" || s.kind === "acos") return fine(s.of, seen) && (still(s.of) || never(ONE.sub(s.of.mul(s.of))));
      if (s.kind === "angle") return fine(s.of, seen) && fine(s.and, seen) && still(s.of) && still(s.and);
      return !s.of || fine(s.of, seen);
    });
  };
  if (!fine(total) || !F.needs.slice(lawful.length).every(([kind, g]) => ((g = F.tidy(g)), kind === "≥" ? throughout(F, rangeOf(F, g), (box) => MEETS[kind](F.sides(g, box)), 500) || never(g, true) : never(g, kind === ">")))) return null;

  // The equation doesn't change it. Each event has to leave it unchanged or set it back to its first value.
  let resets = false,
    changes = 0;
  for (const w of flow.body.whens) {
    if (!w.set?.length && !w.again) continue;
    changes++;
    const before = new Map(now);
    // At the instant y == 0, y is exactly 0.
    if (w.a.k === "compare" && w.a.ops.length === 1 && w.a.ops[0] === "==") {
      const [a, b] = w.a.chain,
        is = (x) => x.k === "name" && isNum(now.get(x.name));
      if (is(a)) before.set(a.name, R.ev(b, e));
      else if (is(b)) before.set(b.name, R.ev(a, e));
    }
    const env = inside(before, w.defs),
      after = new Map(w.again ? start : before);
    for (const x of w.set) {
      if (!now.has(x.name)) return null;
      const v = R.ev(x.a, env),
        was = before.get(x.name);
      if (v.k !== was.k || list(v).length !== list(was).length) return null;
      const change = (a, b) => (x.op === "=" ? b : x.op === "+=" ? a.add(b) : a.sub(b));
      after.set(x.name, isNum(v) ? { k: "num", x: change(was.x, v.x) } : { k: "vec", xs: was.xs.map((y, i) => change(y, v.xs[i])) });
    }
    const q = worth(after);
    if (F.isZero(q.sub(worth(before)))) continue;
    // The time at the start isn't known here.
    if (!F.isZero(q.sub(worth(start))) || [...everything].some((i) => F.symbols[i].open)) return null;
    resets = true;
  }
  return { how: "calculus", every: resets || fixed ? "from where it starts" : "for every starting point", say: `proved: its rate of change is exactly 0${changes ? `, and ${resets ? "“when” sets it back to where it started" : "“when” doesn’t change it"}` : ""}${open ? ", where everything in it has a value" : ""}` };
}
