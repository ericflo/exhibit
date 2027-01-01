// Colors that are computed for each point of a shape. A painter runs the shader once for the box around the shape, and
// the picture is kept for as long as nothing changes that it depends on, even if the shape moves.
import { mul, undo } from "../lang/run.js";
import { look } from "./looks.js";
import { Painting } from "./painter.js";

const KEEP = 90, // how many frames a picture is kept when it isn't used
  // How long the GPU may take, in milliseconds: in each frame for all pictures that change, for one of them if that would
  // make it too coarse, and once for a picture that stays the same
  BUDGET = 6,
  FRAME = 33,
  STILL = 250,
  REST = 4; // after how many equal frames a picture counts as one that stays the same
export class Materials {
  // copy(from, w, h, old) turns what the painter has drawn into an image, which can have room to the right and below. old is one
  // that isn't needed any more, and free(image) gives back the memory of one. draw is for the pictures that a shader reads. With
  // later, the shaders are only compiled when somebody asks for their painting.
  constructor(program, painter, copy, draw, free = () => {}, later = false) {
    Object.assign(this, { program, painter, copy, draw, free });
    this.paintings = new Map();
    this.images = new Map();
    this.scales = new Map();
    this.uses = new Map();
    this.places = new Map(); // what was in each place in the frame before
    this.frame = 0;
    this.eager = false; // true to compute everything in full, for a still picture
    this.coarse = false; // whether a picture has fewer points in this frame because it moves
    // The browser compiles shaders in the background, so start with it now.
    if (!later) for (const s of program.shaders) if (s.skin) this.painting(s.id);
  }
  painting(id) {
    if (!this.paintings.has(id)) this.paintings.set(id, new Painting(this.program, id, this.painter, this.draw));
    return this.paintings.get(id);
  }
  // Returns when the shaders are compiled.
  async compiled() {
    for (const p of this.paintings.values()) while (!p.ready()) await new Promise((r) => setTimeout(r, 25));
  }
  // For each new frame. spare is how many pixels the images that aren't in use may have together, and rest is true if
  // everything has stopped.
  next(spare = Infinity, rest = false) {
    this.frame++;
    this.rest = rest;
    this.coarse = false;
    this.uses.clear();
    this.pace();
    this.tidy(spare);
    if (this.frame % 60) return;
    for (const [id, x] of this.places) if (x.at < this.frame - 1) this.places.delete(id);
    for (const [id, x] of this.scales) if (x.at < this.frame - KEEP) this.scales.delete(id);
  }
  // An image that isn't used any more can come back soon, so it is kept for a while. The one that was used last is kept
  // the longest. That of something that moves won't come back, but the next one can take its place.
  tidy(spare) {
    const idle = [...this.images].filter(([, x]) => x.seen < this.frame - 1).sort(([, a], [, b]) => b.seen - a.seen);
    let sum = 0;
    for (const [key, x] of idle) {
      if (x.moves ? x.seen > this.frame - 3 : (sum += x.w * x.h) <= spare && x.seen >= this.frame - KEEP) continue;
      this.images.delete(key);
      this.free(x.image);
    }
  }
  // What changes in each frame has to be computed in each frame. If the GPU needs too long for that, it gets fewer points
  // for as long as it changes.
  pace() {
    const busy = [...this.paintings.values()].filter((p) => p.often),
      known = busy.every((p) => p.ms?.n >= 8),
      total = known ? busy.reduce((sum, p) => sum + p.ms.avg * p.often, 0) : 0;
    for (const p of busy) if (p.ms?.n === 8) (p.loops ? p.main : this.painter).rate = p.ms.avg / p.points;
    if (busy.length && known && (total > 1.25 * BUDGET || (total < 0.6 * BUDGET && busy.some((p) => p.share < 1)))) {
      const by = 1 + 0.7 * (Math.sqrt(BUDGET / Math.max(0.2, total)) - 1);
      for (const p of busy) {
        p.share = Math.min(1, Math.max(this.least(p, p.ms.avg / p.share ** 2), p.share * by));
        p.ms = null;
      }
    }
    for (const p of busy) p.often = 0;
  }
  // How small the picture of a fill may get when time is short, compared to its full size. all is how long it takes in full.
  least(p, all) {
    return Math.min((this.painter.slow ? 0.2 : 0.5) / (p.fine ? 2 : 1), Math.sqrt(FRAME / all));
  }
  // While a shape grows or a camera moves, its picture is only made again when it is too small by a step, and once more
  // in the exact size when the movement is over.
  steady(name, scale) {
    // If several shapes have the same name, they come in the same order in each frame.
    const n = this.uses.get(name) ?? 0,
      id = `${name}/${n}`,
      was = this.scales.get(id),
      still = was && Math.abs(was.scale / scale - 1) < 1e-6;
    this.uses.set(name, n + 1);
    this.scales.set(id, { scale, at: this.frame });
    return [id, !was || still || was.at < this.frame - 1 ? scale : 2 ** (Math.ceil(4 * Math.log2(scale)) / 4)];
  }
  // Whether a color stays the same for as long as its inputs do
  calm({ shader }) {
    return !this.painting(shader).flows;
  }
  // These uses of images go on, although nobody has asked for them in this frame (see stills.js).
  stay(uses) {
    for (const { found, id } of uses) {
      found.seen = this.frame;
      for (const x of [this.places.get(id), this.scales.get(id)]) if (x) x.at = this.frame;
    }
  }
  // Whether the picture in a place has changed in this frame and in the one before it, and whether it has been the same
  // for some frames
  moves(id, content) {
    const was = this.places.get(id),
      there = was?.at >= this.frame - 1,
      now = there && was.content !== content,
      same = there && !now ? was.same + 1 : 0;
    this.places.set(id, { content, at: this.frame, changed: now, same });
    return { moves: now && was.changed, stays: same >= REST || this.rest };
  }
  // The image for a material and the transformation from its pixels to those of the canvas. see is the part of the picture that
  // is in view, with beyond around it, and k the number of pixels for each unit of the camera's coordinates. of is the mark with
  // this color.
  get(by, { cam, see, beyond = 0, k, theme, mask, dt = 0, of }) {
    // #ink and #paper are those of the paper that the shape is on.
    const R = Object.create(this.program.R, { theme: { value: theme } }),
      m = by.m,
      [id, scale] = this.steady(`${by.i}|${of?.w}|${of?.k}`, stretch(m) * cam.s * k),
      p = this.painting(by.shader),
      view = around(see.map((v, i) => (i < 2 ? v - beyond : v + beyond)), undo(m));
    let box = by.box ?? view;
    // What is much larger than the canvas is only computed where it can be seen.
    if (by.warp || scale * Math.max(box[2] - box[0], box[3] - box[1]) > 3000) box = [Math.max(box[0], view[0]), Math.max(box[1], view[1]), Math.min(box[2], view[2]), Math.min(box[3], view[3])];
    const [x0, y0, x1, y1] = box;
    if (!(x1 > x0 && y1 > y0 && scale > 0)) return null;
    const { fields } = p.shader,
      { flows } = p,
      // Boxes that differ by a small part of a pixel are the same.
      at = box.map((v) => Math.round(64 * v * scale)),
      content = flows ? NaN : [by.shader, mask ? 1 : 0, ...at, ...[...(by.warp ?? []), ...(by.lens ?? []), ...(by.globe ? Object.values(by.globe).flat() : [])].map(Math.fround), R.epoch, R.theme.ink, R.theme.paper, ...by.u.map((v) => (v?.m ? look(v, R.photos).key : named(v)))].join(),
      { moves, stays } = this.eager ? {} : this.moves(id, content),
      twice = p.fine ? 2 : 1,
      // The size of the picture in pixels, for a share of its full size
      size = (share) => {
        const room = Math.min(1, 4096 / (scale * twice * share * Math.max(x1 - x0, y1 - y0)));
        // A shape that turns has the same size in each frame, except for rounding errors.
        return [x1 - x0, y1 - y0].map((d) => Math.max(2, Math.ceil(d * scale * twice * share * room - 1e-6)));
      },
      place = (w, h) => [((x1 - x0) / 2) * (Math.min(w, h) / w), 0, 0, ((y1 - y0) / 2) * (Math.min(w, h) / h), (x0 + x1) / 2, (y0 + y1) / 2];
    let share = 1;
    const mark = (w, h) => ({ u: by.u, fields: by.fields, move: undo(place(w, h)), warp: by.warp, grain: by.grain, globe: by.globe, lens: by.lens && [by.lens[0], (by.lens[1] * w) / (x1 - x0)] }),
      dense = (w) => Math.max(1, w / ((x1 - x0) * scale));
    if (!this.eager) {
      const [w, h] = size(1);
      // A shader with a loop can take a thousand times as long as another one, so it is tried out before it is used.
      if (p.loops && !fields.length && !(w * h <= p.main.most)) p.probe(mark(w, h), R, w, h).still = null;
      const rate = p.main.rate ?? this.painter.rate,
        all = rate * w * h,
        // The number of points for a picture that stays the same isn't changed again, because then it would be made again.
        still = Math.min(1, Math.sqrt((p.main.still ??= STILL / rate) / (w * h)));
      // The first guess is from the time that the GPU needed for a point.
      if (moves || (!stays && all > STILL && !this.painter.inside)) share = p.share ??= Math.min(1, Math.max(this.least(p, all), Math.sqrt(BUDGET / all)));
      else share = still;
      if (share < still && !flows) this.coarse = true;
    }
    const [w, h] = size(share);
    const key = flows ? NaN : `${w},${h},${content}`;
    let found = this.images.get(key);
    if (!found) {
      let old = null;
      for (const [id, x] of this.images)
        if (x.seen < this.frame - 1 && (x.moves ? x.image.width >= w && x.image.height >= h : x.w === w && x.h === h)) {
          old = x.image;
          this.images.delete(id);
          break;
        }
      if (moves) (p.often = (p.often ?? 0) + 1), (p.points = w * h);
      p.ready(true);
      const from = p.render(mark(w, h), R, w, h, dt, { bloom: false, mask, dense: dense(w) });
      found = { image: this.copy(from, w, h, old), w, h, moves };
      this.images.set(key === key ? key : { of: by.i, at: this.frame }, found);
    }
    found.seen = this.frame;
    const q = mul(m, [(x1 - x0) / w, 0, 0, -(y1 - y0) / h, x0, y1]);
    return { image: found.image, use: { found, id }, map: { a: cam.s * q[0], b: -cam.s * q[1], c: cam.s * q[2], d: -cam.s * q[3], e: cam.x + cam.s * q[4], f: cam.y - cam.s * q[5] } };
  }
  dispose() {
    for (const p of this.paintings.values()) p.dispose();
    for (const x of this.images.values()) this.free(x.image);
    this.images.clear();
  }
}
// How much larger a transformation makes things in the direction in which it does so the most
function stretch([a, b, c, d]) {
  const s = a * a + b * b + c * c + d * d,
    t = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * t * t))) / 2);
}
// A short name for a value. That of a list is computed from its numbers. The GPU gets 32 bits of each number, so numbers
// that differ after that are the same.
const rough = (x) => (typeof x === "number" ? Math.fround(x) : Array.isArray(x) ? x.map(rough) : x);
function named(v) {
  if (!v?.data) return String(rough(v));
  if (v.name) return v.name;
  let h = v.n;
  for (const x of new Uint32Array(v.data.buffer)) h = Math.imul(h ^ x, 16777619);
  return (v.name = `${v.n}:${h}`);
}
function around([x0, y0, x1, y1], m) {
  const all = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]),
    [xs, ys] = [0, 1].map((i) => all.map((p) => p[i]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
