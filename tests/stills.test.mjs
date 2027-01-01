// Marks that stand still are drawn once, as an image (src/stage/stills.js), and lines are divided into dashes (src/stage/draw.js).
import test from "node:test";
import assert from "node:assert/strict";
import { dashes } from "../src/stage/draw.js";
import { Stills } from "../src/stage/stills.js";

// A canvas that draws nothing. To copy from it takes no time.
globalThis.OffscreenCanvas ??= class {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
  getContext() {
    const none = () => {};
    return (this.ctx ??= { canvas: this, setTransform: none, clearRect: none, drawImage: none, arc: none, fill: none, getImageData: none });
  }
};
// Shows a list of marks for one frame. Returns what the stage has to draw: the names of marks, and [names] for an image.
function film() {
  const stills = new Stills(),
    images = new Map();
  let clock = 0;
  return {
    stills,
    show(marks, { key = [], joins, steady = () => true } = {}) {
      clock += 1 / 60;
      const same = stills.next([marks], key, { clock, size: 1e6, steady }),
        list = stills.list(0, joins, (m) => [m.p[0], 0, 10, 10], (run, at) => {
          const on = new OffscreenCanvas(at[2], at[3]);
          images.set(on, run.flatMap((m) => (m.on ? images.get(m.on) : [m.k])));
          return { on, uses: [] };
        });
      return [same, list.map((m) => (m.m === "still" ? images.get(m.on) : m.k))];
    },
  };
}
// A mark that takes a while to draw
const mark = (k, x, more) => ({ m: "text", i: 1, w: 0, k, p: [x, 0], alpha: 1, runs: Array(9).fill([k]), lift: [1, 1], ...more });

test("marks that stand still become an image, and those between them that move stay marks", () => {
  const f = film(),
    at = (x) => [mark("a", 0), mark("b", 20), mark("ball", x), mark("c", 60), mark("d", 80)];
  let x = 0;
  for (const _ of [0, 1]) assert.deepEqual(f.show(at(x++)), [false, ["a", "b", "ball", "c", "d"]]);
  for (let i = 0; i < 9; i++) assert.deepEqual(f.show(at(x++)), [false, [["a", "b"], "ball", ["c", "d"]]]);
  // When everything stands still, nothing has to be drawn.
  for (let i = 0; i < 3; i++) f.show(at(x));
  assert.equal(f.show(at(x))[0], true);
  // Another size of the canvas, for example, changes all of them.
  assert.deepEqual(f.show(at(x), { key: ["larger"] }), [false, ["a", "b", "ball", "c", "d"]]);
});
test("an image stays when other marks come before it, whether these are few or many", () => {
  for (const n of [3, 30]) {
    const f = film(),
      old = Array.from({ length: 20 }, (_, i) => mark(`old ${i}`, 0)),
      names = old.map((m) => m.k);
    for (let i = 0; i < 4; i++) f.show(old);
    assert.deepEqual(f.show(old)[1], [names]);
    const fresh = Array.from({ length: n }, (_, i) => mark(`new ${i}`, 50));
    assert.deepEqual(f.show([...fresh, ...old])[1], [...fresh.map((m) => m.k), names]);
  }
});
test("a mark that changes now and then has to stand still for longer each time", () => {
  const f = film();
  let x = 0;
  const frames = [0, 1, 2].map(() => {
    x++;
    for (let i = 0; ; i++) if (Array.isArray(f.show([mark("a", 0), mark("b", x)])[1].at(-1)) && f.stills.all.every((s) => s.n === 2)) return i;
  });
  assert.ok(frames[0] < frames[1] && frames[1] < frames[2], frames.join());
});
test("when something came can't be seen, and what touches it can", () => {
  const f = film(),
    a = mark("a", 0),
    b = mark("b", 9);
  for (let i = 0; i < 4; i++) f.show([{ ...a, came: [i] }, b]);
  assert.deepEqual(f.show([{ ...a, came: [9] }, b]), [true, [["a", "b"]]]);
  assert.deepEqual(f.show([{ ...a, own: true }, b]), [true, [["a", "b"]]]);
  const joins = new Map([[a, { pts: [[0, 0]] }]]);
  assert.deepEqual(f.show([a, b], { joins })[1], ["a", ["b"]]);
});
test("light and colors that change by themselves never become an image, and a shutter closes first", () => {
  const f = film(),
    lamp = mark("lamp", 0, { glow: true }),
    fire = mark("fire", 20, { paint: { shader: 1, u: [] } }),
    wheel = mark("wheel", 40, { m: "layer", of: [], shutter: [1, 0.5] });
  for (let i = 0; i < 60; i++) assert.deepEqual(f.show([lamp, fire, wheel], { steady: () => false })[1], ["lamp", "fire", "wheel"]);
  for (let i = 0; i < 60; i++) f.show([lamp, fire, wheel], { steady: () => false });
  assert.deepEqual(f.show([lamp, fire, wheel], { steady: () => false })[1], ["lamp", "fire", ["wheel"]]);
});

test("the dashes of a line, one by one", () => {
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(dashes(line, false, [4, 3], 0), [[[0, 0], [4, 0]], [[7, 0], [10, 0], [10, 1]], [[10, 4], [10, 8]]]);
  assert.deepEqual(dashes(line, false, [4, 3], 1), [[[1, 0], [5, 0]], [[8, 0], [10, 0], [10, 2]], [[10, 5], [10, 9]]]);
  // A closed line that begins within a dash ends with the other part of it.
  const box = [[0, 0], [8, 0], [8, 8], [0, 8]];
  assert.deepEqual(dashes(box, true, [5, 5], -1.5), [[[0, 3.5], [0, 0], [3.5, 0]], [[8, 0.5], [8, 5.5]], [[5.5, 8], [0.5, 8]]]);
});
