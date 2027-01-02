// Two shapes that only touch would have a thin line between them. A pixel on their common edge belongs to each of them in part,
// so both are drawn there with less than their full color, and a bit of what is behind them shows through. Printers have the
// same problem with two inks, and this is their remedy: the shape that is drawn first goes on for about a pixel under the other
// one. If both are on the same side of the edge, as when one card covers another, the lower one ends a pixel earlier, so that
// it can't be seen around the upper one.
//
// Browsers draw upright rectangles much faster than other shapes, above all if they have a shadow, and most large shapes are
// rectangles, as are most clips. If the upper one covers a whole side of the lower one, that side moves, and the lower one
// stays a rectangle. All others get strips along their edges.

const WIDE = 1.5, // how far a shape goes on, in pixels of the screen
  LONG = 4, // shorter edges, such as those of a round corner, don't count
  NEAR = 1 / 16, // two edges are on the same line if they are closer than this
  MANY = -1;

// The line of an edge: its direction, which is the same for all edges on it, whichever way they go, its angle, and how far it is from
// the origin. long is how long the edge is, or less than 0 if it goes the other way.
const way = { x: 0, y: 0, angle: 0, off: 0, long: 0 };
// Finds the line of the edge from p to b. Returns false if the edge is short. least is the square of the shortest that counts.
function follow(p, b, least) {
  let x = b[0] - p[0],
    y = b[1] - p[1],
    angle = 0;
  const far = x * x + y * y;
  if (!(far > least)) return false;
  let l = Math.sqrt(far);
  if (Math.abs(y) < 1e-9 * l) (l = x), (x = 1), (y = 0);
  else if (Math.abs(x) < 1e-9 * l) (l = y), (x = 0), (y = 1), (angle = 1);
  else {
    if (x < 0) l = -l;
    x /= l;
    y /= l;
    angle = 1e6 + Math.round(1e5 * Math.atan2(y, x));
  }
  way.x = x;
  way.y = y;
  way.angle = angle;
  way.off = b[1] * x - b[0] * y;
  way.long = l;
  return true;
}
// The edge of a shape that ends at the point number i. It goes from one place on its line to another.
function edgeOf(shape, i, s) {
  const p = shape.pts.at(i - 1),
    on = shape.pts[i];
  follow(p, on, 0);
  const { x, y, angle, off, long } = way,
    t = p[0] * x + p[1] * y;
  return { shape, i, x, y, angle, on, off: off * s, back: long < 0, from: Math.min(t, t + long), to: Math.max(t, t + long), side: 0, left: -1, right: -1, last: null, less: null, more: null, next: null };
}
// The point at a place t on the line of an edge, or beside it. In all of this, to is 1 for the left side of a line, and -1 for its right.
function point({ x, y, on }, t, to = 0) {
  const far = t - on[0] * x - on[1] * y;
  return [on[0] + far * x - to * y, on[1] + far * y + to * x];
}
// The outline of the shape of an edge, seen from there: for each of its points the place along the edge, and how far it is to the left of it.
// The last two are kept, because edges are looked at in pairs.
let [view, other] = [0, 1].map(() => ({ edge: null, n: 0, t: new Float64Array(0), d: new Float64Array(0) }));
function outline(edge) {
  if (view.edge === edge) return view;
  [view, other] = [other, view];
  if (view.edge === edge) return view;
  const { x, y, on, shape: { pts } } = edge,
    n = pts.length,
    ox = on[0],
    oy = on[1];
  if (view.t.length < n) (view.t = new Float64Array(2 * n)), (view.d = new Float64Array(2 * n));
  const { t, d } = view;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      px = p[0],
      py = p[1];
    t[i] = px * x + py * y;
    d[i] = (py - oy) * x - (px - ox) * y;
  }
  return Object.assign(view, { edge, n });
}
// Whether the shape of an edge is so far beside a place on it: whether its outline crosses the line there an odd number of times beyond
// this place
function beside(edge, place, far) {
  const { t, d, n } = outline(edge);
  let is = false;
  for (let i = 0, j = n - 1; i < n; j = i++) if (d[i] > far !== d[j] > far && t[j] + ((t[i] - t[j]) * (far - d[j])) / (d[i] - d[j]) > place) is = !is;
  return is;
}
// On which side of its line the shape of an edge is
const side = (edge) => (edge.side ||= beside(edge, (edge.from + edge.to) / 2, 1e-6 * (edge.to - edge.from)) ? 1 : -1);
// How far the shape of an edge goes from it on this side. More than enough doesn't matter. The search starts at the opposite side, where
// it is far.
function depth(edge, to, enough) {
  const known = to > 0 ? "left" : "right";
  if (edge[known] >= 0) return edge[known];
  const { d, n } = outline(edge);
  let most = 0;
  for (let i = 0, k = (edge.i + (n >> 1)) % n; i < n && most < enough; i++, k = k + 1 < n ? k + 1 : 0) most = Math.max(most, to * d[k]);
  return (edge[known] = most);
}
// The strip along an edge that is so wide, with the lines of the outline that go through it. parts has the start and the end of each of them,
// as places on the edge, and half the places where one crosses the middle of the strip. In a pile of shapes each one is asked about the same
// strip again and again, so this keeps the last one.
function strip(edge, to, deep) {
  const { last } = edge;
  if (last && last.to === to && last.deep === deep) return last;
  const { t, d, n } = outline(edge),
    e = 1e-3 * deep,
    parts = [],
    half = [];
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = to * d[j],
      b = to * d[i];
    if ((a <= e && b <= e) || (a >= deep - e && b >= deep - e)) continue;
    const slope = (t[i] - t[j]) / (b - a),
      u = a < 0 ? t[j] - slope * a : a > deep ? t[j] + slope * (deep - a) : t[j],
      v = b < 0 ? t[j] - slope * a : b > deep ? t[j] + slope * (deep - a) : t[i];
    parts.push(Math.min(u, v), Math.max(u, v));
    if (a > deep / 2 !== b > deep / 2) half.push(t[j] + slope * (deep / 2 - a));
  }
  return (edge.last = { to, deep, parts, half });
}
// The part of an edge from a to b along which its shape is at least as thick as deep, or null. At a sharp corner it is thinner.
function thick(edge, to, a, b, deep) {
  const { parts } = strip(edge, to, deep);
  for (let i = 0; i < parts.length; i += 2) {
    const from = parts[i],
      end = parts[i + 1];
    if (end <= a || from >= b) continue;
    if (from <= a + deep) a = end;
    else if (end >= b - deep) b = from;
    else return null;
    if (a >= b) return null;
  }
  return [a, b];
}

// The box of an upright rectangle, or null for other shapes
export function boxOf(pts) {
  if (pts.length !== 4) return null;
  const [a, b, c, d] = pts,
    same = (p, q, i) => Math.abs(p[i] - q[i]) < 1e-9;
  if (![0, 1].some((i) => same(a, b, i) && same(b, c, 1 - i) && same(c, d, i) && same(d, a, 1 - i))) return null;
  return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])];
}
// What can be seen of a rectangle in these windows
const seen = (box, windows) => windows.reduce((a, { box: b }) => a && b && [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], box);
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

// What is known about a list of points: the box around them, the lines of its edges, and what came out for the lines that it shares with
// others. Most shapes stand still, and then they have the same points in the next frame. since is the time when they came.
const known = new WeakMap();
let now = 0;
const about = (pts) => known.get(pts) ?? (known.set(pts, { since: now, box: null, lines: null, piles: null, s: 0, area: null }), known.get(pts));
function around(pts) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      x = p[0],
      y = p[1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { pts, x0, y0, x1, y1, size: (x1 - x0) * (y1 - y0), some: false };
}
const meets = (a, b, out) => b.x1 >= a.x0 - out && b.x0 <= a.x1 + out && b.y1 >= a.y0 - out && b.y0 <= a.y1 + out;
// Whether an edge of a large shape goes past a small one that is in front of it
function passes({ pts }, { x0, y0, x1, y1 }, out) {
  for (let i = 0, p = pts[pts.length - 1]; i < pts.length; p = pts[i++]) {
    const q = pts[i];
    if (Math.max(p[0], q[0]) >= x0 - out && Math.min(p[0], q[0]) <= x1 + out && Math.max(p[1], q[1]) >= y0 - out && Math.min(p[1], q[1]) <= y1 + out) return true;
  }
  return false;
}
// The shapes that have another one next to them. In a picture of many small things these are few. The boxes around all shapes are compared
// from left to right, each with those that go on beyond its left side.
function near(shapes, s) {
  const out = 1 / s,
    boxes = shapes.map(({ pts }) => (about(pts).box ??= around(pts))),
    all = [...boxes].sort((a, b) => a.x0 - b.x0),
    open = [];
  for (const a of boxes) a.some = false;
  let tries = 0;
  for (const a of all) {
    let n = 0;
    for (let i = 0; i < open.length; i++) {
      const b = open[i];
      if (b.x1 < a.x0 - out) continue;
      open[n++] = b;
      if ((a.some && b.some) || !meets(a, b, out)) continue;
      if (a.size > 8 * b.size) (tries += a.pts.length / 4), passes(a, b, out) && (a.some = b.some = true);
      else if (b.size > 8 * a.size) (tries += b.pts.length / 4), passes(b, a, out) && (a.some = b.some = true);
      else a.some = b.some = true;
    }
    open.length = n;
    open.push(a);
    if ((tries += n) > 60 * all.length) return shapes;
  }
  return shapes.filter((_, i) => boxes[i].some);
}
const number = (angle, k) => {
  const n = Math.imul(angle, 0x9e3779b1) ^ Math.imul(k, 0x85ebca6b);
  return n ^ (n >>> 15) || 1;
};
// The lines of these edges, as numbers that come from the angle of a line and from how many pixels it is from the origin. There are two for
// each edge, because one that is almost on the next line is there as well. 0 stands for none.
function linesOf(pts, s, area) {
  const all = about(pts);
  if (all.lines && all.s === s && (all.area === area || (area && all.area?.every((v, i) => v === area[i])))) return all.lines;
  const lines = new Int32Array(2 * pts.length),
    least = (LONG / s) ** 2;
  for (let i = 0, p = pts[pts.length - 1]; i < pts.length; p = pts[i++]) {
    const b = pts[i];
    if (!follow(p, b, least)) continue;
    if (area && way.angle < 2) {
      const k = way.x ? 1 : 0;
      if (b[k] < area[k] + NEAR / s || b[k] > area[k + 2] - NEAR / s) continue;
    }
    const off = way.off * s,
      k = Math.floor(off);
    lines[2 * i] = number(way.angle, k);
    if (off - k > 1 - NEAR) lines[2 * i + 1] = number(way.angle, k + 1);
  }
  return Object.assign(all, { s, area, lines, piles: null }).lines;
}
// The edges that are on the same line as those of another shape, in a list for each such line, from its first edge over the next one of each.
// There can be thousands of edges, and most are alone on their line. So first a table gets the number of the only shape on each line, or
// MANY, and later less than that for a line with a list.
let table = new Int32Array(0),
  owners = table;
function pilesOf(shapes, s, area) {
  const size = 2 ** Math.ceil(Math.log2(8 * shapes.reduce((n, { pts }) => n + pts.length, 1))),
    piles = [];
  if (table.length < size) (table = new Int32Array(size)), (owners = new Int32Array(size));
  else table.fill(0, 0, size);
  const placeOf = (id) => {
      let at = id & (size - 1);
      while (table[at] && table[at] !== id) at = (at + 1) & (size - 1);
      return at;
    },
    pileOf = (id) => {
      const at = id ? placeOf(id) : 0;
      if (!id || owners[at] > 0) return null;
      if (owners[at] === MANY) owners[at] -= piles.push({ first: null, last: null, into: null });
      let pile = piles[MANY - owners[at] - 1];
      while (pile.into) pile = pile.into;
      return pile;
    },
    join = (pile, first, last) => {
      if (pile.last) pile.last.next = first;
      else pile.first = first;
      pile.last = last;
    };
  let some = false;
  for (const { pts, nth } of shapes) {
    const lines = linesOf(pts, s, area);
    for (let i = 0; i < lines.length; i++) {
      const id = lines[i];
      if (!id) continue;
      const at = placeOf(id);
      if (!table[at]) (table[at] = id), (owners[at] = nth);
      else if (owners[at] !== nth) (owners[at] = MANY), (some = true);
    }
  }
  if (!some) return piles;
  for (const shape of shapes) {
    const { lines } = known.get(shape.pts);
    for (let i = 0; i < shape.pts.length; i++) {
      const one = pileOf(lines[2 * i]),
        next = pileOf(lines[2 * i + 1]),
        pile = one ?? next;
      if (!pile) continue;
      if (one && next && one !== next) {
        if (next.first) join(one, next.first, next.last);
        next.into = one;
        next.first = null;
      }
      const edge = edgeOf(shape, i, s);
      join(pile, edge, edge);
    }
  }
  return piles.filter((pile) => pile.first?.next);
}

// What changes for each shape: a map from its mark to { pts: its new points, less: strips that are drawn in the same path and
// so are taken off, more: pieces that are drawn after it in the same color }, or null. For a group, pts are those of its clip.
// s: pixels per unit. area: the part that can be seen, because nothing matters at its border and beyond. opaque(m): whether
// nothing shows through a shape. apart(m): whether a group is drawn as one picture and has edges of its own
export function touching(marks, { s, area, opaque, apart }) {
  now++;
  const shapes = [],
    // cut: if the points are those of a clip, all that is cut by it
    add = (m, pts, windows, cut = null) => shapes.push({ m, pts, windows, cut, nth: shapes.length + 1, box: undefined, seen: undefined, rest: null, over: [] });
  const walk = (marks, windows) => {
    for (const m of marks) {
      if (m.alpha <= 0.002) continue;
      if (m.m === "layer") {
        const cut = {},
          box = m.clip?.length === 1 ? boxOf(m.clip[0]) : null;
        // The clip also cuts the shadow of the group, which can be seen beyond the upper shape.
        if (box && !m.lift) add(m, m.clip[0], windows, cut);
        if (!apart(m)) walk(m.of, m.clip ? [...windows, { box }] : windows);
        cut.last = shapes.length;
      } else if (m.m === "path" && m.fill && !m.cuts && !m.seams && m.pts.length > 2) add(m, m.pts, windows);
    }
  };
  walk(marks, []);
  const piles = shapes.length > 1 && pilesOf(near(shapes, s), s, area);
  if (!piles.length) return null;

  const wide = WIDE / s,
    solid = (shape) => (shape.solid ??= opaque(shape.m)),
    // Finds what the lower of two shapes needs along an edge that both have.
    meet = (low, top) => {
      const { shape: under } = low,
        { shape: over, x, y, on } = top;
      if (under.m === over.m || over.cut || over.nth <= under.cut?.last) return;
      let a = Math.max(low.from, top.from),
        b = Math.min(low.to, top.to);
      if (!(b - a > 0.5 / s) || !solid(over)) return;
      if (under.box === undefined) (under.box = boxOf(under.pts)), (under.rest = under.box && [...under.box]);
      if (over.seen === undefined) over.seen = seen(boxOf(over.pts), over.windows);
      const shadow = under.m.lift;
      if (under.box && over.seen && settled(under, over.seen, { wide, near: NEAR / s, shadow })) return changed.add(under);
      if (under.cut || (under.box && shadow)) return;

      // A strip has to be hidden by the upper shape, also at its other edge, and nothing can be taken off where there is nothing.
      const to = side(top),
        less = side(low) === to,
        deep = Math.min(wide, depth(top, to, 2 * wide) / 2, less ? depth(low, to, 2 * wide) : wide);
      if (deep < NEAR / s) return;
      for (const edge of less ? [top, low] : [top]) {
        const part = thick(edge, to, a, b, deep);
        if (!part) return;
        [a, b] = part;
      }
      // Only the part of the upper shape that isn't cut off counts. If both are in the same window, it cuts off the strip as well.
      for (const window of over.windows) {
        if (under.windows.includes(window)) continue;
        const { box } = window;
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
      if (strip(top, to, deep).half.filter((t) => t > (a + b) / 2).length % 2 === 0) return;
      (low[less ? "less" : "more"] ??= []).push([a, b, deep]);
    },
    edgesOf = ({ first }) => {
      const all = [];
      for (let edge = first; edge; edge = edge.next) all.push(edge);
      return all;
    },
    // Compares the edges on a line with each other, and returns those that need strips.
    meetAll = (edges) => {
      edges = edges.sort((a, b) => a.from - b.from);
      for (let i = 0; i < edges.length; i++)
        for (let j = i + 1; j < edges.length && edges[j].from < edges[i].to; j++) {
          const e = edges[i],
            o = edges[j];
          if (Math.abs(e.off - o.off) < NEAR && e.angle === o.angle) e.shape.nth < o.shape.nth ? meet(e, o) : meet(o, e);
        }
      return edges.filter((edge) => edge.less || edge.more);
    },
    // Adds the strips of an edge, as shapes.
    stripsOf = (edge, { less, more }) => {
      const to = side(edge),
        whole = !edge.shape.m.lift && solid(edge.shape);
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
          const deep = Math.min(wide, depth(edge, to, 2 * wide)),
            part = whole && thick(edge, to, a, b, deep);
          if (part && part[1] - part[0] > b - a - 2 * deep) more.push([...strip, ...[[1, 0], [1, deep], [0, deep], [0, 0]].map(([i, h]) => point(edge, part[i], to * h))]);
          else along(strip);
        });
    };

  const changed = new Set(), // the lower shapes that get another size
    out = new Map(),
    change = ({ m, pts }) => out.get(m) ?? (out.set(m, { pts, less: [], more: [] }), out.get(m)),
    // Which side of a rectangle goes through a point, if the number i of its coordinates counts
    sideAt = (box, p, i) => (Math.abs(p[i] - box[i]) < 1e-9 ? i : i + 2);
  // The sides of a rectangle can only be moved if it is known what covers the others.
  const [level, upright, slanted] = [[], [], []];
  for (const pile of piles) (!pile.first.y ? level : !pile.first.x ? upright : slanted).push(pile);
  const found = [...level, ...upright].flatMap((pile) => meetAll(edgesOf(pile)));
  for (const shape of changed) {
    const { box, rest, pts } = shape;
    change(shape).pts = rest[0] < rest[2] && rest[1] < rest[3] ? pts.map((p) => [0, 1].map((i) => rest[sideAt(box, p, i)])) : [];
  }
  for (const edge of found) {
    // An edge that lies under another shape as a whole needs no strips.
    const { box, rest } = edge.shape;
    if (!box || inside(rest, sideAt(box, edge.on, edge.x ? 1 : 0), box) <= 0) stripsOf(edge, change(edge.shape));
  }
  // All others only depend on the shapes on their line. If these stand still in the same window, so do the strips.
  const kindOf = (shape) => (solid(shape) ? 1 : 0) + (shape.m.lift ? 2 : 0);
  for (const pile of slanted) {
    const edges = edgesOf(pile);
    if (edges.some(({ shape }) => known.get(shape.pts).since === now || shape.windows !== edges[0].shape.windows)) {
      for (const edge of meetAll(edges)) stripsOf(edge, change(edge.shape));
      continue;
    }
    const all = (known.get(pile.first.shape.pts).piles ??= new Map()),
      was = all.get(pile.first.i),
      same = was?.length === edges.length && was.every((x, k) => x.pts === edges[k].shape.pts && x.i === edges[k].i && x.kind === kindOf(edges[k].shape)),
      kept = same ? was : edges.map(({ shape, i }) => ({ pts: shape.pts, i, kind: kindOf(shape), less: [], more: [] })),
      shapes = edges.map(({ shape }) => shape);
    if (!same) {
      for (const edge of meetAll([...edges])) stripsOf(edge, kept[edges.indexOf(edge)]);
      all.set(pile.first.i, kept);
    }
    kept.forEach(({ less, more }, k) => {
      if (!less.length && !more.length) return;
      const to = change(shapes[k]);
      to.less.push(...less);
      to.more.push(...more);
    });
  }
  return out.size ? out : null;
}
