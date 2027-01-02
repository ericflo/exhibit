// The steps of drawing a painting, for both engines. gl.js runs the shaders on the GPU, and soft.js
// runs them on the CPU. The results are the same.
import { inkOf } from "../lang/color.js";
import { CELLS } from "../lang/fields.js";
import { undo } from "../lang/run.js";
import { look } from "./looks.js";
import { BRIGHT, DOWN, HEAT, LENS, SHOW, SMALL, UP, fieldSource, numbersIn, paintSource } from "./shaders.js";

const LEVELS = 6;
// The last few render targets are kept, because most pictures have the same size in the next frame. Large ones need a lot
// of memory, so only the last two are kept for sure, and more if all of them together have less than this many pixels.
const ROOM = 8e6;
function trim(pool, most, free) {
  let n = 0,
    pixels = 0;
  for (const [k, x] of [...pool].reverse()) {
    pixels += x.hdr.w * x.hdr.h;
    if (n++ < 2 || (n <= most && pixels < ROOM)) continue;
    pool.delete(k);
    free(x);
  }
}

// From the pixels to the points of a surface: first a transformation in the picture, and then the way that light takes from the
// surface to a camera, backwards (see surface in space.js)
const toSurface = ([a, b, c, d, e, f], warp) =>
  [[a, b, 0], [c, d, 0], [e, f, 1]].flatMap((v) => (warp ? [0, 1, 2].map((i) => warp[i] * v[0] + warp[3 + i] * v[1] + warp[6 + i] * v[2]) : v));

// An engine implements: link, ready, texture, image, write, target, screen, shown, free, use, set, bind, draw, glow, add, read.
export class Painter {
  pool = new Map();
  inside = 0; // how many of the pictures that shaders read are being drawn, one for another
  // Render targets, shared by everything that draws at the same size.
  chain(w, h) {
    const k = w + "x" + h;
    let c = this.pool.get(k);
    this.pool.delete(k);
    if (!c) {
      const hdr = this.target(w, h),
        down = [],
        up = [];
      let a = w,
        b = h;
      for (let i = 0; i < LEVELS; i++) {
        a = Math.max(2, a >> 1);
        b = Math.max(2, b >> 1);
        down.push(this.target(a, b));
        if (i < LEVELS - 1) up.push(this.target(a, b));
      }
      c = { hdr, down, up, heat: this.target(1, 1) };
    }
    this.pool.set(k, c);
    trim(this.pool, 15, (x) => [x.hdr, x.heat, ...x.down, ...x.up].forEach((t) => this.free(t)));
    return c;
  }
  // One render target for a picture without bloom
  plains = new Map();
  plain(w, h) {
    const k = w + "x" + h,
      none = (this.none ??= this.target(1, 1)),
      c = this.plains.get(k) ?? { hdr: this.target(w, h), down: [], up: [none], heat: none };
    this.plains.delete(k);
    this.plains.set(k, c);
    trim(this.plains, 6, (x) => (this.free(x.hdr), x.other && this.free(x.other)));
    return c;
  }
  // A target for a finished picture that gets smaller on the canvas. Only one of them is needed at a time.
  double(w, h) {
    if (this.twice) this.free(this.twice);
    return (this.twice = this.target(w, h));
  }
  shrink(from, w, h, corner) {
    const to = this.screen(w, h, corner),
      all = from.all ?? from;
    this.pass(SMALL, to, (p) => {
      this.bind(p, "uTex", from);
      this.set(p, "uPart", "vec2", [from.w / all.w, from.h / all.h]);
      this.set(p, "uCorner", "vec2", corner ?? [0, 0]);
    });
    return this.shown(w, h);
  }
  // Blurs a surface where a lens is out of focus for it, first in rows and then in columns.
  focus(c, { move, warp, lens }, clear) {
    const { w, h } = c.hdr,
      way = toSurface(undo(move), warp),
      least = Math.min(w, h),
      corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => Math.max(0, way[2] * x * (w / least) + way[5] * y * (h / least) + way[8]))),
      most = lens[1] * Math.max(...corners.map((z) => Math.abs(lens[0] * z - 1)));
    c.other ??= this.target(w, h);
    for (const fine of most > 16 ? [true, false] : [false])
      for (const [from, to, ...d] of [[c.hdr, c.other, 1, 0], [c.other, c.hdr, 0, 1]])
        this.pass(LENS, to, (p) => {
          this.bind(p, "uTex", from);
          this.set(p, "uMove", "mat3", way);
          this.set(p, "uLens", "vec2", lens);
          this.set(p, "uWay", "vec2", d);
          this.set(p, "uFine", "bool", fine);
          this.set(p, "uClear", "bool", clear);
        });
  }
  pass(src, target, set) {
    const p = this.link(src);
    this.ready(p, true);
    this.use(p, target);
    set?.(p);
    this.draw();
  }
  // Sends a shader the values that it takes from the rest of the program.
  send(p, shader, values, R, lists, pictures) {
    this.set(p, "uMouse", "vec2", R.mouse);
    this.set(p, "uInk", "vec3", R.theme.ink);
    this.set(p, "uPaper", "vec3", R.theme.paper);
    const used = numbersIn(shader);
    if (used.length) {
      const L = (shader.sent ??= new Float32Array(Math.ceil(used.length / 4) * 4));
      used.forEach((n, i) => (L[i] = R.L[n]));
      this.set(p, "L", "vectors", L);
    }
    shader.uniforms.forEach(({ name, type }, i) => {
      const own = values[i],
        v = Array.isArray(own) || own?.mix ? inkOf(own, R.theme) : own; // a color can depend on the paper, also between two pictures
      if (type === "pic") {
        const x = pictures?.get(name) ?? (this.blank ??= { ...this.texture(1, 1, { data: new Float32Array([1, 1, 1, 1]) }), place: [0, 0, 1, 1] });
        this.set(p, name + "at", "vec4", x.place);
        this.set(p, name + "sharp", "bool", x.sharp);
        return this.bind(p, name, x);
      }
      if (type !== "list") return this.set(p, name, type, v);
      let t = lists.get(name);
      if (t?.from !== v) {
        if (t?.w === v.w && t.h === v.h) this.write(t, v.data);
        else {
          if (t) this.free(t);
          lists.set(name, (t = this.texture(v.w, v.h, { float: true, data: v.data, linear: false })));
        }
        t.from = v;
      }
      this.set(p, name + "n", "int", v.n);
      this.bind(p, name, t);
    });
  }
  // What a shader has to know to bring its colors to the screen. corner is where the picture is on it.
  tune(p, { corner }, { seed = 0, sheer = false, mask = false, clear = false }) {
    this.set(p, "uCorner", "vec2", corner ?? [0, 0]);
    this.set(p, "uSeed", "float", (seed % 64) * 0.37);
    this.set(p, "uGrain", "float", this.grain);
    for (const [name, v] of [["uSheer", sheer], ["uMask", mask], ["uClear", clear]]) this.set(p, name, "float", v ? 1 : 0);
  }
  // Adds the bloom around bright areas, then maps the colors to the range of a screen.
  finish(c, { bloom = true, k = 0.3, above = 1, corner, small: [w, h] = [c.hdr.w, c.hdr.h], ...how } = {}) {
    if (bloom) {
      let from = c.hdr;
      c.down.forEach((t, i) => {
        this.pass(i ? DOWN : BRIGHT, t, (p) => (this.bind(p, "uTex", from), i || this.set(p, "uK", "float", above)));
        from = t;
      });
      this.pass(HEAT, c.heat, (p) => this.bind(p, "uTex", from));
      for (let i = LEVELS - 2; i >= 0; i--) {
        const t = c.up[i];
        this.pass(UP, t, (p) => {
          this.bind(p, "uTex", from);
          this.bind(p, "uMore", c.down[i]);
          this.set(p, "uK", "float", 0.9);
        });
        from = t;
      }
    }
    const to = this.screen(w, h, corner);
    this.pass(SHOW, to, (p) => {
      this.bind(p, "uTex", c.hdr);
      this.bind(p, "uMore", c.up[0]);
      this.bind(p, "uHeat", c.heat);
      this.set(p, "uBloom", "float", bloom ? k : 0);
      this.tune(p, to, how);
    });
    return this.shown(w, h);
  }
  // Draws marks as light. Light adds up, so places where many lines cross are brighter. sheet is a canvas of this size with
  // everything that isn't a line or a dot.
  light(segments, n, w, h, back, sheet) {
    const c = this.chain(w, h);
    this.glow(c.hdr, segments, n, back);
    if (sheet) this.add(c.hdr, (this.sheet = this.image({ image: sheet, w, h, stays: true }, this.sheet)));
    return this.finish(c, { k: 0.5, sheer: true, above: 0.75 });
  }
}

export function note(who, ms) {
  const m = (who.ms ||= { avg: ms, n: 0 });
  m.n++;
  // The first frames also include setup.
  m.avg = m.n < 3 ? ms : m.avg + (ms - m.avg) * 0.25;
}

// What the code says about the cost of a painting. A loop is expensive and can produce detail smaller than a pixel. A painting with an
// "if" that depends on the place has hard edges, which look jagged unless each pixel is sampled more than once.
function detail(shader) {
  const code = shader.lines.join("\n"),
    heavy = /for \(int \w+ = 0; \w+ < \d+/.test(code);
  return { heavy, loops: /\bfor \(/.test(code), fine: /\+\+\) \{\n(?:.*\n)*?continue;/.test(code) || (!heavy && edged(code.split("\n"))) };
}
// Whether a condition in this code depends on the place. Inputs (u0) and numbers (L[7]) are the same everywhere, and so are the values
// (_1a) that are computed only from those.
function edged(lines) {
  const varied = new Set(),
    varies = (code) => code.match(/(?<![\w.])[A-Za-z_]\w*\b(?!\s*\()/g)?.some((x) => (x[0] === "_" ? varied.has(x) : !/^(u[A-Z\d]\w*|L|gone|true|false)$/.test(x)));
  for (let n = -1; n < varied.size; ) {
    n = varied.size;
    for (const line of lines)
      for (const [, name, value] of line.matchAll(/(_\w+)(?:\.\w+|\[[^\]]*\])*\s*[-+*/]?=(?!=)([^;]*)/g)) if (varies(value)) varied.add(name);
  }
  // In (a < b ? c : d), the condition is what comes before the question mark, from the parenthesis on.
  const before = (line, i) => {
    let from = i;
    for (let open = 0; open < 1 && from--; ) open += line[from] === "(" ? 1 : line[from] === ")" ? -1 : 0;
    return line.slice(from + 1, i);
  };
  return lines.some((line) => (/\bif \(/.test(line) && varies(line)) || [...line.matchAll(/\?/g)].some(({ index }) => varies(before(line, index))));
}

// A paint or view on one stage, with its shaders and its fields.
export class Painting {
  // draw(look, density, theme) draws a picture that the shader reads as an image (see looks.js).
  constructor(program, id, painter, draw) {
    this.g = painter;
    this.draw = draw;
    this.pictures = new Map(); // the images that the shader reads now, by their names in it
    this.drawn = []; // and all that were needed lately, each with the key of its picture, its density, and the frame (at)
    this.program = program;
    this.shader = program.shaders[id];
    this.main = this.g.link(paintSource(this.shader));
    // The picture of a fill can have more pixels than its place on the canvas.
    if (this.shader.skin) this.small = this.g.link(SMALL);
    this.lists = new Map();
    this.flows = this.shader.fields.length > 0 || /uMouse/.test(this.shader.lines.join()); // whether it changes while its inputs stay the same
    this.reads = this.shader.uniforms.some((u) => u.type === "pic");
    Object.assign(this, detail(this.shader));
    this.fields = this.shader.fields.map((f) => {
      const step = program.shaders[f.id],
        start = program.shaders[step.start];
      return { name: f.name, step, start, p: this.g.link(fieldSource(step)), p0: this.g.link(fieldSource(start)), a: null, b: null, debt: 0, count: 0 };
    });
  }
  ready(wait) {
    return [this.main, this.small, ...this.fields.flatMap((f) => [f.p, f.p0])].every((p) => !p || this.g.ready(p, wait));
  }
  restart() {
    for (const f of this.fields) f.count = 0;
  }
  flow(mark, R, aspect, dt) {
    const { g } = this;
    this.fields.forEach((f, i) => {
      const spec = mark.fields[i];
      const h = Math.round(CELLS * Math.max(1, 1 / aspect)),
        w = Math.round(CELLS * Math.max(1, aspect));
      if (!f.a || Math.abs(f.a.w - w) > 1 || f.a.h !== h) {
        if (f.a) g.free(f.a), g.free(f.b);
        f.a = g.target(w, h, { float: true });
        f.b = g.target(w, h, { float: true });
        f.count = 0;
      }
      if (!f.count) {
        g.use(f.p0, f.a);
        g.send(f.p0, f.start, spec.u0, R, this.lists);
        g.draw();
        f.count = 1;
        f.last = 0;
      }
      // If the steps take too long, the field runs slower.
      f.debt = Math.min(Math.max(60, spec.pace / 30), f.debt + dt * spec.pace);
      while (f.debt > 0.999) {
        g.use(f.p, f.b);
        // A speed belongs to the middle of a step, so the first change of the speed covers half a step.
        const step = spec.rate / spec.pace;
        g.set(f.p, "uStep", "float", step);
        g.set(f.p, "uKick", "float", (f.last + step) / 2);
        f.last = step;
        g.send(f.p, f.step, spec.u, R, this.lists);
        g.bind(f.p, "uPrev", f.a);
        g.draw();
        [f.a, f.b] = [f.b, f.a];
        f.debt--;
        f.count++;
      }
    });
  }
  // The value of a field at a point, interpolated between four cells.
  peek(name, [x, y], aspect) {
    const f = this.fields.find((f) => f.step.of === name);
    if (!f?.a) return [0, 0, 0, 0];
    const { w, h } = f.a;
    const at = (v, n) => Math.min(n - 1.001, Math.max(0, (v * 0.5 + 0.5) * n - 0.5));
    const u = at(x * Math.min(1, 1 / aspect), w),
      v = at(y * Math.min(1, aspect), h);
    const i = Math.min(w - 2, Math.floor(u)),
      j = Math.min(h - 2, Math.floor(v));
    const px = this.g.read(f.a, i, j, 2, 2);
    const a = u - i,
      b = v - j;
    return [0, 1, 2, 3].map((c) => (px[c] * (1 - a) + px[4 + c] * a) * (1 - b) + (px[8 + c] * (1 - a) + px[12 + c] * a) * b);
  }
  // Draws the picture and leaves it with the engine, where the caller can copy it. corner is where it is on the canvas, small its
  // size there if it isn't w and h, and timed is false if nobody needs to know how long it takes. on are the colors of the paper
  // that it is on.
  render(mark, R, w, h, dt, { jitter, dense, timed = true, on, ...more } = {}) {
    const { g, shader } = this,
      how = { seed: R.frameNo, clear: shader.sheer, ...more };
    this.prepare(mark, R, w, h, dense, on);
    const work = () => {
      this.flow(mark, R, w / h, dt);
      if (shader.skin && !mark.lens) {
        const to = how.small ? g.double(w, h) : g.screen(w, h, how.corner);
        this.look(mark, R, to, jitter, dense, how);
        return how.small ? g.shrink(to, ...how.small, how.corner) : g.shown(w, h);
      }
      const c = how.bloom === false ? g.plain(w, h) : g.chain(w, h);
      this.look(mark, R, c.hdr, jitter, dense);
      if (mark.lens) g.focus(c, mark, !!shader.sheer);
      return g.finish(c, how);
    };
    return timed ? g.timed(this, work) : work();
  }
  // Finds out how many milliseconds a point of this picture takes (rate). It draws small pictures, each with 16 times as many
  // points as the one before, until one takes a few milliseconds or the next one would be the whole picture. In a short
  // time little can be measured, so then the result is only good for pictures of up to that size (most). If one seems to take
  // long, it is drawn twice, because the GPU may still have been busy with something else.
  probe(mark, R, w, h) {
    const { g } = this,
      size = (n) => [w, h].map((d) => Math.max(1, Math.round(d * Math.min(1, Math.sqrt(n / (w * h)))))),
      once = (a, b, to = g.plain(a, b).hdr) => g.clock(() => (this.look(mark, R, to), to)),
      time = (a, b, ms = once(a, b)) => (ms < 5 ? ms : Math.min(ms, once(a, b)));
    this.ready(true);
    this.prepare(mark, R, ...size(1024)); // The pictures that the shader reads are small as well.
    time(1, 1); // The first run of a shader can take much longer than the others.
    const rest = time(1, 1);
    for (let n = 1024; ; n *= 16) {
      const [a, b] = size(n),
        ms = time(a, b);
      if (ms >= 5 || 16 * n >= w * h) return { rate: Math.max(0, ms - rest) / (a * b), most: ms < 5 ? 16 * a * b : Infinity };
    }
  }
  // Draws the pictures that the shader reads. One that hasn't changed is kept, and if shapes of different sizes need it in the
  // same frame, it is kept with each of their densities. If a fill in such a picture has the same shader, drawing it uses this
  // painting and its pictures too. So all are drawn before the first one is put in place.
  // A fill with edges is computed at twice the resolution, and so are the pictures that it reads. But the pictures that
  // those read stay as they are, because otherwise the fifth one would have 32 times as many pixels in each row.
  prepare(mark, R, w, h, dense = 1, on = R.theme) {
    const { g } = this,
      q = undo(mark.move),
      density = ((mark.grain ?? 1) * Math.min(w, h)) / 2 / Math.hypot(q[0], q[1]) / (g.inside ? dense : 1),
      pics = this.shader.uniforms.flatMap(({ name, type }, i) => {
        if (type !== "pic") return [];
        const pic = look(mark.u[i], R.photos);
        return { name, pic, key: [pic.key, on.ink, on.paper].join("/") };
      }),
      made = new Map(),
      kept = ({ key }) => {
        const found = this.drawn.find((x) => x.key === key && x.density > 0.99 * density && x.density < 2 * density);
        if (found) found.at = R.frameNo;
        return found;
      };
    g.inside++;
    try {
      for (let x; (x = pics.find((x) => !made.has(x.key) && !kept(x))); ) made.set(x.key, this.draw(x.pic, density, on));
    } finally {
      g.inside--;
    }
    for (const [key, now] of made) {
      // The memory of one that wasn't needed in the last frame is used again.
      const i = this.drawn.findIndex((x) => x.at < R.frameNo - 1),
        old = i < 0 ? null : this.drawn.splice(i, 1)[0].image;
      this.drawn.push({ key, density, at: R.frameNo, image: now && { ...g.image(now, old), place: now.place, sharp: now.sharp } });
      if (!now && old) g.free(old);
    }
    for (const x of pics) this.pictures.set(x.name, kept(x).image);
  }
  // Runs the shader once for each pixel, at a position inside it that jitter shifts. If the picture is made smaller
  // afterwards, dense of these pixels are one of the screen. With show, the picture is finished after that (see finish).
  look(mark, R, to, jitter = [0, 0], dense = 1, show) {
    const { g } = this;
    g.use(this.main, to);
    if (this.shader.skin) {
      g.set(this.main, "uShow", "bool", !!show);
      g.set(this.main, "uSkew", "float", show?.small?.every((v, i) => 2 * v === [to.w, to.h][i]) ? 0.5 : 0);
      g.tune(this.main, to, show ?? {});
    }
    g.set(this.main, "uJitter", "vec2", jitter);
    g.set(this.main, "uMove", "mat3", toSurface(undo(mark.move), mark.warp));
    g.set(this.main, "uDense", "float", dense);
    if (this.shader.ball) {
      const { turn, at, near, sun } = mark.globe ?? { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], at: [0, 0, 0], near: 0, sun: [0, 0, 1] };
      g.set(this.main, "uTurn", "mat3", turn);
      g.set(this.main, "uAt", "vec3", at);
      g.set(this.main, "uNear", "float", near);
      g.set(this.main, "uSun", "vec3", sun);
    }
    g.send(this.main, this.shader, mark.u, R, this.lists, this.pictures);
    this.fields.forEach((f) => g.bind(this.main, f.name, f.a));
    g.draw();
  }
  dispose() {
    for (const f of this.fields) if (f.a) this.g.free(f.a), this.g.free(f.b);
    for (const t of this.lists.values()) this.g.free(t);
    for (const { image } of this.drawn) if (image) this.g.free(image);
    this.lists.clear();
    this.pictures.clear();
    this.drawn.length = 0;
  }
}
