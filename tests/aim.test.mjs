// Slopes through flows, and the properties of flows that they depend on: accuracy between steps, and correct
// handling of all inputs.
import assert from "node:assert/strict";
import test from "node:test";
import { compile, flatten, says, worth, wrong } from "./help.mjs";
import { prove } from "../src/lang/prove.js";

const num = (s) => +s.replace("−", "-").replace(" × 10", "e").replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c) - 1 + "").replace("e-1", "e-");
// Compares ∇f(x) with (f(x + h) - f(x - h)) / 2h, both computed by the language.
function agrees(defs, x, h = 1e-4) {
  const [a, b] = [`∇f(${x})`, `(f(${x} + ${h}) - f(${x} - ${h})) / ${2 * h}`].map((e) => num(worth(e, defs)));
  assert.ok(Math.abs(a - b) <= 2e-3 * (1 + Math.abs(b)), `${a} is not ${b} in\n${defs}`);
  return a;
}
const bounce = "b(v) = flow (y: 1, y': v) {\n  y'' = -10\n  when y == 0 => y' = -0.8y'\n}";

test("a derivative through a flow", () => {
  agrees("f(v) = b(v)(2s).y\nb(v) = flow (y: 0, y': v) { y'' = -10 }", 3);
  agrees("f(k) = b(k)(1.5s)\nb(k) = { heat = flow 90 { heat' = -k * heat }; heat }", 0.4);
  agrees("f(k) = b(k)(2s).x\nb(k) = flow (x: 1, x': 0) { x'' = -k * x }", 3);
  agrees("f(v) = |b(v)(0.7s).at - (0, 1.5)|²\nb(v) = flow (at: (1, 0), at': (0, v)) { at'' = -39.478 * at / |at|³ }", 7);
});
test("a derivative through bounces and landings", () => {
  agrees("f(v) = b(v)(1s).y\n" + bounce, 1);
  agrees("f(v) = b(v)(3s).y\n" + bounce, 1);
  agrees("f(a) = flow (at: (0, 1), at': polar(10, a)) {\n  at'' = (0, -10)\n  when at.y == 0 => stop at.x\n}", 0.6);
  agrees("f(h) = b(h)(1s).y\nb(h) = flow (y: 2, y': 0) {\n  y'' = -10\n  when y == h => y' = -0.8y'\n}", 0.3);
  agrees("f(v) = b(v)(3s).at.x\nb(v) = flow (at: (0, 1), at': (v, 2)) {\n  at'' = (0, -10)\n  when at.y == 0 => stop\n}", 2);
});
test("the derivative includes the moment of an event, for == and <", () => {
  // Two resets, each ln 4 / k after the last, so c = 32 exp(-3k) and its derivative is -3c.
  const a = agrees("f(k) = { c = flow 2 { c' = -k * c; when c < 0.5 => again }; c(3s) }", 1);
  assert.ok(Math.abs(a + 96 * Math.exp(-3)) < 0.01, String(a));
  agrees("f(v) = flow (y: 1, y': v, t: 0) {\n  y'' = -10\n  t' = 1\n  when y < 0 and t > 0.1 => stop t\n}", 2);
});
test("a derivative with respect to the moment", () => {
  agrees("f(t) = b(t * 1s).y\nb = flow (y: 1, y': 3) { y'' = -10 }", 0.507);
  agrees("f(t) = b(3)(t * 1s).y\n" + bounce, 1.4);
  agrees("f(v) = b(v)(v * 0.3s).y\nb(v) = flow (y: 1, y': v) { y'' = -10 }", 2);
  assert.equal(num(worth("∇f(2)", "f(v) = b(v)(1s).y\nb(v) = flow (y: 1, y': v) { y'' = -10 }.speed(2)")), 1);
});
test("a flow that comes from another function", () => {
  agrees("f(k) = { pull(x) = -k * x; b = flow (x: 1, x': 0) { x'' = pull(x) }; b(2s).x }", 3);
  agrees("f(k) = { late(y) = y < k; b = flow (y: 2, y': 0) { y'' = -10; when y == k => y' = -0.8y' }; b(1s).y }", 0.3);
});
test("gradient descent finds the right throw", () => {
  const src = "throw(v) = flow (at: (0, 1), at': v) {\n  at'' = (0, -10)\n  when at.y == 0 => at' = (at'.x, -0.8at'.y)\n}\nmiss(v) = |throw(v)(2s).at - (6, 1.5)|²\nv = flow (1, START) { v' = -∇miss(v) }\n";
  // Directly, and with a bounce on the floor.
  for (const start of [9, 6]) {
    const s = says(src.replace("START", start) + '"{miss(v)}"', 6);
    assert.ok(num(s) < 1e-4, `${start}: ${s}`);
  }
});
test("unsupported derivatives give an error", () => {
  const fall = "b(v) = flow (y: 1, y': v) { y'' = -10 }\n";
  assert.match(wrong(fall + "f(v) = b(v).y\ndot((∇f(2), 0))").message, /needs a fixed time/);
  assert.match(wrong("s(v) = flow [(at: (v, 0)), (at: (0, 0))] { at' = (1, 1) }\nf(v) = s(v)(1s)[1].at.x\ndot((∇f(2), 0))").message, /several things/);
  assert.match(wrong("f(v) = flow (y: 1, y': v) { y'' = 10; when y == 0 => stop y }\ndot((∇f(2), 0))").message, /runs for too long/);
  assert.match(wrong("low(y) = y < 0\nf(v) = flow (y: 1, y': v) { y'' = -10; when low(y) => stop y' }\ndot((∇f(2), 0))").message, /the condition has to be a comparison/);
});

test("a flow is accurate between its steps", () => {
  const off = (e, defs) => assert.ok(Math.abs(num(worth(`(${e}) * 1000000`, defs))) < 0.001, worth(e, defs));
  off("b(0.507s).y - (3 + 2 * 0.507 - 5 * 0.507²)", "b = flow (y: 3, y': 2) { y'' = -10 }");
  off("p(1.234s).at.x - cos(1.234)", "p = flow (at: (1, 0), at': (0, 1)) { at'' = -at }");
  // It lands at exactly 1 s, with a speed of 10 down and then 8 up. At 1.003 s it is moving up.
  const b = "b = flow (y: 5, y': 0) {\n  y'' = -10\n  when y == 0 => y' = -0.8y'\n}";
  off("b(1.003s).y - (8 * 0.003 - 5 * 0.003²)", b);
  off("b(0.997s).y - (5 - 5 * 0.997²)", b);
  off("c(0.997s) - 0.997", "c = flow 0 { c' = 1; when c == 1 => c = 5 }");
  off("c(1.003s) - 5.003", "c = flow 0 { c' = 1; when c == 1 => c = 5 }");
  off("c(1.003s) - 5.003", "c = flow 0 { c' = 1; when c > 1 and c < 2 => c = 5 }");
  const claim = (s) => prove(compile(s));
  assert.doesNotMatch(JSON.stringify(claim("t = 0..2\nb = flow (y: 3, y': 2) { y'' = -10 }\nkeep b(t * 1s).y == 3 + 2t - 5t²")), /"ok":false|broken/);
});

test("a flow uses the position of other things at the same moment, whatever the frame rate", () => {
  const src = "duck = flow (at: (1, 0), at': (0, 1)) { at'' = -at }\ndog = flow (0, 0) { dog' = 0.7 * unit(duck.at - dog) }\n\"{dog.x * 1000000} {dog.y * 1000000}\"";
  const run = (fps) => {
    const p = compile(src);
    for (let i = 0; i <= 4 * fps; i++) (p.R.clock = i / fps), p.frame();
    p.R.clock = 4;
    return flatten(p.frame()).find((m) => m.m === "text").s;
  };
  for (const fps of [0.25, 7, 59.94, 144]) assert.equal(run(fps), run(60));
  const wind = "wind = flow 1 { wind' = -wind }\npush(x) = wind * x\n";
  assert.equal(says(wind + 'y = flow 1 { y\' = push(y) }\n"{y}"', 1), "1.88"); // e^(1 - 1/e)
  assert.equal(says(wind + 'y = flow [(x: 1), (x: 2)] { x\' = push(x) }\n"{y[1].x} {y(1s)[2].x}"', 1), "1.88 3.76");
  // The ball meets a rising floor after 0.4 s, when the floor is at 0.2.
  assert.equal(says("lift = flow 0 { lift' = 0.5 }\nb = flow (y: 1, y': 0) {\n  y'' = -10\n  when y == lift => stop\n}\n\"{b.y}\"", 1), "0.2");
  assert.match(says("push(x) = mouse.x - x\ny = flow 1 { y' = push(y) }\n\"{y}\"", 1), /^0\.3/);
  assert.match(wrong("y = flow 1 { y' = -y; y = 7 }\n\"{y}\"").message, /y is changed by this flow/);
});

test("a flow depends on all of its inputs", () => {
  const two = (defs, e) => assert.equal(says(`${defs}\n"${e}"`), "0.368 0.135", defs);
  two("f(k) = { pull(x) = -k * x; x = flow 1 { x' = pull(x) }; x(1s) }", "{f(1)} {f(2)}");
  two("f(k) = { pull(x) = -k * x; more(x) = pull(x) * 1; x = flow 1 { x' = more(x) }; x(1s) }", "{f(1)} {f(2)}");
  two("f(ks) = { x = flow 1 { x' = -sum(ks) * x }; x(1s) }", "{f([1])} {f([1, 1])}");
  two("f(r) = { x = flow 1 { x' = -r.k * x }; x(1s) }", "{f((k: 1))} {f((k: 2))}");
  two("f(ks) = { s = flow [(x: 1), (x: 1)] { x' = -sum(ks) * x }; s(1s)[1].x }", "{f([1])} {f([1, 1])}");
  two("f(k) = { pull(x) = -k * x; s = flow [(x: 1), (x: 1)] { x' = pull(x) }; s(1s)[1].x }", "{f(1)} {f(2)}");
  const list = (defs) => assert.equal(says(`${defs}\n"{[f(x => -k * x) for k in 1..2]}"`), "[0.368, 0.135]", defs);
  list("f(law) = { x = flow 1 { x' = law(x) }; x(1s) }");
  list("g(law) = { x = flow 1 { x' = law(x) }; x(1s) }\nf(law) = g(x => law(x) * 1)");
  assert.notEqual(...["#red", "#white"].map((c) => says(`f(c) = { x = flow #black { x' = c - x }; x(1s) }\n"{f(${c})}"`)));
});
test("changing the equation doesn't change the past", () => {
  const src = "b = flow (y: 1.8, y': 0) {\n  y'' = -10\n  when y == 0 => y' = -0.85y'\n}\ndot((0, b.y))\n";
  // On the way down, in the middle of the step with the bounce, and on the way up.
  for (const t of [0.4137, 0.6, 0.6337, 0.777]) {
    const p = compile(src);
    p.frame();
    for (const c of [2, t]) (p.R.clock = c), p.frame();
    const now = () => [...p.R.flows.values()].at(-1);
    const was = now().at(null);
    assert.ok(p.retune(src.replace("-10", "-2")));
    p.frame();
    assert.equal(now().laws.length, 2);
    now().at(null).forEach((x, i) => assert.ok(Math.abs(x - was[i]) < 1e-9, `at ${t}: ${was} became ${now().at(null)}`));
    if (t !== 0.4137 && t !== 0.777) continue;
    // From here on the pull is five times weaker, except in the rest of that step.
    p.R.clock = t + 0.1;
    p.frame();
    const change = now().at(null)[1] - was[1];
    assert.ok(change < -0.2 && change > -0.2 - 8 / 60, String(change));
  }
});
test("a flow that depends on another one starts again with it", () => {
  const src = "start = 0..1\nball = flow (x: start) { x' = 1 }\ndog = flow (x: 0) { x' = ball.x }\ndot((ball.x, dog.x))\n";
  const p = compile(src);
  p.frame();
  const run = (a, b) => {
    for (let t = a; t <= b + 1e-9; t += 1 / 60) (p.R.clock = t), p.frame();
    return [...p.R.flows.values()].map((f) => f.at(null)[0]);
  };
  const [dial] = p.R.dials.values();
  p.R.hold(dial.id, 0);
  let [ball, dog] = run(0, 2);
  assert.ok(Math.abs(ball - 2) < 1e-6 && Math.abs(dog - 2) < 1e-6, `${ball} ${dog}`);
  p.R.hold(dial.id, 1);
  [ball, dog] = run(2, 4);
  assert.ok(Math.abs(ball - 3) < 1e-6 && Math.abs(dog - 4) < 1e-6, `${ball} ${dog}`);
  // "again" is an event in the flow. The dog goes on.
  const saw = compile("ball = flow (x: 0) {\n  x' = 1\n  when x > 0.5 => again\n}\ndog = flow (x: 0) { x' = ball.x }\ndot((ball.x, dog.x))\n");
  for (let t = 0; t <= 2 + 1e-9; t += 1 / 60) (saw.R.clock = t), saw.frame();
  assert.ok(Math.abs([...saw.R.flows.values()][1].at(null)[0] - 0.5) < 2e-3);
});
