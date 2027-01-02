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
// comes near the limit, it is drawn again at three moments between the frames, and where it comes nearer, at four more. The largest
// share counts.
//
// Whether a square has changed depends on all that came before. So helpers draw the parts of a film at the same time, and then the
// changes are counted from its beginning on. With --from, this starts ten seconds earlier.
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
  // The other moments, as parts of a frame, and the share from which on they are drawn
  BETWEEN = [
    [0.08, [1 / 4, 1 / 2, 3 / 4]],
    [0.15, [1 / 8, 3 / 8, 5 / 8, 7 / 8]],
  ],
  PART = 6, // seconds that a helper draws at a time, or fewer if only a short stretch is asked for
  LEAD = 10,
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
    Object.assign(this, { step, counts, low: [], high: [], last: new Int8Array(n), sum: new Int16Array(n), second: [] });
  }
  copy() {
    const { low, high, last, sum, second } = this;
    return Object.assign(Object.create(Changes.prototype), this, { low: [...low], high: [...high], last: last.slice(), sum: sum.slice(), second: [...second] });
  }
  add(now) {
    const turned = now.map((x, i) => {
      if (!(x.v >= this.low[i]?.v)) this.low[i] = x;
      if (!(x.v <= this.high[i]?.v)) this.high[i] = x;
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

// What has changed in a film up to some frame
class Count {
  constructor(down) {
    const n = ACROSS * down;
    Object.assign(this, { down, light: new Changes(n, 0.1, (a) => a.v < 0.8), red: new Changes(n, 20, (a, b) => a.full || b.full) });
  }
  copy() {
    return Object.assign(new Count(this.down), { light: this.light.copy(), red: this.red.copy() });
  }
  // The next frame, as the colors of its squares. Gives the largest share that flashes, whether it is the red that does, and beyond the
  // limit also the changes in each square.
  add(colors) {
    const squares = Array.from({ length: ACROSS * this.down }, (_, i) => colors.subarray(3 * i, 3 * i + 3)),
      light = this.light.add(squares.map(([r, g, b]) => ({ v: 0.2126 * r + 0.7152 * g + 0.0722 * b }))),
      red = this.red.add(squares.map(([r, g, b]) => ({ v: Math.max(0, (r - g - b) * 320), full: r + g + b > 0.001 && r / (r + g + b) >= 0.8 }))),
      [m, n] = [share(light, this.down), share(red, this.down)];
    return { most: Math.max(m, n), red: n > m, map: Math.max(m, n) > LIMIT ? [...(n > m ? red : light)] : null };
  }
}

const rows = ([w, h]) => Math.round((ACROSS * h) / w);

// Draws the frames of a film from first to end, each a part of a frame later. Gives the mean color of each square.
function drawing(film, voice) {
  const p = open(film, voice),
    down = rows(p.R.sheet),
    size = 3 * ACROSS * down,
    roll = picture(p, { width: ACROSS * FINE, height: down * FINE, at: 0, film: true, words: false });
  return (first, end, later) => {
    const colors = new Float32Array((end - first) * size);
    for (let f = first; f < end; f++) {
      const bytes = roll((f + later) / FPS).canvas.bytes();
      for (let y = 0, k = 0; y < down * FINE; y++)
        for (let x = 0; x < ACROSS * FINE; x++) {
          const at = (f - first) * size + 3 * (Math.floor(y / FINE) * ACROSS + Math.floor(x / FINE));
          for (let i = 0; i < 3; i++) colors[at + i] += linear[bytes[k++]] / FINE ** 2;
        }
    }
    return colors;
  };
}

// Processes that draw parts of a film. ask(part) waits until one of them is free.
function crew(film, voice, jobs) {
  const all = Array.from({ length: jobs }, () => fork(fileURLToPath(import.meta.url), voice ? [film, voice] : [film], { serialization: "advanced" })),
    free = [...all],
    waiting = [];
  const ask = async (part) => {
    const helper = free.pop() ?? (await new Promise((go) => waiting.push(go))),
      drawn = await new Promise((done, fail) => {
        helper.once("message", done).once("exit", () => fail(new Error(`${film}: a helper failed.`)));
        helper.send(part);
      });
    helper.removeAllListeners("exit");
    if (waiting.length) waiting.shift()(helper);
    else free.push(helper);
    return drawn;
  };
  return { ask, leave: () => all.forEach((x) => x.disconnect()) };
}

// How much of a film flashes: { most: the largest share, stretches: those beyond the limit, as { from, to, most, red, map },
// scenes: [{ title, start, most }] }
export async function flashes(film, { voice, from = 0, to = Infinity, jobs = helpers() } = {}) {
  const p = open(film, voice),
    { shots, total } = p.film.plan,
    down = rows(p.R.sheet),
    [first, end] = [Math.round(from * FPS), Math.floor(Math.min(to, total) * FPS)],
    start = Math.max(0, first - LEAD * FPS),
    size = Math.min(PART * FPS, Math.max(FPS, Math.ceil((end - start) / jobs))),
    { ask, leave } = crew(film, voice, Math.min(jobs, Math.ceil((end - start) / size))),
    frames = [],
    befores = []; // what had changed before each second
  // Draws a stretch of frames and goes on counting from there
  const measure = async ([begin, end, later], count) => {
    const parts = await Promise.all(Array.from({ length: Math.ceil((end - begin) / size) }, (_, i) => ask([begin + i * size, Math.min(end, begin + (i + 1) * size), later]))),
      n = 3 * ACROSS * down;
    parts
      .flatMap((colors) => Array.from({ length: colors.length / n }, (_, i) => colors.subarray(i * n, (i + 1) * n)))
      .forEach((colors, i) => {
        if (!later && i % FPS === 0) befores.push(count.copy());
        const f = begin + i,
          found = count.add(colors);
        if (f >= first) frames.push({ f, t: (f + later) / FPS, ...found });
      });
  };
  await measure([start, end, 0], new Count(down));
  for (const [least, moments] of BETWEEN) {
    const near = [];
    for (const { f, most } of frames.sort((a, b) => a.t - b.t)) {
      if (most < least) continue;
      if (near.at(-1)?.[1] > f - FPS) near.at(-1)[1] = f + 1;
      else near.push([f, f + 1]);
    }
    // What counts in a frame are the changes of the second before it, so this begins at least a second earlier.
    await Promise.all(
      near.flatMap(([from, to]) => {
        const second = Math.max(0, Math.floor((from - start) / FPS) - 1);
        return moments.map((later) => measure([start + second * FPS, Math.min(end, to + 6), later], befores[second].copy()));
      }),
    );
  }
  leave();
  frames.sort((a, b) => a.t - b.t);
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
    const draw = drawing(...words);
    process.on("message", (part) => process.send(draw(...part)));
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
