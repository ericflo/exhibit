// Pages with margins, rows and tables, the program's own colors, and the other short forms that a long program needs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inkOf } from "../src/lang/color.js";
import { LEAD } from "../src/lang/film.js";
import { bounds, loops } from "../src/lang/run.js";
import { widthOf } from "../src/lang/type.js";
import { picture } from "../src/node/picture.js";
import { all, claims, compile, film, flatten, marks, near, says, seen, texts, worth, wrong } from "./help.mjs";

const close = (a, b, say = "", by) => assert.ok(near(a, b, by), `${say} ${a} instead of ${b}`);
const PAGE = "frame(160, 90, 10)\n";
// The box of a mark as [left, bottom, right, top]
const box = (m) => bounds([m]);
const deep = (marks) => marks.flatMap((m) => [m, ...deep(m.of ?? [])]);
const around = (pts) => [Math.min, Math.max].flatMap((f) => [0, 1].map((i) => f(...pts.map((p) => p[i]))));
const boxes = (marks) => seen(marks).filter((m) => ["path", "circle"].includes(m.m)).map(box);
// The same with texts
const drawnBoxes = (marks) => seen(marks).filter((m) => ["path", "circle", "text"].includes(m.m)).map(box);
const inks = (src) => seen(marks(src)).filter((m) => m.m !== "frame" && m.m !== "paper").map((m) => m.ink);
// The color of the pixel in the middle of a picture
function middle(src, at = 0, x = 20, y = 20) {
  const { canvas } = picture(compile(src), { width: 40, height: 40, at, words: false });
  return [0, 1, 2].map((c) => canvas.px[3 * (y * 40 + x) + c]);
}

test("a sector is a slice of a circle", () => {
  // 40 pixels show the square from -20 to 20, and y goes down in them.
  const red = (angles, x, y) => middle(`frame(40, 40)\npaper(#ffffff)\nsector(18, ${angles}) #red`, 0, 20 + x, 19 - y)[1] < 0.5;
  assert.deepEqual([[10, 4], [4, 10], [-6, 10], [10, -6], [17, 12]].map(([x, y]) => red("0°, 90°", x, y)), [true, true, false, false, false]);
  assert.deepEqual([[10, 4], [-6, 10], [-10, -6]].map(([x, y]) => red("-90°, 45°", x, y)), [true, false, false]);
  for (const whole of ["0°, 360°", "90°, 900°", "0°, -360°"]) assert.ok([[10, 4], [-6, 10], [-10, -6], [10, -6]].every(([x, y]) => red(whole, x, y)), whole);
  assert.ok(![[10, 4], [-6, 10]].some(([x, y]) => red("30°, 30°", x, y)), "a slice that is nothing");
});
test("the round corners of a path are arcs of circles", () => {
  const pts = (src) => flatten(compile(`frame(1000, 1000)\n${src}`).frame()).find((m) => m.m === "path").pts,
    from = ([x, y], all) => all.map((p) => Math.hypot(p[0] - x, p[1] - y));
  // At a right angle the radius is the number that is given, as in a rectangle with round corners.
  const bend = pts("path([(0, 0), (300, 0), (300, 300)], 100)").slice(1, -1);
  assert.ok(from([200, 100], bend).every((r) => near(r, 100, 1e-9)));
  assert.deepEqual([bend[0], bend.at(-1)].map((p) => p.map(Math.round)), [[200, 0], [300, 100]]);
  // The piece between two corners belongs to both, but nothing else needs the first and the last one.
  const hook = pts("path([(0, 0), (90, 0), (90, 200), (0, 200)], 90)");
  assert.ok(from([0, 90], hook.slice(1, 30)).every((r) => near(r, 90, 1e-9)));
  assert.deepEqual(pts("path([(0, 0), (300, 0), (300, 120), (0, 120)], 100)").filter((p) => p[0] === 300).map((p) => Math.round(p[1])), [60, 60]);
  // At other angles the arc begins as far from the corner, and between points on one line nothing changes.
  const sharp = pts("path([(-200, 0), (0, 0), (-160, 120)], 50)").slice(1, -1),
    apart = from([-50, 50 / 3], sharp);
  assert.ok(apart.every((r) => near(r, 50 / 3, 1e-9)), String(apart));
  assert.ok(pts("path([(0, 0), (100, 0), (200, 0)], 40)").every((p) => p[1] === 0));
  // The pieces of an arc are so short that a wide pen doesn't show them.
  assert.ok(bend.slice(2).every((p, i) => turn(bend[i], bend[i + 1], p) < 0.06));
});
test("the lines of a page stand below each other in its upper left corner", () => {
  const b = boxes(marks(`${PAGE}rect(30, 10).boxed(0)
row { rect(20, 5); rect(20, 5) }
circle(3)
column(2) { rect(8, 8) }`));
  const first = b[0];
  close(first[0], -70), close(first[3], 35);
  const [, , left, , circle, last] = b.length === 6 ? b : [null, ...b];
  assert.deepEqual(circle.map(Math.round), [-3, -3, 3, 3], "a shape stays where its coordinates put it");
  close(left[0], -70, "the row begins at the margin");
  close(last[0], -70);
  close(first[1] - left[3], 5, "the gap is half the margin");
  close(left[1] - last[3], 5);
});
test("the lines of a page stand where its frame says", () => {
  const rows = (side) => boxes(marks(`frame(160, 90, 10${side})\nrow { rect(30, 10) }\nrow { rect(10, 5) }`));
  assert.deepEqual(rows("").map((b) => [b[0], b[2]].map(Math.round)), [[-70, -40], [-70, -60]]);
  assert.deepEqual(rows(", left"), rows(""));
  assert.deepEqual(rows(", center").map((b) => [b[0], b[2]].map(Math.round)), [[-15, 15], [-5, 5]]);
  assert.deepEqual(rows(", right").map((b) => [b[0], b[2]].map(Math.round)), [[40, 70], [60, 70]]);
  assert.deepEqual(rows(", right").map((b) => [b[1], b[3]]), rows("").map((b) => [b[1], b[3]]), "they are as high up as before");
  // A line with a side of its own keeps it.
  const own = boxes(marks("frame(160, 90, 10, center)\nrow { rect(30, 10) }\nrow { rect(10, 5) }.at(left)"));
  assert.deepEqual(own.map((b) => Math.round(b[0])), [-15, -70]);
  assert.match(wrong("frame(160, 90, 10, top)").message, /at the left, at the center or at the right/);
});
test("without a margin, a text stands in the middle as before", () => {
  const [a] = seen(marks(`frame(160, 90)\n"one"`)).filter((m) => m.m === "text");
  close(a.p[0], 0);
});
test("the lines of a shot go on below those that stay for the scene", () => {
  const f = film(`${PAGE}film {
    scene "A" {
      rect(30, 10).boxed(0)
      "One two three."
      rect(10, 10).boxed(0)
      "Four five six."
      rect(20, 20).boxed(0)
    }
  }`);
  const low = (t) => boxes(f.look(t)).map((b) => b[3]).sort((a, b) => b - a);
  const [one, two] = [f.start(0) + 1, f.start(1) + 1.2];
  close(low(one)[0], 35), close(low(two)[0], 35);
  const next = (t) => low(t).find((y) => y < 34);
  close(next(one), 20), close(next(two), 20);
  // During the change of shots too
  close(next(f.start(1) + 0.3), 20);
});
test("a picture is placed by its own edges at the sides of a page", () => {
  const at = (how) => boxes(marks(`${PAGE}rect(20, 10)${how}`))[0].map((x) => Math.round(x * 100) / 100);
  assert.deepEqual(at(".at(left, top)"), [-70, 25, -50, 35]);
  assert.deepEqual(at(".at(right, bottom)"), [50, -35, 70, -25]);
  assert.deepEqual(at(".at(right - 5, 0)"), [45, -5, 65, 5]);
  assert.deepEqual(at(".at(center, top)"), [-10, 25, 10, 35]);
  assert.deepEqual(at(".at(top)"), [-10, 25, 10, 35]);
  assert.deepEqual(at(".at(left: 3, top: 5)"), [3, -5, 23, 5]);
  assert.deepEqual(at(".at(right: 3, y: 5)"), [-17, 0, 3, 10]);
  assert.deepEqual(at(".at(x: 1, bottom: 0)"), [-9, 0, 11, 10]);
});
test("the sides need a frame", () => {
  const e = wrong("rect(2, 1).at(left, 0)");
  assert.match(e.message + e.hint, /frame/);
});
test("the lines of a block are the items of a row, a column or a table", () => {
  const b = boxes(marks(`frame(160, 90)\nrow(4, bottom) { rect(10, 20); for k in 1..2 { rect(k, 6); rect(3, 3) }; if 1 > 2 { circle(1) } }`));
  assert.equal(b.length, 5);
  b.forEach((x) => close(x[1], b[0][1], "they stand on one line"));
  b.slice(1).forEach((x, i) => close(x[0] - b[i][2], 4, "the gap"));
  // { a; b } for k in … is one item for each k
  assert.equal(boxes(marks(`frame(160, 90)\nrow(4) { { rect(1, 1); rect(2, 2) } for k in 1..3 }`)).filter((x) => near(x[2] - x[0], 2)).length, 3);
  const pairs = boxes(marks(`frame(160, 90)\nrow(4) { { rect(1, 1); rect(2, 2) } for k in 1..3 }`));
  close((pairs[0][0] + pairs[0][2]) / 2, (pairs[1][0] + pairs[1][2]) / 2, "both are at the same place");
});
test("each column of a table is as wide as its widest picture", () => {
  const b = boxes(marks(`frame(160, 90)\ngrid(2, 5, left) { rect(10, 4); rect(3, 4); rect(30, 8); rect(6, 4); {}; rect(1, 4) }`));
  assert.deepEqual(b.map((x) => Math.round(x[0] - b[0][0])), [0, 35, 0, 35, 35]);
  close(b[0][1] + 2 - (b[2][1] + 4), 4 / 2 + 5 + 8 / 2, "the rows");
  assert.match(wrong("grid(0) { circle(1) }").message, /column/);
});
test("a picture is scaled, turned, leaned and mirrored around a point", () => {
  const box = (change) => bounds(marks(`p = square(2).at(3, 1)\np.${change}`), true).map((x) => Math.round(100 * x) / 100);
  assert.deepEqual(box("scale(2)"), [4, 0, 8, 4], "the origin, without a point");
  assert.deepEqual(box("scale(2, around: p.center)"), [1, -1, 5, 3]);
  assert.deepEqual(box("scale(1, 3, around: p.bottom)"), [2, 0, 4, 6]);
  assert.deepEqual(box("spin(90°, around: p.left)"), [1, 1, 3, 3]);
  assert.deepEqual(box("flip(around: p.right)"), [4, 0, 6, 2]);
  assert.deepEqual(box("lean(45°, around: (3, 0))"), [2, 0, 6, 2]);
  assert.match(wrong("square(2m).scale(2, around: (1s, 2s))").message, /a length and the other in a time/);
});
test("of two styles on the same thing the later one counts", () => {
  const colors = (src) => marks(src, 1).map((m) => m.ink?.map((x) => Math.round(255 * x).toString(16).padStart(2, "0")).join("").slice(0, 6)),
    [gold, red, blue] = ["ffbe2e", "e23b3b", "3a6bff"];
  assert.deepEqual(colors("sun = circle(1) #gold\nsun; sun.at(3, 0) #red"), [gold, red]);
  assert.deepEqual(colors("sun = circle(1) #gold\n{ sun; ring(2) } #red"), [gold, red], "in a group, each part keeps its own");
  assert.deepEqual(colors('("a" #red).boxed #gold'), [gold, red], "a box has another color than its text");
  assert.deepEqual(colors("c = circle(1).fill(p => mix(#red, #blue, p.x))\nc; c #blue; (circle(1) #red).fill(p => #blue)"), [undefined, blue, undefined]);
  // What a function is given keeps its own.
  const card = 'card(s) = { square(4); s.at(0, 1) #red }\nblue(k) = "{k}" #blue\n';
  assert.deepEqual(colors(card + 'card(blue(1)); card("a"); blue(2) #red'), [undefined, blue, undefined, red, red]);
  assert.deepEqual(colors(card + 'card({ blue(1) }); card { "a"; blue(2) }'), [undefined, blue, undefined, red, blue]);
  const strip = (body) => marks(`strip(parts) = ${body}\nstrip { square(2) #blue; square(2) #red }`).map((m) => bounds([m], true)[0]);
  assert.deepEqual(strip("row(parts, 0) #gold"), strip("row(parts, 0)"), "its parts still stand side by side");
  const texts = marks('frame(900, 900)\nheavy(s, h) = s.font("Archivo Bold", h).leading(0.85)\nheavy("one\\ntwo", 40).leading(1.2)\n"a".size(20).size(30).font("Fraunces").font("Literata")', 1).filter((m) => m.m === "text");
  assert.deepEqual(texts.map((m) => [m.size, m.leading, m.font]), [[40, 1.2, "Archivo Bold"], [40, 1.2, "Archivo Bold"], [30, undefined, "Literata"]]);
  assert.equal(marks("square(2).outline(0.1).outline(0.3)")[0].pen, marks("square(2).outline(0.3)")[0].pen);
});
test("font on a line of its own is for all texts", () => {
  const [a, b] = seen(marks(`frame(160, 90)\nfont("Archivo Bold", 12)\n"one".at(0, 0)\n"two".size(5).at(0, 20)`)).filter((m) => m.m === "text");
  assert.match(a.font, /Archivo/), assert.match(b.font, /Archivo/);
  assert.ok(near((box(a)[3] - box(a)[1]) / (box(b)[3] - box(b)[1]), 12 / 5, 0.05));
});
test("a color of the program is found by its name", () => {
  const mine = inks("square(1) #d9a300")[0];
  assert.deepEqual(inks("gold = #d9a300\nsquare(1) #gold")[0], mine);
  assert.deepEqual(inks("clay = #d9a300\n\"a\" #clay")[0], mine);
  assert.deepEqual(inks("deep(c) = mix(c, #black, 0)\ngold = deep(#d9a300)\nsquare(1) #gold")[0].slice(0, 3).map((x) => x.toFixed(4)), mine.slice(0, 3).map((x) => x.toFixed(4)));
  // A picture or a number with the name of a color doesn't change that color
  const gold = inks("square(1) #gold")[0];
  assert.deepEqual(inks("gold = circle(1)\nsquare(1) #gold").at(-1), gold);
  assert.deepEqual(inks("gold = 3\nsquare(gold) #gold").at(-1), gold);
  assert.match(wrong("square(1) #clayy").message, /no color/);
});
test("a color with some ink in it depends on the paper", () => {
  const src = (paper) => `paper(${paper})\nblue = mix(#336699, #ink, 0.5)\nsquare(9) #blue`;
  const [light, dark] = [middle(src("#white")), middle(src("#black"))];
  assert.ok(light.every((x, i) => x < dark[i] - 0.1), `${light} and ${dark}`);
  // The same in a scene with a paper of its own, and in a painted shape
  const f = (what) => `blue = mix(#336699, #ink, 0.5)\nframe(10, 10)\nfilm { scene "A" { paper(#black, #white); "One two three four." ${what} } }`;
  const plain = middle(f("square(9) #blue"), 1.5);
  middle(f("square(9).fill(p => #blue)"), 1.5).forEach((x, i) => close(x, plain[i], "", 0.02));
  assert.ok(plain.every((x, i) => x > light[i] + 0.1));
});
test("inkOf mixes again for another paper", () => {
  const ink = [0, 0, 0, 1],
    theme = { ink: [1, 1, 1, 1], paper: [0, 0, 0, 1], page: { ink, paper: [1, 1, 1, 1] } };
  const half = Object.assign([0, 0, 0, 1], { mix: [[0, 0, 0, 1], ink, 1] });
  inkOf(half, theme).forEach((x) => close(x, 1, "", 1e-3));
});
test("for i, x in xs numbers the items", () => {
  assert.equal(says(`row { "{i}{x}" for i, x in ["a", "b"] }`), "1a 2b");
  assert.equal(worth("sum(i * x for i, x in [5, 7])"), "19");
  assert.equal(worth("[i for i, x in xs if x > 1]", "xs = [1, 2, 3]"), worth("[2, 3]"));
  assert.deepEqual(boxes(marks(`frame(160, 90)\nfor i, x in [2, 4] { rect(x, 1).at(10i, 0) }`)).map((b) => (b[0] + b[2]) / 2), [10, 20]);
});
test("an input can have a value of its own", () => {
  assert.equal(worth("f(1)", "f(x, k = 2x) = k + x"), "3");
  assert.equal(worth("f(1, 5)", "f(x, k = 2x) = k + x"), "6");
  assert.equal(worth("f(1, k: 4)", "f(x, k = 2x) = k + x"), "5");
  // It is a function of one input for the library, in a painting and in a claim too.
  assert.equal(worth("[1, 2].map(f)", "f(x, k = 2) = k * x"), worth("[2, 4]"));
  const e = wrong("f(x, k = 2, j) = k * x + j\nplot(f, 0..1)");
  assert.match(e.message, /k can be left out/), assert.equal(e.at, "j");
  const [, , blue] = middle("shade(p, k = 0) = mix(#red, #blue, k + 1)\nsquare(9).fill(shade)");
  close(blue, middle("square(9) #blue")[2], "", 0.02);
  const src = "f(x, k = 2) = k * x\ng(x, k = 2x) = k + x\nx = 0..10\n\"{x}\"\n";
  for (const claim of ["f(x) == 2x", "f(x, 3) == 3x", "g(x) == 3x", "g(x, k: 1) == x + 1", "all(f(y) == 2y for y in [3, 1])"]) assert.equal(claims(`${src}keep ${claim}`)[0].status, "proved", claim);
  assert.equal(claims(`${src}keep f(x) == 3x`)[0].status, "broken");
});
test("claims can use numbered loops and records with changes", () => {
  const src = "a = (n: 1, m: 3)\nb = (...a, n: 5)\nxs = [3, 1, 4]\n\"{b.n}\"\n";
  for (const claim of ["b.n == 5 and b.m == 3", "sum(i * y for i, y in xs) == 17", "[i for i, y in xs if y > 2] == [1, 3]"]) assert.equal(claims(`${src}keep ${claim}`)[0].status, "proved", claim);
  assert.equal(claims(`${src}keep sum(i * y for i, y in xs) == 8`)[0].status, "broken");
});
test("a record can be written as another one with changes", () => {
  const defs = `a = (n: 1, name: "one", at: (0, 1))\nb = (...a, name: "two", more: 5)`;
  assert.equal(worth("b.n} {b.name} {b.more} {a.name", defs), "1 two 5 one");
  assert.match(wrong("a = [1, 2]\nb = (...a, x: 1)\n\"{b.x}\"").message, /record/);
});
test("a line can begin with the loop or the way of coming of the picture before it", () => {
  assert.equal(boxes(marks("circle(1).at(3k, 0) #red\n  for k in 1..4")).length, 4);
  assert.equal(boxes(marks("circle(1)\nfor k in 1..4 { circle(1).at(3k, 0) }")).length, 5);
  assert.equal(worth("|xs|", "xs = [k² for\n k in 1..4]"), "4");
  const f = film(`film {
    "One two three four."
    circle(1).at(3k, 0) #red
      for k in 1..4
      by pop on "three"
  }`);
  assert.equal(seen(f.look(f.word("two"))).length, 0);
  assert.equal(seen(f.look(f.word("three") + 0.8)).length, 4);
});
test("texts in a row or a column appear as they are said", () => {
  const f = film(`frame(160, 90)
film {
    "One two three four."
    column(2) { "two"; "four" }.at(0, 0).spoken
  }`);
  assert.deepEqual(texts(f.look(f.word("three"))).map((s) => s.trim()).filter(Boolean), ["two"]);
  assert.deepEqual(texts(f.look(f.word("four") + 0.4)).map((s) => s.trim()).filter(Boolean), ["two", "four"]);
});
test("by mix, the last picture of a scene turns into the first of the next", () => {
  const src = (how) => `ball = circle(1)
film {
    scene "A" { "One two three." ball }
    scene "B" ${how} { "Four five six." ball.at(8, 0) }
  }`;
  const f = film(src("by mix")),
    [x] = boxes(f.look(f.start(1) + 0.3)).map((b) => (b[0] + b[2]) / 2);
  assert.ok(x > 1 && x < 7, `on the way at ${x}`);
  const g = film(src(""));
  assert.ok(boxes(g.look(g.start(1) + 0.3)).every((b) => near(b[0] + b[2], 0, 0.1) || near((b[0] + b[2]) / 2, 8, 0.1)));
});
test("a scene keeps its own paper while the next one is drawn over it", () => {
  const src = `frame(10, 10)
over(old, new, k) = { old; new.clip(rect(20, 10).at(20 - 20k, 0)) }
paper(#white)
film by over in 1s {
    scene "A" { paper(#black, #white); "One two three four." circle(1).at(-3, 3) }
    scene "B" { "Five six seven eight." circle(1).at(-3, 3) }
  }`;
  const next = film(src).start(1);
  const rows = [-0.9, -0.7, -0.5, -0.3, -0.1, 0.1, 0.3].map((t) => {
    const { canvas } = picture(compile(src), { width: 40, height: 40, at: next + t, words: false });
    return Array.from({ length: 40 }, (_, x) => canvas.px[3 * (35 * 40 + x)]);
  });
  // The next scene comes from the right.
  assert.ok(rows.some((row) => row[1] < 0.1 && row.at(-2) > 0.9), rows.map((row) => row.map((x) => x.toFixed(0)).join("")).join("\n"));
  assert.ok(rows.flat().every((x) => x < 0.1 || x > 0.9), "and nothing is gray");
});
test("a painted shape changes its numbers step by step between two shots", () => {
  const src = `frame(10, 10)
tile(k) = square(9).fill(p => rgb(k, k, k))
film {
    "One two three four."
    tile(0)
    "Five six seven eight."
    tile(1)
  }`;
  const f = film(src),
    gray = (t) => middle(src, t)[0];
  assert.ok(gray(1) < 0.05), assert.ok(gray(f.plan.total - 0.3) > 0.95);
  const between = gray(f.start(1) + 0.35);
  assert.ok(between > 0.1 && between < 0.9, `${between}`);
});
test("an outline of several parts turns into another one part by part", () => {
  const parts = (mark, by = 1e-6) => loops(mark).map((l) => around(l).map((x) => +(by * Math.round(x / by)).toFixed(6) + 0)),
    on = (a, b, k = 0.5) => parts(marks(`mix(svg("${a}"), svg("${b}"), ${k})`)[0]),
    square = (x) => `M${x} 0H${x + 10}V10H${x}Z`;
  // What is left over comes from its middle, or goes there.
  const [two, three] = [[0, 20], [0, 20, 40]].map((xs) => xs.map(square).join(""));
  assert.deepEqual(on(two, three), [[0, -10, 10, 0], [20, -10, 30, 0], [42.5, -7.5, 47.5, -2.5]]);
  assert.deepEqual(on(three, two, 0.2)[2], [41, -9, 49, -1]);
  // A hole goes to a hole. This one is the first part of the second outline, which is drawn the other way around.
  const hole = on("M0 0H90V30H0ZM10 10V20H20V10Z", "M50 10H60V20H50ZM0 0V30H90V0Z");
  assert.deepEqual(hole, [[0, -30, 90, 0], [30, -20, 40, -10]]);
  // A triangle and a square have as many points as a square and a triangle.
  const f = film('shape(1) = "M0 0H10V10ZM20 0H30V10H20Z"\nshape(2) = "M0 0H10V10H0ZM20 0H30V10Z"\nfilm\n  n = 1\n  svg(shape(n))\n  "One two three."\n  "Four five six."\n    n = 2');
  assert.deepEqual(parts(seen(f.look(f.start(1) + 0.3)).find((m) => m.m === "path"), 0.1), [[0, -10, 10, 0], [20, -10, 30, 0]]);
});
test("#sheet is lighter than the paper", () => {
  const sum = (c) => c.reduce((a, b) => a + b);
  for (const paper of ["#e5ebe6", "#141c19"]) {
    const [sheet, page] = [middle(`paper(${paper})\nsquare(9) #sheet`), middle(`paper(${paper})\nsquare(1).at(99, 0)\nsquare(1).at(-99, 0)`)];
    assert.ok(sum(sheet) > sum(page) + 0.05, `${sheet} on ${page}`);
  }
});
// Whether two points, or two lists of numbers, are the same
const alike = (a, b, by = 1e-6) => a.length === b.length && a.every((x, i) => near(x, b[i], by));
// How far a line turns at b, when it goes from a over b to c
const turn = (a, b, c) => {
  const [u, v] = [b.map((x, i) => x - a[i]), c.map((x, i) => x - b[i])];
  return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
};
test("a curve goes smoothly through the points of a list", () => {
  const line = (src) => seen(marks(src)).find((m) => m.m === "path").pts;
  const pts = line("curve([(0, 0), (10, 20), (12, 20), (30, -5)])");
  for (const [x, y] of [[0, 0], [10, 20], [12, 20], [30, -5]]) assert.ok(pts.some((p) => alike(p, [x, y])), `(${x}, ${y})`);
  assert.ok(Math.max(...pts.map((p) => p[1])) < 21.5, "between two close points it doesn't swing far beyond them");
  assert.ok(Math.max(...pts.slice(1, -1).map((p, i) => turn(pts[i], p, pts[i + 2]))) < 0.35, "it has no corners");
  const loop = line("curve([(1, 0), (0, 1), (-1, 0), (0, -1), (1, 0)])");
  assert.ok(turn(loop.at(-2), loop[0], loop[1]) < 0.2, "one that ends where it began is smooth there too");
  assert.match(wrong("curve([1, 2, 3])").message, /list of points/);
  assert.match(wrong("curve(t => (t, t))").message, /no range/);
});
test("along gives a point on a line, by its length", () => {
  const at = (src) => seen(marks(`circle(1).at(${src})`)).find((m) => m.m === "circle").p.slice(0, 2);
  const way = "path([(0, 0), (3, 0), (3, 1)])";
  assert.ok(alike(at(`${way}.along(0.5)`), [2, 0]));
  assert.ok(alike(at(`${way}.at(10, 5).along(1)`), [13, 6]));
  assert.ok(alike(at("circle(2).along(0.25)"), [0, 2], 1e-3));
  assert.ok(alike(at("square(2).along(1)"), at("square(2).along(0)")), "an outline ends where it began");
  assert.ok(alike(at("line((0, 0), (4, 0)).along(7)"), [4, 0]), "it stops at the end");
  assert.match(wrong('dot("text".along(0.5))').message, /no line/);
});
test("the library has changes of scene, and a way for one picture to come works too", () => {
  const f = film(`frame(10, 8)
  slide(p, k) = p.at(0, 8 - 8k)
  film by push in 1s {
    scene "A" { "One two three." rect(10, 8).ink(#gold) }
    scene "B" { "Four five six." rect(10, 8).ink(#sky) }
    scene "C" by cut { "Seven eight nine." rect(10, 8).ink(#coral) }
    scene "D" by slide in 1s { "Ten and eleven." rect(10, 8).ink(#mint) }
  }`);
  // The left lower corners of the rectangles that are seen. The paper of a scene has no line of the program.
  const pages = (t) => seen(f.look(t)).filter((m) => m.m === "path" && m.fill && m.i !== undefined).map((m) => box(m).slice(0, 2));
  const [, b, c, d] = [0, 1, 2, 3].map(f.start);
  assert.ok(alike(pages(b + 0.5).flat(), [-10, -4, 0, -4]), `push moves both by half of the width: ${pages(b + 0.5)}`);
  assert.equal(pages(c + 0.01).length, 1, "a cut takes no time");
  assert.ok(alike(pages(d + 0.5).flat(), [-5, -4, -5, 0]), `the program's own way for one picture: ${pages(d + 0.5)}`);
  assert.match(wrong('film by push { scene "A" { "One." circle(1) } scene "B" { "Two." circle(2) } }', 1.4).message, /has none/);
});
test("push can come from any side, and its shutter closes while it comes to rest", () => {
  for (const [side, x, y] of [["left", -10, 0], ["right", 10, 0], ["top", 0, 8], ["bottom", 0, -8]]) {
    const f = film(`frame(10, 8)
film by push(${side}) in 1s {
  scene "A" { "One two three." rect(10, 8).ink(#gold) }
  scene "B" { "Four five six." rect(10, 8).ink(#sky) }
}`),
      b = f.start(1),
      pages = seen(f.look(b + 0.5)).filter((m) => m.m === "path" && m.fill && m.i !== undefined).map((m) => box(m).slice(0, 2)),
      open = (t) => f.look(b + t).find((m) => m.shutter)?.shutter[1];
    assert.ok(alike(pages.flat(), [-5 - x / 2, -4 - y / 2, -5 + x / 2, -4 + y / 2]), `${side}: ${pages}`);
    assert.ok(near(open(0.25), 0.1875, 1e-6) && near(open(0.75), 0.0625, 1e-6));
    assert.equal(open(1.01), undefined);
  }
  assert.match(wrong('frame(10, 8)\nfilm by push(center) { scene "A" { "One." circle(1) } scene "B" { "Two." circle(2) } }').message, /comes from the left, right, top or bottom/);
});
test("slide, wipe and grow can come from any side", () => {
  const sides = [["left", -10, 0], ["right", 10, 0], ["top", 0, 8], ["bottom", 0, -8]];
  for (const [side, x, y] of sides) {
    const f = film(`frame(10, 8)
film { "One two three four five." rect(4, 2).at(1, 1) by slide(${side}) on "two" in 1s }`),
      from = f.word("two") - 0.1,
      at = (t) => seen(f.look(from + t)).filter((m) => m.m === "path").map(box)[0];
    // It starts outside of the frame and is slow at the end.
    for (const t of [0.001, 0.25, 0.5, 0.75]) assert.ok(alike(at(t), [-1 + x * (1 - t) ** 3, y * (1 - t) ** 3, 3 + x * (1 - t) ** 3, 2 + y * (1 - t) ** 3], 1e-6), `${side} at ${t}: ${at(t)}`);
    assert.ok(alike(at(1), [-1, 0, 3, 2]));
  }
  const shown = (way, k) => around(marks(`rect(4, 2).${way}`.replace("K", k)).find((m) => m.clip).clip[0]);
  // Halfway, half of the picture and of the space around it is there. The space is a fifth of the height.
  assert.ok(alike(shown("wipe(K)", 0.5), [-2.4, -1.4, 0, 1.4]));
  assert.ok(alike(shown("wipe(K, right)", 0.5), [0, -1.4, 2.4, 1.4]));
  assert.ok(alike(shown("wipe(K, top)", 0.5), [-2.4, 0, 2.4, 1.4]));
  assert.ok(alike(shown("wipe(K, bottom)", 0.5), [-2.4, -1.4, 2.4, 0]));
  const grown = (more) => box(marks(`rect(4, 2).grow(0.5${more})`).find((m) => m.m === "path"));
  assert.ok(alike(grown(""), [-2, -1, 2, 0.75]));
  assert.ok(alike(grown(", top"), [-2, -0.75, 2, 1]));
  assert.ok(alike(grown(", left"), [-2, -1, 1.5, 1]));
  assert.ok(alike(grown(", right"), [-1.5, -1, 2, 1]));
  assert.match(wrong("frame(4, 4)\ncircle(1).slide(0.5, center)").message, /comes from the left, right, top or bottom/);
  assert.match(wrong("circle(1).slide(0.5)").message, /slide moves by the size of the frame/);
});
test("what is loose takes no room, and it still comes in around its own middle", () => {
  const at = (ball, t = 0) => boxes(marks(`frame(20, 20)\nrow(1) { { rect(2, 2); circle(1).at(3 * (0..), 0)${ball} }; rect(4, 2) }`, t));
  const [a, , b] = at(".loose", 0),
    [c, ball, d] = at(".loose", 1);
  assert.ok(alike(a, [-3.5, -1, -1.5, 1]) && alike(b, [-0.5, -1, 3.5, 1]), `${a} and ${b}`);
  assert.ok(alike(c, a) && alike(d, b) && alike(ball, [-0.5, -1, 1.5, 1]), `${c}, ${ball} and ${d}`);
  assert.ok(at("", 1)[2][0] > at("", 0)[2][0] + 1, "without it, what stands beside the ball moves");
  const half = marks("circle(2).at(5, 3).loose.pop(0.4)").find((m) => m.m === "circle" || m.m === "path");
  const [x0, y0, x1, y1] = box(half);
  assert.ok(near((x0 + x1) / 2, 5, 1e-6) && near((y0 + y1) / 2, 3, 1e-6), `${box(half)}`);
});
test("land comes down onto the page, and in space from above", () => {
  const at = (k) => box(marks(`rect(4, 2).at(3, 1).land(${k})`).find((m) => m.m === "path"));
  const [x0, y0, x1, y1] = at(0.05);
  assert.ok(x1 - x0 > 5.5 && y1 - y0 > 2.75 && near((x0 + x1) / 2, 3, 1e-9) && near((y0 + y1) / 2, 1, 1e-9), `it is too large around its middle: ${at(0.05)}`);
  assert.ok(at(0.7)[2] - at(0.7)[0] < 4, "it swings below its size");
  assert.ok(alike(at(1), [1, 0, 5, 2]));
  assert.ok(marks("rect(4, 2).land(0.1)").find((m) => m.m === "path").alpha < 0.5);
  const foot = (k) => Math.min(...marks(`frame(10, 10)\nsquare(1).raised(1).land(${k}).seen(from: (0, -10, 0), to: (0, 0, 0))`).flatMap((m) => m.pts ?? []).map((p) => p[1]));
  assert.ok(foot(0.5) > foot(0.8) && foot(0.8) > foot(1), `${[0.5, 0.8, 1].map(foot)}`);
});
test("a whole scene that slides in is blurred, and other things aren't", () => {
  const f = film(`frame(10, 8)
laid(p, k) = p.lift(1).slide(k, bottom)
film by slide(top) in 1s {
  scene "A" { "One two three." square(1) by slide(left) on "two" in 1s }
  scene "B" { "Four five six." circle(1) }
  scene "C" by laid in 1s { "Seven eight nine." square(2) }
  scene "D" { "Ten eleven twelve." circle(1) on "twelve" }
}`),
    open = (t) => deep(f.look(t)).filter((m) => m.shutter).map((m) => +m.shutter[1].toFixed(6));
  assert.deepEqual(open(f.word("two") + 0.4), []);
  assert.deepEqual([0.25, 0.75, 1.01].map((t) => open(f.start(1) + t)), [[0.075], [0.025], []]);
  assert.deepEqual(open(f.start(2) + 0.5), [0.05]);
  assert.deepEqual(open(f.start(3) + 0.5), []); // Nothing is on this page yet.
  // The shutter is on the page and not around it. On its film, the paper goes on beyond the edges of the page.
  const [page] = f.look(f.start(1) + 0.5).filter((m) => m.paper).slice(-1),
    [paper, reel] = page.of;
  assert.ok(!page.shutter && reel.shutter && alike(box(paper), [-5, -3, 5, 5]));
  assert.ok(alike(box(reel.of[0]), [-15, -11, 15, 13]) && alike(around(reel.of[1].clip[0]), [-5, -3, 5, 5]));
});
test("a page that takes part in a change of scene ends at the frame", () => {
  const f = film(`frame(10, 8)
film by slide(bottom) in 1s {
  scene "A" { "One two three." rect(30, 2).ink(#gold) }
  scene "B" { "Four five six." rect(2, 30).ink(#sky) }
}`),
    pages = deep(f.look(f.start(1) + 0.5)).filter((m) => m.paper);
  assert.deepEqual(pages.map((m) => around(m.clip[0]).map((x) => +x.toFixed(6))), [[-5, -4, 5, 4], [-5, -5, 5, 3]]);
});
test("after by, a function can be given the inputs that the film doesn't have", () => {
  const f = film(`frame(10, 8)
swing(old, new, k, angle, far = 1) = { old; new.spin(angle * (1 - k)).at(0, far * (1 - k)) }
drop(p, k, from) = p.at(0, from * (1 - k))
film by swing(80°, far: 4) in 1s {
  scene "A" { "One two three." rect(4, 2) by drop(3) in 1s }
  scene "B" {
    "Four five six seven eight nine."
    circle(1).at(2, 0)
    dot((1, 1)) by drop(from: 2) on "nine" in 1s
  }
}`),
    t = f.start(0) + 0.25,
    middle = (m) => (box(m)[1] + box(m)[3]) / 2,
    [bar] = seen(f.look(t + 0.5)).filter((m) => m.m === "path" && m.i !== undefined);
  assert.ok(near(middle(bar), 1.5, 0.01), `the bar is at ${middle(bar)}`);
  const ball = seen(f.look(f.start(1) + 0.5)).find((m) => m.m === "circle");
  assert.ok(alike(ball.p.slice(0, 2), [2 * Math.cos(Math.PI * 40 / 180), 2 + 2 * Math.sin(Math.PI * 40 / 180)], 0.01), `${ball.p}`);
  const at = f.word("nine") - 0.1,
    dot = seen(f.look(at + 0.25)).find((m) => m.m === "dot");
  assert.ok(near(dot.p[1], 2.5, 0.02), `${dot.p}`);
});
test("one case of a function can have a position while another is a line of the page", () => {
  const at = (n) => says(`${PAGE}f(1) = "a line"\nf(n) = "placed".at(30, 30)\n"above"\nf(${n})`, 0) && seen(marks(`${PAGE}f(1) = "a line"\nf(n) = "placed".at(30, 30)\n"above"\nf(${n})`)).filter((m) => m.m === "text").at(-1);
  close(box(at(1))[0], -70);
  close(at(2).p[0], 30);
  const rows = seen(marks(`${PAGE}f(1) = column(0, left) { "a"; "b" }\nf(n) = for k in 1..n { row(3) { "c" }.at(left, 20 - 10k) }\nf(3)`)).filter((m) => m.m === "text");
  close(rows[0].p[1] - rows[1].p[1], 10);
  close(rows[1].p[1] - rows[2].p[1], 10);
});
test("wrap also breaks a text that has lines of its own", () => {
  assert.deepEqual(texts(marks('"one two:\\nthree four five".wrap(10)')), ["one two:", "three four", "five"]);
  const rows = marks('frame(1000, 1000)\n"one two three\\n\\nfour five".size(60).wrap(12)').slice(1);
  assert.deepEqual(texts(rows), ["one two", "three", "four five"]);
  const [a, b, c] = rows.map((m) => m.p[1]);
  near(b - c, 2 * (a - b), 1e-6); // a line without words keeps its room
});
test("text is broken into lines for a width, and gets smaller for a height", () => {
  const text = '"The quick brown fox jumps over the lazy dog and runs away"',
    draw = (more) => marks(`frame(1000, 1000)\n${more}`).filter((m) => m.m === "text");
  const lines = draw(`${text}.size(60).wrap(width: 500)`);
  // The lines are about equally long, and break where a phrase begins.
  assert.deepEqual(lines.map((m) => m.s), ["The quick", "brown fox jumps", "over the lazy dog", "and runs away"]);
  assert.ok(lines.every((m) => m.size === 60 && m.wide <= 500));
  const shape = (all) => all.map((m) => [m.s, m.size, m.wide, m.p.map(Math.round)]);
  assert.deepEqual(shape(draw(`${text}.wrap(width: 500).size(60)`)), shape(lines), "the size can come afterwards");
  const small = draw(`${text}.size(60).wrap(width: 500, height: 150)`),
    [, y0, , y1] = bounds(small);
  assert.ok(small.length === 3 && small[0].size < 60 && y1 - y0 <= 150 && y1 - y0 > 145, `${small.length} lines, ${y1 - y0} high`);
  assert.equal(draw('"incomprehensibilities".size(90).wrap(width: 400)')[0].wide.toFixed(3), "400.000", "a long word gets smaller");
  const [one, two, three] = draw('"one\\n\\ntwo three".size(90).wrap(width: 300)');
  assert.deepEqual([one.s, two.s, three.s], ["one", "two", "three"]);
  near(one.p[1] - two.p[1], 2 * (two.p[1] - three.p[1]), 1e-6);
  // Without a frame, a text needs a size.
  assert.equal(marks(`${text}.size(1).wrap(width: 9)`).length, 4);
  assert.throws(() => marks(`${text}.wrap(width: 9)`), /no size in the picture/);
  assert.throws(() => marks(`${text}.wrap(20, width: 9)`), /only one of them/);
  assert.throws(() => marks(`${text}.wrap(height: 9)`), /how long the lines can be/);
});
test("a text is broken where the sense allows it", () => {
  // The size is such that the longest line just fits.
  const broken = (text, size) => texts(marks(`frame(1000, 1000)\n"${text}".size(${size}).wrap(width: 600)`)).join(" / ");
  for (const [want, size] of [
    ["Three labs redesigned / the same part / of their models.", 54],
    ["Each layer / reads the list / and adds to it.", 80],
    ["the model learns / how much each layer adds", 44],
    ["one of the first / in the world", 74],
    ["Questions about / what it means when / a guy stares at you", 60],
    ["FEWER THAN / 2 IN 100 / SHOULD / BE WRONG", 90],
  ])
    assert.equal(broken(want.replaceAll(" / ", " "), size), want);
});
test("a line of a title can begin with its verb, and a part with its own color stays on one line", () => {
  const broken = (text) => texts(marks(`frame(1000, 1000)\n"${text}".size(80).wrap(width: 800)`)).join(" / ");
  assert.deepEqual(["5 hours after 9 pm is 2 am", "We were wrong nine times in ten", 'We were wrong {"nine times in ten" #red}'].map(broken), ["5 hours after 9 pm / is 2 am", "We were wrong nine / times in ten", "We were wrong / nine times in ten"]);
});
test("words over two lines get a box in each of them, wherever they stand", () => {
  const defs = 't = "one two three four five six seven eight nine ten".wrap(20).size(50)\nmoved(words) = { p = t.part(words); p.at(30, 40) }',
    some = '"four five six seven"',
    wide = (body) => boxes(marks(`frame(1000, 1000, 50)\n${body}\n${defs}`)).map(([a, , b]) => Math.round(b - a));
  const want = wide(`t.part(${some}).boxed(4, 1)`);
  assert.equal(want.length, 2);
  for (const body of [`t.part(${some}).at(30, 40).boxed(4, 1)`, `moved(${some}).boxed(4, 1)`, `{ t.part(${some}) }.boxed(4, 1)`, `t.part(${some}).boxed(4, 1).at(30, 40)`]) assert.deepEqual(wide(body), want, body);
  // As markers they are as long as what has been said.
  for (const body of [`t.part(${some}).boxed(4, 1).spoken`, `moved(${some}).boxed(4, 1).spoken`]) {
    const f = film(`frame(1000, 1000, 50)\n${defs}\nfilm { scene "One" {\n${body}\n"Some words before them."\n"Then four five six seven."\n} }`),
      at = (t) => boxes(f.look(t)).map(([a, , b]) => Math.round(b - a));
    assert.deepEqual([at(f.start(1) - 0.1), at(f.start(1) + 3)], [[], want], body);
    const half = at(f.word("five") + 0.3);
    assert.ok(half[0] === want[0] && half[1] < want[1], body);
  }
});
test("a line of a page goes on below if it is too long", () => {
  const page = (body) => seen(marks(`frame(1000, 1000, 50)\n${body}`)).filter((m) => m.m === "text"),
    long = '"Three labs redesigned the same part of their models."';
  const lines = page(`${long}.size(80)\n"below"`);
  assert.deepEqual(lines.map((m) => m.s), ["Three labs redesigned", "the same part", "of their models.", "below"]);
  assert.ok(lines.every((m) => Math.round(box(m)[0]) === -450 && box(m)[2] <= 450));
  assert.ok(lines[3].p[1] < lines[2].p[1] - 60, "the next line of the page makes room");
  // What fits stays on one line, and so does a text with a place of its own.
  assert.equal(page(`${long}.size(30)`).length, 1);
  assert.equal(page(`${long}.size(80).at(0, 0)`).length, 1);
  // It also works in a column, in a color and for words that appear as they are said.
  assert.deepEqual(page(`column(10, left) { "above"; ${long}.size(80) } #red`).map((m) => m.s), ["above", "Three labs redesigned", "the same part", "of their models."]);
  const f = film(`frame(1000, 1000, 50)\nfilm { "Three labs redesigned the same part of their models." ${long}.size(80).spoken }`),
    said = (t) => seen(f.look(t)).filter((m) => m.m === "text").map((m) => m.said?.filter((k) => k > 0).length ?? m.s.split(" ").length);
  assert.deepEqual([said(f.word("labs")), said(f.word("part")), said(f.word("models") + 0.3)], [[2, 0, 0], [3, 3, 0], [3, 3, 3]]);
});
test("lines for a width are like lines with a number of letters", () => {
  const words = "One two six ten Ann Bob Tim Kim Lee",
    drawn = (make, wrap) => ((f) => [0.2, 0.6, 1, 1.4, 2, 3, 4].map((t) => seen(f.look(t)).map((m) => JSON.stringify(m))))(film(`frame(1000, 1000)\nfilm { "${words}" ${make.replace("TEXT", `"${words}"`).replace("WRAP", wrap)} }`));
  for (const make of [
    "TEXT.size(60).WRAP.at(0, 100)",
    "TEXT.WRAP.spoken.size(60)",
    "TEXT.size(60).spoken.WRAP",
    "TEXT.size(60).WRAP.boxed(20) by pop every 0.2s",
    "w.at(0, 100) for w in TEXT.size(60).WRAP.words by rise every 0.1s",
    't = TEXT.size(60).WRAP\n t.part("six ten").boxed(5).spoken #gold\n t',
    "TEXT.size(60).WRAP by draw in 2s",
  ])
    assert.deepEqual(drawn(make, "wrap(width: 400)"), drawn(make, "wrap(11)"), make);
});
test("atMost makes a picture smaller, but never larger", () => {
  const wide = (more) => +worth(`(${more}).width`);
  assert.equal(wide("square(3).atMost(2)"), 2);
  assert.equal(wide("square(3).atMost(5)"), 3);
  assert.equal(wide("rect(3, 6).atMost(5, 3)"), 1.5);
  // It stays where it is.
  assert.equal(worth("square(4).at(10, 0).atMost(2).center"), "(10, 0)");
  const size = (more) => marks(`frame(1000, 1000)\n"One long headline"${more}`).find((m) => m.m === "text");
  assert.equal(size(".size(200).atMost(600)").wide.toFixed(3), "600.000");
  assert.equal(size(".atMost(600).size(200)").wide.toFixed(3), "600.000", "the size can come afterwards");
  assert.equal(size(".size(20).atMost(600)").size, 20);
  assert.throws(() => marks("square(1cm).atMost(3)"), /number for atMost is a plain number/);
});
test("each line of a film that begins with + is a picture of its own", () => {
  const f = film(`film {
    "One."
    square(3)
    "Two and three."
      + circle(1) by pop in 0.5s
      + circle(2) by fade every 0.1s
      + circle(1
        + 2)
  }`);
  const radii = (t) => seen(f.look(t)).filter((m) => m.m === "circle").map((m) => m.r);
  assert.deepEqual(radii(f.start(1) + 1.4).map((r) => Math.round(r)), [1, 2, 3]);
  assert.match(wrong('film { "One."\n square(1)\n + circle(1) }').message, /right after a sentence/);
});
test("#paper and #ink are those of the scene, also in a comparison", () => {
  const f = film(`soot = #14120e
  film {
    scene "A" {
      "{#paper == soot} {#paper.r < 0.5}".at(0, 3)
      paper(soot, #fbf1dd)
      "One two."
      circle(1)
    }
    scene "B" {
      paper(#d03020, soot)
      "Three four."
      circle(1)
    }
    scene "C" {
      "Five six."
      circle(1)
    }
    "{#paper == soot} {#ink == soot} {#paper == #white}".at(0, 2)
  }`);
  assert.deepEqual([0, 1, 2].map((i) => texts(f.look(f.start(i) + 0.9))), [["yes yes", "yes no no"], ["no yes no"], ["no no yes"]]);
});
test("a part of a text is on the page where the text is", () => {
  const page = "frame(1000, 1000, 100)\nt = \"Mind the gap\".size(80)\n",
    at = (src) => marks(page + src).filter((m) => m.m === "text").map((m) => [m.s, ...m.p.map((v) => Math.round(v))]);
  const [whole] = at("t");
  // The part is where it would be if both stood at the place of the whole text, whichever comes first.
  const [, there] = at("{ t; t.part(\"gap\") }.at(0, 0)").map(([s, x, y]) => [s, x, y]),
    [mid] = at("{ t; t.part(\"gap\") }.at(0, 0)");
  const want = ["gap", there[1] - mid[1] + whole[1], whole[2]];
  assert.deepEqual(at("t\nt.part(\"gap\").boxed #gold"), [whole, want]);
  assert.deepEqual(at("t.part(\"gap\").boxed #gold\nt"), [want, whole]);
  assert.deepEqual(at("t\nw.boxed for w in t.words if w.width < 170").slice(0, 2)[0], whole);
  // It takes no line of its own, and without the text it is a line like any other.
  assert.deepEqual(at('t\nt.part("gap")\n"next".size(80)')[2], at('t\n"next".size(80)')[1]);
  assert.equal(at('t.part("gap")')[0][2], whole[2]);
});
test("captions over two scenes have the ink of the one behind them", () => {
  const f = film(`frame(1000, 1000, 50)
  film by down in 1s {
    scene "A" { paper(#ffffff, #000000); "One two." circle(100) }
    scene "B" { paper(#000000, #ffffff); "Three four." circle(100) }
    captions(6, 2).size(80)
  }
  down(p, k) = p.at(0, 1000 - 1000k)`),
    // The first number of the ink behind each line of the caption, from top to bottom
    inks = (after) => f.look(f.start(1) + after).filter((m) => m.m === "layer" && m.of[0].m === "text").map((m) => m.paper[1][0]);
  assert.deepEqual([0.5, 0.9, 0.99].map(inks), [[0, 0], [1, 0], [1, 1]]);
  assert.deepEqual(inks(1.1), [], "after the change the paper of the picture counts again");
});

// ---- the page
test("the sides of a page go with its frame", () => {
  const src = (at) => `frame(100, 60, 10)${at}\nfilm { "One two."\n  circle(5).at(left, top)\n  circle(5).at(right, bottom)\n  circle(5).at(center, 3)\n  "three".size(4) by cut\n  captions(30).at(center, bottom) }`,
    spots = (at) => all(film(src(at)).look(1)).filter((m) => m.m === "circle").map((m) => m.p);
  alike(spots(""), [[-35, 15], [35, -15], [0, 3]]);
  alike(spots(".at(7, 20)"), [[-28, 35], [42, 5], [7, 3]]);
  // The lines of the page and the captions, too
  const [plain, moved] = ["", ".at(7, 20)"].map((at) => drawnBoxes(marks(`frame(100, 60, 10)${at}\n"one".size(4)\n"two".size(4)`)));
  assert.equal(plain.length, 2);
  alike(moved, plain.map(([a, b, c, d]) => [a + 7, b + 20, c + 7, d + 20]));
});
test("a frame that moves takes the texts at its sides along", () => {
  const p = compile("frame(16, 9).at(0..4 in 1s, 0)\ncircle(1).at(left, 0)"),
    at = (t) => ((p.R.clock = t), flatten(p.frame()).find((m) => m.m === "circle").p[0]);
  p.frame();
  assert.ok(near(at(0), -7));
  assert.ok(near(at(1), -3));
});
test("a drawing with only one side is a line of the page at that side", () => {
  const src = 'frame(100, 60, 10)\n"one".size(4)\n{ circle(5); circle(3) #red }.at(center)\nsquare(4).at(right - 5)\n"two".size(4)',
    [one, big, , box4, two] = drawnBoxes(marks(src));
  alike([big[0], big[2]], [-5, 5]);
  assert.ok(near(one[1] - big[3], 5) && near(big[1] - box4[3], 5) && near(box4[1] - two[3], 5));
  assert.ok(near(box4[2], 35));
  // In a column it takes that side of the column.
  alike(marks("frame(100, 60, 10)\ncolumn(1, left) { square(20); circle(2).at(right) }").filter((m) => m.m === "circle").map((m) => m.p[0]), [-40 + 20 - 2]);
  // Without a margin there are no lines, so it is in the middle of the side as before.
  alike(marks("frame(100, 60)\ncircle(5).at(left)").filter((m) => m.m === "circle")[0].p.slice(0, 2), [-45, 0]);
});
test("an edge of the page and a number for the other direction", () => {
  const at = (how) => box(marks(`frame(100, 60, 10)\nsquare(4).at(${how})`).find((m) => m.m === "path"));
  alike(at("left, top: 5"), [-40, 1, -36, 5]);
  alike(at("left: -30, top"), [-30, 16, -26, 20]);
  alike(at("right, bottom: 0"), [36, 0, 40, 4]);
  alike(at("center, top: 5"), [-2, 1, 2, 5]);
  assert.match(wrong("frame(100, 60, 10)\nsquare(4).at(bottom, top: 5)").message, /two places, and one of them is for its top edge|isn’t a place across/);
  assert.match(wrong("frame(100, 60, 10)\nsquare(4).at(top, bottom)").message, /./);
});
test("a grid can have one gap across and another one down", () => {
  alike(marks("grid(2, (30, 2), right) { square(10); square(20); square(10); square(10) }").map(box).map(([x, y]) => [x, y]).flat(), [-30, 1, 10, -4, -30, -16, 20, -16]);
  assert.match(wrong("row((3, 4)) { square(1); square(2) }").message, /distance between pictures is a number/);
});
test("leading makes the box of a line lower, too", () => {
  const high = (more) => +says(`frame(100, 60)\nt = "147".size(20)${more}\n"{t.height}"`);
  alike([high(""), high(".leading(0.8)"), high(".leading(1.3)")], [22, 16, 22]);
  // In a column of texts, the lines are 1.36 times as high as their letters without it.
  const apart = (more) => ((a) => a[0].p[1] - a[1].p[1])(marks(`frame(100, 60)\ncolumn(0) { "147".size(20)${more}; "agents".size(5) }`).filter((m) => m.m === "text"));
  alike([apart(""), apart(".leading(0.8)")], [17, 11.4]);
});
test("at the bottom of a row, texts of all sizes stand on the same line", () => {
  const low = (m) => m.p[1] - 0.33 * m.size,
    [a, b, box] = marks('frame(100, 60)\nrow(2, bottom) { "18".size(20); "min".size(6); square(9) }').filter((m) => m.m !== "frame");
  assert.ok(near(low(a), low(b), 0.05));
  assert.ok(near(low(a), Math.min(...box.pts.map((p) => p[1])), 0.05));
  const [c, d] = marks('frame(100, 60)\nt = "18".size(20)\nt\n"min".size(6).rightOf(t, 2, bottom)').filter((m) => m.m === "text");
  assert.ok(near(low(c), low(d), 0.05));
});

// ---- what is the same thing in the next sentence
const twoShots = (a, b, defs = "") => film(`frame(200, 100)\n${defs}\nfilm {\n  "One two three four five."\n    ${a}\n  "Six seven eight nine ten."\n    ${b}\n}`);
const midway = (f) => all(f.look(f.start(1) + 0.35)).filter((m) => m.m !== "frame" && m.m !== "paper");
test("a function that only moves a picture leaves it the same thing", () => {
  const defs = "thing(x) = { square(40).at(x, 0); circle(8).at(x, 0) #red }\nnear2(p, x) = p.at(-x, 0).scale(2)",
    seen = midway(twoShots("thing(100)", "thing(100).near2(100)", defs));
  assert.equal(seen.length, 2);
  assert.ok(seen.every((m) => m.alpha > 0.99));
});
test("the same words in another typeface fade over each other on their way, both as wide", () => {
  const words = (m) => m.filter((x) => x.m === "text" && x.s === "Meta"),
    f = twoShots('"Meta".font("Archivo Bold", 40).at(-20, 0)', '"Meta".font("Fraunces", 10).at(60, 0)'),
    [a, b] = words(midway(f)),
    wide = (m) => widthOf(m) * m.size;
  assert.ok(a.font !== b.font && near(a.alpha + b.alpha, 1, 1e-6));
  assert.ok(near(wide(a), wide(b), 1e-6) && alike(a.p, b.p));
  // At its ends, the change has the sizes of the two pictures.
  assert.equal(words(all(f.look(f.start(1) + 0.01)))[0].size > 39, true);
  assert.deepEqual(words(all(f.look(f.start(1) + 2))).map((m) => m.size), [10]);
});
test("two calls with records of different names are two things, and with the same name they are one", () => {
  const defs = 'cat = (name: "cat", x: -50)\nelsewhere = (...cat, x: 0)\ndog = (name: "dog", x: 50)\nsign(a) = { a.name.size(9).at(a.x, 0); square(5).at(a.x, 20); circle(3).at(a.x, 30); square(4).at(a.x, 40) }',
    // Where things are in the middle of the change
    places = (a, b) => midway(twoShots(a, b, defs)).map((m) => (m.p ? m.p[0] : (Math.min(...m.pts.map((p) => p[0])) + Math.max(...m.pts.map((p) => p[0]))) / 2));
  assert.ok(places("sign(cat)", "sign(dog)").every((x) => near(Math.abs(x), 50, 1e-6)));
  assert.ok(places("sign(cat)", "sign(elsewhere)").every((x) => x > -49 && x < -1));
});
test("if the things of a loop stay in place, so does what the function has drawn around them", () => {
  const defs = `cat = (name: "cat", y: -30)
dog = (name: "dog", y: 30)
board(a) = {
  square(4).at(10k, 0) for k in 1..5
  rect(80, 6).outline(1).at(-40, a.y)
  { square(12); "seen".size(5) #red }.fade(0.5).at(-80, 40)
  a.name.size(9).at(60, 40)
}`,
    change = twoShots("board(cat)", "board(dog)", defs),
    seen = midway(change),
    [frame] = seen.filter((m) => m.m === "path" && m.pts.length === 4 && m.pts[0][0] < -70);
  assert.equal(seen.filter((m) => m.m === "path" && m.pts[0][0] > 0).length, 5);
  assert.ok(frame.pts[0][1] > -33 && frame.pts[0][1] < 27 && frame.alpha > 0.99);
  // A group that looks as before stays as well.
  const [group, ...more] = change.look(change.start(1) + 0.35).filter((m) => m.m === "layer");
  assert.ok(near(group.alpha, 0.5, 1e-6) && !more.length);
});
test("a picture with a name is the same thing wherever it is used", () => {
  const defs = "shell = square(40)\nsign(y) = { shell.at(0, y); circle(8).at(0, y) #gold }\nthing(x) = { shell.at(x, 0); circle(8).at(x, 0) #red }",
    seen = midway(twoShots("sign(70); thing(-50)", "thing(-50)", defs)),
    left = seen.filter((m) => m.alpha > 0.99);
  assert.equal(left.length, 2);
  alike(left[0].pts[0], [-70, -20]);
});
test("a name that changes shows the same things at their new places", () => {
  const defs = 'card(s) = { square(20); square(20).outline(1); s.size(5) }\ncat = card("cat")\ndog = card("dog")',
    // Where each thing is in the middle of the change
    places = (a, b) => midway(film(`frame(200, 100)\n${defs}\nfilm { scene "One" {\nboth = ${a}\nboth\n"One two three four five."\n"Six seven eight nine ten."\n  both = ${b}\n} }`)).map((m) => [m.p ? m.p[0] : (m.pts[0][0] + m.pts[2][0]) / 2, m.alpha]);
  for (const [a, b] of [["{ cat.at(-60, 0); dog.at(-20, 0) }", "{ dog.at(20, 0); cat.at(60, 0) }"], ['{ card("cat").at(-60, 0); card("dog").at(-20, 0) }', '{ card("dog").at(20, 0); card("cat").at(60, 0) }']]) {
    const seen = places(a, b);
    assert.equal(seen.length, 6);
    assert.ok(seen.every(([x, alpha]) => near(x, 0, 1e-6) && alpha > 0.99), JSON.stringify(seen));
  }
});
test("records keep their names, also if a loop has made them or has counted them", () => {
  const swap = midway(twoShots('circles(["a", "b", "c"])', 'circles(["c", "b", "a"])', "circles(names) = for r in [(name: names[n], n: n) for n in 1..3] {\n  circle(6).at(30 * (r.n - 2), 0)\n}"));
  assert.equal(swap.length, 3);
  assert.ok(swap.every((m) => m.alpha > 0.99 && Math.abs(m.p[0]) < 29));
  const people = "people = [(x: 10k, y: 5k) for k in 1..5]\ndots(s) = circle(2).at(s * p.x, p.y) for p in people\nsome(n) = { dots(1); if n < 0 { circle(1) } }";
  const f = midway(twoShots("n = count(p for p in people if p.x < 30)\n    some(n)", "dots(-1)", people));
  assert.equal(f.filter((m) => m.alpha > 0.99).length, 5);
});
test("a picture that stays doesn't start again when its function draws more", () => {
  const defs = "bar(n, look) = rect(150, 30).fill(p => if p.x > n then #white.fade(0) else look(p))\nplain(p) = #brown\nbars(colors) = {\n  bar(-75..75 in 0.5s, plain)\n  bar(-50, p => mix(c, #white, p.y / 60)) for c in colors\n}",
    f = twoShots("bars([#red])", "bars([#red, #blue])", defs),
    [first] = midway(f);
  // The number up to which it is brown
  assert.ok(Object.values(first.paint.u).flat().some((x) => near(+x, 75, 1e-3)));
});
test("what comes one after the other isn't gone again in the next sentence", () => {
  const f = twoShots("balls", "balls; square(5).at(0, -40)", "balls = ball(4).at(10k - 50, 0) for k in 1..9 by pop every 0.2s\nball(r) = circle(r)");
  for (const t of [0.05, 0.5, 1]) assert.equal(all(f.look(f.start(1) + t)).filter((m) => m.m === "circle" && m.alpha > 0.99).length, 9);
});
test("what has gone at a word can come again", () => {
  const f = film('frame(200, 100)\nbars(h) = rect(9, h).at(20n, 0) for n in 1..3\nfilm { scene "One" {\n  bars(50) until "Then"\n  "First there is a row."\n    circle(3)\n  "Then it is gone for good."\n    circle(4)\n  "And it comes back again."\n    bars(40) by fade in 1s\n} }'),
    bars = (t) => all(f.look(t)).filter((m) => m.m === "path").map((m) => m.alpha);
  assert.deepEqual(bars(f.start(1) - 0.2), [1, 1, 1]);
  assert.deepEqual(bars(f.start(2) - 0.1), []);
  assert.ok(bars(f.start(2) + 0.6).every((a) => a > 0.05 && a < 0.6));
  assert.deepEqual(bars(f.start(2) + 1.5), [1, 1, 1]);
});
test("shapes don't turn into other things that are much larger, and dots don't turn into bars", () => {
  const alpha = (a, b) => midway(twoShots(a, b)).map((m) => m.alpha);
  assert.ok(alpha("circle(10)", "square(20)").every((a) => a > 0.99));
  assert.ok(alpha("circle(3)", "square(90)").every((a) => a < 0.99));
  assert.ok(alpha("circle(9).at(30k, 0) for k in 1..3", "rect(9, 80).at(30k, 9) for k in 1..3").every((a) => a < 0.99));
});
test("the box of a text goes along with it", () => {
  const seen = midway(twoShots('tag("short")', 'side("short")', 'tag(s) = s.size(9).boxed(4, 2) #orange\nside(s) = tag(s).at(50, 20)')),
    [box, text] = seen;
  assert.equal(seen.length, 2);
  assert.ok(box.alpha > 0.99 && text.p[0] > 5 && text.p[0] < 45);
  assert.ok(near(text.p[0], (Math.min(...box.pts.map((p) => p[0])) + Math.max(...box.pts.map((p) => p[0]))) / 2, 0.5));
});
test("a line that begins with + after a definition is a picture", () => {
  const f = film('film {\n  "One two."\n    circle(1)\n  "Three four."\n    more = 2\n    + square(more)\n  "Five six."\n    sum = 1\n      + 2\n    circle(sum)\n}');
  assert.equal(seen(f.look(f.start(2) - 0.01)).length, 2);
  assert.ok(near(seen(f.look(f.start(2) + 1.1))[0].r, 3));
});
test("a condition can choose how something comes in", () => {
  const f = film('film { "One two three."\n  circle(1).at(3k, 0) by (if k > 1 then cut else fade) on "two" for k in 1..2 }'),
    t = f.word("two") - LEAD + 0.1;
  const [a, b] = all(f.look(t)).filter((m) => m.m === "circle").map((m) => m.alpha);
  assert.ok(a < 0.9 && b === 1);
});
test("with fit, the items of a loop still come one after the other", () => {
  const f = film('film { "One two three four."\n  dots(4) by cut every 0.3s }\ndots(n) = { circle(1).at(3k, 0) for k in 1..n }.fit(8)'),
    count = (t) => seen(f.look(t)).length;
  assert.deepEqual([0.1, 0.4, 0.7, 1].map(count), [1, 2, 3, 4]);
});
test("a flow in a film starts when its picture comes, also after a jump", () => {
  const f = film("fall(h) = flow (y: h, y': 0) { y'' = -10 }\nfilm {\n  \"One two three.\"\n    circle(1)\n  \"Four five six seven.\"\n    circle(1).at(0, fall(5).y) on \"six\"\n}"),
    from = f.word("six") - LEAD,
    y = (t) => seen(f.look(from + t)).find((m) => m.m === "circle").p[1];
  // The later moment is asked for first.
  assert.ok(near(y(0.9), 5 - 5 * 0.9 ** 2, 1e-3));
  assert.ok(near(y(0.5), 5 - 5 * 0.5 ** 2, 1e-3));
});
test("a style of the program works inside a text", () => {
  const src = (s) => `frame(100, 60)\nstrip(s) = s.boxed(2, 0)\nloud(s, c = #red) = s.bold.ink(c)\n${s}`,
    [m] = marks(src('"a {"hill".strip #purple} and {"that".loud(#blue)} {"this".loud}"')).filter((m) => m.m === "text"),
    [same] = marks(src('"a {"hill".boxed(2, 0) #purple} and {"that".bold #blue} {"this".bold #red}"')).filter((m) => m.m === "text");
  assert.equal(m.s, "a hill and that this");
  assert.deepEqual(m.runs.map(([s, , look]) => [s, look?.bold, !!look?.box]), same.runs.map(([s, , look]) => [s, look?.bold, !!look?.box]));
  assert.match(wrong(src('wrapped(s) = { s; circle(1) }\n"a {"hill".wrapped}"')).message, /into text/);
});
test("some words of a text in another look", () => {
  const runs = (line, t) => marks(`frame(100, 60)\nkey(s, c = #gold) = s.bold.boxed(2, 0).ink(c)\nsays(s, word = "") = s.with(word, key).size(3)\n${line}`, t).find((m) => m.m === "text").runs,
    same = (a, b, t) => assert.deepEqual(runs(a, t), runs(b, t), a);
  same('"Mind the gap".with("gap", #red)', '"Mind the {"gap" #red}"');
  same('"Mind the gap".with("gap", bold)', '"Mind the {"gap".bold}"');
  same('"Mind the gap now".with("the gap", key)', '"Mind {"the gap".key} now"');
  same('"Mind the gap".with("gap", s => s.mono #red)', '"Mind the {"gap".mono #red}"');
  same('accent = #teal\n"Mind the gap".with("mind", accent)', '"{"Mind" #teal} the gap"');
  same('"Mind the gap".with("Mind", #red).with("gap", #blue)', '"{"Mind" #red} the {"gap" #blue}"');
  same('says("Mind the gap", "gap")', '"Mind the {"gap".key}".size(3)');
  same('says("Mind the gap")', '"Mind the gap".size(3)');
  same('n = 0..9 in 9s\n"{n as 0} gaps to mind".with("gaps", #red)', '"5 {"gaps" #red} to mind"', 4.5);
  // A part that has a look of its own keeps it.
  same('"Mind {"the gap".bold} now".with("gap now", #red)', '"Mind {"the {"gap" #red}".bold}{" now" #red}"');
  const no = (line) => wrong(`big(s) = s.size(3)\n${line}`);
  assert.equal(no('"Mind the gap".with("tube", bold)').message, "“tube” isn’t in this text.");
  assert.match(no('"Mind the gap".with("gap", big)').message, /does more than change how letters look/);
  assert.match(no('"Mind the gap".with("gap", 3)').message, /a color or a function such as bold here, but this is a plain number/);
});
test("a block with one line, given to a function, is a picture and also a list of one", () => {
  const list = `size(p) = |p|\nfirst(p) = p[1].width\neach(p) = sum(x.width for x in p)\ntwice(p) = p.scale(2).width\n`;
  assert.equal(worth("size { circle(3) }", list), "1");
  assert.equal(worth("size { circle(3); circle(2) }", list), "2");
  assert.equal(worth("first { circle(3) }", list), "6");
  assert.equal(worth("each { circle(3) }", list), "6");
  assert.equal(worth("each { circle(3); circle(1) }", list), "8");
  assert.equal(worth("twice { circle(3) }", list), "12");
  const f = film(`frame(400, 300)\ncard(p) = column(p, 30, left)\nfilm { "One two." card { "one line".size(80) } }`);
  assert.equal(seen(f.look(1)).filter((m) => m.m === "text" && m.s === "one line").length, 1);
});
test("a part of a picture that the page has placed is where the picture is", () => {
  for (const at of ["left", "center", "right", "right - 40", "left, top: 40"]) {
    const f = film(`frame(1080, 1350, 60)
    card = { rect(400, 200); "the first card".size(50) }.at(${at})
    film { "One two." card
      card.part("first").boxed(5, 0) #red }`);
    const marks = seen(f.look(1.5)),
      box = marks.filter((m) => m.m === "path").at(-1).pts.map((p) => p[0]),
      whole = marks.find((m) => m.m === "path").pts.map((p) => p[0]),
      middle = (v) => (Math.min(...v) + Math.max(...v)) / 2;
    assert.ok(Math.min(...box) > Math.min(...whole) && Math.max(...box) < Math.max(...whole), `${at}: the word is in the card`);
    close(middle(box) - middle(whole), -16, at, 16);
  }
});
test("a part of a picture whose things have their own places stays where it is", () => {
  for (const words of ['.part("word").boxed(4, 1)', ".lines[1].boxed(4, 1)"]) {
    const f = film(`frame(600, 400, 20)
    card = { rect(300, 200).at(100, 50) #sky; "find the word".size(30).at(100, 80) }
    film { card
      "One two." card${words} #gold }`);
    const box = seen(f.look(1.5)).filter((m) => m.m === "path").at(-1).pts;
    close((Math.min(...box.map((p) => p[1])) + Math.max(...box.map((p) => p[1]))) / 2, 80, words, 3);
    assert.ok(box.every(([x]) => x > -10 && x < 210), `${words}: it is on the card`);
  }
});
test("the same picture can be written twice, once to show it and once for a part of it", () => {
  const f = film(`frame(1080, 1350, 60)
  label(s) = { rect(900, 200); s.size(100) #white }.at(left)
  film {
    "Nothing yet." label("one two"); label("three four")
    "One two three four." + label("three four").spoken.now.boxed(5, 0) #red
  }`);
  const at = (w) => {
      const marks = seen(f.look(f.word(w) + 0.05)),
        [, second] = marks.filter((m) => m.m === "path" && m.pts.length === 4).map((m) => bounds([m]));
      return [bounds([marks.filter((m) => m.m === "path").at(-1)]), second];
    },
    [three, card] = at("three"),
    word = seen(f.look(f.word("three") + 0.02)).filter((m) => m.m === "text").at(-1),
    [four] = at("four");
  for (const box of [three, four]) assert.ok(box[0] > card[0] && box[2] < card[2] && box[1] > card[1] && box[3] < card[3], `${box} is in ${card}`);
  assert.ok(three[2] < four[0]);
  assert.equal(word.s, "three");
  assert.ok(!word.said, "the word doesn't fade in, because its box would be empty until then");
});
test("spoken words are found in a picture that was fitted", () => {
  const f = film(`frame(1080, 1350, 60)
  label = { rect(900, 200); "one two three".size(100) }
  film { "One two three and four."
    label.fit(960).at(0, 0)
    label.fit(960).spoken.now.boxed.at(0, 0) #red }`);
  const box = (w) => seen(f.look(f.word(w) + 0.05)).filter((m) => m.m === "path").at(-1).pts.map((p) => p[0]);
  assert.ok(Math.max(...box("One")) < Math.min(...box("three")));
});
test("what a clip cuts away doesn't count for the size of a picture", () => {
  const p = "{ rect(960, 300); circle(9).at(0, 400) }.clip(rect(960, 300))";
  assert.equal(worth(`${p}.height`), "300");
  assert.equal(worth(`${p}.top.y`), "150");
});
test("a clock in a named picture starts when the picture comes", () => {
  for (const name of ["ball", "ball()"]) {
    const f = film(`${name} = { x = 0..100 in 1s\n circle(20).at(x, 0) }
    film { "One two three four five." square(50)
      "Six seven eight nine ten eleven twelve thirteen."
      ${name} by cut after 1s }`);
    close(seen(f.look(f.start(1) + 1.5)).find((m) => m.m === "circle").p[0], 50, name);
  }
});
test("a function that passes on to another one draws the same thing", () => {
  const f = film(`blocks(a, b) = { rect(a, a).at(-50, 0); rect(b, b).at(50, 0) }
  squares(n) = blocks(n, n)
  film { "One two three." blocks(10, 30); circle(3); circle(2)
    "Four five six." squares(20); circle(3); circle(2) }`);
  const sizes = seen(f.look(f.start(1) + 0.35)).filter((m) => m.m === "path").map((m) => Math.max(...m.pts.map((p) => p[1])) * 2);
  assert.equal(sizes.length, 2, "nothing fades");
  assert.ok(sizes[0] > 11 && sizes[0] < 19 && sizes[1] > 21 && sizes[1] < 29, `they are on their way: ${sizes}`);
});
test("for i, x in xs: numbers are known by their place, and without it by their value", () => {
  const f = (loop, x) => film(`frame(400, 200)
  bars(xs) = { ${loop} { rect(30, x).at(x: ${x}, bottom: 0) }; circle(3); circle(2) }
  film { "One two three four." bars([50, 80]) 
    "Five six seven eight." bars([90, 50]) }`);
  const heights = (f) => seen(f.look(f.start(1) + 0.35)).filter((m) => m.m === "path").map((m) => Math.max(...m.pts.map((p) => p[1])) - Math.min(...m.pts.map((p) => p[1])));
  const [a, b] = heights(f("for i, x in xs", "60i"));
  assert.ok(a > 55 && a < 85 && b > 55 && b < 75, `both change their height: ${[a, b]}`);
  assert.ok(heights(f("for x in xs", "x")).includes(50), "the bar of 50 is still the same one");
});
test("for k, letter in letters(t): a digit that changes is still the same one, so it doesn't come in again", () => {
  const sizes = (loop, x) => {
    const f = film(`frame(1080, 1350)
  turnIn(p, k) = p.scale(max(0.001, k), around: p.center)
  tiles(t) = letter.font("Archivo Bold", 80).at(${x}, 0) ${loop} in letters(t) by turnIn every 0.05s
  film
    pictures by cut until end
    scene "One"
      n = 1..9 in 3s
      "One two three four five six seven eight."
        tiles("{n as 0}2") until next
      "Nine ten."
        circle(3)`);
    return [1.2, 1.4, 1.6, 1.8, 2].flatMap((t) => seen(f.look(t)).filter((m) => m.m === "text").map((m) => Math.round(m.size)));
  };
  assert.deepEqual(new Set(sizes("for k, letter", "100k")), new Set([80]), "known by its place");
  assert.ok(new Set(sizes("for letter", "0")).size > 1, "known by what it is");
});
test("a circle of definitions is reported, also where a function calls itself", () => {
  const { message } = wrong(`f(n) = if n == 1 then [0] else {
    before = f(n - 1)
    g(k) = if k == 9 then usual[1] else before[1]
    before ++ [g(1)]
  }
  usual = f(4)
  "{|usual|}"`);
  assert.match(message, /“usual” is defined in terms of itself/);
});
test("a card with a shadow keeps its color while it fades", () => {
  const card = (lift) => middle(`frame(40, 40)\npaper(#e7decb)\nrect(30, 30)${lift}.fade(0.5) #white`);
  card("").forEach((v, i) => assert.ok(Math.abs(card(".lift(3)")[i] - v) < 0.03, `${card(".lift(3)")} instead of ${card("")}`));
});
test("a case with several lines is one picture in a row, and lines of the page after an if", () => {
  const b = (src) => boxes(marks(`frame(400, 200, 20)\n${src}`)).map((x) => x.map(Math.round));
  const both = "circle(20); rect(20, 80)";
  assert.deepEqual(b(`row(20) { if 1 < 2 then { ${both} } else circle(5); rect(60, 60) }.at(0, 0)`), [[-60, -20, -20, 20], [-50, -40, -30, 40], [0, -30, 60, 30]]);
  for (const src of [`if 1 < 2 { ${both} }`, `if 1 > 2 { circle(5) } else if 1 < 2 { ${both} }`]) {
    // Three things next to each other: 40 + 20 + 20 + 20 + 60
    assert.deepEqual(b(`row(20) { ${src}; rect(60, 60) }.at(0, 0)`).map((x) => x[0]), [-80, -20, 20], src);
  }
});
test("the distance in a row can move", () => {
  const src = "frame(400, 200, 20)\nrow(0..40 in 1s) { square(50); square(50) }.at(0, 0)\nsquare(10).below((100, 0), 0..20 in 1s)";
  const at = (t) => boxes(marks(src, t)).map((x) => x.map(Math.round));
  assert.deepEqual([at(0)[1][0] - at(0)[0][2], at(1)[1][0] - at(1)[0][2]], [0, 40]);
  assert.deepEqual([at(0)[2][3], at(1)[2][3]], [0, -20]);
  assert.match(wrong('row("a") { circle(1); circle(1) }').message, /distance between pictures is a number/);
});
test("a color with ink in it keeps its color in a fill while one sentence follows another", () => {
  const f = `frame(40, 40)
red = mix(#ff2010, #ink, 0.2)
bar(n) = rect(40, 40).fill(p => if p.x < n then red else #smoke)
film {
  scene "One" {
    paper(#101318, #eef1f6)
    "A short bar comes first."
      bar(-10)
    "And then it's a long one."
      bar(10)
  }
}`;
  const { shots } = film(f).plan,
    red = middle(f, shots[1].start - 0.1, 2);
  assert.ok(red[0] > 0.9 && red[1] > 0.2, `${red}`);
  for (const t of [0.1, 0.35, 0.6]) middle(f, shots[1].start + t, 2).forEach((v, c) => close(v, red[c], `${t} s after the change`, 0.02));
});
test("a picture that is as pale as its sentence wants it stays the same thing", () => {
  // Both ways, and next to other things
  for (const [a, b, from, to] of [["both", "both.fade(0.5)", 1, 0.5], ["both.fade(0.5)", "both", 0.5, 1], ["circle(9)\n      both", "both.fade(0.5)", 1, 0.5]]) {
    const f = film(`frame(1080, 1350)\nboth = { rect(500, 500).at(-100, 0) #red; circle(300).at(100, 0) #blue }\nfilm {\n    "One is strong."\n      ${a}\n    "The other is not."\n      ${b}\n  }`),
      two = f.start(1);
    const alphas = [-0.01, 0.2, 0.35, 0.5, 0.8].map((t) => {
      const marks = f.look(two + t).filter((m) => m.m === "layer" || m.r === 300);
      assert.equal(marks.length, 1, `${a} → ${b}: ${t} s after the change it is there ${marks.length} times`);
      return marks[0].alpha;
    });
    assert.ok(alphas.every((x, i) => !i || (to > from ? x >= alphas[i - 1] - 1e-9 : x <= alphas[i - 1] + 1e-9)), `${a} → ${b}: ${alphas}`);
    close(alphas[0], from), close(alphas.at(-1), to);
  }
});
test("two loops that different functions draw don’t turn into each other", () => {
  const f = film(`frame(1080, 1350)
flat(k) = rect(100, 10).at(-300, 100k)
tall(k) = rect(10, 100).at(100k, -300)
film {
  "One is flat."
    flat(k) for k in 1..3
  "The other one is tall."
    tall(k) for k in 1..3
}`);
  for (const t of [0.1, 0.35, 0.6]) {
    const lean = boxes(f.look(f.start(1) + t)).map(([x0, y0, x1, y1]) => (x1 - x0) / (y1 - y0));
    assert.ok(lean.length && lean.every((k) => k > 9 || k < 0.12), `${t} s after the change, width by height is ${lean}`);
  }
});
test("a heading above all scenes stands still while a page wipes over another one", () => {
  const f = film(`frame(400, 400, 20)
film by wipe in 1s {
  rect(360, 40).at(left) #red
  scene "One" {
    rect(200, 40).at(left) #blue
    "One two three."
  }
  scene "Two" {
    rect(100, 40).at(left) #green
    "Four five six."
  }
}`);
  const marks = f.look(f.start(1) + 0.5),
    all = (list) => list.flatMap((m) => (m.of ? all(m.of) : m.m === "path" ? [box(m).map(Math.round)] : []));
  const wide = all(marks).filter(([x0, , x1]) => x1 - x0 === 360);
  assert.ok(wide.length > 1 && wide.every(([, , , top]) => top === 180), `${wide.map((x) => x[3])}`);
});
test("the lines of a block that waits for a word are lines of the page", () => {
  const f = film(`frame(600, 400, 20)
film {
  "Two lines and then a third one."
    { "one".size(40); "two".size(40); circle(30) } until "third"
    "three".size(40)
}`),
    plain = film(`frame(600, 400, 20)
film {
  "Two lines and then a third one."
    "one".size(40)
    "two".size(40)
    circle(30)
    "three".size(40)
}`),
    places = (f, t) => all(f.look(t)).filter((m) => m.m !== "frame").map((m) => bounds([m]).map(Math.round));
  assert.deepEqual(places(f, 1), places(plain, 1));
  assert.deepEqual(texts(f.look(f.word("third") + 0.5)), ["three"]);
  assert.deepEqual(places(f, f.word("third") + 0.5), places(plain, 1).slice(-1), "the lines below it stay where they are");
});
test("the lines of a block that waits for a word go on below those before it", () => {
  const ys = (lines, i = 0) => {
    const f = film(`frame(1000, 1000, 50)\nfilm {\n${lines}\n}`);
    return Object.fromEntries(all(f.look(f.start(i) + 1.6)).filter((m) => m.m === "text" && !m.said).map((m) => [m.s, Math.round(m.p[1])]));
  };
  const plain = ys('"One two three four." "title".size(60)\n "a".size(40)\n "b".size(40)\n "c".size(40)');
  assert.ok(plain.title > plain.a && plain.a > plain.b && plain.b > plain.c);
  for (const more of [' on "two"', " until next", " until end", " by pop"])
    assert.deepEqual(ys(`"One two three four." "title".size(60)\n { "a".size(40); "b".size(40) }${more}\n "c".size(40)`), plain, more);
  // What goes with the first word of a sentence leaves its room to the lines of that sentence, and what goes later doesn't.
  const alone = ys('"One." "new".size(60)').new;
  for (const old of ['"old".size(60)', '{ "old".size(60); "more".size(40) }']) {
    assert.equal(ys(`"One two." ${old} until "Three"\n "Three four five." "new".size(60)`, 1).new, alone, old);
    assert.ok(ys(`"One two." ${old} until "four"\n "Three four five." "new".size(60)`, 1).new < alone - 50, old);
  }
});
test("a text that comes word by word is new, also if the picture before it had the same one", () => {
  const f = film(`frame(600, 400, 20)
film {
  "Every bit saved counts as one answer saved."
    "one answer saved".size(50).at(0, -60)
    circle(9); circle(8); circle(7)
  "A network saves so much, one answer saved per example."
    "one answer saved".size(50).at(0, 100).spoken
    circle(9); circle(8); circle(7)
  "And one more."
    "one answer saved".size(50).at(0, 40)
    circle(9); circle(8); circle(7)
}`),
    lines = (t) => all(f.look(t)).filter((m) => m.m === "text" && m.alpha > 0.01).map((m) => [Math.round(m.p[1]), !m.said, +m.alpha.toFixed(2)]);
  const leaving = lines(f.start(1) + 0.15);
  assert.equal(leaving.length, 1);
  assert.equal(leaving[0][0], -60, "it fades where it is");
  assert.ok(leaving[0][2] < 0.7);
  assert.deepEqual(lines(f.start(1) + 1), [[100, false, 1]]);
  assert.deepEqual(lines(f.start(2) - 0.1), [[100, true, 1]]);
  // When it has been said, it is a text like any other.
  const [[y, , alpha], ...rest] = lines(f.start(2) + 0.35);
  assert.ok(y > 45 && y < 95 && alpha === 1 && !rest.length, `on its way: ${y}`);
});
// The texts that can be seen
const written = (marks) => all(marks).filter((m) => m.m === "text" && m.alpha > 0.01);
test("a line of a later sentence has the place of one that has left", () => {
  // How high the texts with these words stand, below the heading in the upper corner
  const at = (lines, i, ...words) => {
    const f = film(`frame(600, 400, 20)\nword(s) = s.size(40)\nfilm {\n  scene "One" {\n${lines}\n  }\n}`),
      { start, dur } = f.plan.shots[i - 1],
      there = written(f.look(start + dur - 0.05));
    assert.deepEqual(there.map((m) => m.s).sort(), [...words].sort());
    return words.map((w) => Math.round(there.find((m) => m.s === w).p[1]));
  };
  const FIRST = `"Here is the first sentence."`,
    [one, two, three] = [158, 104, 50];
  assert.deepEqual(at(`"One".word until "now"\n${FIRST}\n"Two".word\n"And now there is another."\n"Three".word`, 1, "One", "Two"), [one, two]);
  assert.deepEqual(at(`"One".word until "And now"\n${FIRST}\n"Two".word\n"And now there is another."\n"Three".word`, 2, "Three"), [one], "at the top");
  assert.deepEqual(at(`"One".word\n"Two".word until "And now"\n${FIRST}\n"And now there is another."\n"Three".word`, 2, "One", "Three"), [one, two], "below what is still there");
  assert.deepEqual(at(`"One".word until "And now"\n"Two".word\n${FIRST}\n"And now there is another."\n"Three".word`, 2, "Two", "Three"), [two, three], "what is still there doesn’t move up");
  assert.deepEqual(at(`"One".word until "another"\n${FIRST}\n"And now there is another."\n"Three".word`, 2, "Three"), [two], "it is there when the sentence begins");
  // What stays from an earlier sentence keeps its place, and the new lines go on below it.
  assert.deepEqual(at(`"One".word until "And now"\n${FIRST}\n"Two".word\n"And now there is another."\n+ "Three".word`, 2, "Two", "Three"), [two, three]);
  assert.deepEqual(at(`"One".word until "And now"\n${FIRST}\n"Two".word until end\n"And now there is another."\n"Three".word`, 2, "Two", "Three"), [two, three]);
});
test("a line after the last scene stands still while the scenes change", () => {
  const f = film(`frame(600, 400, 20)\nfilm {\n  scene "One" {\n    "Here is one line."\n      "One".size(40)\n    "Here are two of them."\n      { "Two".size(40); "Three".size(40) }\n  }\n  "Name".size(20)\n}`),
    y = (t, w) => written(f.look(t)).find((m) => m.s === w)?.p[1];
  const [a, b] = f.plan.shots.map((s) => s.start + s.dur - 0.05);
  close(y(a, "Name"), y(b, "Name"));
  assert.ok(y(a, "One") < y(a, "Name") && y(b, "Two") < y(b, "Name"), "the lines of the scenes go on below it");
});
test("a word that is marked in a text comes in at its place and in its size", () => {
  for (const mark of [`line.part("cat").boxed(8, 4) #gold`, `line.part("cat").boxed(8, 4) #gold on "marked"`, `(line.part(w).boxed(8, 4) #gold for w in ["cat", "mat"])`]) {
    const f = film(`frame(600, 400, 20)\nline = "The cat sat on the mat".size(40).at(0, 100)\nfilm {\n  scene "One" {\n    line\n    "Here is a sentence."\n      circle(20).at(-200, -100)\n    "A word is marked in it."\n      ${mark}\n      circle(30).at(100, -100)\n  }\n}`),
      from = f.start(1);
    const sizes = Array.from({ length: 60 }, (_, i) => written(f.look(from + 0.05 * i)).filter((m) => m.s === "cat").map((m) => [m.size, ...m.p])).flat();
    assert.ok(sizes.length > 20, mark);
    for (const [size, x, y] of sizes) close(size, 40, mark), close(x, sizes[0][1], mark), close(y, 100, mark);
  }
});
test("a picture with a name turns into a call of the same function", () => {
  const boxes = (small, large) => {
    const f = film(`frame(600, 300)\nbox(words, wide) = {\n  rect(200, 100) #orange\n  rect(200, 20) #red\n  circle(30) #gold\n  words.size(40)\n}.scale(wide / 200)\n${small}\nfilm by mix in 1s {\n  scene "One" { "The box is small."\n small }\n  scene "Two" { "The box is large."\n ${large} }\n}`);
    return seen(f.look(f.start(1) + 0.3)).filter((m) => m.m === "circle").length;
  };
  assert.equal(boxes(`small = box("tea", 80).at(-200, 0)`, `box("tea", 200)`), 1, "one circle on its way");
  assert.equal(boxes(`name = "tea"\nsmall = box(name, 80).at(-200, 0) #navy`, `name.box(200)`), 1);
  assert.notEqual(boxes(`small = box("tea", 80).at(-200, 0)`, `box("coffee", 200)`), 1, "another thing");
});
test("what is behind everything else is drawn first", () => {
  const names = (src) => marks(src, 0).map((m) => (m.m === "layer" ? `layer of ${m.of.length}` : m.m));
  assert.deepEqual(names("circle(1)\nsquare(3).behind"), ["path", "circle"]);
  assert.deepEqual(names('"a"\ncircle(1)\nsquare(3).behind\ncircle(2).behind'), ["path", "circle", "text", "circle"], "these keep their order");
  // It can be a part of something else, and then only this part goes to the back
  assert.deepEqual(names("card = { circle(1); square(3).behind }\nring(2)\ncard"), ["path", "circle", "circle"]);
  assert.deepEqual(names("card = { circle(1); circle(0.5); square(3).behind; square(4).behind }\nring(2)\ncard.fade(0.5)"), ["layer of 2", "circle", "layer of 2"]);
  // A graph still shares its axes with what is drawn on it
  const [curve, line] = ["", ".behind"].map((more) => marks(`plot(x => x², 0..10)${more}\ndot((5, 25))`).find((m) => m.m === "dot").p);
  assert.deepEqual(line, curve);
  // The light of what is behind doesn't shine on what is in front of it
  const lit = marks("circle(1)\nring(2).glow\ncircle(3).glow.behind\nsquare(1).behind").filter((m) => ["circle", "path"].includes(m.m));
  assert.deepEqual(lit.map((m) => [m.m, m.level]), [["circle", 1], ["path", 2], ["circle", 2], ["circle", 3]]);
});
test("what is behind everything else in a box stays in front of the box", () => {
  const drawn = (src) => marks(src).filter((m) => m.m !== "frame");
  assert.deepEqual(drawn("frame(100, 100)\ncircle(9)\ncard = { circle(5); square(8).behind }\ncard.boxed(4, 2)").map((m) => [m.m, m.holds]),
    [["circle", undefined], ["path", 2], ["path", undefined], ["circle", undefined]]);
  const plate = drawn('ring(2)\n{ "a"; circle(0.3).behind }.boxed');
  assert.deepEqual(plate.map((m) => m.m), ["circle", "plate", "circle", "text"]);
  assert.deepEqual(plate[1].of, plate.slice(2));
  // The whole box can be behind everything else
  assert.deepEqual(drawn('frame(100, 100)\ncircle(9)\n"a".boxed.behind').map((m) => m.m), ["path", "text", "circle"]);
});
test("a line of the page can be behind everything else, and it keeps its place", () => {
  const at = (more) => boxes(marks(`frame(100, 100, 10)\na = "one".boxed(4, 2)${more}\na\n"two".boxed(4, 2)\ncircle(3).below(a, 2)`)).map((b) => b.map((x) => Math.round(x * 100) / 100).join()).sort();
  assert.deepEqual(at(".behind"), at(""));
});
test("in a film, what is behind everything else lies on what stands above the sentences", () => {
  const f = film(`frame(400, 400, 20)
card(s) = "{s}".size(40)
asks(s) = { path([(0, 0), (50, 50), (80, 0)]).pen(9).behind; card(s) }
film {
  scene "One" {
    square(300) #lime
    "One two three." asks("one") until end
    "Four five six." circle(80) until end
    "Seven eight." asks("two").at(5, 5) until end
  }
  scene "Two" by slide { "Nine ten." { circle(30); square(40).behind } }
}`),
    drawn = (t) => seen(f.look(t)).filter((m) => m.m !== "frame" && (m.m !== "text" || /one|two/.test(m.s))).map((m) => (m.m === "path" && m.fill ? "square" : m.m));
  assert.deepEqual(drawn(f.start(1) + 1.2), ["square", "path", "text", "circle"]);
  assert.deepEqual(drawn(f.start(2) + 1.2), ["square", "path", "path", "text", "circle", "text"]);
  assert.deepEqual(all(f.look(f.start(3) + 1.5)).filter((m) => m.m === "circle" || m.fill).map((m) => m.m).slice(-2), ["path", "circle"]);
  // While the third sentence's picture comes in, its line is a layer behind the circle.
  const half = seen(f.look(f.start(2) + 0.5)).map((m) => [m.m, m.alpha < 1]);
  assert.ok(half.findIndex(([m, pale]) => m === "path" && pale) < half.findIndex(([m]) => m === "circle"), JSON.stringify(half));
  // It still does while the next scene comes in.
  const g = film(`frame(400, 400, 20)
film {
  scene "One" { circle(150) "One two three." circle(50).behind }
  scene "Two" by push { circle(140) "Four five six." }
}`);
  assert.deepEqual(all(g.look(g.start(1) + 0.1)).filter((m) => m.m === "circle").map((m) => m.r), [150, 50, 140]);
});
test("an edge goes around the box of a text and not around its letters", () => {
  const edge = marks('frame(100, 100)\n"hill".size(10).boxed(4, 2).ink(#ffc030).edged(2, #ff0000)');
  assert.deepEqual(edge.filter((m) => m.m === "path" || m.m === "text").map((m) => [m.m, !!m.fill]), [["path", true], ["text", false], ["path", false]]);
  assert.deepEqual(marks('"hill".boxed.edged(0.1)').map((m) => [m.m, m.of?.length]), [["plate", 1], ["text", undefined], ["plate", 1]], "without a frame");
  assert.equal(texts(marks('"hill".edged(0.1, #ff0000)')).length, 1, "a text without a box stays as it is");
  // Box and edge are one picture, for colors and for what comes one after the other
  const two = marks('frame(100, 100)\n{ circle(9).edged(2, #ff0000) #00ff00; "a" }');
  assert.deepEqual(two.filter((m) => m.m === "circle").map((m) => inkOf(m.ink, "light").slice(0, 3)), [[0, 1, 0], [1, 0, 0]]);
  const turns = film('frame(400, 400)\nfilm {\n  "One two three."\n    row(9) { circle(20).edged(4); circle(30) } by cut every 1s\n}');
  assert.equal(turns.look(turns.start(0) + 0.6).filter((m) => m.m === "circle").length, 2, "the first circle and its edge");
  // The edge of a marker runs along with the voice, like the marker
  const f = film('frame(400, 400)\nfilm {\n  "It is on the hill now."\n    said.part("on the hill").boxed(4, 2).ink(#ffc030).edged(2, #ff0000).spoken.size(20)\n}'),
    wide = (t) => f.look(t).filter((m) => m.m === "path").map((m) => box(m)).map((b) => Math.round(b[2] - b[0]));
  const half = wide(f.word("the") + 0.05), whole = wide(f.start(0) + 3);
  assert.equal(half.length, 2);
  assert.ok(Math.abs(half[0] - half[1]) < 2 && half[0] < 0.9 * whole[0] && Math.abs(whole[0] - whole[1]) < 2, `${half} of ${whole}`);
});
