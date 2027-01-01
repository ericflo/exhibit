// Hundreds of small shapes that move take a browser longer than anything else in a picture, because it turns each of them into
// triangles on its own. So where many of them come one after the other in a list of marks, WebGL draws them at once. Each part of a
// line and each disc is a rectangle, and a shader computes how much of each pixel it covers. Other shapes are first put together
// in a texture: the edges of filled ones are added up there, and for a line that can cross itself, each pixel keeps the most that
// one of its parts covers.
import { dashes, dotOn, trace, widthOn } from "./draw.js";
import { inRows } from "./materials.js";
import { CROWD_FRAG, CROWD_VERT, EDGE_FRAG, EDGE_VERT } from "./shaders.js";
import { drop } from "./sheets.js";
import { clamp01, inkOf } from "../lang/color.js";

const LEAST = 24, // how many shapes have to come one after the other,
  MANY = 120, // and how many there have to be in all. For fewer than that, a canvas is faster.
  WIDE = 2048, // the size of the texture
  HIGH = 4096,
  ROOM = 6, // how many times the pixels of the canvas all rows together may cover
  // What a rectangle shows, for the shader. A line can be cut off at its start (1) and at its end (2), and PART is for those in the
  // texture.
  SHAPE = 0,
  DISC = 1,
  BALL = 2,
  LINE = 4,
  PART = 8;

// Whether a mark is a shape that can be drawn in this way
const simple = (m) => (m.m === "path" || m.m === "circle" || m.m === "dot") && !(m.paint || m.tone || m.glow || m.lift || m.under || m.trail || m.head);
// Which of some marks will be drawn like that: a list with yes or no for each of them, or null if none are
export function crowded(marks) {
  const all = marks.map(simple);
  let many = 0;
  for (let i = 0, n = 0; i <= all.length; i++) {
    if (all[i]) n++;
    else {
      if (n < LEAST) all.fill(false, i - n, i);
      else many += n;
      n = 0;
    }
  }
  return many < MANY ? null : all;
}

// This runs for thousands of shapes in each frame, so its loops use plain numbers and don't make lists.

// A list of numbers for WebGL
class Numbers {
  all = new Float32Array(8192);
  n = 0;
  room(more) {
    if (this.n + more > this.all.length) {
      const old = this.all;
      (this.all = new Float32Array(2 * (this.n + more))).set(old);
    }
    return this.all;
  }
}
// The outlines or lines of a mark, in pixels of the canvas. It takes the place of a canvas for trace (see draw.js).
class Outlines {
  x = new Float64Array(1024);
  y = new Float64Array(1024);
  n = 0;
  from = []; // where each of them begins
  moveTo(x, y) {
    this.from.push(this.n);
    this.lineTo(x, y);
  }
  lineTo(x, y) {
    if (this.n === this.x.length) for (const k of ["x", "y"]) ((old) => (this[k] = new Float64Array(2 * old.length)).set(old))(this[k]);
    this.x[this.n] = x;
    this.y[this.n++] = y;
  }
  clear() {
    this.n = this.from.length = 0;
  }
}
// Lines through the points of such outlines, without points at the same place. At each point begins a part of the line, which goes as
// far as d in the direction (u, v), also at the last point of a closed line.
class Lines {
  x = new Float64Array(0);
  y = this.x;
  u = this.x;
  v = this.x;
  d = this.x;
  all = []; // for each line, its first point, its last part, and whether it is closed
  follow({ x: X, y: Y, n: count, from: starts }, closed) {
    if (this.x.length < count) for (const k of ["x", "y", "u", "v", "d"]) this[k] = new Float64Array(2 * count);
    const { x, y, u, v, d, all } = this;
    let n = 0;
    all.length = 0;
    for (let k = 0; k < starts.length; k++) {
      const from = n,
        end = starts[k + 1] ?? count;
      x[n] = X[starts[k]];
      y[n] = Y[starts[k]];
      // A closed line goes back to its first point.
      for (let i = starts[k] + 1; i < end + (closed ? 1 : 0); i++) {
        const back = i === end,
          dx = (back ? x[from] : X[i]) - x[n],
          dy = (back ? y[from] : Y[i]) - y[n],
          far = Math.sqrt(dx * dx + dy * dy);
        if (far < 1e-4) {
          if (back && n > from) n--;
          continue;
        }
        u[n] = dx / far;
        v[n] = dy / far;
        d[n] = far;
        if (back) break;
        x[++n] = X[i];
        y[n] = Y[i];
      }
      const loop = closed && n > from;
      all.push({ from, last: loop ? n : n - 1, loop });
      n++;
    }
    return all;
  }
}

// Whether there can be enough shapes in these lists of marks
export function enough(lists) {
  let n = 0;
  for (const { marks } of lists) if (marks.length >= LEAST) for (const { m } of marks) if ((m === "path" || m === "circle" || m === "dot") && ++n >= MANY) return true;
  return false;
}
export class Crowds {
  shapes = new Numbers(); // 14 numbers for each rectangle: where it is, more about its shape, its color, what it shows and half of its width
  edges = new Numbers(); // 5 numbers for each edge: from where to where it goes, and up to where the shape can be to its right
  parts = new Numbers(); // the same numbers as in shapes for the parts of lines that go into the texture
  out = new Outlines();
  dashes = new Outlines();
  lines = new Lines();
  busy = []; // the images of this frame
  spare = []; // and those that aren't in use
  constructor(gpu, copy) {
    Object.assign(this, { gpu, copy });
    // The browser compiles shaders in the background, so start with it now. Firefox doesn't tell when that is done, and waits for it if
    // somebody asks.
    this.programs = [gpu.link(EDGE_FRAG, EDGE_VERT), gpu.link(CROWD_FRAG, CROWD_VERT)];
    this.from = performance.now() + (gpu.beside ? 0 : 500);
  }
  // For each new frame: the images of the last one aren't needed any more.
  next() {
    this.spare.push(...this.busy.splice(0));
    while (this.spare.length > 4) drop(this.spare.shift());
  }
  // Finds the rows of small shapes in lists of marks, and draws them. A list has its marks, the colors around them, the part of the
  // canvas where they can be seen (within), the shapes that touch others (joins, see touch.js) and the rectangle by which all of them
  // are cut off (clip), if there is one. t is the transformation of the canvas. Returns the rows: { first: the first mark, n: how many
  // marks it has, on, from, at: the image, where the row is on it, and where it belongs on the canvas }
  draw(lists, t, { cam, unit, close, small, hot, size }) {
    if (this.gpu.lost || performance.now() < this.from || !this.programs.every((p) => this.gpu.ready(p))) return [];
    const { shapes, edges, parts } = this;
    shapes.n = edges.n = parts.n = 0;
    Object.assign(this, { cam: { s: cam.s * t.a, x: cam.x * t.a + t.e, y: cam.y * t.d + t.f }, unit, dpr: t.a, close: close * t.a, small, low: 0, shelves: new Map() });
    const rows = [];
    for (const { marks, theme, within, joins, clip } of lists) {
      const { s, x, y } = this.cam,
        [X, Y, W, H] = within;
      Object.assign(this, { X, Y, right: X + W, bottom: Y + H, joins, clip: clip && [x + clip[0] * s, y - clip[3] * s, x + clip[2] * s, y - clip[1] * s] });
      for (let i = 0; i < marks.length; i++) {
        const start = shapes.n;
        let n = 0,
          from = i;
        this.x0 = this.y0 = Infinity;
        this.x1 = this.y1 = -Infinity;
        for (; i < marks.length; i++) {
          const m = marks[i],
            was = shapes.n;
          if (m.alpha <= 0.002 || NONE.has(m.m)) {
            if (!n) from = i + 1;
          } else if (!hot?.(m) && this.add(m, theme)) n++;
          else {
            shapes.n = was;
            break;
          }
        }
        const at = this.seen();
        if (n < LEAST || !at) {
          if (n >= LEAST) rows.push({ first: marks[from], n: i - from, on: null });
          shapes.n = start;
          continue;
        }
        rows.push({ first: marks[from], n: i - from, at, w: at[2], h: at[3], start, count: (shapes.n - start) / 14, t });
      }
    }
    // If there isn't room for all rows, the ones with the most shapes come first.
    let room = ROOM * size;
    const drawn = rows.filter((r) => r.at).sort((a, b) => b.n - a.n).filter((r) => r.w * r.h <= room && ((room -= r.w * r.h), true));
    if (drawn.reduce((sum, r) => sum + r.n, 0) < MANY) return [];
    this.paint(drawn);
    return rows.filter((r) => !r.at || r.on);
  }
  // The pixels of the canvas that the shapes of a row cover
  seen() {
    const x = Math.max(this.X, Math.floor(this.x0)),
      y = Math.max(this.Y, Math.floor(this.y0)),
      w = Math.min(this.right, Math.ceil(this.x1)) - x,
      h = Math.min(this.bottom, Math.ceil(this.y1)) - y;
    return w > 0 && h > 0 ? [x, y, w, h] : null;
  }
  // Makes the box of the row larger. Returns whether some of this can be seen.
  covers(x0, y0, x1, y1) {
    if (!(x1 > this.X && y1 > this.Y && x0 < this.right && y0 < this.bottom)) return false;
    if (x0 < this.x0) this.x0 = x0;
    if (y0 < this.y0) this.y0 = y0;
    if (x1 > this.x1) this.x1 = x1;
    if (y1 > this.y1) this.y1 = y1;
    return true;
  }
  // Adds a mark to the row. Returns false if it isn't such a shape.
  add(m, theme) {
    if (!simple(m)) return false;
    const { cam, unit, dpr, out, shapes } = this,
      [r, g, b, a = 1] = inkOf(m.ink, theme),
      ink = [clamp01(r), clamp01(g), clamp01(b), clamp01(a * m.alpha)],
      width = m.fill || m.m === "dot" ? 0 : dpr * widthOn(m, cam.s / dpr, unit);
    if (m.m !== "path") {
      if (width && m.dash) return false;
      const x = cam.x + m.p[0] * cam.s,
        y = cam.y - m.p[1] * cam.s;
      return this.disc(x, y, m.m === "dot" ? dpr * dotOn(m, unit, this.small) : Math.max(0, m.r * cam.s), width / 2, ink, m.fill && m.light, m.alpha);
    }
    const { pts, less = [], more = [] } = this.joins?.get(m) ?? m;
    if (!pts.length) return true;
    out.clear();
    for (let n = 0, from = 0; from < pts.length; n++) {
      const to = m.cuts?.[n] ?? pts.length;
      if (to > from && !trace(out, pts, from, to, cam, m.dash ? 0 : this.close)) return false;
      from = to;
    }
    if (m.fill) {
      if (m.seams?.length && !this.even()) return false;
      const piece = (pts) => pts.forEach((p, i) => out[i ? "lineTo" : "moveTo"](cam.x + p[0] * cam.s, cam.y - p[1] * cam.s));
      less.forEach(piece);
      if (!this.shape(ink) || !more.every((l) => (out.clear(), piece(l), this.shape(ink)))) return false;
      // A thin line in the same color where it meets another face of the same solid
      if (m.seams && m.alpha === 1)
        for (const ends of m.seams) {
          const [a, b, c, d] = ends.flatMap((i) => [cam.x + pts[i][0] * cam.s, cam.y - pts[i][1] * cam.s]);
          if (this.covers(Math.min(a, c) - dpr, Math.min(b, d) - dpr, Math.max(a, c) + dpr, Math.max(b, d) + dpr)) this.put(shapes, a, b, c, d, 0, 0, 0, 0, ink, LINE + 3, 0.4 * dpr);
        }
      return true;
    }
    const half = width / 2,
      cut = !!(m.butt || (m.dash?.length && !m.dash[3])),
      was = shapes.n;
    let lines = this.lines.follow(out, m.closed),
      apart = lines.length === 1 && clear(this.lines, lines[0], width + 1);
    if (m.dash) {
      const [on, off, first = 0] = m.dash.length ? m.dash.slice(0, 3).map((d) => d * cam.s) : [width * 0.1, width * 3.2],
        each = this.dashes;
      if (!(on + off > 0)) return false;
      if (!cut && off < width + 1) apart = false;
      each.clear();
      out.from.forEach((from, k) => {
        const pts = Array.from({ length: (out.from[k + 1] ?? out.n) - from }, (_, i) => [out.x[from + i], out.y[from + i]]);
        for (const dash of dashes(pts, m.closed, [on, off], first)) dash.forEach(([x, y], i) => each[i ? "lineTo" : "moveTo"](x, y));
      });
      lines = this.lines.follow(each, false);
    }
    if (apart && lines.every((l) => this.line(l, half, ink, cut))) return true;
    shapes.n = was;
    return this.tangle(lines, half, ink, cut);
  }
  put(shapes, a, b, c, d, e, f, g, h, ink, what, half) {
    const all = shapes.room(14);
    let { n } = shapes;
    all[n++] = a;
    all[n++] = b;
    all[n++] = c;
    all[n++] = d;
    all[n++] = e;
    all[n++] = f;
    all[n++] = g;
    all[n++] = h;
    all[n++] = ink[0];
    all[n++] = ink[1];
    all[n++] = ink[2];
    all[n++] = ink[3];
    all[n++] = what;
    all[n++] = half;
    shapes.n = n;
  }
  // A disc, or a circle if half tells how wide its line is. light is the direction from which a ball is lit, and white how much one
  // sees what it mirrors.
  disc(x, y, r, half, ink, light, white) {
    const far = r + half + 1;
    if (this.covers(x - far, y - far, x + far, y + far)) this.put(this.shapes, x, y, r, 0, ...(light || [0, 0, 0]), white ?? 0, ink, light ? BALL : DISC, half);
    return true;
  }
  // The parts of a line meet where a joint is cut in half, so that no pixel is covered twice. That doesn't work where the line turns in
  // a circle that is smaller than half of its width.
  line({ from, last, loop }, half, ink, cut) {
    const { x, y, u, v, d } = this.lines,
      far = half + 1;
    if (last < from) return cut || this.disc(x[from], y[from], half, 0, ink);
    // At both ends of a part, the sum of its direction and that of the next one, and how long the joint is
    let a = 0,
      b = 0,
      long = 0;
    for (let i = loop ? from - 1 : from; i <= last; i++) {
      const at = i < from ? last : i, // For a closed line, first the joint before its first part
        on = at < last ? at + 1 : loop ? from : -1;
      let c = 0,
        e = 0,
        more = 0;
      if (on >= 0) {
        c = u[at] + u[on];
        e = v[at] + v[on];
        more = (half * Math.abs(u[at] * v[on] - v[at] * u[on])) / Math.max(1e-9, 1 + u[at] * u[on] + v[at] * v[on]);
      }
      if (i >= from) {
        if (long + more > d[i] + 0.5) return false;
        const j = on < 0 ? i + 1 : on,
          [px, py, qx, qy] = [x[i], y[i], x[j], y[j]];
        if (this.covers(Math.min(px, qx) - far, Math.min(py, qy) - far, Math.max(px, qx) + far, Math.max(py, qy) + far))
          this.put(this.shapes, px, py, qx, qy, a, b, c, e, ink, LINE + (cut && !loop ? (i === from) + 2 * (i === last) : 0), half);
      }
      a = c;
      b = e;
      long = more;
    }
    return true;
  }
  // Lines that may cross each other, or themselves
  tangle(lines, half, ink, cut) {
    const { x, y } = this.lines,
      far = half + 1,
      box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { from, last, loop } of lines)
      for (let i = from; i <= (loop ? last : last + 1); i++) {
        box[0] = Math.min(box[0], x[i] - far);
        box[1] = Math.min(box[1], y[i] - far);
        box[2] = Math.max(box[2], x[i] + far);
        box[3] = Math.max(box[3], y[i] + far);
      }
    const at = this.place(box, ink);
    if (!at) return at === null;
    // The texture is upside down for the shader.
    const { dx, dy, left, top, wide, high } = at,
      edge = [left + dx, -(top + high + dy), left + wide + dx, -(top + dy)];
    for (const { from, last, loop } of lines) {
      const none = last < from; // It is only a point.
      if (none && cut) continue;
      for (let i = from; i <= Math.max(from, last); i++) {
        const j = none ? i : i < last || !loop ? i + 1 : from;
        this.put(this.parts, x[i] + dx, -(y[i] + dy), x[j] + dx, -(y[j] + dy), ...edge, WHITE, PART + (cut && !loop ? (i === from) + 2 * (i === last) : 0), half);
      }
    }
    return true;
  }
  // Whether all outlines go around in the same direction
  even() {
    const { x, y, n, from } = this.out;
    let ways = 0;
    from.forEach((a, k) => {
      let sum = 0;
      for (let end = from[k + 1] ?? n, i = a, j = end - 1; i < end; j = i++) sum += x[j] * y[i] - x[i] * y[j];
      ways |= sum > 0 ? 1 : 2;
    });
    return ways < 3;
  }
  // A filled shape with the outlines in out. Each pixel of it gets the sum of what is to the right of its edges. (If outlines that
  // touch each other go around in different directions, there is a line between them.)
  shape(ink) {
    const { x, y, n, from } = this.out;
    if (this.clip && n === 4) this.widen(x, y);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      if (x[i] < x0) x0 = x[i];
      if (x[i] > x1) x1 = x[i];
      if (y[i] < y0) y0 = y[i];
      if (y[i] > y1) y1 = y[i];
    }
    const at = this.place([x0, y0, x1, y1], ink);
    if (!at) return at === null;
    const { dx, dy, left, top, wide, high } = at,
      whole = x0 >= left && y0 >= top && y1 <= top + high,
      end = left + wide + dx,
      all = this.edges.room(10 * n);
    let to = this.edges.n;
    const edge = (a, b, c, d) => {
      if (b === d || Math.min(a, c) >= left + wide) return;
      all[to++] = a + dx;
      all[to++] = b + dy;
      all[to++] = c + dx;
      all[to++] = d + dy;
      all[to++] = end;
    };
    for (let k = 0; k < from.length; k++)
      for (let stop = from[k + 1] ?? n, i = from[k], j = stop - 1; i < stop; j = i++) {
        if (whole) edge(x[j], y[j], x[i], y[i]);
        else {
          let [a, b, c, d] = [x[j], y[j], x[i], y[i]];
          // What is above or below isn't needed. What is to the left counts as if it was at the edge.
          const on = (v) => a + ((c - a) * (v - b)) / (d - b),
            cut = (v) => Math.min(top + high, Math.max(top, v)),
            [B, D] = [cut(b), cut(d)];
          if (B === D) continue;
          [a, b, c, d] = [B === b ? a : on(B), B, D === d ? c : on(D), D];
          if (a >= left && c >= left) edge(a, b, c, d);
          else if (a < left && c < left) edge(left, b, left, d);
          else {
            const middle = b + ((d - b) * (left - a)) / (c - a);
            edge(Math.max(a, left), b, left, middle);
            edge(left, middle, Math.max(c, left), d);
          }
        }
      }
    this.edges.n = to;
    return true;
  }
  // If a side of a rectangle lies on the edge by which its group is cut off, it goes on beyond that. Otherwise both would take something
  // away from the same pixels.
  widen(x, y) {
    const same = (a, i, j) => Math.abs(a[i] - a[j]) < 1e-3;
    if (![[x, y], [y, x]].some(([a, b]) => same(a, 0, 1) && same(b, 1, 2) && same(a, 2, 3) && same(b, 3, 0))) return;
    for (const [a, low, high] of [[x, this.clip[0], this.clip[2]], [y, this.clip[1], this.clip[3]]])
      for (let i = 0; i < 4; i++) {
        if (Math.abs(a[i] - low) < 0.1) a[i] = low - 1;
        else if (Math.abs(a[i] - high) < 0.1) a[i] = high + 1;
      }
  }
  // Adds a rectangle that shows a part of the texture, as large as this box. dx and dy are how far that part is from there. Returns null
  // if nothing of it can be seen, and false if the texture is full.
  place(box, ink) {
    const left = Math.max(this.X, Math.floor(box[0])),
      top = Math.max(this.Y, Math.floor(box[1])),
      wide = Math.min(this.right, Math.ceil(box[2])) - left,
      high = Math.min(this.bottom, Math.ceil(box[3])) - top;
    if (wide <= 0 || high <= 0 || !this.covers(...box)) return null;
    const cell = this.cell(wide, high);
    if (!cell) return false;
    const [dx, dy] = [cell[0] - left, cell[1] - top];
    this.put(this.shapes, left, top, left + wide, top + high, dx, dy, 0, 0, ink, SHAPE, 0);
    return { dx, dy, left, top, wide, high };
  }
  // A free place in the texture. Shapes that are about as high as each other are in rows next to each other.
  cell(w, h) {
    const high = h <= 64 ? 8 * Math.ceil(h / 8) : 64 * Math.ceil(h / 64);
    if (w > WIDE) return null;
    let row = this.shelves.get(high);
    if (!row || row[0] + w > WIDE) {
      if (this.low + high > HIGH) return null;
      this.shelves.set(high, (row = [0, this.low]));
      this.low += high;
    }
    row[0] += w;
    return [row[0] - w, row[1]];
  }
  paint(rows) {
    const { gpu, shapes, programs } = this,
      { gl } = gpu;
    this.ways ??= [this.array([4, 1]), this.array([4, 4, 4, 2])];
    if (this.low) this.sum();
    this.load(this.ways[1], shapes);
    for (const { w, h, all } of inRows(rows, 0)) {
      gpu.clear(w, h);
      gpu.use(programs[1], { fbo: null, w, h });
      if (this.film) gpu.bind(programs[1], "uEdges", this.film);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.SCISSOR_TEST);
      for (const [row, left, top] of all) {
        gl.scissor(left, h - top - row.h, row.w, row.h);
        gpu.set(programs[1], "uShift", "vec2", [left - row.at[0], top - row.at[1]]);
        this.run(this.ways[1], row.start, row.count);
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      const old = this.spare.findIndex((c) => c.width >= w && c.height >= h),
        on = this.copy(gpu.canvas, w, h, old < 0 ? undefined : this.spare.splice(old, 1)[0]);
      this.busy.push(on);
      for (const [row, left, top] of all) Object.assign(row, { on, from: [left, top] });
    }
    gl.bindVertexArray(gpu.vao);
  }
  // Fills the texture.
  sum() {
    const { gpu, edges, parts, programs } = this,
      { gl } = gpu,
      high = 2 ** Math.ceil(Math.log2(Math.max(256, this.low)));
    if (!this.film || this.film.h < high) {
      if (this.film) gpu.free(this.film);
      this.film = gpu.target(WIDE, high, { lone: true, linear: false });
    }
    gpu.use(programs[0], this.film);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, WIDE, this.low);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.load(this.ways[0], edges);
    this.run(this.ways[0], 0, edges.n / 5);
    if (parts.n) {
      gpu.use(programs[1], this.film);
      gpu.bind(programs[1], "uEdges", (this.blank ??= gpu.texture(1, 1)));
      gpu.set(programs[1], "uShift", "vec2", [0, this.film.h]);
      gl.blendEquation(gl.MAX);
      this.load(this.ways[1], parts);
      this.run(this.ways[1], 0, parts.n / 14);
      gl.blendEquation(gl.FUNC_ADD);
    }
    gl.disable(gl.BLEND);
  }
  // The inputs of a shader for each rectangle, which have these sizes
  array(sizes) {
    const { gl } = this.gpu,
      way = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), sizes };
    gl.bindVertexArray(way.vao);
    sizes.forEach((_, i) => (gl.enableVertexAttribArray(i), gl.vertexAttribDivisor(i, 1)));
    return way;
  }
  load({ vao, buffer }, { all, n }) {
    const { gl } = this.gpu;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, all.subarray(0, n), gl.STREAM_DRAW);
  }
  // Draws so many of the rectangles, from this number in the list on.
  run({ sizes }, from, count) {
    const { gl } = this.gpu,
      all = sizes.reduce((a, b) => a + b);
    let at = from;
    sizes.forEach((size, i) => {
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 4 * all, 4 * at);
      at += size;
    });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
}
const WHITE = [1, 1, 1, 1];
// Whether no parts of a line touch each other, apart from neighbors. That is so if it turns by less than half a circle in all, and for
// a closed one if it goes around once and always turns in the same direction. Other lines are cut into pieces that go on in one quarter
// of all directions. Each of them stays in the box between its ends, and these boxes must be apart. (A piece and the next one have to go
// on in the same half.)
function clear({ x, y, u, v }, { from, last, loop }, far) {
  if (last <= from) return true;
  let left = 0,
    right = 0;
  for (let i = loop ? from : from + 1; i <= last; i++) {
    const j = i > from ? i - 1 : last,
      sin = u[j] * v[i] - v[j] * u[i],
      cos = u[j] * u[i] + v[j] * v[i],
      turn = cos > 0.9 ? sin * (1 + (sin * sin) / 6) : Math.atan2(sin, cos);
    turn > 0 ? (left += turn) : (right -= turn);
  }
  if (loop ? Math.min(left, right) < 0.01 && left + right < 6.5 : left + right < 3.1) return true;
  const pieces = [],
    way = (a) => (Math.abs(a) < 1e-9 ? 0 : Math.sign(a));
  for (let i = from, now; i <= last; i++) {
    const p = way(u[i]),
      q = way(v[i]);
    if (!now || p * now.p < 0 || q * now.q < 0) pieces.push((now = { p, q, from: i, to: 0 }));
    now.p ||= p;
    now.q ||= q;
    now.to = loop && i === last ? from : i + 1;
  }
  const k = pieces.length,
    half = (a, b) => (a.p && a.p === b.p) || (a.q && a.q === b.q),
    apart = (u, v) => Math.min(u[0], u[1]) - far > Math.max(v[0], v[1]) || Math.min(v[0], v[1]) - far > Math.max(u[0], u[1]),
    ends = pieces.map(({ from, to }) => [[x[from], x[to]], [y[from], y[to]]]);
  for (let i = 0; i < k; i++)
    for (let j = i + 1; j < k; j++)
      if (j === i + 1 || (loop && !i && j === k - 1) ? !half(pieces[i], pieces[j]) : !(apart(ends[i][0], ends[j][0]) || apart(ends[i][1], ends[j][1]))) return false;
  return true;
}
// Marks that aren't drawn here
const NONE = new Set(["gpu", "frame", "paper", "spot", "sound"]);
