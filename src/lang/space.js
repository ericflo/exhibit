// Pictures in space. x goes to the right, y away from us and z up, so a flat picture lies on the ground, where z is 0. A
// camera makes a flat picture of what it sees, in which near things cover the ones behind them.
import { ID, PLAIN, around, bounds, corners, flatten, leaves, loops, mul } from "./run.js";
const { abs, asin, atan2, cos, hypot, max, min, sin, sqrt } = Math;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => {
    const l = hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  middle = (all) => all.reduce((s, q) => [s[0] + q[0] / all.length, s[1] + q[1] / all.length, s[2] + q[2] / all.length], [0, 0, 0]),
  scaleOf = (m) => sqrt(abs(m[0] * m[3] - m[1] * m[2]));
// The light on a ball comes from here.
const LIGHT = unit([-0.45, -0.65, 0.9]);

// ---------------------------------------------------------------- cameras
// A camera at a place, which looks at another place. It shows the same as the one of a view, whose shader is in shaders.js:
// with a zoom of 1, the square from −1 to 1 is 45° wide.
export function camera(from, to, zoom) {
  const ahead = unit(sub(to, from)),
    right = hypot(ahead[0], ahead[1]) < 1e-6 ? [1, 0, 0] : unit([ahead[1], -ahead[0], 0]);
  return { from, ahead, right, up: cross(right, ahead), k: 2.4 * zoom, near: 0.01 * hypot(...sub(to, from)) };
}
// One that is so far away that nothing gets smaller with distance
function distant(yaw, pitch) {
  const [c, s, a, b] = [cos(yaw), sin(yaw), cos(pitch), sin(pitch)];
  return { from: null, ahead: [s * a, c * a, -b], right: [c, -s, 0], up: [s * b, c * b, a], near: -Infinity };
}
const depth = (E, q) => (E.from ? dot(sub(q, E.from), E.ahead) : dot(q, E.ahead));
// Where a camera sees a point, and how many units of the picture one unit of space has there. A point behind the camera isn't
// seen.
export function spot(E, q) {
  if (!E.from) return [dot(q, E.right), dot(q, E.up), 1];
  const d = sub(q, E.from),
    z = dot(d, E.ahead),
    k = E.k / z;
  return z > 0 && z >= 0.99 * E.near ? [k * dot(d, E.right), k * dot(d, E.up), k] : null;
}
// Converts between a place and the angles and the distance at which it looks at a point
export const place = ([yaw, pitch, r], to) => [to[0] + r * cos(pitch) * sin(yaw), to[1] - r * cos(pitch) * cos(yaw), to[2] + r * sin(pitch)];
export const polar = (from, to) => {
  const d = sub(from, to),
    r = hypot(...d);
  return [hypot(d[0], d[1]) < 1e-6 * r ? 0 : atan2(d[0], -d[1]), asin(d[2] / r), r];
};
// A camera on the way from one place to another. It goes around what it looks at, by the shorter way.
export function flown(a, b, k) {
  const to = between(a.to, b.to, k),
    [[yaw, pitch, far], end] = [a, b].map((x) => polar(x.from, x.to)),
    turn = end[0] - yaw - 2 * Math.PI * Math.round((end[0] - yaw) / (2 * Math.PI));
  return { from: place([yaw + k * turn, pitch + k * (end[1] - pitch), far * (end[2] / far) ** k], to), to, zoom: a.zoom * (b.zoom / a.zoom) ** k };
}
// Where a camera is after the reader has turned it. orbit has the two angles and how much farther away it is.
export function orbited(from, to, orbit) {
  if (!orbit || (!orbit[0] && !orbit[1] && (orbit[2] ?? 1) === 1)) return from;
  const [yaw, pitch, far] = polar(from, to);
  return place([yaw + orbit[0], max(-1.45, min(1.45, pitch + orbit[1])), far * (orbit[2] ?? 1)], to);
}

// ---------------------------------------------------------------- planes
// The plane that a flat picture is drawn in has 12 numbers: where its x, its y and the direction out of it point to, and
// where its origin is.
export const FLOOR = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const inPlane = (A, x, y, z) => [A[0] * x + A[3] * y + A[6] * z + A[9], A[1] * x + A[4] * y + A[7] * z + A[10], A[2] * x + A[5] * y + A[8] * z + A[11]];
// Where the plane B is, if A is where its space is
export const onto = (A, B) => {
  const o = inPlane(A, 0, 0, 0),
    turned = (i) => sub(inPlane(A, B[i], B[i + 1], B[i + 2]), o);
  return [...turned(0), ...turned(3), ...turned(6), ...inPlane(A, B[9], B[10], B[11])];
};
// A plane after a transformation in it, at a height z above it
export const planeAt = (m, z = 0) => [m[0], m[1], 0, m[2], m[3], 0, 0, 0, scaleOf(m), m[4], m[5], z];
// One that is tilted up around its x axis
export const tilted = (a) => [1, 0, 0, 0, cos(a), sin(a), 0, -sin(a), cos(a), 0, 0, 0];
const across = (A) => cross(A.slice(0, 3), A.slice(3, 6));
export const sizeOf = (A) => sqrt(hypot(...across(A)));

const placed = ({ plane: A }, [x, y, z = 0]) => (A ? inPlane(A, x, y, z) : [x, y, z]);
const pointsOf = (x) => (x.m === "circle" && !x.ball ? around(x.p, x.r, 8).map((p) => [...p, x.p[2] ?? 0]) : x.pts ?? (x.p ? [x.p] : [])).map((p) => placed(x, p));
const pointsIn = (marks) => marks.flatMap((x) => (x.m === "layer" ? pointsIn(x.of) : pointsOf(x)));
// Whether anything in a picture isn't flat
const deep = (marks) => marks.some((x) => x.plane || x.m === "facing" || x.ball || (x.m === "layer" ? deep(x.of) : (x.pts?.[0] ?? x.p)?.length === 3));
const wordy = (marks) => marks.some((x) => x.m === "text" || x.m === "plate" || (x.m === "layer" && wordy(x.of)));

// ---------------------------------------------------------------- solids
// The solid that a flat shape makes when it is raised by h, as its sides. A line makes a wall, and a text only moves up. edges:
// only the lines between the sides. beside has the directions of the sides that are next to each line of an outline.
export function raise(x, h, edges) {
  if (x.m === "layer") return [{ ...x, of: x.of.flatMap((y) => raise(y, h, edges)) }];
  if (x.m !== "circle" && x.m !== "path") return [x.p ? { ...x, p: [x.p[0], x.p[1], (x.p[2] ?? 0) + h] } : x];
  const { p, r, pts, cuts, closed, fill, ...look } = x,
    solid = fill || closed || !pts,
    z = (p ?? pts[0])?.[2] ?? 0,
    [low, high] = h < 0 ? [z + h, z] : [z, z + h],
    at = ([x, y], z) => [x, y, z],
    all = (pts ? loops(x) : [around(p, r, ROUND)]).map((l) => l.filter((q, i) => ((a) => a !== q && (a[0] !== q[0] || a[1] !== q[1]))(l.at(i - 1)) || (!solid && !i))),
    area = (l) => l.reduce((sum, [x, y], i) => sum + x * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * y, 0),
    most = all.reduce((a, b) => (abs(area(b)) > abs(area(a)) ? b : a)),
    // The outer line goes around counterclockwise.
    rings = solid && area(most) < 0 ? all.map((l) => l.reverse()) : all,
    side = (l, i) => (([a, b]) => [b[1] - a[1], a[0] - b[0], 0])([l.at(i % l.length), l.at((i + 1) % l.length)]),
    // How much the outline turns at a corner, as the sine of the angle, and whether it is round there
    bend = (l, i) => (([a, b]) => (a[0] * b[1] - a[1] * b[0]) / (hypot(...a) * hypot(...b) || 1))([side(l, i - 1), side(l, i)]),
    round = (l, i) => bend(l, i) > 0 && bend(l, i) < SHARP,
    one = (k, pts, more) => ({ ...look, m: "path", k: `${x.k}/${k}`, pts, ...more });
  if (edges && solid)
    return rings.flatMap((l, j) => [
      ...[low, high].map((z, i) => one(`${j}${"bt"[i]}`, l.map((q) => at(q, z)), { closed: true })),
      ...l.map((q, i) => {
        // At a corner there is a line. Where the side is round, there is one only at the rim of what can be seen.
        return one(`${j}|${i}`, [at(q, low), at(q, high)], abs(bend(l, i)) > SHARP ? {} : { rim: [side(l, i - 1), side(l, i)] });
      }),
    ]);
  const face = (k, pts, beside, more) => one(k, pts, { closed: true, fill: true, solid: solid ? "body" : "wall", beside, ...more }),
    wall = (l, j) => (i) => {
      const [a, b] = [l[i], l[(i + 1) % l.length]],
        beside = solid ? [[0, 0, -1], side(l, i + 1), [0, 0, 1], side(l, i - 1)] : [null, i < l.length - 2, null, i > 0];
      return face(`${j}/${i}`, [at(a, low), at(b, low), at(b, high), at(a, high)], beside, { paint: undefined });
    },
    // A part of the outline without corners makes one round side.
    curved = (l, j, from, count) => {
      const way = Array.from({ length: count + 1 }, (_, i) => l[(from + i) % l.length]);
      return one(`${j}~${from}`, way.flatMap((q) => [at(q, low), at(q, high)]), { closed: true, fill: true, paint: undefined, round: { way, low, high, beside: [side(l, from - 1), side(l, from + count)] } });
    },
    walls = rings.flatMap((l, j) => {
      const n = solid ? l.length : l.length - 1,
        // Where a side begins that isn't the round continuation of the one before it
        begins = solid ? l.map((_, i) => i).filter((i) => !round(l, i)) : l.slice(0, -1).map((_, i) => i);
      if (!begins.length) return [curved(l, j, 0, n)];
      return begins.flatMap((from, k) => {
        const count = (k + 1 < begins.length ? begins[k + 1] : solid ? begins[0] + n : n) - from;
        return count > 2 ? [curved(l, j, from, count)] : Array.from({ length: count }, (_, i) => wall(l, j)((from + i) % l.length));
      });
    });
  if (!solid) return walls;
  const ends = rings.slice(0, -1).reduce((all, l) => [...all, (all.at(-1) ?? 0) + l.length], []),
    more = ends.length ? { cuts: ends } : {},
    under = rings.flatMap((l) => l.map((q, i) => [q, side(l, i - 1)]).reverse());
  return [
    face("t", rings.flat().map((q) => at(q, high)), rings.flatMap((l) => l.map((_, i) => side(l, i))), more),
    face("b", under.map(([q]) => at(q, low)), under.map(([, n]) => n), more),
    ...walls,
  ];
}
// How the directions out of a solid are turned with the plane A that it stands on
function turning(A) {
  if (!A) return (n) => n;
  const [x, y, z] = [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)],
    [a, b, c] = [cross(y, z), cross(z, x), cross(x, y)];
  return (n) => [0, 1, 2].map((i) => a[i] * n[0] + b[i] * n[1] + c[i] * n[2]);
}
// Whether the camera sees a side that has the point q and faces the direction n
const visible = (E, q, n) => (E.from ? dot(n, sub(E.from, q)) : -dot(n, E.ahead)) > 0;

// The number of corners that a circle has here, the most colors on a round side, and the sine of the angle at which an outline
// has a corner
const ROUND = 96,
  TONES = 24,
  SHARP = 0.35;
// The round side of a solid. What can be seen of it is one shape, whose color changes from one edge to the other. A side that
// goes far around can have two such parts.
function roundSide(x, C, out) {
  const { E } = C,
    { way, low, high, beside } = x.round,
    n = way.length - 1,
    closed = way[0] === way[n],
    at = ([a, b], z) => placed(x, [a, b, z]),
    turned = turning(x.plane),
    // The directions out of the sides, as long as the sides are
    normal = way.slice(1).map((b, i) => turned([b[1] - way[i][1], way[i][0] - b[0], 0])),
    seen = normal.map((v, i) => visible(E, at(way[i], low), v));
  let found = 0;
  seen.forEach((s, from) => {
    if (!s || (closed ? seen.at(from - 1) : seen[from - 1])) return;
    let count = 1;
    while (count < n && (closed ? seen[(from + count) % n] : seen[from + count])) count++;
    const steps = Array.from({ length: count + 1 }, (_, i) => i),
      arc = steps.map((i) => way[closed ? (from + i) % n : from + i]),
      world = [...arc.map((q) => at(q, low)), ...arc.map((q) => at(q, high)).reverse()];
    if (!world.every(C.see)) return;
    // For what is in front of it and behind it, it counts as the flat card between its two edges.
    const [foot, head] = [[0, count], [count + 1, 2 * count + 1]].map((ends) => middle(ends.map((i) => world[i]))),
      flat = unit(cross(sub(world[count], world[0]), sub(head, foot))),
      face = visible(E, world[0], flat) ? flat : flat.map((v) => -v),
      // In the picture, its color is the same along lines that are parallel to its axis.
      lean = (([a, b], [c, d]) => atan2(c - a, b - d))(C.to(foot), C.to(head)),
      across = (q) => (([a, b]) => a * cos(lean) + b * sin(lean))(C.to(at(q, (low + high) / 2))),
      [a, b] = [across(arc[0]), across(arc[count])],
      // Between a long side and a short one, it faces nearly where the long one does.
      outward = (i) => unit([0, 1, 2].map((j) => [i - 1, i].filter((k) => k >= 0 && k < count).reduce((sum, k) => sum + normal[(from + k) % n][j], 0))),
      stops = (count > TONES ? Array.from({ length: TONES + 1 }, (_, i) => Math.round((i * count) / TONES)) : steps).map((i) => [(across(arc[i]) - a) / (b - a || 1), shaded(x.ink, outward(i))]),
      parts = steps.slice(1),
      meets = (end, i) => !closed && end && visible(E, world[i], turned(beside[+!!i])),
      seams = [
        ...(visible(E, head, turned([0, 0, 1])) ? parts.map((i) => [count + i, count + 1 + i]) : visible(E, foot, turned([0, 0, -1])) ? parts.map((i) => [i - 1, i]) : []),
        ...(meets(!from, 0) ? [[0, 2 * count + 1]] : []),
        ...(meets(from + count === n, count) ? [[count, count + 1]] : []),
      ],
      tone = { line: [a * cos(lean), a * sin(lean), b * cos(lean), b * sin(lean)], stops };
    out.push({ marks: [{ ...x, k: found++ ? `${x.k}.${found}` : x.k, plane: undefined, round: undefined, pts: world.map(C.to), seams, tone }], world, n: face, d: dot(face, world[0]) });
  });
}

// ---------------------------------------------------------------- without a camera
// The marks of a picture as the reader sees them. One in space is seen from the front if it has no camera, and the reader can
// turn it. all has its marks in space.
export function sight(pic, cam, orbit = null) {
  const flat = flatten(pic, ID, { ...PLAIN, orbit });
  if (!deep(flat)) return { marks: flat, all: flat, space: false };
  const all = wordy(flat) ? flatten(pic, ID, { ...PLAIN, orbit, space: FLOOR }) : flat;
  return { marks: Object.assign(look(all, distant(cam.yaw, cam.pitch)), { next: all.next }), all, space: true };
}
// A frame that contains such a picture from all sides
export function hull(marks, pitch) {
  let [r, low, high] = [0, Infinity, -Infinity];
  for (const [x, y, z] of pointsIn(marks)) (r = max(r, hypot(x, y))), (low = min(low, z)), (high = max(high, z));
  const b = sin(pitch) * r;
  return low > high ? null : [-r, low * cos(pitch) - b, r, high * cos(pitch) + b];
}

// ---------------------------------------------------------------- what a camera sees
// Turns marks in space into flat ones. m is what happens to the picture after that, size is how large half of it is, and st is
// the style around it.
export function look(marks, E, { m = ID, size = 1, st = null } = {}) {
  const by = mul(m, [size, 0, 0, size, 0, 0]),
    wide = scaleOf(by),
    // The place of a point in the picture, and with see also the size of a unit of space there
    to = (q) => {
      const { from, right, up } = E,
        k = from ? E.k / depth(E, q) : 1,
        x = k * (from ? dot(q, right) - dot(from, right) : dot(q, right)),
        y = k * (from ? dot(q, up) - dot(from, up) : dot(q, up));
      return [by[0] * x + by[2] * y + by[4], by[1] * x + by[3] * y + by[5]];
    },
    see = (q) => {
      const z = E.from ? depth(E, q) : 1;
      return z > 0 && z >= 0.99 * E.near ? [...to(q), ((E.k ?? 1) * wide) / z] : null;
    },
    out = inOrder(things(marks, { E, see, to, m, st }), E);
  for (const x of leaves(out)) x.deep = true; // dragging it turns the picture (see grab.js)
  out.lost = marks.lost;
  return out;
}
const ALWAYS = new Set(["gpu", "sound", "frame", "paper"]);
// What is drawn at once: its marks in the picture, its points in space, and the plane that they are in if there is one. A line
// is cut into parts later.
function things(marks, C) {
  const out = [];
  for (const x of marks) {
    if (ALWAYS.has(x.m)) out.push({ marks: [x], always: true });
    else if (x.round) roundSide(x, C, out);
    else if (x.m === "path") outline(x, C, out);
    else if (x.m === "circle" && !x.ball) outline({ ...x, m: "path", p: undefined, closed: true, pts: around(x.p, x.r, 96).map((p) => [...p, x.p[2] ?? 0]) }, C, out);
    else if (x.m === "layer") layer(x, C, out);
    else if (x.m === "text" && x.sized) printed(x, C, out);
    else {
      const q = placed(x, x.p),
        p = C.see(q);
      if (!p) continue;
      const { E } = C,
        now = { ...x, plane: undefined, ball: undefined, p: [p[0], p[1]], ink: x.ball ? { side: [x.ink, 0] } : x.ink };
      if (x.m === "facing") out.push(towards(facing(x, p, C), q, C));
      else if (x.ball) out.push({ ...towards([{ ...now, r: x.r * p[2], light: [dot(LIGHT, E.right), dot(LIGHT, E.up)] }], q, C), ball: x.r });
      else out.push({ marks: [now], world: [q] }); // a dot or a label
    }
  }
  return out.filter((t) => t.line || t.marks.length);
}
// What faces the camera is in a plane that is parallel to the picture.
const towards = (marks, q, { E }) => ({ marks, world: [q], n: E.ahead.map((v) => -v), d: -dot(E.ahead, q) });
function facing(x, p, { m, st }) {
  const k = x.free ? 1 : (x.size * p[2]) / scaleOf(m),
    all = flatten(x.pic, mul([m[0], m[1], m[2], m[3], p[0], p[1]], [k, 0, 0, k, 0, 0]), { ...x.st, ...(x.free && st && { letter: st.letter, thick: x.st.thick * x.size }) });
  return x.alpha < 1 ? all.map((y) => ({ ...y, alpha: y.alpha * x.alpha })) : all;
}
// Letters that lie in a plane. Within one line of text, the perspective doesn't change much.
function printed(x, C, out) {
  const world = [...corners(x).map((c) => [...c, x.p[2] ?? 0]), x.p].map((p) => placed(x, p)),
    p = C.see(world.at(-1)),
    plane = planeOf(x, C.E);
  if (plane.edge || !world.every(C.see)) return;
  const J = slant(x, x.p, x.size, C),
    [a, b, c, d] = x.lin ?? ID,
    lin = [J[0] * a + J[2] * b, J[1] * a + J[3] * b, J[0] * c + J[2] * d, J[1] * c + J[3] * d],
    k = scaleOf(lin) || 1e-9;
  out.push({ marks: [{ ...x, plane: undefined, p: [p[0], p[1]], lin: lin.map((v) => v / k), size: x.size * k, wide: x.wide * k }], world, ...plane });
}
// How far a step along the x and the y of a plane goes in the picture, near a point of the plane
function slant(x, [px, py, pz = 0], size, C) {
  const e = 1e-4 * size,
    [a, b, c, d] = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([i, j]) => C.see(placed(x, [px + i, py + j, pz])) ?? [0, 0]);
  return [a[0] - b[0], a[1] - b[1], c[0] - d[0], c[1] - d[1]].map((v) => v / (2 * e));
}
// Marks that are drawn as one picture. If they are all in the same plane, so is the picture.
function layer(x, C, out) {
  const inside = things(x.of, C);
  if (!inside.length) return;
  const [first] = inside,
    world = inside.flatMap((t) => t.world ?? []),
    same = first.n && inside.every((t) => t.n && abs(t.d - first.d) < 1e-6 * (1 + abs(first.d)) && dot(t.n, first.n) > 1 - 1e-6),
    k = (world.length && C.see(middle(world))?.[2]) || 0,
    more = { of: inOrder(inside, C.E), plane: undefined };
  if (x.blur) more.blur = x.blur * k;
  if (x.lift) more.lift = [x.lift[0] * k, x.lift[1] * k, x.lift[2]];
  if (x.clip) more.clip = x.clip.map((pts) => before(pts.map((p) => placed(x, p)), C.E).map(C.to)).filter((pts) => pts.length > 2);
  if (x.stencil) more.stencil = { ...x.stencil, of: inOrder(things(x.stencil.of, C), C.E) };
  out.push({ marks: [{ ...x, ...more }], world, ...(same && { n: first.n, d: first.d }) });
}
// The plane that a mark is in, with its normal on the side that is seen. front: whether that is the outer side of a solid, from
// where its corners go around counterclockwise.
function planeOf(x, E, world) {
  let n = x.plane ? unit(across(x.plane)) : [0, 0, 1],
    [q] = world ?? [placed(x, x.p)];
  if (x.solid || x.pts?.some((p) => (p[2] ?? 0) !== (x.pts[0][2] ?? 0))) {
    if (!x.closed && !x.fill) return null;
    // Newell's method, which also works if the points aren't quite in one plane
    const sum = [0, 0, 0];
    world.forEach((a, i) => {
      const b = world[(i + 1) % world.length];
      for (const [j, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) sum[j] += (a[u] - b[u]) * (a[v] + b[v]);
    });
    n = unit(sum);
    q = middle(world);
  }
  const d = dot(n, q),
    side = E.from ? dot(n, E.from) - d : -dot(n, E.ahead);
  if (abs(side) < 1e-9 * (1 + abs(d))) return { edge: true };
  return side > 0 ? { n, d, front: true } : { n: n.map((v) => -v), d: -d, front: false };
}
// The part of a closed shape that is in front of the camera
function before(pts, E) {
  const z = pts.map((q) => depth(E, q) - E.near);
  if (z.every((v) => v >= 0)) return pts;
  return pts.flatMap((b, i) => {
    const j = i ? i - 1 : pts.length - 1,
      cut = z[i] < 0 !== z[j] < 0 ? [between(pts[j], b, z[j] / (z[j] - z[i]))] : [];
    return z[i] < 0 ? cut : [...cut, b];
  });
}
const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function outline(x, C, out) {
  const { E } = C,
    world = x.plane || x.pts[0]?.length !== 3 ? x.pts.map((p) => placed(x, p)) : x.pts,
    plane = world.length && planeOf(x, E, world),
    more = { plane: undefined, solid: undefined, beside: undefined, rim: undefined },
    // The separate outlines of a shape with holes, or the pieces of a line
    parts = loops({ pts: world, cuts: x.cuts });
  if (!world.length) return;
  // The rim of a round solid is where only one of the two sides that meet there can be seen.
  const turned = (x.rim || x.beside) && turning(x.plane);
  if (x.rim && visible(E, world[0], turned(x.rim[0])) === visible(E, world[0], turned(x.rim[1]))) return;
  if (x.solid) {
    // The far sides of a solid can't be seen, but those of a wall can.
    if (!plane || plane.edge || (x.solid === "body" && !plane.front)) return;
    more.ink = shaded(x.ink, plane.n);
  }
  if (!x.fill) {
    for (const l of parts) out.push({ line: { ...x, ...more }, world: x.closed ? [...l, l[0]] : l, n: plane?.n, d: plane?.d, whole: !x.cuts, C });
    return;
  }
  if (!plane || plane.edge) return;
  const seen = parts.map((l) => before(l, E)).filter((l) => l.length > 2);
  if (!seen.length) return;
  let at = 0;
  // Where two sides that can be seen meet, a thin line of what is behind them would show.
  if (x.beside && seen.every((l, i) => l === parts[i])) {
    more.seams = parts.flatMap((l) => {
      const from = at;
      at += l.length;
      return l.map((_, i) => [from + i, from + ((i + 1) % l.length)]);
    }).filter(([i]) => (x.beside[i]?.length ? visible(E, world[i], turned(x.beside[i])) : x.beside[i]));
    at = 0;
  }
  if (x.paint) more.paint = painted(x, C);
  out.push({ marks: [{ ...x, ...more, pts: seen.flat().map(C.to), cuts: seen.length > 1 ? seen.slice(0, -1).map((l) => (at += l.length)) : undefined }], world, n: plane.n, d: plane.d });
}
// A color for each point needs the points of the shape. In perspective they are only right near its middle.
function painted(x, C) {
  const { paint } = x,
    { m, box: [x0, y0, x1, y1] = [0, 0, 0, 0] } = paint;
  if (!m) return paint;
  const [a, b] = [(x0 + x1) / 2, (y0 + y1) / 2],
    at = [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5], x.pts[0][2] ?? 0],
    J = slant(x, at, scaleOf(m) * max(x1 - x0, y1 - y0, 1e-9), C),
    p = C.see(placed(x, at)) ?? [0, 0];
  return { ...paint, m: mul([...J, p[0] - J[0] * at[0] - J[2] * at[1], p[1] - J[1] * at[0] - J[3] * at[1]], m) };
}
// The color of a side of a solid. The front and the back have the color itself, the top is lighter, and the sides to the left and
// to the right are darker by different amounts, so that the corners can be seen from everywhere. What is round is lightest a bit
// left of the middle.
function shaded(ink, [x, y, z]) {
  return { side: [ink, 0.28 * (z - x * x) - 0.07 * x - 0.3 * x * y * y] };
}

// ---------------------------------------------------------------- order
// Draws the far things first. If one of two things that overlap in the picture is on the far side of the plane of the other, it
// is drawn before it, wherever their middles are: a floor comes before what stands on it. What is in the same plane keeps its
// order.
function inOrder(all, E) {
  const faces = all.filter((t) => t.n && t.marks),
    list = all.flatMap((t) => (t.line ? strokes(t, faces, E) : t.always ? [] : [t]));
  list.forEach((t, i) => {
    t.i = i;
    t.far = 0;
    for (const q of t.world) t.far += depth(E, q) / t.world.length;
  });
  list.sort((a, b) => b.far - a.far || a.i - b.i);
  let deck = 0;
  return [...all.filter((t) => t.always), ...(faces.length ? settled(list) : list)].flatMap((t) => t.marks).map((x) => {
    if (ALWAYS.has(x.m)) return x;
    const light = !!x.glow && x.m !== "text" && x.m !== "plate";
    deck += (deck & 1) === +light ? 0 : 1;
    x.level = deck;
    return x;
  });
}
const boxOf = (t) => (t.box === undefined ? (t.box = bounds(t.marks) ?? null) : t.box);
const apart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
// Whether the points of b are on our side of the plane of a (1), on the other side (−1), in it (0) or on both sides (2)
function side(a, b) {
  let lo = 0,
    hi = 0,
    most = abs(a.d);
  for (const q of b.world) {
    const v = dot(a.n, q) - a.d;
    (lo = min(lo, v)), (hi = max(hi, v)), (most = max(most, abs(q[0]), abs(q[1]), abs(q[2])));
  }
  const e = 1e-6 * most + 1e-12;
  return hi <= e ? (lo >= -e ? 0 : -1) : lo >= -e ? 1 : 2;
}
// Whether a has to be drawn before b (1), after it (−1), or whether their planes don't say so (0)
function first(a, b) {
  if (b.ball && a.thin) return -first(b, a);
  if (a.thin && b.thin && (a.cut || b.cut)) return 0;
  const s = a.n ? side(a, b) : 2,
    u = b.n ? side(b, a) : 2;
  // The part of a line that is inside a ball can't be seen.
  if (a.ball && b.thin) return s === -1 || b.world.every((q) => hypot(...sub(q, a.world[0])) < 1.0001 * a.ball) ? -1 : 1;
  if ((s === 0 && !b.ball) || (u === 0 && !a.ball)) return a.i < b.i ? 1 : -1;
  // a can come first if b is on our side of it, or if a is on the far side of b. If b could come first too, neither covers
  // the other.
  const before = s === 1 || s === 0 || u === -1,
    after = u === 1 || u === 0 || s === -1;
  return before === after ? 0 : before ? 1 : -1;
}
// Puts things in an order in which each comes after what it covers. sorted has the far ones first.
function settled(sorted) {
  const needs = new Map(sorted.map((t) => [t, []])),
    open = [];
  for (const t of sorted.filter(boxOf).sort((a, b) => a.box[0] - b.box[0])) {
    for (let i = open.length; i-- > 0; ) {
      const o = open[i];
      if (o.box[2] <= t.box[0]) open.splice(i, 1);
      else if ((t.n || o.n) && !apart(o.box, t.box)) {
        const s = first(o, t);
        if (s) needs.get(s > 0 ? t : o).push(s > 0 ? o : t);
      }
    }
    open.push(t);
  }
  const out = [],
    done = new Set();
  // Thousands of things can depend on each other in a row, so this has a list of its own and doesn't call itself.
  for (const t of sorted) {
    const way = done.has(t) ? [] : [[t, 0]];
    done.add(t);
    while (way.length) {
      const at = way.at(-1),
        next = needs.get(at[0])[at[1]++];
      if (!next) out.push(way.pop()[0]);
      else if (!done.has(next)) done.add(next), way.push([next, 0]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- lines
// The parts of a line. It ends where it goes behind the camera, and it is cut where it goes through the plane of something that
// it passes in the picture, so that one part can be in front of that and the other one behind it.
function strokes(t, faces, E) {
  const { line: x, C, world: pts } = t,
    parts = [];
  for (const world of ahead(pts, E)) {
    const flat = world.map(C.to),
      own = { world, n: t.n, d: t.d, marks: [{ m: "path", pts: flat }] },
      by = faces.filter((f) => boxOf(f) && boxOf(own) && !apart(grown(f.box), grown(own.box)) && (f.ball || (side(f, own) === 2 && !(own.n && abs(side(own, f)) === 1))));
    if (by.length) for (const part of divided(world, by)) parts.push([part, part.map(C.to)]);
    else parts.push([world, flat]);
  }
  const whole = t.whole && parts.length === 1 && parts[0][0].length === pts.length;
  let at = 0;
  return parts.flatMap(([world, flat], j) => {
    const from = at / pts.length;
    at += world.length - 1;
    const more = whole ? null : { k: `${x.k}~${j}`, closed: false, cuts: undefined, head: x.head && j === parts.length - 1, trail: x.trail && [from, min(1, at / pts.length)] };
    if (whole && x.closed) flat.pop();
    return penned(more ? { ...x, ...more } : x, flat, world, C).map((mark) => ({ marks: [mark], world, n: t.n, d: t.d, thin: true, cut: !whole }));
  });
}
// The parts of a line that are in front of the camera
function ahead(pts, E) {
  if (!E.from) return [pts];
  const out = [[]];
  let last;
  pts.forEach((q, i) => {
    const z = depth(E, q) - E.near;
    if (i && z < 0 !== last < 0) out.at(-1).push(between(pts[i - 1], q, last / (last - z)));
    if (z >= 0) out.at(-1).push(q);
    else if (out.at(-1).length) out.push([]);
    last = z;
  });
  return out.filter((run) => run.length > 1);
}
const grown = ([a, b, c, d]) => [a - 1e-9, b - 1e-9, c + 1e-9, d + 1e-9];
// The pieces of a line between the planes that it goes through, and the balls
function divided(pts, faces) {
  if (!faces.length) return [pts];
  const out = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]],
      at = faces.flatMap(({ n, d, ball, world: [q] }) => {
        const [u, v] = [dot(n, a) - d, dot(n, b) - d],
          through = u < 0 !== v < 0 ? [u / (u - v)] : [];
        if (!ball) return through;
        const way = sub(b, a),
          from = sub(a, q),
          [l, h] = [dot(way, way) || 1e-30, dot(way, from)],
          root = sqrt(h * h - l * (dot(from, from) - ball * ball));
        return root >= 0 ? [...through, (-h - root) / l, (-h + root) / l] : through;
      });
    for (const k of at.filter((k) => k > -1e-9 && k < 1 + 1e-9).sort((x, y) => x - y)) {
      const run = out.at(-1),
        p = k < 1e-9 ? a : k > 1 - 1e-9 ? b : between(a, b, k);
      if (run.at(-1) !== p) run.push(p);
      if (run.length > 1) out.push([p]);
    }
    if (out.at(-1).at(-1) !== b) out.at(-1).push(b);
  }
  return out.filter((run) => run.length > 1);
}
// A line whose width is given in units of space gets thinner with distance.
function penned(x, pts, world, C) {
  if (!x.pen) return [Object.assign(x, { pts })];
  const ks = world.map((q) => C.see(q)[2]),
    [lo, hi] = [min(...ks), max(...ks)],
    even = (pts, k, more) => ({ ...x, pts, pen: x.pen * k, ...(x.dash?.length && { dash: x.dash.map((v, i) => (i < 3 ? v * k : v)) }), ...more });
  if (hi < 1.06 * lo || x.dash || x.trail || x.head) return [even(pts, sqrt(lo * hi))];
  if (pts.length === 2) return [{ ...x, fill: true, closed: true, pen: undefined, pts: tapered(pts, ks.map((k) => (k * x.pen) / 2)) }];
  const out = [];
  let from = 0;
  for (let i = 1; i < pts.length; i++) {
    const part = ks.slice(from, i + 1),
      [a, b] = [min(...part), max(...part)];
    if (b < 1.06 * a && i < pts.length - 1) continue;
    out.push(even(pts.slice(from, i + 1), sqrt(a * b), { k: `${x.k}~${out.length}`, closed: false }));
    from = i;
  }
  return out;
}
// The outline of a straight line with round ends that is wider at one end than at the other
function tapered([a, b], [r, s]) {
  const way = atan2(b[1] - a[1], b[0] - a[0]),
    end = (p, r, from) => Array.from({ length: 9 }, (_, i) => from + (i * Math.PI) / 8).map((w) => [p[0] + r * cos(w), p[1] + r * sin(w)]);
  return [...end(a, r, way + Math.PI / 2), ...end(b, s, way - Math.PI / 2)];
}

// ---------------------------------------------------------------- coming in
// Marks in space at a part k of the way in. What grows does so from the ground up, and what rises comes from below.
export function arriving(marks, way, k, far) {
  const all = pointsIn(marks);
  if (!all.length) return marks;
  const [lo, hi] = [min, max].map((f) => [0, 1, 2].map((i) => f(...all.map((q) => q[i])))),
    [x, y, z] = middle([lo, hi]),
    size = sub(hi, lo),
    [wx, wy, wz] = way === "grow" ? (size[2] > 1e-9 ? [1, 1, k] : size[0] > 2 * size[1] ? [k, 1, 1] : [1, k, 1]) : way === "pop" ? [k, k, k] : way ? [1, 1, 1] : [0.84 + 0.16 * k, 0.84 + 0.16 * k, 0.84 + 0.16 * k],
    [cx, cy, cz] = way === "grow" ? lo : [x, y, z],
    down = way === "rise" ? (1 - k) * (far ?? 0.1 * hypot(...size)) : 0,
    G = [wx, 0, 0, 0, wy, 0, 0, 0, wz, cx * (1 - wx), cy * (1 - wy), cz * (1 - wz) - down],
    go = (x) => {
      const more = { plane: onto(G, x.plane ?? FLOOR) };
      if (x.m === "layer") more.of = x.of.map(go);
      if (x.ball) more.r = x.r * sizeOf(G);
      if (x.m === "facing" && !x.free) more.size = x.size * sizeOf(G);
      return { ...x, ...more };
    };
  return Object.assign(marks.map((x) => (ALWAYS.has(x.m) ? x : go(x))), { lost: marks.lost });
}
