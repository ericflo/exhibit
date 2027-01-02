// A claim that is marked proved has to be true. These tests look for false ones.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { claims, compile } from "./help.mjs";
import { argue } from "../src/lang/prove.js";
import { slips } from "../src/lang/ways.js";

const verdict = (src) => claims(src)[0];
const TRUE = [
  ["a pane", "w = 4cm..10cm\npane = rect(w, 16cm² / w)\nkeep pane.area == 16cm²\npane"],
  ["odd numbers", "n = 1..30 by 1\nkeep sum(2k - 1 for k in 1..n) == n²\ncircle(n)"],
  ["cubes", "n = 1..30 by 1\nkeep sum(k³ for k in 1..n) == (n * (n + 1) / 2)²\ncircle(n)"],
  ["a telescope", "n = 1..30 by 1\nkeep sum(1 / (k * (k + 1)) for k in 1..n) == n / (n + 1)\ncircle(n)"],
  ["Thales", "t = 10°..170°\nP = polar(1, t)\nkeep (P - (-1, 0)) · (P - (1, 0)) == 0\npolygon([(-1, 0), (1, 0), P])"],
  ["a place on a globe", "long = 0..360°\nlat = -90°..90°\nkeep |polar(1, long, lat)| == 1\ndot(polar(1, long, lat))"],
  ["twice an angle", "t = 0..360°\nkeep sin(2t) == 2sin(t) * cos(t)\ndot(polar(1, t))"],
  ["two squares", "a = 0..5\nb = 0..5\nkeep 2(a² + b²) >= (a + b)²\nramp(a, b)"],
  ["a pendulum", "s = flow (a: 120°, a': 0) {\n  a'' = -sin(a)\n  keep a'² / 2 - cos(a)\n}\npolar(1, s.a)"],
  ["an orbit", "o = flow (at: (1, 0), at': (0, 1.2)) {\n  at'' = -at / |at|³\n  keep at × at'\n}\ndot(o.at)"],
  ["a bounce", "b = flow (y: 2, y': 1) {\n  y'' = -10\n  when y == 0 => y' = -y'\n  keep y'² / 2 + 10y\n}\ndot((0, b.y))"],
];
test("true claims that must be proved", () => {
  for (const [name, src] of TRUE) assert.equal(verdict(src).status, "proved", name);
});
test("a logarithm in a flow needs a value that can't reach zero", () => {
  const how = (from, law, keep, before = "") => claims(`${before}\nf = flow (${from}) {\n  ${law.replaceAll(";", "\n  ")}\n  keep ${keep}\n}\ndot((f.s, 0))`)[0];
  // An epidemic, with a quantity that doesn't change while people fall ill.
  const law = "s' = -k * s * i / 5; i' = k * s * i / 5 - i / 5";
  assert.equal(how("s: 0.999, i: 0.001", law, "s + i - ln(s) / k", "k = 2").status, "proved");
  assert.match(how("s: 0.999, i: 0.001", law, "s + i - ln(s) / k", "k = 1..3").say, /rate of change is exactly 0/);
  assert.equal(how("s: 0.999, i: 0.001", law, "s + i - ln(s) / k", "k = 1..3").every, "from where it starts");
  assert.equal(claims(`epidemic(k) = flow (s: 0.999, i: 0.001) {\n  ${law.replace(";", "\n ")}\n  keep s + i - ln(s) / k\n}\n"{epidemic(2)(20).i}"`)[0].status, "proved");
  // k can be 0 here, and then the expression has no value.
  assert.notEqual(how("s: 0.999, i: 0.001", law, "s + i - ln(s) / k", "k = 0..3").status, "proved");
  // This one is constant too while it has a value, but s reaches zero after a second.
  assert.notEqual(how("s: 1, u: 0", "s' = -1; u' = 1 / s", "ln(s) + u").status, "proved");
  // Here it could start at zero or below.
  assert.notEqual(how("s: w, u: 0", "s' = -s; u' = 1", "ln(s) + u", "w = 0..1").status, "proved");
  assert.notEqual(how("s: -1, u: 0", "s' = -s; u' = 1", "ln(s) + u").status, "proved");
  assert.equal(how("s: w, u: 0", "s' = -s; u' = 1", "ln(s) + u", "w = 0.1..1").status, "proved");
  // And here an event changes it.
  assert.notEqual(how("s: 1, u: 0", "s' = -s; u' = 1; when u == 2 => s = -1", "ln(s) + u").status, "proved");
});
const LIST = readFileSync(new URL("claims.txt", import.meta.url), "utf8").split("\n").filter((l) => /^\w/.test(l));
for (const line of LIST) {
  const [, status, src] = /^(\w+) +(.*)$/.exec(line);
  test(line, () => {
    const from = performance.now(),
      [v] = claims(src);
    assert.equal(v.status, status, v.say);
    assert.ok(performance.now() - from < 10000, "too slow");
  });
}
const FALSE = [
  ["off by one", "n = 1..30 by 1\nkeep sum(k for k in 1..n) == n * n / 2\ncircle(n)"],
  ["true only for small ones", "x = 0..5\nkeep x² < 20\ncircle(x)"],
  ["not quite Thales", "t = 10°..170°\nP = polar(1, t)\nkeep (P - (-1, 0)) · (P - (1.001, 0)) == 0\ndot(P)"],
  ["a bounce that loses a little", "b = flow (y: 2, y': 1) {\n  y'' = -10\n  when y == 0 => y' = -0.99y'\n  keep y'² / 2 + 10y\n}\ndot((0, b.y))"],
  ["friction", "o = flow (at: (1, 0), at': (0, 1)) {\n  at'' = -at - at' / 50\n  keep |at'|² + |at|²\n}\ndot(o.at)"],
];
test("false claims that must be found", () => {
  for (const [name, src] of FALSE) assert.equal(verdict(src).status, "broken", name);
});
test("counterexamples are correct", () => {
  const src = "x = 0..5\ny = 1..4\nkeep x² + y < 24\nramp(x, y)";
  const v = verdict(src);
  assert.equal(v.status, "broken");
  const at = Object.fromEntries([...v.say.matchAll(/(\w) = ([\d.]+)/g)].map((m) => [m[1], +m[2]]));
  assert.ok(at.x ** 2 + at.y >= 23.99, v.say);
});

// Changes one number in identities that are true, and checks that none of the false results is proved.
test("changed identities are never proved if they are false", () => {
  const IDENTITIES = [
    ["a = 1..5\nb = 1..5", "(a + b)² == a² + 2a * b + b²"],
    ["a = 1..5\nb = 1..5", "a³ - b³ == (a - b) * (a² + a * b + b²)"],
    ["a = 1..5\nb = 2..6", "1 / a + 1 / b == (a + b) / (a * b)"],
    ["t = 0..360°", "cos(t)² + sin(t)² == 1"],
    ["t = 0..360°", "cos(3t) == 4cos(t)³ - 3cos(t)"],
    ["t = 0..360°", "sin(3t) == 3sin(t) - 4sin(t)³"],
    ["n = 1..20 by 1", "sum(k² for k in 1..n) == n * (n + 1) * (2n + 1) / 6"],
    ["n = 1..20 by 1", "sum(6k - 5 for k in 1..n) == 3n² - 2n"],
    ["a = 1..5\nb = 1..5", "|(a, b)|² == a² + b²"],
    ["a = 1..5\nb = 1..5", "a² + b² >= 2a * b"],
    ["a = 1..5", "rect(a, 6 / a).area == 6"],
    ["p = (0, 0)..(3, 4)", "|p - (1, 2)|² + |p + (1, 2)|² == 2|p|² + 10"],
    ["x = 0..3", "sin(x) <= x"],
    ["x = 0..3", "sin(x) >= x - x³ / 6"],
    ["x = -2..2", "exp(x) >= 1 + x"],
    ["x = 0.1..4", "ln(x) <= x - 1"],
    ["x = 1..9", "√x <= (x + 1) / 2"],
    ["add(u, v) = (u + v) / (1 + u * v)\nu = 0..0.99; v = 0..0.99", "add(u, v) < 1"],
    ["s(x) = 1 / (1 + exp(-x))\nx = -4..4", "∇s(x) == s(x) * (1 - s(x))"],
    ["f(x) = x³ - 2x² + 5\nx = -2..2", "∇f(x) == 3x² - 4x"],
    ["n = 1..20 by 1", "(n² + n) mod 2 == 0"],
    ["n = 1..20 by 1", "floor((2n + 1) / 2) == n"],
    ["n = 1..20 by 1", "(n, 2n + 1) mod 2 == (n mod 2, 1)"],
    ["n = 2..12 by 1", "all(n mod k < k for k in 2..9)"],
    ["c = 2..30\nn = floor(c)", "sum(1..n - 1) == n * (n - 1) / 2"],
    ["f(0) = 0; f(1) = 1\nf(n) = f(n - 1) + f(n - 2)\nn = 1..12 by 1", "|f(n - 1) * f(n + 1) - f(n)²| == 1"],
    ["h = -1..1; s = 0..360°", "|polar(1, s + asin(h))| == 1"],
    ["x = -0.9..0.9", "sin(asin(x)) == x + 0"],
    ["x = -1..1", "cos(asin(x))² == 1 - x²"],
    ["x = 0..1", "asin(x) + acos(x) == 90°"],
    ["x = -4..4", "angle((1, x)) + angle((x, 1)) == 90°"],
    ["x = -4..4", "angle((1, x)) <= 90°"],
    ["x = -4..4", "angle((2, x)) - angle((2, x + 0)) == 0"],
    ["p = (1, 1)..(3, 2)", "turn(p, -1angle(p)).y == 0"],
    ["x = 0.1..5", "ln(2x) == ln(2) + ln(x)"],
    ["x = 0.5..5; y = 1..3", "ln(x² * y) == 2ln(x) + ln(y)"],
    ["x = 0.1..5", "exp(2ln(x)) == x²"],
    ["x = -2..2", "ln(exp(3x)) == 3x"],
    ["x = -9..9", "|sin(x)| <= 1"],
    ["x = -9..9", "|3x - 1| <= 28"],
    // Angles that are only whole multiples of each other after they are halved.
    ["a = 0..5\nb = 0..5", "sin(a) - sin(b) == 2sin((a - b) / 2) * cos((a + b) / 2)"],
    ["a = 0..5\nb = 0..5", "sin(20a) - sin(20a - 20b) == 2sin(10b) * cos(20a - 10b)"],
    ["t = 0..360°", "1 - cos(t) == 2sin(t / 2)²"],
    ["t = 0..360°", "cos(t / 2)² - cos(t / 3)² == (cos(t) - cos(2t / 3)) / 2"],
  ];
  let tried = 0;
  for (const [dials, claim] of IDENTITIES) {
    const src = `${dials}\ncircle(1)\nkeep ${claim}`;
    assert.equal(verdict(src).status, "proved", claim);
    for (const m of claim.matchAll(/(?<![\w.])\d+(\.\d+)?/g))
      for (const by of [1, -1, 0.01]) {
        const n = +(+m[0] + by).toFixed(4);
        const wrong = claim.slice(0, m.index) + n + claim.slice(m.index + m[0].length);
        let v, w;
        try {
          v = verdict(`${dials}\ncircle(1)\nkeep ${wrong}`);
          w = argue(compile(`${dials}\ncircle(1)\nkeep ${wrong}`));
        } catch {
          continue; // Some of these don't compile any more, such as a loop up to 1.01n.
        }
        tried++;
        if (v.status !== "proved" && !w) continue;
        // If it is still proved it must still be true, so check it with numbers.
        assert.ok(everywhere(dials, wrong), `“${wrong}” was proved (${w?.how}), and it isn’t true`);
      }
  }
  assert.ok(tried > 200, String(tried));
});
test("the test above can find a false claim", () => {
  assert.equal(everywhere("a = 1..5", "a > 0"), true);
  assert.equal(everywhere("a = 1..5", "a < 4.9"), false);
  assert.equal(everywhere("a = 1..5\nb = 1..5", "a <= b + 2"), false);
});
test("a claim in a loop, a block or a function covers all cases", () => {
  const say = (src) => {
    const v = verdict(src);
    return v.status + ": " + v.say;
  };
  assert.equal(say("for k in 1..9 {\n  ring(k)\n  keep (k + 1)² == k² + 2k + 1\n}"), "proved: proved for every whole number k");
  assert.equal(say("w = 2..8\n{\n  p = rect(w, 16 / w)\n  keep p.area == 16\n  p\n}"), "proved: proved for every w");
  assert.equal(say("pane(w) = {\n  p = rect(w, 16 / w)\n  keep p.area == 16\n  p\n}\npane(2..8)"), "proved: proved for every w where both sides have a value"); // not for w = 0
  assert.equal(say("fib(0) = 0; fib(1) = 1\nfib(n) = fib(n - 1) + fib(n - 2)\nfor n in 1..9 {\n  keep fib(n) < 2^n\n  dot((n, fib(n)))\n}"), "proved: proved for each n from 1 to 9, one at a time");
  assert.equal(say("C = (1, 3)..(3, 2)\nfor [p, q] in [[(0, 0), C], [C, (4, 0)]] {\n  keep |p - q| == |q - p|\n  line(p, q)\n}"), "proved: proved for every C, and for each p and q, one at a time");
  assert.equal(say("circle(1)\nfor k in 1..9 {\n  keep (k + 1)² == k² + 2k + 1\n}"), "proved: proved for every whole number k");
  // One failure in a loop is enough.
  assert.match(say("for k in 1..9 {\n  ring(k)\n  keep k² < 80\n}"), /^broken: 81 is not less than 80/);
  assert.match(say("circle(1)\nkeep all(k² < 80 for k in 1..9)"), /^broken/);
  assert.match(say("circle(1)\nkeep all(k² < 80 for k in 1..8)"), /^proved/);
});
test("claims that are only approximately true are broken", () => {
  const say = (claim) => {
    const v = verdict("circle(1)\nkeep " + claim);
    return v.status + ": " + v.say;
  };
  assert.equal(say("3987^12 + 4365^12 == 4472^12"), "broken: 63,976,656,349,698,612,616,236,230,953,154,487,896,987,106 is not 63,976,656,348,486,725,806,862,358,322,168,575,784,124,416");
  assert.equal(say("exp(π * √43) == 884736744"), "broken: 884,736,743.9998 is not 884,736,744");
  assert.equal(say("355/113 == π"), "broken: 3.1415929 is not 3.1415927");
  assert.equal(say("tanh(20) == 1"), "broken: not equal: they differ by 8.5 × 10⁻¹⁸");
  // And rounding doesn't make a true claim false.
  assert.equal(say("1 - 1/10^17 < 1"), "proved: proved");
  assert.equal(say("1/3 + 1/3 + 1/3 == 1"), "proved: proved");
  assert.equal(say("0.1 + 0.2 == 0.3"), "proved: proved");
});
test("a claim that was only tested isn't called proved", () => {
  // The second one is wrong by less than a trillionth, which floating-point tests can't detect.
  for (const claim of ["asin(0.3) + acos(0.3) == 90°", "exp(π * √163) == 262537412640768744", "noise((3, 4)) < 1"]) assert.equal(verdict("circle(1)\nkeep " + claim).status, "held", claim);
  assert.equal(verdict("n = 1..12 by 1\nkeep sum(random(n, 0..1)) < n\ncircle(n)").say, "true at all 12 possible settings");
});
test("a range that only a claim uses doesn't keep a film from being tested", () => {
  const [mean, sum, wrong] = claims('answers = digits("1011")\np = 0..1; keep 6p + 5(1 - p) == 5 + p\nkeep sum(answers) == 3\nq = 0..1; keep sin(3q) < 0.9\nfilm { "Hello." circle(1) }');
  assert.equal(mean.status, "proved");
  assert.equal(sum.status, "held");
  assert.equal(wrong.status, "broken", "it is tried at many values of q");
});
test("a claim that was never reached is untried", () => {
  const e = (keep, shown, dials = "") => verdict(`${dials}\ne(k) = flow (s: 1, r: 0) {\n  s' = -k * s\n  r' = s\n  keep ${keep}\n}\n${shown}`);
  // If a flow is asked for one moment, or for a curve of them, the claim has to hold all the way there.
  assert.deepEqual([e("s + r", '"{e(2)(3).s}"').status, e("s + r", "curve(t => (t, e(2)(t).s), 0..5)").status], ["broken", "broken"]);
  assert.match(e("s >= 0.5", '"{e(2)(3).s}"').say, /^not true after 0\.35$/);
  assert.equal(e("s >= 0", '"{e(2)(3).s}"').say, "true all the way to 3");
  assert.equal(e("s >= 0", '"{e(w)(3).s}"', "w = 1..4 by 1").say, "true all the way to 3, at all 4 settings tested");
  assert.match(e("s >= 0.2", '"{e(w)(1).s}"', "w = 1..4 by 1").say, /^not true after [\d.]+ when w = [234]$/);
  assert.equal(e("s >= 0", '"{e(2).s}"').say, "true for the 30 seconds that were tested");
  // A flow that runs until an event stops it.
  const far = (keep) => verdict(`far = flow (y: 1, x: 0) {\n  y' = -1\n  x' = 3\n  keep ${keep}\n  when y == 0 => stop x\n}\n"{far}"`);
  assert.equal(far("x < 2.5").status, "broken");
  assert.equal(far("x < 3.5").say, "true all the way to where it stops");
  // A function that is never called, and a line that is never reached.
  const f = (keep, shown, dials = "") => verdict(`${dials}\nf(x) = {\n  keep ${keep}\n  x\n}\n${shown}`);
  assert.deepEqual(f("noise(x) > 5", "circle(1)"), { status: "untried", how: "never", say: "not tested, because nothing uses f" });
  assert.equal(f("noise(x) > 5", "circle(if w > 3 then f(1) else 1)", "w = 1..2").status, "untried");
  assert.equal(f("noise(x) < 5", "circle(if w > 2 then f(w) else 1)", "w = 1..4 by 1").say, "true at all 2 settings that reach this line");
  assert.equal(f("(x + 1)² == x² + 2x + 1", "circle(1)").status, "proved");
});
test("a claim with for", () => {
  const say = (line) => verdict(`${line}\ncircle(1)`);
  assert.equal(say("keep sum(1..n) == n * (n + 1) / 2 for n in 1..9").every, "for every whole number n");
  assert.equal(say('keep a * b == b * a, "either way round" for a in 1..4 for b in 1..4').status, "proved");
  assert.equal(say("keep k < 5 for k in 1..9 if k mod 2 == 0").say, "6 is not less than 5 when k = 6");
  assert.equal(say("keep noise(k) < 1 for k in 1..9").say, "true, and nothing in it depends on a dial");
  assert.throws(() => say("keep sin(x) <= x"), (e) => /give x a range: x = 0\.\.10/.test(e.hint));
  assert.throws(() => say("keep (k > 0 for k in 1..3)"), (e) => /put all\(…\) around it/.test(e.hint));
});
test("a false claim says for which item, and which of its parts is false", () => {
  const say = (src) => claims(src)[0].say,
    planets = 'planets = table("\n  name   size  year\n  Earth  1     1\n  Mars   1.5   1.2")\n';
  for (const claim of ["all(k * n < 50 for k in 1..10)", "all(k * n < 50 for k in 1..10) for n in [7]"]) assert.equal(say(`n = 7\nkeep ${claim}`), `56 is not less than 50 when ${claim.endsWith("]") ? "n = 7, " : ""}k = 8`);
  assert.equal(say(planets + "keep all(p.year >= p.size for p in planets)"), "1.2 is not at least 1.5 when p.name = “Mars”");
  assert.equal(say(planets + "for p in planets\n  circle(p.size)\n  keep p.size < 1.2, \"small\""), "1.5 is not less than 1.2 when p.name = “Mars”");
  assert.equal(say('keep all(count(letters(w)) < 4 for w in ["one", "two", "three"])'), "5 is not less than 4 when w = “three”");
  assert.equal(say("keep all(|p| < 4 for p in [(1, 2), (3, 4)])"), "5 is not less than 4 when p is item 2");
  assert.equal(say("keep all(|p| < 4 for i, p in [(1, 2), (3, 4)])"), "5 is not less than 4 when i = 2");
  assert.equal(say("keep all(d < 6km for d in [3km, 7km])"), "7 km is not less than 6 km when d = 7 km");
  assert.equal(say("keep 3 < 4 and 5 < 4"), "5 is not less than 4");
  assert.equal(say("keep all(share < 10% for share in [5%, 20%])"), "20% is not less than 10% when share = 20%");
  // The second part isn't computed if the first one is false.
  assert.equal(say("xs = [1, 2]\nkeep all(k < 3 and xs[k] == k for k in 1..3)"), "3 is not less than 3 when k = 3");
  // A dial that makes no difference isn't mentioned.
  const moving = "t = 0..5\ncircle(1).at(t, 0)\n";
  assert.equal(say(moving + "keep all(k < 3 for k in 1..3)"), "3 is not less than 3 when k = 3");
  assert.match(say(moving + "keep all(t + k < 7 for k in 1..3)"), /^7 is not less than 7 when t = (4, k = 3|5, k = 2)$/);
  // A program can have a function all of its own, and an empty list has nothing that is false.
  assert.equal(say("all(x) = x == 3\nkeep all(4)"), "not true");
  for (const claim of ["all(x > 5 for x in [1, 2] if x > 2)", "all(x > 5 for x in [])", "3 < 4 and all(k < 4 for k in 1..3)"]) assert.notEqual(claims("keep " + claim)[0].status, "broken", claim);
});
// Random claims about three kinds of dials, each with the same formula in JavaScript to find out if it is true.
test("random claims are never proved if they are false", () => {
  let seed = 7;
  const chance = () => (seed = (seed * 9301 + 49297) % 233280) / 233280,
    whole = (a, b) => a + Math.floor(chance() * (b - a + 1)),
    pick = (xs) => xs[whole(0, xs.length - 1)];
  const both = (text, f) => ({ text, f });
  const term = (deep) => {
    if (!deep) return pick([() => both("x", (x) => x), () => both("a", (x, a) => a), () => ((n) => both(n < 0 ? `(${n})` : `${n}`, () => n))(whole(-3, 5))])();
    const p = term(deep - 1),
      q = term(deep - 1);
    return pick([
      () => both(`(${p.text} + ${q.text})`, (x, a) => p.f(x, a) + q.f(x, a)),
      () => both(`(${p.text} - ${q.text})`, (x, a) => p.f(x, a) - q.f(x, a)),
      () => both(`(${p.text} * ${q.text})`, (x, a) => p.f(x, a) * q.f(x, a)),
      () => both(`(${p.text} / ${q.text})`, (x, a) => p.f(x, a) / q.f(x, a)),
      () => both(`(${p.text})²`, (x, a) => p.f(x, a) ** 2),
      () => both(`(|${p.text}|)`, (x, a) => Math.abs(p.f(x, a))),
      () => both(`max(${p.text}, ${q.text})`, (x, a) => Math.max(p.f(x, a), q.f(x, a))),
      () => both(`√(|${p.text}|)`, (x, a) => Math.sqrt(Math.abs(p.f(x, a)))),
      () => both(`sin(${p.text})`, (x, a) => Math.sin(p.f(x, a))),
      () => both(`floor(${p.text})`, (x, a) => Math.floor(p.f(x, a) + 1e-9)),
    ])();
  };
  const OPS = { "<": (d) => d < 0, "<=": (d) => d <= 0, ">": (d) => d > 0, ">=": (d) => d >= 0, "==": (d) => d === 0, "!=": (d) => d !== 0 };
  const count = { proved: 0, held: 0, broken: 0 };
  for (let n = 0; n < 1000; n++) {
    const lo = whole(-3, 2),
      size = whole(1, 4),
      kind = whole(0, 2), // x goes from a, up to a, or by itself
      l = term(whole(1, 3)),
      r = term(whole(0, 2)),
      op = pick(Object.keys(OPS));
    const [from, to] = [["a", `a + ${size}`], [`${lo}`, `a + ${size}`], [`${lo}`, `${lo + size}`]][kind],
      ends = (a) => [[a, a + size], [lo, a + size], [lo, lo + size]][kind];
    const src = `a = ${lo}..${lo + size}${chance() < 0.5 ? " by 1" : ""}\nx = ${from}..${to}\nkeep ${l.text} ${op} ${r.text}\ncircle(1)`;
    const [v] = claims(src);
    count[v.status]++;
    if (v.status !== "proved") continue;
    const open = /have a value|has a value/.test(v.say);
    for (let i = 0; i < 300; i++) {
      const a = src.includes("by 1") ? whole(lo, lo + size) : lo + size * (i < 40 ? whole(0, 8) / 8 : chance()),
        [p, q] = ends(a),
        x = p + (q - p) * (i < 80 ? whole(0, 8) / 8 : chance()),
        [y, z] = [l.f(x, a), r.f(x, a)],
        d = Math.abs(y - z) <= 1e-9 * Math.max(1, Math.abs(y), Math.abs(z)) ? 0 : y - z;
      if (!Number.isFinite(d)) assert.ok(open || (i >= 80 && !Number.isNaN(d)), `${src}\nhas no value for a = ${a}, x = ${x}, but was ${v.say}`);
      else if (d) assert.ok(OPS[op](d), `${src}\nis false for a = ${a}, x = ${x}, but was ${v.say}`);
    }
  }
  assert.ok(count.proved > 60 && count.broken > 300, JSON.stringify(count));
});
// Evaluates the claim at many settings without the prover.
function everywhere(dials, claim) {
  const p = compile(`${dials}\n"{if ${claim} then 1 else 0}"`);
  p.frame();
  const list = [...p.R.dials.values()];
  for (let n = 0; n < 60; n++) {
    list.forEach((d, i) => p.R.hold(d.id, (0.13 + n * (0.618034 + 0.17 * i)) % 1));
    if (p.frame().s === "0" || JSON.stringify(p.frame()).includes('"0"')) return false;
  }
  return true;
}
// A TypeError counts as a claim that can't be proved, so this is the only place where such a mistake shows.
test("the prover didn't make a mistake in any of these tests", () => assert.deepEqual(slips.map((e) => e.stack), []));
