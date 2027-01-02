// Prepares a film for its page, by running it: a poster, a sheet with one picture for each scene, a card that other sites
// show beside a link, and page.json with the transcript, the claims and their results, the checksum of the sound, and how much
// of the picture flashes at most. That last one takes a few minutes for each narrator, so it is only measured again if the film or
// the recording has changed.
//   node tools/film.mjs NAME…        Without a name it does all films. It needs ImageMagick for WebP.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { aloud } from "../src/lang/film.js";
import { compile } from "../src/lang/program.js";
import { prove } from "../src/lang/prove.js";
import { bounds, flatten } from "../src/lang/run.js";
import { Canvas } from "../src/node/canvas.js";
import { Files, texts } from "../src/node/photos.js";
import { picture } from "../src/node/picture.js";
import { png } from "../src/node/png.js";
import { staged } from "../src/stage/draw.js";
import { uses } from "../src/stage/needs.js";
import { FILMS } from "../src/site/films.js";
import { flashes, recording } from "./flash.mjs";

const WIDE = 1080, // the width of a poster
  SMALL = 360; // and of a scene
const sha = (...data) => data.reduce((h, d) => h.update(d), createHash("sha256")).digest("hex");
// The checksum of everything that a film is made of, apart from its images. If it isn't the one in page.json, the pages are out of
// date.
export const stamp = (id, { texts } = open(id)) => sha(...["film.exhibit", "voice.json", ...texts].map((f) => readFileSync(`films/${id}/${f}`)));
// Gives a PNG to ImageMagick
const magick = (input, ...args) => {
  const { error, status, stderr } = spawnSync("magick", ["png:-", ...args], { input });
  if (status !== 0) throw new Error(String(error ?? stderr));
};
// Writes a picture, with less quality if it has more than most bytes. That happens where fine lines or a grain cover all of it.
const webp = (canvas, file, quality, most, less) => {
  magick(png(canvas.width, canvas.height, canvas.bytes()), "-quality", String(quality), "-define", "webp:method=6", file);
  if (statSync(file).size > most) webp(canvas, file, less);
};
// The narrators who have recorded a film, apart from the one that it was made with
export const others = (id) => (existsSync(`films/${id}/voices`) ? readdirSync(`films/${id}/voices`).map((f) => f.replace(".json", "")).sort() : []);
// Opens a film with the recording that it was made with, with that of another narrator, or without one (false).
export function open(id, voice) {
  const dir = `films/${id}/`,
    p = compile(readFileSync(dir + "film.exhibit", "utf8"), { files: texts(dir) });
  p.R.photos = new Files(dir);
  if (voice !== false) p.film.voice = recording(dir, voice);
  p.frame();
  return p;
}
// JSON with each list and each object on one line if it is short
export function neat(x, left = "") {
  const flat = JSON.stringify(x);
  if (typeof x !== "object" || !x || left.length + flat.length < 110) return flat;
  const inner = left + " ",
    parts = Array.isArray(x) ? x.map((y) => neat(y, inner)) : Object.entries(x).map(([k, y]) => `${JSON.stringify(k)}: ${neat(y, inner)}`),
    [open, close] = Array.isArray(x) ? "[]" : "{}";
  return `${open}\n${inner}${parts.join(`,\n${inner}`)}\n${left}${close}`;
}
const hex = (c) => "#" + c.slice(0, 3).map((x) => Math.round(255 * Math.min(1, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
const round = (x) => +x.toFixed(2),
  clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// The button that plays the film takes the place of the caption: the emptiest part of the poster near it, in the color of the
// paper or the ink that stands out more there. at is a share of the height.
const lit = ([r, g, b]) => [r, g, b].map((x) => (x > 10 ? ((x / 255 + 0.055) / 1.055) ** 2.4 : x / 3295)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0.05);
function button(canvas, near, colors) {
  const { width: w, height: h } = canvas,
    bytes = canvas.bytes(),
    half = 0.07 * w;
  let best = null;
  for (let k = -2; k <= 6; k++) {
    const y = Math.min((near + k / 100) * h, h - 1.2 * half),
      sum = [0, 0, 0];
    let squares = 0,
      n = 0;
    for (let j = Math.round(y - 1.2 * half); j < y + half; j += 3)
      for (let x = Math.round(0.28 * w); x < 0.72 * w; x += 3, n++)
        for (let c = 0; c < 3; c++) {
          const v = bytes[3 * (j * w + x) + c];
          sum[c] += v;
          squares += v * v;
        }
    const mean = sum.map((s) => s / n),
      cost = Math.sqrt(squares / n - mean.reduce((s, x) => s + x * x, 0)) + 2 * Math.abs(k);
    if (!best || cost < best.cost) best = { cost, mean, at: round(y / h) };
  }
  const apart = colors.map((c) => {
    const [a, b] = [lit(best.mean), lit([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))];
    return Math.max(a, b) / Math.min(a, b);
  });
  return { at: best.at, on: apart[0] > apart[1] ? "paper" : "ink" };
}

// Runs a film from start to end, with each of its recordings and without one, as the playground does when its narration has been
// changed. The result says when each image and each shader is used for the first and for the last time, and how large the images are.
const STEP = 0.1;
export function rehearse(id) {
  const needs = new Map();
  for (const voice of [undefined, ...others(id), false]) {
    const p = open(id, voice);
    const faults = new Map(),
      { photos } = p.R;
    for (let t = 0, was = 0; t < p.film.plan.total; was = t, t += p.film.voice ? STEP : 0.25) {
      p.R.clock = t;
      try {
        const marks = flatten(p.frame());
        if (p.film.voice)
          for (const x of uses(marks, photos)) {
            const [from, to] = needs.get(x) ?? [was, 0];
            needs.set(x, [Math.min(from, was), Math.max(to, t + STEP)]);
          }
      } catch (e) {
        if (!e.span) throw e;
        const line = p.src.slice(0, e.span[0]).split("\n").length;
        if (!faults.has(line)) faults.set(line, `${t} s, line ${line}: ${e.message}`);
      }
    }
    if (faults.size) console.error(`${id} stops ${voice === false ? "without its recording" : `with the recording of ${voice ?? "its narrator"}`}.\n  ${[...faults.values()].join("\n  ")}`);
  }
  const { photos } = open(id).R;
  return [...needs].map(([x, [from, to]]) => {
    const photo = typeof x === "string" && photos.get(x);
    return [Math.floor(100 * from) / 100, Math.ceil(100 * to) / 100, x, ...(photo ? [photo.w, photo.h] : [])];
  }).sort((a, b) => a[0] - b[0]);
}

// The title, a few sentences about the film, and its poster on the right. The words are as large as there is room for.
function card(id, { title, line }, [paper, ink], [w, h], time) {
  const text = (s) => JSON.stringify(s).replaceAll("{", "\\{");
  const p = compile(`frame(1200, 630); paper(${paper}, ${ink})
room = ${1108 - Math.round((630 * w) / h)}
fits(texts) = texts.where(t => t.width <= room)
titles = fits([${text(title)}.size(s).bold for s in 104..84 by -2])
title = if |titles| > 0 then titles[1] else ${text(title)}.wrap(13).size(82).bold.leading(1.02).align(0)
about(s) = last(fits([${text(line)}.wrap(n).size(s).leading(1.34).align(0) for n in 16..50]))
line = [about(s) for s in 36..24 by -1].where(t => t.height <= 428 - title.height)[1]
title.at(-552 + title.width / 2, 262 - title.height / 2)
line.at(-552 + line.width / 2, 228 - title.height - line.height / 2)
"Exhibit".size(40).bold.rightOf((-552, -262))
"${clock(time)}".size(34).rightOf((-382, -263)).fade(0.7)`);
  const { canvas } = picture(p, { width: 1200, height: 630, at: 0 });
  magick(png(1200, 630, canvas.bytes()), "(", `films/${id}/poster.webp`, "-resize", "x630", ")", "-gravity", "East", "-composite", "-quality", "86", `films/${id}/card.jpg`);
}

async function make(film) {
  const { id, poster, stills = {} } = film;
  const began = performance.now(),
    p = open(id),
    { plan, scenes } = p.film,
    [w, h] = p.R.sheet,
    tall = (width) => Math.round((width * h) / w);
  // The colors of the paper and the ink at a moment
  const look = (at) => {
    p.R.clock = at;
    const { theme } = staged(flatten(p.frame()), { paper: [1, 1, 1, 1], ink: [0, 0, 0, 1] });
    return [hex(theme.paper), hex(theme.ink)];
  };
  // The pictures are made without captions. This is where the caption of the poster was, or where the captions usually are.
  const captions = new Set(),
    { R } = p,
    make = R.captions,
    place = (t) => {
      R.clock = t;
      const marks = flatten(p.frame()),
        at = bounds(marks.filter((m) => m.m === "text" && captions.has(m.i))),
        [, low, , high] = staged(marks, { paper: [1, 1, 1, 1], ink: [0, 0, 0, 1] }).view;
      return at ? [round((high - (at[1] + at[3]) / 2) / (high - low))] : [];
    };
  R.captions = (i, ...x) => (captions.add(i), make.call(R, i, ...x));
  const [here] = place(poster),
    usual = Array.from({ length: 60 }, (_, k) => place(((k + 0.5) / 60) * plan.total)).flat().sort((a, b) => a - b);
  R.captions = make;
  R.wordless = true;
  // The picture of a scene is from the end of a sentence, when everything has come: the one nearest to three quarters of it.
  const calm = (from, to) => {
    const goal = from + 0.75 * (to - from),
      ends = plan.shots.map((s) => s.start + s.dur - 0.1).filter((t) => from < t && t < to);
    return round(ends.reduce((a, b) => (Math.abs(b - goal) < Math.abs(a - goal) ? b : a)));
  };
  const parts = scenes.map((s, i) => {
    const shots = plan.shots.slice(s.from, s.to),
      from = shots[0].start,
      to = shots.at(-1).start + shots.at(-1).dur;
    return {
      title: s.title,
      from: round(from),
      to: round(to),
      still: stills[i + 1] ?? calm(from, to),
      said: shots.filter((x) => x.words.length).map((x) => [round(x.start + (x.times[0]?.[0] ?? 0)), aloud(p, x.i)]),
    };
  });
  parts.forEach(({ title, from, still }, i) => {
    if (still < from || still > (parts[i + 1]?.from ?? plan.total)) throw new Error(`${id}: the scene “${title}” isn’t on screen at ${still} s.`);
  });
  const colors = look(poster);
  const still = (wide, at) => picture(p, { width: wide, height: tall(wide), at, words: false, sharp: true }).canvas,
    canvas = still(WIDE, poster);
  webp(canvas, `films/${id}/poster.webp`, 84, 2e5, 70);
  card(id, film, colors, [w, h], round(plan.total));
  // In two columns, because a WebP picture can't have more than 16,383 rows of pixels
  const strip = new Canvas(2 * SMALL, tall(SMALL) * Math.ceil(parts.length / 2), [1, 1, 1]);
  parts.forEach((s, i) => strip.copy(still(SMALL, s.still), (i % 2) * SMALL, (i >> 1) * tall(SMALL)));
  webp(strip, `films/${id}/scenes.webp`, 80, 8e5, 60);
  const { src } = p,
    claims = [...prove(compile(src, { files: p.files }))].map(([k, { status, say }]) => {
      const { span, note } = p.keeps.get(k);
      return { claim: src.slice(...span).replace(/^keep\s+/, "").replace(/,\s*"[^"]*"$/, ""), note: typeof note === "string" ? note : null, status, say };
    });
  const file = `films/${id}/page.json`,
    last = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {},
    same = last.stamp === stamp(id, p),
    soundOf = (media, last) => (existsSync(media) ? { sha256: sha(readFileSync(media)), bytes: statSync(media).size } : last),
    flash = async (last, voice) => last ?? Math.ceil(100 * (await flashes(id, { voice })).most) / 100,
    voices = {};
  for (const voice of others(id)) {
    const was = last.voices?.[voice],
      stamp = sha(readFileSync(`films/${id}/voices/${voice}.json`));
    voices[voice] = { stamp, sound: soundOf(`media/${id}.${voice}.m4a`, was?.sound), flash: await flash(same && was?.stamp === stamp ? was.flash : null, voice) };
  }
  const page = { stamp: stamp(id, p), sound: soundOf(`media/${id}.m4a`, last.sound), voices, size: [w, h], total: round(plan.total), lines: src.trimEnd().split("\n").length, poster: { at: poster, colors, button: button(canvas, here ?? usual[usual.length >> 1] ?? 0.5, colors) }, flash: await flash(same ? last.flash : null), scenes: parts, claims, faces: p.faces, needs: rehearse(id) };
  writeFileSync(file, neat(page) + "\n");
  console.log(`${id}: ${parts.length} scenes, ${claims.length} claims, at most ${Math.round(100 * Math.max(page.flash, ...Object.values(voices).map((v) => v.flash)))}% flashes, ${((performance.now() - began) / 1000).toFixed(1)} s`);
}
if (process.argv[1].endsWith("film.mjs")) {
  const names = process.argv.slice(2);
  if (spawnSync("magick", ["-version"]).error) {
    console.error("This needs ImageMagick. Its program magick can’t be started.");
    process.exit(1);
  }
  for (const f of FILMS) if (!names.length || names.includes(f.id)) await make(f);
}
