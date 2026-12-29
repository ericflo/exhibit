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
export const claims = (src) => [...prove(compile(src)).values()];

export function programs(dir = join(root, "programs"), at = "") {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((f) => (f.isDirectory() ? programs(join(dir, f.name), at + f.name + "/") : f.name.endsWith(".exhibit") ? [[at + f.name.slice(0, -8), readFileSync(join(dir, f.name), "utf8")]] : []))
    .sort((a, b) => a[0].localeCompare(b[0]));
}
export const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by;
