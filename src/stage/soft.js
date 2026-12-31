// Paints on the CPU. It runs the same shaders as the GPU, compiled to WebAssembly, so the
// pictures are the same.
import { OUTER, assemble } from "./glsl.js";
import { Painter, note } from "./painter.js";
import { JOINT } from "./shaders.js";

const { min, max, hypot, ceil, floor, log2 } = Math,
  [JX, JY] = JOINT;
const PAGE = 65536;
// Memory is handed out in powers of two. A picture that grows from frame to frame then finds room in what its last frames gave
// back.
const step = (bytes) => 2 ** ceil(log2(max(16, bytes)));

export class Soft extends Painter {
  grain = 0; // the noise that hides banding on a screen isn't wanted in a file
  programs = new Map();
  spare = new Map();
  end = 16;
  // A crew runs a pass on several threads and needs shared memory. Without one, this thread does all the
  // work.
  constructor(crew) {
    super();
    this.crew = crew;
    this.memory = new WebAssembly.Memory({ initial: 16, maximum: 65536, shared: !!crew });
    crew?.start(this.memory);
  }
  room(bytes) {
    const size = step(bytes);
    return this.spare.get(size)?.pop() ?? this.claim(size);
  }
  claim(bytes) {
    const at = this.end;
    this.end += (bytes + 15) & ~15;
    const more = ceil((this.end - this.memory.buffer.byteLength) / PAGE);
    if (more > 0) this.memory.grow(more);
    return at;
  }
  floats(at, n) {
    return new Float32Array(this.memory.buffer, at, n);
  }
  link(src) {
    let p = this.programs.get(src);
    if (p) return p;
    const { bytes, uniforms, base, end } = assemble(src, { base: this.end, shared: !!this.crew });
    this.claim(end - base);
    const module = new WebAssembly.Module(bytes);
    p = { uniforms, base, id: this.programs.size, rows: new WebAssembly.Instance(module, { ...OUTER, e: { memory: this.memory } }).exports.rows };
    this.crew?.learn(module);
    this.programs.set(src, p);
    return p;
  }
  ready() {
    return true;
  }
  texture(w, h, { data } = {}) {
    const t = { w, h, at: this.room(w * h * 16) };
    if (data) this.write(t, data);
    return t;
  }
  target(w, h) {
    return this.texture(w, h);
  }
  // A texture with the colors of a canvas (see node/canvas.js) or a photo. old is one that isn't needed any more.
  image({ image, w, h }, old) {
    const t = old?.w === w && old.h === h ? old : (old && this.free(old), this.texture(w, h));
    if (image.data) this.write(t, image.data);
    else {
      const to = this.floats(t.at, w * h * 4);
      for (let i = 0; i < w * h; i++) (to[4 * i] = image.px[3 * i]), (to[4 * i + 1] = image.px[3 * i + 1]), (to[4 * i + 2] = image.px[3 * i + 2]), (to[4 * i + 3] = image.solid[i]);
    }
    return t;
  }
  write({ at }, data) {
    this.floats(at, data.length).set(data);
  }
  free({ w, h, at }) {
    const size = step(w * h * 16);
    if (!this.spare.has(size)) this.spare.set(size, []);
    this.spare.get(size).push(at);
  }
  read(t, x, y, w, h) {
    const out = new Float32Array(w * h * 4);
    for (let j = 0; j < h; j++) out.set(this.floats(t.at + ((y + j) * t.w + x) * 16, w * 4), j * w * 4);
    return out;
  }
  use(p, to) {
    this.now = { p, to };
    new Int32Array(this.memory.buffer, p.base, 2).set([to.w, to.at]);
    this.set(p, "uSize", "vec2", [to.w, to.h]);
  }
  set(p, name, type, v) {
    const u = p.uniforms.get(name);
    if (!u) return;
    const to = new (u.whole ? Int32Array : Float32Array)(this.memory.buffer, u.at, u.n);
    if (type === "float" || type === "bool" || type === "int") to[0] = v;
    else for (let i = 0; i < u.n; i++) to[i] = v[i];
  }
  bind(p, name, { at, w, h }) {
    this.set(p, name, "sampler", [at, w, h]);
  }
  draw() {
    const { p, to } = this.now;
    if (this.crew) this.crew.run(p, to.h);
    else p.rows(0, to.h);
  }
  timed(who, work) {
    const start = performance.now(),
      out = work();
    note(who, performance.now() - start);
    return out;
  }
  screen(w, h) {
    if (this.front?.w !== w || this.front.h !== h) {
      if (this.front) this.free(this.front);
      this.front = this.target(w, h);
    }
    return this.front;
  }
  // Four numbers per pixel, from the bottom row to the top row.
  shown(w, h) {
    return this.floats(this.front.at, w * h * 4);
  }
  // Adds a picture to the light, whose first row is the one at the top.
  add({ at, w, h }, from) {
    const to = this.floats(at, w * h * 4),
      px = this.floats(from.at, w * h * 4);
    for (let y = 0; y < h; y++) for (let i = y * w * 4, o = (h - 1 - y) * w * 4, end = i + w * 4; i < end; i++, o++) if (i % 4 < 3) to[o] += px[i];
  }
  // Adds up lines and dots of light, with the same arithmetic as LINE_VERT and LINE_FRAG.
  glow(to, segments, n, back) {
    const { w, h } = to,
      px = this.floats(to.at, w * h * 4);
    for (let i = 0; i < px.length; i += 4) (px[i] = back[0]), (px[i + 1] = back[1]), (px[i + 2] = back[2]), (px[i + 3] = 1);
    for (let i = 0; i < n; i++) {
      const [ax, ay, bx, by, ca, cb, cc, cd, r, g, b, a0, a1, thick] = segments.subarray(i * 14, i * 14 + 14);
      const l = hypot(bx - ax, by - ay),
        dx = l > 1e-4 ? (bx - ax) / l : 1,
        dy = l > 1e-4 ? (by - ay) / l : 0,
        wide = thick + 1;
      const x0 = max(0, floor(min(ax, bx) - wide)),
        x1 = min(w, ceil(max(ax, bx) + wide)),
        y0 = max(0, floor(min(ay, by) - wide)),
        y1 = min(h, ceil(max(ay, by) + wide));
      for (let y = y0; y < y1; y++) {
        const v = y + 0.5 - ay;
        // The part of this row that is inside the box of the line.
        let left = x0,
          right = x1;
        for (const [k, c, lo, hi] of [[-dy, dx * v, -wide, wide], [dx, dy * v, -wide, l + wide]]) {
          if (Math.abs(k) < 1e-9) {
            if (c < lo || c > hi) right = left;
            continue;
          }
          const p = (lo - c) / k + ax - 0.5,
            q = (hi - c) / k + ax - 0.5;
          left = max(left, ceil(min(p, q)));
          right = min(right, floor(max(p, q)) + 1);
        }
        for (let x = left; x < right; x++) {
          const u = x + 0.5 - ax;
          if ((ca || cb) && (u + JX) * ca + (v + JY) * cb < 0) continue;
          if ((cc || cd) && (u + ax - bx + JX) * cc + (v + ay - by + JY) * cd >= 0) continue;
          const along = u * dx + v * dy;
          const far = hypot(along - max(0, min(l, along)), v * dx - u * dy),
            t = max(0, min(1, along / max(l, 1e-4)));
          const k = (a0 + (a1 - a0) * t) * max(0, min(1, thick + 0.5 - far));
          if (k <= 0) continue;
          const o = ((h - 1 - y) * w + x) * 4;
          px[o] += r * k;
          px[o + 1] += g * k;
          px[o + 2] += b * k;
        }
      }
    }
  }
}
