// Finds flashing that can cause a seizure, by the limit of WCAG 2.3.1. A place flashes when it gets lighter and darker again by
// a tenth of white or more, or when a saturated red comes and goes. In no second may more than a quarter of what a viewer sees
// at once flash more than three times. What is seen at once is a field of 341 by 256 on a screen of 1024 by 768.
//
//   node tools/flash.mjs FILM… [--voice NAME] [--from S] [--to S] [--map] [--jobs N]
//
// FILM is the name of a film in films/, or a folder with film.exhibit and voice.json. With --voice, the film keeps to the times
// of another narrator, which are in the folder voices/. The film is drawn 60 times a second in
// small pictures and divided into squares, 16 to a row. It prints the stretches beyond the limit and exits with 1 if there are
// any. With --map, it also shows how often each square changes in the worst second of a stretch.
//
// The frames on a screen fall on other moments than these, and a little earlier or later more squares can change. So where a film
// comes near the limit, it is drawn again at three moments between the frames, and the largest share counts.
//
// Squares count together if they flash in the same second. They needn't do it in the same moment, so this is stricter than some
// other tests. It is still an estimate and no certificate.
import { fork } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism, getPriority, setPriority } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "../src/lang/program.js";
import { Crew } from "../src/node/crew.js";
import { Files, texts } from "../src/node/photos.js";
import { picture } from "../src/node/picture.js";

export const LIMIT = 0.25;
const root = resolve(fileURLToPath(import.meta.url), "../.."),
  FPS = 60,
  BETWEEN = [1 / 4, 1 / 2, 3 / 4], // the other moments, as parts of a frame
  NEAR = 0.08, // the share from which on they are drawn
  PART = 6, // seconds that a helper draws at a time, or fewer if only a short stretch is asked for
  LEAD = 1.5, // It begins this much earlier, because the first second needs the changes before it.
  ACROSS = 16,
  FINE = 8; // pixels along a square

// Each helper needs up to 2 GB of memory.
const helpers = () => Math.max(1, Math.min(Math.ceil(availableParallelism() / 3), Math.floor(process.availableMemory() / 2 ** 31)));
// The recording of the narrator with this name, or the one that the film in this folder was made with
export const recording = (dir, voice) => JSON.parse(readFileSync(join(dir, voice ? `voices/${voice}.json` : "voice.json"), "utf8"));
const open = (film, voice) => {
  const dir = existsSync(join(film, "film.exhibit")) ? film : join(root, "films", film),
    p = compile(readFileSync(join(dir, "film.exhibit"), "utf8"), { files: texts(dir) });
  p.R.photos = new Files(dir);
  p.film.voice = recording(dir, voice);
  p.frame();
  return p;
};

// Counts how often each square has changed in the last second. After a change up by step, the next one goes down.
// counts(a, b) says whether a change between these two values matters.
class Changes {
  constructor(n, step, counts) {
    Object.assign(this, { step, counts, low: null, high: null, last: new Int8Array(n), sum: new Int16Array(n), second: [] });
  }
  add(now) {
    this.low ??= [...now];
    this.high ??= [...now];
    const turned = now.map((x, i) => {
      if (x.v < this.low[i].v) this.low[i] = x;
      if (x.v > this.high[i].v) this.high[i] = x;
      const up = x.v - this.low[i].v >= this.step && this.last[i] <= 0 && this.counts(this.low[i], x),
        down = this.high[i].v - x.v >= this.step && this.last[i] >= 0 && this.counts(x, this.high[i]);
      if (!up && !down) return 0;
      this.last[i] = up ? 1 : -1;
      this.low[i] = this.high[i] = x;
      return 1;
    });
    this.second.push(turned);
    turned.forEach((x, i) => (this.sum[i] += x));
    if (this.second.length > FPS) this.second.shift().forEach((x, i) => (this.sum[i] -= x));
    return this.sum;
  }
}
// The largest part of a field in which there were more than three flashes. Three and a half are seven changes.
function share(sum, down) {
  const wide = Math.ceil((341 * down) / 768),
    high = Math.ceil((256 * down) / 768);
  let most = 0;
  for (let y = 0; y + high <= down; y++)
    for (let x = 0; x + wide <= ACROSS; x++) {
      let n = 0;
      for (let j = y; j < y + high; j++) for (let i = x; i < x + wide; i++) if (sum[j * ACROSS + i] > 7) n++;
      most = Math.max(most, n);
    }
  return most / (wide * high);
}
const linear = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

// Draws the frames of a film from first to end, each a part of a frame later, as a list of [frame, share of light, share of red,
// changes in each square]. The last one is only given beyond the limit.
function measuring(film, voice) {
  const p = open(film, voice),
    [w, h] = p.R.sheet,
    down = Math.round((ACROSS * h) / w),
    [width, height] = [ACROSS * FINE, down * FINE],
    roll = picture(p, { width, height, at: 0, film: true, words: false });
  return (first, end, later) => {
    const light = new Changes(ACROSS * down, 0.1, (a) => a.v < 0.8),
      red = new Changes(ACROSS * down, 20, (a, b) => a.full || b.full),
      out = [];
    for (let f = Math.max(0, first - LEAD * FPS); f < end; f++) {
      const bytes = roll((f + later) / FPS).canvas.bytes(),
        colors = Array.from({ length: ACROSS * down }, () => [0, 0, 0]);
      for (let y = 0, k = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const c = colors[Math.floor(y / FINE) * ACROSS + Math.floor(x / FINE)];
          for (let i = 0; i < 3; i++) c[i] += linear[bytes[k++]] / FINE ** 2;
        }
      const a = light.add(colors.map(([r, g, b]) => ({ v: 0.2126 * r + 0.7152 * g + 0.0722 * b }))),
        b = red.add(colors.map(([r, g, b]) => ({ v: Math.max(0, (r - g - b) * 320), full: r + g + b > 0.001 && r / (r + g + b) >= 0.8 }))),
        [m, n] = [share(a, down), share(b, down)];
      if (f >= first) out.push([f + later, m, n, Math.max(m, n) > LIMIT ? [...a] : null]);
    }
    return out;
  };
}

// How much of a film flashes: { most: the largest share, stretches: those beyond the limit, as { from, to, most, red, map },
// scenes: [{ title, start, most }] }. The helpers are processes that draw its parts in turn.
export async function flashes(film, { voice, from = 0, to = Infinity, jobs = helpers() } = {}) {
  const p = open(film, voice),
    { shots, total } = p.film.plan,
    [first, end] = [Math.round(from * FPS), Math.floor(Math.min(to, total) * FPS)],
    frames = [];
  // Draws the frames of a list of stretches, as [first, end, later]
  const draw = async (stretches) => {
    const all = stretches.reduce((n, [from, to]) => n + to - from, 0),
      size = Math.min(PART * FPS, Math.max(FPS, Math.ceil(all / jobs))),
      parts = stretches.flatMap(([from, to, later]) => Array.from({ length: Math.ceil((to - from) / size) }, (_, i) => [from + i * size, Math.min(to, from + (i + 1) * size), later])),
      help = () =>
        new Promise((done, fail) => {
          const helper = fork(fileURLToPath(import.meta.url), voice ? [film, voice] : [film]),
            go = () => {
              const part = parts.shift();
              if (!part) return helper.disconnect(), done();
              helper.once("message", (drawn) => (frames.push(...drawn.map(([f, light, red, map]) => ({ t: f / FPS, most: Math.max(light, red), red: red > light, map }))), go()));
              helper.send(part);
            };
          helper.on("exit", (code) => code && fail(new Error(`${film}: a helper failed.`)));
          go();
        });
    await Promise.all(Array.from({ length: Math.min(jobs, parts.length) }, help));
    frames.sort((a, b) => a.t - b.t);
  };
  await draw([[first, end, 0]]);
  const near = [];
  for (const { t, most } of frames) {
    const f = Math.round(t * FPS);
    if (most < NEAR) continue;
    if (near.length && f - near.at(-1)[1] < FPS / 2) near.at(-1)[1] = f + 1;
    else near.push([f, f + 1]);
  }
  const wider = near.map(([from, to]) => [Math.max(first, from - 6), Math.min(end, to + 6)]);
  await draw(BETWEEN.flatMap((later) => wider.map((x) => [...x, later])));
  const stretches = [];
  for (const x of frames.filter((x) => x.most > LIMIT)) {
    const last = stretches.at(-1);
    // The second that was measured ends with this frame.
    if (last && x.t - last.to < 0.5) Object.assign(last, { to: x.t }, x.most > last.most ? { most: x.most, red: x.red, map: x.map } : {});
    else stretches.push({ from: Math.max(0, x.t - 1), to: x.t, most: x.most, red: x.red, map: x.map });
  }
  const scenes = p.film.scenes.map(({ title }, i) => ({ title, start: shots.find((s) => s.scene === i).start })),
    during = (i) => frames.filter((x) => x.t >= scenes[i].start && x.t < (scenes[i + 1]?.start ?? Infinity));
  return { most: Math.max(0, ...frames.map((x) => x.most)), stretches, scenes: scenes.map((s, i) => ({ ...s, most: Math.max(0, ...during(i).map((x) => x.most)) })) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = process.argv.slice(2);
  if (process.send) {
    // One of the helpers. Pictures this small don't need helpers of their own.
    Crew.prototype.hire = () => {};
    setPriority(Math.max(10, getPriority()));
    const measure = measuring(...words);
    process.on("message", (part) => process.send(measure(...part)));
  } else {
    const said = {};
    for (let i; (i = words.findIndex((w) => w.startsWith("--"))) >= 0; ) {
      const [name] = words.splice(i, 1),
        value = name === "--map" || words.splice(i, 1)[0];
      said[name.slice(2)] = ["--map", "--voice"].includes(name) ? value : +value;
    }
    const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`,
      percent = (x) => `${Math.round(100 * x)}%`;
    if (!words.length) {
      console.error("node tools/flash.mjs FILM… [--voice NAME] [--from S] [--to S] [--map] [--jobs N]");
      process.exit(2);
    }
    for (const film of words) {
      const { most, stretches, scenes } = await flashes(film, said);
      console.log(`${film}: at most ${percent(most)} flashes, and the limit is ${percent(LIMIT)}`);
      for (const s of stretches) {
        const scene = scenes.findLast((x) => x.start <= s.from + 0.9);
        console.log(`  ${clock(s.from)} to ${clock(s.to)}  ${percent(s.most).padStart(4)}${s.red ? " red" : ""}  ${scene?.title ?? ""}, ${(s.from - (scene?.start ?? 0)).toFixed(1)} s in`);
        if (said.map) for (let i = 0; i < s.map.length; i += ACROSS) console.log("    " + s.map.slice(i, i + ACROSS).map((n) => String(n || "·").padStart(3)).join(""));
      }
      if (stretches.length) process.exitCode = 1;
    }
  }
}
