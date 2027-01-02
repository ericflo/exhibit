// Compares each differentiation rule with a finite difference.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten, marks, near, wrong } from "./help.mjs";

const read = (src) => flatten(compile(src).frame())[0].p;
const help = "g(y) = y² + 1\nh(a, b) = a * b + a^b\nfact(0) = 1\nfact(n) = n * fact(n - 1)\n";
const of = (f, x) => read(`${help}f(x) = ${f}\ndot((f(${x}), 0))`)[0];
const slope = (f, x) => read(`${help}f(x) = ${f}\ndot((∇f(${x}), 0))`)[0];

const ONE = [
  "x^x", "2^x", "x^2.5", "x^9", "x^-2", "x²", "1/x", "3 / x²", "x / (x + 1)", "-x", "√(x² + 1)", "|x - 2|",
  "sin(x)²", "sin(cos(x))", "tan(x)", "asin(x/3)", "acos(x/3)", "exp(-x²/2)", "ln(x)", "tanh(x)",
  "floor(x) * x", "ceil(x) * x", "round(x) * x", "sign(x) * x", "x mod 1", "5 mod x", "((x, 3x) mod 1).y", "((5, x) mod (x, 2)).x",
  "angle((x, 2))", "angle((2, x))", "clamp(x, 0, 1)", "clamp(x, 0, 2)", "smooth(x, 0, 2)", "smooth(1, 0, x + 1)",
  "mix(1, 5, x)", "mix(x, x², x)", "mix((x, 1), (3, x), 0.3).y", "mix([1, 5, x², 2], x)", "max(x, 1, x²)", "x * chance(x)", "x * floor((x, 2x)).y", "noise(x)", "noise((x, 2x))", "noise((x, 1, x²))",
  "max(x, 1)", "max(x, 2)", "min(x, x²)", "max([x, x²])", "min([x, x², 1])",
  "|(x, 2)|", "|(x, 2, 1)|", "polar(x, 2).x", "polar(2, x).y", "polar(2, x, 0.4).x", "polar(x, 1, x).y", "polar(2, 1, x).z", "unit((x, 2)).x", "turn((x, 1), x).y", "turn((x, 1, 2), x).y",
  "(x, 1) · (2, x)", "(x, 1) × (2, x)", "((x, 1, 2) × (2, x, 1)).z",
  "sum(k * x^k for k in 1..5)", "sum(k for k in x..x + 3)", "mean([x, x², x³])", "sum([x, x²])", "sum([(x, 1), (x², 2)]).x",
  "if x > 1 then x² else x", "if x > 1 then x² else 3", "if x > 5 then x² else 3",
  "[x, 2x][2]", "[x, 1].sort[2]", "[3, x].sort(y => -y)[2]", "[x, 2].reverse[1]", "[x, 2, 3].where(> 1).sum", "[x, 4].map(g).sum", "[1, x][round(x) + 1]",
  "g(x) * x", "h(x, 2)", "h(2, x)", "fact(3) * x", "(a: x, b: 2x).b",
];
test("functions of one number", () => {
  for (const f of ONE)
    for (const x of [1.3, 0.4]) {
      const e = 1e-5, want = (of(f, x + e) - of(f, x - e)) / (2 * e), got = slope(f, x);
      assert.ok(near(got, want, 1e-4 * (1 + Math.abs(want))), `the derivative of ${f} at ${x} is ${got}, and should be about ${want}`);
    }
});
test("derivatives with respect to a point, a list or a record", () => {
  assert.deepEqual(read("f(p) = p.x² * p.y\ndot(∇f((3, 2)))"), [12, 9]);
  assert.deepEqual(read("f(p) = p.x + p.y * p.z\ndot(∇f((3, 2, 5)))"), [1, 5, 2]);
  assert.deepEqual(read("f(xs) = sum(x² for x in xs)\ng = ∇f([1, 2, 3])\ndot((g[1], g[3]))"), [2, 6]);
  assert.deepEqual(read("f(w) = w.a² * w.b\ng = ∇f((a: 3, b: 2))\ndot((g.a, g.b))"), [12, 9]);
});
test("∇f as a function", () => {
  assert.deepEqual(read("f(x) = x³\ns = [1, 2].map(∇f)\ndot((s[1], s[2]))"), [3, 12]);
  // The slope of x² is 2x, whose graph is a straight line.
  const { pts } = marks("f(x) = x²\nplot(∇f, 0..3)").at(-1);
  assert.ok(near(2 * pts[240][1], pts[480][1], 1e-9) && pts[480][1] > 1);
});
test("a derivative inside another one", () => assert.deepEqual(read("f(x) = x²\ng(x) = ∇f(3) * x²\ndot((∇g(2), 0))"), [24, 0]));
test("units of a derivative", () => {
  const [m] = marks('height(t) = 20m - 4.9m/s² * t²\n"{∇height(2s)}"');
  assert.equal(m.s, "−19.6 m/s");
});
test("unsupported derivatives give an error", () => {
  assert.match(wrong("f(x) = square(x).area\ndot((∇f(2), 0))").message, /through square/);
  assert.match(wrong("f(x) = x³\ng(x) = ∇f(x)\ndot((∇g(2), 0))").message, /derivative of a derivative/);
  assert.match(wrong("f(x) = (x, x)\ndot((∇f(2), 0))").message, /gives one number/);
});
