// Runs one program on one canvas. It has the clock, the camera and the pointer, and copies what the graphics
// chip has drawn.
import { asFault, compile } from "../lang/program.js";
import { apart } from "../lang/flows.js";
import { bounds, flatten, moved, mul, standing, undo } from "../lang/run.js";
import { Crowds, enough } from "./crowds.js";
import { Camera, crowd, drawMarks, drawPaper, extentOf, joinsIn, joinsOf, layers, lightOf, pick, placed, staged, within } from "./draw.js";
import { away, gpu, hasChip, renewed } from "./gl.js";
import { drawn } from "./looks.js";
import { Materials } from "./materials.js";
import { Needs } from "./needs.js";
import { Photos, photoAt } from "./photos.js";
import { bring, bringAll, textOf } from "./texts.js";
import { Painting } from "./painter.js";
import { paintSource } from "./shaders.js";
import { Sheets, drop, firefox, pace, wipe } from "./sheets.js";
import { Shutters } from "./shutter.js";
import { Stills } from "./stills.js";
import { ask } from "../lang/ask.js";
import { css } from "../lang/color.js";
import { measured, remeasure, widthOf } from "../lang/type.js";
import { summon, summoned } from "./faces.js";
import { hull, orbited, place, polar, sight } from "../lang/space.js";
import { bent, Ray, lens } from "./ray.js";
import { hands } from "./hands.js";
import { Voice } from "./sound.js";

const LIGHT = { ink: [0.075, 0.078, 0.09, 1], paper: [1, 1, 1, 1] };

// ------------------------------------------------------------------ one loop for the page
const live = new Set();
let ticking = false,
  last = 0,
  scrolled = -Infinity,
  best = Infinity, // the shortest time between two frames, in milliseconds
  behind = 0; // how many of the last frames have taken much longer than that, one after the other
// How many of the flows that one line makes are followed to find out where they go.
const FEW = 40;
// While the page scrolls, all pictures together get this many milliseconds of a frame. They take turns, and one that
// needs more than that waits for several frames.
const SHARE = 6;
if (typeof document !== "undefined") addEventListener("scroll", () => (scrolled = performance.now()), { passive: true });
function tick(t) {
  const gap = last ? t - last : 1000 / 60,
    dt = Math.min(0.05, gap / 1000),
    scrolling = performance.now() - scrolled < 200;
  last = t;
  best = Math.min(gap, 1.005 * best);
  behind = gap > 1.5 * best ? behind + 1 : 0;
  let next = null,
    left = SHARE;
  for (const s of live) if (s.search && (!next || (s.awake && !next.awake))) next = s;
  // On a slow computer there are few frames, so the search gets more time in each.
  next?.seek(scrolling ? 4 : Math.max(5, Math.min(30, gap / 3)));
  for (const s of scrolling ? [...live].sort((a, b) => b.missed - a.missed) : live) {
    if (!s.awake && !s.voice) continue;
    if (scrolling && !s.voice && s.took > left + SHARE * s.missed) {
      s.missed++;
      continue;
    }
    const from = performance.now();
    s.step(dt);
    const took = performance.now() - from;
    s.took += (took - s.took) / 4;
    s.missed = 0;
    left -= took;
  }
  if (live.size) requestAnimationFrame(tick);
  else ticking = false;
}
function wake() {
  if (!ticking) (ticking = true), (last = 0), requestAnimationFrame(tick);
}
// Browsers load some fonts only when they are first used. When that happens, measure everything again, unless the fonts were
// there before anything was measured. The event can come much later than they do.
const known = new Set(),
  meet = () => !measured() && globalThis.document?.fonts?.forEach?.((f) => f.status === "loaded" && known.add(f));
if (typeof document !== "undefined")
  // The stages that have asked for a typeface know when it is there (see gather), and don't need to hear it twice.
  document.fonts?.addEventListener?.("loadingdone", ({ fontfaces: all }) => {
    if (all?.length && all.every((f) => summoned.has(f) || known.has(f))) return;
    remeasure();
    meet();
    for (const s of live) s.ruled();
  });
// The pattern of each image that shapes are filled with. For a new one, a browser copies the whole image, and the copy stays in memory
// until the garbage is collected.
const patterns = new WeakMap();
// Turns what WebGL has drawn on its canvas from into an image, which can have room to the right and below. old is an image that isn't
// needed any more.
function copied(from, w, h, old) {
  const c = old ?? document.createElement("canvas");
  // Firefox keeps canvases with fewer than 128 × 128 pixels in ordinary memory, and to copy something from the GPU to one of
  // them takes it 25 ms. With a size in steps of 64, a canvas also has room for the next picture of something that grows.
  if (!old) (c.width = 64 * Math.ceil(w / 64)), (c.height = Math.max(64 * Math.ceil(h / 64), Math.ceil(16384 / c.width)));
  const to = c.getContext("2d");
  // Firefox can count what comes from WebGL as a new shape (see wipe). Then it needs a rectangle, too.
  if (firefox) to.clearRect(0, 0, 1, 1);
  to.globalCompositeOperation = "copy";
  to.drawImage(from, 0, from.height - h, w, h, 0, 0, w, h);
  patterns.delete(c);
  return c;
}
// The canvases for layers are shared by all pictures of the page, because they are drawn one after the other.
const sheets = new Sheets();
// The same is true for rows of many small shapes.
let crowds = null,
  draws = 0;
renewed.add(() => {
  crowds = null;
  for (const s of live) s.anew();
});
const eyes = typeof IntersectionObserver === "function" && new IntersectionObserver((list) => list.forEach((e) => e.target.__stage?.see(e.isIntersecting)), { rootMargin: "80px" });

export class Stage {
  static Camera = Camera;
  constructor(canvas, { theme = LIGHT, pad = 0.08, scale = 1, onFrame, onFault, quality = 1, still = false, spin = true, touch = null, frame = null, base = "", made = null } = {}) {
    Object.assign(this, { canvas, theme, pad, scale, onFrame, onFault, quality, still, spin, frame, base, made });
    this.ctx = this.screen = canvas.getContext("2d");
    this.cam = new Camera();
    this.last = 0; // when it was painted last
    this.paintings = new Map();
    this.shutters = new Shutters((c) => drop(c.canvas));
    this.stills = new Stills();
    this.words = new Map(); // the greatest width of each label so far, in ems
    this.speed = 1;
    this.rest = 0;
    this.playing = true;
    this.awake = false;
    this.took = 0; // the time that a frame takes, in milliseconds
    this.missed = 0; // how many frames it has waited for its turn
    this.orbit = [0, 0, 1];
    this.lean = [0, 0]; // how far to shift a view sideways and up, as a fraction of the canvas
    this.close = 0.05; // how far a line may pass from the points that it leaves out, in pixels of the canvas
    canvas.__stage = this;
    this.size();
    if (typeof ResizeObserver === "function") (this.ro = new ResizeObserver(() => this.size() && this.again())).observe(canvas);
    if (eyes) eyes.observe(canvas);
    canvas.addEventListener?.("contextrestored", () => this.anew());
    live.add(this);
    wake();
    if (touch) this.off = hands(this, touch);
  }
  see(yes) {
    this.awake = yes;
    yes ? this.paint(0) : this.stills.clear();
  }
  // Turns the sound of the program on or off. Browsers only allow it after a click or a key press. along: with the voice of a
  // film, whose player moves the clock
  hear(on = !this.voice, along = false) {
    on &&= !!this.program?.hears;
    if (on === !!this.voice) return;
    if (on) (this.playing ||= !along), (this.voice = new Voice(this, along));
    else this.voice.stop(), (this.voice = null);
    this.onHear?.(on);
  }
  // Takes its size from the page, and returns whether it has changed.
  size() {
    const { canvas } = this;
    const was = [this.w, this.h, this.dpr].join();
    const w = canvas.clientWidth || 300,
      h = canvas.clientHeight || 200;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    if (this.program) this.R.aspect = w / h;
    this.dpr = dpr;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    return was !== [w, h, dpr].join();
  }
  // One twentieth of this is the size of text, in pixels.
  get unit() {
    return this.view ? this.cam.s * this.view.wide : Math.min(this.w, this.h * 1.35) * this.scale;
  }

  // ---------------------------------------------------------------- the program
  // The text of a file that the program reads, or undefined if it isn't there yet
  text = (file) => textOf(file, this.base);
  // carry: src is the current program after an edit, so keep the clock and the dials.
  // If the program has an error, the last picture that worked stays, and the result is null.
  load(src, { carry = false } = {}) {
    const p = this.program,
      was = p?.src;
    let next, first;
    meet();
    try {
      if (p?.retune(src)) {
        this.fault = null;
        // While a mark is held the camera doesn't move, because the pointer would move relative to the picture.
        if (this.held) this.stale = true;
        else this.refit();
        this.paint(0);
        return p;
      }
      // The first program can have been compiled by the build. It can also say what it needs and when (see needs.js).
      const { made } = this;
      this.made = null;
      this.list = made?.needs;
      this.hurry(made);
      next = compile(src, { made, files: this.text });
      next.R.theme = this.theme;
      next.R.photos = this.photos ??= new Photos(this.base, () => this.program && this.came(), new Map(this.list?.filter((x) => x[3]).map(([, , file, w, h]) => [file, { w, h }])));
      next.R.aspect = this.w / this.h;
      next.R.clock = 0;
      first = next.frame();
      // After an edit a flow starts again, unless a mark is being dragged.
      if (carry && p && (this.held || !next.flows)) next.R.resume(p.R);
    } catch (e) {
      this.fault = asFault(e);
      if (p && p.src !== was) p.retune(was); // the picture on screen keeps its numbers
      const { fault } = this;
      if (fault.waits) Promise.all([bring(fault.waits, this.base), bringAll(src, this.base)]).then(() => this.fault === fault && this.onText?.());
      return null;
    }
    this.fault = this.stopped = null;
    this.program = next;
    this.forget();
    this.gather();
    // Out of sight there is time to compile the shader of a painting.
    if (next.painted && !this.awake && hasChip()) flatten(first).filter((m) => m.m === "gpu").slice(0, 1).forEach((m) => this.brush(m));
    this.ray = this.answer = null;
    if (!next.hears) this.hear(false);
    if (this.held) (this.stale = true), this.held.again();
    else (this.box = null), this.refit(true, this.awake ? 24 : 6);
    if (this.awake) this.paint(0);
    return next;
  }
  // Drivers compile shaders in the background, so those that a film begins with can start while the program computes its
  // constants.
  hurry(made) {
    if (!made || !hasChip()) return;
    for (const [from, , id] of made.needs) if (from < 3 && made.shaders[id]?.skin) gpu().link(paintSource(made.shaders[id]));
    if (firefox && !gpu().slow) crowds ??= new Crowds(gpu(), copied);
  }
  // Throws away the images that were made for the last program, or that the browser has lost.
  forget() {
    for (const x of this.paintings.values()) x.dispose();
    this.paintings.clear();
    this.materials?.dispose();
    this.materials = this.lamps = null;
    this.stills.clear();
    this.shutters.clear();
  }
  // The browser has given back the GPU or the canvas, but everything that was there is gone. So are the pictures on other canvases.
  anew() {
    if (!this.program) return;
    sheets.clear();
    this.photos.forget();
    this.forget();
    this.gather();
    this.see(this.awake);
  }
  get R() {
    return this.program?.R;
  }
  // The time in a film
  get now() {
    const { film } = this.program;
    return film?.plan ? this.R.clock % film.plan.total : this.R.clock;
  }
  // Shows one moment without playing, for readers who prefer reduced motion. The dials still work.
  rests(at = 4) {
    this.playing = false;
    if (!this.program) return;
    this.R.clock = at;
    this.refit(true);
    this.paint(0);
  }
  restart() {
    if (!this.program) return;
    this.R.clock = 0;
    this.R.dials.clear();
    this.R.forget();
    this.paintings.forEach((p) => p.restart());
  }
  // Finds a view that contains everything that the program will show. jump: go there at once, for a new program. The
  // search takes as long as playing the program would, so only its first milliseconds are spent here.
  refit(jump, ms = jump ? 24 : 12) {
    const { program: p } = this;
    this.search = null;
    if (!p) return;
    if (this.frame) return void (this.goal = this.box = this.frame);
    if (p.painted) {
      const s = Math.min(this.w, this.h),
        [a, b] = [this.w / s, this.h / s];
      this.goal = this.box = [-a, -b, a, b];
      return;
    }
    this.fresh = jump || !this.box;
    if (jump) this.seen = false;
    this.search = this.scout((this.found = { box: null, labels: [], words: new Map() }), ms < Infinity);
    if (ms) this.seek(ms);
  }
  // The size of the picture or of its letters has changed. Out of sight there is no hurry.
  again() {
    this.refit(false, this.awake ? 12 : 0);
    if (this.awake) this.paint(0);
  }
  // Goes on with the search for some milliseconds. The rest is done between the next frames. The view of a new program
  // grows with what is found, and any other view changes when the search is over.
  seek(ms) {
    if (this.held) return;
    const until = performance.now() + ms;
    do if (this.search.next().done) this.search = null;
    while (this.search && performance.now() < until);
    if (this.search && !this.fresh) return;
    const { box, labels, words } = this.found;
    this.words = words;
    const goal = this.makeRoom(box || [-1, -1, 1, 1], labels);
    if (!this.goal || goal.some((v, i) => v !== this.goal[i])) this.goal = goal;
    if (!this.box || (this.fresh && !this.seen)) this.box = this.goal;
    if (!this.search && !this.playing && this.awake) this.paint(0);
  }
  // The search looks at the program with its dials at several places, and at the next seconds. It pauses after each
  // look, and leaves the program as it was. On a page (brief), the looks at a slow program stop after a fifth of a
  // second. The command line can wait ten times as long, so that a busy computer draws the same picture.
  *scout(found, brief) {
    const { program: p, R } = this,
      { labels, words } = found,
      { mouse, frameNo: first } = R; // if the pointer moved on the way, flows that depend on it would start again
    let used = 0;
    // A picture with a frame has its view already.
    const { view } = staged(flatten(p.frame()), this.theme);
    if (view) return void (found.box = view);
    const add = () => {
      const { marks, all, space } = sight(p.frame(), this.cam);
      if (marks.some((m) => m.m === "frame")) return;
      for (const m of marks) {
        if (m.m !== "text" || m.set || m.alpha <= 0.01) continue;
        if (!space) labels.push(m);
        words.set(m.i, Math.max(words.get(m.i) ?? 0, widthOf(m) * m.size));
      }
      const b = space ? hull(all, this.cam.pitch) : bounds(marks),
        { box } = found;
      if (b) found.box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
    };
    // Runs f at another moment. set moves the dials, and own has the flows to use instead of those on screen.
    const at = (clock, f, { set, own } = {}) => {
      const from = performance.now(),
        was = [...R.dials.values()].map((c) => [c, { held: c.held, start: c.start }]),
        { clock: now, mouse: hand } = R;
      const run = () => {
        Object.assign(R, { clock, mouse, glance: true });
        if (set) for (const c of R.dials.values()) set(c);
        f();
      };
      try {
        own ? R.aside(run, own) : R.foresee(run);
      } finally {
        for (const [c, x] of was) Object.assign(c, x);
        Object.assign(R, { clock: now, mouse: hand, glance: false });
        used += (performance.now() - from) * (brief ? 1 : 0.1);
      }
    };
    // If one line of the program makes hundreds of flows, some of them show where they all go. The path of a flow that
    // reads another one would be wrong if that one was spared, so then none are.
    const some = (flows) => {
      const all = [...flows.values()].filter((f) => f.read && f.seen > first),
        kinds = new Map();
      for (const f of all) kinds.has(f.id) ? kinds.get(f.id).push(f) : kinds.set(f.id, [f]);
      const live = all.some((f) => f.spec.live);
      for (const kind of kinds.values()) kind.forEach((f, i) => (f.spared = !live && kind.length > FEW && i < kind.length - 1 && Math.floor((i * FEW) / kind.length) === Math.floor(((i - 1) * FEW) / kind.length)));
      return all.filter((f) => !f.spared);
    };
    // Computing the flows takes most of the time, so do that in parts. Returns how far it got.
    const reach = function* ({ flows }, from, to, run) {
      let s = from;
      while (s < to && used < 200) {
        s = Math.min(to, s + 0.1);
        // The picture goes on playing between two parts and moves its flows around in this map, so get them first.
        for (const f of some(flows)) run(s, () => f.ahead(R.clock)), yield;
      }
      return s;
    };
    try {
      if (p.film) {
        const own = apart();
        p.frame();
        for (let i = 0; i < 40; i++) at((p.film.plan.total * i) / 40, add, { own }), yield;
        return;
      }
      add();
      yield;
      // Something that turns can be widest at any eighth of the way around.
      if (!R.flows.size)
        for (const [k, t] of R.dials.size ? [[0, 0], [1, 8], [0.5, 3], [0.25, 1], [0.75, 15], [0.125, 2], [0.375, 5], [0.625, 11], [0.875, 6]] : []) {
          at(R.clock, add, { set: (c) => (c.held = c.mode === "open" ? t : k) });
          yield;
          if (used > 60) return;
        }
      if (!R.flows.size) return;
      // Where the flows go with the current dials.
      let from = 0;
      for (const s of [0.5, 1, 2, 3, 4, 6, 8, 11, 15]) {
        from = yield* reach(R, from, s, (s, f) => at(R.clock + s, f));
        at(R.clock + from, add);
        yield;
        if (used > 90) break;
      }
      // Where they would go with other settings of the dials.
      const free = (c) => c.mode !== "open" && !c.film;
      for (const k of [...R.dials.values()].some(free) ? [0, 1, 0.5] : []) {
        const own = apart(),
          set = (c) => free(c) && (c.held = k);
        let from = 0;
        for (const s of [0, 1, 3, 6, 9]) {
          if (used > 150) return;
          from = yield* reach(own, from, s, (s, f) => at(s, f, { set, own }));
          at(from, add, { set, own });
          yield;
        }
      }
    } catch {
      // The error is shown when the program gets there.
    }
  }
  // Labels that are wider than the picture are drawn smaller. The factor depends on the greatest width of the
  // label, so that 10² isn't drawn smaller than 9².
  snug(m) {
    const room = this.w - 2 * this.pad * Math.min(this.w, this.h);
    return Math.min(1, room / (this.unit * 0.05 * Math.max(this.words.get(m.i) ?? 0, widthOf(m) * m.size)));
  }
  // Labels have a fixed size on screen, so the part of the picture that they cover depends on the zoom.
  makeRoom(box, labels) {
    if (!labels.length) return box;
    const pad = this.pad * Math.min(this.w, this.h);
    const px = labels.slice(0, 4000).map((m) => {
      const letter = this.unit * 0.05 * this.snug(m),
        size = letter * m.size,
        w = widthOf(m) * size,
        x = (m.ox || 0) * size * 0.5 + (m.sx || 0) * letter,
        y = (m.oy || 0) * size * 0.85;
      return [m.p, Math.max(0, (m.ox < 0 ? w - x : m.ox > 0 ? -x : w / 2) - pad / 2), Math.max(0, (m.ox > 0 ? w + x : m.ox < 0 ? x : w / 2) - pad / 2), Math.max(0, y + size * 0.6 - pad / 2), Math.max(0, size * 0.6 - y - pad / 2)];
    });
    // The labels take room from the picture, which makes the picture smaller and the labels relatively larger, so repeat until it settles.
    let out = box;
    for (let i = 0, was = 0; i < 60; i++) {
      const s = Math.min((this.w - 2 * pad) / Math.max(1e-9, out[2] - out[0]), (this.h - 2 * pad) / Math.max(1e-9, out[3] - out[1]));
      if (!(s > 0) || !isFinite(s) || s > 1e8) return box;
      if (Math.abs(s - was) < 1e-3 * s) break;
      was = s;
      out = [...box];
      for (const [p, l, r, u, d] of px) {
        out[0] = Math.min(out[0], p[0] - l / s);
        out[2] = Math.max(out[2], p[0] + r / s);
        out[1] = Math.min(out[1], p[1] - d / s);
        out[3] = Math.max(out[3], p[1] + u / s);
      }
    }
    return out;
  }

  // Points the camera at these marks. Returns the part of the canvas for the picture, the color of its paper if it has
  // one, and what drawMarks needs to know.
  aimed(marks) {
    marks = standing(this.shutters.join(marks, this.box), this.theme);
    const { w, h, cam } = this,
      { view, wide, theme, own } = staged(marks, this.theme),
      gpuMark = marks.find((m) => m.m === "gpu");
    this.view = view && { box: view, wide };
    this.look = theme;
    let at = [0, 0, w, h];
    if (view) {
      cam.fit(view, w, h, 0);
      const [x, y, a, b] = placed(cam, view);
      // Less than a pixel is left over if the canvas has the shape of the frame. Then the frame covers the canvas, because
      // half a pixel of another color at an edge would be a line.
      if (w - a > 1.5 || h - b > 1.5) at = [x, y, a, b];
      else cam.set((view[0] + view[2]) / 2, (view[1] + view[3]) / 2, cam.s * Math.max(w / a, h / b), w, h);
      if (gpuMark) marks = marks.map((m) => (m === gpuMark ? this.framed(m, at) : m));
    } else cam.fit(this.box, w, h, gpuMark ? 0 : this.pad * Math.min(w, h));
    return { marks, at, paper: own ? theme.paper : null, how: { theme, unit: this.unit, dpr: this.dpr, close: (this.close ?? 0) / this.dpr, tone: (ctx, ...of) => this.tone(ctx, of), tones: (all) => this.tones(all), crowds: (this.crowded ?? (firefox && hasChip() && !gpu().slow)) && ((...a) => this.rows(...a)), sheets, shutters: this.shutters, at, snug: view ? null : (m) => this.snug(m), frame: view ? null : [w, h], small: crowd(marks) } };
  }
  // The color of a mark that is computed for each point, as a pattern for the canvas. The camera is that of the stage, unless the mark
  // belongs to a picture that a shader reads. k is the number of pixels for each of its units, and see is what it sees.
  tone(ctx, [by, theme, mask, beyond, of], { cam, k, see } = this.sees()) {
    const pattern = ({ image, sharp, map: { a, b, c, d, e, f } }) => {
      if (!patterns.has(image)) patterns.set(image, ctx.createPattern(image, "no-repeat"));
      const p = Object.assign(patterns.get(image), { sharp });
      p.setTransform(new DOMMatrix([a, b, c, d, e, f]));
      return p;
    };
    if (by.image) return ((photo) => photo && pattern(photoAt(photo, by, cam, k)))(this.photos.get(by.image));
    if (!hasChip()) return null;
    const x = this.stuff().get(by, { cam, k, see, theme, mask, beyond, of, dt: this.dt });
    if (x) this.uses?.push(x.use);
    return x && pattern(x);
  }
  // Computes the colors of several marks at once, so that tone finds them.
  tones(all, { cam, k, see } = this.sees()) {
    if (all.length > 1 && hasChip()) this.stuff().gather(all.map(([by, theme, mask, beyond, of]) => [by, { cam, k, see, theme, mask, beyond, of, dt: this.dt }]));
  }
  sees() {
    const { cam, view, w, h } = this;
    return { cam, k: this.dpr, see: view ? view.box : [...cam.from(0, h), ...cam.from(w, 0)] };
  }
  // The materials of the program
  stuff() {
    this.materials ??= new Materials(this.program, gpu(), copied, (...a) => this.reads(...a), drop, !!this.needs);
    this.materials.eager = !!this.eager;
    return this.materials;
  }
  // Draws rows of many small shapes at once (see crowds.js). Only Firefox needs so long for each of them that this is worth it, and
  // Chromium smooths their edges better where thin ones lie side by side.
  rows(lists, ctx, more) {
    if (!enough(lists)) return [];
    this.crowds = crowds ??= new Crowds(gpu(), copied);
    return crowds.draw(lists, ctx.getTransform(), { ...more, size: this.canvas.width * this.canvas.height });
  }
  // The widths of texts have changed.
  ruled() {
    if (!this.program) return;
    this.stills.clear();
    // In a frame, the place of a picture can depend on the width of a text.
    if (this.R.em) this.program.rebuild();
    this.held ? (this.stale = true) : this.again();
  }
  // An image has arrived.
  came() {
    if (this.needs) return;
    if (!this.held) this.refit();
    this.paint(0);
  }
  // A film begins when its typefaces, its images and its shaders are there, because no scene can wait for them. If there is
  // a list of what it needs and when (see needs.js), it begins with its typefaces, and gets the rest while it plays.
  gather() {
    const { program: p, photos } = this,
      skins = p.film && p.shaders.some((s) => s.skin) && hasChip(),
      // Safari sends no event when a typeface arrives that a program has asked for.
      ruled = () => (remeasure(), this.ruled()),
      arrived = summon(p.faces, ruled).then((fresh) => fresh && ruled());
    this.waits = this.needs = null;
    if (!p.film) return;
    if (hasChip()) pace(); // later the film would stand still for it
    if (this.list) {
      const known = this.list.filter((x) => typeof x[2] === "string" || (skins && p.shaders[x[2]]?.skin));
      this.needs = new Needs(known, photos, (id) => this.stuff().painting(id), !skins || !!gpu().beside);
      this.needs.load(0);
    } else p.images.forEach((x) => photos.load(x)); // The first frame has already asked for the images that are in lists.
    if (!(p.faces.length + photos.coming.size || skins)) return;
    const mine = (this.waits = Promise.all([arrived, ...(this.needs ? [] : [...photos.coming.values(), skins && this.stuff().compiled()])])
      .catch(() => {}) // the frame that needs what is missing says what is wrong
      .then(() => {
        if (this.waits !== mine) return;
        this.waits = null;
        this.again();
      }));
  }
  // Whether something is missing for the pictures between two moments: the GPU, if the browser may give it back soon, or what a
  // film is still loading
  lacks(from = this.now, to = from) {
    return !!(this.waits || (this.program.shaders.length && away()) || this.needs?.lacks(from, to));
  }
  // A picture that a shader reads, as an image. theme has the colors of the paper that it is on.
  reads(pic, density, theme) {
    const { R } = this.program;
    return drawn(pic, density, { theme, tone: (...a) => this.tone(...a), tones: (...a) => this.tones(...a), sheets, photos: this.photos, unit: R.sheet && Math.min(...R.sheet) }, (w, h) => {
      const c = document.createElement("canvas");
      (c.width = w), (c.height = h);
      return c.getContext("2d");
    });
  }
  // In a frame, the points of a painting are the points of the frame. The camera of a view sees the whole frame.
  framed(m, [x, y, a, b]) {
    const { w, h, cam } = this,
      half = Math.min(w, h) / 2,
      [k, mx, my] = m.cam ? [Math.min(a, b) / 2, x + a / 2, y + b / 2] : [cam.s, cam.x, cam.y],
      to = [k / half, 0, 0, k / half, (mx - w / 2) / half, (h / 2 - my) / half];
    return { ...m, move: m.move ? mul(to, m.move) : to };
  }

  // ---------------------------------------------------------------- frames
  // Everything that can change how a picture without motion looks.
  sight() {
    const p = this.paintings.values().next().value;
    if (this.box !== this.goal || this.ray || this.held || (this.answer?.orbit && !this.answer.drawn) || (p && (!this.painted || !p.ms || p.ms.n < 8 || this.unsettled(p)))) return NaN;
    return [this.w, this.h, this.dpr, this.R.epoch, ...this.orbit, this.hot ? (this.hot.id ??= Math.random()) : 0, p?.sharp].join();
  }
  // A program that uses "mouse" also plays without one: a simulated pointer moves over the picture until a real
  // one arrives, and again some time after it has left. It moves to a place, rests there for a moment, and
  // moves on.
  wander(dt) {
    if (this.hand || (this.rest -= dt) > 0) {
      this.stroll = null;
      return;
    }
    const size = [this.w, this.h],
      s = (this.stroll ||= { n: this.strolls ?? 0, t: 9 });
    if ((s.t += dt) > 2.8) {
      const spot = (a, b) => 0.5 + 0.62 * (((a * s.n + b) % 1) - 0.5);
      Object.assign(s, { t: 0, from: this.trace?.map((v, i) => v / size[i]), to: [spot(0.618, 0.73), spot(0.7549, 0.32)] });
      this.strolls = ++s.n;
    }
    const k = Math.min(1, s.t / 1.2),
      far = k * k * (3 - 2 * k);
    this.trace = s.to.map((v, i) => size[i] * (s.from ? s.from[i] + (v - s.from[i]) * far : v));
    this.R.mouse = this.cam.from(...this.trace);
  }
  step(dt) {
    this.voice?.feed();
    if (!this.program) return;
    // While a film plays, its player asks for what comes next (see cinema.js).
    if (performance.now() - this.last > 100) this.needs?.load(this.now);
    if (this.waits) return;
    // What moved is computed with more points when it has stopped. While a film plays, someone else asks for its frames.
    if (!this.playing) return (this.late || (this.materials?.coarse && performance.now() - this.last > 200)) && this.paint(0, true);
    if (this.stale && !this.held) (this.stale = false), this.refit();
    this.wander(dt);
    this.R.clock += dt * this.speed;
    if (this.space && this.spin && !this.held && !this.turning) this.cam.yaw += dt * 0.14;
    else if (this.program.quiet && this.done === this.sight()) return;
    this.paint(dt);
  }
  // dt is the time since the last frame, and rest is true if everything has stopped. An error while something is drawn costs this
  // frame. It can leave the canvases in the middle of something, so they begin anew.
  paint(dt, rest) {
    try {
      this.show(dt, rest);
    } catch (e) {
      this.canvas.width = this.canvas.width;
      this.stills.clear();
      sheets.clear();
      reportError(e);
    }
  }
  show(dt, rest) {
    const { program: p, R } = this;
    if (!p || this.w < 2 || this.waits) return;
    // Until everything that belongs to this moment is there, the last picture stays.
    const late = this.lacks();
    if (late !== !!this.late) (this.late = late), this.onLate?.(late);
    if (late) return;
    this.seen ||= this.awake;
    R.orbit = this.orbit;
    R.ears = !!this.voice;
    let pic;
    try {
      pic = p.frame();
    } catch (e) {
      // The picture stops here until a frame works again, but the dials go on.
      if (this.stopped?.message !== e.message) this.onFault?.((this.stopped = asFault(e)));
      this.onFrame?.(this);
      return;
    }
    if (this.stopped) this.onFault?.((this.stopped = null));
    const flat = sight(pic, this.cam, this.orbit),
      { next } = flat.marks;
    this.space = flat.space;
    if (this.box !== this.goal && !this.held) {
      const k = dt ? 1 - Math.exp(-dt * 7) : 1;
      this.box = this.box.map((v, i) => v + (this.goal[i] - v) * k);
      if (this.box.every((v, i) => Math.abs(v - this.goal[i]) < 1e-3 * (this.goal[2] - this.goal[0]))) this.box = this.goal;
    }
    this.shutters.next(R.clock);
    const { marks, at, paper, how } = this.aimed(flat.marks);
    // The colors for the page around a film. While one scene changes to the next, they are those of the next.
    this.wall = next === undefined ? this.look : staged(next ? [next] : [], this.theme).theme;
    this.marks = marks;
    this.dt = dt;
    how.hot = this.hot;
    how.ground = (c, how) => ((c.fillStyle = css(paper)), c.fillRect(...at), drawPaper(c, marks, this.cam, how, at));
    const { w, h, dpr, cam, canvas } = this,
      gpuMark = marks.find((m) => m.m === "gpu"),
      // Without WebGL there is no glow, only bright colors.
      lists = hasChip() ? layers(marks) : [{ ink: marks }],
      // The paper is the first thing in the first list, unless a painting comes between the two.
      ground = paper && !gpuMark && !!lists[0].ink;
    if (ground) lists[0].ink = [{ m: "ground", i: 0, k: "", w: 0, box: [0, 0, w, h], papers: marks.filter((m) => m.m === "paper") }, ...lists[0].ink];
    // While a blur grows, images in it have room for more of it, so that they can stay.
    const inside = (m, on) => ((x) => (x.beyond ? { ...x, beyond: 2 ** Math.ceil(Math.log2(x.beyond)) } : x))(within(m, on)),
      key = [w, h, dpr, cam.s, cam.x, cam.y, at, how.small, this.hot, R.epoch, this.photos.count, this.view ? null : [...this.words.values()]],
      same = this.stills.next(lists.map((l) => l.ink ?? l.light), key, { clock: R.clock, size: canvas.width * canvas.height, steady: (by) => !!by.image || !!this.materials?.calm(by), on: { theme: how.theme, beyond: 0 }, inside });
    if (same && !rest && !gpuMark && !this.ray && !this.answer && !this.materials?.coarse) this.shutters.stay();
    else this.draw(lists, how, { paper: paper && !ground, at, gpuMark, dt, rest });
    this.done = this.program.quiet ? this.sight() : null;
    this.last = performance.now();
    this.onFrame?.(this);
  }
  // Draws the lists of marks on the canvas, and copies what stands still from images of it (see stills.js).
  draw(lists, how, { paper, at, gpuMark, dt, rest }) {
    const { w, h, dpr, cam, canvas, screen, stills } = this;
    this.materials?.next(12 * canvas.width * canvas.height, rest);
    crowds?.next();
    if ((this.materials || crowds) && !(++draws % 60)) gpu().trim();
    screen.setTransform(dpr, 0, 0, dpr, 0, 0);
    // What is needed to make images of marks that are drawn in this way
    const desk = (how, joins) => {
        const still = { ...how, joins, shutters: null },
          more = Math.ceil((how.beyond ?? 0) * cam.s * dpr),
          seen = [-more, -more, canvas.width + 2 * more, canvas.height + 2 * more];
        return {
          joins,
          crowds: !!how.crowds,
          area: (mark) => ((box) => box && sheets.area(screen, box, seen, 0))(extentOf([mark], cam, still)),
          draw: (marks, at) => this.image(marks, at, still),
          inside: (m) => ((how) => desk(how, joinsIn(m, cam, how, joins)))({ ...how, ...stills.inside(m, how) }),
        };
      },
      shown = lists.map(({ ink, light }, i) => {
        if (light) return { light };
        const joins = joinsOf(ink, cam, how);
        return { ink: stills.list(i, desk(how, joins)), joins };
      });
    for (const { uses, films } of stills.tidy()) this.materials?.stay(uses), this.shutters.stay(films);
    sheets.paint(screen, shown.flatMap((l) => l.ink ?? l.light), (ctx) => {
      this.ctx = ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      if (this.view) ctx.beginPath(), ctx.rect(...at), ctx.clip();
      if (paper) how.ground(ctx, how);
      if (gpuMark) this.blit(gpuMark, dt);
      if (this.ray) this.follow(gpuMark, dt);
      for (const { ink, light, joins } of shown) light ? this.shine(light, how) : drawMarks(ctx, ink, cam, { ...how, joins, insides: stills.insides });
      if (this.answer && !this.ray && gpuMark) this.watch(dt, gpuMark);
      ctx.restore();
    });
  }
  // Draws marks that stand still on a canvas of their own.
  image(marks, [x, y, w, h], how) {
    const { dpr, cam } = this,
      on = this.stills.canvas(w, h),
      uses = (this.uses = []);
    sheets.paint(on, marks, (ctx) => {
      ctx.setTransform(dpr, 0, 0, dpr, -x, -y);
      drawMarks(ctx, marks, cam, how);
    });
    this.uses = null;
    return { on: on.canvas, uses };
  }
  // A painting needs the GPU. Without one, show a message in its place.
  regret() {
    const { ctx } = this;
    const size = Math.max(13, Math.min(20, this.w / 30));
    ctx.fillStyle = css(this.theme.ink);
    ctx.font = `500 ${size}px "Exhibit Sans", sans-serif`;
    ctx.textAlign = "center";
    ["This picture is drawn on the GPU, which", "needs WebGL 2. This browser doesn’t have it."].forEach((s, i) => ctx.fillText(s, this.w > 900 ? this.w * 0.74 : this.middle()[0], this.middle()[1] + (i - 0.5) * size * 1.5));
  }
  brush(m) {
    let p = this.paintings.get(m.i);
    if (!p) this.paintings.set(m.i, (p = new Painting(this.program, m.shader, gpu(), (...a) => this.reads(...a))));
    return p;
  }
  blit(m, dt) {
    if (!hasChip()) return this.regret();
    const p = this.brush(m);
    if (!p.ready(this.eager)) return;
    this.painted = true;
    const s = this.sharpness(p);
    const w = Math.max(16, Math.round(this.w * s)),
      h = Math.max(16, Math.round(this.h * s));
    const mark = m.cam ? this.aim(m) : m;
    // Where the GPU has no timer, the page has to wait for it to measure the time. So that is done again only when frames come late.
    const timed = !!gpu().timer || !(p.ms?.n >= 8) || behind > 2;
    const from = p.render(mark, this.R, w, h, dt, { jitter: m.cam ? [-this.lean[0] * w, -this.lean[1] * h] : [0, 0], dense: Math.max(1, s / (this.dpr * this.quality)), timed, on: this.look });
    this.ctx.imageSmoothingQuality = "high";
    this.ctx.globalAlpha = m.alpha;
    this.ctx.drawImage(from, 0, from.height - h, w, h, 0, 0, this.w, this.h);
    this.ctx.globalAlpha = 1;
  }
  // The resolution. Start low, measure how long the GPU needs, and use as much of the time budget
  // as possible.
  sharpness(p) {
    const most = this.sharpest(p);
    if (this.eager) return most;
    p.sharp ??= Math.min(most, gpu().slow ? this.coarsest() : Math.sqrt((p.heavy ? 4.5e5 : 1.6e6) / (this.w * this.h)));
    if (this.unsettled(p)) {
      const ideal = p.sharp * Math.sqrt((this.budget ?? 7) / Math.max(0.2, p.ms.avg));
      p.sharp = Math.min(most, Math.max(this.coarsest(), p.sharp + (ideal - p.sharp) * 0.7));
      p.ms = null;
    }
    return p.sharp;
  }
  coarsest() {
    return Math.sqrt((gpu().slow ? 3e4 : 1.2e5) / (this.w * this.h));
  }
  // If a painting has hard edges or detail smaller than a pixel, and there is enough time, draw it at twice the
  // resolution and scale it down.
  sharpest(p) {
    const one = this.dpr * this.quality;
    return p.fine ? Math.max(one, Math.min(2 * one, 4096 / Math.max(this.w, this.h))) : one;
  }
  unsettled(p) {
    const budget = this.budget ?? 7;
    return p.ms?.n >= 8 && (p.ms.avg > budget * 1.25 ? p.sharp > this.coarsest() * 1.02 : p.ms.avg < budget * 0.6 && p.sharp < this.sharpest(p) * 0.98);
  }
  shine(marks, how) {
    const { width: w, height: h } = this.canvas,
      { data, n, rest } = lightOf(marks, this.cam, { theme: this.look, unit: this.unit, dpr: this.dpr, small: how.small }),
      from = gpu().light(data, n, w, h, [0, 0, 0], rest.length && this.lamp(rest, how));
    this.ctx.globalCompositeOperation = "lighter";
    this.ctx.drawImage(from, 0, from.height - h, w, h, 0, 0, this.w, this.h);
    this.ctx.globalCompositeOperation = "source-over";
  }
  // What shines as a whole, on a canvas of its own
  lamp(marks, how) {
    const c = (this.lamps ??= document.createElement("canvas").getContext("2d")),
      { width: w, height: h } = this.canvas;
    if (c.canvas.width !== w || c.canvas.height !== h) Object.assign(c.canvas, { width: w, height: h });
    wipe(c, marks);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    drawMarks(c, marks, this.cam, how);
    return c.canvas;
  }
  // The camera of a view, which can be moved by dragging and by a question about a pixel.
  eye(m) {
    const { from, to } = m.cam;
    return this.ray ? this.ray.camera : polar(orbited(from, to, this.orbit), to);
  }
  aim(m) {
    const { from, to } = m.cam,
      p = this.ray ? place(this.ray.camera, to) : orbited(from, to, this.orbit);
    if (p === from) return m;
    return { ...m, u: m.u.map((u) => (u === from || (Array.isArray(u) && u.length === 3 && u.every((x, i) => x === from[i])) ? p : u)) };
  }
  middle() {
    return [this.w * (0.5 + this.lean[0]), this.h * (0.5 - this.lean[1])];
  }
  // The position of a point of a painting on the canvas.
  spot([x, y]) {
    const s = Math.min(this.w, this.h);
    return [(this.w + x * s) / 2, (this.h - y * s) / 2];
  }
  // Explains the pixel at x, y. When the pointer is dragged over the picture this is called for each pixel on
  // the way, and only the first explanation is animated.
  ask(x, y, sweep = false) {
    // The path of another ray, whose camera may already be on its way back
    const last = this.ray;
    if (last && last.leaving == null) return this.dismiss();
    // A click on the ring closes it.
    if (!sweep && !last && this.answer && Math.hypot(x - this.answer.x, y - this.answer.y) < 16) return this.dismiss();
    const m = this.marks?.find((m) => m.m === "gpu");
    if (!m) return null;
    const p = moved(undo(m.move), [2 * x - this.w, this.h - 2 * y].map((v) => v / Math.min(this.w, this.h)));
    let args = [p];
    const home = m.cam && this.eye(m);
    if (m.cam) {
      const from = place(home, m.cam.to);
      args = [from, lens(from, m.cam.to, m.cam.zoom, this.w, this.h, this.middle()).look(...this.spot(p))];
    }
    let a;
    const painting = this.paintings.get(m.i);
    try {
      a = ask(this.program, m.i, args, painting?.fields.length ? (name, p) => painting.peek(name, p, this.w / this.h) : null);
    } catch (e) {
      asFault(e);
      return null;
    }
    if (!a) return null;
    const bends = m.cam && a.journey?.points[0].length === 3 && bent(a.journey.points);
    // For a straight ray the camera stays where it is, and that can't be a place on its way back.
    if (last && !bends) {
      this.ray = this.answer = null;
      return this.ask(x, y);
    }
    this.answer = Object.assign(a, { x, y, p, age: sweep ? 9 : 0 });
    if (m.cam) {
      a.eye = this.orbit.join();
      if (bends) this.ray = new Ray(a.journey, m.cam, last ? last.home : home, home);
      a.set = this.set();
    }
    this.onAsk?.(a);
    if (!this.playing) this.paint(0);
    return a;
  }
  // A question about a flat picture stays open. A ring marks the place, and the numbers beside the code follow
  // the picture while it moves.
  watch(dt, m) {
    const { answer: a, ctx } = this;
    if (m.cam && a.eye !== this.orbit.join()) return this.dismiss(); // the camera has been moved since
    if (m.move) [a.x, a.y] = this.spot(moved(m.move, a.p));
    if (!this.program.quiet && (a.wait = (a.wait ?? 0.2) - dt) <= 0) {
      a.wait = 0.2;
      try {
        a.look();
        this.onAsk?.(a);
      } catch (e) {
        asFault(e);
      }
    }
    if (a.orbit) this.trek(a, m, dt);
    const ring = (r, w, c) => (ctx.beginPath(), ctx.arc(a.x, a.y, r, 0, 7), (ctx.lineWidth = w), (ctx.strokeStyle = c), ctx.stroke());
    ring(11, 6, "#050507");
    ring(11, 2.5, "#fff");
    // The label with the color of the pixel and the values that it was made from.
    const px = 13,
      line = 19,
      rows = a.rows;
    ctx.font = `600 ${px}px "Exhibit Mono", ui-monospace, monospace`;
    const wide = (k) => Math.max(0, ...rows.map((r) => ctx.measureText(r[k]).width));
    const names = wide("name"),
      chip = 26,
      w = chip + (rows.length ? 24 + names + 14 + Math.max(wide("text"), 44) : 0),
      h = Math.max(chip, rows.length * line + 14);
    // Next to the ring, on the side with more room, and away from the path of the function.
    const left = a.x - 24 - w,
      right = a.x + 24;
    const x = right + w > this.w || (a.aside > a.x && left > 6) ? left : right,
      y = Math.min(this.h - h - 6, Math.max(6, a.y - h / 2));
    ctx.fillStyle = "#050507";
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    const c = this.program.painted && Array.isArray(a.result) ? a.result : [0, 0, 0];
    ctx.fillStyle = `rgb(${c.slice(0, 3).map((v) => Math.round(255 * Math.min(1, Math.max(0, v)))).join()})`;
    ctx.fillRect(x, y, chip, h);
    ctx.textBaseline = "middle";
    rows.forEach((r, i) => {
      const at = y + h / 2 + (i - (rows.length - 1) / 2) * line;
      ctx.textAlign = "left";
      ctx.fillStyle = "#b9bbc6";
      ctx.fillText(r.name, x + chip + 12, at);
      ctx.fillStyle = "#fff";
      ctx.fillText(r.text, x + chip + 12 + names + 14, at);
    });
  }
  // The points that a recursive function was called with, connected in order.
  trek(a, m, dt) {
    const { ctx } = this;
    a.age += dt;
    // The first steps are drawn slowly, and the rest faster.
    const n = Math.min(a.orbit.length, this.playing ? 1 + 7 * a.age + 60 * a.age ** 3 : a.orbit.length);
    a.drawn = n === a.orbit.length;
    const pts = a.orbit.slice(0, Math.floor(n)).map((p) => this.spot(moved(m.move, p)));
    a.aside ??= a.orbit.reduce((s, p) => s + this.spot(moved(m.move, p))[0], 0) / a.orbit.length;
    if (n < a.orbit.length && pts.length > 1) {
      const [x, y] = pts.at(-1),
        [X, Y] = this.spot(moved(m.move, a.orbit[pts.length]));
      const k = n % 1;
      pts.push([x + (X - x) * k, y + (Y - y) * k]);
    }
    ctx.save();
    ctx.lineJoin = ctx.lineCap = "round";
    const draw = (from, to, w, c) => {
      ctx.beginPath();
      pts.slice(from, to).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineWidth = w;
      ctx.strokeStyle = c;
      ctx.stroke();
    };
    // The first steps are drawn with a thick line. If there are hundreds, the rest are faint.
    const first = 24,
      haze = Math.max(0.1, Math.min(0.8, 24 / pts.length));
    draw(first - 1, undefined, 1, `rgb(255 255 255 / ${haze})`);
    draw(0, first, 4.5, "rgb(5 5 7 / .5)");
    draw(0, first, 1.6, "#fff");
    const dots = (from, to, r, edge) => {
      for (const [x, y] of pts.slice(from, to)) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        if (edge) ctx.stroke();
        ctx.fill();
      }
    };
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#050507";
    ctx.lineWidth = 1.5;
    dots(first, undefined, 1.3);
    dots(1, first, 3.4, true);
    ctx.restore();
  }
  // The positions of the dials that the reader has moved
  set() {
    return [...this.R.dials.values()].map((c) => c.held ?? "").join();
  }
  dismiss() {
    this.ray?.leave();
    if (!this.ray) (this.answer = null), (this.done = null);
    this.onAsk?.(null);
  }
  follow(m, dt) {
    if (!m?.cam) return (this.ray = null);
    this.ray.step(dt);
    if (this.ray.over) return (this.ray = this.answer = null);
    const { to, zoom } = m.cam,
      a = this.answer;
    // When the reader moves a dial, the light takes another path.
    if (this.ray.leaving == null && a.set !== this.set()) {
      a.set = this.set();
      try {
        a.look();
        this.ray.trace(a.journey, to);
        this.onAsk?.(a);
      } catch (e) {
        asFault(e);
      }
    }
    this.ray.draw(this.ctx, lens(place(this.ray.camera, to), to, zoom, this.w, this.h, this.middle()));
  }
  at(e) {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  pick(x, y, slack = 9) {
    return this.marks ? pick(this.marks, this.cam, x, y, slack) : null;
  }
  destroy() {
    this.hear(false);
    live.delete(this);
    this.off?.();
    eyes && eyes.unobserve(this.canvas);
    this.ro?.disconnect();
    this.forget();
  }
}
export { gpu };
