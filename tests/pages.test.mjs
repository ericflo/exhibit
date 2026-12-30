// Pages with margins, rows and tables, the program's own colors, and the other short forms that a long program needs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inkOf } from "../src/lang/color.js";
import { bounds } from "../src/lang/run.js";
import { picture } from "../src/node/picture.js";
import { claims, compile, film, marks, near, says, seen, texts, worth, wrong } from "./help.mjs";

const close = (a, b, say = "", by) => assert.ok(near(a, b, by), `${say} ${a} instead of ${b}`);
const PAGE = "frame(160, 90, 10)\n";
// The box of a mark as [left, bottom, right, top]
const box = (m) => bounds([m]);
const boxes = (marks) => seen(marks).filter((m) => ["path", "circle"].includes(m.m)).map(box);
const inks = (src) => seen(marks(src)).filter((m) => m.m !== "frame" && m.m !== "paper").map((m) => m.ink);
// The color of the pixel in the middle of a picture
function middle(src, at = 0, x = 20, y = 20) {
  const { canvas } = picture(compile(src), { width: 40, height: 40, at, words: false });
  return [0, 1, 2].map((c) => canvas.px[3 * (y * 40 + x) + c]);
}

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
  // The left lower corners of the pages that are seen
  const pages = (t) => seen(f.look(t)).filter((m) => m.m === "path" && m.fill).map((m) => box(m).slice(0, 2));
  const [, b, c, d] = [0, 1, 2, 3].map(f.start);
  assert.ok(alike(pages(b + 0.5).flat(), [-10, -4, 0, -4]), `push moves both by half of the width: ${pages(b + 0.5)}`);
  assert.equal(pages(c + 0.01).length, 1, "a cut takes no time");
  assert.ok(alike(pages(d + 0.5).flat(), [-5, -4, -5, 0]), `the program's own way for one picture: ${pages(d + 0.5)}`);
  assert.match(wrong('film by push { scene "A" { "One." circle(1) } scene "B" { "Two." circle(2) } }', 1.4).message, /has none/);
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
