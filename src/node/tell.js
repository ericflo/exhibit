// Explanations as plain text. These are the same steps that the pictures show, one per line.
import { SAYABLE, print, quantity } from "../lang/types.js";
import { asked } from "../lang/why.js";

// Uses straight quotes and an ordinary minus sign, so that output can be pasted into a program.
export const plain = (s) => s && s.replace(/[“”]/g, '"').replace(/’/g, "'").replace(/−/g, "-");

const TIGHT = { or: 1, and: 2, "==": 3, "!=": 3, "<": 3, ">": 3, "<=": 3, ">=": 3, "++": 4, "+": 5, "-": 5, "*": 6, "·": 6, "×": 6, mod: 6, "/": 7 };
const SUP = (n) => String(n).replace(/[-\d]/g, (c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]));

function kids(n) {
  switch (n.k) {
    case "bin": return [n.a, n.b];
    case "compare": return n.chain || [n.a, n.b];
    case "pow": return n.b ? [n.a, n.b] : [n.a];
    case "neg": case "sqrt": case "norm": case "not": case "tint": case "why": return [n.a];
    case "index": return [n.a, n.b];
    case "call": return n.args.map((a) => a.a);
    case "dot": return n.args ? [n.a, ...n.args.map((a) => a.a)] : [n.a];
    case "tuple": case "record": return n.fields.map((f) => f.a);
    case "list": return n.list;
    case "if": return [n.test, n.yes, n.no];
    default: return [];
  }
}
const among = (t) => t?.k === "list" && t.of?.k === "rec"; // a list of records
const sayable = (t) => SAYABLE.includes(t?.k) && !among(t);
// Records are only written out if they are the answer, and a list of them as a table with the names of their parts above it.
function listed(x, t) {
  const rows = (among(t) ? x : [x]).map((r) => Object.entries((t.of ?? t).f).map(([k, of]) => [k, of.k === "text" && among(t) ? r[k] : print(r[k], of)]));
  if (!among(t)) return `(${rows[0].map(([k, s]) => `${k}: ${s}`).join(", ")})`;
  const all = [Object.keys(t.of.f), ...rows.map((r) => r.map(([, s]) => s))];
  return all.map((r) => r.map((s, j) => s.padEnd(Math.max(...all.map((r) => r[j].length)))).join("  ").trimEnd()).join("\n    ");
}
// The steps of one call: its definition, then the same with more and more of it computed.
export function working(call, program) {
  const { src, typeList: types } = program;
  const f = program.functions.get(call.def);
  const clause = f?.clauses[call.clause];
  let body = clause ? clause.body ?? clause.a : call.whole;
  while (body?.k === "block" || body?.k === "tint" || body?.k === "why") body = body.k === "block" ? body.shown.at(-1) : body.a;
  if (!body || body.k === "flow") return [];
  const seen = (n) => call.seen.get(n.id)?.[0];
  const unit = (n) => quantity(n, seen, types);
  const chosen = (n) => (seen(n.test)?.[0] ? n.yes : n.no);
  const height = (n) => (n.k === "tint" || n.k === "block" ? height(n.a || n.shown.at(-1)) : unit(n) || ["name", "text", "color"].includes(n.k) || (n.k === "dot" && !n.args) ? 0 : 1 + Math.max(0, ...(n.k === "if" ? [n.test, chosen(n)] : kids(n)).map(height)));
  const say = (n, L) => {
    if (n.k === "tint") return say(n.a, L);
    if (n.k === "color") return { t: src.slice(n.s, n.e), p: 9 };
    const s = seen(n);
    if (L >= 0 && L >= height(n) && s && sayable(types[s[1]])) {
      const t = print(s[0], types[s[1]]);
      return { t, p: types[s[1]].k !== "num" ? 9 : /^[−-]/.test(t) ? 4.9 : /\s/.test(t) ? 7.6 : 9 };
    }
    const hold = (m, need) => {
      const x = say(m, L);
      return x.p < need ? `(${x.t})` : x.t;
    };
    const raw = src.slice(n.s, n.e);
    switch (n.k) {
      case "bin": {
        if (unit(n)) return { t: raw, p: 9 };
        const p = TIGHT[n.op] ?? 5;
        // x * y / 2 needs no parentheses.
        const a = hold(n.a, n.op === "/" && n.a.k === "bin" && n.a.op === "*" ? TIGHT["*"] : p), b = hold(n.b, n.op === "-" || n.op === "/" ? p + 0.5 : p);
        return n.op === "*" && !/^[\d(−-]/.test(b) ? { t: `${a}${/\d$/.test(a) && (n.tight || n.b.k !== "call") ? "" : " * "}${b}`, p } : n.op === "*" && /^\(/.test(b) && /[\d]$/.test(a) ? { t: a + b, p } : { t: `${a} ${n.op} ${b}`, p };
      }
      case "pow": return { t: hold(n.a, 8) + (n.b ? "^" + hold(n.b, 9) : SUP(n.n)), p: 8 };
      case "neg": return { t: "-" + hold(n.a, 6), p: 5 };
      case "sqrt": return { t: "√" + hold(n.a, 9), p: 8 };
      case "norm": return { t: `|${say(n.a, L).t}|`, p: 9 };
      case "call": return { t: `${src.slice(n.fn.s, n.fn.e)}(${n.args.map((a) => say(a.a, L).t).join(", ")})`, p: 9 };
      case "dot": return n.args ? { t: `${hold(n.a, 9)}.${n.name}(${n.args.map((a) => say(a.a, L).t).join(", ")})`, p: 9 } : { t: `${hold(n.a, 9)}.${n.name}`, p: 9 };
      case "if": return L >= height(n.test) ? say(chosen(n), L) : { t: `if ${say(n.test, L).t} then ${say(n.yes, L).t} else ${say(n.no, L).t}`, p: 0 };
      case "list": {
        const t = n.list.map((x) => say(x, L).t).join(", ");
        return { t: n.list.length === 1 && n.list[0].k === "for" && t[0] === "[" ? t : `[${t}]`, p: 9 };
      }
      case "compare": return { t: n.chain.map((c, i) => (i ? ` ${n.ops[i - 1]} ` : "") + hold(c, 3.5)).join(""), p: 3 };
      default: return { t: raw, p: /^[\w']+$|^[(|[].*[)|\]]$/.test(raw) ? 9 : 0 };
    }
  };
  const out = [];
  // A sum over a loop is written out.
  const loop = body.k === "call" && body.fn.k === "name" && ["sum", "mean", "max", "min", "all", "any"].includes(body.fn.name) && body.args[0]?.a.k === "for" && call.seen.get(body.args[0].a.body.id);
  if (loop) {
    const each = loop.map(([v, t]) => print(v, types[t]));
    if (each.length > 9) each.splice(5, each.length - 7, "…");
    const { name } = body.fn;
    return [src.slice(body.s, body.e).replace(/^\((.*)\)$/s, "$1"), name === "sum" ? each.join(" + ") : `${name}(${each.join(", ")})`, print(seen(body)[0], types[seen(body)[1]])];
  }
  for (let L = -1; L <= height(body); L++) {
    const { t } = say(body, L);
    if (t !== out.at(-1)) out.push(t);
  }
  const [x, t] = seen(body) ?? [];
  if (types[t]?.k === "rec" || among(types[t])) out.push(listed(x, types[t]));
  return out;
}
export function callText(call, program) {
  const { typeList: types } = program;
  const f = program.functions.get(call.def);
  const args = (call.args || []).map((a) => (a ? print(a[0], types[a[1]]) : "…"));
  return `${f?.name ?? "it"}(${args.join(", ")})`;
}
const drawable = (t) => SAYABLE.includes(t?.k);
export function explainText(trace, program) {
  const { typeList: types } = program;
  const lines = [];
  const node = program.nodes().get(program.compiler.whys.at(-1)).a;
  const main = asked(trace, node.id, types);
  const result = (c) => (c.result && drawable(types[c.result[1]]) ? " = " + print(c.result[0], types[c.result[1]]) : "");
  // The steps of one call, with the equals signs in a column.
  const worked = (c) => {
    const name = callText(c, program);
    return working(c, program).map((s, i) => `${i ? " ".repeat(name.length) : name} = ${s}`);
  };
  if (!main) {
    working({ ...trace, whole: node }, program).forEach((s, i) => lines.push((i ? "  = " : "") + s));
    // Then the calls inside it, once each. The first few are shown in full and the others with their result.
    const calls = new Map(trace.kids.filter((k) => k.def != null).map((k) => [callText(k, program), k]));
    [...calls].slice(0, 12).forEach(([name, k], i) => lines.push(...(i < 3 ? worked(k) : [name + result(k)])));
    if (calls.size > 12) lines.push(`and ${calls.size - 12} more calls`);
    return lines;
  }
  const again = (function same(c) {
    return c.kids.some((k) => k.def === main.def || same(k));
  })(main);
  if (main.path) {
    lines.push(callText(main, program) + result(main));
    for (const m of main.path.marks) {
      const w = program.nodes().get(m.id);
      const state = main.path.vars.filter((v) => v.at != null).map((v) => `${v.id} ${v.size === 1 ? +m.before[v.at].toPrecision(4) : "(" + Array.from(m.before.slice(v.at, v.at + v.size), (x) => +x.toPrecision(4)).join(", ") + ")"}`);
      lines.push(`  step ${m.at}: ${program.src.slice(w.s, w.e).replace(/\s+/g, " ")}${m.stop ? "   (it stopped here)" : ""}`, `      with ${state.join(", ")}`);
    }
    return lines;
  }
  if (again) {
    const walk = (c, d) => {
      if (c.def != null) lines.push("  ".repeat(d) + callText(c, program) + result(c));
      c.kids.forEach((k) => walk(k, d + 1));
    };
    walk(main, 0);
    return lines;
  }
  lines.push(...worked(main));
  // The results of the calls inside a call, if they can be written as text.
  if (main.kids.length) for (const k of main.kids) if (k.def != null && result(k)) lines.push(`${callText(k, program)}${result(k)}`);
  return lines;
}
