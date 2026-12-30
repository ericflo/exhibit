// The numbers that a flow computes, from slow to very fast ones, in a program and in the pixels of a painting.
import test from "node:test";
import assert from "node:assert/strict";
import { ask } from "../src/lang/ask.js";
import { Flow, ROUNDS } from "../src/lang/flows.js";
import { Painting } from "../src/stage/painter.js";
import { lens } from "../src/stage/ray.js";
import { Soft } from "../src/stage/soft.js";
import { Stage } from "../src/stage/stage.js";
import { story } from "../src/site/hero.js";
import { compile, flatten, programs, wrong } from "./help.mjs";

const { PI, E, abs, cos, sin, exp, sqrt, max } = Math;
// The value of a plain number, without rounding.
const value = (src, expr) => flatten(compile(`${src}\ndot((${expr}, 0))`).frame()).at(-1).p[0];
const close = (got, want, by, what) => assert.ok(abs(got - want) <= by || got === want, `${what}: ${got}, should be ${want}`);

// A stage without a canvas, as the command line tool uses it.
const stage = (program) => Object.assign(Object.create(Stage.prototype), { theme: { ink: [0, 0, 0, 1], paper: [1, 1, 1, 1] }, pad: 0.08, scale: 1, w: 960, h: 540, dpr: 1, program, paintings: new Map(), words: new Map(), cam: new Stage.Camera(), box: null });

test("looking for a view leaves the program as it is", () => {
  const all = { ...Object.fromEntries(programs()), bounce: "g = 5..10 in 3s\nb = flow (y: 2, y': 0) {\n  y'' = -g\n  when y == 0 => y' = -0.8y'\n}\ndot((mouse.x, b.y))" };
  all.swarm = "b(i) = flow (y: 2, y': i / 100) { y'' = -9; when y == 0 => y' = -0.8y' }\ntrail((i, b(i).y), 0.3s) for i in 1..150";
  for (const name of ["throws", "traffic", "bounce", "stars", "swarm"]) {
    // The same program twice. One of them looks for its view between the frames, a part at a time.
    const [a, b] = [0, 1].map(() => compile(all[name])),
      s = stage(b); // (a graph keeps the largest range it has seen, so it isn't in this list)
    let parts = 0;
    for (let i = 0; i < 25; i++) {
      const [p, q] = [a, b].map((p) => {
        p.R.clock = i / 59.3;
        p.R.mouse = [0.3 + 0.01 * i, 0.4];
        return JSON.stringify(flatten(p.frame()));
      });
      assert.ok(p === q, `${name}: frame ${i} is another one after ${parts} parts of the search`);
      if (!i) s.refit(true, 0);
      for (let k = 0; k < 9 && s.search; k++, parts++) if (s.search.next().done) s.search = null;
    }
    assert.ok(parts > 1, `${name} has nothing to search`);
  }
});
// The search for a view stops after a time, and how far it gets until then depends on the machine. In here it isn't stopped.
const patient = (f) => {
  const { now } = performance;
  performance.now = () => 0;
  try {
    return f();
  } finally {
    performance.now = now;
  }
};
test("a view that was found in parts is the same as one that was found at once", () => {
  const src = "h = 1..3 in 4s\nb = flow (y: 5, y': 0) {\n  y'' = -10\n  when y == 0 => y' = -0.8y'\n}\ndot((h, b.y))\nline((0, 0), (h, 0))";
  const [whole, parts] = [0, 1].map(() => (compile(src).frame(), stage(compile(src))));
  patient(() => {
    whole.refit(true, Infinity);
    parts.refit(true, 0);
    while (parts.search) parts.seek(0);
  });
  assert.deepEqual(parts.goal, whole.goal);
  assert.ok(parts.goal[2] >= 3 && parts.goal[3] >= 5, String(parts.goal));
});
test("if one line makes hundreds of flows, some of them are enough to find the view", () => {
  const src = "b(i) = flow (y: 1, y': i / 100) { y'' = -1 }\ndot((i / 100, b(i).y)) for i in 1..400",
    p = compile(src);
  p.frame();
  const s = stage(p);
  patient(() => s.refit(true, Infinity));
  // The last one starts with a speed of 4 and gets to a height of 9, and the first ones fall.
  assert.ok(s.goal[3] > 8.99 && s.goal[1] < -6, String(s.goal));
  const far = [...p.R.flows.values()].filter((f) => f.count > 60);
  assert.ok(far.length >= 40 && far.length < 60, `${far.length} of 400 were followed`);
  // All of them go on from where they are.
  p.R.clock = 1;
  const [first, last] = [flatten(p.frame())[0], flatten(p.frame()).at(-1)];
  close(first.p[1], 0.51, 1e-6, "the first one after a second");
  close(last.p[1], 4.5, 1e-6, "the last one after a second");
});
test("a moment that is asked for many times is computed once", () => {
  // The curve reads w at 500 places. The steps of w are short here, because its equation is stiff.
  const p = compile("w = flow (v: 1, t: 1) { v' = 40 - 90v; t' = 0 }\ncurve(t => (t, w.v * t), 0..w.t)");
  let runs = 0;
  const { step } = Flow.prototype;
  Flow.prototype.step = function (h) {
    runs++;
    return step.call(this, h);
  };
  try {
    p.frame();
    for (let i = 1; i <= 20; i++) (p.R.clock = i / 59.3), p.frame();
  } finally {
    Flow.prototype.step = step;
  }
  assert.ok(runs < 400, `${runs} steps for 20 frames`);
});
test("fast and slow flows", () => {
  const T = [
    ["v = flow 5m { v' = -v / 1ms }", "v(5ms) / 1m", 5 * exp(-5), 1e-5],
    ["v = flow 5m { v' = -v / 1ms }", "v(1s) / 1m", 0, 1e-9],
    ["tea = flow 90 { tea' = -tea / 3600 }", "tea(3600)", 90 / E, 1e-3],
    ["leak = flow 90kg { leak' = -leak / 1day }", "leak(3day) / 1kg", 90 * exp(-3), 1e-3],
    ["p = flow (x: 1, y: 0) {\n  x' = 300y\n  y' = -300x\n}", "|(p(10).x, p(10).y)|", 1, 1e-3],
    ["x = flow (x: 0, t: 0) { x' = cos(3000t); t' = 1 }", "3000 * x(1).x", sin(3000), 1e-2],
    // One of the two speeds is a million times the other one.
    ["x = flow (x: 1, y: 0) { x' = -1000000 * (x - y); y' = 1 }", "x(2).x", 2, 1e-4],
    ["T = flow 15 { T' = if T < 20 then 2 else -3 }", "T(10)", 20, 0.05],
    ["o = flow (at: (1, 0), at': (0, 0.05)) { at'' = -at / |at|³ }", "|o(20).at'|² / 2 - 1 / |o(20).at|", 0.05 ** 2 / 2 - 1, 5e-3],
  ];
  for (const [src, q, want, by] of T) close(value(src, q), want, by, `${q} in ${src}`);
});
test("random flows with known solutions", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 240; i++) {
    const w = +(10 ** (5 * rnd() - 1)).toPrecision(3), // a tenth to ten thousand a second
      t = +(10 ** (3 * rnd() - 2)).toPrecision(3), // from 10 ms to 10 s
      a = +(0.5 + rnd()).toPrecision(3),
      z = +(w / 5).toPrecision(3),
      r = sqrt(w * w - z * z),
      T = +Math.min(t, 0.9 / (w * a)).toPrecision(12);
    if (w * t > 1000) continue;
    const [src, q, want, size] = [
      [`x = flow ${a} { x' = -${w}x }`, `x(${t})`, a * exp(-w * t), a],
      [`x = flow ${a} { x'' = -${w}² * x }`, `x(${t})`, a * cos(w * t), a],
      [`x = flow ${a} { x'' = -${w}² * x - 2 * ${z} * x' }`, `x(${t})`, a * exp(-z * t) * (cos(r * t) + (z / r) * sin(r * t)), a],
      [`x = flow 0.01 { x' = ${w} * x * (1 - x) }`, `x(${t})`, 1 / (1 + 99 * exp(-w * t)), 1],
      [`x = flow (x: 0, s: 0) { x' = cos(${w} * s); s' = 1 }`, `x(${t}).x`, sin(w * t) / w, 1 / w],
      [`p = flow (at: (${a}, 0)) { at' = ${w} * (-at.y, at.x) }`, `p(${t}).at.x`, a * cos(w * t), a],
      [`x = flow ${a} { x' = ${w} * x² }`, `x(${T})`, a / (1 - w * a * T), a / (1 - w * a * T) ** 2],
      [`x = flow ${a} { x' = -${w} * √x }`, `x(${t})`, max(0, sqrt(a) - (w * t) / 2) ** 2, a],
    ][i % 8];
    close(value(src, q), want, 2e-3 * size, `${q} in ${src}`);
  }
});
test("where an equation has no value any more, the flow stays", () => {
  const tank = "tank = flow (h: 1, t: 0) { h' = -√h; t' = 1 }";
  close(value(tank, "tank(1).h"), 0.25, 1e-5, "half full");
  close(value(tank, "tank(5).h"), 0, 1e-6, "empty");
  close(value(tank, "tank(5).t"), 5, 1e-9, "the time goes on");
  close(value("x = flow 1 { x' = x² }", "x(0.9)"), 10, 1e-2, "before it runs away");
  assert.match(flatten(compile("x = flow 1 { x' = x² }\n\"{x(2)}\"").frame()).at(-1).s, /∞/);
  close(value("x = flow 1 { x' = 0/0 }", "x(2)"), 1, 0, "0/0 from the start");
});
test("a flow that is too fast to compute says so", () => {
  const around = (w) => `x = flow (x: 0, y: 1) { x' = ${w}y; y' = -${w}x }\n"{x(5).x}"`;
  for (const src of [around(1e7), around(1e9), "x = flow 1 { x' = -1000000000000x }\n\"{x(5)}\""]) assert.equal(wrong(src)?.message, "This flow changes too fast to be computed this far.", src);
});
test("“when” acts once, when its condition becomes true", () => {
  const T = [
    ["x' = 1\n  when x > 1 => n += 1", "x: 0", 1],
    ["x' = 1\n  when x > 1 => n += 1", "x: 2", 1], // already true at the start
    ["x' = 1\n  when x == 1 => x = 5\n  when x > 3 => n += 1", "x: 0", 1], // made true by a jump
    ["x' = 1\n  when x >= 1 => n += 1\n  when x == 1.5 => x = 0", "x: 0", 3], // three times above 1 in four seconds
    ["x' = 1\n  when x > 0.5 and x < 0.6 => n += 1\n  when x == 1.25 => x = 0", "x: 0", 3],
  ];
  for (const [body, x, want] of T) assert.equal(value(`p = flow (${x}, n: 0) {\n  ${body}\n}`, "p(4).n"), want, `${x}; ${body}`);
});
test("a derivative through a flow with an event", () => {
  // Thrown upward at v, it lands after 2v/10 seconds.
  const src = "land(v) = flow (y: 0, y': v, k: 0) {\n  y'' = -10\n  k' = 1\n  when y < 0 => stop k\n}";
  close(value(src, "land(7)"), 1.4, 1e-6, "seconds in the air");
  close(value(src, "∇land(7)"), 0.2, 1e-4, "more seconds for each unit of speed");
  close(value("f(k) = flow 90 { x' = -k * x }\n".replace("x'", "f'").replace("* x", "* f"), "∇(k => f(k)(1))(1000)"), 0, 1e-9, "a fast flow");
});

// ---- in a pixel
const soft = new Soft();
function pixels(src, w = 8, h = 4) {
  const p = compile(src);
  p.R.aspect = w / h;
  const mark = flatten(p.frame()).find((m) => m.m === "gpu"),
    P = new Painting(p, mark.shader, soft),
    to = soft.target(w, h);
  P.look(mark, p.R, to);
  const seen = Array.from(soft.read(to, 0, 0, w, h));
  soft.free(to);
  return { seen, asked: ask(p, mark.i, [[0.125, 0.125]]).result };
}
test("a flow in a pixel ends where it should", () => {
  const T = [
    // A fall from 1 m, whether it stops at the floor or below it.
    ["f(p) = flow (y: 1, y': 0, k: 0) {\n  y'' = -10\n  k' = 1\n  when y == 0 => stop k\n}", sqrt(0.2)],
    ["f(p) = flow (y: 1, y': 0, k: 0) {\n  y'' = -10\n  k' = 1\n  when y < 0 => stop k\n}", sqrt(0.2)],
    // The first of two events counts, however long the steps are.
    ["f(p) = flow (x: 0) {\n  x' = 1\n  when x > 2000 => stop 0.9\n  when x == 1000 => stop 0.3\n}", 0.3],
    ["f(p) = flow (x: 0, n: 0) {\n  x' = 1\n  when x > 1 => n += 1\n  when x > 5 => stop n / 10\n}", 0.1],
    ["f(p) = flow (x: 1) {\n  x' = -1000x\n  when x < 0.01 => stop x\n}", 0.01],
    ["f(p) = flow (x: 0, k: 0) {\n  x' = cos(k)\n  k' = 1\n  when k > 100 => stop 1 + x\n}", 1 + sin(100)],
    ["f(p) = flow (x: 1, y: 0) {\n  x' = 20y\n  y' = -20x\n  when x < -0.999 => stop 1 + y\n}", 1 - sqrt(1 - 0.999 ** 2)],
    // Very large and very small distances
    ["f(p) = flow (at: (10000000, 0), at': (0, 1)) {\n  at'' = (0, 0)\n  when at.y > 1000000 => stop 0.5\n}", 0.5],
    ["f(p) = flow (at: (0.00001, 0), at': (-1, 0), k: 0) {\n  at'' = (0, 0)\n  k' = 1\n  when at.x < 0 => stop 10000k\n}", 0.1],
    // It never gets to 3, so it ends with the first "stop".
    ["f(p) = flow (x: 1, x': 0) {\n  x'' = -x\n  when x > 3 => stop 0.25\n}", 0.25],
  ];
  for (const [src, want] of T) {
    const { seen, asked } = pixels(`${src}\npaint(p => rgb(f(p), 0, 0))`);
    for (const [who, got] of [["the shader", seen[0]], ["the explanation", asked[0]]]) close(got, want, 2e-3, `${who}: ${src}`);
  }
});
test("a path with many events in a pixel", () => {
  // Six bounces between two walls, each of which counts.
  const src = "f(p) = flow (at: (0, 0), n: 0) {\n  at' = (cos(PI2 * at.y), 1)\n  when at.y == 1 => n += 1\n  when at.y == 2 => n += 10\n  when at.y > 3 => stop n / 20\n}\nPI2 = 0.5\npaint(p => rgb(f(p), 0, 0))";
  const { seen, asked } = pixels(src);
  close(seen[0], 11 / 20, 1e-6, "the shader");
  close(asked[0], 11 / 20, 1e-6, "the explanation");
});
test("a pixel without a value is black and doesn't spread", () => {
  const { seen } = pixels("paint(p => if p.x < 0 then rgb(0.5, 0.5, 0.5) * √(p.x) else #white)", 8, 4);
  assert.ok(seen.every(Number.isFinite));
  assert.deepEqual(seen.slice(0, 3), [0, 0, 0]);
  assert.ok(seen.slice(28, 31).every((x) => x > 0.9));
});
// A camera or a pose can be a record of thirty values, and compilers are slow with loops that copy it each time.
test("a loop in a shader assigns only the inputs that change", () => {
  const { lines } = compile("f(c, n, s) = if n == 0 then s else f(c, n - 1, s + c.wide * c.tall / n)\npaint(p => rgb(f((wide: |p.x|, tall: |p.y|), 6, 0), 0, 0))").shaders[0];
  const start = lines.findIndex((l) => l.startsWith("for (")),
    inputs = lines.slice(0, start).flatMap((l) => l.match(/^(_\w+) = /)?.[1] ?? []),
    changed = inputs.filter((x) => lines.slice(start, lines.indexOf("continue;")).some((l) => l.startsWith(x + " = ")));
  assert.deepEqual([inputs.length, changed.length], [4, 2], lines.join("\n")); // c.wide, c.tall, n and s, of which the last two change
});
test("the explanation of a pixel gives the color in the picture", () => {
  let count = 0;
  const [w, h] = [96, 54];
  for (const [name, src] of programs()) {
    const p = compile(src);
    p.R.aspect = w / h;
    p.frame();
    p.R.clock = 2;
    const mark = flatten(p.frame()).find((m) => m.m === "gpu");
    if (!mark || !p.shaders[mark.shader].lines.some((l) => l.includes(`< ${ROUNDS};`))) continue;
    count++;
    const P = new Painting(p, mark.shader, soft),
      to = soft.target(w, h);
    P.look(mark, p.R, to);
    const seen = soft.read(to, 0, 0, w, h),
      { cam } = mark,
      eye = cam && lens(cam.from, cam.to, cam.zoom, w, h);
    let off = 0;
    for (let k = 0; k < 60; k++) {
      const [i, j] = [0.754877, 0.56984].map((x, n) => Math.floor(((k * x) % 1) * [w, h][n]));
      const at = cam ? [cam.from, eye.look(i + 0.5, h - j - 0.5)] : [[(2 * i + 1 - w) / h, (2 * j + 1) / h - 1]];
      const { result } = ask(p, mark.i, at);
      if ([0, 1, 2].some((c) => abs(Math.min(1, result[c]) - Math.min(1, seen[4 * (j * w + i) + c])) > 0.02)) off++;
    }
    assert.ok(off <= 1, `${name}: ${off} of 60 pixels are different`);
  }
  assert.ok(count >= 5, `only ${count} programs`);
});

test("the path of a ray says where its light comes from", () => {
  const p = compile(programs().find(([name]) => name === "hole")[1]);
  p.frame();
  const gravity = [...p.dials.values()].find((d) => d.name === "gravity").id;
  const seen = (k, x, y) => {
    p.R.hold(gravity, k);
    const { i, cam } = flatten(p.frame()).find((m) => m.m === "gpu"),
      a = ask(p, i, [cam.from, lens(cam.from, cam.to, cam.zoom, 1280, 800).look(640 + 800 * x, 400 - 800 * y)]);
    // The colors that are gained at the events add up to the color of the pixel.
    const sum = a.journey.marks.reduce((s, m) => s.map((v, c) => v + (m.color?.[c] ?? 0)), [0, 0, 0]);
    sum.forEach((v, c) => close(v, a.result[c], 0.02, `color ${c} with gravity ${k} at (${x}, ${y})`));
    return story(a.journey).join(" ");
  };
  assert.match(seen(1, 0, 0.24), /^This light comes from the back of the disk\. Gravity bent it by \d+° as it passed over the hole\.$/);
  assert.match(seen(1, 0.3, -0.05), /^This light comes from gas in front of the hole\. Gravity bent it by \d+° on the way to the camera\.$/);
  assert.match(seen(1, 0.05, 0.03), /^This is the shadow of the hole\./);
  assert.match(seen(0, 0, 0.24), /^This is the sky behind the hole\. The path misses the gas\. Gravity didn’t bend it on the way to the camera\.$/);
  assert.match(seen(0, 0.3, -0.05), /^This light comes from gas in front of the hole\. Gravity didn’t bend it/);
});

// ---- a field, where the equation also depends on the neighbors
function field(src, seconds, points) {
  const p = compile(src);
  p.R.aspect = 1;
  const mark = () => flatten(p.frame()).find((m) => m.m === "gpu");
  mark();
  const P = new Painting(p, mark().shader, soft);
  for (let i = 1; i <= 60 * seconds; i++) (p.R.clock = i / 60), P.flow(mark(), p.R, 1, 1 / 60);
  return points.map((q) => P.peek("g", q, 1)[0]);
}
const spots = [[0, 0], [0.1, 0], [0.2, 0.1], [0.4, -0.2]];
const agree = (got, want, by, what) => got.forEach((x, i) => close(x, want[i], by, `${what} at (${spots[i]})`));
test("a rate of change in a field is per second", () => {
  agree(field("g(p) = flow 0 { g' = 1 + 0 * lap(g) }\npaint(p => rgb(g(p), 0, 0))", 0.5, spots), [0.5, 0.5, 0.5, 0.5], 1e-4, "one unit a second");
  agree(field("g(p) = flow 0 { g' = 1 + 0 * lap(g) }.speed(3)\npaint(p => rgb(g(p), 0, 0))", 0.2, spots), [0.6, 0.6, 0.6, 0.6], 1e-4, "three units a second");
});
test("heat spreads as the heat equation says", () => {
  const D = 0.02,
    k = 60,
    t0 = 1 / (4 * D * k),
    t = 0.2;
  agree(field(`g(p) = flow (exp(-${k}|p|²)) { g' = lap(g) * ${D} }\npaint(p => rgb(g(p), 0, 0))`, t, spots), spots.map(([x, y]) => (t0 / (t + t0)) * exp(-(x * x + y * y) / (4 * D * (t + t0)))), 2e-3, "heat");
});
test("a wave moves with the speed in its equation", () => {
  for (const c of [1, 3]) agree(field(`g(p) = flow (cos(360° * p.x)) { g'' = ${c * c}lap(g) }\npaint(p => rgb(g(p), 0, 0))`, 0.4, spots), spots.map(([x]) => cos(2 * PI * x) * cos(2 * PI * c * 0.4)), 0.02, `speed ${c}`);
});
test("a field that can't be computed says why", () => {
  const T = [
    ["g' = lap(g)", "", "This field spreads too fast to be computed.", "The number that lap is multiplied by can be 0.036 at most, and here it is 1. Divide it by 30."],
    ["g' = lap(g) / 20", ".speed(3)", "This field spreads too fast to be computed.", "At this speed, the number that lap is multiplied by can be 0.012 at most, and here it is 0.05. Divide it by 5."],
    ["g'' = 400lap(g)", "", "This field spreads too fast to be computed.", "The number that lap is multiplied by can be 140 at most, and here it is 400. Divide it by 3."],
    ["g' = lap(g) / 100 - 20000 * g", "", "This field changes too fast to be computed.", "Slow it down with .speed, or make the numbers in the equation smaller."],
    ["g' = -lap(g) / 100", "", "Here g moves away from the average of its neighbors, so every small difference grows.", "Check the sign in front of lap."],
  ];
  for (const [eq, speed, message, hint] of T) assert.deepEqual(wrong(`g(p) = flow 1 { ${eq} }${speed}\npaint(p => rgb(g(p), 0, 0))`), { message, hint, at: "lap(g)" }, eq);
});
