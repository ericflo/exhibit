// Pictures from files. Each file is loaded once and kept in smaller sizes too, because a large photo that is drawn
// small in one step gets jagged.
import { mul } from "../lang/run.js";

export class Photo {
  // halve(image, w, h) makes a copy of an image with half as many pixels in each direction.
  constructor(image, w, h, halve) {
    Object.assign(this, { w, h, halve, sizes: [{ image, w, h }] });
  }
  size(n) {
    const { sizes } = this;
    while (sizes.length <= n) {
      const { image, w, h } = sizes.at(-1),
        [a, b] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
      if (a < 4 || b < 4) break;
      sizes.push({ image: this.halve(image, a, b), w: a, h: b });
    }
    return sizes[Math.min(n, sizes.length - 1)];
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
    copy = photo.size(Math.max(0, Math.floor(Math.log2(most)))),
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
        this.all.set(file, is && new Photo(pixels, image.naturalWidth, image.naturalHeight, halve));
        this.count++;
        this.arrived?.(file);
      }));
    }
    return this.coming.get(file);
  }
}
function halve(image, w, h) {
  const c = document.createElement("canvas");
  (c.width = w), (c.height = h);
  const to = c.getContext("2d");
  to.imageSmoothingQuality = "high";
  to.drawImage(image, 0, 0, w, h);
  return c;
}
