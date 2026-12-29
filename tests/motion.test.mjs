// Flows compared with known solutions, and pictures compared with geometry.
import test from "node:test";
import assert from "node:assert/strict";
import { ask } from "../src/lang/ask.js";
import { compile, flatten, marks, near, programs, claims, says, worth } from "./help.mjs";

const at = (src, t) => marks(src, t).at(-1).p;
const close = (got, want, by, what) => assert.ok(near(got, want, by), `${what}: ${got}, should be ${want}`);

test("flows with a known solution", () => {
  const cup = "h = flow 90 { h' = -(h - 20) / 8 }\ndot((h, 0))";
  for (const t of [1, 5, 20]) close(at(cup, t)[0], 20 + 70 * Math.exp(-t / 8), 1e-3, `coffee at ${t}s`);
  const fall = "y = flow 100 { y'' = -9.8 }\ndot((0, y))";
  close(at(fall, 3)[1], 100 - 4.9 * 9, 1e-2, "a fall of 3 seconds");
  const spring = "x = flow 2 { x'' = -4x }\ndot((x, 0))";
  close(at(spring, 7.3)[0], 2 * Math.cos(14.6), 1e-3, "a spring");
});
test("a bounce happens exactly at the floor", () => {
  // Dropped from 5 m with g = 10, it lands after 1 second and rises to 0.8² of the height.
  const b = "b = flow (y: 5, y': 0) {\n  y'' = -10\n  when y == 0 => y' = -0.8y'\n}\ndot((0, b.y))";
  close(at(b, 1.8)[1], 5 * 0.64, 2e-3, "top of the first bounce");
  let low = 1;
  for (let t = 0; t < 6; t += 0.01) low = Math.min(low, at(b, t)[1]);
  assert.ok(low >= -0.01, `it went ${low} through the floor`);
});
test("the changes in one event are simultaneous", () => {
  close(at("p = flow (a: 1, b: 2) {\n  a' = 0a\n  b' = 1\n  when b > 3 => { a = b; b = a }\n}\ndot((p.a, p.b))", 1.05)[0], 3, 0.02, "a took b's old value");
});
test("an orbit keeps its size", () => {
  const o = "o = flow (at: (1, 0), at': (0, 1)) { at'' = -at / |at|³ }\ndot(o.at)";
  close(Math.hypot(...at(o, 40)), 1, 1e-4, "a circle after six turns");
});
test("the state of a flow at a given moment", () => {
  assert.equal(says("y = flow 100m { y'' = -9.8m/s² }\n\"{y(2s)}\"", 0), "80.4 m");
});
test("speed", () => {
  close(at("x = flow 1 { x' = -x }.speed(3)\ndot((x, 0))", 1)[0], Math.exp(-3), 1e-4, "three times as fast");
});
test("dials swing, and full turns go round", () => {
  const xs = [0, 1, 2, 3, 4, 5].map((t) => at("x = 2..6\ndot((x, 0))", t)[0]);
  assert.ok(Math.min(...xs) >= 2 && Math.max(...xs) <= 6 && new Set(xs).size > 3);
  assert.equal(worth("x", "x = 3.. by 1"), "3");
});
test("area, width and height", () => {
  const T = [
    ["circle(2).area", "12.57"], ["square(3).area", "9"], ["rect(3m, 2m).area", "6 m²"], ["ramp(8, 3).slope", "0.375"],
    ["circle(2).width", "4"], ["rect(3, 2).height", "2"], ["polygon([(0, 0), (4, 0), (0, 3)]).area", "6"],
    ["square(2).scale(3).area", "36"], ["square(2).spin(45°).width", "2.83"], ["circle(1).at(5, 0).right", "(6, 0)"],
    ["(circle(1) + circle(1).at(4, 0)).width", "6"], ["box(2, 5).center", "(1, 2.5)"],
  ];
  for (const [e, want] of T) assert.equal(worth(e), want, e);
});
test("placing pictures next to each other", () => {
  assert.equal(worth("square(2).above(square(4), 1).bottom.y"), "3");
  assert.equal(worth("square(2).rightOf(square(4), 0).left.x"), "2");
});
test("the first line is at the back", () => {
  const m = marks("circle(2) #red\ncircle(1) #blue");
  assert.ok(m[0].ink[0] > m[0].ink[2] && m[1].ink[2] > m[1].ink[0]);
});
test("a graph keeps its own coordinates", () => {
  // The dot at (x, f(x)) is on the curve, however the graph is stretched.
  const m = marks("f(x) = 40x²\nplot(f, 0..3)\ndot((2, f(2)))");
  const curve = m.filter((x) => x.m === "path").at(-1).pts,
    p = m.find((x) => x.m === "dot").p;
  const [a, b] = curve.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])).sort((a, b) => a - b);
  assert.ok(b < 0.05, `${a}, ${b}`);
});
test("a program without motion draws the same picture each time", () => {
  const src = "for x in random(20, 0..1) { dot((x, noise(9x))) }";
  assert.deepEqual(marks(src, 0).map((m) => m.p), marks(src, 5).map((m) => m.p));
  assert.equal(compile(src).quiet, true);
});
test("adding a line doesn't change the random numbers", () => {
  const src = "for x in random(5, 0..1) { dot((x, 0)) }";
  assert.deepEqual(marks(src).map((m) => m.p), marks("k = 3\nname = 2k\n" + src).map((m) => m.p));
});
test("a question about a picture uses its flows and random numbers", () => {
  const src = programs().find(([name]) => name === "learn")[1];
  const p = compile(src);
  p.frame();
  p.R.clock = 4;
  const m = flatten(p.frame()).find((x) => x.m === "gpu");
  const t = performance.now();
  const a = ask(p, m.i, [[0.3, 0.2]]);
  assert.ok(performance.now() - t < 400, "it learned everything again");
});

// ---------------------------------------------------------------- when the numbers change
const live = (src) => {
  const p = compile(src);
  p.frame();
  const run = (to, each) => {
    for (let t = p.R.clock + 1 / 60; t < to + 1e-9; t += 1 / 60) (p.R.clock = t), each?.(flatten(p.frame()));
    return flatten(p.frame());
  };
  return { p, run, dial: (name) => [...p.dials.values()].find((d) => d.name === name).id };
};
test("a flow continues when its equation changes", () => {
  const { p, run, dial } = live("k = 1..9\nx = flow 2 { x'' = -k * x }\ndot((x, 0))");
  p.R.hold(dial("k"), 0);
  close(run(40)[0].p[0], 2 * Math.cos(40), 0.01, "a slow spring");
  let last = 2 * Math.cos(40);
  // Increase it slowly. The position never jumps.
  for (let i = 1; i <= 60; i++) {
    p.R.hold(dial("k"), i / 60);
    const [m] = run(40 + i / 60);
    assert.ok(Math.abs(m.p[0] - last) < 0.12, `it jumped from ${last} to ${m.p[0]}`);
    last = m.p[0];
  }
  // Now it swings three times as fast.
  const seen = [],
    up = [];
  run(50, ([m]) => (seen.length && seen.at(-1) < 0 && m.p[0] >= 0 && up.push(seen.length), seen.push(m.p[0])));
  close((up.at(-1) - up[0]) / 60 / (up.length - 1), (2 * Math.PI) / 3, 0.02, "seconds to swing there and back");
});
test("a flow starts again when its starting value changes", () => {
  const { p, run, dial } = live("h = 1..5\ny = flow h { y' = -y }\ndot((0, y))");
  p.R.hold(dial("h"), 0);
  close(run(30)[0].p[1], 0, 1e-6, "long gone");
  p.R.hold(dial("h"), 1);
  close(flatten(p.frame())[0].p[1], 5, 1e-6, "back at the start, and higher");
  close(run(31)[0].p[1], 5 * Math.exp(-1), 0.01, "a second later");
  // While the value is changing, the flow is drawn as if it had always started there.
  p.R.hold(dial("h"), 0.5);
  close(flatten(p.frame())[0].p[1], 3 * Math.exp(-1), 0.01, "same moment, other beginning");
});
test("a fixed moment is computed with one equation from the start", () => {
  const { p, run, dial } = live("k = 1..3\nx = flow 1 { x' = -k * x }\ndot((x(1), 0))");
  p.R.hold(dial("k"), 0);
  close(run(2)[0].p[0], Math.exp(-1), 1e-4);
  p.R.hold(dial("k"), 1);
  close(run(3)[0].p[0], Math.exp(-3), 1e-4);
});
test("a trail has a gap where an event moved the point", () => {
  const { run } = live("b = flow (at: (0, 4)) {\n  at' = (0, -2)\n  when at.y == 0 => at = (0, 4)\n}\ntrail(b.at, 2.5s)");
  const pieces = run(5);
  assert.equal(pieces.length, 2);
  for (const m of pieces) for (let i = 1; i < m.pts.length; i++) assert.ok(m.pts[i][1] < m.pts[i - 1][1] + 1e-9, "it only ever falls");
  assert.ok(pieces[0].trail[0] === 0 && pieces[1].trail[1] === 1 && Math.abs(pieces[0].trail[1] - pieces[1].trail[0]) < 1e-9);
});
test("memory stays limited when a page is left open", () => {
  const { p } = live("b = flow (y: 1, x: 0) {\n  y' = 0y\n  x' = 1\n}\ntrail((b.x, b.y), 5s)\ndot((b.x, b.y))");
  const f = [...p.R.flows.values()][0];
  for (const t of [600, 1800, 3600]) {
    p.R.clock = t;
    const [, dot] = flatten(p.frame());
    close(dot.p[0], t, t * 1e-4, `still going after ${t / 60} minutes`);
  }
  assert.ok(f.path.length < 2e5, `and it only keeps ${f.path.length} numbers of its past`);
  // A flow with many numbers stores fewer steps.
  const many = live("all = flow [(at: (k / 1000, 0)) for k in 1..2000] { at' = (at.y, -at.x) }\ndot(a.at) for a in all");
  many.p.R.clock = 120;
  many.p.frame();
  assert.ok([...many.p.R.flows.values()][0].path.length < 1.3e7);
});
test("again goes back to the start, except for what the same event sets", () => {
  const cup = "heat = flow 2 {\n  heat' = -heat\n  when heat < 0.5 => again\n}\n\"{heat}\"";
  close(+says(cup, Math.log(4) + 1), 2 * Math.exp(-1), 0.02, "a second after the second cup");
  // The speed is reset too, and the number of tries isn't.
  const ball = "b = flow (at: (0, 4), at': (1, 0), tries: 0) {\n  at'' = (0, -2)\n  when at.y == 0 => tries += 1, again\n}\ndot(b.at)\ndot(b.at')\ndot((b.tries, 0))";
  const [at, speed, tries] = marks(ball, 5).map((m) => m.p);
  close(at[0], 1, 1e-3, "across");
  close(at[1], 3, 1e-3, "up");
  close(speed[1], -2, 1e-3, "how fast");
  close(tries[0], 2, 1e-9, "tries");
  const [law] = claims("push = 0..2.6\nmoon = flow (at: (0, 4), at': (push, 0)) {\n  at'' = -20at / |at|³\n  when |at| == 1.27 => again\n  keep at × at'\n}\ndot(moon.at)");
  assert.equal(law.how, "calculus");
  assert.match(law.say, /sets it back to where it started/);
  const [lost] = claims("b = flow (y: 2, y': 0) {\n  y'' = -9.8\n  when y == 0 => { y' = 3; again }\n  keep y'² / 2 + 9.8y\n}\ndot((0, b.y))");
  assert.notEqual(lost.how, "calculus");
});
test("stop with and without a value", () => {
  const stay = "b = flow (y: 2, x: 0) {\n  y' = -1\n  x' = 3\n  when y == 0 => stop\n}\n\"{b.x} {b.y}\"";
  assert.equal(says(stay, 1), "3 1");
  assert.equal(says(stay, 2), "6 0", "at the moment it stops, y is exactly 0");
  assert.equal(says(stay, 60), "6 0", "and a minute later");
  assert.equal(says("b = flow (y: 2, n: 0) {\n  y' = -1\n  when y == 0 => { n += 5; stop }\n}\n\"{b.y} {b.n}\"", 9), "0 5", "what happened on the way out still counts");
  assert.equal(says("y = flow 2 {\n  y' = -1\n  when y == 0 => stop 7\n}\n\"{y}\"", 9), "7");
});
test("a dial with steps gives each step the same time", () => {
  const { p } = live("n = 1..4 by 1 in 4s\n\"{n}\"");
  const time = {};
  for (let i = 0; i < 80; i++) (p.R.clock = i / 20 + 0.01), (time[flatten(p.frame())[0].s] ??= []).push(i);
  assert.deepEqual(Object.keys(time), ["1", "2", "3", "4"]);
  for (const [n, ts] of Object.entries(time)) assert.equal(ts.length, 20, `${n} is up for a second`);
});
test("a trail has no stray lines, whatever the frame rate", () => {
  const moon = "push = 0..2.3 by 0.1 in 20s\nmoon = flow (at: (0, 4), at': (push, 0)) {\n  at'' = -20at / |at|³\n  when |at| < 1.27 => again\n}\ntrail(moon.at, 6s)";
  for (const fps of [60, 59.94, 48, 144]) {
    const p = compile(moon);
    let longest = 0;
    for (let i = 0; i < 12 * fps; i++) {
      p.R.clock = i / fps;
      const pieces = flatten(p.frame());
      if (i % 7) continue;
      for (const m of pieces) for (let j = 1; j < (m.pts?.length || 0); j++) longest = Math.max(longest, Math.hypot(m.pts[j][0] - m.pts[j - 1][0], m.pts[j][1] - m.pts[j - 1][1]));
    }
    assert.ok(longest > 0.01 && longest < 0.12, `at ${fps} frames a second the longest piece is ${longest}`);
  }
});
test("winding time back restores the earlier picture", () => {
  const differs = (a, b, at = "") => {
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return null;
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a)) ? null : `${at} is ${b} and was ${a}`;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return typeof a === "function" ? null : `${at} is ${b} and was ${a}`;
    if (a.length !== b.length) return `${at} has ${b.length} and had ${a.length}`;
    for (const k in a) {
      const d = differs(a[k], b[k], `${at}.${k}`);
      if (d) return d;
    }
    return null;
  };
  const drawn = (p) => structuredClone(flatten(p.frame()).map((m) => Object.fromEntries(Object.entries(m).filter(([k, v]) => typeof v !== "function" && !["shader", "fields", "cam"].includes(k)))));
  // In these programs a dial moves the starting point of a flow, so the picture depends on when the dial
  // was where. A graph that has grown also doesn't shrink again.
  const other = ["steps/push", "steps/slices", "jump", "wall/plot", "laws/ball", "laws/coffee", "laws/rumor", "laws/spring"];
  for (const [name, src] of programs()) {
    if (other.includes(name)) continue;
    const p = compile(src),
      seen = new Map();
    for (let i = 0; i <= 150; i++) {
      p.R.clock = i / 30;
      if (i % 30) p.frame();
      else seen.set(i / 30, drawn(p));
    }
    for (const t of [4, 1, 3, 0]) {
      p.R.clock = t;
      assert.equal(differs(seen.get(t), drawn(p)), null, `${name}, wound back to ${t} s`);
    }
  }
});
test("winding back further than the stored past", () => {
  const p = compile("b = flow (x: 1, y: 0) { x' = y; y' = -x }\ndot((b.x, b.y))");
  const x = (t) => ((p.R.clock = t), flatten(p.frame())[0].p[0]);
  for (let t = 0; t < 400; t += 5) x(t);
  close(x(3), Math.cos(3), 1e-6, "after 400 seconds, back to 3");
  close(x(390), Math.cos(390), 1e-3, "and forward again");
});
test("dragging a number in an equation doesn't restart the flow", () => {
  // Whether or not it depends on a dial, and however fast the changes come.
  for (const extra of ["", "k = 0..1\n"]) {
    const src = `${extra}y = flow 5 { y' = 1 }\ndot((0, y))`;
    const p = compile(src);
    const y = (t) => ((p.R.clock = t), flatten(p.frame())[0].p[1]);
    for (let i = 0; i <= 120; i++) y(i / 60);
    for (const v of ["1.5", "2", "2.5", "3"]) p.retune(src.replace("y' = 1", "y' = " + v));
    close(y(2), 7, 1e-6, "right after the change");
    close(y(3), 10, 1e-6, "a second later");
    // A different starting value restarts it.
    p.retune(src.replace("flow 5 { y' = 1", "flow 9 { y' = 3"));
    close(y(3), 9, 1e-6, "begun again");
  }
});
test("winding back and changing the equation", () => {
  const src = "y = flow 0 { y' = 1 }\ndot((0, y))";
  const p = compile(src);
  const y = (t) => ((p.R.clock = t), flatten(p.frame())[0].p[1]);
  for (let t = 0; t <= 5; t += 0.5) y(t);
  close(y(2), 2, 1e-6, "wound back to 2");
  assert.ok(p.retune(src.replace("y' = 1", "y' = 3")));
  close(y(4), 2 + 3 * 2, 1e-6, "two seconds later, under the new law");
  close(y(1), 1, 1e-6, "what came before is as it was");
});

// Runs a program frame by frame, as a page does, and returns the first line that it draws.
function line(src, t) {
  const p = compile(src);
  p.frame();
  for (let k = 1; k <= 60 * t; k++) (p.R.clock = k / 60), p.frame();
  return flatten(p.frame()).find((m) => m.m === "path").pts;
}
test("a trail with a function of the time since each moment", () => {
  const law = "y = flow 2 {\n  y'' = -10\n  when y == 0 => y' = -y'\n}\n",
    drop = "drop(v) = flow (y: 0, y': v) { y'' = -10 }\n",
    many = "xs = flow [(at: k, v: 1) for k in 1..3] { at' = v; v' = -at }\n",
    old = (what) => `t = 0..\ntrail((t, ${what}), 3s).at(-t, 0)`,
    now = (what) => `trail(ago => (-ago / 1s, ${what}), 3s)`;
  for (const [name, a, b] of [
    ["a flow", law + old("y"), law + now("y")],
    ["a flow from a function", drop + old("drop(5).y"), drop + now("drop(5).y")],
    ["a dial", old("sin(3t)"), "t = 0..\n" + now("sin(3t)")],
    ["a sum over many", many + old("sum(x.at for x in xs)"), many + now("sum(x.at for x in xs)")],
    ["a loop with ago in it", many + now("(ago / 1s) * sum(x.at for x in xs)"), many + now("sum(x.at * (ago / 1s) for x in xs)")],
    ["a block with names", many + now("3 * (ago / 1s) + sum(x.at for x in xs)"), many + "trail(ago => { ys = [x.at + ago / 1s for x in xs]; (-ago / 1s, sum(ys)) }, 3s)"],
    ["handed to a function", law + now("y"), law + "past(h) = trail(ago => (-ago / 1s, h), 3s)\npast(y)"],
    ["a function with a name", law + now("y"), law + "past(ago) = (-ago / 1s, y)\ntrail(past, 3s)"],
  ]) {
    const [p, q] = [line(a, 4), line(b, 4)];
    assert.equal(p.length, q.length, name);
    p.forEach((v, i) => assert.ok(Math.hypot(v[0] - q[i][0], v[1] - q[i][1]) < 1e-9, `${name}: ${v} and ${q[i]}`));
  }
});
test("traffic jams depend on the reaction time", () => {
  const src = Object.fromEntries(programs()).traffic;
  const speeds = (late, t) => {
    const p = compile(src.split("for c in cars")[0].replace("late = 1s", `late = ${late}`) + '"{min(c.v for c in cars) / 1m * 1s} {max(c.v for c in cars) / 1m * 1s}"');
    p.frame();
    p.R.clock = t;
    return flatten(p.frame()).find((m) => m.m === "text").s.match(/[\d.]+/g).map(Number);
  };
  const [slow, fast] = speeds("1s", 40),
    [a, b] = speeds("0.3s", 40);
  assert.ok(slow < 0.3 && fast > 8, `${slow} to ${fast} m/s`);
  assert.ok(b - a < 0.05, `${a} to ${b} m/s`);
});
