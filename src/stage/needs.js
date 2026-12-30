// What a film needs, and when. Its images and shaders can take a while to arrive, so a film starts when those of its first
// seconds are there, and it gets the others while it plays. tools/film.mjs runs each film once to make the list.
import { look } from "./looks.js";

// The images and the shaders that some marks are drawn with
export function uses(marks, photos, found = new Set()) {
  for (const { paint, mask, of } of marks) {
    for (const by of [paint, mask]) {
      if (!by) continue;
      found.add(by.image ?? by.shader);
      by.u?.forEach((v) => v?.m && uses(look(v, photos).marks, photos, found));
    }
    if (of) uses(of, photos, found);
  }
  return found;
}

// How many images are loaded and how many shaders are compiled at the same time. If there were more, the first ones would be
// as late as the last. SOON is in seconds.
const TOGETHER = 4,
  SOON = 8,
  SLICE = 30; // milliseconds
export class Needs {
  // Each item of the list is [from, to, what]: the first and the last second in which it is used, and the name of an image or
  // the number of a shader. compile(id) starts to compile a shader and returns its painting. Without beside, the page stops
  // until a shader is compiled. A film would stop with it, so there it needs all its shaders before it starts.
  constructor(list, photos, compile, beside = true) {
    const { all } = photos;
    this.beside = beside;
    this.list = [...list]
      .sort((a, b) => a[0] - b[0])
      .map(([from, to, what]) => {
        let made = null;
        return typeof what === "string"
          ? { from, to, get: () => photos.load(what), done: () => all.get(what) != null }
          : { from: beside ? from : 0, to, shader: true, get: () => (made = compile(what)), done: () => made.ready() };
      });
  }
  // Whether something is missing that the film shows between two moments
  lacks(from, to = from) {
    return this.list.some((x) => x.from <= to && x.to >= from && !here(x));
  }
  // Asks for what comes after a moment. What the film has already passed comes last. A driver that compiles a shader can hold
  // up a frame or two, so while the film plays, those that are needed later are compiled one by one.
  load(now, playing) {
    if (this.whole) return;
    const left = this.list.filter((x) => !here(x));
    this.whole = !left.length;
    for (const shader of [false, true]) {
      const mine = left.filter((x) => !!x.shader === shader),
        next = mine.filter((x) => !x.asked).sort((a, b) => (a.to < now) - (b.to < now));
      if (shader && !this.beside) {
        const end = performance.now() + SLICE;
        for (const x of next) {
          x.asked = true;
          x.get();
          if (here(x) && performance.now() > end) break;
        }
        continue;
      }
      let busy = mine.length - next.length;
      for (const x of next) {
        if (busy >= (shader && playing && !(x.from < now + SOON && x.to >= now) ? 1 : TOGETHER)) break;
        x.asked = true;
        x.get();
        busy++;
      }
    }
  }
}
const here = (x) => (x.here ||= !!x.asked && x.done());
