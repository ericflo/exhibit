// Helpers that the tests share.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as program from "../src/lang/program.js";
import { flatten } from "../src/lang/run.js";
import { prove } from "../src/lang/prove.js";
import { texts as textsIn } from "../src/node/photos.js";

export const root = new URL("..", import.meta.url).pathname;
export const { Fault } = program;
// The files that a program reads are those in the folder of the programs, unless a test gives others.
const files = textsIn(join(root, "programs"));
export const compile = (src, options) => program.compile(src, { files, ...options });
export { flatten, prove };

// The marks that a program draws at time t.
export function marks(src, t = 0) {
  const p = compile(src);
  p.frame();
  p.R.clock = t;
  return flatten(p.frame());
}
// The text that a program shows. An expression on its own is shown as text.
export const says = (src, t) =>
  marks(src, t)
    .filter((m) => m.m === "text")
    .map((m) => m.s)
    .join(" ");
// The value of an expression after some definitions, as text.
export const worth = (expr, defs = "") => says(`${defs}\n"{${expr}}"`);
// The error of a program. Anything that isn't a Fault is a crash.
export function wrong(src, t) {
  try {
    marks(src, t);
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    return { message: e.message, hint: e.hint || "", at: e.span ? src.slice(...e.span) : null };
  }
  return null;
}
// Lets a program make each picture anew that it would otherwise keep from the frame before
export function forgetful(p) {
  p.R.memory = () => () => ({ made: null, keep: (made) => made });
  p.rebuild();
  return p;
}
// A copy of a picture, of which nothing has been kept. What stands in it several times is the same picture there as well.
export function fresh(pic, done = new Map()) {
  if (!pic || typeof pic !== "object" || !(Array.isArray(pic) || Object.getPrototypeOf(pic) === Object.prototype)) return pic;
  let copy = done.get(pic);
  if (copy) return copy;
  done.set(pic, (copy = Array.isArray(pic) ? [] : {}));
  for (const k in pic) copy[k] = fresh(pic[k], done);
  return copy;
}
// Freezes marks, so that writing to one is an error. There can be a million points in them, which would take too long.
export function frozen(x) {
  if (!x || typeof x !== "object" || Object.isFrozen(x) || ArrayBuffer.isView(x) || x instanceof Map) return x;
  Object.freeze(x);
  if (!Array.isArray(x?.[0])) for (const k in x) frozen(x[k]);
  return x;
}
// The first difference between two lists of marks, or null. Rounding errors don't count: a picture that has moved keeps its marks, and
// a fresh one computes them for its place.
export function difference(a, b, at = "") {
  if (a === b || (a !== a && b !== b)) return null;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? null : `${at}: ${a} and ${b}`;
  if (typeof a === "function" && typeof b === "function") return null;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || a.length !== b.length) return `${at}: ${JSON.stringify(a)?.slice(0, 80)} and ${JSON.stringify(b)?.slice(0, 80)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const found = difference(a[k], b[k], `${at}.${k}`);
    if (found) return found;
  }
  return null;
}
export const claims = (src, options) => [...prove(compile(src, options)).values()];

export function programs(dir = join(root, "programs"), at = "") {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((f) => (f.isDirectory() ? programs(join(dir, f.name), at + f.name + "/") : f.name.endsWith(".exhibit") ? [[at + f.name.slice(0, -8), readFileSync(join(dir, f.name), "utf8")]] : []))
    .sort((a, b) => a[0].localeCompare(b[0]));
}
export const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by;

// A film that has been compiled, with the moment of each word, and what it shows at a moment
export function film(src) {
  const p = compile(src);
  p.frame();
  const { plan } = p.film;
  const word = (w) => {
    for (const s of plan.shots) for (const [k, x] of s.words.entries()) if (x.replace(/\W/g, "") === w) return s.start + s.times[k][0];
    throw new Error(`${w} isn’t said`);
  };
  const look = (t) => ((p.R.clock = t), flatten(p.frame()));
  return { p, plan, word, look, start: (i) => plan.shots[i].start };
}
export const all = (marks) => marks.flatMap((m) => (m.m === "layer" ? all(m.of).map((x) => ({ ...x, alpha: x.alpha * m.alpha })) : [m]));
export const seen = (marks) => all(marks).filter((m) => m.alpha > 0.01);
export const texts = (marks) => seen(marks).filter((m) => m.m === "text" && !m.said).map((m) => m.s);
