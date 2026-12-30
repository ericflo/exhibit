// Pictures from files. Each file is loaded once and kept in smaller sizes too, because a large photo that is drawn
// small in one step gets jagged.
import { mul } from "../lang/run.js";

export class Photo {
  // shrink(image, w, h) makes a smaller copy of an image.
  constructor(image, w, h, shrink) {
    Object.assign(this, { w, h, shrink, sizes: [{ image, w, h }] });
  }
  // The copy to draw, if there are this many pixels of the image for each pixel of the screen. It has between 1.4 and 2 of them. An
  // image that has barely enough pixels is blurred when it is drawn between them, and one with far more flickers when it moves.
  size(many) {
    let n = Math.max(0, Math.floor(2 * Math.log2(many)) - 1);
    while (n && Math.min(this.w, this.h) < 4 * 2 ** (n / 2)) n--;
    return this.copy(n);
  }
  // Each copy has half as many pixels as the one before it.
  copy(n) {
    if (!this.sizes[n]) {
      const { image, w, h } = this.copy(Math.max(0, n - 2)),
        [a, b] = [w, h].map((d) => Math.max(1, Math.round(d * (n === 1 ? Math.SQRT1_2 : 0.5))));
      this.sizes[n] = { image: this.shrink(image, a, b), w: a, h: b };
    }
    return this.sizes[n];
  }
}
// The image for a photo that fills a box, and the transformation from its pixels to those of the canvas. What doesn't
// fit into the box is cut off at both ends. k is the number of pixels for each unit of the camera's coordinates. If the
// pixels of the result are sharp, it has to be drawn without smoothing.
export function photoAt(photo, { box: [x0, y0, x1, y1], m, sharp }, cam, k) {
  const [w, h] = [x1 - x0, y1 - y0],
    scale = Math.hypot(m[0], m[1]) * cam.s * k,
    most = 1 / (Math.max(w / photo.w, h / photo.h) * scale),
    large = sharp && most < 1,
    copy = photo.size(most),
    // The edge of the box is in the middle of the outermost pixels, since nothing can be mixed in from beyond them.
    edge = large ? 0 : 1,
    s = Math.max(w / Math.max(1, copy.w - edge), h / Math.max(1, copy.h - edge)),
    q = mul(m, [s, 0, 0, -s, (x0 + x1 - s * copy.w) / 2, (y0 + y1 + s * copy.h) / 2]);
  return { image: copy.image, sharp: large, map: { a: cam.s * q[0], b: -cam.s * q[1], c: cam.s * q[2], d: -cam.s * q[3], e: cam.x + cam.s * q[4], f: cam.y - cam.s * q[5] } };
}
// For the browser. base is the address that the names of files are relative to, and arrived is called for each file.
export class Photos {
  all = new Map();
  coming = new Map();
  count = 0; // how many files have arrived
  constructor(base, arrived) {
    Object.assign(this, { base, arrived });
  }
  // Returns the photo, null while it is loading, or false if there is none.
  get(file) {
    if (!this.all.has(file)) this.load(file);
    return this.all.get(file);
  }
  // Returns when the file is there, or when it is clear that there is none.
  load(file) {
    if (!this.coming.has(file)) {
      this.all.set(file, null);
      const image = new Image(),
        come = new Promise((loaded) => {
          image.onload = () => loaded(true);
          image.onerror = () => loaded(false);
        });
      image.crossOrigin = "anonymous";
      image.src = globalThis.EXHIBIT_PARTS?.files[file] ?? new URL(file, new URL(this.base || ".", document.baseURI));
      // The pixels are unpacked now, because this would hold up the first frame that shows a large picture. An SVG file
      // without a size can't be unpacked.
      this.coming.set(file, come.then(async (is) => {
        if (is) await image.decode?.().catch(() => {});
        const pixels = is && ((await globalThis.createImageBitmap?.(image, { premultiplyAlpha: "premultiply" }).catch(() => {})) ?? image);
        this.all.set(file, is && new Photo(pixels, image.naturalWidth, image.naturalHeight, shrink));
        this.count++;
        this.arrived?.(file);
      }));
    }
    return this.coming.get(file);
  }
}
function shrink(image, w, h) {
  const c = document.createElement("canvas");
  (c.width = w), (c.height = h);
  const to = c.getContext("2d");
  to.imageSmoothingQuality = "medium";
  to.drawImage(image, 0, 0, w, h);
  return c;
}
