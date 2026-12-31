// Asking about one pixel. This makes a second program with the same definitions, but instead of drawing the
// picture it calls the function for one point, or one ray, followed by a question mark.
import { compile } from "./program.js";
import { journey } from "./why.js";
import { print } from "./types.js";
import { COLORS } from "./std.js";
import { same } from "./flows.js";
import { flatten } from "./run.js";

const point = (p) => `(${p.map((x) => String(+x.toFixed(5))).join(", ")})`;

const has = (n, id) => {
  if (!n || typeof n !== "object") return false;
  if (Array.isArray(n)) return n.some((x) => has(x, id));
  if (n.id === id) return true;
  for (const k in n) if (typeof n[k] === "object" && has(n[k], id)) return true;
  return false;
};

// What a program shows, without the lines that say how large its page is and which typeface it has
export const pictured = (ast) => ast.shown.filter((n) => !setting(n));
const setting = (n) => (n.k === "dot" ? setting(n.a) : n.k === "call" && ["frame", "font"].includes(n.fn.name));

export function question(program, id, args) {
  const { ast } = program;
  const call = program.nodes().get(id);
  // The size of a pixel, in a picture that is 540 pixels high
  const src = /\bpixel\b/.test(program.src) && !ast.defs.some((d) => d.name === "pixel") ? `${program.src.trimEnd()}\npixel = ${+(2 / 540).toFixed(5)}` : program.src,
    name = src === program.src ? "pixel" : "shade";
  const f = call?.args?.[0]?.a ?? null;
  if (!f) return null;
  // Everything that was drawn is replaced by spaces, so that all positions stay the same.
  let out = src;
  for (const n of pictured(ast)) out = out.slice(0, n.s) + src.slice(n.s, n.e).replace(/[^\n]/g, " ") + out.slice(n.e);
  const given = args.map(point).join(", ");
  if (f.k === "name") return { src: `${out.trimEnd()}\n${f.name}(${given})?`, ask: `${f.name}(${given})?` };
  // A function such as paint(p => …) has no name, so it gets one.
  const text = src.slice(f.s, f.e);
  const arrow = text.indexOf("=>");
  if (arrow < 0) return null;
  const params = text.slice(0, arrow).trim().replace(/^\(|\)$/g, "");
  return { src: `${out.trimEnd()}\n${name}(${params}) = ${text.slice(arrow + 2).trim()}\n${name}(${given})?`, ask: `${name}(${given})?`, body: { from: out.trimEnd().length + `\n${name}(${params}) = `.length, to: f.s + arrow + 2 + (text.slice(arrow + 2).length - text.slice(arrow + 2).trimStart().length) } };
}

// Lets one program use the flows of another as they are now. The two have the same source text, so a flow
// is recognized by its position.
export function borrow(p, program, move = (x) => x) {
  const homes = new Map([...program.nodes().values()].filter((n) => n.k === "flow").map((n) => [n.s, n.id]));
  p.R.lend = (id, sig, make) => {
    // A flow at another speed is stored under the name of the original, as in 12~
    const [, own, pace] = /^(\d+)(~*)$/.exec(id);
    const n = p.nodes().get(+own);
    const home = n && homes.get(move(n.s));
    const list = n ? [home + pace, home + pace + "!"].flatMap((k) => program.R.books.get(k)?.list ?? []) : [];
    if (!list.length) return null;
    const f = list.find((f) => same(f.sig, sig)) || (list.length === 1 && list[0].sig.length === sig.length && sig.every((x, i) => x === list[0].sig[i] || Math.abs(x - list[0].sig[i]) < 1e-9 * (1 + Math.abs(x))) ? list[0] : null);
    if (f) return f;
    // A list of numbers is identified by when it was made, and this one was made again for the question, so
    // compare its contents.
    const [all, spec] = [sig.slice(0, -1), make()];
    return (spec.like && list.find((f) => f.spec.like && same(all, f.sig) && f.spec.s.length === spec.s.length && same(f.spec.s, spec.s))) || null;
  };
}
// Gives a program the same time and the same dial positions as another.
function follow(p, program) {
  const at = new Map([...program.dials.values()].map((d) => [d.span[0], d.id]));
  return () => {
    const { R } = p;
    R.theme = program.R.theme;
    R.aspect = program.R.aspect;
    R.mouse = program.R.mouse;
    R.clock = program.R.clock;
    R.epoch++;
    if (!R.dials.size) p.frame();
    for (const d of p.dials.values()) {
      const c = program.R.dials.get(at.get(d.span[0]));
      if (c) R.hold(d.id, c.mode === "open" ? c.held ?? program.R.clock - c.start : c.held ?? program.R.position(c));
    }
    return p.frame();
  };
}
// The current value of one of the program's names. Returns a function that gives it as text, or null if it
// has no printed form.
export function reading(program, name) {
  let bare = program.src;
  for (const n of pictured(program.ast)) bare = bare.slice(0, n.s) + bare.slice(n.s, n.e).replace(/[^\n]/g, " ") + bare.slice(n.e);
  try {
    const p = compile(`${bare.trimEnd()}\n"{${name}}"`, { readField: program.R.readField, seeds: (e) => program.compiler.seed({ e }), loose: true });
    borrow(p, program);
    p.rebuild();
    const look = follow(p, program);
    const read = () => flatten(look()).find((m) => m.m === "text")?.s ?? null;
    return read() == null ? null : read;
  } catch {
    return null;
  }
}
export function ask(program, id, args, readField) {
  const q = question(program, id, args);
  if (!q) return null;
  const move = (x) => (q.body && x >= q.body.from ? x - q.body.from + q.body.to : x);
  const p = compile(q.src, { readField, seeds: (e) => program.compiler.seed({ e: move(e) }), loose: true });
  const answer = { program: p, ask: q.ask, src: q.src };
  borrow(p, program, move);
  const stand = follow(p, program);
  p.rebuild(); // so that flows which don't change are borrowed too
  // Use the same steps as the shader, so that the answer is about the pixel as it was drawn.
  p.R.brisk = true;
  // The picture may have changed since the last call.
  answer.look = () => {
    const { R } = p;
    stand();
    const { trace } = R.cache.get("why" + p.compiler.whys.at(-1)).told;
    const main = trace.kids.at(-1);
    return Object.assign(answer, { trace, main, lens: lens(trace, p, move), result: main.result[0], rows: rows(main, p), orbit: orbit(main, p), journey: main.path ? journey(main, R) : null });
  };
  return answer.look();
}

// If a function called itself, this follows the point it was given from call to call.
function orbit(main, p) {
  const again = (k) => k.kids.find((x) => x.def != null && x.def === k.def);
  const find = (k) => {
    for (const x of k.kids) {
      const f = x.def != null && again(x) ? x : find(x);
      if (f) return f;
    }
    return null;
  };
  const calls = [];
  for (let k = find(main); k; k = again(k)) calls.push(k);
  if (calls.length < 2) return null;
  const j = calls[0].args.findIndex((a, i) => a && p.typeList[a[1]]?.k === "vec" && p.typeList[a[1]].n === 2 && calls.some((c) => c.args[i][0].some((x, n) => x !== a[0][n])));
  return j < 0 ? null : calls.map((c) => c.args[j][0]);
}

// What was used for this pixel, for the label beside it: the functions that were called, the fields that
// were read, and the names that were defined.
function rows(main, p) {
  const out = new Map();
  if (main.path) {
    const end = main.path.states.at(-1);
    return main.path.vars.filter((v) => v.kind === "num").map((v) => ({ name: v.id, text: print(end[v.at], p.typeList[v.t]) }));
  }
  const fields = new Set(p.shaders.filter((s) => s.of).map((s) => s.of));
  const text = (n) => p.src.slice(n.s, n.e).replace(/\s+/g, " ");
  const add = (n, name, v, t) => {
    const type = p.typeList[t];
    if (type && ["num", "vec", "bool"].includes(type.k)) out.set(n.s, { name, text: print(v, type) });
  };
  for (const k of main.kids) {
    const n = p.nodes().get(k.node);
    if (k.def != null && n) add(n, text(n), ...k.result);
  }
  const f = p.functions.get(main.def)?.clauses[main.clause];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const seen = (m) => main.seen.get(m.id)?.at(-1);
    const read = (m) => m.k === "call" && fields.has(m.fn.name);
    if ((read(n) || (n.k === "dot" && read(n.a))) && seen(n)) add(n, text(n), ...seen(n));
    if (n.k === "def" && !n.params && n.a && seen(n.a)) add(n, n.name, ...seen(n.a));
    for (const k in n) if (typeof n[k] === "object") walk(n[k]);
  };
  walk(f?.body ?? f?.a);
  return [...out].sort((a, b) => a[0] - b[0]).map(([, r]) => r).filter((r, i, all) => r.name.length < 32 && all.findIndex((q) => q.name === r.name && q.text === r.text) === i).slice(-5);
}

// The value of each line. If a function was called more than once, this has the last call and the number
// of calls.
export function lens(trace, program, move = (x) => x) {
  const out = new Map();
  const { typeList } = program;
  const nodes = program.nodes();
  const calls = new Map();
  const fields = new Set(program.shaders.filter((s) => s.of).map((s) => s.of));
  const tell = (n, v, t, span) => {
    const type = typeList[t];
    if (!type || !["num", "vec", "color", "bool", "text"].includes(type.k)) return;
    const color = type.k === "color" ? v.slice(0, 3) : null;
    out.set(n.id, { span: (span || [n.s, n.e]).map(move), text: color ? "" : print(v, type), color, tint: type.tint && Array.isArray(COLORS(type.tint)) ? COLORS(type.tint) : null });
  };
  const defs = (n, seen) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach((x) => defs(x, seen));
    if (n.k === "flow") return;
    // Show what a field returned here, because no other line has that value.
    if (n.k === "call" && fields.has(n.fn.name) && seen.has(n.id)) tell(n, ...seen.get(n.id).at(-1));
    if (n.k === "def" && !n.params && n.a) {
      const s = seen.get(n.a.id);
      if (s) tell(n, ...s.at(-1));
    }
    for (const k in n) if (typeof n[k] === "object") defs(n[k], seen);
  };
  const walk = (c) => {
    if (c.def != null) {
      calls.set(c.def, (calls.get(c.def) || 0) + 1);
      const f = program.functions.get(c.def);
      const clause = f?.clauses[c.clause];
      if (clause) {
        defs(clause.body ?? clause.a, c.seen);
        const body = clause.body ?? clause.a;
        if (body && c.result) {
          const last = body.k === "block" ? body.shown.at(-1) : body;
          if (last && last.k !== "flow") tell(last, c.result[0], c.result[1]);
        }
      }
      for (const m of c.path?.marks || []) {
        const w = nodes.get(m.id);
        const had = out.get(w.id);
        out.set(w.id, { span: [w.s, w.e].map(move), count: (had?.count || 0) + 1, stop: m.stop });
      }
    }
    c.kids.forEach(walk);
  };
  walk(trace);
  return [...out.values()].sort((a, b) => a.span[0] - b.span[0]);
}
