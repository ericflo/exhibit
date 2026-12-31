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
  const eye = [[3, -7, 4], [0.5, 1, 0.3], 1.4],
    E = camera(...eye),
    text = "(from: (3, -7, 4), to: (0.5, 1, 0.3), zoom: 1.4)";
  for (const q of [[0, 0, 0], [1, 2, 0.5], [-2, 1, 3], [4, 9, -1]]) {
    const at = spot(E, q).slice(0, 2),
      point = says(`eye = ${text}\np = (${q}).seen(eye)\n"{p.x as 0.0000} {p.y as 0.0000}"`).split(" ").map((v) => +v.replace("−", "-"));
    close(point, at, 6e-5);
    close(dots(seen(`dot((${q}))`, "eye", 0, `eye = ${text}`))[0], at);
    // The direction that a view has at this place leads to the point.
    const L = lens(...eye, 2, 2),
      way = L.look(...L.to(q)),
      to = q.map((v, i) => v - eye[0][i]);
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
      E = camera([5, -8, 6], [0, 0, 0.5], 1),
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
};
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
    solids.sort((a, b) => a.by - b.by);
    const w = 2 * PI * r(),
      from = [9 * cos(w), 9 * sin(w), 12 * (r() - 0.3)],
      E = camera(from, [0, 0, 1], 1),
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
  for (const eye of ["from: (3, -8, 5)", "from: (-6, 5, 2)", "from: (0, 0, 9)"]) {
    const all = seen("square(1).raised(1).at(1, 1)\nsquare(6)\ncircle(1)\nring(2)", eye),
      kinds = [...new Set(all.map((m) => m.i))],
      [block, floor, circle, ring] = [...kinds].sort((a, b) => a - b);
    assert.deepEqual(kinds, [floor, circle, ring, block], eye);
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
  const ring = seen("ring(2).pen(0.1)", "from: (0, -8, 3)"),
    pens = ring.map((m) => m.pen);
  assert.ok(ring.length > 4 && Math.max(...pens) > 1.4 * Math.min(...pens), "a curve is cut into pieces");
  const flat = leaves(marks("line((0, -4, 0), (0, 8, 0)).seen(from: (0, -8, 3)).pen(0.02)"));
  assert.deepEqual(flat.map((m) => m.pen), [0.02]);
  assert.ok(!leaves(marks("line((0, -4, 0), (0, 8, 0)).seen(from: (0, -8, 3))"))[0].pen);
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
  assert.match(says("circle(1).seen(from: (1, 2))"), /^from is a point in space, but this is a point\.$/);
  assert.match(says("circle(1).seen(to: (0, 0, 1))"), /needs a value for “from”/);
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
