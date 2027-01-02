// The type checker and code generator. It walks the tree once for each use of a function, works out the
// type of every expression and writes code at the same time, either JavaScript (S.gl = false) or GLSL
// (S.gl = true). On the CPU, a function in a program becomes a JavaScript function, one for each set
// of input types. In a shader, which has no closures or recursion, calls are written inline.
import { joined } from "./captions.js";
import { HABITS } from "./habits.js";
import { Fault } from "./lex.js";
import {
  ANGLE, BOOL, COLOR, NEVER, NUM, SHEER, TEXT, UNITS, TIME,
  across, axis, describe, either, digits, dmul, dpow, key, list, mixed, num, pic, rec, umul, unitOf, unitName, upow, vecT, axes, loosely,
} from "./types.js";
import { SIDES, STD, COLORS, PALETTE, constant, typeface } from "./std.js";
import { ranged } from "./parse.js";
import { tableOf } from "./table.js";

const XYZ = ["x", "y", "z"];
const HOW = {}; // the names of the methods for each kind of expression
const SEEN = new Set(["num", "vec", "bool", "color", "list", "text", "pic"]);
const atomic = (e) => /^(?:-?[\w$.]+|[\w$]+\[\d+\]|[\w$]+\.[xyz])$/.test(e);
const q = JSON.stringify;

// Thrown when a pixel needs a value that doesn’t exist where its shader is started. See apart.
class Beyond extends Error {}
// The type of an input without the names of the colors in it, because a function is compiled only once for all colors
const anyColor = (t) => {
  if (t.k === "color") return t.tint ? { ...t, tint: "" } : t;
  if (t.k === "list") return { ...t, of: anyColor(t.of) };
  return t.k === "rec" ? { ...t, f: Object.fromEntries(Object.entries(t.f).map(([name, x]) => [name, anyColor(x)])) } : t;
};
// Whether a block shows more than one thing
const several = (n) => n?.k === "block" && n.shown.length > 1;
// An "if" that shows several lines, which are things of their own in a row: if wide { a; b } else { c }
const choice = (n) => n?.k === "if" && n.wide && [n.yes, n.no].some((x) => several(x) || choice(x));
// Whether an expression is written as a color: #a98a55, mix(#blue, #white, 0.5), #ink.fade(0.6). known(name) tells whether
// a name is a color, and known(name, args) whether a function of the program gives one, or null if there is none.
const MAKE = new Set(["rgb", "hue", "fire", "spectrum", "stars"]);
function tinted(n, known) {
  if (n.k === "color") return true;
  if (n.k === "name") return !!known(n.name);
  if (n.k === "bin") return "*/+".includes(n.op) && (tinted(n.a, known) || tinted(n.b, known));
  if (n.k === "if") return tinted(n.yes, known);
  if (n.k === "block" && n.shown.length === 1) return tinted(n.shown[0], (x, args) => (n.defs.some((d) => d.name === x && !d.params) ? n.defs.some((d) => d.name === x && tinted(d.a, known)) : known(x, args)));
  const name = n.k === "call" ? n.fn.name : n.k === "dot" ? n.name : null,
    args = [...(n.k === "dot" ? [n.a] : []), ...(n.args ?? []).map((x) => x.a)],
    own = name && args.length ? known(name, args) : null;
  return own ?? (MAKE.has(name) || (["mix", "fade"].includes(name) && !!args[0] && tinted(args[0], known)));
}
// font("Archivo", 40) on a line of its own sets the typeface of all text.
const typing = (x) => x.k === "call" && x.fn.name === "font" && x.args[0]?.a.k === "text" && x.args[1]?.a.k !== "text";
export class Compiler {
  constructor(ast, src) {
    this.src = src;
    this.ids = 0;
    this.making = []; // the functions that are being compiled, each called by the one before
    this.made = new Map(); // all that have been compiled, by the names that they have in the code
    this.passed = new Map(); // the inputs that are functions, by theirs
    this.guesses = 0; // how many results of functions that call themselves were used before their type was known
    this.dials = new Map();
    this.keeps = new Map();
    this.shaders = [];
    this.trackers = [];
    this.names = new Map(); // definition node id -> { tint, t } for the editor
    this.types = new Map(); // node id -> type, for the editor's help
    this.inside = []; // the functions that are being compiled, outermost first
    this.seenTypes = new Map(); // the types that a trace refers to by number
    this.typeList = [];
    this.whys = [];
    this.dialLogs = [];
    this.cues = new Map();
    this.timed = new Map(); // the nodes of the program that have a time in a film
    this.homes = new Map(); // the sentences with which ranges start that are defined below them
    this.faces = new Set(); // the typefaces that the program asks for
    this.images = new Set(); // and the pictures from files, if their names are written in it
    this.texts = new Set(); // and the files that it reads as text, such as tables
    this.hues = []; // the colors that it names, each of them once
    this.functions = new Map(); // uid -> definition, for explanations
    this.given = new Map(); // node id of a name in a pattern -> all types that it was given, for proofs
    this.ast = ast;
  }
  tmp() {
    return "_" + (++this.ids).toString(36);
  }
  // The numbers of a random call depend on its position among the random calls, counted from the top, so
  // that adding a line above it doesn't change them.
  seed(n) {
    if (this.seeds) return this.seeds(n.e);
    if (!this.draws) {
      const at = [];
      const walk = (x) => {
        if (!x || typeof x !== "object") return;
        if (Array.isArray(x)) return x.forEach(walk);
        if ((x.k === "call" && LUCK.has(x.fn.name)) || (x.k === "dot" && LUCK.has(x.name))) at.push(x.e);
        for (const k in x) if (typeof x[k] === "object") walk(x[k]);
      };
      walk(this.ast);
      this.draws = new Map([...new Set(at)].sort((a, b) => a - b).map((e, i) => [e, i + 1]));
    }
    return this.draws.get(n.e) ?? 0;
  }
  text(n) {
    return this.src.slice(n.s, n.e);
  }
  fail(n, msg, hint) {
    throw new Fault(msg, [n.s, n.e], hint);
  }
  // A mistake that stays one, whatever type the results of functions turn out to have. See hoped.
  sure(n, msg, hint) {
    throw Object.assign(new Fault(msg, [n.s, n.e], hint), { sure: true });
  }

  // ------------------------------------------------------------------ values
  // A value is { t: type, e: code }. To avoid building objects, points keep the code for their coordinates
  // in c, and records keep the code for their fields in f.
  val(t, e, dyn, more) {
    return { t, e, dyn: !!dyn, ...more };
  }
  coords(v) {
    if (v.c) return v.c;
    return XYZ.slice(0, v.t.n).map((_, i) => (v.gl ? `${v.e}.${XYZ[i]}` : `${v.e}[${i}]`));
  }
  // The same for a point that may come from a call. It is stored first, because the call would run once for each coordinate.
  coordsOf(v, S) {
    return this.coords(v.c || S.gl ? v : this.bind(v, S));
  }
  js(v, n) {
    if (v.e != null) return v.e;
    if (v.c && v.gl && v.t.ad) this.fail(n || this.ast, "In code that runs for every pixel, ∇ can’t differentiate this with respect to a whole point yet.");
    if (v.c) return v.gl ? `vec${v.c.length}(${v.c.join(", ")})` : `[${v.c.join(", ")}]`;
    if (v.f) return `{${Object.entries(v.f).map(([k, x]) => q(k) + ": " + (x.t.k === "fn" ? numberOf(x.t) : this.js(x, n))).join(", ")}}`;
    if (v.t.k === "range") return `R.range(${v.stops.map((x) => this.js(x)).join(", ")}, ${v.by ? this.js(v.by) : 1})`;
    if (v.t.k === "fn") {
      if (v.used) return v.used.name;
      const std = v.t.std && STD[v.t.std];
      if (std?.math) return `Math.${std.math}`;
      return "null";
    }
    this.fail(n || this.ast, "This value can’t be used here.");
  }
  glType(t, n) {
    if (t.k === "num") return t.ad ? "vec4" : "float";
    if (t.k === "vec" && t.n <= 3) return "vec" + t.n;
    if (t.k === "color") return t.sheer ? "vec4" : "vec3";
    if (t.k === "bool") return "bool";
    this.fail(n || this.ast, `Code that runs for every pixel can’t use ${describe(t)}.`);
  }
  // Stores a value in a variable, so that using it twice doesn't compute it twice.
  bind(v, S, n) {
    if (v.re) return { ...this.bind({ ...v, re: undefined }, S, n), re: v.re };
    if (v.bound) return v;
    if (v.f) return { ...v, f: Object.fromEntries(Object.entries(v.f).map(([k, x]) => [k, this.bind(x, S, n)])) };
    if (v.t.k === "range" || v.t.k === "fn" || v.t.k === "never" || v.cpu) return v; // v.cpu: a list that shaders read from a texture
    if (S.gl && !(v.c && v.t.ad)) {
      const e = this.js(v, n);
      if (atomic(e)) return { ...v, e, c: undefined };
      const id = this.tmp();
      S.out.lines.push(`${this.glType(v.t, n)} ${id} = ${e};`);
      return { ...v, e: id, c: undefined, over: v.over?.[0] === e ? [id, ...v.over.slice(1)] : undefined };
    }
    if (v.c) {
      if (v.c.every(atomic)) return v;
      return {
        ...v,
        c: v.c.map((e) => {
          if (atomic(e)) return e;
          const id = this.tmp();
          S.out.lines.push(`${S.gl ? "vec4" : "const"} ${id} = ${e};`);
          return id;
        }),
      };
    }
    if (atomic(v.e)) return v;
    const id = this.tmp();
    S.out.lines.push(`const ${id} = ${v.e};`);
    return { ...v, e: id };
  }
  // A variable of a given type that can be assigned to, for branches and loops.
  slot(t, S, n, init) {
    if (t.k === "rec") {
      const f = Object.fromEntries(Object.entries(t.f).map(([k, x]) => [k, this.slot(x, S, n, init?.f?.[k])]));
      return { t, f, dyn: true, gl: S.gl };
    }
    if (S.gl && t.ad && t.k === "vec") {
      const c = Array.from({ length: t.n }, () => this.tmp());
      c.forEach((id) => S.out.lines.push(`vec4 ${id};`));
      return { t, c, e: null, dyn: true, gl: true };
    }
    const id = this.tmp();
    if (S.gl) {
      S.out.lines.push(`${this.glType(t, n)} ${id}${init ? " = " + this.js(init) : ""};`);
      return { t, e: id, dyn: true, gl: true };
    }
    S.out.lines.push(`let ${id}${init ? " = " + this.js(init) : ""};`);
    return { t, e: id, dyn: true };
  }
  store(slot, v, S, n) {
    if (v.t.k === "never") return;
    if (slot.f) {
      for (const k in slot.f) this.store(slot.f[k], this.field(v, k, n), S, n);
      return;
    }
    v = this.lift(v, slot.t, S, n);
    if (slot.c) return this.coords(v).forEach((e, i) => S.out.lines.push(`${slot.c[i]} = ${e};`));
    S.out.lines.push(`${slot.e} = ${this.js(v, n)};`);
  }

  // ------------------------------------------------------------------ types
  sameDim(a, b) {
    return a === b || a === "*" || b === "*";
  }
  join(a, b, n, what) {
    if (a.k === "never") return b;
    if (b.k === "never") return a;
    const some = (t) => (t.k === "fn" ? [t] : t.k === "pick" ? t.of : null);
    if (some(a) && some(b)) {
      const all = new Map([...some(a), ...some(b)].map((t) => [key(t), t]));
      return all.size === 1 ? a : { k: "pick", of: [...all.values()] };
    }
    if (a.k !== b.k) {
      const one = (p, q) => (p.none ? { ...p, none: false, free: true } : { ...p, free: either(p.free, q.k === "list" && q.of.k === "pic" ? q.of.free : true) });
      if (a.k === "pic" && ["list", "text", "num"].includes(b.k)) return one(a, b);
      if (b.k === "pic" && ["list", "text", "num"].includes(a.k)) return one(b, a);
      this.fail(n, `${what || "These two"} should be the same kind of thing, but one is ${describe(a)} and the other is ${describe(b)}.`);
    }
    if (a.k === "num" || (a.k === "vec" && a.n === b.n)) {
      // The plain 0 in (1s, 0) fits the 3 in (2s, 3).
      const fits = (p, q) => a.k === "vec" && p.loose != null && q.loose !== p.loose && !this.sameDim(p.d, q.d) && this.sameDim(axes(q.d)[1 - p.loose], p.d);
      if (fits(a, b)) a = { ...a, d: b.d, u: b.u, loose: undefined };
      else if (fits(b, a)) b = { ...b, d: a.d, u: a.u, loose: undefined };
      if (!this.sameDim(a.d, b.d))
        this.fail(n, `${what || "These two"} should match, but one is ${describe(a)} and the other is ${describe(b)}.`);
      return { ...a, ...((a.ad || b.ad) && { ad: true }), ...(a.k === "vec" && { loose: loosely(a, b) }), d: a.d === "*" ? b.d : a.d, u: a.u === b.u || b.d === "*" ? a.u : a.d === "*" ? b.u : a.d === "" ? "" : a.u || b.u, tint: a.tint === b.tint ? a.tint : "" };
    }
    if (a.k === "vec") this.fail(n, "One of these points has two coordinates and the other has three.");
    if (a.k === "list") return list(this.join(a.of, b.of, n, what));
    if (a.k === "rec") {
      const f = {};
      for (const k in a.f) {
        if (!b.f[k]) this.fail(n, `One of these has a “${k}” and the other doesn’t.`);
        f[k] = this.join(a.f[k], b.f[k], n, what);
      }
      return rec(f);
    }
    if (a.k === "pic") {
      const free = a.none ? b.free : b.none ? a.free : either(a.free, b.free);
      return { ...this.layers(a, b, n, a.tint === b.tint ? a.tint : ""), ...(free != null && { free }), ...(a.none && b.none && { none: true }) };
    }
    if (a.k === "color") return a.sheer || b.sheer ? SHEER : COLOR;
    return a;
  }
  // (mark: circle(1)) and (mark: "one") can be in the same list. There, everything that is drawn has to be a picture.
  drawn(v, t, n, S) {
    if (!undrawn(v.t, t)) return v;
    if (t.k === "pic") return this.toPic(v, n, S);
    if (t.k === "rec" && v.f) return { ...v, t, f: Object.fromEntries(Object.keys(t.f).map((k) => [k, this.drawn(v.f[k], t.f[k], n, S)])) };
    const x = this.tmp(),
      out = { lines: [] },
      inner = this.scope(S, S, { out }),
      one = (from, to, e) => this.js(this.drawn(this.val(from, e, v.dyn), to, n, inner));
    const e = t.k === "list" ? one(v.t.of, t.of, x) : `{ ...${x}, ${Object.keys(t.f).filter((k) => undrawn(v.t.f[k], t.f[k])).map((k) => `${q(k)}: ${one(v.t.f[k], t.f[k], `${x}[${q(k)}]`)}`).join(", ")} }`;
    const f = `(${x}) => { ${out.lines.join(" ")} return ${e}; }`;
    return this.val(t, t.k === "list" ? `${this.js(v)}.map(${f})` : `(${f})(${this.js(v)})`, v.dyn);
  }
  // The type of two pictures that share a space.
  layers(a, b, n, tint = "") {
    const fits = (p, g) => p.loose != null && mixed(g.d) && !mixed(p.d) && this.sameDim(axes(g.d)[1 - p.loose], p.d);
    if (fits(a, b)) a = pic(b.d, { u: b.u });
    if (fits(b, a)) b = pic(a.d, { u: a.u });
    if (this.sameDim(a.d, b.d)) {
      const loose = loosely(a, b);
      return pic(a.d === "*" ? b.d : a.d, { tint, u: a.u || b.u, ...(loose != null && { loose }) });
    }
    const name = (d) => (mixed(d) ? describe(num(d)) : d === "" ? "plain numbers" : describe(num(d)) + " both ways");
    const graph = mixed(a.d) || mixed(b.d);
    this.fail(
      n,
      graph ? `One of these is drawn with ${name(a.d)}, and the other with ${name(b.d)}.` : `One of these pictures is drawn in ${describe(num(a.d))} and the other in ${describe(num(b.d))}.`,
      graph ? "Everything on a graph uses its units. Write them even on a zero, like (0s, 5m)." : "Layers share one space. Convert one of them, or draw them side by side.",
    );
  }
  // A finished graph. It has been stretched to its final shape and can be used like any other picture.
  whole(p, n) {
    return mixed(p.t.d) ? { ...p, t: { ...p.t, d: "*", u: "" }, e: `R.graph(${n.id}, ${this.js(p)})` } : p;
  }
  oneUnit(v, n, what) {
    if (mixed(v.t.d)) this.fail(n, `This point has ${describe(num(v.t.d, v.t.u))}, so ${what}.`, "Take one side of it at a time, with .x or .y.");
  }

  // ------------------------------------------------------------------ names
  scope(up, S, more) {
    return { up, from: S, vars: new Map(), out: S.out, gl: S.gl, unit: S.unit, replay: S.replay, trace: S.trace, shot: S.shot, subject: S.subject, ...more };
  }
  // Whether code in one scope can use the values of another. from is the place where a function was written inline.
  reaches(S, home, seen = new Set()) {
    for (; S && !seen.has(S); S = S.up) {
      if (S === home) return true;
      seen.add(S);
      if (S.from && S.from !== S.up && this.reaches(S.from, home, seen)) return true;
    }
    return false;
  }
  // Whether a function that was made in one scope can be called in another: it was made in the same lines of code or around
  // them, or at the top of the program.
  sees(S, home, seen = new Set()) {
    if (home.root || home.wide || [this.frame, this.init].includes(home.out.lines)) return true;
    for (; S && !seen.has(S); S = S.up) {
      if (S === home || S.out?.lines === home.out.lines) return true;
      seen.add(S);
      if (S.from && S.from !== S.up && this.sees(S.from, home, seen)) return true;
    }
    return false;
  }
  // Flows and functions keep a list of the outside values that they use. A name is added to each list that
  // is being kept in a place where the name is visible.
  used(k, v) {
    const sees = (s) => {
      while (s && s !== k.home) s = s.up;
      return !!s;
    };
    for (const t of this.trackers) if (!k.home || sees(t.home)) t.set(k, v);
  }
  // The code for all of these values. Two flows with the same values are the same flow.
  signature(uses) {
    const of = (v) => {
      switch (v.t.k) {
        case "num":
        case "bool":
          return [this.js(v)];
        case "vec":
          return this.coords(v);
        case "range":
          return v.stops.flatMap(of);
        case "flow":
          return [`${this.js(v)}.eye`];
        // A function that was passed in has a list of its own.
        case "fn":
          return v.param ? ((v.param.signed = true), [`${v.e}.made`]) : [];
        case "pic":
        case "never":
          return [];
        default:
          return [`R.sig(${this.js(v)})`];
      }
    };
    return [...new Set([...uses.values()].flatMap(of))];
  }
  lookup(name, S, n) {
    for (let s = S; s; s = s.up) {
      const b = s.vars.get(name);
      if (!b) continue;
      const v = this.force(b, S, name, n);
      if (this.trackers.length && (v.t.k !== "fn" || v.param)) {
        if (!s.root) b.home = s;
        this.used(s.root ? name : b, v);
      }
      if (S.gl && !v.gl && v.t.k !== "fn") {
        if (this.givers && !s.root && !this.reaches(S.unit.site, s)) throw new Beyond();
        return this.uniform(v, S, b, n);
      }
      return v;
    }
    const c = constant(name);
    if (c) return S.gl ? { ...c, e: c.t.k === "num" ? float(c.e) : c.e, gl: true } : c;
    if (STD[name] && name !== "min") {
      const f = STD[name];
      if (f.value) return f.value(this, S, n);
      return { t: { k: "fn", std: name }, dyn: false };
    }
    return UNITS[name] ? this.unitValue(name, S) : null;
  }
  // Whether the program itself defines a function with this name.
  defined(name, S) {
    for (let s = S; s; s = s.up) {
      const b = s.vars.get(name);
      if (b) return b.val ? b.val.t.k === "fn" : b.def?.a?.k === "lambda";
    }
    return false;
  }
  // The scope outside of a shader, if this part of it only uses what is defined there and is the same for all pixels.
  outside(x, S) {
    const { site } = S.unit,
      own = new Set(),
      names = new Set();
    const find = (name, s) => {
      for (; s; s = s.up) if (s.vars.has(name)) return s.vars.get(name);
    };
    const walk = (n) => {
      if (n.k === "pname") own.add(n.name);
      if (n.k === "name") names.add(n.name);
      for (const k in n) if (n[k] && typeof n[k] === "object") walk(n[k]);
    };
    walk(x);
    return [...names].every((name) => own.has(name) || find(name, S) === find(name, site)) ? this.scope(site, site, { gl: false, out: site.out }) : null;
  }
  // All names that can be used here, the innermost first and the library last.
  visible(S) {
    const all = new Set();
    for (let s = S; s; s = s.up) for (const k of s.vars.keys()) all.add(k);
    for (const k of Object.keys(STD)) all.add(k);
    return all;
  }
  unknown(n, S, word = n.name) {
    if (word === "said") this.fail(n, "There is no sentence for this.", "Below a sentence of a film, said stands for its words, or for those between two stars: \"It has *four sides*.\" and below it title(said). A function gets them as an input.");
    const near = closest(word, this.visible(S));
    if (HABITS[word]) this.fail(n, `“${word}” is not defined.`, HABITS[word]);
    // In a claim, an undefined name usually stands for any value.
    this.fail(n, `“${word}” is not defined.`, near ? `Did you mean “${near}”?` : this.vow && S.up ? `To claim this for every ${word}, give ${word} a range: ${word} = 0..10` : `Give it a value: ${word} = …`);
  }
  // Records the dials that are used while something is compiled, so that a film knows which ones each shot plays.
  hearDial(n) {
    this.timed.set(n.id, n);
    this.mine?.push(n.id);
    this.hearDials([n.id]);
  }
  hearDials(ids) {
    for (const log of this.dialLogs) for (const id of ids) log.add(id);
  }
  force(b, S, name, n) {
    if (b.dials) this.hearDials(b.dials);
    if (b.val || b.busy || !b.def) return this.force1(b, S, name, n);
    const log = new Set();
    this.dialLogs.push(log);
    try {
      return this.force1(b, S, name, n);
    } finally {
      this.dialLogs.pop();
      b.dials = log;
      this.hearDials(log);
    }
  }
  force1(b, S, name, n) {
    // inc = add(1): a function that contains outside values is compiled again where it is used.
    if (b.handed) return this.evalDef(b.def, this.scope(b.scope, S, { out: S.out, root: false }));
    if (S.replay && b.def && !b.val && !b.busy) this.force(b, { ...S, replay: null }, name, n);
    if (S.replay && b.def && b.val?.dyn) {
      const memo = S.replay.memo;
      if (!memo.has(b)) {
        const inner = this.scope(b.scope, S, { out: S.replay.out });
        memo.set(b, this.bind(this.evalDef(b.def, inner), inner, b.def));
      }
      return memo.get(b);
    }
    // With "for s in stars", s at an earlier moment is the same item of the list as it was then.
    if (S.replay && b.again) {
      const { memo, out } = S.replay;
      const { over, pattern, scope, i, x } = b.again;
      if (!memo.has(b.again)) {
        const then = this.scope(scope, S, { out });
        const l = this.settle(this.ev(over, then), over, then);
        const y = this.tmp();
        out.lines.push(`const ${y} = ${this.js(l)}[${i}] ?? ${x};`);
        this.take(pattern, this.val(l.t.of, y, true), then);
        memo.set(b.again, then);
      }
      return memo.get(b.again).vars.get(name).val;
    }
    // The input of a function that is written inline has to be evaluated again where the call was made.
    if (S.replay && b.val?.re && b.val.dyn) {
      const { memo, out } = S.replay;
      const { re } = b.val;
      if (!memo.has(re)) memo.set(re, this.bind(this.settle(this.ev(re.node, this.scope(re.scope, S, { out })), re.node, S), { ...S, out }, re.node));
      return memo.get(re);
    }
    if (b.val) return b.val;
    if (b.busy) this.sure(n || b.def, `“${name}” is defined in terms of itself.`, UNITS[name] && n?.mine ? `“${name}” is also a unit, but the ${name} defined in the program is used instead, so this multiplies by it. Rename one of your own.` : "One of the names it depends on has to be defined without it.");
    b.busy = true;
    try {
      if (b.scope.root || b.scope.wide) {
        const out = { lines: [] };
        const inner = this.scope(b.scope, b.scope, { out, replay: null });
        const got = this.evalDef(b.def, inner);
        if (got.handed) {
          b.handed = true;
          this.names.set(b.def.id, { t: got.t, tint: "", name });
          return this.force1(b, S, name, n);
        }
        let v = this.bind(got, inner, b.def);
        // If one part of a record moves, all of it is computed for each frame.
        const moves = (v) => (v.t.k === "fn" ? v : { ...v, dyn: true, ...(v.f && { f: Object.fromEntries(Object.entries(v.f).map(([k, x]) => [k, moves(x)])) }) });
        if (v.f && v.dyn) v = moves(v);
        // The editor draws the names of colors in these.
        if (v.t.k === "color" && b.scope.root) out.lines.push(`R.dyes.set(${q(name)}, ${this.js(v)});`);
        const home = v.dyn ? this.frame : this.init,
          late = v.dyn && this.filming && this.late(v, out.lines);
        home.push(...(late ? [late.code] : out.lines));
        // A picture that is made only once keeps its marks as well.
        if (!v.dyn && drawn(v.t)) home.push(`R.kept(${this.js(v)});`);
        // A function in a record can be compiled later, when the types of its inputs are known.
        out.lines = home;
        b.val = late ? late.v : v;
      } else b.val = this.bind(this.evalDef(b.def, { ...b.scope, replay: null }), b.scope, b.def);
    } finally {
      b.busy = false;
    }
    const t = b.val.t;
    this.names.set(b.def.id, { t, tint: t.tint || "", name });
    return b.val;
  }
  // Most names in a film belong to a scene, and only one or two scenes are seen at a time. So in a film, a value that takes
  // a while is computed when something in the frame uses it for the first time. This gives the code for that and the value
  // that stands for it, or null if it has to be computed at once.
  late(v, lines) {
    const code = lines.join("\n"),
      own = new Set([...code.matchAll(/\b(?:const|let) (_\w+)/g)].map((m) => m[1])),
      // Whether it depends on the paper, as in mix(#brown, #gold, #ink.g). Then it can be another one in each scene.
      onPaper = /\bR\.onPaper\(/.test(code) || [...code.matchAll(/\b(_\w+)\(\)/g)].some(([, id]) => this.papered?.has(id)),
      parts = [];
    if (!onPaper && ["num", "bool", "vec", "color"].includes(v.t.k) && !/\bfor \(|=>|\b_\w+\(/.test(code)) return null;
    // Functions, ranges and flows also refer to the code around them.
    const whole = (v) => !["range", "flow", "never"].includes(v.t.k) && !has(v.t, "fn") && !has(v.t, "pick") && !v.cpu && Object.values(v.f ?? {}).every(whole);
    if (!whole(v) || /\bR\.flow\b/.test(code)) return null;
    const id = this.tmp(),
      part = (e) => (own.has(e) ? `${id}()[${(parts.includes(e) || parts.push(e), parts.indexOf(e))}]` : e),
      put = (v) => ({ ...v, ...(v.e != null && { e: part(v.e) }), ...(v.c && { c: v.c.map(part) }), ...(v.f && { f: Object.fromEntries(Object.entries(v.f).map(([k, x]) => [k, put(x)])) }) }),
      to = put(v);
    // Whether something else in the value still refers to the code
    const left = (x) => (typeof x === "string" ? [...x.matchAll(/_\w+/g)].some(([w]) => own.has(w)) : !!x && typeof x === "object" && Object.keys(x).some((k) => k !== "t" && k !== "re" && left(x[k])));
    if (!parts.length || left(to)) return null;
    if (onPaper) (this.papered ??= new Set()).add(id);
    if (this.stirs([code])) (this.stirring ??= new Set()).add(id);
    // What moves in a picture starts when the picture comes, so it can't be looked at anywhere else. A picture that it is used
    // in therefore depends on what this one was made from, and not on its value.
    if (drawn(v.t)) this.made.set(id, { needs: this.usesOf([code]) });
    return { v: to, code: `const ${id} = R.once(() => {\n${code}\nreturn [${parts.join(", ")}];\n}${drawn(v.t) ? ", true, true" : onPaper ? ", false, true" : ""});` };
  }
  // Whether the value of this code can change although what it uses stays the same, so that something may move in it
  stirs(lines) {
    const uses = this.usesOf(lines);
    return !uses || uses.timed || uses.some((x) => this.stirring?.has(x));
  }
  evalDef(def, S) {
    const was = this.naming,
      moves = (def.moves ?? []).filter((m) => m.name === def.name);
    this.naming = def.name;
    // If a name changes, its next value shows the same things as the one before, as the lines of two sentences do.
    let calls = moves.length ? new Map() : S.shot;
    const T = calls === S.shot ? S : { ...S, shot: calls };
    let v = this.below(def.below, () => {
      const v = this.begun(def, T) ?? this.ev(def.a, T);
      // A range on its own is a dial.
      return v.t.k === "range" ? this.dial(v, def.a, T) : v;
    });
    if (moves.length) this.tell(calls);
    for (const m of moves) {
      const before = calls;
      v = this.onward(v, m, { ...S, shot: (calls = new Map()) });
      this.tell(calls, before);
    }
    this.naming = was;
    return v;
  }
  // The value of something that stands below a sentence of a film. A range in it starts with that sentence, also if a picture
  // that was there before uses it. What moves in a picture starts when the picture comes.
  below(sentence, value) {
    const { mine } = this,
      own = sentence == null ? null : [],
      drawn = (t) => ["pic", "text", "fn"].includes(t.k) || (t.k === "list" && drawn(t.of)) || (t.k === "rec" && Object.values(t.f).some(drawn));
    this.mine = own;
    try {
      const v = value();
      if (own && !drawn(v.t)) for (const id of own) this.homes.set(id, sentence);
      return v;
    } finally {
      this.mine = mine;
    }
  }
  // What a name is before the sentence below which it gets its first value. With x = yes, it is no until then, and the other
  // way round. A picture that is also shown before that sentence isn't there yet, and other values need a first one.
  begun(def, S) {
    const { name, a, below } = def,
      cut = a.k === "cue" && a.how?.k === "name" && a.how.name === "cut",
      cued = a.k === "cue" && !a.goes && (!a.how || cut) && !a.every && (a.cue?.text || a.wait),
      of = def.id;
    if (below == null || (!cued && !this.sooner?.has(def))) return null;
    const { t } = this.one(cued ? a.a : a, this.scope(S, S, { out: { lines: [] } })),
      seen = (t) => t.k === "pic" || t.k === "text" || t.k === "never" || (t.k === "list" && seen(t.of));
    if (!cued) {
      if (t.k === "fn" || [...this.timed.values()].some((n) => ["range", "flow"].includes(n.k) && n.s >= a.s && n.e <= a.e)) return null;
      if (!seen(t) && t.k !== "bool") this.fail({ s: def.s, e: def.s + name.length }, `What is ${name} before this sentence?`, `It is already used above. Give it a first value there${t.k === "num" ? `, like ${name} = 0` : t.k === "list" ? `, like ${name} = []` : ""}.`);
      const at = { id: of, s: def.s, e: def.e },
        none = t.k === "bool" ? { k: "not", a, ...at } : t.k === "text" ? { k: "text", parts: [""], raw: "", ...at } : t.k === "list" ? { k: "list", list: [], ...at } : { k: "block", defs: [], shown: [], keeps: [], whens: [], ...at };
      return this.onward(this.one(none, S), { ...at, k: "move", of, name, below, nameSpan: [def.s, def.s + name.length], op: [def.s, a.s], stops: [a], cue: { span: [def.s, def.s + name.length], to: 1, below } }, S);
    }
    if (seen(t)) return null;
    if (t.k !== "bool") this.fail(a, `What is ${name} before that?`, `Give it a first value above, like ${name} = 0, or write both here: ${name} = 0..${this.text(a.a)} ${this.src.slice(a.a.e, a.e).trim()}`);
    const cue = { ...(a.cue ?? { sign: 1, shift: a.wait, span: [a.wait.s, a.wait.e] }), below };
    return this.onward(this.one({ ...a.a, k: "not", a: a.a }, S), { ...a, k: "move", of, name, below, stops: [a.a], cue, time: a.takes, cut, op: [a.s, a.a.s] }, S);
  }
  // The value of a name after a line like x = 5 below a sentence of a film. If that takes time, x goes there through all the
  // values in between. If not, or if there is nothing in between, it is there at once, and the film turns the picture with the
  // old value into the one with the new value. v: what it was before that line
  onward(v, m, S) {
    const out = { lines: [] },
      T = this.scope(this.places?.get(m) ?? S, S, { out });
    v = this.bind(v, S, m);
    T.vars.set(m.name, { val: v }); // In x = x + 1, this is what x was.
    const to = m.stops.map((x) => this.below(m.below, () => this.hoped(() => this.one(x, T), T))),
      t = to.reduce((a, b) => this.join(a, b.t, m, `What ${m.name} was and what it is now`), v.t);
    if ((m.goes || m.time) && (["num", "vec", "color"].includes(t.k) || (["list", "rec"].includes(t.k) && this.countable(t)))) {
      S.out.lines.push(...out.lines);
      const [s, e] = m.s === m.nameSpan[0] ? m.nameSpan : m.op,
        r = { ...m, s: m.op[0], stops: [{ k: "name", name: m.name, s, e }, ...m.stops] };
      return this.dial(this.rangeOf(r, [v, ...to], S), r, S);
    }
    if (m.by) this.fail(m.by, this.one(m.by, S).t.k === "fn" ? `“${this.text(m.by)}” needs a time.` : "Steps need a time.", `Like this: ${m.name} = ${this.text(m.stops[0])} in 1s by ${this.text(m.by)}. As long as the sentence: ${m.name} = ..${this.text(m.stops[0])} by ${this.text(m.by)}`);
    if (m.cue.wait) this.fail(m.cue.wait, "This time has to be written as a number, like 0.2s.");
    this.hearDial(m);
    this.cues.set(m.id, m.cue);
    const [a, b] = [{ v: to.at(-1), S: T, out }, { v, S: this.scope(S, S, { out: { lines: [] } }) }];
    b.out = b.S.out;
    if (t.k === "pic") [a.v, b.v] = [this.toPic(a.v, m.stops.at(-1), a.S), this.toPic(b.v, m, b.S)];
    return this.oneOf(this.val({ k: "bool" }, `R.turned(${m.id})`, true), a, b, t, m, S);
  }
  declare(block, S) {
    const groups = new Map();
    for (const d of block.defs) {
      if (d.pattern) {
        const whole = { def: { ...d, name: "this pattern" }, scope: S };
        this.spread(d.pattern, whole, S);
        continue;
      }
      if (d.params) {
        const g = groups.get(d.name);
        if (g) {
          if (g.node.below !== d.below) this.fail(d, `${d.name} is a function, so it can’t change below a sentence.`, "Let a value change that it uses, or give this one another name.");
          if (g.clauses[0].params.length !== d.params.length)
            this.fail(d, `Earlier, ${d.name} takes ${count(g.clauses[0].params.length, "input")}. Here it takes ${d.params.length}.`);
          // The first case that fits is used, so nothing gets past f(x) = …, or to a second f(0) = ….
          const fitsAll = (p) => p.k === "pname" || (p.k === "ptuple" && p.list.every(fitsAll)),
            written = (c) => c.params.map((p) => this.text(p)).join(", "),
            same = g.clauses.find((c) => written(c) === written(d));
          if (d.params.length && g.clauses.at(-1).params.every(fitsAll)) this.fail(d, `This is never used, because ${d.name}(${written(g.clauses.at(-1))}) = … above it is for all inputs.`, "Cases are tried from top to bottom, so the special ones come first.");
          if (same) this.fail(d, `There are two cases for ${d.name}(${written(d)}).`);
          g.clauses.push({ params: d.params, body: d.a, node: d });
        } else {
          const def = { uid: ++this.ids, name: d.name, clauses: [{ params: d.params, body: d.a, node: d }], scope: S, inst: new Map(), node: d };
          groups.set(d.name, def);
          this.claim(S, d.name, { val: { t: { k: "fn", def }, dyn: false } }, d);
        }
      } else this.claim(S, d.name, { def: d, scope: S }, d);
    }
  }
  claim(S, name, binding, d) {
    if (S.vars.has(name))
      this.fail(d, `“${name}” already has a value.`, d.below != null ? `Below a sentence it gets another one on a line of its own: ${name} = 5` : "A name can only be defined once.");
    S.vars.set(name, binding);
  }
  // (x, y) = p and [first, ...rest] = xs
  spread(p, whole, S) {
    const self = this;
    const part = (pattern, get) => {
      if (pattern.k === "pname") {
        const b = { scope: S, def: { ...whole.def, id: pattern.id, name: pattern.name, a: { k: "part", s: pattern.s, e: pattern.e, get } } };
        self.claim(S, pattern.name, b, pattern);
      } else if (pattern.k === "ptuple") pattern.list.forEach((x, i) => part(x, (s) => self.item(get(s), i, pattern)));
      else if (pattern.k === "plist") {
        const n = pattern.list.length,
          before = pattern.rest ? pattern.before : n;
        pattern.list.forEach((x, i) => part(x, (s) => self.item(get(s), i < before ? i : i - n, pattern)));
        if (pattern.rest) part({ ...pattern, k: "pname", name: pattern.rest }, (s) => self.rest(get(s), pattern));
      } else self.fail(pattern, "A value can’t be taken apart like this.");
    };
    part(p, (s) => self.force(whole, s, "this pattern", p));
  }
  x_part(n, S) {
    return n.get(S);
  }
  item(v, i, n) {
    if (v.t.k === "vec") {
      if (i >= v.t.n) this.fail(n, `This point only has ${v.t.n} coordinates.`);
      return this.val(axis(v.t, i), this.coords(v)[i], v.dyn, { gl: v.gl });
    }
    // With i < 0, this is the item at that place from the end.
    if (v.t.k === "list") return this.val(v.t.of, `R.part(${this.js(v)}, ${i}, ${n.list.length}, ${!!n.rest}, [${n.s}, ${n.e}])`, v.dyn);
    return this.fail(n, `Can’t take ${describe(v.t)} apart.`);
  }
  rest(v, n) {
    if (v.t.k !== "list") this.fail(n, `A list is needed here, but this is ${describe(v.t)}.`);
    const all = this.js(v),
      after = n.list.length - n.before;
    return this.val(v.t, `${all}.slice(${n.before}, ${all}.length - ${after})`, v.dyn);
  }

  // ------------------------------------------------------------------ expressions
  ev(n, S) {
    const v = this[(HOW[n.k] ??= "x_" + n.k)](n, S);
    if (S.gl && !v.gl) v.gl = true;
    if (n.id != null && v.t.k !== "fn") this.types.set(n.id, v.t);
    return S.trace && n.id != null && SEEN.has(v.t.k) ? this.see(v, n, S) : v;
  }
  // In an explanation, each expression in the call records its value.
  see(v, n, S) {
    const b = this.bind(v, S);
    S.out.lines.push(`R.see(${n.id}, ${this.js(b)}, ${this.typeNo(v.t)});`);
    return b;
  }
  typeNo(t) {
    const k = key(t) + "|" + (t.u || t.of?.u || "") + "|" + (t.tint || "");
    if (!this.seenTypes.has(k)) this.seenTypes.set(k, this.seenTypes.size), this.typeList.push(t);
    return this.seenTypes.get(k);
  }
  // The value of n where a number, color, point or picture is needed. A range is replaced by its current value.
  one(n, S) {
    const v = this.ev(n, S);
    return this.settle(v, n, S);
  }
  settle(v, n, S) {
    if (v.t.k === "range") return this.dial(v, n, S);
    if (v.t.k === "flow") return this.stateOf(v, n, S);
    return v;
  }
  // Where only a time fits, 2.4s is in seconds, even if the program defines its own s.
  surely(n, S, d) {
    if (n?.k !== "bin" || !n.tight || n.op !== "*" || n.a.k !== "num" || n.b.k !== "name" || UNITS[n.b.name]?.d !== d) return null;
    return this.arith("*", this.one(n.a, S), this.unitValue(n.b.name, S), n, S);
  }
  number(n, S, d) {
    const v = (d && this.surely(n, S, d)) || this.sided(this.one(n, S), n);
    this.partOf(v, n, "A number is needed here");
    if (v.t.k !== "num") this.fail(n, `A number is needed here, but this is ${describe(v.t)}.`);
    if (d !== undefined && !this.sameDim(v.t.d, d)) this.fail(n, `This has to be ${describe(num(d))}, but it is ${describe(v.t)}.`);
    return v;
  }
  x_num(n, S) {
    const e = `L[${n.lit}]`;
    this.trackers.forEach((t) => t.set(e, { t: NUM, e }));
    return this.val(num(n.n === 0 ? "*" : ""), e, false, { lit: n.n, gl: S.gl });
  }
  x_name(n, S) {
    if (n.unit) return this.unitOrMine(n, S);
    const plays = this.filming && !S.gl && this.playing(n.name, S);
    if (plays) return this.callOf(plays, [], n, S);
    const v = this.lookup(n.name, S, n) ?? (n.said && this.ev(n.said, S));
    if (!v) this.unknown(n, S);
    return this.byName(v, n, S);
  }
  // In a film it matters what has drawn a mark, and a picture can be used in several places. A list gets its name when it
  // becomes one picture, see toPic.
  byName(v, n, S) {
    if (v.t.k === "list" && drawn(v.t)) return { ...v, named: n };
    if (!this.filming || S.gl || v.t.k !== "pic" || !this.ownPicture(n.name, S)) return v;
    return { ...v, e: `R.via(${this.js(v)}, ${this.placeOf(n, S, 0, q(n.name))}${this.kinOf(n.name, S)})` };
  }
  // Whether the program gives this name a value, so that it isn't the input of a function or an item of a loop
  ownPicture(name, S) {
    for (let s = S; s; s = s.up) if (s.vars.has(name)) return !!s.vars.get(name).def;
    return false;
  }
  // How a call, or the name of a picture, is told apart from others. Each shot of a film is written out, so there it is known by
  // the function, by what it draws and by which of these calls it is. The last one is known when all shots have been compiled,
  // see tell in film.js. Elsewhere it is known by where it stands. name: the code for what it is called.
  placeOf(n, S, uid, name = "") {
    const at = (name) => `${S.shot ? `${uid}, \u0001${n.id}\u0001` : `${n.id}, 0`}${name && `, ${name}`}`,
      { subject } = S;
    S.shot?.set(n.id, S.shot.get(n.id) ?? { of: `${uid} ${name}`, by: n.k === "dot" ? this.text(n.a) : n.args?.[0] && this.text(n.args[0].a) });
    // with the words, if it is a part of this
    if (subject?.id === n.id) subject.place = at([name, subject.words && q(subject.words)].filter(Boolean).join(" + "));
    return at(name);
  }
  // #clay is the program’s own clay, if that is a color. This is decided by how it is written, because its value may need
  // what is being computed right now. Pictures can have the names of colors: in gold = box(5, 1) #gold, the second one is
  // that of the library.
  ownColor(name, S, args = null, within = []) {
    for (let s = S; s; s = s.up) {
      const b = s.vars.get(name);
      if (!b) continue;
      const known = (x, args) => this.ownColor(x, S, args, [...within, b]),
        first = b.val?.t?.def?.clauses?.[0];
      if (within.includes(b)) return null;
      if (!args) return (b.val ? b.val.t?.k === "color" : b.def?.a && tinted(b.def.a, known)) ? b : null;
      // What a function gives, if it is called with these
      const at = (x) => first.params.findIndex((p) => p.name === x);
      return !!first && tinted(first.body, (x, more) => (!more && at(x) >= 0 ? !!args[at(x)] && tinted(args[at(x)], known) : known(x, more)));
    }
    return null;
  }
  x_color(n, S) {
    if (this.ownColor(n.name, S)) return this.lookup(n.name, S, n);
    const c = COLORS(n.name);
    if (!c) this.fail(n, `There is no color called #${n.name}.`, ((near) => (near ? `Did you mean #${near}?` : "Use a name like #coral or a hex code like #ff5a1f."))(closest(n.name, Object.keys(PALETTE))));
    if (typeof c === "string") return S.gl ? this.val(COLOR, { ink: "uInk", paper: "uPaper", sheet: "sheetOf(uPaper)" }[c], false, { gl: true }) : this.val(COLOR, c === "sheet" ? "R.sheetColor()" : `R.theme.${c}`, true);
    return this.val({ k: "color", tint: n.name }, S.gl ? `vec3(${c.map((x) => float(String(+x.toFixed(4)))).join(", ")})` : this.dyed(`[${c.map((x) => +x.toFixed(4)).join(", ")}, 1]`), false, { gl: S.gl });
  }
  // A color is made when the program starts, so it is the same object in each frame.
  dyed(color) {
    if (!this.hues.includes(color)) this.hues.push(color);
    return `C[${this.hues.indexOf(color)}]`;
  }
  x_text(n, S) {
    if (S.gl) this.fail(n, "Code that runs for every pixel can’t use text.");
    let dyn = false;
    n.fixed = []; // the code of each value in braces that stays the same
    const e = n.parts.map((p, i) => {
      if (typeof p === "string") return q(p);
      const part = this.dressed(p, S);
      if (part) {
        dyn ||= part.dyn;
        n.fixed.push(part.dyn ? "null" : part.said);
        this.twice(part.v, n.parts[i + 1], p);
        return part.said;
      }
      const v = this.one(p, S);
      dyn ||= v.dyn;
      this.twice(v, n.parts[i + 1], p);
      const tint = v.t.tint || (v.t.k === "list" && v.t.of.tint);
      if (p.form && v.t.k !== "num") this.fail(p, `Only a number can be written like ${p.form}, and this is ${describe(v.t)}.`);
      const said = S.exact && v.t.k === "num" && !p.form ? `R.exact(${this.js(this.worth(v))} * ${unitOf(v.t).f})` : this.say(v, p, p.form);
      n.fixed.push(v.dyn ? "null" : said);
      return tint ? `R.dressed(${said}, ${this.js(this.x_color({ k: "color", name: tint, s: p.s, e: p.e }, S))})` : said;
    });
    return this.val(TEXT, e.length === 1 ? e[0] : `(${(typeof n.parts[0] === "string" ? "" : '"" + ') + e.join(" + ")})`, dyn);
  }
  // A part of a text can look different from the rest: "so {"timed" #red} the training", "so {"much".bold} better". It takes
  // this along when the text is passed on. For all other parts this gives null.
  dressed(p, S) {
    const all = [],
      { a, S: T } = this.undressed(p, S, all);
    if (!all.length) return null;
    const v = this.one(a, T);
    if (v.t.k !== "text" && (v.t.k !== "num" || all.every(({ x }) => x.k === "tint"))) return null;
    let { dyn } = v;
    const look = { ink: null, fade: null, font: null, bold: null, box: null };
    // The last one counts, as in "much".bold.font("Literata"), and the parts that are paler get paler still. A color after
    // boxed is that of the box, and one before it that of the letters.
    for (const { x, S } of all) {
      if (x.name === "boxed") {
        const room = ["pad", "corner"].map((name, i) => x.args?.find((a, k) => (a.name ? a.name === name : k === i))).map((a) => a && this.want("num", a, x, S, "boxed"));
        dyn ||= room.some((v) => v?.dyn);
        look.box ??= `[${[look.ink ?? "null", ...room.map((v) => (v ? this.js(v) : "null"))].join(", ")}]`;
        look.ink = null;
        continue;
      }
      const name = x.k === "tint" ? "ink" : x.name === "mono" ? "font" : x.name,
        given = x.k === "tint" ? this.x_color({ k: "color", name: x.color, s: x.s, e: x.e }, S) : ["fade", "ink"].includes(name) ? this.want(name === "ink" ? "color" : "plain", x.args[0], x, S, name) : null;
      dyn ||= !!given?.dyn;
      const js = given ? this.js(given) : name === "bold" ? "true" : q(x.name === "mono" ? "Exhibit Mono" : typeface(this, x, x.args[0].a));
      look[name] = name === "fade" && look.fade ? `${look.fade} * ${js}` : look[name] ?? js;
    }
    const more = [look.ink, look.fade, look.font, look.bold, look.box].map(String);
    while (more.at(-1) === "null") more.pop();
    return { v, dyn, said: `R.dressed(${[this.say(v, a, p.form), ...more].join(", ")})` };
  }
  // Takes a part of a text apart into the text itself and what changes its look, the last change first. A function of the
  // program can be one of these if it does nothing else, like strip(s) = s.boxed(14, 0) #white.
  undressed(a, S, all) {
    const ways = { fade: [1], ink: [1], font: [1], bold: [0], mono: [0], boxed: [0, 1, 2] };
    for (;;) {
      const own = (a.k === "dot" || (a.k === "call" && a.fn.k === "name")) && this.styling(a, S);
      if (own) return own(all);
      if ((a.k === "tint" && !a.by) || (a.k === "dot" && ways[a.name]?.includes(a.args?.length ?? 0) && !this.defined(a.name, S))) all.push({ x: a, S }), (a = a.a);
      else return { a, S };
    }
  }
  styling(n, S) {
    const name = n.k === "dot" ? n.name : n.fn.name,
      f = this.defined(name, S) && this.lookup(name, S, n);
    if (f?.t?.k !== "fn" || f.t.def?.clauses.length !== 1) return null;
    const { def } = f.t,
      [{ params, body }] = def.clauses,
      args = [...(n.k === "dot" ? [{ a: n.a }] : []), ...(n.args ?? [])],
      looks = [];
    if (!args.length || args.length > params.length || args.some((x) => x.name) || params.some((p, i) => p.k !== "pname" || (i >= args.length && !p.init)) || this.styles?.has(def)) return null;
    const inner = this.scope(def.scope, S);
    (this.styles ??= new Set()).add(def);
    try {
      const { a, S: T } = this.undressed(body, inner, looks);
      if (!looks.length || a.k !== "name" || a.name !== params[0].name || T !== inner) return null;
    } finally {
      this.styles.delete(def);
    }
    return (all) => {
      params.slice(1).forEach((p, i) => inner.vars.set(p.name, { val: this.bind(this.one(args[i + 1]?.a ?? p.init, args[i + 1] ? S : inner), S) }));
      all.push(...looks);
      return this.undressed(args[0].a, S, all);
    };
  }
  // "{share}%" would give 29%%, because the number is printed with its sign.
  twice(v, after, n) {
    if (v.t.k !== "num" || typeof after !== "string") return;
    const name = n.form?.endsWith("%") ? "%" : unitOf(v.t).name;
    const said = name && after.trimStart().startsWith(name) && !/^\p{L}/u.test(after.trimStart().slice(name.length)) && after.indexOf(name) < 2;
    if (said) this.fail(n, `This number is already printed with its ${name}, so the text would say ${name} twice.`, `Leave out the ${name} after it.`);
  }
  say(v, n, form) {
    v = this.worth(v);
    if (v.t.k === "num") {
      const { f, name } = unitOf(v.t);
      if (form?.endsWith("%") && (v.t.d !== "" || !["", "%"].includes(name))) this.fail(n, `Only a plain number can be written as a percentage, and this is ${v.t.d ? describe(v.t) : `one in ${name}`}.`);
      return `R.say(${this.js(v)}, ${f}, ${q(name)}${form ? `, ${q(form)}` : ""})`;
    }
    if (v.t.k === "text") return this.js(v);
    if (v.t.k === "bool") return `(${this.js(v)} ? "yes" : "no")`;
    if (v.t.k === "vec") return `("(" + ${this.coords(v).map((c, i) => this.say(this.val({ ...axis(v.t, i), tint: "" }, c), n)).join(' + ", " + ')} + ")")`;
    if (v.t.k === "list") {
      const id = this.tmp();
      return `("[" + ${this.js(v)}.map((${id}) => ${this.say(this.val(v.t.of, id), n)}).join(", ") + "]")`;
    }
    if (v.t.k === "rec") {
      const id = this.tmp(),
        o = this.val(v.t, id, v.dyn);
      return `((${id}) => "(" + ${Object.keys(v.t.f).map((k) => `${q(k + ": ")} + ${this.say(this.field(o, k), n)}`).join(' + ", " + ')} + ")")(${this.js(v)})`;
    }
    if (v.t.k === "color") return `R.hex(${this.js(v)})`;
    const sizes = 'A text has one size. Two texts in a row can have different ones: row(10, bottom) { "18".size(128); "min".size(59) }',
      parts = "Between { and } in a text there can be numbers, other texts, and texts with a color, bold, mono, font, fade, ink or boxed.",
      fs = v.t.k === "fn" && n.k === "name" && `${n.name} is a function. With an input it gives a value: {${n.name}(1)}`;
    return this.fail(n, v.t.k === "list" && ["fn", "pick"].includes(v.t.of.k) ? "Can’t put a list of functions into text." : `Can’t put ${describe(v.t)} into text.`, fs || (v.t.k !== "pic" ? "" : n.k === "dot" && n.name === "size" ? sizes : parts));
  }
  x_neg(n, S) {
    const v = this.one(n.a, S);
    return this.mapNum(v.t.k === "vec" && !v.c && !S.gl ? this.bind(v, S) : v, (e) => `(-${e})`, n);
  }
  worth(v) {
    return v;
  }
  algebra() {
    return null; // structures made of numbers: see learn.js
  }
  mapNum(v, f, n) {
    if (v.t.k === "num") return this.val(v.t, f(this.js(v)), v.dyn, { gl: v.gl, lit: v.lit === undefined ? undefined : -v.lit });
    if (v.t.k === "vec") return v.gl ? this.val(v.t, f(this.js(v)), v.dyn, { gl: true }) : this.val(v.t, null, v.dyn, { c: this.coords(v).map(f) });
    return this.fail(n, `Can’t do arithmetic with ${describe(v.t)}.`);
  }
  x_not(n, S) {
    const v = this.truth(n.a, S);
    return this.val(BOOL, `(!${this.js(v)})`, v.dyn, { gl: S.gl });
  }
  truth(n, S) {
    const v = this.one(n, S);
    // What a function that calls itself gives back isn't known at first, but here it can only be yes or no.
    if (v.t.k === "never" && (this.guesses || S.gl)) return v;
    if (v.t.k !== "bool") this.fail(n, `A condition is needed here, but this is ${describe(v.t)}.`);
    return v;
  }
  // A list, or something made of lists, can be used in a shader if it is the same for all pixels.
  same(n, S) {
    const cpu = this.outside(n, S),
      v = cpu && this.one(n, cpu);
    return v && !["pic", "text"].includes(v.t.k) ? this.uniform(v, S, n, n) : null;
  }
  x_bin(n, S) {
    const { op } = n;
    if (op === "++" && S.gl) return this.same(n, S) ?? this.fail(n, "Code that runs for every pixel can’t join lists.", "Join them outside, and use the result here.");
    if (op === "and" || op === "or") {
      const a = this.truth(n.a, S),
        out = { lines: [] },
        T = this.scope(S, S, { out }),
        b = this.truth(n.b, T);
      if (!out.lines.length) return this.val(BOOL, `(${this.js(a)} ${op === "and" ? "&&" : "||"} ${this.js(b)})`, a.dyn || b.dyn, { gl: S.gl });
      // In i <= 9 and xs[i] > 0, the second part is computed only if the first one doesn't decide.
      const r = this.slot(BOOL, S, n, a);
      this.store(r, b, T, n);
      S.out.lines.push(`if (${op === "and" ? "" : "!"}${r.e}) {`, ...out.lines, "}");
      return { ...r, dyn: a.dyn || b.dyn };
    }
    const a = this.one(n.a, S),
      b = n.tight && n.b.k === "name" && UNITS[n.b.name] ? this.unitOrMine(n.b, S, n) : this.one(n.b, S);
    return this.arith(op, a, b, n, S);
  }
  // 3s means three seconds. If the program has a number called s, 3s could mean either, so that is an error.
  // If its s is something else, such as a star, 3s can only be seconds.
  unitOrMine(n, S, whole) {
    for (let s = S; s; s = s.up) {
      if (!s.vars.has(n.name)) continue;
      const v = this.one({ ...n, unit: false, mine: true }, S);
      if (!["num", "vec", "color"].includes(v.t.k)) break;
      const unit = describe(this.unitValue(n.name, S).t),
        by = whole && this.text(whole.a);
      this.fail(whole ?? n, `“${this.text(whole ?? n)}” could be ${unit}, or ${by ? by + " times " : ""}your own ${n.name}.`, `${by ? `For the product, write ${by} * ${n.name}. For the unit` : "If you mean the unit"}, call yours something else.`);
    }
    return this.unitValue(n.name, S);
  }
  unitValue(name, S) {
    const e = String(UNITS[name].f);
    return this.val(num(UNITS[name].d, name + ":1"), S.gl ? float(e) : e, false, { gl: S.gl });
  }
  // Whether the program says how large its page is
  get framed() {
    return this.sheet > 0;
  }
  // Whether that page has margins. Then the lines of the program that have no position are put below each other.
  get paged() {
    return this.sheet > 1;
  }
  get sheet() {
    if (this.pageKind != null) return this.pageKind;
    const kind = (n) =>
      n.k === "call" && n.fn.name === "frame" ? (n.args.length > 2 ? 2 : 1) : Math.max(0, ...Object.values(n).map((x) => (x && typeof x === "object" ? kind(x) : 0)));
    return (this.pageKind = kind(this.ast));
  }
  // The names of a picture’s edges (p.left) are also those of the page: right - 40 is a number that remembers its side.
  sided(v, n, name) {
    const side = v.t.k === "fn" && SIDES.has(v.t.std) && v.t.std;
    if (!side) return v;
    if (!name && !this.framed) this.fail(n, `“${side}” is a side of the page, but this program has no frame.`, "Begin with its size, like frame(16, 9).");
    return this.val({ ...num("*"), side }, side === "center" ? "0" : `R.side("${side}")`, true);
  }
  arith(op, a, b, n, S) {
    if (a.t.k === "fn" || b.t.k === "fn") [a, b] = [this.sided(a, n), this.sided(b, n)];
    const dyn = a.dyn || b.dyn;
    const A = a.t,
      B = b.t;
    const tint = A.tint && B.tint && A.tint !== B.tint ? "" : A.tint || B.tint || "";
    const mk = (t, e) => this.val(t, e, dyn, { gl: S.gl });
    // Half of a value whose type isn't known yet can be a number or a point, but only things of the same type can be added.
    if (A.k === "never" || B.k === "never") return ["+", "-"].includes(op) || S.gl ? this.val(A.k === "never" ? B : A, "0", dyn, { gl: S.gl }) : this.guess();
    if (op === "++") {
      if (A.lines || B.lines) return this.arith(op, this.asList(a), this.asList(b), n, S);
      if (A.k === "text" && B.k === "text") return mk(TEXT, `(${this.js(a)} + ${this.js(b)})`);
      if (A.k !== "list" || B.k !== "list") this.fail(n, `++ joins two lists, but this is ${describe(A.k === "list" ? B : A)}.`);
      const t = list(this.join(A.of, B.of, n, "The items in these lists"));
      return mk(t, `${this.js(this.lift(a, t, S))}.concat(${this.js(this.lift(b, t, S))})`);
    }
    const isPic = (t) => t.k === "pic" || (t.k === "list" && t.of.k === "pic") || t.k === "text";
    if (op === "+" && isPic(A) && isPic(B)) {
      const x = this.toPic(a, n, S),
        y = this.toPic(b, n, S);
      return mk(this.join(x.t, y.t, n), `R.group([${this.js(x)}, ${this.js(y)}])`);
    }
    const word = { "+": ["add", "to"], "-": ["subtract", "from"], "*": ["multiply", "by"], "/": ["divide", "by"], "·": ["take the dot product of", "and"], "×": ["take the cross product of", "and"], mod: ["take the remainder of", "by"] }[op];
    const clash = (hint) => {
      const [x, y] = op === "-" ? [B, A] : [A, B];
      this.fail(n, `Can’t ${word[0]} ${describe(x, false)} ${word[1]} ${describe(y, false)}.`, hint || `${this.short(n.a)} is ${describe(A)}, and ${this.short(n.b)} is ${describe(B)}.`);
    };
    if (op === "+" || op === "-") {
      if (A.k === "num" && B.k === "num") {
        if (!this.sameDim(A.d, B.d)) clash();
        const d = A.d === "*" ? B.d : A.d,
          side = A.side ? !B.side && A.side : op === "+" && B.side;
        return mk({ ...num(d, A.u || B.u, tint), ...(side && { side }) }, `(${this.js(a)} ${op} ${this.js(b)})`);
      }
      if (A.k === "vec" && B.k === "vec" && A.n === B.n) {
        if (!this.sameDim(A.d, B.d)) clash();
        const t = vecT(A.n, A.d === "*" ? B.d : A.d, A.u || B.u, tint);
        if (S.gl) return mk(t, `(${this.js(a)} ${op} ${this.js(b)})`);
        const x = this.coordsOf(a, S),
          y = this.coordsOf(b, S);
        return this.val(t, null, dyn, { c: x.map((p, i) => `(${p} ${op} ${y[i]})`) });
      }
      if (A.k === "vec" && B.k === "vec") clash(`One has ${A.n} coordinates and the other has ${B.n}.`);
      if (A.sheer || B.sheer) this.fail(n, "Colors with an opacity can’t be added.", "Add the colors first, and fade the sum: (a + b).fade(0.5). To put one over the other, use mix.");
      if (A.k === "color" && B.k === "color")
        return S.gl ? mk(COLOR, `(${this.js(a)} ${op} ${this.js(b)})`) : mk(COLOR, `R.${op === "+" ? "addc" : "subc"}(${this.js(a)}, ${this.js(b)})`);
      const big = this.algebra(op, a, b, n, S);
      if (!big) this.partOf(a, n.a, "Arithmetic works on numbers and points"), this.partOf(b, n.b, "Arithmetic works on numbers and points");
      return big || clash();
    }
    if (op === "*" || op === "/" || ((op === "·" || op === "×") && A.k === "num" && B.k === "num")) {
      const div = op === "/";
      const sign = div ? -1 : 1;
      if (B.k === "num" && (A.k === "num" || A.k === "vec")) {
        const d = A.d === "*" ? (div ? "*" : B.d === "*" ? "*" : B.d) : dmul(A.d, B.d, sign);
        // 5% is a percentage, and x * 100% is x as a percentage.
        const u = !A.d && !A.u && (n.b.name === "%" || (!div && this.text(n.b) === "100%")) ? B.u : umul(A.u, B.u, sign, d);
        if (A.k === "num") {
          const e = `(${this.js(a)} ${div ? "/" : "*"} ${this.js(b)})`;
          // floor needs to know what was divided by what (see whole in shaders.js).
          return Object.assign(mk(num(d, u, tint), e), div && S.gl && { over: [e, this.js(a), this.js(b)] });
        }
        const t = vecT(A.n, d, u, A.tint);
        if (S.gl) return mk(t, `(${this.js(a)} ${div ? "/" : "*"} ${this.js(b)})`);
        const x = this.coordsOf(a, S),
          y = this.bind(b, S);
        return this.val(t, null, dyn, { c: x.map((p) => `(${p} ${div ? "/" : "*"} ${this.js(y)})`) });
      }
      if (A.k === "num" && B.k === "vec" && !div) return this.arith(op, b, a, { ...n, a: n.b, b: n.a }, S);
      if (A.k === "color" && B.k === "num") {
        if (B.d && B.d !== "*") clash();
        // It changes how bright the color is, and not its opacity.
        if (A.sheer) return mk(SHEER, S.gl ? `bright(${this.js(a)}, ${div ? "1. / " : ""}${this.js(b)})` : `R.mulc(${this.js(a)}, ${div ? "1 / " : ""}${this.js(b)})`);
        return mk(COLOR, S.gl ? `(${this.js(a)} ${op} ${this.js(b)})` : `R.mulc(${this.js(a)}, ${div ? "1 / " : ""}${this.js(b)})`);
      }
      if (A.k === "num" && B.k === "color" && !div) return this.arith(op, b, a, { ...n, a: n.b, b: n.a }, S);
      if (A.sheer || B.sheer) this.fail(n, "Colors with an opacity can’t be multiplied.", "Multiply the colors first, and fade the result: (a * b).fade(0.5)");
      if (A.k === "color" && B.k === "color" && !div) return mk(COLOR, S.gl ? `(${this.js(a)} * ${this.js(b)})` : `R.tintc(${this.js(a)}, ${this.js(b)})`);
      if (A.k === "vec" && B.k === "vec") clash("There are two ways to multiply points. Use · for the dot product or × for the cross product.");
      const big = this.algebra(op, a, b, n, S);
      return big || clash();
    }
    if (op === "·" || op === "×") {
      if (A.k !== "vec" || B.k !== "vec" || A.n !== B.n) return this.algebra(op, a, b, n, S) || clash();
      this.oneUnit(a, n.a, "it can’t be multiplied by another one");
      this.oneUnit(b, n.b, "it can’t be multiplied by another one");
      const d = dmul(A.d, B.d),
        u = umul(A.u, B.u, 1, d);
      if (op === "·") {
        if (S.gl) return mk(num(d, u), `dot(${this.js(a)}, ${this.js(b)})`);
        const x = this.coordsOf(a, S),
          y = this.coordsOf(b, S);
        return mk(num(d, u), `(${x.map((p, i) => `${p} * ${y[i]}`).join(" + ")})`);
      }
      const x = this.coords(this.bind(a, S)),
        y = this.coords(this.bind(b, S));
      if (A.n === 2) return mk(num(d, u), `(${x[0]} * ${y[1]} - ${x[1]} * ${y[0]})`);
      if (S.gl) return mk(vecT(3, d, u), `cross(${this.js(a)}, ${this.js(b)})`);
      return this.val(vecT(3, d, u), null, dyn, {
        c: [0, 1, 2].map((i) => `(${x[(i + 1) % 3]} * ${y[(i + 2) % 3]} - ${x[(i + 2) % 3]} * ${y[(i + 1) % 3]})`),
      });
    }
    if (op === "mod") {
      const rest = (x, y) => `${S.gl ? "rest" : "R.mod"}(${x}, ${y})`,
        wide = A.k === "vec" && (B.k === "num" || (B.k === "vec" && A.n === B.n));
      if (!(wide || (A.k === "num" && B.k === "num")) || !this.sameDim(A.d, B.d)) clash();
      if (!wide) return mk(num(A.d, A.u, tint), rest(this.js(a), this.js(b)));
      // Each coordinate of a point has a remainder of its own.
      const by = this.bind(b, S),
        y = B.k === "vec" && this.coords(by),
        c = this.coords(this.bind(a, S)).map((x, i) => rest(x, y ? y[i] : this.js(by)));
      const t = vecT(A.n, A.d, A.u, tint);
      return S.gl ? mk(t, `vec${A.n}(${c.join(", ")})`) : this.val(t, null, dyn, { c });
    }
    return clash();
  }
  short(n) {
    const t = this.text(n).replace(/\s+/g, " ");
    return "“" + (t.length > 34 ? t.slice(0, 32) + "…" : t) + "”";
  }
  x_pow(n, S) {
    if (n.b) {
      const a = this.one(n.a, S),
        b = this.number(n.b, S, "");
      if (a.t.k !== "num") this.fail(n, `Can’t raise ${describe(a.t)} to a power.`);
      const p = b.lit;
      if (a.t.d && a.t.d !== "*" && p === undefined)
        this.fail(n, `The power has to be written as a number here, because ${this.short(n.a)} is ${describe(a.t)} and the unit of the result depends on it.`);
      if (Number.isInteger(p) && Math.abs(p) <= 8 && p !== 0) return this.power(a, p, S);
      const t = a.t.d ? num(dpow(a.t.d, p), upow(a.t.u, p), a.t.tint) : num("", "", a.t.tint);
      return this.val(t, `${S.gl ? "raise" : "Math.pow"}(${this.js(a)}, ${this.js(b)})`, a.dyn || b.dyn, { gl: S.gl });
    }
    if (n.a.k === "norm" && n.n === 2) {
      const v = this.one(n.a.a, S);
      if (v.t.ad && v.t.k === "vec") return ((v) => this.arith("·", v, v, n, S))(this.bind(v, S));
      if (v.t.k === "vec") {
        this.oneUnit(v, n.a.a, "it has no single length");
        const b = this.bind(v, S);
        const t = num(dpow(v.t.d, 2), upow(v.t.u, 2));
        return this.val(t, S.gl ? `dot(${this.js(b)}, ${this.js(b)})` : `(${this.coords(b).map((c) => `${c} * ${c}`).join(" + ")})`, v.dyn, { gl: S.gl });
      }
    }
    const a = this.one(n.a, S);
    if (a.t.k === "vec") this.fail(n, "Can’t raise a point to a power.", `Did you mean its length, |${this.text(n.a)}|?`);
    if (a.t.k !== "num") return this.algebra("pow", a, n.n, n, S) || this.fail(n, `Can’t raise ${describe(a.t)} to a power.`);
    return this.power(a, n.n, S);
  }
  power(a, p, S) {
    const t = num(dpow(a.t.d, p), upow(a.t.u, p), a.t.tint);
    const k = Math.abs(p);
    if (k === 1) return this.val(t, p < 0 ? `(1${S.gl ? "." : ""} / ${this.js(a)})` : this.js(a), a.dyn, { gl: S.gl });
    if (k > 8) return this.val(t, `${S.gl ? "raise" : "Math.pow"}(${this.js(a)}, ${S.gl ? float(String(p)) : p})`, a.dyn, { gl: S.gl });
    const b = this.js(this.bind(a, S));
    const e = `(${Array(k).fill(b).join(" * ")})`;
    return this.val(t, p < 0 ? `(1${S.gl ? "." : ""} / ${e})` : e, a.dyn, { gl: S.gl });
  }
  x_sqrt(n, S) {
    const v = this.number(n.a, S);
    return this.val(num(dpow(v.t.d, 0.5), upow(v.t.u, 0.5), v.t.tint), `${S.gl ? "sqrt" : "Math.sqrt"}(${this.js(v)})`, v.dyn, { gl: S.gl });
  }
  x_norm(n, S) {
    const v = this.one(n.a, S);
    if (v.t.k === "num") return this.val(v.t, `${S.gl ? "abs" : "Math.abs"}(${this.js(v)})`, v.dyn, { gl: S.gl });
    // Shaders get the length of a list as a number.
    if (v.t.k === "list" && v.cpu) return this.uniform(this.val(NUM, `${this.js(v.cpu, n.a)}.length`, v.cpu.dyn), S, (v.from.count ||= {}), n);
    if (v.t.k === "list") return this.val(NUM, `${this.js(v, n.a)}.length`, v.dyn);
    if (v.t.k === "text") return this.val(NUM, `R.letters(${this.js(v)}).length`, v.dyn);
    if (v.t.lines || v.t.lone) return this.val(NUM, `${this.js(this.asList(v))}.length`, v.dyn);
    if (v.t.k !== "vec") this.fail(n, `The bars measure a length or a size, but this is ${describe(v.t)}.`);
    this.oneUnit(v, n.a, "it has no single length");
    const t = num(v.t.d, v.t.u);
    if (S.gl) return this.val(t, `length(${this.js(v)})`, v.dyn, { gl: true });
    const b = this.bind(v, S);
    return this.val(t, `Math.sqrt(${this.coords(b).map((c) => `${c} * ${c}`).join(" + ")})`, v.dyn);
  }
  // Two sums that should be equal can differ in the sixteenth digit, so numbers are equal if they differ by
  // less than a billionth. The billionth is relative to the unit and to the smallest amount of that kind in the
  // program, because otherwise one nanometer would be equal to two.
  grain(a, b) {
    if (!this.least) {
      this.least = new Map();
      const see = (d, x) => x && this.least.set(d, Math.min(this.least.get(d) ?? Infinity, Math.abs(x)));
      const walk = (n) => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) return n.forEach(walk);
        const u = n.k === "bin" && n.tight && n.op === "*" && n.a.k === "num" && n.b.k === "name" && UNITS[n.b.name];
        if (u) return see(u.d, n.a.n * u.f);
        if (n.k === "num") see("", n.n);
        for (const k in n) if (typeof n[k] === "object") walk(n[k]);
      };
      walk(this.ast);
    }
    const size = (v) => (v.t.d && v.t.d !== "*" ? unitOf(v.t).f : 1);
    const f = Math.min(a.t.d === "*" ? size(b) : b.t.d === "*" ? size(a) : Math.min(size(a), size(b)), this.least.get(a.t.d === "*" ? b.t.d : a.t.d) ?? Infinity);
    return f === 1 ? "" : `, ${f}`;
  }
  x_compare(n, S) {
    const vals = n.chain.map((x) => this.worth(this.one(x, S)));
    const parts = [];
    let dyn = false;
    n.ops.forEach((op, i) => {
      const a = (vals[i] = this.bind(vals[i], S)),
        b = (vals[i + 1] = this.bind(vals[i + 1], S));
      dyn ||= a.dyn || b.dyn;
      if (a.t.k === "never" || b.t.k === "never") return parts.push("false");
      const x = this.js(a),
        y = this.js(b);
      if (a.t.k !== b.t.k) this.fail(n, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
      if (a.t.k === "num") {
        if (!this.sameDim(a.t.d, b.t.d)) this.fail(n, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
        const near = `${x}, ${y}${this.grain(a, b)}`;
        if (S.gl) parts.push(`(${x} ${op} ${y})`);
        else if (op === "==" || op === "!=") parts.push(`${op === "!=" ? "!" : ""}R.same(${near})`);
        // For the same reason, two equal numbers also satisfy <= and >=.
        else if (op === "<=" || op === ">=") parts.push(`(${x} ${op} ${y} || R.same(${near}))`);
        else parts.push(`(${x} ${op} ${y})`);
      } else if (S.gl && (op === "==" || op === "!=")) {
        // The difference between two colors of a screen is at least 1/255.
        const both = a.t.k === "color" ? this.join(a.t, b.t, n) : null,
          same = { color: both && `(length(${this.js(this.lift(a, both, S))} - ${this.js(this.lift(b, both, S))}) < 0.001)`, vec: `(length(${x} - ${y}) == 0.0)`, bool: `(${x} == ${y})` }[a.t.k];
        if (!same) this.fail(n, `Code that runs for every pixel can’t compare ${describe(a.t)} with another one.`, "Compare them outside, and use the answer here.");
        parts.push((op === "!=" ? "!" : "") + same);
      } else if (op === "==" || op === "!=") {
        const [p, q] = a.t.k === "color" ? [`R.onPaper(${x})`, `R.onPaper(${y})`] : [x, y];
        parts.push(`${op === "!=" ? "!" : ""}R.equal(${p}, ${q}${a.t.k === "vec" ? this.grain(a, b) : ""})`);
      } else this.fail(n, `${describe(a.t)[0].toUpperCase() + describe(a.t).slice(1)} doesn’t come before or after another one.`);
    });
    const v = this.val(BOOL, parts.length > 1 ? `(${parts.join(" && ")})` : parts[0], dyn, { gl: S.gl });
    if (vals.length === 2) v.sides = vals;
    return v;
  }
  x_section(n) {
    // "< p" in rest.where(< p)
    const it = { k: "name", name: " it", s: n.s, e: n.s, id: null };
    return this.lambda({
      ...n,
      params: [{ k: "pname", name: " it", s: n.s, e: n.s }],
      body: { ...n, k: "compare", chain: [it, n.a], ops: [n.op] },
    }, arguments[1]);
  }
  // The test in moves.where(from: 2, right: > 10), for the parts of a record that have these names
  tested(args, n) {
    const make = (at, more) => ({ s: at.s, e: at.e, id: null, ...more }),
      tests = args.map(({ name, a }) => {
        if (!name) this.fail(a, "where takes one test, or the names of parts of a record with their values.", "Like this: moves.where(from: 2, right: > 10)");
        const from = this.src.lastIndexOf(name, a.s),
          part = make(a, { k: "dot", a: make(a, { k: "name", name: " it" }), name, args: null, nameSpan: [from, from + name.length] });
        return make(a, { k: "compare", ...(a.k === "section" ? { chain: [part, a.a], ops: [a.op] } : { chain: [part, a], ops: ["=="] }) });
      });
    return make(n, { k: "lambda", params: [make(n, { k: "pname", name: " it" })], body: tests.reduce((a, b) => make(n, { k: "bin", op: "and", a, b })) });
  }
  x_getter(n, S) {
    const it = { k: "name", name: " it", s: n.s, e: n.e, id: null };
    return this.lambda({ ...n, params: [{ k: "pname", name: " it", s: n.s, e: n.s }], body: { ...n, k: "dot", a: it, args: null, nameSpan: [n.s, n.e] } }, S);
  }
  x_lambda(n, S) {
    return this.lambda(n, S);
  }
  lambda(n, S) {
    const def = { uid: ++this.ids, name: "this function", clauses: [{ params: n.params, body: n.body, node: n }], scope: S, inst: new Map(), node: n };
    return { t: { k: "fn", def }, dyn: false };
  }
  x_if(n, S) {
    const test = this.truth(n.test, S);
    const side = (x) => {
      const out = { lines: [] };
      const inner = this.scope(S, S, { out });
      return { out, S: inner, v: this.hoped(() => this.one(x, inner), inner) };
    };
    const before = this.selfCalls(),
      a = side(n.yes),
      one = this.selfCalls(before),
      b = side(n.no);
    this.selfCalls(this.selfCalls().map((x, i) => Math.max(x, one[i])));
    if (n.no.none && !["pic", "text", "range"].includes(a.v.t.k) && !(a.v.t.k === "list" && a.v.t.of.k === "pic")) this.fail(n, "This “if” needs an “else”.", `Only a picture can be left out, and this is ${describe(a.v.t)}.`);
    const t = this.join(a.v.t, b.v.t, n, "The two answers of an “if”");
    if (t.k === "pic") {
      a.v = this.toPic(a.v, n.yes, a.S);
      b.v = this.toPic(b.v, n.no, b.S);
    }
    return this.oneOf(test, a, b, t, n, S);
  }
  // One of two values of the type t. Each side is { v: its value, S: the scope that it was compiled in, out: its code }.
  oneOf(test, a, b, t, n, S) {
    if (t.k === "fn") return a.v;
    const dyn = test.dyn || a.v.dyn || b.v.dyn;
    if (!a.out.lines.length && !b.out.lines.length && !a.v.f && t.k !== "never" && !(S.gl && t.ad && t.k === "vec"))
      return this.val(t, `(${this.js(test)} ? ${this.js(this.lift(a.v, t, S))} : ${this.js(this.lift(b.v, t, S))})`, dyn, { gl: S.gl });
    // Where a function calls itself on both sides, as its last step, there is no value to store.
    const r = t.k === "never" ? a.v : this.slot(t, S, n);
    this.store(r, a.v, a.S, n);
    this.store(r, b.v, b.S, n);
    S.out.lines.push(`if (${this.js(test)}) {`, ...a.out.lines, "} else {", ...b.out.lines, "}");
    return { ...r, dyn };
  }
  // How often each of the functions that are being compiled calls itself. Of the parts of an "if", only one runs, so the one
  // with the most calls counts.
  selfCalls(set) {
    const now = this.making.map((x) => x.rounds);
    if (set) this.making.forEach((x, i) => (x.rounds = set[i]));
    return now;
  }
  x_tuple(n, S) {
    let vs = n.fields.map((f) => this.one(f.a, S)),
      from = n.fields.map((f) => f.a);
    // (p, 1) is the point p with an additional coordinate.
    if (vs.length === 2 && vs.some((v) => v.t.k === "vec") && vs.every((v) => v.t.k === "vec" || v.t.k === "num")) {
      if (vs.every((v) => v.t.k === "vec") || vs.some((v) => v.t.n > 2)) this.fail(n, "A point has two or three coordinates, and this would have more.", "For several points, use a list: [p, q].");
      from = from.flatMap((a, i) => (vs[i].t.k === "vec" ? [a, a] : [a]));
      vs = vs.flatMap((v) => (v.t.k === "vec" ? ((v = this.bind(v, S)), [0, 1].map((i) => this.item(v, i, n))) : [v]));
    }
    vs = vs.map((v) => this.sided(v, n));
    if (vs.every((v) => v.t.k === "num")) {
      if (vs.length < 2 || vs.length > 3) this.fail(n, "A point has two or three coordinates.", "For more numbers, use a list: [a, b, c, d].");
      const { d, u } = this.unitsOf(vs, n, (i) => from[i]);
      if (vs.some((v) => v.t.ad)) return { t: { ...vecT(vs.length, d, u), ad: true }, e: null, c: vs.map((v) => this.js(this.lift(v, { ...v.t, ad: true }, S))), dyn: true, gl: S.gl };
      const c = vs.map((v) => this.js(v));
      const zero = vs.length === 2 && d !== "*" && !mixed(d) ? vs.findIndex((v) => v.t.d === "*") : -1;
      return this.val(vecT(vs.length, d, u, "", zero < 0 ? undefined : zero), null, vs.some((v) => v.dyn), S.gl ? { gl: true, e: `vec${c.length}(${c.join(", ")})` } : { c });
    }
    const i = vs.findIndex((v) => v.t.k !== "num");
    this.partOf(vs[i], from[i], "A point is made of numbers");
    return this.fail(from[i], `A point is made of numbers, but this is ${describe(vs[i].t)}.`, "To group things that aren’t numbers, name them: (at: p, size: 3).");
  }
  // A record was used where one of its fields is needed.
  partOf(v, at, needs) {
    if (v.t.k !== "rec") return;
    const names = Object.keys(v.t.f);
    this.fail(at, `${needs}, but this is a record with ${names.join(" and ")}.`, `Take one part of it: ${this.text(at)}.${names[0]}`);
  }
  // A point with one unit is a place. A point with two units belongs to a graph.
  unitsOf(vs, n, at = () => n) {
    let d = "*",
      u = "";
    vs.forEach((v, i) => {
      if (!this.sameDim(d, v.t.d)) {
        if (vs.length === 2 && !mixed(d)) return (d = across(d, v.t.d)), (u = `${vs[0].t.u}|${v.t.u}`);
        this.fail(at(i), `This coordinate is ${describe(v.t)}, but the one before it is ${describe(num(d))}.`, "Every coordinate of a point in space uses the same kind of unit.");
      }
      if (d === "*") d = v.t.d;
      u ||= v.t.u;
    });
    return { d, u };
  }
  x_record(n, S) {
    const f = {},
      t = {};
    let dyn = false;
    const given = new Set();
    for (const x of n.fields) {
      const v = x.spread ? this.bind(this.one(x.a, S), S) : this.one(x.a, S);
      if (x.spread) {
        if (v.t.k !== "rec") this.fail(x.a, `Only a record can be spread out here, and this is ${describe(v.t)}.`, "Like (...p, y: 2), if p has named parts.");
        for (const k in v.t.f) (f[k] = this.field(v, k, n)), (t[k] = v.t.f[k]);
        dyn ||= v.dyn;
        continue;
      }
      if (given.has(x.name)) this.fail(n, `“${x.name}” appears twice.`);
      given.add(x.name);
      f[x.name] = v;
      t[x.name] = v.t;
      dyn ||= v.dyn;
    }
    return { t: rec(t), f, dyn, gl: S.gl };
  }
  // Each round of a loop would make a function of its own, with other values in it, but functions are compiled before that.
  noFns(v, n) {
    if (v.t.k === "fn") this.fail(n, "A loop can’t make functions.", "List the numbers they are made from, and give those to one function.");
  }
  x_list(n, S) {
    if (S.gl) {
      return this.same(n, S) ?? this.fail(n, "Code that runs for every pixel can’t make a list.", "Make the list outside, and loop over it here.");
    }
    if (n.list.length === 1 && n.list[0].k === "for") {
      this.listed = n.list[0];
      return this.ev(n.list[0], S);
    }
    let of = NEVER,
      dyn = false;
    const e = n.list.map((x) => {
      // [1..9] has all the numbers from 1 to 9. A range that waits for a word, has a time or has no end is one number that moves.
      if (x.k === "spread" || (x.k === "range" && !x.open && !x.cue && !x.time)) {
        const v = this.ev(x.k === "spread" ? x.a : x, S);
        dyn ||= v.dyn;
        if (v.t.k === "range") {
          of = this.join(of, v.t.of, x, "The items in this list");
          return { all: this.val(list(v.t.of), this.span(v, x), v.dyn) };
        }
        if (v.t.k !== "list") this.fail(x, `Only a list can be spread out, and this is ${describe(v.t)}.`);
        of = this.join(of, v.t.of, x, "The items in this list");
        return { all: v };
      }
      let v = this.one(x, S);
      dyn ||= v.dyn;
      if (v.t.k === "text" && of.k === "pic") v = this.toPic(v, x, S);
      of = this.join(of, v.t, x, "The items in this list");
      return v;
    });
    return this.val(list(of), `[${e.map((v) => (v.all ? "..." + this.js(this.lift(v.all, list(of), S, n)) : this.js(of.k === "pic" ? this.toPic(v, n, S) : this.lift(v, of, S, n)))).join(", ")}]`, dyn);
  }
  span(v, n) {
    if (v.stops.length !== 2 || v.t.of.k !== "num") this.fail(n, v.stops.length === 1 ? "This range has no end, so it can’t be a list." : "A list like this needs a number at each end.");
    this.counts(v, n);
    if (v.t.of.ad) {
      const [lo, hi] = v.stops.map((x) => this.js(this.worth(x)));
      return `R.count(0, ${hi} - ${lo}, ${v.by ? this.js(this.worth(v.by)) : 1}, [${n.s}, ${n.e}]).map((k) => R.tape.addc(${this.js(this.lift(v.stops[0], v.t.of))}, k))`;
    }
    return `R.count(${this.js(v.stops[0])}, ${this.js(v.stops[1])}, ${v.by ? this.js(v.by) : 1}, [${n.s}, ${n.e}])`;
  }
  // 5..1 counts up from 5, so it is empty. If its ends are computed, that can be intended: 1..n - 1 is empty
  // when n is 1. If they are written out, it is a mistake.
  counts(v, n, gl) {
    const { node } = v,
      [a, b, by] = [...(node?.stops || []), node?.by].map(plainly),
      { of } = v.t;
    if (v.pace) this.fail(node.by, `A list or a loop counts in steps, and “${this.text(node.by)}” is a function.`, "A function that brings in the pictures of a loop takes two inputs: the picture, and a number that goes from 0 to 1.");
    // Steps of 1 only make sense for plain numbers. For angles they would be radians.
    if (!v.by && (unitOf(of).name || !this.sameDim(of.d, ""))) {
      const said = node ? this.src.slice(node.s, node.e) : "a..b",
        one = "1" + unitOf(of).name.replace(/^([a-z]{3,})s$/, "$1");
      this.fail(n, `What should this range count by? ${unitOf(of).name === "%" ? "Its ends are percentages" : `It goes from ${describe(of)} to another one`}.`, `To count by ones, write ${said} by ${one}.`);
    }
    if (by === 0) this.fail(node.by, "A range can’t count in steps of 0.");
    if (a == null || b == null || (node.by && by == null)) return;
    const turns = (b - a) / (by ?? 1);
    if (gl && turns > AROUND) this.fail(n, `This loop would run ${digits(Math.floor(turns + 1.001))} times for every pixel.`, `The limit is ${digits(AROUND)}.`);
    if (turns > -1.001) return;
    const say = (x) => this.src.slice(x.s, x.e),
      back = node.by && (node.by.k === "neg" ? say(node.by.a) : `-${say(node.by)}`);
    this.fail(n, `${say(node.stops[0])}..${say(node.stops[1])} counts ${by < 0 ? `down by ${back}` : `up${by ? ` by ${say(node.by)}` : ""}`}, so there’s nothing in it.`, `To count ${by < 0 ? "up" : "down"}, write by ${back || "-1"}.`);
  }
  x_index(n, S) {
    const a = this.one(n.a, S),
      b = this.worth(this.number(n.b, S, ""), S);
    if (a.t.k === "never" && this.guesses) return this.guess();
    const xs = this.asList(a);
    if (xs.t.k !== "list") this.fail(n.a, `Only a list has numbered items, and this is ${describe(a.t)}.`);
    if (S.gl) return this.nthOnGpu(xs, b, n, S);
    const code = `R.nth(${this.js(xs)}, ${this.js(b)}, [${n.s}, ${n.e}])`;
    // An empty list has no items, so this stops the program when it gets here.
    if (xs.t.of.k === "never") return S.out.lines.push(code + ";"), this.guess(code);
    return this.val(xs.t.of, code, xs.dyn || b.dyn);
  }

  // ------------------------------------------------------------------ ranges
  // 45 on its own would be 45 radians, which is more than seven turns, so it is an error.
  degrees(v, at) {
    if (Number.isInteger(v.lit) && Math.abs(v.lit) >= 10 && v.t.k === "num" && !v.t.u) this.fail(at, `${v.lit} without a unit is ${v.lit} radians, which is ${+Math.abs(v.lit / (2 * Math.PI)).toFixed(1)} turns.`, `For degrees, write ${v.lit}°.`);
  }
  x_range(n, S) {
    return this.rangeOf(n, n.stops.map((x) => this.one(x, S)), S);
  }
  rangeOf(n, stops, S) {
    if (stops.some((v) => v.t.u === "°:1")) stops.forEach((v, i) => this.degrees(v, n.stops[i]));
    let of = stops.map((v) => v.t).reduce((a, b) => (a.k === "text" && b.k === "pic") || (a.k === "pic" && b.k === "text") ? pic() : this.join(a, b, n, "The two ends of a range"));
    if (["text", "list", "pic"].includes(of.k) && !(of.k === "list" && of.of.k !== "pic")) {
      stops.forEach((v, i) => (stops[i] = this.toPic(v, n.stops[i], S)));
      of = stops.map((v) => v.t).reduce((a, b) => this.join(a, b, n));
    }
    // In 1..9 #red the color comes after the last number but belongs to the whole range.
    if (["num", "vec"].includes(of.k)) of = { ...of, tint: stops.at(-1).t.tint || of.tint || "" };
    // Zero fits any unit, but the numbers after it don't: 0.. counts plain numbers.
    if (of.d === "*" && of.k !== "pic") of = { ...of, d: "" };
    if (n.open && of.k !== "num") this.fail(n, `Only a range of numbers can be left open at the end, and this is ${describe(of)}.`);
    if (!["num", "vec", "color", "pic"].includes(of.k) && !(["list", "rec"].includes(of.k) && this.countable(of))) this.fail(n, `Can’t make a range from ${describe(stops[0].t)} to ${describe(stops[1].t)}.`);
    // After by there is a step or a function: 0..1 by spring
    const how = n.by && this.one(n.by, S),
      pace = how?.t.k === "fn" && how;
    if (pace && n.open) this.fail(n.by, "A range without an end goes on evenly.", `To go from one number to another with ${this.text(n.by)}, give it both: 0..1 by ${this.text(n.by)}`);
    if (how && !pace && of.k !== "num") this.fail(n.by, `Only a range of numbers can have steps, and this one goes from ${describe(of)} to another.`);
    if (how && of.d !== TIME && how.t.k === "num" && how.t.d === TIME) this.fail(n.by, "The steps of this range are plain numbers, and this is a time.", `For the time from one picture to the next, write every ${this.text(n.by)}.`);
    const by = how && !pace && this.number(n.by, S, of.d);
    if (by && of.u === "°:1") this.degrees(by, n.by);
    const time = n.time && this.number(n.time, S, TIME),
      wait = n.wait && this.number(n.wait, S, TIME);
    return { t: { k: "range", of }, stops, by, pace, time, wait, node: n, dyn: stops.some((v) => v.dyn), gl: S.gl };
  }
  // The code of the function in 0..1 by spring, which says for each number from 0 to 1 how far the range is
  paceOf(f, n) {
    const g = this.fnFor(f, [NUM], n);
    if (g.ret.k !== "num" || !this.sameDim(g.ret.d, "")) this.fail(n, `After “by” there is a step, or a function that gives a number for each number from 0 to 1. This one gives ${describe(g.ret)}.`, "Like this: 0..3 by spring in 0.5s");
    return g.name;
  }
  // far: the code of a number from 0 to 1, if this range has no clock of its own and goes along with that
  dial(v, n, S, far = null) {
    const r = v.node || n;
    if (S.gl) {
      const cpu = this.scope(S.unit.site, S.unit.site, { gl: false, out: S.unit.site.out });
      return this.uniform(this.one(r, cpu), S, r, n);
    }
    if (!far) this.fixed(v, n, "a dial");
    const [a, b, by, lasts] = [r.stops[0], r.stops[1], r.by, r.time].map(plainly);
    if (by === 0) this.fail(r.by, "A dial can’t move in steps of 0.");
    if (by < 0 && (r.open || (r.stops.length === 2 && a != null && b != null && a < b))) this.fail(r.by, "This dial goes up, so its steps can’t be negative.");
    if (lasts <= 0 && lasts != null) this.fail(r.time, `A dial can’t move in ${this.text(r.time)}.`, n.k === "move" && lasts === 0 ? "To change it at once, write by cut instead." : "Give it a longer time, like in 3s, or leave the time out.");
    if (!far) this.hearDial(r);
    if (r.cue) this.cues.set(r.id, r.cue);
    const { cue } = r;
    if (cue?.legs?.some((x) => x.wait)) this.fail(cue.legs.find((x) => x.wait).wait, "Each part of this range waits for a word of its own, and the time after it has to be a number, like 0.2s.");
    const after = cue?.wait && `${cue.sign > 0 ? "-" : ""}${this.js(this.bind(this.number(cue.wait, S, TIME), S))}`;
    const of = v.t.of;
    const stops = v.stops.map((x) => this.bind(x, S));
    const steps = stops.length - 1;
    if (!far && !this.dials.has(r.id)) {
      const { f, name } = of.k === "num" ? unitOf(of) : { f: 1, name: "" };
      this.dials.set(r.id, {
        id: r.id, span: [r.s, r.e], ends: r.stops.map((x) => [x.s, x.e]), op: r.op, of: of.k, d: of.d, f, unit: name, steps, name: this.naming,
        by: !!(v.by || v.pace), onward: r.k === "move", tint: of.tint || "",
      });
    }
    const time = !v.time ? "0" : lasts == null ? `R.lasting(${this.js(v.time)}, [${r.time.s}, ${r.time.e}])` : this.js(v.time),
      later = (code) => (after ? `R.at(${after}, () => ${code})` : v.wait ? `R.later(${this.js(v.wait)}, () => ${code})` : code);
    if (stops.length === 1) return this.val({ ...of }, later(`R.onward(${r.id}, ${this.js(stops[0])}, ${unitOf(of).f}, ${time}${v.by ? ", " + this.js(v.by) : ""})`), true);
    const pace = v.pace && this.paceOf(v.pace, r.by);
    // As in a film, a range of numbers or points is slow at both ends, and one with steps or of times is even.
    if (far && !v.by && !pace && of.d !== TIME) far = `R.eased(${far})`;
    if (of.k === "num") {
      const ends = stops.map((x) => this.js(x)).join(", "),
        step = pace || (v.by ? this.js(v.by) : 0);
      return this.val({ ...of }, far ? `R.gone(${far}, ${step}, ${ends})` : later(`R.dial(${r.id}, ${time}, ${step}, ${ends})`), true);
    }
    const id = this.tmp();
    let ends = `[${stops.map((x) => this.js(x)).join(", ")}]`;
    S.out.lines.push(`const ${id} = ${far ? `${far} * ${steps}` : later(`R.phase(${r.id}, ${time}, ${steps}${pace ? ", true" : ""})`)};`);
    let k = id;
    if (pace) S.out.lines.push(`const ${(k = this.tmp())} = R.leg(${id}, ${pace}, ${ends}, ${of.k === "pic"});`), ([k, ends] = [`${k}.k`, `${k}.ends`]);
    const how = { vec: "R.mixv", color: "R.mixcs", pic: "R.morph" }[of.k] || "R.mixt";
    return this.val(of.k === "color" ? COLOR : of, `${how}(${k}, ${ends}${how === "R.mixt" ? `, [${n.s}, ${n.e}]${r.k === "move" ? ", true" : ""}` : ""})`, true);
  }

  // ------------------------------------------------------------------ loops
  // each() writes the loops of a comprehension and calls body(S) in the innermost one.
  each(n, S, body) {
    const top = { lines: [] };
    let out = top;
    let inner = this.scope(S, S, { out });
    const ends = [];
    let dyn = false,
      key = null;
    for (const c of n.clauses) {
      const xs = this.ev(c.over, inner);
      // For an empty list, what the loop does with an item never happens.
      if (xs.t.k === "list" && xs.t.of.k === "never") return { lines: [], none: true };
      dyn ||= xs.dyn;
      const next = { lines: [] };
      let head, item, again, turn;
      if (xs.t.k === "range") {
        const of = xs.t.of;
        if (of.k !== "num" || xs.stops.length !== 2) this.fail(c.over, xs.stops.length === 1 ? "This range has no end, so the loop would never finish." : "A loop needs a number at each end of its range.");
        this.counts(xs, c.over, S.gl);
        const first = this.bind(xs.stops[0], inner);
        const lo = this.js(this.bind(this.worth(first, inner), inner)),
          hi = this.js(this.bind(this.worth(xs.stops[1], inner), inner)),
          by = xs.by ? this.js(this.bind(this.worth(xs.by, inner), inner)) : null;
        const i = (turn = this.tmp());
        const n = this.tmp(),
          x = this.tmp();
        if (S.gl) {
          out.lines.push(`int ${n} = turns((${hi} - ${lo})${by ? ` / ${by}` : ""});`, `if (${n} == ${AROUND}) { gone = true; ${n} = -1; }`);
          head = `for (int ${i} = 0; ${i} <= ${n}; ${i} += 1) {`;
          const gone = `float(${i})${by ? " * " + by : ""}`;
          next.lines.push(first.t.ad ? `vec4 ${x} = s_addc(${this.js(first)}, ${gone});` : `float ${x} = ${lo} + ${gone};`);
          item = this.val(first.t.ad ? of : { ...of, ad: undefined }, x, true, { gl: true });
        } else {
          out.lines.push(`const ${n} = R.steps(${lo}, ${hi}, ${by || 1}, [${c.over.s}, ${c.over.e}]);`);
          head = `for (let ${i} = 0; ${i} <= ${n}; ${i}++) {`;
          const gone = `${i}${by ? " * " + by : ""}`;
          next.lines.push(`const ${x} = ${first.t.ad ? `R.tape.addc(${this.js(first)}, ${gone})` : `${lo} + ${gone}`};`);
          item = this.val(first.t.ad ? of : { ...of, ad: undefined }, x, xs.dyn);
          // Two loops from 4 and from 1 have the same things at the same numbers. If the start moves, an item is known by its place.
          key = first.dyn || first.t.ad ? i : by ? `R.keyOf(${x}, ${i})` : x;
        }
      } else if (S.gl) {
        [head, item, turn] = this.eachUniform(xs, c, S, next.lines);
      } else {
        const l = this.asList(this.settle(xs, c.over, inner));
        if (l.t.k !== "list") this.fail(c.over, `Can’t loop over ${describe(l.t)}.`, "Loop over a list, or a range of numbers.");
        const x = this.tmp(),
          a = this.tmp(),
          i = (turn = this.tmp());
        out.lines.push(`const ${a} = ${this.js(l)};`);
        head = `for (let ${i} = 0; ${i} < ${a}.length; ${i}++) {`;
        next.lines.push(`const ${x} = ${a}[${i}];`);
        item = this.val(l.t.of, x, l.dyn);
        // In for i, gap in gaps, the first number is still the same thing when it changes, like a digit in the letters of a text.
        key = c.nth && (l.t.of.k === "num" || l.t.of.one) ? i : `R.keyOf(${x}, ${i})`;
        // In a replay, the list already comes from the right moment.
        if (l.dyn && !inner.replay) again = { over: c.over, pattern: c.pattern, scope: inner, i, x };
      }
      out.lines.push(head);
      ends.push(out);
      const loop = this.scope(inner, S, { out: next });
      if (!S.gl) next.lines.push(null); // reserves a line for the key of the loop
      const named = (p) => p.k === "pname" || !!p.list?.every(named);
      if (!named(c.pattern)) this.fail(c.pattern, "A loop gives names to the parts of each item, so numbers and text can’t be used here.", "To skip some of the items, end the loop with if, like: for [k, x] in pairs if k == 1");
      if (c.nth) this.take(c.nth, S.gl ? this.val(NUM, `(float(${turn}) + 1.)`, true, { gl: true }) : this.val(NUM, `(${turn} + 1)`, xs.dyn), loop);
      const fits = this.take(c.pattern, item, loop);
      if (fits && !S.gl) next.lines.push(`if (!(${fits})) R.unfit(${item.e}, ${c.pattern.list.length}, ${!!c.pattern.rest}, [${c.pattern.s}, ${c.pattern.e}]);`);
      if (again) for (const b of loop.vars.values()) b.again = again;
      if (!S.gl) loop.turn = turn;
      if (!S.gl) next.keyAt = [next.lines.indexOf(null), key];
      out = next;
      inner = loop;
    }
    if (n.test) {
      const test = this.truth(n.test, inner);
      dyn ||= test.dyn;
      out.lines.push(S.gl ? `if (!(${this.js(test)})) continue;` : `if (!${this.js(test)}) continue;`);
    }
    this.turning = (this.turning ?? 0) + 1;
    const { growing } = this;
    this.growing = dyn; // whether its list can change
    const result = body(inner);
    this.growing = growing;
    this.turning--;
    let keyed = false;
    if (!S.gl) keyed = result?.keyed;
    // Close the loops, the innermost first. An item is known by what it is in each of them: in for x in xs for y in ys, by its
    // x and its y.
    const names = ends.map(() => this.tmp());
    let code = out.lines;
    for (let d = ends.length - 1; d >= 0; d--) {
      if (out.keyAt) {
        const [at, k] = out.keyAt;
        if (keyed) code[at] = `${d < ends.length - 1 ? `const ${names[d]} = ` : ""}R.k = ${d ? names[d - 1] : this.k0} + "/" + ${k};`;
        else code.splice(at, 1);
      }
      const parent = ends[d];
      parent.lines.push(...code, "}");
      out = parent;
      code = parent.lines;
    }
    return { lines: top.lines, dyn: dyn || result?.dyn };
  }
  x_for(n, S) {
    if (S.gl) this.fail(n, "Code that runs for every pixel can’t make a list.", "Add things up with sum(…), or take the largest with max(…).");
    const r = this.tmp();
    const was = this.k0;
    const k0 = (this.k0 = this.tmp());
    // A loop over texts or over lists of pictures is a picture, but in brackets it is a list of them.
    const texts = this.listed === n;
    let of = NEVER;
    let { lines, dyn } = this.each(n, S, (inner) => {
      // In row { for x in xs { a; b } }, each line of the inner block is an item too. { a; b } for x in xs repeats one item.
      if (texts && n.wide && several(n.body)) {
        const all = this.itemsOf(n.body, inner);
        of = all.t.of;
        inner.out.lines.push(`${r}.push(...${this.js(all)});`);
        return { keyed: true, dyn: all.dyn };
      }
      let v = this.one(n.body, inner);
      if (n.wide || (!texts && (v.t.k === "text" || (v.t.k === "list" && v.t.of.k === "pic")))) v = v.t.k === "rec" || v.t.k === "num" ? v : this.toPic(v, n.body, inner);
      this.noFns(v, n.body);
      of = v.t;
      const shown = has(of, "pic");
      if (of.k === "rec") {
        const id = this.tmp();
        inner.out.lines.push(`const ${id} = ${this.js(v)}; ${id}._k ??= R.k;`, `${r}.push(${id});`);
        return { keyed: true, dyn: v.dyn };
      }
      inner.out.lines.push(`${r}.push(${this.js(v)});`);
      return { keyed: shown, dyn: v.dyn };
    });
    this.k0 = was;
    if (!S.trace) lines = this.ahead(lines, S);
    // Most of what a picture shows stays the same from one frame to the next, so the pictures of a loop are only made again if
    // something has changed that the loop uses.
    const code = [`const ${r} = [], ${k0} = R.k;`, ...lines, `R.k = ${k0};`],
      uses = has(of, "pic") && !S.trace && !(S.root && !dyn) ? this.usesOf(code) : null;
    if (uses) {
      const was = this.tmp();
      S.out.lines.push(`const ${was} = ${this.memory()}([${uses.join(", ")}]);`, `let ${r} = ${was}.made;`, `if (!${r}) {`, `${r} = [];`, `const ${k0} = R.k;`, ...lines, `R.k = ${k0};`, `${r} = ${was}.keep(${r});`, "}");
      return this.val(list(of), r, dyn, { kept: true });
    }
    S.out.lines.push(...code);
    return this.val(list(of), r, dyn);
  }
  // If a loop measures a picture that is the same for all of its items, like said in letter.at(said.width, 0), it only does so
  // once, and the loop itself has to run again only if the result has changed. These lines go in front of the loop.
  ahead(lines, S) {
    const code = lines.join("\n");
    if (!code.includes("R.measure(")) return lines;
    const own = ownNames(code.replace(TEXTS, '""')),
      known = new Map();
    return [code.replace(/"(?:[^"\\]|\\.)*"|\bR\.measure\((?:R\.via\(_\w+(?:, (?:"(?:[^"\\]|\\.)*"|[\w$+ ])+)*\)|_\w+), "\w+"\)/g, (all) => {
      if (all[0] === '"' || namesIn(all.replace(TEXTS, '""')).some((x) => own.has(x))) return all;
      if (!known.has(all)) {
        known.set(all, this.tmp());
        S.out.lines.push(`const ${known.get(all)} = ${all.replace("R.measure", "R.gauge")};`);
      }
      return `${known.get(all)}()`;
    })];
  }
  // Reduces a comprehension or a list without building it first, on the CPU and in shaders.
  fold(n, S, init, step) {
    if (n.k === "for") {
      let acc;
      const { lines, dyn, none } = this.each(n, S, (inner) => {
        const v = this.one(n.body, inner);
        acc = init(v, inner);
        step(acc, v, inner);
        return v;
      });
      if (none) acc = init(this.val(NEVER, "0"), S);
      S.out.lines.push(...acc.head, ...(S.gl || S.trace ? lines : this.ahead(lines, S)));
      return { ...acc.done(), dyn: dyn };
    }
    return null;
  }

  // ------------------------------------------------------------------ patterns
  take(p, v, S) {
    if (p.k === "pname") {
      this.claim(S, p.name, { val: v }, p);
      if (p.id != null) {
        this.names.set(p.id, { t: v.t, tint: v.t.tint || "", name: p.name });
        if (!this.given.has(p.id)) this.given.set(p.id, new Map());
        this.given.get(p.id).set(key(v.t), v.t);
      }
      return null;
    }
    if (p.k === "pnum") {
      const x = this.one(p.a, S.first || S);
      if (v.t.k !== "num") this.fail(p, `This case expects a number, but it was given ${describe(v.t)}.`);
      const [a, b] = [v, x].map((y) => this.js(this.worth(y, S)));
      return S.gl ? `(abs(${a} - ${b}) < 1e-5)` : `R.same(${a}, ${b})`;
    }
    if (p.k === "pstr") return `(${this.js(v)} === ${q(p.text)})`;
    if (p.k === "ptuple") {
      if (v.t.k !== "vec" || v.t.n !== p.list.length) this.fail(p, `This takes apart a point with ${p.list.length} coordinates, but it was given ${describe(v.t)}.`);
      const tests = p.list.map((x, i) => this.take(x, this.item(v, i, p), S)).filter(Boolean);
      return tests.length ? tests.join(" && ") : null;
    }
    if (p.k === "plist") {
      if (v.t.k !== "list") this.fail(p, `This case expects a list, but it was given ${describe(v.t)}.`);
      const e = this.js(v),
        n = p.list.length,
        after = p.rest ? n - p.before : 0; // the items after the rest
      const t = v.t.of.k === "never" ? NUM : v.t.of;
      const tests = p.list.map((x, i) => this.take(x, this.val(t, i < n - after ? `${e}[${i}]` : `${e}[${e}.length - ${n - i}]`, v.dyn), S)).filter(Boolean);
      if (p.rest) this.take({ ...p, k: "pname", name: p.rest, id: null }, this.val(v.t, `${e}.slice(${p.before}${after ? `, ${e}.length - ${after}` : ""})`, v.dyn), S);
      return [`${e}.length ${p.rest ? ">=" : "==="} ${n}`, ...tests].join(" && ");
    }
  }

  // ------------------------------------------------------------------ calls
  x_call(n, S) {
    // orbit(2)(3s): the first call returns a flow or a function, and the second one uses it.
    const was = this.whole;
    this.whole = n.fn;
    let f = this.ev(n.fn, S);
    this.whole = was;
    if (n.fn.k === "name" && n.fn.name === "min" && f.t.k === "num") f = { t: { k: "fn", std: "min" } };
    if (f.t.k === "flow") {
      if (n.args.length !== 1) this.fail(n, "A flow takes one input, which is a time, like orbit(3s).");
      return this.stateOf(f, n, S, this.number(n.args[0].a, S));
    }
    if (f.t.k !== "fn" && f.t.k !== "pick") this.noInputs(f, n.fn, this.short(n.fn));
    return this.callOf(f, n.args, n, S);
  }
  noInputs(v, n, name) {
    this.fail(n, `${name} is ${describe(v.t)}, not a function, so it can’t take inputs.`, v.t.k === "num" ? "To multiply, write * between them." : null);
  }
  callOf(f, args, n, S, self) {
    if (f.t.k === "pick") return this.picked(f, n, S, (g, T) => this.callOf(g, args, n, T, self));
    return f.t.grad ? this.gradCall(f, n, S) : this.callWith(f, args, n, S, self);
  }
  // A list or a record can hold different functions, and an "if" can choose one. Which one it is, is known only while the
  // program runs, but functions are compiled before that. So the value is the number of the function, and this compiles what
  // happens with each of them. make(f, S) does something with one of them.
  picked(f, n, S, make) {
    if (S.gl) this.fail(n, "Code that runs for every pixel can’t choose between functions.", "Put the choice into one function, with if … then … else.");
    const which = this.js(this.bind(f, S, n)),
      sides = f.t.of.map((t) => {
        if (t.def && !this.sees(S, t.def.scope)) this.fail(n, "One of these functions uses values that are known only where it was made.", "Give it those values as inputs.");
        const inner = this.scope(S, S, { out: { lines: [] } });
        return { t, S: inner, v: make({ t, dyn: false }, inner) };
      }),
      t = sides.map((s) => s.v.t).reduce((a, b) => this.join(a, b, n, "The answers of these functions"));
    if (t.k === "pic") for (const s of sides) s.v = this.toPic(s.v, n, s.S);
    const r = this.slot(t.k === "never" ? NUM : t, S, n);
    sides.forEach((s, i) => {
      this.store(r, s.v, s.S, n);
      S.out.lines.push(`${i ? "else " : ""}${i < sides.length - 1 ? `if (${which} === ${numberOf(s.t)}) ` : ""}{`, ...s.S.out.lines, "}");
    });
    return { ...r, t, dyn: f.dyn || sides.some((s) => s.v.dyn) };
  }
  // n.far: the number from 0 to 1 that a film gives to a motion. The ranges of its inputs go along with that.
  callWith(f, args, n, S, self) {
    if (f.t.std) return this.callStd(f.t.std, args, n, S, self);
    const def = f.t.def;
    const params = def.clauses[0].params;
    const vals = Array(params.length);
    let at = 0;
    const list = self ? [{ val: self, from: n.a }, ...args] : args,
      // at(place, table) = … also takes the place of the library's at in circle(1).at(0, 1).
      instead = STD[def.name] && `${def.name} is a function of this program, so ${self ? `.${def.name}(…)` : `${def.name}(…)`} isn’t the one in the library. If you need both, give yours another name.`;
    const back = !S.gl && this.looksBack(def);
    for (const a of list) {
      let v = a.val || (a.a.k === "block" && !S.gl ? this.linesOf(a.a, S) : this.one(a.a, S));
      if (back && v.dyn && v.t.k !== "fn") v = { ...v, re: { node: a.a || a.from, scope: S } };
      let i = at++;
      if (a.name) {
        i = params.findIndex((p) => p.name === a.name);
        if (i < 0) this.fail(a.a, `${def.name} doesn’t have an input called “${a.name}”.`);
      }
      if (i >= params.length) this.fail(n, `${def.name} takes ${count(params.length, "input")}, and this gives it ${list.length}.`, instead);
      vals[i] = v;
    }
    // f(x, gap = 20) = …: an input that is left out has the value that the function gives it, and can depend on those before.
    if (params.some((p, i) => p.init && !vals[i])) {
      const inner = this.scope(def.scope, S, { out: S.out });
      params.forEach((p, i) => {
        if (!vals[i] && p.init) vals[i] = n.far && ranged(p) ? this.dial(this.ev(p.init, inner), p.init, inner, this.farIn(p, def, n, S)) : this.one(p.init, inner);
        if (vals[i] && p.name) inner.vars.set(p.name, { val: vals[i] });
      });
    }
    const missing = params.findIndex((_, i) => !vals[i]);
    if (missing >= 0) this.fail(n, `${def.name} takes ${count(params.length, "input")}, and this gives it ${list.length}.`, instead || (params[missing].name ? `It still needs “${params[missing].name}”.` : null));
    return this.apply(f, vals, n, S);
  }
  // The result of a function that calls itself has no type until one of its cases gives it one. A branch that needs the type
  // before that is left out, and checked in the next round.
  // stop: code that stops the program, if there will never be a type
  guess(stop) {
    this.guesses++;
    this.stop ||= stop;
    return this.val(NEVER, "0", false);
  }
  hoped(f, S) {
    const { guesses, naming, k0, whole, stop } = this,
      lines = S.out.lines.length;
    this.stop = null;
    try {
      return f();
    } catch (e) {
      if (!(e instanceof Fault) || e.sure || this.guesses === guesses) throw e;
      Object.assign(this, { naming, k0, whole });
      S.out.lines.length = lines;
      if (this.stop) S.out.lines.push(this.stop + ";");
      return this.guess();
    } finally {
      this.stop = stop;
    }
  }
  // A function that draws a trail needs earlier values of its inputs and not only the current ones, so it is
  // written inline.
  looksBack(def, seen = new Set()) {
    if (def.back != null) return def.back;
    if (seen.has(def)) return false;
    seen.add(def);
    let back = false,
      again = false;
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      const name = n.k === "call" && n.fn.k === "name" ? n.fn.name : n.k === "dot" && n.args ? n.name : null;
      if (name === def.name) again = true;
      if (name === "trail") back = true;
      else if (name) {
        for (let s = def.scope; s; s = s.up) {
          const b = s.vars.get(name);
          if (!b) continue;
          const d = b.val?.t.def || b.fn;
          if (d && d !== def && this.looksBack(d, seen)) back = true;
          break;
        }
      }
      for (const k in n) if (k !== "id" && typeof n[k] === "object") walk(n[k]);
    };
    def.clauses.forEach((c) => walk(c.body));
    return (def.back = back && !again);
  }
  apply(f, vals, n, S) {
    if (f.t.std) return this.callStd(f.t.std, vals.map((val) => ({ val })), n, S);
    const def = f.t.def,
      which = S.gl ? -1 : vals.findIndex((v) => v.t.k === "pick");
    if (which >= 0) return this.picked(vals[which], n, S, (g, T) => this.apply(f, vals.map((v, i) => (i === which ? g : v)), n, T));
    if ((S.gl || this.reads) && this.isField(def) && vals.some((v) => v.t.ad)) return this.followField(def, vals, n, S);
    if ((S.gl || this.reads) && this.isField(def)) return S.gl ? this.sampleField(def, vals, n, S) : this.readField(def, vals, n, S);
    if (S.gl && this.again(def)) return this.aroundAgain(def, vals, n, S);
    if (S.gl || S.replay || this.looksBack(def)) {
      if (this.inside.push(def) > 40) {
        const round = [...new Set(this.inside.slice(this.inside.lastIndexOf(def, -2)))].map((d) => d.name);
        this.inside = [];
        if (!S.gl) this.fail(n, `${def.name} calls itself without end.`);
        if (round.length > 1) this.fail(n, `${round.slice(0, -1).join(", ")} and ${round.at(-1)} call each other, and code that runs for every pixel can’t do that.`, `One function can call itself there, so make them one.`);
        this.fail(n, `${def.name} calls itself, and code that runs for every pixel can’t do that here.`);
      }
      const v = this.cases(def, vals.map((v) => this.bind(v, S, n)), S, n);
      this.inside.pop();
      return v;
    }
    if (this.guesses && vals.some((v) => v.t.k === "never")) return this.guess();
    if (S.trace) vals = vals.map((v) => this.bind(v, S, n));
    const inst = def.hands || vals.some((v) => v.t.k !== "fn" && this.hides(v.t, def)) ? null : this.apart(def, vals, n, S);
    if (inst?.busy && inst.ret.k === "never") this.guesses++;
    // A function that returns a function is written inline, so that its inputs still exist when the second
    // function runs. So is one that is given a function in a record, if it couldn't call that from where it is.
    if (!inst) {
      if (this.inside.push(def) > 40) this.fail(n, `${def.name} returns a function that calls itself without end.`);
      vals = vals.map((v) => (v.t.k === "fn" ? v : this.bind(v, S, n)));
      const { lines } = S.out,
        from = lines.length,
        place = this.filming && this.placeOf(n, S, def.uid, this.named(n, S)),
        v = this.cases(def, vals, S, n);
      this.inside.pop();
      if (v.t.def) return { ...v, handed: true, dyn: v.dyn || vals.some((x) => x.dyn), t: { ...v.t, def: { ...v.t.def, name: this.text(n) } } };
      if (v.f && has(v.t, "fn")) return { ...v, handed: true };
      if (!place || !this.isDrawn(v.t)) return v;
      // What it draws has the path of this call, as if it were a function there as well.
      const site = this.tmp();
      lines.splice(from, 0, `const ${site} = R.into(${place});`);
      const drawn = this.bind(v, S, n);
      lines.push(`R.site = ${site};`);
      return drawn;
    }
    // A function is compiled for each kind of input that it is given, and all of these are handed over.
    const e = vals.flatMap((v, i) => {
      if (v.t.k !== "fn") return [this.js(v, n)];
      const used = inst.used[i] ?? [];
      if (v.param) {
        if (inst.signed[i]) v.param.signed = true;
        return used.length ? used.map((x) => this.handed(v, x)) : [v.e];
      }
      const names = used.length ? used.map((x) => x.name) : ["null"];
      if (inst.signed[i]) names[0] = `R.signed(${names[0]}, [${[...new Set(used.flatMap((x) => this.signature(x.uses)))].join(", ")}])`;
      return names;
    });
    const name = f.param ? this.handed(f, inst) : inst.name;
    let code = `${name}(${e.join(", ")})`;
    if (S.trace) {
      this.functions.set(def.uid, def);
      const told = vals.map((v, i) => (SEEN.has(v.t.k) || v.t.k === "rec" ? `[${e[i]}, ${this.typeNo(v.t)}]` : "null"));
      code = `R.enter(${n.id}, ${def.uid}, [${told.join(", ")}], ${this.typeNo(inst.ret)}, () => ${code})`;
    }
    if (this.filming && this.isDrawn(inst.ret)) {
      const place = this.placeOf(n, S, def.uid, this.named(n, S)),
        needs = S.trace ? null : f.param ? this.usesOf([`${name}()`]) : inst.needs;
      // The same goes for a function that draws something: with the same inputs, it gives back the same picture.
      if (needs) code = `R.drawAgain(${this.memory()}, [${needs.join(", ")}], ${name}, [${e.join(", ")}], ${place})`;
      else code = S.trace ? `R.back(R.into(${place}), ${code})` : `R.drawBy(${name}, [${e.join(", ")}], ${place})`;
    }
    return this.val(inst.ret, code, inst.dyn || vals.some((v) => v.dyn));
  }
  // Whether a value has a function in it that uses the values of a place that def can't see from where it is
  hides(t, def) {
    if (t.k === "fn") return !!t.def && !t.def.scope.root && !t.def.scope.wide && !this.reaches(def.scope, t.def.scope);
    return t.k === "rec" ? Object.values(t.f).some((x) => this.hides(x, def)) : t.k === "list" ? this.hides(t.of, def) : t.k === "pick" && t.of.some((x) => this.hides(x, def));
  }
  // The name of a function that came in as an input, in the version for one kind of input of its own
  handed(f, inst) {
    const all = f.param.insts;
    let i = all.findIndex((x) => x.name === inst.name);
    if (i < 0) i = all.push(inst) - 1;
    return i ? `${f.e}_${i}` : f.e;
  }
  isDrawn(t) {
    return has(t, "pic") || t.k === "rec";
  }
  // The name of what a call draws, as one more input: the first thing that the function is given, if that is a text or a
  // record with a name. So headline("One") and headline("Two") are two things. A text with numbers in it is known by how it is
  // written. In other functions a call has no name, because there the text may change while it stays the same thing.
  named(n, S) {
    if (!S.shot) return "";
    return this.nameOf(n, S);
  }
  nameOf(n, S) {
    const a = n.k === "dot" ? n.a : n.args?.[0]?.a,
      plain = (x) => x?.k === "name" || (x?.k === "dot" && !x.args && plain(x.a));
    if (a?.k === "text") return q(a.raw);
    const v = plain(a) ? this.ev(a, S) : null;
    if (v?.t.k === "rec" && v.t.f.name?.k === "text") return this.js(this.field(v, "name", a));
    return v?.t.k === "text" ? this.js(v) : "";
  }
  // Compiles a function on its own. If it was given a function, and a pixel uses a value that this function knows from the
  // place of the call, there is no way to get at that value from there. Then it is written inline, too.
  apart(def, vals, n, S) {
    const types = vals.map((v) => v.t);
    if (!types.some((t) => t.k === "fn")) return this.instantiate(def, types, n, S.trace);
    const was = [this.inside.length, this.trackers.length, this.dialLogs.length],
      { naming } = this;
    this.givers = (this.givers ?? 0) + 1;
    try {
      return this.instantiate(def, types, n, S.trace);
    } catch (e) {
      if (!(e instanceof Beyond)) throw e;
      [this.inside.length, this.trackers.length, this.dialLogs.length] = was;
      this.naming = naming;
      def.hands = true;
      return null;
    } finally {
      this.givers--;
    }
  }
  instantiate(def, types, n, trace) {
    types = types.map(anyColor);
    const k = types.map(key).join("|") + (trace ? (this.whole === n ? "!~" : "!") : "");
    let inst = def.inst.get(k);
    if (inst) {
      if (inst.busy) {
        inst.recursive = true;
        const between = this.making.slice(this.making.indexOf(inst) + 1);
        inst.rounds += between.length || this.turning ? 2 : 1;
        // Those that are compiled between its two calls use a type that may still change.
        for (const x of between) x.on.add(inst);
      }
      this.calledFrom(inst);
      for (const [a, b] of inst.uses) this.used(a, b);
      if (inst.dyn) this.used("something that moves", { t: NEVER, dyn: true });
      this.hearDials(inst.dials);
      return inst;
    }
    if ([...def.inst.values()].filter((x) => x.busy).length > 60) this.fail(n, `${def.name} calls itself with a new kind of input every time, so the type of its result can’t be worked out.`);
    inst = { name: this.tmp(), local: !(def.scope.root || def.scope.wide), ret: NEVER, busy: true, uses: new Map(), used: [], signed: [], dyn: false, moving: false, dials: new Set(), on: new Set(), riders: new Set(), drafts: [], rounds: 0 };
    def.inst.set(k, inst);
    this.made.set(inst.name, inst);
    this.making.push(inst);
    this.trackers.push(inst.uses);
    this.dialLogs.push(inst.dials);
    this.deep = (this.deep ?? 0) + 1;
    const { guesses, mine } = this;
    this.mine = null;
    let out, v, params;
    try {
      for (let round = 0; ; round++) {
        out = { lines: [] };
        inst.rounds = 0;
        const S = { up: def.scope, vars: new Map(), out, gl: false, trace };
        inst.uses.home = S;
        params = types.map((t) => {
          const e = this.tmp();
          if (t.k === "fn") {
            const param = { insts: [] };
            this.passed.set(e, param);
            return { t, e, dyn: false, param };
          }
          return this.val(t, e, false);
        });
        v = this.cases(def, params, S, n);
        const known = params.every((p, i) => !p.param || p.param.insts.length === (inst.used[i]?.length ?? 0));
        params.forEach((p, i) => p.param && ((inst.used[i] = p.param.insts), (inst.signed[i] = p.param.signed)));
        if (!inst.recursive || (known && key(v.t) === key(inst.ret)) || round > 4) break;
        inst.ret = inst.ret.k === "never" ? v.t : this.join(inst.ret, v.t, def.node);
        for (const drop of inst.drafts.splice(0)) drop();
      }
    } catch (e) {
      def.inst.delete(k);
      throw e;
    } finally {
      this.deep--;
      this.mine = mine;
      this.making.pop();
      this.trackers.pop();
      this.dialLogs.pop();
    }
    const first = [...inst.on].filter((x) => x.busy);
    for (const x of first) x.drafts.push(() => def.inst.get(k) === inst && def.inst.delete(k));
    // Two functions call each other, and the type of the first one isn't known yet.
    if (v.t.k === "never" && first.length) return def.inst.delete(k), { ...inst, busy: false, ret: NEVER };
    // A record with a function that uses the inputs of this one
    const closed = (t) => (t.k === "rec" ? Object.values(t.f).some(closed) : t.k === "fn" && !!t.def && this.reaches(t.def.scope, inst.uses.home));
    if (v.t.k === "fn" || closed(v.t)) {
      if (def.clauses.length > 1) this.fail(def.node, `The cases of ${def.name} return functions, and that isn’t possible.`, "Return one function that chooses inside: f(a) = x => if a > 0 then x else 0");
      def.inst.delete(k);
      def.hands = true;
      return null;
    }
    this.hearDials(inst.dials);
    if (v.t.k === "never" && !inst.recursive) this.fail(n, `${def.name} would give back an item of an empty list here.`, `Give it a case of its own: if |xs| == 0 then … else …`);
    if (v.t.k === "never") this.fail(def.node, `${def.name} never stops calling itself.`, `Give it a case that ends, like ${def.name}(0) = …`);
    inst.busy = false;
    // Now its type is known, so that an error in what follows isn't due to a guess.
    if (!first.length) this.guesses = guesses;
    inst.ret = v.t.k === "range" ? v.t.of : v.t;
    inst.dyn = v.dyn;
    if (inst.dyn) this.used("something that moves", { t: NEVER, dyn: true });
    const result = this.js(v, def.node);
    inst.moving ||= MOVING.test([...out.lines, result].join());
    if (inst.moving) for (const x of inst.riders) x.moving = true;
    this.calledFrom(inst, true);
    // Too many calls inside each other overflow the stack, but fib(60) would run for years.
    const limit = inst.recursive ? [`if (++R.calls > ${CALLS}) R.toomany(${q(def.name)}, [${def.node.s}, ${def.node.e}]);`] : [];
    const inputs = params.flatMap((p) => [p.e, ...(p.param?.insts.slice(1).map((_, i) => `${p.e}_${i + 1}`) ?? [])]),
      guests = STYLES.test([...out.lines, result].join()) ? params.filter((p) => p.t.k === "pic") : [],
      before = [...limit, ...guests.map((p) => `${p.e} = R.guest(${p.e});`)],
      code = [];
    inst.needs = first.length ? null : this.usesOf([...out.lines, result], inst, inputs);
    let last = [`return ${result};`];
    // With x(n) = 3x(n - 1)(1 - x(n - 1)), each call makes two more. So a function that calls itself more than once remembers its
    // results, if they depend on nothing but its inputs.
    if (inst.rounds > 1 && !trace && !inst.moving && !first.length && types.every((t) => ["num", "vec", "text", "bool"].includes(t.k) && !t.ad) && !["pic", "fn", "pick", "flow", "range"].some((k) => has(inst.ret, k))) {
      const [notes, at, now] = [this.tmp(), this.tmp(), this.tmp()];
      code.push(`const ${notes} = R.notebook();`);
      before.unshift(`const ${at} = ${inputs.length > 1 || types[0].k === "vec" ? `\`${inputs.map((e) => `\${${e}}`).join("|")}\`` : inputs[0]};`, `if (${notes}.has(${at})) return ${notes}.get(${at});`);
      last = [`const ${now} = ${result};`, `${notes}.add(${at}, ${now});`, `return ${now};`];
    }
    code.push(`function ${inst.name}(${inputs.join(", ")}) {`, ...before, ...out.lines, ...last, "}");
    if (def.scope.root || def.scope.wide) (inst.dyn ? this.frame : this.init).unshift(...code);
    else def.scope.out.lines.push(...code);
    return inst;
  }
  // A place in the code where the pictures are kept that were made there
  memory() {
    const id = this.tmp();
    this.init.unshift(`const ${id} = R.memory();`);
    this.made.set(id, { needs: [] });
    return id;
  }
  // The values from outside that this code and the functions in it use, or null if its result can change although they stay the
  // same, for example because it looks at the mouse. timed: whether it also changes with the time
  usesOf(lines, self, inputs = []) {
    const code = lines.join("\n").replace(TEXTS, '""'),
      own = ownNames(code, inputs),
      uses = new Set();
    let timed = false;
    for (const [, f] of code.matchAll(/\bR\.(\w+)/g)) {
      if (TIMED.has(f)) timed = true;
      else if (!STEADY.has(f)) return null;
    }
    if (/(?<!\bR)\.(at|list|whole)\(/.test(code)) return null; // a flow
    for (const x of namesIn(code)) {
      // An input that is a function stands for one of these. If that was defined inside of another function, it is a new one each
      // time that this one is called, and what it needs has no name here.
      const passed = this.passed.get(x.replace(/(?<=\w)_\d+$/, "")),
        f = this.made.get(x);
      for (const { needs, local } of passed?.insts ?? (f && f !== self ? [f] : [])) {
        if (!needs) return null;
        timed ||= !!needs.timed;
        for (const y of needs) if (!own.has(y) && !(passed && local)) uses.add(y);
      }
      if (!f && !own.has(x)) uses.add(x);
    }
    // It changes something outside of it, or counts there.
    if ([...code.matchAll(/(?<![\w$.])(_\w+)(?= = |\.n\+\+)|\bturn: \[(_\w+)/g)].some(([, x, y]) => !own.has(x ?? y))) return null;
    return Object.assign([...uses], { timed });
  }
  // The function that is being compiled calls this one. If this one looks at a clock, so does the other.
  calledFrom(inst, made) {
    const from = this.making.at(-1);
    if (!from || from === inst) return;
    from.moving ||= inst.moving;
    // Of a function that is still being compiled it isn't known yet.
    for (const x of made ? inst.on : [inst, ...inst.on]) if (x.busy && x !== from) from.on.add(x), x.riders.add(from);
  }
  // The body of a function that may be defined by several cases.
  cases(def, vals, S, n) {
    const one = (c) => {
      const out = def.hands ? S.out : { lines: [] };
      const inner = this.scope(def.scope, S, { out, ...(def.open && { shot: null, subject: null }) });
      // The numbers in f(-1) = … are computed before the first case, and aren't part of an explanation.
      inner.first = this.scope(def.scope, S, { trace: null });
      const tests = c.params.map((p, i) => this.take(p, vals[i], inner)).filter(Boolean);
      // A function can return a flow, which can then be asked for any moment.
      let v = this.hoped(() => this.ev(c.body, inner), inner);
      if (v.t.k !== "flow" || S.gl || (S.trace && this.whole !== n) || def.clauses.length > 1) v = this.settle(v, c.body, inner);
      return { tests, out, S: inner, v };
    };
    const was = this.naming;
    this.naming = def.name;
    const sides = [],
      before = this.selfCalls();
    let most = before;
    for (const [i, c] of def.clauses.entries()) {
      this.selfCalls(before);
      const s = one(c);
      most = this.selfCalls().map((x, i) => Math.max(x, most[i]));
      if (S.trace) s.out.lines.unshift(`R.chose(${i});`);
      sides.push(s);
      if (!s.tests.length) break;
    }
    this.selfCalls(most);
    this.naming = was;
    if (sides.length === 1 && !sides[0].tests.length) {
      if (sides[0].out !== S.out) S.out.lines.push(...sides[0].out.lines);
      return sides[0].v;
    }
    const t = sides.map((s) => s.v.t).reduce((a, b) => this.join(a, b, def.node, `The cases of ${def.name}`));
    if (t.k === "pic") for (const s of sides) s.v = s.v.t.k === "never" ? s.v : this.toPic(s.v, def.node, s.S);
    const r = this.slot(t.k === "never" ? NUM : t, S, n);
    sides.forEach((s, i) => {
      this.store(r, s.v, s.S, n);
      const last = !s.tests.length;
      S.out.lines.push(`${i ? "else " : ""}${last ? "" : `if (${s.tests.join(" && ")}) `}{`, ...s.out.lines, "}");
    });
    if (sides.at(-1).tests.length && !S.gl) S.out.lines.push(`else R.noCase(${q(def.name)}, [${vals.map((v) => (v.t.k === "fn" ? "0" : this.js(v))).join(", ")}], ${n.s}, ${n.e});`);
    return { ...r, t, dyn: sides.some((s) => s.v.dyn) || vals.some((v) => v.dyn) };
  }
  // Library functions describe their inputs with a signature, such as "circle(r: num)".
  callStd(name, args, n, S, self) {
    const f = STD[name];
    const elsewhere = () => (f.pixel ? null : this.same(n, S)) ?? this.fail(n, `${name} can’t be used here, because this code runs once for every pixel, on the GPU.`, f.pixel);
    if (S.gl && !f.gl) return elsewhere();
    const list = self ? [{ val: self, a: n.a }, ...args] : [...args];
    // moves.where(from: 2)
    if (name === "where" && list.some((a) => a.name)) list.splice(1, list.length, { a: this.tested(list.slice(1), n) });
    for (const [i, a] of list.entries()) {
      if (S.gl || (!a.val && !["name", "dot", "index", "if"].includes(a.a?.k))) continue;
      // max and others compute their inputs themselves.
      if (!a.val && a.a.k !== "name" && f.params[i]?.kind === "node") continue;
      const v = a.val ?? this.ev(a.a, S);
      if (v.t.k === "pick") return this.picked(v, n, S, (g, T) => this.callStd(name, list.map((x, j) => (i === j ? { ...x, val: g } : x)), n, T));
      list[i] = { ...a, seen: v }; // so that it isn't computed again
    }
    const out = {};
    let at = 0;
    for (const a of list) {
      let p;
      if (a.name) {
        p = [...f.params, ...(f.named ?? [])].find((x) => x.name === a.name);
        if (!p) this.fail(a.a || n, `${name} doesn’t have an input called “${a.name}”.`, `It looks like this: ${f.sig}`);
      } else {
        while (f.params[at] && f.params[at].name in out) at++;
        p = f.params[at];
        if (!p) this.fail(n, `${name} was given too many inputs.`, `It looks like this: ${f.sig}`);
        if (p.rest) {
          (out[p.name] ||= []).push(this.want(p.kind, a, n, S, name));
          continue;
        }
        at++;
      }
      out[p.name] = this.want(p.kind, a, n, S, name);
      if (TURNS[name]?.includes(p.name)) this.degrees(out[p.name], a.a || n);
    }
    for (const p of f.params)
      if (!(p.name in out) && !p.optional) this.fail(n, `${name} still needs ${describeKind(p.kind)}${p.name ? ` for “${p.name}”` : ""}.`, `It looks like this: ${f.sig}`);
    // Colors can be faded for each pixel, and pictures can't.
    if (S.gl && f.params[0]?.kind === "look" && out[f.params[0].name].t.k !== "color") return elsewhere();
    const v = this.viaSlope(f, out, n, S) || f.make(this, S, n, out);
    if (S.gl) v.gl = true;
    return v;
  }
  want(kind, a, n, S, name) {
    const at = a.a || n;
    if (kind === "node") return a.val ? { k: "ready", val: a.val, s: at.s, e: at.e } : a.a;
    // row { a; b } has the lines of the block as its list.
    if (kind === "list" && a.a?.k === "block") return this.itemsOf(a.a, S);
    if (STD[name]?.exact && a.a?.k === "text") S = this.scope(S, S, { exact: true });
    let v = a.val || a.seen || (kind === "time" && this.surely(a.a, S, TIME)) || this.ev(a.a, S);
    if (kind === "any") return v;
    if (kind === "range") {
      if (v.t.k !== "range") this.fail(at, `${name} needs a range here, like 0..10, but this is ${describe(v.t)}.`);
      return v;
    }
    if (kind === "list" && v.t.k === "range") return this.val(list(v.t.of), this.span(v, at), v.dyn);
    if (kind === "list") v = this.asList(v);
    v = this.settle(v, at, S);
    if (kind === "pic" || (kind === "look" && v.t.k !== "color")) return this.toPic(v, at, S);
    const k = v.t.k;
    const looks = (kind === "point" && k === "pic" && (name === "turn" ? `Pictures are turned with spin: ${this.text(at)}.spin(45°)` : this.forPoints(at))) || (STD[name] && `It looks like this: ${STD[name].sig}`);
    const no = () => this.partOf(v, at, `${name} needs ${describeKind(kind)} here`) || this.fail(at, `${name} needs ${describeKind(kind)} here, but this is ${describe(v.t)}.`, looks);
    if (kind === "plain") {
      if (k !== "num" || !this.sameDim(v.t.d, "")) no();
    } else if (kind === "time") {
      if (k !== "num" || !this.sameDim(v.t.d, TIME)) no();
    } else if (kind === "num" || kind === "color" || kind === "text" || kind === "list" || kind === "fn" || kind === "bool") {
      if (k !== kind) no();
    } else if (kind === "point") {
      if (k !== "vec") no();
    } else if (kind === "space") {
      if (k !== "vec" || v.t.n !== 3) no();
    } else if (kind === "one") {
      if (k !== "num" && k !== "vec" && k !== "color") no();
    }
    return v;
  }
  // spin, scale and at are for pictures. They make a picture of a dot out of a point.
  forPoints(n) {
    if (n?.k !== "dot" || !n.args || this.types.get(n.a.id)?.k !== "vec") return;
    const p = this.text(n.a);
    return { spin: `Points are turned with turn: ${p}.turn(45°)`, scale: `To scale a point, multiply it: 2 * ${p}`, at: `To move a point, add to it: ${p} + (2, 0)` }[n.name];
  }
  x_ready(n) {
    return n.val;
  }
  // Compiles a function value for a library function that calls it with known types.
  // far: whether the last input is the number of a motion that has ranges for it (see callWith)
  fnFor(f, types, n, far = false) {
    if (f.t.std) {
      const args = types.map((t) => this.val(t, this.tmp(), false));
      const out = { lines: [] };
      const v = this.callStd(f.t.std, args.map((val) => ({ val })), n, { up: null, vars: new Map(), out, gl: false });
      return { ret: v.t, dyn: v.dyn, name: `((${args.map((a) => a.e).join(", ")}) => { ${out.lines.join(" ")} return ${this.js(v)}; })` };
    }
    const { params } = f.t.def.clauses[0],
      want = params.length;
    // f(x, k = 2) can be used as a function of one input.
    if (far || (want > types.length && params.slice(types.length).every((p) => p.init))) {
      const args = types.map((t) => this.val(t, this.tmp(), false)),
        out = { lines: [] },
        its = far ? args.slice(0, -1) : args,
        v = this.callWith(f, its.map((val) => ({ val })), far ? { ...n, far: args.at(-1) } : n, { up: null, vars: new Map(), out, gl: false });
      return { ret: v.t, dyn: v.dyn, name: `((${args.map((a) => a.e).join(", ")}) => { ${out.lines.join(" ")} return ${this.js(v)}; })` };
    }
    if (want !== types.length) this.fail(f.t.def.node, `This function should take ${count(types.length, "input")}, but it takes ${want}.`);
    const inst = this.instantiate(f.t.def, types, n);
    if (f.param) return { ...inst, name: this.handed(f, inst) };
    if (inst.ret.k === "flow") {
      const args = types.map(() => this.tmp()),
        out = { lines: [] };
      const v = this.stateOf(this.val(inst.ret, `${inst.name}(${args.join(", ")})`, true), n, { up: null, vars: new Map(), out, gl: false });
      return { ...inst, ret: v.t, dyn: true, name: `((${args.join(", ")}) => { ${out.lines.join(" ")} return ${this.js(v)}; })` };
    }
    return inst;
  }

  // ------------------------------------------------------------------ files and tables
  // A file that is named in the program, and the text in it
  textOf(n, eg) {
    if (n.k !== "text" || n.parts.length !== 1 || typeof n.parts[0] !== "string") this.sure(n, "The name of a file has to be written here in quotes, because the file is read before the program runs.", `Like this: ${eg}`);
    const name = n.parts[0].trim(),
      text = this.files?.(name);
    this.texts.add(name);
    if (text === undefined && this.files) throw Object.assign(new Fault(`“${name}” is still being loaded.`, [n.s, n.e]), { sure: true, waits: name });
    return text == null ? this.sure(n, `There is no file “${name}”.`, "Files are looked for next to the program.") : { name, text };
  }
  // A list with the rows of a table. A text with several lines is the table itself, and one with a single line is the name of its file.
  tableIn(n, S) {
    const here = n.k === "text" && n.raw.includes("\n"),
      { name, text } = here ? { text: n.raw } : this.textOf(n, 'table("planets.csv")');
    if (here && n.parts.some((p) => typeof p !== "string")) this.sure(n.parts.find((p) => typeof p !== "string"), "A table can’t have values in braces.", "Its cells are numbers and texts.");
    const { columns, rows } = tableOf(text, (message, hint, at) => this.sure(here && at ? { s: n.s + 1 + at.s, e: n.s + 1 + at.e } : n, message, hint), name);
    const colors = {};
    let dyn = false;
    columns.forEach((c, i) => {
      if (c.k === "color")
        for (const r of rows) {
          const v = this.x_color({ k: "color", name: r[i], s: n.s, e: n.e }, S);
          dyn ||= v.dyn;
          colors[r[i]] = this.js(v);
        }
    });
    const types = columns.map(({ k, unit, odd }) => (k === "num" ? num(UNITS[unit]?.d ?? "", unit && unit + ":1") : k === "bool" ? BOOL : k === "color" ? { k: "color" } : odd ? { ...TEXT, odd } : TEXT)),
      [first] = types,
      row = columns[0].name != null ? rec(Object.fromEntries(columns.map((c, i) => [c.name, types[i]]))) : columns.length === 1 ? first : list(types.every((t) => t.u === first.u) ? first : NUM);
    return this.val(list(row), `R.rows(${q(here ? n.raw : name)}${Object.keys(colors).length ? `, { ${Object.entries(colors).map(([k, c]) => `${q(k)}: ${c}`).join(", ")} }` : ""})`, dyn);
  }

  // ------------------------------------------------------------------ dots
  field(v, name, n) {
    // What all records of a list have under a name, such as a column of a table, or a coordinate of all points
    const of = v.t.k === "list" && v.t.of,
      at = of?.k === "vec" ? XYZ.indexOf(name) : -1;
    if (of?.k === "rec" && Object.hasOwn(of.f, name)) return this.val(list(of.f[name]), `R.column(${this.js(v)}, ${q(name)})`, v.dyn, { gl: v.gl });
    if (at >= 0 && at < of.n) return this.val(list(axis(of, at)), `R.column(${this.js(v)}, ${at})`, v.dyn, { gl: v.gl });
    if (v.t.k === "rec" && v.t.f[name]) {
      if (v.f) return v.f[name];
      return this.val(v.t.f[name], /^\w+$/.test(name) ? `${v.e}.${name}` : `${v.e}[${q(name)}]`, v.dyn, { gl: v.gl });
    }
    if (v.t.k === "color" && "rgb".includes(name) && name.length === 1) return this.val(NUM, v.gl ? `${this.js(v)}.${name}` : `R.onPaper(${this.js(v)})[${"rgb".indexOf(name)}]`, v.dyn, { gl: v.gl });
    if (v.t.k === "vec") {
      const i = XYZ.indexOf(name);
      if (i >= 0 && i < v.t.n) return this.val(axis(v.t, i), this.coords(v)[i], v.dyn, { gl: v.gl });
    }
    return null;
  }
  x_dot(n, S) {
    let v = this.ev(n.a, S);
    if (v.t.k === "never" && this.guesses) return this.guess();
    if (v.t.k === "flow" && !["speed"].includes(n.name)) v = this.stateOf(v, n.a, S, null, n.name);
    if (v.t.k === "vec" || v.t.k === "color") v = S.gl ? v : this.bind(v, S);
    const f = this.field(v, n.name, n);
    if (f && !n.args) return f;
    if (f && (f.t.k === "fn" || f.t.k === "pick")) return this.callOf(f, n.args, n, S);
    const own = STD[n.name];
    const fits = own && !own.value && own.params[0] && (own.params[0].kind === "pic" ? (["pic", "list", "text", "range"].includes(v.t.k) || this.ready(v)) && !(v.t.k === "list" && v.t.of.k !== "pic") && !(v.t.k === "range" && !["pic", "text"].includes(v.t.of.k)) : false);
    if (fits && !this.defined(n.name, S)) return this.callStd(n.name, n.args || [], { ...n, a: n.a }, S, v);
    // letters = ["a", "b"] is no function, so "hello".letters is still that of the library.
    const g = n.name === "min" || (own && !own.value && !this.defined(n.name, S)) ? { t: { k: "fn", std: n.name } } : this.lookup(n.name, S, n);
    if (g && (g.t.k === "fn" || g.t.k === "pick")) return this.callOf(g, n.args || [], { ...n, a: n.a }, S, v);
    if (f) this.noInputs(f, { s: n.nameSpan[0], e: n.nameSpan[1] }, `“${n.name}”`);
    const { f: parts } = v.t.k === "rec" ? v.t : v.t.k === "list" && v.t.of.k === "rec" ? v.t.of : {};
    if (parts) {
      const near = closest(n.name, Object.keys(parts));
      this.fail({ s: n.nameSpan[0], e: n.nameSpan[1] }, `There’s no “${n.name}” here.`, near ? `Did you mean “${near}”?` : `It has ${Object.keys(parts).join(", ")}.`);
    }
    if (v.t.k === "vec" && XYZ.includes(n.name)) this.fail({ s: n.nameSpan[0], e: n.nameSpan[1] }, v.t.n === 2 ? `This is a point in the plane, (x, y), so it has no ${n.name}.` : `This has ${v.t.n} coordinates and no ${n.name}.`);
    return this.unknown({ ...n, s: n.nameSpan[0], e: n.nameSpan[1] }, S);
  }
  x_tint(n, S) {
    const v = this.ev(n.a, S);
    if (n.by) {
      const c = this.one(n.by, S);
      return this.ink(this.toPic(this.settle(v, n.a, S), n, S), c, S);
    }
    const c = this.x_color({ k: "color", name: n.color, s: n.colorSpan[0], e: n.colorSpan[1] }, S);
    const plain = (t) => t.k === "num" || t.k === "vec",
      own = this.ownColor(n.color, S)?.def?.a,
      tint = own?.k === "color" ? own.name : n.color;
    if (["range", "list"].includes(v.t.k) && plain(v.t.of)) return { ...v, t: { ...v.t, of: { ...v.t.of, tint } } };
    if (plain(v.t)) return { ...v, t: { ...v.t, tint } };
    return this.ink(this.toPic(this.settle(v, n.a, S), n, S), c, S, own && own.k !== "color" ? "" : tint);
  }
  // Whether this is a function of which all inputs have values of their own
  ready(v) {
    return v.t.k === "fn" && !v.t.grad && !!v.t.def?.clauses[0].params.length && v.t.def.clauses[0].params.every((p) => p.init);
  }
  ink(p, c, S, tint = "") {
    return this.val({ ...p.t, tint }, `R.ink(${this.js(p)}, ${this.js(c)})`, p.dyn || c.dyn);
  }

  // ------------------------------------------------------------------ pictures
  // Turns any value into a picture.
  toPic(v, n, S) {
    if (v.t.k === "range" || v.t.k === "flow") v = this.settle(v, n, S);
    // person(color = cream) = …: person alone is the picture with these values.
    if (this.ready(v)) return this.toPic(this.settle(this.callWith(v, [], n, S), n, S), n, S);
    const t = v.t;
    if (t.k === "pic") return v;
    // The list is empty while the type of a recursive picture is being worked out.
    if (t.k === "list" && (t.of.k === "pic" || t.of.k === "never")) {
      const all = this.val(pic(t.of.d, { tint: t.of.tint, u: t.of.u, ...(t.of.free != null && { free: t.of.free }) }), `R.${n.k === "list" && n.list.length > 1 ? "group" : v.dyn && !v.kept ? "many" : "still"}(${this.js(v)})`, v.dyn);
      return v.named ? this.byName(all, v.named, S) : all;
    }
    if (t.k === "text") return this.val(pic("*", { free: true }), `R.text(${n.id}, ${this.js(v)})`, v.dyn);
    if (t.k === "num" || t.k === "bool") return this.val(pic("*", { tint: t.tint || "", free: true }), `R.text(${n.id}, ${this.say(v, n)}, 2.4)`, v.dyn);
    if (t.k === "vec") return this.val(pic(t.d, { tint: t.tint, u: t.u }), `R.dot(${n.id}, ${this.js(v)})`, v.dyn);
    if (t.k === "color") return this.val(pic(), `R.ink(R.rect(${n.id}, 1, 1), ${this.js(v)})`, v.dyn);
    if (t.k === "list" && t.of.tint) return this.ink(this.toPic({ ...v, t: list({ ...t.of, tint: "" }) }, n, S), this.x_color({ k: "color", name: t.of.tint, s: n.s, e: n.e }, S), S, t.of.tint);
    if (t.k === "list" && (t.of.k === "num" || t.of.k === "text")) return this.val(pic("*", { free: true }), `R.cells(${n.id}, ${this.js(v)}.map((x) => ${this.say(this.val(t.of, "x"), n)}))`, v.dyn);
    if (t.k === "never") return this.val(pic(), "R.group([])", false);
    // A list of records is a table with the names of their parts above it.
    if (t.k === "list" && t.of.k === "rec" && Object.values(t.of.f).every((x) => ["num", "text", "bool", "color"].includes(x.k))) {
      const parts = Object.entries(t.of.f).map(([name, of]) => ({ name, of, e: this.val(of, `r[${q(name)}]`) }));
      return this.val(pic("*", { free: true }), `R.listing(${n.id}, [${parts.map(({ name, of }) => `[${q(name)}, ${q(of.k)}]`).join(", ")}], ${this.js(v)}.map((r) => [${parts.map(({ of, e }) => (of.k === "color" ? e.e : this.say(e, n))).join(", ")}]))`, v.dyn);
    }
    // A list of lists is a table, or the pictures of all of them.
    if (t.k === "list" && t.of.k === "list") {
      const { of } = t.of;
      if (of.k === "num" || of.k === "text") return this.val(pic("*", { free: true }), `R.table(${n.id}, ${this.js(v)}.map((r) => r.map((x) => ${this.say(this.val(of, "x"), n)})))`, v.dyn);
      if (of.k === "pic" || of.k === "list") {
        const row = this.toPic(this.val(t.of, "r", v.dyn), n, S);
        return this.val(row.t, `R.group(${this.js(v)}.map((r) => ${this.js(row)}))`, v.dyn);
      }
    }
    return this.fail(n, `Can’t draw ${describe(t)}.`, t.k === "voice" ? "voice says how a film is spoken. It stands on a line of its own there, or has the name of a speaker." : null);
  }
  // Pictures in a block are drawn on top of each other, the first at the back. Text, numbers and
  // explanations would be unreadable that way, so they are stacked. top: these are the lines of a page, and leaving are
  // those of them that go with the first word, so that the others don't need to leave room for them
  together(pics, nodes, top, leaving) {
    if (top && this.paged) {
      const free = pics.map((p, i) => (({ low: 2, some: 3 })[p.t.free] ?? +(!!p.t.free || nodes[i].k === "why")) + (leaving?.has(nodes[i]) ? 4 : 0)),
        // The lines of a block that waits for a word are laid out when it's their turn.
        wide = (n) => (["cue", "tint"].includes(n.k) ? wide(n.a) : n.k === "block" && n.shown.length > 1);
      if (free.some(Boolean)) return `R.page([${pics.map((p, i) => (wide(nodes[i]) ? `() => (${this.js(p)})` : this.js(p))).join(", ")}], [${free.join(", ")}]${this.passing(nodes)})`;
    }
    const bare = (x) => (x.k === "tint" ? bare(x.a) : x);
    const loose = nodes.map(bare).map((x) => {
      const t = this.types.get(x.id);
      return x.k === "why" || (t && (["text", "num", "bool"].includes(t.k) || (t.k === "list" && ["text", "num"].includes(t.of.k))));
    });
    const js = pics.map((p) => this.js(p));
    if (loose.filter(Boolean).length > 1) {
      const all = `R.stack([${js.filter((_, i) => loose[i]).join(", ")}])`;
      return `R.group([${js.flatMap((p, i) => (i === loose.lastIndexOf(true) ? [all] : loose[i] ? [] : [p])).join(", ")}])`;
    }
    return `R.group([${js.join(", ")}])`;
  }
  // stack { a; b }: a function of the program gets the block as one picture, and can also use it as the list of its lines.
  linesOf(n, S) {
    const shown = n.shown.filter((x) => !vows(x)),
      [x] = shown;
    if (shown.length < 2 && !(x?.k === "if" && (choice(x) || [x.yes, x.no].some((y) => y?.none)))) {
      const v = this.one(n, S);
      return ["pic", "text"].includes(v.t.k) && !v.t.lines ? { ...v, t: { ...v.t, lone: true } } : v;
    }
    const parts = [],
      xs = this.itemsOf(n, S, (v) => (parts.push((v = this.bind(v, S, n))), v)),
      pics = parts.map((v, i) => this.toPic(v, shown[i], S)),
      of = pics.map((p) => p.t).reduce((a, b, i) => this.layers(a, b, shown[i]));
    if (xs.t.of.k === "never") return this.val(of, this.together(pics, shown), xs.dyn);
    return this.val({ ...of, lines: xs.t.of }, `R.block(${this.together(pics, shown)}, ${this.js(xs)})`, xs.dyn);
  }
  asList(v) {
    if (v.t.lone) return this.val(list({ ...v.t, lone: false }), `[${this.js(v)}]`, v.dyn);
    return v.t.k === "pic" && v.t.lines ? this.val(list(v.t.lines), `R.linesOf(${this.js(v)})`, v.dyn) : v;
  }
  // The lines of a block without a name, as a list of pictures. A loop gives all of its pictures.
  itemsOf(n, S, keep = (v) => v) {
    const inner = this.scope(S, S);
    this.declare(n, inner);
    for (const k of n.keeps) this.keep(k, inner);
    const items = n.shown.map((x) => {
      if (vows(x)) return this.ev(x, inner), null;
      if (x.k === "for") this.listed = x; // a loop over texts is a list of them here
      const chosen = choice(x);
      let v = chosen ? this.chosen(x, inner) : this.settle(this.ev(x, inner), x, inner);
      const many = v.t.k === "list" && (chosen || x.k === "for" || v.t.of.k === "pic");
      if (many && !["pic", "never"].includes(v.t.of.k)) {
        const y = this.tmp(),
          p = this.toPic(this.val(v.t.of, y, v.dyn), x, inner);
        v = this.val(list(p.t), `${this.js(v)}.map((${y}) => ${this.js(p)})`, v.dyn);
      }
      return { many, v: keep(many ? v : this.toPic(v, x, inner)), x };
    }).filter(Boolean);
    this.unused(n, inner);
    if (!items.length) return this.val(list(NEVER), "[]", false);
    const of = items.map(({ v, many }) => (many ? v.t.of : v.t)).reduce((a, b, i) => (a.k === "never" ? b : b.k === "never" ? a : this.layers(a, b, items[i].x)));
    return this.val(list(of), `[${items.map(({ v, many }) => (many ? `...${this.js(v)}` : this.js(v))).join(", ")}]`, items.some(({ v }) => v.dyn));
  }
  // The lines of one of the two sides of an "if", as a list of pictures
  chosen(n, S) {
    const test = this.truth(n.test, S),
      r = this.tmp(),
      [a, b] = [n.yes, n.no].map((x) => {
        const out = { lines: [] },
          inner = this.scope(S, S, { out });
        const v = this.itemsOf(x.k === "block" ? x : { ...x, k: "block", defs: [], shown: [x], keeps: [], whens: [] }, inner);
        return { v, code: `{ ${out.lines.join("\n")}\n${r} = ${this.js(v)}; }` };
      });
    S.out.lines.push(`let ${r};`, `if (${this.js(test)}) ${a.code} else ${b.code}`);
    return this.val(list(this.join(a.v.t.of, b.v.t.of, n)), r, test.dyn || a.v.dyn || b.v.dyn);
  }
  x_block(n, S) {
    const inner = this.scope(S, S);
    this.declare(n, inner);
    return this.blockBody(n, inner, S);
  }
  blockBody(n, inner, S) {
    const shown = n.shown.filter((x) => !vows(x)).map((x) => ({ x, v: this.ev(x, inner) }));
    if (!S.gl) for (const k of n.keeps) this.keep(k, inner);
    if (!S.gl) for (const x of n.shown) if (vows(x)) this.ev(x, inner);
    this.unused(n, inner);
    if (!shown.length && n.keeps.length + n.shown.length && !S.gl) return this.val(pic(), "R.group([])", false);
    if (!shown.length && !n.defs.length) return this.val(pic("*", { none: true }), "R.group([])", false);
    if (!shown.length) this.fail(n, "Every line in this block has a name, so the block has no value.", "Add a line without a name. It becomes the value of the block.");
    if (shown.length === 1) {
      const { v, x } = shown[0];
      // A loop in braces is one picture, for example in a row.
      if (x.k === "for" && v.t.k === "list" && v.t.of.k === "pic" && !S.gl) return ((p) => ({ ...p, t: { ...p.t, lines: v.t.of } }))(this.toPic(v, x, inner));
      return v.t.k === "range" ? this.settle(v, x, inner) : v;
    }
    const pics = shown.map(({ x, v }) => {
      const s = this.settle(v, x, inner);
      if (["num", "bool"].includes(s.t.k)) this.fail(x, `This block shows ${shown.length} things, and this one is ${describe(s.t)}.`, "A block can layer several pictures, but it can only give back one number.");
      return this.toPic(s, x, inner);
    });
    const t = pics.map((p) => p.t).reduce((a, b, i) => this.layers(a, b, shown[i].x));
    return this.val(n.page && this.paged ? { ...t, free: false } : t, this.together(pics, shown.map(({ x }) => x), n.page), pics.some((p) => p.dyn));
  }
  // Definitions that aren't used are still checked.
  unused(n, inner) {
    for (const [name, b] of inner.vars) {
      if (b.val || !b.def || b.busy) continue;
      const v = { ...b, scope: { ...b.scope, out: { lines: [] }, root: false, wide: false } };
      if (inner.gl) continue;
      // This only looks for errors, so the code it generates is removed again. That can be at either end of the
      // list, because functions are inserted at the front.
      const kept = inner.root && [this.init, this.frame].map((l) => [l, [...l]]);
      this.force(v, inner, name);
      if (kept) for (const [l, was] of kept) l.splice(0, l.length, ...was);
    }
  }
  // A claim in a function that is never called wasn't tested, and is reported as untried.
  unreached(n) {
    const walk = (x, flow, name) => {
      if (!x || typeof x !== "object") return;
      if (x.k === "keep" && !this.keeps.has(x.id)) this.keeps.set(x.id, { id: x.id, span: [x.s, x.e], at: [x.a.s, x.a.e], note: joined(x.note?.raw), node: x, op: x.a.k === "compare" ? x.a.ops[0] : null, dyn: true, idle: name || true, ...(flow ? { flow, name } : {}) });
      if (x.k === "flow") flow = x;
      if (x.k === "def" && x.name) name = x.name;
      for (const k in x) if (typeof x[k] === "object") walk(x[k], flow, name);
    };
    walk(n, null, "");
  }
  // A claim, or the part n of it. all(… for …) is checked for one item after another, and the sides of an “and” are checked by
  // themselves, so that a claim that is false can say where.
  keep(k, S, n = k.a) {
    const over = n.k === "call" && n.fn.name === "all" && n.args.length === 1 && n.args[0].a.k === "for" && !this.defined("all", S) ? n.args[0].a : null,
      known = (dyn) => {
        const was = this.keeps.get(k.id);
        this.keeps.set(k.id, { id: k.id, span: [k.s, k.e], at: [k.a.s, k.a.e], note: joined(k.note?.raw), node: k, op: k.a.k === "compare" ? k.a.ops[0] : null, dyn: dyn || !!was?.dyn });
      };
    if (over) {
      const { lines, dyn } = this.each(over, S, (inner) => void this.keep(k, inner, over.body));
      S.out.lines.push(`R.keep(${k.id}, true);`, ...this.ahead(lines, S));
      return known(dyn);
    }
    if (n.k === "bin" && n.op === "and") {
      const inner = this.scope(S, S, { out: { lines: [] } });
      this.keep(k, S, n.a);
      this.keep(k, inner, n.b);
      return void S.out.lines.push(`if (R.holds(${k.id})) {`, ...inner.out.lines, "}");
    }
    this.vow = true;
    const v = this.one(n, S);
    this.vow = false;
    if (v.t.k !== "bool") this.fail(n, `“keep” needs something that is true or false, but this is ${describe(v.t)}.`, v.t.k === "list" && v.t.of.k === "bool" ? "To claim all of them, put all(…) around it." : "Compare it with something: keep area == 16cm²");
    let sides = "";
    if (v.sides && v.sides[0].t.k === "num") {
      const u = unitOf(v.sides[0].t.u ? v.sides[0].t : v.sides[1].t);
      sides = `, ${q(n.ops[0])}, ${this.js(v.sides[0])}, ${this.js(v.sides[1])}, ${u.f}, ${q(u.name)}`;
    }
    known(v.dyn);
    S.out.lines.push(`R.keep(${k.id}, ${this.js(v)}, ${this.itemsAround(S)}${sides});`);
  }
  // The items of the loops around this place, as a function that the running program can call: the numbers and texts among them
  // with their names, records with the name they have as a field, and others with their place in the list.
  itemsAround(S) {
    const out = [];
    for (let s = S; s; s = s.up) {
      if (!s.turn) continue;
      const told = [...s.vars].flatMap(([name, { val: v }]) => {
        if (!v) return [];
        if (v.t.k === "num" && !v.t.ad) return `[${q(name)}, ${this.js(v)}, ${unitOf(v.t).f}, ${q(unitOf(v.t).name)}]`;
        if (v.t.k === "text") return `[${q(name)}, ${this.js(v)}]`;
        return v.t.k === "rec" && v.t.f.name?.k === "text" ? `[${q(name + ".name")}, ${this.js(this.field(v, "name"))}]` : [];
      });
      out.unshift(...(told.length || !s.vars.size ? told : [`[${q([...s.vars.keys()][0])}, null, ${s.turn} + 1]`]));
    }
    return out.length ? `() => [${out.join(", ")}]` : "null";
  }

  // ------------------------------------------------------------------ the whole program
  program() {
    const n = this.ast;
    this.init = [];
    this.frame = [];
    const root = { up: null, vars: new Map(), out: { lines: this.frame }, gl: false, root: true };
    this.root = root;
    this.filming = n.shown.some((x) => x.k === "film");
    this.declare(n, root);
    // The body of the program runs in every frame, in a scope of its own.
    const out = { lines: [] };
    const S = this.scope(root, root, { out });
    let v;
    // Pictures beside a film are there during all of it. A paper after the film is still behind it.
    const ground = (x) => x.k === "call" && ["paper", "frame"].includes(x.fn.name) || typing(x),
      around = new Set(),
      film = n.shown.findIndex((x) => x.k === "film");
    let drawn = n.shown.filter((x) => !vows(x));
    if (film >= 0) drawn = [...drawn.filter(ground), ...drawn.filter((x) => !ground(x))];
    const shown = drawn.map((x) => {
      if (x.k === "name" && UNITS[x.name] && !root.vars.has(x.name) && (!STD[x.name] || x.name === "min")) this.fail(x, `“${x.name}” is a unit, so it needs a number in front of it.`, `Write it like 3${x.name}.`);
      this.dialLogs.push(x.k === "film" ? new Set() : around);
      try {
        const value = this.settle(this.ev(x, S), x, S);
        return value.t.k === "film" ? value : this.toPic(value, x, S);
      } finally {
        this.dialLogs.pop();
      }
    });
    if (shown.length === 1) v = shown[0].t.k === "pic" ? this.whole(shown[0], drawn[0]) : shown[0];
    else if (this.film) {
      const at = shown.findIndex((p) => p.t.k === "film"),
        side = (from, to) => (to > from ? [this.whole(this.val(shown.slice(from, to).map((p) => p.t).reduce((a, b, i) => this.layers(a, b, drawn[from + i])), this.together(shown.slice(from, to), drawn.slice(from, to), true), true), drawn[from])] : []);
      if (at < 0) this.fail(n.shown[0], "A film can’t be a part of a picture.", "Put it on a line of its own.");
      v = this.val({ k: "film" }, `R.group([${[...side(0, at), shown[at], ...side(at + 1, shown.length)].map((p) => this.js(p)).join(", ")}])`, true);
    }
    else {
      const t = shown.reduce((a, b, i) => this.layers(a, b.t, drawn[i]), pic());
      v = this.whole(this.val(t, this.together(shown, drawn, true), true), drawn[0]);
    }
    // A claim in which nothing moves is checked once and not in each frame.
    for (const k of [...n.keeps, ...n.shown.filter(vows)]) {
      const lines = [],
        inner = { ...S, out: { lines } },
        claims = (x) => (x.k === "for" ? [...x.body.keeps, ...x.body.shown.flatMap(claims)] : [x]),
        v = k.k === "for" ? this.ev(k, inner) : this.keep(k, inner);
      (v?.dyn || claims(k).some((x) => this.keeps.get(x.id)?.dyn) ? out.lines : this.init).push(...lines);
    }
    this.unused(n, root);
    this.giveOut(around);
    this.unreached(n);
    this.keeps = new Map([...this.keeps].sort(([, a], [, b]) => a.span[0] - b.span[0]));
    const code = `"use strict";
const L = R.L;
const C = [${this.hues.join(", ")}];
return function build() {
${this.init.join("\n")}
return function frame() {
R.k = "";
R.site = 0;
R.sofar = null;
${this.frame.join("\n")}
${out.lines.join("\n")}
return ${this.js(v)};
};
};`.replace(/\u0001(\d+)\u0001/g, (_, id) => this.nth?.get(+id) ?? 1);
    return { code, film: v.t.k === "film", empty: !shown.length };
  }
}

const TURNS = { spin: ["angle"], tilt: ["angle"], dashed: ["slant"], lean: ["angle"], turn: ["angle"], polar: ["angle", "up"], arc: ["from", "to"], sector: ["from", "to"], sin: ["x"], cos: ["x"], tan: ["x"] };
const drawn = (t) => t.k === "pic" || (t.k === "list" && drawn(t.of));
const has = (t, k) => t.k === k || (t.k === "list" && has(t.of, k)) || (t.k === "rec" && Object.values(t.f).some((x) => has(x, k)));
// What stands for a function in a value of which only the running program knows which function it is
export const numberOf = (t) => (t.def ? `${t.def.uid}` : q(t.std));
// Code whose result can change although its inputs are the same, and claims, which have to be made again in each frame
const MOVING = /\bR\.(dial|onward|phase|turned|flow|now|clock|shift|sinceSaid|keep)\b|\.(at|list|whole)\(/;
// The functions of the runtime whose results depend on nothing but their inputs and what a memory looks at (see run.js)
const STEADY = new Set(`k site drawBy drawAgain via into back group many still block linesOf at spin scale lean flip ink fade pen outline dashed lift blur bold
  thick glow rimmed dot arrow raised tilt facing ball tube shade shutter seen viewed viewedAt guest font size spaced leading align style pixelated rect circle ring line path polygon curve arc sector box svg poly ramp text cells table boxed wrap words
  lines letters digits split rows column file capital capitals formula excerpt dressed with fill paint pack image mask clip spot row grid place edged side measure fit atMost listing wrapIn along draw pop land wipe rise grow slide push loose behind
  spring gone eased leg nth part amid steps keyOf map same equal say mod round floor ceil mix mixc mixv mixt smooth sum mean max min count sort shuffle random chance noise hiss
  angle exact printed gauge noCase unfit rgb hue mulc addc subc tintc fadec onPaper theme sheetColor calls toomany
  cut through lineAt morph uttered`.split(/\s+/)),
  // Those that go by the clock of a film and say until when their results stay the same (see stays in run.js)
  TIMED = new Set(["dial", "onward", "later", "phase", "turned", "come", "leave", "itsTurn", "spoken", "since", "progress", "scenes"]);
// The texts in code, the names in it without these, with ..._4, but without x._4, and those that it defines itself
const TEXTS = /"(?:[^"\\]|\\.)*"/g;
const namesIn = (code) => code.match(/(?<![\w$]|(?<!\.\.)\.)_\w+/g) ?? [];
function ownNames(code, inputs = []) {
  const own = new Set(inputs);
  for (const [, ...inputs] of code.matchAll(/\(([^()]*)\) =>|(_\w+) =>|function (_\w+\([^()]*)\)/g)) for (const s of inputs) for (const x of namesIn(s ?? "")) own.add(x);
  for (const [line] of code.matchAll(/\b(?:const|let) [^\n]*/g)) for (const [, x] of line.matchAll(/(?<![\w$.])(_\w+)(?= = )/g)) own.add(x);
  for (const [, line] of code.matchAll(/\blet ([^=\n]*);/g)) for (const x of namesIn(line)) own.add(x);
  return own;
}
// Calls that give a picture a style that replaces another one
const STYLES = /\bR\.(ink|fill|font|size|spaced|leading|align|dashed|pen)\(/;
// A loop that consists only of claims
export const vows = (x) => x.k === "for" && x.wide && x.body.k === "block" && x.body.keeps.length + x.body.shown.length > 0 && x.body.shown.every(vows);
// Whether something in a value of the first type has to be turned into a picture to have the second one
const undrawn = (a, b) => {
  if (b.k === "pic") return a.k !== "pic" && a.k !== "never";
  if (a.k !== b.k) return false;
  return b.k === "list" ? undrawn(a.of, b.of) : b.k === "rec" && Object.keys(b.f).some((k) => undrawn(a.f[k], b.f[k]));
};
const count = (n, w) => (n === 1 ? `one ${w}` : `${["no", "one", "two", "three", "four", "five"][n] ?? n} ${w}s`);
// How often a loop, or a function that calls itself, can go around in a pixel. If one needs more, the pixel is black.
export const AROUND = 10000;
const CALLS = 1e8; // for one picture
export const float = (e) => (/^-?\d+$/.test(e) ? e + "." : e);
function describeKind(k) {
  return (
    {
      num: "a number", plain: "a plain number", time: "a time", pic: "a picture", look: "a picture or a color", point: "a point", space: "a point in space (x, y, z)", color: "a color",
      text: "some text", list: "a list", fn: "a function", range: "a range", bool: "a yes-or-no", node: "a value", any: "a value", one: "a number, point or color",
    }[k] || k
  );
}
const LUCK = new Set(["random", "shuffle"]);
// The value and unit of a number that is written out, such as 5, -90° or 1/2, or null for anything else.
export function plainly(n) {
  if (n?.k === "num") return n.n;
  if (n?.k === "neg") return ((x) => (x == null ? null : -x))(plainly(n.a));
  if (n?.k === "name") return UNITS[n.name]?.f ?? null;
  if (n?.k !== "bin" || !"+-*/".includes(n.op)) return null;
  const [a, b] = [plainly(n.a), plainly(n.b)];
  return a == null || b == null ? null : { "+": a + b, "-": a - b, "*": a * b, "/": a / b }[n.op];
}
export function closest(word, names) {
  // All one-letter names are one edit apart, so don't suggest them.
  if ([...word].length < 2) return null;
  let best = null,
    score = Math.max(1, Math.floor(word.length / 3)) + 0.5;
  for (const n of names) {
    if (n.startsWith(" ") || n.endsWith("?")) continue;
    const d = distance(word.toLowerCase(), n.toLowerCase());
    if (d < score) (score = d), (best = n);
  }
  return best;
}
// The number of typing errors between two words: a wrong, missing or additional letter, or two letters
// swapped.
function distance(a, b) {
  let before,
    last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}
