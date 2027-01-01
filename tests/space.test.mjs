// Pictures in space: what a camera sees, solids and their shades, and which of them hide others.
import test from "node:test";
import assert from "node:assert/strict";
import { bounds, leaves } from "../src/lang/run.js";
import { camera, sight, spot } from "../src/lang/space.js";
import { Grab } from "../src/stage/grab.js";
import { lens } from "../src/stage/ray.js";
import { picture } from "../src/node/picture.js";
import { compile, film, flatten, marks, near, says, wrong } from "./help.mjs";

const { abs, cos, hypot, sin, sqrt, PI } = Math;
const seen = (body, eye, t, defs = "") => leaves(marks(`${defs}\n{\n${body}\n}.seen(${eye})`, t));
const size = (m) => (([a, b, c, d]) => [c - a, d - b])(bounds([m]));
const close = (a, b, by = 1e-6) => assert.ok(a.length === b.length && a.every((v, i) => near(v, b[i], by)), `${a.map((v) => v.toFixed(4))} instead of ${b.map((v) => v.toFixed(4))}`);
const dots = (list) => list.filter((m) => m.m === "dot").map((m) => m.p);
// The color that a picture has at a point in space, as a camera sees it. The program is drawn in a square from −1 to 1.
const colors = (src, eye, W = 400) => {
  const { canvas } = picture(compile(`frame(2, 2)\npaper(#000000)\n${src}`), { width: W, height: W }),
    E = camera({ to: [0, 0, 0], zoom: 1, ...eye }),
    at = (x, y) => (([i, j]) => [0, 1, 2].map((c) => canvas.px[3 * (j * W + i) + c]))([(W / 2) * (1 + x), (W / 2) * (1 - y)].map(Math.floor));
  return Object.assign((q) => at(...spot(E, q)), { at, E, W });
};
// How far a place in the picture is from the nearest edge of a shape
const rim = ({ pts, cuts = [] }, x, y) => {
  const ends = [...cuts, pts.length];
  return Math.min(...ends.flatMap((end, k) => pts.slice(k && ends[k - 1], end).map(([a, b], i, all) => {
    const [c, d] = all.at(i - 1),
      t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)));
    return hypot(x - a - t * (c - a), y - b - t * (d - b));
  })));
};

test("a camera sees points where they are", () => {
  // From 8 away, the square from −1 to 1 of the picture is 2 * 8 / 2.4 wide.
  close(dots(seen("dot((1, 0, 0))", "from: (0, -8, 0)"))[0], [0.3, 0]);
  close(dots(seen("dot((0, 0, 1))", "from: (0, -8, 0)"))[0], [0, 0.3]);
  close(dots(seen("dot((1, 4, 0))", "from: (0, -8, 0)"))[0], [0.2, 0]);
  close(dots(seen("dot((1, 0, 0))", "from: (0, -8, 0), zoom: 2"))[0], [0.6, 0]);
  close(dots(seen("dot((1, 0, 0))", "from: (0, 8, 0)"))[0], [-0.3, 0], 1e-9);
  close(dots(seen("dot((1, 2, 3))", "from: (-4, 1, 9), to: (1, 2, 3)"))[0], [0, 0], 1e-9);
  // From above, y points up in the picture as it does on a flat one.
  close(dots(seen("dot((0, 1, 0))", "from: (0, 0, 8)"))[0], [0, 0.3]);
  // In a frame, the square is as wide as the smaller side of it.
  close(dots(marks("frame(1080, 1350)\ndot((1, 0, 0)).seen(from: (0, -8, 0))"))[0], [162, 0]);
  // What is behind the camera isn't drawn.
  assert.equal(seen("dot((0, -9, 0))\ncircle(1).at(0, -12)", "from: (0, -8, 0)").length, 0);
  assert.equal(seen("dot((0, 0, 0))", "from: (0, 0, 0)").length, 0);
});
test("a view, a camera with a name and a point agree", () => {
  const eye = { from: [3, -7, 4], to: [0.5, 1, 0.3], zoom: 1.4 },
    E = camera(eye),
    text = "(from: (3, -7, 4), to: (0.5, 1, 0.3), zoom: 1.4)";
  for (const q of [[0, 0, 0], [1, 2, 0.5], [-2, 1, 3], [4, 9, -1]]) {
    const at = spot(E, q).slice(0, 2),
      point = says(`eye = ${text}\np = (${q}).seen(eye)\n"{p.x as 0.0000} {p.y as 0.0000}"`).split(" ").map((v) => +v.replace("−", "-"));
    close(point, at, 6e-5);
    close(dots(seen(`dot((${q}))`, "eye", 0, `eye = ${text}`))[0], at);
    // The direction that a view has at this place leads to the point.
    const L = lens(eye.from, eye.to, eye.zoom, 2, 2),
      way = L.look(...L.to(q)),
      to = q.map((v, i) => v - eye.from[i]);
    close(way, to.map((v) => v / hypot(...to)));
  }
  const cam = (src) => (({ from, to, zoom }) => [from, to, zoom])(marks(src).find((m) => m.cam).cam),
    world = "world(eye, look) = stars(look)\n";
  assert.deepEqual(cam(`${world}view(world, ${text})`), cam(`${world}view(world, from: (3, -7, 4), to: (0.5, 1, 0.3), zoom: 1.4)`));
});
test("a picture lies on the ground, and it can be raised, tilted and turned to the reader", () => {
  const all = (body) => flatten(compile(body).frame(), undefined, undefined),
    box = (body) => {
      // the smallest and the largest x, y and z of a picture
      const { all } = sight(compile(body).frame(), { yaw: 0, pitch: 0 }),
        pts = all.flatMap((x) => (x.pts ?? [x.p]).map((p) => (([x1, y1, z1 = 0], A) => (A ? [0, 1, 2].map((i) => A[i] * x1 + A[3 + i] * y1 + A[6 + i] * z1 + A[9 + i]) : [x1, y1, z1]))(p, x.plane)));
      return [0, 1, 2].flatMap((i) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))]);
    };
  assert.ok(all("square(2)").length);
  close(box("square(2).at(0, 0, 1)"), [-1, 1, -1, 1, 1, 1]);
  close(box("p = (3, 1)\nsquare(2).at(p, 1)"), [2, 4, 0, 2, 1, 1]);
  close(box("square(2).raised(3)"), [-1, 1, -1, 1, 0, 3]);
  close(box("square(2).raised(-3)"), [-1, 1, -1, 1, -3, 0]);
  close(box("square(2).raised(3).scale(2)"), [-2, 2, -2, 2, 0, 6]);
  close(box("square(2).raised(3).at(0, 0, 1).raised(1)"), [-1, 1, -1, 1, 1, 5]);
  close(box("square(2).tilt(90°)"), [-1, 1, 0, 0, -1, 1], 1e-9);
  close(box("square(2).at(0, 1).tilt(90°).spin(90°)"), [0, 0, -1, 1, 0, 2], 1e-9);
  close(box("line((0, 0), (4, 0)).raised(2)"), [0, 4, 0, 0, 0, 2]);
  close(box("polygon([(0, 0), (1, 0), (0, 1)]).raised(2).tilt(90°)"), [0, 1, -2, 0, 0, 1], 1e-9);
});
test("only the sides of a solid that face the camera are drawn", () => {
  const sides = (body, eye) => seen(body, eye).filter((m) => m.fill).length;
  assert.equal(sides("square(2).raised(1)", "from: (0, -8, 3)"), 2);
  assert.equal(sides("square(2).raised(1)", "from: (4, -8, 3)"), 3);
  assert.equal(sides("square(2).raised(1)", "from: (4, -8, -3)"), 3);
  assert.equal(sides("square(2).raised(1)", "from: (0, 0, 8)"), 1);
  assert.equal(sides("square(2).raised(-1)", "from: (4, -8, 3)"), 3);
  assert.equal(sides("circle(1).raised(1)", "from: (4, -8, 3)"), 2);
  assert.equal(sides("path([(0, 0), (1, 0), (1, 1)]).raised(1)", "from: (4, -8, 3)"), 2);
  // The same shape, drawn in the other direction, and one with a hole, whose inside can be seen from above
  assert.equal(sides("polygon([(0, 0), (0, 1), (1, 1), (1, 0)]).raised(1)", "from: (4, -8, 3)"), 3);
  assert.equal(sides('svg("M0 0H6V6H0ZM2 2V4H4V2Z").fit(6, 6).raised(1)', "from: (0, 0, 40)"), 5);
  // The lines of a solid: 12 edges as one line for the top, one for the bottom and four between them, and for a cylinder the two
  // at the rim of what can be seen.
  const lines = (body) => new Set(seen(body, "from: (4, -8, 3)").map((m) => m.k.split("~")[0])).size;
  assert.equal(lines("square(2).raised(1).outline"), 6);
  assert.equal(lines("circle(1).raised(1).outline"), 4);
});
test("the sides of a solid have different shades, and a black one can be seen too", () => {
  const canvas = (src) => picture(compile(src), { width: 400, height: 400 }).canvas,
    at = (c, x, y) => [0, 1, 2].map((i) => c.px[3 * (y * 400 + x) + i]),
    light = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
  for (const color of ["", " #coral", " #navy", " #black", " #white"]) {
    const eye = "(from: (5, -8, 6), to: (0, 0, 0.5))",
      c = canvas(`frame(2, 2)\nsquare(2).raised(1)${color}.seen(${eye})`),
      E = camera({ from: [5, -8, 6], to: [0, 0, 0.5], zoom: 1 }),
      pixel = (q) => (([x, y]) => at(c, Math.round(200 + 200 * x), Math.round(200 - 200 * y)))(spot(E, q)),
      [front, right, top] = [[0, -1, 0.5], [1, 0, 0.5], [0, 0, 1]].map(pixel);
    assert.ok(abs(light(front) - light(right)) > 0.03, `front and side of${color || " a gray one"}: ${light(front)}, ${light(right)}`);
    if (color !== " #white") assert.ok(light(top) > light(front) + 0.03, `top and front of${color || " a gray one"}: ${light(top)}, ${light(front)}`);
    if (color === " #coral") close(front, [1, 106 / 255, 74 / 255], 0.01);
  }
});

// ---------------------------------------------------------------- what hides what
// Numbers that look random and are always the same
const luck = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
// Solids that don't touch each other. Each has its line in the program, and the distance at which a ray from a point a in the
// direction d meets it.
const KINDS = {
  block(r) {
    const [s, h, w] = [0.5 + r(), 0.3 + 1.2 * r(), Math.round(90 * r())];
    return [`square(${s}).raised(${h}).at(0, 0, ${-h / 2}).spin(${w}°)`, (a, d) => {
      const [c, n] = [cos((w * PI) / 180), sin((w * PI) / 180)],
        turned = ([x, y, z]) => [c * x + n * y, c * y - n * x, z],
        [p, q] = [turned(a), turned(d)];
      let [from, to] = [-Infinity, Infinity];
      [s / 2, s / 2, h / 2].forEach((e, i) => {
        const [u, v] = [(-e - p[i]) / q[i], (e - p[i]) / q[i]].sort((x, y) => x - y);
        (from = Math.max(from, u)), (to = Math.min(to, v));
      });
      return from < to ? from : Infinity;
    }];
  },
  cylinder(r) {
    const [R, h] = [0.25 + 0.5 * r(), 0.3 + 1.2 * r()];
    return [`circle(${R}).raised(${h}).at(0, 0, ${-h / 2})`, (a, d) => {
      const [l, m, n] = [d[0] ** 2 + d[1] ** 2, a[0] * d[0] + a[1] * d[1], a[0] ** 2 + a[1] ** 2 - R * R],
        root = sqrt(m * m - l * n);
      if (!(root >= 0)) return Infinity;
      const [u, v] = [(-h / 2 - a[2]) / d[2], (h / 2 - a[2]) / d[2]].sort((x, y) => x - y),
        [from, to] = [Math.max((-m - root) / l, u), Math.min((-m + root) / l, v)];
      return from < to ? from : Infinity;
    }];
  },
  // A part of a cylinder, which has a round side and two flat ones
  slice(r) {
    const [R, h, w] = [0.4 + 0.4 * r(), 0.3 + 1.2 * r(), Math.round(60 + 270 * r())];
    return [`sector(${R}, 0°, ${w}°).raised(${h}).at(0, 0, ${-h / 2})`, (a, d) => {
      const [l, m, n] = [d[0] ** 2 + d[1] ** 2, a[0] * d[0] + a[1] * d[1], a[0] ** 2 + a[1] ** 2 - R * R],
        root = sqrt(m * m - l * n);
      if (!(root >= 0)) return Infinity;
      const [u, v] = [(-h / 2 - a[2]) / d[2], (h / 2 - a[2]) / d[2]].sort((x, y) => x - y);
      // Between two angles that are at most half a turn apart
      const part = (s, e) => {
        let [from, to] = [Math.max((-m - root) / l, u), Math.min((-m + root) / l, v)];
        for (const [x, y] of [[-sin(s), cos(s)], [sin(e), -cos(e)]]) {
          const [at, by] = [a[0] * x + a[1] * y, d[0] * x + d[1] * y];
          by > 0 ? (from = Math.max(from, -at / by)) : (to = Math.min(to, -at / by));
        }
        return from < to ? from : Infinity;
      };
      const all = (w * PI) / 180;
      return Math.min(part(0, Math.min(all, PI)), all > PI ? part(PI, all) : Infinity);
    }];
  },
  ball(r) {
    const R = 0.3 + 0.6 * r();
    // It is drawn as a circle, while its real outline is an ellipse at the edges of a picture. by makes it larger or smaller.
    return [`ball(${R})`, (a, d, by = 1) => {
      const m = a.reduce((s, v, i) => s + v * d[i], 0),
        root = sqrt(m * m - a.reduce((s, v) => s + v * v, 0) + (by * R) ** 2);
      return root >= 0 ? -m - root : Infinity;
    }];
  },
  plate(r) {
    const [s, w] = [0.8 + 0.6 * r(), Math.round(180 * r())];
    return [`square(${s}).tilt(${w}°)`, (a, d) => {
      const [c, n] = [cos((w * PI) / 180), sin((w * PI) / 180)],
        k = -(a[2] * c - a[1] * n) / (d[2] * c - d[1] * n),
        [x, y, z] = a.map((v, i) => v + k * d[i]);
      return k > 0 && abs(x) < s / 2 && abs(y * c + z * n) < s / 2 ? k : Infinity;
    }];
  },
  // A round bar, whose ends are halves of balls
  bar(r) {
    const R = 0.08 + 0.2 * r(),
      end = [r(), r(), r()].map((v) => 1.4 * (v - 0.5)),
      mul = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    return [`line((${end.map((v) => -v)}), (${end})).tube(${R})`, (a, d, by = 1) => {
      const way = end.map((v) => 2 * v),
        from = a.map((v, i) => v + end[i]),
        [l, m, n] = [mul(way, way), mul(way, d), mul(way, from)],
        [p, q] = [l - m * m, l * mul(d, from) - n * m],
        root = sqrt(q * q - p * (l * mul(from, from) - n * n - (by * R) ** 2 * l)),
        k = (-q - root) / p,
        at = n + k * m;
      if (!(root >= 0)) return Infinity;
      if (at > 0 && at < l) return k;
      const o = at <= 0 ? from : a.map((v, i) => v - end[i]),
        h = mul(d, o),
        side = sqrt(h * h - mul(o, o) + (by * R) ** 2);
      return side >= 0 ? -h - side : Infinity;
    }];
  },
};
// The floor under the solids
const FLOOR = { line: "square(24).at(0, 0, -1.6)", at: [0, 0, -1.6], by: 0, meets: (a, d) => (([x, y, k]) => (k > 0 && abs(x) < 12 && abs(y) < 12 ? k : Infinity))(((k) => [a[0] + k * d[0], a[1] + k * d[1], k])(-a[2] / d[2])) };
const inside = ({ pts, cuts = [] }, x, y) => {
  let c = false;
  const ends = [...cuts, pts.length];
  ends.forEach((end, k) => {
    const from = k ? ends[k - 1] : 0;
    for (let i = from, j = end - 1; i < end; j = i++) if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
  });
  return c;
};
test("near things hide the ones behind them, from everywhere and in any order of the lines", () => {
  let looked = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const r = luck(seed),
      solids = [];
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [0, 1]) if (r() < 0.75) {
      const at = [x, y, z].map((v) => 2.1 * v + 0.3 * (r() - 0.5)),
        [line, meets] = Object.values(KINDS)[Math.floor(Object.keys(KINDS).length * r())](r);
      solids.push({ line: `${line}.at(${at})`, at, meets, by: r() });
    }
    if (seed % 2) solids.push({ ...FLOOR, by: r() });
    solids.sort((a, b) => a.by - b.by);
    const w = 2 * PI * r(),
      from = [9 * cos(w), 9 * sin(w), 12 * (r() - 0.3)],
      E = camera({ from, to: [0, 0, 1], zoom: 1 }),
      all = seen(solids.map((s) => s.line).join("\n"), `from: (${from}), to: (0, 0, 1)`),
      ids = [...new Set(all.map((m) => m.i))].sort((a, b) => a - b),
      // Which solid is the first one that light from the camera meets there
      first = (x, y, by) => {
        const way = E.ahead.map((v, i) => E.k * v + x * E.right[i] + y * E.up[i]),
          l = hypot(...way),
          far = solids.map((s) => s.meets(from.map((v, i) => v - s.at[i]), way.map((v) => v / l), by)),
          least = Math.min(...far);
        return least === Infinity ? -1 : far.indexOf(least);
      };
    // A solid that nobody can see at all has no mark, and that isn't expected here.
    assert.ok(ids.length >= solids.length - 1, `${ids.length} of ${solids.length} solids are drawn`);
    if (ids.length < solids.length) continue;
    for (let n = 0; n < 500; n++) {
      const [x, y] = [2.4 * (r() - 0.5), 2.4 * (r() - 0.5)],
        real = first(x, y),
        e = 0.006;
      if ([[e, 0], [-e, 0], [0, e], [0, -e]].some(([u, v]) => first(x + u, y + v) !== real) || first(x, y, 0.85) !== real || first(x, y, 1.2) !== real) continue; // at an edge
      const top = all.findLast((m) => (m.pts ? inside(m, x, y) : hypot(x - m.p[0], y - m.p[1]) < m.r));
      looked++;
      assert.equal(top ? ids.indexOf(top.i) : -1, real, `scene ${seed}, at ${x.toFixed(3)}, ${y.toFixed(3)}:\n${solids.map((s) => s.line).join("\n")}\nfrom ${from}`);
    }
  }
  assert.ok(looked > 5000, `${looked} places`);
});
test("where an outline has no corners, the solid has one round side", () => {
  // The sides that can be seen from the front, without the top: how many have one color, and how many have several
  const sides = (shape, from = "(0, -9, 4)") => {
    const all = seen(`${shape}.raised(1)`, `from: ${from}`).filter((m) => m.fill && !/\/[tb]$/.test(m.k));
    return [all.filter((m) => !m.tone).length, all.filter((m) => m.tone).length];
  };
  assert.deepEqual(sides("circle(1)"), [0, 1]);
  assert.deepEqual(sides("square(2)"), [1, 0]);
  assert.deepEqual(sides("box(2, 2, 0.4).at(-1, -1)"), [0, 1]);
  assert.deepEqual(sides("sector(1, 135°, 405°)"), [0, 1], "the part that is missing is at the back");
  assert.deepEqual(sides("sector(1, -60°, 240°)"), [2, 2], "round at the left and at the right of the part that is missing");
  assert.deepEqual(sides("polygon([polar(1, 60° * k) for k in 1..6])"), [3, 0]);
  // A flat part of it has the color that it would have alone.
  const [plain] = seen("square(2).raised(1) #coral", "from: (0, -9, 4)").filter((m) => !/\/[tb]$/.test(m.k)),
    [round] = seen("box(2, 2, 0.4).at(-1, -1).raised(1) #coral", "from: (0, -9, 4)").filter((m) => m.tone),
    at = (k) => { // the color at a part k of its width
      const i = round.tone.stops.findIndex(([s]) => s >= k),
        [[a, x], [b, y]] = [round.tone.stops[i - 1], round.tone.stops[i]];
      return x.side[1] + ((y.side[1] - x.side[1]) * (k - a)) / (b - a);
    };
  for (const k of [0.3, 0.5, 0.7]) assert.ok(near(at(k), plain.ink.side[1], 0.02), `${at(k)} and not ${plain.ink.side[1]}`);
});
test("a line goes around a ball and behind a block", () => {
  // The ring around the ball is in front of it below and behind it above.
  const around = seen("ball(1)\nring(2)", "from: (0, -8, 3)"),
    at = around.findIndex((m) => m.light);
  const [behind, before] = [around.slice(0, at), around.slice(at + 1)].map((list) => list.flatMap((m) => m.pts).map((p) => p[1]));
  assert.ok(behind.length && before.length);
  assert.ok(Math.min(...before) < -0.2 && Math.max(...behind) > 0.15, "the far part is higher in the picture");
  // A line through a block is drawn in three parts, and the one inside comes before the front.
  const through = seen("square(2).raised(2)\nline((0, -3, 1), (0, 3, 1))", "from: (3, -8, 3)");
  const front = through.findIndex((m) => m.fill && m.k.endsWith("/0")),
    parts = through.map((m, i) => (m.fill ? null : i)).filter((i) => i != null);
  assert.equal(parts.filter((i) => i > front).length, 1, "only the part in front of the block covers it");
  assert.ok(parts.some((i) => i < front));
});
test("what lies on the ground is drawn in the order of the lines, and before what stands on it", () => {
  for (const from of [[3, -8, 5], [-6, 5, 2], [0, 0, 9]]) {
    const at = colors(`{\nsquare(1).raised(1).at(1, 1) #ff0000\nsquare(4) #ffff00\ncircle(1) #0000ff\nring(1).pen(0.3) #00ff00\n}.seen(from: (${from}))`, { from }),
      is = (q, color) => assert.equal(at(q).map((v) => +(v > 0.45)).join(""), color, `${q} from ${from}`);
    is([-1.5, -1.5, 0], "110");
    is([-0.4, 0, 0], "001");
    is([-1, 0, 0], "010");
    is([-0.92, 0, 0], "010");
    is([1, 1, 1], "100");
    // The foot of the block stands on the circle and the ring.
    is(from[1] < 0 ? [0.6, 0.49, 0.1] : [0.49, 0.6, 0.1], from[2] > 8 ? "001" : "100");
  }
});

// ---------------------------------------------------------------- labels, letters and pens
test("a label faces the reader and has the same size everywhere, and a text with a size is part of the scene", () => {
  const [a, b] = [0, 24].map((y) => seen(`"near".at(0, ${y}, 1)`, "from: (0, -8, 3)")[0]);
  assert.equal(a.size, b.size);
  assert.ok(!a.sized && !b.sized && a.p[1] !== b.p[1]);
  const wide = (y, more) => size(seen(`"near".size(1)${more}.at(0, ${y})`, "from: (0, -8, 3)")[0]);
  assert.ok(wide(0, "")[0] > 2.5 * wide(24, "")[0], "three times as far away, it is a third as wide");
  // On the ground it is squeezed, and turned to the reader it isn't.
  const flat = size(marks('"near".size(1)')[0]);
  assert.ok(near(wide(0, ".facing")[0] / wide(0, ".facing")[1], flat[0] / flat[1], 0.01));
  assert.ok(wide(0, "")[0] / wide(0, "")[1] > 1.8 * (flat[0] / flat[1]));
  // Boxes with labels, rows of them, and dots keep their sizes as well.
  for (const thing of ['"near".boxed(0.5)', 'row(0.5) { "a"; "b" }', "dot((0, 0))"]) {
    const [p, q] = [0, 24].map((y) => seen(`${thing}.at(0, ${y}, 1)`, "from: (0, -8, 3)"));
    assert.deepEqual(p.map((m) => [m.m, m.size, m.sized, m.thick]), q.map((m) => [m.m, m.size, m.sized, m.thick]), thing);
  }
});
test("a pen inside of a scene is as wide as a thing there, and one around it as wide as a line in the picture", () => {
  // A straight line gets a tapered outline.
  const [road] = seen("line((0, -4, 0), (0, 8, 0)).pen(0.5)", "from: (0, -8, 3)"),
    wide = (y) => (([a, b]) => abs(a - b))(road.pts.filter((p) => abs(p[1] - y) < 0.02).map((p) => p[0]).sort((a, b) => a - b).filter((_, i, all) => i === 0 || i === all.length - 1));
  assert.ok(road.fill);
  const ys = road.pts.map((p) => p[1]);
  assert.ok(Math.max(...road.pts.map((p) => abs(p[0]))) > 0.05);
  assert.ok(wide(Math.min(...ys) + 0.02) > 2 * wide(Math.max(...ys) - 0.02));
  // A curve gets one too, which goes through the exact places of its two edges.
  const [ring, ...more] = seen("ring(2).pen(0.1)", "from: (0, -8, 3)"),
    E = camera({ from: [0, -8, 3], to: [0, 0, 0], zoom: 1 });
  assert.ok(ring.fill && !more.length);
  for (const r of [1.95, 2.05]) for (const w of [0, 1, 2, 3, 4, 5]) {
    const [x, y] = spot(E, [r * cos(w), r * sin(w), 0]);
    assert.ok(rim(ring, x, y) < 1e-3, `${r} at ${w}`);
  }
  // So does a line between two points of a flat picture, straight ahead and at an angle.
  for (const [a, b] of [[[0, -4], [0, 8]], [[-3, -2], [4, 5]]]) {
    const [m] = seen(`line((${a}), (${b})).pen(0.5)`, "from: (0, -8, 3)"),
      l = hypot(b[0] - a[0], b[1] - a[1]),
      [x, y] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (const side of [-0.25, 0.25]) for (const k of [0, 0.3, 0.6, 1]) {
      const at = spot(E, [a[0] + k * l * x - side * y, a[1] + k * l * y + side * x, 0]);
      assert.ok(rim(m, ...at) < 1e-3, `from ${a} to ${b}, ${side} at ${k}`);
    }
  }
  const flat = leaves(marks("line((0, -4, 0), (0, 8, 0)).seen(from: (0, -8, 3)).pen(0.02)"));
  assert.deepEqual(flat.map((m) => m.pen), [0.02]);
  assert.ok(!leaves(marks("line((0, -4, 0), (0, 8, 0)).seen(from: (0, -8, 3))"))[0].pen);
});

test("a dash on the ground is seen in perspective, and dashes stand as far apart as the program says", () => {
  const eye = "from: (1, -8, 3)",
    E = camera({ from: [1, -8, 3], to: [0, 0, 0], zoom: 1 }),
    [road] = seen("line((0, -4), (0, 6)).pen(0.4).dashed(1, 1)", eye),
    ends = [...road.cuts, road.pts.length];
  assert.equal(ends.length, 5);
  for (let i = 0; i < 5; i++) for (const [x, y] of [[-0.2, 2 * i - 4], [0.2, 2 * i - 4], [0.2, 2 * i - 3], [-0.2, 2 * i - 3]]) {
    const at = spot(E, [x, y, 0]);
    assert.ok(road.pts.some((p) => hypot(p[0] - at[0], p[1] - at[1]) < 1e-9), `dash ${i}, corner ${x}, ${y}`);
  }
  // A line with points in space is a wire, which has the same width from all sides.
  for (const from of ["(0, 0, 8)", "(0, -8, 0)", "(0, 8, 0)"]) assert.ok(near(seen("line((-1, 0, 0), (1, 0, 0)).pen(0.2)", `from: ${from}`)[0].pen, (0.2 * 2.4) / 8, 1e-9), from);
});
test("a pen with a second width gets narrower along its line, on paper and in space", () => {
  const across = (m, x) => { // how high a shape is at one place
    const ys = [];
    m.pts.forEach((a, i) => {
      const b = m.pts.at(i - 1);
      if (a[0] > x !== b[0] > x) ys.push(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0]));
    });
    return Math.max(...ys) - Math.min(...ys);
  };
  for (const more of ["", ".seen(from: (0, 0, 24), zoom: 10)"]) for (const x of [0.2, 1, 1.8]) {
    const [m] = leaves(marks(`{ line((0, 0), (2, 0)).pen(0.4, 0.1) }${more}`));
    assert.ok(near(across(m, x), 0.4 - 0.15 * x, 2e-3), `${across(m, x)} at ${x}${more}`);
  }
  assert.equal(marks("line((0, 0), (2, 0)).pen(0.4)")[0].pen, 0.4, "with one width it stays a line");
});
test("dashes that are cut at a slant are inside of the outline that the line has without them", () => {
  for (const src of ["line((0, 0), (5, 0))", "path([(0, 0), (2, 0), (5, 0)])"]) for (const [on, slant] of [[0.3, 45], [0, 60], [0.3, -30]]) {
    const [m] = marks(`${src}.pen(0.4).dashed(${on}, 0.5, slant: ${slant}°)`),
      ends = [...m.cuts, m.pts.length],
      xs = m.pts.map(([x]) => x);
    assert.ok(m.fill && ends.length >= 6, `${ends.length} dashes`);
    assert.ok(m.pts.every(([x, y]) => hypot(x - Math.min(5, Math.max(0, x)), y) < 0.2 + 1e-9), `${src} ${on} ${slant}`);
    // Its ends are round, and the dashes go on there.
    assert.ok(Math.min(...xs) < -0.05 && Math.max(...xs) > 5.05, `${Math.min(...xs)} to ${Math.max(...xs)}`);
    // One dash in the middle leans to the right side.
    const one = m.pts.slice(ends[1], ends[2]),
      top = one.filter((p) => p[1] > 0.1).map((p) => p[0]),
      foot = one.filter((p) => p[1] < -0.1).map((p) => p[0]),
      mean = (all) => all.reduce((a, b) => a + b, 0) / all.length;
    assert.equal(Math.sign(mean(top) - mean(foot)), Math.sign(slant));
  }
});
test("dashes that are too fine to be seen become a line that is as much paler as its gaps are long", () => {
  // Alone at the middle of the page, a unit of space is 5.4 pixels long there.
  const far = "frame(1080, 1080)\n", eye = "from: (0, 0, 240)",
    line = (dash) => seen(`line((-9, 0, 0), (9, 0, 0)).pen(0.5).dashed(${dash})`, eye, 0, far).filter((m) => m.pts);
  assert.equal(line("4, 4").length, 1);
  assert.ok(line("4, 4")[0].dash?.length || line("4, 4")[0].cuts, "long dashes can be seen");
  for (const [dash, share] of [["0.1, 0.1", 0.5], ["0.05, 0.15", 0.25], ["0.15, 0.05", 0.75]]) {
    const [m] = line(dash);
    assert.ok(!m.dash && !m.cuts && near(m.alpha, share, 1e-9), `${dash}: ${m.alpha}`);
  }
  // Round dashes cover more of the line, because their ends go into the gaps.
  const [round] = line("0, 0.5, round: yes");
  assert.ok(near(round.alpha, PI / 4, 0.01), `${round.alpha}`);
});
test("a line that ends inside of a thicker one is covered by it, and of two that cross the nearer one is in front", () => {
  const needle = "line((0, 0, 0), (0, 0, 1)).pen(0.08) #ff0000", collar = "line((0, 0, 0.9), (0, 0, 1.4)).tube(0.12) #0000ff";
  for (const from of ["(0, -8, 3)", "(3, -7, 1)", "(-5, 5, 6)", "(1, -1, 9)"]) for (const pair of [[needle, collar], [collar, needle]]) {
    const at = colors(`{ ${pair.join("; ")} }.seen(from: ${from})`, { from: from.match(/-?\d+/g).map(Number) }),
      [r, , b] = at([0, 0, 0.97]);
    assert.ok(b > 0.2 && r < 0.2, `${from}: ${r}, ${b}`);
    if (!from.startsWith("(1,")) assert.ok(at([0, 0, 0.4])[0] > 0.5, "the needle can be seen below it");
  }
  const next = luck(11);
  let looked = 0;
  for (let n = 0; n < 300 && looked < 20; n++) {
    const p = () => [0, 1, 2].map(() => +(2 * next() - 1).toFixed(2)),
      [a, b, c, d] = [p(), p(), p(), p()],
      E = camera({ from: [0, -8, 2], to: [0, 0, 0], zoom: 1 }),
      [A, B, D, F] = [a, b, c, d].map((q) => spot(E, q)),
      turn = (B[0] - A[0]) * (F[1] - D[1]) - (B[1] - A[1]) * (F[0] - D[0]),
      k = ((D[0] - A[0]) * (F[1] - D[1]) - (D[1] - A[1]) * (F[0] - D[0])) / turn,
      l = ((D[0] - A[0]) * (B[1] - A[1]) - (D[1] - A[1]) * (B[0] - A[0])) / turn;
    if (!(k > 0.15 && k < 0.85 && l > 0.15 && l < 0.85)) continue;
    // How far away each line is where they cross in the picture
    const away = (P, Q, k) => 1 / ((1 - k) * P[2] + k * Q[2]),
      gap = away(A, B, k) - away(D, F, l);
    if (abs(gap) * 2.4 < 0.2) continue;
    looked++;
    const at = colors(`{ line((${a}), (${b})).pen(0.12) #ff0000; line((${c}), (${d})).pen(0.12) #0000ff }.seen(from: (0, -8, 2))`, { from: [0, -8, 2] }).at(A[0] + k * (B[0] - A[0]), A[1] + k * (B[1] - A[1]));
    assert.ok(gap > 0 ? at[2] > 0.9 : at[0] > 0.9, `(${a}) to (${b}) and (${c}) to (${d}): ${at}`);
  }
  assert.equal(looked, 20);
});
test("the shades of a bar that bends go on smoothly from each of its points to the next", () => {
  for (const eye of ["from: (0, -8, 4)", "from: (3, -6, 1)"]) {
    const all = seen("curve([(sin(12° * k), cos(12° * k), 0.05k) for k in 0..60]).tube(0.15)", eye);
    assert.ok(all.length > 4);
    for (const m of all) for (const ring of [0, ...(m.cuts ?? [])].map((from, i) => m.pts.slice(from, m.cuts?.[i]))) {
      // Only at its ends can an outline turn sharply.
      const way = ring.map((p, i) => [p[0] - ring.at(i - 1)[0], p[1] - ring.at(i - 1)[1]]).filter((v) => hypot(...v) > 1e-3),
        sharp = way.filter((v, i) => ((u) => (u[0] * v[0] + u[1] * v[1]) / (hypot(...u) * hypot(...v)) < 0.5)(way.at(i - 1)));
      assert.ok(sharp.length <= 8, `${sharp.length} corners in ${m.k}, ${eye}`);
    }
  }
});
test("a function that fills a shape gets the point that a camera sees at each pixel", () => {
  const paint = "fill(q => rgb(0.5 + q.x / 9, 0.5 + q.y / 9, 0.2))";
  let looked = 0;
  for (const [more, x, y] of [["", [1, 0, 0], [0, 1, 0]], [".tilt(60°).spin(25°)", [cos(25 * PI / 180), sin(25 * PI / 180), 0], [-sin(25 * PI / 180) / 2, cos(25 * PI / 180) / 2, sqrt(3) / 2]]])
    for (const from of [[2, -7, 3], [-1, -4, 1.5]]) {
      const at = colors(`square(8).${paint}${more}.seen(from: (${from}))`, { from });
      for (let a = -3.75; a < 4; a += 0.75) for (let b = -3.75; b < 4; b += 0.75) {
        const q = [0, 1, 2].map((i) => a * x[i] + b * y[i]),
          [u, v] = spot(at.E, q) ?? [9, 9];
        if (abs(u) > 0.97 || abs(v) > 0.97) continue;
        close(at(q), [0.5 + a / 9, 0.5 + b / 9, 0.2], 0.012);
        looked++;
      }
    }
  assert.ok(looked > 200, `${looked} places`);
  // Above the horizon there is only the paper.
  const at = colors("square(1000).fill(q => #ffffff).seen(from: (0, -8, 1), to: (0, 0, 1))", { from: [0, -8, 1], to: [0, 0, 1] });
  assert.ok(at.at(0, -0.1)[0] > 0.98 && at.at(0, 0.1)[0] < 0.02);
});
test("a function that fills a ball gets the points of its surface, and how much the light falls on them", () => {
  const turned = (w) => [cos((w * PI) / 180), sin((w * PI) / 180)],
    sun = [1 / 3, -2 / 3, 2 / 3];
  let looked = 0;
  for (const [from, by, more, own] of [
    [[0, -9, 3], 1, "", (q) => q],
    [[3, -4, 5], 1, ".spin(50°)", ([x, y, z], [c, s] = turned(50)) => [c * x + s * y, c * y - s * x, z]],
    [[-2, -3, 1], 1.2, ".tilt(35°).scale(1.2)", ([x, y, z], [c, s] = turned(35)) => [x, c * y + s * z, c * z - s * y].map((v) => v / 1.2)],
  ]) {
    const paint = (f) => colors(`ball(1).fill(${f})${more}.seen(from: (${from}), light: (1, -2, 2))`, { from }),
      [at, lit] = [paint("(p, light) => rgb(0.5 + 0.4 * p.x, 0.5 + 0.4 * p.y, 0.5 + 0.4 * p.z)"), paint("(p, light) => rgb(0.5 + 0.4 * light, 0, 0)")],
      { E } = at;
    for (let u = -0.9; u < 1; u += 0.067) for (let v = -0.9; v < 1; v += 0.067) {
      // Where a ray of light meets the ball
      const [x, y] = [u, v].map((t) => (Math.floor(200 * (1 + t)) + 0.5) / 200 - 1),
        way = E.ahead.map((a, i) => E.k * a + x * E.right[i] + y * E.up[i]),
        d = way.map((a) => a / hypot(...way)),
        m = from.reduce((sum, a, i) => sum + a * d[i], 0),
        inner = m * m - hypot(...from) ** 2 + by * by;
      if (inner < 0.03) continue; // outside of it, or close to its rim
      const q = from.map((a, i) => a + (-m - sqrt(inner)) * d[i]);
      close(at.at(x, y + 1e-9), own(q).map((a) => 0.5 + 0.4 * a), 0.025);
      close(lit.at(x, y + 1e-9), [0.5 + (0.4 * q.reduce((sum, a, i) => sum + a * sun[i], 0)) / by, 0, 0], 0.025);
      looked++;
    }
  }
  assert.ok(looked > 300, `${looked} places`);
  // With one input it is shaded like other balls.
  const shades = (body) => [-0.2, -0.1, 0, 0.1, 0.2].map((x) => colors(`${body}.seen(from: (0, -8, 0))`, { from: [0, -8, 0] }).at(x, -0.05)[0]),
    [plain, painted] = [shades("ball(1) #ffffff"), shades("ball(1).fill(p => #ffffff)")];
  plain.forEach((v, i) => assert.ok(near(v, painted[i], 0.12), `${plain} and ${painted}`));
});

// ---------------------------------------------------------------- lens, light and shadows
test("a lens blurs what is nearer or farther than the place that the camera looks at", () => {
  const from = [1, -8, 3],
    E = camera({ from, to: [0, 0, 0], zoom: 1 }),
    nearness = (q) => hypot(...from) / q.reduce((sum, v, i) => sum + (v - from[i]) * E.ahead[i], 0),
    blocks = [[0, -4, 0], [0, 0, 0], [0, 5, 0], [0, 12, 0]],
    all = marks(`{ for p in [${blocks.map((b) => `(${b})`)}] { square(1).raised(1).at(p) } }.seen(from: (${from}), blur: 0.2)`),
    soft = all.filter((m) => m.blur);
  assert.ok(all.some((m) => m.m === "path"), "the block in the middle is sharp");
  assert.equal(soft.length, 3);
  // The nearest or the farthest corner decides, whichever is less blurred, and all sides of a block have the same blur.
  const want = blocks.filter((b) => b[1]).map(([x, y, z]) => {
    const all = [];
    for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const c of [0, 1]) all.push(abs(nearness([x + a, y + b, z + c]) - 1));
    return (0.2 * Math.min(...all) * 2.4) / hypot(...from);
  }).sort((a, b) => a - b);
  soft.map((m) => m.blur).sort((a, b) => a - b).forEach((b, i) => assert.ok(near(b, want[i], 0.06 * want[i] + 0.002), `${b} instead of ${want[i]}`));
  assert.ok(soft.every((m) => m.of.length === 3), "each has the three sides that one sees");
  // Words that face the reader stay sharp, and so does all of it without a lens.
  assert.ok(!marks('{ "far".at(0, 9, 0) }.seen(from: (0, -8, 3), blur: 0.2)').some((m) => m.blur));
  assert.ok(!marks("{ ball(1).at(0, 9, 0) }.seen(from: (0, -8, 3))").some((m) => m.blur));
  // A wide ground is sharp only at one distance, so its pattern is blurred where it is computed.
  const at = colors("square(60).fill(q => if q.x mod 0.4 < 0.2 then #ffffff else #000000).seen(from: (0, -8, 2), blur: 0.25)", { from: [0, -8, 2] }),
    contrast = (y) => {
      const all = Array.from({ length: 40 }, (_, i) => at([i / 100 + 0.005 - 0.2, y, 0])[0]);
      return Math.max(...all) - Math.min(...all);
    };
  assert.ok(contrast(0) > 0.95 && contrast(-5) < 0.75 * contrast(0) && contrast(9) < 0.6 * contrast(0), `${[-5, 0, 9].map(contrast)}`);
});
test("a shadow lies where the light can't reach the ground", () => {
  const cast = (body, light, more = "") => marks(`{ ${body}.shadow${more} }.seen(from: (0, 0, 9), light: (${light}))`),
    onGround = ([x, y, z], [a, b, c]) => [x - (z * a) / c, y - (z * b) / c].map((v) => (v * 2.4) / 9);
  for (const light of [[-1, 0, 1], [-2, -1, 3], [0.5, 1, 1]]) {
    const [m, ...more] = cast("square(1).raised(1)", light),
      pts = m.of.flatMap((x) => x.pts);
    assert.ok(m.cast && !more.length && near(m.alpha, 0.3, 1e-9));
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
      const [a, b] = onGround([x, y, 1], light);
      assert.ok(pts.some((p) => hypot(p[0] - a, p[1] - b) < 1e-6), `the corner ${x}, ${y} with the light at ${light}`);
    }
    // The shadow of a ball is an ellipse that is longer the lower the light is.
    const [ball] = cast("ball(0.5).at(0, 0, 1)", light),
      mid = onGround([0, 0, 1], light),
      far = ball.of[0].pts.map(([x, y]) => (hypot(x - mid[0], y - mid[1]) * 9) / 2.4);
    assert.ok(near(Math.min(...far), 0.5, 0.01), `${Math.min(...far)}`);
    assert.ok(near(Math.max(...far), (0.5 * hypot(...light)) / light[2], 0.02), `${Math.max(...far)}`);
  }
  assert.ok(near(cast("ball(1)", [-1, 0, 1], "(0.5)")[0].alpha, 0.5, 1e-9));
  // When the light sets, shadows get pale and are gone.
  assert.ok(near(cast("ball(1)", [1, 0, 0.02])[0].alpha, 0.06, 1e-3));
  assert.deepEqual(cast("ball(1)", [1, 0, -1]), []);
  // Only things on the ground's upper side have one, and words that face the reader have none.
  assert.deepEqual(cast('"north"', [-1, 0, 1]).filter((m) => m.of?.length), []);
  // The ground shows through, and what stands on it is drawn over it.
  const at = colors("{ square(9) #ffffff; ball(1).at(0, 0, 1).shadow; ball(1).at(0, 0, 1) #ff0000 }.seen(from: (0, -9, 9), light: (-1, 0, 1))", { from: [0, -9, 9] });
  close(at([2.2, 0, 0]), [0.7, 0.7, 0.7], 0.03);
  close(at([-2.2, 0, 0]), [1, 1, 1], 0.01);
  assert.ok(at([0, 0, 2])[1] < 0.2);
});
test("a ball is lit from where the light is, seen from each side", () => {
  for (const [from, light] of [[[0, -8, 0], [-1, 0, 0]], [[8, 0, 0], [0, 0, 1]], [[3, -5, 4], [1, 2, 3]]]) {
    const at = colors(`{ ball(1) #ffffff }.seen(from: (${from}), light: (${light}))`, { from }),
      q = light.map((v) => (0.75 * v) / hypot(...light)),
      [x, y] = spot(at.E, q);
    assert.ok(at.at(x, y)[0] > 1.25 * at.at(-x, -y)[0], `${at.at(x, y)[0]} and ${at.at(-x, -y)[0]}`);
  }
});
test("a round solid can be drawn with a light and without one", () => {
  // The light side is to the left without one, as for blocks.
  const across = (light) => {
    const at = colors(`{ circle(1).raised(2) #ffffff }.seen(from: (0, -8, 0), to: (0, 0, 1)${light})`, { from: [0, -8, 0], to: [0, 0, 1] });
    return [-0.7, 0.7].map((x) => at([x, -sqrt(1 - x * x), 1])[0]);
  };
  const [[a, b], [c, d]] = [across(""), across(", light: (3, -2, 1)")];
  assert.ok(a > b + 0.05, `${a} and ${b}`);
  assert.ok(d > c + 0.1, `${c} and ${d}`);
});

// ---------------------------------------------------------------- round bars
test("a round bar is light on the side of the light and dark on the other", () => {
  const shade = (src, eye) => ((at) => [0.07, 0, -0.07].map((d) => at(d)))(((c) => (d) => c.at(eye ? 0 : 0.1, eye ? d * 0.3 * 2 : d * 2)[0])(colors(src, { from: eye ?? [0, 0, 9] })));
  const [top, , foot] = shade("{ line((-1, 0, 0), (1, 0, 0)).tube(0.2) #808080 }.seen(from: (0, -8, 0), light: (0, -0.5, 1))", [0, -8, 0]);
  assert.ok(top > foot + 0.1, `${top} and ${foot}`);
  // On paper the light comes from the upper left.
  const at = colors("line((-1, 0), (1, 0)).tube(0.2) #808080", { from: [0, 0, 9] });
  assert.ok(at.at(0.1, 0.15)[0] > at.at(0.1, -0.15)[0] + 0.1);
  // Its shades lie inside of each other.
  const all = marks("line((-1, 0), (1, 0)).tube(0.2)");
  assert.ok(all.length > 5);
  all.slice(1).forEach((m, i) => assert.ok(m.k.endsWith("w") || size(m)[1] < size(all[i])[1], m.k));
  // Several of them on top of each other would make the long side of the bar jagged, so only one goes that far.
  const onSide = ([, y]) => near(y, 0.2, 1e-9);
  assert.equal(all.filter((m) => m.pts.some((p, i) => onSide(p) && onSide(m.pts.at(i - 1)))).length, 1);
  // A bar that is thinner than a few pixels is a line.
  const thin = seen("line((-1, 0, 0), (1, 0, 0)).tube(0.001)", "from: (0, -8, 0)");
  assert.ok(thin.length === 1 && !thin[0].fill && near(thin[0].pen, 0.0006, 1e-6));
});
test("a bar ends at a ball and on a plane exactly where it goes in", () => {
  // From the side the bar meets the ball where x² + 0.1² = 0.5².
  const end = Math.min(...seen("ball(0.5) #red\nline((0, 0, 0), (2, 0, 0)).tube(0.1)", "from: (0, -80, 0), zoom: 10").filter((m) => m.pts).flatMap((m) => m.pts.map((p) => p[0])));
  assert.ok(near(end / 0.3, sqrt(0.25 - 0.01), 0.01), `${end / 0.3}`);
  // A pole that goes into the ground, or stands on it, has an oval foot. What is below is drawn first, and the floor covers it.
  for (const low of [-1, 0]) {
    const from = [0, -80, 40],
      marks = seen(`square(6)\nline((0, 0, ${low}), (0, 0, 2)).tube(0.3)`, "from: (0, -80, 40), zoom: 10"),
      all = marks.slice(1 + marks.findIndex((m) => m.pts.length === 4)),
      E = camera({ from, to: [0, 0, 0], zoom: 10 }),
      foot = Math.min(...all.flatMap((m) => m.pts.map((p) => p[1])));
    assert.ok(near(foot, spot(E, [0, -0.3, 0])[1], 2e-3), `${foot} instead of ${spot(E, [0, -0.3, 0])[1]}`);
  }
  // What is inside of a ball isn't drawn.
  assert.equal(seen("ball(0.5) #red\nline((-0.2, 0, 0), (0.2, 0, 0)).tube(0.1)", "from: (0, -8, 0)").filter((m) => m.pts).length, 0);
});
test("bars are mitered at sharp corners like a picture frame, and round at gentle ones", () => {
  const corner = (m) => m.pts.some(([x, y]) => near(abs(x), 1.2, 1e-6) && near(abs(y), 1.2, 1e-6)),
    [frame] = marks("square(2).tube(0.2)");
  assert.ok(corner(frame));
  assert.deepEqual(size(frame).map((v) => +v.toFixed(6)), [2.4, 2.4]);
  const [round] = marks("ring(1).tube(0.2)"),
    far = round.pts.map((p) => hypot(...p));
  assert.ok(near(Math.max(...far), 1.2, 0.01) && near(Math.min(...far), 0.8, 0.01), `${Math.min(...far)} to ${Math.max(...far)}`);
});
test("where two bars cross, the nearer one is in front, also if they are parts of one line", () => {
  const cross = (a, b) => colors(`{ line((-1, ${a}, -1), (1, ${a}, 1)).tube(0.15) #ff0000; line((-1, ${b}, 1), (1, ${b}, -1)).tube(0.15) #0000ff }.seen(from: (0, -8, 0))`, { from: [0, -8, 0] }).at(0, 0),
    [a, b] = [cross(-0.3, 0.3), cross(0.3, -0.3)];
  assert.ok(a[0] > 0.3 && a[2] < 0.3, `${a}`);
  assert.ok(b[2] > 0.3 && b[0] < 0.3, `${b}`);
  // An eight whose second half passes in front of the first or behind it. The two halves are red and blue in the pictures of
  // each half alone, so the crossing has the color of one of these.
  for (const high of [0.5, -0.5]) {
    const way = `path([(sin(6° * k), ${high} * cos(6° * k), 0.8 * sin(12° * k)) for k in 0..60])`,
      at = colors(`{ ${way}.tube(0.1) #ffffff }.seen(from: (0, -8, 0), light: (0, -1, 0))`, { from: [0, -8, 0] }),
      // The part in front goes up to the right if high is negative, so beside the crossing its edge runs that way.
      edge = (x, y) => Math.min(at.at(x, y)[0], at.at(-x, -y)[0]);
    assert.ok(high > 0 ? edge(0.045, -0.02) !== edge(0.045, 0.02) : edge(0.045, 0.02) !== edge(0.045, -0.02));
  }
});

// ---------------------------------------------------------------- frames, and what a camera record can hold
test("nothing outside of a frame is computed, and all that is inside of it is there", () => {
  const src = (more) => `frame(2, 2)\n{ for x in -60..60 by 2 for y in 0..60 by 2 { square(1).raised(1 + (x + y) mod 3).at(x, y) } }.seen(from: (0, -8, 5), to: (0, 12, 0))${more}`,
    all = leaves(marks(src(""))).filter((m) => m.pts),
    inside = ({ pts }) => [0, 1].every((i) => Math.min(...pts.map((p) => p[i])) < 1 && Math.max(...pts.map((p) => p[i])) > -1),
    kept = all.filter(inside).length,
    // Without a frame of its own the same picture is computed as a whole.
    whole = leaves(marks(src("").replace("frame(2, 2)\n", ""))).filter((m) => m.pts && inside(m)).length;
  assert.equal(kept, whole);
  assert.ok(all.length < 1.35 * kept, `${all.length} marks, ${kept} of them in the frame`);
});
test("a camera's record says what is wrong with it", () => {
  const says = (eye) => wrong(`{ ball(1) }.seen((${eye}))`)?.message;
  assert.equal(says("from: (0, -8, 3), blur: 0.1, light: (1, 1, 1)"), undefined);
  assert.match(says("from: (0, -8, 3), focus: 3"), /from, to, zoom, blur and light, but this record has “focus”/);
  assert.match(says("to: (0, -8, 3)"), /doesn’t say where the camera is/);
  assert.match(says("from: (0, -8, 3), blur: (1, 2)"), /blur is a length, but this is a point/);
  assert.match(says("from: (0, -8, 3), light: 3"), /light is a direction in space, but this is a (plain )?number/);
  assert.match(says("from: (0, -8, 3), light: (1, 2)"), /light is a direction in space, but this is a point/);
});

// ---------------------------------------------------------------- films and dragging
test("between two sentences the camera goes around, and solids keep their shape", () => {
  const town = "town = { square(1).raised(2); square(1).raised(1).at(2, 0); \"home\".at(2, 0, 1.4) }",
    f = film(`${town}\nfilm {\n  "One."\n    town.seen(from: (0, -8, 3))\n  "Two."\n    town.seen(from: (8, 0, 3))\n}`),
    named = (list) => leaves(list).sort((a, b) => a.i - b.i || (a.k < b.k ? -1 : 1)),
    half = named(f.look(f.start(1) + 0.35)),
    // Halfway it is on the corner between the two places, at the same distance.
    there = named(marks(`${town}\ntown.seen(from: (${8 / sqrt(2)}, ${-8 / sqrt(2)}, 3))`));
  assert.deepEqual(half.map((m) => [m.i, m.k]), there.map((m) => [m.i, m.k]));
  half.forEach((m, i) => (m.pts ? m.pts.forEach((p, j) => close(p, there[i].pts[j], 2e-3)) : close(m.p, there[i].p, 2e-3)));
  assert.ok(half.every((m) => m.alpha === 1));
  // Another camera, distance and zoom
  const g = film('film {\n  "One."\n    circle(1).seen(from: (0, -4, 0.001))\n  "Two."\n    circle(1).seen(from: (0, -16, 0.004), zoom: 4)\n}'),
    [m] = leaves(g.look(g.start(1) + 0.35));
  close([size(m)[0]], [size(leaves(marks("circle(1).seen(from: (0, -8, 0.002), zoom: 2)"))[0])[0]], 2e-3);
});
test("between two sentences the light moves too, and shadows fade in and move with their things", () => {
  const sun = (light, more = "") => `{ things.shadow; things }.seen(from: (0, -8, 6), light: (${light})${more})`,
    things = "things = { square(1).raised(1); ball(0.4).at(2, 0, 1) }",
    f = film(`${things}\nfilm {\n  "One."\n    ${sun("-1, 0, 1")}\n  "Two."\n    ${sun("1, 0, 1")}\n}`),
    shade = (list) => bounds(leaves(list).filter((m) => m.shade));
  // Halfway the sun stands above the things.
  close(shade(f.look(f.start(1) + 0.35)), shade(marks(`${things}\n${sun("0, 0, 1")}`)), 2e-3);
  // A ball that is moved takes its shadow along, and a new one brings its own.
  const balls = "balls(xs) = { b = { for i, x in xs { ball(0.4).at(x, 0, 1) } }; b.shadow; b }.seen(from: (0, -8, 6), light: (0, 0, 1))",
    g = film(`${balls}\nfilm {\n  "One."\n    balls([-1, 1])\n  "Two."\n    balls([-2, 1, 3])\n}`),
    spots = (list) => leaves(list).filter((m) => m.shade).flatMap((m) => [0, ...(m.cuts ?? [])].map((from, i) => m.pts.slice(from, m.cuts?.[i]))).map((ring) => ring.reduce((sum, p) => sum + p[0], 0) / ring.length).sort((a, b) => a - b),
    [then, now] = [0.35, 1.5].map((dt) => spots(g.look(g.start(1) + dt)));
  close([then[0], now[0], now[2]], [-1.5, -2, 3].map((x) => spots(marks(`${balls}\nballs([${x}])`))[0]), 2e-3);
});
test("a range between two cameras takes the same way as the change between two sentences", () => {
  const src = (eye) => `a = (from: (0, -8, 3), zoom: 1)\nb = (from: (8, 0, 3), zoom: 1)\n{ square(1).raised(2); square(1).raised(1).at(2, 0) }.seen(${eye})`,
    // Halfway, the camera looks at the corner between two sides. Either can be drawn first.
    points = (src) => leaves(marks(src)).flatMap((m) => m.pts ?? []).sort((p, q) => Math.round(1e6 * (p[0] - q[0])) || p[1] - q[1]);
  close(points(src("mix(a, b, 0.5)")).flat(), points(src(`from: (${8 / sqrt(2)}, ${-8 / sqrt(2)}, 3)`)).flat());
});
// ---------------------------------------------------------------- a camera for flat pictures
const ringAt = (list) => {
  const { p, r } = leaves(list).find((m) => m.m === "circle");
  return [...p, r];
};
test("without a from, a camera brings a point of a flat picture to the middle of the page", () => {
  const sees = (eye, more = "", p = "3, 4") => ringAt(marks(`frame(20, 10)${more}\nnear = (to: (2, 4), zoom: 3)\nring(1).at(${p}).seen(${eye})`));
  close(sees("to: (2, 4), zoom: 3"), [3, 0, 3]);
  close(sees("near"), [3, 0, 3]);
  close(sees("to: (2, 4)"), [1, 0, 1]);
  close(sees("zoom: 2"), [6, 8, 2]);
  // The frame can stand elsewhere, and its middle is then the middle of the page.
  close(sees("near", ".at(1, 2)"), [4, 2, 3]);
  close(sees("zoom: 2", ".at(1, 2)"), [5, 6, 2]);
  // A point is where the camera shows it, and what is drawn there keeps its size.
  close(ringAt(marks("frame(20, 10).at(1, 2)\nring(1).at((3, 4).seen(to: (2, 4), zoom: 3))")), [4, 2, 1]);
});
test("between two flat cameras the picture grows evenly, and one point of it stays where it is", () => {
  const defs = "far = (to: (10, 0), zoom: 1)\nnear = (to: (30, 0), zoom: 16)",
    picture = `frame(200, 100)\n${defs}\nring(1).at(${470 / 15}, 0)`;
  for (const k of [0, 0.25, 0.5, 0.75, 1]) close(ringAt(marks(`${picture}.seen(mix(far, near, ${k}))`)), [470 / 15 - 10, 0, 16 ** k]);
  // With the same zoom, it goes straight and evenly to the other place.
  for (const k of [0, 0.25, 1]) close(ringAt(marks(`${picture}.seen(mix(far, (to: (30, 8), zoom: 1), ${k}))`)), [470 / 15 - 10 - 20 * k, -8 * k, 1]);
  const f = film(`${picture.replace(/\n[^\n]*$/, "")}\nfilm {\n  scene "A" {\n    view = far\n    ring(1).at(${470 / 15}, 0).seen(view)\n    "One."\n    "Two three four."\n      view = near on "three" in 1s\n  }\n}`),
    at = f.word("three");
  for (const [t, r] of [[at - 0.2, 1], [at + 0.4, 4], [at + 1, 16]]) close(ringAt(f.look(t)), [470 / 15 - 10, 0, r], 0.2);
});
test("a flat camera says what is wrong with it", () => {
  const says = (eye, p = "circle(1)") => wrong(`${p}.seen(${eye})`)?.message;
  assert.equal(says("to: (1, 2), zoom: 2"), undefined);
  assert.match(says(""), /doesn’t say where the camera is/);
  assert.match(says("to: 3"), /to is a point of the picture, but this is a plain number/);
  assert.match(says("to: (1, 2), blur: 3"), /looks straight at a flat picture, so it has no blur/);
  assert.match(says("(zoom: 2, light: (1, 1, 1))"), /so it has no light/);
  assert.match(says("to: (1, 2)", "circle(1m)"), /The camera is placed with plain numbers, but the picture is drawn with a length/);
  assert.match(says("to: (1, 2)", "(1, 2, 3)"), /This is a point in space/);
  assert.match(wrong("view((at, look) => #red, (to: (1, 2), zoom: 2))").message, /doesn’t say where the camera is/);
});
// ---------------------------------------------------------------- painted balls
test("a ball with a painted surface turns with the camera of a film", () => {
  const globe = "globe(eye) = ball(1).fill((p, light) => rgb(0.5 + p.x / 2, 0.5 + p.y / 2, 0.5 + p.z / 2)).seen(from: eye)",
    draw = (src) => picture(compile(`frame(2, 2)\npaper(#000000)\n${globe}\n${src}`), { width: 200, height: 200, film: true, words: false }),
    moving = draw('film {\n  "One."\n    globe((0, -8, 0))\n  "Two."\n    globe((8, 0, 0))\n}'),
    start = film(`${globe}\nfilm {\n  "One."\n    globe((0, -8, 0))\n  "Two."\n    globe((8, 0, 0))\n}`).start(1),
    at = ({ canvas }, x, y) => [0, 1, 2].map((c) => canvas.px[3 * (Math.floor(100 * (1 - y)) * 200 + Math.floor(100 * (1 + x))) + c]);
  // From the front, from the corner between front and side, and from the side
  for (const [t, eye] of [[start - 0.1, [0, -8, 0]], [start + 0.35, [8 / sqrt(2), -8 / sqrt(2), 0]], [start + 1.5, [8, 0, 0]]]) {
    const now = moving(t),
      E = camera({ from: eye, to: [0, 0, 0], zoom: 1 });
    for (const q of [[0, 0, 0], [0.6, 0, 0.8], [0, -0.6, 0.8], [0.48, -0.6, 0.64], [0.36, -0.48, -0.8]]) {
      const p = q.every((v) => !v) ? eye.map((v) => v / 8) : q;
      if (p.reduce((sum, v, i) => sum + (v * eye[i]) / 8, 0) < 0.4) continue;
      close(at(now, ...spot(E, p)), p.map((v) => 0.5 + v / 2), 0.03);
    }
  }
});
test("what is blurred or has a shadow doesn't fade at the edge of the picture", () => {
  const at = (src) => {
      const { canvas } = picture(compile(`frame(2, 2)\npaper(#000000)\n${src}`), { width: 200, height: 200 });
      return (x, y) => canvas.px[3 * (Math.floor(100 * (1 - y)) * 200 + Math.floor(100 * (1 + x)))];
    },
    [cut, whole] = [at("rect(1, 1).at(1, 0).blur(0.1) #ffffff"), at("rect(1, 1).at(0, 0).blur(0.1) #ffffff")];
  // The same places of a square that the edge cuts in half and of one that can be seen whole
  for (const x of [-0.6, -0.5, -0.4, -0.2, -0.02]) assert.ok(near(cut(1 + x, 0), whole(x, 0), 0.01), `${x}: ${cut(1 + x, 0)} instead of ${whole(x, 0)}`);
  assert.ok(cut(0.99, 0) > 0.99);
  // Something outside of the picture that is lifted has a shadow in it.
  const lifted = "paper(#ffffff)\nrect(1, 1).lift((0.3, 0), 1) #ff0000",
    [gone, seen] = [at(lifted.replace(".lift", ".at(-1.55, 0).lift")), at(lifted)];
  for (const x of [0.6, 0.7]) assert.ok(near(gone(x - 1.55, 0), seen(x, 0), 0.02), `${gone(x - 1.55, 0)} instead of ${seen(x, 0)}`);
});
test("a block that a sentence adds or moves does so in space", () => {
  const street = "street(hs) = { square(1).raised(h).at(x, 0) for x, h in hs }.seen(from: (0, -9, 4))",
    f = film(`${street}\nfilm {\n  "One."\n    street([1, 2, 3])\n  "Two."\n    street([3, 2, 1, 2])\n}`),
    [before, half, after] = [-0.1, 0.35, 1.2].map((dt) => leaves(f.look(f.start(1) + dt)).filter((m) => m.fill)),
    block = (list, n) => list.filter((m) => m.k.startsWith(`/${n}/`)),
    top = (list, n) => Math.max(...block(list, n).flatMap((m) => m.pts.map((p) => p[1])));
  // Halfway between 1 and 3, the first block is 2 high.
  close([top(before, 0), top(half, 0), top(after, 0)], [1, 2, 3].map((h) => top(leaves(marks(`${street}\nstreet([${h}])`)), 0)), 1e-3);
  close([top(half, 1)], [top(before, 1)]);
  // The fourth one fades in as a whole.
  assert.equal(block(before, 3).length, 0);
  const faint = f.look(f.start(1) + 0.45).filter((m) => m.m === "layer" && block(m.of, 3).length === m.of.length);
  assert.equal(faint.length, 1);
  assert.ok(faint[0].alpha > 0.1 && faint[0].alpha < 0.9, `${faint[0].alpha}`);
});
test("turning the picture moves points that a camera has placed", () => {
  const p = compile("eye = (from: (2, -8, 3), to: (0, 0, 1))\ndot((1, 1, 2)).seen(eye)\ndot((1, 1, 2).seen(eye))");
  p.frame();
  assert.ok(p.turns);
  for (const orbit of [[0, 0, 1], [0.7, 0, 1], [-2, 0.4, 1.5], [3, -1.3, 1]]) {
    p.R.orbit = orbit;
    const [a, b] = dots(leaves(sight(p.frame(), { yaw: 0, pitch: 0 }, orbit).marks));
    close(a, b);
    if (orbit[0]) assert.notDeepEqual(a.map((v) => v.toFixed(3)), dots(marks("dot((1, 1, 2)).seen(from: (2, -8, 3), to: (0, 0, 1))"))[0].map((v) => v.toFixed(3)));
  }
  assert.ok(!compile("circle(1)").turns);
});
test("pulling something in space moves a dial, but neither the camera nor a number in the program", () => {
  const src = "h = 1..4\neye = (from: turn((0, -12, 6), 90° * (0..1 in 9s)), to: (0, 0, 1))\n{\n  square(2).raised(h)\n  square(1).raised(2).at(4, 0)\n}.seen(eye)",
    s = 200,
    pull = (which, dx, dy) => {
      const program = compile(src),
        orbit = [0, 0, 1],
        stage = { program, orbit, get R() { return program.R; }, cam: { s, yaw: 0, pitch: 0, from: (x, y) => [x / s, y / s] }, onNumbers: () => assert.fail("a number has changed") };
      program.frame();
      stage.marks = sight(program.frame(), stage.cam, orbit).marks;
      const m = which(stage.marks),
        // the middle of the edge that is highest in the picture
        [a, b] = [...m.pts].sort((p, q) => q[1] - p[1]);
      assert.ok(m.deep);
      const [x, y] = [((a[0] + b[0]) / 2) * s, ((a[1] + b[1]) / 2) * s],
        g = new Grab(stage, m, x, y);
      if (g.free) for (let i = 1; i <= 10; i++) g.drag(x + (dx * i) / 10, y + (dy * i) / 10);
      return { g, dials: [...program.R.dials.values()].map((d) => d.held) };
    };
  const top = (n) => (all) => all.filter((m) => m.k.endsWith("/t"))[n],
    ids = [...new Set(marks(src).map((m) => m.i))];
  assert.ok(ids.length);
  // The top of the first block follows the pointer, which changes h and leaves the camera where it is.
  const one = pull(top(0), 0, 30);
  assert.ok(one.g.free);
  assert.equal(one.g.knobs.length, 1);
  assert.ok(one.dials.some((h) => h > 0.02));
  // The other one is always 2 high.
  assert.ok(!pull(top(1), 0, 30).g.free);
});

test("messages about cameras", () => {
  const says = (src) => wrong(src)?.message;
  assert.match(says("square(1).tilt(90)"), /^90 without a unit is 90 radians/);
  assert.match(says("circle(1).seen(from: (1, 2))"), /^from is the place of a camera in space, and this is a flat point\.$/);
  assert.match(says("circle(1).seen(to: (0, 0, 1))"), /^This doesn’t say where the camera is\.$/);
  assert.match(says("eye = (from: (0, -8, 3), too: (0, 0, 1))\ncircle(1).seen(eye)"), /this record has “too”/);
  assert.match(says("eye = (to: (0, 0, 1))\ncircle(1).seen(eye)"), /doesn’t say where the camera is/);
  assert.match(says("circle(1).seen(from: (0, -8, 3), zoom: 3s)"), /^seen needs a plain number here/);
  assert.match(says("eye = (from: (0, -8, 3), zoom: 3s)\ncircle(1).seen(eye)"), /^zoom is a number, but this is a time/);
  assert.match(says("circle(1m).seen(from: (0, -8, 3))"), /^The camera is placed with plain numbers, but the picture is drawn with a length/);
  assert.match(says("circle(1).at((1, 2, 3), 4)"), /two or three coordinates/);
  assert.equal(says("circle(1m).seen(from: (0m, -8m, 3m))"), undefined);
  assert.equal(says("dot((0, 0, 1)).seen(from: (0, -8, 3), to: (0, 0, 0))"), undefined);
});
test("round sides have a gradient in all kinds of files", () => {
  const p = compile("circle(1).raised(1).seen(from: (0, -8, 3)) #teal\nball(0.5).at((0, 0, 0)).seen(from: (0, -8, 3)) #gold"),
    { canvas } = picture(p, { width: 300, height: 300, svg: true });
  const text = canvas.toString();
  assert.match(text, /<linearGradient/);
  assert.match(text, /<radialGradient/);
  assert.doesNotMatch(text, /NaN|undefined/);
});
