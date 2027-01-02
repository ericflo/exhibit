// Most of a film stands still most of the time, and only a small part of it moves. Marks that have been the same for a few
// frames are drawn once, on a canvas of their own. From then on the canvas is copied to its place among the other marks, so
// the browser only draws what changes. If nothing changes, it draws nothing. While a group fades, for example, this is done for
// the marks in it.
import { crowded } from "./crowds.js";
import { canvasOf, drop, pace } from "./sheets.js";

const CALM = 2, // after how many equal frames marks become an image,
  PAINTED = 8, // and those with the color of a shader, which can have fewer points for a while after a movement (see materials.js)
  LATER = 30, // and when two images next to each other become one, or shapes that WebGL draws together (see crowds.js) an image
  SOON = 4, // An image that is used for fewer frames than this costs more than it saves.
  LEAST = 50, // how much work an image has to save in each frame, about in microseconds
  FEW = 8, // how many marks of a frame are searched for one by one in the last one
  ROOM = 8; // how many times the pixels of the picture all images together may have

// What is drawn. The other marks only tell the stage something.
const INK = new Set(["ground", "path", "circle", "dot", "text", "plate", "layer"]);
// What marks say about themselves that can't be seen: when they came, and whether they come and go in a way of their own
const UNSEEN = new Set(["came", "heard", "own", "gone"]);

// Whether two marks look the same. Most of those that stand still share their points, so few numbers have to be compared.
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return a !== a && b !== b;
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  let more = 0;
  for (const k in a) {
    if (UNSEEN.has(k)) continue;
    if (!(k === "u" && a.shader != null ? inputs(a.u, b.u) : same(a[k], b[k]))) return false;
    more++;
  }
  for (const k in b) if (!UNSEEN.has(k)) more--;
  return !more;
}
// Whether two marks begin at other points, which is seen sooner than that they are the same
const elsewhere = ({ p, pts }, b) => (p ? b.p && (p[0] !== b.p[0] || p[1] !== b.p[1]) : pts?.length && b.pts?.length && pts[0][0] !== b.pts[0][0]);
// The inputs of a shader. A picture that it reads can be large, so that has to be the same object.
const inputs = (a, b) => a.length === b?.length && a.every((x, i) => x === b[i] || (!x?.m && !b[i]?.m && same(x, b[i])));
// Whether the same line of the program has drawn two marks, in the same place of its loops
const twins = (a, b) => a.i === b.i && a.m === b.m && a.w === b.w && a.k === b.k;
const nameOf = (m) => `${m.i}|${m.m}|${m.w}|${m.k}`;

// About how long a mark takes to draw, in microseconds. size gives the pixels that it covers, and crowd is whether many are drawn together.
function weigh(m, size, crowd) {
  const copy = size(m) * pace(),
    own = (m.paint || m.tone || m.light ? 10 + copy : 0) + (m.lift || m.blur || m.mask ? 60 + 4 * copy : 0);
  if (m.m === "text") return own + (m.said || m.runs ? 12 : 4) + 0.3 * copy;
  const of = m.of ?? m.papers;
  if (!of) return own + (crowd ? 0.3 : 2) + (m.pts?.length ?? 0) / 12 + (m.fill ? 0.3 : 0.1) * copy;
  return of.reduce((sum, x) => sum + weigh(x, size), own + (m.of ? 20 : 0.3 * copy));
}
// For how many frames and seconds a mark has to be the same until it also looks the same. What is behind a shutter goes on
// changing for a while after it has stopped. steady(paint): whether the color of a shader only changes with its inputs
function patience(m, steady) {
  let frames = 1,
    time = m.shutter ? 2.6 * m.shutter[1] : 0;
  for (const by of [m.paint, m.mask]) if (by) frames = Math.max(frames, steady(by) ? PAINTED : Infinity);
  for (const x of [...(m.of ?? m.papers ?? []), ...(m.over ?? []), ...(m.stencil ? [m.stencil] : []), ...(m.under ? [m.under] : [])]) {
    const [f, t] = patience(x, steady);
    frames = Math.max(frames, f);
    time = Math.max(time, t);
  }
  return [frames, time];
}
// What is said about a mark that touches others (see touch.js), and about those in it
function joinOf(m, joins) {
  const own = joins.get(m),
    inner = m.of?.map((x) => joinOf(x, joins));
  return inner?.some(Boolean) ? [own, inner] : own;
}
// The groups behind a shutter among some marks
const shuttered = (marks) => marks.flatMap((m) => [...(m.shutter ? [m] : []), ...shuttered(m.of ?? m.papers ?? m.over ?? [])]);

// What is known about a mark: { m, on: the colors that it is drawn in (see Stills), calm: for how many frames it has been the same,
// since: from when on, broke: how many images it has been taken out of because it changed, still: the image that it is in, join,
// crowd: whether WebGL draws it together with many others, wait: how long it takes until it looks the same, cost: how long it takes
// to draw, box: the pixels that it covers, rows: the same for what is in a group that changes, and more: how many rows that are }
const row = (m = null, on = null, calm = 0, since = 0) => ({ m, on, calm, since, broke: 0, still: null, join: undefined, crowd: false, wait: null, cost: 0, box: null, rows: null, more: 0 });
// Whether a mark can be seen. The paper has no opacity of its own.
const drawn = (m) => INK.has(m.m) && !(m.alpha <= 0.002);
// Rows in the order in which they are drawn, with those of each group after it
function spread(rows, out = []) {
  for (const x of rows) {
    const n = out.push(x);
    if (x.rows) spread(x.rows, out);
    x.more = out.length - n;
  }
  return out;
}

// One list of marks, and the images among them
class Shelf {
  rows = [];
  constructor(all) {
    this.all = all;
  }
  // Finds these marks in the last frame. Returns whether all of them still look the same.
  meet(marks, on) {
    const { all } = this,
      { clock } = all,
      n = this.rows.length,
      was = this.rows.some((x) => x.rows) ? spread(this.rows) : this.rows;
    // Marks come in the same order in each frame, so each one is looked for after the last one that was found. That is also true
    // when a group has come around them, or has gone. One that isn't the next is nearly always new. A few of those are searched for
    // among all others, because names for thousands of marks take longer.
    let q = 0,
      places = null,
      lost = 0;
    const find = (m) => {
      if (q >= was.length) return null;
      if (twins(m, was[q].m)) return was[q++];
      if (++lost <= FEW) {
        for (let j = q + 1; j < was.length; j++) if (twins(m, was[j].m)) return (q = j + 1), was[j];
        return null;
      }
      if (!places) {
        places = new Map();
        for (let j = was.length; j-- > q; ) {
          const name = nameOf(was[j].m);
          places.has(name) ? places.get(name).push(j) : places.set(name, [j]);
        }
      }
      const at = places.get(nameOf(m));
      while (at?.length && at.at(-1) < q) at.pop();
      if (!at?.length) return null;
      q = at.pop() + 1;
      return was[q - 1];
    };
    const meet = (marks, on) => {
      const rows = [];
      for (const m of marks) {
        if (!drawn(m)) continue;
        const x = find(m) ?? row(),
          { m: old, on: colors, calm, since } = x;
        if (old && colors === on && !elsewhere(m, old) && same(m, old)) x.calm++, (x.since = Math.min(since, clock));
        else change(x, clock);
        x.m = m;
        x.on = on;
        rows.push(x);
        if (m.m === "layer") inside(x, old, colors, calm, since);
      }
      return rows;
    };
    // The rows for what is in a group, unless the group stands still as a whole
    const inside = (x, old, colors, calm, since) => {
      // When it begins to change, its contents have been the same for as long as the group.
      if (calm && !x.calm && !x.rows) {
        const on = all.inside(old, colors),
          rows = old.of.filter(drawn).map((m) => row(m, on, calm, since));
        was.splice(q, 0, ...rows);
        x.more = rows.length;
        places = null;
      }
      const end = q + x.more;
      x.rows = x.still || ready(x, all) ? null : meet(x.m.of, all.inside(x.m, x.on));
      x.more = 0;
      q = Math.max(q, end);
    };
    this.rows = meet(marks, on);
    return this.rows.length === n && this.rows.every((x) => x.still || (x.calm && settled(x, all)));
  }
  // The list to draw, in which images take the place of the marks that they show. joins has what is said about shapes that touch
  // others, or is null if none do (see touch.js). area gives the pixels that a mark covers as [x, y, width, height], draw makes an
  // image, crowds is whether WebGL draws rows of small shapes (see crowds.js), and inside(m) has the same for what is in a group.
  list({ joins, area, draw, crowds, inside }, rows = this.rows) {
    const { all } = this,
      crowd = crowds && crowded(rows.map((x) => x.m)),
      out = [],
      images = new Set(),
      broken = new Set(), // images in which a mark has changed
      size = (m) => ((at) => (at ? at[2] * at[3] : 0))(area(m)),
      // How many marks from here on are all those of an image
      held = (p) => {
        const { still } = rows[p];
        if (!still || broken.has(still)) return 0;
        for (let j = 1; j < still.n; j++) if (rows[p + j]?.still !== still) return broken.add(still), 0;
        return still.n;
      };
    rows.forEach((x, i) => {
      const join = joins ? joinOf(x.m, joins) : undefined;
      if (x.calm && !same(join, x.join)) change(x, all.clock);
      x.join = join;
      x.crowd = !!crowd?.[i];
    });
    // When a mark in an image changes soon after it was made, the others in it wait for longer, too.
    for (let p = 0; p < rows.length; p += held(p) || 1);
    for (const x of rows) if (broken.has(x.still) && x.still.frames < SOON) (x.calm = 1), x.broke++;
    for (let p = 0; p < rows.length; ) {
      // The images and the other marks that stand still from here on
      const run = [],
        from = p;
      let loose = 0;
      while (p < rows.length) {
        const n = held(p);
        if (n) run.push(rows[p].still), (p += n);
        else if (ready(rows[p], all)) {
          const x = rows[p++];
          if (!x.cost) (x.cost = weigh(x.m, size, x.crowd)), (x.box = area(x.m));
          run.push(x.m);
          loose += x.cost;
        } else break;
      }
      const splits = rows[from - 1]?.crowd && rows[p]?.crowd,
        still = (loose > LEAST || run.length > 1) && this.make(run, rows.slice(from, p), { loose, splits, draw });
      for (const m of still ? [still] : run) out.push(m), m.m === "still" && images.add(m);
      if (p < rows.length) {
        const { m, rows: inner } = rows[p++];
        out.push(m);
        if (!inner) continue;
        const desk = inside(m);
        all.insides.set(m, { of: this.list(desk, inner), joins: desk.joins });
      }
    }
    for (const x of rows) if (x.still && !images.has(x.still)) x.still = null;
    for (const x of images) all.used.add(x), x.frames++;
    return out;
  }
  // Makes an image of a run of marks and images, if it saves enough work. It has the pixels in the smallest box around them.
  // loose is the work for its marks, and splits whether it is in the middle of shapes that WebGL draws together.
  make(run, rows, { loose, splits, draw }) {
    const { all } = this,
      old = run.filter((m) => m.m === "still");
    if (loose <= LEAST && (old.length < 2 || !rows.every((x) => x.calm > LATER))) return null;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { still, box } of rows) {
      const [x, y, w, h] = still?.at ?? box ?? [x0, y0, 0, 0];
      if (w) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x + w)), (y1 = Math.max(y1, y + h));
    }
    // An image that splits what WebGL draws costs one more copy from there.
    const at = x1 > x0 ? [x0, y0, x1 - x0, y1 - y0] : null,
      size = at ? at[2] * at[3] : 0,
      more = splits && !old.length ? all.size : 0,
      saved = loose + (old.reduce((sum, x) => sum + x.size, 0) - size - more) * pace();
    if (saved < (loose > LEAST ? LEAST : 0) || all.pixels + size > ROOM * all.size) return null;
    const { on, uses } = at ? draw(run, at) : { on: null, uses: [] },
      films = shuttered(run.filter((m) => m.m !== "still")),
      still = { m: "still", alpha: 1, n: rows.length, frames: 0, on, at, size, uses: [...uses, ...old.flatMap((x) => x.uses)], films: [...films, ...old.flatMap((x) => x.films)] };
    if (on) all.pixels += on.width * on.height;
    all.images.add(still);
    for (const x of rows) x.still = still;
    return still;
  }
  clear() {
    for (const x of spread(this.rows)) (x.still = null), change(x, this.all.clock);
  }
}
function change(x, clock) {
  if (x.still) x.broke++;
  x.calm = x.cost = 0;
  x.since = clock;
  x.still = x.wait = x.box = null;
}
function settled(x, { clock, steady }) {
  const [frames, time] = (x.wait ??= patience(x.m, steady));
  return x.calm >= frames && !(clock - x.since < time);
}
// Whether a mark can be in an image. One that has broken several wasn't the same for long, so it has to wait.
const ready = (x, all) => x.calm >= (x.crowd ? LATER : CALM) * 4 ** Math.min(3, x.broke) && !x.m.glow && settled(x, all);

export class Stills {
  shelves = [];
  images = new Set(); // all images that are there,
  used = new Set(); // those that this frame needs,
  insides = new Map(); // and what is drawn in place of the marks in a group: { of, joins }
  colors = []; // the colors that marks were drawn in in the last frame, each of them once
  spare = []; // canvases that aren't used any more
  pixels = 0; // of the canvases of all images
  // Begins a frame with the lists of its marks. key has everything else that the picture depends on, and size is its number of
  // pixels. on is what the marks are drawn on: the theme, which has the colors, and how far beyond the edges of the picture they count.
  // inside(m, on) has that for what is in a group. Returns whether the picture is the same as the last one.
  next(lists, key, { clock, size, steady, on = {}, inside = (m, on) => on }) {
    const known = same(key, this.key),
      { shelves, colors } = this;
    if (!known) this.clear();
    this.colors = [];
    // What is the same gets the same object in each frame.
    const one = (on) => {
      if (this.colors.includes(on)) return on;
      const x = [...this.colors, ...colors].find((x) => same(x, on)) ?? on;
      if (!this.colors.includes(x)) this.colors.push(x);
      return x;
    };
    Object.assign(this, { key, clock, size, steady, inside: (m, on) => one(inside(m, on)), used: new Set(), insides: new Map() });
    const idle = known && shelves.length === lists.length;
    while (shelves.length > lists.length) shelves.pop().clear();
    return lists.map((marks, i) => (shelves[i] ??= new Shelf(this)).meet(marks, one(on))).every(Boolean) && idle;
  }
  // The list to draw in place of the list number i (see Shelf)
  list(i, desk) {
    return this.shelves[i].list(desk);
  }
  // Throws away the images that this frame doesn't need, and returns the others.
  tidy() {
    for (const x of this.images) if (!this.used.has(x)) this.drop(x);
    return this.images;
  }
  // A canvas for a picture of this size
  canvas(w, h) {
    const i = this.spare.findIndex(({ canvas }) => canvas.width >= w && canvas.height >= h && canvas.width * canvas.height <= 4 * w * h);
    return i < 0 ? canvasOf(w, h) : this.spare.splice(i, 1)[0];
  }
  drop(still) {
    const { on } = still;
    this.images.delete(still);
    if (on) (this.pixels -= on.width * on.height), this.spare.push(on.getContext("2d"));
    while (this.spare.length > 2) drop(this.spare.shift().canvas);
  }
  clear() {
    for (const shelf of this.shelves) shelf.clear();
    for (const x of this.images) this.drop(x);
    for (const { canvas } of this.spare.splice(0)) drop(canvas);
    this.key = null;
  }
}
