// Two shapes that only touch would have a thin line between them. A pixel on their common edge belongs to each of them in part,
// so both are drawn there with less than their full color, and a bit of what is behind them shows through. Printers have the
// same problem with two inks, and this is their remedy: the shape that is drawn first goes on for about a pixel under the other
// one. If both are on the same side of the edge, as when one card covers another, the lower one ends a pixel earlier, so that
// it can't be seen around the upper one.
//
// Browsers draw upright rectangles much faster than other shapes, above all if they have a shadow, and most large shapes are
// rectangles, as are most clips. If the upper one covers a whole side of the lower one, that side moves, and the lower one
// stays a rectangle. All others get strips along their edges.
import { covers } from "../lang/run.js";

const WIDE = 1.5, // how far a shape goes on, in pixels of the screen
  LONG = 4, // shorter edges, such as those of a round corner, don't count
  NEAR = 1 / 16; // two edges are on the same line if they are closer than this

// An edge goes from one place on its line to another. on is a point of it, x and y are the direction of the line, and to says
// on which side of it something is: 1 for its left, -1 for its right. This is how far a point is from the line on that side,
const above = ({ x, y, on }, to, p) => to * ((p[1] - on[1]) * x - (p[0] - on[0]) * y);
// and this is the point at a place t on the line, or beside it.
function point({ x, y, on }, t, to = 0) {
  const far = t - on[0] * x - on[1] * y;
  return [on[0] + far * x - to * y, on[1] + far * y + to * x];
}
// How far the shape of an edge goes from it
function depth(edge, to) {
  let most = 0;
  for (const p of edge.shape.pts) most = Math.max(most, above(edge, to, p));
  return most;
}
// The part of an edge from a to b along which its shape is at least as thick as deep, or null. At a sharp corner it is thinner.
function thick(edge, to, a, b, deep) {
  const { x, y, shape } = edge,
    e = 1e-3 * deep,
    q = shape.pts.at(-1);
  let t = q[0] * x + q[1] * y,
    d = above(edge, to, q);
  for (const p of shape.pts) {
    const t0 = t,
      d0 = d;
    t = p[0] * x + p[1] * y;
    d = above(edge, to, p);
    // Is there another edge of the shape in this strip?
    if ((d <= e && d0 <= e) || (d >= deep - e && d0 >= deep - e) || (t <= a && t0 <= a) || (t >= b && t0 >= b)) continue;
    const at = (h) => t0 + ((t - t0) * (h - d0)) / (d - d0),
      u = d0 < 0 ? at(0) : d0 > deep ? at(deep) : t0,
      v = d < 0 ? at(0) : d > deep ? at(deep) : t,
      from = Math.min(u, v),
      end = Math.max(u, v);
    if (end <= a || from >= b) continue;
    if (from <= a + deep) a = end;
    else if (end >= b - deep) b = from;
    else return null;
    if (a >= b) return null;
  }
  return [a, b];
}
// On which side of its line the shape of an edge is
const side = (edge) => (edge.side ||= covers(edge.shape.pts, point(edge, (edge.from + edge.to) / 2, 1e-6 * (edge.to - edge.from))) ? 1 : -1);

// The box of an upright rectangle, or null for other shapes
export function boxOf(pts) {
  if (pts.length !== 4) return null;
  const [a, b, c, d] = pts,
    same = (p, q, i) => Math.abs(p[i] - q[i]) < 1e-9;
  if (![0, 1].some((i) => same(a, b, i) && same(b, c, 1 - i) && same(c, d, i) && same(d, a, 1 - i))) return null;
  return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])];
}
// What can be seen of a rectangle in these windows
const seen = (box, windows) => windows.reduce((a, b) => a && b && [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], box);
// How far the side k of a rectangle is inside of another one. The sides are in the order left, bottom, right, top.
const inside = (a, k, box) => (k < 2 ? a[k] - box[k] : box[k] - a[k]);
// Moves the sides of a rectangle that another one on top covers from end to end: so far under it that they can't be seen
// beyond it, or, if the two only touch, on under it. rest is what is left of the lower one, and over has the shapes under which
// it goes on. If it has a shadow, a side moves only a little, because the shadow moves with it. Returns whether there was such
// a side.
function settled({ box, rest, over }, top, { wide, near, shadow }) {
  let some = false;
  for (let k = 0; k < 4; k++) {
    const ends = [(k + 1) % 4, (k + 3) % 4],
      far = (k + 2) % 4,
      to = k < 2 ? 1 : -1;
    if (ends.some((n) => inside(top, n, box) > near)) continue;
    const deep = Math.min(wide, Math.abs(top[far] - top[k]) / 2);
    if (Math.abs(top[far] - box[k]) < near) {
      // What is beyond a corner has to be covered as well if both of its sides go on.
      if (ends.some((n) => over[n] && inside(top, n, box) > -deep && inside(over[n], k, box) > -deep)) continue;
      if (rest[k] === box[k]) (rest[k] -= to * deep), (over[k] = top);
      some = true;
    } else if (inside(top, k, box) < near && to * (top[far] - box[k]) > 0) {
      const end = shadow ? box[k] + to * deep : top[far] - to * deep;
      rest[k] = to > 0 ? Math.max(rest[k], end) : Math.min(rest[k], end);
      some = true;
    }
  }
  return some;
}

// What changes for each shape: a map from its mark to { pts: its new points, less: strips that are drawn in the same path and
// so are taken off, more: pieces that are drawn after it in the same color }, or null. For a group, pts are those of its clip.
// s: pixels per unit. area: the part that can be seen, because nothing matters at its border and beyond. opaque(m): whether
// nothing shows through a shape. apart(m): whether a group is drawn as one picture and has edges of its own
export function touching(marks, { s, area, opaque, apart }) {
  // The edges on lines that are level, upright or slanted, by how many pixels a line is from the origin. For slanted ones the
  // angle comes first.
  const level = new Map(),
    upright = new Map(),
    slanted = new Map(),
    least = (LONG / s) ** 2;
  let count = 0,
    some = false;
  const put = (lines, k, edge) => {
    const others = lines.get(k);
    if (others) others.push(edge), (some = true);
    else lines.set(k, [edge]);
  };
  // cut: if the points are those of a clip, all that is cut by it
  const add = (m, pts, windows, cut = null) => {
    const shape = { m, pts, windows, cut, nth: ++count, solid: null, box: undefined, seen: undefined, rest: null, over: [] };
    let a = pts.at(-1);
    for (const b of pts) {
      const p = a;
      let x = b[0] - p[0],
        y = b[1] - p[1];
      a = b;
      if (!(x * x + y * y > least)) continue;
      // The direction of a line is the same for all edges on it, whichever way they go.
      let l = Math.sqrt(x * x + y * y),
        lines;
      if (Math.abs(y) < 1e-9 * l) (l = x), (x = 1), (y = 0), (lines = level);
      else if (Math.abs(x) < 1e-9 * l) (l = y), (x = 0), (y = 1), (lines = upright);
      else {
        if (x < 0) l = -l;
        x /= l;
        y /= l;
        const angle = Math.round(1e5 * Math.atan2(y, x));
        if (!slanted.has(angle)) slanted.set(angle, new Map());
        lines = slanted.get(angle);
      }
      if (area && !(x && y)) {
        const i = x ? 1 : 0;
        if (b[i] < area[i] + NEAR / s || b[i] > area[i + 2] - NEAR / s) continue;
      }
      const off = (b[1] * x - b[0] * y) * s,
        k = Math.floor(off),
        t = p[0] * x + p[1] * y,
        edge = { shape, x, y, on: b, off, back: l < 0, from: Math.min(t, t + l), to: Math.max(t, t + l), side: 0, less: null, more: null };
      put(lines, k, edge);
      if (off - k > 1 - NEAR) put(lines, k + 1, edge);
    }
  };
  const walk = (marks, windows) => {
    for (const m of marks) {
      if (m.alpha <= 0.002) continue;
      if (m.m === "layer") {
        const cut = {},
          window = m.clip?.length === 1 ? boxOf(m.clip[0]) : null;
        // The clip also cuts the shadow of the group, which can be seen beyond the upper shape.
        if (window && !m.lift) add(m, m.clip[0], windows, cut);
        if (!apart(m)) walk(m.of, m.clip ? [...windows, window] : windows);
        cut.last = count;
      } else if (m.m === "path" && m.fill && !m.cuts && !m.seams && m.pts.length > 2) add(m, m.pts, windows);
    }
  };
  walk(marks, []);
  if (!some) return null;

  const changed = new Set(), // the lower shapes that get another size,
    found = new Set(); // and the edges that get strips
  const meet = (low, top) => {
    const { shape: under } = low,
      { shape: over, x, y, on } = top;
    if (under.m === over.m || over.cut || over.nth <= under.cut?.last) return;
    let a = Math.max(low.from, top.from),
      b = Math.min(low.to, top.to);
    if (!(b - a > 0.5 / s) || !(over.solid ??= opaque(over.m))) return;
    if (under.box === undefined) (under.box = boxOf(under.pts)), (under.rest = under.box && [...under.box]);
    if (over.seen === undefined) over.seen = seen(boxOf(over.pts), over.windows);
    const shadow = under.m.lift;
    if (under.box && over.seen && settled(under, over.seen, { wide: WIDE / s, near: NEAR / s, shadow })) return changed.add(under);
    if (under.cut || (under.box && shadow)) return;

    // A strip has to be hidden by the upper shape, also at its other edge, and nothing can be taken off where there is nothing.
    const to = side(top),
      less = side(low) === to,
      deep = Math.min(WIDE / s, depth(top, to) / 2, less ? depth(low, to) : Infinity);
    if (deep < NEAR / s) return;
    for (const edge of less ? [top, low] : [top]) {
      const part = thick(edge, to, a, b, deep);
      if (!part) return;
      [a, b] = part;
    }
    // Only the part of the upper shape that isn't cut off counts.
    for (const box of over.windows) {
      if (!box || (x && y)) return;
      const i = x ? 0 : 1,
        p = on[1 - i],
        q = p + (x ? to : -to) * deep;
      if (Math.min(p, q) < box[1 - i] - 1e-9 || Math.max(p, q) > box[3 - i] + 1e-9) return;
      a = Math.max(a, box[i]);
      b = Math.min(b, box[i + 2]);
    }
    if (!(b - a > 0.5 / s)) return;
    // If the shape crosses itself, it can be on the other side here.
    if (!covers(over.pts, point(top, (a + b) / 2, (to * deep) / 2))) return;
    (low[less ? "less" : "more"] ??= []).push([a, b, deep]);
    found.add(low);
  };
  for (const lines of [level, upright, ...slanted.values()])
    for (const edges of lines.values()) {
      if (edges.length < 2) continue;
      edges.sort((a, b) => a.from - b.from);
      edges.forEach((e, i) => {
        for (let j = i + 1, o; (o = edges[j]) && o.from < e.to; j++) if (Math.abs(e.off - o.off) < NEAR) e.shape.nth < o.shape.nth ? meet(e, o) : meet(o, e);
      });
    }
  if (!changed.size && !found.size) return null;

  const out = new Map(),
    change = ({ m, pts }) => out.get(m) ?? (out.set(m, { pts, less: [], more: [] }), out.get(m)),
    // Which side of a rectangle goes through a point, if the number i of its coordinates counts
    sideAt = (box, p, i) => (Math.abs(p[i] - box[i]) < 1e-9 ? i : i + 2);
  for (const shape of changed) {
    const { box, rest, pts } = shape;
    change(shape).pts = rest[0] < rest[2] && rest[1] < rest[3] ? pts.map((p) => [0, 1].map((i) => rest[sideAt(box, p, i)])) : [];
  }
  for (const edge of found) {
    // An edge that lies under another shape as a whole needs no strips.
    const { box, rest } = edge.shape;
    if (box && inside(rest, sideAt(box, edge.on, edge.x ? 1 : 0), box) > 0) continue;
    const to = side(edge),
      whole = !edge.shape.m.lift && (edge.shape.solid ??= opaque(edge.shape.m)),
      { less, more } = change(edge.shape);
    const strips = (parts, to, add) => {
      const all = [];
      for (const [a, b, deep] of parts.sort((p, q) => p[0] - q[0])) {
        const last = all.at(-1);
        if (last && a <= last[1]) (last[1] = Math.max(last[1], b)), (last[2] = Math.min(last[2], deep));
        else all.push([a, b, deep]);
      }
      for (const [a, b, deep] of all) {
        // Slanted ends stay clear of the other edges, and what is taken off at two sides of a corner doesn't overlap.
        const slope = Math.min(deep, (b - a) / 2);
        add([point(edge, a), point(edge, a + slope, to * deep), point(edge, b - slope, to * deep), point(edge, b)], a, b);
      }
    };
    // In the same path a strip goes along the edge in the other direction. So it adds to the shape on one side of the edge and
    // takes off on the other.
    const along = (strip) => less.push(edge.back ? strip.reverse() : strip);
    if (edge.less) strips(edge.less, to, along);
    if (edge.more)
      strips(edge.more, -to, (strip, a, b) => {
        // A piece of its own has to overlap the shape, or there would be a line between the two. It would also have a shadow of
        // its own.
        const deep = Math.min(WIDE / s, depth(edge, to)),
          part = whole && thick(edge, to, a, b, deep);
        if (part && part[1] - part[0] > b - a - 2 * deep) more.push([...strip, ...[[1, 0], [1, deep], [0, deep], [0, 0]].map(([i, h]) => point(edge, part[i], to * h))]);
        else along(strip);
      });
  }
  return out;
}
