// The films in films/: each one compiles, matches its recording, draws something in each scene, and has a current page.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { compile, flatten, claims } from "./help.mjs";
import { unmarked } from "../src/lang/captions.js";
import { FILMS } from "../src/site/films.js";

const folder = new URL("../films/", import.meta.url).pathname,
  ids = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name);
test("the list of films has all of them", () => assert.deepEqual(FILMS.map((f) => f.id).sort(), ids.sort()));
for (const id of ids)
  test(id, () => {
    const read = (name) => readFileSync(folder + id + "/" + name, "utf8"),
      src = read("film.exhibit"),
      voice = JSON.parse(read("voice.json")),
      page = JSON.parse(read("page.json"));
    assert.equal(page.stamp, createHash("sha256").update(src).update(read("voice.json")).digest("hex"), `run node tools/film.mjs ${id}`);
    for (const name of ["poster.webp", "scenes.webp"]) assert.ok(existsSync(folder + id + "/" + name), name);
    const p = compile(src.trimEnd());
    for (const name of p.images) assert.ok(existsSync(folder + id + "/" + name), `${name} is missing`);
    p.frame();
    const { film } = p;
    assert.deepEqual(film.shots.map((s) => unmarked(s.say?.raw ?? "")), voice.lines, "the sentences are those of the recording");
    film.voice = voice;
    film.plan = null;
    p.frame();
    for (const { title, from, to } of film.scenes) {
      const start = film.plan.shots[from].start,
        end = film.plan.shots[to - 1].start + film.plan.shots[to - 1].dur;
      let most = 0;
      for (const k of [0, 0.02, 0.3, 0.6, 0.95]) {
        p.R.clock = start + k * (end - start);
        const marks = flatten(p.frame());
        most = Math.max(most, marks.length);
        for (const m of marks) for (const q of m.pts ?? (m.p ? [m.p] : [])) assert.ok(q.every(Number.isFinite), `a mark at ${q} at ${p.R.clock} s`);
      }
      assert.ok(most, `nothing to see in “${title}”`);
    }
    for (const c of claims(src.trimEnd())) assert.ok(["proved", "held"].includes(c.status), c.say);
    for (const c of page.claims) assert.ok(c.note, `“${c.claim}” needs a note, because the page shows it`);
  });
