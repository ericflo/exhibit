// Films: timing, movement and recordings.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { LEAD, fitted, meet, schedule, spoken } from "../src/lang/film.js";
import { score } from "../src/node/score.js";
import { aim, between, relay } from "../src/ui/relay.js";
import { VOICES } from "../src/site/catalog.js";
import { Cinema } from "../src/ui/cinema.js";
import { claims, compile, film, flatten, near } from "./help.mjs";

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
  const from = one.times[1][0] - LEAD;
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
  assert.equal(at(p, 2.5 - LEAD), 0, "not before the word");
  assert.ok(Math.abs(at(p, 3.5 - LEAD) - 0.5) < 1e-9, "and then with it");
  assert.equal(at(p, 4.6), 1);
});
// Three sentences, each with more or fewer things than the one before
const ROWS = (pause = "1s", size = 0.4) => `frame(12, 9)
film {
  size = 0.1
  "One two three."
    row(3, size)
  "Four five six."
    size = ${size}
    row(5, size) until end
  pause ${pause}
  "Seven *eight* nine."
    row(4, size).at(0, -1) on "eight"
    "{said}".at(0, 2)
}
row(n, size) = circle(size).at(k, 0) for k in 1..n every 0.1s by pop`;
test("a film that has looked at its sentences before shows the same, and doesn’t have to look at other moments", () => {
  const [now, before] = [film(ROWS()), film(ROWS())],
    { p, plan } = before;
  for (const _ of p.ahead());
  p.there = () => assert.fail("It looked at another moment.");
  for (const { start, dur } of plan.shots)
    for (const t of [0.01, 0.1, 0.3, 0.8, dur - 0.01]) {
      const [a, b] = [now, before].map(({ look }) => look(start + t).map((m) => [m.m, m.p, m.r, m.s, m.alpha].flat()));
      assert.equal(a.length, b.length);
      a.forEach((m, i) => m.forEach((v, k) => assert.ok(v === b[i][k] || near(v, b[i][k], 1e-7), `${start + t}: ${m} and ${b[i]}`)));
    }
});
test("another number in a program changes the times of a film, and its sentences stay in their places", () => {
  const f = film(ROWS("1s")),
    want = film(ROWS("12.5s", 0.25)),
    said = ({ p }) => p.film.shots.map(({ say }) => p.src.slice(...say.span));
  f.look(1);
  assert.ok(f.p.retune(want.p.src));
  const times = ({ p }) => (p.frame(), p.film.plan.shots.map(({ start, dur }) => [start, dur]));
  assert.deepEqual(times(f), times(want));
  assert.deepEqual(said(f), said(want));
  const t = want.start(1) + 1.5;
  for (const { look } of [f, want]) assert.deepEqual(look(t).filter((m) => m.m === "circle").map((m) => m.r), Array(5).fill(0.25));
});
test("claims beside a film are tested while it plays", () => {
  const film = 'film { "Hello there." circle(k) }';
  const [text, inside, wrong, loop, over] = claims(`k = 0..1 in 2s on "there"
a = (name: "A", v: [1, 2])
keep "{floor(1089 / 60)}" == "18"
keep a.v[2] == 2
keep last([3, 1, 2].sort) == 4
keep k * n <= 4 for n in 1..4
keep k < 1
${film}`);
  for (const c of [text, inside, loop]) assert.ok(["proved", "held"].includes(c.status), c.say);
  for (const c of [wrong, over]) assert.equal(c.status, "broken", c.say);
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
    assert.ok(fitted(p.film, voice), `${name}: the words that were recorded are the words in the program`);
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
// "One two three." and "And then four." were recorded, with a second for each word and half a second after each sentence.
const TAPE = { lines: ["One two three.", "And then four."], shots: [0, 1].map(() => ({ words: [0, 1, 2].map((k) => [k + 0.2, k + 0.8]), dur: 3.5 })) };
const filmed = (lines) => {
  const p = compile(`film {\n${lines}\n}`);
  p.frame();
  return p.film;
};
test("a recording fits however its sentences are divided", () => {
  const whole = fitted(filmed('"One two three."\ncircle(1)\n"And then four."'), TAPE);
  assert.deepEqual(whole.shots.map((s) => s.dur), [3.5, 3.5]);
  // The second phrase begins just before its first word, and the words keep their times.
  const { shots } = fitted(filmed('"One"\ncircle(1)\n"two three."\nrect(1, 1)\n"And then four."'), TAPE);
  const from = 1.2 - LEAD;
  assert.deepEqual(shots.map((s) => s.words.length), [1, 2, 3]);
  for (const [a, b] of [[shots[0].dur, from], [shots[1].dur, 3.5 - from], [shots[2].dur, 3.5], [shots[1].words[0][0], LEAD], [from + shots[1].words[1][1], 2.8]]) assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`);
  // Two recorded sentences can be one here, and marks for the captions don't count.
  assert.deepEqual(fitted(filmed('"One two | three. And then four."'), TAPE).shots.map((s) => [s.words.length, s.dur]), [[6, 7]]);
});
test("a moment of one recording is at the same word in another one", () => {
  // This narrator is faster, but waits longer before the second line.
  const slow = spoken(TAPE),
    fast = spoken({ shots: [{ words: [[0.1, 0.5], [0.6, 1], [1.1, 1.5]], dur: 4 }, { words: [[0.5, 1], [1, 1.5], [1.6, 2]], dur: 3 }] });
  // Before the first word, in the middle of it, between the first two, between the lines, where a word begins, and after the last one
  for (const [t, other] of [[0.1, 0.05], [0.5, 0.3], [1, 0.55], [3.25, 3], [3.7, 4.5], [6.8, 6.5]]) {
    assert.ok(Math.abs(meet(t, slow, fast) - other) < 1e-9, `${t} s is at ${meet(t, slow, fast)} s`);
    assert.ok(Math.abs(meet(other, fast, slow) - t) < 1e-9, `${other} s is at ${meet(other, fast, slow)} s`);
  }
  assert.equal(meet(2, [], []), 2);
});
test("one narrator takes over from another between two words", () => {
  const words = (...at) => at.map((t) => [t, t + 0.4]),
    near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`);
  // Nobody speaks between 1.4 and 2. The next such moment would be too far away to wait for it.
  const best = between(words(0, 1, 2, 3), words(0, 0.9, 2.1, 3), 0, 1.1);
  near(best.at, 1.7);
  near(best.room, 0.6);
  // Where one is always ahead, a word is cut a little, in the middle between the end of one and the beginning of the other.
  const halves = Array.from({ length: 14 }, (_, i) => i / 2),
    cut = between(words(...halves), words(...halves.map((t) => t + 0.2)), 0, 0.45);
  near(cut.at, 0.55);
  assert.ok(cut.room < 0);
  // A slower narrator begins at the place where the silences of both are at the same time.
  const [a, b] = [words(0, 1, 2, 3), words(0, 1.5, 3, 4.5)],
    by = aim(a, b, 0.5);
  near(by, 0.25);
  near(between(a, b, by, 0.5).at, 0.75);
  // After the last word, any moment is right.
  near(between(words(0, 1), words(0, 1.2), 0, 5).at, 5.5);
  near(aim(a, b, 5), 1.5);
});
test("the next narrator takes over at the same word, also on a slow computer, and a late recording isn't asked for again", (t) => {
  // Time is simulated. What is asked for comes after some seconds, and then four seconds of sound in each second. As in real
  // browsers, the times only change every 40 ms, a sound starts a little late, and each change of its speed costs a moment.
  let now = 0,
    step = null;
  t.mock.method(performance, "now", () => 1000 * now);
  t.mock.method(globalThis, "setInterval", (f) => void (step = f));
  t.mock.method(globalThis, "clearInterval", () => (step = null));
  t.mock.method(globalThis, "setTimeout", (f, ms) => ((now += ms / 1000), f()));
  const sound = (at, wait) => {
    const asked = [[at, now + wait]],
      end = ([from, when]) => Math.min(300, from + 4 * (now - when)),
      there = (t) => asked.some((part) => part[0] <= t && t < end(part));
    let since = now,
      rate = 1;
    const exact = () => at + (self.paused ? 0 : rate * Math.max(0, now - since));
    const self = {
      asked,
      exact,
      paused: true,
      duration: 300,
      get currentTime() {
        return self.paused ? at : 0.04 * Math.floor(exact() / 0.04);
      },
      set currentTime(t) {
        [at, since] = [t, now];
        if (!there(t)) asked.push([t, now + wait]);
      },
      get playbackRate() {
        return rate;
      },
      set playbackRate(r) {
        if (r !== rate) [at, since, rate] = [exact(), self.paused ? now : now + 0.015, r];
      },
      get seeking() {
        return !there(at);
      },
      get readyState() {
        return asked[0][1] > now ? 0 : there(at) ? 4 : 1;
      },
      get buffered() {
        const parts = asked.filter(([, when]) => when <= now);
        return { length: parts.length, start: (i) => parts[i][0], end: (i) => end(parts[i]) };
      },
      play() {
        [since, self.paused] = [now + 0.03, false];
        return Promise.resolve();
      },
      pause() {
        [at, self.paused] = [exact(), true];
      },
      removeAttribute() {},
      load() {},
    };
    return self;
  };
  // One speaks at this pace, and begins with each word after so many seconds.
  const words = (pace, from) => ({ shots: [{ dur: 300, words: Array.from({ length: 200 }, (_, i) => [i * pace + from, (i + 0.5) * pace + from]) }] });
  for (const [every, most] of [[0.015, 6], [0.4, 7]]) {
    now = 0;
    const audio = sound(60, -99),
      next = sound(0, 1.5),
      cinema = { mode: "recorded", recording: words(1, 0), audio, recast: (...x) => (cinema.cast = [...x, audio.exact(), (next.exact() - 0.1) / 1.1]) };
    audio.play();
    relay(cinema, words(1.1, 0.1), next, () => {});
    for (let i = 0; step && now < 60; i++) (now += every * (i % 2 ? 1.5 : 0.5)), step();
    const [, , goes, one, other] = cinema.cast ?? [];
    assert.deepEqual([goes, next.asked.length], [true, 2], `looking every ${every} s`);
    assert.ok(now < most, `it took ${now} s, looking every ${every} s`);
    // Both have said the same words, and where this is looked at often enough, neither is speaking.
    assert.ok(Math.abs(one - other) < 0.3, `after ${one} and ${other} words, looking every ${every} s`);
    if (every < 0.1) assert.ok(Math.floor(one) === Math.floor(other) && one % 1 > 0.5 && other % 1 > 0.5, `after ${one} and ${other} words`);
  }
});
test("a number that the program computes fits any recorded word, and other words fit no recording", () => {
  assert.ok(fitted(filmed('"One {1 + 1} three."\n"And then four."'), TAPE));
  for (const other of ['"One two four."\n"And then four."', '"One two three."', '"One two three."\n"And then four."\n"Five."']) assert.equal(fitted(filmed(other), TAPE), null, other);
});
test("the phrases of a sentence are read together", () => {
  const read = (lines) => score(compile(`film {\n${lines}\n}`)).lines.map((s) => s.words.join(" "));
  assert.deepEqual(read('"One two"\ncircle(1)\n"three."\n"And then"\nrect(1, 1)\n"four."'), TAPE.lines);
  // A sentence doesn't go on in the next scene.
  assert.deepEqual(read('scene "A" { "One two" }\nscene "B" { "three." }'), ["One two", "three."]);
});
test("a pause takes its time from the silence of a recording", () => {
  const times = (lines, tape = TAPE) => fitted(filmed(lines), tape).shots.map((s) => [s.words.length, +s.dur.toFixed(6)]);
  // The last word ends at 2.8, and the next sentence begins at 3.5.
  assert.deepEqual(times('"One two three."\ncircle(1)\npause 9s\nring(1)\n"And then four."'), [[3, 3.05], [0, 0.45], [3, 3.5]]);
  // Several pauses share the silence, also at the end of a film.
  assert.deepEqual(times('"One two three."\ncircle(1)\npause 1s\nring(1)\npause 8s\nring(2)\n"And then four."\npause 4s\nring(2)'), [[3, 3.05], [0, 0.05], [0, 0.4], [3, 3.05], [0, 0.45]]);
  // At the beginning, it is the time before the first word.
  assert.deepEqual(times('pause 1s\ncircle(1)\n"One two three."\n"And then four."'), [[0, 0.1], [3, 3.4], [3, 3.5]]);
  // A line of the recording without words is a pause that begins there.
  const tape = { lines: [TAPE.lines[0], "", TAPE.lines[1]], shots: [TAPE.shots[0], { words: [], dur: 2 }, TAPE.shots[1]] };
  assert.deepEqual(times('"One two three."\ncircle(1)\npause 9s\nring(1)\n"And then four."', tape), [[3, 3.5], [0, 2], [3, 3.5]]);
  // Of several pauses, the first begins there as well, and each is as long as it says. The last one fills the silence.
  const two = (a, b) => `"One two three."\ncircle(1)\npause ${a}s\nring(1)\npause ${b}s\nring(2)\n"And then four."`;
  assert.deepEqual(times(two(0.5, 1.5), tape), [[3, 3.5], [0, 0.5], [0, 1.5], [3, 3.5]]);
  assert.deepEqual(times(two(0.5, 0.5), tape), [[3, 3.5], [0, 0.5], [0, 1.5], [3, 3.5]]);
  assert.deepEqual(times(two(1, 4), tape), [[3, 3.5], [0, 0.4], [0, 1.6], [3, 3.5]]);
  assert.deepEqual(times('"One two three."\ncircle(1)\n"And then four."', tape), [[3, 5.5], [3, 3.5]]);
});
test("the last pauses of a film have the time until its end", () => {
  // The recording ends with two silent seconds, and the film goes on for another 1.2.
  const tape = { lines: [...TAPE.lines, ""], shots: [...TAPE.shots, { words: [], dur: 2 }] };
  const plan = (pauses) => {
    const { shots, total } = schedule(filmed(`"One two three. And then four."\ncircle(1)\n${pauses.map((t) => `pause ${t}s\nring(${t})`).join("\n")}`), tape);
    return [...shots.slice(1).map((s) => +s.start.toFixed(6)), +total.toFixed(6)];
  };
  assert.deepEqual(plan([1, 1, 1]), [7, 8, 9, 10.2]);
  assert.deepEqual(plan([1, 1.5, 0.5]), [7, 8, 9.5, 10.2]);
  assert.deepEqual(plan([2, 4, 2]), [7, 7.8, 9.4, 10.2]);
  assert.deepEqual(plan([5]), [7, 10.2]);
});
test("a recording gets the pauses of a film", () => {
  const rests = (lines) => score(compile(`film {\n${lines}\n}`)).lines.map((s) => [s.words.join(" "), s.pause]);
  assert.deepEqual(rests('"One."\npause 1s\n"Two"\npause 2s\ncircle(1)\n"three."'), [["One.", 1], ["Two", 2], ["three.", 0]]);
  assert.deepEqual(rests('pause 1s\ncircle(1)\n"One."\npause 2s\ncircle(0..1 in 5s)'), [["", 1], ["One.", 5.7]]);
});
test("the browser’s voice says words as the film spells them, and a finished recording has the sounds already", (t) => {
  const p = compile(`ai = voice("a friendly computer", pace: 1.1)
film
  voice(pace: 0.9)
  say "Gemma" as "Jemma", "59,000" as "fifty-nine thousand", "Muon" as "/ˈmjuːɑn/"
  "Hello — Gemma, here are 59,000 people and {2 + 3} bees."
    circle(1)
  ai: "“Muon.”"
    voice(loud: 0.5)`);
  p.frame();
  const told = [],
    stage = { program: p, R: p.R, hear: (on) => told.push(on), paint() {} },
    film = Object.assign(Object.create(Cinema.prototype), { piece: { stage }, program: p, film: p.film, mode: "aloud" }),
    put = (name, value) => ((globalThis[name] = value), t.after(() => delete globalThis[name]));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  put("speechSynthesis", { cancel() {}, speak: (u) => told.push(u) });
  put("SpeechSynthesisUtterance", class { constructor(text) { this.text = text; } });
  film.read(0);
  film.read(1);
  assert.deepEqual(told.map((u) => [u.text, u.rate, u.volume, u.pitch === 1]), [["Hello — Jemma, here are fifty-nine thousand people and 5 bees.", 0.9, 1, true], ["“Muon.”", 1.1, 0.5, false]]);
  // The clock goes to the word that is being said, also if several words are said for it.
  film.read(0);
  const [u] = told.splice(0).slice(-1),
    { times } = p.film.plan.shots[0];
  for (const [word, k] of [["Jemma", 1], ["fifty", 4], ["thousand", 4], ["people", 5], ["bees", 8]]) {
    u.onboundary({ name: "word", charIndex: u.text.indexOf(word) });
    near(p.R.clock, times[k][0], 1e-9);
  }
  film.ring(true);
  film.voice = { mixed: true };
  film.ring(true);
  assert.deepEqual(told, [true, false]);
});
test("a picture moves evenly beside a recording whose clock goes in steps", () => {
  // Firefox moves currentTime every 41 ms.
  const audio = { currentTime: 0, playbackRate: 1 },
    film = Object.assign(Object.create(Cinema.prototype), { audio, heard: 0, still: 1 }),
    R = { clock: 0 },
    frame = 1 / 60,
    steps = [];
  film.piece = { stage: { R } };
  const play = (from, to) => {
    for (let t = from; t < to; t += frame) {
      audio.currentTime = Math.floor(t / 0.041) * 0.041;
      const was = R.clock;
      R.clock = film.listen(frame);
      steps.push(R.clock - was);
    }
  };
  play(0, 4);
  assert.ok(steps.slice(30).every((x) => Math.abs(x - frame) < 0.0015), `${Math.min(...steps.slice(30))} to ${Math.max(...steps.slice(30))}`);
  assert.ok(Math.abs(R.clock - 4) < 0.05, `${R.clock}`);
  // While the audio waits for data, the picture waits too.
  for (let k = 0; k < 60; k++) R.clock = film.listen(frame);
  assert.ok(Math.abs(R.clock - audio.currentTime) < 0.15, `${R.clock}`);
  // After a jump, it is at the new place at once.
  play(20, 20.1);
  assert.ok(Math.abs(R.clock - 20.1) < 0.06, `${R.clock}`);
  // If the recording can't be loaded, the picture plays without it until the end.
  Object.assign(film, { silent: true, film: { plan: { total: 22 } } });
  for (let k = 0; k < 60; k++) R.clock = film.listen(frame);
  assert.ok(Math.abs(R.clock - 21.1) < 0.06, `${R.clock}`);
  for (let k = 0; k < 90; k++) R.clock = film.listen(frame);
  assert.ok(R.clock < 22 && R.clock > 21.98, `${R.clock}`);
});
