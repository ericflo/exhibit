// What drawMarks leaves out. Firefox draws a canvas with the graphics chip until something comes up that the chip can't do there, and
// then it draws that canvas without it for as long as the page is open. Other things only take time.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten } from "./help.mjs";
import "../src/node/picture.js";
import { Crowds } from "../src/stage/crowds.js";
import { Camera, drawMarks } from "../src/stage/draw.js";
import { Gpu } from "../src/stage/gl.js";
import { inRows } from "../src/stage/materials.js";

// What a canvas is asked for when a program, or a list of marks, is drawn on it
function drawn(src, sheets, close) {
  const calls = [],
    log = (name) => (...args) => void calls.push([name, ...args]),
    ctx = new Proxy({ canvas: { width: 100, height: 100 }, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, {
      get: (c, name) => c[name] ?? log(name),
      set: (c, name, v) => ((c[name] = v), calls.push([name, v]), true),
    }),
    marks = typeof src === "string" ? flatten(compile(`frame(100, 100)\n${src}`).frame()) : src;
  drawMarks(ctx, marks, Object.assign(new Camera(), { s: 1, x: 50, y: 50 }), { theme: { paper: [1, 1, 1, 1], ink: [0, 0, 0, 1] }, unit: 100, sheets, close });
  return calls;
}
// The points of the last path that was drawn
const places = (calls) => calls.slice(calls.findLastIndex(([name]) => name === "beginPath")).filter(([name]) => name === "moveTo" || name === "lineTo").map(([, x, y]) => [x, y]),
  dashed = (calls) => calls.some(([name, v]) => name === "setLineDash" && v.length);

test("the dashes of a line can be drawn one by one", () => {
  const src = "line((-40, 0), (40, 0)).pen(2).dashed(10, 5)";
  assert.ok(dashed(drawn(src)), "otherwise the browser divides the line");
  const apart = drawn(src, { apart: () => true });
  assert.ok(!dashed(apart));
  assert.deepEqual(places(apart).slice(-12).map(([x]) => +x.toFixed(6)), [10, 20, 25, 35, 40, 50, 55, 65, 70, 80, 85, 90]);
  // A circle and a closed shape end where they begin.
  for (const shape of ["circle(40).outline", "rect(80, 80, 4).outline"]) {
    const all = places(drawn(`${shape}.pen(2).dashed(7, 3)`, { apart: () => true }));
    assert.ok(all.length > 60 && all.every(([x, y]) => Math.max(Math.abs(x - 50), Math.abs(y - 50)) < 40.01), shape);
  }
});
// How far a point is from the nearest place on a line
const off = ([x, y], line) =>
  Math.min(...line.slice(1).map(([c, d], i) => {
    const [a, b] = line[i],
      [u, v] = [c - a, d - b],
      k = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1)));
    return Math.hypot(x - a - k * u, y - b - k * v);
  }));
test("a line leaves out the points that it passes anyway", () => {
  const circle = "path([polar(40, 360° * k / 1000) for k in 0..1000])",
    all = places(drawn(circle)),
    few = places(drawn(circle, undefined, 0.05));
  assert.equal(all.length, 1001);
  assert.ok(few.length < 70, `${few.length} points for a circle`);
  assert.deepEqual([few[0], few.at(-1)], [all[0], all.at(-1)]);
  // Straight lines, zigzags, curves and lines that go back the way they came
  for (let seed = 1; seed <= 60; seed++) {
    let [x, y, way] = [0, 0, 0];
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
      bend = [0, 0.02, 0.3][seed % 3],
      points = Array.from({ length: 120 }, () => {
        way += next() < 0.05 ? Math.PI * (1 + (next() - 0.5) * 0.01) : bend * (next() - 0.4);
        const d = next() < 0.1 ? 0 : next() * 2;
        return [(x += d * Math.cos(way)), (y += d * Math.sin(way))];
      }),
      src = `path([${points.map((p) => `(${p.map((v) => v.toFixed(9))})`)}])`,
      was = places(drawn(src)),
      now = places(drawn(src, undefined, 0.05));
    assert.ok(now.length < was.length && now.every((p) => was.some((q) => p[0] === q[0] && p[1] === q[1])));
    assert.ok(Math.max(...was.map((p) => off(p, now))) < 0.05 + 1e-9, `line ${seed}`);
  }
  // The sides of a card stay where they are, and its round corners have fewer points.
  const card = places(drawn("rect(60, 40, 2)")),
    less = places(drawn("rect(60, 40, 2)", undefined, 0.05)),
    stays = (p) => less.some((q) => p[0] === q[0] && p[1] === q[1]);
  assert.ok(less.length < 0.7 * card.length, `${less.length} of ${card.length} points for a card`);
  card.slice(1).forEach((p, i) => Math.hypot(p[0] - card[i][0], p[1] - card[i][1]) > 4 && assert.ok(stays(p) && stays(card[i])));
  // The length of each dash depends on all points.
  assert.equal(places(drawn(circle + ".dashed(3, 2)", undefined, 0.05)).length, 1001);
  // Each outline of a shape with a hole begins at its first point and ends at its last one.
  const { m, i, k, w, ink } = flatten(compile(circle).frame()).at(-1),
    ring = (r) => Array.from({ length: 500 }, (_, j) => [r * Math.cos(j / 79.5), r * Math.sin(j / 79.5)]),
    shape = { m, i, k, w, ink, alpha: 1, thick: 1, closed: true, fill: true, pts: [...ring(40), ...ring(20)], cuts: [500] },
    both = drawn([shape], undefined, 0.05).filter(([name]) => name === "moveTo" || name === "lineTo"),
    second = both.findLastIndex(([name]) => name === "moveTo");
  assert.ok(both.length < 130 && second > 20, `${both.length} points, the second outline from ${second} on`);
  assert.deepEqual([0, second - 1, second, both.length - 1].map((j) => Math.round(Math.hypot(both[j][1] - 50, both[j][2] - 50))), [40, 40, 20, 20]);
});
test("what is far outside of the canvas is cut off", () => {
  const most = (src) => Math.max(...places(drawn(src)).flat().map(Math.abs));
  assert.ok(most("rect(300, 300)") < 300);
  assert.ok(most("polygon([(-10, 0), (10, 0), (9000000, -4000000), (-9000000, -4000000)])") <= 100001);
  // The edges inside of the canvas stay where they were.
  const [a, b] = places(drawn("polygon([(-10, 0), (10, 0), (9000000, -4000000), (-9000000, -4000000)])")).filter(([, y]) => Math.abs(y - 50) < 1e-6);
  assert.deepEqual([a, b].map(([x]) => x), [40, 60]);
});

// Browsers copy the whole canvas of WebGL each time that they need a picture from it.
test("pictures of all sizes lie next to each other on sheets that are not much larger than needed", () => {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    edge = 1;
  for (let round = 0; round < 60; round++) {
    const all = Array.from({ length: 1 + Math.floor(40 * next()) }, () => ({ w: Math.ceil(2000 * next() ** 4), h: Math.ceil(3000 * next() ** 4) })),
      sheets = inRows(all, edge),
      widest = Math.max(...all.map((p) => p.w));
    assert.deepEqual(new Set(sheets.flatMap((s) => s.all.map(([p]) => p))), new Set(all));
    assert.equal(sheets.reduce((sum, s) => sum + s.all.length, 0), all.length);
    for (const { w, h, all: placed } of sheets) {
      assert.ok(w <= Math.max(2048, widest) + 2 * edge, `a sheet is ${w} wide, and the widest picture ${widest}`);
      placed.forEach(([p, x, y], i) => {
        assert.ok(x >= edge && y >= edge && x + p.w + edge <= w && y + p.h + edge <= h, "the edge around a picture is on the sheet");
        for (const [q, u, v] of placed.slice(i + 1)) assert.ok(x + p.w < u || u + q.w < x || y + p.h < v || v + q.h < y, "two pictures have room between them");
      });
    }
  }
});
test("the canvas of WebGL gets smaller when most of it isn't needed", () => {
  // After how many seconds
  const after = (...need) => {
    const g = Object.assign(Object.create(Gpu.prototype), { canvas: { width: 2048, height: 4096 }, idle: 0, widest: 8192 });
    for (let i = 1; i < 60; i++) if (((g.need = need), g.trim(), g.canvas.width * g.canvas.height < 2048 * 4096)) return [i, g.canvas.width, g.canvas.height];
    return null;
  };
  assert.deepEqual(after(500, 400), [1, 512, 512]);
  assert.deepEqual(after(2000, 1500), [4, 2048, 1536]);
  assert.equal(after(2048, 3000), null);
  // Nothing is copied from it when it isn't used, so there is no hurry.
  assert.equal(after(0, 0)[0], 5);
});
// Each row of small shapes is copied from WebGL as a picture of its own, and all of them together can have six times the pixels of the canvas.
test("when there isn't room for all rows of small shapes, WebGL draws the ones with the most", () => {
  const crowds = new Crowds({ link() {}, ready: () => true, beside: true });
  crowds.paint = (rows) => rows.forEach((r) => (r.on = true));
  const row = (n) => `circle(2).at(100k / ${n} - 50, 100k / ${n} - 50) for k in 1..${n}\nrect(3, 3).lift(1)`,
    drawn = (...sizes) => {
      const marks = flatten(compile(`frame(100, 100)\n${sizes.map(row).join("\n")}`).frame()),
        list = { marks, theme: { paper: [1, 1, 1, 1], ink: [0, 0, 0, 1] }, within: [0, 0, 100, 100] };
      return crowds.draw([list], { a: 1, d: 1, e: 0, f: 0 }, { cam: { s: 1, x: 50, y: 50 }, unit: 100, close: 0.05, size: 100 * 100 }).map((r) => r.n);
    };
  assert.deepEqual(drawn(50, 30, 10, 60), [50, 30, 60], "ten shapes are too few for a row");
  assert.deepEqual(drawn(50, 30), [], "and 80 aren't enough for WebGL");
  assert.deepEqual(drawn(40, 30, 90, 50, 60, 70, 80, 35), [40, 90, 50, 60, 70, 80]);
});
