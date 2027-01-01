// Draws a picture as an image, so that a shader can read its colors (see sample in std.js).
import { ID, room, WHENCE } from "../lang/run.js";
import { sight } from "../lang/space.js";
import { Camera, drawMarks } from "./draw.js";

const MOST = 4096;
// The marks of a picture that can be read. Pictures with the same key look the same.
const known = new WeakMap();
export function look(pic, photos) {
  let found = known.get(pic);
  if (!found || found.photos !== (photos?.count ?? 0)) {
    const marks = sight(pic, new Camera()).marks.filter((m) => !["gpu", "sound", "frame", "paper", "spot"].includes(m.m));
    known.set(pic, (found = { marks, photos: photos?.count ?? 0, key: `${nameOf(marks, photos)}/${photos?.count ?? 0}` }));
  }
  return found;
}
// density is the number of pixels for each unit of the picture. make returns an empty canvas. The result has the
// place of the image: the coordinates of its upper left corner, and 1 over its width and its height.
export function drawn({ marks }, density, { theme, tone, tones, sheets, photos, unit }, make) {
  const [one] = marks,
    photo = marks.length === 1 && one.paint?.image && one.alpha === 1 && !one.lift && photos.get(one.paint.image);
  if (photo) {
    // A photo on its own doesn't have to be drawn first. One whose pixels are numbers is never made smaller.
    const { m, sharp, box: [x0, y0, x1, y1] } = one.paint;
    if (!m[1] && !m[2] && Math.abs(((x1 - x0) * photo.h) / ((y1 - y0) * photo.w) - 1) < 0.01) {
      const wide = m[0] * (x1 - x0),
        tall = m[3] * (y1 - y0),
        { image, w, h } = photo.size(sharp ? 0 : photo.w / Math.abs(wide * density));
      return { image, w, h, photo: true, sharp, place: [m[0] * x0 + m[4], m[3] * y1 + m[5], 1 / wide, -1 / tall] };
    }
  }
  const b = room(marks, ID);
  if (!b) return null;
  const soft = 3 * Math.max(0, ...marks.map((m) => Math.max(m.blur ?? 0, m.lift ? 1.5 * Math.hypot(m.lift[0], m.lift[1]) : 0))),
    [x0, y0, x1, y1] = [b[0] - soft, b[1] - soft, b[2] + soft, b[3] + soft],
    k = Math.min(density, MOST / Math.max(x1 - x0, y1 - y0)),
    [w, h] = [x1 - x0, y1 - y0].map((d) => Math.max(1, Math.ceil(d * k))),
    ctx = make(w, h),
    cam = Object.assign(new Camera(), { s: k, x: -x0 * k, y: y1 * k }),
    eye = { cam, k: 1, see: [x0, y0, x1, y1] };
  drawMarks(ctx, marks, cam, { theme, sheets, unit: (unit ?? Math.min(x1 - x0, y1 - y0)) * k, dpr: 1, tone: (ctx, ...of) => tone(ctx, of, eye), tones: tones && ((all) => tones(all, eye)) });
  return { image: ctx.canvas ?? ctx, w, h, place: [x0, y1, k / w, -k / h] };
}
// A short name for an input of a shader. That of a list is computed from its numbers. The GPU gets 32 bits of each number, so
// numbers that differ after that are the same.
export function named(v, photos) {
  if (v?.m) return look(v, photos).key;
  if (v?.data) return (v.name ??= `${v.n}:${mixed(new Uint32Array(v.data.buffer))}`);
  return String(rough(v));
}
const rough = (x) => (typeof x === "number" ? Math.fround(x) : Array.isArray(x) ? x.map(rough) : x && typeof x === "object" ? JSON.stringify(x) : x);
// The same for everything that can be seen of marks. Which part of the program has drawn them doesn't matter.
const UNSEEN = new Set([...WHENCE, "i", "k"]),
  number = new Float64Array(1),
  halves = new Int32Array(number.buffer);
function nameOf(marks, photos) {
  const words = [],
    add = (x) => {
      if (typeof x === "number") (number[0] = x), words.push(halves[0], halves[1]);
      else if (typeof x === "string") for (let i = 0; i < x.length; i++) words.push(x.charCodeAt(i));
      else if (!x || typeof x !== "object") words.push(x ? 1 : 0);
      else if (Array.isArray(x)) words.push(x.length), x.forEach(add);
      else {
        for (const k in x) if (!(typeof x.m === "string" && UNSEEN.has(k))) add(k), add(k === "u" ? x.u?.map((v) => named(v, photos)) : x[k]);
        words.push(-1);
      }
    };
  add(marks);
  return `${words.length}:${mixed(words)}`;
}
// One number for many with 32 bits. Without the second step, two changed signs would cancel each other.
function mixed(words) {
  let h = 0;
  for (let i = 0; i < words.length; i++) (h = Math.imul(h ^ words[i], 16777619)), (h ^= h >>> 15);
  return h;
}
