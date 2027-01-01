// Colors that are computed for each point of a shape. A painter runs the shader once for the box around the shape, and
// the picture is kept for as long as nothing changes that it depends on, even if the shape moves. While the colors change, only
// the part that can be seen is computed. To copy something from the GPU takes about as long for a small picture as for a large
// one. So the pictures for all shapes of a frame are made next to each other, and copied together to one image, a sheet.
import { moved, mul, undo } from "../lang/run.js";
import { named } from "./looks.js";
import { Painting } from "./painter.js";

const KEEP = 90, // how many frames a picture is kept when it isn't used
  // How long the GPU may take, in milliseconds: in each frame for all pictures that change, for one of them if that would
  // make it too coarse, and once for a picture that stays the same
  BUDGET = 6,
  FRAME = 33,
  STILL = 250,
  REST = 4, // after how many equal frames a picture counts as one that stays the same
  LARGE = 3000, // from how many pixels on only a part of a shape is computed for a still picture
  MOST = 4096, // the largest width and height of a picture, and of a sheet
  ROOM = 2 ** 22, // and how many pixels a sheet with several pictures may have
  GAP = 2; // how many pixels are between two pictures
export class Materials {
  // copy(from, w, h, old) turns what the painter has drawn into an image, which can have room to the right and below. old is one
  // that isn't needed any more, and free(image) gives back the memory of one. draw is for the pictures that a shader reads. With
  // later, the shaders are only compiled when somebody asks for their painting.
  constructor(program, painter, copy, draw, free = () => {}, later = false) {
    Object.assign(this, { program, painter, copy, draw, free });
    this.paintings = new Map();
    this.sheets = new Set(); // { image, w, h, moves: whether its pictures change in each frame, seen: when one of them was needed, keys }
    this.images = new Map(); // the pictures: { sheet, x, y, w, h }
    this.due = new Map(); // those that have to be made
    this.known = new Map(); // what has been gathered for the marks of this frame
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
    this.known.clear();
    this.pace();
    this.tidy(spare);
    if (this.frame % 60) return;
    for (const [id, x] of this.places) if (x.at < this.frame - 1) this.places.delete(id);
    for (const [id, x] of this.scales) if (x.at < this.frame - KEEP) this.scales.delete(id);
  }
  // A picture that isn't used any more can come back soon, so its sheet is kept for a while. The one that was used last is kept
  // the longest. What moves won't come back, but the next sheet can take the place of this one.
  tidy(spare) {
    let sum = 0;
    for (const x of [...this.sheets].filter((x) => x.seen < this.frame - 1).sort((a, b) => b.seen - a.seen)) {
      if (x.moves ? x.seen > this.frame - 3 : (sum += x.w * x.h) <= spare && x.seen >= this.frame - KEEP) continue;
      this.forget(x);
      this.free(x.image);
    }
  }
  forget(sheet) {
    this.sheets.delete(sheet);
    for (const key of sheet.keys) if (this.images.get(key)?.sheet === sheet) this.images.delete(key);
  }
  // What changes in each frame has to be computed in each frame. If the GPU needs too long for that, it gets fewer points
  // for as long as it changes. In some browsers the GPU can be timed. In the others, the time is computed from what a point took
  // when the shader was tried out, because to measure it again, the page would have to wait until all else is drawn.
  pace() {
    const busy = [...this.paintings.values()].filter((p) => p.often),
      { timer } = this.painter,
      known = !timer || busy.every((p) => p.ms?.n >= 8),
      time = (p) => (timer ? p.ms.avg * p.often : (p.main.rate ?? this.painter.rate) * p.points),
      total = known ? busy.reduce((sum, p) => sum + time(p), 0) : 0;
    for (const p of busy) if (p.ms?.n === 8) (p.loops ? p.main : this.painter).rate = (p.ms.avg * p.often) / p.points;
    if (busy.length && known && (total > 1.25 * BUDGET || (total < 0.6 * BUDGET && busy.some((p) => p.share < 1)))) {
      const by = 1 + 0.7 * (Math.sqrt(BUDGET / Math.max(0.2, total)) - 1);
      for (const p of busy) {
        p.share = Math.min(1, Math.max(this.least(p, time(p) / p.often / p.share ** 2), p.share * by));
        p.ms = null;
      }
    }
    for (const p of busy) p.often = p.points = 0;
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
      found.sheet.seen = this.frame;
      for (const x of [this.places.get(id), this.scales.get(id)]) if (x) x.at = this.frame;
    }
  }
  // Whether the picture in a place has changed in this frame and in the one before it, and whether it has been the same
  // for some frames. how is what way has found.
  moves(id, content, how) {
    const was = this.places.get(id),
      there = was?.at >= this.frame - 1,
      now = there && was.content !== content,
      same = there && !now ? was.same + 1 : 0;
    this.places.set(id, { content, at: this.frame, changed: now, same, ...how });
    return { moves: now && was.changed, stays: same >= REST || this.rest };
  }
  // A picture can be made for a shape or for the canvas (direct). One of the whole shape can be used again when the shape or the
  // camera moves, and equal shapes can share it. One for the canvas has only what can be seen, and its pixels are those of the
  // canvas, so it is the better one while the colors change, and for a very large shape. colors says what the colors depend on,
  // spot where the shape is, and calm for how many frames the colors have been the same.
  way(id, colors, spot, large) {
    const was = this.places.get(id),
      there = was?.at >= this.frame - 1,
      calm = there && was.colors === colors ? was.calm + 1 : 0,
      direct = large || (there && (calm ? was.direct && (calm < REST || was.spot === spot) : !(was.found?.users > 1)));
    return { colors, spot, calm, direct };
  }
  // Makes the pictures that the marks of a frame need at once. all has the arguments of get for each of them.
  gather(all) {
    for (const [by, how] of all) this.known.set(how.of, this.want(by, how));
    this.make();
  }
  // The image for a material and the transformation from its pixels to those of the canvas. see is the part of the picture that
  // is in view, with beyond around it, and k the number of pixels for each unit of the camera's coordinates. of is the mark with
  // this color.
  get(by, how) {
    let want = this.known.get(how.of);
    if (want?.by !== by || want.cam !== how.cam) (want = this.want(by, how)), this.make();
    const { found, map } = want;
    if (!found) return null;
    const [a, b, c, d, e, f] = mul(map, [1, 0, 0, 1, -found.x, -found.y]);
    return { image: found.sheet.image, use: want, map: { a, b, c, d, e, f } };
  }
  // Finds the picture for a material, or puts it on the list of those to make. map gives the place on the canvas of each of its
  // pixels.
  want(by, { cam, see, beyond = 0, k, theme, mask, dt = 0, of }) {
    // #ink and #paper are those of the paper that the shape is on.
    const R = Object.create(this.program.R, { theme: { value: theme } }),
      { m } = by,
      p = this.painting(by.shader),
      { fields } = p.shader,
      { flows } = p,
      [id, scale] = this.steady(`${by.i}|${of?.w}|${of?.k}`, stretch(m) * cam.s * k),
      onCanvas = [cam.s * k, 0, 0, -cam.s * k, cam.x * k, cam.y * k],
      pixels = mul(onCanvas, m),
      sight = see.map((v, i) => (i < 2 ? v - beyond : v + beyond)),
      view = around(sight, undo(m)),
      whole = by.box ?? view,
      seen = common(whole, view);
    if (!(area(seen) > 0 && scale > 0)) return { by, cam };
    const wide = Math.max(whole[2] - whole[0], whole[3] - whole[1]),
      large = !!by.warp || scale * wide > LARGE,
      colors = flows ? NaN : [by.shader, mask ? 1 : 0, ...near(whole, 2 ** (14 - Math.round(Math.log2(wide)))), ...[...(by.warp ?? []), ...(by.lens ?? []), ...(by.globe ? Object.values(by.globe).flat() : [])].map(Math.fround), R.epoch, R.theme.ink, R.theme.paper, ...by.u.map((v) => named(v, R.photos))].join(),
      spot = near([...moved(pixels, whole.slice(0, 2)), ...moved(pixels, whole.slice(2)), ...moved(pixels, [whole[0], whole[3]])]).join(),
      // The cells of a field lie in the whole shape.
      how = this.eager || fields.length ? { direct: false } : this.way(id, colors, spot, large),
      { direct } = how,
      // The box of the picture: in pixels of the canvas, or in units of the shape
      box = direct ? common(around(seen, pixels), around(sight, onCanvas)).map((v, i) => (i < 2 ? Math.floor(v + 1e-6) : Math.ceil(v - 1e-6))) : large ? seen : whole,
      [x0, y0, x1, y1] = box,
      full = [x1 - x0, y1 - y0].map((d) => d * (direct ? 1 : scale)),
      // From the picture, whose sides are 1 and which begins at the upper left, to the shape
      toShape = direct ? mul(undo(pixels), [x1 - x0, 0, 0, y1 - y0, x0, y0]) : [x1 - x0, 0, 0, y0 - y1, x0, y1],
      content = flows ? NaN : [colors, ...(direct ? [spot, ...box] : near(box, scale))].join(),
      { moves, stays } = this.eager ? {} : this.moves(id, content, how),
      twice = p.fine ? 2 : 1,
      // The number of points to compute, across and down, for a share of all of them, and the size of the picture after that. What has
      // hard edges needs two points for each pixel in both directions, and a picture for the canvas gets one pixel from those.
      size = (share) => {
        const longest = Math.max(...full),
          times = Math.min(twice * share, Math.max(direct ? 1 : 0, MOST / longest)),
          // A shape that turns has the same size in each frame, except for rounding errors.
          [all, some] = [times, direct ? Math.min(1, times) : times].map((k) => full.map((d) => Math.max(2, Math.ceil(d * k - 1e-6))));
        return { all, some };
      },
      mark = ([w, h]) => {
        const half = Math.min(w, h) / 2;
        return { u: by.u, fields: by.fields, move: undo(mul(toShape, [half / w, 0, 0, -half / h, 0.5, 0.5])), warp: by.warp, grain: by.grain, globe: by.globe, lens: by.lens && [by.lens[0], (by.lens[1] * w) / Math.hypot(toShape[0], toShape[1])] };
      };
    let share = 1;
    if (!this.eager) {
      const { all: most } = size(1),
        points = most[0] * most[1],
        who = p.loops ? p.main : this.painter;
      // A shader with a loop can take a thousand times as long as another one, so it is tried out before it is used. Without a
      // timer, one of the others is tried out for all of them.
      if ((p.loops || !this.painter.timer) && !fields.length && !(points <= who.most)) Object.assign(who, p.probe(mark(most), R, ...most)), (p.main.still = null);
      const rate = p.main.rate ?? this.painter.rate,
        all = rate * points,
        // The number of points for a picture that stays the same isn't changed again, because then it would be made again.
        still = Math.min(1, Math.sqrt((p.main.still ??= STILL / rate) / points));
      // The first guess is from the time that the GPU needed for a point.
      if (moves || (!stays && all > STILL && !this.painter.inside)) share = p.share ??= Math.min(1, Math.max(this.least(p, all), Math.sqrt(BUDGET / all)));
      else share = still;
      if (share < still && !flows) this.coarse = true;
    }
    const { all, some } = size(share),
      [w, h] = some,
      key = flows ? {} : [all, some, content].join();
    // Several shapes can have the same picture, so it may be on the list already.
    let found = this.due.get(key) ?? this.images.get(key);
    // The sheets of what moves are only kept for a moment. What has come to rest gets a place on another one.
    if (!found || (found.sheet?.moves && stays)) {
      const points = all[0] * all[1],
        draw = (corner) => (p.ready(true), p.render(mark(all), R, ...all, dt, { bloom: false, mask, dense: Math.max(1, all[0] / full[0]), corner, small: all[0] > w ? some : undefined, timed: !!moves && !!this.painter.timer }));
      if (moves) (p.often = (p.often ?? 0) + 1), (p.points = (p.points ?? 0) + points);
      this.due.set(key, (found = { key, w, h, points, moves, draw, alone: p.reads }));
    } else if (found.sheet) found.sheet.seen = this.frame;
    found.users = found.at === this.frame ? found.users + 1 : 1;
    found.at = this.frame;
    if (!this.eager) this.places.get(id).found = found;
    return { by, cam, found, id, map: mul([cam.s, 0, 0, -cam.s, cam.x, cam.y], mul(m, mul(toShape, [1 / w, 0, 0, 1 / h, 0, 0]))) };
  }
  // Makes the pictures on the list. A shader that reads another picture needs the canvas of the painter for that one first, so its
  // own picture is made alone.
  make() {
    const due = [...this.due.values()],
      { edge = 0 } = this.painter,
      some = (test) => inRows(due.filter(test), edge),
      sheets = [...due.filter((x) => x.alone).flatMap((x) => inRows([x], edge)), ...some((x) => !x.alone && x.moves), ...some((x) => !x.alone && !x.moves)];
    this.due.clear();
    // The canvas gets its size for the largest one at once.
    if (sheets.length > 1) this.painter.screen?.(...["w", "h"].map((k) => Math.max(...sheets.map((x) => x[k]))));
    for (const sheet of sheets) this.print(sheet);
  }
  print({ w, h, all }) {
    const [[{ moves }]] = all,
      old = [...this.sheets].find((x) => x.seen < this.frame - 1 && (x.moves ? x.image.width >= w && x.image.height >= h : x.w === w && x.h === h)),
      sheet = { w, h, moves, seen: this.frame, keys: all.map(([x]) => x.key) };
    if (old) this.forget(old);
    if (all.length > 1) this.painter.clear(w, h);
    let from;
    for (const [x, left, top] of all) from = x.draw([left, h - top - x.h]);
    sheet.image = this.copy(from, w, h, old?.image);
    this.sheets.add(sheet);
    for (const [x, left, top] of all) this.images.set(x.key, Object.assign(x, { sheet, x: left, y: top, draw: null }));
  }
  dispose() {
    for (const p of this.paintings.values()) p.dispose();
    for (const x of this.sheets) this.free(x.image);
    this.sheets.clear();
    this.images.clear();
  }
}
// Puts pictures next to each other in rows, the highest ones first. Each has an edge around it. Returns sheets that have a size and
// their pictures, each with its place from the left and from the top.
export function inRows(pictures, edge) {
  const sheets = [],
    all = pictures.reduce((sum, { w, h }) => sum + (w + GAP) * (h + GAP), 0),
    wide = Math.max(Math.ceil(Math.sqrt(Math.min(all, ROOM))), ...pictures.map((p) => p.w)) + 2 * edge;
  let sheet, x, y, tall;
  for (const p of [...pictures].sort((a, b) => b.h - a.h)) {
    if (sheet && x + p.w + edge > wide) (x = edge), (y += tall + GAP), (tall = p.h);
    if (!sheet || y + p.h > MOST || wide * (y + p.h) > ROOM) sheets.push((sheet = { w: 0, h: 0, all: [] })), (x = y = edge), (tall = p.h);
    sheet.all.push([p, x, y]);
    sheet.w = Math.max(sheet.w, x + p.w + edge);
    sheet.h = Math.max(sheet.h, y + p.h + edge);
    x += p.w + GAP;
  }
  return sheets;
}
const area = ([x0, y0, x1, y1]) => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
const common = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
// Places that differ by a small part of a pixel are the same.
const near = (all, scale = 1) => all.map((v) => Math.round(64 * v * scale));
// How much larger a transformation makes things in the direction in which it does so the most
function stretch([a, b, c, d]) {
  const s = a * a + b * b + c * c + d * d,
    t = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * t * t))) / 2);
}
function around([x0, y0, x1, y1], m) {
  const all = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]),
    [xs, ys] = [0, 1].map((i) => all.map((p) => p[i]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
