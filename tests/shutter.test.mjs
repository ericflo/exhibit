// A shutter that stays open for some time blurs what moves (see src/stage/shutter.js).
import test from "node:test";
import assert from "node:assert/strict";
import { compile, film, flatten, near, texts, wrong } from "./help.mjs";
import { picture } from "../src/node/picture.js";
import { mul } from "../src/lang/run.js";
import { half, longest, shared, Shutters } from "../src/stage/shutter.js";

// The brightness of a row of pixels in a black picture of 100 by 20, in which one unit is one pixel
const DARK = "frame(100, 20)\npaper(#000000, #ffffff)\n",
  row = ({ canvas }) => Array.from({ length: 100 }, (_, x) => canvas.px[3 * (10 * 100 + x)]),
  size = { width: 100, height: 20 },
  reel = (src) => {
    const show = picture(compile(DARK + src), { ...size, film: true });
    return (t) => row(show(t));
  },
  close = (a, b, by, why) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < by, `${why ?? ""} ${i}: ${x} and ${b[i]}`));

const BAR = "rect(10, 20).at(-40 + 60(0..), 0).shutter(0.2s)";
test("a shutter leaves the light of the last moments, which fades to a third in half of its time", () => {
  const at = reel(BAR);
  let now;
  for (let i = 0; i <= 60; i++) now = at(i / 60);
  // The bar moves by one pixel in each frame. After a second its left edge is at 65.
  const q = Math.exp(-2 / 60 / 0.2),
    lit = (x, age) => x >= 65 - age && x < 75 - age,
    all = Array.from({ length: 100 }, (_, x) => Array.from({ length: 60 }, (_, age) => (lit(x, age) ? (1 - q) * q ** age : 0)).reduce((a, b) => a + b));
  close(now, all, 0.003);
});
test("a picture of one moment has seen the moments before it", () => {
  const at = reel(BAR);
  let now;
  for (let i = 0; i <= 60; i++) now = at(i / 60);
  close(row(picture(compile(DARK + BAR), { ...size, at: 1 })), now, 0.01);
});
test("a picture can be drawn without its motion blur", () => {
  const bar = Array.from({ length: 100 }, (_, x) => +(x >= 65 && x < 75));
  close(row(picture(compile(DARK + BAR), { ...size, at: 1, sharp: true })), bar, 0.001);
});
test("what stands still is sharp, and what stops becomes sharp", () => {
  const at = reel("rect(10, 20).at(-40, 0).shutter(0.2s)\nrect(10, 20).at(min(30, 60(0..)), 0).shutter(0.2s)"),
    sharp = (left) => Array.from({ length: 100 }, (_, x) => +((x >= 5 && x < 15) || (x >= left && x < left + 10)));
  let now;
  for (let i = 0; i <= 28; i++) now = at(i / 60);
  assert.deepEqual(now.slice(0, 20).map((x) => +x.toFixed(6)), sharp(75).slice(0, 20));
  assert.ok(now.some((x) => x > 0.1 && x < 0.9));
  for (let i = 29; i <= 62; i++) now = at(i / 60);
  close(now, sharp(75), 1e-6);
});
test("a film that is stopped keeps its blurred picture, and after a jump back in time it begins with a sharp one", () => {
  const at = reel(BAR);
  let now;
  for (let i = 0; i <= 60; i++) now = at(i / 60);
  close(at(1), now, 1e-6);
  const first = at(0);
  close(first, Array.from({ length: 100 }, (_, x) => +(x >= 5 && x < 15)), 1e-6);
});
test("what moves far in one frame is seen all along its way", () => {
  const at = reel("rect(4, 20).at(-46 + 720(0..), 0).shutter(0.2s)");
  let now;
  for (let i = 0; i <= 6; i++) now = at(i / 60);
  // The bar moves by 12 pixels in each frame. Each pixel is lit for the part of a frame in which the bar covers it.
  const q = Math.exp(-2 / 60 / 0.2),
    covered = (x, left) => Math.max(0, Math.min(x + 1, left + 4) - Math.max(x, left)),
    along = (x, i) => Array.from({ length: 48 }, (_, j) => covered(x, 2 + 12 * i - j / 4) / 48).reduce((a, b) => a + b),
    all = Array.from({ length: 100 }, (_, x) => [1, 2, 3, 4, 5, 6].reduce((sum, i) => sum + (1 - q) * q ** (6 - i) * along(x, i), q ** 6 * covered(x, 2)));
  close(now, all, 0.02);
});
test("a picture that goes on beyond the edges stays full while it moves", () => {
  const at = reel("rect(400, 60).at(600(0..), 0).shutter(0.2s)");
  for (let i = 0; i <= 6; i++) close(at(i / 60), Array(100).fill(1), 1e-5);
});
test("a page that slides over another one keeps a sharp edge, and what is on it is blurred", () => {
  const p = compile(`frame(100, 20)
film by slide(right) in 1s {
  scene "A" { paper(#ffffff); "One two three four." circle(0) }
  scene "B" { paper(#000000, #ffffff); "Five six seven eight." rect(4, 20).at(-30, 0) }
}`),
    show = picture(p, { ...size, film: true, words: false }),
    begins = p.film.plan.shots[1].start,
    rows = Array.from({ length: 65 }, (_, i) => row(show(begins + i / 60)));
  // Half a second in, the edge is an eighth of the way from its place, and the bar follows 18 units behind it.
  const half = rows[30];
  close(half.slice(0, 12), Array(12).fill(1), 1e-3);
  close(half.slice(13, 28), Array(15).fill(0), 1e-3);
  assert.ok(Math.max(...half.slice(28)) < 0.95 && half[37] > 0.05);
  close(rows[62], Array.from({ length: 100 }, (_, x) => (x >= 18 && x < 22 ? 1 : 0)), 1e-3);
});
test("what jumps to another place is seen at none between", () => {
  const at = reel("rect(4, 20).at(if (0..) < 0.5 then -30 else 30, 0).shutter(0.2s)");
  let now;
  for (let i = 0; i <= 32; i++) now = at(i / 60);
  assert.ok(now[20] > 0.3 && now[80] > 0.3);
  assert.ok(now.slice(30, 70).every((x) => x === 0));
});

// The groups that are blurred along their way in each frame of a program: how far each has moved, and how many parts it has
const smeared = (src) => {
  const p = compile(DARK + src),
    films = new Shutters(),
    all = (marks) => marks.flatMap((m) => [...(m.smear ? [[+m.smear.far.toFixed(4), m.of.length]] : []), ...(m.of ? all(m.of) : [])]);
  return (t) => ((p.R.clock = t), films.next(t), all(films.join(flatten(p.frame()), [-50, -10, 50, 10])));
};
test("what a pattern does when it starts over is no movement", () => {
  const at = smeared("rect(4, 4).at(300(0..) mod 60, 0).shutter(0.2s)");
  for (let i = 0; i <= 40; i++) assert.deepEqual(at(i / 60), i % 12 ? [[5, 1]] : [], `${i}`);
});
test("a movement is measured where it can be seen", () => {
  const zoom = smeared("rect(9000, 9000).at(50, 10).scale(1 + 0.6 * (0..)).at(-50, -10).shutter(0.2s)");
  zoom(0);
  // The lower left corner of the picture stands still, and the upper right one moves by a hundredth of the diagonal.
  const [[far]] = zoom(1 / 60);
  assert.ok(near(far, (0.01 / 1.01) * Math.hypot(100, 20), 1e-3), `${far}`);
});
test("neighbors that move in the same way are blurred together, and others on their own", () => {
  const same = smeared("circle(3).at(9k + 300(0..), 0).shutter(0.2s) for k in 1..5"),
    each = smeared("circle(3).at(0, 60k * (0..)).shutter(0.2s) for k in 1..5");
  for (const at of [same, each]) assert.deepEqual(at(0), []);
  assert.deepEqual(same(1 / 60), [[5, 5]]);
  assert.deepEqual(each(1 / 60), [1, 2, 3, 4, 5].map((k) => [k, 1]));
});
test("half of a movement, made twice, is the movement", () => {
  const turn = (a, k, x, y) => mul([1, 0, 0, 1, x, y], mul([k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), 0, 0], [1, 0, 0, 1, -x, -y]));
  for (const m of [[1, 0, 0, 1, 30, -8], turn(0.7, 1, 20, 10), turn(0, 1.5, -300, 40), turn(-1.2, 0.8, 5, 900), [1.2, 0.1, -0.3, 0.9, 4, 5]]) close(mul(half(m), half(m)), m, 1e-9);
});
test("what one line of a program draws many times is on one film", () => {
  const cards = "rect(4, 4).at(9k - 45, 10 * sin((0..) + k)).fade(0.1k).shutter(0.2s) for k in 1..9",
    marks = flatten(compile(DARK + cards).frame());
  assert.equal(marks.filter((m) => m.shutter).length, 9);
  const [one, ...more] = shared(marks).filter((m) => m.shutter);
  assert.equal(more.length, 0);
  assert.equal(one.of.length, 9);
  assert.equal(longest([one]), 0.2);
  // Two lines have two films, and so has something with another time.
  assert.equal(shared(flatten(compile(`${DARK}circle(3).shutter(0.2s)\ncircle(5).shutter(0.2s)`).frame())).filter((m) => m.shutter).length, 2);
  assert.equal(shared(flatten(compile(`${DARK}circle(k).shutter(0.1s * k) for k in 1..2`).frame())).filter((m) => m.shutter).length, 2);
});
test("while one picture of a film changes into the next, a group stays on its film", () => {
  const f = film(`frame(100, 20)
film {
  "One two three four."
    { circle(3); square(4).at(10, 0) }.shutter(0.2s)
  "Five six seven eight."
    { circle(3).at(30, 0); square(4).at(20, 0) }.shutter(0.3s)
}`),
    at = (t) => f.look(t).find((m) => m.shutter).shutter,
    [before] = at(f.start(1) - 0.1),
    [after, open, was] = at(f.start(1) + 0.3);
  assert.notEqual(before, after);
  assert.equal(was, before);
  assert.ok(near(open, 0.25, 0.049));
  assert.equal(at(f.start(1) + 1)[0], after);
});
test("a shutter of 0 s is no shutter, and one in front of a camera is an error", () => {
  assert.ok(!flatten(compile("circle(1).shutter(0s)").frame()).some((m) => m.shutter));
  const { message, hint } = wrong("eye = (from: (0, -8, 3))\n{ ball(1).shutter(0.2s); square(4) }.seen(eye)");
  assert.match(message, /belongs to the camera/);
  assert.match(hint, /after seen/);
  assert.equal(wrong("eye = (from: (0, -8, 3))\n{ ball(1); square(4) }.seen(eye).shutter(0.2s)"), null);
});
test("a hold changes a picture only at the whole multiples of its time", () => {
  const p = compile("x = 0..\ncircle(1).at(x, 0).hold(0.25s)\ncircle(2).at(x, 0)"),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).filter((m) => m.m === "circle").map((m) => m.p[0]));
  const seen = Array.from({ length: 61 }, (_, i) => at(i / 60));
  seen.forEach(([held, free], i) => {
    assert.ok(near(free, i / 60, 1e-9));
    assert.ok(near(held, Math.floor(i / 15) / 4, 1e-9), `${i}: ${held}`);
  });
  assert.ok(near(at(0.4)[0], 0.4, 1e-9), "after a jump back it shows the moment itself");
});
test("in a loop and in a function each hold keeps its own picture, and one that has come to rest shows the last value", () => {
  const src = "spin(k) = circle(k).at(min(1, 0..) * k, 0).hold(0.2s)\nspin(1)\nspin(2)\nspin(k) for k in 3..4",
    p = compile(src),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).filter((m) => m.m === "circle"));
  let now;
  for (let i = 0; i <= 90; i++) {
    now = at(i / 60);
    const t = Math.min(1, Math.floor(i / 12 + 1e-6) / 5);
    for (const m of now) assert.ok(near(m.p[0], t * m.r, 1e-9), `${i}: ${m.r} is at ${m.p[0]}`);
  }
  assert.deepEqual(now.map((m) => [m.r, m.p[0]]), [[1, 1], [2, 2], [3, 3], [4, 4]]);
});
test("a held number moves what stands beside it only when it changes", () => {
  const p = compile('row(10) { "{0.. as 1.000}".size(1).hold(0.5s); "s".size(1) }'),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).filter((m) => m.m === "text"));
  const x = [];
  for (let i = 0; i < 60; i++) {
    const [n, s] = at(i / 60);
    assert.equal(n.s, i < 30 ? "0.000" : "0.500");
    x.push(s.p[0]);
  }
  assert.equal(new Set(x).size, 2);
});
test("a held number that stays for the next sentence shows its last value there, also after a jump", () => {
  const src = 'film { "One." "{0..100 in 0.4s as 0}".size(0.3).hold(0.25s) \n "Two." + "x".size(0.3) }';
  for (const after of [0.02, 0.1, 0.4]) {
    const { look, start } = film(src);
    assert.deepEqual(texts(look(start(1) + after)).filter((s) => /^\d+$/.test(s)), ["100"], `${after}`);
  }
  // and nothing else is seen while the sentence begins
  const { look, start } = film(src);
  for (let t = start(1) - 0.3; t < start(1) + 0.8; t += 1 / 60) assert.deepEqual(texts(look(t)).filter((s) => /^\d+$/.test(s)), ["100"], `${t}`);
});
test("in a film a hold belongs to its sentence, and a dial that is dragged is followed at once", () => {
  const { look, start } = film('film { "One." 0s..; "{0..100 in 2s as 0}".size(0.3).hold(0.25s) \n "Two." "{100..200 in 2s as 0}".size(0.3).hold(0.25s) }');
  const shown = (marks) => texts(marks).map(Number).filter((x) => x >= 0);
  assert.ok(Math.max(...shown(look(start(0) + 1.4))) < 100);
  for (const t of [0.1, 0.4, 0.8]) assert.ok(shown(look(start(1) + t)).some((x) => x >= 100), `${t}: ${shown(look(start(1) + t))}`);
  const p = compile('"{0..100}".size(1).hold(10s)');
  const now = () => texts(flatten(p.frame()))[0];
  p.R.clock = 0;
  now();
  const [id] = p.R.dials.keys();
  p.R.hold(id, 0.5);
  assert.equal(now(), "50");
  p.R.hold(id, 1);
  assert.equal(now(), "100");
});
