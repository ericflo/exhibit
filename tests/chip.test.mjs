// Firefox draws a canvas with the graphics chip until something comes up that the chip can't do there, and then it draws that
// canvas without it for as long as the page is open. So drawMarks leaves those things out (see the notes in src/stage/draw.js).
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten } from "./help.mjs";
import "../src/node/picture.js";
import { Camera, drawMarks } from "../src/stage/draw.js";

// A canvas that writes down what it is asked for
function drawn(src, sheets) {
  const calls = [],
    log = (name) => (...args) => void calls.push([name, ...args]),
    ctx = new Proxy({ canvas: { width: 100, height: 100 }, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, {
      get: (c, name) => c[name] ?? log(name),
      set: (c, name, v) => ((c[name] = v), calls.push([name, v]), true),
    }),
    p = compile(`frame(100, 100)\n${src}`),
    { theme } = p.R;
  drawMarks(ctx, flatten(p.frame()), Object.assign(new Camera(), { s: 1, x: 50, y: 50 }), { theme: theme ?? { paper: [1, 1, 1, 1], ink: [0, 0, 0, 1] }, unit: 100, sheets });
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
test("what is far outside of the canvas is cut off", () => {
  const most = (src) => Math.max(...places(drawn(src)).flat().map(Math.abs));
  assert.ok(most("rect(300, 300)") < 300);
  assert.ok(most("polygon([(-10, 0), (10, 0), (9000000, -4000000), (-9000000, -4000000)])") <= 100001);
  // The edges inside of the canvas stay where they were.
  const [a, b] = places(drawn("polygon([(-10, 0), (10, 0), (9000000, -4000000), (-9000000, -4000000)])")).filter(([, y]) => Math.abs(y - 50) < 1e-6);
  assert.deepEqual([a, b].map(([x]) => x), [40, 60]);
});
