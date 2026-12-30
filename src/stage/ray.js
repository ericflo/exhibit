// After a question about a pixel of a view where light is bent, this moves the camera to the side and draws the path of
// the light.
const { hypot, sin, cos, atan2, asin, min, max, PI } = Math;
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = hypot(...a) || 1;
  return a.map((x) => x / l);
};
const ease = (k) => ((k = min(1, max(0, k))), k * k * k * (k * (6 * k - 15) + 10));

// The same camera as in the shader.
export function lens(from, to, zoom, w, h, [cx, cy] = [w / 2, h / 2]) {
  const f = norm(sub(to, from)),
    r = norm(cross([0, 1, 0], f)),
    u = cross(f, r),
    k = 2.4 * zoom,
    half = min(w, h) / 2;
  return {
    from, f,
    look: (x, y) => norm([0, 1, 2].map((i) => f[i] * k + ((x - cx) / half) * r[i] + ((cy - y) / half) * u[i])),
    to: (p) => {
      const d = sub(p, from),
        z = dot(d, f);
      return z < 0.05 ? null : [cx + ((k * dot(d, r)) / z) * half, cy - ((k * dot(d, u)) / z) * half, z];
    },
  };
}
// Converts between a position and the angles from which it looks at a point.
export const place = ([yaw, pitch, r], to) => [to[0] + r * cos(pitch) * sin(yaw), to[1] + r * sin(pitch), to[2] + r * cos(pitch) * cos(yaw)];
export const polar = (from, to) => {
  const d = sub(from, to),
    r = hypot(...d);
  return [atan2(d[0], d[2]), asin(d[1] / r), r];
};

// Whether a path turns away from the straight line between its ends. Gravity bends light, but most light is straight.
export function bent(points) {
  const all = sub(points.at(-1), points[0]),
    way = norm(all);
  return points.some((p) => hypot(...cross(sub(p, points[0]), way)) > 1e-3 * hypot(...all));
}
export class Ray {
  // home is where the camera returns to, and from is where it is now, both as [yaw, pitch, distance]. They differ if it
  // is still on its way back from another question.
  constructor(journey, cam, home, from = home) {
    Object.assign(this, { home, from });
    const pts = journey.points;
    const start = pts[0];
    const { to } = cam;
    // The path lies in a plane. Place the camera to one side of it and slightly above.
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i += max(1, pts.length >> 5)) {
      const c = cross(sub(start, to), sub(pts[i], to));
      if (hypot(...c) > hypot(...n)) n = c;
    }
    if (hypot(...n) < 1e-6) n = cross(sub(start, to), [0, 1, 0]);
    n = norm(n);
    if (n[1] < 0) n = n.map((x) => -x);
    const side = norm([n[0] * 0.9 + start[0] * 0.012, max(0.3, n[1] * 0.9), n[2] * 0.9 + start[2] * 0.012]);
    const goal = polar(side, [0, 0, 0]);
    goal[1] = min(0.95, goal[1]);
    goal[2] = home[2] * 1.75;
    // Turn the shorter way.
    goal[0] = home[0] + ((((goal[0] - home[0] + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;
    this.goal = goal;
    this.trace(journey, to);
    this.t = 0;
  }
  // Resamples the path in steps of equal length, so that it is drawn at a constant speed.
  trace(journey, to) {
    this.journey = journey;
    const pts = journey.points;
    let long = 0;
    const far = this.goal[2] * 1.1;
    const line = [[...pts[0], 0, 0]];
    for (let i = 1; i < pts.length; i++) {
      long += hypot(...sub(pts[i], pts[i - 1]));
      if (long - line.at(-1)[4] > 0.08) line.push([...pts[i], i, long]);
      if (hypot(...sub(pts[i], to)) > far && dot(sub(pts[i], to), sub(pts[i], pts[i - 1])) > 0) break;
    }
    this.line = line;
    this.long = long;
  }
  // The camera position, t seconds after the question.
  step(dt) {
    this.t += dt;
    if (this.leaving != null) this.leaving += dt;
  }
  get camera() {
    const [to, k] = this.leaving == null ? [this.goal, ease(this.t / 1.7)] : [this.home, ease(this.leaving / 1.1)];
    return this.from.map((x, i) => x + (to[i] - x) * k);
  }
  leave() {
    if (this.leaving != null) return;
    this.from = this.camera;
    this.leaving = 0;
  }
  get over() {
    return this.leaving > 1.15;
  }
  get reach() {
    return ease((this.t - 0.5) / 3.2);
  }
  // The step of the flow that has been reached.
  get now() {
    const l = this.reach * this.long;
    const i = this.line.findIndex((p) => p[4] > l);
    return i < 0 ? this.journey.points.length : this.line[i][3];
  }
  draw(ctx, cam, { ink = "#ffd12e", color = null } = {}) {
    const alpha = this.leaving == null ? 1 : max(0, 1 - this.leaving * 2.5);
    if (!alpha) return;
    const l = this.reach * this.long;
    const pts = this.line.filter((p) => p[4] <= l).map((p) => cam.to(p.slice(0, 3)));
    ctx.save();
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.globalAlpha = alpha;
    const path = () => {
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (!p) pen = false;
        else pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]), (pen = true);
      }
    };
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.16 * alpha;
    ctx.lineWidth = 11;
    path();
    ctx.stroke();
    ctx.globalAlpha = 0.3 * alpha;
    ctx.lineWidth = 5.5;
    path();
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2;
    path();
    ctx.stroke();
    // The pixel that was clicked, and each event on the path.
    const dotAt = (p, r, fill, ring) => {
      if (!p) return;
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, 2 * PI);
      ctx.fillStyle = fill;
      ctx.fill();
      if (ring) (ctx.lineWidth = 2), (ctx.strokeStyle = ring), ctx.stroke();
    };
    dotAt(cam.to(this.line[0].slice(0, 3)), 5, ink);
    const now = this.now;
    this.spots = [];
    for (const m of this.journey.marks) {
      if (m.at > now || (m.stop && !m.color && hypot(...m.p) > this.goal[2])) continue;
      const p = cam.to(m.p);
      if (!p || (!m.color && !m.stop)) continue;
      dotAt(p, 7, m.color ? css(m.color) : "#000", ink);
      this.spots.push({ x: p[0], y: p[1], mark: m });
    }
    ctx.restore();
  }
}
export const css = (c) => `rgb(${c.slice(0, 3).map((x) => Math.round(255 * min(1, max(0, x)))).join(" ")})`;
