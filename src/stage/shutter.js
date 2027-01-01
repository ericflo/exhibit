// Shutters that stay open for some time, so that what moves is blurred along its way. Each group with a shutter has a film.
// The film takes over some of what the group looks like in each frame, and what it has seen before fades. So a group is drawn
// only once for each frame, however long its shutter is open.
//
// If a group has moved far since the last frame, the film would show it at two places and nothing between them. So a group that
// is moved as a whole is also blurred along the way that it has come in this frame. smear has the map back, from where its parts
// are now to where they were in the last frame, and how far that is.
import { bounds, framing, moved, mul, undo } from "../lang/run.js";

// The longest time that a shutter is open among some marks
export const longest = (marks) => marks.reduce((most, m) => Math.max(most, m.shutter?.[1] ?? 0, m.of ? longest(m.of) : 0), 0);
// Neighbors that the same line of a program has given a shutter share one film, because a film is as large as the picture.
// back gives the smear of a group.
export function shared(marks, back = () => null) {
  if (!longest(marks)) return marks;
  const out = [];
  for (const m of marks) {
    const x = m.of ? { ...m, of: shared(m.of, back) } : m,
      last = out.at(-1);
    if (!x.shutter) {
      out.push(x);
      continue;
    }
    const around = (of, more) => ({ m: "layer", i: x.i, k: x.k, w: x.w, of, alpha: 1, thick: 1, level: x.level, ...more }),
      smear = back(x),
      one = { ...x, shutter: null },
      film = last?.shutter?.[0] === x.shutter[0] && last.shutter[1] === x.shutter[1] ? last : null,
      beside = film?.of.at(-1);
    // Those that have moved in the same way are blurred together.
    if (smear && beside?.smear?.back.every((v, i) => Math.abs(v - smear.back[i]) < 1e-6)) beside.of.push(one);
    else {
      const next = smear ? around([one], { smear }) : one;
      film ? film.of.push(next) : out.push(around([next], { shutter: x.shutter }));
    }
  }
  return Object.assign(out, { lost: marks.lost });
}
// The map that gives m when it is made twice, for a map near the one that changes nothing
export function half([a, b, c, d, e, f]) {
  const s = Math.sqrt(a * d - b * c),
    t = Math.sqrt(a + d + 2 * s),
    [p, q, r, u] = [(a + s) / t, b / t, c / t, (d + s) / t],
    D = (p + 1) * (u + 1) - q * r;
  return [p, q, r, u, ((u + 1) * e - r * f) / D, ((p + 1) * f - q * e) / D];
}

// Whether two groups look the same. Marks are made again for each frame.
const alike = (a, b) => {
  if (a === b || (a !== a && b !== b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => alike(x, b[i]));
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((k) => alike(a[k], b[k]));
};

export class Shutters {
  films = new Map();
  ways = new Map(); // where each group is in this frame, and where it was in the one before
  last = null;
  // drop gives back the canvas of a film.
  constructor(drop = () => {}) {
    this.drop = drop;
  }
  clear() {
    for (const { on } of this.films.values()) if (on) this.drop(on);
    this.films.clear();
  }
  // Begins a frame. A film that the last frame didn't need is thrown away.
  next(clock) {
    for (const [id, film] of this.films) {
      if (!film.used) this.films.delete(id), film.on && this.drop(film.on);
      film.used = false;
    }
    if (clock !== this.clock) this.last = { ways: this.ways, clock: this.clock };
    this.ways = new Map();
    this.clock = clock;
  }
  // Prepares the marks of a frame. box is the part of the plane that can be seen, unless the picture has a frame.
  join(marks, box) {
    const [x0, y0, x1, y1] = marks.find((m) => m.m === "frame")?.box ?? box,
      inside = ([x, y]) => [Math.min(x1, Math.max(x0, x)), Math.min(y1, Math.max(y0, y))];
    return shared(marks, (m) => this.smear(m, inside));
  }
  // How a group has moved since the last frame. This is null if it has stood still or jumped. inside gives the nearest point that
  // can be seen, because far outside of the picture a zoom moves everything very fast.
  smear(m, inside) {
    const { ways, last, clock } = this,
      { k, way, shutter: [id, open, before] } = m,
      key = `${id}|${k}`,
      was = last.ways.get(key) ?? last.ways.get(`${before}|${k}`),
      past = clock - last.clock,
      now = { way, was: past > 0 ? was?.way : null, past };
    // What is drawn twice can't be told apart.
    ways.set(key, ways.has(key) ? null : now);
    if (!was || !(past > 0 && past <= open) || way.every((v, i) => v === was.way[i]) || Math.abs(way[0] * way[3] - way[1] * way[2]) < 1e-9) return null;
    const back = mul(was.way, undo(way)),
      box = bounds([m]);
    if (!box || back[0] * back[3] - back[1] * back[2] <= 0 || back[0] + back[3] <= 0) return null; // It has been turned over.
    const earlier = was.was && mul(was.was, undo(was.way));
    let far = 0,
      off = 0;
    for (const p of framing(box).map(inside)) {
      const q = moved(back, p),
        d = [q[0] - p[0], q[1] - p[1]];
      far = Math.max(far, Math.hypot(...d));
      // A movement goes on almost as in the frame before, and a jump doesn't.
      if (earlier) off = Math.max(off, Math.hypot(...moved(earlier, q).map((v, i) => ((v - q[i]) * past) / was.past - d[i])));
    }
    if (!earlier || off < 0.8 * far) return { back, far };
    now.was = null;
    return null;
  }
  // The film of a group. While one picture changes into the next, the group goes on with the film that it had before.
  film({ shutter: [id, , before] }) {
    const { films, clock } = this;
    // Two scenes can show the same thing.
    while (films.get(id)?.used) id += "'";
    if (!films.has(id) && films.has(before) && !films.get(before).used) films.set(id, films.get(before)), films.delete(before);
    if (!films.has(id)) films.set(id, { clock: NaN, of: null, still: clock });
    return Object.assign(films.get(id), { used: true });
  }
  // Groups that haven't been drawn because they stand still keep their films. Without groups, all films are kept.
  stay(groups) {
    for (const film of groups ? groups.map((m) => this.film(m)) : this.films.values()) Object.assign(film, { clock: this.clock, used: true });
  }
  // What is on the film of a group, and how much of what the group looks like now the film takes over
  expose(m) {
    const { clock } = this,
      { of, shutter: [, open] } = m,
      film = this.film(m),
      past = clock - film.clock,
      moved = !alike(of, film.of);
    if (moved) film.still = clock;
    // The light of a moment fades to a third in half of the time that the shutter is open. After a jump to another time, and
    // when nothing has moved for a while, the film shows only what is there now.
    const k = past < 0 || clock - film.still >= 2.5 * open ? 1 : past > 0 ? 1 - Math.exp((-2 * past) / open) : moved ? 1 : 0;
    Object.assign(film, { clock, of });
    return [film, k];
  }
}
