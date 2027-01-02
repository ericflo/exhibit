// Pictures that are kept from one frame to the next, and what is computed only once
import test from "node:test";
import assert from "node:assert/strict";
import { leaves } from "../src/lang/run.js";
import { compile, difference, film, flatten, forgetful, fresh, frozen, marks } from "./help.mjs";

// How many pictures a program makes in a frame at time t, after one at another time
function made(src, t, before = t) {
  const p = compile(src);
  let n = 0;
  for (const name of ["circle", "rect", "text"]) {
    const make = p.R[name];
    p.R[name] = (...a) => (n++, make.apply(p.R, a));
  }
  for (p.R.clock of [0, before]) p.frame();
  n = 0;
  p.R.clock = t;
  flatten(p.frame());
  return n;
}
// The program shows the same as one that keeps nothing, whatever it has shown before.
function same(src, times) {
  const p = compile(src),
    q = forgetful(compile(src));
  for (const t of times) {
    p.R.clock = q.R.clock = t;
    assert.equal(difference(flatten(p.frame()), flatten(fresh(q.frame()))), null, `at ${t} s`);
  }
}
const TIMES = [0, 0.02, 0.5, 0.52, 1.9, 1.92, 0.5, 3, 3.02, 5.4, 5.42, 0.02];

test("a loop makes its pictures again only if something that it uses has changed", () => {
  const still = `t = 0s..
size = if t > 2s then 0.2 else 0.1
for k in 1..100 { circle(size).at(k / 50 - 1, 0) }
circle(0.1).at(0, t / 9s)`;
  assert.equal(made(still, 1, 0.9), 1);
  assert.equal(made(still, 2.1, 1), 101);
  assert.equal(marks(still, 1)[0].r, 0.1);
  same(still, TIMES);
});
test("so does a function that draws in a film", () => {
  const src = `film {
  "One two three four five six seven eight nine ten."
    t = 0s..
    some(4, #red)
    some(3 + floor(t / 2s), #blue).at(0, t / 9s)
}
some(n, c) = { { for k in 1..n { circle(0.1).at(k / 5, 0) } }.ink(c); rect(1, 0.1) }`;
  assert.equal(made(src, 1.1, 1), 0);
  assert.equal(made(src, 2.5, 1), 5);
  same(src, TIMES);
});
test("a loop that measures something else does so once, and is drawn again only if the result is another one", () => {
  const src = `film {
  "One two three four five six seven eight nine ten."
    t = 0s..
    bar = rect(1 + floor(t / 2s), 2).at(0, t / 9s)
    beside(bar)
}
beside(p) =
  for k in 1..20
    circle(0.1).at(p.width + k / 5, 0)`;
  assert.equal(made(src, 1.1, 1), 1); // the bar, which goes up
  assert.equal(made(src, 2.1, 1.9), 21); // it is wider as well
  same(src, TIMES);
  const p = compile(src),
    was = p.R.gauge;
  let n = 0;
  p.R.gauge = (...a) => (n++, was.apply(p.R, a));
  p.R.clock = 0;
  flatten(p.frame());
  assert.equal(n, 1);
  // What belongs to an item is measured for each, and so is what a name inside the loop stands for.
  same("t = 0..\nfor k in 1..5 { b = circle(k / 9).at(k, t); b; square(0.1).at(b.right) }", TIMES);
  same("t = 0..\nb = circle(1).at(t, 0)\nfor k in 1..2 { b = square(k).at(0, 3k); square(0.1).at(b.top) }\nb", TIMES);
  same('t = 0..\nb = circle(1).at(t, 0)\nfor k in 1..3 { for n in 1..3 { square(0.1).at(b.right + (k, n)) }; "width {b.width}".at(k, 3) }', TIMES);
});
test("a function is drawn again only if the picture that it is given is another one", () => {
  const src = (more) => `film {
  "One two three four five six seven eight nine ten."
    t = 0s..
    sun = rect(1, 2)
    many(sun${more}).at(0, t / 9s)
}
many(p) = { circle(0.1); circle(0.2); circle(0.3); p }`;
  assert.equal(made(src(""), 1.1, 1), 0);
  assert.equal(made(src(" #red"), 1.1, 1), 0);
  assert.equal(made(src(".at(t / 1s, 0)"), 1.1, 1), 3);
  // A style on the name makes it another one.
  const paint = src(".ink(if t < 2s then #red else #blue)");
  assert.equal(made(paint, 2.1, 1.9), 3);
  for (const s of [src(""), src(" #red"), paint]) same(s, TIMES);
});
test("what goes by the clock is kept from when it has stopped until it moves again", () => {
  const src = `film {
  "One two three four five six seven eight nine ten."
    dots(20)
    dots(5).at(0, 1) on "four" until "nine" by fade
    title(said)
}
dots(n) = circle(0.1).at(k / 5, 0) for k in 1..n by pop every 0.05s
title(s) = s.size(0.2).spoken`,
    { word, plan } = film(src);
  assert.equal(made(src, 0.5, 0.48), 21); // the dots pop up
  assert.equal(made(src, word("four") + 0.3, word("four") + 0.28), 6); // five more come, and the text
  assert.equal(made(src, word("seven") + 0.15, word("seven") + 0.13), 1); // only the text, in which a word comes up
  assert.equal(made(src, word("seven") + 0.27, word("seven") + 0.26), 0);
  same(src, [...Array.from({ length: 400 }, (_, i) => i / 60), ...TIMES, word("nine"), plan.total - 0.01, plan.total + 0.01]);
  // A clock that hasn't started yet, one that has come to its end, and one that goes on
  const clocks = `film {
  "One two three four five six seven eight nine ten."
    bars(0..1 after 1s in 0.5s)
    bars(1).at(0, spin(0..) / 9)
}
bars(h) = rect(0.1, h + 0.1).at(k / 5, 0) for k in 1..9
spin(t) = sin(90° * t)`;
  assert.equal(made(clocks, 0.9, 0.88), 0);
  assert.equal(made(clocks, 1.5, 1.48), 9);
  assert.equal(made(clocks, 2.5, 2.48), 0);
  same(clocks, [...Array.from({ length: 200 }, (_, i) => i / 60), ...TIMES]);
  // The same for ranges that go by a function, of numbers and of points
  const springs = `film {
  "One two three four five six seven eight nine ten."
    bars(0..1 by spring after 1s in 0.5s, (0, 0)..(1, 1) by spring in 1s)
    bars(1, (spin(0..) / 9, 0))
}
bars(h, p) = rect(0.1, h + 0.1).at(p + (k / 5, 0)) for k in 1..9
spin(t) = sin(90° * t)`;
  assert.equal(made(springs, 1.5, 1.48), 18);
  assert.equal(made(springs, 2.5, 2.48), 9);
  same(springs, [...Array.from({ length: 200 }, (_, i) => i / 60), ...TIMES]);
});
test("a picture that is kept gives the same marks in each frame", () => {
  const { look } = film(`film {
  "One two three four five six seven eight nine ten."
    dots(9)
    dots(4).at(0, t / 9s)
    t = 0s..
}
dots(n) = circle(0.1).at(k / 5, 0) for k in 1..n`),
    [, , a, b] = [1, 1.02, 1.04, 1.06].map((t) => frozen(look(t))),
    same = a.filter((m) => b.includes(m));
  assert.deepEqual(same.map((m) => m.p[1]), Array(9).fill(0));
});
// Each of the kinds of marks, with what they can say about their place
const ALL = `thing = {
  rect(2, 1, 0.2).lift(0.1) #gold
  circle(1).scale(0.4, 0.2).at(1, 0) #red
  circle(0.3).at(-1, 0).fade(0.4)
  rect(1, 0.3).at(0, 0.6).fill p => mix(#red, #blue, p.x)
  line((-1, -1), (1, -0.8)).dashed(0.1, 0.05).pen(0.03)
  "Word".size(0.3).at(0, 1)
  "Slanted".size(0.2).at(0, -1.4).spin(20°)
  circle(0.5).at(2, 0).clip(rect(0.5, 2).at(2, 0)) #teal
  { circle(0.2); rect(0.3, 0.3) }.at(-2, 0).blur(0.05)
  rect(0.3, 0.3).at(0, -2).shutter(0.1s)
}`,
  FRAME = "frame(12, 9)\nt = 0s..\n";
test("a picture that only goes to another place keeps its marks and is as it would be there", () => {
  const ways = ["at(t / 3s, t / 5s)", "scale(1 + t / 2s)", "scale(0.5).at(1 - t / 4s, 0)", "spin(70° * t / 1s)", "spin(20°).scale(1 + t / 9s).at(0, t / 9s)", "scale(1 + t / 9s, 1)", "scale(-1, 1).at(t / 9s, 0)"];
  for (const way of ways) same(`${FRAME}${ALL}\nthing.${way}`, TIMES);
  const p = compile(`${FRAME}${ALL}\nthing.at(t / 3s, 0)`),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).find((x) => x.lift));
  at(0), at(1);
  const [a, b] = [at(2), at(3)];
  // Its shadow is the same object, so nobody has made it again.
  assert.equal(a.lift, b.lift);
  assert.equal(+(b.pts[0][0] - a.pts[0][0]).toFixed(9), +(1 / 3).toFixed(9));
});
test("a picture is made again if something in it, which was kept before, depends on the place", () => {
  // The two circles fade as one while their boxes overlap, which ends when they are turned by 62°.
  const src = `${FRAME}pair = { circle(1); circle(1).at(1.9, 1) #red }.fade(0.5)
both = { pair; rect(4, 4).outline }
if t < 1s then pair else both.spin(62° * max(0, t / 1s - 2))`;
  assert.deepEqual([2, 3].map((t) => marks(src, t).filter((x) => x.m === "layer").length), [1, 0]);
  same(src, [0, 0.1, 0.2, 1, 1.1, 1.2, 2.1, 2.2, 3, 3.1]);
});
test("a picture keeps its marks in all places where it stands", () => {
  const p = compile(`${FRAME}${ALL}\n{ thing.scale(0.2).at(k - 6, 0); ring(1).at(k - 6, t / 9s) } for k in 1..11`),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).filter((x) => x.m !== "frame" && !(x.m === "circle" && !x.fill)));
  at(0), at(1);
  const [a, b] = [at(2), at(3)];
  assert.equal(a.length, 110);
  for (const [i, x] of a.entries()) assert.equal(x, b[i]);
});
test("a picture keeps its marks in a hundred places, while there are more of them in each frame", () => {
  for (const [from, to] of [["1", "n"], ["301 - n", "300"]]) {
    const p = compile(`${FRAME}drop = { circle(0.2); rect(0.1, 0.4) }\nn = 100 + floor(240 * t / 1s)\ndrop.at(k / 30 - 5, 0) for k in ${from}..${to}`),
      [, , , , a, b] = [0, 1, 2, 3, 4, 5].map((i) => ((p.R.clock = i / 60), flatten(p.frame()).filter((m) => m.m === "circle")));
    assert.deepEqual([a.length, b.length], [116, 120]);
    // Marks are stored when they are needed for the second time.
    assert.ok(b.filter((m) => a.includes(m)).length >= 108);
  }
});
test("a picture in many places is as it would be there, while some of them come, fade, move and go", () => {
  const drop = "drop = { circle(0.2); rect(0.1, 0.4).at(0, 0.2) #teal }";
  for (const row of [
    "drop.at(k / 4 - 5, 0).fade(clamp(t / 1s - k / 10, 0, 1)) for k in 1..40",
    "drop.at(k / 4 - 5, 0) for k in 1..40 if (k + floor(4 * t / 1s)) mod 7 > 0",
    "drop.at(k / 4 - 5, if k mod 3 == 0 then t / 9s else 0) for k in 1..40",
    "drop.at(k / 4 - 5, 0).scale(if k == round(9 * t / 1s) then 2 else 1) for k in 1..40",
  ])
    same(`${FRAME}${drop}\n${row}`, TIMES);
});
test("a line of a film is drawn again only while something in it moves", () => {
  const src = `film {
  "One two three four five six seven eight nine ten."
    circle(0.1)
    circle(0.2).at(1, 0) on "four" by fade
    dots on "six"
    circle(size).at(-1, 0)
}
dots = { circle(0.1).at(k / 5, 1) for k in 1..5 every 0.1s by pop }
size = if t > 4s then 0.3 else 0.1
t = 0s..`;
  const f = film(src),
    at = (word, by) => made(src, f.word(word) + by, f.word(word) + by - 0.02);
  assert.equal(at("two", 0), 0);
  assert.equal(at("four", 0.2), 1);
  assert.ok(at("six", 0.3) >= 5);
  assert.equal(at("ten", 0), 0);
  assert.equal(made(src, 4.01, 3.99), 1);
  same(src, [...TIMES, ...["four", "six"].flatMap((w) => [0, 0.02, 0.2, 0.22, 0.6, 1].map((by) => f.word(w) + by)), f.word("four")]);
});
test("while a picture turns into another one, what is the same in both keeps its marks", () => {
  const f = film(`film {
  "One two three four."
    wall
    circle(0.1)
  "Five six seven eight."
    wall
    circle(0.2)
}
wall = { square(0.1).at(k / 5, 1) for k in 1..30 }`),
    looks = [0.02, 0.1, 0.2, 0.3, 0.5, 0.6].map((by) => f.look(f.start(1) + by)),
    wall = (marks) => marks.filter((m) => m.m === "path");
  // In the middle of the way, those of the second picture take over.
  for (const [i, j] of [[1, 2], [2, 3], [4, 5]]) {
    assert.equal(wall(looks[i]).length, 30);
    wall(looks[i]).forEach((m, n) => assert.ok(m === wall(looks[j])[n]));
  }
  assert.notEqual(wall(looks[3])[0], wall(looks[4])[0]);
});
test("what a loop uses can come from a function around it, or from a function that it was given", () => {
  same(`t = 0s..
u = t / 1s
outer(k) = {
  heights = [k * i for i in 1..4]
  bars(wide) = for h in heights { rect(wide, h / 9).at(h / 9 - 1, 0) }
  bars(0.1); bars(0.2)
}
outer(1 + floor(u))`, TIMES);
  same(`t = 0s..
u = t / 1s
grown(x) = x * (1 + u)
kept(x) = 2x
bars(f) = for k in 1..5 { rect(0.1, f(k) / 20).at(k / 5 - 0.6, 0) }
bars(grown); bars(kept).at(0, 0.5)
tall = [(name: "a", f: grown), (name: "b", f: kept)]
for x in tall { bars(x.f) }`, TIMES);
  same(`t = 0s..
u = t / 1s
fan(n) = {
  turned(k) = 20deg * k * u
  for k in 1..n { rect(1, 0.02).spin(turned(k)) }
}
fan(5)`, TIMES);
});
test("a list that goes into another one is used as well", () => {
  const src = (dots) => `n = 1..3 by 1 in 2s
xs = [0.2, 0.4, 0.6].take(n)
dots(xs) = ${dots}
dots(xs)`;
  for (const dots of ["for x in xs.reverse { circle(0.1).at(x, 0) }", "for x in [0, ...xs] { circle(0.1).at(x, 0) }", "{ for x in [...xs, 0.8] { circle(0.1).at(x, 0) } }.ink(#red)"]) {
    same(src(dots), TIMES);
    assert.ok(marks(src(dots), 2).length > marks(src(dots), 0).length, dots);
  }
});
test("only what a picture has used counts", () => {
  // The first sentence doesn't show the wave. So its clock starts with the second one, and the box stays as it is until then.
  const src = `film {
  "One, two, three."
    box()
  "Four, five, six."
    box(waving: yes)
}
box(waving = no) = {
  rect(2, 1)
  wave if waving
}
wave = circle(0.1).at(k / 5, (0..) / 9) for k in 1..3`;
  assert.equal(made(src, 1.1, 1), 0);
  const p = compile(src),
    high = (at) => ((p.R.clock = at), leaves(flatten(p.frame())).filter((m) => m.m === "circle").map((m) => m.p[1]));
  p.R.clock = 0;
  p.frame();
  const start = p.film.plan.shots[1].start + 0.25;
  for (const d of [0.1, 0.3, 0.6, 1]) for (const y of high(start + d)) assert.ok(Math.abs(y - d / 9) < 1e-6, `${d} s: ${9 * y}`);
  same(src, TIMES);
});
test("a claim in which nothing moves is checked once", () => {
  const p = compile(`t = 0s..
squares = [n * n for n in 1..20]
keep sum(squares) == 2870
for n in squares { keep n < 500 }
keep t < 9s
for n in squares { keep n >= t / 1s - 2 }
circle(1)`),
    { keep } = p.R,
    ids = [];
  p.R.keep = (id, ...more) => (ids.push(id), keep.call(p.R, id, ...more));
  p.rebuild();
  assert.equal(new Set(ids).size, 2);
  assert.equal(ids.length, 21);
  for (p.R.clock of [0, 1, 10]) {
    ids.length = 0;
    p.frame();
    assert.equal(ids.length, 21);
    assert.equal(p.R.checks.size, 4);
  }
  // The numbers can still be changed, and then the claim is checked again.
  assert.deepEqual([...p.R.checks.values()].map((c) => c.ok), [true, true, false, false]);
  assert.ok(p.retune(p.src.replace("2870", "2871")));
  p.rebuild();
  p.frame();
  assert.equal([...p.R.checks.values()][0].ok, false);
});
test("a color made of the ink is another one on another paper", () => {
  same(`film by wipe in 0.6s {
  scene "One" { paper(#white)
    "One two three four." parts(3)
    "Five six." parts(3).at(0, 1) }
  scene "Two" { paper(#black)
    "Seven eight nine ten." parts(3)
    parts(4).at(0, 1) }
}
quiet = mix(#coral, #ink, 0.4)
parts(n) = for k in 1..n { rect(0.3, 0.3).at(k / 2 - 1, 0) #quiet; "{k}".at(k / 2 - 1, 0) }`, [0.1, 0.12, 1.5, 1.6, 2.2, 2.3, 2.4, 2.5, 3.5, 3.6, 1.5]);
});
test("things keep their names in a film if their pictures are kept", () => {
  same(`film {
  "One two three four."
    house(1); house(2).at(1, 0)
  "Five six seven."
    house(2); house(1).at(1, 0); house(1).at(-1, 0)
  "Eight nine."
    house(1).at(0, 1); { house(2) } #red
}
house(n) = { rect(0.4, 0.2 * n); for k in 1..n { circle(0.1).at(0, k / 5) } }`, [0.3, 0.32, 1, 1.02, 1.8, 1.9, 2, 2.1, 2.9, 3.2, 3.25, 3.3, 3.4, 4, 1, 1.02]);
});
test("rows in rows, boxes and neighbors are as large as before, however often they are measured", () => {
  same(`frame(1000, 600)
t = 0s..
card(n) = column(8, left) { "number {n}".bold; "{n * n}".fade(0.6) }.boxed(20, 10)
cards = row(20) { for n in 1..3 { card(n) } }
cards
card(12).below(cards, 20, left)
column(4) { cards.scale(0.5); cards.scale(if t > 1s then 0.7 else 0.3) }.at(0, -200)`, TIMES);
});
test("a point that a function returns is computed once and not once for each coordinate", () => {
  const p = compile(`bent(k) = (noise(k), noise(2k), noise(3k))
way(k) = 2 * bent(k) + bent(k + 1) - bent(k + 2) / 3
circle(0.1).at(way(1).x, unit(way(2)).y)`),
    { noise } = p.R;
  let n = 0;
  p.R.noise = (...a) => (n++, noise.apply(p.R, a));
  p.rebuild();
  p.frame();
  assert.equal(n, 18);
});
test("an ellipse is as round as its size on the page needs", () => {
  const round = (r, tall) => {
    const m = marks(`frame(1000, 1000)
circle(${r}).scale(1, ${tall})`).find((m) => m.pts);
    let most = 0;
    // The largest distance between a side and the true curve
    for (let i = 0; i < m.pts.length; i++) {
      const [x, y] = [0, 1].map((j) => (m.pts[i][j] + m.pts[(i + 1) % m.pts.length][j]) / 2);
      most = Math.max(most, (1 - Math.hypot(x, y / tall) / r) * r);
    }
    return { n: m.pts.length, most };
  };
  for (const r of [2, 20, 200, 480]) assert.ok(round(r, 0.6).most < 0.06, `${r}: off by ${round(r, 0.6).most}`);
  assert.ok(round(2, 0.6).n < round(200, 0.6).n / 3);
});
test("a picture that depends on the paper is made again in a scene with another one", () => {
  const src = `frame(100, 100)
title(s) = s.size(10).lift(4, #ink.r)
film {
  scene "Light" { paper(#ffffff, #000000); "The first sentence." title("A") }
  scene "Dark" { paper(#000000, #ffffff); "The second sentence." title("A") }
}`;
  same(src, TIMES);
  assert.deepEqual([0, 3].map((t) => marks(src, t).find((m) => m.s === "A").lift[2]), [0, 1]);
});
test("a picture in space that is kept is the one that would be made now", () => {
  const things = `things(h) = { square(1).raised(h) #teal; ball(0.4).at(1, -1, 0.4) #red; line((-1, 0, 0.1), (0, -1.5, 1.2)).pen(0.12).dashed(0.1, 0.1, slant: 40°); ring(0.5).tube(0.1).at(-1, 1, 0.1) }`,
    room = (h, eye) => `t = 0s..
${things}
{ square(6) #sand; things(${h}).shadow.blur(0.05); things(${h}) }.seen(${eye})`;
  // The camera moves, then the light, then the things, and last the frame.
  same(room("1", "from: (3 + t / 9s, -7, 4)"), TIMES);
  same(room("1", "from: (3, -7, 4), light: (sin(20° * t / 1s), -1, 2)"), TIMES);
  same(room("1 + t / 9s", "from: (3, -7, 4)"), TIMES);
  same(`t = 0s..
frame(1000 + 20 * (t / 1s), 1000)
${things}
{ things(1).shadow; things(1) }.seen(from: (3, -7, 4), blur: 0.1)`, TIMES);
});
test("the shadow of a group changes with each thing that joins it, moves in it or leaves it", () => {
  const group = (light = "") => `t = 0s..
n = floor(t / 1s)
pin(k) = { line((0, 0, 0), (0.1, 0, 0.8)).pen(0.08); ball(0.3).at(0.1, 0, 1); square(0.5).raised(0.2 * k) }.at(k, -k / 2)
pins = { for k in 1..n + 1 { pin(k) }; pin(5 + t / 9s); if n < 3 then pin(-1) }
{ pins.shadow; pins }.seen(from: (3 + t / 9s, -7, 4)${light})`;
  same(group(), TIMES);
  same(group(", light: (sin(20° * t / 1s), -1, 2)"), TIMES);
});
test("a shadow keeps its shape while the camera moves, and changes with its things and with the light", () => {
  const shadows = (body) => {
    const p = compile(`t = 0s..\n${body}`);
    return [1, 1.1].map((t) => {
      p.R.clock = t;
      return leaves(flatten(p.frame())).find((m) => m.shade);
    });
  };
  // The camera is straight above and moves sideways, so all points move by the same amount.
  const [a, b] = shadows("ball(0.4).at(0, 0, 1).shadow.seen(from: (t / 1s, 0.0001, 9), to: (t / 1s, 0, 0))"),
    by = b.pts[0][0] - a.pts[0][0];
  assert.ok(Math.abs(by) > 0.01 && a.pts.length === b.pts.length);
  a.pts.forEach((p, i) => assert.ok(Math.abs(b.pts[i][0] - p[0] - by) < 1e-6 && Math.abs(b.pts[i][1] - p[1]) < 1e-6));
  for (const moving of ["ball(0.4).at(0, 0, 1 + t / 1s).shadow.seen(from: (0, 0.0001, 9))", "ball(0.4).at(0, 0, 1).shadow.seen(from: (0, 0.0001, 9), light: (-t / 1s, 0, 1))"]) {
    const [c, d] = shadows(moving);
    assert.ok(Math.abs(c.pts[0][0] - d.pts[0][0]) > 1e-3, moving);
  }
});
