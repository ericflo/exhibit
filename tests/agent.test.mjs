// Problems that the first agent ran into while it learned the language from the reference and the command line
// tool. Each of these either went wrong without an error or gave an error that didn't help.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask } from "../src/lang/ask.js";
import { compile, flatten, claims } from "./help.mjs";
import { explainText } from "../src/node/tell.js";
import { crowd, layers } from "../src/stage/draw.js";
import { Fault } from "../src/lang/lex.js";
import { COLORS } from "../src/lang/std.js";
import { Files } from "../src/node/photos.js";
import { picture } from "../src/node/picture.js";
import { png } from "../src/node/png.js";
import { Soft } from "../src/stage/soft.js";
import { Materials } from "../src/stage/materials.js";
import { paintSource } from "../src/stage/shaders.js";

const marks = (src) => flatten(compile(src).frame());
const words = (src) => marks(src).filter((m) => m.m === "text");
const say = (src) => words(src).map((m) => m.s);
const fault = (src) => {
  try {
    compile(src).frame();
  } catch (e) {
    if (e instanceof Fault) return `${e.message} | ${e.hint}`;
    throw e;
  }
  return null;
};
const hue = (c) => c && c.slice(0, 3).map((x) => x.toFixed(2)).join();
const gold = hue(COLORS("gold"));

test("a range written backwards is an error", () => {
  assert.match(fault("dot((k, 0)) for k in 90°..-90° by 30°"), /^90°\.\.-90° counts up by 30°, so there’s nothing in it\. \| To count down, write by -30°\.$/);
  assert.match(fault("[5..1]"), /To count down, write by -1/);
  assert.deepEqual(say('"{[5..1 by -1]}"'), ["[5, 4, 3, 2, 1]"]);
  // A range with computed ends can be empty.
  assert.deepEqual(say('"{[1..0]} {sum(k for k in 1..0)}"'), ["[] 0"]);
  assert.deepEqual(say('n = 1\n"{[k for k in 1..n - 1]}"'), ["[]"]);
});
test("a % sign after a percentage is an error", () => {
  assert.match(fault('a = 28.87%\n"we see {a}%"'), /already printed with its %, so the text would say % twice\. \| Leave out the %/);
  assert.match(fault('d = 3km\n"{d} km away"'), /already printed with its km/);
  assert.deepEqual(say('d = 3m\n"{d} more"'), ["3 m more"]);
  assert.deepEqual(say('a = 3\n"{a}%"'), ["3%"]);
});
test("round takes a step with a unit", () => {
  assert.deepEqual(say('a = 28.87%\n"{round(a, 1%)} {round(a, 5%)} {floor(a, 5%)} {ceil(a, 5%)}"'), ["29% 30% 25% 30%"]);
  assert.deepEqual(say('d = 3.7days\n"{round(d, 1day)}"'), ["4 days"]);
  assert.deepEqual(say('"{round(2.6)} {floor(17, 5)} {round(46°, 15°)}"'), ["3 15 45°"]);
  assert.match(fault('a = 28.87%\n"{round(a)}"'), /^What should round go by\? This is a percentage\. \| To go by ones, write round\(a, 1%\)\.$/);
  assert.match(fault('d = 3.7days\n"{round(d)}"'), /This is a time \(days\)\. \| To go by ones, write round\(d, 1day\)/);
  assert.match(fault('d = 3.7days\n"{round(d, 1m)}"'), /can’t go by a length/);
});
test("text can be placed like a picture", () => {
  assert.equal(words('row(["one", "two", "three"], 1)').length, 3);
  assert.equal(words("row([1, 2, 3])").length, 3);
  assert.equal(words('column(["one", "two" #gold])').length, 2);
});
test("lines of text are stacked, whatever the scale of the picture", () => {
  for (const r of [0.01, 1, 5000]) {
    const [a, b, c] = words(`circle(${r})\ncolumn(["one", "two" #gold, "three"]).at(0, ${-2 * r})`);
    assert.deepEqual(a.p, c.p);
    assert.ok(a.oy - b.oy > 1.5 && b.oy - c.oy > 1.5, `${a.oy} ${b.oy} ${c.oy}`);
  }
});
test("text below text that is below a shape goes on the next line", () => {
  const [a, b, c] = words('hoop = ring(3)\nfirst = "first".below(hoop)\nsecond = "second".below(first)\nfirst; second; "third".below(second)');
  assert.deepEqual([a.p, b.p], [b.p, c.p]);
  assert.ok(a.oy - b.oy > 1.4 && Math.abs(a.oy - b.oy - (b.oy - c.oy)) < 0.01, `${a.oy} ${b.oy} ${c.oy}`);
  const [d, e] = words('hoop = ring(3)\nfirst = "first".rightOf(hoop)\nfirst; "second".rightOf(first)');
  assert.ok(!d.sx && e.sx > 2, `${d.sx} ${e.sx}`);
});
test("a number keeps its color inside text", () => {
  const [m] = words('n = 23 #gold\n"{n} people make {n * (n - 1) / 2} pairs"');
  assert.equal(m.s, "23 people make 253 pairs");
  assert.deepEqual(m.runs.map(([s, c]) => [s, hue(c)]), [["23", gold], [" people make ", null], ["253", gold], [" pairs", null]]);
  // A name keeps the color, and so do dials and lists.
  for (const src of ['n = 23 #gold\nsay = "{n}!"\nsay.at(1, 2)', 'n = 1..9 #gold\n"{n}!"', 'n = 1..9 in 3s #gold\n"{n}!"', 'n = 1..9 by 1 #gold\n"{n}!"', 'n = [1, 2] #gold\n"{n}!"'])
    assert.equal(hue(words(src)[0].runs?.[0][1]), gold, src);
  assert.equal(words('n = 23\n"{n} people"')[0].runs, undefined);
});
test("a color at the end of a line belongs to the whole expression", () => {
  const color = (src) => hue(words(src)[0].runs?.[0][1]);
  assert.equal(color('n = 23\npairs = n * (n - 1) / 2 #gold\n"{pairs}"'), gold);
  assert.equal(color('n = 23 #red\npairs = n * (n - 1) / 2 #gold\n"{pairs}"'), gold);
  assert.equal(color('n = 23\na = -n #gold\n"{a}"'), gold);
  assert.equal(color('n = 23\na = √n #gold\n"{a}"'), gold);
  // The one after a loop or a condition is that of the picture in front.
  for (const src of [
    "circle(1).at(3x, 0) for x in [-1, 1] #gold",
    "circle(1).at(3x, 0) for x in 1..2 #gold",
    "circle(1).at(x, y) for x in 1..2, y in 1..2 #gold",
    "circle(1).at(x, y) for x in 1..2 for y in 1..2 #gold",
    "circle(1).at(3x, 0) for x in 1..3 if x > 1 #gold",
    "circle(1).at(3x, 0) for x in 1..3 if x > 1 and x < 3 #gold",
    "circle(1) if 2 > 1 #gold",
    "circle(1)\n  for x in 1..2\n  #gold",
    "circle(1)\n  if 2 > 1\n  #gold",
    "row(1) { xs[1]; xs[2] }\nxs = [circle(k) for k in 1..2 #gold]",
  ]) {
    const all = marks(src);
    assert.ok(all.length && all.every((m) => m.m === "circle" && hue(m.ink) === gold), src);
  }
  // In parentheses the color stays with what is inside.
  assert.equal(marks("square(1) #red .. circle(1) #gold").length, 1);
  assert.equal(marks("dot((1, 0)) #red\ndot((2, 0)) #gold")[1].ink.length, 4);
});
test("a question about a painting that uses the size of a pixel", () => {
  const p = compile("paint(p => rgb(100 * pixel, 0.5, |p|))");
  p.frame();
  const { result } = ask(p, flatten(p.frame())[0].i, [[0.3, 0.4]]);
  assert.ok(Math.abs(result[0] - 0.37) < 0.01 && Math.abs(result[2] - 0.5) < 1e-6, String(result));
  assert.match(fault("circle(pixel)"), /only in a function that runs for every pixel/);
});
// Whether each of some points is red, in a picture that is 10 wide and 10 tall
const red = (src, points) => {
  const { canvas } = picture(compile(`frame(10, 10)\n${src} #ff0000`), { width: 100, height: 100 });
  return points.map(([x, y]) => Math.round(1 - canvas.px[3 * (Math.round(50 - 10 * y) * 100 + Math.round(50 + 10 * x)) + 1])).join("");
};
test("in a formula, what follows _ and ^ is small, low and high, and both stand above each other", () => {
  const texts = (src) => marks(src).filter((m) => m.m === "text"),
    runs = (s) => texts(`formula("${s}")`)[0].runs.map(([s, , look]) => s + (look?.small ? ` ${look.small}${look.above ? " above" : ""}` : "")),
    f = 'formula("I_I^I").bold.size(8).at(left: -5, y: 0)',
    letters = (f) => texts(`frame(10, 10)\n${f}.letters`).map((m) => [m.p[0], m.p[0] - m.wide / 2, m.s]),
    [[large], [low], [high]] = letters(f),
    ink = (x) => red(f, [-3.5, -2.3, -1.2, 0, 0.6, 1.8, 3.2].map((y) => [x, y]));
  assert.deepEqual([ink(large), ink(low), ink(high)], ["0111110", "1110111", "1110111"]);
  assert.deepEqual(runs("W − η Q_L^T G^(T)G"), ["W − η Q", "L low", "T high above", " G", "T high", "G"]);
  assert.deepEqual(runs('10^-3 L_seen x^* a_{"n" #red}^0.5, a_b_c ^'), ["10", "−3 high", " L", "seen low", " x", "* high", " a", "n low", "0.5 high above", ", a", "b low", "c low", " ^"]);
  for (const more of ["", ".spaced(0.1)"]) {
    const at = (s) => letters(`formula("${s}").size(1)${more}.at(left: 0, y: 0)`).map((x) => +x[1].toFixed(6)),
      [[q, l, , g], all] = [at("Q_L G"), at("Q_L^(i) G")];
    assert.deepEqual([all[0], all[1], all[2], all.at(-1)], [q, l, l, at("Q_L G").at(-1)], `what is above something takes no room ${more} ${g}`);
  }
});
test("a line cuts a picture with its pen, a text with its letters, and a closed shape with its inside", () => {
  const cut = (by) => red(`rect(10, 10).clip(${by})`, [[0, 0], [0, 1], [0, 4]]);
  assert.equal(cut("line((-4, 0), (4, 0)).pen(1)"), "100");
  assert.equal(cut("circle(2).outline"), "110");
  assert.equal(cut("{ line((-4, 0), (4, 0)).pen(1); circle(1).at(0, 4) }"), "101");
  assert.equal(cut('"I".bold.size(5)'), "110");
  assert.equal(cut("line((-4, 0), (4, 0)).pen(1).draw(0)"), "000");
});
test("a line that is 0 wide can't be seen", () => {
  const at = (line) => red(line, [[-4.5, 0.5], [0, 0], [4.5, 0.5]]);
  assert.equal(at("line((-5, 0), (5, 0)).pen(3)"), "111");
  assert.equal(at("line((-5, 0), (5, 0)).pen(0)"), "000");
  assert.equal(at("line((-5, 0), (5, 0)).pen(3).pen(0)"), "000");
  assert.equal(at("circle(4.5).outline(0)"), "000");
  // One that gets wider, and a shape without a line
  assert.equal(at("line((-5, 0), (5, 0)).pen(0, 4)"), "011");
  assert.equal(at("circle(3).pen(0)"), "010");
  assert.equal(at("line((-5, 0, 0), (5, 0, 0)).pen(0).seen((from: (0, -20, 0), to: (0, 0, 0)))"), "000");
  assert.equal(at("line((-5, 0, 0), (5, 0, 0)).seen((from: (0, -20, 0), to: (0, 0, 0))).pen(0)"), "000");
  // It keeps its room.
  assert.deepEqual(marks("frame(20, 20)\nrow(1) { line((0, 0), (4, 0)).pen(0); square(2) }").slice(1).map((m) => m.alpha), [0, 1]);
});
test("dashes have flat ends unless they should be round, and those without a length are dots", () => {
  const dashed = (how) => red(`line((-5, 0), (5, 0)).pen(2).dashed(${how})`, [[-4, 0], [-2.5, 0], [-1, 0], [0.5, 0]]);
  assert.equal(dashed("2, 4"), "1000");
  assert.equal(dashed("2, 4, round: yes"), "1101");
  assert.equal(dashed("0, 4"), "0010");
});
test("comparisons in the function of a fill", () => {
  // The color in the middle of a square
  const color = (test) => {
    const { canvas } = picture(compile(`frame(10, 10)\nblack = #17140f\nxs = ["a", "b", "c"]\nrect(8, 8).fill(p => if ${test} then #ff0000 else #0000ff)`), { width: 40, height: 40 });
    const k = 3 * (20 * 40 + 20);
    return [canvas.px[k], canvas.px[k + 2]].map((v) => Math.round(v)).join();
  };
  const [yes, no] = ["1,0", "0,1"];
  assert.equal(color("black == #17140f"), yes);
  assert.equal(color("black == #17150f"), no);
  assert.equal(color("mix(black, black, |p|) != black"), no);
  assert.equal(color("(p.x > -9) == (p.y > -9)"), yes);
  assert.equal(color("(round(p.x), 1) == (0, 1)"), yes);
  assert.equal(color("(round(p.x), 1) != (0, 1)"), no);
  assert.equal(color("|xs| == 3"), yes, "the length of a list");
  // The picture has 4 pixels for each unit. That what has an if is computed with 2 x 2 points for each of them makes no
  // difference.
  assert.equal(color("|pixel - 1/4| < 0.001"), yes);
});
test("lists in the function of a fill", () => {
  const color = (test, defs = "") => {
    const { canvas } = picture(compile(`frame(10, 10)\nxs = [1, 2]\n${defs}\nrect(8, 8).fill(p => if ${test} then #ff0000 else #0000ff)`), { width: 40, height: 40 });
    return canvas.px[3 * (20 * 40 + 20)] === 1;
  };
  assert.ok(color("(xs ++ [7])[3] == 7"), "two lists that are joined");
  assert.ok(color("sort([3, 1, 2])[1] == 1"), "what the library makes from a list");
  assert.ok(color("xs.where(== round(k))[1] == 2", "k = 2"));
  // The sum of a list is computed once and not for each pixel.
  for (const test of ["sum(xs) == 3", "mean(xs) == 1.5", "max(xs) == 2", "min(xs) == 1", "sum(xs.where(> 1)) == 2", "sum(1..3) == 6", "any([no, yes])"]) assert.ok(color(test), test);
  assert.ok(!color("sum(xs) == 2") && !color("all([no, yes])"));
  assert.ok(color("both(xs, p) == 7", "total(all, p) = sum(all) + 0 * p.x\nboth(all, p) = total(all, p) + total([1, 3], p)"), "a list that is given to a function");
  assert.match(fault("rect(2, 2).fill(p => if max(p.x) > 0 then #coral else #navy)"), /max needs a list or a loop, but this is a plain number/);
  assert.match(fault("rect(2, 2).fill(p => if ([1] ++ [p.x])[1] > 0 then #coral else #navy)"), /can’t join lists/);
  assert.match(fault("rect(2, 2).fill(p => if sort([p.x, 1])[1] > 0 then #coral else #navy)"), /sort can’t be used here/);
});
test("a line with flat ends stays flat where it is bent", () => {
  // A curve is many short lines, and the joints between them don't reach over its end.
  const { canvas } = picture(compile("frame(100, 60)\ncurve(t => (60t - 30, 10 * (2t - 1)^2 - 5), 0..1).pen(20).dashed(999, 1)"), { width: 100, height: 60 });
  const ink = (x, y) => 1 - canvas.px[3 * ((30 - y) * 100 + 50 + x)];
  assert.ok(ink(0, -5) > 0.9);
  assert.ok(ink(-34, 9) < 0.1, "beyond the left end");
  assert.ok(ink(34, 9) < 0.1, "beyond the right end");
});
test("a weak blur in the terminal is weak", () => {
  const { canvas } = picture(compile("frame(40, 40)\npaper(#ffffff, #000000)\nrect(20, 20).blur(0.4)"), { width: 40, height: 40 });
  const ink = (x) => 1 - canvas.px[3 * (20 * 40 + x)];
  assert.ok(ink(8) < 0.01 && ink(9) > 0.02 && ink(9) < 0.2 && ink(10) > 0.8 && ink(11) > 0.99, [8, 9, 10, 11].map(ink).join());
});
test("light is added to what was drawn before it", () => {
  const order = (src) => layers(marks(src)).map(({ ink, light }) => (ink ? "ink " + ink.length : "light " + light.length)).join(", ");
  assert.equal(order("circle(1) #umber\nline((-1, 0), (1, 0)).glow #gold\ncircle(0.2) #sky"), "ink 1, light 1, ink 1");
  assert.equal(order("ring(1).glow\ncircle(1)\nline((-1, 0), (1, 0)).glow\ndot((0, 0))"), "light 1, ink 1, light 1, ink 1");
  assert.equal(order("circle(1)\nring(2)"), "ink 2");
  // In a loop, the first lines are drawn together, and then the second lines.
  assert.equal(order("for n in 1..5 {\n  dot((n, 0))\n  ring(n).glow\n}"), "ink 5, light 5");
  assert.equal(order("for n in 1..5 {\n  ring(n).glow\n  dot((n, 0))\n}\n\"five\""), "light 5, ink 6");
  assert.equal(order("for n in 1..3 for m in 1..2 {\n  dot((n, m))\n  ring(m).at(n, 0).glow\n}"), "ink 6, light 6");
  // The same picture shown twice is at two depths.
  assert.equal(order("c = circle(1)\nc #umber\nring(1).glow\nc.scale(0.2) #sky"), "ink 1, light 1, ink 1");
  // A recursive function can't produce a thousand layers.
  assert.ok(layers(marks("t(0) = dot((0, 0))\nt(n) = {\n  dot((n, 0))\n  ring(n).glow\n  t(n - 1)\n}\nt(40)")).length <= 9);
  // On the circle, on the line, and beside both.
  const { canvas } = picture(compile("circle(1) #umber\nline((-0.7, 0), (0.7, 0)).glow #gold"), { width: 200, height: 200 });
  const at = (x, y) => [...canvas.px.slice((y * 200 + x) * 3, (y * 200 + x) * 3 + 3)];
  assert.ok(at(100, 100)[0] > 0.5, "the line is lit");
  assert.ok(at(100, 60)[0] < 0.3, "the circle is still there");
});
// A canvas in a browser holds nothing brighter than white, so half of the black square over this one shows a gray of 0.5.
test("a fill isn't brighter than white, also where something lies over it", async () => {
  const { canvas } = await picture(compile("square(2).fill(p => rgb(3, 3, 3)); square(2).fade(0.5) #black"), { width: 40, height: 40 });
  assert.ok(Math.abs(canvas.px[3 * (20 * 40 + 20)] - 0.5) < 0.01, `it is ${canvas.px[3 * (20 * 40 + 20)]}`);
});
test("a glowing circle is filled with light, and a glowing ring isn't", () => {
  const lit = (src) => {
    const { canvas } = picture(compile(src), { width: 100, height: 100, paper: "#000000" });
    return canvas.px[(50 * 100 + 50) * 3];
  };
  assert.ok(lit("circle(1).glow #gold") > 0.9);
  assert.ok(lit("ring(1).glow #gold") < 0.5);
});
test("everything can be light, with its own width, color, gaps and holes", () => {
  // The red, green and blue light at points of a black frame of 200 by 200
  const light = (src) => {
    const { canvas } = picture(compile(`frame(200, 200)\npaper(#000000, #ffffff)\n${src}`), { width: 200, height: 200 });
    return (x, y) => [...canvas.px.slice(3 * ((99 - y) * 200 + x + 100), 3 * ((99 - y) * 200 + x + 100) + 3)];
  };
  const wide = light("line((-60, 0), (60, 0)).pen(40).glow #red");
  assert.ok(wide(0, 0)[0] > 0.8 && wide(0, 18)[0] > 0.8 && wide(0, 24)[0] < 0.2, "a line is as wide as its pen");
  const shape = light("polygon([(-50, -50), (50, -50), (50, 50), (-50, 50)]).glow #00ff00");
  assert.ok(shape(0, 0)[1] > 0.9 && shape(45, 45)[1] > 0.9 && shape(0, 0)[0] < 0.3, "a shape is filled");
  const painted = light("circle(60).fill(p => if p.x < 0 then #red else #0000ff).glow");
  assert.ok(painted(-30, 0)[0] > 0.8 && painted(-30, 0)[2] < 0.5 && painted(30, 0)[2] > 0.9 && painted(30, 0)[0] < 0.5, "a painting keeps its colors");
  const gaps = light("line((-80, 0), (80, 0)).dashed(40, 40).pen(20).glow #white");
  assert.ok(gaps(-60, 0)[0] > 0.9 && gaps(-20, 0)[0] < 0.2 && gaps(20, 0)[0] > 0.9, "a dashed line has gaps");
  const word = light('"I".font("Archivo Bold", 150).glow #white'),
    faint = light('"I".font("Archivo Bold", 150) #white');
  assert.ok(word(0, 0)[0] > 0.9 && faint(0, 0)[0] > 0.9 && word(30, 0)[0] > faint(30, 0)[0] + 0.02, "a letter lights what is around it");
});
// Points of a ring lie exactly on a row of pixels, where the light of two pieces could add up.
test("the pieces of a glowing line don't show", () => {
  const { canvas } = picture(compile("frame(200, 200)\npaper(#000000, #ffffff)\nring(60).pen(12).at(0.5, 0.5).glow.fade(0.4) #white"), { width: 200, height: 200 });
  const lights = [];
  for (let a = 0; a < 360; a += 0.25) {
    const [x, y] = [100.5 + 60 * Math.cos((a * Math.PI) / 180), 99.5 - 60 * Math.sin((a * Math.PI) / 180)];
    lights.push(canvas.px[3 * (Math.floor(y) * 200 + Math.floor(x))]);
  }
  assert.ok(Math.max(...lights) - Math.min(...lights) < 0.02, `from ${Math.min(...lights)} to ${Math.max(...lights)}`);
});
test("dots get smaller when there are more than 200", () => {
  const n = (k) => crowd(Array.from({ length: k }, () => ({ m: "dot" })));
  assert.equal(n(0), 1);
  assert.equal(n(200), 1);
  assert.ok(n(401) > 0.8 && n(401) / n(400) > 0.999);
  assert.ok(Math.abs(n(1200) - 0.62) < 0.01);
});
test("a question about a sum explains the sum", () => {
  const ask = (q) => {
    const p = compile(`seen(a) = (1 - cos(a)) / 2 * 100%\n(${q})?`);
    p.frame();
    return explainText(p.R.cache.get("why" + p.compiler.whys.at(-1)).told.trace, p);
  };
  assert.deepEqual(ask("100 * seen(65°)").slice(0, 4), ["100 * seen(65°)", "  = 100 * 28.87%", "  = 28.87", "seen(65°) = (1 - cos(a)) / 2 * 100%"]);
  assert.deepEqual(ask("seen(65°) + seen(245°)").slice(0, 3), ["seen(65°) + seen(245°)", "  = 28.87% + 71.13%", "  = 100%"]);
  assert.deepEqual(ask("20% < seen(65°) < 30%").slice(0, 3), ["20% < seen(65°) < 30%", "  = 20% < 28.87% < 30%", "  = yes"]);
  // The agent asked how many of these are true, and the answer was "yes".
  assert.match(ask("count([r for r in 0..9 if seen(r * 40°) > 60%])").slice(0, 3).join(), /^count\(.*,  = count\(\[3, 4, 5, 6\]\),  = 4$/);
  assert.match(ask("sum(seen(k * 90°) for k in 1..3)").slice(0, 3).join(), /50% \+ 100% \+ 50%,  = 200%$/);
  // A question about a single call explains that call.
  assert.equal(ask("seen(65°)")[0], "seen(65°) = (1 - cos(a)) / 2 * 100%");
});
test("“?” explains the whole expression that it ends, as text in a picture", () => {
  const seen = "seen(a) = (1 - cos(a)) / 2 * 100%\n";
  const steps = (src) => {
    const p = compile(seen + src);
    p.frame();
    return explainText(p.R.cache.get("why" + p.compiler.whys.at(-1)).told.trace, p);
  };
  assert.deepEqual(steps("100 * seen(65°)?").slice(0, 3), ["100 * seen(65°)", "  = 100 * 28.87%", "  = 28.87"]);
  assert.deepEqual(steps("seen(65°) + seen(245°)? #coral").slice(0, 3), ["seen(65°) + seen(245°)", "  = 28.87% + 71.13%", "  = 100%"]);
  assert.deepEqual(steps("2seen(65°)?").slice(0, 3), ["2seen(65°)", "  = 2 * 28.87%", "  = 0.577"]);
  // After a call, it explains that call, also as a part of something else.
  assert.equal(steps("seen(65°)?.at(0, 1)")[0], "seen(65°) = (1 - cos(a)) / 2 * 100%");
});
test("the agent's faulty drafts work now", () => {
  const draft = (name) => readFileSync(new URL(`../src/site/drafts/${name}.exhibit`, import.meta.url), "utf8").trimEnd();
  assert.match(fault(draft("moon1")), /counts up by 5°, so there’s nothing in it/);
  assert.equal(claims(draft("coffee4"))[0].status, "proved");
  for (const name of ["moon6", "birthday5", "coffee1", "coffee5"]) assert.equal(fault(draft(name)), null, name);
  const [a, b] = words(draft("moon6"));
  assert.deepEqual([a.p, a.oy - b.oy], [b.p, 1.6], "two lines, one under the other");
});
test("16cm² is one number in the steps", () => {
  const p = compile("w = 2cm\nf(k) = k * 16cm² / w\nf(3)?");
  p.frame();
  const text = explainText(p.R.cache.get("why" + p.compiler.whys.at(-1)).told.trace, p);
  assert.deepEqual(text, ["f(3) = k * 16cm² / w", "     = 3 * 16 cm² / 2 cm", "     = 48 cm² / 2 cm", "     = 24 cm"]);
});
test("the pixels of an image can hold numbers", () => {
  // 16 by 16 pixels that are black and white by turns
  const folder = mkdtempSync(join(tmpdir(), "exhibit-"));
  writeFileSync(join(folder, "turns.png"), png(16, 16, Uint8Array.from({ length: 768 }, (_, i) => 255 * ((Math.floor(i / 3) + Math.floor(i / 48)) % 2))));
  const colors = (src, size) => {
    const p = compile(`frame(1000, 1000)\nturns = image("turns.png", 16)${src}`);
    p.R.photos = new Files(folder);
    const { canvas } = picture(p, { width: size, height: size });
    // In the middle of each square, and close to its edge
    return new Set([0.5, 0.12].flatMap((d) => Array.from({ length: 256 }, (_, i) => Math.abs(canvas.px[3 * (Math.floor((((i >> 4) + d) * size) / 16) * size + Math.floor((((i & 15) + d) * size) / 16))] - (((i & 15) + (i >> 4)) % 2)).toFixed(2))));
  };
  // At 160 pixels an image that is 16 units wide would be read at a quarter of its size.
  for (const size of [800, 320, 160]) {
    assert.deepEqual([...colors(".pixelated\nrect(1000, 1000).fill(p => sample(turns, p * 0.016))", size)], ["0.00"], `read at ${size}`);
    assert.deepEqual([...colors(".pixelated\nturns.scale(62.5)", size)], ["0.00"], `drawn at ${size}`);
  }
  assert.ok(colors("\nturns.scale(62.5)", 800).size > 1, "otherwise it is smooth");
});
test("shaders that do the same have the same text", () => {
  // The fields of the two records are in a different order, and what is read from a list and not used is left out.
  const p = compile(`frame(100, 100)
near(p, all) = sum(if |p - x.at| < x.r then x.k else 0 for x in all)
a = [(at: (i, 0), r: 5i, k: 0.1, name: i) for i in 1..3]
b = [(k: 0.2, r: 4i, name: i, at: (0, i)) for i in 1..5]
rect(100, 50).at(0, 25).fill(p => near(p, a) * rgb(1, 0, 0))
rect(100, 50).at(0, -25).fill(p => near(p, b) * rgb(1, 0, 0))`),
    [a, b] = p.shaders.map(paintSource);
  assert.equal(p.shaders.length, 2);
  assert.equal(a, b);
  const { canvas } = picture(p, { width: 100, height: 100 }),
    red = ([x, y]) => +canvas.px[3 * (y * 100 + x)].toFixed(2);
  assert.deepEqual([[51, 48], [57, 48], [50, 20]].map(red), [0.3, 0.2, 0], "the upper half shows the first list");
  assert.deepEqual([[50, 51], [50, 60], [50, 80]].map(red), [1, 0.4, 0], "and the lower half the second one");
});
test("a fill that takes long has fewer points while it changes", () => {
  // A painter that says that each point takes some time, and doesn't draw
  let waits = 0;
  const all = [],
    painter = (ms) => Object.assign(new Soft(), { rate: 1e-6, draw() {}, clock(work) { return waits++, work(), ms * this.now.to.w * this.now.to.h; }, timed: assert.fail }),
    size = (ms, t, m = new Materials(compile(`frame(100, 100)\nt = 0s..\nrect(100, 100).fill(p => sum(if |p| < i * t / 1s then #blue.r else 0 for i in 1..3) * #red)`), painter(ms), (_, w, h) => ({ w, h }), () => {})) => {
      const { program: p } = m;
      p.R.clock = t;
      m.next();
      const [mark] = flatten(p.frame()).filter((x) => x.paint),
        { found } = m.get(mark.paint, { cam: { s: 1, x: 0, y: 0 }, see: [-50, -50, 50, 50], k: 1, theme: { ink: [1, 1, 1], paper: [0, 0, 0] } }).use;
      return [m, Math.round(Math.sqrt(found.points))];
    };
  for (const [ms, times, widths] of [
    [1e-6, [0, 1, 2, 3, 3], [200, 200, 200, 200, 200]], // all is quick
    [1e-3, [0, 1, 2, 3, 3, 3], [200, 200, 78, 78, 200, 200]], // 40 ms in full: it can be drawn once, but not in each frame
    [1e-1, [0, 1, 2, 3, 3, 3, 3, 3], [19, 19, 19, 18, 18, 18, 18, 51]], // 4 s in full
  ]) {
    let m, first;
    all.push(times.map((t) => ((([m, t] = size(ms, t, m)), (first ??= waits), t))));
    assert.deepEqual(all.at(-1), widths, `${ms} ms for a point`);
    assert.equal(waits, first, "It is only tried out before the first picture, because the page has to wait for that.");
  }
});
// The pictures for the colors of a program at a time, without drawing them
function colored(src) {
  const p = compile(`frame(100, 100)\nt = 0s..\n${src}`),
    m = new Materials(p, Object.assign(new Soft(), { rate: 1e-6, draw() {}, clear() {}, clock: () => 0 }), (_, w, h) => ({ w, h }), () => {}),
    how = { cam: { s: 1, x: 0, y: 0 }, see: [-50, -50, 50, 50], k: 1, theme: { ink: [1, 1, 1], paper: [0, 0, 0] } },
    at = (t) => {
      p.R.clock = t;
      m.next(0);
      const all = flatten(p.frame()).filter((x) => x.paint);
      m.gather(all.map((of) => [of.paint, { ...how, of }]));
      return all.map((of) => m.get(of.paint, { ...how, of }).use);
    };
  return { m, at };
}
test("while its colors change, only the part of a shape that can be seen is computed", () => {
  // The page shows a quarter of the width of this square. Its colors change for 3 seconds, and after 9 it begins to move. The
  // clock starts at 0 with the first picture.
  const { at } = colored("r = 10 * min(t, 3s) / 1s\nrect(400, 400).fill(p => if |p| < r then #red else #blue).at(100 + max(t - 9s, 0s) / 1s, 0)"),
    size = ({ found: { w, h, points } }) => [w, h, points];
  const [first, ...more] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => at(t)[0]);
  // Nobody knows yet that it will change. It has hard edges, so it needs four points for each pixel.
  assert.deepEqual(size(first), [800, 800, 800 * 800]);
  for (const x of more) assert.deepEqual([size(x), x.map], [[100, 100, 200 * 200], [1, 0, 0, 1, -50, -50]]);
  // What moves without changing has one picture for all places.
  const all = [11, 12, 13, 14].map((t) => at(t)[0]);
  assert.deepEqual(size(all[0]), [800, 800, 800 * 800]);
  assert.equal(new Set(all.map((x) => x.found)).size, 1);
});
test("equal shapes that come to rest in the same frame share a picture", () => {
  const { m, at } = colored("rect(20, 20).fill(p => if |p| < 10t / 1s then #red else #blue).at(30k, 0) for k in -1..1");
  for (const t of [1, 2, 3, 3, 3, 3, 3, 3, 3, 3]) {
    const all = at(t);
    assert.equal(all.length, 3);
    assert.equal(new Set(all.map((x) => x.found)).size, 1, `${t} s`);
  }
  assert.deepEqual([...m.sheets].map((x) => x.moves), [false]);
});
test("a picture that came to rest on a sheet of its own can go before the sheet that it was on", () => {
  const { m, at } = colored("rect(100, 100).fill(p => if |p| < 10t / 1s then #red else #blue)"),
    [moving] = [1, 2, 3].map(at).at(-1),
    // An image of something that stands still goes on showing the sheet of what moved.
    [still] = [3, 3, 3, 3, 3].map((t) => (m.stay([moving]), at(t))).at(-1);
  assert.deepEqual([moving.found.key, moving.found.sheet.moves, still.found.sheet.moves], [still.found.key, true, false]);
  for (let i = 0; i < 4; i++) m.next(0), m.stay([moving]);
  assert.deepEqual([...m.sheets], [moving.found.sheet]);
  for (let i = 0; i < 4; i++) m.next(0);
  assert.equal(m.sheets.size, 0);
});
test("a picture that grows from frame to frame uses the same memory again", () => {
  const soft = new Soft();
  for (let w = 100; w <= 900; w++) soft.free(soft.texture(w, 100));
  // The largest one needs 1.4 MB, and all of them together 640.
  assert.ok(soft.memory.buffer.byteLength < 6e6, `${soft.memory.buffer.byteLength} bytes`);
});
test("a wide line covers exactly what is close to it", () => {
  const pts = [[-70, -40], [-20, 60], [-10, 20], [60, 20], [60, 20.4], [75, -50]],
    far = (x, y) =>
      Math.min(
        ...pts.slice(1).map(([bx, by], i) => {
          const [ax, ay] = pts[i],
            [u, v] = [bx - ax, by - ay],
            k = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v)));
          return Math.hypot(x - ax - k * u, y - ay - k * v);
        }),
      );
  for (const w of [3, 14, 60, 260]) {
    const { canvas } = picture(compile(`frame(200, 200)\npaper(#000000, #ffffff)\npath([${pts.map((p) => `(${p})`).join(", ")}]).pen(${w})`), { width: 200, height: 200 });
    let most = 0;
    for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) most = Math.max(most, Math.abs(canvas.px[3 * (y * 200 + x)] - Math.max(0, Math.min(1, w / 2 + 0.5 - far(x - 99.5, 99.5 - y)))));
    assert.ok(most < 1e-6, `${w} wide: ${most}`);
  }
});
test("pictures that are made from each other all have the same resolution", () => {
  // Each of them has an edge, and is computed at twice the resolution.
  const p = compile(`frame(100, 100)
soft(q) = rect(100, 100).fill(p => if p.y > 40 then #white else sample(q, p))
a = rect(100, 100).fill(p => if p.x > 0 then #red else #blue)
b = soft(a); c = soft(b); d = soft(c); e = soft(d)
soft(e)`),
    { image } = Soft.prototype,
    sizes = [];
  Soft.prototype.image = function (x, old) {
    sizes.push(x.w);
    return image.call(this, x, old);
  };
  try {
    picture(p, { width: 50, height: 50 });
  } finally {
    Soft.prototype.image = image;
  }
  assert.deepEqual(sizes, [100, 100, 100, 100, 100]);
});
test("an image is equally sharp at all sizes", () => {
  const folder = mkdtempSync(join(tmpdir(), "exhibit-")),
    n = 200;
  for (const many of [1.4, 1.95, 2.05, 2.8, 4.1, 5.9]) {
    // Stripes that are three pixels apart on the screen
    const w = Math.round(n * many);
    writeFileSync(join(folder, `${w}.png`), png(w, w, Uint8Array.from({ length: 3 * w * w }, (_, i) => Math.round(127.5 + 127.5 * Math.sin((2 * Math.PI * (Math.floor(i / 3) % w)) / (3 * many))))));
    for (const src of [`image("${w}.png", 10)`, `rect(10, 10).fill(p => sample(image("${w}.png", 10), p))`]) {
      const p = compile("frame(10, 10)\n" + src);
      p.R.photos = new Files(folder);
      const { canvas } = picture(p, { width: n, height: n }),
        row = Array.from({ length: n - 20 }, (_, x) => canvas.px[3 * (100 * n + x + 10)]),
        mean = row.reduce((s, v) => s + v, 0) / row.length,
        left = Math.sqrt((2 * row.reduce((s, v) => s + (v - mean) ** 2, 0)) / row.length) / 0.5;
      assert.ok(left > 0.72 && left < 1, `${left.toFixed(2)} of the contrast is left with ${many} pixels of the image for each pixel`);
    }
  }
});
