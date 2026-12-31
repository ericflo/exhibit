// One line for all pictures of a film or a scene: pictures by pop until next by cut
import assert from "node:assert/strict";
import { test } from "node:test";
import { all, claims, film, near, wrong } from "./help.mjs";

// What is seen of a film with these lines, as { left, right, alpha } for each shape from left to right
const reel = (lines, more = "") => {
  const f = film(`${more}\nfilm {\n  frame(16, 9)\n${lines}\n}`),
    open = (m, alpha = 1) => (m.m === "layer" ? m.of.flatMap((x) => open(x, alpha * m.alpha)) : [{ ...m, alpha: alpha * m.alpha }]),
    shapes = (t) =>
      f
        .look(t)
        .flatMap((m) => open(m))
        .filter((m) => m.pts || m.r)
        .map((m) => ((xs) => ({ x: (Math.min(...xs) + Math.max(...xs)) / 2, wide: Math.max(...xs) - Math.min(...xs), alpha: m.alpha }))(m.r ? [m.p[0] - m.r, m.p[0] + m.r] : m.pts.map((p) => p[0])))
        .sort((a, b) => a.x - b.x);
  return { ...f, shapes, xs: (t) => shapes(t).map((s) => s.x) };
};
const TWO = '"One two three." square(2).at(-4, 0)\n"Four five six." square(2).at(4, 0)';

test("a film says once how its pictures come and go", () => {
  const f = reel(`pictures by slide(left) in 0.4s until next by slide(right) in 0.2s\n${TWO}`),
    at = f.start(1);
  // They come from the left a quarter of a second after the sentence begins. Until then, the old one leaves to the right.
  assert.deepEqual(f.xs(at - 0.05), [-4]);
  assert.ok(near(f.xs(at + 0.1)[0], -4 + 16 * 0.5 ** 3, 0.01));
  assert.ok(near(f.xs(at + 0.45)[0], 4 - 16 * 0.5 ** 3, 0.01));
  assert.deepEqual(f.xs(at + 0.7), [4]);
  // Nothing turns into something else any more, as it does without that line.
  assert.deepEqual(f.xs(at + 0.22), []);
  assert.ok(near(reel(TWO).xs(at + 0.35)[0], 0, 0.01));
});

test("by cut, the new picture is there when the old one goes", () => {
  const f = reel(`pictures by cut until next by cut\n${TWO}`);
  for (const [dt, x] of [[-0.01, -4], [0.01, 4], [0.3, 4]]) assert.deepEqual(f.shapes(f.start(1) + dt), [{ x, wide: 2, alpha: 1 }]);
  // And they can stay a little longer, until what comes covers them.
  const g = reel(`pictures by cut until next + 0.5s by cut\n${TWO}`);
  assert.deepEqual([0.01, 0.45, 0.55].map((dt) => g.xs(g.start(1) + dt)), [[-4, 4], [-4, 4], [4]]);
});

test("a way that takes longer than a change goes on after it", () => {
  const f = reel(`pictures by slide(left) in 1.2s until next by slide(right) in 1s\n${TWO}`),
    at = f.start(1);
  assert.ok(near(f.xs(at + 0.9).at(-1), -4 + 16 * 0.9 ** 3, 0.01));
  assert.ok(near(f.xs(at + 1.05).at(-1), 4 - 16 * (1 - 0.8 / 1.2) ** 3, 0.01));
  assert.deepEqual(f.xs(at + 1.46), [4]);
});

test("what the next sentence still shows moves on", () => {
  const card = "card(n, x) = rect(2, 1).at(x, 0)",
    f = reel('pictures by cut until next by cut\n"One two." card(1, 0)\n"Three four." card(1, 4); card(2, -4)', card),
    at = f.start(1);
  assert.deepEqual(f.xs(at + 0.01).map(Math.round), [-4, 0]);
  assert.ok(near(f.xs(at + 0.35)[1], 2, 0.01));
  assert.deepEqual(f.xs(at + 0.8), [-4, 4]);
  // A sentence that only changes a number takes nothing away.
  const g = reel('pictures by cut until next by cut\nx = 0\n"One two." square(1).at(x, 0)\n"Three four." x = ..4 in 0.4s');
  assert.deepEqual([0, 0.5].map((dt) => g.xs(g.start(1) + dt)), [[0], [4]]);
});

test("a picture that says for itself how it comes or goes does that", () => {
  const f = reel('pictures by slide(left) in 0.4s until next by cut\n"One two three four." square(2) by cut on "two"; square(1) on "three" in 0.2s; circle(1).at(5, 0) by fade on "four" until next\n"Five." square(1).at(-6, 0)'),
    [two, three, four] = ["two", "three", "four"].map((w) => f.word(w) - 0.1); // when their pictures come
  assert.deepEqual([-0.01, 0.01].map((dt) => f.xs(two + dt)), [[], [0]]);
  assert.ok(near(f.xs(three + 0.1)[0], -16 * 0.5 ** 3, 0.01)); // It takes its own time in the film's way.
  assert.ok(near(f.shapes(four + 0.2).at(-1).alpha, 0.5, 0.05));
  assert.deepEqual(f.xs(f.start(1) + 0.01), []);
});

test("a scene can have a way of its own", () => {
  const f = reel(`pictures by cut until next by cut
  scene "One" { pictures by slide(left) in 0.4s; "One." square(1); "Two." square(2).at(4, 0) }
  scene "Two" by cut { pictures until end; "Three." square(1); "Four." square(2).at(4, 0); "Five." square(3).at(-4, 0); }`);
  // How pictures go is still that of the film.
  assert.deepEqual(f.xs(f.start(1) + 0.01), []);
  assert.ok(near(f.xs(f.start(1) + 0.45)[0], 4 - 16 * 0.5 ** 3, 0.01));
  assert.deepEqual(f.xs(f.start(4) + 0.01), [-4, 0, 4]);
});

test("until end, all pictures stay", () => {
  const f = reel('pictures until end\n"One." square(1)\n"Two." square(1).at(3, 0) until next\n"Three." square(1).at(-3, 0)\n"Four."');
  assert.deepEqual([0, 1, 2, 3].map((i) => f.xs(f.start(i) + (i ? 0.72 : 0.1))), [[0], [0, 3], [-3, 0], [-3, 0]]);
});

test("a paper fades while the pictures move, and is cut with them", () => {
  const paper = (line) => {
    const f = film(`film {\n  frame(16, 9)\n  ${line}\n  "One two." paper(#ffffff); square(1)\n  "Three four." paper(#000000); square(1).at(3, 0)\n}`);
    return [0.02, 0.35, 0.8].map((dt) => f.look(f.start(1) + dt).filter((m) => m.m === "paper").length && f.look(f.start(1) + dt).filter((m) => m.m === "paper").at(-1));
  };
  const c = ({ c }) => (c.mix ? c.mix[2] : c[0] === 0 ? 1 : 0);
  assert.deepEqual(paper("pictures by cut").map(c), [1, 1, 1]);
  const [a, b, d] = paper("pictures by slide(left)").map(c);
  assert.ok(a < 0.01 && near(b, 0.5, 0.01) && d === 1);
});

test("pictures is a name like any other where it isn't such a line", () => {
  assert.equal(wrong('pictures = circle(2)\nfilm { "One." pictures by pop }'), null);
  assert.equal(wrong('film { "One." circle(1) }\npictures(n) = circle(n)\npictures(1)'), null);
  assert.deepEqual(claims("pictures = 3\nkeep pictures == 3").map((c) => c.status), ["proved"]);
});

test("errors in such a line", () => {
  for (const [line, says, hint] of [
    ['pictures by pop on "two"', /can’t wait for one word/, /circle\(1\) on "circle"/],
    ["pictures by pop after 1s", /can’t wait for one word or time/, null],
    ['pictures until "two"', /can’t wait/, /next or end/],
    ["pictures by pop every 0.1s", /every is about the parts/, /pics every 0.1s/],
    ["pictures until next - 0.3s", /stay until the next sentence/, /until next - 0.5s/],
    ["pictures by pop #red", /how the pictures come and go/, /pictures by rise/],
    ["pictures by push(left)", /push turns one scene into the next/, /by slide\(left\)/],
    ["pictures by pop\n  pictures until end", /already has a line/, /by rise until next by cut/],
    ["pictures by pop in 3", /has to be a time/, null],
  ]) {
    const e = wrong(`film {\n  frame(16, 9)\n  ${line}\n  "One two three."\n    circle(1)\n}`);
    assert.match(e.message, says, line);
    if (hint) assert.match(e.hint, hint, line);
  }
  assert.match(wrong('film { "One." circle(1)\npictures by pop\n"Two." circle(2) }').message, /above the sentences/);
});
