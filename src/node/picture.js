// Draws one frame of a program without a browser or a GPU.
import { Fault } from "../lang/program.js";
import { flatten } from "../lang/run.js";
import { measureWith } from "../lang/type.js";
import { crowd, drawMarks, layers, lightOf, project } from "../stage/draw.js";
import { Painting } from "../stage/painter.js";
import { Soft } from "../stage/soft.js";
import { Stage } from "../stage/stage.js";
import { Canvas, measure } from "./canvas.js";
import { Caption } from "./caption.js";
import { Crew } from "./crew.js";
import { png } from "./png.js";
import { Svg } from "./svg.js";

measureWith(measure);
let shared;
const painter = () => (shared ??= new Soft(new Crew()));

const hex = (s) => {
  let h = s.replace(/^#/, "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
const LIGHT = [0.96, 0.945, 0.91, 1],
  DARK = [0.071, 0.075, 0.09, 1];
const shade = ([r, g, b]) => r * 0.3 + g * 0.6 + b * 0.1;
// With film: true it returns a function that draws later moments, in order. With dry: true it only brings the program
// to a moment, and with dry: "fields" it also computes the fields and returns a function that reads them.
export function picture(program, { width = 960, height: full = 540, at = 0, set = {}, paper = "#ffffff", ink, mouse, svg, dry, film, words = true } = {}) {
  const back = hex(paper);
  const dark = shade(back) < 0.45;
  const theme = { paper: [...back, 1], ink: ink ? [...hex(ink), 1] : dark ? LIGHT : DARK };
  // The sentence of a film and the notes of claims are in a strip under the picture.
  if (words && !dry && program.film) program.frame();
  const caption = words && !dry && (program.film || [...program.keeps.values()].some((k) => k.note)) ? new Caption(program, { width, height: full }) : null,
    height = full - (caption?.tall || 0);
  // The stage chooses the frame, as on a page.
  const stage = Object.create(Stage.prototype);
  Object.assign(stage, { theme, pad: 0.08, scale: 1, quality: 1, w: width, h: height, dpr: 1, program, paintings: new Map(), words: new Map(), cam: new stage.constructor.Camera(), box: null });
  const { R } = program;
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
  const frame = () => {
    const out = paint(program, stage, { width, height, theme, back, paper, svg, full });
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
  for (let i = 0; i < w * h; i++) if (!px[4 * i + 3]) empty.push(i);
  if (empty.length < 0.005 * w * h) return null;
  // The example is a pixel from the middle of the list.
  const i = empty[empty.length >> 1];
  return { share: +(empty.length / (w * h)).toFixed(3), example: [(2 * (i % w) + 1 - w) / h, (2 * Math.floor(i / w) + 1) / h - 1].map((x) => +x.toFixed(2)) };
}
// The painting for a mark, with the state that it keeps between frames.
function painting(program, stage, mark) {
  if (!stage.paintings.has(mark.i)) stage.paintings.set(mark.i, new Painting(program, mark.shader, painter()));
  return stage.paintings.get(mark.i);
}
function flow(program, stage, dt) {
  const mark = flatten(program.frame()).find((m) => m.m === "gpu");
  if (mark) painting(program, stage, mark).flow(mark, program.R, stage.w / stage.h, dt);
}
function paint(program, stage, { width, height, theme, back, paper, svg, full }) {
  const canvas = svg ? new Svg(width, full, paper) : new Canvas(width, height, back);
  const all = flatten(program.frame());
  const { marks } = project(all, stage.cam.yaw, stage.cam.pitch);
  const gpu = marks.find((m) => m.m === "gpu");
  stage.cam.fit(stage.box, width, height, gpu ? 0 : stage.pad * Math.min(width, height));
  if (gpu) {
    const p = painting(program, stage, gpu),
      k = Math.max(1, Math.floor(stage.sharpest(p)));
    const light = p.render(gpu, program.R, width * k, height * k, 0);
    const c = svg ? new Canvas(width, height, back) : canvas;
    c.lay(light, k, gpu.alpha);
    if (svg) canvas.image(png(width, height, c.bytes()), height);
  }
  // In an SVG, glowing things are drawn as bright shapes.
  const boxes = [],
    how = { theme, unit: stage.unit, snug: (m) => stage.snug(m), frame: [width, height], boxes, small: crowd(marks) };
  for (const { ink, light } of svg ? [{ ink: marks }] : layers(marks)) {
    if (ink) drawMarks(canvas, ink, stage.cam, how);
    else {
      const [data, n] = lightOf(light, stage.cam, { theme, unit: stage.unit, dpr: 1, small: how.small });
      canvas.shine(painter().light(data, n, width, height, [0, 0, 0]));
    }
  }
  const troubles = [...trouble(boxes, width, height), ...misplaced(program, all.lost)];
  if (svg || full === height) return { canvas, marks, troubles, under: back };
  // Under a painting, the strip has the color of the painting's bottom edge.
  const under = gpu ? canvas.edge() : back,
    both = new Canvas(width, full, under);
  both.copy(canvas, 0, 0);
  return { canvas: both, marks, troubles, under };
}
// What isn't drawn, or not completely, because it has no place: a dot at (0, 1/0).
function misplaced(program, lost) {
  const said = [...(lost || [])].map((i) => program.info[Math.abs(i)]?.span).filter(Boolean).map(([a, b]) => program.src.slice(a, b).replace(/\s+/g, " "));
  return [...new Set(said)].map((s) => `${s.length > 50 ? s.slice(0, 48).trimEnd() + "…" : s} has an infinite or undefined coordinate, so that part isn’t drawn`);
}
// Text that overlaps other text, is too small to read, or is outside of the picture.
function trouble(boxes, w, h) {
  const seen = boxes.filter((b) => b.alpha > 0.25 && /[\p{L}\p{N}]/u.test(b.s)),
    out = [];
  const short = (s) => `“${s.length > 34 ? s.slice(0, 32).trimEnd() + "…" : s}”`;
  const over = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = (a) => (a[2] - a[0]) * (a[3] - a[1]);
  if (seen.length < 400)
    seen.forEach(({ s, at }, i) => {
      for (const b of seen.slice(i + 1)) if (over(at, b.at) > 0.1 * Math.min(area(at), area(b.at))) out.push(`${short(s)} and ${short(b.s)} overlap`);
    });
  for (const { s, at, size } of seen) {
    if (at[2] < 0 || at[0] > w || at[3] < 0 || at[1] > h) out.push(`${short(s)} is outside the picture`);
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
