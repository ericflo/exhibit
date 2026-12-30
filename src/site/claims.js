// Claims for the home page. They are proved during the build, and again in the reader's browser.
import { compile } from "../lang/program.js";
import { prove } from "../lang/prove.js";
import { esc, paint } from "./html.js";
import { verdict } from "./verdict.js";

export const CLAIMS = [
  ["An angle in a semicircle is a right angle", `t = 0°..180°
p = polar(1, t)
keep (p - (1, 0)) · (p + (1, 0)) == 0`],
  ["The derivative of the logistic function s is s(1 − s)", `s(x) = 1 / (1 + exp(-x))
x = -6..6
keep ∇s(x) == s(x) * (1 - s(x))`],
  ["1/2 + 1/4 + 1/8 + … up to 1/2ⁿ is 1 − 1/2ⁿ", `n = 1..100 by 1
keep sum(1 / 2^k for k in 1..n) == 1 - 1 / 2^n`],
  ["n⁵ − n is divisible by 30", `n = 0..100 by 1
keep (n⁵ - n) mod 30 == 0`],
  ["Of all rectangles with the same perimeter, the square has the most area", `a = 0..9; b = 0..9
keep a * b <= ((a + b) / 2)²`],
  ["In relativity, two speeds below the speed of light never add up to it", `-- speeds as a share of the speed of light
add(u, v) = (u + v) / (1 + u * v)
u = 0..99%; v = 0..99%
keep add(u, v) < 100%`],
  ["The energy of a pendulum is constant", `a = flow 2 {
  a'' = -sin(a)
  keep a'² / 2 - cos(a)
}`],
  ["For x ≥ 0, sin(x) is at most x", `x = 0..10
keep sin(x) <= x`],
  ["Cassini’s identity for Fibonacci numbers", `fib(0) = 0; fib(1) = 1
fib(n) = fib(n - 1) + fib(n - 2)
n = 1..20 by 1
keep |fib(n - 1) * fib(n + 1) - fib(n)²| == 1`],
  ["The triangle inequality", `p = (0, 0)..(4, 0)..(2, 3)
keep |p| + |(4, 0) - p| >= 4`],
  ["Homer Simpson’s counterexample to Fermat’s last theorem", `-- from his blackboard, and calculators agree
keep 3987^12 + 4365^12 == 4472^12`],
  ["n² + n + 41 is always prime", `prime(n) = n > 1 and all(n mod k != 0 for k in 2..√n)
n = 0..60 by 1
keep prime(n² + n + 41)`],
];
export const COUNT = ["Eight", "Nine", "Ten", "Eleven", "Twelve"][CLAIMS.length - 8];
export const SIGN = { proved: "✓", held: "~", broken: "✗" };
export const claims = () =>
  CLAIMS.map(([title, src]) => {
    const [r] = prove(compile(src)).values();
    return `<article class="claim" data-claim="${r.status}"><h3>${esc(title)}</h3><div class="code" data-code><pre>${paint(src)}</pre></div><p class="verdict" role="status" aria-live="off"><b aria-hidden="true">${SIGN[r.status]}</b><span>${verdict(r)}</span><small></small></p></article>`;
  }).join("");
