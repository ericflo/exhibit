// Compiles a program and computes its frames. The rest of the code uses the language through this file.
import { Fault, asFault, lex, shape } from "./lex.js";
import { parse } from "./parse.js";
import { Compiler } from "./check.js";
import "./flow.js";
import "./gpu.js";
import "./learn.js";
import { schedule } from "./film.js";
import { Runtime } from "./run.js";
import { TIME, UNITS } from "./types.js";
export { Fault, asFault };

export function compile(src, options) {
  return new Program(src, options);
}

export class Program {
  // readField(name, p) returns the value of a field, which is stored on the GPU.
  // seeds sets the random numbers. It is only needed when one program asks about another.
  constructor(src, { readField = null, seeds = null } = {}) {
    this.src = src;
    const tokens = lex(src);
    this.shape = shape(tokens);
    const ids = { n: 0, lits: [] };
    this.ast = parse(src, 0, ids);
    this.lits = ids.lits;
    const c = new Compiler(this.ast, src);
    c.reads = !!readField;
    c.seeds = seeds;
    const { code, film, empty } = c.program();
    Object.assign(this, { code, film: film ? c.film : null, empty, dials: c.dials, keeps: c.keeps, shaders: c.shaders, info: c.info, names: c.names, types: c.types, typeList: c.typeList, functions: c.functions, compiler: c });
    // Whether the program makes sound.
    this.hears = /\bR\.sound\b/.test(code);
    // Whether the program uses the pointer.
    this.points = /\bR\.mouse\b/.test(code) || c.shaders.some((s) => /uMouse/.test(s.lines.join()));
    // Whether nothing changes by itself, so that one frame is enough.
    this.quiet = !film && !c.dials.size && !/\bR\.(flow|now|mouse|why|onward|trail)\b/.test(code) && !c.shaders.some((s) => s.fields.length || /uMouse/.test(s.lines.join()));
    this.flows = /\bR\.flow\b/.test(code) || c.shaders.some((s) => s.fields.length);
    this.R = new Runtime(this);
    this.R.readField = readField;
    this.make = new Function("R", code)(this.R);
    this.fixed = this.countingNumbers();
    this.origins = this.zeroPoints();
    this.build();
  }
  // Numbers that a drag must not change, such as loop counts and powers.
  countingNumbers() {
    const out = new Set();
    const lits = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(lits);
      if (n.k === "num") out.add(n.lit);
      for (const k in n) if (typeof n[k] === "object") lits(n[k]);
    };
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (n.k === "for") n.clauses.forEach((c) => c.over.k === "range" && lits(c.over));
      if (n.k === "pow" && n.b) lits(n.b);
      if (n.k === "pnum") lits(n);
      if (n.k === "index") lits(n.b);
      for (const k in n) if (typeof n[k] === "object") walk(n[k]);
    };
    walk(this.ast);
    return out;
  }
  // The numbers in (0, 0). A drag changes them only if nothing else moves the mark.
  zeroPoints() {
    const out = new Set();
    for (const n of this.nodes().values()) if (n.k === "tuple" && n.fields.every(({ a }) => a.k === "num" && a.n === 0)) n.fields.forEach(({ a }) => out.add(a.lit));
    return out;
  }
  // Called after numbers have changed, to recompute everything that depends on them.
  rebuild() {
    this.R.epoch++;
    this.build();
  }
  build() {
    const { R } = this;
    R.builds++;
    R.building = true;
    R.firm.clear();
    try {
      this.run = this.guard(() => this.make());
    } finally {
      R.building = false;
    }
  }
  // Takes new numbers without recompiling. Returns false if the program has a different shape.
  retune(src) {
    let tokens;
    try {
      tokens = lex(src);
    } catch {
      return false;
    }
    if (shape(tokens) !== this.shape) return false;
    const ids = { n: 0, lits: [] };
    const ast = parse(src, 0, ids);
    this.src = src;
    this.lits = ids.lits;
    this.R.L.set(this.lits);
    this.R.epoch++;
    this.moveSpans(this.ast, ast);
    this.build();
    return true;
  }
  moveSpans(a, b) {
    // The shape is the same, but the positions in the source are new.
    const walk = (x, y) => {
      if (!x || !y || typeof x !== "object") return;
      if (Array.isArray(x)) return x.forEach((v, i) => walk(v, y[i]));
      for (const k in x) {
        if (["s", "e", "n", "raw", "parts"].includes(k) && typeof x[k] !== "object") x[k] = y[k];
        else if (/span$/i.test(k) || k === "op" || k === "at") {
          if (Array.isArray(y[k])) x[k] = y[k];
        } else walk(x[k], y[k]);
      }
    };
    walk(a, b);
    for (const [id, d] of this.dials) {
      const n = this.nodes().get(id);
      Object.assign(d, { span: [n.s, n.e], ends: n.stops.map((x) => [x.s, x.e]), op: n.op });
    }
    for (const [id, k] of this.keeps) {
      const n = this.nodes().get(id);
      Object.assign(k, { span: [n.s, n.e], at: [n.a.s, n.a.e] });
    }
    for (const id in this.info) {
      const n = this.nodes().get(+id);
      if (n) this.info[id].span = [n.s, n.e];
    }
  }
  nodes() {
    if (this.index) return this.index;
    this.index = new Map();
    const walk = (x) => {
      if (!x || typeof x !== "object") return;
      if (Array.isArray(x)) return x.forEach(walk);
      if (x.k && x.id != null && !this.index.has(x.id)) this.index.set(x.id, x);
      for (const k in x) if (typeof x[k] === "object") walk(x[k]);
    };
    walk(this.ast);
    return this.index;
  }
  guard(f) {
    Object.assign(this.R, { calls: 0, leaves: 0 }); // both are limited, so that a page can't hang
    try {
      return f();
    } catch (e) {
      if (e instanceof RangeError && /call stack/i.test(e.message)) throw this.endless();
      if (e instanceof Fault && !e.span) e.span = [0, 0];
      throw e;
    }
  }
  // The stack overflowed because of endless recursion. Point at the call that caused it.
  endless() {
    const calls = new Map();
    const walk = (n, name) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach((x) => walk(x, name));
      if (n.k === "def" && n.params) name = n.name;
      if (n.k === "call" && n.fn.k === "name" && n.fn.name === name && !calls.has(name)) calls.set(name, n);
      for (const k in n) if (typeof n[k] === "object") walk(n[k], name);
    };
    walk(this.ast, null);
    const [found] = calls;
    if (!found) return new Fault("Something in this program calls itself without end.", [0, 1], "A function that calls itself needs a case where it stops.");
    const [name, n] = found;
    return new Fault(`${name} calls itself too many times.`, [n.s, n.e], `If it never ends, give it a case that does, like ${name}(0) = …. If it does end, it can only go a few thousand calls deep. Use sum, or a loop.`);
  }
  // Sets every dial of a film from the clock.
  roll() {
    const { R, film } = this;
    if (!film.plan) {
      for (const s of film.shots) for (const d of s.dials) {
        const n = this.nodes().get(d.id);
        d.time = n?.time ? this.constant(n.time) : 0;
      }
      film.plan = schedule(film, film.voice);
    }
    R.plan = film.plan;
    for (const s of film.plan.shots)
      for (const p of s.plays) {
        const c = R.clockOf(p.id, p.dur, null);
        c.dur = p.dur;
        // Replaces the plan, for example when a recording with real word timings has loaded.
        c.play = p;
        c.film ||= (shift) => {
          const { from, dur } = c.play;
          const u = Math.min(1, Math.max(0, (R.clock % film.plan.total + shift - from) / dur));
          const mode = this.dials.get(p.id)?.d === TIME || c.turns ? u : 0.5 - 0.5 * Math.cos(Math.PI * u);
          return mode;
        };
      }
  }
  // A duration written with plain numbers and units.
  constant(n) {
    if (n.k === "num") return this.R.L[n.lit];
    if (n.k === "bin" && n.op === "*") return this.constant(n.a) * this.constant(n.b);
    if (n.k === "name") return UNITS[n.name]?.f ?? 1;
    return 1;
  }
  frame() {
    const { R } = this;
    R.checks.clear();
    for (const [id, c] of R.firm) R.checks.set(id, c);
    R.frameNo++;
    R.cast = null;
    if (this.film) this.roll();
    const pic = this.guard(() => this.run());
    R.sweep();
    return pic;
  }
}
