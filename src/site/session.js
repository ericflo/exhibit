// A session with the command line tool, recorded during the build. The commands are run, and the page shows what
// they print.
import { execFileSync } from "node:child_process";
import { mkdtempSync, copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { program } from "./html.js";

const tool = resolve("dist/exhibit.mjs");
export function run(dir, line) {
  const args = line.match(/"[^"]*"|\S+/g).map((x) => x.replace(/^"|"$/g, "")).slice(2);
  try {
    return { line, out: execFileSync("node", [tool, ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd(), ok: true };
  } catch (e) {
    return { line, out: (e.stdout + e.stderr).trimEnd(), ok: false };
  }
}
export function session() {
  const dir = mkdtempSync(join(tmpdir(), "exhibit-"));
  const file = join(dir, "jump.exhibit");
  const good = program("jump").src;
  const bad = good.replace("1.6m/s²", "1.6m/s");
  if (bad === good) throw new Error("The jump has no mistake to make.");
  const steps = [];
  writeFileSync(file, bad + "\n");
  steps.push(run(dir, "node exhibit.mjs check jump.exhibit"));
  if (steps[0].ok) throw new Error("The mistake was not caught.");
  writeFileSync(file, good + "\n");
  steps.push(run(dir, "node exhibit.mjs check jump.exhibit"));
  steps.push(run(dir, "node exhibit.mjs prove jump.exhibit --json"));
  steps.push(run(dir, 'node exhibit.mjs draw jump.exhibit jump.png --at 9 --size 1600x900 --paper "#050507"'));
  if (steps.slice(1).some((s) => !s.ok)) throw new Error(steps.map((s) => s.out).join("\n"));
  copyFileSync(join(dir, "jump.png"), "dist/jump.png");
  rmSync(dir, { recursive: true });
  return steps;
}
export const sizes = () => ({
  llms: Math.round(readFileSync("dist/llms.txt").length / 1024),
});
