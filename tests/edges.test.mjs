// Values and pictures at the edge of what can be computed: infinite coordinates, empty and very long ranges, sizes of
// zero, and the limits for one picture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { retype } from "../src/lang/lex.js";
import { Grab } from "../src/stage/grab.js";
import { Painting } from "../src/stage/painter.js";
import { polar } from "../src/lang/space.js";
import { Ray, bent } from "../src/stage/ray.js";
import { Soft } from "../src/stage/soft.js";
import { picture } from "../src/node/picture.js";
import { compile, flatten, marks, near, root, worth, wrong } from "./help.mjs";

const lines = (src, t) => marks(src, t).filter((m) => m.m === "path");

test("a mark at an infinite or undefined point isn't drawn, and the others are", () => {
  for (const at of ["1/0", "-1/0", "√(-1)", "0/0", "ln(0)"]) {
    const got = marks(`dot((${at}, 0))\ncircle(1).at(0, ${at})\n"lost".at(${at}, 1)\ndot((1, 1))`);
    assert.deepEqual(got.map((m) => [m.m, m.p]), [["dot", [1, 1]]], at);
    assert.equal(got.lost.size, 3, at);
  }
  assert.equal(marks("dot((1, 1))").lost?.size ?? 0, 0);
});
test("a line stops where it has no value, and goes on after it", () => {
  const halves = lines("curve(t => (t, 1/t), -1..1 by 0.5)");
  assert.deepEqual(halves.map((m) => m.pts), [[[-1, -1], [-0.5, -2]], [[0.5, 2], [1, 1]]]);
  assert.notEqual(halves[0].k, halves[1].k, "each part has a name of its own");
  const root = lines("curve(t => (t, √t), -1..1)");
  assert.ok(root.length === 1 && root[0].pts[0][0] < 0.01 && root[0].pts.every((p) => p.every(Number.isFinite)));
});
test("plot and curve with “by” use those points only", () => {
  const xs = (src) => lines(src).at(-1).pts.map((p) => +p[0].toFixed(9));
  assert.deepEqual(xs("plot(x => x², 0..3 by 1)"), [0, 1, 2, 3]);
  assert.deepEqual(xs("plot(x => x², 0cm..1cm by 0.25cm)").length, 5);
  assert.deepEqual(xs("curve(t => (t, t²), 0..2 by 0.5)"), [0, 0.5, 1, 1.5, 2]);
  assert.ok(xs("plot(x => x², 0..3)").length > 20);
});
test("a scale of 0 makes a picture disappear", () => {
  const got = marks('scale({ circle(1); "text"; line((0, 0), (1, 1)) }, 0)\ndot((1, 1))');
  for (const m of got.slice(0, -1)) assert.ok(m.r === 0 || m.size === 0 || m.pts?.every((p) => p[0] === 0 && p[1] === 0), JSON.stringify(m));
  assert.equal(got.at(-1).p[0], 1);
});
test("item numbers are whole", () => {
  assert.equal(worth("[4, 5][2]"), "5");
  assert.equal(worth("[4, 5][0.1 * 20]"), "5"); // a rounding error doesn't matter
  assert.equal(wrong('"{[4, 5][1.4]}"').message, "Items have whole numbers, so there is no item 1.4.");
  assert.equal(wrong('"{[4, 5][0/0]}"').message, "The number of this item is undefined.");
});
test("patterns fit the length of a list", () => {
  assert.equal(worth('"{a.count} {b}"', "[...a, b] = [3, 4, 5]"), "2 5");
  assert.equal(worth('"{a} {m.count} {z}"', "[a, ...m, z] = [1..9]"), "1 7 9");
  assert.match(wrong('[a, b] = [1, 2, 3]\n"{a}"').message, /list of 2 items, and this one has 3/);
  assert.match(wrong("line(p, q) for [p, q] in [[(0, 0), (1, 1)], [(2, 0)]]").message, /list of 2 items, and this one has 1/);
});
test("one picture has a limited number of calls and parts", () => {
  // It has a list as an input, so it doesn't remember its results.
  const e = wrong('fib(xs, n) = if n < 2 then xs[n + 1] else fib(xs, n - 1) + fib(xs, n - 2)\n"{fib([0, 1], 60)}"');
  assert.match(e.message, /^fib was called more than 100 million times for one picture\.$/);
  assert.match(wrong("dot((k, j)) for k in 1..3000 for j in 1..3000").message, /more than 3 million parts/);
  assert.match(wrong("dot((k, 0)) for k in 1..10^9").message, /This range has 1,000,000,000 numbers in it/);
  assert.match(wrong('f(n) = if n == 0 then 0 else 1 + f(n - 1)\n"{f(100000)}"').message, /^f calls itself too many times/);
});

// ---- loops in a pixel
const soft = new Soft();
function red(src) {
  const p = compile(src);
  p.R.aspect = 1;
  const mark = flatten(p.frame()).find((m) => m.m === "gpu"),
    to = soft.target(2, 2);
  new Painting(p, mark.shader, soft).look(mark, p.R, to);
  const [r] = soft.read(to, 0, 0, 1, 1);
  soft.free(to);
  return r;
}
test("a fill is computed at double resolution if it has edges", () => {
  const fine = (fill) => {
    const p = compile(`t = 0..\n${fill}\nrect(4, 4).fill(f)`);
    return new Painting(p, p.shaders.length - 1, soft).fine;
  };
  assert.equal(fine("f(p) = mix(#navy, #coral, p.y)"), false);
  assert.equal(fine("f(p) = if p.y > 0 then #navy else #coral"), true);
  assert.equal(fine("f(p) = { h = sin(p.x); k = 2 * h; mix(#navy, #coral, if k < p.y then 0 else p.x) }"), true);
  // A condition that only depends on the time is the same for all points.
  assert.equal(fine("f(p) = mix(#navy, if t > 1 then #coral else #gold, p.y)"), false);
  assert.equal(fine("f(p) = mix(#navy, if t > 1 then { k = p.x²; mix(#coral, #navy, k) } else #gold, p.y)"), false);
  assert.equal(fine("f(p) = #coral * sum(sin(k * p.x) for k in 1..round(t))"), false);
});
test("a range in a pixel has the same numbers as anywhere else", () => {
  const T = [
    ["sum(k for k in 10..1 by -1) / 110", 0.5],
    ["sum(k for k in 1..10) / 110", 0.5],
    ["sum(k for k in 0..1 by 0.1) / 11", 0.5],
    ["0.5 + sum(k for k in 1..0.5)", 0.5],
    ["sum(a * b for a in 1..3, b in a..1 by -1) / 100", 0.25],
    ["sum(1 / k² for k in 1..9999) / 2", 0.8224],
  ];
  for (const [expr, want] of T) assert.ok(near(red(`paint(p => rgb(${expr}, 0, 0))`), want, 1e-3), expr);
  assert.ok(near(red("n = 0\npaint(p => rgb(1 + sum(k for k in 1..n), 0, 0))"), 1));
});
test("spring is exactly 0 until it starts and 1 when it is over, also in a pixel", () => {
  for (const [k, want] of [["-1", "0"], ["0", "0"], ["1", "1"], ["2", "1"]]) assert.equal(worth(`spring(${k}) == ${want}`), "yes", k);
  assert.equal(worth("spring(0.5)"), "1.09");
  // The color of a pixel is at most 1, so this shows a half of it.
  for (const [k, want] of [[-1, 0], [0, 0], [0.2, 0.3529], [0.5, 0.5438], [0.7, 0.5401], [1, 0.5], [2, 0.5]]) assert.ok(near(red(`k = ${k}\npaint(p => rgb(spring(k + 0 * p.x) / 2, 0, 0))`), want, 2e-4), `${k}`);
});
test("a pixel that takes more than 10,000 rounds is black", () => {
  const e = wrong("paint(p => rgb(sum(1 for k in 1..20000), 0, 0))");
  assert.equal(`${e.message} ${e.hint}`, "This loop would run 20,000 times for every pixel. The limit is 10,000.");
  assert.equal(red("n = 20000\npaint(p => rgb(1 + sum(1 for k in 1..n), 0, 0))"), 0);
  const f = "f(n) = if n == 0 then 1 else f(n - 1)\n";
  assert.equal(red(f + "paint(p => rgb(f(9000), 0, 0))"), 1);
  assert.equal(red(f + "paint(p => mix(#navy, #gold, f(20000)))"), 0);
});

// ---- on a page
test("what turns is in view at each angle", () => {
  // The darkest place in the outermost pixels of a square picture, for a dial that goes around, forwards and backwards
  const edge = (src, k) => {
    const p = compile(src);
    p.frame();
    const [id] = p.R.dials.keys();
    p.R.hold(id, k);
    const { px } = picture(p, { width: 60, height: 60, at: 0 }).canvas;
    return Math.min(...Array.from({ length: 60 }, (_, i) => [i, 59 - i, 60 * i, 60 * i + 59].map((at) => px[3 * at])).flat());
  };
  for (const src of ["square(2).spin(0..360°)", "square(2).spin(360°..0°)", "line((0, 0), (1, 0)).spin(0..360°)", "square(3).raised(1).seen(from: turn((0, -9, 4), 0..360°))"])
    for (const k of [0, 0.125, 0.3, 0.625, 0.8]) assert.ok(edge(src, k) > 0.9, `${src} at ${k}`);
});
test("a light path is bent only where something bends it", () => {
  const path = (f) => Array.from({ length: 40 }, (_, i) => [i / 10, f(i / 10), 1]);
  assert.equal(bent(path((x) => 2 * x + 1)), false);
  assert.equal(bent(path((x) => 1 / (1 + x))), true);
  assert.equal(bent([[0, 0, 0], [1, 0, 0]]), false);
});
test("the camera never jumps, even if a question is closed or the next one is asked while it moves", () => {
  const cam = { from: [0, 2, -16], to: [0, 0, 0], zoom: 1 },
    home = polar(cam.from, cam.to);
  const journey = (k) => ({ marks: [], points: Array.from({ length: 80 }, (_, i) => [k * Math.sin(i / 25), 2 - i / 30, i / 2 - 16]) });
  let was = home;
  const run = (ray, frames) => {
    for (let i = 0; i < frames; i++) {
      const now = ray.camera;
      now.forEach((x, k) => assert.ok(Math.abs(x - was[k]) < [0.08, 0.08, 0.35][k], `it jumped from ${was} to ${now}`));
      was = now;
      ray.step(1 / 60);
    }
  };
  const one = new Ray(journey(3), cam, home);
  run(one, 30);
  one.leave();
  run(one, 20);
  const two = new Ray(journey(-4), cam, one.home, one.camera);
  run(two, 140);
  assert.ok(two.camera.every((x, k) => near(x, two.goal[k])), "it didn't arrive");
  two.leave();
  run(two, 80);
  assert.ok(two.over);
  assert.ok(two.camera.every((x, k) => near(x, home[k])), "it didn't come back");
});
test("a pulled branch changes the tree, and the tree stays together", () => {
  const src = readFileSync(join(root, "programs/tree.exhibit"), "utf8").trimEnd(),
    s = 100; // pixels per unit
  const trunk = src.split("\n").find((l) => l.includes("line((0, 0), tip)"));
  assert.ok(trunk);
  for (const branch of [0, 1, 40])
    for (const [dx, dy] of [[40, 0], [0, 30], [-30, -20]]) {
      const program = compile(src);
      let numbers;
      const stage = { program, get R() { return program.R; }, cam: { s, yaw: 0, pitch: 0, from: (x, y) => [x / s, y / s] }, onNumbers: (m) => (numbers = m) };
      program.frame();
      stage.marks = flatten(program.frame());
      const m = stage.marks.filter((m) => m.m === "path")[branch],
        [a, b] = m.pts,
        x = ((a[0] + b[0]) / 2) * s,
        y = ((a[1] + b[1]) / 2) * s;
      const g = new Grab(stage, m, x, y);
      for (let i = 1; i <= 10; i++) g.drag(x + (dx * i) / 10, y + (dy * i) / 10);
      const [u, v] = g.where(),
        off = Math.hypot(u * s - x - dx, v * s - y - dy);
      assert.ok(off < 1, `branch ${branch} by (${dx}, ${dy}) is ${off.toFixed(1)} pixels away from the pointer`);
      assert.ok(retype(src, numbers).includes(trunk), "the trunk still starts at the ground");
    }
});
