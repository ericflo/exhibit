// f(x)? draws an explanation of a call.
//
// The input is a trace with the calls that were made, their arguments, and the value of each expression in
// them. The kind of drawing depends on the trace:
//   arithmetic                  the calculation, line by line
//   recursion that makes a list the path of each item
//   recursion with a number     the tree of calls
//   recursion with a picture    each picture beside the smaller one that it contains
//   a flow                      its path and its events
import { SAYABLE, digits, print, quantity, unitOf } from "./types.js";
import { COLORS } from "./std.js";
import { hue } from "./color.js";
import { beside, box, over, raised, rooted, shift, small, wide, word, wrapped } from "./type.js";

const { min, max, abs, hypot, floor, round, sin, cos, PI } = Math;
const clamp = (x) => min(1, max(0, x));
const ease = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const mix = (a, b, k) => a + (b - a) * k;
// The color of a value in an answer. A number has the color it was given, and a color is shown in itself.
const colorOf = (t, v) => (t?.k === "color" && v ? [...Array.from(v.slice(0, 3), clamp), 1] : t?.tint && Array.isArray(COLORS(t.tint)) ? [...COLORS(t.tint), 1] : null);

export function explain(trace, node, R) {
  return Object.assign(tell(trace, node, R), { trace });
}
// The call that the question is about. In 100 * f(2)? there is none, because the question is about the
// whole expression. A picture has no steps to show, so there it is the last call.
export const asked = (trace, node, types) => trace.kids.findLast((k) => k.node === node) || (SAYABLE.includes(types[trace.seen.get(node)?.[0][1]]?.k) ? null : trace.kids.at(-1));
function tell(trace, node, R) {
  const types = R.program.typeList;
  const main = asked(trace, node, types);
  const show = (v, t) => print(v, types[t]);
  if (main) {
    const kind = types[main.result[1]]?.k;
    const again = main.kids.some(function same(k) {
      return k.def === main.def || k.kids.some(same);
    });
    if (main.path) return (main.path.vars.some((v) => v.kind === "vec") ? flight : courses)(main, R, types, show);
    if (again && kind === "list" && Array.isArray(main.args.find((a) => a && types[a[1]]?.k === "list")?.[0])) return threads(main, R, types);
    if (again && kind === "pic") return growth(main, R, types, show);
    if (again) return calls(main, R, types, show);
    return working(main, R, types, show);
  }
  return working({ ...trace, whole: R.program.nodes().get(node) }, R, types, show);
}

// ------------------------------------------------------------------ typeset pieces to marks
const text = (s, x, y, size, more) => ({ m: "xf", x: [1, 0, 0, 1, x, y], a: { m: "text", i: 0, k: "", s, size, ox: 0, oy: 0, set: true, wide: wide(s, more?.bold), ...more } });
const line = (pts, more) => ({ m: "path", i: 0, k: "", pts, closed: false, fill: false, ...more });
const style = (a, ink, fade = 1, thick = 1) => ({ m: "style", a, ink, fade, thick });
const group = (items) => ({ m: "group", items });
function pieces(items, alpha = 1, move) {
  return items.map((i) => {
    if (i.s == null) return style(line(i.pts.map((p) => (move ? move(i, p) : p))), i.ink, alpha * 0.9, 0.55);
    const [x, y] = move ? move(i, [i.x, i.y]) : [i.x, i.y];
    return style(text(i.s, x, y, i.size, { bold: i.bold }), i.ink, alpha * (i.dim ?? 1));
  });
}

// ------------------------------------------------------------------ calculations
const kidsOf = (n) => {
  switch (n.k) {
    case "bin": case "compare": return n.chain || [n.a, n.b];
    case "pow": return n.b ? [n.a, n.b] : [n.a];
    case "neg": case "sqrt": case "norm": case "not": case "index": case "tint": case "why": return n.b ? [n.a, n.b] : [n.a];
    case "call": return n.args.map((a) => a.a);
    case "dot": return n.args ? [n.a, ...n.args.map((a) => a.a)] : [n.a];
    case "tuple": case "record": return n.fields.map((f) => f.a);
    case "list": return n.list;
    case "if": return [n.test, n.yes, n.no];
    default: return [];
  }
};
const within = (n, set = new Set()) => {
  set.add(n.id);
  kidsOf(n).forEach((k) => within(k, set));
  return set;
};
function setter(frame, types, show, src) {
  const seen = (n) => frame.seen.get(n.id)?.[0];
  const heights = new Map();
  const height = (n) => {
    if (heights.has(n)) return heights.get(n);
    let h;
    if (n.k === "tint" || n.k === "block") h = height(n.a || n.shown.at(-1));
    else if (quantity(n, seen, types) || n.k === "name" || n.k === "text" || n.k === "color") h = 0;
    else if (n.k === "if") h = 1 + max(height(n.test), height(chosen(n)));
    else if (n.k === "dot" && !n.args) h = 0;
    else h = 1 + max(0, ...kidsOf(n).map(height));
    heights.set(n, h);
    return h;
  };
  const chosen = (n) => (seen(n.test)?.[0] ? n.yes : n.no);
  const value = (n, L) => {
    const s = seen(n);
    // A color with a name doesn't need a value.
    if (n.k === "color" && COLORS(n.name)) return null;
    if (!s || !SAYABLE.includes(types[s[1]].k)) return null;
    return { s: show(...s), t: types[s[1]], v: s[0] };
  };
  // Precedence, to decide where parentheses are needed.
  const BIND = { "+": 1, "-": 1, "*": 2, "/": 3, "·": 2, "×": 2, mod: 2, "++": 1, and: 0.5, or: 0.4 };
  const set = (n, L) => {
    if (n.k === "tint") return set(n.a, L);
    if (n.k === "block") return set(n.shown.at(-1), L);
    const key = String(n.id);
    const s = seen(n);
    const ink = s ? colorOf(types[s[1]], s[0]) : null;
    if (L >= 0 && L >= height(n)) {
      const v = value(n, L);
      if (v) {
        const b = word(v.s, { key, ink });
        b.bind = v.t.k !== "num" ? 9 : v.v < 0 ? 0 : unitOf(v.t).name ? 3.5 : 9;
        b.digit = true;
        return b;
      }
    }
    const op = (t, more) => word(t, { key: key + t, ...more });
    const hold = (m, b, need) => ((b.bind ?? 9) < need ? Object.assign(wrapped(b), { bind: 9 }) : b);
    const give = (b, bind = 9, digit) => Object.assign(b, { bind, digit });
    const arg = (m) => set(m, L);
    // rect(h: 1, w: 3) keeps the names, because they tell which input is which.
    const input = (a) => (a.name ? beside([word(a.name + ":"), arg(a.a)], 0.12) : arg(a.a));
    switch (n.k) {
      case "num": return give(word(n.raw ?? digits(n.n), { key, ink }), 9, true);
      case "name": return give(word(n.name === " it" ? "x" : n.name, { key, ink }));
      case "bin": {
        const one = quantity(n, seen, types);
        // 16cm² or 9.8m/s²
        if (one && (n.a.k === "bin" || n.b.k === "pow")) return give(word(show(...seen(n)), { key, ink }), 3.5, true);
        if (one) return give(word(`${n.a.raw}${n.b.name === "°" || n.b.name === "%" ? "" : " "}${n.b.name}`, { key, ink }), 3.5, true);
        const a = arg(n.a),
          b = arg(n.b),
          p = BIND[n.op] ?? 1;
        // digit says that this begins with a digit, so that a number in front of it needs a sign: 3 × 5², 3 × ½
        if (n.op === "/") return give(over(a, b, key), 3, a.digit);
        if (n.op === "*") {
          const A = hold(n.a, a, 2),
            B = hold(n.b, b, 2.5);
          // 2(a + b) and 3x are written without a sign. 2 × 20 needs one.
          const near = !B.digit && (n.tight || (n.a.k === "num" && n.b.k !== "call"));
          return give(near ? beside([A, B], 0.06) : beside([A, op("×", { dim: 0.7 }), B], 0.2), 2, A.digit);
        }
        return give(beside([hold(n.a, a, p), op(n.op === "-" ? "−" : n.op), hold(n.b, b, n.op === "-" ? p + 0.5 : p)], 0.24), p, a.digit);
      }
      case "pow": {
        const a = arg(n.a);
        const e = n.b ? src(n.b) : String(n.n).replace("-", "−");
        const base = n.a.k === "norm" ? a : hold(n.a, a, 4);
        return give(raised(base, e), 8, base === a && a.digit);
      }
      case "neg": return give(beside([op("−"), hold(n.a, arg(n.a), 2)], 0.04), 1);
      case "sqrt": return give(rooted(arg(n.a), key));
      case "norm": return give(wrapped(arg(n.a), "|", "|"));
      case "compare": return give(beside(n.chain.flatMap((c, i) => (i ? [op({ "<=": "≤", ">=": "≥", "==": "=", "!=": "≠" }[n.ops[i - 1]] || n.ops[i - 1]), arg(c)] : [arg(c)])), 0.24), 0.7);
      case "if": return arg(chosen(n));
      case "call":
        if (n.fn.k === "name") return give(beside([op(n.fn.name), wrapped(list(n.args.map(input), key))], 0.02));
        break;
      case "dot":
        if (!n.args) return give(word(src(n), { key, ink }));
        return give(beside([op(n.name), wrapped(list([arg(n.a), ...n.args.map(input)], key))], 0.02));
      case "tuple": return give(wrapped(list(n.fields.map((f) => arg(f.a)), key)));
      case "for": return give(word(src(n), { key, ink }), 0);
    }
    return give(word(src(n).slice(0, 48), { key, ink }));
  };
  const list = (bs, key) => beside(bs.flatMap((b, i) => (i ? [word(",", { key: key + "," + i }), b] : [b])), bs.flatMap((_, i) => (i ? [0, 0.22] : [])).slice(0));
  // Sums over a few items are written out.
  const spelled = (n) => {
    if (n.k === "call" && n.fn.k === "name" && ["sum", "mean", "max", "min"].includes(n.fn.name) && n.args[0]?.a.k === "for") {
      const vals = frame.seen.get(n.args[0].a.body.id);
      return vals ? { n, vals } : null;
    }
    return null;
  };
  return { set, height, spelled, seen };
}

function working(frame, R, types, show) {
  const def = frame.def != null ? R.program.functions.get(frame.def) : null;
  const clause = def?.clauses[frame.clause];
  const body = frame.whole || clause.body;
  const src = (n) => R.program.src.slice(n.s, n.e);
  const { set, height, spelled } = setter(frame, types, show, src);
  const inner = body.k === "block" ? body : { defs: [], shown: [body] };
  const final = inner.shown.at(-1);
  const rows = [];
  const put = (b, n, more) => rows.push({ b, n, ...more });
  // The first line, with the question.
  let lhs = null;
  if (def) {
    const args = frame.args.map((a, i) => (a ? word(show(...a), { key: "arg" + i, ink: colorOf(types[a[1]], a[0]) }) : word("…")));
    lhs = beside([word(def.name), wrapped(beside(args.flatMap((b, i) => (i ? [word(","), b] : [b])), args.flatMap((_, i) => (i ? [0, 0.22] : []))))], 0.02);
  }
  for (const d of inner.defs)
    if (d.name && !d.params && (frame.seen.has(d.a.id) || d.a.k === "block")) {
      const v = frame.seen.get(d.a.id)?.[0];
      if (!v || !["num", "vec", "bool", "text", "color"].includes(types[v[1]].k)) continue;
      const ink = colorOf(types[v[1]], v[0]);
      const parts = [word(d.name, { ink }), word("="), set(d.a, height(d.a) ? 0 : -1)];
      if (height(d.a)) parts.push(word("="), word(show(...v), { ink, bold: true }));
      put(beside(parts, 0.28), d.a, { aside: true });
    }
  const H = height(final);
  const sig = (b) => b.items.map((i) => i.s ?? "-").join(" ");
  let last = "";
  const many = spelled(final);
  const add = (b, n = final) => {
    const g = sig(b);
    if (g !== last) put(b, n), (last = g);
  };
  add(set(final, -1));
  if (many) {
    const items = many.vals.map(([v, t]) => word(show(v, t), { ink: colorOf(types[t], v) }));
    const cut = items.length > 9 ? [...items.slice(0, 5), word("…"), ...items.slice(-2)] : items;
    const sep = many.n.fn.name === "sum" ? "+" : ",";
    add(beside(cut.flatMap((b, i) => (i ? [word(sep), b] : [b])), 0.2));
    const [v, t] = frame.seen.get(final.id)[0];
    add(word(show(v, t), { bold: true, ink: types[t].k === "color" ? colorOf(types[t], v) : null }));
  } else for (let L = 0; L <= H; L++) add(set(final, L));
  // Put the lines under each other, with the equals signs in a column.
  const EQ = word("=");
  const beside1 = lhs && lhs.w < 11 && R.aspect > 1.1;
  const margin = lhs ? (beside1 ? lhs.w + 0.3 : 0) : 0;
  let y = 0;
  const lines = [];
  if (lhs && !beside1) lines.push({ items: shift(lhs, 0, 0), y: 0, lead: true }), (y -= lhs.down + 0.3);
  rows.forEach((r, i) => {
    if (i || (lhs && !beside1)) y -= r.b.up + 0.42;
    const first = beside1 && !r.aside && !lines.some((l) => l.eq);
    const items = [];
    const x0 = r.aside ? margin : margin + EQ.w + 0.3;
    if (first) items.push(...shift(lhs, 0, y));
    if (!r.aside && (lhs || i)) items.push(...shift(EQ, margin, y));
    const end = i === rows.length - 1;
    const b = end ? { ...r.b, items: r.b.items.map((x) => ({ ...x, bold: x.s != null || x.bold })) } : r.b;
    items.push(...shift(b, lhs || i ? x0 : 0, y));
    lines.push({ items, y, n: r.n, eq: !r.aside, aside: r.aside });
    y -= r.b.down;
  });
  // The place in the line above that each piece of a line came from.
  const nodes = R.program.nodes();
  for (let i = 1; i < lines.length; i++) {
    const was = lines[i - 1].items;
    if (lines[i].aside || lines[i - 1].aside) continue;
    for (const it of lines[i].items) {
      if (!it.key) continue;
      let from = was.filter((w) => w.key === it.key && w.s != null);
      const id = parseInt(it.key);
      if (!from.length && nodes.has(id)) {
        const ids = within(nodes.get(id));
        from = was.filter((w) => w.key && ids.has(parseInt(w.key)) && w.s != null);
      }
      if (from.length) it.from = [from.reduce((a, w) => a + w.x, 0) / from.length, from.reduce((a, w) => a + w.y, 0) / from.length];
    }
  }
  const n = lines.length;
  const beat = 1.25;
  return {
    time: max(1, (n - 1) * beat),
    rest: 4.5,
    draw(k) {
      const at = k * (n - 1);
      return group(lines.flatMap((l, i) => {
        const u = i === 0 ? 1 : ease((at - (i - 1)) * 1.25);
        if (u <= 0) return [];
        return pieces(l.items, u, (it, p) => {
          if (it.from && it.s != null) return [mix(it.from[0], p[0], u), mix(it.from[1], p[1], u)];
          return i ? [p[0], p[1] + (1 - u) * 0.7] : p;
        });
      }));
    },
  };
}

// ------------------------------------------------------------------ recursion with lists
function threads(root, R, types) {
  const at = root.args.findIndex((a) => a && types[a[1]].k === "list");
  const input = root.args[at][0],
    n = input.length;
  const same = (a, b) => a === b || (typeof a === "object" && a?._k !== undefined && a._k === b?._k);
  // Follow each item down through the calls.
  const levels = [];
  const finish = new Map();
  const visit = (c, ids, start, d) => {
    const mine = c.args[at][0],
      out = c.result[0];
    (levels[d] ||= []).push({ c, start, ids });
    const kids = c.kids.filter((k) => k.def === root.def && k.args[at][0].length);
    const taken = new Set();
    let cursor = 0;
    for (const k of kids) {
      const list = k.args[at][0];
      const sub = [];
      let j = 0;
      for (const x of list) {
        let i = mine.findIndex((y, q) => q >= j && !taken.has(q) && same(x, y));
        if (i < 0) i = mine.findIndex((y, q) => !taken.has(q) && same(x, y));
        if (i < 0) return false;
        taken.add(i);
        sub.push(ids[i]);
        j = i + 1;
      }
      // Find the result of this call inside the result of its caller. If it isn't there, use the position of its items.
      const res = k.result[0];
      let p = -1;
      for (let s = cursor; s + res.length <= out.length && p < 0; s++) if (res.every((x, i) => same(x, out[s + i]))) p = s;
      if (p < 0) p = min(...sub.map((id) => ids.indexOf(id)));
      cursor = p + res.length;
      if (visit(k, sub, start + p, d + 1) === false) return false;
    }
    // Items that weren't passed on are at their final place.
    const free = out.map((_, i) => i);
    mine.forEach((x, i) => {
      if (taken.has(i)) return;
      const j = free.findIndex((q) => q != null && same(out[q], x));
      if (j >= 0) finish.set(ids[i], { d: d + 1, x: start + free[j] }), (free[j] = null);
    });
  };
  if (visit(root, input.map((_, i) => i), 0, 0) === false) return calls(root, R, types, (v, t) => print(v, types[t]));
  const D = levels.length;
  const rank = input.map((_, i) => i).sort((a, b) => {
    const f = (i) => (typeof input[i] === "number" ? input[i] : root.result[0].findIndex((y) => same(y, input[i])));
    return f(a) - f(b);
  });
  const order = [];
  rank.forEach((id, r) => (order[id] = r));
  const xs = input.map(() => []);
  levels.forEach((calls, d) => calls.forEach(({ start, ids }) => ids.forEach((id, i) => (xs[id][d] = start + i))));
  // Finished items stay at their place until all are finished.
  const out = root.result[0];
  xs.forEach((p, id) => {
    const f = finish.get(id);
    let last = f ? f.x : p.at(-1);
    for (let d = f ? f.d : p.length; d <= D; d++) p[d] = last;
    if (p.length <= D) p[D] = last;
  });
  const sortedEnd = out.every((x, i) => i === 0 || typeof x !== "number" || out[i - 1] <= x);
  const W = 16, H = W / R.aspect * 0.86, top = H / 2;
  const tall = H * 0.17;
  const X = (x) => ((x + 0.5) / n - 0.5) * W,
    Y = (d) => top - tall - (d / D) * (H - 2 * tall);
  const size = (id) => (typeof input[id] === "number" ? abs(input[id]) / max(1e-9, ...input.map((v) => (typeof v === "number" ? abs(v) : 1))) : 0.6);
  const ink = input.map((_, id) => hue(0.02 + 0.86 * (order[id] / max(1, n - 1))));
  const bw = (W / n) * 0.76;
  return {
    time: max(4, D * 0.85 + 1),
    rest: 4,
    draw(k) {
      const at = min(D, k * (D + 0.6));
      const items = [];
      for (let id = 0; id < n; id++) {
        const p = xs[id];
        const pts = [];
        const steps = 12;
        const e = floor(at * steps + 1e-6);
        for (let s = 0; s <= e; s++) {
          const d = min(D - 1, floor(s / steps)),
            u = s / steps - d;
          pts.push([X(mix(p[d], p[d + 1], ease(u))), Y(d + u)]);
        }
        const d = min(D - 1, floor(at));
        const head = [X(mix(p[d], p[d + 1], ease(at - d))), Y(at)];
        pts.push(head);
        const h = size(id) * tall * 0.9 + 0.02;
        const bar = (x, y, up) => ({ m: "path", i: 0, k: "b" + id, closed: true, fill: true, pts: [[x - bw / 2, y], [x + bw / 2, y], [x + bw / 2, y + up], [x - bw / 2, y + up]] });
        items.push(style(bar(X(p[0]), Y(0) + 0.03, h), ink[id], 1), style(line(pts, { k: "t" + id }), ink[id], n > 90 ? 0.6 : 0.95, n > 40 ? 0.75 : 1.2), style(bar(head[0], head[1] - 0.03, -h), ink[id], 1));
        const f = finish.get(id);
        if (f && at >= f.d && f.d <= D) items.push(style({ m: "dot", i: 0, k: "p" + id, p: [X(p[f.d]), Y(f.d)] }, ink[id], 1, n > 40 ? 0.55 : 0.9));
      }
      items.push(style(line([[-W / 2, top], [W / 2, -H / 2]]), null, 0)); // invisible, so that the frame is always the same size
      return group(items);
    },
  };
}

// ------------------------------------------------------------------ a tree of calls
function calls(root, R, types, show) {
  const nodes = [];
  let leaf = 0;
  const name = R.program.functions.get(root.def)?.name ?? "f";
  const tick = { t: 0 };
  const lay = (c, d, up) => {
    const n = { c, d, up, open: tick.t++, label: `${name}(${c.args.map((a) => (a ? show(...a) : "…")).join(", ")})` };
    nodes.push(n);
    const kids = c.kids.filter((k) => k.def === root.def).map((k) => lay(k, d + 1, n));
    n.shut = tick.t++;
    n.x = kids.length ? (kids[0].x + kids.at(-1).x) / 2 : leaf++;
    return n;
  };
  lay(root, 0, null);
  const deep = max(...nodes.map((n) => n.d));
  const chain = leaf === 1;
  const seen = new Map();
  for (const n of nodes) seen.set(n.label, (seen.get(n.label) || 0) + 1);
  const labels = [...seen.keys()];
  const w = max(...nodes.map((n) => wide(n.label))) + 0.8;
  const size = 0.62;
  const X = (n) => (chain ? 0 : (n.x - (leaf - 1) / 2) * max(1.15, w * size * (leaf > 9 ? 0.62 : 1)) ),
    Y = (n) => -n.d * (chain ? 0.95 : 1.7);
  const T = tick.t;
  return {
    time: min(16, max(3, T * 0.22)),
    rest: 4,
    draw(k) {
      const at = k * (T + 0.5);
      const items = [];
      for (const n of nodes) {
        const a = clamp(at - n.open + 0.6),
          b = clamp((at - n.shut) * 1.3);
        const again = seen.get(n.label) > 1 && !chain;
        const ink = again ? hue(labels.indexOf(n.label) / labels.length) : null;
        if (n.up) items.push(style(line([[X(n.up), Y(n.up) - 0.56], [X(n), Y(n) + 0.54]]), ink, a * 0.35, 0.8));
        const small = leaf > 9 && !chain;
        const answer = show(...n.c.result);
        if (chain) {
          items.push(style(text(n.label, -1.4, Y(n), size), null, a * (b ? 0.6 : 1)), style(text("= " + answer, 1.4, Y(n), size, { bold: true }), null, b));
          continue;
        }
        items.push(style(text(small ? n.label.replace(name, "") : n.label, X(n), Y(n) + 0.25, size * (small ? 0.72 : 0.8)), ink, a * mix(1, 0.75, b)));
        items.push(style(text(answer, X(n), Y(n) - 0.27, size, { bold: true }), ink, b));
      }
      const xs = nodes.map(X);
      items.push(style(line([[min(...xs) - 1.2, 0.6], [max(...xs) + 1.2, -deep * (chain ? 0.95 : 1.7) - 0.6]]), null, 0));
      return group(items);
    },
  };
}

// ------------------------------------------------------------------ recursion with pictures
function growth(root, R, types, show) {
  const name = R.program.functions.get(root.def)?.name ?? "f";
  const all = new Map();
  (function visit(c) {
    c.kids.forEach((k) => k.def === root.def && visit(k));
    const label = `${name}(${c.args.map((a) => (a ? show(...a) : "…")).join(", ")})`;
    if (!all.has(label)) all.set(label, c.result[0]);
  })(root);
  let list = [...all];
  if (list.length > 8) list = [...list.slice(0, 7), list.at(-1)];
  const n = list.length;
  const cols = R.aspect > 1.2 ? min(n, Math.ceil(n / (n > 5 ? 2 : 1))) : min(n, 2);
  const cell = 3.4;
  const place = (i) => [((i % cols) - (cols - 1) / 2) * cell, -floor(i / cols) * (cell + 0.5)];
  const fitted = list.map(([, p]) => {
    const b = R.boundsOf(p) || [-1, -1, 1, 1];
    const s = 2.5 / max(b[2] - b[0], b[3] - b[1], 1e-9);
    return b[2] - b[0] < 1e-9 && b[3] - b[1] < 1e-9 ? [1, 0, 0, 1, -b[0], -b[1]] : [s, 0, 0, s, (-(b[0] + b[2]) / 2) * s, (-(b[1] + b[3]) / 2) * s];
  });
  return {
    time: n * 0.8,
    rest: 4,
    draw(k) {
      const at = k * n;
      const items = list.flatMap(([label, p], i) => {
        const a = ease((at - i) * 1.3 + (i ? 0 : 1));
        if (!a) return [];
        const [x, y] = place(i);
        return [style({ m: "xf", x: [1, 0, 0, 1, x, y], a: { m: "xf", x: fitted[i], a: { m: "style", a: p, thick: 1 / fitted[i][0] } } }, undefined, a), style(text(label, x, y - 1.75, 0.42), null, a * 0.7)];
      });
      const [x0, y0] = place(0);
      items.push(style(line([[x0 - cell / 2, y0 + 1.5], [-x0 + cell / 2, place(n - 1)[1] - 2]]), null, 0));
      return group(items);
    },
  };
}

// ------------------------------------------------------------------ flows
// The plane that contains the path.
export function plane(path) {
  const a = path[0],
    norm = (v) => {
      const l = hypot(...v) || 1;
      return v.map((x) => x / l);
    };
  const dot = (p, q) => p.reduce((s, x, i) => s + x * q[i], 0);
  const u = norm(a.map((x) => -x));
  let best = null,
    far = 0;
  for (const p of path) {
    const k = dot(p, u);
    const r = p.map((x, i) => x - k * u[i]);
    const l = hypot(...r);
    if (l > far) (far = l), (best = r);
  }
  const v = best && far > 1e-6 ? norm(best) : norm(abs(u[1]) < 0.9 ? [0, 1, 0].map((x, i) => x - u[1] * u[i]) : [1, 0, 0]);
  return (p) => [dot(p, u), dot(p, v)];
}
// What happened in a flow, for a drawing: the path of its first point, and at each "when" the position and
// the color that changed.
export function journey(frame, R) {
  const { path } = frame;
  const where = path.vars.find((v) => v.kind === "vec");
  if (!where) return null;
  const color = path.vars.find((v) => v.kind === "color");
  const get = (s, v) => s.slice(v.at, v.at + v.size);
  const nodes = R.program.nodes();
  const marks = path.marks.map((m) => {
    const lit = color && get(m.after, color).map((x, i) => x - get(m.before, color)[i]);
    return { at: m.at, p: get(m.before, where), when: nodes.get(m.id), stop: m.stop, color: lit && lit.some((x) => abs(x) > 1e-6) ? lit : null };
  });
  // "when |at| < 1" is drawn as a circle or a ball, because it marks the place where the flow stops.
  const rings = [];
  const w = nodes.get(path.id);
  for (const e of w?.body.whens || []) {
    const c = e.a;
    if (c.k !== "compare" || c.chain.length !== 2) continue;
    const [a, b] = c.chain;
    if (a.k === "norm" && a.a.k === "name" && a.a.name === where.id && b.k === "num") rings.push({ r: R.L[b.lit], inside: c.ops[0][0] === "<" });
  }
  return { name: where.id, points: path.states.map((s) => get(s, where)), marks, rings, result: frame.result };
}
// A flow of plain numbers has no path to draw, so each number gets a graph of its own.
function courses(main, R, types) {
  const { states, vars } = main.path;
  const every = max(1, floor(states.length / 300));
  const picked = states.filter((_, i) => i % every === 0 || i === states.length - 1);
  const rows = vars.filter((v) => v.kind === "num").map((v, i) => {
    const xs = picked.map((s) => s[v.at]),
      lo = min(...xs),
      size = max(...xs) - lo || 1;
    return { v, y: -1.5 * i, pts: xs.map((x, j) => [(4 * j) / max(1, xs.length - 1), -1.5 * i + (x - lo) / size]), end: print(xs.at(-1), types[v.t]) };
  });
  return {
    time: 3,
    rest: 4,
    draw(k) {
      const n = max(1, floor(k * (picked.length - 1)));
      return group(rows.flatMap((r) => [style(line([[0, r.y], [4, r.y]]), null, 0.25), style(line(r.pts.slice(0, n + 1)), null, 1, 1.2), style(text(r.v.id, -0.9, r.y + 0.5, 0.34, { bold: true }), null, 1), ...(k > 0.98 ? [style(text(r.end, 5, r.y + 0.5, 0.34), null, 1)] : [])]));
    },
  };
}
const screen = (c) => c.slice(0, 3).map((x) => min(1, max(0, x)));
function flight(main, R, types, show) {
  const { points, rings, marks } = journey(main, R);
  const flat = points[0].length === 3 ? plane(points) : (p) => p;
  // There are many more steps than a drawing needs.
  const every = max(1, floor(points.length / 600));
  const pts = points.filter((_, i) => i % every === 0 || i === points.length - 1).map(flat);
  const span = max(...pts.map((p) => max(abs(p[0]), abs(p[1]))));
  return {
    time: 3.5,
    rest: 4,
    draw(k) {
      const n = max(1, floor(k * (pts.length - 1)));
      const items = [];
      for (const r of rings) if (r.r < span * 0.9) items.push(style({ m: "circle", i: 0, k: "", p: [0, 0], r: r.r, fill: r.inside }, null, r.inside ? 1 : 0.25));
      items.push(style(line(pts.slice(0, n + 1)), [...COLORS("gold"), 1], 1, 1.2));
      items.push(style({ m: "dot", i: 0, k: "", p: pts[0] }, null, 1));
      for (const m of marks) if (m.at / every <= n) items.push(style({ m: "dot", i: 0, k: "", p: flat(m.p) }, m.color ? [...screen(m.color), 1] : null, 1, 1.6));
      return group(items);
    },
  };
}
