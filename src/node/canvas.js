// A small canvas for places without a browser. It has only the methods that draw.js uses, so the command
// line tool and the web page draw with the same code. Shapes are filled by exact area.
import glyphs from "./glyphs.json" with { type: "json" };
import { mul, undo } from "../lang/run.js";
import { half } from "../stage/shutter.js";
import { faceFile } from "./faces.js";
import { readFont } from "./woff2.js";

const { min, max, floor, ceil, abs, hypot, sqrt, PI, cos, sin } = Math;
const color = (s) => {
  if (Array.isArray(s)) return s;
  const m = s.match(/[\d.]+/g).map(Number);
  return [m[0] / 255, m[1] / 255, m[2] / 255, m[3] ?? 1];
};
// A gradient along a line from one point to another (four numbers) or between a point and the circle around it (six numbers)
export const gradient = (...at) => ({ at, stops: [], addColorStop(k, c) { this.stops.push([k, c]); } });
// Its color at each point, if the canvas has been moved and scaled by m
function toned({ at, stops: all }, m = [1, 0, 0, 1, 0, 0]) {
  const line = at.length === 4,
    to = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
    [fx, fy] = to(at[0], at[1]),
    [x, y] = to(...at.slice(line ? 2 : 3)),
    r = at[5] * sqrt(abs(m[0] * m[3] - m[1] * m[2])),
    stops = all.map(([k, c]) => [k, color(c)]),
    [dx, dy] = [x - fx, y - fy],
    long = dx * dx + dy * dy || 1e-9,
    inner = r * r - long || 1e-9;
  return (px, py) => {
    const [qx, qy] = [px - fx, py - fy],
      along = qx * dx + qy * dy,
      k = min(1, max(0, line ? along / long : (sqrt(along * along + inner * (qx * qx + qy * qy)) - along) / inner)),
      n = max(1, stops.findIndex(([to]) => to >= k)),
      [[from, a], [to, b]] = [stops[n - 1], stops[n]],
      part = (k - from) / (to - from || 1);
    return a.map((v, i) => v + (b[i] - v) * part);
  };
}
// ------------------------------------------------------------------ letters
const curves = new Map(),
  fonts = new Map(); // the typefaces that have been loaded, by the names of their files
export const missing = new Set(); // characters that the font doesn't have
// The face for a style (see type.js): a weight of the main typeface, or the name of a file that is read when it's first
// used.
function faceFor({ own, mono, weight, id }) {
  const heavy = weight >= 600 ? 700 : 500;
  if (own && !mono) return heavy;
  const name = own ? `exhibit-mono-${heavy}` : id;
  if (!fonts.has(name)) fonts.set(name, readFont(faceFile(name)));
  return name;
}
// The same for a font as it is written for a canvas, with its size
function fontFrom(font) {
  const [, weight, size, name = ""] = /^(\d+) ([\d.e-]+)px (?:"([^"]*)")?/.exec(font),
    own = !/-\d+$/.test(name);
  return [faceFor({ own, mono: own && /Mono/.test(name), weight: +weight, id: name }), +size];
}
// The outline of a letter as lists of points, with a height of 1 em. face is a weight of the main typeface, or the name of
// another one.
function outline(c, face) {
  const key = face + c;
  if (curves.has(key)) return curves.get(key);
  const font = fonts.get(face);
  let out;
  if (font?.has(c)) out = font.letter(c);
  else {
    const weight = font ? (+face.split("-").at(-1) >= 600 ? 700 : 500) : face;
    if (!glyphs[weight][c]) missing.add(c);
    const [wide, d] = glyphs[weight][c] || glyphs[weight]["□"];
    const loops = [];
    let p = [0, 0];
    for (const [, op, nums] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
      const v = nums.trim().split(/\s+/).map((x) => x / 1000);
      if (op === "M") loops.push([(p = [v[0], v[1]])]);
      else if (op === "L") loops.at(-1).push((p = [v[0], v[1]]));
      else if (op === "Q")
        for (let i = 1, a = p; i <= 6; i++) {
          const t = i / 6,
            u = 1 - t;
          loops.at(-1).push((p = [u * u * a[0] + 2 * u * t * v[0] + t * t * v[2], u * u * a[1] + 2 * u * t * v[1] + t * t * v[3]]));
        }
    }
    out = { wide: wide / 1000, loops };
  }
  curves.set(key, out);
  return out;
}
// The kerning between two letters, such as the o in To.
const { pairs, kern } = glyphs;
const nudge = (a, b, face) => {
  const font = fonts.get(face);
  if (font) return a ? font.pull(a, b) : 0;
  const i = a ? pairs.indexOf(a) : -1,
    j = pairs.indexOf(b);
  return i < 0 || j < 0 ? 0 : (kern[face].charCodeAt(i * pairs.length + j) - 85) * 0.003;
};
// The letters of a line, with the position of each in ems.
function* set(s, face) {
  let at = 0,
    last = "";
  for (const c of fonts.get(face)?.split(s) ?? s) {
    const g = outline(c, face);
    at += nudge(last, c, face);
    yield [g, at];
    at += g.wide;
    last = c;
  }
  return at;
}
const widths = new Map();
const width = (s, face) => {
  const key = face + "|" + s;
  if (widths.has(key)) return widths.get(key);
  const letters = set(s, face);
  for (;;) {
    const { done, value } = letters.next();
    if (!done) continue;
    if (widths.size > 9999) widths.clear();
    widths.set(key, value);
    return value;
  }
};
// style is what styleOf in type.js returns.
export const measure = (s, style) => width(s, faceFor(style));
// The outlines of a line of text around the point where it is written, or null for the main typeface
export function shapeOf(s, font, align) {
  const [face, size] = fontFrom(font);
  return typeof face === "number" ? null : [...lettersAt(s, face, size, align)].flatMap(([g, x]) => g.loops.map((l) => l.map(([a, b]) => [x + a * size, -b * size])));
}
function* lettersAt(s, face, size, align) {
  const from = -(align === "center" ? 0.5 : align === "right" ? 1 : 0) * width(s, face) * size;
  for (const [g, at] of set(s, face)) yield [g, from + at * size];
}

const STATE = ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "globalAlpha", "globalCompositeOperation", "font", "textAlign", "dash", "turn", "stencil", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY"];
export class Canvas {
  // Without a paper, the canvas is transparent, and its colors have been multiplied by how much each pixel is covered. left and
  // top say where its first pixel is, because a canvas can be a part of another one or reach beyond its edges.
  constructor(w, h, paper = [1, 1, 1], left = 0, top = 0) {
    this.width = w;
    this.height = h;
    this.left = left;
    this.top = top;
    this.paper = paper;
    this.px = new Float32Array(w * h * 3);
    if (paper) for (let i = 0; i < this.px.length; i++) this.px[i] = paper[i % 3];
    this.solid = new Float32Array(w * h); // how much of the background is covered
    this.cover = new Float32Array((w + 2) * (h + 1));
    Object.assign(this, { fillStyle: [0, 0, 0, 1], strokeStyle: [0, 0, 0, 1], lineWidth: 1, lineCap: "round", globalAlpha: 1, font: "500 10px x", textAlign: "center", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, shadowColor: null });
    this.dash = [];
    this.loops = [];
    this.turn = null; // a transformation, as six numbers
    this.stencil = null; // for each pixel, how much of it can be drawn on
    this.stack = [];
    this.window = null; // x, y, width and height of the part that can be drawn on
  }
  save() {
    this.stack.push(Object.fromEntries(STATE.map((k) => [k, this[k]])));
  }
  restore() {
    Object.assign(this, this.stack.pop());
  }
  translate(x, y) {
    this.transform(1, 0, 0, 1, x, y);
  }
  transform(a, b, c, d, e, f) {
    const m = this.turn ?? [1, 0, 0, 1, 0, 0];
    this.turn = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  }
  to(x, y) {
    const { turn: m, left, top } = this;
    return m ? [m[0] * x + m[2] * y + m[4] - left, m[1] * x + m[3] * y + m[5] - top] : [x - left, y - top];
  }
  createPattern(image) {
    return { image, map: null, setTransform(m) { this.map = [m.a, m.b, m.c, m.d, m.e, m.f]; } };
  }
  createRadialGradient = gradient;
  createLinearGradient = gradient;
  // Only what is inside the path can be drawn on from here on.
  clip() {
    const { width: w, height: h, stencil: was } = this,
      now = new Float32Array(w * h);
    this.pour(this.loops.map((l) => l.pts), null, (p, part) => (now[p] = part * (was ? was[p] : 1)));
    this.stencil = now;
  }
  // Draws something with its shadow under it. loops is the shape, and wide is how far its line reaches beyond it.
  shaded(loops, wide, draw) {
    const { shadowBlur, shadowOffsetX, shadowOffsetY, shadowColor, left, top } = this,
      far = 1.5 * shadowBlur;
    this.shadowBlur = this.shadowOffsetX = this.shadowOffsetY = 0;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of loops) for (const [x, y] of l) (x0 = min(x0, x)), (y0 = min(y0, y)), (x1 = max(x1, x)), (y1 = max(y1, y));
    const shape = sheets.open(this, [x0 + left - far - wide, y0 + top - far - wide, x1 + left + far + wide, y1 + top + far + wide], far + max(abs(shadowOffsetX), abs(shadowOffsetY)));
    for (const k of ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "globalAlpha", "font", "textAlign", "dash", "turn"]) shape[k] = this[k];
    shape.loops = this.loops.map((l) => ({ ...l, pts: l.pts.map(([x, y]) => [x + left - shape.left, y + top - shape.top]) }));
    draw(shape);
    this.under(shape, { blur: shadowBlur / 2, x: shadowOffsetX, y: shadowOffsetY, color: shadowColor });
    this.stamp(shape);
    Object.assign(this, { shadowBlur, shadowOffsetX, shadowOffsetY });
  }
  // The shadow of a picture
  under(c, { blur, x, y, color: tone, alpha = 1 }) {
    const { width: w, height: h } = this,
      { width: W, height: H } = c,
      soft = spread(c.solid, W, H, blur),
      [side, drop] = [Math.round(x) + c.left - this.left, Math.round(y) + c.top - this.top],
      paint = this.brush(tone),
      open = this.pane();
    for (let j = Math.max(0, drop); j < Math.min(h, H + drop); j++)
      for (let i = Math.max(0, side); i < Math.min(w, W + side); i++) {
        const k = soft[(j - drop) * W + i - side];
        if (k > 0.002) paint(j * w + i, k * alpha * open(i, j));
      }
  }
  // Copies a transparent canvas to its place on this one.
  stamp(c, alpha = 1) {
    const { width: w, height: h, px, solid } = this,
      [side, drop] = [c.left - this.left, c.top - this.top],
      open = this.pane();
    for (let y = max(0, drop); y < min(h, drop + c.height); y++)
      for (let x = max(0, side); x < min(w, side + c.width); x++) {
        const p = y * w + x,
          q = (y - drop) * c.width + x - side;
        if (!c.solid[q]) continue;
        const k = alpha * open(x, y),
          keep = 1 - c.solid[q] * k;
        for (let i = 0; i < 3; i++) px[3 * p + i] = px[3 * p + i] * keep + c.px[3 * q + i] * k;
        solid[p] = solid[p] * keep + c.solid[q] * k;
      }
  }
  setLineDash(d) {
    this.dash = d;
  }
  fillRect(x, y, w, h) {
    this.beginPath();
    [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].forEach(([x, y], i) => (i ? this.lineTo(x, y) : this.moveTo(x, y)));
    this.closePath();
    this.fill();
  }
  beginPath() {
    this.loops = [];
  }
  moveTo(x, y) {
    this.loops.push({ pts: [this.to(x, y)], closed: false });
  }
  lineTo(x, y) {
    this.loops.length ? this.loops.at(-1).pts.push(this.to(x, y)) : this.moveTo(x, y);
  }
  closePath() {
    if (this.loops.length) this.loops.at(-1).closed = true;
  }
  arc(x, y, r) {
    const m = this.turn;
    this.loops.push({ pts: round(...this.to(x, y), m ? r * sqrt(abs(m[0] * m[3] - m[1] * m[2])) : r), closed: true });
  }
  fill() {
    if (this.shadowBlur) return this.shaded(this.loops.map((l) => l.pts), 1, (c) => c.fill());
    this.pour(this.loops.map((l) => l.pts), this.fillStyle);
  }
  // A stroke covers every pixel that is close enough to the line. A line thinner than a pixel is drawn one
  // pixel wide and fainter.
  stroke() {
    if (this.shadowBlur) return this.shaded(this.loops.map((l) => l.pts), this.lineWidth / 2 + 1, (c) => c.stroke());
    const { width: w, height: h, cover: A } = this,
      W = w + 2,
      r = max(0.5, this.lineWidth / 2) + 0.5,
      flat = this.lineCap !== "round",
      // Where the pixels that a wide line covers completely begin and end in each row: +1 and -1
      inside = !flat && r > 4 ? (this.inside ??= new Int32Array(W * h)) : null;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    // before and after are the directions of the pieces beside this one. They are null where the line ends.
    const piece = ([ax, ay], [bx, by], before, after) => {
      const l = hypot(bx - ax, by - ay),
        dx = l > 1e-9 ? (bx - ax) / l : 1,
        dy = l > 1e-9 ? (by - ay) / l : 0;
      const top = max(0, floor(min(ay, by) - r)),
        end = min(h, ceil(max(ay, by) + r));
      for (let y = top; y < end; y++) {
        const v = y + 0.5 - ay;
        // The part of this row that is inside the box of the segment.
        let left = max(0, floor(min(ax, bx) - r)),
          right = min(w, ceil(max(ax, bx) + r));
        for (const [k, c, lo, hi] of [[-dy, dx * v, -r, r], [dx, dy * v, -r, l + r]]) {
          if (abs(k) < 1e-9) {
            if (c < lo || c > hi) right = left;
            continue;
          }
          const p = (lo - c) / k + ax - 0.5,
            q = (hi - c) / k + ax - 0.5;
          left = max(left, ceil(min(p, q)));
          right = min(right, floor(max(p, q)) + 1);
        }
        if (left >= right) continue;
        (x0 = min(x0, left)), (x1 = max(x1, right)), (y0 = min(y0, y)), (y1 = max(y1, y + 1));
        let [from, to] = [right, right];
        if (inside) {
          // What is closer than r - 1 is one stretch of the row. It ends at the circle around one end of the piece or at one of
          // its long sides.
          const d = r - 1,
            g = v - (by - ay);
          let [a, b] = abs(v) < d ? [-sqrt(d * d - v * v), sqrt(d * d - v * v)] : [Infinity, -Infinity];
          if (abs(g) < d) (a = min(a, bx - ax - sqrt(d * d - g * g))), (b = max(b, bx - ax + sqrt(d * d - g * g)));
          for (const side of [d, -d]) {
            const s = (v - side * dx) / dy;
            if (s > 0 && s < l) (a = min(a, s * dx - side * dy)), (b = max(b, s * dx - side * dy));
          }
          const [p, q] = [max(left, ceil(ax + a)), min(right, floor(ax + b))];
          if (p < q) (from = p), (to = q), inside[y * W + p]++, inside[y * W + q]--;
        }
        for (let x = left; x < right; x++) {
          if (x === from) x = to;
          if (x === right) break;
          const u = x + 0.5 - ax,
            along = u * dx + v * dy,
            aside = v * dx - u * dy,
            past = along < 0 ? -along : along > l ? along - l : 0;
          let k = r - (past ? sqrt(past * past + aside * aside) : abs(aside));
          if (flat && past) {
            // A joint fills only the gap between two pieces. If it were a whole circle, it would reach over a flat end nearby.
            const next = along < 0 ? before : after,
              [p, q] = along < 0 ? [u, v] : [bx - x - 0.5, by - y - 0.5];
            if (!next) k = min(k, 0.5 - past);
            else if (p * next[0] + q * next[1] < 0) continue;
          }
          if (k > A[y * W + x]) A[y * W + x] = min(1, k);
        }
      }
    };
    for (const l of this.loops)
      for (let pts of this.dashes(l)) {
        if (flat) pts = pts.filter(([x, y], i) => !i || hypot(x - pts[i - 1][0], y - pts[i - 1][1]) > 1e-9);
        if (pts.length === 1) piece(pts[0], pts[0], null, null);
        const n = pts.length - 1,
          ring = l.closed && !this.dash.length,
          way = (i) => {
            if (!ring && (i < 1 || i > n)) return null;
            const [a, b] = [pts[(i + n - 1) % n], pts[((i + n - 1) % n) + 1]];
            return [b[0] - a[0], b[1] - a[1]];
          };
        for (let i = 1; i <= n; i++) piece(pts[i - 1], pts[i], way(i - 1), way(i + 1));
      }
    const paint = this.brush(this.strokeStyle, min(1, this.lineWidth)),
      open = this.pane();
    for (let y = y0; y < y1; y++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (inside) (n += inside[i]), (inside[i] = 0);
        const k = n ? 1 : A[i];
        if (k) paint(y * w + x, k * open(x, y)), (A[i] = 0);
      }
    }
  }
  dashes({ pts, closed }) {
    const line = closed ? [...pts, pts[0]] : pts;
    if (!this.dash.length) return [line];
    const [on, off] = this.dash,
      out = [];
    // The pattern starts this far into itself.
    const into = (((this.lineDashOffset || 0) % (on + off)) + on + off) % (on + off);
    let drawing = into < on,
      left = (drawing ? on : on + off) - into,
      now = [line[0]];
    if (!on && !into) out.push(now);
    for (let i = 1; i < line.length; i++) {
      let [x, y] = line[i - 1];
      const [X, Y] = line[i];
      let d = hypot(X - x, Y - y);
      while (d > left) {
        (x += ((X - x) * left) / d), (y += ((Y - y) * left) / d);
        d -= left;
        if (drawing) now.push([x, y]), out.push(now);
        else now = [[x, y]];
        drawing = !drawing;
        left = drawing ? on : off;
      }
      left -= d;
      if (drawing) now.push([X, Y]);
    }
    if (drawing && now.length > 1) out.push(now);
    return out;
  }
  // How much of a pixel is in the window
  pane() {
    const { stencil, width, left, top } = this;
    if (stencil) return (x, y) => stencil[y * width + x];
    if (!this.window) return () => 1;
    const [x0, y0, a, b] = this.window.map((v, i) => v - ([left, top][i] ?? 0)),
      part = (i, from, to) => max(0, min(i + 1, to) - max(i, from));
    return (x, y) => part(x, x0, x0 + a) * part(y, y0, y0 + b);
  }
  // Colors a pixel, or a part of it. Light is added to what is there.
  brush(style, faint = 1) {
    if (style?.image) return this.tile(style, faint);
    const { px, solid, width } = this,
      light = this.globalCompositeOperation === "lighter",
      [side, drop] = [this.left + 0.5, this.top + 0.5],
      tone = style.stops && toned(style, this.turn ?? undefined);
    let [r, g, b, a] = tone ? [0, 0, 0, 1] : color(style);
    a *= this.globalAlpha * faint;
    return (p, part) => {
      if (tone) [r, g, b, a] = tone((p % width) + side, floor(p / width) + drop);
      const k = part * a,
        o = p * 3,
        keep = light ? 1 : 1 - k;
      if (k < 0.002) return;
      px[o] = min(1, px[o] * keep + r * k);
      px[o + 1] = min(1, px[o + 1] * keep + g * k);
      px[o + 2] = min(1, px[o + 2] * keep + b * k);
      solid[p] = min(1, solid[p] * keep + k);
    };
  }
  // A pattern: the pixels of an image, at the places that its transformation gives them
  tile({ image, sharp, map: [a, b, c, d, e, f] }, faint) {
    const { px, solid, width } = this,
      { w, h, data } = image,
      light = this.globalCompositeOperation === "lighter",
      [side, drop] = [this.left + 0.5, this.top + 0.5],
      all = this.globalAlpha * faint,
      det = a * d - b * c || 1e-30;
    return (p, part) => {
      const x = (p % width) + side - e,
        y = floor(p / width) + drop - f,
        u = max(0, min(w - 1.001, (d * x - c * y) / det - 0.5)),
        v = max(0, min(h - 1.001, (a * y - b * x) / det - 0.5)),
        i = floor(u),
        j = floor(v),
        s = sharp ? +(u - i >= 0.5) : u - i,
        t = sharp ? +(v - j >= 0.5) : v - j,
        o = (j * w + i) * 4,
        at = (n) => (data[o + n] * (1 - s) + data[o + 4 + n] * s) * (1 - t) + (data[o + 4 * w + n] * (1 - s) + data[o + 4 * w + 4 + n] * s) * t,
        k = part * all,
        q = 3 * p,
        cover = at(3) * k,
        keep = light ? 1 : 1 - cover;
      if (k < 0.002) return;
      for (let n = 0; n < 3; n++) px[q + n] = min(1, px[q + n] * keep + at(n) * k);
      solid[p] = min(1, solid[p] * keep + cover);
    };
  }
  fillText(s, x, y) {
    const [face, size] = fontFrom(this.font),
      loops = [];
    for (const [g, at] of lettersAt(s, face, size, this.textAlign)) for (const l of g.loops) loops.push(l.map(([a, b]) => this.to(x + at + a * size, y - b * size)));
    if (this.shadowBlur) this.shaded(loops, 1, (c) => c.fillText(s, x, y));
    else this.pour(loops, this.fillStyle);
  }
  // ---------------------------------------------------------------- filling
  // Each edge adds the area to its right to a running sum. The sum along a row says how much of each pixel is
  // inside the shape.
  pour(loops, style, paint) {
    const { width: w, height: h, cover: A } = this;
    const W = w + 2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of loops) for (const [x, y] of l) (x0 = min(x0, x)), (x1 = max(x1, x)), (y0 = min(y0, y)), (y1 = max(y1, y));
    (x0 = max(0, floor(x0))), (y0 = max(0, floor(y0))), (x1 = min(w - 1, ceil(x1))), (y1 = min(h - 1, ceil(y1)));
    if (!(x0 <= x1 && y0 <= y1)) return;
    for (const l of loops) for (let i = 0; i < l.length; i++) edge(A, W, w, h, l[i], l[(i + 1) % l.length]);
    const open = paint ? () => 1 : this.pane();
    paint ??= this.brush(style);
    for (let y = y0; y <= y1; y++) {
      let sum = 0;
      for (let x = 0, i = y * W; x < W; x++, i++) {
        if (A[i]) (sum += A[i]), (A[i] = 0);
        if (x >= x0 && x <= x1 && x < w) paint(y * w + x, min(1, abs(sum)) * open(x, y));
      }
    }
  }
  // The result of a painter has four numbers per pixel and starts at the bottom row. This copies it to the
  // canvas, and averages k by k of its pixels for each pixel of the canvas.
  lay(light, k, alpha) {
    const { width: w, height: h, px, solid } = this,
      W = w * k,
      whole = alpha,
      open = this.pane();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        alpha = whole * open(x, y);
        if (!alpha) continue;
        const p = y * w + x,
          o = p * 3,
          part = alpha / (k * k),
          mean = (c) => {
            let sum = 0;
            for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += min(1, max(0, light[(((h - y) * k - 1 - j) * W + x * k + i) * 4 + c]));
            return sum * part;
          },
          left = 1 - mean(3);
        for (let c = 0; c < 3; c++) px[o + c] = mean(c) + px[o + c] * left;
        solid[p] = solid[p] * left + 1 - left;
      }
  }
  // The average color along the bottom edge.
  edge() {
    const { px, width: w, height: h } = this,
      n = Math.max(1, Math.round(h / 60)) * w;
    const sum = [0, 0, 0];
    for (let i = w * h - n; i < w * h; i++) for (let c = 0; c < 3; c++) sum[c] += px[i * 3 + c] / n;
    return sum;
  }
  copy(from, x, y) {
    for (let j = 0; j < from.height; j++) this.px.set(from.px.subarray(j * from.width * 3, (j + 1) * from.width * 3), ((y + j) * this.width + x) * 3);
  }
  // Light is added to what is there. Only strong light hides a transparent background.
  shine(light) {
    const { width: w, height: h, px, solid, paper } = this,
      open = this.pane();
    for (let y = 0, p = 0; y < h; y++)
      for (let x = 0; x < w; x++, p++) {
        const from = ((h - 1 - y) * w + x) * 4;
        if (!light[from + 3] || open(x, y) < 0.5) continue;
        const all = min(1, solid[p] + light[from + 3]);
        for (let c = 0; c < 3; c++) px[p * 3 + c] = min(1, px[p * 3 + c] + light[from + c] - paper[c] * (all - solid[p]));
        solid[p] = all;
      }
  }
  bytes() {
    const out = new Uint8Array(this.px.length);
    for (let i = 0; i < out.length; i++) out[i] = min(255, max(0, Math.round(this.px[i] * 255)));
    return out;
  }
}
// A Gaussian blur, as three averages one after the other
function spread(from, w, h, r) {
  if (r < 0.1) return from;
  // Three averages of three pixels each are already a blur of 1.4, so a weaker one is computed directly.
  if (r < 1.7) return weak(from, w, h, r);
  const n = max(1, Math.round((sqrt(4 * r * r + 1) - 1) / 2)),
    k = 1 / (2 * n + 1);
  let a = from,
    b = new Float32Array(w * h);
  const line = (a, b, start, step, size) => {
    let sum = 0;
    for (let i = 0; i <= min(n, size - 1); i++) sum += a[start + i * step];
    for (let i = 0; i < size; i++) {
      b[start + i * step] = sum * k;
      if (i + n + 1 < size) sum += a[start + (i + n + 1) * step];
      if (i - n >= 0) sum -= a[start + (i - n) * step];
    }
  };
  for (let i = 0; i < 3; i++) {
    const c = new Float32Array(w * h);
    for (let y = 0; y < h; y++) line(a, b, y * w, 1, w);
    for (let x = 0; x < w; x++) line(b, c, x, w, h);
    a = c;
  }
  return a;
}
function weak(from, w, h, r) {
  const n = ceil(3 * r),
    bell = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * r * r))),
    all = bell.reduce((a, b) => a + b);
  const pass = (a, step, size, starts) => {
    const b = new Float32Array(w * h);
    for (const start of starts)
      for (let i = 0; i < size; i++) {
        let sum = 0;
        for (let j = max(-n, -i); j <= min(n, size - 1 - i); j++) sum += a[start + (i + j) * step] * bell[j + n];
        b[start + i * step] = sum / all;
      }
    return b;
  };
  return pass(pass(from, 1, w, Array.from({ length: h }, (_, y) => y * w)), w, h, Array.from({ length: w }, (_, x) => x));
}
function dim({ solid, px }, by) {
  for (let p = 0; p < solid.length; p++) {
    const k = by[p];
    if (k < 1) (solid[p] *= k), (px[3 * p] *= k), (px[3 * p + 1] *= k), (px[3 * p + 2] *= k);
  }
}
// The canvases for groups. Unlike in stage/sheets.js, each one is made when its turn has come.
export const sheets = {
  // box is what will be drawn. Of what is outside of the canvas, only a strip as wide as beyond can matter for what is inside,
  // for example by its blur.
  open({ width, height, left, top }, box, beyond = 0) {
    const [x0, y0] = [max(left - beyond, box[0]), max(top - beyond, box[1])].map(floor),
      [x1, y1] = [min(left + width + beyond, box[2]), min(top + height + beyond, box[3])].map(ceil);
    return new Canvas(max(1, x1 - x0), max(1, y1 - y0), null, x0, y0);
  },
  // Keeps only what is inside of a shape, or what a pattern lets through.
  keep(c, style, draw) {
    const by = new Canvas(c.width, c.height, null, c.left, c.top);
    by.fillStyle = style;
    by.beginPath();
    draw(by);
    by.fill();
    dim(c, by.solid);
  },
  // Keeps only what is under what draw draws.
  cut(c, draw) {
    const by = new Canvas(c.width, c.height, null, c.left, c.top);
    draw(by);
    dim(c, by.solid);
  },
  // Blurs a group along the way that it has come since the last frame (see stage/sheets.js).
  smear(c, { back, far, box: [x0, y0, x1, y1] }) {
    const { width: w, height: h, left, top } = c,
      cut = [x0 < left, y0 < top, x1 > left + w, y1 > top + h];
    let step = mul([1, 0, 0, 1, -left, -top], mul(back, [1, 0, 0, 1, left, top]));
    for (; far > 2; far /= 2) {
      step = half(step);
      const [a, b, d, e, f, g] = undo(step),
        { px, solid } = c,
        next = { px: new Float32Array(px.length), solid: new Float32Array(solid.length) };
      for (let y = 0, p = 0; y < h; y++)
        for (let x = 0; x < w; x++, p++) {
          const X = a * (x + 0.5) + d * (y + 0.5) + f - 0.5,
            Y = b * (x + 0.5) + e * (y + 0.5) + g - 0.5,
            i = floor(X),
            j = floor(Y);
          if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) {
            // Where the picture was cut off at an edge, it goes on in the same way.
            const k = (i < 0 && cut[0]) || (j < 0 && cut[1]) || (i + 1 >= w && cut[2]) || (j + 1 >= h && cut[3]) ? 1 : 0.5;
            next.solid[p] = k * solid[p];
            for (let n = 0; n < 3; n++) next.px[3 * p + n] = k * px[3 * p + n];
            continue;
          }
          const q = j * w + i,
            [u, v] = [X - i, Y - j],
            [k0, k1, k2, k3] = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v],
            mean = (list, q, m) => k0 * list[q] + k1 * list[q + m] + k2 * list[q + w * m] + k3 * list[q + (w + 1) * m];
          next.solid[p] = (solid[p] + mean(solid, q, 1)) / 2;
          for (let n = 0; n < 3; n++) next.px[3 * p + n] = (px[3 * p + n] + mean(px, 3 * q + n, 3)) / 2;
        }
      Object.assign(c, next);
    }
  },
  // Adds a group to its film (see stage/shutter.js). k is how much of the film it takes over.
  expose(c, film, k) {
    const was = film.on;
    if (was?.solid.length === c.solid.length) for (const x of ["px", "solid"]) for (let i = 0, a = was[x], b = c[x]; i < b.length; i++) b[i] = a[i] + (b[i] - a[i]) * k;
    film.on = c;
  },
  close(ctx, c, { alpha, blur, shadow }) {
    const { width: w, height: h } = c;
    if (blur > 0.2) {
      const one = (n) => spread(Float32Array.from({ length: w * h }, (_, p) => c.px[3 * p + n]), w, h, blur),
        [r, g, b] = [one(0), one(1), one(2)];
      c.solid = spread(c.solid, w, h, blur);
      for (let p = 0; p < w * h; p++) (c.px[3 * p] = r[p]), (c.px[3 * p + 1] = g[p]), (c.px[3 * p + 2] = b[p]);
    }
    if (shadow) ctx.under(c, { ...shadow, alpha });
    ctx.stamp(c, alpha);
  },
};
// A circle as a polygon with the same area.
function round(x, y, r) {
  const n = max(12, min(200, ceil(9 * Math.sqrt(max(0.1, r))))),
    a = (2 * PI) / n;
  r *= Math.sqrt(a / sin(a));
  return Array.from({ length: n }, (_, i) => [x + r * cos(a * i), y + r * sin(a * i)]);
}
function edge(A, W, w, h, [ax, ay], [bx, by]) {
  if (ay === by) return;
  const dir = ay < by ? 1 : -1;
  if (dir < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
  if (by <= 0 || ay >= h) return;
  const slope = (bx - ax) / (by - ay);
  if (ay < 0) (ax -= ay * slope), (ay = 0);
  if (by > h) by = h;
  const fit = (x) => (x < 0 ? 0 : x > w ? w : x);
  let x = ax;
  for (let y = floor(ay); y < by; y++) {
    const dy = min(y + 1, by) - max(y, ay);
    const next = x + slope * dy;
    const d = dy * dir;
    let p = fit(x),
      q = fit(next);
    if (p > q) [p, q] = [q, p];
    const row = y * W,
      i = floor(p),
      j = ceil(q);
    if (j <= i + 1) {
      const m = (p + q) / 2 - i;
      A[row + i] += d * (1 - m);
      A[row + i + 1] += d * m;
    } else {
      const s = 1 / (q - p),
        f = 1 - (p - i),
        a0 = 0.5 * s * f * f,
        e = q - j + 1,
        am = 0.5 * s * e * e;
      A[row + i] += d * a0;
      if (j === i + 2) A[row + i + 1] += d * (1 - a0 - am);
      else {
        const a1 = s * (1.5 - (p - i));
        A[row + i + 1] += d * (a1 - a0);
        for (let k = i + 2; k < j - 1; k++) A[row + k] += d * s;
        A[row + j - 1] += d * (1 - (a1 + (j - i - 3) * s) - am);
      }
      A[row + j] += d * am;
    }
    x = next;
  }
}
