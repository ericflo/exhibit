// Gets the recordings of the films from the site, because they are too large for this repository: about 500 MB, for all narrators.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname,
  site = process.argv[2] ?? "https://exhibitlang.com",
  hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
mkdirSync(root + "media", { recursive: true });
const films = readdirSync(root + "films", { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name);
// A recording for each narrator: its name in media/, where the site has it, and its checksum
const recordings = films.flatMap((id) => {
  const { sound, voices = {} } = JSON.parse(readFileSync(`${root}films/${id}/page.json`, "utf8"));
  return [[id, `${id}/sound`, sound], ...Object.entries(voices).map(([voice, { sound }]) => [`${id}.${voice}`, `${id}/voices/${voice}`, sound])];
});
async function load([name, path, { sha256 }]) {
  const file = `${root}media/${name}.m4a`;
  if (existsSync(file) && hash(readFileSync(file)) === sha256) return console.log(`${name}: already there`);
  const answer = await fetch(`${site}/films/${path}.m4a`);
  if (!answer.ok) return console.error(`${name}: ${answer.status} ${answer.statusText}`), (process.exitCode = 1);
  const bytes = Buffer.from(await answer.arrayBuffer());
  if (hash(bytes) !== sha256) return console.error(`${name}: the site has another recording than this version of the film`), (process.exitCode = 1);
  writeFileSync(file, bytes);
  console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB`);
}
// Eight at a time
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let next; (next = recordings.shift()); ) await load(next);
  }),
);
