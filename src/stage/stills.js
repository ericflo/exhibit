// Most of a film stands still most of the time, and only a small part of it moves. Marks that have been the same for a few
// frames are drawn once, on a canvas of their own. From then on the canvas is copied to its place among the other marks, so
// the browser only draws what changes. If nothing changes, it draws nothing.
import { canvasOf, drop, pace } from "./sheets.js";

const CALM = 2, // after how many equal frames marks become an image,
  PAINTED = 8, // and those with the color of a shader, which can have fewer points for a while after a movement (see materials.js)
  LATER = 30, // and when two images next to each other become one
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
// The inputs of a shader. A picture that it reads can be large, so that has to be the same object.
const inputs = (a, b) => a.length === b?.length && a.every((x, i) => x === b[i] || (!x?.m && !b[i]?.m && same(x, b[i])));
// Whether the same line of the program has drawn two marks, in the same place of its loops
const twins = (a, b) => a.i === b.i && a.m === b.m && a.w === b.w && a.k === b.k;
const nameOf = (m) => `${m.i}|${m.m}|${m.w}|${m.k}`;

// About how long a mark takes to draw, in microseconds. size gives the pixels that it covers.
function weigh(m, size) {
  const copy = size(m) * pace(),
    own = (m.paint || m.tone || m.light ? 10 + copy : 0) + (m.lift || m.blur || m.mask ? 60 + 4 * copy : 0);
  if (m.m === "text") return own + (m.said || m.runs ? 12 : 4) + 0.3 * copy;
  const of = m.of ?? m.papers;
  if (!of) return own + 2 + (m.pts?.length ?? 0) / 12 + (m.fill ? 0.3 : 0.1) * copy;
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

// One list of marks, and the images among them
class Shelf {
  // For each mark: { m, calm: for how many frames it has been the same, since: from when on, broke: how many images it has been
  // taken out of because it changed, still: the image that it is in, join, wait: how long it takes until it looks the same,
  // cost: how long it takes to draw, box: the pixels that it covers }
  rows = [];
  images = new Set();
  constructor(all) {
    this.all = all;
  }
  // Finds these marks in the last frame. Returns whether all of them still look the same.
  meet(marks) {
    const { clock } = this.all,
      was = this.rows,
      rows = (this.rows = []);
    // Marks come in the same order in each frame, so each one is looked for after the last one that was found. One that isn't
    // the next is nearly always new. A few of those are searched for among all others, because names for thousands of marks take longer.
    let q = 0,
      places = null,
      lost = 0,
      idle = true;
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
    for (const m of marks) {
      if (!INK.has(m.m) || m.alpha <= 0.002) continue;
      const x = find(m) ?? { m: null, calm: 0, since: clock, broke: 0, still: null, join: undefined, wait: null, cost: 0, box: null };
      if (x.m && same(m, x.m)) x.calm++, (x.since = Math.min(x.since, clock));
      else change(x, clock);
      x.m = m;
      rows.push(x);
      if (!x.still && idle) idle = x.calm > 0 && settled(x, this.all);
    }
    return idle && rows.length === was.length;
  }
  // The list to draw, in which images take the place of the marks that they show. joins has what is said about shapes that touch
  // others (see touch.js), area gives the pixels that a mark covers as [x, y, width, height], and draw makes an image.
  list(joins, area, draw) {
    const { all, rows } = this,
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
      },
      calm = (x) => x.calm >= CALM * 4 ** x.broke && !x.m.glow && settled(x, all);
    for (const x of rows) {
      const join = joins && joinOf(x.m, joins);
      if (x.calm && !same(join, x.join)) change(x, all.clock);
      x.join = join;
    }
    for (let p = 0; p < rows.length; ) {
      // The images and the other marks that stand still from here on
      const run = [],
        from = p;
      let loose = 0;
      while (p < rows.length) {
        const n = held(p);
        if (n) run.push(rows[p].still), (p += n);
        else if (calm(rows[p])) {
          const x = rows[p++];
          if (!x.cost) (x.cost = weigh(x.m, size)), (x.box = area(x.m));
          run.push(x.m);
          loose += x.cost;
        } else break;
      }
      const still = (loose > LEAST || run.length > 1) && this.make(run, rows.slice(from, p), loose, draw);
      for (const m of still ? [still] : run) out.push(m), m.m === "still" && images.add(m);
      if (p < rows.length) out.push(rows[p++].m);
    }
    for (const x of rows) if (x.still && !images.has(x.still)) x.still = null;
    for (const x of this.images) if (!images.has(x)) all.drop(x);
    this.images = images;
    return out;
  }
  // Makes an image of a run of marks and images, if it saves enough work. It has the pixels in the smallest box around them.
  // loose is the work for its marks.
  make(run, rows, loose, draw) {
    const { all } = this,
      old = run.filter((m) => m.m === "still");
    if (loose <= LEAST && (old.length < 2 || !rows.every((x) => x.calm > LATER))) return null;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { still, box } of rows) {
      const [x, y, w, h] = still?.at ?? box ?? [x0, y0, 0, 0];
      if (w) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x + w)), (y1 = Math.max(y1, y + h));
    }
    const at = x1 > x0 ? [x0, y0, x1 - x0, y1 - y0] : null,
      size = at ? at[2] * at[3] : 0,
      saved = loose + (old.reduce((sum, x) => sum + x.size, 0) - size) * pace();
    if (saved < (loose > LEAST ? LEAST : 0) || all.pixels + size > ROOM * all.size) return null;
    const { on, uses } = at ? draw(run, at) : { on: null, uses: [] },
      films = shuttered(run.filter((m) => m.m !== "still")),
      still = { m: "still", alpha: 1, n: rows.length, on, at, size, uses: [...uses, ...old.flatMap((x) => x.uses)], films: [...films, ...old.flatMap((x) => x.films)] };
    if (on) all.pixels += on.width * on.height;
    for (const x of rows) x.still = still;
    return still;
  }
  clear() {
    for (const x of this.images) this.all.drop(x);
    this.images = new Set();
    for (const x of this.rows) (x.still = null), change(x, this.all.clock);
  }
}
function change(x, clock) {
  if (x.still) x.broke++;
  Object.assign(x, { calm: 0, since: clock, still: null, wait: null, cost: 0, box: null });
}
function settled(x, { clock, steady }) {
  const [frames, time] = (x.wait ??= patience(x.m, steady));
  return x.calm >= frames && !(clock - x.since < time);
}

export class Stills {
  shelves = [];
  spare = []; // canvases that aren't used any more
  pixels = 0; // of the canvases of all images
  // Begins a frame with the lists of its marks. key has everything else that the picture depends on, and size is its number of
  // pixels. Returns whether the picture is the same as the last one.
  next(lists, key, { clock, size, steady }) {
    const known = same(key, this.key),
      { shelves } = this;
    if (!known) this.clear();
    Object.assign(this, { key, clock, size, steady });
    const idle = known && shelves.length === lists.length;
    while (shelves.length > lists.length) shelves.pop().clear();
    return lists.map((marks, i) => (shelves[i] ??= new Shelf(this)).meet(marks)).every(Boolean) && idle;
  }
  // The list to draw in place of the list number i (see Shelf)
  list(i, ...more) {
    return this.shelves[i].list(...more);
  }
  // All images that are there
  get all() {
    return this.shelves.flatMap((x) => [...x.images]);
  }
  // A canvas for a picture of this size
  canvas(w, h) {
    const i = this.spare.findIndex(({ canvas }) => canvas.width >= w && canvas.height >= h && canvas.width * canvas.height <= 4 * w * h);
    return i < 0 ? canvasOf(w, h) : this.spare.splice(i, 1)[0];
  }
  drop({ on }) {
    if (on) (this.pixels -= on.width * on.height), this.spare.push(on.getContext("2d"));
    while (this.spare.length > 2) drop(this.spare.shift().canvas);
  }
  clear() {
    for (const shelf of this.shelves) shelf.clear();
    for (const { canvas } of this.spare.splice(0)) drop(canvas);
    this.key = null;
  }
}
