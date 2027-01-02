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
// Shows a list of marks for one frame. Returns what the stage has to draw: the names of marks, [names] for an image, and { name: […] }
// for a group that changes.
function film() {
  const stills = new Stills(),
    images = new Map();
  let clock = 0;
  return {
    stills,
    show(marks, { key = [], joins, crowds, steady = () => true } = {}) {
      clock += 1 / 60;
      const same = stills.next([marks], key, { clock, size: 1e6, steady, on: { theme: "white" }, inside: (m, on) => (m.paper ? { theme: m.paper } : on) }),
        desk = {
          joins,
          crowds,
          area: (m) => [m.p?.[0] ?? 0, 0, 10, 10],
          draw(run, at) {
            const on = new OffscreenCanvas(at[2], at[3]);
            images.set(on, run.flatMap((m) => (m.on ? images.get(m.on) : [m.k])));
            return { on, uses: [] };
          },
          inside: () => desk,
        },
        shown = (list) => list.map((m) => (m.m === "still" ? images.get(m.on) : stills.insides.has(m) ? { [m.k]: shown(stills.insides.get(m).of) } : m.k)),
        list = stills.list(0, desk);
      stills.tidy();
      return [same, shown(list)];
    },
  };
}
// A mark that takes a while to draw
const mark = (k, x, more) => ({ m: "text", i: 1, w: 0, k, p: [x, 0], alpha: 1, runs: Array(9).fill([k]), lift: [1, 1], ...more });
const group = (k, of, alpha, more) => ({ m: "layer", i: 2, w: 0, k, of, alpha, ...more });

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
    for (let i = 0; ; i++) if (Array.isArray(f.show([mark("a", 0), mark("b", x)])[1].at(-1)) && [...f.stills.images].every((s) => s.n === 2)) return i;
  });
  assert.ok(frames[0] < frames[1] && frames[1] < frames[2], frames.join());
});
test("marks next to one that changes often aren't drawn into a new image each time", () => {
  const f = film(),
    wall = Array.from({ length: 9 }, (_, i) => mark(`dot ${i}`, 10 * i)),
    made = new Set();
  // Every third frame another one of them changes.
  for (let i = 0; i < 180; i++) {
    if (i % 3 === 0) wall[(i / 3) % 9] = mark(`dot ${(i / 3) % 9}`, 10 * ((i / 3) % 9) + i / 1000);
    f.show([...wall]);
    for (const x of f.stills.images) made.add(x);
  }
  assert.ok(made.size < 20, `${made.size} images`);
  for (let i = 0; i < 130; i++) f.show([...wall]);
  assert.deepEqual(f.show([...wall])[1], [wall.map((m) => m.k)], "one image again when nothing changes any more");
});
test("shapes that WebGL draws together become an image when that saves work", () => {
  const f = film(),
    wall = Array.from({ length: 400 }, (_, i) => ({ m: "circle", i: 3, w: 0, k: `${i}`, p: [i, 0], alpha: 1 })),
    names = wall.map((m) => m.k),
    // Shows some frames. changed says which of them change in a frame. Returns what the stage has to draw at the end.
    show = (frames, changed) => {
      let seen;
      for (let i = 0; i < frames; i++) {
        for (const k of changed(i)) wall[k] = { ...wall[k], p: [k, i] };
        [, seen] = f.show([...wall], { crowds: true });
      }
      return seen;
    };
  assert.deepEqual(show(50, () => []), [names]);
  // While shapes change here and there, all are drawn together.
  assert.deepEqual(show(100, (i) => (i % 5 ? [] : [(37 * i) % 400])), names);
  // An image in the middle would split them, and one at the end doesn't.
  assert.deepEqual(show(50, () => [0, 399]), names);
  assert.deepEqual(show(50, () => [0]), [names[0], names.slice(1)]);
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
test("an image stays when shapes that aren't in it begin to touch", () => {
  const f = film(),
    at = (x) => [mark("a", 0), mark("b", 20), mark("ball", x)];
  for (let x = 30; x < 50; x++) {
    const marks = at(x),
      joins = x % 2 ? new Map([[marks[2], { pts: [[0, x]] }]]) : null,
      [, shown] = f.show(marks, { joins });
    if (x > 34) assert.deepEqual(shown, [["a", "b"], "ball"]);
  }
});
test("light and colors that change by themselves never become an image, and a shutter closes first", () => {
  const f = film(),
    lamp = mark("lamp", 0, { glow: true }),
    fire = mark("fire", 20, { paint: { shader: 1, u: [] } }),
    wheel = group("wheel", [mark("spoke", 40)], 1, { shutter: [1, 0.5] });
  for (let i = 0; i < 2; i++) f.show([lamp, fire, wheel], { steady: () => false });
  for (let i = 0; i < 58; i++) assert.deepEqual(f.show([lamp, fire, wheel], { steady: () => false })[1], ["lamp", "fire", { wheel: [["spoke"]] }]);
  for (let i = 0; i < 60; i++) f.show([lamp, fire, wheel], { steady: () => false });
  assert.deepEqual(f.show([lamp, fire, wheel], { steady: () => false })[1], ["lamp", "fire", ["wheel"]]);
});
test("the paper is drawn, and what is transparent isn't", () => {
  const f = film(),
    paper = { m: "ground", i: 0, w: 0, k: "paper", papers: [] };
  assert.deepEqual(f.show([paper, mark("a", 0), mark("b", 20, { alpha: 0 }), group("page", [paper, mark("c", 40)], 0.5)])[1], ["paper", "a", { page: ["paper", "c"] }]);
});
test("while a group changes, what stands still in it is an image", () => {
  const f = film(),
    [a, b, c] = ["a", "b", "c"].map((k, i) => mark(k, 20 * i));
  for (let i = 0; i < 3; i++) f.show([group("page", [a, b], 1)]);
  // It has stood still before, so that is true from the first frame on.
  for (const alpha of [0.9, 0.8, 0.7]) assert.deepEqual(f.show([group("page", [a, b], alpha)]), [false, [{ page: [["a", "b"]] }]]);
  assert.equal(f.stills.images.size, 1);
  // Something new in a group that fades in takes a moment.
  const shown = [1, 2, 3, 4].map((i) => f.show([group("page", [a, b], 0.6 - i / 10), group("next", [c, mark("ball", i), group("inner", [b], i / 10)], i / 10)])[1][1]);
  assert.deepEqual(shown[0], { next: ["c", "ball", { inner: ["b"] }] });
  assert.deepEqual(shown[3], { next: [["c"], "ball", { inner: [["b"]] }] });
});
test("an image goes with its marks into a group and out of it, unless their colors change", () => {
  const f = film(),
    [a, b] = ["a", "b"].map((k, i) => mark(k, 20 * i)),
    ball = (x) => mark("ball", x);
  for (let i = 0; i < 4; i++) f.show([a, b, ball(i)]);
  const [image] = f.stills.images;
  assert.deepEqual(f.show([group("old", [a, b, ball(4)], 0.5), group("new", [], 0.5)])[1], [{ old: [["a", "b"], "ball"] }, { new: [] }]);
  assert.deepEqual(f.show([a, b, ball(5)])[1], [["a", "b"], "ball"]);
  assert.deepEqual([...f.stills.images], [image]);
  assert.deepEqual(f.show([group("old", [a, b], 0.5, { paper: "black" })])[1], [{ old: ["a", "b"] }]);
  assert.equal(f.stills.images.size, 0);
});

test("the dashes of a line, one by one", () => {
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(dashes(line, false, [4, 3], 0), [[[0, 0], [4, 0]], [[7, 0], [10, 0], [10, 1]], [[10, 4], [10, 8]]]);
  assert.deepEqual(dashes(line, false, [4, 3], 1), [[[1, 0], [5, 0]], [[8, 0], [10, 0], [10, 2]], [[10, 5], [10, 9]]]);
  // A closed line that begins within a dash ends with the other part of it.
  const box = [[0, 0], [8, 0], [8, 8], [0, 8]];
  assert.deepEqual(dashes(box, true, [5, 5], -1.5), [[[0, 3.5], [0, 0], [3.5, 0]], [[8, 0.5], [8, 5.5]], [[5.5, 8], [0.5, 8]]]);
});
