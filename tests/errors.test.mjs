// Error messages: each wrong program gives a sentence, a position, and a hint if there is one.
import test from "node:test";
import assert from "node:assert/strict";
import { tooDeep } from "../src/lang/lex.js";
import { Fault, compile, wrong } from "./help.mjs";
import { WRONGS } from "../src/site/wrongs.js";

// [program, the position, what the message contains, what the hint contains]
const TABLE = [
  ["w = 4cm\nw + 3s", "w + 3s", /add a length to a time/],
  ["x = 7 % 3\nx", "%", /doesn’t mean anything/, /7 mod 2.*7%/],
  ["mod(7, 3)", "mod", /Unexpected “mod”/, /7 mod 2/],
  ['frame(9, 9)\nfilm { "One two"\ncircle(1) by push }', "push", /one scene into the next/, /by slide\(left\)/],
  ['word = "two"\nfilm { "One two"\ncircle(1) on word }', "on", /Unexpected “on”/, /words in quotes/],
  ["5% + 3s", "5% + 3s", /add a percentage to a time/],
  ["for k in 1..3:\n  circle(k)", ":", /no colon at the end of a line/, /indented more/],
  ['film\n  "One.":\n    circle(1)', ":", /no colon at the end of a line/],
  ["cup(x):\n  circle(x)\ncup(2)", ":", /written with “=”/, /cup\(x\) = x²/],
  ["f = lambda x: x²\nf(2)", "lambda", /written with “=>”/, /x => x²/],
  ["f = (x) -> x²\nf(2)", "->", /written with “=>”/],
  ["x = 3\nif x > 2\n  circle(1)\nelif x > 1\n  square(1)", "elif", /no “elif”/, /else if/],
  ["a = 100°\n\"{ceil(a)}\"", "ceil(a)", /What should ceil go by\? This is an angle/, /ceil\(a, 1°\)/],
  ["circle(sprite)", "sprite", /sprite/],
  ["x = 1\nx = 2", null, /x/],
  ["wait = 3\nwiat + 1", "wiat", /wiat/, /wait/],
  ["spin(circle(1), 45)", "45", /45 radians/, /45°/],
  ["b = flow (y: 2m, y': 0m/s) { y'' = -9.8m/s }\ndot((0m, b.y))", null, /an acceleration \(m\/s²\), but this is a speed \(m\/s\)/, /how fast the speed of y changes/],
  ["f(x) = f(x)\nf(1)", null, /never stops/],
  ["circle()", "circle()", /still needs/, /circle\(r\)/],
  ["(1, 2) * (3, 4)", null, /multiply/, /dot product/],
  ["[1, 2, 3][5]\n", null, /3 items/],
  ["if 3 then 1 else 2", "3", /A condition is needed/],
  ["(circle(1), 2)", "circle(1)", /point/],
  ["|(3m, 2s)|", null, /length/],
  ["((1, 2), (3, 4))", null, /two or three/, /\[p, q\]/],
  ["f(n) = if n == 0 then 0 else 1 + f(n - 1)\npaint(p => rgb(f(round(p.x)), 0, 0))", "f(n - 1)", /has to be the last thing it does/, /one more input/],
  ["by = 2\n\"{by}\"", "by", /one of Exhibit’s own words/],
  ['"{√2√3}"', "√2√3", /This could mean √2 · √3 or √\(2√3\)/, /Write the one that you mean/],
  ["f(x) = 1\nf(2) = 3\nf(2)", "f(2) = 3", /never used, because f\(x\) = … above it is for all inputs/, /special ones come first/],
  ["f(1) = 1\nf(1) = 3\nf(n) = 4\nf(1)", "f(1) = 3", /There are two cases for f\(1\)/],
  ["dot((k, 0m)) for k in 1m..3m", "1m..3m", /What should this range count by\? It goes from a length \(m\) to another one/, /1m\.\.3m by 1m/],
  ["x = 0..1 by 0\ncircle(x)", "0", /A dial can’t move in steps of 0/],
  ["x = 0..1 by -1\ncircle(x)", "-1", /This dial goes up, so its steps can’t be negative/],
  ["x = 0..1 in -5s\ncircle(x)", "-5s", /A dial can’t move in -5s/, /longer time/],
  ["c = #red..#blue by 1\ncircle(1).ink(c)", "1", /Only a range of numbers can have steps/],
  ["dot((k, 0)) for k in 0..3 by spring", "spring", /counts in steps, and “spring” is a function/, /takes two inputs/],
  ["x = 0.. by spring\ndot((x, 0))", "spring", /A range without an end goes on evenly/, /0\.\.1 by spring/],
  ["f(k) = (k, 1)\ndot((0..3 by f in 1s, 0))", "f", /or a function that gives a number for each number from 0 to 1. This one gives a point/, /0\.\.3 by spring in 0\.5s/],
  ["dot((k, 0)) for k in 90°..-90° by 30°", "90°..-90° by 30°", /90°\.\.-90° counts up by 30°, so there’s nothing in it/, /by -30°/],
  ["p = (1, 2)\ndot((p.z, 0))", "z", /a point in the plane, \(x, y\), so it has no z/],
  ["film { }", null, /This film has no sentences/, /For example/],
  // What a flow starts with, and what its events do
  ["p = flow (at: (0, 1), at': 1) { at'' = (0, -1) }\ndot(p.at)", "1", /at is a point, so at' has to be a point too, and this is a plain number/],
  ["p = flow (y: 2m, y': 3m) { y'' = -9.8m/s² }\ndot((0m, p.y))", "3m", /y' should start as a speed \(m\/s\), but this is a length \(m\)/],
  ["p = flow (y: 2m, y': 0m/s) {\n  y'' = -9.8m/s²\n  when y == 0m => y' += 3kg\n}\ndot((0m, p.y))", "3kg", /y' is a speed \(m\/s\), and this adds a mass \(kg\)/],
  ["p = flow (n: 0, x: 1) {\n  x' = -1\n  when x == 0 => n = yes\n}\n\"{p.n}\"", "yes", /n is a plain number, and this sets it to true or false/],
  ["y = flow 2 {\n  y' = -1\n  when y == 0 => y' = 1\n}\ndot((0, y))", "y' = 1", /y' is given by an equation, so an event can’t set it/, /a value of its own/],
  ["film = 3", "film", /one of Exhibit’s own words/],
  ["x = flow 1 {\n  x' = -x\n  when x < 0.1 => restart\n}\n\"{x}\"", null, /restart/, /again/],
  ["b = flow (y: 2) {\n  y' = -1\n  when y == 0 => stop\n  when y > 9 => stop 3\n}\n\"{b.y}\"", null, /stop/],
  ["a(n) = if n == 0 then 0 else b(n - 1)\nb(n) = if n == 0 then 1 else a(n - 1)\npaint(p => rgb(a(round(p.x)), 0, 0))", null, /call each other/],
];
test("error messages", () => {
  for (const [src, at, says, hint] of TABLE) {
    const e = wrong(src);
    assert.ok(e, `${src} should be an error`);
    assert.match(e.message, says, src);
    if (at) assert.equal(e.at, at, src);
    if (hint) assert.match(e.hint, hint, `${src}: ${e.hint}`);
  }
});
test("syntax from other languages", () => {
  const TRY = ["let x = 3\nx", "x = 3\nreturn x", "function f(x) = x\nf(3)", "import math\nsqrt(3)", "circle(1).rotate(3)", "a = 1 && 2", "x = 'hi'", "print(3)", "x = 3 // hello\nx", "var a = 2", "while x < 3 { x }", "x := 3", "[1..5].map(x -> x)", "x = [1..3]\nx[0]", "x = if 3 > 2 then 1\nx", "circle(1) #redd"];
  for (const src of TRY) {
    const e = wrong(src);
    assert.ok(e, `${src} should be an error`);
    assert.ok(e.hint, `${src} says “${e.message}” and suggests nothing`);
  }
});
test("functions for pictures and functions for points are easy to mix up", () => {
  for (const [src, part, fix] of [
    ["square(2).turn(45°)", "square(2).turn(45°)", "square(2).spin(45°)"],
    ["p = (1, 0)\ndot(p.spin(45°))", "p.spin(45°)", "p.turn(45°)"],
    ["p = (1, 0)\nline((0, 0), p.scale(2))", "p.scale(2)", "2 * p"],
    ["dot((1, 0).at(2, 0))", "(1, 0).at(2, 0)", "(1, 0) + (2, 0)"],
  ]) {
    assert.ok(wrong(src).hint.endsWith(": " + fix), `${src}: ${wrong(src).hint}`);
    compile(src.replace(part, fix)).frame();
  }
  // The suggestions are only for points.
  assert.ok(!wrong("dot(circle(1).at(2, 0))").hint);
  assert.match(wrong("polar(1, 20°).turn(square(1))").hint, /turn\(p, angle\)$/);
});
test("random text doesn't crash the compiler", () => {
  const bits = ["x", "3", "(", ")", "{", "}", "[", "]", "..", "'", "?", "keep", "flow", "when", "=>", "=", "==", "+", "-", "*", "/", "^", "²", "∇", "|", "·", "\"a\"", "#red", "\n", ",", ":", "for", "in", "if", "then", "else", "circle", "sin", "0..1", "3m", "5s", ".", "film", "stop", "by", "on", "trail", "paint", "mouse", "at", "p.x", "--"];
  let seed = 7;
  const pick = () => bits[(seed = (seed * 48271) % 2147483647) % bits.length];
  for (let n = 0; n < 6000; n++) {
    const src = Array.from({ length: 1 + (n % 9) }, pick).join(n % 2 ? " " : "");
    try {
      const p = compile(src);
      p.frame();
    } catch (e) {
      if (!(e instanceof Fault)) assert.fail(`${JSON.stringify(src)} crashed: ${e.stack.split("\n").slice(0, 3).join(" ")}`);
    }
  }
});
test("truncated programs don't crash the compiler", async () => {
  const { programs } = await import("./help.mjs");
  for (const [name, src] of programs())
    for (let k = 7; k < src.length; k += 37)
      try {
        compile(src.slice(0, k));
      } catch (e) {
        if (!(e instanceof Fault)) assert.fail(`${name}, cut at ${k}, crashed: ${e.stack.split("\n").slice(0, 3).join(" ")}`);
      }
});
test("each browser has its own words for running out of stack", () => {
  assert.ok(tooDeep(new RangeError("Maximum call stack size exceeded")));
  assert.ok(tooDeep(Object.assign(new Error("too much recursion"), { name: "InternalError" })), "Firefox");
  assert.ok(!tooDeep(new RangeError("Invalid array length")));
});
test("a unit on its own is an error", () => {
  assert.match(wrong("m").message, /“m” is a unit/);
  assert.equal(wrong("m = 3\n\"{m}\"\nm"), null);
  assert.equal(wrong('"{3m}"'), null);
});
test("unfinished programs don't crash the compiler", async () => {
  const { programs } = await import("./help.mjs");
  const run = (src, what) => {
    try {
      const p = compile(src);
      p.frame();
      p.R.clock = 0.5;
      p.frame();
    } catch (e) {
      if (!(e instanceof Fault)) assert.fail(`${what} crashed: ${e.stack.split("\n").slice(0, 3).join(" ")}\n${src}`);
    }
  };
  for (const [name, src] of programs()) {
    // Line by line, as it would be typed.
    for (let k = src.indexOf("\n"); k > 0; k = src.indexOf("\n", k + 1)) run(src.slice(0, k), `the start of ${name}`);
    // With one line missing, whether it was drawn, claimed or named.
    const { ast } = compile(src);
    for (const n of [...ast.shown, ...ast.defs, ...ast.keeps]) run(src.slice(0, n.s) + src.slice(n.e), `${name} without “${src.slice(n.s, n.e).split("\n")[0]}”`);
    // With all definitions and nothing drawn.
    let bare = src;
    for (const n of ast.shown) bare = bare.slice(0, n.s) + bare.slice(n.s, n.e).replace(/[^\n]/g, " ") + bare.slice(n.e);
    run(bare, `${name} with nothing shown`);
    for (const d of ast.defs) if (d.name && !d.params) run(`${bare}\n${d.name}`, `${name}, showing only ${d.name}`);
  }
});
test("the wrong programs on the home page, and their corrections", () => {
  for (const [title, src, fix] of WRONGS) {
    assert.ok(wrong(src), title);
    assert.equal(wrong(src.replace(...fix)), null, title);
  }
});
