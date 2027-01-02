// The runtime. Compiled programs call the methods of R.
import { Fault } from "./lex.js";
import { COLOR, TIME, digits, handy, like, print, unitTail } from "./types.js";
import { captions, curly, divided, filled, follow, sense, tied, wording } from "./captions.js";
import { clean, middleOf, roomAfter, ruling, wide, widthOf } from "./type.js";
import * as K from "./color.js";
import { paced } from "./fields.js";
import { plainText, rowsIn } from "./table.js";
import { FPS, HAIR, flowApi, same } from "./flows.js";
import { explain } from "./why.js";
import { Tape, flat, tree1, tree2, unflat } from "./tape.js";
import { Followed, askAlong } from "./aim.js";
import { FLOOR, areaOf, arriving, camera, drawnOut, flown, isCamera, look as seenBy, onto, orbited, planeAt, raise, reach, seenFrom, sizeOf, spot, tilted } from "./space.js";

const { ceil, PI, abs, min, max, floor, round, hypot, sqrt, cos, sin, tan, sign } = Math;
const TAU = 2 * PI;
// Two numbers are equal if they differ by less than a billionth. Whole numbers are exact, up to the size at which
// the computer rounds them.
const near = (a, b, grain = 1) => {
  const size = max(abs(a), abs(b)),
    whole = size < 2 ** 53 && Number.isInteger(a) && Number.isInteger(b);
  return abs(a - b) <= (whole ? min(1e-9 * max(grain, size), 4e-15 * size) : 1e-9 * max(grain, size)) || abs(a - b) < 1e-300;
};
// The marks around a part of a text that looks different from the rest (see dressed)
const OPEN = "\uE000",
  CLOSE = "\uE001",
  FIRST = 0xe100,
  LOOKS = /(\uE000[^]|\uE001)/,
  // What is small in a formula: a word or a number after _ or ^, all that is in parentheses, or a part with a look of its own
  INDEX = /([_^])(?:\(([^()]*)\)|(\uE000[^][^\uE001]*\uE001|[-−+]?[\p{L}\p{N}]+(?:\.\p{N}+)?|[*′+−]))/gu;
const colorless = (s) => (s.includes(OPEN) ? s.replace(/\uE000.|\uE001/g, "") : s);
// Whether x is a whole number except for rounding errors.
const almost = (x) => abs(x - round(x)) <= min(1e-6, max(1e-9, 1e-15 * abs(x)));

function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The numbers from 0 to n - 1 in a random order
export function orderOf(seed, n) {
  const r = rng(seed * 101 + 7),
    out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// In a text, an ink can also be a number: the words have the color of the text and are visible by this much.
export const PALE = 0.5;
export class Runtime {
  constructor(program) {
    this.program = program;
    this.L = Float64Array.from(program.lits);
    this.k = "";
    this.clock = 0;
    this.shift = 0;
    this.mouse = [0, 0];
    this.theme = { ink: [0.09, 0.09, 0.1, 1], paper: [1, 1, 1, 1] };
    this.em = 0; // the size of text in a picture with a frame
    this.margin = 0;
    this.linedUp = "left"; // where the lines of the page stand
    this.middle = [0, 0]; // of the frame
    this.dials = new Map();
    this.dyes = new Map(); // the colors that the program defines
    this.tables = new Map();
    this.columns = new WeakMap(); // of each list of records, by their names
    this.checks = new Map();
    this.firm = new Map(); // the claims in code that no frame changes
    this.cache = new Map();
    this.flows = new Map();
    this.books = new Map();
    this.frameNo = this.sorted = 0;
    this.reads = 0; // how often a value was used that is computed late
    this.timed = false; // whether what is being computed goes by the clock,
    this.till = Infinity; // and until when it stays the same (see stays)
    this.touched = null;
    this.trails = new Map();
    this.extents = new Map();
    this.turns = new Map();
    this.call = null;
    this.made = new WeakMap();
    this.sigs = new WeakMap();
    this.count_ = 0;
    this.aspect = 1.5;
    this.epoch = 0; // increases when something is changed from outside
    this.builds = 0;
    this.quoted = new Map(); // the sentences of a film that captions have used in this frame
    this.stretched = null; // the caption with a long line that is there (see crowded)
    this.looks = []; // how parts of texts look
    this.building = false; // true while the code that no frame changes is running
    this.within = null; // the shot of a film that is being drawn, and what came before it
    this.birth = null; // when what is being drawn came, if it has a time of its own
    this.delay = 0;
    this.drawn = null; // while a shot is looked at: what is in it, and when it came
    this.undated = null; // what came in the middle of a shot, if it isn't known yet when. null while that is searched for
    this.titles = new Map(); // the last name on the path to each of these calls, and the function that the film called there
    this.asof = null; // names in a film have the values from before this time, or those of now if this is null
    this.past = null; // while the film is asked for its pictures as of such a time
    this.glance = false; // true while only the size of the picture matters
    this.poses = new Map(); // what each hold shows until the next change
  }
  get tape() {
    return (this._tape ??= new Tape());
  }
  // A large list is identified by a number that it gets when it is made, so that it isn't read in every frame.
  epochOf(x) {
    let id = this.made.get(x);
    if (!id) this.made.set(x, (id = ++this.count_));
    return id;
  }
  get now() {
    return max(0, this.clock + this.shift);
  }
  at(dt, f) {
    const was = this.shift;
    this.shift = was + dt;
    try {
      return f();
    } finally {
      this.shift = was;
    }
  }

  // Something that goes by the clock stays the same for this many seconds, or until the film begins again. So pictures in which
  // nothing moves any more can be kept (see memory).
  stays(time) {
    this.timed = true;
    const till = this.shift ? -Infinity : this.clock + (this.plan ? min(time, this.plan.total - (this.clock % this.plan.total)) : time);
    if (till < this.till) this.till = till;
  }
  // What else the code knows about the time when it is called
  moment() {
    const { birth, delay, onset, within, ways, plan, epoch, shot, scene, asof } = this;
    return [birth, delay, onset, plan, epoch, shot, scene, asof, within?.start, within?.anew, within?.shown, ...(within?.next ?? []), ...(ways ?? []).flatMap((x) => [x?.takes, x?.wait])];
  }

  // ---------------------------------------------------------------- ranges
  // Each range that is used as a value has a clock, which can be held.
  clockOf(id, dur, ends) {
    let c = this.dials.get(id);
    if (!c) {
      const info = this.program.dials.get(id);
      const span = ends && ends.length === 2 ? abs(ends[1] - ends[0]) : 0;
      const turns = info?.d === "" && span > 0 && near(span / TAU, round(span / TAU));
      this.dials.set(id, (c = { id, mode: info?.d === TIME ? "once" : turns ? "loop" : "swing", start: this.clock, held: null, steps: (ends?.length ?? 2) - 1 }));
    }
    c.dur = dur || (c.mode === "once" ? 8 : c.mode === "loop" ? 8 : 3.6) * max(1, c.steps * 0.8);
    c.takes = dur;
    return c;
  }
  // In a film, a range without a word plays when the picture comes that it is in, and 0s.. counts from then. This is that
  // time, or null for what isn't in a shot. id: the number of what moves
  came(id) {
    const from = this.born(`${id}|${this.site}|${this.k}`);
    return from == null ? null : from + this.delay;
  }
  // The same for a dial. One that is defined below a sentence doesn't start before that. It is null for one with a word.
  starts(c) {
    return c.cued ? null : max(this.born(`${c.id}|${this.site}|${this.k}`) ?? c.from, c.home) + this.delay;
  }
  // In a film a flow starts when the picture comes that it is in. This is that moment on the clock of the program.
  begins(id) {
    const { clock } = this,
      c = this.dials.get(id);
    return c?.plan ? clock - (clock % c.plan.total) + (this.came(id) ?? c.from) : null;
  }
  // When something came: with this shot, or earlier if it was already there at the end of the shot before. A thing is known
  // by the functions that draw it, and in a loop also by the name or the number of its item. exact: whether the moment matters
  born(key, exact = true) {
    const { within } = this,
      at = this.birth ?? (within && this.joined(within, key, exact));
    // With every 0.1s, what draws an item asks again inside of it, when its time has already been added.
    if (at != null && !this.drawn?.has(key)) this.drawn?.set(key, at);
    return at;
  }
  // A list can grow in the middle of a sentence, and a condition can become true. What is new then came at that moment. What
  // is there when the pictures of a sentence come belongs to them. shown: about the sentence that is being said now
  joined({ start, anew, shown }, key, exact) {
    if (!shown) return start;
    const { first, later, from, prior } = shown,
      was = () => {
        const drawn = prior && this.plan.drawn?.[prior[1]];
        if (prior && !drawn) (this.unknown = [...prior, ...(this.unknown ?? [])]), this.stays(0);
        return drawn ? (drawn.get(key) ?? anew) : start;
      };
    if (first.has(key)) return was();
    if (later.has(key)) return later.get(key);
    if (this.asof != null) return was();
    if (this.now % this.plan.total <= from) first.add(key);
    else if (exact) this.undated?.set(key, shown), this.stays(0);
    return was();
  }
  // 0..1 after 0.3s
  later(wait, f) {
    const was = this.delay;
    this.delay = was + wait;
    try {
      return f();
    } finally {
      this.delay = was;
    }
  }
  period(c) {
    return c.mode === "loop" ? c.dur : c.mode === "once" ? c.dur + 1.6 : c.mode === "tell" ? c.dur + c.rest : 2 * c.dur + 0.9;
  }
  // The time since the current run started, in seconds.
  elapsed(c) {
    const p = this.period(c);
    const t = this.clock - c.start;
    return ((t % p) + p) % p;
  }
  position(c) {
    if (c.film) return c.film(this.shift, this.starts(c));
    this.stays(0);
    if (c.held != null) {
      if (!this.shift || this.cast?.steady) return c.held;
      const k = c.held + this.shift / c.dur;
      return c.mode === "loop" ? ((k % 1) + 1) % 1 : min(1, max(0, k));
    }
    const u = max(0, this.elapsed(c) + this.shift);
    if (c.mode === "loop") return u / c.dur;
    if (c.mode === "once" || c.mode === "tell") return min(1, u / c.dur);
    const rest = 0.45;
    // In steps, each step gets the same time.
    if (c.even) {
      const j = floor((u < c.dur ? u : max(0, 2 * c.dur + rest - u)) * ((c.even + 1) / c.dur));
      return min(c.even, j) / c.even;
    }
    const part = (k) => (c.pace ? k : 0.5 - 0.5 * cos(PI * k));
    if (u < c.dur) return part(u / c.dur);
    if (u < c.dur + rest) return 1;
    if (u < 2 * c.dur + rest) return 1 - part((u - c.dur - rest) / c.dur);
    return 0;
  }
  // Continues from the state of an earlier version of the same program.
  resume(was) {
    const old = [...was.dials.values()];
    let i = 0;
    for (const c of this.dials.values()) {
      const o = old[i++];
      if (o?.mode !== c.mode) continue;
      c.held = o.held;
      c.start = o.start;
    }
    this.clock = was.clock;
    this.epoch++;
  }
  hold(id, k) {
    const c = this.dials.get(id);
    if (!c) return;
    c.held = c.mode === "open" ? max(0, k) : min(1, max(0, k));
    this.epoch++;
  }
  release(id) {
    const c = this.dials.get(id);
    if (!c || c.held == null) return;
    const k = c.held;
    c.held = null;
    this.epoch++;
    if (c.mode === "open") return void (c.start = this.clock - k);
    c.start = this.clock - (c.mode === "swing" && !c.even && !c.pace ? (Math.acos(1 - 2 * k) / PI) * c.dur : k * c.dur);
  }
  dial(id, dur, by, ...ends) {
    const c = this.clockOf(id, dur, ends),
      [a, b] = ends,
      n = ends.length - 1;
    // by is the size of its steps, or a function that says how far it is.
    c.pace = typeof by === "function";
    c.even = by && !c.pace && n === 1 ? floor(abs((b - a) / by) + 1e-6) : 0;
    const p = this.position(c),
      i = min(n - 1, floor(p * n));
    let x = p >= 1 ? ends[n] : ends[i] + (ends[i + 1] - ends[i]) * (p * n - i);
    if (c.pace) x = L(ends[i], ends[i + 1], by(p * n - i));
    else if (by && c.film) x = stepped(ends[i], ends[i + 1], p * n - i, abs(by), c.onward);
    else if (by && n === 1) {
      x = a + Math.sign(b - a) * abs(by) * round(p * c.even);
      if (abs(x - a) > abs(b - a)) x = b; // the last step can miss the end by a rounding error
    } else if (by) {
      x = a + round((x - a) / by) * by;
      if (x > max(...ends)) x -= abs(by);
      if (x < min(...ends)) x += abs(by);
    }
    if (!this.shift && !this.drawn) (c.value = x), (c.ends = ends), (c.by = by);
    this.touched?.add(c);
    return x;
  }
  // 0.. counts up without an end, by one unit per second.
  onward(id, from, unit, dur, by) {
    let c = this.dials.get(id);
    if (!c) this.dials.set(id, (c = { id, mode: "open", start: this.clock, held: null }));
    c.dur = dur || 1;
    const since = (c.plan ? (this.clock % c.plan.total) - (this.starts(c) ?? c.from) : (c.held ?? this.clock - c.start)) + this.shift,
      u = max(0, since);
    this.stays(max(0, -since));
    let x = from + (unit * u) / c.dur;
    if (by) x = from + floor((x - from) / by + 1e-9) * by;
    if (!this.shift && !this.drawn) c.value = x;
    this.touched?.add(c);
    return x;
  }
  // Whether a name of a film has its new value yet (see onward in check.js)
  turned(id) {
    const { plan, asof } = this,
      x = plan?.turns.get(id),
      left = x && asof == null ? x.at - (this.now % plan.total) : 0;
    this.stays(left > 0 ? left : Infinity);
    return !x || (asof == null ? left <= 0 : asof + this.shift > x.at);
  }
  // The code for a picture in which such names are used
  turning = (turns, draw) => Object.assign(draw, { turns });
  phase(id, dur, steps, pace = false) {
    const c = this.clockOf(id, dur, null);
    c.steps = steps;
    c.pace = pace;
    const k = this.position(c);
    if (!this.shift && !this.drawn) c.value = k;
    this.touched?.add(c);
    return k * steps;
  }
  // The part of a range that it is in, and how far it is there if it goes by a function
  leg(k, pace, xs, strict) {
    const i = min(xs.length - 2, max(0, floor(k))),
      far = pace(k - i);
    return { k: strict ? min(1, max(0, far)) : far, ends: [xs[i], xs[i + 1]] };
  }
  between(k, xs, f) {
    const i = min(xs.length - 2, max(0, floor(k)));
    return f(xs[i], xs[i + 1], k - i);
  }
  // Where a range is that a motion has among its inputs. far: how far the motion is, from 0 to 1
  gone(far, by, ...ends) {
    const n = ends.length - 1,
      i = min(n - 1, floor(far * n)),
      k = far * n - i;
    return typeof by === "function" ? L(ends[i], ends[i + 1], by(k)) : by ? stepped(ends[i], ends[i + 1], k, abs(by)) : L(ends[i], ends[i + 1], k);
  }
  eased(k) {
    return 0.5 - 0.5 * cos(PI * min(1, max(0, k)));
  }
  mixv(k, ps) {
    return this.between(k, ps, (a, b, t) => a.map((x, i) => x + (b[i] - x) * t));
  }
  mixv2(a, b, k) {
    return a.map((x, i) => x + (b[i] - x) * k);
  }
  // Lists and records are blended number by number, and a camera flies. named: whether they are the values of a name that
  // changes in a film
  mixt(k, xs, span, named) {
    return this.between(k, xs, (a, b, t) => this.blend(a, b, t, span, named));
  }
  blend(a, b, t, span, named) {
    if (typeof a === "number") return a + (b - a) * t;
    if (isCamera(a) && isCamera(b)) return { ...a, ...flown({ to: a.from && [0, 0, 0], ...a }, { to: b.from && [0, 0, 0], ...b }, t) };
    if (!Array.isArray(a)) return Object.fromEntries(Object.entries(a).map(([k, x]) => [k, k === "_k" ? x : this.blend(x, b[k], t, span, named)]));
    if (a.length !== b.length)
      throw new Fault(named ? `The list had ${a.length} in it, and now it has ${b.length}, so its numbers can’t go from one to the other.` : `One of these lists has ${a.length} in it, and the other has ${b.length}.`, span, named ? "Leave the time out. Then the picture with the old list turns into the one with the new list." : "Both lists need the same number of items.");
    return a.map((x, i) => this.blend(x, b[i], t, span, named));
  }
  mixcs(k, cs) {
    return this.between(k, cs, this.mixc);
  }
  morph(k, ps) {
    return this.between(k, ps, (a, b, t) => (t <= 0 ? a : t >= 1 ? b : { m: "morph", a, b, t }));
  }

  // ---------------------------------------------------------------- numbers and lists
  // With a form like "0.0", the number is written like that one, in its own unit.
  say(x, f, name, form) {
    // A time in seconds, or a number of the smallest part
    if (form?.includes(":")) return like(x, form);
    if (form?.endsWith("%")) return like(100 * x, form.slice(0, -1)) + "%";
    if (!form) [f, name] = handy(x, f, name);
    return (form ? like(x / f, form) : digits(x / f, 3, !!name)) + unitTail(name);
  }
  hex = (c) => print(c, COLOR);
  same = near;
  equal(a, b, grain) {
    if (typeof a === "number") return near(a, b, grain);
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => this.equal(x, b[i], grain));
    if (a && typeof a === "object") return Object.keys(a).every((k) => k === "_k" || this.equal(a[k], b?.[k]));
    return a === b;
  }
  // 360° / 120° is computed as slightly less than 3, but should count as 3.
  floor = (x) => (almost(x) ? round(x) : floor(x));
  ceil = (x) => (almost(x) ? round(x) : Math.ceil(x));
  round = (x) => this.floor(x + 0.5);
  // Adding 0 turns -0 into 0, so that the angle of (-1, -0) is 180° and not -180°.
  angle = (x, y) => Math.atan2(y + 0, x + 0);
  mod = (a, b) => {
    const r = ((a % b) + b) % b;
    return (Number.isInteger(a) && Number.isInteger(b)) || abs(b - r) > 1e-9 * abs(b) ? r : 0;
  };
  mix = (a, b, k) => a + (b - a) * k;
  spring = (k) => grown(min(1, k));
  smooth(a, b, x) {
    // Between two numbers that are the same there is a step.
    const t = a === b ? +(x >= a) : min(1, max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  unit(p) {
    const l = hypot(...p) || 1;
    return p.map((x) => x / l);
  }
  // A loop from lo to hi runs once more than this.
  steps(lo, hi, by, at) {
    const n = floor((hi - lo) / by + 1e-6);
    if (n < 3e6) return n;
    if (n !== n || by === 0) throw new Fault(by === 0 ? "This range counts in steps of 0, so it never gets anywhere." : "One end of this range is undefined.", at);
    throw new Fault(n === Infinity ? "This range never ends." : `This range has ${digits(n + 1)} numbers in it.`, at, "The limit is 3 million. Use bigger steps, or paint the picture one pixel at a time.");
  }
  // The time that a dial takes, if it is computed.
  lasting(time, at) {
    if (time > 0) return time;
    throw new Fault(`A dial can’t move in ${digits(time)} s.`, at, "The time after in has to be more than 0.");
  }
  count(lo, hi, by, at) {
    const n = this.steps(lo, hi, by, at),
      out = [];
    for (let i = 0; i <= n; i++) out.push(lo + i * by);
    return out;
  }
  range = (...ends) => ends;
  nth(xs, i, at) {
    if (!almost(i)) throw new Fault(i === i ? `Items have whole numbers, so there is no item ${digits(i)}.` : "The number of this item is undefined.", at, i === i ? "To round it, write xs[round(k)]. A dial moves in whole numbers with by 1, like k = 1..5 by 1." : undefined);
    const x = xs[round(i) - 1];
    if (x === undefined) throw new Fault(xs.length ? `This list has ${xs.length} items, so there is no item ${round(i)}.` : "This list is empty.", at, xs.length && round(i) === 0 ? "The first item is number 1." : undefined);
    return x;
  }
  // Between which two items of a list 2.5 is, and how far it is from the first to the second. Before the first item and after the
  // last there is only that one.
  amid(xs, k, at) {
    if (!xs.length || k !== k) throw new Fault(xs.length ? "The place in this list is undefined." : "This list is empty.", at);
    const i = min(max(floor(k), 1), xs.length);
    return [i - 1, min(i, xs.length - 1), min(1, max(0, k - i))];
  }
  // [a, b] = xs: one of the n names in a pattern. With "...", the list can have more items than that.
  part(xs, i, n, more, at) {
    if (more ? xs.length < n : xs.length !== n) this.unfit(xs, n, more, at);
    return xs[i < 0 ? xs.length + i : i];
  }
  unfit(xs, n, more, at) {
    const items = (k) => `${k} item${k === 1 ? "" : "s"}`;
    const fits = Array.isArray(xs) && (more ? xs.length >= n : xs.length === n);
    throw new Fault(fits ? "A list inside this one doesn’t fit this pattern." : `This pattern is for a list of ${more ? "at least " : ""}${items(n)}, and this one has ${xs.length}.`, at, !fits && !more && xs.length > n ? "To take the other items as well, end the pattern with ...rest." : undefined);
  }
  // What an item of a loop is known by. A record with a name is known by it, and one without by where it was made.
  keyOf(x, i) {
    if (typeof x === "number") return (x | 0) === x ? x : +x.toPrecision(12);
    return typeof x === "string" ? x : typeof x?.name === "string" ? x.name : (x?._k ?? i);
  }
  map(xs, f) {
    const k0 = this.k;
    const out = xs.map((x, i) => {
      const k = this.keyOf(x, i);
      this.k = k0 + "/" + k;
      const y = f(x);
      if (y && typeof y === "object" && !Array.isArray(y) && !y.m) y._k ??= k;
      return y;
    });
    this.k = k0;
    return out;
  }
  sort(xs, f) {
    return f ? xs.map((x) => [f(x), x]).sort((a, b) => a[0] - b[0]).map((p) => p[1]) : [...xs].sort((a, b) => a - b);
  }
  sum(xs, n) {
    if (!n) return xs.reduce((a, b) => a + b, 0);
    return Array.from({ length: n }, (_, i) => xs.reduce((a, b) => a + b[i], 0));
  }
  mean(xs, n) {
    return n ? this.sum(xs, n).map((x) => x / xs.length) : this.sum(xs) / xs.length;
  }
  max = (xs) => xs.reduce((a, b) => max(a, b), -Infinity);
  min = (xs) => xs.reduce((a, b) => min(a, b), Infinity);
  keep1(id, parts, make) {
    const key = id + ":" + parts.join();
    let c = this.cache.get(id);
    if (!c || c.key !== key) this.cache.set(id, (c = { key, v: make() }));
    return c.v;
  }
  random(id, seed, n, lo, hi, by, at) {
    return this.keep1(id, [n, lo, hi, by], () => {
      const r = rng(seed * 101 + 11),
        steps = by ? this.steps(lo, hi, by, at) + 1 : 0;
      return Array.from({ length: max(0, round(n)) }, () => (by ? lo + by * floor(steps * r()) : lo + (hi - lo) * r()));
    });
  }
  shuffle(id, seed, xs, nth = 1) {
    return this.keep1(id, [xs.length, nth], () => orderOf(seed + 7919 * (nth - 1), xs.length)).map((i) => xs[i]);
  }
  // A string or number that identifies a value. Values are never modified after they are made.
  sig(x) {
    if (typeof x !== "object" || !x) return x;
    let s = this.sigs.get(x);
    if (s === undefined) this.sigs.set(x, (s = JSON.stringify(x)));
    return s;
  }
  // A function together with the values that it was made with.
  signed(f, made) {
    const g = (...xs) => f(...xs);
    g.made = made.join();
    return g;
  }
  noCase(name, args, s, e) {
    const text = args.map((a) => (typeof a === "number" ? digits(a) : Array.isArray(a) ? "[" + a.slice(0, 4).map((x) => (typeof x === "number" ? digits(x) : "…")).join(", ") + (a.length > 4 ? ", …" : "") + "]" : String(a))).join(", ");
    throw new Fault(`None of the cases of ${name} covers ${name}(${text}).`, [s, e], `Add a case that does, like ${name}(${args.map(() => "x").join(", ")}) = …`);
  }

  // ---------------------------------------------------------------- color
  // A color that was made from #ink, #paper or #sheet depends on the paper it is used on, so it keeps what it was made of.
  leans = (c) => c === this.theme.ink || c === this.theme.paper || !!(c.sheet || c.mix || c.faded);
  // To compare such a color or to take it apart, it has to be known which paper that is. A scene can have one of its own, and
  // its line may come later. So this takes the papers of the last frame, and if one of them has changed since then, the
  // frame is computed again (see frame in program.js).
  papers = new Map(); // of each scene
  laid = new Map(); // in this frame
  onPaper(c) {
    if (!this.leans(c)) return c;
    this.asked = true;
    const p = this.papers.get(this.scene ?? this.current);
    return K.inkOf(c, p ? { ...p, page: this.theme } : this.theme);
  }
  // Whether a color was asked for on a paper that has changed
  misread() {
    const changed = [...this.laid].filter(([n, p]) => !this.equal(p, this.papers.get(n)));
    for (const [n, p] of changed) this.papers.set(n, p);
    const again = this.asked && changed.length > 0;
    this.asked = false;
    this.laid = new Map();
    return again;
  }
  mixc = (a, b, k) => {
    const c = K.mixc(a, b, k);
    return k > 0 && k < 1 && (this.leans(a) || this.leans(b)) ? Object.assign(c, { mix: [a, b, k] }) : c;
  };
  fadec = (c, k) => (this.leans(c) ? Object.assign(K.faded(c, k), { faded: [c, k] }) : K.faded(c, k));
  hue = K.hue;
  fire = K.fire;
  spectrum = K.spectrum;
  noise = K.noise;
  chance = K.chance;
  hiss = K.hiss;
  stars = K.stars;
  rgb = (r, g, b) => [r, g, b, 1];
  addc = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], 1];
  subc = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], 1];
  mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k, a[3] ?? 1];
  // The mean of colors with an opacity, from the means of their numbers. Each color counts as much as it covers.
  blended = ([r, g, b, a]) => (a > 0 ? [r / a, g / a, b / a, a] : [0, 0, 0, 0]);
  meanc = (cs) => this.blended([0, 1, 2, 3].map((i) => cs.reduce((s, c) => s + (i < 3 ? c[i] * c[3] : c[3]), 0) / cs.length));
  tintc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2], 1];

  // ---------------------------------------------------------------- claims
  // of: the items of the loops around it, op, l and r: what is compared, f and u: their unit
  keep(id, ok, of, op, l, r, f, u) {
    this.claimed(id, { ok, of, op, l, r, f, u });
  }
  // Whether nothing has been false in it yet
  holds(id) {
    return (this.building ? this.firm : this.checks).get(id).ok;
  }
  // A claim can be checked many times in one frame. If it fails once, it has failed.
  claimed(id, c) {
    const checks = this.building ? this.firm : this.checks,
      was = checks.get(id);
    if (!was || (was.ok && !(c.ok && was.to > c.to))) checks.set(id, c);
  }

  // ---------------------------------------------------------------- pictures
  // Marks remember through which calls they were drawn, so that a film can tell the parts of two teachers apart.
  // nth: which of the calls of this function in a shot it is, counted from 1, or 0 for a call that isn't in a line of the
  // film. name: what it is called, if it was given a name.
  into(id, nth, name = "") {
    const { site } = this;
    this.site = this.placed(id, nth, name);
    if (this.plan && !this.titles.has(this.site)) {
      const was = this.titles.get(site);
      this.titles.set(this.site, { name: name || was?.name, maker: nth ? id : was?.maker });
    }
    if (this.drawn) this.born(`${this.site}|${this.k}`, false);
    return site;
  }
  placed(id, nth, name = "") {
    let to = (Math.imul(this.site, 31) + id) | 0;
    for (let i = 0; i < name.length; i++) to = (Math.imul(to, 31) + name.charCodeAt(i)) | 0;
    return nth > 1 ? (Math.imul(to, 31) + nth - 1) | 0 : to;
  }
  back(site, v) {
    this.site = site;
    return v;
  }
  // Leaves the path and gives it back, for a value that is the same wherever it is used
  nowhere() {
    const { k, site } = this;
    Object.assign(this, { k: "", site: 0 });
    return { k, site };
  }
  // Calls a function that draws something. What it is given was drawn before that, so it doesn't get the path of this call:
  // the street in near(street) is the same thing as the street without near.
  drawBy(f, xs, id, nth, name) {
    const site = this.into(id, nth, name);
    return this.back(site, f(...xs));
  }
  // The same for a function whose picture depends on nothing but these inputs and values. See memory.
  drawAgain(memory, uses, f, xs, id, nth, name) {
    const site = this.into(id, nth, name),
      note = memory([...xs, ...uses]);
    return this.back(site, note.made ?? note.keep(f(...xs)));
  }
  // The same for a line of a film
  again(memory, uses, draw) {
    const note = memory(uses);
    return note.made ?? note.keep(draw());
  }
  // The results of a function that calls itself, by its inputs. If there are many of them, they are forgotten between two frames.
  notebook() {
    const R = this;
    return Object.assign(new Map(), {
      turn: 0,
      add(k, x) {
        if (this.size > (this.turn === R.frameNo ? 4e6 : 5e4)) this.clear();
        this.turn = R.frameNo;
        this.set(k, x);
      },
    });
  }
  // Returns the pictures that a loop made when it had the same inputs and the same place in the picture, or an empty note for
  // new ones. What goes by the clock is only the same until something in it moves. While a film looks ahead at a shot,
  // everything is made again, because it wants to know what is in it. If all inputs were different in many frames in a row,
  // only every 16th frame is compared. What hasn't been used for 100 frames is forgotten, or else a film would hold on to all
  // of its scenes. Of the values that are computed late, only those count that the pictures have used, because a clock in one
  // of the others mustn't start here.
  newer = new Map();
  older = new Map();
  memory() {
    const R = this,
      id = (this.memories = (this.memories ?? 0) + 1);
    let missed = 0,
      turn = 0;
    return (uses) => {
      if (turn !== R.frameNo) (turn = R.frameNo), missed++;
      if (R.drawn || R.eyes || (missed > 100 && R.frameNo % 16)) return new Note();
      if (R.frameNo - R.sorted > 100) (R.older = R.newer), (R.newer = new Map()), (R.sorted = R.frameNo);
      // While a scene changes into the next one, both can have the same picture on papers of their own.
      const paper = R.papers.get(R.scene ?? R.current),
        now = `${id}|${R.site}|${R.k}|${paper ? R.epochOf(paper) : ""}|`,
        at = now + (R.asof ?? ""),
        // When a name gets another value, most pictures are the same before that as after it.
        was = R.noted(at, uses) ?? (R.asof == null ? null : R.noted(now, uses));
      if (was) missed = 0;
      if (!was?.lasts()) return new Note(R, at, uses, R.standards(), was?.made);
      keeping(was.made);
      R.newer.set(at, was);
      was.tell();
      return was;
    };
  }
  // The note with this key, if its picture was made from the same things
  noted(key, uses) {
    const was = this.newer.get(key) ?? this.older.get(key);
    if (!was || !unchanged(was.by, this.standards())) return null;
    for (let i = 0; i < uses.length; i++) if (was.uses[i] !== UNUSED && !unchanged(this.evaluated(uses[i]), was.uses[i])) return null;
    return was;
  }
  // What all pictures go by: the widths of the letters, the frame and the colors of the page. It stays the same record until
  // one of them changes, because that is asked for each picture that is kept.
  standards() {
    const { standard: s, margin, linedUp, theme } = this,
      [w, h] = this.sheet ?? [],
      [x, y] = this.middle,
      rules = ruling();
    if (s && s.rules === rules && s.margin === margin && s.linedUp === linedUp && s.w === w && s.h === h && s.x === x && s.y === y && s.ink === theme.ink && s.paper === theme.paper) return s;
    return (this.standard = { rules, margin, linedUp, w, h, x, y, ink: theme.ink, paper: theme.paper });
  }
  // A value that isn't computed before it is used
  evaluated = (x) => {
    if (typeof x !== "function" || !x.lazy) return x;
    try {
      return x();
    } catch {
      return {}; // It may not be needed any more.
    }
  };
  // A picture that was given to a function as a block, and its lines
  block = (a, lines) => ({ m: "style", a, lines });
  linesOf = (a) => a.lines ?? (a.many ? a.items : [a]);
  // A picture with a name, where the name is used. If it is there twice, its marks are known by the two places. It keeps its
  // name inside other pictures. kin: the function that draws it and the name of what it draws, if it is a call
  via(a, id, nth, name, kin) {
    // A paper that never changes is made only once, before the first frame. Its scenes get to know it here (see onPaper).
    const ground = this.scene != null && (a.m === "paper" || DRESS.has(a.m)) && bare(a);
    if (ground?.m === "paper") this.laid.set(this.scene, { paper: ground.c, ink: ground.on });
    const site = this.into(id, nth, name),
      via = { w: this.site, k: this.k, called: name, kin };
    this.site = site;
    return { m: "style", a, via };
  }
  leaf(m, i, more) {
    if (++this.leaves > 3e6) throw new Fault("This picture has more than 3 million parts.", null, "Paint it one pixel at a time instead, with paint(p => …).");
    const title = this.titles.get(this.site);
    return { m, i, k: this.k, w: this.site, called: title?.name, maker: title?.maker, ...more };
  }
  toomany(name, at) {
    throw new Fault(`${name} was called more than 100 million times for one picture.`, at, "If each call makes two more, their number doubles with every step. Carry the results along as inputs instead, like f(n, a, b) = if n == 0 then a else f(n - 1, b, a + b).");
  }
  group = (items) => (items.length === 1 ? items[0] : { m: "group", items });
  // The pictures of a loop. Their first lines are drawn together, then their second lines, and so on.
  many = (items) => (items.length === 1 ? items[0] : { m: "group", items, many: true });
  // A picture that never changes, or a list of them
  kept = (x) => (Array.isArray(x) ? x.forEach(this.kept) : keeping(x), x);
  // The same for a list that never changes. It is one picture, so that it has to be measured only once.
  still = (items) => {
    if (stills.has(items)) return keeping(stills.get(items));
    stills.set(items, this.many(items));
    return stills.get(items);
  };
  dot(i, p) {
    return this.leaf("dot", i, { p });
  }
  circle(i, r) {
    return this.leaf("circle", i, { r: abs(r), fill: true, page: this.sheet?.[0] });
  }
  ring(i, r) {
    return this.leaf("circle", i, { r: abs(r), fill: false, page: this.sheet?.[0] });
  }
  poly(i, pts, closed = true, fill = true, more) {
    return this.leaf("path", i, { pts, closed, fill, ...more });
  }
  rect(i, w, h, corner) {
    const x = w / 2,
      y = h / 2;
    return this.poly(i, corner ? rounded(-x, -y, x, y, corner) : [[-x, -y], [x, -y], [x, y], [-x, y]]);
  }
  letters = (a) => (typeof a === "string" ? [...colorless(a)] : this.chopped(a, /\S/gu));
  // What the texts in a picture say
  printed = (a) => raw(a).filter((x) => x.m === "text").map((x) => x.s).join("\n");
  // The marks of a part with another look aren't letters.
  capitals = (s) => s.split(LOOKS).map((x) => (LOOKS.test(x) ? x : x.toUpperCase())).join("");
  capital(s) {
    let done = false;
    return s.split(LOOKS).map((x) => (done || LOOKS.test(x) ? x : x.replace(/[\p{L}\p{N}]/u, (c) => ((done = true), c.toUpperCase())))).join("");
  }
  digits = (s) => (s.match(/\d/g) ?? []).map(Number);
  split = (s, at = "\n") => (at ? colorless(s).split(at) : this.letters(s));
  excerpt = (a, s, n, at) => ({ m: "part", a, s: colorless(s), n, at });
  // The lines of a text, each as a picture at its place
  lines(a) {
    const n = raw(a).filter((x) => x.m === "text").length;
    return Array.from({ length: n }, (_, nth) => ({ m: "part", a, nth }));
  }
  // Its words, or its letters. Each is a piece of a line.
  words = (a) => this.chopped(a, /\S+/g);
  chopped(a, by) {
    const all = raw(a).filter((x) => x.m === "text");
    return all.flatMap((x, nth) => [...x.s.matchAll(by)].map((w) => ({ m: "part", a, nth, span: [w.index, w.index + w[0].length] })));
  }
  // The word of a text that is being said
  uttered = (a) => ({ m: "part", a, now: true });
  // How long the captions or the word have been there
  since(a) {
    this.stays(0);
    return max(0, (this.now % (this.plan?.total ?? 1)) - (raw(a).find((x) => x.came)?.came[0] ?? Infinity));
  }
  // How much of the film is over, from 0 to 1
  progress() {
    this.stays(0);
    return (this.now % this.plan.total) / this.plan.total;
  }
  // The scenes, and when each begins and ends, on the same scale
  scenes() {
    const { plan, program, headings } = this,
      at = (i) => (i < plan.shots.length ? plan.shots[i].start / plan.total : 1);
    this.stays(headings && !headings.some(Boolean) ? Infinity : 0);
    return (plan.scenes ??= program.film.scenes.map(({ title, from, to }) => ({ title: title ?? "", start: at(from), end: at(to) })));
  }
  // The time since a word of the narration was said
  sinceSaid = (id) => (this.plan ? (this.now % this.plan.total) - this.plan.said.get(id) : 0);
  // How many files have been loaded. If an image was made before its file was there, the program is built again when more
  // files have come (see frame in program.js).
  arrived = () => (this.photos ? this.photos.count ?? 0 : -1);
  // photos.get returns null for a file that is still being loaded and false if there is none. photos.sizes has the files
  // whose size is known before they are loaded.
  image(i, file, w, h, at) {
    const photo = this.photos ? this.photos.sizes?.get(file) ?? this.photos.get(file) : null;
    if (photo == null) this.awaits = this.arrived();
    if (photo === false) throw new Fault(`There is no picture “${file}”.`, at, "Files are looked for next to the program.");
    h ??= photo ? (w * photo.h) / photo.w : w * 0.75;
    return { m: "fill", a: this.rect(i, w, h), by: { i, image: file, size: [abs(w), abs(h)] } };
  }
  box(i, w, h, corner) {
    return this.poly(i, corner ? rounded(0, 0, w, h, corner) : [[0, 0], [w, 0], [w, h], [0, h]]);
  }
  ramp(i, w, h) {
    return this.poly(i, [[0, 0], [w, 0], [w, h]], true, true, { slope: h / w });
  }
  polygon(i, pts) {
    return this.poly(i, pts);
  }
  // The text in a file
  file(name) {
    return plainText(this.program.files(name));
  }
  // The rows of a table. from is its text, or the name of its file, and colors has the values of its colors.
  rows(from, colors) {
    const key = colors ? from + JSON.stringify(colors) : from;
    if (!this.tables.has(key)) this.tables.set(key, rowsIn(from.includes("\n") ? from : this.program.files(from), colors));
    return this.tables.get(key);
  }
  // What all records of a list have under a name, or all points at a place
  column(list, name) {
    let of = this.columns.get(list);
    if (!of) this.columns.set(list, (of = {}));
    return (of[name] ??= list.map((x) => x[name]));
  }
  // A number for a file and not for a reader
  exact = (x) => String(+x.toPrecision(9));
  svg(i, d) {
    return this.leaf("path", i, { ...outlines(d), closed: true, fill: true });
  }
  path(i, pts, corner) {
    if (corner) pts = cornered(pts, abs(corner));
    return this.poly(i, pts, false, false);
  }
  // A smooth line through some points. On a graph, where x and y are different things, both count by how far they go.
  through(i, pts, graph) {
    return this.poly(i, smoothed(pts, graph), false, false);
  }
  // The point at a part k of the way along the lines of a picture
  along(pic, k, at) {
    const marks = raw(pic).filter((m) => (m.m === "path" && m.pts.length) || m.m === "circle").map(strokeOf);
    if (!marks.length) throw new Fault("There is no line in this picture to go along.", at);
    const long = marks.map((pts) => lengthOf({ pts }));
    let far = min(1, max(0, k)) * long.reduce((a, b) => a + b, 0),
      j = 0;
    while (j < marks.length - 1 && far > long[j]) far -= long[j++];
    return along1(marks[j], long[j] ? far / long[j] : 0).at(-1).slice(0, 2);
  }
  line(i, a, b) {
    return this.poly(i, [a, b], false, false, { slope: (b[1] - a[1]) / (b[0] - a[0]) });
  }
  arrow(i, a, b) {
    return this.poly(i, [a, b], false, false, { head: true, slope: (b[1] - a[1]) / (b[0] - a[0]) });
  }
  arc(i, r, from, to) {
    const n = max(2, Math.ceil((abs(to - from) / TAU) * 120));
    return this.poly(i, Array.from({ length: n + 1 }, (_, j) => {
      const a = from + ((to - from) * j) / n;
      return [r * cos(a), r * sin(a)];
    }), false, false);
  }
  sector(i, r, from, to) {
    const turn = to - from,
      { pts } = this.arc(i, r, from, from + max(-TAU, min(TAU, turn)));
    return this.poly(i, abs(turn) < TAU ? [[0, 0], ...pts] : pts.slice(0, -1));
  }
  // at: the numbers to use, if they are given with by.
  curve(i, f, a, b, at) {
    const pts = at ? at.map((x) => f(x)) : along(f, a, b, (all) => {
      const box = bounds([{ m: "path", pts: all.filter((p) => p.every(Number.isFinite)) }]) || [0, 0, 0, 0];
      const far = 0.002 * hypot(box[2] - box[0], box[3] - box[1]);
      return (p, q, r) => hypot(p[0] - (q[0] + r[0]) / 2, p[1] - (q[1] + r[1]) / 2) > far;
    });
    return this.poly(i, pts, false, false);
  }
  // A graph keeps its own coordinates, so that a dot at (x, f(x)) is on the curve. Its box never shrinks, so
  // that the graph doesn't move while the curve does.
  // If one line draws several graphs, they are told apart by their order, which is the same in every
  // frame.
  turn(id) {
    if (this.turns.frame !== this.frameNo) (this.turns = new Map()), (this.turns.frame = this.frameNo);
    const n = this.turns.get(id) || 0;
    this.turns.set(id, n + 1);
    return id + "|" + this.k + "|" + n;
  }
  extent(id, box) {
    let c = this.extents.get(id);
    if (!c || c.epoch !== this.epoch) this.extents.set(id, (c = { epoch: this.epoch, box: [...box] }));
    const b = c.box;
    for (const k of [0, 1]) (b[k] = min(b[k], box[k])), (b[k + 2] = max(b[k + 2], box[k + 2]));
    return b;
  }
  plot(i, f, a, b, both, at) {
    const ys = at ? at.map((x) => f(x)) : along(f, a, b, (all) => {
        const s = all.filter(Number.isFinite).sort((p, q) => p - q);
        const far = 0.004 * (s[floor(s.length * 0.98)] - s[floor(s.length * 0.02)]);
        return (p, q, r) => abs(p - (q + r) / 2) > far;
      }),
      n = ys.length - 1,
      xs = at || ys.map((_, j) => a + ((b - a) * j) / n);
    const ok = ys.filter(Number.isFinite).sort((p, q) => p - q);
    let lo = min(0, ok[0] ?? 0),
      hi = max(0, ok.at(-1) ?? 0);
    // Near a pole, such as 1/x at 0, the function goes to infinity. Show only a part of that.
    const far = ok.length && 40 * (abs(ok[floor(ok.length / 2)]) + abs(ok[floor(ok.length * 0.75)] - ok[floor(ok.length * 0.25)]));
    const pole = (j) => !Number.isFinite(ys[j]) || (j < n && ys[j] * ys[j + 1] < 0 && min(abs(ys[j]), abs(ys[j + 1])) > far);
    if (far > 0 && ys.some((y, j) => pole(j) || abs(y) === Infinity) && max(hi, -lo) > far / 4) {
      const p = ok[floor(ok.length * 0.1)],
        q = ok[floor(ok.length * 0.9)],
        room = (q - p) * 0.4;
      (lo = max(lo, min(0, p - room))), (hi = min(hi, max(0, q + room)));
    }
    if (hi - lo < 1e-12) hi = lo + 1;
    const runs = [];
    let run = null;
    const cut = (j, k) => {
      // The point between two samples where the curve leaves the graph.
      const edge = ys[k] > hi ? hi : lo,
        t = (edge - ys[j]) / (ys[k] - ys[j]);
      return [xs[j] + (xs[k] - xs[j]) * t, edge];
    };
    const inside = (y) => Number.isFinite(y) && y >= lo && y <= hi;
    for (let j = 0; j <= n; j++) {
      if (inside(ys[j])) {
        if (!run) {
          runs.push((run = []));
          if (j && Number.isFinite(ys[j - 1]) && !pole(j - 1)) run.push(cut(j, j - 1));
        }
        run.push([xs[j], ys[j]]);
        if (j < n && pole(j)) run = null;
        else if (j < n && Number.isFinite(ys[j + 1]) && !inside(ys[j + 1])) run.push(cut(j, j + 1)), (run = null);
      } else run = null;
    }
    return asGraph({ both, box: this.extent(this.turn(i), [min(a, b), lo, max(a, b), hi]), a: this.group([this.style(this.path(-i - 1, [[a, 0], [b, 0]]), { fade: 0.3 }), ...runs.map((r) => this.path(i, r))]) });
  }
  axes(i, a, fx, ux, fy, uy) {
    const list = graphs(a);
    let b = null;
    for (const g of list) if (g.box) b = b ? [min(b[0], g.box[0]), min(b[1], g.box[1]), max(b[2], g.box[2]), max(b[3], g.box[3])] : g.box;
    b ||= this.extent(this.turn("axes" + i), bounds(flatten(a, ID, RAW)) || [0, 0, 1, 1]);
    const row = list.some((g) => g.free);
    const marks = [];
    const put = (at, s, ox, oy, k) => marks.push(this.style(this.at0({ ...this.text(-i - 1, s, 0.72), k: this.k + k, ox, oy }, at), { fade: 0.62 }));
    const X = row ? ticks(1, b[2] - 0.4, 1, "", 12, 1) : ticks(b[0], b[2], fx, ux, 6),
      Y = ticks(b[1], b[3], fy, uy, 5);
    X.forEach((t, j) => put([t.at, b[1]], t.s + (j === X.length - 1 && ux && !row ? unitTail(ux) : ""), 0, -1, "x" + t.s));
    Y.forEach((t, j) => {
      marks.push(this.style({ ...this.path(-i - 1, [[b[0], t.at], [b[2], t.at]]), k: this.k + "y" + t.s }, { fade: 0.12 }));
      put([b[0], t.at], t.s + (j === Y.length - 1 && uy ? unitTail(uy) : ""), -1, 0, "l" + t.s);
    });
    return this.group([...marks, a]);
  }
  // A graph as a picture that can be placed beside others.
  graph(i, a) {
    if (a.m === "graph") return { ...a, both: true };
    const id = this.turn("graph" + i);
    return asGraph({ both: true, a, grow: (box) => this.extent(id, box) });
  }
  // A part of a text with a color, a typeface or a weight of its own, or one that is less visible than the rest. How it looks
  // is stored in a letter in front of it, and that letter is never printed. fade changes in steps that are too small to be
  // seen, so that there is a limited number of looks.
  dressed(s, ink = null, fade = null, font = null, bold = null, box = null, small = null) {
    const look = { ...(fade != null && { fade: round(200 * min(1, max(0, fade))) / 200 }), ...(font && { font }), ...(bold && { bold }), ...(box && { box }), ...small },
      key = JSON.stringify([ink, look]);
    let i = this.looks.findIndex((x) => x[0] === key);
    if (i < 0) i = this.looks.push([key, ink, look]) - 1;
    return `${OPEN}${String.fromCharCode(FIRST + i)}${s}${CLOSE}`;
  }
  // The letters after _ are small and low, and those after ^ small and high. If one follows the other, they stand above each
  // other, as in Q_L^T.
  formula(t) {
    let end = -1,
      last;
    return t.replace(INDEX, (all, sign, inner, word, at) => {
      const above = at === end && sign !== last;
      (end = at + all.length), (last = sign);
      return this.dressed((inner ?? word).replace(/^-/, "−"), null, null, null, null, null, { small: sign === "^" ? "high" : "low", ...(above && { above }) });
    });
  }
  // A text with another look for some of its words. A part that has a look of its own keeps it.
  with(t, words, dress, at) {
    const s = colorless(words),
      from = s ? seek(colorless(t), { s, n: 1 }) : 0;
    if (from == null) throw new Fault(`“${s}” isn’t in this text.`, at, `The text is “${colorless(t)}”.`);
    let i = 0;
    return t.split(LOOKS).map((x) => {
      if (LOOKS.test(x)) return x;
      const [a, b] = [from - i, from + s.length - i].map((k) => min(x.length, max(0, k)));
      i += x.length;
      return a < b ? x.slice(0, a) + dress(x.slice(a, b)) + x.slice(b) : x;
    }).join("");
  }
  // The parts of a text, each with its letters, its color and how else it looks. A part can have parts of its own.
  parted(s) {
    const within = [[null, null]],
      out = [];
    for (const x of s.split(LOOKS)) {
      if (x[0] === OPEN) {
        const [, ink, look] = this.looks[x.charCodeAt(1) - FIRST],
          [on, was] = within.at(-1);
        within.push([ink ?? on, { ...was, ...look, ...(was?.fade != null && look.fade != null && { fade: was.fade * look.fade }) }]);
      } else if (x === CLOSE) within.pop();
      else if (x) out.push([x, ...within.at(-1)]);
    }
    return out;
  }
  text(i, s, size = 1) {
    s = String(s);
    const runs = s.includes(OPEN) ? this.parted(s) : undefined;
    const t = this.leaf("text", i, { s: colorless(s), size, em: this.em, font: this.face, ox: 0, oy: 0, runs, mixed: mixed(runs) });
    return t.s.includes("\n") ? this.wrap(t, Infinity) : t;
  }
  // What a function was given keeps its styles: card(s) = { sheet; s #black } leaves a blue text blue.
  guest = (p) => (styled(p) ? { ...p, guest: true } : p);
  bold = (a) => ({ m: "style", a, bold: true });
  // The typeface of the paper is that of all text that has no other.
  font(a, font) {
    if (a.m === "paper") return (this.face = font), a;
    return { m: "style", a: renewed(a, "font"), font };
  }
  // The typeface and the size of all text that has no other
  type(font, size) {
    this.face = font;
    if (size) this.em = this.letter = abs(size);
    return this.group([]);
  }
  size = (a, h) => ({ m: "style", a: renewed(a, "letter"), letter: abs(h) });
  spaced = (a, letters, words = 0) => ({ m: "style", a: renewed(a, "spaced"), spaced: [letters, words] });
  leading = (a, leading) => ({ m: "style", a: renewed(a, "leading"), leading });
  align = (a, k) => ({ m: "style", a: renewed(a, "align"), align: min(1, max(0, k)) });
  boxed(i, a, pad, corner) {
    const box = (a) => this.leaf("boxed", i, { a, pad, corner }),
      p = content(a),
      rows = p.m === "part" && p.s != null && rowsOf(p, raw(p.a).filter((x) => x.m === "text"));
    if (!(rows?.length > 1)) return box(a);
    // Words that go over the end of a line get a box in each of these lines.
    const k0 = this.k;
    let told = 0;
    const items = rows.map(({ nth, span, s }) => {
      this.k = `${k0}/${nth}`;
      return box(content(a, { nth, span, s: undefined, said: p.said?.slice(told, (told += wordsOf(s).length)) }));
    });
    this.k = k0;
    return this.many(items);
  }
  // The lines of a paragraph are flush left. The paragraph as a whole is centered, like other pictures.
  wrap(a, most) {
    const t = bare(a).of ?? bare(a); // of: a text with several lines, as it was written
    return t.m === "text" ? dress(a, inRows(t, broken(t.s, max(1, most)))) : a;
  }
  // The same for lines that are at most w wide in the picture. Which words fit depends on the typeface and the size, and these
  // can still change, so the text is broken into lines where it is drawn or measured (see fitted).
  wrapIn(a, w, h, at) {
    const t = bare(a).of ?? bare(a);
    return t.m === "text" ? dress(a, { m: "fitted", of: t, w: abs(w), h: h == null ? Infinity : abs(h), at }) : a;
  }
  // A value that is computed when it is used for the first time, as if that was at the beginning of the frame.
  // drawn: a picture, so what moves in it starts to move when it comes. apart: it can be another one in each scene, because it
  // is a picture or depends on the paper, and while a scene changes into the next one both are there.
  once(make, drawn, apart) {
    let one;
    const all = apart && new Map();
    const value = () => {
      value.read = ++this.reads;
      const scene = apart && (this.scene ?? this.current);
      let now = apart ? all.get(scene) : one;
      if (!now) {
        const { k, site, birth, delay, timed, till, asked } = this;
        Object.assign(this, { k: "", site: 0, timed: false, till: Infinity, asked: false }, !drawn && { birth: null, delay: 0 });
        now = one = { v: make(), timed: this.timed, till: this.till, asked: this.asked };
        if (apart) all.set(scene, now);
        Object.assign(this, { k, site, birth, delay, timed, till, asked });
      }
      // What a picture says about its time also holds for what it is used in. Other values are compared (see memory).
      if (drawn && now.timed) (this.timed = true), (this.till = min(this.till, now.till));
      if (now.asked) this.asked = true;
      return now.v;
    };
    value.lazy = true;
    return value;
  }
  // The words that are being said, in lines. soon is the ink of those that haven't been said yet.
  captions(i, most, rows, soon = PALE) {
    const { plan } = this,
      none = this.group([]);
    if (!plan) return none;
    const key = `${most}/${rows}`,
      all = (plan.captions ??= new Map());
    if (!all.has(key)) all.set(key, captions(plan, max(4, most), max(1, round(rows))));
    this.quoted.set(-1); // captions have been asked for
    none.among = all.get(key);
    if (this.wordless) return none;
    const t = this.now % plan.total,
      now = all.get(key).find((c) => t >= c.from && t < c.to);
    if (!now) return none;
    const values = new Map(),
      value = (n) => {
        // The film may be computed after its captions. Then the sentences are those of the frame before.
        const said = this.says?.[n];
        this.quoted.set(n, said);
        return values.get(n) ?? values.set(n, said == null ? [] : filled(plan.shots[n].say.raw, this.colored?.[n] ?? said)).get(n);
      };
    const came = [now.from, Infinity];
    if (now.stretched && this.sheet) this.stretched = { now, most, came };
    let said = 0,
      n = 0,
      word = null; // the letters of the one that is being said
    const shown = now.short ?? now.rows,
      flat = shown.flat(),
      lines = shown.map((row) =>
        row.map((w, k) => {
        const s = (k ? " " : "") + wording(w, w.parts.length > 1 ? value(w.shot) : []),
          long = colorless(s).length,
          next = flat[flat.indexOf(w) + 1];
        if (t >= w.from - 0.02) (said = n + long), (came[1] = w.from - 0.02), (word = next || t < w.to + 0.25 ? [n + (k ? 1 : 0), said] : null);
        n += long;
        return s;
      }).join("")),
      // A caption that comes right after another one takes its place at once.
      alpha = min(1, now.follows ? 1 : (t - now.from) / 0.12, now.joined ? 1 : (now.to - t) / 0.12);
    n = 0;
    // What hasn't been said yet is paler, or it has the color for that.
    const later = ([s, ink, look]) => (typeof soon === "number" ? [s, ink, { ...look, fade: soon * (look?.fade ?? 1) }] : [s, soon, look]),
      rich = lines.map((s) => (s.includes(OPEN) ? this.parted(s) : [[s, null]])),
      block = lines.map((s, j) => {
        const text = curly(colorless(s));
        let at = 0;
        const runs = rich[j].map(([s, ...look]) => [text.slice(at, (at += s.length)), ...look]);
        return { s: text, runs, mixed: mixed(runs) };
      });
    return Object.assign(none, this.group(block.map((line, j) => {
      const from = n,
        up = (lines.length - 1) / 2 - j,
        text = line.s,
        cut = min(text.length, max(0, said - from));
      n += text.length;
      return {
        ...this.leaf("text", i, { ...line, size: 1, em: this.em, font: this.face, ox: 0, oy: up * (LINE / 0.85), line: up, block, align: 0.5, alpha, runs: [...clip(line.runs, 0, cut), ...clip(line.runs, cut, text.length).map(later)] }),
        now: word && word[0] >= from && word[1] <= n ? word.map((x) => x - from) : null,
        came,
        k: `${this.k}/${j}`,
      };
    })));
  }
  // Whether a caption needs other lines, because one with more letters than the program says is wider than the page. Each such
  // caption is measured when it is there for the first time.
  crowded(pic) {
    const { now, most, came } = this.stretched ?? {},
      by = ruling(),
      words = (x) => x.came === came,
      x = now && now.by !== by && leaves(flatten(branch(pic, words) ?? pic)).find(words);
    this.stretched = null;
    if (!x) return false;
    // With a little space at both sides
    const room = (0.93 * this.sheet[0]) / x.size,
      over = (line) => max(0, widthOf({ ...x, s: curly(line.map((w) => w.w).join(" ")), runs: undefined, mixed: false }) - room),
      was = now.short;
    now.by = by;
    now.short = now.rows.some(over) ? divided(now.rows.flat(), most, now.rows.length, over) : null;
    return !!(was || now.short);
  }
  // The first part of a picture, as if it was being drawn by hand.
  draw = (a, t) => ({ m: "draw", a, t: min(1, max(0, t)) });
  // A point that something is placed next to
  spot = (p) => ({ m: "spot", p });

  // ---------------------------------------------------------------- the view
  // What the width of a text depends on
  sheetColor() {
    if (this.sheetOf !== this.theme.paper) (this.sheetOf = this.theme.paper), (this.lying = K.sheetOf(this.theme.paper));
    return this.lying;
  }
  // The place of the next line of a page
  sofar = null;
  setting = () => `${this.em}|${this.face}|${this.sheet}|${this.margin}|${this.linedUp}`;
  // Where an edge of the page is, or the margin at that edge
  side(name) {
    const [w, h] = this.sheet ?? [0, 0],
      [x, y] = this.center();
    return { left: x - w / 2 + this.margin, right: x + w / 2 - this.margin, top: y + h / 2 - this.margin, bottom: y - h / 2 + this.margin }[name];
  }
  // The middle of the page, which isn't (0, 0) if the frame is moved. If something asks for it before the program moves the
  // frame, the program runs again.
  center() {
    if (this.sought && !same(this.sought, this.middle)) this.strayed = true;
    return (this.sought = this.middle);
  }
  // Moves a picture so that its own edges are at these places. Where no edge is named, its origin goes there.
  edged(a, side, x, up, y) {
    const [x0, y0, x1, y1] = boxOf(a);
    if (side === "center") x += this.center()[0];
    if (up === "center") y += this.center()[1];
    return this.at(a, [x - ({ left: x0, right: x1, center: (x0 + x1) / 2 }[side] ?? 0), y - ({ top: y1, bottom: y0, center: (y0 + y1) / 2 }[up] ?? 0)]);
  }
  // title.at(right): a line of the page at this side of it. Elsewhere it is in the middle of that side.
  lineAt(a, side, x) {
    return { ...this.edged(a, side, x, "center", 0), line: a, side, past: x - (side === "center" ? 0 : this.side(side)) };
  }
  // In a frame, the size of text goes by the width of the frame.
  frame(i, w, h, margin = 0, side = "left") {
    this.em = this.letter ?? abs(w) / 20;
    this.sheet = [abs(w), abs(h)];
    this.margin = margin;
    this.linedUp = side;
    this.middle = [0, 0];
    return this.leaf("frame", i, { w: abs(w), h: abs(h) });
  }
  paper(i, c, on = K.readable(c)) {
    this.laid.set(this.scene ?? this.current, { paper: c, ink: on });
    return this.leaf("paper", i, { c, on });
  }
  // The items of a list in boxes. x is the place of the first one, and y that of the row.
  cells(i, strings, x = (1 - strings.length) / 2, y = 0) {
    return this.group(strings.map((s, j) => {
      const k0 = this.k;
      this.k = k0 + "/" + j;
      // The text in a box scales with the box, and is never wider than it.
      const size = min(0.42, 0.74 / wide(s));
      const g = this.group([this.style(this.at0(this.rect(i, 0.9, 0.9), [x + j, y]), { outline: true, fade: 0.5 }), this.at0({ ...this.text(i, s, size), set: true, wide: wide(s) * size }, [x + j, y])]);
      this.k = k0;
      return g;
    }));
  }
  // The rows of a table begin at the same place.
  table(i, rows) {
    const k0 = this.k,
      x = (1 - max(1, ...rows.map((r) => r.length))) / 2;
    const out = rows.map((r, j) => ((this.k = `${k0}/${j}`), this.cells(i, r, x, (rows.length - 1) / 2 - j)));
    this.k = k0;
    return this.group(out);
  }
  // The values of a list of records, each kind in a column below its name
  listing(i, heads, rows) {
    const k0 = this.k,
      // Without a page, a text is as large on the screen as any other. Here it has to scale with the table.
      set = (t) => (this.em ? t : { ...t, set: true, wide: wide(t.s) * t.size }),
      cell = (x, y, s, kind) => ((this.k = `${k0}/${y}/${x}`), kind === "color" && y ? this.ink(this.circle(i, 0.32 * (this.em || 1)), s) : set(this.text(i, s, 1))),
      all = [0, ...rows].flatMap((r, y) => heads.map(([name, kind], x) => (y ? cell(x, y, r[x], kind) : this.fade(cell(x, 0, name), 0.55))));
    this.k = k0;
    return this.grid(all, heads.length, [1.2 * (this.em || 1), 0.4 * (this.em || 1)], "left");
  }
  // Bar number k is at x = k, and its height is the value.
  bars(i, xs, both) {
    const k0 = this.k;
    const seen = new Map();
    const out = xs.map((x, j) => {
      const c = (seen.get(x) || 0) + 1;
      seen.set(x, c);
      this.k = k0 + "/" + x + (c > 1 ? "#" + c : "");
      return this.poly(i, [[j + 0.6, 0], [j + 1.4, 0], [j + 1.4, x], [j + 0.6, x]]);
    });
    this.k = k0;
    return asGraph({ both, free: true, box: this.extent(this.turn(i), [0.6, min(0, ...xs), max(1, xs.length) + 0.4, max(1e-12, ...xs)]), a: this.group(out) });
  }
  at0(a, p) {
    if (a.m === "frame") this.middle = [p[0], p[1]];
    return { m: "xf", a, x: [1, 0, 0, 1, p[0], p[1]], z: p[2] };
  }
  xat = this.at0;
  // These have a point that stays where it is, and it is the origin if there is no other.
  spin = (a, t, c) => ({ m: "xf", a, x: pinned([cos(t), sin(t), -sin(t), cos(t)], c) });
  // Pictures in space (see space.js)
  tilt = (a, by) => ({ m: "tilt", a, by });
  raised = (a, h) => ({ m: "raised", a, h });
  facing = (i, a) => ({ ...this.leaf("facing", i), a });
  shade = (a, dark) => ({ m: "shade", a, dark: min(1, max(0, dark)) });
  ball(i, r) {
    return this.leaf("circle", i, { r: abs(r), fill: true, ball: true });
  }
  // The square that a camera shows is as large as the smaller side of the page.
  half = () => (this.sheet ? min(...this.sheet) / 2 : 1);
  // What the frame shows: left, bottom, right, top
  framed = () => this.sheet && [-1, 1].flatMap((side) => this.sheet.map((d, i) => this.middle[i] + (side * d) / 2));
  seen(i, a, eye) {
    // While a mark is examined, the cameras stay where they were at first (see grab.js).
    if (this.eyes && !this.eyes.has(i)) this.eyes.set(i, eye);
    return this.leaf("seen", i, { a, eye: this.eyes?.get(i) ?? eye, half: this.half(), page: this.sheet ? [...this.sheet, this.middle] : [2, 2] });
  }
  // What a flat camera sees: the point that it looks at is in the middle of the page, and everything is zoom times as large.
  viewed(a, { to, zoom }) {
    const [x, y] = this.center();
    return { m: "xf", a, x: [zoom, 0, 0, zoom, x - zoom * to[0], y - zoom * to[1]] };
  }
  viewedAt = (q, { to, zoom }) => this.center().map((c, i) => c + zoom * (q[i] - to[i]));
  // The place of a point in what the camera sees. A point behind the camera has none.
  spotted(q, eye) {
    const p = spot(camera({ ...eye, from: orbited(eye.from, eye.to, this.orbit) }), q),
      k = this.half();
    return p ? [k * p[0], k * p[1]] : [NaN, NaN];
  }
  lean = (a, t, c) => ({ m: "xf", a, x: pinned([1, 0, tan(t), 1], c) });
  scale = (a, k, ky, c) => ({ m: "xf", a, x: pinned([k, 0, 0, ky ?? k], c) });
  flip = (a, c) => ({ m: "xf", a, x: pinned([-1, 0, 0, 1], c) });
  style = (a, s) => ({ m: "style", a, ...s });
  ink = (a, ink) => ({ m: "style", a: renewed(a, "ink"), ink });
  fade = (a, fade) => ({ m: "style", a, fade: min(1, max(0, fade)) });
  thick = (a, thick) => ({ m: "style", a, thick });
  outline = (a) => ({ m: "style", a, outline: true });
  rimmed = (a, pen, ink = this.theme.ink) => ({ m: "rimmed", a, edge: { pen: abs(pen), ink } });
  // The last two numbers of a dash say whether its ends are round, and at which angle they are cut. A dash without a length is
  // a dot.
  dashed = (a, on, off = on, from = 0, round = !on, slant = 0) => ({ m: "style", a: renewed(a, "dash"), dash: on == null || [abs(on), abs(off), from, +round, slant] });
  pen = (a, pen, tip) => ({ m: "style", a: renewed(a, "pen"), pen: abs(pen), tip: tip == null ? null : abs(tip) });
  tube = (a, r, tip) => ({ ...this.pen(this.outline(a), 2 * r, tip == null ? null : 2 * tip), tube: true });
  glow = (a) => ({ m: "style", a, glow: true });
  loose = (a) => ({ m: "loose", a });
  behind = (a) => ((this.sinking = true), { m: "behind", a });
  // A picture in which what lies behind everything else goes to the back: a page, or what the sentences of a scene show
  sinks = (pic) => (this.sinking ? { m: "group", items: [pic], sinks: true } : pic);
  pixelated = (a) => ({ m: "style", a, sharp: true });
  // These draw a picture as a whole: its shadow, a part of it, or a blurred copy of it.
  // The shadow falls straight down, or to a side.
  lift = (a, h, k = 1) => ({ m: "layer", a, lift: [...(typeof h === "number" ? [0, -max(0, h)] : h), max(0, k)] });
  clip = (a, by) => ({ m: "layer", a, by, page: this.framed() });
  blur = (a, r) => ({ m: "layer", a, blur: abs(r) });
  shutter = (i, a, open, at) => this.leaf("layer", i, { a, shutter: max(0, open), at });
  // A picture that stays the same until the next whole multiple of time, or until something is changed from outside
  pose(i, a, time) {
    if (!(time > 0) || this.glance || this.drawn || this.shift) return a;
    // Outside of a film, the calls of a function are told apart by their order.
    const line = `${i}|${this.site}|${this.k}|${this.within?.start}|${this.asof ?? ""}`,
      before = this.posed.get(line) ?? 0,
      key = `${line}|${before}`,
      { epoch, frameNo } = this,
      nth = floor(this.clock / time + 1e-6),
      last = this.poses.get(key);
    this.posed.set(line, before + 1);
    // A frame may run the program again, once it is known since when its things are there. Then only the last picture is right.
    if (last?.nth === nth && last.epoch === epoch && last.frameNo !== frameNo) return last.a;
    this.poses.set(key, { nth, epoch, frameNo, a });
    return a;
  }
  // A color or an opacity that is computed for each point of a picture
  fill = (a, by) => ({ m: "fill", a: renewed(a, "ink"), by });
  mask = (a, by) => ({ m: "layer", a, mask: by });
  fit(a, w, h) {
    return { m: "fit", a, w: abs(w), h: h == null ? null : abs(h) };
  }
  atMost = (a, w, h) => ({ ...this.fit(a, w, h), most: true });
  place(a, ref, dx, dy, gap = null, side) {
    return { m: "place", a, ref, dx, dy, gap, side };
  }
  grid(items, columns, gap, side, at) {
    if (!(round(columns) >= 1)) throw new Fault("A grid needs at least one column.", at, "The first number is how many columns it has, as in grid(3).");
    return kept({ m: "row", items, gap, columns: round(columns), side });
  }
  row(pics, gap, down, side) {
    // column { title; button.at(right) }
    if (down) pics = pics.map((p) => ((q) => (q ? { ...q.line, across: q.side } : p))(lineOf(p)));
    // A column that contains only text is set as lines of text.
    const lines = !!down && pics.length > 0 && pics.every((p) => bare(p).m === "text");
    if (lines && !this.em) return this.stack(pics, gap ?? 0);
    return kept({ m: "row", items: pics, gap: lines ? (gap ?? 0) : gap, down, lines, side });
  }
  // The lines of a page: those without a position stand below each other, from the top left, and captions at the bottom.
  // What the lines of a scene leave free is there for those of its shots. ends: the cues of those that leave at a word
  page(items, kinds, ends = {}) {
    let { y, spots, taken = [] } = this.sofar ?? { y: this.side("top") };
    taken = [...taken]; // where each line ends, and when it leaves
    const free = kinds.map((k) => k & 3);
    const gap = this.margin / 2;
    spots = new Map(spots); // how far each line was moved, by its picture
    const move = (p, by) => {
      for (let x = p; x; x = DRESS.has(x.m) && x.a) spots.set(x, by);
      return this.at(p, by);
    };
    const wide = this.side("right") - this.side("left");
    const put = (p) => {
      let { line = p, side = this.linedUp, past = 0 } = lineOf(p) ?? {},
        [x0, y0, x1, y1] = boxOf(line);
      if (x1 <= x0 && y1 <= y0) return p;
      if (x1 - x0 > wide - abs(past) + 0.01) [x0, y0, x1, y1] = boxOf((line = this.narrow(line, wide - abs(past))));
      const by = [past + { left: this.side("left") - x0, right: this.side("right") - x1, center: this.center()[0] - (x0 + x1) / 2 }[side], y - y1];
      // A part of title.at(left) is known by the whole title.at(left), which has gone to its side already.
      for (let x = p; line !== p && x; x = DRESS.has(x.m) && x.a) spots.set(x, bare(p).x ? by.map((d, i) => d - bare(p).x[4 + i]) : by);
      // An empty text takes no room. It can turn into one with words.
      if (bare(line).s !== "") y -= y1 - y0 + gap;
      return move(line, by);
    };
    const low = (p) => (([x0, y0, x1]) => move(p, [this.center()[0] - (x0 + x1) / 2, this.side("bottom") - y0]))(boxOf(p)),
      each = (p, f) => (DRESS.has(p.m) && bare(p).many ? { ...p, a: each(p.a, f) } : p.many ? { ...p, items: p.items.map(f) } : f(p)),
      // 1: it has no position of its own.  2: captions.  3: one case of a function has one and another doesn't.  With 4 more,
      // it goes with the first word, and the lines below it don't leave room for it.
      lay = (p, i) => (free[i] === 2 ? low(p) : free[i] === 1 || (free[i] && homeless(p)) ? each(p, put) : p),
      // The lines of a block go on below those before it, and the next ones below them.
      block = (make) => {
        this.sofar = { y, spots };
        const p = make();
        ({ y, spots } = this.sofar);
        return p;
      },
      // Lines of later sentences can have the place of this one when it has left. from: where it began
      took = (i, from) => y !== from && taken.push({ y, till: this.plan?.enters.get(ends[i]) ?? Infinity }),
      // A part of a text goes where the text is, so the texts come first.
      out = items.map((p, i) => {
        const from = y,
          laid = typeof p === "function" ? block(p) : free[i] && isPart(p) ? null : lay(p, i);
        if (kinds[i] & 4) y = from;
        took(i, from);
        return laid;
      }),
      home = (i) => (p) => ((by) => (by ? this.at(p, by) : lay(p, i)))(spotOf(spots, wholeOf(p)));
    for (const [i, p] of items.entries()) {
      const from = y;
      out[i] ??= each(p, home(i));
      took(i, from);
    }
    this.sofar = { y, spots, taken };
    return this.group(out);
  }
  // A text that is too long for the page goes on in the next line, also in a column.
  narrow(p, w) {
    if (DRESS.has(p.m) && p.m !== "boxed") return { ...p, a: this.narrow(p.a, w) };
    if (p.m === "row" && p.down) return { ...p, items: p.items.map((x) => this.narrow(x, w)) };
    return p.m === "text" || p.of?.m === "text" ? this.wrapIn(p, w) : p;
  }
  // Text and numbers without a position are stacked.
  stack(items, gap = 0) {
    const word = items.map(bare);
    if (this.em) return { m: "row", items, gap: word.every((w) => w.m === "text") ? gap : 1.1 * this.em, down: true, lines: true };
    if (word.every((w) => w.m === "text")) {
      // Labels have a fixed size on screen, so the distance between lines is measured in letters and not in the
      // units of the picture.
      const tall = word.map((w) => 1.36 * w.size + gap);
      let y = tall.reduce((a, b) => a + b, 0) / 2;
      return this.group(items.map((p, i) => {
        y -= tall[i];
        return dress(p, { oy: (y + tall[i] / 2) / (0.85 * word[i].size) });
      }));
    }
    return { m: "row", items: items.map((p, i) => (word[i].m === "text" ? dress(p, { set: true, wide: widthOf({ ...word[i], ...face(p) }) * word[i].size }) : p)), gap: 1.1, down: true, left: true };
  }
  // These two are for slopes: through a flow, and with respect to the moment.
  followed(spec) {
    return new Followed(this, spec);
  }
  askAlong(flow, t) {
    return askAlong(this.tape, flow, t);
  }
  // The past doesn't change, so a trail only computes what is new since the last frame. A function that draws
  // a trail is written inline at each call, so each call has its own key. If the trail was given a function of
  // the time since each moment, ago is 1. If that function also depends on earlier values, ago is 2, and
  // nothing can be kept from one frame to the next.
  trail(i, call, f, last, ago) {
    const key = `${call}|${this.k}|${this.asof ?? ""}`;
    const set = (this.touched = new Set()),
      cast = (this.cast = { list: [], read: new Set(), playing: false, steady: false, at: 0 });
    const head = ago ? f()(0) : f();
    this.touched = null;
    const flows = [...cast.read],
      born = min(...flows.map((g) => this.now - g.from));
    cast.playing = true;
    // If the path also depends on a flow, a dial that is held counts as a plain number.
    cast.steady = flows.length > 0 || [...set].some((c) => c.mode === "open");
    let span = last;
    if (!span) {
      span = born;
      for (const c of set) {
        if (flows.length && c.mode !== "open") continue;
        if (c.film) span = min(span, c.dur * c.film(0));
        else if (c.mode === "open") span = min(span, c.held ?? this.clock - c.start);
        else {
          const u = c.held != null ? c.held * c.dur : this.elapsed(c);
          span = min(span, c.mode === "swing" ? (u > c.dur ? 0 : u) : min(u, c.dur));
        }
      }
      if (span === Infinity) span = min(this.now, 30);
      span = min(span, flows.length ? 30 : 90);
    } else if (!set.size || flows.length) span = min(span, this.now, born);
    // To find out how far it goes, 40 points are enough.
    const step = this.glance ? max(span / 40, 1 / 60) : span > 20 ? 1 / 30 : span > 6 || !last ? 1 / 60 : 1 / 120;
    const from = Math.ceil((this.clock - span) / step),
      to = Math.ceil(this.clock / step) - 1;
    let c = this.trails.get(key);
    const known = c && c.epoch === this.epoch && c.step === step && from >= c.from && to >= c.to && from <= c.to + 1 && c.past.length === flows.length && c.past.every(([g, v], j) => g === flows[j] && v === g.version);
    if (!known) this.trails.set(key, (c = { epoch: this.epoch, step, from, to: from - 1, pts: [], past: flows.map((g) => [g, g.version]) }));
    for (const g of flows) g.room = max(g.room, Math.ceil((span + 1) * FPS));
    while (c.to < to) (cast.at = 0), ++c.to, c.pts.push(ago > 1 ? c.to : this.at(c.to * step - this.clock, f));
    if (from > c.from) c.pts.splice(0, from - c.from), (c.from = from);
    c.seen = this.frameNo;
    const since = (j) => this.clock - (c.from + j) * step;
    const pts = !ago ? c.pts.slice() : ago > 1 ? c.pts.map((_, j) => ((cast.at = 0), this.at(-since(j), () => f()(since(j))))) : c.pts.map((g, j) => g(since(j)));
    this.cast = null;
    pts.push(head);
    const fades = !!last || !set.size || flows.length > 0;
    // Where an event moved the point, the path has a gap.
    const cuts = [...new Set(flows.flatMap((g) => g.cuts.map((q) => Math.ceil((g.from + (q - HAIR) / FPS) / step) - c.from)))].filter((j) => j > 0 && j < pts.length).sort((a, b) => a - b);
    if (!cuts.length) return this.leaf("path", i, { pts, closed: false, fill: false, trail: fades });
    const ends = [0, ...cuts, pts.length];
    return this.group(cuts.concat(0).map((_, n) => ({ ...this.leaf("path", i, { pts: pts.slice(ends[n], ends[n + 1]), closed: false, fill: false, trail: fades && [ends[n] / pts.length, ends[n + 1] / pts.length] }), k: this.k + "~" + n })).filter((l) => l.pts.length > 1));
  }
  paint(i, shader, u, fields, ball) {
    return this.leaf("gpu", i, { shader, u, fields: fields.map(paced), ball });
  }
  view(i, shader, u, fields, from, to, zoom, fn) {
    return this.leaf("gpu", i, { shader, u, fields: fields.map(paced), cam: { from, to, zoom, fn } });
  }
  // f is given the time of the program, and in a film the time since the picture came that the sound is in. Without f this is a
  // recording. more: how loud and how high it is, and what it is like. passage: how it comes and goes, see come and leave
  sound(i, f, wide, { about, key, ...more } = {}, music = false) {
    const { plan, clock } = this;
    return this.leaf("sound", i, { f, wide, ...more, ...(about != null && { about: colorless(about) }), ...(key != null && { key: colorless(key) }), ...(music && { music }), start: plan && clock - (clock % plan.total) + (this.came(i) ?? 0), room: [this.middle?.[0] ?? 0, (this.sheet?.[0] ?? 16) / 2], passage: this.passage });
  }
  voice = ({ about, mood, ...more }) => ({ ...(about != null && { about: colorless(about) }), ...more, ...(mood != null && { mood: colorless(mood) }) });
  // A list as a texture, in rows of 2048. A list that never changes is packed once.
  pack(xs, wide, f, firm) {
    if (firm) {
      const was = (this.packs ??= new WeakMap()).get(xs);
      if (was) return was;
    }
    const n = max(1, xs.length * wide),
      w = min(n, 2048),
      h = ceil(n / w),
      data = new Float32Array(w * h * 4);
    xs.forEach((x, i) => data.set(f(x), i * wide * 4));
    const out = { data, w, h, n: xs.length };
    if (firm) this.packs.set(xs, out);
    return out;
  }
  measure(pic, what) {
    return measure(pic, what);
  }
  // A measure that is taken when something asks for it, and only once (see ahead in check.js)
  gauge(pic, what) {
    let found;
    const value = () => ((value.read = ++this.reads), (found ??= measure(pic, what)));
    value.lazy = true;
    return value;
  }
  boundsOf(pic) {
    return bounds(flatten(pic));
  }

  // ---------------------------------------------------------------- film
  // The pictures of the film with the values that its names had just before some time. Whatever else moves in them goes on.
  as(asof) {
    const was = { ...this },
      film = {};
    Object.assign(this, { asof, past: film, checks: new Map(), scene: undefined, within: null, birth: null, ways: null, delay: 0 });
    try {
      this.program.run();
    } finally {
      for (const k of ["asof", "past", "checks", "scene", "within", "birth", "ways", "delay", "k", "site", "sofar"]) this[k] = was[k];
    }
    return { ...film, asof, lines: {}, shot: this.plan.shots.findLastIndex((s) => s.start < asof) };
  }
  // ways: how pictures come and go in the film that don't say so themselves. A scene can have ways of its own.
  // sound: what is heard in all of the film, and how its narrator speaks. Scenes and shots can have both, too.
  film(scenes, under, over, ways, sound) {
    const { plan } = this,
      shots = scenes.flatMap((s) => s.shots),
      t = this.now % plan.total;
    if (this.past) return Object.assign(this.past, { scenes, shots, under, over }), this.group([]);
    this.script = { scenes, shots, sound };
    const before = this.says ? this.told : -Infinity;
    let again = false;
    this.says = shots.map((s) => colorless(s.say));
    this.colored = shots.map((s) => s.say);
    this.headings = scenes.map((s) => s.title && colorless(s.title)); // the titles that have values in them
    if (plan.scenes?.some(({ title }, k) => this.headings[k] && this.headings[k] !== title)) (plan.scenes = null), (again = true);
    this.told = t;
    // Captions are divided by the numbers that stay the same as they are written.
    const known = shots.map((s) => s.known?.map((x) => x && colorless(x)));
    if (known.some((k, i) => k?.some((x, j) => x !== plan.shots[i].known?.[j]))) {
      known.forEach((k, i) => (plan.shots[i].known = k));
      plan.captions = null;
      again ||= this.quoted.size > 0;
    }
    // After a jump, captions with numbers are computed again.
    this.late = again || !(t - before >= 0 && t - before < 0.2) && [...this.quoted].some(([n, s]) => n >= 0 && s !== this.says[n]);
    let i = plan.shots.findIndex((s) => t < s.start + s.dur);
    if (i < 0) i = shots.length - 1;
    if (!this.drawn) this.shot = i;
    let n = 0,
      from = 0;
    while (i >= from + scenes[n].shots.length) from += scenes[n++].shots.length;
    this.current = n;
    // A shot that has only words keeps the picture before it, if that is in the same scene.
    const last = (from, i) => {
      while (i >= from && !shots[i].pic) i--;
      return i;
    };
    // The film with the values that its names have now, and as it was just before some of them changed. lines: where the lines
    // of a page go on, below those of each scene and of the whole film that are still there with a shot
    const today = { scenes, shots, under, over, asof: null, lines: {}, shot: Infinity },
      earlier = new Map(),
      prior = (at) => earlier.get(at) ?? earlier.set(at, this.as(at)).get(at);
    // Until a change is over, the picture with the old value of a name turns into the one with the new value. part: finds the
    // picture in the film at some time. The changes after since and before until count. now: the film after all of them
    const changing = (part, draw, since, until, now, [come, go] = []) => {
      const turns = this.drawn ? [] : (part(now)?.turns ?? []).map((id) => plan.turns.get(id)).filter((x) => x.at > since),
        done = turns.filter((x) => x.at <= t && x.at < until),
        at = max(...done.map((x) => x.at)),
        most = max(...done.filter((x) => x.at === at).map((x) => x.takes)),
        // It is over before the next one begins.
        takes = most && min(long(come, go, most), ...turns.filter((x) => x.at > at).map((x) => x.at - at));
      if (!done.length || t - at >= takes) return draw(now);
      const old = draw(prior(at));
      return turning(old, draw(now), come, go, takes, t - at);
    };
    const seen = (n, from, i, now = today, until = Infinity) => ((j) => (j < from ? null : () => changing((F) => F.shots[j].pic, (F) => inside(F, n, F.shots[j].pic, j, min(i, F.shot), from)(), plan.shots[j].start, until, now, waysOf(scenes[n]))))(last(from, i));
    // What is there during a whole scene. Its first sentence is a part of its beginning.
    const steady = (n, from, i, now = today, until = Infinity) => scenes[n].under && (() => changing((F) => F.scenes[n].under, (F) => inside(F, n, F.scenes[n].under, from, min(i, F.shot), from)(), plan.shots[from].start, until, now, waysOf(scenes[n])));
    // The shot whose picture this one turns into: the next one of the scene, or the first one of a scene that comes by mix
    const next = (n, from, i) => {
      const to = from + scenes[n].shots.length,
        j = i < 0 ? -1 : shots.findIndex((s, j) => j > i && j < to && s.pic);
      return j > 0 ? [from, j] : scenes[n + 1]?.mixes ? [to, to] : null;
    };
    const below = (from, i) => from && { ...from, y: from.taken.reduce((y, { y: low, till }) => (till > plan.shots[i].start + 0.001 ? min(y, low) : y), this.side("top")) };
    // What is there in each shot when its pictures come, and when the rest came. till: it is known up to this time
    const during = (i, from) => ((plan.during ??= [])[i] ??= (({ start, dur }) => ({ first: new Set(), later: new Map(), from: start + min(ARRIVE, dur / 2), to: start + dur, till: 0, prior: i > from ? [from, i - 1] : null }))(plan.shots[i]));
    // What is drawn in here comes with shot i, unless it was there before that. now: the shot that is being said. from: the
    // first shot of the scene
    const inside = (F, n, pic, i, now, from) => () => {
      const { lines } = F,
        ground = F.scenes[n].under;
      if (F !== today) {
        // The lines above it are needed to know its place.
        if (!lines.film) for (const pic of [F.under, F.over]) if (pic) always(F, pic)();
        if (ground && ground !== pic && !lines[n]) inside(F, n, ground, from, now, from)();
      }
      const was = [this.scene, this.within, this.birth, this.ways, this.asof];
      this.asof = F.asof;
      this.ways = scenes[n].ways;
      this.sofar = below(lines[n] ?? lines.film, i - (F.shots[i].pic === pic ? (F.shots[i].since ?? 0) : 0));
      this.scene = n;
      // anew: when something new comes in the picture of an earlier sentence, because a name has another value
      const [start, anew] = [i, now].map((i) => plan.shots[i].start + ARRIVE);
      this.within = { start, anew, shown: during(now, from), next: plan.parting && next(n, from, pic === ground ? -1 : i) };
      this.birth = null;
      const p = pic();
      [this.scene, this.within, this.birth, this.ways, this.asof] = was;
      if (pic === ground) lines[n] = this.sofar;
      return p;
    };
    const all = (...pics) => this.group(pics.filter(Boolean).map((p) => (typeof p === "function" ? p() : p))),
      // What the sentences show lies on what stands above them, also if it is behind everything else.
      low = (pic) => pic && (() => this.sinks(pic())),
      gone = this.drawn ? Infinity : t - plan.shots[i].start, // when a shot is looked at, only that one counts
      // Something in the old picture can take longer to leave than the new picture to come. How long is known afterwards.
      left = (plan.left ??= []), // when everything has left, for each shot
      lasts = (takes) => gone < takes || (plan.parting && !this.drawn && gone < (left[i] ?? Infinity)),
      parting = (pic) => {
        const { unknown } = this;
        this.going = 0;
        const p = pic();
        if (this.unknown === unknown) left[i] = this.going; // or else the next picture has to be looked at first
        return p;
      };
    // The ways of a scene for what comes and goes, and how long a change takes with them
    const waysOf = ({ ways: [come, go] = [] } = {}) => [come && { ...come, takes: come.takes ?? ENTER }, go && { wait: 0, ...go, takes: go.takes ?? LEAVE }],
      long = (come, go, most) => max(most, come ? ARRIVE + come.takes : 0, go ? go.wait + go.takes : 0),
      // One picture on its way to the next. The ways are for the lines that only one of them has.
      turning = (a, b, come, go, takes, past = gone) => ({
        m: "morph", a, b, t: min(1, past / (takes ?? BLEND)), takes, film: true, sheet: this.sheet,
        come: come && onItsWay(b, come, come.takes ? (past - ARRIVE) / come.takes : 1, takes),
        go: go && onItsWay(a, go, go.takes ? 1 - (past - go.wait) / go.takes : +(past < go.wait), takes),
      });
    // A picture turns into the next one. Between two scenes the first one fades out, and then the second one fades in.
    const picture = () => {
      const { start } = plan.shots[i],
        now = seen(n, from, i),
        // What belongs to the sentence before this one doesn't know the changes since then.
        then = [...plan.turns.values()].some((x) => x.at >= start && x.at <= t) ? () => [prior(start), start] : () => [];
      if (i === from) {
        const pic = all(steady(n, from, i), low(now)),
          { by, mixes, takes = mixes ? BLEND : CUT } = scenes[n],
          [[come], [, go]] = [scenes[n], scenes[n - 1]].map(waysOf),
          most = long(come, go, takes);
        if (!n || !(mixes ? lasts(most) : gone < takes)) return pic;
        const first = from - scenes[n - 1].shots.length,
          old = parting(() => all(steady(n - 1, first, i - 1, ...then()), low(seen(n - 1, first, i - 1, ...then())))),
          // A scene without a paper is on the one of the page. These are copies, because #paper means the paper that is there.
          plain = { m: "paper", c: [...this.theme.paper], on: [...this.theme.ink] },
          sheet = (a, next) => ({ m: "sheet", a: all(base, a), next, plain });
        if (mixes) return lasts(most) ? turning(old, pic, come, go, takes) : pic;
        return by ? { m: "change", a: by(sheet(old), sheet(pic, true), gone / takes), scenes: [old, pic], under: all(base), size: () => this.sheet } : { m: "cut", a: old, b: pic, t: gone / takes };
      }
      // The first picture of a scene comes in like the others if there were only words before it.
      const [come, go] = waysOf(scenes[n]),
        takes = long(come, go, BLEND),
        was = shots[i].pic && lasts(takes) ? (seen(n, from, i - 1, ...then()) ?? (() => this.group([]))) : null,
        ground = steady(n, from, i)?.(), // comes first, because the lines of the shot go on below it
        old = was && parting(was);
      return all(ground, low(old && lasts(takes) ? () => turning(old, now(), come, go) : now));
    };
    // What is drawn before and after the scenes is there from the beginning.
    const top = this.sofar, // how far the page is filled above the film
      always = (F, pic) => () => {
        const was = this.asof,
          { lines } = F;
        if (pic !== F.under && F.under && !lines.under) always(F, F.under)();
        this.sofar = pic === F.under ? top : (lines.under ?? top);
        this.asof = F.asof;
        this.within = { start: 0 };
        this.ways = ways;
        const p = pic();
        this.within = this.ways = null;
        this.asof = was;
        lines.film = this.sofar;
        if (pic === F.under) lines.under = lines.film;
        return p;
      };
    // What is only heard, if somebody listens. It goes on in later sentences and scenes, so this is all of it up to now and that of
    // the next sentence, because a sound is computed ahead of the picture.
    const heard = () => {
      const was = [this.scene, this.within, this.birth, this.ways],
        begin = (k) => plan.shots[k]?.start,
        lines = (make, start, next, end) => ((this.within = { start, anew: start, sounds: { next, end } }), (this.birth = null), make()),
        all = [sound?.heard && lines(sound.heard, 0)];
      this.ways = null;
      let from = 0;
      scenes.forEach((s, n) => {
        const to = from + s.shots.length;
        this.scene = n;
        if (s.heard && from <= i + 1) all.push(lines(s.heard, begin(from), begin(from + 1), begin(to)));
        s.shots.forEach((x, k) => x.heard && from + k <= i + 1 && all.push(lines(x.heard, begin(from + k) + ARRIVE, begin(from + k + 1), begin(to))));
        from = to;
      });
      [this.scene, this.within, this.birth, this.ways] = was;
      return this.group(all.filter(Boolean));
    };
    // In this order, because the lines of a page go on below those that are there for the whole film
    const base = under && changing((F) => F.under, (F) => always(F, F.under)(), 0, Infinity, today, waysOf({ ways })),
      above = over && changing((F) => F.over, (F) => always(F, F.over)(), 0, Infinity, today, waysOf({ ways })),
      now = picture();
    return all(base, now, above && now.m === "change" ? { m: "upon", a: above } : above, this.ears && !this.drawn && heard());
  }
  // How a sentence is spoken: as its speaker does it, if its scene and the sentence itself don't say something else. usual: only
  // what its speaker always does
  manners(k, usual = false) {
    const { scenes, shots, sound } = this.script,
      { who, voice } = shots[k];
    return { ...(who ? who() : sound?.voice?.()), ...(!usual && { ...scenes[this.plan.shots[k].scene].voice?.(), ...voice?.() }) };
  }
  // The motion of a picture that comes or goes, which is that of its film if it has none of its own
  manner(own, nth) {
    const all = !own.how && this.ways?.[nth];
    return all ? { ...all, takes: own.takes ?? all.takes } : own;
  }
  // A picture that comes: at a word, or with what it is in. how is a function that draws it on the way, and with every, its
  // parts come one after the other. make draws the picture itself. What moves in it starts to move when it comes.
  // of: the function that draws it, by which it is known. joins: it is an item of a loop that comes by this motion
  come(id, make, { cue, of, wait = 0, every = 0, turn, joins, ...own }) {
    let { how, soft, takes = ENTER } = this.manner(own, 0);
    const { plan, within } = this,
      key = `${of ? this.placed(...of) : `${id}|${this.site}`}|${this.k}`,
      counts = turn?.[0] ?? new Map(),
      // Those that come together come one after the other. What was there before doesn't count.
      nth = (from) => ((n) => (counts.set(from, n + 1), n))(counts.get(from) ?? 0);
    // What comes by cut doesn't wait until the old picture has left.
    if (within && !cue && !takes) this.within = { ...within, start: max(0, within.start - ARRIVE), anew: max(0, within.anew - ARRIVE) };
    const { birth, delay, onset } = this;
    if (joins) this.birth = null;
    const from = cue ? plan?.enters.get(id) : plan ? this.born(key) : 0;
    this.birth = birth;
    this.stays(Infinity);
    // What was in the loop when it came doesn't come on its own.
    if (from == null || (joins && from <= onset)) return make();
    if (turn) wait += turn[1] * nth(from);
    const start = from + (this.birth == null ? this.delay : 0) + wait,
      past = (plan ? this.now % plan.total : this.now) - start;
    // When its parts came. One that a picture gets later has come at its own time. If the picture was there before and did not
    // come in parts then, all of them came with it. late: how much later than the whole picture a part comes
    const anew = this.within?.anew,
      since = (n) => (cue ? (this.drawn?.set(`${key}#${n}`, from), from) : plan ? this.born(`${key}#${n}`) : from),
      together = every && since("") === anew && from < anew,
      lates = [],
      late = (n) => {
        const was = this.birth;
        this.birth = birth;
        while (lates.length <= n) {
          const at = since(lates.length),
            own = together && at === anew ? from : at;
          lates.push(own - from + every * nth(own));
        }
        this.birth = was;
        return lates[n];
      };
    if (cue || wait || joins || !of) this.birth = start;
    this.delay = 0;
    this.onset = start;
    const { passage } = this;
    if (this.ears) this.passage = { ...passage, comes: id, in: own.how && takes };
    const a = make(every && { n: 0, comes: (n) => start + late(n) });
    Object.assign(this, { birth, delay, onset, passage });
    if (!own.how && takes && isGround(a)) how = null;
    const at = (p, late) => {
        const t = takes ? min(1, max(0, (past - late) / takes)) : +(past >= late),
          hears = this.ears;
        this.stays(t <= 0 ? late - past : t < 1 ? 0 : Infinity);
        if (how && t > 0) return { m: "enter", a: t < 1 ? how(p, soft ? ease(t) : t) : p, t: 1, own: true, whole: p, page: this.framed() };
        // A sound is known before it begins, because it is computed ahead of the picture.
        return { m: "enter", a: hears && how ? how(p, 1e-6) : p, t, own: true, sheet: this.sheet, hears };
      };
    let n = 0;
    const all = every ? inTurn(a, (p) => at(p, late(n++))) : at(a, 0);
    this.within = within;
    return all;
  }
  // One of the parts that come one after the other. What moves in it starts to move when it comes.
  itsTurn(all, make) {
    if (!all) return make();
    const { birth, onset } = this;
    this.birth = this.onset = all.comes(all.n);
    const a = make();
    all.n += loopIn(Array.isArray(a) ? this.many(a) : a)?.items.length ?? 1; // in the same way as inTurn
    Object.assign(this, { birth, onset });
    return a;
  }
  cut = (a, t) => this.fade(a, t > 0 ? 1 : 0);
  // Outside of the frame at one of its sides, as far as the frame is wide or high
  outside(side, name, at) {
    if (!this.sheet) throw new Fault(`${name} moves by the size of the frame, and this program has none.`, at, "Begin with one, for example frame(16, 9).");
    const [w, h] = this.sheet;
    return { left: [-w, 0], right: [w, 0], top: [0, h], bottom: [0, -h] }[side];
  }
  // The new page comes from one side of the frame and pushes the old one out at the other. The shutter is open while they
  // move, so that nothing on them flickers, and closes as they come to rest.
  push(i, a, b, t, from, at) {
    const [x, y] = this.outside(from, "push", at),
      page = this.poly(i, framing(this.framed())),
      k = min(1, max(0, t)),
      pages = this.group([this.clip(a, page), this.at(this.clip(b, page), [x, y])]);
    return this.shutter(i, this.at(pages, [-x * ease(k), -y * ease(k)]), 0.25 * (1 - k), at);
  }
  // A picture that comes from outside of the frame. What is on the page of a scene is blurred while the page moves.
  slide(i, a, t, from, at) {
    const [x, y] = this.outside(from, "slide", at),
      left = 1 - min(1, max(0, t)),
      moved = this.at(a, [x * left ** 3, y * left ** 3]);
    return isPage(a) ? this.leaf("layer", i, { a: moved, shutter: 0.1 * left, onPages: true, at }) : moved;
  }
  // The library's other ways to come. t goes from 0 to 1, and the movement is part of the way.
  pop = (a, t) => ({ m: "enter", a, t, way: "pop" });
  land = (a, t) => ({ m: "enter", a, t, way: "land" });
  grow = (a, t, from) => ({ m: "enter", a, t, way: "grow", from });
  wipe = (a, t, from) => ({ m: "enter", a, t, way: "wipe", from });
  rise = (a, t) => ({ m: "enter", a, t, way: "rise", far: this.em && 0.8 * this.em });
  // A picture that goes at a word, or when the next picture comes, if that doesn't show it any more. With every, its parts
  // go one after the other.
  leave(make, id, { next, end, of, wait = 0, every = 0, ...own }) {
    let { how, soft, takes = LEAVE } = this.manner(own, 1);
    this.stays(Infinity);
    const { sounds } = this.within ?? {}; // about what is only heard: when the next sentence begins, and the next scene
    let at = this.plan?.enters.get(id),
      a = null,
      n = 0;
    if (sounds && (next || end)) at = (next ? sounds.next : sounds.end) ?? this.plan.total - takes;
    else if (next) {
      const { plan, within } = this,
        key = `${of ? this.placed(...of) : `${id}|${this.site}`}|${this.k}`,
        [from, to] = within?.next || [];
      if (this.drawn) return this.born(key, false), make();
      if (to == null) return make();
      const { start, dur } = plan.shots[to],
        { drawn } = plan;
      if (every) inTurn((a = make()), (p) => (n++, p));
      const last = wait + takes + every * max(0, n - 1),
        less = min(1, dur / max(0.01, last)); // It has to be gone before the picture after that.
      (wait *= less), (takes *= less), (every *= less);
      const left = start + min(0, wait) - (this.now % plan.total);
      if (left > 0) return this.stays(left), a ?? make();
      if (!drawn?.[to]) return (this.unknown = [from, to, ...(this.unknown ?? [])]), this.stays(0), a ?? make();
      if (drawn[to].has(key)) return a ?? make();
      this.going = max(this.going ?? 0, last * less);
      at = start;
    }
    const past = at == null ? -1 : (this.now % this.plan.total) - at - wait,
      { drawn, passage } = this;
    // Of several ends, the first one counts.
    if (this.ears && at != null && !(passage?.until <= at + wait)) this.passage = { ...passage, goes: id, until: at + wait, out: takes };
    // What has gone isn't there any more, so if the next sentence shows it, it comes again.
    if (past >= takes) this.drawn = null;
    a ??= make();
    Object.assign(this, { drawn, passage });
    if (!own.how && takes && isGround(a)) how = null;
    const one = (a, past) => {
      if (at != null && past < takes) this.stays(max(0, -past));
      if (past < 0 || (past === 0 && takes)) return next ? { m: "enter", a, t: 1, gone: true } : a;
      const t = takes && max(0, 1 - past / takes);
      return how && t > 0 ? { m: "enter", a: how(a, soft ? ease(t) : t), t: 1, whole: a, page: this.framed(), gone: next } : { m: "enter", a, goes: true, t, gone: next };
    };
    if (!every) return one(a, past);
    n = 0;
    return inTurn(a, (p) => one(p, past - every * n++));
  }
  // The words of a text appear when they are said. One that isn't in the narration comes with the next one that is.
  spoken(a, id, later = 0) {
    const { plan } = this,
      now = (this.now % (plan?.total ?? 1)) - later,
      scenes = plan?.speaks.get(id),
      range = scenes?.get(this.scene) ?? scenes?.values().next().value,
      // It is the same until the next of these times.
      changes = (...times) => times.forEach((t) => this.stays(now < t ? t - now : Infinity));
    this.stays(Infinity);
    if (!range) return a;
    const texts = [];
    parts(a, (p) => (lettersOf(p) != null && texts.push([...lettersOf(p).matchAll(/\S+/g)]), p));
    const words = texts.flat().map((m) => clean(m[0])),
      key = range + " " + words.join(" "),
      known = (plan.followed ??= new Map());
    if (known.size > 2000) known.clear();
    if (!known.has(key)) known.set(key, follow(words, plan.heard, ...range));
    const places = known.get(key);
    let n = 0,
      k = range[0];
    return parts(a, (p) => {
      if (lettersOf(p) == null) return p;
      const at = [];
      let saying = null, // the letters of the word that is being said
        began = Infinity;
      for (const m of texts.shift()) {
        const j = places[n++];
        at.push(j < 0 ? null : plan.heard[j][1]);
        if (j < 0) continue;
        k = j + 1;
        // A word is the current one until the next one starts, or until the narrator has been silent for a moment.
        const [, from, end] = plan.heard[j],
          to = min(end + 0.25, plan.heard[k]?.[1] ?? Infinity);
        changes(from, to);
        if (now >= from && now < to) (saying = [m.index, m.index + m[0].length]), (began = from + later);
      }
      const last = at.findLast((t) => t != null) ?? plan.heard[k]?.[1] ?? 0,
        // None of it was said before the sentence that is being said now.
        start = plan.shots[this.shot]?.start - ARRIVE,
        yet = at.find((t) => t != null) >= start;
      for (let i = at.length - 1, next = last; i >= 0; i--) next = at[i] ??= next;
      changes(...at);
      if (at.some((t) => now >= t && now < t + RISE)) this.stays(0);
      const said = at.some((t) => now < t + RISE) && { said: at.map((t) => min(1, max(0, (now - t) / RISE))) },
        heard = at.map((t) => t + later);
      return { ...p, ...(p.m === "text" && { now: saying, came: [heard[0] ?? Infinity, began], heard, yet, start: start + later }), ...said };
    });
  }

  // ---------------------------------------------------------------- why
  see(id, v, t) {
    const { seen } = this.call;
    const had = seen.get(id);
    had ? had.push([v, t]) : seen.set(id, [[v, t]]);
  }
  chose(i) {
    this.call.clause = i;
  }
  enter(node, def, args, t, run) {
    const up = this.call;
    if (++this.calls > 2e4) throw new Fault("This call has too many steps to show.", null, "Try it with smaller inputs.");
    const c = (this.call = { node, def, args, seen: new Map(), kids: [], clause: 0, depth: up.depth + 1 });
    up.kids.push(c);
    c.result = [run(), t];
    this.call = up;
    return c.result[0];
  }
  trace(run) {
    const was = this.call;
    this.calls = 0;
    const root = (this.call = { node: null, def: null, args: [], seen: new Map(), kids: [], depth: -1 });
    root.value = run();
    this.call = was;
    return root;
  }
  why(id, node, dyn, run) {
    let c = this.cache.get("why" + id);
    // An explanation is kept until something that it could depend on changes.
    const sig = dyn ? [...this.dials.entries()].filter(([k]) => k !== id).map(([, d]) => d.value).join() + (this.flows.size || this.plan ? "|" + this.clock : "") + this.mouse : "";
    if (!c || c.epoch !== this.epoch || c.sig !== sig || c.aspect !== this.aspect) {
      const told = explain(this.trace(run), node, this);
      this.cache.set("why" + id, (c = { epoch: this.epoch, sig, aspect: this.aspect, told }));
    }
    const k = this.clockOf(id, c.told.time, null);
    k.mode = "tell";
    k.rest = c.told.rest ?? 4;
    k.steps = 1;
    const at = this.position(k);
    if (!this.shift) k.value = at;
    // The space that it needs at the end.
    const { told } = c;
    return { m: "group", items: [told.draw(at, id)], room: () => (told.room ??= bounds(flatten(told.draw(1, id)))) };
  }
}
// R.at is called with a function to shift the clock, and with a point to move a picture.
const shiftClock = Runtime.prototype.at;
Runtime.prototype.at = function (a, b) {
  return typeof b === "function" ? shiftClock.call(this, a, b) : this.at0(a, b);
};
Object.assign(Runtime.prototype, flowApi, { flat, unflat, tree1, tree2 });

// ------------------------------------------------------------------ flattening
// A picture is a tree. This walks through it once and returns marks in one set of coordinates, each with a
// key by which it can be recognized in another picture.
export const ID = [1, 0, 0, 1, 0, 0];
export const moved = (m, [x, y]) => (m ? [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] : [x, y]);
export const undo = (m) => {
  if (!m) return ID;
  const d = m[0] * m[3] - m[1] * m[2] || 1e-30;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
// letter and pen are lengths in the units of the picture. on has the transformation around a graph and the one that
// stretches it.
// whole: as it will be when everything in it has appeared, which is how a picture is measured
// open: what a camera sees stays a mark of its own, which can turn into what another camera sees
export const PLAIN = { open: false, ink: null, fill: null, thick: 1, outline: false, dash: false, glow: false, bold: false, font: null, letter: 0, spaced: 0, leading: 0, align: null, pen: null, tip: null, tube: false, z: 0, graph: undefined, on: null, whole: false, space: null, orbit: null };

// Round numbers between two ends, in the unit that is printed.
function ticks(a, b, f, unit, most, least = 0) {
  const lo = a / f,
    hi = b / f;
  const steps = unit === "°" ? [1, 5, 15, 30, 45, 90, 180, 360, 720] : unit === "h" ? [1, 2, 3, 6, 12, 24] : /^(s|min)$/.test(unit) ? [1, 2, 5, 10, 15, 30, 60] : [];
  let step = steps.find((s) => (hi - lo) / s <= most && (hi - lo) / s >= 1.5);
  if (!step) {
    const p = 10 ** floor(Math.log10((hi - lo) / most));
    step = max(least, [1, 2, 5, 10].map((k) => k * p).find((s) => (hi - lo) / s <= most) || p * 10);
  }
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-6); k * step <= hi + step * 1e-6; k++) out.push({ at: k * step * f, s: digits(+(k * step).toPrecision(10)) });
  return out;
}
// The graphs that share a space with this picture, which are the ones that haven't been moved or turned. Most programs have
// none, and then they aren't looked for.
let anyGraphs = false;
const asGraph = (x) => ((anyGraphs = true), { m: "graph", ...x });
function graphs(pic, out = []) {
  if (!anyGraphs) return out;
  if (pic.m === "graph") out.push(pic);
  else if (pic.m === "group") for (const p of pic.items) graphs(p, out);
  else if (DRESS.has(pic.m) && pic.m !== "boxed") graphs(pic.a, out);
  else if (pic.m === "morph") graphs(pic.a, out), graphs(pic.b, out);
  return out;
}
// A graph is drawn to scale if that gives a good shape. If it would be too flat, or if the axes have
// different units, it is stretched together with everything that is drawn on it.
function space(list) {
  let box = null;
  for (const g of list) {
    const b = g.box || (g.grow ? g.grow(bounds(flatten(g.a, ID, RAW)) || [0, 0, 1, 1]) : null);
    if (b) box = box ? [min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3])] : b;
  }
  return box;
}
function stretch(list) {
  const box = space(list);
  if (!box) return [ID, 1];
  const w = box[2] - box[0] || 1,
    h = box[3] - box[1] || 1;
  if (list.some((g) => g.both)) {
    const x = 4 / w,
      y = 2.4 / h;
    return [[x, 0, 0, y, (-x * (box[0] + box[2])) / 2, (-y * (box[1] + box[3])) / 2], sqrt(x * y)];
  }
  const y = w / h / (list.some((g) => g.free) ? 5 / 3 : min(3.2, max(0.8, w / h)));
  return abs(y - 1) < 1e-9 ? [ID, 1] : [[1, 0, 0, y, 0, 0], sqrt(y)];
}
const onGraph = (list, m, st) => {
  const [x, s] = stretch(list);
  return [x === ID ? m : mul(m, x), { ...st, graph: "on", thick: st.thick / s, on: x === ID ? st.on : [m, x] }];
};
// The same transformation without the stretch of a graph, which letters don't take part in
const upright = (m, { on }) => (on ? mul(on[0], mul(undo(on[1]), mul(undo(on[0]), m))) : m);
const scaleOf = (m) => sqrt(abs(m[0] * m[3] - m[1] * m[2]));
// Where pictures are placed next to each other, everything is measured in units that aren't stretched. Returns the
// transformation of the whole, the one inside it, and the styles for that.
function plane(m, st) {
  const x = st.on && mul(undo(st.on[0]), m);
  return x && abs(x[1]) + abs(x[2]) < 1e-9 * (abs(x[0]) + abs(x[3])) ? [st.on[0], x, { ...st, on: [ID, st.on[1]] }] : [m, ID, { ...st, on: null, ...(st.on && { thick: 1 }) }];
}
const RAW = { ...PLAIN, graph: "on", whole: true };
// The marks of a picture that is measured. A program often asks about the same one several times in a frame, or about one
// that doesn't change in every frame.
const stills = new WeakMap(),
  measured = new WeakMap();
function raw(pic) {
  if (pic.via) return raw(pic.a);
  let x = measured.get(pic);
  if (x?.by !== ruling()) measured.set(pic, (x = { by: ruling(), all: flatten(pic, ID, RAW) }));
  return (x.marks ??= leaves(x.all));
}
// What has a size in the picture. Of a layer that is cut, that is the part inside.
const sized = (pic) => {
  if (pic.via) return sized(pic.a);
  raw(pic);
  const x = measured.get(pic),
    sizes = (x) => (x.m !== "text" || x.print) && x.m !== "gpu" && x.m !== "sound",
    inside = (x) => {
      if (x.m !== "layer") return sizes(x) ? [x] : [];
      const of = x.of.flatMap(inside),
        b = x.clip || x.stencil ? seen({ ...x, of }) : null;
      return !x.clip && !x.stencil ? of : b ? [{ m: "path", closed: true, pts: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] }] : [];
    };
  return (x.sized ??= x.all.flatMap(inside));
};
// The same in the style around it, for whatever has to fit around it or next to it. In a row of columns of cards, each level
// measures what is in it, and the levels around it do so again. So the last few results are kept here as well.
const sizings = new WeakMap(),
  SIZES = ["thick", "bold", "font", "letter", "spaced", "leading", "align"]; // what makes something larger or smaller
function sizing(pic, st) {
  if (pic.via) return sizing(pic.a, st);
  if (!sizings.has(pic)) sizings.set(pic, []);
  const kept = sizings.get(pic),
    by = ruling(),
    graph = !!st.graph && st.graph !== "none";
  let x = kept.find((x) => x.by === by && x.graph === graph && SIZES.every((k) => x.st[k] === st[k]));
  if (!x) {
    const own = { ...(graph ? RAW : PLAIN), whole: true };
    for (const k of SIZES) own[k] = st[k];
    x = { by, graph, st: own, marks: flatten(pic, ID, own) };
    kept.unshift(x);
    kept.length = min(kept.length, 4);
  }
  return x.marks;
}
// The lines of a text at a place and in a style. A program often draws several parts of one text, such as each of its words,
// so the last few results are kept.
const ruled = new WeakMap(),
  equal = (a, b) => a === b || (!!a && !!b && typeof a === "object" && typeof b === "object" && Object.keys({ ...a, ...b }).every((k) => equal(a[k], b[k])));
function linesAt(pic, m, st) {
  if (m === ID && st === RAW) return raw(pic).filter((x) => x.m === "text");
  if (!ruled.has(pic)) ruled.set(pic, []);
  const kept = ruled.get(pic),
    by = ruling();
  let x = kept.find((x) => x.by === by && equal(x.m, m) && equal(x.st, st));
  if (!x) {
    x = { by, m, st, lines: leaves(flatten(pic, m, { ...st, open: false, whole: true })).filter((x) => x.m === "text") };
    kept.unshift(x);
    kept.length = min(kept.length, 8);
  }
  return x.lines;
}
// How long it takes, in seconds, until a picture has turned into the next one, a new scene has begun, a picture that
// waited for its word is there or gone, or a spoken word is there
export const BLEND = 0.7,
  ARRIVE = 0.25, // when new things come, after the beginning of their shot
  CUT = 0.5,
  ENTER = 0.4,
  LEAVE = 0.3,
  RISE = 0.25;
// The distance between two lines of text, if .leading doesn't change it
const LINE = 1.36;
const styled = (p) => DRESS.has(p.m) || ["xf", "fit", "seen", "tilt", "raised", "facing"].includes(p.m);
// Applies a function to each part of a picture, inside of what changes its place or its style. What comes by a motion is
// measured where it will be, so it knows its picture twice, and both are changed in the same way.
const parts = (p, f) => {
  if (p.m === "group" || p.m === "row") return { ...p, items: p.items.map((x) => parts(x, f)) };
  if (p.m === "enter" && p.whole && swap(p.a, p.whole, null) !== p.a) {
    const whole = parts(p.whole, f);
    return { ...p, whole, a: swap(p.a, p.whole, whole) };
  }
  return styled(p) ? { ...p, a: parts(p.a, f) } : p.m === "fitted" ? { ...p, of: f(p.of) } : f(p);
};
// A picture with one that is somewhere in it replaced by another
function swap(p, one, other) {
  if (p === one) return other;
  if (p.a?.m) return ((a) => (a === p.a ? p : { ...p, a }))(swap(p.a, one, other));
  const items = p.items?.map((x) => swap(x, one, other));
  return items?.some((x, i) => x !== p.items[i]) ? { ...p, items } : p;
}
// The one thing that is in a picture, inside of what changes its place or its style. more: the picture with something changed
// about this thing
function content(p, more) {
  if (styled(p)) return more ? { ...p, a: content(p.a, more) } : content(p.a);
  if ((p.m === "group" || p.m === "row") && p.items.length === 1) return more ? { ...p, items: [content(p.items[0], more)] } : content(p.items[0]);
  return more ? { ...p, ...more } : p;
}
const single = (p) => (p.m === "group" || p.m === "row" ? p.items.length === 1 && single(p.items[0]) : !styled(p) || single(p.a));
// The same for the parts that come one after the other: the items of a list, or the lines of a block, a row or a column. If
// there is only one, it is the whole picture with its box and its place.
function inTurn(p, f) {
  p = inLines(p);
  if (single(p)) return f(p);
  if (styled(p)) return { ...p, a: inTurn(p.a, f) };
  if (p.items.length === 1) return { ...p, items: [inTurn(p.items[0], f)] };
  const each = (x) => (!loopIn(x) ? f(x) : x.via ? { ...x, a: each(x.a) } : { ...x, items: x.items.map(f) });
  return { ...p, items: p.items.map(each) };
}
// The pictures of a loop, also if they have a name
const loopIn = (p) => (p.via ? loopIn(p.a) : p.m === "group" && p.many ? p : null);

// A picture in which a text that has to fit into a box is in the lines that it has there
const inLines = (p, st = PLAIN) => (p.m === "fitted" ? fitted(p, st) : styled(p) ? ((a) => (a === p.a ? p : { ...p, a }))(inLines(p.a, p.m === "style" ? worn(p, st) : st)) : p);

// The first line of a program is at the back. Ink and light are drawn differently, so the marks are in
// layers: even layers are ink and odd layers are light. Light is added to the layers under it.
const lit = (m) => !!m.glow;
// By which calls and in which loops a mark was drawn, if the picture that it is in was used under a name. piece: the calls
// inside that picture, which are the same wherever it is used
const within = (via, { k, w, called, maker, kin, piece }) =>
  via ? { k: via.k + k, w: (Math.imul(via.w, 31) + w) | 0, called: called || via.called, maker, kin: called ? kin : via.kin, piece: called ? piece : w } : { k, w, called, maker, kin, piece };
const seat = (level, light) => level + ((level & 1) === +light ? 0 : 1);
function put(out, m) {
  if (!["gpu", "sound", "frame", "paper"].includes(m.m)) m.level = out.level = seat(out.level ?? 0, lit(m));
  out.push(m);
}
// Where the letters of a part begin in a text. “in” isn't a part of “training”, unless it is only there. Capital letters and the
// kind of quotation mark only count if the part is there in exactly this way.
function seek(all, { s, n }) {
  const places = [];
  for (let at = -1; s && (at = all.indexOf(s, at + 1)) >= 0; ) places.push(at);
  if (!places.length && plainly(s) + plainly(all) !== s + all) return seek(plainly(all), { s: plainly(s), n });
  const letter = (c) => /[\p{L}\p{N}]/u.test(c ?? ""),
    words = places.filter((at) => !(letter(s[0]) && letter(all[at - 1])) && !(letter(s.at(-1)) && letter(all[at + s.length])));
  return (words.length ? words : places)[n - 1];
}
const plainly = (s) => s.replace(/\p{Lu}|[“”‘’]/gu, (c) => (/[“”]/.test(c) ? '"' : /[‘’]/.test(c) ? "'" : c.toLowerCase().length === c.length ? c.toLowerCase() : c));
// The lines of a text that a part of it is in, and where in them, or null if it isn't there. The words of a part can go over
// the end of a line.
function rowsOf(p, lines) {
  if (p.span) return lines[p.nth] ? [{ nth: p.nth, span: p.span, s: lines[p.nth].s.slice(...p.span) }] : [];
  const out = [];
  let start = seek(lines.map((x) => x.s).join(" "), p);
  if (start == null) return null;
  for (const [nth, { s }] of lines.entries()) {
    const span = [max(0, start), min(s.length, start + p.s.length)];
    start -= s.length + 1;
    if (span[1] > span[0]) out.push({ nth, span, s: s.slice(...span) });
  }
  return out;
}
const wordsOf = (s) => s.match(/\S+/g) ?? [];
// The words of a text, or of a part of one
const lettersOf = (p) => (p.m === "text" ? p.s : p.m === "part" && !p.now ? p.s ?? raw(p).map((x) => x.s ?? "").join(" ") : null);
// The texts of all captions of a film, if a picture is made of its captions
function spokenIn(pic) {
  while (pic && !pic.among) pic = pic.a;
  const all = pic?.among;
  return all && (all.texts ??= all.map((c) => curly(c.rows.flat().map((w) => w.w).join(" "))));
}
export function flatten(pic, m = ID, st = PLAIN, out = []) {
  const notes = layouts.get(pic);
  return notes ? recalled(notes, pic, m, st, out) : layOut(pic, m, st, out);
}
// The same for a picture that is kept. Its marks may still be there from a frame before.
function recalled(notes, pic, m, st, out) {
  if (notes.now !== began) renew(notes);
  // If a picture looked different in the last few places that were asked for, such as drops that fade one by one, most of the
  // next ones aren't even looked for.
  if (notes.alone > 8 && notes.alone++ % 8) return missed(notes), layOut(pic, m, st, out);
  const from = out.level ?? 0,
    by = ruling();
  let note = sought(notes, notes.last, m, st, from, by) ?? sought(notes, notes.added, m, st, from, by),
    near = null;
  if (!note) {
    // Marks that are only in another place go there. They start from the same ones each time, so rounding errors don't add up.
    if (!st.space && !st.on) near = sought(notes, notes.last, null, st, from, by) ?? sought(notes, notes.added, null, st, from, by);
    near = near?.near ?? near;
    notes.alone = near ? 0 : notes.alone + 1;
    missed(notes);
    const way = near && wayTo(near.m, m),
      goes = way && !(near.marks && near.stiff > (way[1] ? 0 : way[0] !== 1 ? 1 : 2));
    note = { from, by, m, st, asking: null, marks: null, stiff: 0, near: null, turn: 0, nth: ++asks, stood: false };
    // A note without marks only says that the picture was drawn before. This one takes its place, because now they are stored.
    if (goes && !near.marks) notes[notes.indexOf(near)] = note;
    else notes.push(note);
    if (!goes) return layOut(pic, m, st, out);
    if (near.marks) (note.asking = near.asking), (note.stiff = near.stiff), (note.near = near), (note.marks = carry(near.marks, way));
  }
  if (note.nth < notes.since) (note.nth = ++asks), (note.stood = true);
  notes.alone = 0;
  if (!note.marks) {
    const marks = [],
      was = [asked, stiff];
    marks.level = out.level;
    storing++;
    asked = false;
    stiff = 0;
    try {
      layOut(pic, m, st, marks);
      note.asking = asked ? asking : null;
      note.stiff = stiff;
      if (near) near.stiff = stiff;
    } finally {
      storing--;
      asked ||= was[0];
      stiff = max(stiff, was[1]);
    }
    note.marks = marks;
  }
  asked ||= note.asking !== null;
  stiff = max(stiff, note.stiff);
  const { marks } = note,
    again = storing || (note.turn >= began && !before.some(([from, to]) => from <= note.turn && note.turn <= to)),
    start = out.length;
  note.turn = turn;
  for (let i = 0; i < marks.length; i++) out.push(again ? copied(marks[i]) : marks[i]);
  // The box of a text knows its letters, which come after it.
  if (again) for (const [i, x] of marks.entries()) if (x.m === "plate" && x.of[0] === marks[i + 1]) out[start + i].of = out.slice(start + i + 1, start + i + 1 + x.of.length);
  out.level = marks.level;
  if (marks.lost) out.lost = new Set([...(out.lost || []), ...marks.lost]);
  return out;
}
// When a frame asks for a picture for the first time, its notes get the order in which the last frame asked for them, because this
// one does the same again. A few older ones stay before them. What moves is in a new place in each frame, and none of them comes back.
function renew(notes) {
  const all = notes.length;
  let old = all,
    n = 0;
  for (let i = 1; i < all; i++)
    if (notes[i].nth < notes[i - 1].nth) {
      notes.sort((a, b) => a.nth - b.nth);
      break;
    }
  while (old && notes[old - 1].nth >= notes.since) old--;
  for (let i = max(0, old - 4); i < all; i++) if (i >= old || notes[i].stood) notes[n++] = notes[i];
  notes.length = n;
  notes.now = began;
  notes.since = asks + 1;
  // Those of the last frame come first, and behind them are the new ones. These are needed as well if the picture is drawn twice.
  notes.last = { start: 0, end: n, next: n - all + old, missed: 0, all: true };
  notes.added = { start: n, end: Infinity, next: 0, missed: 0, all: false };
  notes.alone = 0;
}
const missed = ({ last, added }) => (last.missed++, added.missed++);
// Finds the note for this place and style in a part of the notes, or without a place one whose marks can go elsewhere. at has where
// the last one was found and how many were missed since then. The note is close to that one, or as much further on, or at the
// beginning if the picture is drawn for the second time. Some pictures are in thousands of places, so all notes are only looked
// at once in a frame, after eight misses. If a note isn't found, its marks are only made again.
function sought(notes, at, m, st, from, by) {
  const n = min(at.end, notes.length) - at.start;
  for (let turn = 0; turn < (n > 8 ? 3 : 1); turn++) {
    const next = turn < 2 ? at.next + turn * at.missed : 0,
      all = turn === 2 && m && at.all && at.missed === 8;
    if (all) at.all = false;
    for (let k = all ? n : min(n, 8), off = 0; k > 0; k--, off = off < 0 ? -off : -off - 1) {
      const i = at.start + ((next + off + n) % n),
        x = notes[i];
      if ((m ? samePlace(x.m, m) : x.stiff < 3) && x.from === from && x.by === by && (x.asking ?? asking) === asking && unchanged(x.st.space, st.space) && x.st.fill === st.fill && unchanged(x.st, st)) {
        if (m) (at.next = i - at.start + 1), (at.missed = 0);
        return x;
      }
    }
  }
  return null;
}
const samePlace = (a, b) => a === b || (a[4] === b[4] && a[5] === b[5] && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);
// The way from one place to another as a transformation, or null if something is stretched, mirrored or turned by 180° on it
function wayTo(a, b) {
  const n = a[0] ** 2 + a[1] ** 2 + a[2] ** 2 + a[3] ** 2,
    x = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / n,
    y = (a[0] * b[1] - a[1] * b[0] + a[2] * b[3] - a[3] * b[2]) / n,
    size = abs(x) + abs(y),
    c = abs(x - 1) < 1e-13 ? 1 : x,
    s = abs(y) < 1e-13 * size ? 0 : y,
    off = abs(b[0] - c * a[0] + s * a[1]) + abs(b[1] - s * a[0] - c * a[1]) + abs(b[2] - c * a[2] + s * a[3]) + abs(b[3] - s * a[2] - c * a[3]);
  if (!(size > 0 && off < 1e-12 * size * sqrt(n)) || (!s && c < 0)) return null;
  return [c, s, -s, c, b[4] - c * a[4] + s * a[5], b[5] - s * a[4] - c * a[5]];
}
// The same marks at the end of this way. What a mark says about its place has to be in here, or else the picture is stiff (see layOut).
function carry(marks, way) {
  const size = scaleOf(way),
    k = abs(size - 1) < 1e-13 ? 1 : size,
    paints = new Map(),
    paint = (by) => paints.get(by) ?? (paints.set(by, { ...by, m: mul(way, by.m) }), paints.get(by)),
    points = (pts) => remade.get(pts)?.(way) ?? carried(pts, way, 1, 0, false),
    there = (x) => {
      const y = { ...x };
      if (x.p) y.p = moved(way, x.p);
      if (x.pts) y.pts = points(x.pts);
      if (x.of) y.of = x.of.map(there);
      if (x.clip) y.clip = x.clip.map(points);
      if (x.stencil) y.stencil = there(x.stencil);
      if (x.paint) y.paint = paint(x.paint);
      if (x.mask) y.mask = paint(x.mask);
      if (x.way) y.way = mul(way, x.way);
      if (x.m === "text" && way[1]) y.lin = leaning(mul(way, [...(x.lin ?? ID).slice(0, 4), 0, 0]), k);
      if (k === 1) return y;
      if (x.m !== "text" && x.m !== "layer") y.thick = x.thick * k;
      for (const f of ["r", "pen", "tip", "size", "wide", "blur"]) if (x[f]) y[f] = x[f] * k;
      if (x.dash?.length) y.dash = x.dash.map((d, i) => (i < 3 ? d * k : d));
      if (x.lift) y.lift = [x.lift[0] * k, x.lift[1] * k, x.lift[2]];
      return y;
    };
  storing++;
  const all = marks.map(there);
  storing--;
  return Object.assign(all, { level: marks.level, lost: marks.lost });
}
// How outlines are made at the end of a way, if their corners depend on how large they are, or don't turn with them
const remade = new WeakMap(),
  remake = (pts, make) => (storing && remade.set(pts, make), pts),
  // The outline of a circle that cuts something
  cutting = (p, r) => remake(around(p, r, 120), (way) => cutting(moved(way, p), r * scaleOf(way)));
// A line that is 0 wide can't be seen, but it still takes its room.
const unseen = (x, st) => st.pen === 0 && st.tip == null && !x.fill && (x.m === "path" || x.m === "circle");
// What a style adds to the one around it. Most of them only have a color, and then the next pictures with that color get the
// same style. The last eight are enough to find nearly all of them again.
const tints = Array.from({ length: 8 }, () => ({ st: null, ink: null, next: null }));
let tinted = 0;
function worn(pic, st) {
  for (const k in pic) if (k !== "m" && k !== "a" && k !== "ink") return wearing(pic, st);
  for (let i = 0; i < 8; i++) {
    const x = tints[(tinted + i) % 8];
    if (x.st === st && x.ink === pic.ink) return x.next;
  }
  const x = tints[(tinted = (tinted + 7) % 8)];
  x.st = st;
  x.ink = pic.ink;
  return (x.next = wearing(pic, st));
}
const wearing = (pic, st) => ({
  ...st, ink: pic.ink ?? st.ink, fill: pic.ink ? null : st.fill, thick: st.thick * (pic.thick ?? 1),
  outline: st.outline || !!pic.outline, rim: st.rim || !!pic.rim, dash: pic.dash?.length ? pic.dash : st.dash || !!pic.dash, glow: st.glow || !!pic.glow, sharp: st.sharp || !!pic.sharp,
  bold: st.bold || !!pic.bold, font: pic.font ?? st.font, letter: pic.letter ?? st.letter, spaced: pic.spaced ?? st.spaced, leading: pic.leading ?? st.leading, align: pic.align ?? st.align, pen: pic.pen ?? st.pen, tip: pic.pen == null ? st.tip : pic.tip, tube: pic.pen == null ? st.tube : !!pic.tube,
  via: pic.via ? within(st.via, pic.via) : st.via,
});
// A picture that is kept from one frame to the next also keeps its marks, for the last few places and looks that it had. They
// are stored when the same ones are needed for the second time, because most of what moves is in a new place in each frame.
// The same objects come back in each frame, and the stage sees at once that nothing has changed. So nothing may write to a
// mark that flatten has returned. Marks are also known by what object they are, so a picture that is used twice in a frame, or
// inside of another one that is stored, gets copies of them. Only when one picture turns into another, both have the same ones,
// and what hasn't changed between them is found at once (see shared).
const layouts = new WeakMap(),
  keeping = (pic) => (pic.m && !layouts.has(pic) && layouts.set(pic, []), pic);
let storing = 0, // how many pictures are being stored
  turn = 0, // a number that goes up with each frame, and with each of two pictures that turn into each other
  began = 0, // what it was when the frame began
  asks = 0, // how often a note was needed
  before = [], // what it was for the first of these two, [from, to], while the second one is drawn
  asking = false, // whether they are drawn now,
  asked = false, // and whether a mark had something to say that only matters then
  stiff = 0; // Whether the marks that are drawn now can't be turned afterwards (1), nor made larger (2), nor moved (3)
export const nextTurn = () => void (began = ++turn);
// Draws two pictures, one of which turns into the other.
function drawBoth(one, two) {
  const was = asking,
    from = ++turn;
  asking = true;
  try {
    const a = one();
    before.push([from, turn++]);
    try {
      return [a, two()];
    } finally {
      before.pop();
    }
  } finally {
    asking = was;
  }
}
// Marks of a picture that comes or goes in a way of its own say so, if one picture turns into another.
function owned(marks, { own, gone }) {
  if (!own && !gone) return marks;
  asked = true;
  return asking ? marks.map((x) => ({ ...x, ...(own && { own: true }), ...(gone && { gone: true }) })) : marks;
}
// What throws a shadow stays the same, because the outlines of its shadow are kept as well (see space.js).
export const copied = (x) => (x.of && !x.cast ? { ...x, of: x.of.map(copied) } : x.over ? { ...x, over: x.over.map(copied) } : { ...x });
function layOut(pic, m, st, out) {
  // In space, a text without a size of its own is a label, together with what is around it.
  if (st.space && !st.letter && LABELS.has(pic.m) && (pic.m !== "text" || pic.em) && worded(pic.m === "place" ? pic.a : pic)) return tagged(pic, m, st, out);
  switch (pic.m) {
    case "group": {
      if (anyGraphs && !st.graph) {
        const list = graphs(pic);
        if (list.length) [m, st] = onGraph(list, m, st);
        else st = { ...st, graph: "none" };
      }
      const from = out.level ?? 0,
        start = out.length;
      let top = from;
      for (const p of pic.items) {
        if (pic.many) out.level = from;
        flatten(p, m, st, out);
        top = max(top, out.level ?? 0);
      }
      out.level = top;
      if (pic.sinks) sink(out, start, from);
      return out;
    }
    case "xf": {
      const n = m === ID ? pic.x : mul(m, pic.x);
      // There can be graphs in what is moved.
      if (st.graph === "none" && !lone(pic.a)) st = { ...st, graph: undefined };
      return flatten(pic.a, n, pic.z == null ? st : { ...st, z: st.z + pic.z * scaleOf(m), space: st.space ?? FLOOR }, out);
    }
    case "style": {
      const next = worn(pic, st);
      return pic.fade < 1 ? add(veil(flatten(pic.a, m, next), pic.fade), out) : flatten(pic.a, m, next, out);
    }
    case "circle":
    case "path":
    case "text":
    case "dot":
      return marked(pic, m, st, out);
  }
  return arranged(pic, m, st, out);
}
// The other kinds of pictures. They are on their own because a function with closures takes memory each time that it is called.
function arranged(pic, m, st, out) {
  switch (pic.m) {
    // The shape again as a line, on top of it
    case "rimmed":
      flatten(pic.a, m, st, out);
      return flatten({ m: "style", a: renewed(renewed(pic.a, "pen"), "ink"), ...pic.edge, tip: null, outline: true, rim: true }, m, st, out);
    // It is moved when the whole page is there.
    case "behind": {
      const start = out.length;
      flatten(pic.a, m, st, out);
      for (let j = start; j < out.length; j++) if (INK.has(out[j].m)) out[j] = { ...out[j], back: true };
      return out;
    }
    case "graph":
      // This is around a whole picture, so it includes the graphs in it.
      if (st.graph !== "on") [m, st] = onGraph(pic.grow ? [pic, ...graphs(pic.a).map((g) => ({ ...g, both: true }))] : [pic], m, st);
      return flatten(pic.a, m, st, out);
    case "seen": {
      stiff = 3; // What a camera sees in a frame depends on where that is on the page.
      // A pen or a size that is set around it is in the units of the flat picture, and those inside are in units of space.
      const { i, eye, half: size, page } = pic,
        of = flatten(pic.a, ID, { ...st, open: false, pen: null, letter: 0, z: 0, on: null, graph: undefined, space: FLOOR }),
        scene = { m: "scene", i, ...within(st.via, pic), of, eye: { ...eye, from: orbited(eye.from, eye.to, st.orbit) }, at: m, size, page, st, alpha: 1, thick: 1 };
      if (st.open && !st.space) return put(out, scene), out;
      const all = photographed(scene);
      // In another picture in space, what it shows is flat.
      if (st.space) for (const x of leaves(all)) x.plane = onto(st.space, planeAt(ID, st.z));
      return add(all, out);
    }
    case "tilt":
      return flatten(pic.a, ID, { ...st, z: 0, on: null, space: onto(onto(st.space ?? FLOOR, planeAt(m, st.z)), tilted(pic.by)) }, out);
    case "raised": {
      const h = pic.h * scaleOf(m);
      return add(flatten(pic.a, m, { ...st, space: st.space ?? FLOOR }).flatMap((x) => raise(x, h, st.outline)), out);
    }
    case "shade":
      return add(whole(flatten(pic.a, m, { ...st, open: false, space: st.space ?? FLOOR }), pic.dark, { cast: true }, true), out);
    case "facing": {
      put(out, turnedTo(pic, pic.a, [m[4], m[5], st.z], st, { size: scaleOf(m) * sizeOf(st.space ?? FLOOR) }));
      return out;
    }
    // What takes no room isn't there while something is measured.
    case "loose":
      return st.whole ? out : flatten(pic.a, m, st, out);
    case "layer": {
      if (pic.onPages) stiff = 3;
      if (pic.shutter != null && st.space) throw new Fault("A shutter belongs to the camera, and this picture is in front of one.", pic.at, "Write it after seen: town.seen(eye).shutter(0.2s)");
      if (pic.shutter === 0) return flatten(pic.a, m, st, out);
      const page = !st.whole && !st.page && pic.page,
        all = flatten(pic.a, m, page ? { ...st, page } : st),
        s = scaleOf(upright(m, st)),
        look = {};
      if (pic.lift) look.lift = [pic.lift[0] * s, pic.lift[1] * s, pic.lift[2]];
      if (pic.blur) look.blur = pic.blur * s;
      if (pic.shutter) (look.shutter = [`${pic.i}|${within(st.via, pic).w}`, pic.shutter]), (look.way = wayOf(pic.a, m));
      if (pic.onPages) return add(exposed(all, look), out);
      if (st.space) look.plane = st.space;
      if (pic.mask) look.mask = material(pic.mask, m, all);
      if (pic.by) Object.assign(look, cutter(flatten(pic.by, m, { ...st, open: false })));
      const made = whole(all, 1, look, !!(pic.by || pic.blur || pic.mask || pic.shutter));
      if (page) sheeted(made, 0, page);
      return add(made, out);
    }
    case "fill": {
      const by = { ...material(pic.by, m), sharp: st.sharp },
        from = out.length;
      flatten(pic.a, m, { ...st, ink: null, fill: by }, out);
      if (by.ball) for (let i = from; i < out.length; i++) if (out[i].ball && out[i].paint === by) out[i] = { ...out[i], paint: { ...by, own: seenFrom(onto(st.space ?? FLOOR, planeAt(m)), out[i].plane ?? FLOOR) } };
      by.box = pic.by.size ? pic.by.size.flatMap((d, i, [w, h]) => (i ? [w / 2, h / 2] : [-w / 2, -h / 2])) : room(out.slice(from), by.m);
      return out;
    }
    case "enter": {
      if (pic.t >= 1 || st.whole) {
        const from = out.length,
          moves = !st.whole && pic.page && pic.a !== pic.whole;
        flatten(st.whole && pic.whole ? pic.whole : pic.a, m, moves ? { ...st, page: pic.page } : st, out);
        if (moves) sheeted(out, from, pic.page);
        if (!st.whole && (pic.own || pic.gone)) out.push(...owned(out.splice(from), pic));
        return out;
      }
      if (pic.t <= 0) return pic.hears ? add(flatten(pic.a, m, st).filter(isSound), out) : out;
      if (pic.goes) return add(owned(veil(flatten(pic.a, m, st), pic.t), pic), out);
      stiff = max(stiff, 2); // It comes along the sides of the page, and its edge depends on the corners of what is in it.
      const sized = flatten(pic.a, m, { ...st, whole: true }),
        all = sized.length ? sized : flatten(pic.a, m, st), // what is loose has no size
        c = bounds(all) || [0, 0, 0, 0],
        words = all.filter((x) => INK.has(x.m)),
        left = (1 - pic.t) ** 3,
        // The picture on its way. What is heard of it comes from its own place.
        onWay = (by, marks = flatten(pic.a, mul(by, m), st)) => (pic.hears && by[0] ? marks.map((x) => (isSound(x) ? { ...x, move: x.move.with(4, (x.move[4] - by[4]) / by[0]) } : x)) : marks);
      if (st.space) {
        const now = arriving(flatten(pic.a, m, st), pic.way, pic.way === "pop" ? grown(pic.t) : pic.way === "land" ? pic.t ** 2 : 1 - left, pic.far && pic.far * scaleOf(m));
        return add(comingIn(owned(now, pic), min(1, ({ grow: 6, pop: 4, land: 4, wipe: 1 }[pic.way] ?? 1.8) * pic.t)), out);
      }
      if (pic.way) {
        const [w, h] = [c[2] - c[0], c[3] - c[1]];
        if (pic.way === "wipe") {
          const from = pic.from ?? "left",
            down = from === "top" || from === "bottom",
            room = 0.2 * (down ? min(w, h) : h),
            [x0, y0, x1, y1] = [c[0] - room, c[1] - room, c[2] + room, c[3] + room],
            [x, y] = [(x1 - x0) * ease(pic.t), (y1 - y0) * ease(pic.t)],
            shown = { left: [x0, y0, x0 + x, y1], right: [x1 - x, y0, x1, y1], top: [x0, y1 - y, x1, y1], bottom: [x0, y0, x1, y0 + y] }[from];
          return add(whole(flatten(pic.a, m, st), 1, { clip: [framing(shown)] }, true), out);
        }
        const from = pic.from ?? (w > 2 * h ? "left" : "bottom"),
          size = pic.way === "pop" ? grown(pic.t) : pic.way === "land" ? 1.6 - 0.6 * grown(pic.t) : 0, // both grow or shrink around the middle
          [x, y] = size ? [size, size] : pic.way === "grow" ? (from === "left" || from === "right" ? [1 - left, 1] : [1, 1 - left]) : [1, 1],
          [ox, oy] = size ? [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2] : [c[from === "right" ? 2 : 0], c[from === "top" ? 3 : 1]],
          down = pic.way === "rise" ? left * (pic.far ? pic.far * scaleOf(m) : min(0.5 * h, 0.08 * (w + h))) : 0;
        return add(comingIn(onWay([x, 0, 0, y, (1 - x) * ox, (1 - y) * oy - down]), pic.way === "grow" ? 1 : min(1, (size ? 4 : 1.8) * pic.t)), out);
      }
      // Text rises into its place, and everything else grows a little. In what covers the whole page, that would show its
      // edges, and a word that is marked in a text would be seen twice.
      const still = isPart(pic.a) || pic.sheet?.every((x, i) => c[i + 2] - c[i] > 0.99 * x * scaleOf(m)),
        text = words.length && words.every((x) => x.m === "text" && x.set),
        by = still ? ID : text ? [1, 0, 0, 1, 0, -0.35 * left * words[0].size] : ((k) => [k, 0, 0, k, ((1 - k) * (c[0] + c[2])) / 2, ((1 - k) * (c[1] + c[3])) / 2])(1 - 0.16 * (1 - grown(pic.t)));
      const all1 = comingIn(onWay(by), min(1, 1.15 * (1 - left)));
      return add(owned(all1, pic), out);
    }
    case "draw": {
      if (st.whole) return flatten(pic.a, m, st, out);
      const from = out.length,
        all = flatten(pic.a, m, { ...st, open: false }, out);
      if (pic.t < 1) stiff = 3;
      if (pic.t < 1) all.push(...drawn(all.splice(from), pic.t));
      return all;
    }
    case "part": {
      const lines = linesAt(pic.a, m, st);
      if (pic.nth != null && !pic.span) return lines[pic.nth] && put(out, { ...lines[pic.nth], ...(pic.said && { said: pic.said }) }), out;
      let told = 0; // how many of its words were in the lines before
      // Some letters of a line, at the place where they are in it
      const cut = (x, from, to, k = from) => {
        const { s, runs } = some(x, from, to),
          before = startOf(x, from),
          w = widthOf({ ...x, s, runs }),
          // from the middle of the line to that of the words
          dx = before + (w - widthOf(x)) / 2,
          q = x.lin ?? ID,
          count = wordsOf(s).length,
          first = (x.said || x.heard) && wordsOf(x.s.slice(0, from)).length,
          said = pic.said ? pic.said.slice(told, (told += count)) : x.said?.slice(first, first + count),
          heard = x.heard?.slice(first, first + count);
        put(out, { ...x, k: `${x.k}/${k}`, s, now: null, said, runs, ...(heard && { heard, came: heard }), ...(x.set ? { p: [x.p[0] + q[0] * dx * x.size, x.p[1] + q[1] * dx * x.size, ...x.p.slice(2)], wide: w * x.size } : { ox: 0, sx: middle(x) + x.size * dx }) });
      };
      if (pic.now) {
        const x = lines.find((x) => x.now);
        // It is there at once, so that a box around it isn't empty at first.
        if (x) cut({ ...x, said: null, came: x.came.slice(1) }, ...x.now, "now");
        return out;
      }
      const rows = rowsOf(pic, lines);
      // Captions change, so a word is only missing if it isn't in any of them.
      if (!rows && spokenIn(pic.a)?.some((s) => seek(s, pic) != null)) return out;
      if (!rows) throw new Fault(`“${pic.s}” isn’t in ${spokenIn(pic.a) ? "the captions" : "this text"}${pic.n > 1 ? ` ${pic.n} times` : ""}.`, pic.at);
      for (const { nth, span } of rows) cut(lines[nth], ...span);
      return out;
    }
    case "boxed": {
      // Without a color of its own, what is in it gets one that can be read.
      const on = st.outline ? { ...st, outline: false, rim: false } : { ...st, ink: st.fill ? null : { on: st.ink }, fill: null };
      const [outer, x, flat] = plane(m, st),
        inside = x === ID ? sizing(pic.a, flat) : flatten(pic.a, x, { ...flat, whole: true }),
        words = inside.filter((x) => x.m === "text"),
        alpha = max(0, ...inside.map((x) => x.alpha));
      if (!inside.length) return out;
      if (words.every((x) => x.set)) {
        const b = bounds(inside) || [0, 0, 0, 0],
          most = max(0, ...words.map((x) => x.size)),
          side = pic.pad ?? (most ? 0.42 * most : 0.06 * max(b[2] - b[0], b[3] - b[1])),
          up = pic.pad != null ? pic.pad / 2 : most ? (words.length > 1 ? 0.43 : 0.13) * most : side;
        const at = out.length;
        flatten({ ...pic, m: "path", a: null, alpha, closed: true, fill: true, pts: rounded(b[0] - side, b[1] - up, b[2] + side, b[3] + up, pic.corner ?? (most ? 0.17 * most : 0.2 * side)) }, outer, { ...st, on: null }, out);
        const from = out.length,
          low = out.level ?? 0;
        // On some words of a text, it is a marker, and goes as far as the narrator has said them.
        if (from > at && content(pic.a).m === "part") {
          const long = hypot(m[0], m[1]) || 1,
            far = st.whole ? 1 : told(words);
          if (far <= 0) return (out.length = at), out;
          if (far < 1) {
            const wide = b[2] - b[0];
            out[at].pts = upTo(out[at].pts, [m[0] / long, m[1] / long], (far * wide + side) / (wide + 2 * side));
            if (!st.rim) add(whole(flatten(content(pic.a, { said: null }), m, on), 1, { clip: [out[at].pts] }, true), out);
            out[at].holds = out.length - from;
            return out;
          }
        }
        // An edge goes around the box and not around the letters in it.
        if (st.rim) return out;
        flatten(pic.a, m, on, out);
        sink(out, from, low); // what is in the box stays in front of it
        if (from > at) out[at].holds = out.length - from; // so many marks after it are in it
        return out;
      }
      // Text without a frame has a size on screen, so the edges of its box are computed when it is drawn.
      stiff = 3;
      const plate = { m: "plate", i: pic.i, ...within(st.via, pic), ink: st.ink, alpha, thick: st.thick * scaleOf(m), line: st.outline, dash: st.dash };
      const far = content(pic.a).m === "part" && !st.whole ? told(words) : 1;
      if (far <= 0) return out;
      put(out, plate);
      const from = out.length,
        low = out.level ?? 0;
      flatten(far < 1 ? content(pic.a, { said: null }) : pic.a, m, on, out);
      sink(out, from, low);
      plate.of = out.splice(from);
      if (far < 1) (plate.far = far), (plate.of = plate.of.map((x) => ({ ...x, under: plate })));
      if (!st.rim) out.push(...plate.of); // or else only its box has an edge
      return out;
    }
    case "morph":
      stiff = max(stiff, 2);
      if (!st.graph) {
        const list = graphs(pic);
        if (list.length) [m, st] = onGraph(list, m, st);
      }
      const under = seat(out.level ?? 0, false),
        both = { ...st, open: !st.space },
        all = pic.film ? turned(pic, m, both) : morph(flatten(pic.a, m, both), flatten(pic.b, m, both), pic.t);
      for (const x of st.open ? all : developed(all)) {
        const level = under + (x.level ?? 0);
        out.level = max(out.level ?? 0, level);
        out.push(x.level === level ? x : { ...x, level });
      }
      return out;
    case "cut": {
      stiff = 3;
      // The first picture fades out and then the second one fades in, while the paper changes from one color to the other.
      st = { ...st, open: false, ...(st.graph === "none" && { graph: undefined }) };
      const [a, b] = [pic.a, pic.b].map((p) => flatten(p, m, st)),
        [p, q] = [a, b].map((marks) => marks.filter((x) => x.m === "paper").at(-1)),
        base = seat(out.level ?? 0, false);
      out.next = q ?? out.filter((x) => x.m === "paper").at(-1) ?? null;
      if (p && q) out.push(...lerp(p, q, pic.t));
      else if (p || q) out.push({ ...(p || q), alpha: p ? 1 - pic.t : pic.t });
      out.level = base;
      out.push(...veil(a.filter(isSound), max(0, 1 - 2 * pic.t)), ...b.filter(isSound));
      return add(veil((pic.t < 0.5 ? a : b).filter((x) => x.m !== "paper" && !isSound(x)), abs(1 - 2 * pic.t)), out);
    }
    // Two scenes during the change from one to the other. Each is a sheet with its own paper, and shows what its own frame
    // shows. The frame around both is the one of the film.
    case "change": {
      stiff = 3;
      const last = (kind, marks) => marks.filter((x) => x.m === kind).at(-1) ?? null,
        size = pic.size();
      let view = last("frame", flatten(pic.under, m, st)) ?? last("frame", out);
      if (!view && size) view = { m: "frame", wide: size[0], box: [-size[0] / 2, -size[1] / 2, size[0] / 2, size[1] / 2], alpha: 1 };
      if (view && !out.includes(view)) out.push(view);
      // Without a frame, each sheet is as large as what is in both scenes.
      const area = view?.box ?? room(pic.scenes.flatMap((p) => flatten(p, ID, { ...st, open: false })).filter((x) => INK.has(x.m)), ID),
        all = flatten(pic.a, m, { ...st, open: false, paper: last("paper", out), view: view?.box, area, next: (page) => (out.next = page) });
      // What the change draws itself is on the paper of the scene that comes.
      if (out.next && !out.includes(out.next)) out.push(out.next);
      return add(all, out);
    }
    case "sheet": {
      stiff = 3;
      // What is on the page doesn't need what the change of scene says, so it is the same in the next frame. It also covers the
      // page of the film.
      const { paper = null, view, area = [-1, -1, 1, 1], next, ...on } = st;
      if (on.page) on.page = null;
      st = on;
      const last = (kind, marks) => marks.filter((x) => x.m === kind).at(-1);
      let all = flatten(pic.a, m, st),
        seen = m;
      const from = last("frame", all) && last("frame", flatten(pic.a, ID, st)).box;
      if (from && view && from.some((x, i) => !near(x, view[i]))) {
        const k = min((view[2] - view[0]) / (from[2] - from[0]), (view[3] - view[1]) / (from[3] - from[1])),
          to = (i) => (view[i] + view[i + 2] - k * (from[i] + from[i + 2])) / 2;
        seen = mul(m, [k, 0, 0, k, to(0), to(1)]);
        all = flatten(pic.a, seen, st);
      }
      const own = last("paper", all.filter((x) => !x.over)),
        page = own ?? paper ?? pic.plain,
        rest = sunk([...all.flatMap((x) => x.over ?? []), ...all.filter((x) => x.m !== "paper" && x.m !== "frame")]);
      if (pic.next) next?.(own ?? paper);
      if (page) {
        const paint = page.paint && { ...page.paint, m: own ? page.paint.m : mul(m, page.paint.m), box: area },
          back = flatten({ m: "path", i: page.i, k: page.k, closed: true, fill: true, pts: framing(area) }, m, PLAIN);
        for (const x of back) Object.assign(x, { ink: page.c, alpha: 1, paint });
        // What is outside of the frame isn't on the page. Light isn't on it either, so it gets its color here.
        return add(whole(back.concat(rest.map((x) => (lit(x) ? inked([x], page.on)[0] : x))), 1, { paper: [page.c, page.on], ...(view && { clip: [back[0].pts] }) }), out);
      }
      return add(rest, out);
    }
    // What is drawn over two scenes at once takes its ink from the one that it stands on.
    case "upon": {
      stiff = 3;
      const sheets = [...out];
      for (const x of flatten(pic.a, m, st)) {
        const b = x.p ? null : bounds([x]),
          paper = paperAt(sheets, x.p ?? (b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0]));
        add(paper ? whole([x], 1, { paper }, true) : [x], out);
      }
      return out;
    }
    case "fitted":
      return flatten(fitted(pic, st), m, st, out);
    case "fit": {
      if (pic.most) {
        const [x0, y0, x1, y1] = bounds(sizing(pic.a, st)) || [0, 0, 0, 0],
          k = min(1, pic.w / (x1 - x0 || 1), pic.h == null ? 1 : pic.h / (y1 - y0 || 1)),
          c = (1 - k) / 2;
        return flatten(pic.a, k < 1 ? mul(m, [k, 0, 0, k, c * (x0 + x1), c * (y0 + y1)]) : m, st, out);
      }
      // The size of a graph is the size of its axes, wherever the curve is.
      const all = flatten(pic.a, ID, RAW),
        [x0, y0, x1, y1] = space(graphs(pic.a)) || bounds(all) || [-1, -1, 1, 1],
        // Letters aren't stretched. Text gets as large as it can in this space.
        text = all.length > 0 && leaves(all).every((x) => x.m === "text"),
        w = pic.w / (x1 - x0 || 1),
        h = pic.h == null ? w : pic.h / (y1 - y0 || 1),
        [x, y] = text ? [min(w, h), min(w, h)] : [w, h],
        to = [x, 0, 0, y, (-x * (x0 + x1)) / 2, (-y * (y0 + y1)) / 2];
      // With only a width, the picture is scaled as a whole.
      if (pic.h == null || text) return flatten(pic.a, mul(m, to), st, out);
      return flatten(pic.a, mul(m, to), { ...st, graph: "on", thick: st.thick / (sqrt(x * y) || 1), on: [m, to] }, out);
    }
    case "place":
      return place(pic, m, st, out);
    case "row":
      return row(pic, m, st, out);
  }
  return marked(pic, m, st, out);
}
// Whether a picture is a single mark, in whatever place and style
const lone = (p) => p.m === "circle" || p.m === "path" || p.m === "text" || p.m === "dot" || ((p.m === "style" || p.m === "xf") && lone(p.a));
// Where a point of a picture is
const pointAt = (p, m, s, st) => {
  const x = m[0] * p[0] + m[2] * p[1] + m[4],
    y = m[1] * p[0] + m[3] * p[1] + m[5];
  return st.space || p.length === 3 ? [x, y, (p[2] ?? 0) * s + st.z] : [x, y];
};
// A picture that is one mark
function marked(pic, m, st, out) {
  // A text without letters only counts where something is measured, and where it turns into another text.
  if (pic.m === "text" && !pic.s && !st.whole) {
    asked = true;
    if (!asking) return out;
  }
  const s = scaleOf(m),
    { k, w, called, maker, kin, piece } = st.via ? within(st.via, pic) : pic;
  const f = { m: pic.m, i: pic.i, k, w, called, maker, kin, piece, ink: st.ink ?? pic.auto ?? null, alpha: pic.alpha ?? 1, thick: st.thick * s, dash: st.dash, glow: st.glow };
  if (st.space && st.space !== FLOOR) f.plane = st.space;
  if (st.fill) f.paint = st.fill;
  if (st.pen) f.pen = st.pen * f.thick;
  if (st.tip != null) f.tip = st.tip * f.thick;
  if (st.tube) f.tube = true;
  if (st.dash?.length) {
    const by = scaleOf(upright(m, st));
    f.dash = st.dash.map((d, n) => (n < 3 ? d * by : d));
  }
  if (pic.m === "dot") f.p = pointAt(pic.p, m, s, st);
  else if (pic.m === "circle") {
    f.fill = pic.fill && !st.outline;
    f.flat = true;
    if (pic.ball) stiff = 3;
    if (pic.ball && f.fill) (f.ball = true), (f.r = pic.r * s * sizeOf(st.space ?? FLOOR)), (f.p = [m[4], m[5], st.z]);
    else if (near(abs(m[0]), abs(m[3])) && near(abs(m[1]), abs(m[2]))) (f.p = pointAt([0, 0], m, s, st)), (f.r = pic.r * s);
    else {
      f.m = "path";
      f.closed = true;
      f.pts = oval(pic.r, m, pic.page, st.space ? st.z : null);
    }
  } else if (pic.m === "path") {
    f.pts = m === ID && !st.space ? pic.pts : carried(pic.pts, m, s, st.z, st.space);
    f.closed = pic.closed;
    f.fill = pic.fill && !st.outline;
    if (pic.pts[0]?.length !== 3) f.flat = true; // its pen draws on its plane like on paper
    f.head = pic.head;
    f.trail = pic.trail;
    if (pic.cuts) f.cuts = pic.cuts;
    if (pic.drawing) f.drawing = pic.drawing;
  } else if (pic.m === "text") {
    if (st.rim) return out; // letters have no edge
    // Text with a size of 1 is as high as one twentieth of the picture's width. Each field has a line of its own, because
    // engines make objects slow if many fields are added to them by Object.assign.
    f.p = pointAt([0, 0], m, s, st);
    f.s = pic.s;
    f.size = pic.size * f.thick;
    f.ox = pic.ox;
    f.oy = pic.oy;
    f.thick = 1;
    f.set = pic.set;
    f.wide = (pic.wide || 0) * s;
    f.bold = pic.bold || st.bold;
    f.font = st.font ?? pic.font ?? null;
    f.code = pic.code;
    f.mixed = pic.mixed;
    f.runs = pic.runs;
    if (pic.said) f.said = pic.said;
    if (pic.now) f.now = pic.now;
    // When it came and its current word began, and when each of its words is said, on the clock of the film
    if (pic.came) f.came = pic.came;
    if (pic.heard) f.heard = pic.heard;
    if (pic.yet) f.yet = true;
    if (st.leading) f.leading = st.leading;
    if (st.leading && pic.line) f.oy = (pic.line * st.leading) / 0.85;
    if (st.spaced) f.spaced = st.spaced;
    // Where the lines of a text line up, from 0 at the left to 1 at the right
    const side = st.align ?? pic.align ?? 0;
    if (!pic.set && (pic.em || st.letter)) printed(f, pic, upright(m, st), st.letter, side);
    else if (pic.block && !pic.set) {
      f.half = (longest(f, pic.block) * f.size) / 2;
      // ox moves text by half a letter, and here it should start exactly at the left side of the paragraph.
      f.ox = 1;
      f.sx = -f.half - f.size / 2 + (side && side * (2 * f.half - widthOf(f) * f.size));
    }
    if (!f.set) stiff = max(stiff, 2);
  } else if (pic.m === "spot") f.p = pointAt(pic.p, m, s, st);
  else if (pic.m === "frame") (stiff = 3), (f.wide = pic.w), (f.box = bounds([{ m: "path", pts: carried(framing([-pic.w / 2, -pic.h / 2, pic.w / 2, pic.h / 2]), m, s, st.z, st.space) }]));
  else if (pic.m === "paper") {
    Object.assign(f, { c: pic.c, on: pic.on });
    stiff = 3;
    // One that comes by a motion or is cut out is a sheet of the size of the page.
    if (st.page && !st.fill) {
      const [x0, y0, x1, y1] = st.page;
      return put(out, { ...f, m: "path", ink: pic.c, thick: 1, closed: true, fill: true, pts: carried(framing([x0, y0, x1, y1]), m, s, st.z, st.space), sheet: f }), out;
    }
  }
  else {
    if (pic.m === "gpu") stiff = 3;
    Object.assign(f, pic, { alpha: f.alpha, move: m === ID ? null : m, paint: undefined });
  }
  // A dot at (0, 1/0) has no place in the picture, so it isn't drawn. A line stops at such a point and goes on after it.
  if (f.p && !(placed(f.p) && (f.r === undefined || f.r - f.r === 0))) return lose(out, f);
  if (f.pts && !settled(f.pts)) {
    lose(out, f);
    const runs = f.head ? [] : f.closed ? [f.pts.filter(placed)] : f.pts.reduce((all, p) => (placed(p) ? all.at(-1).push(p) : all.push([]), all), [[]]);
    for (const [j, pts] of runs.filter((pts) => pts.length > 1).entries()) put(out, { ...f, pts, k: `${k}~${j}` });
    return out;
  }
  if (unseen(f, st)) f.alpha = 0;
  // Some lines are drawn as shapes. In space this is done when it is known how wide they are in the picture.
  const shape = !f.fill && !f.head && (f.tip != null || f.tube || (f.pen && f.dash?.[4])) && (f.pts?.[0] ?? f.p).length === 2;
  if (shape) for (const x of drawnOut(f)) put(out, x);
  else put(out, f);
  return out;
}
// How the letters of a text are turned or stretched, or undefined if they aren't
const leaning = (m, s = 1) => (abs(m[0] - s) + abs(m[3] - s) + abs(m[1]) + abs(m[2]) > 1e-6 * s ? m.slice(0, 4).map((v) => v / s) : undefined);
// Text in a frame is a part of the picture. It has a place, a width and a height there, and turns with the picture.
function printed(f, pic, m, letter, side) {
  const s = scaleOf(m) || 1e-300;
  let q = m.slice(0, 4).map((v) => v / s);
  f.size = letter ? letter * s : f.size * pic.em;
  if (letter) f.sized = true;
  f.local = f.size / s;
  const w = widthOf(f),
    { oy } = f,
    x = pic.block ? (side - 0.5) * (longest(f, pic.block) - w) : pic.ox * 0.5 + (sign(pic.ox) * w) / 2,
    y = oy * 0.85;
  f.p = [f.p[0] + (q[0] * x + q[2] * y) * f.size, f.p[1] + (q[1] * x + q[3] * y) * f.size, ...f.p.slice(2)];
  // Mirrored letters can't be read.
  if (q[0] * q[3] < q[1] * q[2]) (q[0] = -q[0]), (q[1] = -q[1]);
  if ((q = leaning(q))) f.lin = q;
  f.set = f.print = true;
  f.wide = w * f.size;
  f.ox = f.oy = 0;
}
// ---------------------------------------------------------------- space
// A flat picture at a place in space, which is turned to the camera. free: it has the same size at any distance.
function turnedTo({ i, k, w }, pic, p, st, more) {
  const f = { m: "facing", i, ...within(st.via, { k, w }), ink: st.ink, alpha: 1, thick: 1, pic, p, st: { ...st, open: false, space: null, z: 0, on: null }, ...more };
  if (st.space && st.space !== FLOOR) f.plane = st.space;
  return f;
}
const LABELS = new Set(["text", "row", "boxed", "fitted", "part", "place"]);
const worded = (pic) => raw(pic).some((x) => x.m === "text" && !x.sized);
// A label at a place in space. It faces the camera and has the same size at any distance.
function tagged(pic, m, st, out) {
  let of = pic,
    p = [m[4], m[5], st.z];
  const [first = pic] = raw(pic.m === "place" ? pic.a : pic);
  // One that stands next to something is there in the picture too.
  if (pic.m === "place") {
    const ref = leaves(flatten(pic.ref, m, st)),
      b = bounds(ref) ?? [0, 0, 0, 0],
      zs = ref.flatMap((x) => (x.pts ?? [x.p ?? []]).map((p) => p[2] ?? 0));
    p = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, zs.length ? (min(...zs) + max(...zs)) / 2 : st.z];
    of = { ...pic, ref: { m: "spot", i: pic.i, k: "", w: 0, p: [0, 0] } };
  }
  put(out, turnedTo(first, of, p, st, { free: true, size: scaleOf(m) }));
  return out;
}

// ---------------------------------------------------------------- layers
// Marks that are drawn as one picture: { m: "layer", of: marks, alpha, lift, clip, stencil, blur, shutter, mask, cast }
// A shutter is [the name of its film, how long it is open, the name in the last picture], and way says where the group is. clip is
// a list of outlines. A stencil is a layer whose picture lets through what is under it.
const INK = new Set(["dot", "circle", "path", "text", "plate", "layer", "facing", "scene"]);
// All marks, including those in layers
export const leaves = (marks) => (marks.some((x) => x.m === "layer") ? marks.flatMap((x) => (x.m === "layer" ? leaves(x.of) : [x])) : marks);
// Applies a function to all marks, including those in layers
export const each = (marks, f) => marks.map((x) => (x.m === "layer" ? f({ ...x, of: each(x.of, f) }) : f(x)));
// Puts finished marks on top of what is there.
function add(marks, out) {
  const base = seat(out.level ?? 0, false);
  for (const x of marks) {
    if (x.level != null) out.level = max(out.level ?? 0, x.level + base);
    out.push(x.level == null || !base ? x : { ...x, level: x.level + base });
  }
  if (marks.lost) out.lost = new Set([...(out.lost || []), ...marks.lost]);
  return out;
}
// Puts what lies behind everything else first. The others are drawn above its levels. low: the level at which it begins
function sunk(marks, low = 0, out = {}) {
  if (!marks.some((x) => x.back)) return marks;
  const back = marks.filter((x) => x.back),
    range = (marks) => marks.reduce(([a, b], x) => [min(a, x.level ?? 0), max(b, x.level ?? 0)], [Infinity, low]),
    [least, most] = range(back),
    lift = (marks, by) => marks.map(({ back, ...x }) => (x.level == null ? x : { ...x, level: x.level + by }));
  const all = [...lift(back, seat(low, false) - 2 * floor(least / 2)), ...lift(marks.filter((x) => !x.back), 2 * ceil((most - least) / 2))];
  out.level = range(all)[1];
  return Object.assign(all, { lost: marks.lost });
}
// The same for the marks that were added since start
function sink(out, start, low) {
  for (let j = start; j < out.length; j++) if (out[j].back) return void sunk(out.splice(start), low, out).forEach((x) => out.push(x));
}
// Makes these marks one layer. Light can't be in a layer, because it is added to everything under it. A shadow or an
// opacity needs no layer if there is only one mark.
function whole(marks, alpha, look = {}, always = false) {
  const back = marks.filter((x) => x.back);
  // What lies behind everything else becomes a layer of its own, because other things can be between it and the rest.
  if (back.length && back.length < marks.length) {
    const under = look.shutter ? { ...look, shutter: [`${look.shutter[0]}|back`, ...look.shutter.slice(1)] } : look;
    return Object.assign([...whole(back, alpha, under, always), ...whole(marks.filter((x) => !x.back), alpha, look, always)], { lost: marks.lost });
  }
  const inky = (x) => INK.has(x.m) && (always || !lit(x)),
    ink = marks.filter(inky),
    rest = marks.filter((x) => !inky(x)).map((x) => ({ ...x, alpha: x.alpha * alpha }));
  let out;
  if (!ink.length) out = rest;
  else if (ink.length === 1 && !always && !(look.lift && ink[0].lift)) out = [...rest, { ...ink[0], ...look, alpha: ink[0].alpha * alpha }];
  else {
    const { i, k, w } = ink[0];
    out = [...rest.filter((x) => (x.level ?? 0) < (ink[0].level ?? 0)), { m: "layer", i, k, w, of: ink, alpha, thick: 1, ...look, ...(back.length && { back: true }), level: seat(ink[0].level ?? 0, false) }, ...rest.filter((x) => (x.level ?? 0) >= (ink[0].level ?? 0))];
  }
  out.lost = marks.lost;
  return out;
}
// Pages that move while a shutter is open. What is on them gets blurred, and their edges stay sharp. A film also shows the moments
// before, when the edge of its page was somewhere else, so there the page goes on beyond its edge in its own color.
function exposed(marks, { shutter: [id, open], way }) {
  let n = 0;
  const layer = ({ i, k, w }, of, more) => ({ m: "layer", i, k, w, of, alpha: 1, thick: 1, level: 0, ...more }),
    each = (x) => {
      if (!x.of) return x; // One is a page with nothing on it.
      if (!x.paper || !x.clip) return { ...x, of: x.of.map(each) };
      const [back] = x.of,
        [a, b, c, d] = back.pts,
        far = (p, q, r) => [3 * p[0] - q[0] - r[0], 3 * p[1] - q[1] - r[1]],
        around = { ...back, pts: [far(a, b, d), far(b, a, c), far(c, b, d), far(d, a, c)], paint: null };
      return { ...x, of: [back, layer(x, [around, layer(x, x.of, { clip: x.clip })], { shutter: [`${id}|${n++}`, open], way })] };
    };
  return Object.assign(marks.map(each), { lost: marks.lost });
}
// Marks that fade as one, so that what is behind doesn't show through where they overlap
export function veil(marks, alpha) {
  if (alpha >= 1) return marks;
  if (marks.length > 1) stiff = max(stiff, 1); // Whether their boxes overlap can change when they are turned.
  if (piled(marks.filter((x) => INK.has(x.m) && !lit(x)))) return whole(marks, alpha);
  const out = marks.map((x) => ({ ...x, alpha: x.alpha * alpha }));
  out.lost = marks.lost;
  return out;
}
// The same for a picture that comes in. Its sounds have their whole volume from the beginning.
function comingIn(marks, alpha) {
  const sounds = marks.filter(isSound);
  return sounds.length ? Object.assign([...sounds, ...veil(marks.filter((x) => !isSound(x)), alpha)], { lost: marks.lost }) : veil(marks, alpha);
}
const isSound = (x) => x.m === "sound";
// The marks of what the camera of a scene sees. An opacity or a shadow that the scene has got on the way is one of its picture.
function photographed({ of, eye, at, size, page, st, alpha, lift }) {
  const s = scaleOf(at),
    view = pageAt(page, at),
    [w, h, middle] = page,
    // In a frame, only what is in the frame can be seen.
    area = middle && bounds([{ m: "path", pts: [...view, [middle[0] - 0.52 * w, middle[1] - 0.52 * h], [middle[0] + 0.52 * w, middle[1] + 0.52 * h]] }]),
    all = seenBy(of, camera(eye), { m: at, size, st, page: w, area });
  for (const x of leaves(all)) {
    x.thick *= s;
    x.view = view;
    if (st.pen && (x.m === "path" || x.m === "circle") && !x.fill && !x.pen) x.pen = st.pen * x.thick;
    else if (unseen(x, st) && !x.pen) x.alpha = 0;
  }
  return lift || alpha < 1 ? whole(all, alpha, lift && { lift }) : all;
}
// The corners of the page in the picture of a camera, after the transformation at
const pageAt = ([w, h], at) => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => moved(at, [x / 2, y / 2]));
// The same for each scene among these marks. What comes after one is in the layers above it.
function developed(marks) {
  let more = 0;
  return marks.flatMap((x) => {
    const level = (x.level ?? 0) + more;
    if (x.m === "layer") return [{ ...x, level, of: developed(x.of) }];
    if (x.m !== "scene") return [more ? { ...x, level } : x];
    const all = photographed(x).map((y) => ({ ...y, level: level + (y.level ?? 0) })),
      top = all.reduce((most, y) => max(most, y.level - level), 0);
    more += top + (top & 1);
    return all;
  });
}
// Whether any two of these marks overlap or touch. A rounding error doesn't separate them.
function piled(marks) {
  const boxes = marks.map((x) => bounds([x])).filter(Boolean).sort((a, b) => a[0] - b[0]),
    bit = 1e-9 * boxes.reduce((most, b) => max(most, abs(b[0]), abs(b[1]), abs(b[2]), abs(b[3])), 0);
  let open = [];
  for (const b of boxes) {
    open = open.filter((a) => a[2] + bit >= b[0]);
    if (open.some((a) => a[1] <= b[3] + bit && b[1] <= a[3] + bit)) return true;
    open.push(b);
  }
  return false;
}
// Makes a paper out of the sheets among the marks from this one on. It is drawn behind everything, like other papers.
function sheeted(out, from, [x0, y0, x1, y1]) {
  // The sheets in some marks, and what else is there
  const apart = (marks) => {
    const sheets = [],
      rest = [];
    for (const x of marks) {
      if (x.sheet) sheets.push(x);
      else if (x.m !== "layer") rest.push(x);
      else {
        const [a, b] = apart(x.of);
        if (a.length) sheets.push({ ...x, of: a });
        if (!a.length) rest.push(x);
        else if (b.length) rest.push({ ...x, of: b });
      }
    }
    return [sheets, rest];
  };
  const [over, rest] = apart(out.slice(from));
  if (!over.length) return;
  out.length = from;
  out.push({ ...leaves(over)[0].sheet, alpha: 1, over, there: opacityAt(over, [(x0 + x1) / 2, (y0 + y1) / 2]) }, ...rest);
}
const opacityAt = (sheets, p) => sheets.reduce((most, x) => max(most, x.alpha * (x.m !== "layer" ? +covers(x.pts, p) : !x.clip || x.clip.some((pts) => covers(pts, p)) ? opacityAt(x.of, p) : 0)), 0);
// The same marks while a new paper comes in as a sheet. What stands on it already has its ink, and the rest has that of the last
// one. page: the colors of the page that the picture is on
export function standing(marks, page) {
  const papers = marks.filter((x) => x.m === "paper"),
    first = [[...page.paper], [...page.ink]];
  if (!papers.some((x) => x.over)) return marks;
  return marks.flatMap((x) => {
    if (!INK.has(x.m)) return [x];
    const b = !x.p && bounds([x]),
      p = x.p ?? (b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0]);
    return whole([x], 1, { paper: papers.reduce((under, { c, on, over }) => (over && opacityAt(over, p) < 0.5 ? under : [c, on]), first) }, true);
  });
}
// The paper at a point and its ink, if there are sheets with a paper of their own
function paperAt(marks, p, seen = 1, under = null) {
  for (const x of marks) {
    if (x.m !== "layer" || (x.clip && !x.clip.some((pts) => covers(pts, p)))) continue;
    const alpha = seen * x.alpha;
    if (!x.paper) under = paperAt(x.of, p, alpha, under);
    else if (covers(x.of[0].pts, p)) under = under && alpha < 1 ? x.paper.map((c, i) => ({ mix: [under[i], c, alpha] })) : x.paper;
  }
  return under;
}
export function covers(pts, [x, y]) {
  let is = false,
    a = pts[pts.length - 1];
  for (let i = 0; i < pts.length; i++) {
    const b = pts[i];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) is = !is;
    a = b;
  }
  return is;
}
// What cuts a picture: the inside of closed shapes, or else a stencil of what these marks cover
function cutter(marks) {
  const closed = (x) => x.m === "circle" || (x.m === "path" && (x.closed || x.fill));
  if (marks.every(closed)) return { clip: marks.flatMap((x) => (x.m === "circle" ? [cutting(x.p, x.r)] : loops(x))) };
  const of = marks.filter((x) => INK.has(x.m)).map((x) => (closed(x) ? { ...x, fill: true, paint: null } : x));
  return { stencil: { m: "layer", of, alpha: 1, thick: 1 } };
}
// The part of a closed shape where room, a function of a point, isn't negative. It is cut off along a straight line, or a plane.
export function cutoff(pts, room) {
  const far = pts.map(room);
  if (far.every((v) => v >= 0)) return pts;
  return pts.flatMap((b, i) => {
    const j = i ? i - 1 : pts.length - 1,
      cut = far[i] < 0 !== far[j] < 0 ? [onWay(pts[j], b, far[j] / (far[j] - far[i]))] : [];
    return far[i] < 0 ? cut : [...cut, b];
  });
}
// The point that is this part of the way from a to b
export const onWay = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// The separate outlines of a path
export function loops({ pts, cuts }) {
  if (!cuts) return [pts];
  const ends = [0, ...cuts, pts.length];
  return cuts.concat(0).map((_, n) => pts.slice(ends[n], ends[n + 1]));
}
// The other way around: a path with these outlines. cuts says where in pts each one after the first begins.
export function pathOf(all) {
  let at = 0;
  const cuts = all.slice(0, -1).map((l) => (at += l.length));
  return { pts: all.flat(), cuts: cuts.length ? cuts : undefined };
}
// Gives marks without a color one, so that they don't depend on the paper of the whole picture any more.
const inked = (marks, on) => marks.map((x) => (x.of && x.m === "layer" ? { ...x, of: inked(x.of, on) } : x.paint || (x.ink && !("on" in x.ink && !x.ink.on)) ? x : { ...x, ink: x.ink ? { on } : on }));
// A function of a point, with the coordinates that its points are in and the part of them that is needed
function material(by, m, marks) {
  const out = { i: by.i, shader: by.shader, u: by.u, fields: by.fields, cam: by.cam, image: by.image, ball: by.ball, m };
  if (marks) out.box = room(marks, m);
  return out;
}
// The box around marks in the coordinates of m, with some room for the width of lines
export function room(marks, m) {
  const b = bounds(marks, false, undo(m));
  if (!b) return null;
  const s = scaleOf(m) || 1,
    pen = max(0, ...marks.map((x) => (x.fill || x.m === "text" ? 0 : x.pen ?? 0))) / s,
    more = pen || (marks.some((x) => !x.fill && x.m !== "text") ? 0.03 * max(b[2] - b[0], b[3] - b[1]) : 0);
  return [b[0] - more, b[1] - more, b[2] + more, b[3] + more];
}
// The pictures of a loop or a function, and what they were made from. See memory.
class Note {
  made = null;
  constructor(R, at, uses, by, old) {
    Object.assign(this, { R, at, uses, by, old, since: R?.reads });
    if (!R) return;
    // What this picture says about its time, how long it takes to leave, and whether it asks for the color of the paper is noted
    // here, and then told to the one around it.
    this.around = { timed: R.timed, till: R.till, going: R.going, asked: R.asked };
    Object.assign(R, { timed: false, till: Infinity, going: 0, asked: false });
  }
  keep(made) {
    const { R, around, old } = this;
    if (!R) return made;
    this.made = old && identical(made, old, [R.theme.ink, R.theme.paper]) ? keeping(old) : made;
    this.old = null;
    const { timed, till, going, asked, clock } = R;
    Object.assign(this, { timed, till, going, asked, from: clock, moment: timed && R.moment() });
    Object.assign(R, around);
    this.tell();
    this.uses = this.uses.map((x) => (typeof x !== "function" || !x.lazy ? x : x.read > this.since ? x() : UNUSED));
    R.newer.set(this.at, this);
    return this.made;
  }
  tell() {
    const { R, timed, till, going, asked } = this;
    if (timed) (R.timed = true), (R.till = min(R.till, till));
    if (going) R.going = max(R.going ?? 0, going);
    if (asked) R.asked = true;
  }
  // Whether it is still the same, as far as it goes by the clock
  lasts() {
    const { R, timed, from, till, moment } = this;
    if (!timed) return true;
    if (R.shift || R.touched || !(R.clock >= from && R.clock < till)) return false;
    const now = R.moment();
    return now.length === moment.length && now.every((x, i) => x === moment[i]);
  }
}
const UNUSED = Symbol("unused");
// Whether a picture that has been made again is the same as before. own: the colors of the paper, which are known by being these
// very lists. What comes by a motion has the same picture in it twice, or else two different ones. To compare large pictures
// would take longer than it saves, so left says how many things are looked at.
function identical(a, b, own, left = { n: 400 }) {
  if (a === b || (a !== a && b !== b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || --left.n < 0) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length || own.includes(a) || own.includes(b)) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !identical(a[i], b[i], own, left)) return false;
    return a.length !== 4 || SHADES.every((x) => a[x] === b[x] || identical(a[x], b[x], own, left));
  }
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype || (a.whole && (a.a === a.whole) !== (b.a === b.whole))) return false;
  let more = 0;
  for (const k in a) {
    if (a[k] !== b[k] && !identical(a[k], b[k], own, left)) return false;
    more++;
  }
  for (const k in b) more--;
  return !more;
}
const SHADES = ["mix", "faded", "side", "sheet", "on"]; // what a color was made from
// A row of the same pictures is the same row, so that it doesn't have to be measured again. They are found by their first picture.
const rows = new WeakMap();
function kept(row) {
  const { items, gap, ...more } = row,
    all = rows.get(items[0]) ?? [],
    was = all.find((x) => x.items.length === items.length && items.every((p, i) => p === x.items[i]) && unchanged(x.gap, gap) && Object.keys(more).every((k) => x[k] === more[k]));
  if (was) return keeping(was);
  if (!items.length) return row;
  rows.set(items[0], [row, ...all.slice(0, 3)]);
  return row;
}
// Whether two inputs of a loop are the same. Points, colors and records are often made again with the same numbers in them, but
// it would take too long to compare large lists and pictures.
const unchanged = (a, b, deep = 6) => {
  if (a === b || (a !== a && b !== b)) return true;
  if (!deep || !a || !b || typeof a !== "object" || typeof b !== "object" || a instanceof Map) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length || a.length > 16) return false;
    for (let i = 0; i < a.length; i++) if (!unchanged(a[i], b[i], deep - 1)) return false;
    return true;
  }
  // A style is made again wherever it is used, and so is what a picture gets by its name. They are the same if the picture is.
  if (typeof (a.m ?? b.m) === "string" && !(a.m === "style" && b.m === "style")) return false;
  let more = 0;
  for (const k in a) {
    if (!unchanged(a[k], b[k], deep - 1)) return false;
    more++;
  }
  for (const k in b) more--;
  return !more;
};
const placed = (p) => p[0] - p[0] === 0 && p[1] - p[1] === 0;
// Whether all points of a path are placed. A picture can have 50,000 of them in each frame, so this and the next one are plain
// loops without calls.
function settled(pts) {
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!(p[0] - p[0] === 0 && p[1] - p[1] === 0)) return false;
  }
  return true;
}
// The points of a path that is moved by m. In space z is the height of its plane, and a height is multiplied by s.
function carried(pts, [a, b, c, d, e, f], s, z, space) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      x = p[0],
      y = p[1];
    if (space || p.length === 3) out.push([a * x + c * y + e, b * x + d * y + f, (p[2] ?? 0) * s + z]);
    else out.push([a * x + c * y + e, b * x + d * y + f]);
  }
  return out;
}
function lose(out, f) {
  (out.lost ||= new Set()).add(f.i);
  return out;
}
// Samples f from a to b, close enough that the curve looks smooth. Every second value is compared with its
// two neighbors, and if it is far from their middle, more samples are taken.
function along(f, a, b, rule) {
  let off = null;
  for (let n = 480, had = null; ; n *= 2) {
    const all = [];
    for (let j = 0; j <= n; j++) all.push(had && j % 2 === 0 ? had[j / 2] : f(a + ((b - a) * j) / n));
    off ||= rule(all);
    let rough = 0;
    for (let j = 1; j < n; j += 2) if (off(all[j], all[j - 1], all[j + 1])) rough++;
    if (n >= 7680 || rough < n / 100) return all;
    had = all;
  }
}
// How many corners a circle has. If the width of the page is known, small ones have fewer, so that they are still less than a
// tenth of a pixel off in a picture that is 2,160 pixels wide.
export const facets = (r, page) => (page ? 4 * ceil(min(240, max(16, 388 * sqrt(r / page))) / 4) : 96);
// The corners of a polygon with n sides around a circle with a radius of 1
const TURNS = new Map();
function turnsOf(n) {
  if (!TURNS.has(n)) TURNS.set(n, Array.from({ length: n }, (_, i) => [cos((TAU * i) / n), sin((TAU * i) / n)]));
  return TURNS.get(n);
}
export const around = ([x, y], r, n) => turnsOf(n).map(([c, s]) => [x + r * c, y + r * s]);
// A circle that is stretched to an ellipse, as an outline
function oval(r, m, page, z) {
  const pts = turnsOf(facets(r * hypot(m[0], m[1], m[2], m[3]) * Math.SQRT1_2, page)).map(([c, s]) => {
    const x = m[0] * r * c + m[2] * r * s + m[4],
      y = m[1] * r * c + m[3] * r * s + m[5];
    return z == null ? [x, y] : [x, y, z];
  });
  return z == null ? remake(pts, (way) => oval(r, mul(way, m), page)) : pts;
}

const pinned = ([a, b, c, d], [x, y] = [0, 0]) => [a, b, c, d, x - a * x - c * y, y - b * x - d * y];
// A picture without the parts of its groups that don't have this in them, or null if it isn't found
function branch(p, is) {
  if (is(p)) return p;
  const found = [p.a, p.b, ...(p.items ?? [])].map((x) => x?.m && branch(x, is)).filter(Boolean);
  if (!found.length) return null;
  return p.m === "group" ? { ...p, items: found } : DRESS.has(p.m) || p.m === "xf" ? { ...p, a: found[0] } : p;
}
// The picture inside its styles.
const DRESS = new Set(["style", "enter", "draw", "boxed", "layer", "fill", "loose", "behind", "rimmed"]);
const bare = (p) => (DRESS.has(p.m) ? bare(p.a) : p);
// What is behind or beside the pictures doesn't move as they do.
const isGround = (p) => ["paper", "sound", "frame"].includes(bare(p).m);
// A picture without its own value for a style, because of two styles on the same thing the later one counts. The parts of
// a group or a row keep theirs, the text in a box does when the box gets a color, and so does a picture that a function
// was given (a guest).
function renewed(p, key) {
  const color = key === "ink";
  if (!styled(p) || p.guest || (color && p.m === "boxed")) return p;
  const a = renewed(p.a, key);
  if (color && p.m === "fill") return a;
  if (p.m === "style" && p[key] != null) return { ...p, a, [key]: undefined };
  return a === p.a ? p : { ...p, a };
}
// The text that this is a part of: t for t.part("gap").boxed
const wholeOf = (p) => ((p = bare(p)).m === "part" ? wholeOf(p.a) ?? bare(p.a) : null);
// Where a picture has been moved as a whole, as the map from its own coordinates to those of the page
const wayOf = (p, m) => (p.m === "xf" ? wayOf(p.a, mul(m, p.x)) : DRESS.has(p.m) ? wayOf(p.a, m) : p.m === "group" && p.items.length === 1 ? wayOf(p.items[0], m) : m);
// Whether a picture is a whole scene that changes places with another one, perhaps with something drawn around it
const isPage = (p) => p.m === "sheet" || (p.m === "layer" && isPage(p.a)) || (p.m === "group" && p.items.some(isPage));
const isPart = (p) => !!wholeOf(p) || !!(bare(p).many && bare(p).items.length && bare(p).items.every(isPart));
// How far the page has moved a picture. It can have been made again since, as in label("A").spoken.now after label("A").
const spotOf = (spots, p) => p && (spots.get(p) ?? [...spots].findLast(([q]) => twins(p, q))?.[1]);
const twins = (a, b) => a === b || (!!a && !!b && typeof a === "object" && typeof b === "object" && a.length === b.length && Object.keys({ ...a, ...b }).every((x) => OWN.has(x) || twins(a[x], b[x])));
const OWN = new Set(["w", "k", "via", "called", "maker", "kin", "piece", "line", "now", "came", "heard", "said", "yet", "start"]); // who made it, and what the narrator says
// A picture that has only one side of the page as its place, like title.at(center)
const lineOf = (p) => (p.line ? p : DRESS.has(p.m) ? ((q) => q && { line: { ...p, a: q.line }, side: q.side, past: q.past })(lineOf(p.a)) : null);
const dress = (p, more) => (DRESS.has(p.m) ? { ...p, a: dress(p.a, more) } : { ...p, ...more });
const face = (p, bold = !!p.bold, font = p.font ?? null) => (DRESS.has(p.m) ? face(p.a, bold || !!p.a.bold, p.a.font ?? font) : { bold, font });
// Whether a picture has no position of its own. Mostly its type says so (see free in types.js).
const homeless = (p) => (p.many ? p.items.every(homeless) : p.m === "boxed" ? bare(p.a).m !== "xf" : !!(p.of || p.by?.image || ["text", "row", "fit"].includes(p.m) || (DRESS.has(p.m) && homeless(p.a))));
// A curve through all points that doesn't make loops or overshoot where they are close together (centripetal Catmull-Rom).
// If it ends where it began, it is smooth there too.
function smoothed(pts, graph) {
  pts = pts.filter((p, i) => !i || p.some((x, j) => x !== pts[i - 1][j]));
  const n = pts.length - 1;
  if (n < 2) return pts;
  const round = pts[0].every((x, j) => x === pts[n][j]),
    wide = graph ? pts[0].map((_, j) => max(...pts.map((p) => p[j])) - min(...pts.map((p) => p[j])) || 1) : pts[0].map(() => 1),
    get = (i) => (i >= 0 && i <= n ? pts[i] : round ? pts[(i + n) % n] : i < 0 ? pts[0].map((x, j) => 2 * x - pts[1][j]) : pts[n].map((x, j) => 2 * x - pts[n - 1][j])),
    step = (a, b) => hypot(...a.map((x, j) => (x - b[j]) / wide[j])) ** 0.5 || 1e-9,
    parts = n > 60 ? 10 : 24,
    out = [pts[0]];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => get(i + k)),
      [u, v, w] = [step(a, b), step(b, c), step(c, d)],
      // the directions at b and c, for a time that goes from 0 to 1 between them
      from = b.map((x, j) => v * ((x - a[j]) / u - (c[j] - a[j]) / (u + v) + (c[j] - x) / v)),
      to = c.map((x, j) => v * ((x - b[j]) / v - (d[j] - b[j]) / (v + w) + (d[j] - x) / w));
    for (let k = 1; k <= parts; k++) {
      const t = k / parts;
      out.push(b.map((x, j) => (2 * t ** 3 - 3 * t ** 2 + 1) * x + (t ** 3 - 2 * t ** 2 + t) * from[j] + (3 * t ** 2 - 2 * t ** 3) * c[j] + (t ** 3 - t ** 2) * to[j]));
    }
  }
  return out;
}
// The same line with round corners. Each is an arc that begins r from the corner. Two arcs share the way between their corners.
function cornered(pts, r) {
  const out = [pts[0]],
    end = pts.length - 1,
    steps = end > 60 ? 10 : 30;
  for (let i = 1; i < end; i++) {
    const p = pts[i],
      // the directions from the corner to the points before and after it, and how far the arc goes on each side
      [[a, u], [b, v]] = [i - 1, i + 1].map((k) => {
        const l = hypot(...p.map((x, j) => pts[k][j] - x)) || 1;
        return [p.map((x, j) => (pts[k][j] - x) / l), min(r, k % end ? l / 2 : l)];
      }),
      w = hypot(...a.map((x, j) => x - b[j])) / 2; // With this weight for the corner, the arc is a part of a circle.
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        [x, y, z] = [(1 - t) ** 2, 2 * t * (1 - t) * w, t ** 2];
      out.push(p.map((c, k) => c + (x * u * a[k] + z * v * b[k]) / (x + y + z)));
    }
  }
  if (pts.length > 1) out.push(pts.at(-1));
  return out;
}
// The outlines in the path of an SVG file, where y goes down. drawing: the number of this path, by which its marks are known
const drawings = new Map();
function outlines(d) {
  if (drawings.has(d)) return drawings.get(d);
  const written = d;
  d = d.replaceAll("−", "-");
  const all = [];
  let x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, was = "", now;
  const go = (a, b) => now.push([(x = a), -(y = b)]);
  const bend = (...c) => {
    const pts = [[x, y], ...c];
    for (let i = 1; i <= 16; i++) {
      let q = pts;
      while (q.length > 1) q = q.slice(1).map((p, j) => [q[j][0] + ((p[0] - q[j][0]) * i) / 16, q[j][1] + ((p[1] - q[j][1]) * i) / 16]);
      now.push([q[0][0], -q[0][1]]);
    }
    [cx, cy] = pts.at(-2);
    [x, y] = pts.at(-1);
  };
  for (const [, op, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*)/g)) {
    const v = [...rest.matchAll(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)].map(Number),
      O = op.toUpperCase(),
      n = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[O];
    if (n === undefined) throw new Fault(`The path of an SVG file can’t have the letter “${op}”.`, null, "It is the text in d=\"…\", like M0 0 L10 0 L5 8 Z.");
    if (O === "Z") [x, y] = [sx, sy];
    for (let i = 0; n && i + n <= v.length; i += n) {
      const near = op !== O,
        P = (j) => [v[i + j] + (near ? x : 0), v[i + j + 1] + (near ? y : 0)];
      if (O === "M" && !i) (all.push((now = []))), go(...P(0)), ([sx, sy] = [x, y]);
      else {
        if (!now) throw new Fault("The path of an SVG file has to start with an M.", null, "Like this: M0 0 L10 0 L5 8 Z");
        if (O === "M" || O === "L") go(...P(0));
        else if (O === "H") go(v[i] + (near ? x : 0), y);
        else if (O === "V") go(x, v[i] + (near ? y : 0));
        else if (O === "C") bend(P(0), P(2), P(4));
        else if (O === "S") bend(/[CS]/.test(was) ? [2 * x - cx, 2 * y - cy] : [x, y], P(0), P(2));
        else if (O === "Q") bend(P(0), P(2));
        else if (O === "T") bend(/[QT]/.test(was) ? [2 * x - cx, 2 * y - cy] : [x, y], P(0));
        else if (O === "A") swing(v.slice(i, i + 5), P(5));
      }
      was = O;
    }
    was = O;
  }
  // An arc of an ellipse, from its radii, its angle and two flags
  function swing([rx, ry, turn, big, over], [X, Y]) {
    const a = (turn * PI) / 180, c = cos(a), s = sin(a), dx = (x - X) / 2, dy = (y - Y) / 2, u = c * dx + s * dy, w = c * dy - s * dx;
    [rx, ry] = [abs(rx), abs(ry)];
    if (!rx || !ry) return go(X, Y);
    const k = max(1, sqrt((u / rx) ** 2 + (w / ry) ** 2));
    (rx *= k), (ry *= k);
    const q = sqrt(max(0, (rx * rx * ry * ry - rx * rx * w * w - ry * ry * u * u) / (rx * rx * w * w + ry * ry * u * u || 1))) * (big === over ? -1 : 1),
      [U, W] = [(q * rx * w) / ry, (-q * ry * u) / rx],
      [mx, my] = [c * U - s * W + (x + X) / 2, s * U + c * W + (y + Y) / 2],
      from = Math.atan2((w - W) / ry, (u - U) / rx);
    let by = Math.atan2((-w - W) / ry, (-u - U) / rx) - from;
    if (over && by < 0) by += TAU;
    if (!over && by > 0) by -= TAU;
    const n = max(2, Math.ceil(abs(by) / 0.12));
    for (let i = 1; i <= n; i++) {
      const [p, r] = [rx * cos(from + (by * i) / n), ry * sin(from + (by * i) / n)];
      now.push([c * p - s * r + mx, -(s * p + c * r + my)]);
    }
    [x, y] = [X, Y];
  }
  const out = { ...pathOf(all), drawing: drawings.size + 1 };
  if (!out.pts.length) throw new Fault("This path has no points.", null, "Like this: M0 0 L10 0 L5 8 Z");
  drawings.set(written, out);
  return out;
}
// A rectangle with round corners
// The directions from the middle of each round corner to the points on it
const CORNERS = [2, 3, 0, 1].map((q) => Array.from({ length: 13 }, (_, i) => ((a) => [cos(a), sin(a)])(((q + i / 12) * PI) / 2)));
export function rounded(x0, y0, x1, y1, r) {
  [x0, x1] = [min(x0, x1), max(x0, x1)];
  [y0, y1] = [min(y0, y1), max(y0, y1)];
  r = min(abs(r), (x1 - x0) / 2, (y1 - y0) / 2);
  const out = [];
  for (let c = 0; c < 4; c++) {
    const x = c % 3 ? x1 - r : x0 + r,
      y = c < 2 ? y0 + r : y1 - r;
    for (const [u, v] of CORNERS[c]) out.push([x + r * u, y + r * v]);
  }
  return out;
}
// The words of a text, each with the number of lines that end in front of it. A number stays together with its unit.
function pieces(s) {
  const out = [];
  let was = "";
  for (const { index: from, 0: w } of s.matchAll(/\S+/g)) {
    const last = out.at(-1),
      to = from + w.length,
      ends = last ? s.slice(last.to, from).split("\n").length - 1 : 0;
    if (last && !ends && tied(was, w)) last.to = to;
    else out.push({ from, to, ends });
    was = w;
  }
  return out;
}
// Where the lines of a text begin and end, if none is longer than n letters
function broken(s, n) {
  const out = [];
  let [from, end] = [0, 0];
  pieces(s).forEach((w, i) => {
    if (i && (w.ends || w.to - from > n)) {
      out.push([from, end]);
      for (let k = 1; k < w.ends; k++) out.push([end, end]); // a line without words
      from = w.from;
    }
    if (!i) from = w.from;
    end = w.to;
  });
  return [...out, [from, end]];
}
// The parts of a text that are between two of its letters
function clip(runs, from, to) {
  let at = 0;
  return runs.map(([s, ...look]) => {
    const a = at;
    at += s.length;
    return [s.slice(max(0, from - a), max(0, to - a)), ...look];
  }).filter(([s]) => s);
}
const some = (t, from, to) => ({ s: t.s.slice(from, to), runs: t.runs && clip(t.runs, from, to) });
// Where the letter n of a text begins, in ems from its left end
function startOf(t, n) {
  if (!n) return 0;
  const gap = t.spaced?.[0] ?? 0;
  let end = 0;
  const i = t.runs?.findIndex(([s]) => (end += s.length) > n) ?? -1,
    look = t.runs?.[i]?.[2],
    first = look && end - t.runs[i][0].length; // the first letter of the same part
  // In Q_L^T, the T begins where the L does.
  if (look?.above || (look?.small && n > first)) return startOf(t, look.above ? first - t.runs[i - 1][0].length : first) + (n > first ? widthOf({ ...t, ...some(t, first, n) }) + gap - roomAfter(look) : 0);
  return widthOf({ ...t, ...some(t, 0, n) }) + gap;
}
// A text in these lines. If it is spoken, each line keeps what is known about its words.
function inRows(t, cuts) {
  const block = cuts.map(([from, to]) => some(t, from, to)),
    up = (n) => (cuts.length - 1) / 2 - n;
  let first = 0;
  const items = cuts.map(([from, to], n) => {
    const line = { ...t, ...block[n], k: `${t.k}/${n}`, block, line: up(n), oy: up(n) * (LINE / 0.85) },
      next = first + wordsOf(line.s).length;
    if (t.heard) {
      line.heard = t.heard.slice(first, next);
      line.yet = line.heard[0] >= t.start;
      line.now = t.now && t.now[0] >= from && t.now[1] <= to ? t.now.map((i) => i - from) : null;
      line.came = [line.heard[0] ?? Infinity, line.now ? t.came[1] : Infinity];
    }
    if (t.said) line.said = ((x) => (x.some((k) => k < 1) ? x : undefined))(t.said.slice(first, next));
    first = next;
    return line;
  });
  return { m: "group", of: t, items };
}
// A text in lines that are at most as wide as its box and about equally long. If it is still higher than the box or a word is
// wider, its letters get smaller. The last few results are kept.
const fittings = new Map();
function fitted({ of: t, w, h, at }, st) {
  const size = st.letter || (t.em ? t.size * st.thick * t.em : 0),
    look = { font: st.font ?? t.font ?? null, bold: t.bold || st.bold, spaced: st.spaced, mixed: t.mixed };
  if (!size) throw new Fault("This text has no size in the picture, so it can’t fill a width.", at, "Give it one, like t.size(0.5).wrap(width: 4), or give the picture a frame.");
  const key = [ruling(), t.s, look.font, look.bold, look.spaced, st.leading, size, w, h, t.mixed ? JSON.stringify(t.runs) : inlaid(t)].join("\n");
  if (!fittings.has(key)) {
    if (fittings.size > 999) fittings.clear();
    fittings.set(key, fitting(t, look, w / size, h / size, st.leading || LINE, min(1.1, st.leading || 2), size));
  }
  const { cuts, k } = fittings.get(key),
    lines = inRows(t, cuts);
  return k < 1 ? { m: "style", a: lines, letter: size * k } : lines;
}
// Here w and h are in letters, each line is lead lower than the one before it, and one line is low high.
function fitting(t, look, w, h, lead, low, size) {
  const wide = (from, to, k = 1) => widthOf({ ...look, local: size * k, ...some(t, from, to) }),
    [n, nn] = ["n", "n n"].map((s) => widthOf({ ...look, mixed: false, s })),
    words = pieces(t.s);
  if (!words.length) return { cuts: [[0, 0]], k: 1 };
  words.forEach((x, i) => Object.assign(x, { wide: wide(x.from, x.to), at: i && words[i - 1].at + words[i - 1].wide + nn - 2 * n }));
  const long = (i, j) => words[j].at + words[j].wide - words[i].at,
    longest = max(...words.map((x) => x.wide)),
    lines = (room) => {
      let [all, i] = [1, 0];
      words.forEach((x, j) => (x.ends || long(i, j) > room) && ((all += max(1, x.ends)), (i = j)));
      return all;
    },
    fits = (k) => longest * k <= w && ((lines(w / k) - 1) * lead + low) * k <= h;
  let k = 1;
  if (!fits(1)) {
    k = 0;
    for (let step = 0.5; step > 1e-7; step /= 2) if (fits(k + step)) k += step;
  }
  // The same number of lines, about equally long, and with their breaks where the sentence has them. A line that is ten letters
  // longer than the others is as bad as one that ends with "the".
  const room = w / k,
    ends = lines(room),
    usual = long(0, words.length - 1) / n / ends,
    said = words.map((x) => t.s.slice(x.from, x.to)),
    inlays = inlaid(t),
    apart = (j) => sense(said, j) + (inlays.some(([from, to]) => from < words[j].from && words[j].from < to) ? 8 : 0),
    empty = words.reduce((all, x) => all + max(0, x.ends - 1), 0),
    begins = []; // begins[l][j]: with which word the line begins that is number l and ends before word j
  let cost = [0, ...words.map(() => Infinity)];
  for (let l = ends - empty; l > 0; l--) {
    const next = cost.map(() => Infinity),
      from = [];
    for (let j = 1; j <= words.length; j++)
      for (let i = j - 1; i >= 0 && (i === j - 1 || long(i, j - 1) <= room); i--) {
        const c = cost[i] + (long(i, j - 1) / n) ** 2 / usual + (words[j]?.ends === 0 ? apart(j) : 0) + (i < j - 1 ? 0 : j < words.length ? 4 : 6.7);
        if (c < next[j]) (next[j] = c), (from[j] = i);
        if (words[i].ends) break;
      }
    begins.push(from);
    cost = next;
  }
  const cuts = [];
  for (let j = words.length, l = begins.length - 1; l >= 0; l--) {
    const i = begins[l][j];
    cuts.unshift([words[i].from, words[j - 1].to]);
    for (let e = 1; e < words[i].ends; e++) cuts.unshift([words[i].from, words[i].from]); // a line without words
    j = i;
  }
  // Next to a space there can be a little more room than between letters.
  return { cuts, k: min(k, w / max(...cuts.map(([from, to]) => wide(from, to, k)))) };
}
// Where the pieces of a text are that have a look of their own, like the one in "Still wrong {"9 times in 10" #red}"
function inlaid(t) {
  let at = 0;
  return (t.runs ?? []).flatMap(([s, ink, look]) => ((at += s.length), ink || look ? [[at - s.length, at]] : []));
}
// Whether a text has parts with another weight, typeface or size or with a box, so that they have to be measured one by one
const mixed = (runs) => !!runs?.some(([, , look]) => look?.bold || look?.font || look?.box || look?.small);
// The width of the longest line of a paragraph. Each of its lines needs it, so the last answer is remembered.
const longs = new WeakMap();
function longest(f, block) {
  const by = `${ruling()} ${f.font} ${f.bold} ${f.spaced} ${f.mixed && f.local}`;
  let known = longs.get(block);
  if (known?.by !== by) longs.set(block, (known = { by, w: max(...block.map((line) => widthOf({ ...f, ...line }))) }));
  return known.w;
}
// How much of these lines of text has been said, as a part of their width. A word counts while it comes.
function told(lines) {
  let [is, was] = [0, 0];
  for (const x of lines) {
    const wide = widthOf(x),
      n = x.said ? x.said.findLastIndex((k) => k > 0) : -1,
      ends = [...x.s.matchAll(/\S+/g)].map((w) => w.index + w[0].length),
      upto = (j) => (j < 0 ? 0 : widthOf({ ...x, ...some(x, 0, ends[j]) }));
    was += wide;
    is += !x.said ? wide : n < 0 ? 0 : upto(n - 1) + x.said[n] * (upto(n) - upto(n - 1));
  }
  return was ? is / was : 1;
}
// A shape up to a part k of its size in a direction
function upTo(pts, [x, y], k) {
  const at = pts.map((p) => p[0] * x + p[1] * y),
    from = min(...at),
    end = from + k * (max(...at) - from);
  return pts.map((p, i) => (at[i] > end ? [p[0] - (at[i] - end) * x, p[1] - (at[i] - end) * y, ...p.slice(2)] : p));
}
// The part of these marks that has been drawn at t. Each takes as long as its line is.
function drawn(all, t) {
  const marks = leaves(all);
  const pens = marks.map((m) => {
    if (m.m === "text") return 0.5 * [...m.s].length * m.size;
    if (m.m === "circle" || m.m === "path") return max(1e-9, lengthOf(m));
    return 0;
  });
  // Letters are measured in letters and lines in the units of the picture, so each kind gets a share by its number.
  const kinds = [marks.map((m) => m.m === "text"), marks.map((m) => m.m === "circle" || m.m === "path")].map((is) => is.map((x, i) => (x ? pens[i] : 0)).reduce((a, b) => a + b, 0)),
    counts = [marks.filter((m) => m.m === "text").length, marks.filter((m) => m.m === "circle" || m.m === "path").length],
    count = marks.filter((m) => m.m !== "gpu" && m.m !== "sound" && m.m !== "frame" && m.m !== "paper").length || 1;
  const share = marks.map((m, i) => (m.m === "text" ? (pens[i] / (kinds[0] || 1)) * counts[0] : m.m === "circle" || m.m === "path" ? (pens[i] / (kinds[1] || 1)) * counts[1] : m.m === "dot" || m.m === "plate" ? 1 : 0) / count);
  let at = 0,
    i = 0;
  const part = (m) => {
    if (m.m === "layer") return [{ ...m, of: m.of.flatMap(part) }].filter((x) => x.of.length);
    const n = i++,
      k = share[n] ? (t - at) / share[n] : 1;
    at += share[n];
    if (k >= 1 - 1e-9) return [m];
    if (k <= 0) return [];
    if (m.m === "text") return [{ ...m, typed: k }];
    if (m.m === "dot") return [{ ...m, thick: m.thick * k }];
    if (m.m === "plate") return [{ ...m, alpha: m.alpha * k }];
    // A filled shape gets its outline first and is filled at the end.
    const line = m.fill ? min(1, k / 0.75) : k,
      out = [{ ...m, m: "path", fill: false, closed: false, pts: along1(strokeOf(m), line), head: m.head && line > 0.02, k: m.k + "~pen" }];
    if (m.fill && k > 0.75) out.push({ ...m, alpha: m.alpha * (4 * k - 3) });
    return out;
  };
  return all.flatMap(part);
}
const apart = (a, b) => (a.length === 2 ? hypot(a[0] - b[0], a[1] - b[1]) : hypot(...a.map((x, j) => x - b[j])));
// How far it is to each point of a line, measured along the line. A line that stays the same is measured only once.
const traced = new WeakMap();
function paces(pts) {
  let far = traced.get(pts);
  if (!far) {
    far = new Float64Array(max(1, pts.length));
    for (let i = 1; i < pts.length; i++) far[i] = far[i - 1] + apart(pts[i], pts[i - 1]);
    traced.set(pts, far);
  }
  return far;
}
// The line that a pen follows to draw this. If it's closed, it comes back to its first point.
const strokes = new WeakMap();
function strokeOf(m) {
  if (m.m === "path" && !m.closed) return m.pts;
  const by = m.pts ?? m;
  if (!strokes.has(by)) strokes.set(by, m.m === "circle" ? [...around(m.p, m.r, 120), [m.p[0] + m.r, m.p[1]]] : [...m.pts, m.pts[0]]);
  return strokes.get(by);
}
const lengthOf = (m) => (m.m === "circle" ? TAU * m.r : paces(m.pts).at(-1) + (m.closed && m.pts.length ? apart(m.pts[0], m.pts.at(-1)) : 0));
// The first part of a line
function along1(pts, t) {
  const cum = paces(pts),
    far = t * cum.at(-1);
  let j = 1;
  while (j < pts.length - 1 && cum[j] < far) j++;
  const k = min(1, max(0, (far - cum[j - 1]) / (cum[j] - cum[j - 1] || 1)));
  return [...pts.slice(0, j), pts[j - 1].map((x, n) => x + (pts[j][n] - x) * k)];
}
// text: false leaves out text without a size of its own. by is a transformation to apply first.
export function bounds(marks, text, by) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => {
    if (by) [x, y] = moved(by, [x, y]);
    if (x - x !== 0 || y - y !== 0) return; // infinite or undefined
    add0(x, y);
  };
  const add0 = (x, y) => {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const a of marks) {
    if (a.view) {
      // What a camera sees of a wide ground is no larger than its picture.
      const own = bounds([{ ...a, view: null }], text, by),
        b = own && overlap(own, bounds([{ m: "path", pts: a.view }], text, by));
      if (b) add0(b[0], b[1]), add0(b[2], b[3]);
    } else if (a.m === "circle" && !by) add(a.p[0] - a.r, a.p[1] - a.r), add(a.p[0] + a.r, a.p[1] + a.r);
    else if (a.m === "circle") {
      const [x, y] = moved(by, a.p),
        [w, h] = [a.r * hypot(by[0], by[2]), a.r * hypot(by[1], by[3])];
      add0(x - w, y - h), add0(x + w, y + h);
    }
    else if (a.m === "text" && a.set) for (const [x, y] of corners(a)) add(x, y);
    else if (a.m === "layer") {
      const b = seen(a, by);
      if (b) add0(b[0], b[1]), add0(b[2], b[3]);
    }
    else if (a.m === "dot" || a.m === "spot" || a.m === "facing" || (a.m === "text" && text !== false)) add(a.p[0], a.p[1]);
    else if (a.m === "path") for (const p of a.pts) add(p[0], p[1]);
    else if (a.m === "scene") {
      const b = reach(a.of, camera(a.eye), a.at, a.size),
        c = b && overlap(b, bounds([{ m: "path", pts: pageAt(a.page, a.at) }]));
      if (c) for (const [x, y] of [[0, 1], [2, 1], [2, 3], [0, 3]]) add(c[x], c[y]);
    }
  }
  return x0 > x1 ? null : [x0, y0, x1, y1];
}
export const framing = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// The corners of a text that has a size in the picture
export const corners = (t) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ((x, y, q) => (q ? [t.p[0] + q[0] * x + q[2] * y, t.p[1] + q[1] * x + q[3] * y] : [t.p[0] + x, t.p[1] + y]))((i * t.wide) / 2, j * min(0.55, (t.leading ?? 2) / 2) * t.size, t.lin));
// What can be seen of a layer
function seen(a, by) {
  const cut = a.stencil?.of ?? a.clip?.map((pts) => ({ m: "path", pts })),
    b = bounds(a.of, undefined, by),
    c = b && cut && bounds(cut, undefined, by);
  if (!b || !cut) return b;
  if (!c) return null;
  return overlap(b, c);
}
function overlap(a, b) {
  const all = [max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])];
  return all[0] > all[2] || all[1] > all[3] ? null : all;
}
// Places a picture next to another one, by the size that each has in the picture
function place(pic, m, st, out) {
  if (st.graph === "none") st = { ...st, graph: undefined };
  const [outer, x, plain] = plane(m, st),
    flat = { ...plain, whole: true },
    sized = (p) => (x === ID ? sizing(p, flat) : flatten(p, x, flat)),
    own = bounds(sized(pic.a), false);
  if (!own) return label(pic, m, st, out);
  const beside = sized(pic.ref),
    spot = beside.length === 1 && beside[0].m === "spot",
    b = bounds(beside) || [x[4], x[5], x[4], x[5]],
    [w, h] = [own[2] - own[0], own[3] - own[1]],
    text = sized(pic.a).filter((t) => INK.has(t.m)),
    letter = text.length && text.every((t) => t.m === "text") ? max(...text.map((t) => t.size)) : 0;
  // Next to a point, a picture starts at the point.
  const gap = pic.gap != null ? pic.gap * abs(pic.dx ? x[0] : x[3]) : spot ? 0 : letter ? (pic.dx ? 0.5 : 0.3) * letter : 0.12 * max(w, h),
    // Beside the other picture they line up at one of their edges, or in the middle.
    line = (lo, hi, at) => (at === lo ? (lo ? (foot(beside) ?? b[1]) - (foot(text) ?? own[1]) : b[0] - own[0]) : at === hi ? b[hi] - own[hi] : (b[lo] + b[hi] - own[lo] - own[hi]) / 2),
    edge = { left: 0, bottom: 1, right: 2, top: 3 }[pic.side],
    X = pic.dx > 0 ? b[2] + gap - own[0] : pic.dx < 0 ? b[0] - gap - own[2] : line(0, 2, edge),
    Y = pic.dy > 0 ? b[3] + gap - own[1] : pic.dy < 0 ? b[1] - gap - own[3] : line(1, 3, edge);
  return flatten(pic.a, mul(outer, mul([1, 0, 0, 1, X, Y], x)), st, out);
}
// Text without a size in the picture goes to the edge, and the exact distance is up to the renderer.
function label(pic, m, st, out) {
  const on = { ...(st.graph ? RAW : PLAIN), whole: true };
  const beside = flatten(pic.ref, ID, on),
    ref = bounds(beside) || [0, 0, 0, 0];
  const cx = (ref[0] + ref[2]) / 2,
    cy = (ref[1] + ref[3]) / 2,
    w = ref[2] - ref[0],
    h = ref[3] - ref[1];
  const gap = pic.gap ?? 0;
  const p = [cx + pic.dx * (w / 2 + gap), cy + pic.dy * (h / 2 + gap)];
  const all = flatten(pic.a, mul(m, [1, 0, 0, 1, p[0], p[1]]), st);
  // Several lines keep their order, with the nearest one at the edge.
  const half = max(0, ...all.map((t) => (t.m === "text" ? abs(t.oy) : 0)));
  // If there is text at that edge already, go past it. The distance is measured in letters.
  const edge = beside.filter((t) => t.m === "text" && !t.set && (pic.dy ? near(t.p[1], pic.dy > 0 ? ref[3] : ref[1]) : near(t.p[0], pic.dx > 0 ? ref[2] : ref[0])));
  const past = max(0, ...edge.map((t) => (pic.dy ? pic.dy * t.oy * 0.85 * t.size + 0.68 * t.size : pic.dx * ((t.ox || 0) * 0.5 * t.size + (t.sx || 0)) + widthOf(t) * t.size * (t.ox ? (t.ox === pic.dx ? 1 : 0) : 0.5))));
  // Beside a point, text starts at the point. Beside anything else there is half a letter between them.
  const spot = beside.length === 1 && beside[0].m === "spot";
  const across = (t) => {
    const sx = past - (spot ? t.size / 2 : 0);
    if (t.half == null) return { ox: pic.dx, sx: pic.dx * sx };
    return pic.dx > 0 ? { sx } : pic.dx < 0 ? { sx: -sx - 2 * t.half - t.size } : {};
  };
  const now = new Map(all.map((t) => [t, t.m !== "text" ? t : pic.dy ? { ...t, oy: t.oy + pic.dy * (half + (past ? past / (0.85 * t.size) + 0.8 : spot ? 0.6 : 1)) } : { ...t, ...across(t) }]));
  for (const t of now.values()) put(out, t.m === "plate" ? { ...t, of: t.of.map((x) => now.get(x) ?? x) } : t);
  return out;
}
function row(pic, m, st, out) {
  if (st.graph === "none") st = { ...st, graph: undefined };
  const local = st.on ? { ...st, thick: 1 } : st;
  let all = pic.items.map((p) => (p.room ? null : sizing(p, local)));
  // A picture with nothing in it, such as rect(w, 10) if w > 0, takes no room, but it has its place in a grid.
  if (!pic.columns && all.some((marks) => marks && !marks.length)) {
    pic = { ...pic, items: pic.items.filter((_, i) => !all[i] || all[i].length) };
    if (!pic.items.length) return out;
    all = all.filter((marks) => !marks || marks.length);
  }
  const bs = pic.items.map((p, i) => {
    const marks = all[i],
      b = p.room?.() || bounds(marks) || (pic.columns ? [0, 0, 0, 0] : [0, 0, 1, 1]);
    // A line of text is higher than its letters.
    if (!pic.lines || marks?.length !== 1 || !marks[0].set) return b;
    const [{ p: at, size, leading = LINE }] = marks;
    return [b[0], at[1] - (leading / 2) * size, b[2], at[1] + (leading / 2) * size];
  });
  if (pic.columns) {
    // Each column is as wide as its widest picture, and each row as high as its highest.
    const wide = [],
      high = [];
    bs.forEach((b, i) => {
      const [c, r] = [i % pic.columns, floor(i / pic.columns)];
      wide[c] = max(wide[c] ?? 0, b[2] - b[0]);
      high[r] = max(high[r] ?? 0, b[3] - b[1]);
    });
    const gap = pic.gap ?? 0.18 * max(0, ...wide, ...high),
      // Where each of them begins, if the grid is centered
      from = (sizes, gap) => sizes.reduce((all, s) => [...all, all.at(-1) + s + gap], [-(sizes.reduce((a, b) => a + b, 0) + gap * (sizes.length - 1)) / 2]),
      [xs, ys] = [from(wide, gap[0] ?? gap), from(high, gap[1] ?? gap)];
    pic.items.forEach((p, i) => {
      const [c, r] = [i % pic.columns, floor(i / pic.columns)],
        b = bs[i],
        x = { left: xs[c] - b[0], right: xs[c] + wide[c] - b[2] }[pic.side] ?? xs[c] + (wide[c] - b[0] - b[2]) / 2;
      flatten(p, mul(m, [1, 0, 0, 1, x, -ys[r] - (high[r] + b[1] + b[3]) / 2]), st, out);
    });
    return out;
  }
  // At the bottom of a row, texts of different sizes stand on the same line.
  const feet = all.map((marks, i) => (pic.side === "bottom" && marks && foot(marks)) ?? bs[i][1]),
    [low, high] = [1, 3].map((j) => max(...feet.map((y, i) => abs(bs[i][j] - y))));
  const size = bs.map((b) => (pic.down ? b[3] - b[1] : b[2] - b[0]) || 0.6);
  const gap = pic.gap ?? 0.18 * max(...size);
  const total = size.reduce((a, b) => a + b, 0) + gap * (size.length - 1);
  let at = -total / 2;
  // Across, the pictures are centered, or they line up at one side.
  const wide = max(0, ...bs.map((b) => (pic.down ? b[2] - b[0] : b[3] - b[1]))) / 2,
    line = (lo, hi, side = pic.side) => ({ left: -wide - lo, bottom: -wide - lo, right: wide - hi, top: wide - hi }[side] ?? -(lo + hi) / 2);
  pic.items.forEach((p, i) => {
    const b = bs[i];
    const x = pic.left ? -b[0] : pic.down ? line(b[0], b[2], p.across) : at - (size[i] === 0.6 && b[2] === b[0] ? b[0] - 0.3 : b[0]),
      y = pic.down ? -at - b[3] : pic.side === "bottom" ? (low - high) / 2 - feet[i] : line(b[1], b[3]);
    flatten(p, mul(m, [1, 0, 0, 1, x, y]), st, out);
    at += size[i] + gap;
  });
  return out;
}
// The line under the letters, if a picture is a text
function foot(marks) {
  const ink = marks.filter((x) => INK.has(x.m));
  return ink.length && ink.every((x) => x.m === "text" && x.set && !x.lin) ? min(...ink.map((x) => x.p[1] - middleOf(x.font) * x.size)) : null;
}
const shown = (x) => x.alpha * (x.m === "layer" ? max(0, ...x.of.map(shown)) : 1);
const boxOf = (pic) => bounds(sized(pic)) || [0, 0, 0, 0];
export function measure(pic, what) {
  const marks = what === "slope" || what === "area" ? raw(pic) : sized(pic);
  if (what === "opacity") return max(0, ...flatten(pic, ID, RAW).map(shown));
  if (what === "slope") {
    const p = marks.find((x) => x.m === "path");
    const [a, b] = p.closed ? [p.pts[0], p.pts[2]] : [p.pts[0], p.pts.at(-1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  }
  if (what === "area")
    return marks.reduce((t, x) => {
      if (x.m === "circle") return t + PI * x.r ** 2;
      if (x.m !== "path" || !x.closed) return t;
      let s = 0;
      for (let i = 0; i < x.pts.length; i++) {
        const [a, b] = x.pts[i],
          [c, d] = x.pts[(i + 1) % x.pts.length];
        s += a * d - b * c;
      }
      return t + abs(s) / 2;
    }, 0);
  const b = bounds(marks) || [0, 0, 0, 0];
  const cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2;
  return { width: b[2] - b[0], height: b[3] - b[1], center: [cx, cy], top: [cx, b[3]], bottom: [cx, b[1]], left: [b[0], cy], right: [b[2], cy] }[what];
}

// ------------------------------------------------------------------ between two pictures
// The middle of a line of text, measured from its place in letters
const middle = (t) => (t.sx || 0) + t.size * (0.5 * t.ox + (t.ox ? Math.sign(t.ox) * 0.5 * widthOf(t) : 0));
const family = (x) => (x.m === "circle" || (x.m === "path" && x.closed) ? "shape" : x.m);
// The same, but a circle isn't a square
const sort = (x) => (x.m === "path" ? `${x.closed}${x.pts.length}` : x.m);
// The same, but an outline from an SVG file isn't another one. If a line draws letters, an N isn't an I.
const figure = (x) => (x.drawing ? `svg${x.drawing}` : family(x));
// What is done with a group besides giving it an opacity
const drawnAs = (x) => x.m + ["clip", "stencil", "blur", "shutter", "mask", "paper", "lift", "cast"].filter((p) => x[p]);
// The marks that are in both of two pictures, because the program keeps what hasn't changed, and the place of each one in A
function shared(A, B) {
  const places = new Map(A.map((a, i) => [a, i]));
  return new Map(B.filter((b) => places.has(b) && !b.gone).map((b) => [b, places.get(b)]));
}
// A group with an opacity of its own is one layer. If it has that in only one of two pictures, it becomes a layer in the other
// one as well, so that it gets paler or stronger there and doesn't go and come back. were: which marks of B each one was.
function evened(A, B, same) {
  const faded = (x) => x.m === "layer" && !same.has(x) && drawnAs(x) === "layer",
    // The names of the marks. If several have the same one, like the items of a loop over equal texts, they are numbered.
    ids = (X) => {
      const counts = new Map(),
        out = new Map(),
        add = (x) => {
          const id = `${x.i}|${x.k}|${x.w}|${family(x)}`,
            n = (counts.get(id) ?? 0) + 1;
          counts.set(id, n);
          out.set(x, `${id}|${n}`);
          if (faded(x)) x.of.forEach(add);
        };
      for (const x of X) if (!same.has(x)) add(x);
      return out;
    };
  const group = (X, Y) => {
    if (!Y.some(faded)) return X.map((_, j) => [j]);
    const [xs, ys] = [ids(X), ids(Y)],
      at = new Map(X.map((x, j) => [xs.get(x), j])),
      start = new Map();
    for (const y of Y) {
      if (!faded(y) || at.has(ys.get(y))) continue;
      const found = y.of.map((x) => at.get(ys.get(x))).filter((j) => j !== undefined);
      if (found.length < 2) continue;
      const [from, to] = [min(...found), max(...found)],
        of = X.slice(from, to + 1);
      if (of.every((x) => INK.has(x.m) && !lit(x) && !x.gone && !x.own)) start.set(from, { ...y, of, alpha: 1, level: seat(of[0].level ?? 0, false) });
    }
    const out = [];
    for (let j = 0; j < X.length; ) {
      const n = start.get(j)?.of.length ?? 1;
      out.push(Array.from({ length: n }, (_, i) => j + i));
      j += n;
    }
    out.start = start;
    return out;
  };
  const [a, b] = [group(A, B), group(B, A)],
    joined = (X, groups) => (groups.start?.size ? groups.map(([j]) => groups.start.get(j) ?? X[j]) : X);
  return { A: joined(A, a), B: joined(B, b), was: a.start?.size ? a : null, were: b.start?.size ? b : null };
}
// Finds the marks of two pictures that are the same thing: [a, b, position of b, whether the same line has drawn both].
function matched(A, B, film) {
  const pairs = [],
    same = film && shared(A, B),
    known = new Set(same?.values());
  if (film) for (const [j, b] of B.entries()) if (same.has(b)) pairs.push([b, b, j, true, same.get(b)]);
  let restA = [...A.keys()].filter((i) => !known.has(i)),
    restB = [...B.keys()].filter((j) => !same?.has(B[j]));
  // Pairs the marks that have the same name, in order. Those without a name are left out.
  const match = (name, same) => {
    if (!restA.length || !restB.length) return;
    const ids = new Map(),
      gone = new Set();
    for (const j of restB) {
      const id = name(B[j]);
      if (id != null) ids.has(id) ? ids.get(id).push(j) : ids.set(id, [0, j]);
    }
    restA = restA.filter((i) => {
      const id = name(A[i]),
        list = id == null ? null : ids.get(id),
        j = list && list[++list[0]];
      if (j === undefined || !list) return true;
      gone.add(j);
      pairs.push([A[i], B[j], j, same, i]);
      return false;
    });
    restB = restB.filter((j) => !gone.has(j));
  };
  if (!film) {
    // In circle(1)..square(2) everything becomes something. The items of two loops go together by their numbers, and
    // what is left by its kind.
    match((x) => `${x.k || "#" + x.i}|${family(x)}`, true);
    match((x) => (x.m === "text" ? null : family(x)), false);
    return [pairs, restA, restB];
  }
  // What leaves in a way of its own isn't in the next picture, even if something there looks like it.
  const gone = restA.filter((i) => A[i].gone);
  restA = restA.filter((i) => !A[i].gone);
  // Between two pictures of a film, a thing is the same if the same line has drawn it, called from the same place, or if
  // it looks the same.
  const id = (x) => `${x.i}|${x.k}|${x.w}|${family(x)}`;
  match(id, true);
  pairs.sort((a, b) => a[4] - b[4]);
  // What has a way of its own to come is new, however much it looks like something else. So is a text that comes word by word.
  const isNew = (j) => B[j].own || B[j].yet || isSound(B[j]),
    own = restB.filter(isNew);
  restB = restB.filter((j) => !isNew(j));
  // Two cameras look at the same place if there is a thing that is in both pictures. So are two groups the same, which have
  // their names from their first things, if a line has drawn something in both.
  const holds = (x) => x.m === "scene" || x.m === "layer",
    things = (x) => leaves(x.of).flatMap((y) => (x.m === "scene" ? [id(y), look(y)] : [id(y)])).filter((name) => name != null),
    groups = restB.filter((j) => holds(B[j])).map((j) => ({ x: B[j], as: drawnAs(B[j]), names: null })),
    both = new Map();
  for (const i of groups.length ? restA : []) {
    if (!holds(A[i])) continue;
    const as = drawnAs(A[i]),
      known = new Set(things(A[i])),
      at = groups.findIndex((g) => g.as === as && (g.names ??= things(g.x)).some((name) => known.has(name)));
    if (at < 0) continue;
    both.set(A[i], i);
    both.set(groups.splice(at, 1)[0].x, i);
  }
  if (both.size) match((x) => both.get(x), true);
  const before = pairs.length;
  match(look, true);
  // What two calls of a function have drawn goes together, if a loop in it does. So does what the function has from others, like
  // the wheels of a car: it stands next to the rest in both pictures, and the same lines have drawn it.
  const along = (calls, names = new Map()) => {
    const line = (x) => `${x.i}|${x.k}|${family(x)}`,
      from = pairs.length;
    for (const [a, b] of new Map(calls))
      for (const [X, rest, w] of [[A, restA, a], [B, restB, b]])
        for (const i of rest) if (X[i].w === w && !names.has(X[i])) names.set(X[i], `${a}|${line(X[i])}`);
    match((x) => names.get(x), true);
    const free = [restA, restB].map((rest) => new Set(rest)),
      beside = new Map();
    for (const [, , j, , i] of pairs.slice(from))
      for (const step of [-1, 1])
        for (let p = i + step, q = j + step; free[0].has(p) && free[1].has(q) && line(A[p]) === line(B[q]) && !strangers(A[p], B[q]); p += step, q += step) {
          free[0].delete(p), free[1].delete(q);
          beside.set(A[p], p).set(B[q], p);
        }
    if (beside.size) match((x) => beside.get(x), true);
  };
  const stay = new Map();
  for (const [a, b] of pairs.slice(before)) if (a.k && a.i === b.i && a.w !== b.w) stay.set(a.w, [b.w, (stay.get(a.w)?.[1] ?? 0) + 1]);
  along([...stay].filter(([, [, n]]) => n > 2).map(([a, [b]]) => [a, b]));
  match((x) => (x.m === "frame" || x.m === "paper" ? x.m : null), true);
  // The box of a text goes where the text goes.
  const [boxA, boxB] = [[A, restA], [B, restB]].map(([X, rest]) => new Map(rest.flatMap((i) => (X[i].m === "plate" ? X[i].of : X[i].holds ? X.slice(i + 1, i + 1 + X[i].holds) : []).map((t) => [t, X[i]]))));
  if (boxA.size && boxB.size) {
    const names = new Map(pairs.flatMap(([a, b, j]) => (boxA.has(a) && boxB.has(b) ? [[boxA.get(a), j], [boxB.get(b), j]] : [])));
    match((x) => names.get(x), true);
  }
  const done = () => [pairs, [...restA, ...gone], [...restB, ...own]];
  // The rest are guesses about what turns into what. If the film says how pictures come and go, they do that instead.
  if (film.strict) return done();
  // What one line has drawn goes together, also if it was called by different functions, like blocks(5) and then squares(3)
  // with squares(n) = blocks(n, #red). It has to be all that is left of this line, and mustn't have two names. If the line has
  // drawn more than one thing, like a card with a border and a shadow, all of it has to come from a single call, or be in
  // something with a name. Texts are known by their words instead, because one line gives many of them their style, and their
  // boxes go with them. What has the same name is looked at first: in them = { you = face(#red); you; face(#blue) }, one of
  // the two faces is you.
  for (const named of [true, false]) {
    const [ones, twos] = [[A, restA], [B, restB]].map(([X, rest]) => {
        const all = new Map();
        for (const i of rest) {
          const x = X[i],
            name = named ? nameOf(x) : "",
            id = `${x.i}|${x.k}|${figure(x)}|${name}|${named && x.piece}`;
          if (x.m !== "text" && x.m !== "plate" && !x.holds && name != null) all.has(id) ? all.get(id).push(x) : all.set(id, [x]);
        }
        return all;
      }),
      same = new Map();
    for (const [id, as] of ones) {
      const bs = twos.get(id);
      if (as.length !== bs?.length || [as, bs].some((xs) => xs.some((x) => x.w !== xs[0].w))) continue;
      if (as.every((a, n) => !strangers(a, bs[n]))) as.forEach((a, n) => (same.set(a, `${id}|${n}`), same.set(bs[n], `${id}|${n}`)));
    }
    if (same.size) match((x) => same.get(x), true);
  }
  const shapes = (list) => leaves(list).filter((x) => ["shape", "dot", "path"].includes(family(x))).length;
  // In a picture with one or two shapes, these turn into those of the next one, if they are about as large.
  if (shapes(A) <= 2 && shapes(B) <= 2) {
    const size = (x) => ((b) => (b ? Math.hypot(b[2] - b[0], b[3] - b[1]) : 0))(bounds([x], false)),
      from = pairs.length;
    match((x) => (x.m === "text" || x.m === "plate" || x.holds ? null : family(x)), false);
    for (const p of pairs.splice(from)) {
      const [a, b] = [size(p[0]), size(p[1])];
      if (max(a, b) <= 4 * min(a, b) || family(p[0]) === "dot") pairs.push(p);
      else restA.push(A.indexOf(p[0])), restB.push(p[2]);
    }
    restA.sort((a, b) => a - b);
    restB.sort((a, b) => a - b);
  } else {
    // Two loops with the same number of things: they go to new places. If two functions of the program or two pictures with a
    // name have drawn them, they are different things.
    const others = (x, y) => (x.maker && y.maker && x.maker !== y.maker) || strangers(x, y);
    const loops = (X, rest) => {
      const out = new Map();
      for (const i of rest) {
        const x = X[i],
          id = `${x.i}|${x.w}|${family(x)}`;
        if (x.k && x.m !== "text") out.has(id) ? out.get(id).push(x) : out.set(id, [x]);
      }
      return [...out.values()].filter((xs) => xs.length > 2);
    };
    const from = loops(A, restA),
      names = new Map(),
      calls = [];
    for (const xs of loops(B, restB)) {
      // Three dots don't become three bars, but the bars of one line can.
      const at = from.findIndex((ys) => ys.length === xs.length && (ys[0].i === xs[0].i ? family(ys[0]) === family(xs[0]) : sort(ys[0]) === sort(xs[0]) && !others(ys[0], xs[0])) && ys.every((y, i) => y.k === xs[i].k && y.drawing === xs[i].drawing));
      if (at < 0) continue;
      const [ys] = from.splice(at, 1);
      ys.forEach((y, i) => (names.set(y, names.size), names.set(xs[i], names.get(y))));
      if (ys[0].i === xs[0].i && ys[0].w !== xs[0].w) calls.push([ys[0].w, xs[0].w]);
    }
    along(calls, names);
  }
  return done();
}
// The name that the program has given a thing. A group has that of its first one.
const nameOf = (x) => x.called ?? (x.of?.length ? nameOf(x.of[0]) : undefined);
// Whether the program has given two things different names. A picture with a name can be a call of the same thing.
const strangers = (a, b) => !!a.called && !!b.called && a.called !== b.called && a.kin !== `${b.maker} ${b.called}` && b.kin !== `${a.maker} ${a.called}`;
const look = (x) => {
  // Places are compared to about six digits. Few numbers of a program are near the end of a step, so a rounding error changes none.
  const at = (p) => {
    const step = 10 ** (floor(Math.log10(max(abs(p[0]), abs(p[1]), abs(p[2] ?? 0), 1e-300))) - 5);
    return p.map((v) => floor(v / step + 0.3719)).join() + (x.plane ? `|${x.plane}` : "");
  };
  if (x.m === "text") return `t${x.s}`;
  // A group looks the same if everything in it does.
  if (x.m === "layer") {
    const all = x.of.map(look);
    return all.length && all.every((l) => l != null) ? `l${x.i}|${all}` : null;
  }
  if (x.m === "path") return x.pts.length ? `p${x.closed}${x.pts.length}|${at(x.pts[0])}|${at(x.pts[x.pts.length >> 1])}|${at(x.pts.at(-1))}` : null;
  return x.p && x.m !== "spot" ? `${x.m}${at(x.p)}|${x.r?.toPrecision(6) ?? ""}` : null;
};
// Whether these pairs of points have only been moved, turned or scaled as a whole
function solid(points) {
  const n = points.length,
    mean = [0, 0, 0, 0];
  for (const p of points) for (let i = 0; i < 4; i++) mean[i] += p[i] / n;
  let re = 0,
    im = 0,
    was = 0,
    is = 0;
  for (const p of points) {
    const [a, b, c, d] = p.map((v, i) => v - mean[i]);
    re += a * c + b * d;
    im += a * d - b * c;
    was += a * a + b * b;
    is += c * c + d * d;
  }
  return is - (re * re + im * im) / (was || 1) <= 1e-6 * is;
}
// Between two shots of a film: what is in both goes to its new place, what is only in the first one leaves, and then the
// new things come. A line of the second one with nothing of the first in it comes as a whole.
function turned(pic, m, st) {
  const { come, go, takes = BLEND } = pic,
    // The marks of a picture, and which of them each line has drawn
    read = (p) => {
      const marks = [];
      return [marks, linesOf(p, pic.takes).map((p) => ({ p, from: marks.length, to: flatten(p, m, st, marks).length }))];
    },
    [[A, first], [B, second]] = drawBoth(() => read(pic.a), () => read(pic.b)),
    k = come ? come.k : min(1, max(0, (pic.t * takes - ARRIVE) / max(0.01, takes - ARRIVE)));
  // What is drawn for the lines that have nothing in the other picture. lone: the marks that are only in this one, X. own: what is
  // said about a mark that has a way of its own. were: the numbers that each mark has in these lines, if some are in a group now
  const alone = (X, lines, lone, own, were, draw) => {
    if (!lone.length) return new Map();
    const free = new Set(were ? lone.flatMap((j) => were[j]) : lone),
      now = were && new Map(were.map((from, j) => [from[0], j])),
      out = new Map();
    for (const [i, { p, from, to }] of lines.entries()) {
      const all = Array.from({ length: to - from }, (_, i) => from + i).filter((j) => !isSound(X[j]));
      if (!all.length || all.some((j) => !free.has(j) || X[j][own] || ["frame", "paper", "gpu"].includes(X[j].m))) continue;
      const drew = flatten(draw(p, i), m, st).filter((x) => !isSound(x)),
        by = (X[all[0]].level ?? 0) - (drew[0]?.level ?? 0),
        made = by ? drew.map((x) => (x.level == null ? x : { ...x, level: x.level + by })) : drew;
      for (const j of all) if (!now || now.has(j)) out.set(now ? now.get(j) : j, j === all[0] ? made : []);
    }
    return out;
  };
  return morph(A, B, ease(pic.t), {
    late: ([, , lone], were) => ({ out: alone(B, second, lone, "own", were, (p, i) => come?.lines?.[i] ?? (come && k > 0 ? p : { m: "enter", a: p, t: k, sheet: pic.sheet })), k }),
    off: go?.lines ? ([, lone], were) => alone(A, first, lone, "gone", were, (p, i) => ({ m: "enter", a: go.lines[i], t: 1, gone: true })) : null,
    go: go ? go.k : max(0, 1 - pic.t / 0.4),
    atOnce: come?.atOnce,
    strict: come || go,
  });
}
// The lines of a picture in a film. Between two scenes, it is that of the scene and that of a shot.
const linesOf = (pic, scenes) => {
  const open = (p, deep) => (p.sinks ? open(p.items[0], deep) : deep && p.m === "group" && !p.many ? p.items.flatMap((q) => open(q, deep - 1)) : [p]);
  return graphs(pic).length ? [pic] : open(pic, scenes ? 2 : 1);
};
// The same on their way, by the motion that a film has for them. k: how much of each one is there
const onItsWay = (pic, { how, soft, takes }, k, scenes) => ({ k: min(1, max(0, k)), atOnce: !takes, lines: how && k > 0 && k < 1 ? linesOf(pic, scenes).map((p) => how(p, soft ? ease(k) : k)) : null });
export function morph(A, B, t, film) {
  const stays = (a, b) => !a.gone && (a === b || (alike(a, b) && !b.own && !b.yet && !isSound(b)));
  if (A.length === B.length && A.every((a, i) => stays(a, B[i]))) return t < 0.5 ? A : B;
  // How the marks of the two pictures were numbered before some of them became a group
  let were = null,
    was = null;
  if (film) ({ A, B, were, was } = evened(A, B, shared(A, B)));
  const out = [],
    found = matched(A, B, film),
    [pairs, loneA, loneB] = found;
  // If many things go to new places, they don't all start at the same time. What belongs to the same item of a loop, like a
  // shape and the line around it, does.
  const late = new Map(),
    lag = 0.42;
  if (pairs.length > 24) {
    const groups = new Map(),
      spot = (x) => x.p || x.pts?.[0],
      line = film ? (x) => (x.i ?? 0) * 2 ** 32 + (x.w >>> 0) : family;
    for (const [a, b] of pairs) if (a !== b) groups.set(line(b), []); // those in which something changes
    for (const pair of pairs) if (groups.has(line(pair[1])) && spot(pair[0]) && spot(pair[1])) groups.get(line(pair[1])).push(pair);
    for (const group of groups.values()) {
      const items = new Map();
      for (const [, b] of group) if (!items.has(b.k)) items.set(b.k, items.size);
      const single = items.size === 1;
      if ((single ? group.length : items.size) > 24 && !solid(group.map(([a, b]) => [...spot(a).slice(0, 2), ...spot(b).slice(0, 2)]))) group.forEach(([, b], n) => late.set(b, ((single ? n : items.get(b.k)) * 0.61803398875) % 1));
    }
  }
  pairs.sort((a, b) => a[2] - b[2]);
  const go = film ? film.go : max(0, 1 - 2 * t);
  // In a film, what leaves stays in front of the thing that it was in front of. leaving has the marks for each of these.
  const leaving = new Map();
  if (loneA.length && (go > 0 || (film && A.some((a) => a.gone)))) {
    const to = new Map(film && pairs.map((p) => [p[0], p[2]])),
      lone = new Set(loneA),
      off = film?.off?.(found, was);
    let on = -1;
    for (const [i, a] of A.entries()) {
      if (!lone.has(i)) on = to.get(a) ?? -1;
      else {
        if (!leaving.has(on)) leaving.set(on, []);
        leaving.get(on).push(...(off?.get(i) ?? [a]));
      }
    }
  }
  const leave = (on) => {
    const all = leaving.get(on) ?? [];
    if (!film) return void out.push(...all.map((a) => ({ ...a, alpha: a.alpha * go })));
    // What has a way of its own to leave doesn't fade with the others.
    for (let i = 0, j; i < all.length; i = j) {
      for (j = i + 1; j < all.length && !all[j].gone === !all[i].gone; ) j++;
      const part = all.slice(i, j);
      if (all[i].gone) out.push(...part);
      else if (go > 0) out.push(...veil(part, go));
    }
  };
  leave(-1);
  const move = ([a, b, , same]) => {
    if (a === b) return void out.push(b);
    if (b.m === "plate") for (const x of b.of) late.set(x, late.get(b)); // a box and the text in it move together
    const r = late.get(b);
    out.push(...lerp(a, b, b.m === "paper" && film?.atOnce ? 1 : r === undefined ? t : ease(min(1, max(0, t * (1 + lag) - r * lag))), same, film));
  };
  if (!film) {
    for (const pair of pairs) move(pair);
    for (const j of loneB) if (t > 0) out.push({ ...B[j], alpha: B[j].alpha * max(0, 2 * t - 1) });
    return out;
  }
  // New things have their place between those that were there.
  const { out: whole, k } = film.late?.(found, were) ?? { out: new Map(), k: max(0, 2 * t - 1) },
    known = new Map(pairs.map((p) => [p[2], p]));
  let fresh = [];
  const come = () => {
    if (k > 0 && fresh.length) out.push(...veil(fresh, k));
    fresh = [];
  };
  for (const [j, b] of B.entries()) {
    if (!known.has(j) && isSound(b)) out.push(b);
    else if (!known.has(j) && !whole.has(j) && !b.own) {
      if (fresh.length && fresh[0].level !== b.level) come();
      fresh.push(b);
    } else {
      come();
      if (known.has(j)) move(known.get(j)), leave(j);
      else out.push(...(whole.get(j) ?? [b]));
    }
  }
  come();
  return out;
}
const ease = (x) => x * x * (3 - 2 * x);
// How far a range has come that a film plays in steps. Each step takes the same time, and the last one comes at the end.
// Below a sentence, in n = ..9 by 1, the first one comes at once, because n had its value before that.
function stepped(a, b, k, by, onward) {
  const far = abs(b - a) / by,
    n = onward ? ceil(far - 1e-6) : floor(far + 1e-6),
    j = !onward ? floor(k * n + 1e-9) : k <= 0 ? 0 : k < 1 ? min(far, 1 + floor(k * (n - 1) + 1e-9)) : far;
  return a + Math.sign(b - a) * by * j;
}
// The same with a little too much at the end, like something on a spring
const grown = (x) => (x <= 0 ? 0 : 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2);
const L = (a, b, k) => a + (b - a) * k;
// If only one of two points is in space, the other one is at a height of 0.
const Lp = (a, b, k) => (a.length < b.length ? b : a).map((_, i) => L(a[i] ?? 0, b[i] ?? 0, k));
// The same painting with other inputs. If they are different paintings, the second one takes over in the middle.
function between(a, b, k) {
  if (a.shader !== b.shader || a.fields?.length || b.fields?.length || a.cam || b.cam) return k < 0.5 ? a : b;
  return { ...b, u: halfway(a.u, b.u, k), m: Lp(a.m, b.m, k), box: a.box && b.box ? Lp(a.box, b.box, k) : (b.box ?? a.box) };
}
const halfway = (a, b, k) => {
  if (a === b) return a;
  if ([a, b].some((x) => x?.mix || x?.faded || x?.side)) return { mix: [a, b, k] }; // colors that depend on the paper
  if (typeof a === "number" && typeof b === "number") return L(a, b, k);
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((x, i) => halfway(x, b[i], k));
  return k < 0.5 ? a : b;
};
// Whether two values are the same except for rounding errors. Pictures in them have to be the same objects.
function close(a, b, grain) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return abs(a - b) <= grain || (a !== a && b !== b);
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || typeof a.m === "string" || a instanceof Map) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => close(x, b[i], grain));
  let more = 0;
  for (const k in a) {
    if (!close(a[k], b[k], grain)) return false;
    more++;
  }
  for (const k in b) more--;
  return !more;
}
// Whether two marks look the same, whatever has drawn them. In a change most things stay as they are, and those need no new marks.
export const WHENCE = new Set(["w", "called", "maker", "kin", "piece", "drawing", "came", "heard", "own", "gone"]);
function alike(a, b) {
  if (a === b) return true;
  const grain = 1e-9 * (a.size ?? a.thick);
  let more = 0;
  for (const k in a) {
    if (WHENCE.has(k)) continue;
    const [x, y] = [a[k], b[k]];
    if (x !== y && !(k === "of" ? y?.length === x.length && x.every((z, i) => alike(z, y[i])) : close(x, y, grain))) return false;
    more++;
  }
  for (const k in b) if (!WHENCE.has(k)) more--;
  return !more;
}
function lerp(a, b, k, same, film) {
  if (k <= 0) return [a];
  if (k >= 1) return [b];
  if (alike(a, b)) return [k < 0.5 ? a : b];
  if (a.m === "spot") return [];
  if (a.m === "frame") return [{ ...b, alpha: L(a.alpha, b.alpha, k), wide: L(a.wide, b.wide, k), box: Lp(a.box, b.box, k) }];
  // A pattern can't be between two others, so the second paper fades in on top of the first one.
  if (a.m === "paper") return a.paint || b.paint || a.over || b.over ? [a, { ...b, alpha: b.alpha * k }] : [{ ...b, alpha: L(a.alpha, b.alpha, k), c: { mix: [a.c, b.c, k] }, on: { mix: [a.on, b.on, k] } }];
  const base = { ...(k < 0.5 ? a : b), i: b.i, k: b.k, alpha: L(a.alpha, b.alpha, k), thick: L(a.thick, b.thick, k), ink: unchanged(a.ink, b.ink) ? a.ink : { mix: [a.ink, b.ink, k, a.i, b.i] } };
  if (a.lift || b.lift) base.lift = Lp(a.lift ?? [0, 0, b.lift[2]], b.lift ?? [0, 0, a.lift[2]], k);
  for (const x of ["pen", "tip"]) if (a[x] != null && b[x] != null) base[x] = L(a[x], b[x], k);
  for (const x of ["paint", "mask"]) if (a[x] && b[x]) base[x] = between(a[x], b[x], k);
  // In space: the plane that it is in, the sides of what is round, and the color of these and of balls
  if (a.plane || b.plane) base.plane = Lp(a.plane ?? FLOOR, b.plane ?? FLOOR, k);
  for (const x of ["round", "tone"]) if (a[x] && b[x]) base[x] = Object.fromEntries(Object.keys(a[x]).map((y) => [y, halfway(a[x][y], b[x][y], k)]));
  if (a.light && b.light) base.light = Lp(a.light, b.light, k);
  if (a.m === "layer") {
    if (b.m !== "layer") return k < 0.5 ? [a] : [b];
    if (a.clip && b.clip) base.clip = halfway(a.clip, b.clip, k);
    if (a.blur || b.blur) base.blur = L(a.blur ?? 0, b.blur ?? 0, k);
    if (a.shutter && b.shutter) (base.shutter = [b.shutter[0], L(a.shutter[1], b.shutter[1], k), a.shutter[0]]), (base.way = Lp(a.way, b.way, k));
    return [{ ...base, of: morph(a.of, b.of, k, film && { ...film, late: null }) }];
  }
  if (a.m === "scene") return [{ ...base, eye: flown(a.eye, b.eye, k), at: Lp(a.at, b.at, k), size: L(a.size, b.size, k), of: morph(a.of, b.of, k, film && { ...film, late: null }), picture: undefined }];
  if (a.m === "dot" && b.m === "dot") return [{ ...base, p: Lp(a.p, b.p, k) }];
  if (a.m === "facing" && b.m === "facing") return [{ ...base, p: Lp(a.p, b.p, k), size: L(a.size, b.size, k), pic: a.pic === b.pic ? b.pic : { m: "morph", a: a.pic, b: b.pic, t: k } }];
  if (a.m === "plate") return [{ ...base, of: b.of, was: [a, k] }];
  if (a.m === "text") {
    const p = Lp(a.p, b.p, k);
    const line = a.ox === b.ox ? { ox: a.ox, sx: L(a.sx || 0, b.sx || 0, k) } : { ox: 0, sx: L(middle(a), middle(b), k) };
    if (a.s === b.s) {
      const lin = a.lin || b.lin ? Lp(a.lin ?? ID, b.lin ?? ID, k) : undefined,
        goes = { p, size: L(a.size, b.size, k), wide: L(a.wide ?? 0, b.wide ?? 0, k), lin, ...line, oy: L(a.oy, b.oy, k) };
      if (a.font === b.font && a.bold === b.bold) return [{ ...base, ...goes }];
      // In another typeface, one fades into the other on the way. Both are as wide as each other then.
      const over = min(1, max(0, 2.5 * k - 0.75)),
        across = L(a.size * widthOf(a), b.size * widthOf(b), k);
      return [[a, 1 - over], [b, over]].filter((x) => x[1] > 0).map(([x, much]) => ({ ...x, ...goes, wide: x.wide, size: across / (widthOf(x) || 1), alpha: x.alpha * much }));
    }
    return [{ ...a, p, alpha: a.alpha * max(0, 1 - 2 * k) }, { ...b, p, alpha: b.alpha * max(0, 2 * k - 1) }];
  }
  if (a.m === "circle" && b.m === "circle" && a.fill === b.fill) return [{ ...base, p: Lp(a.p, b.p, k), r: L(a.r, b.r, k) }];
  if (a.m === "gpu" || a.m === "sound") return k < 0.5 ? [a] : [b];
  const closed = family(a) === "shape";
  // The same line of the program with the same number of points, or only a few: each point goes to its own new place.
  if (a.m === "path" && b.m === "path" && a.pts.length === b.pts.length && (same || a.pts.length < 6) && unchanged(a.cuts, b.cuts)) return [{ ...base, pts: a.pts.map((p, i) => Lp(p, b.pts[i], k)) }];
  // Each part of an outline goes to a part of the other one, and a hole goes to a hole. A part that is left over goes to a point
  // or comes from one.
  const [from, to] = [a, b].map((x) => partsOf(x, closed)),
    parts = [0, 1].flatMap((hole) =>
      (from[hole].length > to[hole].length ? from[hole] : to[hole]).map((_, j) => {
        const [x, y] = [from[hole][j], to[hole][j]],
          p = resample(x ?? [centerOf(y)], 160, closed),
          r = resample(y ?? [centerOf(x)], 160, closed),
          end = closed ? align(p, r) : r;
        return p.map((q, i) => Lp(q, end[i], k));
      }),
    );
  return [{ ...base, m: "path", closed, fill: a.fill && b.fill ? true : k < 0.5 ? a.fill : b.fill, ...(parts.length > 1 ? pathOf(parts) : { pts: parts[0] }) }];
}
// The parts of an outline that aren't holes, and the holes, which go the other way around
function partsOf(x, closed) {
  const all = x.m === "circle" ? [around(x.p, x.r, 120)] : loops(x);
  if (!closed || all.length === 1) return [all, []];
  const areas = all.map(areaOf),
    way = areas.reduce((a, b) => (abs(b) > abs(a) ? b : a));
  return [all.filter((_, i) => areas[i] * way >= 0), all.filter((_, i) => areas[i] * way < 0)];
}
const centerOf = (pts) => pts[0].map((_, j) => pts.reduce((sum, p) => sum + p[j] / pts.length, 0));
function resample(pts, n, closed) {
  if (pts.length < 2) return Array.from({ length: n }, () => pts[0]);
  const ring = closed ? [...pts, pts[0]] : pts;
  const cum = [0];
  for (let i = 1; i < ring.length; i++) cum.push(cum[i - 1] + hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1], (ring[i][2] ?? 0) - (ring[i - 1][2] ?? 0)));
  const total = cum.at(-1) || 1;
  const out = [];
  for (let i = 0, j = 1; i < n; i++) {
    const d = (total * i) / (closed ? n : n - 1);
    while (j < ring.length - 1 && cum[j] < d) j++;
    const t = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1);
    out.push(Lp(ring[j - 1], ring[j], t));
  }
  return out;
}
function align(p, r) {
  // Rotate (and if needed reverse) the second outline so that the points travel as little as possible.
  if (areaOf(p) * areaOf(r) < 0) r = [...r].reverse();
  const a = centerOf(p),
    b = centerOf(r),
    n = p.length;
  let best = 0,
    score = Infinity;
  for (let s = 0; s < n; s += 2) {
    let d = 0;
    for (let i = 0; i < n; i += 8) d += (p[i][0] - a[0] - r[(i + s) % n][0] + b[0]) ** 2 + (p[i][1] - a[1] - r[(i + s) % n][1] + b[1]) ** 2;
    if (d < score) (score = d), (best = s);
  }
  return r.map((_, i) => r[(i + best) % n]);
}
export { TAU, near };
