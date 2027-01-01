// All programs on the site compile, draw something at several moments, and have claims that hold.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten, programs, claims } from "./help.mjs";
import { CATALOG, QUESTIONS } from "../src/site/catalog.js";
import { SECTIONS } from "../src/lang/std.js";
import { SPECIMENS } from "../src/site/specimens.js";
import { texts } from "../src/node/photos.js";

const all = programs();
const MEANT = { square: "broken" }; // The program about the missing square contains a false claim on purpose.
for (const [name, src] of all)
  test(name, () => {
    const p = compile(src);
    p.frame();
    for (const t of [0, 0.4, 2.7, 8]) {
      p.R.clock = t;
      const m = flatten(p.frame());
      assert.ok(m.length, `nothing to see at ${t}s`);
      for (const x of m) for (const q of x.pts ?? (x.p ? [x.p] : [])) assert.ok(q.every(Number.isFinite), `a mark at ${q} at ${t}s`);
    }
    for (const v of claims(src)) assert.ok(MEANT[name] ? v.status === MEANT[name] : v.status !== "broken", v.say);
    const wide = Math.max(...src.split("\n").map((l) => l.length));
    assert.ok(wide <= 104, `a line is ${wide} letters long`);
  });
test("the catalog lists all programs", () => {
  const listed = new Set(CATALOG.flatMap(([, list]) => list.map(([id]) => id)));
  const there = new Set(all.map(([name]) => name));
  assert.deepEqual([...listed].filter((x) => !there.has(x)), []);
  // These are used in other places: on the agents page and in the examples of the first two forms.
  assert.deepEqual([...there].filter((x) => !listed.has(x)), []);
});
test("each question on the home page has a short program that answers it", () => {
  const plain = (s) => s.toLowerCase().replaceAll("’", "'");
  for (const [id, question, , answer] of QUESTIONS) {
    const src = Object.fromEntries(all)["questions/" + id];
    assert.equal(plain(src.split("\n")[0]), "-- " + plain(question));
    assert.ok(answer.length > 100, `${id} has no answer`);
    const n = src.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).length;
    assert.ok(n <= 24, `${id} has ${n} lines, which isn't short`);
  }
});
test("each library function has an example that runs", () => {
  for (const { items } of SECTIONS)
    for (const { name } of items) {
      assert.ok(SPECIMENS[name], `${name} has no specimen`);
      compile(SPECIMENS[name], { files: texts("src/site") }).frame();
    }
});
