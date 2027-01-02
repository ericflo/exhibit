// The meaning of programs: numbers, units, names, functions, lists, blocks.
import test from "node:test";
import assert from "node:assert/strict";
import { retype } from "../src/lang/lex.js";
import { picture } from "../src/node/picture.js";
import { tuck } from "../src/stage/draw.js";
import { claims, compile, flatten, marks, near, says, worth, wrong } from "./help.mjs";

const table = (name, rows) =>
  test(name, () => {
    for (const [expr, want, defs] of rows) assert.equal(worth(expr, defs), want, `${defs ? defs + " ; " : ""}${expr}`);
  });

table("sums", [
  ["2 + 3 * 4", "14"],
  ["2^3^2", "512"],
  ["-2²", "−4"],
  ["(-2)²", "4"],
  ["7 mod 3", "1"],
  ["-1 mod 3", "2"],
  ["1/3", "0.333"],
  ["√2²", "2"],
  ["|3 - 7|", "4"],
  ["2(3 + 4)", "14"],
  ["2x³", "54", "x = 3"],
  ["6 / 2x", "1", "x = 3"], // a number in front binds tighter than division
  ["1/2x", "0.167", "x = 3"],
  ["10⁻²", "0.01"],
  ["6.02e23 / 1e23", "6.02"],
]);

table("units", [
  ["9.8m/s² * (3s)² / 2", "44.1 m"],
  ["20m / 9.8m/s²", "2.04 s²"],
  ["√(2 * 20m / 9.8m/s²)", "2.02 s"],
  ["3m/s * 2s", "6 m"],
  ["60mph * 90min", "90 mile"],
  ["60mph / 30mph", "2"],
  ["10kph * 2h", "20 km"],
  ["1AU / 299792458m/s", "499 s"],
  ["100W * 3s", "300 J"],
  ["2kW * 3h", "6 kW·h"],
  ["5kg·m/s² + 1N", "6 N"],
  ["6.67e-11m³/kg/s² * 5.97e24kg / (6371km)²", "9.81 m/s²"],
  ["3km + 500m", "3.5 km"],
  ["90°", "90°"],
  ["25%", "25%"],
]);

// A share of something is measured like that thing.
table("percentages", [
  ["25% * 80km", "20 km"],
  ["80km * 25%", "20 km"],
  ["25% * 80", "20"],
  ["80 * 25%", "20"],
  ["50% * 90°", "45°"],
  ["50% * 50%", "25%"],
  ["(50%)²", "25%"],
  ["√(25%)", "50%"],
  ["30% / 2", "15%"],
  ["80 / 25%", "320"],
  ["10s / 50%", "20 s"],
  ["88% / 44%", "2"],
  ["1 + 5%", "105%"],
  ["1000 * (1 + 10%)²", "1210"],
  ["2x", "0.6", "x = 30%"],
  ["5% / 1s", "5 %/s"],
  ["5% / 1s * 3s", "15%"],
  ["80km * 5% / 1h", "4 km/h"],
  ["3 / 8 * 100%", "37.5%"],
  ["3km * 100%", "3 km"],
  ["a.width", "280", "a = box(560 * 50%, 100)"],
  ["ceil(a.width / 100)", "3", "a = box(560 * 50%, 100)"],
]);

test("2g is two grams, unless the program defines a number called g", () => {
  assert.equal(worth("2g"), "2 g");
  assert.equal(worth("2 * g", "g = 5"), "10");
  assert.throws(() => worth("2g", "g = 5"), (e) => /“2g” could be a mass \(g\), or 2 times your own g/.test(e.message) && /write 2 \* g/.test(e.hint));
  assert.throws(() => worth("9.8m/s²", "s = 5"), /could be a time \(s\), or your own s/);
  assert.throws(() => worth("f(1)", "f(s) = s + 2s"), /could be a time/);
  // A star called s has nothing to do with seconds.
  assert.equal(worth("2s", "s = circle(1)"), "2 s");
});
test("colors add up, and an average of them is a color", () => {
  const g = "g = rgb(0.1, 0.1, 0.1)";
  for (const e of ["g + g + g + g", "sum(g for k in 1..4)", "sum([g, g, g, g])", "mean(g for k in 1..4) * 4", "mean([g, g]) * 4"]) assert.equal(worth(e, g), "#666666", e);
  assert.throws(() => worth("max([g, g])", g), /max only works on numbers/);
});
test("fit sets the size of a graph", () => {
  const src = (more) => `{ plot(x => x², 0..300); dot((300, 90000)) }.fit(10, 6)${more}`;
  const dot = (more) => marks(src(more)).find((m) => m.m === "dot").p.map((x) => +x.toFixed(6));
  assert.deepEqual(dot(""), [5, 3]);
  assert.deepEqual(dot(".rightOf(square(2), 1)"), [12, 3]);
  // Lines keep their width and labels keep their size.
  const [a, b] = ["plot(x => x², 0..300)", "plot(x => x², 0..300).fit(10, 6)"].map((s) => marks(s).filter((m) => m.m === "path").map((m) => +m.thick.toFixed(6)));
  assert.deepEqual(a, b);
  assert.equal(worth("square(2).fit(3, 5).height"), "5");
  assert.equal(worth("plot(x => x * 1m, 0s..9s).fit(4cm, 3cm).width"), "4 cm");
  assert.throws(() => marks("square(1).fit(3, 2cm)"), /The width here is a plain number and the height is a length/);
});
test("a label that would be cut off is moved inward", () => {
  // The anchor, the start and end of the label, the size of the picture, and the margin.
  assert.equal(tuck(50, 30, 70, 200, 4), 0);
  assert.equal(tuck(10, -10, 30, 200, 4), 14);
  assert.equal(tuck(195, 175, 215, 200, 4), -19);
  assert.equal(tuck(100, -20, 220, 200, 4), 0);
  // If the anchor leaves the picture, the label goes with it, without a jump.
  let was = null;
  for (let x = -60; x <= 260; x++) {
    const at = x + tuck(x, x - 20, x + 20, 200, 4);
    if (was != null) assert.ok(at - was >= 0 && at - was <= 1);
    was = at;
  }
  assert.equal(-60 + tuck(-60, -80, -40, 200, 4), -36);
});
test("functions can return functions", () => {
  const add = "add(a) = b => a + b";
  assert.equal(worth("add(3)(4)", add), "7");
  assert.equal(worth("inc(2)", add + "\ninc = add(1)"), "3");
  assert.equal(worth("[1, 2].map(add(10))", add), "[11, 12]");
  assert.equal(worth("twice(twice(add(1)))(2)", add + "\ntwice(f) = x => f(f(x))"), "6");
  assert.equal(worth("comp(sq, inc)(3)", "comp(f, g) = x => f(g(x))\nsq(x) = x²\ninc(x) = x + 1"), "16");
  assert.equal(worth("double(4)", "scale(k) = {\n  m = k * 10\n  p => p * m\n}\ndouble = scale(2)"), "80");
  assert.equal(worth("r.f(1)", add + "\nr = (f: add(2), k: 2)"), "3");
  assert.throws(() => worth("fs[1](2)", add + "\nfs = [add(k) for k in 1..3]"), /A loop can’t make functions/);
  // With a dial in it, in a claim, and in a picture.
  const src = "w = 1..5\nadd(a) = b => a + b\nmore = add(w)\nr = (f: add(w), k: 2)\nkeep more(2) == w + 2\n\"{r.f(1)} {more(1)}\"\nplot(more, 0..3)";
  assert.equal(claims(src)[0].status, "proved");
  assert.ok(marks(src).length > 2);
});

test("a list or a record can hold different functions, and an if can choose one", () => {
  assert.equal(worth("fs[2](3)} {fs[3](0)} {fs[1](0)", "fs = [sin, x => x², x => 3]"), "9 3 0");
  assert.equal(says('ways = [(name: "one", f: x => x), (name: "two", f: x => 2x)]\n"{w.name} {w.f(1)}" for w in ways'), "one 1 two 2");
  assert.equal(worth("f(0)} {(if a < 0 then sin else cos)(0)", "a = 1\nf = if a > 0 then sin else cos"), "0 1");
  // They can be given on, also to the library, and can use what is known where they were made.
  assert.equal(says('twice(f, x) = f(f(x))\n"{twice(g, 3)}" for g in [x => x + 1, x => 2x]'), "5 12");
  assert.equal(says('"{[1, 2].map(f)}" for f in [x => 2x, x => x²]'), "[2, 4] [1, 4]");
  assert.equal(says('make(k) = (name: "m{k}", f: x => x + k)\n"{m.name}: {m.f(1)}" for m in [make(1), make(5)]'), "m1: 2 m5: 6");
  // A function can give back such a record, and another one can be given it.
  const block = "block(y) = (top: x => x + y, bed: x => x - y)\nthick(b) = b.top(3) - b.bed(3)\nboth(b) = thick(b) + b.top(0)";
  assert.equal(worth("thick(block(2))} {both(block(5))", block), "4 15");
  assert.equal(says(`${block}\ntotal(blocks) = sum(b.top(1) for b in blocks)\n"{both(block(k))} {total([block(k), block(1)])}" for k in 1..2`), "3 4 6 5");
  const drawn = marks("ball(c) = circle(1).ink(c)\nbox(c) = square(2).ink(c)\nx.draw(x.color) for x in [(draw: ball, color: #red), (draw: box, color: #blue)]");
  assert.deepEqual(drawn.map((m) => m.m), ["circle", "path"]);
  assert.match(wrong("fs = [x => x, x => 2x]\npaint(p => hue(fs[1](p.x)))").message, /every pixel/);
  assert.match(wrong('make(k) = { f = x => x + k; [f, sin] }\n"{f(1)}" for f in make(2)').message, /known only where it was made/);
});
test("a function that calls itself more than once remembers its results", () => {
  assert.equal(worth("fib(80)", "fib(n) = if n < 2 then n else fib(n - 1) + fib(n - 2)"), "2.34 × 10¹⁶");
  assert.equal(worth("ways(15, 15)", "ways(0, b) = 1\nways(a, 0) = 1\nways(a, b) = ways(a - 1, b) + ways(a, b - 1)"), "155,117,520");
  assert.equal(worth("least(300)", "coins = [1, 5, 12]\nleast(0) = 0\nleast(n) = 1 + min(least(n - c) for c in coins if c <= n)"), "25");
  assert.equal(worth("total(40)", "add(n) = (old: if n > 1 then total(n - 1) else 0, new: n)\ntotal(n) = add(n).old + add(n).new"), "820");
  // The number r is another one in each frame.
  const p = compile('r = 1..2 in 1s\nx(0) = 1\nx(n) = r * x(n - 1) + 0 * x(n - 1)\n"{x(40)}"'),
    at = (t) => ((p.R.clock = t), flatten(p.frame())[0].s);
  p.frame();
  const [a, b] = [at(0.1), at(0.9)];
  assert.notEqual(a, b);
  assert.equal(at(0.1), a);
  // One that looks at a clock is computed again each time, because a trail asks for other moments.
  const { code } = compile('g(n) = (0s..) / 1s + if n > 0 then h(n - 1) else 0\nh(n) = if n < 1 then 0 else g(n - 1) + g(n - 1)\n"{h(4)}"');
  assert.doesNotMatch(code, /notebook/);
  // Claims in it are checked in each frame.
  assert.equal(claims('f(n) = {\n  keep n >= 0\n  if n < 2 then n else f(n - 1) + f(n - 2)\n}\n"{f(12)}"').length, 1);
});
test("a function that calls itself can compute with points", () => {
  assert.equal(worth("f((1, 2), 5)", "f(p, n) = if n == 0 then p else (f(p, n - 1) + f(p, n - 1)) / 2"), "(1, 2)");
  assert.equal(worth("f((4, 8), 2)", "f(p, n) = if n == 0 then p else f(p, n - 1) / 2"), "(1, 2)");
});
test("a function can use an empty list as the value of an input", () => {
  const f = "f(n, other = []) = if n > 1 then other[n - 1][1] else 0";
  assert.equal(worth("f(1)} {f(2, [[5, 6]])", f), "0 5");
  assert.match(wrong(f + '\n"{f(2)}"').message, /This list is empty/);
  assert.equal(marks("bars(xs) = row(2, bottom) { square(x) for x in xs; if |xs| == 5 { circle(1) } }\nbars([])\nbars([10, 20])").length, 2);
});
test("shuffle doesn't mix up two lists of the same length", () => {
  const [a, b] = JSON.parse(`[${worth("mixed([1, 2, 3, 4, 5, 6])}, {mixed([11, 12, 13, 14, 15, 16])", "mixed(xs) = shuffle([[x, x] for x in xs])")}]`);
  assert.deepEqual(a.map(([x]) => x).sort(), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(b.map(([x]) => x - 10).sort(), [1, 2, 3, 4, 5, 6]);
});
test("the gradient of a function that was given to another one", () => {
  const both = "bowl(x) = x²\nboth(f, x) = [f(x), ∇f(x), f(2)]";
  assert.equal(worth("both(bowl, 3)", both), "[9, 6, 4]");
  assert.equal(worth("go(2)} {go(5)", both + "\ngo(k) = both(x => k * x², 3)"), "[18, 12, 8] [45, 30, 20]");
  // A flow that only uses it that way
  assert.equal(marks("bowl(x) = x²\nrolling(up, from) = flow (x: from, x': 0) {\n  x'' = -∇up(x)\n}\ndot((rolling(bowl, 2).x, 0))")[0].p[0], 2);
});
test("a function takes a block as one picture and as the list of its lines", () => {
  const block = "{ circle(1); square(1); circle(2) }";
  assert.equal(marks(`stack(xs) = column(xs, 1)\nstack ${block}`).length, 3);
  assert.equal(says(`count2(xs) = "{|xs|} {|xs.at(1, 1)|}"\ncount2 ${block}`), "3 1");
  assert.equal(says('count2(xs) = "{|xs|}"\ncount2 { circle(k) for k in 1..4 }\ncount2 { circle(1); if yes { circle(1); circle(2) } }'), "4 3");
  assert.equal(marks(`second(xs) = xs[2]\nsecond ${block}`)[0].m, "path");
  // A block with one value is still that value.
  assert.equal(worth("twice { y = 3; y² }", "twice(x) = 2x"), "18");
  assert.equal(worth("total { k² for k in 1..3 }", "total(xs) = sum(xs)"), "14");
});
test("a loop in braces is one picture", () => {
  const xs = (src) => marks(src).filter((m) => m.m === "circle").map((m) => m.p[0]);
  assert.deepEqual(xs('icon = { circle(1).at(0, k) for k in 1..3 }\nrow(1) { icon; square(2) }'), [-1.5, -1.5, -1.5]);
  assert.deepEqual(xs('icon = { circle(1).at(0, k) for k in 1..3 }\nicon[2].at(5, 0)'), [5]);
});
test("a method takes a block as its first input after the picture", () => {
  assert.equal(marks("square(3).clip { circle(1); square(1).at(1, 1) }")[0].m, "layer");
  assert.equal(says('beside(a, parts, gap = 2) = "{|parts|}, {gap}"\nsquare(1).beside { circle(1); ring(2) }'), "2, 2");
  assert.equal(says('beside(a, parts, gap = 2) = "{|parts|}, {gap}"\nsquare(1).fade(0.5).beside(gap: 3) { circle(1); ring(2) }'), "2, 3");
  // After what a loop or an if looks at, the braces belong to them.
  assert.equal(says('for x in [3, 1, 2].sort { "{x}" }'), "1 2 3");
  assert.equal(wrong("c = (icon: circle(1))\nc.icon { ring(2) }").message, "“icon” is a picture, not a function, so it can’t take inputs.");
  assert.equal(wrong("c = (icon: circle(1))\nc.icon(3)").message, "“icon” is a picture, not a function, so it can’t take inputs.");
});
test("a function whose inputs all have a value can be drawn by its name", () => {
  const you = "you(c = #red, r = 1) = circle(r).ink(c)\n";
  assert.equal(marks(you + "you")[0].r, 1);
  assert.equal(marks(you + "you.scale(3)")[0].r, 3);
  assert.equal(marks(you + "row(1) { you; you(#blue, 2) }").length, 2);
  assert.match(wrong("me(c) = circle(1).ink(c)\nme").message, /function/);
});
test("a line can begin with the color of the picture before it", () => {
  const [a, b] = marks("circle(1)\n  .at(3, 4)\n  #red\nsquare(1)\n  #blue");
  assert.ok(a.ink[0] > a.ink[2] && b.ink[2] > b.ink[0]);
  assert.equal(marks("circle(1)\n#red").length, 2);
});

test("a text goes on in the next line if that is indented more", () => {
  assert.equal(says('"one two\n  three   \n    four"'), "one two three four");
  assert.deepEqual(marks('n = 5\n"one {n}\n  two {n + 1} three\\n\n  four {"five\n    six".bold}\n  "').filter((m) => m.m === "text").map((m) => m.s), ["one 5 two 6 three", "four five six"]);
  // Two spaces in a line stay two.
  assert.equal(says('"a  b"'), "a  b");
  // What comes after it is a line of its own, and errors are where they were made.
  assert.equal(marks('"one\n  two"\ncircle(1)\n  .at(3, 0)').find((m) => m.m === "circle").p[0], 3);
  assert.equal(wrong('"one\n  two {three} four"').at, "three");
  // Without a quote at the end, the error is about the line where the text begins.
  for (const src of ['"one two\ncircle(1)', 'film {\n  "One two\n    circle(1)\n  "Three."\n    circle(2)\n}', 'x = {\n    "one two\n  }\n  "a"', '"one two\n\n  three"', '"one two'])
    assert.deepEqual([wrong(src).message, wrong(src).at.trim().replace(/^"one/, '"One')], ["This text has no closing quote.", '"One two'], src);
  assert.match(wrong('"one two\nthree"').hint, /indent that line more/);
  assert.equal(claims('x = 3\nkeep x > 2, "a note\n  in two lines"').length, 1);
  assert.equal([...compile('x = 3\nkeep x > 2, "a note\n  in two lines"').keeps.values()][0].note, "a note in two lines");
});
test("a condition can stand in the line after its picture", () => {
  const r = (src) => marks(src).filter((m) => m.m === "circle").map((m) => m.r);
  assert.deepEqual(r("n = 3\ncircle(k)\n  if k != 2\n  for k in 1..n"), [1, 3]);
  assert.deepEqual(r("n = 3\ncircle(1)\n  if n > 3 and\n    n < 9\ncircle(2)\n  if (n >\n    2)"), [2]);
  // An if with a block or a then is a line of its own.
  assert.deepEqual(r("n = 3\ncircle(1)\nif n > 3 { circle(2) }\nif n > 3 then circle(3) else circle(4)\nif n > 2 { circle(5) }"), [1, 4, 5]);
});

test("outside of a film, a range that goes by a function comes back the same way", () => {
  const p = compile("dot((0..3 by spring in 1s, 0))"),
    at = (t) => ((p.R.clock = t), flatten(p.frame())[0].p[0]);
  assert.equal(at(0), 0);
  assert.ok(near(at(0.25), 2.4522, 1e-4) && near(at(0.5), 3.2631, 1e-4) && near(at(1), 3), "on its way to 3");
  // It rests for 0.45 seconds.
  assert.ok(near(at(1.4), 3));
  for (const t of [0.1, 0.25, 0.5, 0.9]) assert.ok(near(at(1.45 + t), at(1 - t)), `${t} s after it has started to go back, it is at ${at(1.45 + t)}`);
  assert.ok(near(at(2.5), 0));
});
test("changing numbers without recompiling", () => {
  const to = (src, ...v) => retype(src, new Map(v.map((x, i) => [i, x])));
  for (const [src, v, want] of [
    ["(0, 0)", ["-0.3", "2"], "(-0.3, 2)"],
    ["a - 2", ["-1"], "a + 1"],
    ["a + 2", ["-1"], "a - 1"],
    ["a-2", ["-1"], "a+1"],
    ["(-2, 1)", ["-5"], "(5, 1)"],
    ["x = -2", ["-5"], "x = 5"],
    ["x = -2", ["5"], "x = -5"],
    ["3 * -2", ["3", "-5"], "3 * 5"],
    ["2²", ["-3"], "(-3)²"],
    ["|x| - 2", ["-1"], "|x| + 1"],
    ["-- 1\n2..-2", ["-1", "4"], "-- 1\n-1..-4"],
  ])
    assert.equal(to(src, ...v), want, src);
});

table("functions", [
  ["f(3)", "9", "f(x) = x²"],
  ["3.f", "9", "f(x) = x²"],
  ["f(2, 3)", "8", "f(x, y) = x^y"],
  ["2.f(3)", "8", "f(x, y) = x^y"],
  ["fact(5)", "120", "fact(0) = 1\nfact(n) = n * fact(n - 1)"],
  ["fib(10)", "55", "fib(0) = 0\nfib(1) = 1\nfib(n) = fib(n - 1) + fib(n - 2)"],
  ["twice(x => x + 1, 5)", "7", "twice(f, x) = f(f(x))"],
  ["sum(k² for k in 1..4)", "30"],
  ["mean([2, 4, 9])", "5"],
  ["max(3, 8)", "8"],
  ["max(3, 8, 5)", "8"],
  ["min(3, 1m / 50cm, 5)", "2"],
  ["floor((1.5, 2.7))", "(1, 2)"],
  ["round((14, 27), 10)", "(10, 30)"],
  ["(7.5, -1) mod 2", "(1.5, 1)"],
  ["(7, 5) mod (3, 2)", "(1, 1)"],
  ["(130cm, 2m) mod 1m", "(30 cm, 0 cm)"],
  ["inRows(1, 5)", "(−2, 0)"],
  ["inRows(7, 5, (2, 3))", "(−2, −3)"],
  ["[mix(xs, 1.5), mix(xs, 3), mix(xs, 0), mix(xs, 9)]", "[3, 2, 1, 2]", "xs = [1, 5, 2]"],
  ["mix([(0, 0), (2, 4)], 1.5)", "(1, 2)"],
  ["(if 3 > 2 then 10 else 20)", "10"],
]);

table("lists", [
  ["[1..5]", "[1, 2, 3, 4, 5]"],
  ["[1..9 by 3]", "[1, 4, 7]"],
  ["xs[1]", "3", "xs = [3, 1, 4]"],
  ["|xs|", "3", "xs = [3, 1, 4]"],
  ["sort(xs)", "[1, 3, 4]", "xs = [3, 1, 4]"],
  ["xs ++ [5]", "[3, 1, 4, 5]", "xs = [3, 1, 4]"],
  ["xs.where(> 2)", "[3, 4]", "xs = [3, 1, 4]"],
  ["[n² for n in 1..9 if n mod 2 == 1]", "[1, 9, 25, 49, 81]"],
  ["rest", "[2, 3]", "[first, ...rest] = [1, 2, 3]"],
  ["take([1..9], 2)", "[1, 2]"],
]);

test("a function of the program is used before one of the library, also after a dot", () => {
  assert.equal(worth('"{square(2).area} {area(square(2))}"', "area(p) = 7"), "7 7");
  assert.equal(worth("(3).double", "double(x) = 2x"), "6");
});
test("the order of definitions doesn't matter", () => {
  assert.equal(says('"{a + b}"\na = b + 1\nb = 2'), "5");
  const drawn = marks("circle(2)\nsquare(1)").map((m) => m.m);
  assert.deepEqual(drawn, ["circle", "path"]);
});

test("numbers inside text", () => {
  assert.equal(says('x = 3\n"{x} is not {8}"\n"{x + 1}"'), "3 is not 8 4");
  assert.equal(says('"{1}{2}{3}"\ny = 7\n"{y}"'), "123 7");
});

test("a block draws the lines without a name", () => {
  assert.equal(marks("badge(s) = {\n  r = 2\n  circle(r)\n  ring(2r)\n}\nbadge(1)").length, 2);
});

test("a loop ends at the end of its line", () => {
  assert.equal(marks("n = 3\ndot((k, 0)) for k in 1..4\nif n > 2 then circle(1) else dot((0, 0))").length, 5);
  assert.equal(marks("dot((k, 0)) for k in 1..4 if k > 2").length, 2);
  assert.equal(worth("ks", "ks = [k for k in 1..4\n  if k > 2]"), "[3, 4]");
});
test("a loop after an else is around the whole choice", () => {
  assert.equal(worth("[if x > 1 then 0 else 1 for x in [1, 2, 3]]"), "[1, 0, 0]");
  assert.equal(worth("sum(if x > 1 then x else 10 for x in [1, 2, 3])"), "15");
  assert.equal(worth("[if x > 2 then 0 else if x > 1 then 1 else 2 for x in 1..3]"), "[2, 1, 0]");
});
test("records in a list can have different kinds of pictures", () => {
  const src = `row(n) = circle(1).at(3k, 0) for k in 1..n
make(n) = (mark: row(n), size: n)
all = [make(3), (mark: circle(1), size: 1), (mark: "none", size: 0)]
`;
  assert.deepEqual([1, 2, 3].map((k) => marks(src + `all[${k}].mark`).map((m) => m.m)), [["circle", "circle", "circle"], ["circle"], ["text"]]);
  assert.equal(marks(src + "each.mark for each in [make(j) for j in 1..3] ++ [(mark: circle(1), size: 1)]").length, 7);
  assert.equal(marks(src + "pick(k) = if k > 1 then make(3) else (mark: ring(1), size: k)\npick(1).mark; pick(2).mark").length, 4);
});
test("a function can call itself inside a sum", () => {
  assert.equal(worth("team(1)", "kids = [[2, 3], [4], [], []]\nteam(n) = 1 + sum(team(j) for j in kids[n])"), "4");
});
test("random numbers are the same every time", () => {
  assert.equal(worth("sum(random(50, 0..1))"), worth("sum(random(50, 0..1))"));
  assert.equal(worth("sum(shuffle([1..50]))"), "1275");
});

test("the derivative of any function, exactly", () => {
  for (const [f, x, want] of [["x³", 2, "12"], ["sin(x)", 0, "1"], ["exp(2x)", 0, "2"], ["1/x", 2, "−0.25"], ["ln(x)", 4, "0.25"], ["√x", 4, "0.25"], ["x^x", 1, "1"], ["|x|", -3, "−1"]]) assert.equal(worth(`∇f(${x})`, `f(x) = ${f}`), want, `slope of ${f} at ${x}`);
});

// ---------------------------------------------------------------- comparing and printing numbers
test("equality is relative to the size of the numbers", () => {
  const same = (a, b) => worth(`if ${a} == ${b} then 1 else 0`) === "1";
  assert.ok(!same("1nm", "2nm"), "one nanometer is not two");
  assert.ok(!same("1.6e-19J", "3.2e-19J"), "nor are two tiny energies");
  assert.ok(!same("(1nm, 0nm)", "(2nm, 0nm)"), "nor two points");
  assert.ok(same("0.1 + 0.2", "0.3") && same("0.1m + 0.2m", "0.3m") && same("3km", "3000m") && same("cos(90°)", "0"));
  assert.equal(worth("if 0.1 + 0.2 <= 0.3 then 1 else 0"), "1", "what is equal is also at most");
  const [p] = claims("a = 1e-19J..9e-19J\nkeep a == 2a\n\"{a}\"");
  assert.equal(p.status, "broken");
  assert.match(p.say, /1 × 10⁻¹⁹ J is not 2 × 10⁻¹⁹ J/);
});
test("numbers are printed with three significant digits and a readable unit", () => {
  for (const [e, want] of [["1 / 60", "0.0167"], ["0.000275", "0.000275"], ["1 / 3", "0.333"], ["2 / 3 * 100", "66.67"], ["1234.5678", "1235"], ["0.5", "0.5"], ["0.0049km", "4.9 m"], ["5000000m", "5000 km"], ["0.002s", "2 ms"], ["0.03m", "0.03 m"], ["384400km", "384,400 km"], ["11184m/s", "11.18 km/s"], ["343m/s", "343 m/s"], ["299792458m/s", "299,792 km/s"], ["0.004m/s", "4 mm/s"], ["0kg", "0 kg"]])
    assert.equal(worth(e), want, e);
});
test("lines of text are stacked", () => {
  const ys = (src) => marks(src).filter((m) => m.m === "text").map((m) => m.oy);
  const [a, b, c] = ys('"one"\n"two"\n1 + 2');
  assert.ok(a > b && b > c, "in the order they were written");
  assert.deepEqual(ys('circle(1)\n"alone"'), [0]);
  assert.deepEqual(ys('"one".at(0, 1)\n"two".at(0, 1)'), [0, 0], "unless they have been put somewhere");
  const [up, down] = ys('note = { "one"; "two" }\nsquare(1)\nnote.above(square(1))');
  assert.ok(up > down && down === 1, "and above something they stay above it");
  // Two explanations, the second below the first.
  const two = marks("f(x) = x² + 1\nf(2)?\nf(3)?", 5).filter((m) => m.m === "text");
  const low = (s) => Math.min(...two.filter((m) => m.s === s).map((m) => m.p[1]));
  assert.ok(low("5") > low("f") + 1, "they don't overlap");
});
test("a function can return a flow", () => {
  const D = "fall(from) = flow (y: from, y': 0) {\n  y'' = -2\n  when y == 0 => stop\n}\n";
  assert.equal(says(D + 'b = fall(4)\n"{b.y} {b(1).y} {b(9).y} {fall(9)(2).y}"', 2), "0 3 0 5");
  assert.equal(says(D + '"{fall(h).y}" for h in [1, 2]', 1), "0 1");
  assert.equal(says("grow(k) = flow 1 { grow' = k * grow }\n[0, 1].map(grow)", 1), "1 2.72");
});

test("a range between two lists", () => {
  assert.equal(worth("xs", "xs = mix([1, 2], [3, 6], 0.5)"), "[2, 4]");
  // The place in a list can move.
  assert.deepEqual(marks("circle(1).at(mix([(0, 0), (4, 0), (4, 4)], 1..3 in 2s))", 1)[0].p, [4, 0]);
  assert.equal(worth("k.a", "k = mix((a: 1m, b: 2), (a: 3m, b: 4), 0.5)"), "2 m");
  assert.equal(marks("xs = [1, 2]..[3, 6]\nfor x in xs { square(1).at(3x, 0) }").length, 2);
  assert.match(wrong("xs = [1, 2]..[3]\nfor x in xs { square(1).at(x, 0) }", 1).message, /One of these lists has 2 in it, and the other has 1/);
  assert.match(wrong("mix([1, 2], [3], 0.5)").message, /One of these lists has 2/);
});
test("smooth and clamp work with units", () => {
  assert.equal(worth("smooth(10m, 5m, 15m)"), "0.5");
  assert.equal(worth("clamp(7cm, 1cm, 5cm)"), "5 cm");
  assert.match(wrong("smooth(10m, 5s, 15s)").message, /should match/);
  assert.match(wrong("smooth(10m)").message, /should match/);
  assert.match(wrong("clamp(7cm, 1s, 5s)").message, /should match/);
});
test("a number that is rounded to one of a unit is shown in it", () => {
  assert.equal(worth("round(7924.8mm, 1ft)"), "26 ft");
  assert.equal(worth("round(135min, 1h)"), "2 h");
  assert.equal(worth("round(70h, 1day)"), "3 days");
  assert.equal(worth("round(1.53s, 100ms)"), "1.5 s");
  assert.equal(worth("round(7924.8mm, 5mm)"), "7925 mm");
});
test("floor allows for rounding errors", () => {
  assert.equal(worth("floor(360° / 120°)"), "3");
  assert.equal(worth("ceil(360° / 120°)"), "3");
  assert.equal(worth("[floor(0.3 / 0.1), 0.3 mod 0.1, floor(2.9), ceil(2.1)]"), "[3, 0, 2, 3]");
  assert.equal(worth("floor(-0.5)"), "-1".replace("-", "−"));
});
test("a name that is also a unit", () => {
  // Where only a time fits, 2.4s is in seconds, whatever s is.
  marks("t = 0..1 in 2.4s\ns = 10t\ncircle(s)", 1);
  const e = wrong("s = 2s\ncircle(1)\ns");
  assert.match(e.hint, /is also a unit, but the s defined in the program is used/);
});
test("a plain 0 fits any axis", () => {
  const graph = "plot(x => 3m * x / 1s, 0s..2s)\n";
  for (const ok of ["dot((0, 5m))", "dot((1s, 0))", "dot((0, 0))", "line((0, 1m), (0, 5m))", "dot((0, 5m)).thick(2) #red"]) {
    marks(graph + ok);
    marks(ok + "\n" + graph);
  }
  for (const no of ["dot((1, 5m))", "dot((0m, 5m))", "dot((0, 5s))", "dot((0, 5m)).at(1m, 0m)", "p = if 1 > 0 then (0, 5m) else (1m, 5m)\ndot(p)"]) assert.match(wrong(graph + no)?.message ?? "nothing", /One of these is drawn with/, no);
  assert.match(wrong("trail((a, b) => (a, b))").hint, /trail\(ago => /);
});
test("the steps have a sign between two numbers", () => {
  // With x = 5, 3x² is 3 × 5². Without the sign it would look like 35².
  const words = marks("x = 5\nf(k) = k + 3x² + 3(x / 2)\nf(1)?", 20).filter((m) => m.m === "text").map((m) => m.s);
  const second = words.slice(words.indexOf("=", words.indexOf("=") + 1) + 1);
  assert.deepEqual(second.slice(0, second.indexOf("=")), ["1", "+", "3", "×", "5", "2", "+", "3", "×", "5", "2"]);
});
test("a pixel function can use values from the place where it was written", () => {
  const drawn = marks(`bars(n, share) = { for k in 1..n { square(1).at(k, 0) } }.fill(p => mix(#red, #blue, share(p.y)))
twice(n, share) = { bars(n, share); bars(n, share).at(0, 2) }
two(n, q) = twice(n, y => 0.5 + y + q)
two(4, 0.2)`);
  assert.equal(drawn.length, 8);
  for (const m of drawn) assert.deepEqual([...m.paint.u], [0.2]);
});
test("a new line ends a line in a block that is inside parentheses", () => {
  assert.equal(marks(`double(p) = { p; p.at(3, 0) }
double({
  r = 1
  for k in 1..3 { ring(r * k / 3) }
})`).length, 6);
});
test("a 0 in a list of points fits any unit", () => {
  assert.equal(worth("points[1].y + points[2].y", "points = [(1s, 0), (2s, 3)]"), "3");
  assert.equal(worth("points[2].y", "points = [(1s, 3m), (2s, 0)]"), "0 m");
  assert.match(wrong("[(1s, 2), (2s, 3m)]").message, /should match/);
});
test("a function can use its own result in its input", () => {
  assert.equal(worth("grown(1, 8, [])", "grown(a, b, xs) = if a == b then xs ++ [count(xs) + 1] else grown(floor((a + b) / 2) + 1, b, grown(a, floor((a + b) / 2), xs))"), "[1, 2, 3, 4, 5, 6, 7, 8]");
  assert.equal(worth("h(4).heights", "h(n) = if n == 0 then (heights: [1], sum: 0) else { q = h(n - 1); (heights: q.heights ++ [count(q.heights) * 2], sum: q.sum + n) }"), "[1, 2, 4, 6, 8]");
  assert.equal(worth("ack(2, 3)", "ack(m, n) = if m == 0 then n + 1 else if n == 0 then ack(m - 1, 1) else ack(m - 1, ack(m, n - 1))"), "9");
  // A mistake in such a branch is still one.
  assert.match(wrong('f(n) = if n == 0 then 1 else count(f(n - 1))\n"{f(2)}"').message, /count needs a list here, but this is a plain number/);
  assert.match(wrong('f(n) = if n == 0 then f(1) else f(n - 1)\n"{f(3)}"').message, /never stops calling itself/);
  // Once the type of such a function is known, an error in what uses it is told as it is.
  assert.match(wrong("sums(n) = if n == 0 then 0 else sums(n - 1) + n\none(k) = circle(k)\nshow(n) = { k = sums(n); one(k, 2) }\nshow(3)").message, /one takes one input, and this gives it 2/);
});
test("the second part of and and or is computed only if it is needed", () => {
  const xs = "xs = [1, 2]\n";
  assert.equal(says(xs + 'big(i) = i <= 2 and { a = xs[i]; a + a > 3 }\n"{big(1)} {big(2)} {big(3)}"'), "no yes no");
  assert.equal(says(xs + 'ok(i) = i > 2 or max(x * xs[i] for x in xs) > 2\n"{ok(1)} {ok(2)} {ok(3)}"'), "no yes yes");
  // A step of an explanation isn't there if it wasn't computed.
  assert.equal(says(xs + "f(i) = i <= 2 and xs[i] > 1\nf(3)?").match(/no item|undefined/), null);
  // So a function can call itself there, in a program and for each pixel.
  assert.equal(says('even(n) = n == 0 or odd(n - 1)\nodd(n) = n > 0 and even(n - 1)\n"{even(3)} {even(4)}"'), "no yes");
  assert.equal(says('prime(n, d) = d * d > n or (n mod d > 0 and prime(n, d + 1))\n"{where([2..20], n => prime(n, 2))}"'), "[2, 3, 5, 7, 11, 13, 17, 19]");
  const { lines } = compile("out(z, c, n) = |z| > 2 or (n < 30 and out((z.x² - z.y², 2z.x * z.y) + c, c, n + 1))\npaint(p => if out((0, 0), p, 0) then #gold else #navy)").shaders[0];
  assert.match(lines.join("\n"), /continue;/);
  assert.match(wrong("f(n) = n > 0 and not f(n - 1)\npaint(p => if f(3) then #coral else #navy)").message, /has to be the last thing it does/);
});
test("a shadow falls straight down or to a side", () => {
  const lift = (h) => marks(`circle(1).lift(${h})`)[0].lift.map((x) => +x.toFixed(6));
  assert.deepEqual(lift("0.2"), [0, -0.2, 1]);
  assert.deepEqual(lift("(0.1, -0.3), 1.2"), [0.1, -0.3, 1.2]);
  // It keeps its direction when the picture is turned, and grows with it.
  assert.deepEqual(marks("circle(1).lift((0.1, -0.3)).spin(90°).scale(2)")[0].lift.map((x) => +x.toFixed(6)), [0.2, -0.6, 1]);
});
test("the path of an SVG file has exact numbers", () => {
  const xs = (d, defs = "") => marks(`${defs}\nsvg("${d}")`)[0].pts.map((p) => p[0]);
  assert.deepEqual(xs("M−40 20H40"), [-40, 40]);
  assert.deepEqual(xs("M{x} 0H{y}", "x = -40.123456\ny = 12345.5"), [-40.123456, 12345.5]);
});
test("a list of computed texts holds texts", () => {
  assert.equal(worth("sums[2]", 'sums = ["{k} plus {k}" for k in 1..2]'), "2 plus 2");
  assert.equal(worth("|letters(sums[1])|", 'sums = ["{k} plus {k}" for k in 1..2]'), "8");
  // Without the brackets a loop over texts is a picture.
  assert.equal(marks('"{k}".at(k, 0) for k in 1..3').length, 3);
  assert.equal(marks('row(["n{k}" for k in 1..3])').length, 3);
});
test("an empty list can be used like any other", () => {
  const rows = [["any(k == 3 for k in [])", "no"], ["all(k.name == 3 for k in [])", "yes"], ["|[].where(== 3)|", "0"], ["|[|k| + sin(k) for k in []]|", "0"], ["sum(k^2 for k in [])", "0"]];
  for (const [expr, want] of rows) assert.equal(worth(expr), want, expr);
  // A function that is given one, also from inside itself
  const missing = "missing(xs, others) = [x for x in xs if all(x != y for y in others)]";
  assert.equal(worth("missing([1, 2], [])", missing), "[1, 2]");
  assert.equal(worth("up(4)", "up(0) = []\nup(n) = [x + 1 for x in up(n - 1)] ++ [1]"), "[4, 3, 2, 1]");
  assert.match(wrong("f(xs) = xs.first\nf([])?").message, /empty list/);
  // The message names the place, also if the list is only empty later.
  for (const end of ["first", "last"]) {
    const e = wrong(`t = 0s..\nxs = [k for k in 1..3 if k > t / 1s]\ncircle(xs.${end})`, 4);
    assert.match(e.message, /This list is empty/);
    assert.equal(e.at, `xs.${end}`);
  }
});
test("letters of a picture are pictures at their places, and text is what a picture says", () => {
  const t = 't = "on a\\nhill".size(1)\n',
    whole = marks(t + "t"),
    each = marks(t + "x for x in t.letters").filter((m) => m.s !== "");
  assert.equal(each.map((m) => m.s).join(""), "onahill", "without the space");
  assert.equal(new Set(each.map((m) => m.p[1])).size, whole.length, "on both lines");
  assert.equal(worth('|"on a".letters|'), "4", "a plain text gives all of its letters");
  assert.equal(says(t + '"{[x.text for x in t.letters]}"'), says('"{["o", "n", "a", "h", "i", "l", "l"]}"'));
  assert.equal(says(t + '"{t.words[2].text}"'), "a");
  assert.equal(says(t + '"{|t.text|}"'), String("on a\nhill".length));
  assert.equal(says('"{circle(1).text}"'), "");
});
test("a list can be written inside a pixel function if it is the same for all pixels", () => {
  const near = "near(p, points) = any(|p - q| < r for q in points)\nr = 0.1..0.2";
  assert.equal(marks(`${near}\npaint(p => if near(p, [(0, 0), (r, 1)]) then #red else if near(p, []) then #gold else #blue)`).length, 1);
  assert.match(wrong("b = 3\npaint(p => { b = p.x; if any(p.y < k for k in [b, 2]) then #red else #blue })").message, /can’t make a list/);
});
test("a question mark at the end of a line asks about the whole line", () => {
  assert.match(says("f(x) = x²\nf(3) > 5?", 9), / = yes$/);
  assert.match(says("[1, 2] ++ [3]?", 9), / = \[1, 2, 3\]$/);
  assert.match(says("20 + 3?", 9), / = 23$/);
});
test("a fill or an image is made again only if something in it changes", () => {
  const p = compile(`k = 0..1
still = { circle(1).fill(p => mix(#coral, #navy, |p|)); image("a.png", 2).fade(p => 1 - |p|) }
still.at(3k, 0)
circle(1).fill(p => mix(#coral, #navy, k * |p|))
wave(t) = circle(1).fill(p => rgb(sin(t * |p|), 0, 0))
first = wave(2)
first; wave(5k)`);
  let made = [];
  for (const name of ["fill", "mask", "image"]) {
    const was = p.R[name];
    p.R[name] = function (...a) {
      made.push(name);
      return was.apply(this, a);
    };
  }
  const frame = () => ((made = []), flatten(p.frame()), made.join(" "));
  assert.equal(frame(), "fill fill", "those with k");
  // The size of an image is known when its file is there.
  p.R.photos = { count: 0, get: () => null };
  frame();
  assert.equal(frame(), "fill fill");
  p.R.photos = { count: 1, get: () => ({ w: 4, h: 1 }) };
  assert.match(frame(), /image/);
  assert.equal(frame(), "fill fill");
  const tall = flatten(p.frame()).find((m) => m.of?.[0].paint?.image).of[0].pts.map(([, y]) => y);
  assert.ok(near(Math.max(...tall) - Math.min(...tall), 0.5), `${tall}`);
});
test("a color can have an opacity", () => {
  assert.equal(says('c = #coral.fade(0.4)\n"{c}"'), "#ff6a4a.fade(0.4)");
  assert.equal(says('"{#coral.fade(0.5).fade(0.5).opacity} {#coral.opacity} {(2 * #coral.fade(0.3)).opacity}"'), "0.25 1 0.3");
  // What can't be seen adds nothing to a mixture.
  assert.equal(says('"{mix(#red, #blue.fade(0), 0.5)} {mix(#red, #blue.fade(0), 1).opacity}"'), "#e23b3b.fade(0.5) 0");
  assert.equal(says('"{mean([#red, #blue.fade(0)])} {mean(#red.fade(k) for k in 0..1)}"'), "#e23b3b.fade(0.5) #e23b3b.fade(0.5)");
  // It's still a square if it is drawn, and any picture can have it.
  const [a, b] = marks("#coral.fade(0.5).at(2, 0)\ncircle(1).ink(#coral.fade(0.5))");
  for (const m of [a, b]) assert.deepEqual([m.ink.map((x) => +x.toFixed(2)), m.alpha], [[1, 0.42, 0.29, 0.5], 1]);
  assert.match(wrong("c = #coral.fade(0.4) + #red\ncircle(1).ink(c)").message, /with an opacity can’t be added/);
  assert.match(wrong("circle(1).fill(p => #red * #blue.fade(p.x))").message, /with an opacity can’t be multiplied/);
  assert.match(wrong("circle(1).fill(p => sum(#red.fade(k * p.x) for k in 1..3))").message, /can’t be added up/);
  assert.match(wrong("flow (c: #red.fade(0.5)) { c' = #blue / 1s }").message, /an opacity can’t flow/);
  assert.match(wrong("a = circle(1)\nrect(4, 4).fill(p => a.fade(p.x))").message, /fade can’t be used here/);
});
test("a function is compiled once for all colors, and once more for colors with an opacity", () => {
  const hex = (i) => "#" + (0x100000 + 7919 * i).toString(16),
    calls = Array.from({ length: 70 }, (_, i) => `f((warm: ${hex(i)}, cold: ${hex(i + 99)})).at(${i}, 0)`);
  assert.equal(marks(`f(c) = circle(5).ink(c.warm)\n${calls.join("\n")}`).length, 70);
  assert.equal(says('f(c) = c.opacity\n"{f(mix(#red, #blue, 0.5))} {f(#red.fade(0.5))} {f(#red)}"'), "1 0.5 1");
  assert.match(wrong("f(x, n) = if n > 0 then f([x], n - 1) else 1\nf(1, 3)").message, /with a new kind of input every time/);
});
test("functions that call each other get their types from the cases that end", () => {
  const all = {
    "3": 'add(n) = (old: if n > 1 then total(n - 1) else 0, new: n)\ntotal(n) = add(n).old + add(n).new\n"{add(3).old}"',
    "(3, 6)": 'a(n) = if n > 0 then b(n - 1) else (0, 0)\nb(n) = a(n) + (1, 2)\n"{a(3)}"',
    "[1, 1, 2, 3, 4]": 'a(0) = [1]\na(n) = b(n - 1) ++ [n]\nb(n) = c(n)\nc(n) = a(n)\n"{a(4)}"',
    "6 [1, 0, 2, 4]": 'a(0) = (x: 0, y: [1])\na(n) = b(n - 1)\nb(n) = { p = a(n); (x: p.x + 2, y: p.y ++ [p.x]) }\n"{a(3).x} {a(3).y}"',
    "3.2 cm": 't(n) = if n == 0 then 1cm else u(n - 1) + 1cm\nu(n) = t(n) + 1mm\n"{t(2)}"',
  };
  for (const [is, src] of Object.entries(all)) assert.equal(says(src), is);
  assert.match(wrong('f(n) = g(n)\ng(n) = f(n)\n"{f(1)}"').message, /never stops calling itself/);
});
test("a list that is made from the one before it can be used in a loop", () => {
  assert.equal(says('list(0) = [1, 2]\nlist(c) = [2 * n for n in list(c - 1)]\n["{list(1)[n]}" for n in 1..2]'), "2 4");
});
test("a record of which one part moves can still be read part by part", () => {
  const [a] = marks("time = 0..\nbees = (color: #red, icon: circle(10time))\nnumbers(1)\nnumbers(n) = circle(100n).ink(bees.color)", 1);
  assert.deepEqual([a.r, a.ink.map((x) => +x.toFixed(2))], [100, [0.89, 0.23, 0.23, 1]]);
});
test("a clock can be shifted and scaled, and a range can go below zero", () => {
  const at = (x, t = 2) => says(`t = ${x}\n"{t}"`, t);
  assert.deepEqual(["0s.. - 0.5s", "0s.. / 1s", "0.. * 2 + 1"].map((x) => at(x)), ["1.5 s", "2", "5"]);
  // Where the sign belongs to the number, it is the other end of a range.
  assert.deepEqual([at("0..-3"), at("0.. -3")].map((x) => x[0]), ["−", "−"]);
});
test("a loop and a condition can each have a line of their own after the picture", () => {
  const xs = (src) => marks(src).filter((m) => m.m === "circle").map((m) => m.p[0]);
  assert.deepEqual(xs("circle(1).at(k, 0) #red\n  for k in 1..5\n  if k mod 2 == 1"), [1, 3, 5]);
  // Braces in the line after the condition are another picture.
  assert.deepEqual(xs("{\n  circle(1).at(1, 0)\n    if 1 > 2\n  {\n    circle(1).at(2, 0)\n  }\n}"), [2]);
  assert.deepEqual(xs("circle(1)\nif 1 > 2 {\n  circle(1).at(2, 0)\n}"), [0]);
});
test("the texts of a list as one text", () => {
  assert.equal(worth('join(["red", "green"], ", ")'), "red, green");
  assert.equal(worth('join(letters("north").take(3))'), "nor");
  assert.equal(worth('|letters(join([]))|'), "0");
  assert.equal(worth('["{k}²" for k in 1..3].join(" + ")'), "1² + 2² + 3²");
  assert.match(wrong('join([1, 2], ", ")').hint, /Turn the items into texts/);
});
test("a value with the name of a function of the library doesn't hide it after a dot", () => {
  assert.equal(worth('"{"hello".letters[1]} {letters[2]}"', 'letters = ["a", "b"]'), "h b");
  assert.equal(worth("[3, 1].sort[1] + sort", "sort = 5"), "6");
  // A function of the program with that name takes its place.
  assert.equal(worth('"hello".letters', 'letters(t) = "{t}!"'), "hello!");
});
test("a picture that isn't there takes no room in a row", () => {
  const xs = (src) => marks(`frame(200, 100)\n${src}`, 0).filter((m) => m.m === "circle").map((m) => Math.round(m.p[0] * 10) / 10);
  assert.deepEqual(xs("row(10) { circle(20) if no; circle(30) }"), [0]);
  assert.deepEqual(xs("row(10) { circle(20); {}; circle(30) }"), xs("row(10) { circle(20); circle(30) }"));
  assert.deepEqual(xs("row(10) { circle(20).fade(0); circle(30) }"), xs("row(10) { circle(20); circle(30) }"), "one that can't be seen has its place");
  const ys = marks("frame(200, 100)\ncolumn(10) { circle(20) if no; circle(30) }", 0).filter((m) => m.m === "circle").map((m) => m.p[1]);
  assert.deepEqual(ys, [0]);
});
test("a random number that belongs to a number or to a square of the grid", () => {
  const all = Array.from({ length: 1000 }, (_, k) => +worth(`round(chance(${k}), 0.0001)`));
  assert.ok(all.every((x) => x >= 0 && x <= 1));
  assert.ok(new Set(all.map(String)).size > 550, "different numbers for different things"); // of about 630, because three digits are shown
  const mean = all.reduce((a, b) => a + b) / 1000,
    next = all.slice(1).reduce((a, x, i) => a + (x - 0.5) * (all[i] - 0.5), 0) / 999 / (1 / 12);
  assert.ok(near(mean, 0.5, 0.03), `${mean}`);
  assert.ok(near(next, 0, 0.1), `neighbors have nothing to do with each other: ${next}`);
  for (const same of ["chance(2.9) == chance(2)", "chance(2, 1.0) == chance(2, 1)", "chance((3.4, 5.9)) == chance((3, 5))"]) assert.equal(worth(same), "yes", same);
  for (const other of ["chance(2) != chance(2, 1)", "chance((3, 5)) != chance((5, 3))", "chance(-1) != chance(1)"]) assert.equal(worth(other), "yes", other);
});
test("a shader gets the same random numbers and places", () => {
  const p = compile(`frame(20, 10)
  rect(20, 10).fill(p => rgb(chance(p), (p mod (6, 4)).y / 4, mix([0.2, 0.8], 1.5 + p.y / 10)))`),
    { canvas } = picture(p, { width: 20, height: 10 });
  for (const [x, y] of [[0, 0], [7, 3], [19, 9], [10, 5]]) {
    const at = 3 * (y * 20 + x),
      [i, j] = [x - 10, 4 - y];
    const want = [`chance((${i}, ${j}))`, `${j + 0.5} mod 4 / 4`, `mix([0.2, 0.8], ${1.5 + (j + 0.5) / 10})`].map((s) => +worth(`round(${s}, 0.0001)`));
    want.forEach((v, k) => assert.ok(near(canvas.px[at + k], v, 0.01), `${x}, ${y}, ${k}: ${canvas.px[at + k]} instead of ${v}`));
  }
});
test("shuffle has another order for each second input", () => {
  const src = "all = [shuffle([1..40], k) for k in 1..3]\n";
  assert.equal(says(src + '"{all[1] == all[2]} {all[2] == all[3]} {sort(all[3]) == [1..40]}"'), "no no yes");
});
test("a function with the name of a method says that it takes its place", () => {
  const e = wrong("at(place, table) = table[place]\ncircle(1).at(2, 3)");
  assert.match(e.message, /at takes two inputs, and this gives it 3/);
  assert.match(e.hint, /at is a function of this program, so \.at\(…\) isn’t the one in the library/);
});
