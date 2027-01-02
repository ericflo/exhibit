// Shapes that only touch have no gap between them, although each pixel on their common edge is only partly in either of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { picture } from "../src/node/picture.js";
import { touching } from "../src/stage/touch.js";
import { compile } from "./help.mjs";

const drawn = (src, size) => picture(compile(`frame(40, 40)\npaper(#ff00ff)\n${src}`), { width: size, height: size, words: false, at: 0 }).canvas.px;
// The largest difference to the same picture drawn eight times as large, in levels from 0 to 255. corners: points around which
// it doesn't count, because more than two things meet there
function off(src, corners = [], size = 53) {
  const small = drawn(src, size),
    large = drawn(src, 8 * size),
    near = new Set();
  for (const [x, y] of corners)
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) near.add(size * (Math.floor((0.5 - y / 40) * size) + j) + Math.floor((x / 40 + 0.5) * size) + i);
  let most = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (near.has(y * size + x)) continue;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) sum += large[3 * ((8 * y + j) * 8 * size + 8 * x + i) + c];
        most = Math.max(most, 255 * Math.abs(small[3 * (y * size + x) + c] - sum / 64));
      }
    }
  return most;
}
const luck = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const polygon = (points, color) => `polygon([${points.map((p) => `(${p.map((x) => x.toFixed(12)).join(", ")})`).join(", ")}]) ${color}`;
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

test("two shapes with a slanted common edge have nothing between them in a clipped group either", () => {
  const halves = `${polygon([[-25, -25], [25, -25], [3, 25], [-25, 25]], "#000")}; ${polygon([[25, -25], [25, 25], [3, 25]], "#000")}`,
    ends = [[18, -7.5], [18, -10.5], [5, 18], [7, 18]]; // where the edge leaves the group
  for (const cut of ["", ".clip(rect(36, 36))", ".clip(rect(36, 36)).clip(circle(30))"]) assert.ok(off(`{ ${halves} }${cut}`, ends) < 3, cut);
});
test("two shapes with a common edge have nothing between them", () => {
  const ends = [[0, 10], [0, -10]];
  assert.ok(off(`rect(12.3, 20).at(left: -12.3, y: 0) #000\nrect(10.1, 20).at(left: 0, y: 0) #000`, ends) < 3);
  // They can also be of different sizes and colors, stand in groups, or be round boxes.
  assert.ok(off(`rect(12.3, 8).at(left: -12.3, y: 0) #0a0\nrect(10.1, 20).at(left: 0, y: 1) #00a`, [[0, 4], [0, -4]]) < 3);
  assert.ok(off(`{ rect(12.3, 20).at(left: -12.3, y: 0) #000; circle(1).at(5, 5) #fff }\n{ rect(10.1, 20).at(left: 0, y: 0) #000 }`, ends) < 3);
  assert.ok(off(`rect(12.3, 20, 2).at(left: -12.3, y: 0) #000\nrect(10.1, 20, 2).at(left: 0, y: 0) #000`, [[0, 8], [0, 9], [0, -8], [0, -9]]) < 8);
});
test("a shape isn’t seen around another one that covers it", () => {
  const corners = box(-9.3, -7.1, 10.4, 8.3);
  assert.ok(off(`${polygon(corners, "#fff")}\n${polygon(corners, "#000")}`, corners) < 3);
  assert.ok(off(`${polygon(corners, "#fff")}\n${polygon(corners, "#0f0")}\n${polygon(corners, "#000")}`, corners) < 3);
  assert.ok(off(`${polygon(corners, "#fff")}\n${polygon(box(-9.3, -7.1, -2.2, 8.3), "#000")}`, [...corners, [-2.2, 8.3], [-2.2, -7.1]]) < 3);
});
// How often a set of loops goes around a point
function rounds(loops, [x, y]) {
  let n = 0;
  for (const pts of loops)
    for (let i = 0, a = pts.at(-1), b; i < pts.length; i++, a = b) {
      b = pts[i];
      if (a[1] <= y !== b[1] <= y && (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]) > 0 === b[1] > a[1]) n += b[1] > a[1] ? 1 : -1;
    }
  return n;
}
// Shapes that divide a rectangle among them, some turned by an angle, in any order, with others on top that share edges.
// cuts: how often it is divided, thin: how often a part is a sliver
function patchwork(next, cuts = 3, thin = 0.2) {
  const angle = next() < 0.6 ? 0 : next() * 1.5,
    turn = ([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)],
    some = () => (next() < thin ? 0.02 : 0.3 + 0.4 * next()),
    parts = [],
    split = (x0, y0, x1, y1, deep) => {
      if (deep && next() < 0.85) {
        const k = some();
        if (x1 - x0 > y1 - y0) split(x0, y0, x0 + k * (x1 - x0), y1, deep - 1), split(x0 + k * (x1 - x0), y0, x1, y1, deep - 1);
        else split(x0, y0, x1, y0 + k * (y1 - y0), deep - 1), split(x0, y0 + k * (y1 - y0), x1, y1, deep - 1);
        return;
      }
      const [a, b, c, d] = box(x0, y0, x1, y1).map(turn),
        [mx, my] = [x0 + some() * (x1 - x0), y0 + some() * (y1 - y0)],
        [e, f, g] = [[x1, my], [mx, my], [mx, y1]].map(turn),
        form = next();
      if (form < 0.4) parts.push([a, b, c, d]);
      else if (form < 0.7) parts.push([a, b, c], next() < 0.5 ? [a, c, d] : [d, c, a]);
      // One with a corner missing, and the corner
      else parts.push([a, b, e, f, g, d], [f, e, c, g]);
      // On top of them, or below: the same, half of it, or one that crosses itself
      const more = next();
      if (more < 0.1) parts.push([a, b, c, d]);
      else if (more < 0.2) parts.push([c, b, a]);
      else if (more < 0.3) parts.push([a, b, d, c]);
    };
  split(-13.3, -12.1, 12.7, 13.9, cuts);
  return parts.map((p) => [next(), next() < 0.5 ? p : [...p].reverse()]).sort((p, q) => p[0] - q[0]).map(([, p]) => p);
}
test("what a shape gains or loses at its edge lies under another one", () => {
  let strips = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const next = luck(seed * 7919),
      marks = patchwork(next).map((pts) => ({ m: "path", fill: true, alpha: 1, pts })),
      joins = touching(marks, { s: 20, apart: () => false, opaque: () => true });
    marks.forEach((m, i) => {
      const { pts, less, more } = joins?.get(m) ?? { less: [], more: [] },
        moved = pts && pts !== m.pts ? [[...pts, ...m.pts]] : [];
      for (const strip of [...less, ...more, ...moved]) {
        strips++;
        const [xs, ys] = [0, 1].map((k) => strip.map((p) => p[k])),
          within = (all) => Math.min(...all) - 0.05 + next() * (Math.max(...all) - Math.min(...all) + 0.1);
        for (let n = 0; n < 40; n++) {
          const p = [within(xs), within(ys)];
          if (marks.slice(i + 1).some((m) => rounds([m.pts], p))) continue;
          assert.equal(!!rounds([pts, ...less], p) || more.some((piece) => rounds([piece], p)), !!rounds([m.pts], p), `${p} in patchwork ${seed}, shape ${i}: ${JSON.stringify(marks.map((m) => m.pts))}`);
        }
      }
    });
  }
  assert.ok(strips > 1000, `${strips}`);
});
test("a patchwork of shapes has no gaps, whatever they are and in which order they are drawn", () => {
  for (const seed of [3, 5, 8, 13, 21, 34, 55, 89]) {
    const next = luck(seed * 7919),
      parts = patchwork(next, 2, 0).filter((pts) => pts.length > 3),
      crossings = parts.map((p) => [0, 1].map((i) => p.reduce((sum, q) => sum + q[i] / p.length, 0))),
      src = parts.map((p) => polygon(p, `#${[0, 1, 2].map(() => "048c"[Math.floor(next() * 4)]).join("")}`)).join("\n"),
      most = off(src, [...parts.flat(), ...crossings], 107);
    assert.ok(most < 9, `${most} levels in patchwork ${seed}:\n${src}`);
  }
});
test("edges that differ by a hair count as one, wherever they are", () => {
  for (let k = 0; k < 40; k++) {
    const x = -3 + 0.1537 * k,
      src = `rect(12, 20).at(left: ${x - 12}, y: 0) #000\nrect(10, 20).at(left: ${x + (k % 2 ? 0.004 : -0.004)}, y: 0) #000`;
    assert.ok(off(src, [[x, 10], [x, -10]]) < 4, `${off(src, [[x, 10], [x, -10]])} at ${x}`);
  }
});
test("only shapes that hide what is behind them change the others", () => {
  const at = (x, more = {}) => ({ m: "path", fill: true, alpha: 1, pts: box(x, 0, x + 10, 10), ...more }),
    count = (marks) => touching(marks, { s: 1, apart: (m) => m.alpha < 1, opaque: (m) => m.alpha === 1 })?.size ?? 0;
  assert.equal(count([at(0), at(10)]), 1);
  assert.equal(count([at(0), at(10.5)]), 0);
  assert.equal(count([at(0), at(10, { alpha: 0.5 })]), 0);
  assert.equal(count([at(0, { alpha: 0.5 }), at(10)]), 1);
  assert.equal(count([at(0), { m: "layer", alpha: 1, of: [at(10)] }]), 1);
  assert.equal(count([at(0), { m: "layer", alpha: 0.5, of: [at(10)] }]), 0);
  // Of a group that is cut by a window, only what is inside of it counts.
  const cut = (x0, y0, x1, y1) => touching([at(0), { m: "layer", alpha: 1, clip: [box(x0, y0, x1, y1)], of: [at(10)] }], { s: 1, apart: () => false, opaque: () => true });
  const ys = [...cut(5, 2, 30, 6).values()][0].more.flat().map((p) => p[1]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [2, 6]);
  assert.equal(cut(12, 0, 30, 10), null);
});
test("nothing changes at the border of the picture and beyond", () => {
  const page = { m: "path", fill: true, alpha: 1, pts: box(0, 0, 100, 60) },
    band = (y0, y1) => ({ ...page, pts: box(0, y0, 100, y1) }),
    all = (area, ...marks) => touching([page, ...marks], { s: 1, area, apart: () => false, opaque: () => true });
  assert.ok(all(undefined, band(20, 30)).get(page).less.length === 2);
  assert.equal(all([0, 0, 100, 60], band(20, 30)), null);
  // Where two bands meet inside of the page, they still do.
  assert.equal(all([0, 0, 100, 60], band(20, 30), band(30, 40)).size, 1);
});
test("a rectangle stays one if another one covers a whole side of it", () => {
  const rect = (x0, y0, x1, y1, more = {}) => ({ m: "path", fill: true, alpha: 1, pts: box(x0, y0, x1, y1), ...more }),
    after = (...marks) => {
      const { pts, less, more } = touching(marks, { s: 1, apart: () => false, opaque: () => true })?.get(marks[0]) ?? {};
      assert.ok(!less?.length && !more?.length);
      return pts && (pts.length ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] : []);
    },
    card = rect(0, 0, 100, 60);
  // It goes on under one that it only touches, and ends under a strip of another color at its side or on top.
  assert.deepEqual(after(card, rect(100, -10, 150, 80)), [0, 0, 101.5, 60]);
  assert.deepEqual(after(card, rect(0, 40, 100, 60)), [0, 0, 100, 41.5]);
  assert.deepEqual(after(card, rect(0, 40, 100, 60), rect(0, 0, 8, 60)), [6.5, 0, 100, 41.5]);
  // A line that is only two pixels wide hides one pixel at each of its edges.
  assert.deepEqual(after(card, rect(0, 58, 100, 60)), [0, 0, 100, 59]);
  // Under another card of the same size nothing is left.
  assert.deepEqual(after(card, rect(0, 0, 100, 60)), []);
  // A shadow would move with its card, so that gives way only as far as necessary.
  const lifted = rect(0, 0, 100, 60, { lift: [0, 5, 1] });
  assert.deepEqual(after(lifted, rect(0, 0, 8, 60)), [1.5, 0, 100, 60]);
  assert.deepEqual(after(lifted, rect(0, 0, 100, 60)), [1.5, 1.5, 98.5, 58.5]);
  assert.equal(after(lifted, rect(30, 40, 70, 60)), undefined);
  // The window of a group is a rectangle too.
  const group = { m: "layer", alpha: 1, clip: [box(0, 0, 100, 60)], of: [rect(-20, -20, 200, 30)] };
  assert.deepEqual(after(group, rect(0, 60, 100, 90)), [0, 0, 100, 61.5]);
  // But its shadow is cut by it too.
  assert.equal(after({ ...group, lift: [0, 5] }, rect(0, 60, 100, 90)), undefined);
});
