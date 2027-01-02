// Compiles a program and computes its frames. The rest of the code uses the language through this file.
import { Fault, asFault, lex, shape, tooDeep } from "./lex.js";
import { parse } from "./parse.js";
import { Compiler } from "./check.js";
import "./flow.js";
import "./gpu.js";
import "./learn.js";
import { schedule } from "./film.js";
import { BLEND, Runtime, nextTurn } from "./run.js";
import { faceOf } from "./type.js";
import { TIME, UNITS } from "./types.js";
export { Fault, asFault };

// made: what pack has returned for the same source, so that it isn't compiled again
export function compile(src, options) {
  return new Program(src, options);
}
// The compiled program as plain data. A page that gets this from its server can start the program without compiling it.
export function pack(program) {
  const { dials, keeps, ...more } = program.found;
  return JSON.parse(JSON.stringify({ ...more, dials: [...dials.values()], keeps: [...keeps.values()].map(({ node, flow, ...k }) => k) }));
}
const byId = (list) => new Map(list.map((x) => [x.id, x]));
// Takes all steps at once
const whole = (steps) => {
  while (!steps.next().done);
};

// How long a range moves that began at a time, if it doesn't say how long
const rest = (plan, from) => {
  const s = plan.shots.findLast((s) => s.start <= from) ?? plan.shots[0];
  return Math.max(0.6, s.start + s.dur - from - 0.35);
};
export class Program {
  // readField(name, p) returns the value of a field, which is stored on the GPU.
  // files(name) gives the text of a file that it reads: null if there is none, and undefined if it isn't there yet.
  // seeds sets the random numbers, and loose lets a dial wait for a word without a film. These are only needed when one
  // program asks about another.
  constructor(src, { readField = null, files = () => null, seeds = null, loose = false, made = null } = {}) {
    Object.assign(this, { src, files, how: { reads: !!readField, files, seeds, loose } });
    this.found = made ? { ...made, dials: byId(made.dials), keeps: byId(made.keeps) } : this.results();
    Object.assign(this, this.found);
    this.R = new Runtime(this);
    this.R.readField = readField;
    this.make = new Function("R", this.code)(this.R);
    this.build();
  }
  // Everything that is needed to run the program
  results() {
    const c = this.compiler,
      { code, film, empty } = c.done,
      { shaders, dials, keeps } = c,
      // The files of the typefaces that it needs
      faces = [...c.faces].flatMap((name) => [faceOf(name), ...(/\bbold\b/.test(this.src) ? [faceOf(name).heavy] : [])]).filter((f) => !f.own).map((f) => f.id);
    if (c.captioned && film) c.film.captioned = true;
    const has = (re) => re.test(code),
      points = shaders.some((s) => /uMouse/.test(s.lines.join())),
      fields = shaders.some((s) => s.fields.length);
    return {
      code, empty, dials, keeps, shaders,
      lits: this.tree.lits,
      film: film ? c.film : null,
      faces: [...new Set(faces)],
      images: [...c.images],
      texts: [...c.texts],
      // Whether it has a painting, which fills the whole picture. The other shaders color a shape.
      painted: shaders.some((s) => !s.skin),
      // Whether the program makes sound.
      hears: has(/\bR\.sound\(\d+, (?!null)/),
      // Whether the program uses the pointer.
      points: points || has(/\bR\.mouse\b/),
      // Whether nothing changes by itself, so that one frame is enough.
      quiet: !film && !dials.size && !points && !fields && !has(/\bR\.(flow|now|mouse|why|onward|trail)\b/),
      flows: fields || has(/\bR\.flow\b/),
      // Whether a camera looks at shapes in space, which the reader can turn.
      turns: has(/\bR\.(seen|spotted)\b/),
      // The names that have a color
      tints: [...c.names.values()].filter((x) => x.tint && x.name).map(({ name, tint }) => [name, tint]),
    };
  }
  // The rest is for editors and for explanations. If the program was compiled somewhere else, it is found out here when
  // somebody asks for it.
  get tree() {
    if (!this._tree) {
      const ids = { n: 0, lits: [] };
      this._tree = { ast: parse(this.src, 0, ids), lits: ids.lits };
    }
    return this._tree;
  }
  get ast() {
    return this.tree.ast;
  }
  // Whether the program has been checked in this browser, and not only by the build (see pack)
  get checked() {
    return !!this._compiler;
  }
  get compiler() {
    if (!this._compiler) {
      const c = Object.assign(new Compiler(this.ast, this.src), this.how);
      c.done = c.program();
      this._compiler = c;
    }
    return this._compiler;
  }
  get names() {
    return this.compiler.names;
  }
  get types() {
    return this.compiler.types;
  }
  get typeList() {
    return this.compiler.typeList;
  }
  get functions() {
    return this.compiler.functions;
  }
  get shape() {
    return (this._shape ??= shape(lex(this.src)));
  }
  // Numbers that a drag must not change, such as loop counts and powers.
  get fixed() {
    if (this._fixed) return this._fixed;
    const out = (this._fixed = new Set());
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
  get origins() {
    if (this._origins) return this._origins;
    const out = (this._origins = new Set());
    for (const n of this.nodes().values()) if (n.k === "tuple" && n.fields.every(({ a }) => a.k === "num" && a.n === 0)) n.fields.forEach(({ a }) => out.add(a.lit));
    return out;
  }
  // Called after numbers have changed, to recompute everything that depends on them.
  rebuild() {
    this.R.epoch++;
    this.build();
    // The times in a film can depend on them as well.
    if (this.film) (this.film.plan = null), this.roll();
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
    const was = this.shape;
    let words;
    try {
      words = lex(src);
      if (shape(words) !== was) return false;
    } catch {
      return false;
    }
    const { ast, film } = this,
      ids = { n: 0, lits: [] },
      now = parse(src, 0, ids);
    if (film) {
      // A sentence or a scene begins and ends with the same words as before, but these are in new places.
      const old = lex(this.src),
        [from, to] = ["s", "e"].map((k) => new Map(old.map((t, i) => [t[k], words[i][k]])));
      for (const x of [film, ...film.scenes, ...film.shots, ...film.shots.map((s) => s.say)]) x.span = [from.get(x.span[0]), to.get(x.span[1])];
    }
    this.src = src;
    this.lits = ids.lits;
    this.R.L.set(this.lits);
    this.moveSpans(ast, now);
    this.rebuild();
    return true;
  }
  moveSpans(a, b) {
    // The shape is the same, but the positions in the source are new.
    const walk = (x, y) => {
      if (!x || !y || typeof x !== "object") return;
      if (Array.isArray(x)) return x.forEach((v, i) => walk(v, y[i]));
      for (const k in x) {
        if (["s", "e", "n", "raw", "parts", "below"].includes(k) && typeof x[k] !== "object") x[k] = y[k];
        else if (/span$/i.test(k) || k === "op" || k === "at") {
          if (Array.isArray(y[k])) x[k] = y[k];
        } else walk(x[k], y[k]);
      }
    };
    walk(a, b);
    for (const [id, d] of this.dials) {
      const n = this.nodes().get(id),
        ends = n.stops.map((x) => [x.s, x.e]);
      // The first end of x = 5 in 1s is the name.
      if (n.k === "move") ends.unshift(n.s === n.nameSpan[0] ? n.nameSpan : n.op);
      Object.assign(d, { span: [n.k === "move" ? n.op[0] : n.s, n.e], ends, op: n.op });
    }
    for (const [id, k] of this.keeps) {
      const n = this.nodes().get(id);
      Object.assign(k, { span: [n.s, n.e], at: [n.a.s, n.a.e] });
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
    Object.assign(this.R, { calls: 0, leaves: 0, posed: new Map() }); // the first two are limited, so that a page can't hang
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
        s.pause = s.rests.reduce((sum, x) => sum + this.constant(x), 0);
        for (const d of s.dials) {
          // A picture turns into the one with a new value of a name as between two sentences.
          d.time = d.takes ? this.constant(d.takes) : d.turns && !d.cut ? BLEND : 0;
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
      const { d, by, steps = 1, onward } = this.dials.get(id) ?? {},
        even = d === TIME || c.turns || by;
      c.dur = plays[0].dur;
      c.from = plays[0].from;
      c.cued = plays[0].cued;
      c.home = plays[0].home;
      c.onward = onward;
      // How far it is, from 0 to 1. Each part of the range starts at its own word, and one without a word starts at from,
      // when the picture comes that it is in. If it has no time of its own, it goes on until its shot is over.
      c.film = (shift, from) => {
        const t = (R.clock % plan.total) + shift,
          part = (from, dur) => {
            const u = Math.min(1, Math.max(0, (t - from) / dur));
            R.stays(u <= 0 ? from - t : u < 1 ? 0 : Infinity);
            return even ? u : 0.5 - 0.5 * Math.cos(Math.PI * u);
          };
        if (from != null) return part(from, c.takes || rest(plan, from));
        let k = 0,
          was = 0;
        for (const { from, dur, to = steps } of plays) (k += ((to - was) / steps) * part(from, dur)), (was = to);
        return k;
      };
    }
  }
  // Looks at all sentences of a film. Each one asks what was there in the one before it, and when that is known already, the
  // film doesn't have to stop for it. This is done in steps, and each of them runs the program once.
  *ahead() {
    for (const i of this.film.plan.shots.keys()) yield* this.look(i);
  }
  // What is in a shot of a film at its end, and when it came, in steps
  *look(i) {
    const { plan } = this.R,
      { start, dur } = plan.shots[i],
      end = start + dur - 0.001;
    if ((plan.drawn ??= [])[i]) return;
    for (let undated, drawn; !undated || undated.size; ) {
      undated = new Map();
      drawn = this.there(end, undated);
      yield;
      if (undated.size) yield* this.date(undated, end);
      else plan.drawn[i] = drawn;
    }
  }
  // What is in a film at some time, and when it came. undated: takes what came in the middle of a shot, if it isn't known when
  there(t, undated = null) {
    const { R } = this,
      was = { ...R };
    Object.assign(R, { drawn: new Map(), undated, checks: new Map(), quoted: new Map(), touched: null, clock: t });
    try {
      R.aside(() => this.run());
      return R.drawn;
    } finally {
      for (const k of ["drawn", "undated", "unknown", "checks", "quoted", "touched", "clock", "says", "colored", "told", "late", "scene", "within", "birth", "delay"]) R[k] = was[k];
    }
  }
  // When something came in the middle of a shot, to a thirtieth of a second, in steps. until: it is there at this time
  *date(undated, until) {
    const step = 1 / 30;
    for (const shot of new Set(undated.values())) {
      const { first, later, from, to, till } = shot,
        nth = (t) => Math.max(0, (Math.min(t, to) - from) / step);
      if (!shot.whole) {
        this.there(from);
        shot.whole = true;
        yield;
      }
      // Between which two times it came. In the pictures up to the last one that was drawn before this, it wasn't there yet.
      const spans = new Map();
      for (const [key, x] of undated) if (x === shot && !first.has(key)) spans.set(key, [till < until ? Math.floor(nth(till)) : 0, Math.ceil(nth(until))]);
      for (let wide; (wide = [...spans.values()].find(([a, b]) => b - a > 1)); ) {
        const n = (wide[0] + wide[1]) >> 1,
          there = this.there(from + n * step);
        for (const [key, x] of spans) if (there.has(key)) x[1] = Math.min(x[1], n); else x[0] = Math.max(x[0], n);
        yield;
      }
      for (const [key, [n]] of spans) later.set(key, from + n * step);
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
    R.checks = new Map(R.firm);
    R.frameNo++;
    nextTurn();
    R.titles = new Map();
    R.cast = null;
    if (this.film) this.roll();
    R.quoted = new Map();
    R.late = false;
    if (R.awaits != null && R.awaits !== R.arrived()) (R.awaits = null), this.build();
    const was = R.setting();
    R.sought = null;
    R.strayed = false;
    R.undated = this.film ? new Map() : null;
    let pic = this.guard(() => this.run());
    R.headings?.forEach((title, k) => title && (this.film.scenes[k].title = title));
    // Something may have been there in the shot before, or it came in the middle of this one. Then that is looked at first.
    while (R.unknown || R.undated?.size) {
      const { unknown, undated } = R,
        now = R.now % R.plan.total;
      Object.assign(R, { unknown: null, undated: new Map() });
      this.guard(() => {
        if (unknown) for (let i = Math.min(...unknown), to = Math.max(...unknown); i <= to; i++) whole(this.look(i));
        whole(this.date(undated, now));
      });
      pic = this.guard(() => this.run());
    }
    const shot = R.plan?.during?.[R.shot];
    if (shot) shot.till = Math.max(shot.till, R.now % R.plan.total);
    if (R.misread() || R.late) (pic = this.guard(() => this.run())), R.misread();
    if (R.setting() !== was) {
      this.build();
      pic = this.guard(() => this.run());
    } else if (R.sought && (R.strayed || `${R.sought}` !== `${R.middle}`)) pic = this.guard(() => this.run());
    if (R.crowded(pic)) pic = this.guard(() => this.run());
    R.sweep();
    return R.sinks(pic);
  }
}
