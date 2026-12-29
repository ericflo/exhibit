// A small canvas for places without a browser. It has only the methods that draw.js uses, so the command
// line tool and the web page draw with the same code. Shapes are filled by exact area.
import glyphs from "./glyphs.json" with { type: "json" };

const { min, max, floor, ceil, abs, hypot, PI, cos, sin } = Math;
const color = (s) => {
  if (Array.isArray(s)) return s;
  const m = s.match(/[\d.]+/g).map(Number);
  return [m[0] / 255, m[1] / 255, m[2] / 255, m[3] ?? 1];
};
const curves = new Map();
export const missing = new Set(); // characters that the font doesn't have
// The outline of a letter as lists of points, with a height of 1 em.
function outline(c, weight) {
  const key = weight + c;
  if (curves.has(key)) return curves.get(key);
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
  const out = { wide: wide / 1000, loops };
  curves.set(key, out);
  return out;
}
// The kerning between two letters, such as the o in To.
const { pairs, kern } = glyphs;
const nudge = (a, b, weight) => {
  const i = a ? pairs.indexOf(a) : -1,
    j = pairs.indexOf(b);
  return i < 0 || j < 0 ? 0 : (kern[weight].charCodeAt(i * pairs.length + j) - 85) * 0.003;
};
// The letters of a line, with the position of each in ems.
function* set(s, weight) {
  let at = 0,
    last = "";
  for (const c of s) {
    const g = outline(c, weight);
    at += nudge(last, c, weight);
    yield [g, at];
    at += g.wide;
    last = c;
  }
  return at;
}
const width = (s, weight) => {
  const letters = set(s, weight);
  for (;;) {
    const { done, value } = letters.next();
    if (done) return value;
  }
};
export const measure = (s, bold) => width(s, bold ? 700 : 500);

export class Canvas {
  constructor(w, h, paper = [1, 1, 1]) {
    this.width = w;
    this.height = h;
    this.paper = paper;
    this.px = new Float32Array(w * h * 3);
    for (let i = 0; i < this.px.length; i++) this.px[i] = paper[i % 3];
    this.solid = new Float32Array(w * h); // how much of the background is covered
    this.cover = new Float32Array((w + 2) * (h + 1));
    Object.assign(this, { fillStyle: [0, 0, 0, 1], strokeStyle: [0, 0, 0, 1], lineWidth: 1, lineCap: "round", globalAlpha: 1, font: "500 10px x", textAlign: "center" });
    this.dash = [];
    this.loops = [];
  }
  setLineDash(d) {
    this.dash = d;
  }
  beginPath() {
    this.loops = [];
  }
  moveTo(x, y) {
    this.loops.push({ pts: [[x, y]], closed: false });
  }
  lineTo(x, y) {
    this.loops.length ? this.loops.at(-1).pts.push([x, y]) : this.moveTo(x, y);
  }
  closePath() {
    if (this.loops.length) this.loops.at(-1).closed = true;
  }
  arc(x, y, r) {
    this.loops.push({ pts: round(x, y, r), closed: true });
  }
  fill() {
    this.pour(this.loops.map((l) => l.pts), this.fillStyle);
  }
  // A stroke covers every pixel that is close enough to the line. A line thinner than a pixel is drawn one
  // pixel wide and fainter.
  stroke() {
    const { width: w, height: h, cover: A } = this,
      W = w + 2,
      r = max(0.5, this.lineWidth / 2) + 0.5,
      flat = this.lineCap !== "round";
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    const piece = ([ax, ay], [bx, by], first, last) => {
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
        for (let x = left; x < right; x++) {
          const u = x + 0.5 - ax,
            along = u * dx + v * dy,
            past = along < 0 ? -along : along > l ? along - l : 0;
          let k = r - (past ? hypot(past, v * dx - u * dy) : abs(v * dx - u * dy));
          if (flat && past && (along < 0 ? first : last)) k = min(k, 0.5 - past);
          if (k > A[y * W + x]) A[y * W + x] = min(1, k);
        }
      }
    };
    for (const l of this.loops)
      for (const pts of this.dashes(l)) {
        if (pts.length === 1) piece(pts[0], pts[0], false, false);
        for (let i = 1; i < pts.length; i++) piece(pts[i - 1], pts[i], !l.closed && i === 1, !l.closed && i === pts.length - 1);
      }
    const paint = this.brush(this.strokeStyle, min(1, this.lineWidth));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * W + x;
        if (A[i]) paint(y * w + x, A[i]), (A[i] = 0);
      }
  }
  dashes({ pts, closed }) {
    const line = closed ? [...pts, pts[0]] : pts;
    if (!this.dash.length) return [line];
    const [on, off] = this.dash,
      out = [];
    let left = on,
      drawing = true,
      now = [line[0]];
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
  // Colors a pixel, or a part of it.
  brush(style, faint = 1) {
    const { px, solid } = this,
      [r, g, b, a0] = color(style),
      a = a0 * this.globalAlpha * faint;
    return (p, part) => {
      const k = part * a,
        o = p * 3,
        keep = 1 - k;
      if (k < 0.002) return;
      px[o] = px[o] * keep + r * k;
      px[o + 1] = px[o + 1] * keep + g * k;
      px[o + 2] = px[o + 2] * keep + b * k;
      solid[p] = solid[p] * keep + k;
    };
  }
  fillText(s, x, y) {
    const [, weight, size] = /^(\d+) ([\d.e-]+)px/.exec(this.font).map(Number);
    const w = weight >= 600 ? 700 : 500;
    const from = x - (this.textAlign === "center" ? 0.5 : this.textAlign === "right" ? 1 : 0) * width(s, w) * size;
    const loops = [];
    for (const [g, at] of set(s, w)) for (const l of g.loops) loops.push(l.map(([a, b]) => [from + (at + a) * size, y - b * size]));
    this.pour(loops, this.fillStyle);
  }
  // ---------------------------------------------------------------- filling
  // Each edge adds the area to its right to a running sum. The sum along a row says how much of each pixel is
  // inside the shape.
  pour(loops, style) {
    const { width: w, height: h, cover: A } = this;
    const W = w + 2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of loops) for (const [x, y] of l) (x0 = min(x0, x)), (x1 = max(x1, x)), (y0 = min(y0, y)), (y1 = max(y1, y));
    (x0 = max(0, floor(x0))), (y0 = max(0, floor(y0))), (x1 = min(w - 1, ceil(x1))), (y1 = min(h - 1, ceil(y1)));
    if (!(x0 <= x1 && y0 <= y1)) return;
    for (const l of loops) for (let i = 0; i < l.length; i++) edge(A, W, w, h, l[i], l[(i + 1) % l.length]);
    const paint = this.brush(style);
    for (let y = y0; y <= y1; y++) {
      let sum = 0;
      for (let x = 0, i = y * W; x < W; x++, i++) {
        if (A[i]) (sum += A[i]), (A[i] = 0);
        if (x >= x0 && x <= x1 && x < w) paint(y * w + x, min(1, abs(sum)));
      }
    }
  }
  // The result of a painter has four numbers per pixel and starts at the bottom row. This copies it to the
  // canvas, and averages k by k of its pixels for each pixel of the canvas.
  lay(light, k, alpha) {
    const { width: w, height: h, px, solid } = this,
      W = w * k,
      part = alpha / (k * k);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x,
          o = p * 3;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += min(1, max(0, light[(((h - y) * k - 1 - j) * W + x * k + i) * 4 + c]));
          px[o + c] = sum * part + px[o + c] * (1 - alpha);
        }
        solid[p] = solid[p] * (1 - alpha) + alpha;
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
    const { width: w, height: h, px, solid, paper } = this;
    for (let y = 0, p = 0; y < h; y++)
      for (let x = 0; x < w; x++, p++) {
        const from = ((h - 1 - y) * w + x) * 4;
        if (!light[from + 3]) continue;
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
