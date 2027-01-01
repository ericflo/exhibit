// Helpers that the tests share.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { compile, Fault } from "../src/lang/program.js";
import { flatten } from "../src/lang/run.js";
import { prove } from "../src/lang/prove.js";

export { compile, Fault, flatten, prove };
export const root = new URL("..", import.meta.url).pathname;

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
// Freezes marks, so that writing to one is an error. There can be a million points in them, which would take too long.
export function frozen(x) {
  if (!x || typeof x !== "object" || Object.isFrozen(x) || ArrayBuffer.isView(x) || x instanceof Map) return x;
  Object.freeze(x);
  if (!Array.isArray(x?.[0])) for (const k in x) frozen(x[k]);
  return x;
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
