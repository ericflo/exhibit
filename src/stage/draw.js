// Draws marks on a canvas. Lines, dots and labels have a fixed size on screen, whatever the scale of the
// picture.
import { around, bounds, corners, covers, cutoff, flatten, framing, leaves, loops, moved, mul, pathOf, rounded, undo, veil } from "../lang/run.js";
import { bright, css, inkOf, mixc, shade } from "../lang/color.js";
import { blanks, dressOf, fontOf, halfBox, middleOf, roomAfter, roomOf, sizeIn, upOf, wide, widthOf } from "../lang/type.js";
import { less } from "./sheets.js";
import { boxOf, touching } from "./touch.js";

export class Camera {
  constructor() {
    this.box = null;
    this.yaw = -0.45;
    this.pitch = 0.22;
    this.s = 1;
    this.x = this.y = 0;
  }
  // Fits a box into w by h, with a margin.
  fit(box, w, h, pad) {
    let [x0, y0, x1, y1] = box;
    const e = Math.max(x1 - x0, y1 - y0, 1e-300);
    if (x1 - x0 < e * 1e-6) (x0 -= e / 2), (x1 += e / 2);
    if (y1 - y0 < e * 1e-6) (y0 -= e / 2), (y1 += e / 2);
    if (e <= 1e-300) [x0, y0, x1, y1] = [box[0] - 1, box[1] - 1, box[0] + 1, box[1] + 1];
    const s = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    this.set((x0 + x1) / 2, (y0 + y1) / 2, s, w, h);
  }
  set(cx, cy, s, w, h) {
    this.s = s;
    this.x = w / 2 - cx * s;
    this.y = h / 2 + cy * s;
  }
  to(p) {
    return [this.x + p[0] * this.s, this.y - p[1] * this.s];
  }
  from(x, y) {
    return [(x - this.x) / this.s, (this.y - y) / this.s];
  }
}

// The view and the colors that a picture has set itself. wide is the width that the size of text goes by, which stays
// the same when the frame is scaled to move the camera. If there are several, the last one counts, and one that
// is fading in is mixed with the one before it.
export function staged(marks, page) {
  let view = null,
    wide = 0,
    { paper, ink } = page,
    own = false;
  for (const m of marks) {
    if (m.m === "frame") {
      const k = view ? m.alpha : 1;
      wide += (m.wide - wide) * k;
      view = view ? view.map((v, i) => v + (m.box[i] - v) * k) : m.box;
    } else if (m.m === "paper") {
      const k = m.alpha * (m.there ?? 1);
      (paper = mixc(paper, inkOf(m.c, page), k)), (ink = mixc(ink, inkOf(m.on, page), k)), (own = true);
    }
  }
  return { view, wide, theme: own ? { paper, ink, page } : page, own };
}
// Where that view is on a canvas: x, y, width and height
export function placed(cam, [x0, y0, x1, y1]) {
  const [a, b] = [cam.to([x0, y1]), cam.to([x1, y0])];
  return [...a, b[0] - a[0], b[1] - a[1]];
}
// Up to 200 dots have full size. If there are more, they get smaller.
export const crowd = (marks) => Math.min(1, (200 / leaves(marks).reduce((n, m) => n + (m.m === "dot"), 0)) ** 0.267);
// Splits the marks into layers of ink and light, from back to front. A recursive function could produce
// thousands of layers, so everything after the fourth layer of light is drawn together with it.
export function layers(marks) {
  if (!marks.some((m) => m.level)) return [{ ink: marks }];
  const all = Array.from({ length: 9 }, () => []);
  for (const m of marks) all[m.level > 8 ? 8 - (m.level & 1) : m.level ?? 0].push(m);
  return all.map((l, i) => (i & 1 ? { light: l } : { ink: l })).filter((l) => (l.ink || l.light).length);
}
// A label that would be cut off by the edge of the picture is moved inward. at is its anchor, and it reaches
// from a to b. If the anchor itself is out of view, the label moves with it.
export function tuck(at, a, b, end, gap) {
  const by = Math.min(Math.max(at, 0), end) - at;
  a += by;
  b += by;
  if (b - a > end - 2 * gap) return end / 2 - (a + b) / 2;
  return a < gap ? gap - a : b > end - gap ? end - gap - b : 0;
}
// The letters, words or colored parts of a text that are drawn one by one, with their positions in ems. typed is the
// part of it that has been written, and said has the opacity of each word.
function pieces(m) {
  const out = [],
    [gap, room] = m.spaced || [0, 0],
    most = m.typed == null ? Infinity : Math.round(m.typed * [...m.s].length);
  let before = "", // what is to the left of a part and has the same typeface and size
    held = 0, // how many letters that is
    past = 0, // where it begins
    end = 0, // where all parts so far end
    was = null,
    size = 1,
    after = 0,
    n = 0,
    edge = 0, // the room at the end of the last part, if that has a box
    word = -1,
    spaces = 0,
    space = true;
  for (const [s, ink, look] of m.runs || [[m.s, null]]) {
    const seen = look?.fade ?? 1,
      dress = dressOf(m, look),
      width = (s) => wide(s, ...dress),
      [side, corner] = roomOf(m, look),
      box = look?.box && { ink: look.box[0], side, corner },
      large = sizeIn(look);
    if (was && (side || edge || large < 1 || size < 1 || String(dress) !== String(was))) {
      end = Math.max(end, past + size * wide(before, ...was) + after + gap * held);
      if (!look?.above) past = end;
      before = "";
      held = 0;
    }
    past += edge + side;
    edge = side;
    was = dress;
    size = large;
    after = roomAfter(look);
    for (const part of gap ? [...s] : m.said || room ? s.split(/(?<=\s)(?=\S)/) : [s]) {
      const letters = [...part],
        left = most - n;
      if (space && /^\S/.test(part)) word++;
      space = /\s$/.test(part);
      const k = 1 - (m.said?.[Math.max(0, word)] ?? 1);
      if (left > 0) out.push({ s: left < letters.length ? letters.slice(0, left).join("") : part, x: past + size * (width(before + part) - width(part)) + gap * held + room * spaces, dress, size, ink: ink ?? (box && { on: box.ink }), box, alpha: (1 - k ** 3) * seen, low: 0.35 * k ** 3 - upOf(m, look) });
      before += part;
      spaces += blanks(part);
      held += letters.length;
      n += letters.length;
    }
  }
  return out;
}
// The boxes behind words of a text, in ems from its left end and its baseline. A box grows with its words when they appear
// one by one.
function boxesOf(parts) {
  const all = new Map();
  for (const { box, s, x, dress, size, alpha } of parts) {
    if (!box || alpha <= 0.002) continue;
    const to = x + size * wide(s.trimEnd(), ...dress) + box.side,
      b = all.get(box),
      mid = -middleOf(dress[1]),
      half = halfBox(dress[1]);
    if (b) (b.to += (to - b.to) * alpha), (b.alpha = Math.max(b.alpha, alpha));
    else all.set(box, { ...box, from: x - box.side, to, top: mid - half, bottom: mid + half, alpha });
  }
  return all.values();
}
// The colors in a picture with a paper of its own. page has those of the page that it is on.
// Takes the labels out of a list that are completely inside of a shape that is drawn on top of them. The list remembers the
// shape, because it can cover labels around the group that both are in. clip: what is cut out of that group
function cover(boxes, pts, clip) {
  const [xs, ys] = [0, 1].map((i) => pts.map((p) => p[i])),
    [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!(x1 - x0 > 7 && y1 - y0 > 7)) return;
  for (let i = boxes.length; i-- > 0; ) {
    const [a, b, c, d] = boxes[i].at;
    if (a < x0 || b < y0 || c > x1 || d > y1) continue;
    if ([[a, b], [c, b], [c, d], [a, d]].every((p) => covers(pts, p) && (!clip || clip.some((l) => covers(l, p))))) boxes.splice(i, 1);
  }
  if (!clip) (boxes.covers ??= []).push(pts);
}
const onPaper = (paper, ink, theme) => ({ paper: inkOf(paper, theme), ink: inkOf(ink, theme), page: theme.page ?? theme });
// How far beyond a group its blur and its shadow go
const spill = ({ lift, blur }) => (lift ? 4.5 * Math.hypot(lift[0], lift[1]) : 0) + 3 * (blur || 0);
// What the marks in a group are drawn on: the colors of its own paper, if it has one, and how far beyond the edges of the picture they count
export const within = (m, { theme, beyond = 0 }) => ({ theme: m.paper ? onPaper(...m.paper, theme) : theme, beyond: beyond + spill(m) });
const ALL = [-Infinity, -Infinity, Infinity, Infinity];
// Where marks are on the canvas, and how much room they take
function places(cam, { unit, snug, frame, shutters }) {
  const { s, x: X, y: Y } = cam;
  const px = (v) => X + v * s,
    py = (v) => Y - v * s,
    spot = (p) => [px(p[0]), py(p[1])];
  // The size of a line of text and the position of its baseline
  const lay = (m) => {
    // Typeset text scales with the picture. Labels have a fixed size on screen.
    const fits = m.set || !snug ? 1 : snug(m);
    const size = m.set ? m.size * s : unit * 0.05 * m.size * fits;
    let x = px(m.p[0]) + (m.ox || 0) * size * 0.5 + (m.sx || 0) * unit * 0.05 * fits;
    // Text is centered by its capitals. The browsers' own "middle" baselines differ.
    let y = py(m.p[1]) - (m.oy || 0) * size * 0.85 + size * middleOf(m.font);
    if (!frame || m.set) return { x, y, size };
    const w = widthOf(m) * size,
      left = x - (m.ox < 0 ? w : m.ox > 0 ? 0 : w / 2),
      gap = size * 0.4;
    const across = tuck(px(m.p[0]), left, left + w, frame[0], gap);
    x += across;
    y += tuck(py(m.p[1]), y - size * 0.72, y + size * 0.2, frame[1], gap);
    return { x, y, size, at: [left + across, y - size * 0.72, left + across + w, y + size * 0.2] };
  };
  // The edges of a box, which depend on the text in it
  const edges = (m, of = m.of) => {
    if (m.was && of === m.of) {
      const [a, b] = [edges(m.was[0]), edges({ of })];
      return a && b ? a.map((v, i) => v + (b[i] - v) * m.was[1]) : a || b;
    }
    let r = null;
    const words = of.filter((t) => t.m === "text"),
      add = (x0, y0, x1, y1) => (r = r ? [Math.min(r[0], x0), Math.min(r[1], y0), Math.max(r[2], x1), Math.max(r[3], y1), Math.max(r[4], 0)] : [x0, y0, x1, y1, 0]);
    let most = 0;
    for (const t of words) {
      const { x, y, size } = lay(t),
        w = widthOf(t) * size,
        left = x - (t.ox < 0 ? w : t.ox > 0 ? 0 : w / 2);
      add(left, y - 1.01 * size, left + w, y + 0.35 * size);
      most = Math.max(most, size);
    }
    const b = bounds(of.filter((t) => t.m !== "text"));
    if (b) add(px(b[0]), py(b[3]), px(b[2]), py(b[1]));
    if (!r) return null;
    // A single line has less room above and below it than a paragraph.
    const side = most ? 0.42 * most : unit * 0.03,
      up = b ? side : words.length > 1 ? 0.3 * most : 0;
    // A marker goes as far as the words have been said.
    return [r[0] - side, r[1] - up, m.far < 1 ? r[0] - side + m.far * (r[2] - r[0] + side) : r[2] + side, r[3] + up, most ? 0.17 * most : unit * 0.008];
  };
  const reach = (m) => spill(m) * s;
  // The way that a group has come since the last frame, on the canvas: how far that is, and the map back (see shutter.js)
  const lens = [s, 0, 0, -s, X, Y],
    far = (m) => (m.smear && shutters && m.smear.far * s > 1 ? m.smear.far * s : 0),
    back = (m) => mul(lens, mul(m.smear.back, undo(lens)));
  // The part of the canvas that these marks can cover, with their lines, shadows and soft edges
  const room = (marks) => {
    let r = null;
    for (const m of marks) {
      if (m.alpha <= 0.002) continue;
      let b,
        out = 0;
      if (m.m === "layer") {
        b = room(m.of);
        const c = b && (m.stencil ? room([m.stencil]) ?? [0, 0, 0, 0] : m.clip && room([{ m: "path", pts: m.clip.flat(), pen: m.blur ? 3 * m.blur : 0 }]));
        if (c) b = [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.min(b[2], c[2]), Math.min(b[3], c[3])];
        if (b && far(m)) for (const [x, y] of framing(b).map((p) => moved(back(m), p))) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
      } else if (m.m === "plate") b = edges(m);
      else if (m.m === "ground") b = m.box;
      else if (m.m === "text" && !m.set) {
        const { x, y, size } = lay(m),
          w = widthOf(m) * size;
        b = m.lin ? [x - w, y - w, x + w, y + w] : [x - (m.ox > 0 ? 0 : m.ox < 0 ? w : w / 2), y - size, x + (m.ox > 0 ? w : m.ox < 0 ? 0 : w / 2), y + 0.35 * size];
      } else {
        b = bounds([m.view ? { ...m, view: null } : m]); // Outside of the camera's view, things are drawn too.
        b &&= [px(b[0]), py(b[3]), px(b[2]), py(b[1])];
        out = m.m === "text" ? 0.3 * m.size * s : (m.pen ? m.pen * s : unit * 0.0125 * Math.max(1, m.thick ?? 1)) * (m.head ? 5 : 1);
      }
      if (!b || b[0] >= b[2] + 2 * out || b[1] >= b[3] + 2 * out) continue;
      out += reach(m) + 1;
      b = [b[0] - out, b[1] - out, b[2] + out, b[3] + out];
      r = r ? [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])] : b;
    }
    return r;
  };
  // Layers that only cut something out with a shape don't have to be drawn as one picture.
  const wholes = (marks) => {
    const stencils = new Set(marks.map((m) => m.stencil));
    return [(m) => m.alpha < 1 || m.lift || m.blur || m.shutter || m.mask || m.stencil || stencils.has(m) || far(m) > 0, stencils];
  };
  return { px, py, spot, lay, edges, reach, far, back, room, wholes };
}
export const extentOf = (marks, cam, how) => places(cam, how).room(marks);
// What changes for shapes that touch others (see touch.js)
export function joinsOf(marks, cam, how, whole = places(cam, how).wholes(marks)[0]) {
  const { s, x: X, y: Y } = cam,
    inUnits = ([x, y, w, h]) => [(x - X) / s, (Y - y - h) / s, (x + w - X) / s, (Y - y) / s],
    opaque = (m) => !m.paint && !m.glow && m.alpha > 0.999 && !(inkOf(m.ink, how.theme)[3] < 0.999);
  return touching(marks, { s: s * (how.dpr ?? 1), area: how.at && inUnits(how.at), opaque, apart: whole });
}
// The same for the marks in a group. In one that is drawn as a picture of its own, they only touch each other.
export const joinsIn = (m, cam, how, joins) => (places(cam, how).wholes([])[0](m) ? joinsOf(m.of, cam, how) : joins);
// How wide a line is on the canvas, and how large a dot. s is the scale of the camera, and hot is more than 1 under the pointer.
export function widthOn(m, s, unit, hot = 1) {
  if (m.pen) return Math.max(0.3, m.pen * s * hot);
  const [least, thin] = m.m === "path" ? [0.35, 0.08] : [0.5, 0.12];
  return Math.max(least, unit * 0.0062 * hot * Math.max(thin, m.thick));
}
export const dotOn = (m, unit, small, hot = 1) => Math.max(0.6, unit * 0.0125 * Math.max(0.12, m.thick)) * small * hot;
// Draws marks on a canvas.
//   frame   the size of the picture, if labels should stay inside it
//   boxes   a list that gets the position of each label, and the scene that it is in while one scene changes into the next
//   tone    gives the pattern for a color that is computed for each point, and tones computes several of them at once
//   dense   whether nothing can be seen through such a pattern
//   sheets  gives a canvas for marks that are drawn as one picture
//   shutters  has the film for each open shutter (see shutter.js), and at is the part of the canvas that they are for
//   close   how far a line may pass from a point that it leaves out
//   crowds  draws rows of small shapes at once (see crowds.js)
//   k       how much smaller everything is drawn than on the canvas of the picture, because it will be blurred
export function drawMarks(ctx, marks, cam, how) {
  const { theme, unit, hot, snug, frame, boxes, tone, sheets, small = crowd(marks), k: scale = 1 } = how;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const { s } = cam,
    { px, py, spot, lay, edges, reach, far, back, room, wholes } = places(cam, how);
  // The shadow of something that is lifted off the paper. It falls to the side of the point (x, y). It can be seen through
  // something that fades, which would turn a white card gray, so it fades sooner.
  const shadow = ({ lift: [x, y, k], alpha }) => ({ x: x * s, y: -y * s, blur: 1.05 * Math.hypot(x, y) * s, color: css(mixc(theme.paper, [0, 0, 0, 1], 0.86), Math.min(1, (shade(theme.paper) < 0.45 ? 0.55 : 0.3) * k * alpha * alpha)) });
  const cast = (at) => {
    // Shadows ignore the transformation of the canvas.
    const k = (how.dpr ?? 1) * scale;
    Object.assign(ctx, at ? { shadowColor: at.color, shadowBlur: 2 * at.blur * k, shadowOffsetX: at.x * k, shadowOffsetY: at.y * k } : { shadowColor: "rgba(0,0,0,0)", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 });
  };
  // A circle as a line that ends where it begins
  const ring = (at, r) => ((pts) => [...pts, pts[0]])(around(at, r, Math.max(8, Math.ceil(2 * r))));
  const outline = (m) => {
    ctx.beginPath();
    for (const pts of joins?.has(m) ? [joins.get(m).pts] : m.clip) pts.forEach((p, i) => (i ? ctx.lineTo(...spot(p)) : ctx.moveTo(...spot(p)))), ctx.closePath();
  };
  // What is drawn in place of the marks in a group, if some of them stand still (see stills.js)
  const contents = (m) => how.insides?.get(m) ?? m,
    [whole, stencils] = wholes(marks),
    open = (m) => m.shutter && how.shutters,
    // A film is as large as the picture.
    full = how.shutters && (([x, y, w, h]) => [x, y, x + w, y + h])(how.at);
  const fill = (c, m, more) => {
    drawMarks(c, contents(m).of, cam, { ...how, small, joins: undefined, ...within(m, how), ...more });
    for (const by of cutters(m)) sheets.cut(c, more.ready ? more.ready.get(by) : (c) => drawMarks(c, by.of, cam, { ...how, small, joins: undefined }));
  };
  // What a group is cut out with: its stencil, its outline if it has a shadow, which is the shadow of what is left, and its mask
  const scissors = new Map(),
    cutters = (m) => {
      if (!scissors.has(m)) {
        const { i, w, k } = m,
          shape = (x) => ({ m: "layer", alpha: 1, of: [{ m: "path", i, w, k, closed: true, fill: true, ink: [0, 0, 0, 1], alpha: 1, ...x }] }),
          box = m.mask && room(m.of),
          masked = box && { pts: framing(box).map(([x, y]) => [(x - cam.x) / s, (cam.y - y) / s]), paint: m.mask, masks: true };
        scissors.set(m, [m.stencil, m.lift && m.clip && shape(pathOf(m.clip)), masked && shape(masked)].filter(Boolean));
      }
      return scissors.get(m);
    };
  // In browsers the groups of the whole picture come first, the innermost ones before those around them.
  const groups = () => {
    const found = [],
      page = full && sheets.area(ctx, full, null, 0),
      dense = ctx.getTransform().a,
      find = (marks, level, around, paper, scale = 1) => {
        for (const m of marks) {
          if (m.m !== "layer" || m.alpha <= 0.002) continue;
          const box = stencils.has(m) ? ALL : whole(m) && !open(m) && room([m]),
            at = open(m) ? around ?? page : whole(m) ? box && sheets.area(ctx, box, around, reach(m)) : around,
            { of, joins } = contents(m),
            on = within(m, paper),
            blur = (m.blur || 0) * s,
            // What moves in front of an open shutter is blurred later, when it is on its film.
            k = scale * (open(m) ? 1 : less(blur * dense * scale));
          if (whole(m) && at) (found[level] ??= []).push({ m, of, joins, paper: on, at, k, blur, boxes: [], ...(far(m) && { far: far(m), back: back(m), box }) });
          if (!whole(m) || at) find(of, whole(m) ? level + 1 : level, at, on, k);
          if (at) for (const by of cutters(m)) stencils.add(by), find([by], level + 1, at, paper, k);
        }
      };
    find(marks, 0, null, how);
    // The colors that are computed for each point, for all marks of the picture
    const all = [],
      ask = (marks, on) => {
        for (const m of marks) {
          if (m.alpha <= 0.002) continue;
          if (m.m === "ground") for (const x of onTop(m.papers)) x.paint && !x.over && all.push([x.paint, onPaper(x.c, x.on, how.theme), false, 0, x]);
          else if (m.m === "layer") whole(m) || ask(contents(m).of, within(m, on));
          else if (m.paint && !m.paint.image) all.push([m.paint, on.theme, !!m.masks, on.beyond ?? 0, m]);
        }
      };
    ask(marks, how);
    for (const g of found.flat()) ask(g.of, g.paper);
    how.tones?.(all);
    const ready = new Map(found.flat().map((g) => [g.m, g])),
      lists = [],
      // The rectangle by which a group is cut off, if it is one
      cutBy = (m, joins) => (m.clip?.length === 1 ? boxOf(joins?.get(m)?.pts ?? m.clip[0]) : null),
      list = (marks, on, at, joins, clip = null) => {
        lists.push({ marks, theme: on.theme, within: at, joins, clip });
        for (const m of marks) if (m.m === "layer" && m.alpha > 0.002 && !whole(m)) list(contents(m).of, within(m, on), at, joins, m.clip ? cutBy(m, joins) : clip);
      };
    if (how.crowds && !boxes) {
      list(marks, how, [0, 0, ctx.canvas.width, ctx.canvas.height], joins);
      // In a group that is drawn much smaller, those would be too large.
      for (const g of found.flat()) if (g.k > 0.3) list(g.of, g.paper, g.at, (g.joins ??= joinsOf(g.m.of, cam, { ...how, ...g.paper })), cutBy(g.m));
      for (const row of how.crowds(lists, ctx, { cam, unit, close: how.close ?? 0, small, hot })) ready.set(row.first, row);
    }
    // A group that is an image of marks that stand still, and nothing else, doesn't have to be drawn.
    const image = (g) => {
      const [x] = g.of;
      if (g.of.length > 1 || x?.m !== "still" || !x.on || g.blur || g.far || open(g.m) || cutters(g.m).length) return false;
      const [x0, y0] = [0, 1].map((i) => Math.max(g.at[i], x.at[i])),
        [x1, y1] = [0, 1].map((i) => Math.min(g.at[i] + g.at[i + 2], x.at[i] + x.at[i + 2]));
      return Object.assign(g, { on: x.on, from: [x0 - x.at[0], y0 - x.at[1]], at: [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)], t: ctx.getTransform(), k: 1 });
    };
    for (let i = found.length; i-- > 0; ) {
      sheets.lay(i, ctx, found[i].filter((g) => !image(g)), (c, g) => fill(c, g.m, { ...g.paper, k: g.k, ready, joins: g.joins, boxes: boxes && g.boxes }));
      for (const g of found[i]) if (open(g.m)) sheets.expose(page, g, ...how.shutters.expose(g.m));
    }
    return ready;
  };
  const { joins = joinsOf(marks, cam, how, whole) } = how,
    top = sheets?.lay && !how.ready,
    ready = top ? (sheets.deep++, groups()) : how.ready;
  const layer = (m) => {
    const own = boxes && [];
    inside(m, own);
    if (own?.covers && m.alpha > 0.95 && !m.mask && !m.stencil) for (const pts of own.covers) cover(boxes, pts, m.clip?.map((l) => l.map(spot)));
    // Of the text in a layer, only what can be seen counts.
    const edge = own?.length && (m.clip || m.stencil) && bounds([m]),
      window = edge && [px(edge[0]), py(edge[3]), px(edge[2]), py(edge[1])];
    for (const b of own || []) {
      if (window) b.at = [Math.max(b.at[0], window[0]), Math.max(b.at[1], window[1]), Math.min(b.at[2], window[2]), Math.min(b.at[3], window[3])];
      if (b.at[2] > b.at[0] && b.at[3] > b.at[1]) boxes.push({ ...b, alpha: b.alpha * m.alpha, sheet: b.sheet ?? (m.paper && m.of[0].fill ? m : null) });
    }
  };
  const inside = (m, boxes) => {
    const looks = { alpha: m.alpha, blur: (m.blur || 0) * s, shadow: m.lift && shadow(m) },
      group = ready?.get(m);
    ctx.save();
    if (m.clip && !(m.lift && whole(m))) outline(m), ctx.clip();
    if (!whole(m)) drawMarks(ctx, contents(m).of, cam, { ...how, small, boxes, ready, joins, ...within(m, how) });
    else if (group) {
      boxes?.push(...group.boxes);
      sheets.put(ctx, group, looks);
    } else if (!ready) {
      const box = open(m) ? full : room([m]);
      if (!box) return ctx.restore();
      const sheet = sheets.open(ctx, box, open(m) ? Infinity : reach(m));
      fill(sheet, m, { boxes });
      if (far(m)) sheets.smear(sheet, { back: back(m), far: far(m), box });
      if (open(m)) sheets.expose(sheet, ...how.shutters.expose(m));
      sheets.close(ctx, sheet, looks);
    }
    ctx.restore();
  };
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i],
      row = m.m !== "layer" && ready?.get(m);
    if (row) {
      if (row.on) sheets.put(ctx, row, { alpha: 1 });
      i += row.n - 1;
      continue;
    }
    if (m.alpha <= 0.002) continue;
    if (m.m === "gpu" || m.m === "frame" || m.m === "paper" || m.m === "spot") continue;
    if (m.m === "layer") {
      layer(m);
      ctx.lineCap = ctx.lineJoin = "round";
      continue;
    }
    if (m.m === "still" || m.m === "ground") {
      m.m === "still" ? sheets.copy(ctx, m, scale) : how.ground(ctx, { ...how, joins: undefined });
      continue;
    }
    const pattern = m.paint && tone?.(ctx, m.paint, theme, !!m.masks, how.beyond ?? 0, m);
    if (m.paint?.image && !pattern) continue; // the file hasn't arrived yet
    const
      ink = inkOf(m.ink, theme),
      color = pattern || (m.tone ? toned(ctx, m, px, py, theme) : css(ink, m.alpha));
    const on = hot && hot(m);
    ctx.globalAlpha = pattern ? m.alpha : 1;
    if (pattern) ctx.imageSmoothingEnabled = !pattern.sharp;
    ctx.globalCompositeOperation = m.glow ? "lighter" : "source-over";
    if (m.lift) cast(shadow(m));
    // The words on a marker, as far as it goes
    const upto = m.under && edges(m.under);
    if (upto) {
      ctx.save();
      ctx.beginPath();
      for (const [x, y] of [[0, 1], [2, 1], [2, 3], [0, 3]]) ctx.lineTo(upto[x], upto[y]);
      ctx.clip();
    }
    const width = widthOn(m, s, unit, on ? 1.6 : 1);
    // Strokes the lines on the canvas. all gives them, and they can be closed. In some cases the dashes of a line are drawn one by one.
    const line = (width, all, closed) => {
      const [on, off, from = 0] = m.dash?.length ? m.dash.slice(0, 3).map((d) => d * s) : m.dash ? [width * 0.1, width * 3.2] : [],
        apart = on + off > 0 && sheets?.apart?.(ctx, room([m]));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = m.butt || (m.dash?.length && !m.dash[3]) ? "butt" : "round";
      ctx.setLineDash(m.dash && !apart ? [on, off] : []);
      ctx.lineDashOffset = -from;
      if (apart) {
        ctx.beginPath();
        for (const l of all()) for (const dash of dashes(l, closed, [on, off], from)) dash.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
      }
      ctx.stroke();
    };
    if (boxes && m.fill && (!m.paint || how.dense?.(m.paint)) && !m.cuts && !m.glow && m.alpha * (ink[3] ?? 1) > 0.95) cover(boxes, (m.pts ?? rounded(m.p[0] - m.r, m.p[1] - m.r, m.p[0] + m.r, m.p[1] + m.r, m.r)).map(spot));
    if (m.m === "dot") {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px(m.p[0]), py(m.p[1]), dotOn(m, unit, small, on ? 1.5 : 1), 0, 7);
      ctx.fill();
    } else if (m.m === "circle") {
      const plain = !m.light || pattern;
      if (plain) ctx.beginPath(), ctx.arc(px(m.p[0]), py(m.p[1]), Math.max(0, m.r * s), 0, 7);
      if (!m.fill) line(width, () => [ring(spot(m.p), Math.max(0, m.r * s))]);
      else if (plain) (ctx.fillStyle = color), ctx.fill();
      if (m.light && (!pattern || m.paint.ball === 1)) glossy(ctx, px(m.p[0]), py(m.p[1]), m.r * s, m.light, ink, m.alpha, !!pattern);
    } else if (m.m === "path") path(ctx, m, ink, color, cam, px, py, width, line, m.pen ? 5 * width : unit * 0.03, how.close ?? 0, joins?.get(m));
    else if (m.m === "plate") {
      const r = edges(m);
      if (r) {
        ctx.beginPath();
        rounded(...r).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        if (m.line) line(width, () => [rounded(...r)], true);
        else (ctx.fillStyle = color), ctx.fill();
      }
    } else if (m.m === "text") {
      const { x, y, size, at } = lay(m);
      ctx.fillStyle = color;
      ctx.font = fontOf(m.font, m.bold, size);
      ctx.textAlign = m.ox < 0 ? "right" : m.ox > 0 ? "left" : "center";
      ctx.textBaseline = "alphabetic";
      const long = widthOf(m) * size,
        left = x - (m.ox > 0 ? 0 : m.ox < 0 ? long : long / 2);
      if (boxes && !m.shade && (!m.set || m.print)) {
        // The words that have appeared so far
        const there = m.said || m.typed != null ? pieces(m).filter((p) => p.alpha > 0.25) : null,
          a = left + (there?.[0]?.x ?? 0) * size,
          b = there?.length ? left + (there.at(-1).x + there.at(-1).size * wide(there.at(-1).s, ...there.at(-1).dress)) * size : left + long;
        if (!there || there.length) boxes.push({ s: there ? there.map((p) => p.s).join("") : m.s, size, alpha: m.alpha, at: at ?? (m.lin ? turned(m) : [a, y - size * 0.72, b, y + size * 0.2]) });
      }
      if (m.lin) {
        ctx.save();
        ctx.translate(px(m.p[0]), py(m.p[1]));
        ctx.transform(m.lin[0], -m.lin[1], -m.lin[2], m.lin[3], 0, 0);
        ctx.translate(-px(m.p[0]), -py(m.p[1]));
      }
      if (!m.runs && !m.spaced && !m.said && m.typed == null) ctx.fillText(m.s, x, y);
      else {
        ctx.textAlign = "left";
        const parts = pieces(m);
        for (const b of boxesOf(parts)) {
          if (!pattern) ctx.fillStyle = css(inkOf(b.ink ?? m.ink, theme), m.alpha * b.alpha);
          else ctx.globalAlpha = m.alpha * b.alpha;
          ctx.beginPath();
          rounded(left + b.from * size, y + b.top * size, left + b.to * size, y + b.bottom * size, b.corner * size).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.closePath();
          ctx.fill();
        }
        // Numbers are drawn in the color they were given, and the words between them in the label's color.
        for (const p of parts) {
          if (p.alpha <= 0.002) continue;
          if (!pattern) ctx.fillStyle = css(p.ink ? inkOf(p.ink, theme) : ink, m.alpha * p.alpha);
          else ctx.globalAlpha = m.alpha * p.alpha;
          if (m.mixed) ctx.font = fontOf(p.dress[1], p.dress[0], p.size * size);
          ctx.fillText(p.s, left + p.x * size, y + p.low * size);
        }
      }
      if (m.lin) ctx.restore();
    }
    if (upto) ctx.restore();
    if (m.lift) cast(null);
  }
  function turned(m) {
    const c = corners(m).map(([x, y]) => [px(x), py(y)]),
      [xs, ys] = [0, 1].map((i) => c.map((p) => p[i]));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (top) sheets.deep--;
}
// A color that changes along a line
function toned(ctx, { tone: { line: [a, b, c, d], stops }, alpha }, px, py, theme) {
  const out = ctx.createLinearGradient(px(a), py(b), px(c), py(d));
  for (const [k, ink] of stops) out.addColorStop(Math.min(1, Math.max(0, k)), css(inkOf(ink, theme), alpha));
  return out;
}
// A ball of plastic at x, y. light is the direction to the light: to the right, up and out of the picture. A painted one has its
// colors already. All balls of a color are the same one, which has a radius of 100, in other sizes.
function glossy(ctx, x, y, r, light, ink, alpha, painted) {
  const { rim, middle, shine, glass, pane } = shades(ctx, light, ink, alpha),
    fill = (style) => ((ctx.fillStyle = style), ctx.fill());
  ctx.save();
  ctx.transform(r / 100, 0, 0, r / 100, x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 100, 0, 7);
  // The first gradient is right at the rim. In the middle the ball is brighter, or darker if the light is behind it.
  if (!painted) fill(rim), fill(middle);
  if (r >= 2) {
    // Around the rim one sees the light of the room, and at the top a window.
    fill(shine);
    ctx.beginPath();
    pane.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    fill(glass);
  }
  ctx.restore();
}
// The colors of a ball, which are the same for all those of one color that the same light shines on
const lit = new WeakMap();
function shades(ctx, light, ink, alpha) {
  if (!lit.has(light)) lit.set(light, new Map());
  const known = lit.get(light),
    key = `${ink} ${alpha}`;
  if (!known.has(key)) {
    const { sqrt, hypot, max, min } = Math,
      [a, b, c] = light,
      flat = hypot(a, b),
      [u, v] = flat > 1e-6 ? [(100 * a) / flat, (-100 * b) / flat] : [0, -100],
      side = c < 0 ? -1 : 1,
      most = c < 0 ? 0.5 : 1.02,
      steps = [0, 0.2, 0.4, 0.6, 0.8, 1],
      tone = (k, part = 1) => css([...ink.slice(0, 3).map((c) => min(1, c * k)), (ink[3] ?? 1) * part], alpha),
      white = (part) => css([1, 1, 1, part], alpha),
      made = (gradient, color) => {
        for (const k of steps) gradient.addColorStop(k, color(k));
        return gradient;
      },
      // The window's directions to the right and up. The ball mirrors a point of it where it faces halfway between it and the reader.
      p = hypot(c, a) > 1e-6 ? [c / hypot(c, a), 0, -a / hypot(c, a)] : [1, 0, 0],
      q = [b * p[2], c * p[0] - a * p[2], -b * p[0]],
      corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      shine = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
    for (const [k, part] of [[0, 0], [0.8, 0], [0.9, 0.015], [0.96, 0.05], [1, 0.16]]) shine.addColorStop(k, white(part));
    known.set(key, {
      rim: made(ctx.createLinearGradient(-u, -v, u, v), (k) => tone(bright(flat * (2 * k - 1)))),
      middle: made(ctx.createRadialGradient(side * flat * u, side * flat * v, 0, 0, 0, 100), (k) => {
        const at = side * (flat * (1 - k) - k),
          rim = bright(flat * at),
          part = most === rim ? 1 : (bright(flat * at + c * sqrt(max(0, 1 - at * at))) - rim) / (most - rim);
        return tone(most, min(1, max(0, part)));
      }),
      shine,
      glass: white(0.8),
      pane: corners.flatMap(([i, j], n) => [0, 0.25, 0.5, 0.75].map((k) => {
        const [i1, j1] = corners[(n + 1) % 4],
          [s, t] = [0.3 * (i + k * (i1 - i)), 0.3 * (j + k * (j1 - j))],
          way = [a + s * p[0] + t * q[0], b + s * p[1] + t * q[1], c + s * p[2] + t * q[2]],
          far = hypot(...way),
          half = [way[0] / far, way[1] / far, way[2] / far + 1];
        return [(100 * half[0]) / hypot(...half), (-100 * half[1]) / hypot(...half)];
      })),
    });
  }
  return known.get(key);
}
// The dashes of a line, one by one. on and off are the lengths of a dash and of a gap, and from is where the first dash begins.
export function dashes(pts, closed, [on, off], from) {
  const way = closed ? [...pts, pts[0]] : pts,
    all = on + off,
    into = ((-from % all) + all) % all, // how far into the pattern the line begins
    out = [];
  let drawing = into < on,
    left = (drawing ? on : all) - into,
    now = [way[0]];
  if (!on && !into) out.push(now);
  for (let i = 1; i < way.length; i++) {
    let [x, y] = way[i - 1];
    const [X, Y] = way[i];
    let d = Math.hypot(X - x, Y - y);
    while (d > left) {
      (x += ((X - x) * left) / d), (y += ((Y - y) * left) / d);
      d -= left;
      if (drawing) now.push([x, y]), out.push(now);
      else now = [[x, y]];
      drawing = !drawing;
      left = drawing ? on : off;
    }
    left -= d;
    if (drawing) now.push([X, Y]);
  }
  if (drawing && now.length > 1) out.push(now);
  // If a closed line ends and begins within a dash, that is one dash.
  if (closed && drawing && into < on && out.length > 1) out[0] = [...out.pop(), ...out[0].slice(1)];
  return out;
}
// The part of a shape that isn't far outside of the canvas. Firefox doesn't use the graphics chip for a canvas any more once it had
// to draw something a million pixels away, such as the corners of a floor that goes on behind the camera.
const FAR = 1e5,
  nearby = (pts) => [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((pts, [a, b]) => cutoff(pts, ([x, y]) => FAR - a * x - b * y), pts);
// Goes along some points of a picture on the canvas: from number i of pts up to number end. Points that the line passes closer than
// close are left out. Returns whether all of them are near the canvas.
export function trace(ctx, pts, i, end, { s, x: X, y: Y }, close) {
  // The line comes from (x, y). In all directions between (a, b) and (c, d) it passes the points up to (u, v) closely enough. far is the
  // square of the distance to that one.
  let x = X + pts[i][0] * s,
    y = Y - pts[i][1] * s,
    u = x,
    v = y,
    far = 0,
    a = 0,
    b = 0,
    c = 0,
    d = 0,
    open = false,
    last = 0, // the square of the length of the last step
    near = x < FAR && x > -FAR && y < FAR && y > -FAR;
  const one = i + 1 === end;
  ctx.moveTo(x, y);
  while (++i < end) {
    const p = pts[i],
      U = X + p[0] * s,
      V = Y - p[1] * s;
    if (!(U < FAR && U > -FAR && V < FAR && V > -FAR)) near = false;
    let dx = U - x,
      dy = V - y,
      way = dx * dx + dy * dy;
    // One sees it if the straight side of a card moves, so it keeps its ends. It is much longer than the steps around a corner.
    const step = (U - u) ** 2 + (V - v) ** 2,
      side = Math.max(step, last) > Math.max(9 * Math.min(step, last), (80 * close) ** 2);
    if (side ? u !== x || v !== y : open && (way < far || a * dy < b * dx || d * dx < c * dy)) {
      ctx.lineTo(u, v);
      dx = U - u;
      dy = V - v;
      way = dx * dx + dy * dy;
      x = u;
      y = v;
      open = false;
    }
    if (way > close * close) {
      const k = close / Math.sqrt(way),
        e = dx + dy * k,
        f = dy - dx * k,
        g = dx - dy * k,
        h = dy + dx * k;
      if (!open || a * f > b * e) (a = e), (b = f);
      if (!open || d * g > c * h) (c = g), (d = h);
      open = true;
    }
    last = step;
    far = way;
    u = U;
    v = V;
  }
  if (!one) ctx.lineTo(u, v);
  return near;
}
function path(ctx, m, ink, color, cam, px, py, width, line, head, close, { pts, less, more } = m) {
  if (!pts.length) return;
  if (m.trail && (pts.length > 8 || m.trail !== true)) {
    // A trail fades from its newest part to its oldest.
    const parts = Math.max(1, Math.min(16, pts.length >> 2)),
      [old, young] = m.trail === true ? [0, 1] : m.trail;
    ctx.lineWidth = width;
    ctx.lineCap = "butt";
    ctx.setLineDash([]);
    for (let i = 0; i < parts; i++) {
      const a = Math.floor((i * (pts.length - 1)) / parts),
        b = Math.floor(((i + 1) * (pts.length - 1)) / parts);
      ctx.strokeStyle = css(ink, m.alpha * (old + ((young - old) * (i + 1)) / parts) ** 1.6);
      ctx.beginPath();
      ctx.moveTo(px(pts[a][0]), py(pts[a][1]));
      for (let j = a + 1; j <= b; j++) ctx.lineTo(px(pts[j][0]), py(pts[j][1]));
      ctx.stroke();
    }
    ctx.lineCap = "round";
    return;
  }
  const loop = m.closed && !m.fill; // What is filled is closed anyway, and saying so takes long if there are hundreds of outlines.
  let near = true;
  ctx.beginPath();
  for (let n = 0, from = 0; from < pts.length; n++) {
    const to = m.cuts?.[n] ?? pts.length;
    if (to > from) near = trace(ctx, pts, from, to, cam, m.dash ? 0 : close) && near;
    if (loop) ctx.closePath();
    from = to;
  }
  const spot = (p) => [px(p[0]), py(p[1])],
    piece = (pts) => pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))),
    all = () => loops({ pts, cuts: m.cuts }).map((l) => l.map(spot));
  if (!near) {
    ctx.beginPath();
    for (const l of all()) piece(m.fill ? nearby(l) : l), loop && ctx.closePath();
  }
  less?.forEach((l) => piece(l.map(spot)));
  if (m.fill) {
    ctx.fillStyle = color;
    ctx.fill();
    for (const l of more ?? []) ctx.beginPath(), piece(l.map(spot)), ctx.fill();
    if (m.seams?.length && m.alpha === 1 && !m.paint) {
      ctx.beginPath();
      for (const [i, j] of m.seams) ctx.moveTo(px(pts[i][0]), py(pts[i][1])), ctx.lineTo(px(pts[j][0]), py(pts[j][1]));
      Object.assign(ctx, { strokeStyle: color, lineWidth: 0.8, lineCap: "butt" });
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.lineCap = "round";
    }
    return;
  }
  line(width, all, m.closed);
  if (m.head && pts.length > 1) {
    const [a, b] = [pts.at(-2), pts.at(-1)];
    const t = Math.atan2(py(b[1]) - py(a[1]), px(b[0]) - px(a[0]));
    ctx.setLineDash([]);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const q of [2.6, 0, -2.6]) {
      const x = px(b[0]) + (q ? head * Math.cos(t + q) : 0),
        y = py(b[1]) + (q ? head * Math.sin(t + q) : 0);
      q === 2.6 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
// A paper whose color is computed for each point, or one that comes in by a motion, as a sheet over the last one
// A scene can have its own paper on top of the one of the film. What is under a paper that covers everything can't be seen.
function onTop(marks) {
  const papers = marks.filter((m) => m.m === "paper" && m.alpha > 0.002);
  return papers.slice(Math.max(0, papers.findLastIndex((m) => m.alpha > 0.998 && !m.over)));
}
export function drawPaper(ctx, marks, cam, how, [x, y, w, h]) {
  if (!marks.some((m) => m.m === "paper" && m.alpha > 0.002 && (m.paint || m.over))) return;
  onTop(marks).forEach((m, i) => {
    if (m.over) {
      if (!i) (ctx.fillStyle = css(how.theme.page.paper)), ctx.fillRect(x, y, w, h);
      return drawMarks(ctx, veil(m.over, m.alpha), cam, how);
    }
    const by = m.paint && how.tone?.(ctx, m.paint, onPaper(m.c, m.on, how.theme), false, 0, m);
    ctx.globalAlpha = m.alpha;
    for (const color of [!(by && i) && css(inkOf(m.c, how.theme)), by]) if (color) (ctx.fillStyle = color), ctx.fillRect(x, y, w, h);
  });
  ctx.globalAlpha = 1;
}

// The same marks as light, for the GPU: the first n numbers of data are segments of lines that are cut at their joints.
// Everything but a dot, a round spot and a line of one color is in rest. Those are drawn on a canvas, which then shines as a
// whole.
let store = new Float32Array(14 * 4096);
const ray = (m) => m.m === "dot" || (!m.paint && !m.dash && !m.light && !m.lift && (m.m === "circle" || (m.m === "path" && !m.fill && !m.head && !m.cuts && !m.butt)));
export function lightOf(marks, cam, { theme, unit, dpr, small = crowd(marks) }) {
  const rest = [];
  let n = 0;
  const s = cam.s * dpr, X = cam.x * dpr, Y = cam.y * dpr, w = unit * 0.0062 * dpr * 0.5;
  const room = (k) => {
    if ((n + k) * 14 <= store.length) return;
    const more = new Float32Array(Math.max(store.length * 2, (n + k) * 14));
    more.set(store);
    store = more;
  };
  // With many lights at once, each is a little dimmer.
  let lines = 0;
  for (const m of marks) if (m.m !== "dot") lines++;
  const exposure = Math.min(1, (90 / Math.max(1, lines)) ** 0.55);
  for (const m of marks) {
    if (m.alpha <= 0.002) continue;
    if (!ray(m)) {
      rest.push(m);
      continue;
    }
    const c = inkOf(m.ink, theme),
      alpha = m.alpha * (c[3] ?? 1);
    if (m.m === "dot") {
      room(1);
      const x = X + m.p[0] * s, y = Y - m.p[1] * s, r = unit * 0.0125 * m.thick * dpr * small;
      const thin = alpha * Math.min(1, r / 0.5);
      store.set([x, y, x, y, 0, 0, 0, 0, c[0], c[1], c[2], thin, thin, Math.max(0.5, r)], 14 * n++);
      continue;
    }
    if (m.m === "circle" && m.fill) {
      // A filled circle is a single round light of the same size.
      room(1);
      const x = X + m.p[0] * s, y = Y - m.p[1] * s;
      store.set([x, y, x, y, 0, 0, 0, 0, c[0], c[1], c[2], alpha, alpha, Math.max(0.5, m.r * s)], 14 * n++);
      continue;
    }
    const pts = m.pts || Array.from({ length: 96 }, (_, i) => [m.p[0] + m.r * Math.cos((i * Math.PI) / 48), m.p[1] + m.r * Math.sin((i * Math.PI) / 48)]);
    const closed = m.closed || !m.pts;
    const k = pts.length - (closed ? 0 : 1);
    if (k < 1) continue;
    room(k);
    // Lines thinner than a pixel get dimmer instead of narrower.
    const r = m.pen ? (m.pen * s) / 2 : w * m.thick,
      a = alpha * exposure * Math.min(1, r / 0.5),
      width = Math.max(0.5, r);
    const L = pts.length,
      [old, young] = m.trail === true ? [0, 1] : m.trail || [1, 1];
    let px = closed ? pts[L - 1] : null,
      p = pts[0],
      tx = 0, ty = 0;
    if (px) (tx = pts[1 % L][0] - px[0]), (ty = px[1] - pts[1 % L][1]);
    for (let i = 0; i < k; i++) {
      const q = pts[(i + 1) % L],
        z = closed ? pts[(i + 2) % L] : pts[i + 2];
      const ux = z ? z[0] - p[0] : 0,
        uy = z ? p[1] - z[1] : 0;
      const o = 14 * n++;
      store[o] = X + p[0] * s;
      store[o + 1] = Y - p[1] * s;
      store[o + 2] = X + q[0] * s;
      store[o + 3] = Y - q[1] * s;
      store[o + 4] = tx * s;
      store[o + 5] = ty * s;
      store[o + 6] = ux * s;
      store[o + 7] = uy * s;
      store[o + 8] = c[0];
      store[o + 9] = c[1];
      store[o + 10] = c[2];
      store[o + 11] = a * (old + ((young - old) * i) / k) ** 1.6;
      store[o + 12] = a * (old + ((young - old) * (i + 1)) / k) ** 1.6;
      store[o + 13] = width;
      p = q;
      tx = ux;
      ty = uy;
    }
  }
  return { data: store, n, rest };
}

// The mark under a point on the screen, the nearest first.
export function pick(all, cam, x, y, slack = 9) {
  let best = null,
    score = slack;
  const [wx, wy] = cam.from(x, y),
    open = (list) => list.flatMap((m) => (m.m !== "layer" ? [m] : m.alpha < 0.05 || (m.clip && !m.clip.some((pts) => inside(pts, wx, wy))) || (m.stencil && !pick(m.stencil.of, cam, x, y, 4)) ? [] : open(m.of))),
    marks = open(all);
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i];
    if (m.alpha < 0.05) continue;
    let d = Infinity;
    if (m.m === "dot") d = Math.hypot(wx - m.p[0], wy - m.p[1]) * cam.s - 6;
    else if (m.m === "circle") {
      const r = Math.hypot(wx - m.p[0], wy - m.p[1]);
      d = m.fill && r < m.r ? 0.5 : Math.abs(r - m.r) * cam.s;
    } else if (m.m === "path") {
      if (m.pts.length > 3000) continue;
      if (m.fill && inside(m.pts, wx, wy)) d = 0.5;
      else d = near(m.pts, wx, wy, m.closed) * cam.s;
    }
    if (d < score) (score = Math.max(0, d)), (best = m);
    if (score === 0) break;
  }
  return best;
}
const inside = (p, x, y) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};
const near = (p, x, y, closed) => {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < p.length; i++) {
    const a = p[(i || p.length) - 1],
      b = p[i];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = dx * dx + dy * dy;
    const t = l ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return best;
};
export { bounds, flatten };
