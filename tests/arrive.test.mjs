// When things in a film come, how they come, and that their time counts from then.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAD } from "../src/lang/film.js";
import { film, near, seen, wrong } from "./help.mjs";

const close = (a, b, say = "") => assert.ok(near(a, b), `${say} ${a} instead of ${b}`);
const ARRIVE = 0.25; // when new things come, after the beginning of their shot
// The dots of a picture, from left to right, as [x, y]
const dots = (marks) => seen(marks).filter((m) => m.m === "dot" || m.m === "circle").map((m) => m.p.slice(0, 2)).sort((a, b) => a[0] - b[0]);
const heights = (marks) => seen(marks).filter((m) => m.m === "path").map((m) => Math.max(...m.pts.map((p) => p[1])) - Math.min(...m.pts.map((p) => p[1])));

test("a range in a picture with a word starts at the word", () => {
  const f = film(`film {
    "One two three four five six."
    rect(1, 0..10 in 1s) on "three"
  }`);
  const at = f.word("three") - LEAD;
  close(heights(f.look(at + 0.5))[0], 5);
  close(heights(f.look(at + 1.1))[0], 10);
});
test("a clock in a function counts from when the function is first seen", () => {
  const f = film(`walk(y) = dot((0.. in 1s, y))
  film {
    "One two three."
    circle(9)
    "Four five six."
    walk(1)
    "Seven eight nine."
    walk(1); circle(9)
    "Ten eleven twelve."
    circle(9)
    "And a one and a two."
    walk(1)
  }`);
  const x = (t) => dots(f.look(t)).find((p) => p[1] === 1)[0];
  const [, two, three, , five] = [0, 1, 2, 3, 4].map(f.start);
  close(x(two + 1.5), 1.5 - ARRIVE);
  close(x(three + 1.5), three - two + 1.5 - ARRIVE, "it goes on while it is there");
  close(x(five + 1.5), 1.5 - ARRIVE, "and begins again when it comes back");
});
test("a new item of a loop starts its own time, and the others go on", () => {
  const f = film(`pole(name, x) = rect(0.5, 0..4 in 1s).at(x, 0)
  film {
    "One two three four five six seven."
    pole("a", 1)
    "Eight nine ten eleven twelve thirteen."
    pole("a", 1); pole("b", 3)
  }`);
  const two = f.start(1);
  const h = heights(f.look(two + ARRIVE + 0.5));
  close(h[0], 4);
  close(h[1], 2, "the second one is half way up");
});
test("a record with a name is recognized by it", () => {
  const f = film(`a = (name: "a", x: 0); b = (name: "b", x: 2); c = (name: "c", x: 4)
  all(xs) = { rect(0.5, 0..4 in 1s).at(x.x, 0) for x in xs }
  film {
    "One two three four five six seven."
    all([a, b])
    "Eight nine ten eleven twelve thirteen."
    all([c, b])
  }`);
  const marks = seen(f.look(f.start(1) + ARRIVE + 0.5)).filter((m) => m.m === "path"),
    tall = (x) => heights(marks.filter((m) => Math.abs(m.pts[0][0] - x) < 0.6))[0];
  close(tall(2), 4);
  close(tall(4), 2);
});
test("a picture comes with by, in its time, and what was there stays", () => {
  const f = film(`side(p, k) = p.at(10 - 10k, 0)
  film {
    "One two three four."
    circle(1)
    "Five six seven eight."
    circle(1); circle(2).at(0, 5) by side in 1s
  }`);
  const two = f.start(1) + ARRIVE,
    x = (t) => dots(f.look(t)).find((p) => p[1] === 5)?.[0];
  close(x(two + 0.5), 5);
  close(x(two + 0.25), 7.5, "k goes evenly");
  close(x(two + 1.1), 0);
  assert.equal(x(two - 0.05), undefined);
  assert.equal(seen(f.look(two + 0.05)).find((m) => m.p?.[1] === 0).alpha, 1);
});
test("the library's ways to come end with the whole picture", () => {
  for (const way of ["pop", "rise", "wipe", "grow", "draw", "fade", "scale"]) {
    const f = film(`film { "One two three four five." rect(4, 2) by ${way} in 1s }`);
    const now = (t) => JSON.stringify(f.look(t)),
      plain = film(`film { "One two three four five." rect(4, 2) }`);
    assert.notEqual(now(ARRIVE + 0.3), now(ARRIVE + 1.01), way);
    assert.deepEqual(seen(f.look(ARRIVE + 1.01))[0].pts, seen(plain.look(ARRIVE + 1.01))[0].pts, way);
    assert.equal(seen(f.look(ARRIVE - 0.05)).length, 0, way);
  }
});
test("with every, the items of a loop, the lines of a block and the parts of a row come one after the other", () => {
  for (const pic of ["circle(1).at(3k, 0) for k in 1..3 by pop every 0.4s", "{ circle(1); circle(2); circle(3) } by pop every 0.4s", "row([circle(1), circle(2), circle(3)]) by pop every 0.4s", "circle(1).at(3k, 0) for k in 1..3 every 0.4s"]) {
    const f = film(`film { "One two three four five six." ${pic} }`);
    const count = (t) => dots(f.look(ARRIVE + t)).length;
    assert.deepEqual([0.1, 0.5, 0.9].map(count), [1, 2, 3], pic);
  }
  // What moves in an item starts with it.
  const f = film(`film { "One two three four five six." rect(1, 0..4 in 1s).at(3k, 0) for k in 1..3 every 0.5s }`);
  const h = heights(f.look(ARRIVE + 1.5));
  close(h[0], 4);
  close(h[1], 4);
  close(h[2], 2);
});
test("after waits, and it can be combined with a word that ends it", () => {
  const f = film(`film {
    "One two three four five six seven eight."
    dot((0..1 after 1s in 1s, 0))
    circle(1).at(0, 3) by pop after 0.5s until "six"
  }`);
  const x = (t) => dots(f.look(t)).find((p) => p[1] === 0)[0];
  close(x(ARRIVE + 0.9), 0);
  close(x(ARRIVE + 1.5), 0.5);
  const there = (t) => dots(f.look(t)).some((p) => p[1] === 3);
  assert.deepEqual([ARRIVE + 0.4, ARRIVE + 0.6, f.word("six") - LEAD - 0.01, f.word("six") + 0.4].map(there), [false, true, true, false]);
});
test("a picture can leave the way it came", () => {
  const f = film(`side(p, k) = p.at(10 - 10k, 0)
  film { "One two three four five." circle(1) until "three" by side in 1s }`);
  const at = f.word("three") - LEAD;
  close(dots(f.look(at + 0.5))[0][0], 5);
  assert.equal(dots(f.look(at + 1.01)).length, 0);
});
test("the picture at a moment doesn't depend on how the film got there", () => {
  const src = `bar(name, v) = { rect(1, 0..v in 1s) by grow; name.size(1) by rise }
  film {
    scene "A" {
      "One two three four."
      bar("a", 3)
      "Five six seven eight."
      bar("a", 3); bar("b", 4).at(3, 0)
      "Nine ten eleven twelve."
      bar("b", 4).at(3, 0); bar("c", 2)
    }
    scene "B" { "Thirteen fourteen fifteen." bar("a", 1) }
  }`;
  const a = film(src),
    b = film(src),
    end = a.plan.total,
    show = (f, t) => JSON.stringify(f.look(t));
  const times = Array.from({ length: 60 }, (_, i) => (i * end) / 60);
  const forward = times.map((t) => show(a, t));
  [...times.keys()].reverse().forEach((i) => assert.equal(show(b, times[i]), forward[i], `${times[i].toFixed(2)} s`));
});
test("a new line of the picture comes as a whole, and what is in both shots goes to its new place", () => {
  const f = film(`film {
    ball = circle(1)
    "One two three four."
    ball
    "Five six seven eight."
    ball.at(8, 0)
    { circle(1); circle(2) }.at(0, 9)
  }`);
  const two = f.start(1),
    [half] = dots(f.look(two + 0.35)).filter((p) => p[1] === 0);
  assert.ok(half[0] > 2 && half[0] < 6, "on the way");
  const late = seen(f.look(two + 0.45));
  assert.ok(late.some((m) => m.m === "layer" || m.alpha < 1), "the new line isn't there completely");
  assert.deepEqual(dots(f.look(two + 0.8)).map((p) => p[1]), [9, 9, 0]);
});
test("faults explain how it is written", () => {
  assert.match(wrong(`film { "One." circle(1) on "One" by 0.2s }`).message, /name of a function/);
  assert.match(wrong(`film { "One." circle(1) on "One" by 0.2s }`).hint, /every 0\.2s/);
  assert.match(wrong(`film { "One." circle(1) for k in 1..3 on "One" by 0.2s }`).hint, /every 0\.2s/);
  assert.match(wrong(`film { "One." circle(1) by circle }`).message, /two inputs|can’t|needs/);
  assert.match(wrong(`slow = 3\nfilm { "One." circle(1) by slow }`).message, /function/);
});
