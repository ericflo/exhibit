// Paints with WebGL. The whole page shares one context: each stage draws with it and copies the
// result.
import { Painter, note } from "./painter.js";
import { ADD, LINE_FRAG, LINE_VERT, VERT } from "./shaders.js";
import { drop } from "./sheets.js";

let shared;
export function gpu() {
  return (shared ??= new Gpu());
}
const STEP = 256, // the canvas grows in steps of so many pixels
  PATIENCE = 10, // and gets smaller when it was twice as large as needed for five seconds, or ten times as large for one
  BACK = 3000; // how many milliseconds a picture waits for a GPU that the browser has taken away
// Not all browsers have WebGL 2.
let able;
export function hasChip() {
  try {
    return (able ??= !!gpu()) && !shared.lost;
  } catch {
    return (able = false);
  }
}
// A browser can take the GPU away from a page, for example when too much memory is in use. Usually it gives it back a moment later,
// but nothing that was there. So there is a new engine then, and renewed has what else to do.
export const renewed = new Set();
export const away = () => !!shared?.lost && performance.now() - shared.lost < BACK;

export class Gpu extends Painter {
  grain = 1;
  need = [0, 0]; // the largest width and height of a picture since the last trim,
  idle = 0; // and how many times as large the canvas was, added up for as long as that is more than twice
  edge = 1; // how many pixels there are around the picture of a fill, because browsers mix those at its edge with the next ones
  photos = new WeakMap(); // the texture of each photo
  constructor() {
    super();
    // This is a canvas element and not an OffscreenCanvas, because Firefox copies an OffscreenCanvas to main memory each
    // time it is drawn on another canvas, which takes 6 to 20 ms for a large picture.
    const canvas = (this.canvas = typeof document === "undefined" ? new OffscreenCanvas(16, 16) : document.createElement("canvas"));
    const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: "high-performance" };
    const gl = (this.gl = this.canvas.getContext("webgl2", opts));
    if (!gl) throw new Error("no-webgl");
    this.unit = 0;
    this.half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    this.full = !!gl.getExtension("EXT_color_buffer_float");
    this.linear = !!gl.getExtension("OES_texture_float_linear");
    this.widest = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    this.beside = gl.getExtension("KHR_parallel_shader_compile"); // compiles shaders beside the page. Firefox doesn't have it.
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    // On a computer without a graphics card the browser can do the work on the CPU, about a hundred times slower.
    const name = gl.getParameter(gl.RENDERER),
      info = /webkit/i.test(name) && gl.getExtension("WEBGL_debug_renderer_info");
    this.slow = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : name);
    this.rate = this.slow ? 2e-4 : 1e-6; // milliseconds for a point of a simple shader
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.programs = new Map();
    // A browser only gives the GPU back if the page asks for it. Chromium shows nothing from the old canvas after that, so there is
    // a new one as soon as someone needs it.
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault(), { once: true });
    canvas.addEventListener("webglcontextrestored", () => ((shared = able = undefined), renewed.forEach((f) => f())), { once: true });
  }
  // Since when the browser has taken the GPU away
  get lost() {
    return this.gl.isContextLost() && (this.since ??= performance.now());
  }
  link(src, vert = VERT) {
    let p = this.programs.get(src);
    if (p) return p;
    const { gl } = this;
    const make = (type, s) => {
      const x = gl.createShader(type);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      return x;
    };
    const id = gl.createProgram();
    const v = make(gl.VERTEX_SHADER, vert),
      f = make(gl.FRAGMENT_SHADER, src);
    gl.attachShader(id, v);
    gl.attachShader(id, f);
    gl.linkProgram(id);
    p = { id, f, src, at: new Map(), ready: false };
    this.programs.set(src, p);
    return p;
  }
  // Compiling a shader can take a while on some machines, so check that it is done before using it.
  ready(p, wait = false) {
    if (p.ready || this.lost) return true;
    const { gl, beside } = this;
    if (!wait && beside && !gl.getProgramParameter(p.id, beside.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(p.id, gl.LINK_STATUS)) {
      const log = gl.getShaderInfoLog(p.f) || gl.getProgramInfoLog(p.id) || "unknown";
      const line = +(/ERROR: \d+:(\d+)/.exec(log)?.[1] || 0);
      throw new Error(`The GPU driver rejected this shader.\n${log}\n${p.src.split("\n").slice(Math.max(0, line - 3), line + 2).join("\n")}`);
    }
    return (p.ready = true);
  }
  loc(p, name) {
    if (!p.at.has(name)) p.at.set(name, this.gl.getUniformLocation(p.id, name));
    return p.at.get(name);
  }
  // lone is for a texture with one number for each pixel in place of four, and bytes for one with finished colors.
  texture(w, h, { float = false, data = null, linear = true, lone = false, bytes = false } = {}) {
    const { gl } = this;
    const tex = gl.createTexture();
    // The textures before this unit are already in use by the shader that is about to run.
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const full = float && this.full;
    if (lone) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.HALF_FLOAT, null);
    else if (bytes) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, full ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, full || data ? gl.FLOAT : gl.HALF_FLOAT, data);
    const filter = linear && (!full || this.linear) ? gl.LINEAR : gl.NEAREST;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { tex, w, h };
  }
  // A texture with the colors of a canvas, which isn't needed after that unless it stays, or of a photo. old is a texture that isn't
  // needed any more. Sending a large photo takes several milliseconds, so it is sent once for everything that shows it,
  // and its texture is freed along with the image.
  image({ image, w, h, photo, stays }, old) {
    const { gl } = this,
      sent = photo && this.photos.get(image),
      again = !photo && !old?.photo && old?.w === w && old.h === h;
    if (old && !again) this.free(old);
    if (sent) return sent;
    const t = again ? old : { tex: gl.createTexture(), w, h, photo };
    if (photo) this.photos.set(image, t);
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (!photo && !stays) drop(image);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  write({ tex, w, h }, data) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data);
  }
  target(w, h, opts) {
    const { gl } = this;
    const t = this.texture(w, h, opts);
    t.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }
  free(t) {
    // Of an engine that has been replaced, nothing is left.
    if (t.photo || this !== shared) return;
    this.gl.deleteTexture(t.tex);
    if (t.fbo) this.gl.deleteFramebuffer(t.fbo);
  }
  read({ fbo }, x, y, w, h) {
    const { gl } = this,
      px = new Float32Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, px);
    return px;
  }
  // Measures how long the GPU needs. Some browsers have timer queries, whose results arrive a few
  // frames later. In the others, the page waits for the chip and uses the clock. The time between frames
  // can't be used, because a phone in low-power mode draws half as many of them.
  timed(who, work) {
    const { gl, timer } = this;
    if (!timer) {
      const now = performance.now();
      if (now < (who.due ?? 0)) return work();
      who.due = now + (who.ms?.n >= 8 ? 650 : 30);
      let out;
      note(who, this.clock(() => void (out = work())));
      return out;
    }
    if (who.query) {
      if (!gl.getQueryParameter(who.query, gl.QUERY_RESULT_AVAILABLE)) return work();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) note(who, gl.getQueryParameter(who.query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(who.query);
      who.query = null;
    }
    const query = gl.createQuery();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    const out = work();
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    who.query = query;
    return out;
  }
  // How long the GPU needs for some drawing, in milliseconds. work returns the target that it has drawn on, if that isn't the
  // canvas.
  clock(work) {
    this.settle();
    const start = performance.now();
    this.settle(work());
    return performance.now() - start;
  }
  // Reading a pixel of a target, or of the canvas, waits until all drawing on it is finished.
  settle(to) {
    if (to) return void this.read(to, 0, 0, 1, 1);
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, (this.speck ??= new Uint8Array(4)));
  }
  use(p, { fbo, w, h, corner }) {
    const { gl, edge } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (corner) gl.viewport(corner[0] - edge, corner[1] - edge, w + 2 * edge, h + 2 * edge);
    else gl.viewport(0, 0, w, h);
    gl.useProgram(p.id);
    gl.uniform2f(this.loc(p, "uSize"), w, h);
    this.unit = 0;
  }
  set(p, name, type, v) {
    const { gl } = this,
      at = this.loc(p, name);
    if (type === "float") gl.uniform1f(at, v);
    else if (type === "bool") gl.uniform1i(at, v ? 1 : 0);
    else if (type === "int") gl.uniform1i(at, v);
    else if (type === "vec2") gl.uniform2f(at, v[0], v[1]);
    else if (type === "vec3") gl.uniform3f(at, v[0], v[1], v[2]);
    else if (type === "vec4") gl.uniform4f(at, v[0], v[1], v[2], v[3]);
    else if (type === "vectors") gl.uniform4fv(at, v);
    else gl.uniformMatrix3fv(at, false, v);
  }
  bind(p, name, { tex }) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.loc(p, name), this.unit++);
  }
  draw() {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  // The canvas itself, enlarged if needed. corner is where the picture of a fill begins on it, from the lower left. When its size
  // changes, Firefox stops the page until the GPU has done everything that it was asked for, so that shouldn't happen often.
  screen(w, h, corner) {
    const { canvas, need, edge } = this,
      size = corner ? [w + corner[0] + edge, h + corner[1] + edge] : [w, h];
    size.forEach((v, i) => (need[i] = Math.max(need[i], v)));
    if (canvas.width < size[0] || canvas.height < size[1]) Object.assign(canvas, { width: Math.max(this.stepped(size[0]), canvas.width), height: Math.max(this.stepped(size[1]), canvas.height) });
    return { fbo: null, w, h, corner };
  }
  // A new texture for each picture would take too long, so this one grows like the canvas, and smaller pictures use a part of it.
  double(w, h) {
    const { w: wide = 0, h: high = 0 } = this.twice ?? {};
    if (wide < w || high < h) {
      if (this.twice) this.free(this.twice);
      this.twice = this.target(this.stepped(Math.max(w, wide)), this.stepped(Math.max(h, high)), { bytes: true });
    }
    this.twice.used = true;
    return { ...this.twice, w, h, all: this.twice };
  }
  stepped(v) {
    return Math.max(v, Math.min(this.widest, STEP * Math.ceil(v / STEP)), 1);
  }
  // An empty canvas with room for several pictures
  clear(w, h) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.screen(w, h).fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  // Browsers copy the whole canvas, even if there is only a small picture on it. So it gets smaller if most of it hasn't been
  // needed for a while, and sooner if it is much too large. This is called about once in a second.
  trim() {
    if (this.twice && !this.twice.used) this.twice = this.free(this.twice);
    else if (this.twice) this.twice.used = false;
    const { canvas, need } = this,
      [width, height] = need.map((v) => this.stepped(v)),
      times = (canvas.width * canvas.height) / (width * height);
    if (times > 2) {
      // Nothing is copied from a canvas that isn't in use.
      if ((this.idle += need[0] ? times : 2) < PATIENCE) return;
      Object.assign(canvas, { width, height });
    }
    this.idle = 0;
    this.need = [0, 0];
  }
  shown() {
    return this.canvas;
  }
  // Adds a picture to the light.
  add(to, from) {
    const { gl } = this,
      p = this.link(ADD);
    this.ready(p, true);
    this.use(p, to);
    this.bind(p, "uTex", from);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.draw();
    gl.disable(gl.BLEND);
  }
  // Adds up lines and dots of light.
  glow(to, segments, n, back) {
    const { gl } = this;
    if (!this.lines) {
      this.lines = { vao: gl.createVertexArray(), buf: gl.createBuffer() };
      gl.bindVertexArray(this.lines.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buf);
      [[0, 4, 0], [1, 4, 16], [2, 4, 32], [3, 2, 48]].forEach(([i, size, at]) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 56, at);
        gl.vertexAttribDivisor(i, 1);
      });
    }
    const p = this.link(LINE_FRAG, LINE_VERT);
    this.ready(p, true);
    this.use(p, to);
    gl.clearColor(...back, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(this.lines.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buf);
    gl.bufferData(gl.ARRAY_BUFFER, segments.subarray(0, n * 14), gl.STREAM_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
  }
}
