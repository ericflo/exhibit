// Draws one frame of a program without a browser or a GPU.
import { Fault } from "../lang/program.js";
import { flatten } from "../lang/run.js";
import { DARK, LIGHT, css, shade } from "../lang/color.js";
import { measureWith } from "../lang/type.js";
import { drawMarks, drawPaper, layers, lightOf } from "../stage/draw.js";
import { sight } from "../lang/space.js";
import { drawn } from "../stage/looks.js";
import { Materials } from "../stage/materials.js";
import { photoAt } from "../stage/photos.js";
import { Painting } from "../stage/painter.js";
import { Soft } from "../stage/soft.js";
import { Shutters, longest } from "../stage/shutter.js";
import { Stage } from "../stage/stage.js";
import { Canvas, measure, sheets } from "./canvas.js";
import { Caption } from "./caption.js";
import { Crew } from "./crew.js";
import { Files } from "./photos.js";
import { png } from "./png.js";
import { Svg, groups } from "./svg.js";

measureWith(measure);
let shared;
const painter = () => (shared ??= new Soft(new Crew()));

const hex = (s) => {
  let h = s.replace(/^#/, "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
// With film: true it returns a function that draws later moments, in order. With dry: true it only brings the program
// to a moment, and with dry: "fields" it also computes the fields and returns a function that reads them. With sharp: true,
// what moves isn't blurred by its shutter.
export function picture(program, { width = 960, height: full = 540, at = 0, set = {}, paper = "#ffffff", ink, mouse, svg, dry, film, words = true, sharp = !!svg } = {}) {
  const back = hex(paper);
  const dark = shade(back) < 0.45;
  // The colors of the page are lists of their own, because inkOf knows them by that.
  const theme = { paper: [...back, 1], ink: ink ? [...hex(ink), 1] : [...(dark ? LIGHT : DARK)] };
  // The sentence of a film and the notes of claims are in a strip under the picture.
  if (words && !dry && program.film) program.frame();
  const caption = words && !dry && (program.film ? !program.film.captioned : [...program.keeps.values()].some((k) => k.note)) ? new Caption(program, { width, height: full }) : null,
    height = full - (caption?.tall || 0);
  // The stage chooses the frame, as on a page.
  const stage = Object.create(Stage.prototype);
  Object.assign(stage, { theme, pad: 0.08, scale: 1, quality: 1, w: width, h: height, dpr: 1, program, paintings: new Map(), words: new Map(), cam: new stage.constructor.Camera(), box: null, shutters: new Shutters() });
  // The colors of materials, as patterns
  stage.reads = (pic, density, theme) => drawn(pic, density, { theme, tone: stage.tone, sheets, photos: program.R.photos, unit: program.R.sheet && Math.min(...program.R.sheet) }, (w, h) => new Canvas(w, h, null));
  stage.tone = (ctx, [by, theme, mask, beyond], { cam, see } = { cam: stage.cam, see: stage.view ? stage.view.box : [...stage.cam.from(0, height), ...stage.cam.from(width, 0)] }) => {
    const photo = by.image && program.R.photos.get(by.image);
    if (!photo) stage.materials ??= Object.assign(new Materials(program, painter(), upright, stage.reads), { eager: true });
    const x = photo ? photoAt(photo, by, cam, 1) : stage.materials.get(by, { cam, see, beyond, k: 1, theme, mask });
    if (!x) return null;
    const p = Object.assign(ctx.createPattern(x.image), { sharp: x.sharp });
    p.setTransform(x.map);
    return p;
  };
  const { R } = program;
  R.photos ??= new Files(".");
  R.theme = theme;
  R.aspect = width / height;
  if (mouse) R.mouse = mouse;
  program.frame();
  for (const [name, k] of Object.entries(set)) {
    const d = [...program.dials.values()].find((d) => d.name === name);
    if (!d) throw new Fault(`There is no dial called “${name}”.`, null, program.dials.size ? `This program has ${[...program.dials.values()].map((d) => d.name || "one without a name").join(", ")}.` : "This program has no dials.");
    R.hold(d.id, k);
  }
  // Things that move are run up to this moment in small steps, because a field can't jump ahead.
  const fields = (!dry || dry === "fields") && program.shaders.some((s) => s.fields.length);
  let now = 0;
  const run = (to) => {
    const step = fields ? 1 / 60 : 1 / 30;
    if (fields) {
      if (!now) flow(program, stage, 0);
      for (let i = Math.round((to - now) / step); i > 0; i--) (R.clock = now = Math.min(to, now + step)), flow(program, stage, step);
    } else for (; now < to; now += step) (R.clock = Math.min(to, now)), R.flows.size && program.frame();
    R.clock = now = to;
  };
  run(at);
  stage.refit(true, Infinity);
  if (dry) return fields ? (name, p) => [...stage.paintings.values()][0].peek(name, p, width / height) : null;
  const shuts = !sharp && !fields && /\bR\.shutter\b/.test(program.code);
  const frame = () => {
    if (shuts) expose(program, stage, R.clock);
    const out = paint(program, stage, { width, height, theme, back, paper, svg, full, sharp });
    if (caption) {
      const night = shade(out.under) < 0.45;
      caption.draw(out.canvas, height, { ink: night === dark ? theme.ink : night ? LIGHT : DARK, dark: night });
    }
    return out;
  };
  return film ? (t) => (fields ? run(t) : (R.clock = t), frame()) : frame();
}
// Whether a painting has pixels without a value, which are black. It is tried at a small size, because a caller of
// "check" may never look at the picture.
export function gaps(program, w = 64, h = 36) {
  program.R.aspect = w / h;
  const mark = flatten(program.frame()).find((m) => m.m === "gpu");
  if (!mark) return null;
  const g = new Soft(),
    p = new Painting(program, mark.shader, g),
    to = g.target(w, h);
  p.flow(mark, program.R, w / h, 0);
  p.look(mark, program.R, to);
  const px = g.read(to, 0, 0, w, h),
    empty = [];
  for (let i = 0; i < w * h; i++) if (px[4 * i + 3] < (p.shader.sheer ? 0 : 1)) empty.push(i);
  if (empty.length < 0.005 * w * h) return null;
  // The example is a pixel from the middle of the list.
  const i = empty[empty.length >> 1];
  return { share: +(empty.length / (w * h)).toFixed(3), example: [(2 * (i % w) + 1 - w) / h, (2 * Math.floor(i / w) + 1) / h - 1].map((x) => +x.toFixed(2)) };
}
// The painter returns its pixels from the bottom row up, and an image starts at the top. A canvas in a browser holds nothing
// brighter than white, so what lies half over a very bright place looks the same here only if that is cut off as well.
function upright(from, w, h) {
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(from.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(1, Math.max(0, data[i]));
  return { w, h, data };
}
// The painting for a mark, with the state that it keeps between frames.
function painting(program, stage, mark) {
  if (!stage.paintings.has(mark.i)) stage.paintings.set(mark.i, new Painting(program, mark.shader, painter(), stage.reads));
  return stage.paintings.get(mark.i);
}
function flow(program, stage, dt) {
  const mark = flatten(program.frame()).find((m) => m.m === "gpu");
  if (mark) painting(program, stage, mark).flow(mark, program.R, stage.w / stage.h, dt);
}
// A shutter that is open at a moment has seen the ones before it. This shows them to its film, unless it has just seen them.
function expose(program, stage, to) {
  const { R } = program,
    { clock } = stage.shutters,
    open = longest(flatten(program.frame()));
  if (!open || (clock <= to && to - clock < 0.05)) return;
  for (let t = Math.max(0, to - 2.5 * open); t < to; t += 1 / 60) {
    stage.shutters.next((R.clock = t));
    const { marks, how } = stage.aimed(sight(program.frame(), stage.cam).marks);
    stage.materials?.next();
    drawMarks(new Canvas(stage.w, stage.h, null), marks.filter((m) => longest([m])), stage.cam, { ...how, sheets });
  }
  R.clock = to;
}
function paint(program, stage, { width, height, theme, back, paper, svg, full, sharp }) {
  const canvas = svg ? new Svg(width, full, paper) : new Canvas(width, height, back);
  stage.shutters.next(program.R.clock);
  const flat = sight(program.frame(), stage.cam),
    { marks, at, paper: own, how } = stage.aimed(flat.marks);
  const gpu = marks.find((m) => m.m === "gpu");
  how.sheets = svg ? groups : sheets;
  if (sharp) how.shutters = null;
  stage.materials?.next();
  if (own) (canvas.fillStyle = css(own)), canvas.fillRect(0, 0, width, height);
  canvas.window = stage.view ? at : null;
  drawPaper(canvas, marks, stage.cam, how, at);
  if (gpu) {
    const p = painting(program, stage, gpu),
      k = Math.max(1, Math.floor(stage.sharpest(p)));
    const light = p.render(gpu, program.R, width * k, height * k, 0, { dense: k, on: stage.look });
    const c = svg ? new Canvas(width, height, back) : canvas;
    c.lay(light, k, gpu.alpha);
    if (svg) canvas.image(png(width, height, c.bytes()), height);
  }
  // In an SVG, glowing things are drawn as bright shapes.
  const boxes = (how.boxes = []);
  how.dense = (by) => by.shader != null && !program.shaders[by.shader].sheer;
  for (const { ink, light } of svg ? [{ ink: marks }] : layers(marks)) {
    if (ink) drawMarks(canvas, ink, stage.cam, how);
    else {
      const { data, n, rest } = lightOf(light, stage.cam, { ...how, dpr: 1 }),
        sheet = rest.length ? new Canvas(width, height, null) : null;
      if (sheet) drawMarks(sheet, rest, stage.cam, how);
      canvas.shine(painter().light(data, n, width, height, [0, 0, 0], sheet));
    }
  }
  canvas.window = null;
  const troubles = [...trouble(boxes, at, stage.view), ...misplaced(program, flat.marks.lost)];
  if (own) back = own.slice(0, 3);
  if (svg || full === height) return { canvas, marks, troubles, under: back };
  // Under a painting, the strip has the color of the painting's bottom edge.
  const under = gpu ? canvas.edge() : back,
    both = new Canvas(width, full, under);
  both.copy(canvas, 0, 0);
  return { canvas: both, marks, troubles, under };
}
// What isn't drawn, or not completely, because it has no place: a dot at (0, 1/0).
function misplaced(program, lost) {
  const said = [...(lost || [])].map((i) => program.nodes().get(Math.abs(i))).filter(Boolean).map((n) => program.src.slice(n.s, n.e).replace(/\s+/g, " "));
  return [...new Set(said)].map((s) => `${s.length > 50 ? s.slice(0, 48).trimEnd() + "…" : s} has an infinite or undefined coordinate, so that part isn’t drawn`);
}
// Text that overlaps other text, is too small to read, or is outside of the picture.
function trouble(boxes, [left, top, w, h], view) {
  // When the camera is moved closer, some text can be out of sight on purpose, but none should be cut in half.
  const close = view && view.box[2] - view.box[0] < 0.999 * view.wide;
  const seen = boxes.filter((b) => b.alpha > 0.25 && /[\p{L}\p{N}]/u.test(b.s)),
    out = [];
  const short = (s) => `“${s.length > 34 ? s.slice(0, 32).trimEnd() + "…" : s}”`;
  const over = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = (a) => (a[2] - a[0]) * (a[3] - a[1]);
  // While one scene changes into the next, one covers the other, and what is in them can come from outside.
  if (seen.length < 400)
    seen.forEach(({ s, at, sheet }, i) => {
      // A part of a text can be drawn again on top of it.
      const within = (a, b) => a.s.includes(b.s) && over(a.at, b.at) > 0.98 * area(b.at);
      for (const b of seen.slice(i + 1)) if ((b.sheet ?? null) === (sheet ?? null) && !within({ s, at }, b) && !within(b, { s, at }) && over(at, b.at) > 0.1 * Math.min(area(at), area(b.at))) out.push(`${short(s)} and ${short(b.s)} overlap`);
    });
  for (const { s, at, size, sheet } of seen) {
    if (sheet) continue;
    if (at[2] < left || at[0] > left + w || at[3] < top || at[1] > top + h) close || out.push(`${short(s)} is outside the picture`);
    else if (view && (at[0] < left - 1 || at[2] > left + w + 1 || at[1] < top - 1 || at[3] > top + h + 1)) out.push(`${short(s)} is cut off at the edge of the frame`);
    else if (size < 7) out.push(`${short(s)} is only ${Math.round(size)} pixels high`);
  }
  return [...new Set(out)];
}

// Several moments of a program, or several settings of its dials, each with its label above it.
export function sheet(make, at, set, look) {
  const dials = Object.entries(set).reduce((all, [k, vs]) => all.flatMap((one) => vs.map((v) => ({ ...one, [k]: v }))), [{}]);
  const several = Object.keys(set).filter((k) => set[k].length > 1);
  const label = (t, s) => [...(at.length > 1 ? [`${t} s`] : []), ...several.map((k) => `${k} at ${s[k]}`)].join(", ");
  const cells = [];
  for (const s of dials) {
    // Later moments continue from earlier ones.
    const order = at.map((t, i) => [t, i]).sort((a, b) => a[0] - b[0]);
    const roll = picture(make(), { ...look, at: order[0][0], set: s, film: true }),
      row = [];
    for (const [t, i] of order) {
      const { canvas, troubles } = roll(t);
      row[i] = { name: label(t, s), canvas, troubles };
    }
    cells.push(...row);
  }
  const cols = dials.length > 1 && at.length > 1 ? at.length : cells.length === 3 ? 3 : Math.ceil(Math.sqrt(cells.length)),
    rows = Math.ceil(cells.length / cols),
    strip = 22,
    gap = 6;
  const { width: w, height: h } = look;
  const ink = cells[0].canvas.paper.reduce((a, x) => a + x, 0) < 1.5 ? [1, 1, 1, 1] : [0, 0, 0, 1];
  const all = new Canvas(cols * (w + gap) - gap, rows * (h + strip), cells[0].canvas.paper);
  cells.forEach(({ name, canvas }, i) => {
    const x = (i % cols) * (w + gap),
      y = Math.floor(i / cols) * (h + strip);
    Object.assign(all, { font: "600 13px x", textAlign: "left", fillStyle: ink });
    all.fillText(name, x + 6, y + strip / 2 + 4.5);
    all.copy(canvas, x, y + strip);
  });
  return { canvas: all, cells: cells.map((c) => c.name), troubles: cells.flatMap((c) => c.troubles.map((t) => `at ${c.name}, ${t}`)) };
}
