// Pictures in space. x goes to the right, y away from us and z up, so a flat picture lies on the ground, where z is 0. A
// camera makes a flat picture of what it sees, in which near things cover the ones behind them.
import { ID, PLAIN, around, bounds, copied, corners, cutoff, facets, flatten, leaves, loops, mul, onWay, pathOf } from "./run.js";
import { bright } from "./color.js";
import { CAMERA } from "./types.js";
const { abs, asin, atan2, ceil, cos, exp, expm1, hypot, log, max, min, round, sin, sqrt, tan } = Math;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  distance = (a, b) => sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2),
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => {
    const l = hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  middle = (all) => all.reduce((s, q) => [s[0] + q[0] / all.length, s[1] + q[1] / all.length, s[2] + q[2] / all.length], [0, 0, 0]),
  scaleOf = (m) => sqrt(abs(m[0] * m[3] - m[1] * m[2]));
// Where the light is, if a camera has none of its own
const LIGHT = [-3, -1, 4];

// ---------------------------------------------------------------- cameras
// A camera at a place, which looks at another place. It shows the same as the one of a view, whose shader is in shaders.js:
// with a zoom of 1, the square from −1 to 1 is 45° wide. blur is how wide its lens is. What is as far away as the place that it
// looks at is sharp, and what is infinitely far is blurred as much as blur would blur it there. light points to the light.
export function camera({ from, to, zoom, blur = 0, light }) {
  const ahead = unit(sub(to, from)),
    right = hypot(ahead[0], ahead[1]) < 1e-6 ? [1, 0, 0] : unit([ahead[1], -ahead[0], 0]),
    focus = distance(to, from);
  return withSun({ from, ahead, right, up: cross(right, ahead), k: 2.4 * zoom, near: 0.01 * focus, focus, blur: abs(blur) }, light);
}
// sun has the direction of the light, and own says how much of it is that of the program. shine is the same direction as the
// camera sees it: to the right, up, and towards the camera. back is the direction towards the camera.
function withSun(E, light) {
  const [x, y, z, own] = lit(light),
    sun = unit([x, y, z]);
  return { ...E, sun, own, back: E.ahead.map((v) => -v), shine: [dot(sun, E.right), dot(sun, E.up), -dot(sun, E.ahead)] };
}
const lit = (light) => (light ? (light.length > 3 ? light : [...unit(light), 1]) : [...unit(LIGHT), 0]);
// One that is so far away that nothing gets smaller with distance
function distant(yaw, pitch) {
  const [c, s, a, b] = [cos(yaw), sin(yaw), cos(pitch), sin(pitch)];
  return withSun({ from: null, ahead: [s * a, c * a, -b], right: [c, -s, 0], up: [s * b, c * b, a], near: -Infinity });
}
const depth = ({ from, ahead: a }, q) => (from ? (q[0] - from[0]) * a[0] + (q[1] - from[1]) * a[1] + (q[2] - from[2]) * a[2] : dot(q, a));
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
// Whether a record is a camera. One without a from is flat: it looks straight at the point to of a flat picture (see viewed in
// run.js).
export const isCamera = (x) => x.zoom > 0 && (!x.from || x.from.length === 3) && Object.keys(x).every((k) => k === "_k" || CAMERA.includes(k));
// A camera on the way from one place to another. It goes around what it looks at, by the shorter way. What a flat one sees grows
// evenly, and one point of it stays where it is on the page.
export function flown(a, b, k) {
  if (!a.from) {
    const r = log(a.zoom / b.zoom),
      far = abs(r) < 1e-9 ? k : expm1(k * r) / expm1(r);
    return { to: a.to && onWay(a.to, b.to, far), zoom: a.zoom * exp(-k * r) };
  }
  const to = onWay(a.to, b.to, k),
    [[yaw, pitch, far], end] = [a, b].map((x) => polar(x.from, x.to)),
    turn = end[0] - yaw - 2 * Math.PI * round((end[0] - yaw) / (2 * Math.PI));
  return {
    from: place([yaw + k * turn, pitch + k * (end[1] - pitch), far * (end[2] / far) ** k], to),
    to,
    zoom: a.zoom * (b.zoom / a.zoom) ** k,
    blur: (a.blur ?? 0) * (1 - k) + (b.blur ?? 0) * k,
    light: a.light || b.light ? onWay(lit(a.light), lit(b.light), k) : null,
  };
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
// Where B is, as seen from A: onto(A, seenFrom(A, B)) is B.
export const seenFrom = (A, B) => {
  const [x, y, z] = [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)],
    [a, b, c] = [cross(y, z), cross(z, x), cross(x, y)],
    size = dot(x, a) || 1,
    turned = (v) => [dot(v, a) / size, dot(v, b) / size, dot(v, c) / size];
  return [...turned(B.slice(0, 3)), ...turned(B.slice(3, 6)), ...turned(B.slice(6, 9)), ...turned(sub(B.slice(9), A.slice(9)))];
};
// A plane after a transformation in it, at a height z above it
export const planeAt = (m, z = 0) => [m[0], m[1], 0, m[2], m[3], 0, 0, 0, scaleOf(m), m[4], m[5], z];
// One that is tilted up around its x axis
export const tilted = (a) => [1, 0, 0, 0, cos(a), sin(a), 0, -sin(a), cos(a), 0, 0, 0];
const across = (A) => cross(A.slice(0, 3), A.slice(3, 6));
export const sizeOf = (A) => sqrt(hypot(...across(A)));

const placed = ({ plane: A }, p) => (A ? inPlane(A, p[0], p[1], p[2] ?? 0) : p.length > 2 ? p : [p[0], p[1], 0]);
const pointsOf = (x) => (x.m === "circle" && !x.ball ? around(x.p, x.r, 8).map((p) => [...p, x.p[2] ?? 0]) : x.pts ?? (x.p ? [x.p] : [])).map((p) => placed(x, p));
const pointsIn = (marks) => marks.flatMap((x) => (x.m === "layer" ? pointsIn(contents(x)) : pointsOf(x)));
// The marks of a group, or those of the shadow that it casts
const contents = (x) => (x.cast ? fallen(x.of, unit(LIGHT)) : x.of);
// Whether anything in a picture isn't flat. What a camera has seen is.
const deep = (marks) => marks.some((x) => !x.deep && (x.plane || x.m === "facing" || x.ball || (x.m === "layer" ? deep(x.of) : (x.pts?.[0] ?? x.p)?.length === 3)));
const wordy = (marks) => marks.some((x) => x.m === "text" || x.m === "plate" || (x.m === "layer" && wordy(x.of)));

// ---------------------------------------------------------------- solids
// The solid that a flat shape makes when it is raised by h, as its sides. A line makes a wall, and a text only moves up. edges:
// only the lines between the sides. beside has the directions of the sides that are next to each line of an outline.
export function raise(x, h, edges) {
  if (x.m === "layer") return [{ ...x, of: x.of.flatMap((y) => raise(y, h, edges)) }];
  if (x.m !== "circle" && x.m !== "path") return [x.p ? { ...x, p: [x.p[0], x.p[1], (x.p[2] ?? 0) + h] } : x];
  const { p, r, pts, cuts, closed, fill, ...own } = x,
    look = { ...own, body: {}, flat: false }, // the same for all of its sides
    solid = fill || closed || !pts,
    z = (p ?? pts[0])?.[2] ?? 0,
    [low, high] = h < 0 ? [z + h, z] : [z, z + h],
    at = ([x, y], z) => [x, y, z],
    all = (pts ? loops(x) : [around(p, r, ROUND)]).map((l) => l.filter((q, i) => ((a) => a !== q && (a[0] !== q[0] || a[1] !== q[1]))(l.at(i - 1)) || (!solid && !i))),
    most = all.reduce((a, b) => (abs(areaOf(b)) > abs(areaOf(a)) ? b : a)),
    // The outer line goes around counterclockwise.
    rings = solid && areaOf(most) < 0 ? all.map((l) => l.reverse()) : all,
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
      stops = (count > TONES ? Array.from({ length: TONES + 1 }, (_, i) => Math.round((i * count) / TONES)) : steps).map((i) => [(across(arc[i]) - a) / (b - a || 1), shaded(x.ink, outward(i), E)]),
      parts = steps.slice(1),
      meets = (end, i) => !closed && end && visible(E, world[i], turned(beside[+!!i])),
      seams = [
        ...(visible(E, head, turned([0, 0, 1])) ? parts.map((i) => [count + i, count + 1 + i]) : visible(E, foot, turned([0, 0, -1])) ? parts.map((i) => [i - 1, i]) : []),
        ...(meets(!from, 0) ? [[0, 2 * count + 1]] : []),
        ...(meets(from + count === n, count) ? [[count, count + 1]] : []),
      ],
      tone = { line: [a * cos(lean), a * sin(lean), b * cos(lean), b * sin(lean)], stops };
    out.push(new Thing([{ ...x, k: found++ ? `${x.k}.${found}` : x.k, plane: undefined, round: undefined, pts: world.map(C.to), seams, tone }], world, face, dot(face, world[0])));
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
// the style around it. page is the width of the page, and nothing is drawn that is outside of the box area.
export function look(marks, E, { m = ID, size = 1, st = null, page = 0, area = null } = {}) {
  const C = { ...viewOf(E, m, size), st, page, area, soft: 0 },
    out = inOrder(things(marks, C), C, true);
  for (const x of leaves(out)) x.deep = true; // dragging it turns the picture (see grab.js)
  out.lost = marks.lost;
  return out;
}
// Where the camera sees a point. to gives the place in the picture, and see also how large a unit of space is there, or null if
// the point is behind the camera. unitOf tells that size for a distance.
function viewOf(E, m, size) {
  const by = mul(m, [size, 0, 0, size, 0, 0]),
    wide = scaleOf(by),
    { from, right, up, ahead } = E,
    [ox, oy, oz] = from ?? [0, 0, 0],
    least = max(1e-12, 0.99 * E.near),
    // The place of a point that is so far away, or with a size also that of a unit of space there
    at = (q, far, size) => {
      const x = q[0] - ox,
        y = q[1] - oy,
        z = q[2] - oz,
        k = from ? E.k / far : 1,
        a = k * (x * right[0] + y * right[1] + z * right[2]),
        b = k * (x * up[0] + y * up[1] + z * up[2]);
      return size ? [by[0] * a + by[2] * b + by[4], by[1] * a + by[3] * b + by[5], k * wide] : [by[0] * a + by[2] * b + by[4], by[1] * a + by[3] * b + by[5]];
    },
    see = (q) => {
      const far = depth(E, q);
      return from && !(far >= least) ? null : at(q, far, true);
    },
    unitOf = (far) => (from ? E.k / far : 1) * wide,
    // The places of all points of a shape or a line, the box around these places, and how far away the nearest and the farthest
    // point are, and all of them on average. A picture can have 30,000 points, so this goes through them only once.
    places = (world, sized = false) => {
      const pts = [];
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        near = Infinity,
        far = -Infinity,
        mean = 0;
      for (const q of world) {
        const x = q[0] - ox,
          y = q[1] - oy,
          z = q[2] - oz,
          on = x * ahead[0] + y * ahead[1] + z * ahead[2],
          k = from ? E.k / on : 1,
          a = k * (x * right[0] + y * right[1] + z * right[2]),
          b = k * (x * up[0] + y * up[1] + z * up[2]),
          u = by[0] * a + by[2] * b + by[4],
          v = by[1] * a + by[3] * b + by[5];
        pts.push(sized ? [u, v, k * wide] : [u, v]);
        if (u < x0) x0 = u;
        if (u > x1) x1 = u;
        if (v < y0) y0 = v;
        if (v > y1) y1 = v;
        if (on < near) near = on;
        if (on > far) far = on;
        mean += on / world.length;
      }
      return { pts, box: [x0, y0, x1, y1], near, far, mean };
    };
  return { E, by, wide, mirrored: by[0] * by[3] < by[1] * by[2], m, to: (q) => at(q, depth(E, q), false), see, unitOf, places };
}
// What the camera sees of a closed shape: its points in the picture, the box around them, and how near it comes and how far away
// it goes (see nearness). The part behind the camera is cut off, and whole tells whether there is none.
function seenOf(world, C) {
  let seen = C.places(world);
  const whole = seen.near >= C.E.near;
  if (!whole) seen = C.places(before(world, C.E));
  return { pts: seen.pts, box: seen.box, span: nearness([seen.near, seen.far], C.E), whole };
}
// The same for several outlines that are one shape together
function together(all) {
  if (all.length < 2) return all[0];
  const { pts, cuts } = pathOf(all.map((l) => l.pts)),
    sum = { ...all[0], pts, cuts };
  for (const { box, span, whole } of all) {
    sum.box = united(sum.box, box);
    sum.span = [max(sum.span[0], span[0]), min(sum.span[1], span[1])];
    sum.whole &&= whole;
  }
  return sum;
}
// The box around what a camera sees of some marks. Their shadows don't count.
export function reach(marks, E, m, size) {
  const { see } = viewOf(E, m, size),
    box = [Infinity, Infinity, -Infinity, -Infinity],
    add = (all) => {
      for (const x of all) {
        if (ALWAYS.has(x.m) || x.cast) continue;
        if (x.m === "layer") add(x.of);
        else {
          const pts = x.round ? x.round.way.flatMap(([a, b]) => [placed(x, [a, b, x.round.low]), placed(x, [a, b, x.round.high])]) : pointsOf(x);
          for (const q of x.fill && !x.ball && !x.round ? before(pts, E) : pts) {
            const p = see(q),
              r = p && x.ball ? x.r * p[2] : 0;
            if (p) (box[0] = min(box[0], p[0] - r)), (box[1] = min(box[1], p[1] - r)), (box[2] = max(box[2], p[0] + r)), (box[3] = max(box[3], p[1] + r));
          }
        }
      }
    };
  add(marks);
  return box[0] > box[2] ? null : box;
}
// Whether something is outside of what can be seen, with its blur
function gone({ box, span: [near, far] }, C) {
  const { area } = C;
  if (!area) return false;
  const k = unitAt(C),
    more = 3 * max(haze(C, near * k), haze(C, far * k));
  return box[0] - more > area[2] || box[2] + more < area[0] || box[1] - more > area[3] || box[3] + more < area[1];
}
const ALWAYS = new Set(["gpu", "sound", "frame", "paper"]);
// What is drawn at once: its marks in the picture, its points in space, and the plane that they are in if there is one. n is
// the direction out of that plane on the side that is seen, and n · q is d for the points q in it. All things have the same
// fields, because the browser can then compare thousands of them much faster.
class Thing {
  constructor(marks, world, n = null, d = 0, ball = 0) {
    this.marks = marks;
    this.world = world; // empty for what has no place in space, such as a sound
    this.cuts = undefined; // where each further outline of a shape with holes begins in world
    this.n = n;
    this.d = d;
    this.ball = ball; // its radius, if it is one
    this.span = null; // how near it comes and how far away it goes (see nearness)
    this.blurred = false; // whether its parts have got their blur already
    this.way = null; // the points of a line in the picture (see Part)
    // For the order: its place in the program, its distance, the box around it in the picture and the block around it in space,
    // and what is drawn before it
    this.i = 0;
    this.far = 0;
    this.box = undefined;
    this.block = null;
    this.needs = null;
    this.met = 0; // how many of these have been looked at
    this.done = false;
  }
}
// The things that some marks are. A line is cut into parts later.
function things(marks, C) {
  const out = [],
    { E } = C;
  for (const x of marks) {
    if (ALWAYS.has(x.m)) out.push(new Thing([{ ...x }], []));
    else if (x.round) roundSide(x, C, out);
    else if (x.m === "path") outline(x, C, out);
    else if (x.m === "circle" && !x.ball) outline({ ...x, m: "path", p: undefined, closed: true, pts: around(x.p, x.r, ROUND).map((p) => [...p, x.p[2] ?? 0]) }, C, out);
    else if (x.m === "layer") layer(x, C, out);
    else if (x.m === "text" && x.sized) printed(x, C, out);
    else {
      const q = placed(x, x.p),
        p = C.see(q);
      if (!p) continue;
      if (x.m === "facing") out.push(towards(facing(x, p, C), q, E));
      else {
        const now = flatly(x);
        now.p = [p[0], p[1]];
        if (x.ball) {
          // Of a ball that is near one sees less than half, but it covers a little more of the picture.
          const near = nearBy(x.r, q, E),
            r = (x.r * p[2]) / sqrt(1 - near * near),
            ball = towards([now], q, E, x.r);
          ball.box = [p[0] - r, p[1] - r, p[0] + r, p[1] + r];
          ball.span = nearness(depths([q], E), E);
          if (gone(ball, C)) continue;
          now.ball = undefined;
          now.r = r;
          now.ink = { side: [x.ink, 0] };
          now.light = E.shine;
          if (x.paint?.m) now.paint = { ...x.paint, ...(x.paint.ball ? globe(x, q, p, r, near, C) : { m: onBall(x, p, C) }) };
          out.push(ball);
        } else {
          const thing = new Thing([now], [q]);
          if (x.m === "dot") thing.box = [p[0], p[1], p[0], p[1]];
          out.push(thing); // a dot or a label
        }
      }
    }
  }
  return out.filter((t) => t.lines || t.marks.length);
}
// The radius of a ball divided by its distance
const nearBy = (r, q, E) => (E.from ? min(0.99, r / distance(E.from, q)) : 0);
// What the shader of a painted ball needs so that its function gets the points of the surface (see paintSource in shaders.js).
// The disc that is seen has a radius of 1. turn has the directions to the right, up and towards the reader in the coordinates of
// the function, and at has the middle of the ball. sun is where the light is.
function globe(x, q, p, r, near, { E, m }) {
  const { own, box } = x.paint,
    front = E.from ? unit(sub(E.from, q)) : E.back,
    right = unit(cross(E.up, front)),
    view = [right, cross(front, right), front],
    A = x.plane ?? FLOOR,
    axes = [0, 3, 6].map((i) => unit(A.slice(i, i + 3))),
    at = inPlane(own, ...x.p),
    k = r / scaleOf(m);
  return {
    m: mul([m[0], m[1], m[2], m[3], p[0], p[1]], [k, 0, 0, k, 0, 0]),
    box: box && [-1.02, -1.02, 1.02, 1.02],
    globe: {
      turn: view.flatMap((v) => sub(inPlane(own, ...axes.map((a, i) => x.p[i] + (x.r / sizeOf(A)) * dot(v, a))), at)),
      at,
      near,
      sun: view.map((v) => dot(v, E.sun)),
    },
  };
}
// A function that colors a group with balls in it gets the points of the discs that are seen of them.
function onBall({ p: [x, y], paint, plane, r }, p, { m }) {
  const k = (p[2] * (plane ? sizeOf(plane) : 1)) / scaleOf(m),
    at = [paint.m[4] - x, paint.m[5] - y];
  return mul([m[0], m[1], m[2], m[3], p[0], p[1]], mul([k, 0, 0, k, 0, 0], [...paint.m.slice(0, 4), ...at]));
}
// What faces the camera is in a plane that is parallel to the picture.
const towards = (marks, q, E, ball) => new Thing(marks, [q], E.back, dot(E.back, q), ball);
function facing(x, p, { m, st }) {
  const k = x.free ? 1 : (x.size * p[2]) / scaleOf(m),
    // Lines without a pen keep their usual width.
    thick = x.free ? (st ? x.st.thick * x.size : x.st.thick) : x.st.thick / k,
    all = flatten(x.pic, mul([m[0], m[1], m[2], m[3], p[0], p[1]], [k, 0, 0, k, 0, 0]), { ...x.st, thick, ...(x.free && st && { letter: st.letter }) });
  return all.map((y) => Object.assign(copied(y), { alpha: y.alpha * x.alpha }));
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
  out.push(new Thing([{ ...x, plane: undefined, p: [p[0], p[1]], lin: lin.map((v) => v / k), size: x.size * k, wide: x.wide * k }], world, plane.n, plane.d));
}
// How far a step along the x and the y of a plane goes in the picture, near a point of the plane
function slant(x, [px, py, pz = 0], size, C) {
  const e = 1e-4 * size,
    [a, b, c, d] = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([i, j]) => C.see(placed(x, [px + i, py + j, pz])) ?? [0, 0]);
  return [a[0] - b[0], a[1] - b[1], c[0] - d[0], c[1] - d[1]].map((v) => v / (2 * e));
}
// Marks that are drawn as one picture. If they are all in the same plane, so is the picture.
function layer(x, C, out) {
  const D = x.blur ? { ...C, soft: hypot(C.soft, x.blur) } : C,
    inside = x.cast ? shadows(x, D) : things(x.of, D);
  if (!inside.length) return;
  const [first] = inside,
    // For the order, a shadow is a part of the ground.
    world = x.cast ? patchAround(inside) : inside.flatMap((t) => t.world),
    same = first.n && inside.every((t) => t.n && abs(t.d - first.d) < 1e-6 * (1 + abs(first.d)) && dot(t.n, first.n) > 1 - 1e-6),
    k = (world.length && C.see(middle(world))?.[2]) || 0,
    steps = blurs(inside, D),
    // If its parts are blurred by different amounts, each is blurred on its own.
    apart = inside.some((t) => t.blurred || steps(t) !== steps(first)),
    more = { of: inOrder(inside, D, apart, x.cast ? "any" : same && !apart ? "own" : null), plane: undefined };
  if (x.blur) more.blur = apart ? 0 : x.blur * k;
  if (x.cast) more.alpha = x.alpha * min(1, 10 * C.E.sun[2]); // The shadows of a low sun are pale.
  if (x.lift) more.lift = [x.lift[0] * k, x.lift[1] * k, x.lift[2]];
  if (x.clip) more.clip = x.clip.map((pts) => before(pts.map((p) => placed(x, p)), C.E).map(C.to)).filter((pts) => pts.length > 2);
  if (x.stencil) more.stencil = { ...x.stencil, of: inOrder(things(x.stencil.of, C), C, false) };
  const now = same ? new Thing([{ ...x, ...more }], world, first.n, first.d) : new Thing([{ ...x, ...more }], world);
  now.blurred = apart;
  if (!x.clip && !x.stencil && inside.every((t) => t.box && !t.way)) now.box = inside.map((t) => t.box).reduce(united);
  out.push(now);
}
// The area of a shape, which is negative if its corners go around clockwise
export const areaOf = (l) => l.reduce((sum, [x, y], i) => sum + x * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * y, 0) / 2;
const patchAround = (things) => (([x, y, z, i, j]) => [[x - i, y - j, z], [x + i, y - j, z], [x + i, y + j, z], [x - i, y + j, z]])(blockAround(things.flatMap((t) => t.world)));
// The direction out of a flat shape whose corners go around counterclockwise. This is Newell's method, which also works if they
// aren't quite in one plane.
function normalOf(world) {
  const sum = [0, 0, 0];
  world.forEach((a, i) => {
    const b = world[(i + 1) % world.length];
    for (const [j, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) sum[j] += (a[u] - b[u]) * (a[v] + b[v]);
  });
  return unit(sum);
}
// The plane that a mark is in, with its normal on the side that is seen. front: whether that is the outer side of a solid, from
// where its corners go around counterclockwise.
function planeOf(x, E, world) {
  let n = x.plane ? unit(across(x.plane)) : [0, 0, 1],
    [q] = world ?? [placed(x, x.p)];
  if (x.solid || (x.pts && !level(x.pts))) {
    if (!x.closed && !x.fill) return null;
    n = normalOf(world);
    q = middle(world);
  }
  const d = dot(n, q),
    side = E.from ? dot(n, E.from) - d : -dot(n, E.ahead);
  if (abs(side) < 1e-9 * (1 + abs(d))) return { edge: true };
  return side > 0 ? { n, d, front: true } : { n: n.map((v) => -v), d: -d, front: false };
}
// Whether some points are all at the same height
function level(pts) {
  const high = pts[0][2] ?? 0;
  for (const p of pts) if ((p[2] ?? 0) !== high) return false;
  return true;
}
// The part of a closed shape that is in front of the camera
const before = (pts, E) => cutoff(pts, (q) => depth(E, q) - E.near);

// A copy of a mark for the picture, where it has no plane any more and isn't the side of a solid
function flatly(x) {
  const y = { ...x };
  if (y.plane) y.plane = undefined;
  if (y.solid) y.solid = y.beside = undefined;
  if (y.rim) y.rim = undefined;
  return y;
}
function outline(x, C, out) {
  const { E } = C,
    world = x.plane || x.pts[0]?.length !== 3 ? x.pts.map((p) => placed(x, p)) : x.pts,
    plane = world.length && planeOf(x, E, world),
    // The separate outlines of a shape with holes, or the pieces of a line
    parts = loops({ pts: world, cuts: x.cuts });
  if (!world.length) return;
  // The rim of a round solid is where only one of the two sides that meet there can be seen.
  const turned = (x.rim || x.beside) && turning(x.plane);
  if (x.rim && visible(E, world[0], turned(x.rim[0])) === visible(E, world[0], turned(x.rim[1]))) return;
  // The far sides of a solid can't be seen, but those of a wall can.
  if (x.solid && (!plane || plane.edge || (x.solid === "body" && !plane.front))) return;
  const ink = x.solid ? shaded(x.ink, plane.n, E) : x.ink;
  if (!x.fill) {
    const line = x.solid ? { ...x, ink } : x;
    for (const l of parts) {
      const way = x.closed ? [...l, l[0]] : l,
        last = out.at(-1);
      // Lines that follow each other along the same way are cut and drawn together, such as those of a rope.
      if (!last?.lines || last.C !== C || !same(last.world, way)) out.push({ lines: [line], world: way, n: plane?.n ?? null, d: plane?.d ?? 0, whole: !x.cuts, C });
      else last.lines.push(line);
    }
    return;
  }
  if (!plane || plane.edge) return;
  const left = parts.map((l) => seenOf(l, C)).filter((l) => l.pts.length > 2),
    seen = together(left);
  if (!seen || gone(seen, C)) return;
  const mark = flatly(x),
    now = new Thing([mark], world, plane.n, plane.d),
    [near, far] = seen.span;
  mark.ink = ink;
  mark.pts = seen.pts;
  mark.cuts = seen.cuts;
  now.cuts = x.cuts;
  now.span = seen.span;
  now.box = seen.box;
  // Where two sides that can be seen meet, a thin line of what is behind them would show.
  if (x.beside && seen.whole && left.length === parts.length) {
    let at = 0;
    mark.seams = parts.flatMap((l) => {
      const from = at;
      at += l.length;
      return l.map((_, i) => [from + i, from + ((i + 1) % l.length)]);
    }).filter(([i]) => (x.beside[i]?.length ? visible(E, world[i], turned(x.beside[i])) : x.beside[i]));
  }
  if (x.paint) mark.paint = painted(x, C, seen.pts);
  // The patterns of a wide ground are blurred where they are computed, because it is sharp only at one distance.
  now.blurred = E.blur > 0 && !!mark.paint?.warp && blurStep(C, [near, near]) !== blurStep(C, [far, far]);
  if (now.blurred) mark.paint.lens = [E.focus, unitAt(C) * E.blur];
  out.push(now);
}
const same = (a, b) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1] && p[2] === b[i][2]);
// What gives each point of a shape its color needs the points of the shape. pts are those of its outline in the picture.
function painted(x, C, pts) {
  const { paint } = x,
    { m, box: [x0, y0, x1, y1] = [0, 0, 0, 0] } = paint;
  if (!m) return paint;
  if (C.E.from && !paint.image) return { ...paint, ...surface(x, m, C, pts) };
  // Without perspective, or for a photo, the middle of the shape is enough.
  const [a, b] = [(x0 + x1) / 2, (y0 + y1) / 2],
    at = [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5], x.pts[0][2] ?? 0],
    J = slant(x, at, scaleOf(m) * max(x1 - x0, y1 - y0, 1e-9), C),
    p = C.see(placed(x, at)) ?? [0, 0];
  return { ...paint, m: mul([...J, p[0] - J[0] * at[0] - J[2] * at[1], p[1] - J[1] * at[0] - J[3] * at[1]], m) };
}
// A shape whose colors a function computes, seen in perspective. H is the way of a point (a, b) of the shape into the picture:
// H · (a, b, 1) is (x, y, 1) times its distance. warp is the way back, from (x, y, 1) to (a, b, 1) divided by the distance.
function surface(x, m, { E, by, to }, pts) {
  const z = x.pts?.[0]?.[2] ?? 0,
    at = (a, b) => placed(x, [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5], z]),
    o = at(0, 0),
    seen = (d) => {
      const [u, v, w] = [E.k * dot(d, E.right), E.k * dot(d, E.up), dot(d, E.ahead)];
      return [by[0] * u + by[2] * v + by[4] * w, by[1] * u + by[3] * v + by[5] * w, w];
    },
    H = [seen(sub(at(1, 0), o)), seen(sub(at(0, 1), o)), seen(sub(o, E.from))],
    rows = [cross(H[1], H[2]), cross(H[2], H[0]), cross(H[0], H[1])],
    size = dot(H[0], rows[0]),
    [xs, ys] = [0, 1].map((i) => pts.map((p) => p[i])),
    [cx, cy] = [(min(...xs) + max(...xs)) / 2, (min(...ys) + max(...ys)) / 2],
    warp = [0, 1, 2].flatMap((i) => rows.map((r) => r[i] / size)),
    // How many units of the picture one unit of the shape has in the middle of what is seen of it
    grain = sqrt(abs(size) * max(0, warp[2] * cx + warp[5] * cy + warp[8]) ** 3);
  return { m: ID, warp, grain, box: [min(...xs), min(...ys), max(...xs), max(...ys)] };
}
// The color of a side of a solid. The front and the back have the color itself, the top is lighter, and the sides to the left and
// to the right are darker by different amounts, so that the corners can be seen from everywhere. What is round is lightest a bit
// left of the middle. In a light of the program's own, a side is lighter the more it faces the light.
function shaded(ink, n, { sun, own }) {
  const [x, y, z] = n,
    faces = own && dot(n, sun),
    usual = 0.28 * (z - x * x) - 0.07 * x - 0.3 * x * y * y;
  return { side: [ink, own ? usual + own * (0.5 * (faces > 0 ? faces : 0.4 * faces) - 0.22 - usual) : usual] };
}

// ---------------------------------------------------------------- order
// Draws the far things first. If one of two things that overlap in the picture is on the far side of the plane of the other, it
// is drawn before it, wherever their middles are: a floor comes before what stands on it. What is in the same plane keeps its
// order. blur: whether each thing gets its own blur here. If all of them are in one plane, they can stay in their own order, and
// for things of one color any will do.
function inOrder(all, C, blur, order) {
  const { E } = C,
    placeless = all.filter((t) => !t.world.length),
    faces = order ? [] : all.filter((t) => t.n && t.marks),
    find = finder(faces);
  let list = [];
  for (const t of all) {
    if (t.lines) list.push(...strokes(t, find));
    else if (t.world.length) list.push(t);
  }
  if (!order) {
    list.forEach((t, i) => {
      t.i = i;
      if (!t.way) for (const q of t.world) t.far += depth(E, q) / t.world.length;
    });
    list.sort((a, b) => b.far - a.far || a.i - b.i);
    if (faces.length || list.some((t) => t.broad)) list = settled(list, C);
  }
  return stacked([...placeless.flatMap((t) => t.marks), ...(blur && (E.blur || C.soft) ? blurred(list, C) : list.flatMap((t) => t.marks))]);
}
function stacked(marks) {
  let deck = 0;
  return marks.map((x) => {
    if (ALWAYS.has(x.m)) return x;
    const light = !!x.glow;
    deck += (deck & 1) === +light ? 0 : 1;
    x.level = deck;
    return x;
  });
}
const boxOf = (t) => (t.box === undefined ? (t.box = bounds(t.marks) ?? null) : t.box);
const apart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
// The boxes of some things in one list of numbers, which is the fastest way to compare many of them
function boxesOf(things) {
  const all = new Float64Array(4 * things.length);
  things.forEach((t, i) => all.set(boxOf(t) ?? [Infinity, Infinity, -Infinity, -Infinity], 4 * i));
  return all;
}
// Finds those of some things that overlap a box in the picture.
function finder(things) {
  const all = boxesOf(things);
  return ([a, b, c, d]) => {
    const out = [];
    for (let i = 0; i < all.length; i += 4) if (all[i] < c && all[i + 2] > a && all[i + 1] < d && all[i + 3] > b) out.push(things[i / 4]);
    return out;
  };
}
// Whether the points of b are on our side of the plane of a (1), on the other side (−1), in it (0) or on both sides (2)
function side(a, b) {
  const { n, d } = a,
    B = (b.block ??= blockAround(b.world)),
    at = n[0] * B[0] + n[1] * B[1] + n[2] * B[2] - d,
    far = abs(n[0]) * B[3] + abs(n[1]) * B[4] + abs(n[2]) * B[5];
  // Most things are far away from the plane, and the block around them is enough to see that.
  if (abs(at) > 1.001 * far + 1e-5 * (abs(d) + abs(at))) return at > 0 ? 1 : -1;
  const e = 1e-6 * max(abs(d), abs(B[0]) + B[3], abs(B[1]) + B[4], abs(B[2]) + B[5]) + 1e-12;
  let above = false,
    below = false;
  for (const q of b.world) {
    const v = n[0] * q[0] + n[1] * q[1] + n[2] * q[2] - d;
    if (v > e) above = true;
    else if (v < -e) below = true;
    if (above && below) return 2;
  }
  return above ? 1 : below ? -1 : 0;
}
// The middle of the block around some points in space, and half of its size
function blockAround(world) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const q of world) {
    if (q[0] < x0) x0 = q[0];
    if (q[0] > x1) x1 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[1] > y1) y1 = q[1];
    if (q[2] < z0) z0 = q[2];
    if (q[2] > z1) z1 = q[2];
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
}
// Whether a line passes a box in the picture
function meets({ way, wide }, box) {
  const x0 = box[0] - wide,
    y0 = box[1] - wide,
    x1 = box[2] + wide,
    y1 = box[3] + wide;
  for (let i = 1; i < way.length; i++) {
    const ax = way[i - 1][0],
      ay = way[i - 1][1],
      bx = way[i][0],
      by = way[i][1];
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;
    // From which part of the way to which one it is between the left side and the right one, and between the upper and the lower one
    const a = (x0 - ax) / (bx - ax),
      b = (x1 - ax) / (bx - ax),
      c = (y0 - ay) / (by - ay),
      d = (y1 - ay) / (by - ay);
    if (max(0, min(a, b), min(c, d)) <= min(1, max(a, b), max(c, d))) return true;
  }
  return false;
}
// Whether a has to be drawn before b (1), after it (−1), or whether their planes don't say so (0)
function first(a, b) {
  if (b.ball && a.way) return -first(b, a);
  if (a.ball && b.way && b.passes?.has(a)) return b.passes.get(a);
  if (a.way && b.way && (a.cut || b.cut || a.bar || b.bar)) return 0;
  // A round bar is as thick as it is wide, so the plane of the line in its middle says nothing about it.
  const an = a.n && !a.bar,
    bn = b.n && !b.bar;
  if (an && bn && abs(a.d - b.d) < 1e-9 * (1 + abs(a.d)) && dot(a.n, b.n) > 1 - 1e-12) return a.i < b.i ? 1 : -1;
  const s = an ? side(a, b) : 2,
    u = bn ? side(b, a) : 2;
  // The part of a line that is inside a ball can't be seen.
  if (a.ball && b.way) return s === -1 || b.world.every((q) => distance(q, a.world[0]) < 1.0001 * a.ball) ? -1 : 1;
  if ((s === 0 && !b.ball) || (u === 0 && !a.ball)) return a.i < b.i ? 1 : -1;
  // a can come first if b is on our side of it, or if a is on the far side of b. If b could come first too, neither covers
  // the other.
  const before = s === 1 || s === 0 || u === -1,
    after = u === 1 || u === 0 || s === -1;
  return before === after ? 0 : before ? 1 : -1;
}
// The boxes around 16 pieces of a line at a time: x0, y0, x1, y1, the first piece and the one after the last. A line that has no
// more than that needs none, because it is only compared with lines that overlap its box.
const boxesAlong = (t) => (t.boxes ??= t.way.length < 18 ? [[-Infinity, -Infinity, Infinity, Infinity, 0, t.way.length - 1]] : Array.from({ length: ceil((t.way.length - 1) / 16) }, (_, n) => {
  const end = min(t.way.length - 1, 16 * n + 16);
  return [...boxAround(t.way.slice(16 * n, end + 1)), 16 * n, end];
}));
// Whether the line a has to be drawn before the line b (1), because it is farther away where they cross in the picture, or after it
// (−1). Where one is inside of the other, the thicker one covers the end of the other.
function crossing(a, b, C) {
  const others = boxesAlong(b);
  let best = (a.wide + b.wide) ** 2,
    on = -1, // They are nearest to each other at the part k of the piece on of a, and the part l of the piece by of b.
    by = 0,
    k = 0,
    l = 0;
  for (const r of boxesAlong(a)) for (let i = r[4]; i < r[5]; i++) for (const s of others) {
    const far = max(s[0] - r[2], r[0] - s[2], s[1] - r[3], r[1] - s[3]);
    if (far > 0 && far * far > best) continue;
    const p = a.way[i],
      ux = a.way[i + 1][0] - p[0],
      uy = a.way[i + 1][1] - p[1],
      u = ux * ux + uy * uy || 1e-30;
    for (let j = s[4]; j < s[5]; j++) {
      const q = b.way[j],
        vx = b.way[j + 1][0] - q[0],
        vy = b.way[j + 1][1] - q[1],
        wx = q[0] - p[0],
        wy = q[1] - p[1],
        // Most parts of two lines are far from each other.
        off = max(wx + min(0, vx) - max(0, ux), min(0, ux) - max(0, vx) - wx, wy + min(0, vy) - max(0, uy), min(0, uy) - max(0, vy) - wy);
      if (off > 0 && off * off > best) continue;
      const v = vx * vx + vy * vy || 1e-30,
        turn = ux * vy - uy * vx,
        m = (wx * vy - wy * vx) / turn,
        n = (wx * uy - wy * ux) / turn;
      if (turn * turn > 1e-9 * u * v && m >= 0 && m <= 1 && n >= 0 && n <= 1) {
        if (best > 0) (best = 0), (on = i), (by = j), (k = m), (l = n);
        continue;
      }
      // If two lines don't cross, or if one lies along the other, they are nearest to each other at an end of one of them.
      for (let end = 0; end < 4; end++) {
        const m = end < 2 ? end : min(1, max(0, ((wx + (end - 2) * vx) * ux + (wy + (end - 2) * vy) * uy) / u)),
          n = end < 2 ? min(1, max(0, ((end * ux - wx) * vx + (end * uy - wy) * vy) / v)) : end - 2,
          gap = (m * ux - wx - n * vx) ** 2 + (m * uy - wy - n * vy) ** 2;
        if (gap < best) (best = gap), (on = i), (by = j), (k = m), (l = n);
      }
    }
  }
  if (on < 0) return 0;
  const gap = farAt(a, on, k, C) - farAt(b, by, l, C);
  if (abs(gap) * max(a.most, b.most) < max(a.wide, b.wide)) return a.wide < 0.8 * b.wide ? 1 : b.wide < 0.8 * a.wide ? -1 : 0;
  return gap > 0 ? 1 : -1;
}
// How far away a line is at the part k of its piece i. What is as far away as 1 / u has a size of u in the picture.
const farAt = ({ way, world }, i, k, { E, wide }) => (E.from ? (E.k * wide) / (way[i][2] + k * (way[i + 1][2] - way[i][2])) : depth(E, onWay(world[i], world[i + 1], k)));
// Puts things in an order in which each comes after what it covers. sorted has the far ones first.
function settled(sorted, C) {
  const all = sorted.filter(boxOf).sort((a, b) => a.box[0] - b.box[0]),
    boxes = boxesOf(all),
    out = [];
  for (let i = 0; i < all.length; i++) {
    const a = all[i],
      [left, low, right, high] = a.box;
    for (let j = i + 1, k = 4 * j; j < all.length && boxes[k] < right; j++, k += 4) {
      if (boxes[k + 1] >= high || boxes[k + 3] <= low || boxes[k + 2] <= left) continue;
      const b = all[j];
      const lines = a.way && b.way && (a.broad || b.broad);
      if ((!a.n && !b.n && !lines) || (a.way && !meets(a, b.box)) || (b.way && !meets(b, a.box))) continue;
      const s = first(a, b) || (lines ? crossing(a, b, C) : 0);
      if (s > 0) need(b, a);
      else if (s < 0) need(a, b);
    }
  }
  // Thousands of things can depend on each other in a row, so this has a list of its own and doesn't call itself.
  const way = [];
  for (const t of sorted) {
    if (t.done) continue;
    t.done = true;
    way.push(t);
    while (way.length) {
      const last = way.at(-1),
        next = last.needs?.[last.met++];
      if (!next) out.push(way.pop());
      else if (!next.done) (next.done = true), way.push(next);
    }
  }
  return out;
}
// Most things need none or one, and a list that begins with one takes less memory than one that it is added to.
const need = (t, x) => void (t.needs ? t.needs.push(x) : (t.needs = [x]));

// ---------------------------------------------------------------- blur
// How far away the nearest and the farthest of some points are
function depths(world, E) {
  let [near, far] = [Infinity, -Infinity];
  for (const q of world) {
    const z = depth(E, q);
    if (z < near) near = z;
    if (z > far) far = z;
  }
  return [near, far];
}
// How much larger things are there in the picture than where the camera is in focus
const nearness = ([near, far], E) => (E.from ? [E.focus / max(E.near, near), E.focus / max(E.near, far)] : [1, 1]);
const unitAt = ({ E, wide }) => (E.from ? (E.k * wide) / E.focus : wide);
// How much things are blurred where a unit of space has a size of k in the picture
const haze = (C, k) => (C.E.blur || C.soft ? sqrt(((C.E.blur ?? 0) * (k - unitAt(C))) ** 2 + (C.soft * k) ** 2) : 0);
// The blur of what is between two distances, in steps that get larger. What the camera is in focus for is sharp.
function blurStep(C, [near, far]) {
  const lens = near > 1 && far < 1 ? 0 : (C.E.blur ?? 0) * min(abs(near - 1), abs(far - 1)),
    r = unitAt(C) * sqrt(lens ** 2 + ((C.soft * (near + far)) / 2) ** 2);
  return round(sqrt(16 + (8 * r) / smallest(C)) - 4);
}
// The smallest step is as wide as 1/800 of the page, or of the picture if the page isn't known.
const smallest = ({ wide, page }) => max(wide, page / 2) / 400;
// Tells the step of each of some things. The sides of a solid have the same one, and words that face the reader stay sharp.
const bodyOf = (t) => t.marks?.[0]?.body ?? t.lines?.[0].body,
  spanOf = (t, E) => (t.span ??= nearness(depths(t.world, E), E));
function blurs(all, C) {
  if (!C.E.blur && !C.soft) return () => 0;
  const spans = new Map(),
    sharp = ({ marks }) => marks?.length && ((marks[0].m === "text" && !marks[0].sized) || marks[0].m === "plate");
  for (const t of all) {
    const body = bodyOf(t);
    if (!body || t.blurred) continue;
    const [near, far] = spanOf(t, C.E),
      was = spans.get(body);
    spans.set(body, was ? [max(near, was[0]), min(far, was[1])] : [near, far]);
  }
  return (t) => (!t.world.length || t.blurred || sharp(t) ? 0 : blurStep(C, spans.get(bodyOf(t)) ?? spanOf(t, C.E)));
}
// Blurs things that are out of focus. What is drawn one after the other and has about the same blur is blurred together, because
// what is behind would show through where two blurred edges touch.
function blurred(sorted, C) {
  const step = blurs(sorted, C),
    size = (n) => (n + (n * n) / 8) * smallest(C),
    meets = (a, b) => !a.box || !b.box || !apart(a.box, b.box),
    solids = [],
    runs = [];
  const join = (a, b) => {
    a.marks.push(...b.marks);
    a.steps.push(...b.steps);
    a.box = a.box && b.box && united(a.box, b.box);
  };
  // First the sides of each solid, if nothing has to be drawn between them
  for (const t of sorted) {
    const n = step(t),
      box = boxOf(t),
      body = bodyOf(t),
      own = { body, marks: t.marks, steps: [n], box: box && grown(box, 2 * size(n)) },
      i = body ? solids.findLastIndex((b) => b.body === body) : -1,
      later = i < 0 ? [] : solids.slice(i + 1);
    if (i >= 0 && !later.some((b) => meets(own, b))) join(solids[i], own);
    else if (i >= 0 && !later.some((b) => meets(solids[i], b))) join(solids[i], own), solids.push(...solids.splice(i, 1));
    else solids.push(own);
  }
  // Then what is as far away as something before it, if nothing in between overlaps it
  for (const x of solids) {
    const [n] = x.steps;
    let i = runs.length - 1;
    for (; i >= 0; i--) {
      const [m] = runs[i].steps;
      if (n ? m && abs(n - m) < 2 : !m) break;
      if (meets(x, runs[i])) i = -1;
    }
    if (i >= 0) join(runs[i], x);
    else runs.push(x);
  }
  return runs.flatMap(({ steps, marks }) => {
    if (!steps[0]) return marks;
    const { i, k, w } = marks[0];
    return [{ m: "layer", i, k, w, of: stacked(marks), alpha: 1, thick: 1, blur: size(steps.reduce((a, b) => a + b, 0) / steps.length) }];
  });
}

// ---------------------------------------------------------------- lines
// A part of a line through these points, which begins start units after the line does. pen is how wide the line is at most.
class Part extends Thing {
  constructor(world, start, { C, n, d, lines }, pen, { pts, box, near, far, mean } = C.places(world, true)) {
    super([], world, n, d);
    this.start = start;
    this.way = pts; // with the size of a unit of space at each point
    this.far = mean;
    this.most = C.unitOf(near);
    this.least = C.unitOf(far);
    this.span = [this.most / unitAt(C), this.least / unitAt(C)];
    this.wide = (pen * this.most) / 2;
    this.box = grown(box, this.wide + 1e-9);
    this.cut = false; // whether the line goes on in another part
    this.bar = !!lines[0].tube; // whether it is a round bar
    this.broad = this.bar || 1000 * this.wide > (C.page || 0); // whether one can see what is in front of it where another line crosses it
    this.into = [null, null]; // what it goes into at its start, and at its end (see entry)
    this.hidden = false; // whether it is inside a ball
    this.passes = null; // for each ball that it passes in the picture, whether it is in front of it
  }
  // Its points in the picture
  get pts() {
    return this.way.map((p) => [p[0], p[1]]);
  }
}
// The parts of a line. It ends where it goes behind the camera, and it is cut where it goes through the plane of something that
// it passes in the picture, so that one part can be in front of that and the other one behind it. find tells what it passes.
function strokes(t, find) {
  const { lines, C, world: all, n } = t,
    pen = lines.reduce((w, x) => max(w, x.pen ?? 0, x.tip ?? 0), 0),
    parts = [];
  let passes = null;
  const seen = C.places(all, true),
    whole = seen.near >= C.E.near;
  for (const [world, start] of whole ? [[all, 0]] : ahead(all, C.E)) {
    const part = new Part(world, start, t, pen, whole ? seen : undefined);
    if (gone(part, C)) continue;
    const near = find(part.box),
      by = near.filter((f) => {
        if (!f.ball) return side(f, part) === 2 && !(n && abs(side(part, f)) === 1);
        const now = passing(part, f, C.E);
        if (now === 2) return true;
        passes ??= new Map();
        passes.set(f, passes.has(f) && passes.get(f) !== now ? 0 : now);
        return false;
      }),
      from = parts.length;
    if (!by.length) parts.push(part);
    else {
      let long = start;
      for (const { pts, into, hidden } of divided(part.world, by, pen / 2)) {
        parts.push(Object.assign(new Part(pts, long, t, pen), { into, hidden }));
        long += lengthOf(pts);
      }
    }
    // A bar that bends can cover itself, so it has several parts, each of which is nearly straight.
    if (part.bar && world.length > 2) parts.splice(from, Infinity, ...parts.slice(from).flatMap((p) => {
      let long = p.start;
      return pieces(p.world, p.way, p.into).map(([a, b, into]) => {
        const pts = p.world.slice(a, b + 1),
          piece = Object.assign(new Part(pts, long, t, pen), { into, hidden: p.hidden });
        long += lengthOf(pts);
        return piece;
      });
    }));
    // Where the line stands on something, it ends as if it went into it.
    const on = (q) => near.find((f) => !f.ball && abs(dot(f.n, q) - f.d) < 1e-6 * (abs(f.d) + pen)) ?? null;
    if (pen) (parts[from].into[0] ??= on(world[0])), (parts.at(-1).into[1] ??= on(world.at(-1)));
  }
  const one = t.whole && parts.length === 1 && parts[0].world.length === all.length;
  let at = 0;
  parts.forEach((part, j) => {
    const from = at / all.length,
      last = j === parts.length - 1;
    at += part.world.length - 1;
    part.cut = !one;
    part.passes = passes;
    if (part.hidden) return;
    for (const x of lines) part.marks.push(...penned(one ? x : { ...x, k: `${x.k}~${j}`, closed: false, cuts: undefined, head: x.head && last, trail: x.trail && [from, min(1, at / all.length)] }, part, C, all));
  });
  return parts.filter((t) => t.marks.length);
}
// The parts of a line that are in front of the camera, and how long the line is before each of them
function ahead(pts, E) {
  const out = [[[], 0]];
  let last,
    long = 0;
  pts.forEach((q, i) => {
    const z = depth(E, q) - E.near,
      step = i ? distance(q, pts[i - 1]) : 0;
    if (i && z < 0 !== last < 0) {
      const k = last / (last - z);
      if (z >= 0) out.at(-1)[1] = long + k * step;
      out.at(-1)[0].push(onWay(pts[i - 1], q, k));
    }
    if (z >= 0) out.at(-1)[0].push(q);
    else if (out.at(-1)[0].length) out.push([[], 0]);
    last = z;
    long += step;
  });
  return out.filter(([run]) => run.length > 1);
}
function boxAround(pts, by = 0) {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) (a = min(a, p[0])), (b = min(b, p[1])), (c = max(c, p[0])), (d = max(d, p[1]));
  return [a - by, b - by, c + by, d + by];
}
// Whether a line is in front of a ball where it passes it in the picture (1), behind it (−1), both or inside of it (2), or whether
// it doesn't pass it (0)
function passing(line, ball, E) {
  const flat = line.way,
    { p, r } = ball.marks[0],
    R = r + line.wide,
    q = ball.world[0],
    z = depth(E, q);
  let way = 0;
  for (let i = 1; i < flat.length; i++) {
    const dx = flat[i][0] - flat[i - 1][0],
      dy = flat[i][1] - flat[i - 1][1],
      fx = flat[i - 1][0] - p[0],
      fy = flat[i - 1][1] - p[1],
      l = dx * dx + dy * dy || 1e-30,
      h = (dx * fx + dy * fy) / l,
      square = h * h - (fx * fx + fy * fy - R * R) / l;
    if (square <= 0) continue;
    // The line passes the ball in the picture on this part of its way.
    const root = sqrt(square),
      start = -h - root,
      end = -h + root;
    if (end <= 0 || start >= 1) continue;
    const a = line.world[i - 1],
      b = line.world[i],
      ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = q[0] - a[0],
      vy = q[1] - a[1],
      vz = q[2] - a[2],
      k = min(1, max(0, (vx * ux + vy * uy + vz * uz) / (ux * ux + uy * uy + uz * uz || 1e-30)));
    if (sqrt((k * ux - vx) ** 2 + (k * uy - vy) ** 2 + (k * uz - vz) ** 2) < 1.0001 * ball.ball) return 2;
    // Whether the line is nearer than the ball where it passes the edge of the ball in the picture
    const za = depth(E, a),
      zb = depth(E, b),
      now = nearer(E, za, zb, max(0, start), z);
    if (now !== nearer(E, za, zb, min(1, end), z) || (way && way !== now)) return 2;
    way = now;
  }
  return way;
}
// Whether something is nearer than z (1) or not (−1) at the place k of the way in the picture from a point at za to one at zb
const nearer = (E, za, zb, k, z) => ((E.from ? 1 / ((1 - k) / za + k / zb) : za + k * (zb - za)) < z ? 1 : -1);
const lengthOf = (pts) => pts.reduce((sum, q, i) => (i ? sum + (q.length > 2 ? distance(q, pts[i - 1]) : hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1])) : 0), 0);
const grown = ([a, b, c, d], by = 1e-9) => [a - by, b - by, c + by, d + by],
  united = (a, b) => [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])];
// Whether the place q in the plane of a flat thing is on that thing, or at most so far from its edge
function touches({ n, world, cuts }, q, far) {
  const u = unit(cross(n, abs(n[0]) < abs(n[1]) ? [1, 0, 0] : [0, 1, 0])),
    v = unit(cross(n, u)),
    flat = (p) => ((d) => [dot(d, u), dot(d, v)])(sub(p, q));
  let inside = false;
  for (const l of loops({ pts: world, cuts })) {
    let [ax, ay] = flat(l.at(-1));
    for (const p of l) {
      const [bx, by] = flat(p),
        [x, y] = [bx - ax, by - ay],
        k = min(1, max(0, -(ax * x + ay * y) / (x * x + y * y || 1e-30)));
      if (hypot(ax + k * x, ay + k * y) < far) return true;
      if (ay > 0 !== by > 0 && ax - (ay * x) / y > 0) inside = !inside;
      [ax, ay] = [bx, by];
    }
  }
  return inside;
}
// The pieces of a line between the planes and balls that it goes through. wide is half of its width, and into has what a piece
// goes into at its start, and at its end. Pieces inside a ball that can't be seen through are hidden. A plane goes on beyond the
// thing that lies in it. A line that goes through it out there is cut too, but its two pieces meet there as they do in a bend.
function divided(pts, faces, wide) {
  const out = [{ pts: [pts[0]], into: [null, null] }],
    solid = faces.filter(({ ball, marks: [{ alpha, ink, paint }] }) => ball && alpha === 1 && !paint && (!ink.side[0] || (ink.side[0][3] ?? 0) === 1));
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      way = sub(b, a),
      cuts = [];
    for (const f of faces) {
      const { n, d, ball } = f,
        u = dot(n, a) - d,
        v = dot(n, b) - d,
        at = u / (u - v);
      if (u < 0 !== v < 0) cuts.push([at, touches(f, onWay(a, b, at), wide) ? { n } : { n: way, least: 0.1 }]);
      if (!ball) continue;
      const q = f.world[0],
        from = sub(a, q),
        l = dot(way, way) || 1e-30,
        h = dot(way, from),
        root = sqrt(h * h - l * (dot(from, from) - ball * ball));
      for (const k of [(-h - root) / l, (-h + root) / l]) if (k > -1e-9 && k < 1 + 1e-9) cuts.push([k, { n: sub(onWay(a, b, k), q), ball }]);
    }
    for (const [k, into] of cuts.sort((x, y) => x[0] - y[0])) {
      const run = out.at(-1),
        p = k < 1e-9 ? a : k > 1 - 1e-9 ? b : onWay(a, b, k);
      if (run.pts.at(-1) !== p) run.pts.push(p);
      if (run.pts.length > 1) (run.into[1] = into), out.push({ pts: [p], into: [into, null] });
      else run.into[0] = into;
    }
    if (out.at(-1).pts.at(-1) !== b) out.at(-1).pts.push(b);
  }
  const all = out.filter((run) => run.pts.length > 1);
  for (const run of all) run.hidden = solid.some(({ ball, world: [q] }) => distance(onWay(run.pts[0], run.pts[1], 0.5), q) < ball);
  return all;
}
// The marks of a part of the line through the points all. A line whose width is given in units of space gets thinner with
// distance, and so do its dashes. The line of a flat picture lies in its plane like paint, and one with points in space is as
// wide from all sides, like a wire.
function penned(x, part, C, all) {
  const { most, least, into } = part,
    { tip, head, trail } = x,
    pen = x.pen || 0,
    now = flatly(x);
  if (pen || tip || x.dash?.length) {
    const k = sqrt(least * most),
      soft = haze(C, k),
      { dash, alpha } = finer(x, k, C.page && max(C.page / 300, 2 * soft)),
      wide = (max(pen, tip ?? 0) * most) / 2;
    now.alpha = alpha;
    now.tube = undefined;
    // A bar that is only 2 or 3 pixels wide is drawn as a line, and one that covers fewer than 100 pixels has a single color.
    const bar = x.tube && !(C.page && (720 * wide < C.page || 2 * wide * lengthOf(part.pts) < (C.page / 108) ** 2)),
      paint = x.flat && !x.tube && C !== PAPER,
      [thin, thick] = !paint || !(pen || tip) ? [least, most] : seenWidths(part, x.plane ?? FLOOR, C.E),
      // Whether it is as wide everywhere, as far as one can see
      plain = tip == null && (C.page ? pen * (thick - thin) < max(C.page / 1500, soft) : thick < 1.06 * thin) && !((into[0] || into[1]) && 600 * wide > C.page);
    if (x.tube && !bar) now.ink = { side: [x.ink, -0.15] };
    if (!head && !trail && (dash?.length || !plain || bar)) return asShape(x, now, part, C, all, { pen, dash, wide, bar, paint });
    now.pen = pen && pen * sqrt(thin * thick);
    now.dash = dash?.length ? dash.map((v, i) => (i < 3 ? v * k : v)) : dash;
  }
  now.pts = x.closed ? part.pts.slice(0, -1) : part.pts;
  return [now];
}
// The same for a line that is drawn as a shape: one with dashes, or one that isn't as wide everywhere. now is the mark for it, and
// wide is half of its width where it is widest.
function asShape(x, now, { world, start, way, into }, C, all, { pen, dash, wide, bar, paint }) {
  const { E, to } = C,
    { tip } = x,
    long = tip == null || lengthOf(all) || 1,
    // Half of the width of the line at a place on it, and at the points of a piece of it that begins at a place
    half = (at) => (tip == null ? pen : pen + ((tip - pen) * at) / long) / 2,
    halves = (piece, seen, at) => seen.map((p, i) => (at += i && tip != null ? distance(piece[i], piece[i - 1]) : 0, p[2] * half(at))),
    sides = C.page ? facets(wide, C.page) / 4 : 20,
    sheet = paint && (pen || tip) ? fromFront(x.plane ?? FLOOR, world[0]) : null;
  let shape = new Outlines();
  if (sheet) (C = sheet), (way = world.map(C.see));
  if (dash?.[4] && pen) strands(shape, world, way, dash, start, half, { sides, into });
  else if (pen || tip) {
    // Dashes are short, so their round ends need fewer corners.
    const ends = !dash?.length ? sides : dash[3] ? max(4, round(sides / 2)) : 0,
      lines = (dash?.length ? dashes(world, dash, start) : [[world, start]]).map(([piece, at]) => {
        const seen = dash?.length ? piece.map(C.see) : way;
        return { world: piece, seen, halves: halves(piece, seen, at), ends, into: dash?.length ? [null, null] : into };
      });
    if (bar) return bars(now, C === PAPER ? lines.flatMap(cornered) : lines, wide, C);
    for (const l of lines) ribbon(shape, course(l.seen, l.halves), l.ends, entries(C, l));
  } else for (const [piece] of dashes(world, dash, start)) {
    for (const [x, y] of piece.map(C.see)) shape.add(x, y);
    shape.close();
  }
  if (sheet) shape = shape.map((pts) => before(pts.map(sheet.at), E).map(to));
  if (!shape.pts.length) return []; // None of its dashes are there.
  now.pts = shape.pts;
  now.cuts = shape.cuts;
  now.dash = false;
  if (pen || tip) return [shaped(now)];
  now.closed = false;
  now.butt = !dash[3];
  return [now];
}
// How wide a line of a flat picture is in the picture where it is narrowest and where it is widest, if it is 1 wide in its plane,
// which is seen at an angle
function seenWidths({ world, way }, plane, E) {
  const n = unit(across(plane)),
    // How much smaller an area of the plane is at a point because of the angle
    turned = world.map((q) => (E.from ? abs(dot(n, E.from) - dot(n, q)) / depth(E, q) : abs(dot(n, E.back))));
  let low = Infinity,
    high = 0;
  for (let i = 1; i < way.length; i++) {
    const p = way[i - 1],
      q = way[i],
      wide = (p[2] * q[2] * distance(world[i], world[i - 1])) / (sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2) || 1e-9);
    low = min(low, wide * turned[i - 1], wide * turned[i]);
    high = max(high, wide * turned[i - 1], wide * turned[i]);
  }
  return [low, high];
}
// Makes a line that has been drawn as an outline a filled shape. Its fields are set one by one, because engines make objects slow
// if many fields are added to them by Object.assign.
function shaped(x) {
  x.m = "path";
  x.fill = x.closed = true;
  x.dash = false;
  if (x.p) x.p = x.r = undefined;
  if (x.pen) x.pen = undefined;
  if (x.tip != null) x.tip = undefined;
  return x;
}
// A bar in pieces, each as its first point, its last one and what it goes into there: they meet at its sharp corners, as in the
// corner of a picture frame, and where it has turned so far that it could cover itself, unless only the corners are asked for.
// way has its points in the picture.
function pieces(world, way, [first, end], corners) {
  const n = world.length - 1,
    ways = world.slice(1).map((q, i) => unit(sub(q, world[i]))),
    flat = way.slice(1).map((p, i) => unit([p[0] - way[i][0], p[1] - way[i][1], 0])),
    // The plane between two pieces, if the first one comes in the direction a and the second one goes on in the direction b
    joint = (a, b) => (dot(a, b) < -0.7 ? null : { n: a.map((v, i) => v + b[i]), least: dot(a, b) < 0.8 ? -Infinity : 0.1 }),
    around = n > 2 && distance(world[0], world[n]) < 1e-9 ? joint(ways[n - 1], ways[0]) : null,
    out = [];
  let from = 0,
    start = first ?? around;
  for (let i = 1; i <= n; i++) {
    if (i < n && dot(ways[i], ways[i - 1]) > 0.8 && (corners || (dot(ways[i], ways[from]) > 0.8 && dot(flat[i], flat[from]) > 0.8))) continue;
    const stop = i < n ? joint(ways[i - 1], ways[i]) : end ?? around;
    out.push([from, i, [start, stop]]);
    start = stop;
    from = i;
  }
  return out;
}
// Several outlines, which are one shape together
class Outlines {
  pts = [];
  ends = [];
  add(x, y) {
    this.pts.push([x, y]);
  }
  close() {
    if (this.pts.length > (this.ends.at(-1) ?? 0)) this.ends.push(this.pts.length);
  }
  get cuts() {
    return this.ends.length > 1 ? this.ends.slice(0, -1) : undefined;
  }
  // The outlines that f makes of these
  map(f) {
    const out = new Outlines();
    this.ends.forEach((end, i) => {
      for (const [x, y] of f(this.pts.slice(i && this.ends[i - 1], end))) out.add(x, y);
      out.close();
    });
    return out;
  }
}
// A plane in which something is drawn at its real size, as if seen from the front. see gives the place of the point q there, and
// at the point of a place.
function fromFront(plane, q) {
  const n = unit(across(plane)),
    x = unit(plane.slice(0, 3)),
    y = cross(n, x),
    high = dot(q, n);
  return { E: { from: null, back: n }, see: (q) => [dot(q, x), dot(q, y), 1], at: ([a, b]) => [a * x[0] + b * y[0] + high * n[0], a * x[1] + b * y[1] + high * n[1], a * x[2] + b * y[2] + high * n[2]] };
}
// Dashes that are too fine to be seen one by one become an even line, which is as much paler as its gaps are long. k is the size
// of a unit of space in the picture, and fine the distance from one dash to the next at which they can't be told apart.
function finer({ dash, pen, alpha }, k, fine) {
  if (!dash?.length || !fine) return { dash, alpha };
  const [on, off, from, round, slant] = dash,
    step = on + off,
    half = (pen || 0) / 2,
    // How long a dash is on average across the line. Round ones can touch each other in the middle, but not at the edges.
    met = half * 2 > off ? sqrt(half * half - (off * off) / 4) : 0,
    ink = on + (round && half ? (met * off + 2 * half * half * Math.acos(met / half)) / (2 * half) : 0),
    even = min(1, max(0, 3 - (2 * step * cos(slant || 0) * k) / fine)),
    long = on + even * off;
  return even ? { dash: even < 1 && [long, step - long, from - (long - on) / 2, round, slant], alpha: alpha * (1 - even * (1 - ink / step)) } : { dash, alpha };
}
// Adds dashes whose ends are cut at a slant to a shape, which are inside of the outline that the line has without them. half
// tells half the width of the line at a place on it, sides is how many sides its round ends have, and into what it goes into.
function strands(out, world, seen, [on, off, from, round, slant], start, half, { sides, into }) {
  const step = on + off || 1,
    lean = tan(slant),
    long = [start];
  for (let i = 1; i < world.length; i++) long.push(long[i - 1] + distance(world[i], world[i - 1]));
  const ways = seen.slice(1).map((p, i) => unit([p[0] - seen[i][0], p[1] - seen[i][1], 0])),
    // The direction of the line at each of its points
    turns = seen.map((_, i) => ((a, b) => unit([a[0] + b[0], a[1] + b[1], 0]))(ways[i - 1] ?? ways[i], ways[i] ?? ways[i - 1])),
    end = long.at(-1),
    most = max(half(start), half(end)),
    ends = halfTurn(round ? max(4, Math.round(sides / 2)) : 0),
    // A straight end needs points in between where the round end of the line cuts it.
    fine = round ? ends : halfTurn(sides),
    reach = abs(lean) * most + (round ? most : 0),
    // The line goes on beyond its start and its end by half of a circle, unless it goes into something there.
    loop = distance(world[0], world.at(-1)) < 1e-9,
    [before, after] = [start, end].map((at, i) => (into[i] || loop ? 0 : half(at)));
  let i = 0;
  // Adds the point that is x along the line and y · half(x) to its left.
  const add = (x, y) => {
    while (i && x < long[i]) i--;
    while (i < ways.length - 1 && x > long[i + 1]) i++;
    // What is as far away as 1 / u has a size of u in the picture.
    const k = (x - long[i]) / (long[i + 1] - long[i] || 1),
      p = seen[i],
      q = seen[i + 1],
      a = (1 - k) / p[2],
      b = k / q[2],
      on = min(1, max(0, k)),
      dx = turns[i][0] + on * (turns[i + 1][0] - turns[i][0]),
      dy = turns[i][1] + on * (turns[i + 1][1] - turns[i][1]),
      far = (y * half(min(end, max(start, x)))) / (sqrt(dx * dx + dy * dy) || 1);
    out.add((a * p[0] + b * q[0] - dy * far) / (a + b), (a * p[1] + b * q[1] + dx * far) / (a + b));
  };
  for (let n = Math.floor((start - most - reach - from - on) / step); from + n * step - reach < end + most; n++) {
    const first = from + n * step,
      h = half(min(end, max(start, first + on / 2))),
      inside = first - reach >= start && first + on + reach <= end,
      corners = inside ? ends : fine,
      was = out.pts.length;
    let some = inside; // whether a part of the dash is on the line
    // Both ends of a dash, the one in front first
    for (let way = 1; way > -2; way -= 2) {
      const at = way > 0 ? first + on : first;
      for (let j = 0; j < corners.length; j++) {
        const y = way * corners[j][0],
          x = at + way * h * (round ? corners[j][1] : 0) + h * y * lean;
        if (inside) add(x, y);
        else {
          const on = sqrt(1 - y * y),
            kept = min(end + after * on, max(start - before * on, x));
          some ||= kept === x;
          add(kept, y);
        }
      }
      if (!on) continue;
      // On a curve the long sides need the points of the line too.
      const from = at - way * h * lean,
        to = from - way * on;
      for (let j = way > 0 ? long.length - 2 : 1; j > 0 && j < long.length - 1; j -= way) if ((long[j] - from) * (long[j] - to) < 0) add(long[j], -way);
    }
    if (some) out.close();
    else out.pts.length = was;
  }
}
// The points of half a circle with so many sides, from the left over the front to the right. Without sides, it has only the
// first point and the last one.
const TURNS = new Map([[0, [[1, 0], [-1, 0]]]]);
function halfTurn(n) {
  if (!TURNS.has(n)) TURNS.set(n, Array.from({ length: n + 1 }, (_, i) => [cos((i * Math.PI) / n), sin((i * Math.PI) / n)]));
  return TURNS.get(n);
}
// A line in a flat picture that is drawn as a shape, because it gets narrower or its dashes are cut at a slant
export function drawnOut(x) {
  const round = x.m === "circle",
    lines = round ? [around(x.p, x.r, ROUND)] : loops(x);
  return lines.flatMap((l, j) => {
    const pts = round || x.closed ? [...l, l[0]] : l,
      all = pts.map(([a, b]) => [a, b, 0]);
    return penned(lines.length > 1 ? { ...x, k: `${x.k}~${j}` } : x, { world: all, way: all.map(PAPER.see), pts, start: 0, most: 1, least: 1, into: [null, null] }, PAPER, all);
  });
}
// A page, which is lit from the upper left
const PAPER = { E: { from: null, back: [0, 0, 1], sun: unit([-3, 4, 3]) }, see: ([x, y]) => [x, y, 1] };
// The dashes of a line, and where on the line they start. What is a dot has a short dash.
function dashes(world, [on, off, from], start) {
  const step = on + off || 1,
    long = max(on, step / 1000),
    out = [];
  let run = null,
    at = start;
  for (let i = 1; i < world.length; i++) {
    const [a, b] = [world[i - 1], world[i]],
      l = distance(b, a);
    for (let t = 0; t < l; ) {
      const past = (((at + t - from) % step) + step) % step,
        inside = past < long,
        next = t + max((inside ? long : step) - past, step * 1e-6);
      if (inside) (run ??= [[onWay(a, b, t / l)], at + t])[0].push(onWay(a, b, min(1, next / l)));
      if (inside && next <= l) out.push(run), (run = null);
      t = next;
    }
    at += l;
  }
  return run ? [...out, run] : out;
}
// How a line runs through these points, which is 2 · halves[i] wide at the point i. All shapes along it have this in common.
function course(line, halves) {
  const pts = [],
    wide = [],
    nth = [], // the number of each point in the line, where some can be at the same place
    ways = []; // the direction from each point to the next one
  for (let i = 0; i < line.length; i++) {
    const p = line[i],
      q = pts.at(-1),
      l = q ? distance2(p, q) : 1;
    if (!(l > 1e-9)) continue;
    if (q) ways.push([(p[0] - q[0]) / l, (p[1] - q[1]) / l]);
    pts.push(p);
    wide.push(halves[i]);
    nth.push(i);
  }
  const last = pts.length - 1,
    loop = last > 1 && distance2(pts[0], pts[last]) < 1e-9,
    // At each point, the way to its left edge and the one as far to the front, and whether the line turns sharply there
    turns = pts.map((_, i) => {
      if (!last) return null;
      const [a, b] = ways[i - 1] ?? ways[last - 1],
        [c, d] = ways[i] ?? ways[0],
        cos = a * c + b * d,
        k = wide[i] / (1 + cos),
        on = wide[i] / (sqrt((a + c) ** 2 + (b + d) ** 2) || 1);
      return { x: -k * (b + d), y: k * (a + c), on: [on * (a + c), on * (b + d)], sharp: cos < 0.7 };
    });
  return { pts, wide, nth, ways, turns, last, loop, joined: loop && !turns[0].sharp };
}
const distance2 = (a, b) => sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
// Adds a line to a shape. Its sharp corners are round. ends is how many sides its round ends have, or 0 if they are cut off, and
// into says how far the line goes on where it goes into something (see entry). For a shade of a round bar, across has the places
// between which it is at each point, from −1 at the right side of the line to 1 at its left side, how much its long sides are
// farther in, and how much the bar comes towards the camera there, because its front is then farther back.
function ribbon(out, { pts, wide, nth, ways, turns, last, loop, joined }, ends, into = [], across = null) {
  const right = (i) => (across ? across.right[nth[i]] : -1),
    left = (i) => (across ? across.left[nth[i]] : 1),
    sides = (i) => (across ? [right(i) + across.less[nth[i]][0], left(i) - across.less[nth[i]][1]] : [-1, 1]),
    back = (i, at) => (across ? across.near[nth[i]] * sqrt(max(0, 1 - at * at)) : 0),
    // Half a circle around a point from the left to the right, for a line that goes on in the direction way, or that comes back
    cap = (i, way, edge, start, most = ends || (loop ? 8 : 0)) => {
      const [a, b] = start ? [-left(i), -right(i)] : [right(i), left(i)],
        [mid, half] = [(a + b) / 2, (b - a) / 2],
        [x, y] = edge?.way ?? way,
        // A narrow shade needs fewer corners.
        n = !across ? (edge ? max(most, 6) : most) : edge ? max(2, ceil((most * abs(asin(b) - asin(a))) / Math.PI)) : max(3, ceil(most * sqrt(half))),
        turn = halfTurn(n),
        more = edge?.more ?? 0;
      for (let j = 0; j < turn.length; j++) {
        const at = mid + half * turn[j][0],
          on = edge ? edge(at) + more : half * turn[j][1] + (start ? 1 : -1) * back(i, at) * (1 - turn[j][1]);
        out.add(pts[i][0] + wide[i] * (on * x - at * y), pts[i][1] + wide[i] * (on * y + at * x));
      }
    },
    disc = (i) => (cap(i, [1, 0], null, false, ends || 8), cap(i, [-1, 0], null, true, ends || 8), out.close()),
    // The point of a bend that is so far to the left
    bend = (i, at) => {
      const t = turns[i],
        on = -back(i, at);
      out.add(pts[i][0] + on * t.on[0] + at * t.x, pts[i][1] + on * t.on[1] + at * t.y);
    },
    // The same where the line ends in the direction way, if its side is farther in there than its end
    beside = (i, [x, y], at, end) => {
      if (at !== end) out.add(pts[i][0] - wide[i] * (back(i, at) * x + at * y), pts[i][1] - wide[i] * (back(i, at) * y - at * x));
    };
  if (!last) return void (ends && disc(0));
  let from = 0;
  for (let i = 1; i <= last; i++) {
    const sharp = i < last && turns[i].sharp;
    if (i < last && !sharp) continue;
    if (joined && i === last) bend(i, sides(i)[1]), bend(i, sides(i)[0]);
    else {
      beside(i, ways[i - 1], sides(i)[1], left(i));
      cap(i, ways[i - 1], i === last && into[1]);
      beside(i, ways[i - 1], sides(i)[0], right(i));
    }
    for (let j = i - 1; j > from; j--) bend(j, sides(j)[0]);
    if (joined && !from) bend(0, sides(0)[0]), bend(0, sides(0)[1]);
    else {
      beside(from, ways[from], sides(from)[0], right(from));
      cap(from, [-ways[from][0], -ways[from][1]], !from && into[0], true);
      beside(from, ways[from], sides(from)[1], left(from));
    }
    for (let j = from + 1; j < i; j++) bend(j, sides(j)[1]);
    out.close();
    if (sharp) disc(i);
    from = i;
  }
}
// For both ends of a line, how far it goes on there (see entry)
const entries = (C, { world, seen, halves, into }) => [[0, 1], [-1, -2]].map(([a, b], i) => entry(C, world.at(a), world.at(b), into[i], halves.at(a) / seen.at(a)[2]));
// How far a line goes on beyond its end where it goes into something, for each place across it, in units of half of its width.
// It ends as a round bar does that comes from the point from and goes at q into a plane with the direction n, or into a ball,
// where n is the way from its middle to q. least is the least that it goes on, which is 0 where the plane or the ball covers the
// rest. Two pieces of a bend end at the same circle around the bar, so there the edge has a way of its own in the picture.
function entry({ E, mirrored, see }, q, from, into, half) {
  if (!into) return null;
  const { n, least = 0, ball } = into;
  if (least > 0) {
    const own = sub(q, from),
      way = dot(n, own) < 0 ? n.map((v) => -v) : n,
      { along, left, near, eye } = barAt(E, q, way),
      [a, b] = [see(q), see(q.map((v, i) => v + 0.01 * half * along[i]))],
      k = (dot(left, cross(eye, own)) < 0 ? -1 : 1) / (hypot(b[0] - a[0], b[1] - a[1]) || 1);
    return Object.assign((x) => max(least, -near * sqrt(max(0, 1 - x * x))), { way: [k * (b[0] - a[0]), k * (b[1] - a[1])] });
  }
  const { along, left, front, near } = barAt(E, q, sub(q, from)),
    [a, b] = [dot(n, left) * (mirrored ? -1 : 1), dot(n, front)],
    m = dot(n, along),
    side = m < 0 ? -1 : 1,
    steep = max(abs(m), 0.25 * hypot(...n)),
    // Inside of the ball, the bar's edge is as long as the root.
    far = ball ? (up) => (sqrt(max(0, m * m - half * half - 2 * half * up)) - abs(m)) / half : (up) => -up / steep;
  return (x) => {
    const y = sqrt(max(0, 1 - x * x));
    return max(least, side * far(a * x + b * y) * sqrt(1 - near * near) - near * y);
  };
}
// A round bar at a point, as the camera sees it: the directions along it, to its left and out of its front, and how much it comes
// towards the camera, from −1 to 1
function barAt(E, q, way) {
  const along = unit(way),
    eye = E.from ? unit(sub(E.from, q)) : E.back,
    left = unit(cross(eye, along));
  return { along, left, front: cross(along, left), near: dot(eye, along), eye };
}

// ---------------------------------------------------------------- round bars
const FILL = 0.35;
// The marks of a round bar. Its color gets darker away from the light, in steps that are too small to be seen: each shape is
// inside of the one before it. wide is half of its width at most.
function bars(x, lines, wide, C) {
  const { E, page, mirrored } = C,
    size = page ? (1080 * wide) / page : 30, // half of its width on a page that is 1080 wide
    flip = mirrored ? -1 : 1,
    along = lines.map((l) => course(l.seen, l.halves)),
    edges = lines.map((l) => entries(C, l)),
    // Around the bar, 0 is its front and π / 2 its left side. The light comes from side, and most is how much the place there
    // faces it. glint is how wide a window is that one sees in it. Two pieces that meet have the same light there. If a bar turns
    // from coming towards the camera on one side to doing so on the other, its left is on the other side after that.
    lit = lines.map(({ world, into }) => world.map((q, i) => {
      const last = world.length - 1,
        met = i === 0 ? into[0] : i === last ? into[1] : null,
        own = sub(world[min(i + 1, last)], world[max(i - 1, 0)]),
        { along, left, front, near, eye } = barAt(E, q, met?.least > 0 ? met.n : own),
        turned = met?.least > 0 && dot(left, cross(eye, own)) < 0 ? -1 : 1,
        [a, b] = [turned * flip * dot(E.sun, left), turned * dot(E.sun, front)];
      return { side: atan2(a, b), most: hypot(a, b), near, glint: 0.15 * min(1, max(0, 1.5 - 1.1 * abs(near + dot(E.sun, along)))) };
    })),
    // Some light also comes from where the reader is, so that the front is never as dark as the edges.
    top = max(FILL, ...lit.flat().map(({ side, most }) => (abs(side) < Math.PI / 2 ? most : most * abs(sin(side))))),
    low = bright(0),
    step = max(0.012, (bright(1) - low) / round(1 + 0.7 * size)),
    steps = ceil((bright(top) - low) / step),
    out = [],
    mark = shaped({ ...x, seams: [] }),
    rim = (3 * wide) / size, // about 1.5 pixels
    // For each point, the places between two angles, as the one at the right and the one at the left
    places = (angles) => lit.map((all) => all.map((l) => angles(l).map((a) => sin(max(-Math.PI / 2, min(Math.PI / 2, a)))))),
    // The places at which the bar is at least as bright as at the step j
    shade = (j) => {
      const facing = ((low + j * step) ** 2 - 0.25) / 0.8 - 0.05, // how much it faces a light there
        front = facing < FILL ? Math.acos(facing / FILL) : 0;
      return places(({ side, most }) => {
        if (!j) return [-Math.PI / 2, Math.PI / 2];
        if (most <= facing) return front ? [-front, front] : [side, side];
        const a = Math.acos(facing / most);
        return front ? [min(side - a, -front), max(side + a, front)] : [side - a, side + a];
      });
    },
    // The shape that has these places, and on which the one with the places next is drawn. Where both of them go to a long side of
    // the bar, this one ends a little before it, or it would show around the other one. Where two pieces meet, each shape goes a
    // little farther than the one before it, whose edge would show there as a thin line.
    add = (k, ink, places, next) => {
      const shape = new Outlines();
      lines.forEach(({ ends, into, halves }, i) => {
        const across = { right: [], left: [], less: [], near: [] };
        edges[i].forEach((edge, j) => edge && (edge.more = into[j].least ? (2 * out.length) / (steps * size) : 0));
        places[i].forEach(([right, left], j) => {
          const [a, b] = next?.[i][j] ?? [0, 0],
            less = min(rim / halves[j], (b - a) / 2);
          across.right.push(right);
          across.left.push(left);
          across.less.push([right === -1 && a === -1 ? less : 0, left === 1 && b === 1 ? less : 0]);
          across.near.push(out.length ? lit[i][j].near : 0); // The first one is the outline of the bar.
        });
        // The shades inside of a bar need fewer corners than its outline, because their colors differ by so little.
        ribbon(shape, along[i], out.length ? max(4, round(ends / 2)) : ends, edges[i], across);
      });
      if (shape.pts.length) out.push({ ...mark, k, ink: { side: [x.ink, ink] }, pts: shape.pts, cuts: shape.cuts });
    };
  for (let j = 0, own = shade(0), next; j < steps; j++, own = next) {
    next = j < steps - 1 ? shade(j + 1) : null;
    add(j ? `${x.k}|${j}` : x.k, min(0, low + (j + 0.5) * step - 1), own, next);
  }
  if (size > 3 && lit.flat().some((l) => l.glint)) add(`${x.k}|w`, 0.6, places(({ side, glint }) => [side / 2 - glint, side / 2 + glint]));
  if (x.alpha === 1) return out;
  return [{ m: "layer", i: x.i, k: x.k, w: x.w, of: out.map((m) => Object.assign(m, { alpha: 1 })), alpha: x.alpha, thick: 1 }];
}
// A line of a flat picture in pieces that meet at its sharp corners
const cornered = (l) => pieces(l.world, l.world, l.into, true).map(([a, b, into]) => ({ ...l, into, world: l.world.slice(a, b + 1), seen: l.seen.slice(a, b + 1), halves: l.halves.slice(a, b + 1), ends: l.ends || 8 }));

// ---------------------------------------------------------------- shadows
// What the camera sees of a shadow: one shape for each step of blur, and what isn't a shape, such as letters and thin lines
function shadows({ i, k, w, of }, C) {
  const { E } = C,
    { rings, rest, patch } = ground(of, E.sun, C.page && max(C.page / (2 * unitAt(C)), 6000 * C.soft)),
    { n, d, edge } = planeOf({ p: [0, 0, 0] }, E),
    alike = new Map();
  if (edge) return [];
  for (const ring of rings) {
    const seen = seenOf(ring, C),
      step = ceil(blurStep(C, seen.span) / 2);
    if (seen.pts.length < 3 || gone(seen, C)) continue;
    if (alike.has(step)) alike.get(step).push(seen);
    else alike.set(step, [seen]);
  }
  const shapes = [...alike].map(([step, rings]) => {
    const { pts, cuts, box } = together(rings);
    return Object.assign(new Thing([{ ...SHADE, i, k: `${k}/${step}`, w, pts, cuts }], patch, n, d), { box, span: rings[0].span });
  });
  return [...shapes, ...things(rest, C)];
}
const BLACK = [0, 0, 0, 1],
  SHADE = { m: "path", closed: true, fill: true, ink: BLACK, alpha: 1, thick: 1, dash: false, shade: true };
// The shadow on the ground as outlines, the rest of it, and a rectangle around it. It is the same for each camera, so it is kept,
// and so are the shadow of each mark and its outlines, because often only some of them change. page is how many units of space are
// as wide as the page.
const grounds = new WeakMap(),
  shades = new WeakMap(),
  covers = (a, b) => !a.dash && a.tip == null && a.alpha === 1 && a.pen >= max(b.pen ?? 0, b.tip ?? 0) && !b.head;
function ground(marks, light, page) {
  const fine = page && 2 ** round(Math.log2(page)),
    key = `${light} ${fine}`;
  if (grounds.get(marks)?.key === key) return grounds.get(marks);
  const rings = [],
    rest = [],
    seen = [],
    each = (x) => {
      let own = shades.get(x);
      if (own?.key !== key) shades.set(x, (own = { key, of: fallen([x], light, fine) }));
      return own.of;
    };
  for (const x of marks.flatMap(each)) {
    // Of lines along the same way, such as those of a rope, one sees only the widest.
    const was = seen.at(-1);
    if (was && !was.fill && !x.fill && was.pts && x.pts && same(was.pts, x.pts)) {
      if (covers(was, x)) continue;
      if (covers(x, was)) seen.pop();
    }
    seen.push(x);
  }
  for (const x of seen) {
    if (x.m !== "path" || x.dash || x.alpha < 1 || !(x.fill || x.pen || x.tip)) rest.push(x);
    else {
      if (!x.rings) {
        const own = x.fill ? loops(x) : widened(x, fine);
        // Where two shapes that go around in opposite directions overlap, there would be a hole.
        x.rings = own.reduce((sum, l) => sum + areaOf(l), 0) < 0 ? own.map((l) => l.reverse()) : own;
      }
      rings.push(...x.rings);
    }
  }
  const [x, y, , a, b] = rings.length ? blockAround(rings.flat()) : [0, 0, 0, 0, 0],
    kept = { key, rings, rest, patch: [[x - a, y - b, 0], [x + a, y - b, 0], [x + a, y + b, 0], [x - a, y + b, 0]] };
  grounds.set(marks, kept);
  return kept;
}
// The outlines of a line on the ground
function widened({ pts, cuts, closed, pen, tip }, page) {
  const out = new Outlines();
  for (const l of loops({ pts, cuts })) {
    const all = closed ? [...l, l[0]] : l,
      long = lengthOf(all) || 1;
    let at = 0;
    const halves = all.map((q, i) => ((at += i && distance(q, all[i - 1])), (pen + (((tip ?? pen) - pen) * at) / long) / 2));
    ribbon(out, course(all, halves), facets(max(pen, tip ?? 0) / 2, page) / 4);
  }
  return loops(out).map((l) => l.map(([x, y]) => [x, y, 0]));
}
// The marks of the shadow that a picture in space throws on the ground, all black. light has a length of 1. If it is known how many
// units of space are as wide as the page, small circles have fewer corners.
function fallen(marks, light, page = 0, out = []) {
  const [lx, ly, lz] = light;
  if (!(lz > 0.01)) return out;
  const fall = (q) => [q[0] - (q[2] * lx) / lz, q[1] - (q[2] * ly) / lz, 0],
    S = [1, 0, 0, 0, 1, 0, -lx / lz, -ly / lz, 0, 0, 0, 0],
    // A plane that the light shines on from the front, with the side that is up in its y
    side = hypot(lx, ly) < 1e-6 ? [1, 0, 0] : unit([-ly, lx, 0]),
    up = cross(light, side),
    add = (x, pts, closed, k = x.k) => {
      // Dashes that touch each other have the shadow of a line without them.
      const dash = x.dash?.length && !(x.pen && (x.dash[3] || x.dash[4]) && x.dash[0] + x.dash[1] <= x.pen) ? x.dash : false;
      out.push({ ...SHADE, i: x.i, k, w: x.w, flat: true, pts, cuts: x.cuts, closed, fill: x.fill, alpha: x.alpha, thick: x.thick, pen: x.pen, tip: x.tip, dash, body: x.body });
    },
    dark = { ink: BLACK, shade: true, glow: false, paint: undefined };
  for (const x of marks) {
    if (x.m === "path" && !x.round) {
      const pts = x.pts.map((p) => placed(x, p));
      // The sides of a solid that the light shines on have the shadow of all of it.
      if (x.solid !== "body" || dot(normalOf(pts), light) > 0) add(x, pts.map(fall), x.closed);
    } else if (x.round) {
      // Of a round side, what the light shines on is one shape, or two if the side goes nearly all the way around.
      const { way, low, high } = x.round,
        world = (q, z) => placed(x, [q[0], q[1], z]);
      let run = [];
      for (let i = 1; i <= way.length; i++) {
        const [a, b] = [way[i - 1], way[i]],
          lit = b && dot(cross(sub(world(b, low), world(a, low)), sub(world(a, high), world(a, low))), light) > 0;
        if (lit) run.push(...(run.length ? [b] : [a, b]));
        else if (run.length) add(x, [...run.map((q) => fall(world(q, low))), ...run.map((q) => fall(world(q, high))).reverse()], true, `${x.k}/${i}`), (run = []);
      }
    } else if (x.m === "circle") {
      const at = fall(placed(x, x.p)),
        n = facets((x.r * (x.plane && !x.ball ? sizeOf(x.plane) : 1)) / lz, page);
      if (x.ball) {
        const [ux, uy] = fall(up);
        add(x, around([0, 0], x.r, n).map(([a, b]) => [at[0] + a * side[0] + b * ux, at[1] + a * side[1] + b * uy, 0]), true);
      } else add(x, around(x.p, x.r, n).map(([a, b]) => fall(placed(x, [a, b, x.p[2] ?? 0]))), true);
    } else if (x.m === "dot") out.push({ ...x, ...dark, plane: undefined, p: fall(placed(x, x.p)) });
    else if (x.m === "text" && x.sized) out.push({ ...x, ...dark, plane: onto(S, x.plane ?? FLOOR) });
    else if (x.m === "facing" && !x.free) fallen(flatten(x.pic, [x.size, 0, 0, x.size, 0, 0], { ...x.st, open: false, space: [...side, ...up, ...light, ...placed(x, x.p)] }), light, page, out);
    else if (x.m === "layer" && !x.cast) {
      // A shadow has none of its own.
      const of = fallen(x.of, light, page);
      if (of.length) out.push({ ...x, ...dark, lift: undefined, of, plane: onto(S, x.plane ?? FLOOR), ...(x.stencil && { stencil: { ...x.stencil, of: fallen(x.stencil.of, light, page) } }) });
    }
  }
  return out;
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
    down = way === "rise" ? (1 - k) * (far ?? 0.1 * hypot(...size)) : way === "land" ? (k - 1) * hypot(...size) : 0,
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
