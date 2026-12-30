// Draws marks on a canvas. Lines, dots and labels have a fixed size on screen, whatever the scale of the
// picture.
import { bounds, flatten } from "../lang/run.js";
import { css, mixc } from "../lang/color.js";
import { wide } from "../lang/type.js";

export class Camera {
  constructor() {
    this.box = null;
    this.yaw = -0.45;
    this.pitch = 0.22;
    this.s = 1;
    this.x = this.y = 0;
  }
  // Fits a box into w by h, with a margin.
  fit(box, w, h, pad) {
    let [x0, y0, x1, y1] = box;
    const e = Math.max(x1 - x0, y1 - y0, 1e-300);
    if (x1 - x0 < e * 1e-6) (x0 -= e / 2), (x1 += e / 2);
    if (y1 - y0 < e * 1e-6) (y0 -= e / 2), (y1 += e / 2);
    if (e <= 1e-300) [x0, y0, x1, y1] = [box[0] - 1, box[1] - 1, box[0] + 1, box[1] + 1];
    const s = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    this.set((x0 + x1) / 2, (y0 + y1) / 2, s, w, h);
  }
  set(cx, cy, s, w, h) {
    this.s = s;
    this.x = w / 2 - cx * s;
    this.y = h / 2 + cy * s;
  }
  to(p) {
    return [this.x + p[0] * this.s, this.y - p[1] * this.s];
  }
  from(x, y) {
    return [(x - this.x) / this.s, (this.y - y) / this.s];
  }
}

// Projects a picture in space. The z axis points up, as in most equations.
export function project(marks, yaw, pitch) {
  let any = false;
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  const f = (p) => {
    if (p.length < 3) return p;
    any = true;
    const x = p[0] * c - p[1] * s,
      d = p[0] * s + p[1] * c;
    return [x, p[2] * a + d * b];
  };
  const all = (pts) => {
    const out = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) out[i] = f(pts[i]);
    return out;
  };
  const out = marks.map((m) => (m.pts ? (m.pts[0]?.length === 3 ? { ...m, pts: all(m.pts) } : m) : m.p?.length === 3 ? { ...m, p: f(m.p) } : m));
  return { marks: out, space: any };
}

// A frame that contains the picture from all sides.
export function hull(marks, yaw, pitch) {
  let r = 0, lo = Infinity, hi = -Infinity, any = false;
  const see = (p) => {
    if (p.length < 3) return;
    any = true;
    r = Math.max(r, Math.hypot(p[0], p[1]));
    lo = Math.min(lo, p[2]);
    hi = Math.max(hi, p[2]);
  };
  for (const m of marks) m.pts ? m.pts.forEach(see) : m.p && see(m.p);
  if (!any) return bounds(marks);
  const a = Math.cos(pitch), b = Math.sin(pitch) * r;
  return [-r, lo * a - b, r, hi * a + b];
}

const FONT = '"Exhibit Sans", "Helvetica Neue", Arial, sans-serif';
export function inkOf(ink, theme) {
  if (!ink) return theme.ink;
  if (ink.mix) return mixc(inkOf(ink.mix[0], theme), inkOf(ink.mix[1], theme), ink.mix[2]);
  return ink;
}
// Up to 200 dots have full size. If there are more, they get smaller.
export const crowd = (marks) => Math.min(1, (200 / marks.reduce((n, m) => n + (m.m === "dot"), 0)) ** 0.267);
// Splits the marks into layers of ink and light, from back to front. A recursive function could produce
// thousands of layers, so everything after the fourth layer of light is drawn together with it.
export function layers(marks) {
  if (!marks.some((m) => m.level)) return [{ ink: marks }];
  const all = Array.from({ length: 9 }, () => []);
  for (const m of marks) all[m.level > 8 ? 8 - (m.level & 1) : m.level ?? 0].push(m);
  return all.map((l, i) => (i & 1 ? { light: l } : { ink: l })).filter((l) => (l.ink || l.light).length);
}
// A label that would be cut off by the edge of the picture is moved inward. at is its anchor, and it reaches
// from a to b. If the anchor itself is out of view, the label moves with it.
export function tuck(at, a, b, end, gap) {
  const by = Math.min(Math.max(at, 0), end) - at;
  a += by;
  b += by;
  if (b - a > end - 2 * gap) return end / 2 - (a + b) / 2;
  return a < gap ? gap - a : b > end - gap ? end - gap - b : 0;
}
// frame is the size of the picture, if labels should stay inside it. If boxes is given, the position of each
// label is recorded in it.
export function drawMarks(ctx, marks, cam, { theme, unit, hot, snug, frame, boxes, small = crowd(marks), font = FONT }) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const { s, x: X, y: Y } = cam;
  const px = (v) => X + v * s,
    py = (v) => Y - v * s;
  for (const m of marks) {
    if (m.alpha <= 0.002) continue;
    if (m.m === "gpu") continue;
    const ink = inkOf(m.ink, theme);
    const on = hot && hot(m);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = m.glow ? "lighter" : "source-over";
    const w = unit * 0.0062 * (on ? 1.6 : 1);
    if (m.m === "dot") {
      ctx.fillStyle = css(ink, m.alpha);
      const r = Math.max(0.6, unit * 0.0125 * Math.max(0.12, m.thick)) * small * (on ? 1.5 : 1);
      ctx.beginPath();
      ctx.arc(px(m.p[0]), py(m.p[1]), r, 0, 7);
      ctx.fill();
    } else if (m.m === "circle") {
      ctx.beginPath();
      ctx.arc(px(m.p[0]), py(m.p[1]), Math.max(0, m.r * s), 0, 7);
      if (m.fill) {
        ctx.fillStyle = css(ink, m.alpha);
        ctx.fill();
      } else {
        ctx.strokeStyle = css(ink, m.alpha);
        ctx.lineWidth = Math.max(0.5, w * Math.max(0.12, m.thick));
        ctx.setLineDash(m.dash ? [w * 0.1, w * 3] : []);
        ctx.stroke();
      }
    } else if (m.m === "path") path(ctx, m, ink, px, py, w, unit);
    else if (m.m === "text") {
      // Typeset text scales with the picture. Labels have a fixed size on screen.
      const fits = m.set || !snug ? 1 : snug(m);
      const size = m.set ? m.size * s : unit * 0.05 * m.size * fits;
      ctx.fillStyle = css(ink, m.alpha);
      ctx.font = `${m.bold ? 700 : 500} ${size}px ${font}`;
      ctx.textAlign = m.ox < 0 ? "right" : m.ox > 0 ? "left" : "center";
      ctx.textBaseline = "alphabetic";
      let x = px(m.p[0]) + (m.ox || 0) * size * 0.5 + (m.sx || 0) * unit * 0.05 * fits;
      // Capitals are 0.7 em high, so this centers them. The browsers' own "middle" baselines differ.
      let y = py(m.p[1]) - (m.oy || 0) * size * 0.85 + size * 0.33;
      if (frame && !m.set) {
        const w = wide(m.s, m.bold) * size,
          left = x - (m.ox < 0 ? w : m.ox > 0 ? 0 : w / 2),
          gap = size * 0.4;
        const across = tuck(px(m.p[0]), left, left + w, frame[0], gap);
        x += across;
        y += tuck(py(m.p[1]), y - size * 0.72, y + size * 0.2, frame[1], gap);
        boxes?.push({ s: m.s, size, alpha: m.alpha, at: [left + across, y - size * 0.72, left + across + w, y + size * 0.2] });
      }
      if (!m.runs) ctx.fillText(m.s, x, y);
      else {
        // Numbers are drawn in the color they were given, and the words between them in the label's color.
        const w = m.runs.map(([s]) => wide(s, m.bold) * size);
        x -= m.ox > 0 ? 0 : w.reduce((a, b) => a + b, 0) / (m.ox < 0 ? 1 : 2);
        ctx.textAlign = "left";
        m.runs.forEach(([s, c], i) => {
          ctx.fillStyle = css(c || ink, m.alpha);
          ctx.fillText(s, x, y);
          x += w[i];
        });
      }
    }
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
function path(ctx, m, ink, px, py, w, unit) {
  const { pts } = m;
  if (!pts.length) return;
  const width = Math.max(0.35, w * Math.max(0.08, m.thick));
  if (m.trail && (pts.length > 8 || m.trail !== true)) {
    // A trail fades from its newest part to its oldest.
    const parts = Math.max(1, Math.min(16, pts.length >> 2)),
      [old, young] = m.trail === true ? [0, 1] : m.trail;
    ctx.lineWidth = width;
    ctx.lineCap = "butt";
    for (let i = 0; i < parts; i++) {
      const a = Math.floor((i * (pts.length - 1)) / parts),
        b = Math.floor(((i + 1) * (pts.length - 1)) / parts);
      ctx.strokeStyle = css(ink, m.alpha * (old + ((young - old) * (i + 1)) / parts) ** 1.6);
      ctx.beginPath();
      ctx.moveTo(px(pts[a][0]), py(pts[a][1]));
      for (let j = a + 1; j <= b; j++) ctx.lineTo(px(pts[j][0]), py(pts[j][1]));
      ctx.stroke();
    }
    ctx.lineCap = "round";
    return;
  }
  ctx.beginPath();
  ctx.moveTo(px(pts[0][0]), py(pts[0][1]));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(px(pts[i][0]), py(pts[i][1]));
  if (m.closed) ctx.closePath();
  if (m.fill) {
    ctx.fillStyle = css(ink, m.alpha);
    ctx.fill();
    return;
  }
  ctx.strokeStyle = css(ink, m.alpha);
  ctx.lineWidth = width;
  ctx.setLineDash(m.dash ? [width * 0.1, width * 3.2] : []);
  if (m.head && pts.length > 1) {
    const [a, b] = [pts.at(-2), pts.at(-1)];
    const t = Math.atan2(py(b[1]) - py(a[1]), px(b[0]) - px(a[0]));
    const r = unit * 0.03;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const q of [2.6, 0, -2.6]) {
      const x = px(b[0]) + (q ? r * Math.cos(t + q) : 0),
        y = py(b[1]) + (q ? r * Math.sin(t + q) : 0);
      q === 2.6 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

// The same marks as light, for the GPU: segments of lines that are cut at their joints.
let store = new Float32Array(14 * 4096);
export function lightOf(marks, cam, { theme, unit, dpr, small = crowd(marks) }) {
  let n = 0;
  const s = cam.s * dpr, X = cam.x * dpr, Y = cam.y * dpr, w = unit * 0.0062 * dpr * 0.5;
  const room = (k) => {
    if ((n + k) * 14 <= store.length) return;
    const more = new Float32Array(Math.max(store.length * 2, (n + k) * 14));
    more.set(store);
    store = more;
  };
  // With many lights at once, each is a little dimmer.
  let lines = 0;
  for (const m of marks) if (m.m !== "dot") lines++;
  const exposure = Math.min(1, (90 / Math.max(1, lines)) ** 0.55);
  for (const m of marks) {
    if (m.alpha <= 0.002) continue;
    const c = inkOf(m.ink, theme);
    if (m.m === "dot") {
      room(1);
      const x = X + m.p[0] * s, y = Y - m.p[1] * s, r = unit * 0.0125 * m.thick * dpr * small;
      const thin = m.alpha * Math.min(1, r / 0.5);
      store.set([x, y, x, y, 0, 0, 0, 0, c[0], c[1], c[2], thin, thin, Math.max(0.5, r)], 14 * n++);
      continue;
    }
    if (m.m === "circle" && m.fill) {
      // A filled circle is a single round light of the same size.
      room(1);
      const x = X + m.p[0] * s, y = Y - m.p[1] * s;
      store.set([x, y, x, y, 0, 0, 0, 0, c[0], c[1], c[2], m.alpha, m.alpha, Math.max(0.5, m.r * s)], 14 * n++);
      continue;
    }
    const pts = m.pts || Array.from({ length: 96 }, (_, i) => [m.p[0] + m.r * Math.cos((i * Math.PI) / 48), m.p[1] + m.r * Math.sin((i * Math.PI) / 48)]);
    const closed = m.closed || !m.pts;
    const k = pts.length - (closed ? 0 : 1);
    if (k < 1) continue;
    room(k);
    // Lines thinner than a pixel get dimmer instead of narrower.
    const r = w * m.thick,
      a = m.alpha * exposure * Math.min(1, r / 0.5),
      width = Math.max(0.5, r);
    const L = pts.length,
      [old, young] = m.trail === true ? [0, 1] : m.trail || [1, 1];
    let px = closed ? pts[L - 1] : null,
      p = pts[0],
      tx = 0, ty = 0;
    if (px) (tx = pts[1 % L][0] - px[0]), (ty = px[1] - pts[1 % L][1]);
    for (let i = 0; i < k; i++) {
      const q = pts[(i + 1) % L],
        z = closed ? pts[(i + 2) % L] : pts[i + 2];
      const ux = z ? z[0] - p[0] : 0,
        uy = z ? p[1] - z[1] : 0;
      const o = 14 * n++;
      store[o] = X + p[0] * s;
      store[o + 1] = Y - p[1] * s;
      store[o + 2] = X + q[0] * s;
      store[o + 3] = Y - q[1] * s;
      store[o + 4] = tx * s;
      store[o + 5] = ty * s;
      store[o + 6] = ux * s;
      store[o + 7] = uy * s;
      store[o + 8] = c[0];
      store[o + 9] = c[1];
      store[o + 10] = c[2];
      store[o + 11] = a * (old + ((young - old) * i) / k) ** 1.6;
      store[o + 12] = a * (old + ((young - old) * (i + 1)) / k) ** 1.6;
      store[o + 13] = width;
      p = q;
      tx = ux;
      ty = uy;
    }
  }
  return [store, n];
}

// The mark under a point on the screen, the nearest first.
export function pick(marks, cam, x, y, slack = 9) {
  let best = null,
    score = slack;
  const [wx, wy] = cam.from(x, y);
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i];
    if (m.alpha < 0.05) continue;
    let d = Infinity;
    if (m.m === "dot") d = Math.hypot(wx - m.p[0], wy - m.p[1]) * cam.s - 6;
    else if (m.m === "circle") {
      const r = Math.hypot(wx - m.p[0], wy - m.p[1]);
      d = m.fill && r < m.r ? 0.5 : Math.abs(r - m.r) * cam.s;
    } else if (m.m === "path") {
      if (m.pts.length > 3000) continue;
      if (m.fill && inside(m.pts, wx, wy)) d = 0.5;
      else d = near(m.pts, wx, wy, m.closed) * cam.s;
    }
    if (d < score) (score = Math.max(0, d)), (best = m);
    if (score === 0) break;
  }
  return best;
}
const inside = (p, x, y) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};
const near = (p, x, y, closed) => {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < p.length; i++) {
    const a = p[(i || p.length) - 1],
      b = p[i];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = dx * dx + dy * dy;
    const t = l ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return best;
};
export { bounds, flatten };
