// Prepares a film for its page, by running it: a poster, a strip with one picture for each scene, a card that other sites
// show beside a link, and page.json with the transcript, the claims and their results, and the checksum of the sound.
//   node tools/film.mjs NAME…        Without a name it does all films. It needs ImageMagick for WebP.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { aloud } from "../src/lang/film.js";
import { compile } from "../src/lang/program.js";
import { prove } from "../src/lang/prove.js";
import { flatten } from "../src/lang/run.js";
import { Canvas } from "../src/node/canvas.js";
import { Files } from "../src/node/photos.js";
import { picture } from "../src/node/picture.js";
import { png } from "../src/node/png.js";
import { staged } from "../src/stage/draw.js";
import { FILMS } from "../src/site/films.js";

const WIDE = 1080, // the width of a poster
  SMALL = 360; // and of a scene
const sha = (...data) => data.reduce((h, d) => h.update(d), createHash("sha256")).digest("hex");
// The checksum of everything that a film is made of. If it isn't the one in page.json, the pages are out of date.
export const stamp = (id) => sha(...["film.exhibit", "voice.json"].map((f) => readFileSync(`films/${id}/${f}`)));
const webp = (canvas, file, quality) => {
  const { status, stderr } = spawnSync("magick", ["png:-", "-quality", String(quality), "-define", "webp:method=6", file], { input: png(canvas.width, canvas.height, canvas.bytes()) });
  if (status) throw new Error(String(stderr));
};
export function open(id) {
  const dir = `films/${id}/`,
    p = compile(readFileSync(dir + "film.exhibit", "utf8"));
  p.R.photos = new Files(dir);
  p.film.voice = JSON.parse(readFileSync(dir + "voice.json", "utf8"));
  p.frame();
  return p;
}
const hex = (c) => "#" + c.slice(0, 3).map((x) => Math.round(255 * Math.min(1, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
const round = (x) => +x.toFixed(2),
  clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// The title, a sentence about the film, and its poster on the right
function card(id, { title, line }, [paper, ink], [w, h], time) {
  const text = (s) => JSON.stringify(s).replaceAll("{", "\\{"),
    long = title.length > 12;
  const p = compile(`frame(1200, 630); paper(${paper}, ${ink})
a = ${text(title)}.wrap(${long ? 13 : 20}).size(${long ? 82 : 104}).bold.leading(1.02).align(0)
b = ${text(line)}.wrap(${w * 5 > h * 4 ? 26 : 32}).size(34).leading(1.34).align(0)
a.at(-552 + a.width / 2, 262 - a.height / 2)
b.at(-552 + b.width / 2, 228 - a.height - b.height / 2)
"Exhibit".size(40).bold.rightOf((-552, -262))
"${clock(time)}".size(34).rightOf((-382, -263)).fade(0.7)`);
  const { canvas } = picture(p, { width: 1200, height: 630, at: 0 }),
    { status, stderr } = spawnSync("magick", ["png:-", "(", `films/${id}/poster.webp`, "-resize", "x630", ")", "-gravity", "East", "-composite", "-quality", "86", `films/${id}/card.jpg`], { input: png(1200, 630, canvas.bytes()) });
  if (status) throw new Error(String(stderr));
}

function make(film) {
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
  const parts = scenes.map((s, i) => {
    const shots = plan.shots.slice(s.from, s.to),
      from = shots[0].start,
      to = shots.at(-1).start + shots.at(-1).dur;
    return {
      title: s.title,
      from: round(from),
      to: round(to),
      // Its picture is taken late, when most of the scene is there, but before it goes.
      still: stills[i + 1] ?? round(from + 0.72 * (to - from)),
      said: shots.filter((x) => x.say).map((x) => [round(x.start + (x.times[0]?.[0] ?? 0)), aloud(p, x.i)]),
    };
  });
  const colors = look(poster);
  webp(picture(p, { width: WIDE, height: tall(WIDE), at: poster, words: false }).canvas, `films/${id}/poster.webp`, 84);
  card(id, film, colors, [w, h], plan.total);
  const strip = new Canvas(SMALL, tall(SMALL) * parts.length, [1, 1, 1]);
  parts.forEach((s, i) => strip.copy(picture(p, { width: SMALL, height: tall(SMALL), at: s.still, words: false }).canvas, 0, i * tall(SMALL)));
  webp(strip, `films/${id}/scenes.webp`, 80);
  const { src } = p,
    claims = [...prove(compile(src))].map(([k, { status, say }]) => {
      const { span, note } = p.keeps.get(k);
      return { claim: src.slice(...span).replace(/^keep\s+/, "").replace(/,\s*"[^"]*"$/, ""), note: typeof note === "string" ? note : null, status, say };
    });
  const media = `media/${id}.m4a`,
    sound = existsSync(media) ? { sha256: sha(readFileSync(media)), bytes: readFileSync(media).length } : JSON.parse(readFileSync(`films/${id}/page.json`, "utf8")).sound;
  const page = { stamp: stamp(id), sound, size: [w, h], total: round(plan.total), lines: src.trimEnd().split("\n").length, poster: { at: poster, colors }, scenes: parts, claims };
  writeFileSync(`films/${id}/page.json`, JSON.stringify(page, null, 1) + "\n");
  console.log(`${id}: ${parts.length} scenes, ${claims.length} claims, ${((performance.now() - began) / 1000).toFixed(1)} s`);
}
if (process.argv[1].endsWith("film.mjs")) {
  const names = process.argv.slice(2);
  for (const f of FILMS) if (!names.length || names.includes(f.id)) make(f);
}
