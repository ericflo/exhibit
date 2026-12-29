// Films: timing, movement and recordings.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { script } from "../src/lang/film.js";
import { VOICES } from "../src/site/catalog.js";
import { compile, flatten } from "./help.mjs";

const FILM = `film {
  "One two three."
  dot((0..1 in 2s on "two", 0))
  "And then four."
}`;
// The position of the dot, from 0 to 1.
const at = (p, t) => {
  p.R.clock = t;
  return flatten(p.frame()).find((m) => m.m === "dot" || m.p)?.p[0];
};

test("a picture moves when its word is said", () => {
  const p = compile(FILM);
  p.frame();
  const [one] = p.film.plan.shots;
  const from = one.times[1][0];
  assert.equal(at(p, from - 0.01), 0);
  assert.ok(Math.abs(at(p, from + 1) - 0.5) < 1e-9);
  assert.equal(at(p, from + 2), 1);
  assert.ok(p.film.plan.total > from + 2, "and has the time to finish, under the next words if need be");
});
test("a recording replaces the estimated timing", () => {
  const p = compile(FILM);
  p.frame();
  const guess = p.film.plan.shots[0].times[1][0];
  p.film.voice = { shots: [{ dur: 5, words: [[0.2, 0.4], [2.5, 2.9], [3, 3.5]] }, { dur: 2, words: [[0.2, 0.4], [0.5, 0.7], [0.8, 1]] }] };
  p.film.plan = null;
  assert.ok(guess < 1);
  assert.equal(at(p, 2.4), 0, "not before the word");
  assert.ok(Math.abs(at(p, 3.5) - 0.5) < 1e-9, "and then with it");
  assert.equal(at(p, 4.6), 1);
});
test("the recordings match the films", () => {
  const programs = Object.fromEntries(Object.entries(VOICES).map(([program, name]) => [name, program]));
  const names = readdirSync("src/voice").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  assert.deepEqual(names.sort(), Object.keys(programs).sort());
  for (const name of names) {
    const voice = JSON.parse(readFileSync(`src/voice/${name}.json`, "utf8"));
    assert.ok(existsSync(`src/voice/${name}.m4a`));
    const p = compile(readFileSync(`programs/${programs[name]}.exhibit`, "utf8"));
    p.frame();
    assert.deepEqual(script(p.film).map((s) => s.say), voice.lines, `${name}: the words that were recorded are the words in the program`);
    p.film.voice = voice;
    p.film.plan = null;
    p.frame();
    const { shots } = p.film.plan;
    shots.forEach((s, i) => {
      assert.equal(s.words.length, s.times.length, `${name}: every word has its moment`);
      const next = shots.findIndex((x, j) => j > i && x.shows);
      const gone = next < 0 ? p.film.plan.total : shots[next].start;
      for (const m of s.plays) assert.ok(m.from + m.dur <= gone + 1e-6, `${name}: shot ${i + 1} is still moving when it goes`);
    });
  }
});
