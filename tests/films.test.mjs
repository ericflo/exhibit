// The films in films/: each one compiles, matches its recording, draws something in each scene, and has a current page.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { claims, compile, difference, flatten, forgetful, fresh, frozen } from "./help.mjs";
import { fitted, spoken } from "../src/lang/film.js";
import { pack } from "../src/lang/program.js";
import { texts } from "../src/node/photos.js";
import { FILMS, VOICES } from "../src/site/films.js";
import { Needs, uses } from "../src/stage/needs.js";
import { LIMIT } from "../tools/flash.mjs";

const folder = new URL("../films/", import.meta.url).pathname,
  ids = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name);
// The width and height that an image file begins with
function sizeOf(file) {
  const b = readFileSync(file);
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff) {
    let i = 2;
    while (b[i + 1] < 0xc0 || b[i + 1] > 0xc3) i += 2 + b.readUInt16BE(i + 2);
    return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === "VP8L") return [0, 14].map((n) => ((b.readUInt32LE(21) >> n) & 0x3fff) + 1);
  return [26, 28].map((n) => b.readUInt16LE(n) & 0x3fff);
}
test("the list of films has all of them", () => assert.deepEqual(FILMS.map((f) => f.id).sort(), ids.sort()));
for (const id of ids)
  test(id, () => {
    const read = (name) => readFileSync(folder + id + "/" + name, "utf8"),
      src = read("film.exhibit"),
      voice = JSON.parse(read("voice.json")),
      page = JSON.parse(read("page.json"));
    const others = Object.keys(page.voices);
    assert.deepEqual(others, existsSync(folder + id + "/voices") ? readdirSync(folder + id + "/voices").map((f) => f.replace(".json", "")).sort() : []);
    for (const v of [FILMS.find((f) => f.id === id).voice, ...others]) assert.ok(VOICES[v], `the site has no narrator with the name ${v}`);
    const calm = (x) => typeof x === "number" && x <= LIMIT;
    assert.ok(calm(page.flash), `${100 * page.flash}% of the picture flash: node tools/flash.mjs ${id}`);
    for (const v of others) assert.ok(calm(page.voices[v].flash), `${100 * page.voices[v].flash}% of the picture flash: node tools/flash.mjs ${id} --voice ${v}`);
    for (const name of ["poster.webp", "scenes.webp"]) assert.ok(existsSync(folder + id + "/" + name), name);
    const files = texts(folder + id),
      p = compile(src.trimEnd(), { files }),
      // On its page, the film was compiled by the build. This one keeps no pictures, and it has to show the same.
      packed = forgetful(compile(p.src, { files, made: pack(p) })),
      sizes = new Map(page.needs.filter((x) => x[3]).map(([, , file, w, h]) => [file, { w, h }])),
      photos = (p.R.photos = packed.R.photos = { count: 0, get: (file) => sizes.get(file) });
    assert.equal(page.stamp, [src, ...["voice.json", ...p.texts].map(read)].reduce((h, x) => h.update(x), createHash("sha256")).digest("hex"), `run node tools/film.mjs ${id}`);
    for (const name of p.images) assert.ok(existsSync(folder + id + "/" + name), `${name} is missing`);
    // While its files aren't there yet, it says which one it waits for.
    if (p.texts.length) assert.throws(() => compile(p.src, { files: () => undefined }), ({ waits }) => p.texts.includes(waits));
    p.frame();
    const { film } = p;
    assert.ok(fitted(film, voice), "the words are those of the recording");
    for (const q of [p, packed]) (q.film.voice = voice), (q.film.plan = null), q.frame();
    // What the page loads, and when
    assert.deepEqual(page.faces, p.faces);
    for (const [file, { w, h }] of sizes) assert.deepEqual(sizeOf(folder + id + "/" + file), [w, h], file);
    // The other narrators say the same words at their own pace.
    for (const v of others) {
      const other = JSON.parse(read(`voices/${v}.json`)),
        words = spoken(other);
      assert.equal(page.voices[v].stamp, createHash("sha256").update(read(`voices/${v}.json`)).digest("hex"), `run node tools/film.mjs ${id}`);
      assert.ok(fitted(film, other), `the words of ${v} are those of the film`);
      (p.film.voice = other), (p.film.plan = null), p.frame();
      const { total } = p.film.plan;
      // A recording that was rounded to thousandths of a second can have a word that begins that much too early.
      for (const [i, [a, b]] of words.entries()) assert.ok(a < b && a >= (words[i - 1]?.[1] ?? 0) - 0.002 && b < total, `${v} says word ${i} from ${a} to ${b} s`);
      for (let t = 0.5; t < total; t += 3) {
        p.R.clock = t;
        for (const x of uses(flatten(p.frame()), photos)) assert.ok(page.needs.some(([from, to, y]) => x === y && from <= t && t <= to), `${v}: ${x} isn’t in the list for ${t} s`);
      }
    }
    (p.film.voice = voice), (p.film.plan = null), p.frame();
    for (const { title, from, to } of film.scenes) {
      const start = film.plan.shots[from].start,
        end = film.plan.shots[to - 1].start + film.plan.shots[to - 1].dur;
      let most = 0;
      for (const k of [0, 0.02, 0.025, 0.3, 0.6, 0.605, 0.95]) {
        p.R.clock = packed.R.clock = start + k * (end - start);
        // Some of these marks come back in later frames, and nothing may have written to them by then.
        const marks = frozen(flatten(p.frame()));
        assert.equal(difference(flatten(fresh(packed.frame())), marks), null, `${p.R.clock} s`);
        for (const x of uses(marks, photos)) assert.ok(page.needs.some(([from, to, y]) => x === y && from <= p.R.clock && p.R.clock <= to), `${x} isn’t in the list for ${p.R.clock} s`);
        most = Math.max(most, marks.length);
        for (const m of marks) for (const q of m.pts ?? (m.p ? [m.p] : [])) assert.ok(q.every(Number.isFinite), `a mark at ${q} at ${p.R.clock} s`);
      }
      assert.ok(most, `nothing to see in “${title}”`);
    }
    // Nothing of this has checked the program again. That happens when somebody asks about its code.
    assert.equal(packed.checked, false);
    assert.equal(packed.names.size, p.names.size);
    for (const c of claims(src.trimEnd(), { files })) assert.ok(["proved", "held"].includes(c.status), c.say);
    for (const c of page.claims) assert.ok(c.note, `“${c.claim}” needs a note, because the page shows it`);
  });

// What a film needs, with images that arrive when the test says so
function needs(list, beside) {
  const all = new Map(),
    ready = new Set(),
    asked = [];
  const photos = { all, load: (x) => (asked.push(x), all.set(x, null)) },
    n = new Needs(list, photos, (id) => (asked.push(id), { ready: () => !beside || ready.has(id) }), beside);
  return { n, asked, come: (x) => (typeof x === "string" ? all.set(x, {}) : ready.add(x)) };
}
test("a film asks for its images in the order in which it needs them, a few at a time", () => {
  const { n, asked, come } = needs([[20, 22, "f"], [0, 5, "a"], [1, 5, "b"], [2, 5, "c"], [3, 5, "d"], [9, 30, "e"]], true);
  n.load(0);
  assert.deepEqual(asked, ["a", "b", "c", "d"]);
  assert.deepEqual([n.lacks(0), n.lacks(8)], [true, false]);
  come("a"), come("c");
  n.load(0);
  assert.deepEqual(asked.slice(4), ["e", "f"]);
  assert.deepEqual([n.lacks(0), n.lacks(1.5), n.lacks(10, 12)], [false, true, true]);
  // Those that the film has passed come last.
  const later = needs([[0, 5, "a"], [1, 5, "b"], [2, 5, "c"], [3, 5, "d"], [9, 30, "e"], [20, 22, "f"]], true);
  later.n.load(8);
  assert.deepEqual(later.asked, ["e", "f", "a", "b"]);
});
test("while a film plays, the shaders of later scenes are compiled one by one", () => {
  const { n, asked, come } = needs([[0, 9, 0], [2, 9, 1], [30, 40, 2], [50, 60, 3]], true);
  n.load(1, true);
  assert.deepEqual(asked, [0, 1]);
  come(0), come(1);
  n.load(1, true);
  assert.deepEqual(asked, [0, 1, 2]);
  n.load(1, true);
  assert.deepEqual(asked, [0, 1, 2]);
  n.load(1);
  assert.deepEqual(asked, [0, 1, 2, 3]);
});
test("where the page has to wait for a shader, a film needs all of them before it starts", () => {
  const { n, asked } = needs([[0, 9, 0], [30, 40, 1], [50, 60, "late"]], false);
  assert.equal(n.lacks(0), true);
  n.load(0);
  assert.deepEqual(asked, ["late", 0, 1]);
  assert.equal(n.lacks(0), false);
});
