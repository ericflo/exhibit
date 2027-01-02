// Blocks whose lines are indented instead of being in braces
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { ask } from "../src/lang/ask.js";
import { parse } from "../src/lang/parse.js";
import { flatten } from "../src/lang/run.js";
import { compile, film, marks, says, seen, texts, wrong } from "./help.mjs";

// What a program means, without the places where it is written
const tree = (x) =>
  Array.isArray(x) ? x.map(tree)
  : !x || typeof x !== "object" ? x
  : Object.fromEntries(Object.entries(x).filter(([k]) => !["id", "s", "e", "at", "below", "of", "lit", "nameSpan", "colorSpan", "span", "open"].includes(k) && !(k === "op" && typeof x.op !== "string")).map(([k, v]) => [k, tree(v)]));
const same = (lines, braces) => assert.deepEqual(tree(parse(lines)), tree(parse(braces)), lines);

test("lines that are indented more belong to the line above them, like a block in braces", () => {
  same("f(x) =\n  y = x + 1\n  2y\nf(3)", "f(x) = { y = x + 1; 2y }\nf(3)");
  same("row\n  square(1)\n  circle(1)\nsquare(3)", "row { square(1); circle(1) }\nsquare(3)");
  same("row(0.2, top)\n  column(0.1)\n    square(1)\n    square(2)\n  circle(1)", "row(0.2, top) { column(0.1) { square(1); square(2) }; circle(1) }");
  same("card(p, w) = p\ncard(3)\n  square(1)\n  circle(1)", "card(p, w) = p\ncard(3) { square(1); circle(1) }");
  same("x = square(3).clip\n  circle(1)\n  square(1)", "x = square(3).clip { circle(1); square(1) }");
  same("for k in 1..3\n  square(k)\n  circle(k)", "for k in 1..3 { square(k); circle(k) }");
  same("for k in 1..3\n  for n in 1..2\n    circle(k).at(n, 0)", "for k in 1..3 { for n in 1..2 { circle(k).at(n, 0) } }");
  same("row\n  square(1)\n  for k in 1..3\n    circle(k)", "row { square(1); for k in 1..3 { circle(k) } }");
  same("a = 3\nif a > 2\n  circle(1)\nelse\n  square(1)\n  square(2)", "a = 3\nif a > 2 { circle(1) } else { square(1); square(2) }");
  same("f(a) = if a > 2 then\n    b = 2a\n    b + 1\n  else if a > 1 then 3\n  else\n    c = 5\n    c * a", "f(a) = if a > 2 then { b = 2a; b + 1 } else if a > 1 then 3 else { c = 5; c * a }");
  same("f = (x, y) =>\n  z = x + y\n  z²", "f = (x, y) => { z = x + y; z² }");
  same("fall = flow (y: 9, v: 0)\n  y' = v\n  v' = -9\n  when y < 0 =>\n    y = 0\n    v = -v\ndot((0, 1))", "fall = flow (y: 9, v: 0) { y' = v; v' = -9; when y < 0 => { y = 0; v = -v } }\ndot((0, 1))");
});

test("a film without braces", () => {
  same(
    `film by push in 1s
  scene "One" by mix
    x = 1
    circle(x)

    "One two."
      x = 3 on "two"
      + row(2)
        square(1)
        square(2)
    pause 1s
    "Three."
  scene "Two"
    "Four."
      circle(4) by pop on "Four"
        until end`,
    `film by push in 1s {
  scene "One" by mix {
    x = 1
    circle(x)

    "One two."
      x = 3 on "two"
      + row(2) { square(1); square(2) }
    pause 1s
    "Three."
  }
  scene "Two" {
    "Four."
      circle(4) by pop on "Four"
        until end
  }
}`,
  );
  same('film\n  "One."\n    circle(1)\n  "Two."\ncircle(1)', 'film {\n  "One."\n    circle(1)\n  "Two."\n}\ncircle(1)');
});

test("what stands behind the first function of a line is for all of its lines", () => {
  const two = "square(1)\n  circle(1)",
    block = "{ square(1); circle(1) }";
  same(`row(2).at(0, 3) #red\n  ${two}`, `row(2) ${block}.at(0, 3) #red`);
  same(`group.spin(3°)\n    .at(0, 3)\n  ${two}`, `${block}.spin(3°).at(0, 3)`);
  same(`x = column.boxed(1) #sky\n  ${two}\nx`, `x = column ${block}.boxed(1) #sky\nx`);
  same(`row(k).at(0, 3k) for k in 1..3 if k != 2\n  ${two}`, `row(k) ${block}.at(0, 3k) for k in 1..3 if k != 2`);
  same(`card(p, w = 3) = p\ncard.at(0, 3)\n  ${two}`, `card(p, w = 3) = p\ncard ${block}.at(0, 3)`);
  same(`square(3).clip.at(0, 3) #red\n  ${two}`, `square(3).clip ${block}.at(0, 3) #red`);
  same(`f(x) =\n  row(k) = 3k\n  circle(row(x))\nrow(2).at(0, 3)\n  ${two}`, `f(x) = { row(k) = 3k; circle(row(x)) }\nrow(2) ${block}.at(0, 3)`);
  // A function that has all of its inputs leaves them to the last one of the line.
  same(`card(p) = p\ncard(square(3)).clip\n  ${two}`, `card(p) = p\ncard(square(3)).clip ${block}`);
  same("x = flow 0.speed(2)\n  x' = 1\n  when x > 3 => again\ncircle(x)", "x = flow 0 { x' = 1; when x > 3 => again }.speed(2)\ncircle(x)");
  same(
    `film\n  "One two."\n    row(2).at(0, 3) by pop on "two" until end\n      square(1)\n      circle(1)\n    for k in 1..3 by pop every 0.1s\n      circle(k)`,
    `film {\n  "One two."\n    row(2) { square(1); circle(1) }.at(0, 3) by pop on "two" until end\n    for k in 1..3 { circle(k) } by pop every 0.1s\n}`,
  );
  // A value of the program comes before a library function of the same name: it has no use for lines, and clip does.
  same(`label = circle(3)\nlabel.clip #red\n  ${two}`, `label = circle(3)\nlabel.clip ${block} #red`);
  same(`f(text) =\n  text.at(0, 1).clip\n    square(1)\n    circle(1)\nf(circle(3))`, `f(text) = text.at(0, 1).clip ${block}\nf(circle(3))`);
  same(`for row in [circle(1), circle(2)]\n  row.clip\n    square(1)\n    circle(1)`, `for row in [circle(1), circle(2)] { row.clip ${block} }`);
  assert.equal(marks("group.at(1, 2) #red\n  circle(1)\n  circle(2)").filter((m) => m.m === "circle").map((m) => m.p.slice(0, 2).join()).join(" "), "1,2 1,2");
});

test("a function at the end of a line needs no parentheses", () => {
  same("square(3).fill p =>\n  k = |p|\n  mix(#red, #blue, k)", "square(3).fill(p => { k = |p|; mix(#red, #blue, k) })");
  same("f = square(3).fill p => mix(#red, #blue, p.x)\nf", "f = square(3).fill(p => mix(#red, #blue, p.x))\nf");
  same("view (at, look) =>\n  rgb(look)", "view((at, look) => rgb(look))");
  same("xs = [1, 2].map x => x²\nsum(xs)", "xs = [1, 2].map(x => x²)\nsum(xs)");
  same("f(a, g) = g(a)\nf(3) x =>\n  y = 2x\n  y + 1", "f(a, g) = g(a)\nf(3, x => { y = 2x; y + 1 })");
  // With something behind it, the function is in parentheses, and its lines stand below.
  same("f(r) = square(r).fill(p =>).at(0, r) #red if r > 2\n  k = |p|\n  mix(#red, #blue, k)\nf(3)", "f(r) = square(r).fill(p => { k = |p|; mix(#red, #blue, k) }).at(0, r) #red if r > 2\nf(3)");
  same("f(n, g, r = 2) = g(n)\nf(3, x =>)\n  y = 2x\n  y + 1", "f(n, g, r = 2) = g(n)\nf(3, x => { y = 2x; y + 1 })");
  same("f(g, n) = g(n)\nsquare(f(x =>, 3))\n  y = 2x\n  y + 1", "f(g, n) = g(n)\nsquare(f(x => { y = 2x; y + 1 }, 3))");
  same("x = flow 3\n  x' = -1\n  when x < 0 => again\ncircle(x)", "x = flow 3 { x' = -1; when x < 0 => again }\ncircle(x)");
});

test("one picture or one value below an equals sign is only that, and what follows is for all of the lines", () => {
  same("x =\n  3\nx", "x = 3\nx");
  same("xs =\n  circle(k) for k in 1..3\nrow(xs)", "xs = circle(k) for k in 1..3\nrow(xs)");
  same("x =\n    3 +\n      4\n    * 2\nx", "x = 3 + 4 * 2\nx");
  same("x =\n  circle(1)\n  square(1)\n.at(3, 0)\nx", "x = { circle(1); square(1) }.at(3, 0)\nx");
  assert.equal(says("x =\n  a = 3\n  a + 1\nx"), "4");
});

test("a line that goes on with the one above it isn't a block", () => {
  same("circle(1)\n  .at(3, 0)\n  #red\n  for k in 1..3", "circle(1).at(3, 0) #red for k in 1..3");
  same("n = 3\nrow(2)\n  if n > 2 and\n    n < 9", "n = 3\nrow(2) if n > 2 and n < 9");
  same("f(a,\n  b) = a\n    + b\nf(1,\n  2)", "f(a, b) = a + b\nf(1, 2)");
  // Lines after one that can't have any of its own are read as before.
  same("frame(4, 3)\n    circle(1)\n    square(1) #red", "frame(4, 3)\ncircle(1)\nsquare(1) #red");
  same("x = [\n  circle(1),\n  circle(2)]\nrow(x)", "x = [circle(1), circle(2)]\nrow(x)");
});

test("the heading of a loop can go on in the next line", () => {
  const film = (lines) => `film {\n  "One two."\n    circle(1)\n${lines}\n}`;
  same(film('    for k in 1..3 by pop\n        on "two" every 0.1s\n      r = 2k\n      circle(r)'), film('    for k in 1..3 { r = 2k; circle(r) } by pop on "two" every 0.1s'));
  same(film('    for k in 1..3\n      by pop on "two"'), film('    for k in 1..3 by pop on "two"'));
  same("n = 3\ncircle(1)\nif n > 2 and\n  n < 9\n  square(2)", "n = 3\ncircle(1)\nif n > 2 and n < 9 { square(2) }");
});

test("below a sentence, a text is a picture, and next to it the next sentence", () => {
  const f = film('film\n  scene "One"\n    "One."\n      "Two"\n    "Three."\n      circle(1)');
  assert.deepEqual(f.plan.shots.map((s) => s.words.join(" ")), ["One.", "Three."]);
  assert.deepEqual(texts(f.look(0.9)), ["Two"]);
  assert.equal(seen(f.look(f.start(1) + 1)).filter((m) => m.s === "Two").length, 0);
});

test("questions about what is in indented lines", () => {
  // A pixel
  const at = (src) => {
    const p = compile(src);
    p.frame();
    const a = ask(p, flatten(p.frame()).find((m) => m.m === "gpu").i, [[0.3, 0.4]]);
    return [a.result.map((x) => +x.toFixed(6)), a.rows];
  };
  const want = at("paint(p => { h = |p| / 2; mix(#red, #blue, h) })");
  assert.equal(want[1][0].name, "h");
  assert.deepEqual(at("paint p =>\n  h = |p| / 2\n  mix(#red, #blue, h)"), want);
  assert.deepEqual(at("paint(p =>).at(0, 0)\n  h = |p| / 2\n  mix(#red, #blue, h)"), want);
  assert.deepEqual(at("group\n  paint (p) =>\n    mix(#red, #blue, |p| / 2)")[0], want[0]);
  // A name
  const named = (src) => execFileSync(process.execPath, ["src/node/exhibit.js", "ask", "-", "x"], { input: src, encoding: "utf8" });
  const steps = named("half(w) = w / 2\nx = { a = 3m; half(a) }");
  assert.match(steps, /= half\(3 m\)\n {2}= 1\.5 m/);
  assert.equal(named("half(w) = w / 2\nx =\n  a = 3m\n  half(a)"), steps);
});

test("errors in lines that are indented", () => {
  const scene = (lines) => `film\n  scene "A"\n    "One."\n${lines}`;
  for (const [src, message, at] of [
    ["for k in 1..3\ncircle(1)", "This loop is empty.", "for k in 1..3"],
    ["if 1 < 2\ncircle(1)", "This “if” is empty.", "if 1 < 2"],
    ["if 1 < 2\n  circle(1)\nelse\nsquare(2)", "This “else” is empty.", "else"],
    ["flow (y: 3)\ncircle(1)", "This flow is empty.", "flow (y: 3)"],
    ["film\ncircle(1)", "This film is empty.", "film"],
    ['film\n  scene "A"\n  scene "B"\n    "One."', "This scene is empty.", 'scene "A"'],
    ["x =\n    a = 1\n    a + 2\n  y = 2\nx", "No line above this one that it could go with begins in the same column.", "y"],
    ["x =\n  circle(1) #red\n    square(2)\nx", "This line is indented more than the one above it, and that one can’t have lines of its own.", "square"],
    ["x =\n  3 +\nx", "The line ends in the middle of a thought.", "+"],
    ["f(x) =\n  y = (x + 1\n  2y\nf(3)", "This “(” is never closed.", "("],
    ["square(3).fill(p =>).at(3, 0)\ncircle(1)", "This function is empty.", "p =>"],
    [scene("    circle(1)"), "This belongs to the sentence above it, so it has to be indented more.", "circle"],
    [scene("      circle(1)\n      pause 2s"), "A pause stands between the sentences.", "pause"],
    [scene('      circle(1)\n      scene "B"\n        "Two."'), "A scene can’t be inside another scene.", "scene"],
    [scene("      circle(1) by pop\n        square(2)"), "This line is indented more than the one above it, and that one can’t have lines of its own.", "square"],
  ]) {
    const e = wrong(src);
    assert.deepEqual([e?.message, e?.at], [message, at], src);
  }
});
