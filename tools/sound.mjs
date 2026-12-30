// Gets the recordings of the films from the site, because they are too large for this repository.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname,
  site = process.argv[2] ?? "https://exhibitlang.com",
  hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
mkdirSync(root + "media", { recursive: true });
const films = readdirSync(root + "films", { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name);
await Promise.all(
  films.map(async (id) => {
    const { sha256 } = JSON.parse(readFileSync(`${root}films/${id}/page.json`, "utf8")).sound,
      file = `${root}media/${id}.m4a`;
    if (existsSync(file) && hash(readFileSync(file)) === sha256) return console.log(`${id}: already there`);
    const answer = await fetch(`${site}/films/${id}/sound.m4a`);
    if (!answer.ok) return console.error(`${id}: ${answer.status} ${answer.statusText}`), (process.exitCode = 1);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (hash(bytes) !== sha256) return console.error(`${id}: the site has another recording than this version of the film`), (process.exitCode = 1);
    writeFileSync(file, bytes);
    console.log(`${id}: ${(bytes.length / 1e6).toFixed(1)} MB`);
  }),
);
