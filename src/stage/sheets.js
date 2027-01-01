// Marks that are drawn as one picture before they get to the canvas: a group that fades, casts a shadow, is blurred or
// has a mask.
import { half } from "./shutter.js";
import { framing, leaves, moved, mul, undo } from "../lang/run.js";

// All groups of a picture are drawn first, next to each other on a few large canvases, and then copied to their places.
// With one canvas that is used again for each group, Safari copies the whole canvas every time: 60 groups took it 360 ms,
// and now they take 5.
const GAP = 2;
// Gives back the memory of a canvas. A browser only does that when it collects its garbage, which can take long, and
// hundreds of canvases can be too much for a phone until then.
export const drop = (canvas) => {
  canvas.width = canvas.height = 0;
};
const make = (how) => (typeof document === "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas")).getContext("2d", how);
// Chrome often draws a picture with shadows in several parts, and finds the edges of a part with 16-bit numbers. They are
// off by a fraction of a pixel, which leaves faint lines, unless the width and the height of the canvas are powers of two.
const up = (n) => (chrome ? 2 ** Math.ceil(Math.log2(Math.max(64, n))) : Math.max(64, n));
// A canvas of at least this size
export const canvasOf = (w, h) => fit(make(), Math.max(64, w), Math.max(64, h));
// How many microseconds it takes to copy a pixel from one canvas to another. A graphics chip needs next to nothing, and without one it
// can take longer than to draw what is on the canvas.
let known = 0;
export function pace() {
  if (known) return known;
  const [from, to] = [canvasOf(512, 512), canvasOf(512, 512)],
    time = (n) => {
      const was = performance.now();
      for (let i = 0; i < n; i++) to.drawImage(from.canvas, 0, 0);
      to.getImageData(0, 0, 1, 1);
      return performance.now() - was;
    };
  from.fillStyle = "rgba(90, 60, 30, 0.5)";
  from.arc(256, 256, 250, 0, 7);
  from.fill();
  time(1);
  const ms = Math.min(...[0, 1].map(() => time(8) - time(0)));
  drop(from.canvas);
  drop(to.canvas);
  return (known = Math.min(0.006, Math.max(0.0001, (1000 * ms) / (8 * 512 * 512))));
}
const chrome = typeof navigator !== "undefined" && navigator.userAgentData?.brands.some((b) => b.brand === "Chromium");
export const firefox = typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent);
// Clears a canvas for a picture of these marks. Firefox stops using the graphics chip for a canvas when two thirds of what it draws
// there are new shapes, and everything that moves is a new shape in each frame. A rectangle never is, so there are some for the
// marks, and they are cleared right away. A solid one would take longer.
export function wipe(c, marks) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (firefox) {
    c.fillStyle = "rgba(0, 0, 0, 0.5)";
    for (let n = 0.6 * leaves(marks).reduce((n, m) => n + (m.light ? 4 : 1), 0); n > 0; n--) c.fillRect(0, 0, 1, 1);
  }
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
}
const fit = (c, w, h) => {
  const { canvas } = c;
  if (canvas.width < w || canvas.height < h) (canvas.width = Math.max(w, canvas.width)), (canvas.height = Math.max(h, canvas.height));
  return c;
};

// How much smaller a group is drawn that is blurred by a number of pixels. At half of its size a blur takes an eighth of the work.
// It stays at least twelve pixels wide there. With a narrower one, the edges of small shapes that lie on each other would show.
export const less = (blur) => 2 ** -Math.max(0, Math.floor(Math.log2(blur / 12)));

// The steps that blur a group along the way that it has come since the last frame. Each draws it from one canvas to the same
// place on another one. back leads from where the group is now to where it was, and far is how far that is. The group is mixed
// with a copy of itself half of the way back, then the result with a copy of that a quarter of the way back, and so on, until
// two copies are less than two pixels apart.
function steps({ from: [x, y], at, k: scale, t, back, far, box }) {
  // If all of it moves in the same direction, nobody can see next to a long blur that the picture was made smaller for it.
  const [left, top, W, H] = at.map((v) => v * scale),
    [a, d, e, f] = [t.a, t.d, t.e, t.f].map((v) => v * scale),
    even = Math.max(Math.abs(back[0] - 1), Math.abs(back[1]), Math.abs(back[2]), Math.abs(back[3] - 1)) < 1e-6,
    times = even ? Math.min(2, Math.max(0, Math.floor(Math.log2((far * a) / 8)))) : 0,
    size = (i) => [W / 2 ** i, H / 2 ** i],
    sized = (a, b) => (on, c) => {
      c.clearRect(x, y, b[0] + 2, b[1] + 2);
      c.drawImage(on, x, y, ...a, x, y, ...b);
    },
    k = 2 ** -times,
    [w, h] = size(times).map(Math.ceil),
    map = [a * k, 0, 0, d * k, (e - left) * k, (f - top) * k],
    [x0, y0, x1, y1] = [...moved(map, box.slice(0, 2)), ...moved(map, box.slice(2))],
    cut = x0 < 0 || y0 < 0 || x1 > w || y1 > h,
    out = 4 * (w + h),
    seen = framing([x0 < 0 ? 0 : -out, y0 < 0 ? 0 : -out, x1 > w ? w : w + out, y1 > h ? h : h + out]),
    all = Array.from({ length: times }, (_, i) => sized(size(i), size(i + 1)));
  let step = mul(map, mul(back, undo(map)));
  // An even number of steps ends on the canvas on which it began.
  for (let long = far * a * k; long > 2 || (all.length + !!times) % 2; long /= 2) {
    const m = (step = half(step));
    all.push((on, c) => {
      const draw = () => c.drawImage(on, x, y, w, h, 0, 0, w, h);
      c.save();
      c.translate(x, y);
      c.clearRect(0, 0, w + 2, h + 2);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      c.globalAlpha = 0.5;
      c.globalCompositeOperation = "lighter";
      draw();
      // Where the picture was cut off at the edge of the canvas, it goes on in the same way.
      if (cut) {
        c.save();
        c.beginPath();
        c.rect(0, 0, w, h);
        seen.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...moved(m, p)));
        c.closePath();
        c.clip("evenodd");
        draw();
        c.restore();
      }
      c.transform(...m);
      draw();
      c.restore();
    });
  }
  if (times) all.push(sized(size(times), [W, H]));
  return all;
}

export class Sheets {
  pages = new Map();
  small = [];
  deep = 0; // how many pictures are being drawn, because a color in one can come from another one
  clear() {
    for (const c of [...this.pages.values(), this.small, this.other, this.table].flat()) if (c) drop(c.canvas);
    this.pages.clear();
    this.small = [];
    this.other = this.table = null;
  }
  // Draws a picture of these marks on a canvas. Chrome draws one with groups or shadows on another canvas first.
  paint(ctx, marks, draw) {
    const { width: w, height: h } = ctx.canvas,
      c = chrome && marks.some((m) => m.lift || m.m === "layer") ? fit((this.table ??= make()), up(w), up(h)) : ctx;
    this.deep = 0;
    wipe(c, marks);
    draw(c);
    if (c === ctx) return;
    wipe(ctx, []);
    ctx.drawImage(c.canvas, 0, 0, w, h, 0, 0, w, h);
  }
  // The pixels that a box covers: [x, y, width, height]. It is null if none of them can be seen. What is up to beyond outside of
  // the canvas is drawn too, because its blur can be seen.
  area(ctx, box, within, beyond) {
    const { a, d, e, f } = ctx.getTransform(),
      [X, Y, W, H] = within ?? [0, 0, ctx.canvas.width, ctx.canvas.height],
      [x0, y0, x1, y1] = [Math.floor(box[0] * a + e), Math.floor(box[1] * d + f), Math.ceil(box[2] * a + e), Math.ceil(box[3] * d + f)],
      more = Math.ceil(beyond * a),
      x = Math.max(X - more, x0),
      y = Math.max(Y - more, y0);
    return Math.min(X + W, x1) > Math.max(X, x0) && Math.min(Y + H, y1) > Math.max(Y, y0) ? [x, y, Math.min(X + W + more, x1) - x, Math.min(Y + H + more, y1) - y] : null;
  }
  // Draws groups next to each other. Each has its marks in of, the pixels that it covers in at and the scale of its picture in k,
  // and draw makes the picture. level is how deep they are inside other groups.
  lay(level, ctx, groups, draw) {
    this.pack(level, ctx, groups, draw);
    this.smear(groups.filter((g) => g.far));
    // What was made smaller is blurred before it gets its size back. Safari has no filters for canvases.
    const filters = "filter" in ctx,
      soft = groups.filter((g) => g.blur > 0.2 && (g.k < 1 || !filters)),
      was = new Map(soft.map((g) => [g, { ...g }]));
    this.pack(level + " blurred", ctx, soft, (c, g) => {
      const r = g.blur * g.t.a * g.k,
        { on, from, at, k } = was.get(g),
        size = at.slice(2).map((v) => v * k);
      g.blur = 0;
      c.setTransform(1, 0, 0, 1, 0, 0);
      if (!filters) return this.soften(c, { on, from, size }, g.from, r);
      if (r > 0.2) c.filter = `blur(${r}px)`;
      c.drawImage(on, ...from, ...size, ...g.from, ...size);
    });
  }
  // Blurs groups along the way that they have come since the last frame. All of them take each step together, from their canvas to
  // another one or back, because browsers take long to change between canvases.
  smear(groups) {
    for (const on of new Set(groups.map((g) => g.on))) {
      const pair = [on.getContext("2d"), fit((this.other ??= make()), on.width, on.height)];
      let all = groups.filter((g) => g.on === on).map(steps);
      for (let i = 0; (all = all.filter((x) => x.length > i)).length; i++) for (const x of all) x[i](pair[i % 2].canvas, pair[(i + 1) % 2]);
    }
  }
  // Copies a picture that is made smaller by half several times and then larger again. That looks almost the same as a
  // blurred one. r is the standard deviation of the blur, in pixels.
  soften(c, { on, from, size: [w, h] }, to, r) {
    // The blur after a number of steps, if the smallest pixels are made with bilinear filtering
    const after = (n) => 0.553 * Math.sqrt(4 ** n - 1);
    let n = 1;
    while (after(n + 1) <= r) n++;
    // The first step doesn't have to be a half, so that every radius is possible.
    const k = Math.max(0.5, r / after(n)),
      size = (i) => [w / k / 2 ** i, h / k / 2 ** i],
      copy = (i, on, from, wide) => {
        const [W, H] = size(i),
          c = fit((this.small[i] ??= make()), Math.ceil(W) + 2, Math.ceil(H) + 2);
        c.clearRect(0, 0, c.canvas.width, c.canvas.height);
        c.drawImage(on, ...from, ...wide, 0, 0, W, H);
        return [c.canvas, [0, 0], [W, H]];
      };
    let p = [on, from, [w, h]];
    for (let i = 0; i <= n; i++) p = copy(i, ...p);
    for (let i = n; i-- > 0; ) p = copy(i, ...p);
    c.drawImage(p[0], ...p[1], ...p[2], ...to, w, h);
  }
  pack(level, ctx, groups, draw) {
    const t = ctx.getTransform(),
      key = `${this.deep}/${level}`,
      pages = this.pages.get(key) ?? [],
      marks = groups.flatMap((g) => g.of);
    this.pages.set(key, pages);
    let c, W, H, x, y, high, n = 0;
    for (const g of [...groups].sort((a, b) => b.at[3] * b.k - a.at[3] * a.k)) {
      const { k } = g,
        [left, top] = g.at,
        [w, h] = g.at.slice(2).map((v) => Math.ceil(v * k));
      if (c && x + w > W) (x = 0), (y += high + GAP), (high = 0);
      if (!c || y + h > H || w > W) {
        c = fit((pages[n] ??= make()), up(Math.max(ctx.canvas.width, w)), up(Math.max(ctx.canvas.height, h)));
        n++;
        ({ width: W, height: H } = c.canvas);
        wipe(c, marks);
        x = y = high = 0;
      }
      high = Math.max(high, h);
      Object.assign(g, { on: c.canvas, from: [x, y], t });
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      c.setTransform(t.a * k, 0, 0, t.d * k, (t.e - left) * k + x, (t.f - top) * k + y);
      draw(c, g);
      c.restore();
      x += w + GAP;
    }
  }
  // Whether the dashes of a line in this box have to be drawn one by one. Firefox stops using the graphics chip for a canvas once it
  // has divided a line into dashes that takes up more than a quarter of it.
  apart(ctx, box) {
    const at = firefox && box && this.area(ctx, box, null, 0);
    return !!at && at[2] * at[3] > 0.15 * ctx.canvas.width * ctx.canvas.height;
  }
  // Keeps only what is under another group, or nothing if that group can't be seen. Firefox stops using the graphics chip for the
  // canvas if that group is smaller than what it cuts.
  cut(c, by) {
    c.save();
    c.globalCompositeOperation = "destination-in";
    if (by) this.put(c, by, { alpha: 1 });
    else c.setTransform(1, 0, 0, 1, 0, 0), c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.restore();
  }
  // Adds a group to its film, which has the place and the size of the page (see shutter.js). k is how much of the film it takes
  // over. From then on, the film is what the group looks like.
  expose([left, top, width, height], g, film, k) {
    // With 8 bits for each color, many faint pictures don't add up to the right color.
    const c = (film.on ??= make({ colorType: "float16" })),
      [w, h] = g.at.slice(2),
      [x, y] = [g.at[0] - left, g.at[1] - top];
    if (c.canvas.width !== width || c.canvas.height !== height) Object.assign(c.canvas, { width, height }), (k = 1);
    if (k) {
      c.globalAlpha = k;
      c.globalCompositeOperation = "destination-out";
      c.fillRect(0, 0, width, height);
      c.globalCompositeOperation = "lighter";
      c.drawImage(g.on, ...g.from, w * g.k, h * g.k, x, y, w, h);
    }
    Object.assign(g, { on: c.canvas, from: [x, y], k: 1 });
  }
  // Copies an image of marks that stand still to its place (see stills.js). less is the scale of the picture that it goes to.
  copy(ctx, { on, at }, less = 1) {
    if (!on) return;
    const { e, f } = ctx.getTransform(),
      [x, y, w, h] = at;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(on, 0, 0, w, h, x * less + e, y * less + f, w * less, h * less);
    ctx.restore();
  }
  // Copies a group to its place.
  put(ctx, { on, from, at: [x, y, w, h], t, blur, k: scale = 1 }, { alpha, shadow }) {
    const now = ctx.getTransform(),
      k = now.a,
      less = k / t.a;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    if (shadow) Object.assign(ctx, { shadowColor: shadow.color, shadowBlur: 2 * shadow.blur * k, shadowOffsetX: shadow.x * k, shadowOffsetY: shadow.y * k });
    if (blur > 0.2 && "filter" in ctx) ctx.filter = `blur(${blur * k}px)`;
    // A group that is inside another one goes to the place where that one was drawn.
    ctx.drawImage(on, ...from, w * scale, h * scale, (x - t.e) * less + now.e, (y - t.f) * less + now.f, w * less, h * less);
    ctx.restore();
  }
}
