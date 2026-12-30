// Compiles a program and computes its frames. The rest of the code uses the language through this file.
import { Fault, asFault, lex, shape, tooDeep } from "./lex.js";
import { parse } from "./parse.js";
import { Compiler } from "./check.js";
import "./flow.js";
import "./gpu.js";
import "./learn.js";
import { schedule } from "./film.js";
import { Runtime } from "./run.js";
import { faceOf } from "./type.js";
import { TIME, UNITS } from "./types.js";
export { Fault, asFault };

export function compile(src, options) {
  return new Program(src, options);
}

export class Program {
  // readField(name, p) returns the value of a field, which is stored on the GPU.
  // seeds sets the random numbers, and loose lets a dial wait for a word without a film. These are only needed when one
  // program asks about another.
  constructor(src, { readField = null, seeds = null, loose = false } = {}) {
    this.src = src;
    const tokens = lex(src);
    this.shape = shape(tokens);
    const ids = { n: 0, lits: [] };
    this.ast = parse(src, 0, ids);
    this.lits = ids.lits;
    const c = new Compiler(this.ast, src);
    c.reads = !!readField;
    c.seeds = seeds;
    c.loose = loose;
    const { code, film, empty } = c.program();
    Object.assign(this, { code, film: film ? c.film : null, empty, dials: c.dials, keeps: c.keeps, shaders: c.shaders, info: c.info, names: c.names, types: c.types, typeList: c.typeList, functions: c.functions, compiler: c });
    if (c.captioned && this.film) this.film.captioned = true;
    // The files of the typefaces that it needs
    this.faces = [...new Set([...c.faces].flatMap((name) => [faceOf(name), ...(/\bbold\b/.test(src) ? [faceOf(name).heavy] : [])]).filter((f) => !f.own).map((f) => f.id))];
    this.images = [...c.images];
    // Whether it has a painting, which fills the whole picture. The other shaders color a shape.
    this.painted = c.shaders.some((s) => !s.skin);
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
    // The width of a text depends on the frame and on the typeface of the paper. If the program finds out about them after it
    // has measured something, it is built again.
    for (let go = 0; go < 2; go++) {
      const was = R.setting();
      R.builds++;
      R.building = true;
      R.firm.clear();
      try {
        this.run = this.guard(() => this.make());
      } finally {
        R.building = false;
      }
      if (R.setting() === was) return;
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
      if (tooDeep(e)) throw this.endless();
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
      for (const s of film.shots) {
        if (s.rest) s.pause = this.constant(s.rest);
        for (const d of s.dials) {
          const n = this.nodes().get(d.id),
            time = d.cue?.time ?? n?.time;
          d.enters = n?.k === "cue";
          d.open = !!n?.open;
          d.time = time ? this.constant(time) : 0;
          if (d.cue?.shift) d.shift = d.cue.sign * this.constant(d.cue.shift);
        }
      }
      film.plan = schedule(film, film.voice);
    }
    const plan = (R.plan = film.plan);
    if (!plan.moves) {
      plan.moves = new Map();
      for (const s of plan.shots) for (const p of s.plays) plan.moves.set(p.id, [...(plan.moves.get(p.id) ?? []), p]);
    }
    for (const [id, plays] of plan.moves) {
      const c = R.clockOf(id, plays[0].dur, null);
      // A new plan replaces the old one, for example when a recording with real word timings has loaded.
      if (c.plan === plan) continue;
      c.plan = plan;
      const even = this.dials.get(id)?.d === TIME || c.turns,
        steps = this.dials.get(id)?.steps || 1;
      c.dur = plays[0].dur;
      c.from = plays[0].from;
      // How far it is, from 0 to 1. Each part of the range starts at its own word.
      c.film = (shift) => {
        const t = (R.clock % plan.total) + shift;
        let k = 0,
          was = 0;
        for (const { from, dur, to = steps } of plays) {
          const u = Math.min(1, Math.max(0, (t - from) / dur));
          k += ((to - was) / steps) * (even ? u : 0.5 - 0.5 * Math.cos(Math.PI * u));
          was = to;
        }
        return k;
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
    R.quoted.clear();
    R.late = false;
    if (R.awaits != null && R.awaits !== R.arrived()) (R.awaits = null), this.build();
    const was = R.setting();
    let pic = this.guard(() => this.run());
    if (R.late) pic = this.guard(() => this.run());
    if (R.setting() !== was) {
      this.build();
      pic = this.guard(() => this.run());
    }
    R.sweep();
    return pic;
  }
}
