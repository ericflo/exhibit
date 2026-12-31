// Marks that are drawn as one picture before they get to the canvas: a group that fades, casts a shadow, is blurred or
// has a mask.
//
// All groups of a picture are drawn first, next to each other on a few large canvases, and then copied to their places.
// With one canvas that is used again for each group, Safari copies the whole canvas every time: 60 groups took it 360 ms,
// and now they take 5.
const GAP = 2;
// Gives back the memory of a canvas. A browser only does that when it collects its garbage, which can take long, and
// hundreds of canvases can be too much for a phone until then.
export const drop = (canvas) => {
  canvas.width = canvas.height = 0;
};
const make = () => (typeof document === "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas")).getContext("2d");
// Chrome often draws a picture with shadows in several parts, and finds the edges of a part with 16-bit numbers. They are
// off by a fraction of a pixel, which leaves faint lines, unless the width and the height of the canvas are powers of two.
const up = (n) => (chrome ? 2 ** Math.ceil(Math.log2(Math.max(64, n))) : Math.max(64, n));
const chrome = typeof navigator !== "undefined" && navigator.userAgentData?.brands.some((b) => b.brand === "Chromium");
const fit = (c, w, h) => {
  const { canvas } = c;
  if (canvas.width < w || canvas.height < h) (canvas.width = Math.max(w, canvas.width)), (canvas.height = Math.max(h, canvas.height));
  return c;
};

export class Sheets {
  pages = new Map();
  small = [];
  deep = 0; // how many pictures are being drawn, because a color in one can come from another one
  // In Chrome a picture with groups or shadows is drawn on this canvas, and show copies it.
  desk(ctx, marks) {
    this.deep = 0;
    if (!chrome || !marks.some((m) => m.lift || m.m === "layer")) return ctx;
    const { width, height } = ctx.canvas;
    return fit((this.table ??= make()), up(width), up(height));
  }
  show(ctx, desk) {
    const { width: w, height: h } = ctx.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(desk.canvas, 0, 0, w, h, 0, 0, w, h);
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
  // Draws groups next to each other. Each has the pixels that it covers in at, and draw makes the picture. level is how
  // deep they are inside other groups.
  lay(level, ctx, groups, draw) {
    this.pack(level, ctx, groups, draw);
    // Safari has no filters for canvases.
    if ("filter" in ctx) return;
    const soft = groups.filter((g) => g.blur > 0.2),
      was = new Map(soft.map((g) => [g, { ...g }]));
    this.pack(level + " blurred", ctx, soft, (c, g) => this.soften(c, was.get(g), g.from, g.blur * g.t.a));
  }
  // Copies a picture that is made smaller by half several times and then larger again. That looks almost the same as a
  // blurred one. r is the standard deviation of the blur, in pixels.
  soften(c, { on, from, at: [, , w, h] }, to, r) {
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
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(p[0], ...p[1], ...p[2], ...to, w, h);
  }
  pack(level, ctx, groups, draw) {
    const t = ctx.getTransform(),
      key = `${this.deep}/${level}`,
      pages = this.pages.get(key) ?? [];
    this.pages.set(key, pages);
    let c, W, H, x, y, high, n = 0;
    for (const g of [...groups].sort((a, b) => b.at[3] - a.at[3])) {
      const [left, top, w, h] = g.at;
      if (c && x + w > W) (x = 0), (y += high + GAP), (high = 0);
      if (!c || y + h > H || w > W) {
        c = fit((pages[n] ??= make()), up(Math.max(ctx.canvas.width, w)), up(Math.max(ctx.canvas.height, h)));
        n++;
        ({ width: W, height: H } = c.canvas);
        c.clearRect(0, 0, W, H);
        x = y = high = 0;
      }
      high = Math.max(high, h);
      Object.assign(g, { on: c.canvas, from: [x, y], t });
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      c.setTransform(t.a, 0, 0, t.d, t.e + x - left, t.f + y - top);
      draw(c, g);
      c.restore();
      x += w + GAP;
    }
  }
  // Keeps only what is inside of a shape, or what a pattern lets through.
  keep(c, style, draw) {
    c.save();
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = style;
    c.beginPath();
    draw(c);
    c.fill();
    c.restore();
  }
  // Keeps only what is under another group, or nothing if that group can't be seen.
  cut(c, by) {
    c.save();
    c.globalCompositeOperation = "destination-in";
    if (by) this.put(c, by, { alpha: 1 });
    else c.setTransform(1, 0, 0, 1, 0, 0), c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.restore();
  }
  // Copies a group to its place.
  put(ctx, { on, from, at: [x, y, w, h], t, blur }, { alpha, shadow }) {
    const now = ctx.getTransform(),
      k = now.a;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    if (shadow) Object.assign(ctx, { shadowColor: shadow.color, shadowBlur: 2 * shadow.blur * k, shadowOffsetX: shadow.x * k, shadowOffsetY: shadow.y * k });
    if (blur > 0.2 && "filter" in ctx) ctx.filter = `blur(${blur * k}px)`;
    // A group that is inside another one goes to the place where that one was drawn.
    ctx.drawImage(on, ...from, w, h, x + now.e - t.e, y + now.f - t.f, w, h);
    ctx.restore();
  }
}
