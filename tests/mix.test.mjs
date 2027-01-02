// The sound of a film, put together from its program and from recordings. The recordings here are tones: each word has a pitch of
// its own, so that it can be found again in the mix.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, Fault } from "./help.mjs";
import { bars } from "../src/node/bars.js";
import { loudest, loudness, only, power } from "../src/node/levels.js";
import { mix } from "../src/node/mix.js";
import { score } from "../src/node/score.js";
import { RATE } from "../src/node/sound.js";

const near = (a, b, by, what = "") => assert.ok(Math.abs(a - b) <= by, `${what} ${a} should be ${b}`);
// A tone with soft edges, in a longer sound
function tone(y, from, to, hz, loud = 0.2) {
  const a = Math.round(from * RATE),
    b = Math.round(to * RATE);
  for (let i = a; i < b && i < y.length; i++) y[i] += loud * Math.sin((2 * Math.PI * hz * i) / RATE) * Math.min(1, (i - a) / 200, (b - i) / 200);
}
const WORD = 0.3, // how long each word is, and the silences after it
  GAP = 0.06,
  STOP = 0.5;
const pitch = (n) => 400 + 50 * n; // that of the nth word of a film
// Somebody who reads the sentences from first to last of a score, with this long a silence before the first word
function reads(lines, [first, last], { file = "voice.wav", before = 0.2, hz = pitch, loud } = {}) {
  const words = [];
  let t = before,
    n = lines.slice(0, first).reduce((n, l) => n + l.words.length, 0);
  const tones = [];
  for (const l of lines.slice(first, last + 1)) {
    for (const w of l.words) words.push([w, t, t + WORD]), tones.push([t, t + WORD, hz(n++)]), (t += WORD + GAP);
    t += STOP - GAP;
  }
  const y = new Float32Array(Math.round(t * RATE));
  for (const x of tones) tone(y, ...x, loud);
  return { file, lines: [first, last], words, sound: [y] };
}
const lists = (...recordings) => [{ voice: "Tone", recordings }],
  open = (r, ears, pitch = 1) => {
    const ys = r.sound.map((y) => (pitch === 1 ? y : Float32Array.from({ length: Math.floor(y.length / pitch) }, (_, i) => y[Math.round(i * pitch)])));
    return ears === 1 ? [ys[0]] : [ys[0], ys[1] ?? ys[0]];
  };
// How loud one pitch is in a part of a sound, as the height of its wave
function level(y, hz, from, to) {
  let re = 0,
    im = 0;
  const a = Math.round(from * RATE),
    b = Math.round(to * RATE);
  for (let i = a; i < b; i++) (re += y[i] * Math.cos((2 * Math.PI * hz * i) / RATE)), (im += y[i] * Math.sin((2 * Math.PI * hz * i) / RATE));
  return (2 * Math.hypot(re, im)) / (b - a);
}
const db = (a, b) => 20 * Math.log10(a / b);
// The start and end of each word of a mix, from the beginning of the film
const spots = ({ shots }) => {
  let t = 0;
  return shots.flatMap(({ words, dur }) => ((from) => ((t += dur), words.map((w) => w.map((x) => x + from))))(t));
};
// A mix of a film in which one recording has all sentences
function made(src, more = [], how) {
  const p = compile(src),
    { lines } = score(p);
  return { ...mix(p, lists(reads(lines, [0, lines.length - 1], how), ...more), open), lines };
}
// Whether each word is heard where voice.json says so, and no other one
function heardInPlace(m, skip = []) {
  const all = spots(m.voice);
  all.forEach(([a, b], n) => {
    if (skip.includes(n)) return;
    const here = level(m.says, pitch(n), a + 0.05, b - 0.05);
    assert.ok(here > 0.05, `the word ${n} isn’t there`);
    for (const other of [n - 1, n + 1]) if (all[other]) assert.ok(level(m.says, pitch(other), a + 0.05, b - 0.05) < 0.1 * here, `the word ${other} is heard during the word ${n}`);
  });
  return all;
}

test("the silences of a speaker stay, and a pause or a picture that moves makes them longer", () => {
  const m = made(`film
  "One two three."
    circle(1)
  "Four five."
    square(1)
  pause 2s
  "Six seven."
    circle(0..1 on "six" in 4s)
  "Eight nine ten."
    square(2)`),
    at = heardInPlace(m);
  near(at[0][0], 0.12, 0.011, "the first word");
  near(at[3][0] - at[2][1], STOP, 0.002, "the silence between two sentences");
  near(at[5][0] - at[4][1], STOP + 2, 0.002, "with a pause");
  // The picture of a sentence comes 0.12 s before its first word. What moves stands still for 0.2 s before that.
  near(at[7][0], at[5][0] + 4 + 0.2 + 0.12, 0.002, "the sentence after a long movement");
  assert.deepEqual(m.notes, [`The silence after “Six seven.” is ${(at[7][0] - at[6][1] - STOP).toFixed(1)} s longer, because something that starts at “Six” moves for 4 s.`]);
  assert.deepEqual(m.voice.lines, ["One two three.", "Four five.", "Six seven.", "Eight nine ten."]);
  assert.equal(m.voice.mixed, true);
  near(m.seconds, at.at(-1)[1] + 1.2, 0.02, "the end");
  near(m.voice.shots.reduce((t, s) => t + s.dur, 1.2), m.seconds, 0.002, "the sentences together");
});
test("a film goes on until nothing moves in its last picture", () => {
  const m = made(`film
  "One two."
    circle(0..1 on "one" in 6s)
  "Three four."`),
    at = heardInPlace(m);
  near(at[2][0] - at[1][1], STOP, 0.002, "the next sentence has no picture of its own, so it doesn’t wait");
  near(m.seconds, at[0][0] + 6 + 1.2, 0.002, "the end");
});
test("a film can begin with a pause", () => {
  const at = heardInPlace(made(`film
  pause 1.5s
    circle(1)
  "One two."
    square(1)`));
  near(at[0][0], 1.62, 0.011);
});
test("of several recordings of a sentence, the first one is used, and the others are cut in the silence", () => {
  const p = compile(`film
  "One two."
    circle(1)
  "Three four."
  "Five six."
    square(1)`),
    { lines } = score(p),
    again = reads(lines, [1, 1], { file: "again.wav", before: 0.9, hz: (n) => pitch(n) + 1000 }),
    m = mix(p, lists(again, reads(lines, [0, 2])), open),
    at = spots(m.voice);
  for (const n of [0, 1, 4, 5]) assert.ok(level(m.says, pitch(n), ...at[n]) > 0.05);
  for (const n of [2, 3]) assert.ok(level(m.says, pitch(n) + 1000, ...at[n]) > 0.05 && level(m.says, pitch(n), 0, m.seconds) < 1e-3);
  assert.ok(at[2][0] - at[1][1] > 0.3 && at[4][0] - at[3][1] > 0.3);
});
test("a word that breaks off ends there, and one that goes on begins there", () => {
  const src = (say) => `film
  "The process is k"
    circle(1)
    ${say}
  "illed by us."
    square(1)`,
    whole = spots(made(src("")).voice),
    m = made(src(`say "k" as "killed" until 40%`)),
    at = heardInPlace(m, [3]);
  near(at[3][1] - at[3][0], 0.4 * WORD, 0.002, "what is left of the word");
  assert.ok(level(m.says, pitch(3), at[3][0] + 0.01, at[3][1] - 0.01) > 0.05);
  assert.ok(level(m.says, pitch(3), at[3][1] + 0.01, at[4][0]) < 1e-3);
  near(at[4][0] - at[3][1], whole[4][0] - whole[3][1], 0.011, "the silence after it");
  const back = made(`film
  "It is called pidur"
    circle(1)
  "able. We know."
    square(1)
    say "able" as "pidurable" from 60%`),
    times = heardInPlace(back, [4]);
  near(times[4][1] - times[4][0], 0.4 * WORD, 0.011, "the rest of a word");
  near(times[5][0] - times[4][1], GAP, 0.002, "and the word after it");
});
test("a speaker can be louder than another, and heard through a small speaker", () => {
  const m = made(`ai = voice("a computer", above: 600Hz, loud: 0.5)
film
  "One two three."
    circle(1)
  ai: "Four five six."
  "Seven eight nine."
    square(1)`),
    at = spots(m.voice),
    of = (n) => level(m.says, pitch(n), at[n][0] + 0.02, at[n][1] - 0.02);
  // 550 Hz is below the pitch, and 800 Hz above it.
  const src = (a) => m.says.subarray(Math.round(at[a][0] * RATE), Math.round(at[a + 2][1] * RATE));
  near(loudness([src(3)]) - loudness([src(0)]), 20 * Math.log10(0.5), 0.6, "the loudness of the other speaker");
  near(db(of(6), of(0)), 0, 0.5);
  const low = made(`film
  "One two three four five six seven eight nine."
    circle(1)
    voice(below: 500Hz)`),
    there = spots(low.voice),
    that = (n) => level(low.says, pitch(n), there[n][0] + 0.05, there[n][1] - 0.02);
  assert.ok(db(that(8), that(0)) < -12, "a voice below 500 Hz has no high tones"); // 800 Hz and 400 Hz
});
test("a sound is as far below the voice as it should be, begins at its word, and is heard where it is", () => {
  const src = (sound) => `frame(16, 9)
ping(t) = sum(sin(τ * p * 1Hz * t) for p in [3000, 3170, 3410, 3680, 3990]) * 0.5^(t / 0.2s) / 9
film
  "One two three."
    circle(1)
    ${sound}
  "Four five six seven."
    square(1)`,
    m = made(src(`sound(ping) on "two"`)),
    at = spots(m.voice)[1][0] - 0.1,
    says = loudness([m.says, m.says]);
  near(loudest(m.effects) - says, -17, 0.5, "how loud it is"); // The room in which it is heard changes that a little.
  const ear = (m, e, from, to) => level(m.effects[e], 3000, from, to);
  assert.ok(ear(m, 0, at, at + 0.2) > 30 * ear(m, 0, at - 0.3, at - 0.01), "it begins at its word");
  near(ear(m, 0, at, at + 0.2) / ear(m, 1, at, at + 0.2), 1, 0.05);
  const loud = made(src(`sound(ping, loud: 2).at(8, 0) on "two"`));
  near(loudest(loud.effects) - loudest(m.effects), 6, 0.3, "loud: 2");
  near(db(ear(loud, 1, at, at + 0.2), ear(loud, 0, at, at + 0.2)), 10 * Math.log10(1.55 / 0.45), 0.5, "at the right edge");
});
test("the voice, the music and the sounds can be left out, and the rest stays where it is", () => {
  const p = compile(`film
  music("a piano", tempo: 120)
  "One two three."
    circle(1)
    sound(t => sin(τ * 2500Hz * t) / 5) on "two" until "three"`),
    { lines } = score(p),
    whole = (without, ...more) => mix(p, lists(reads(lines, [0, 0]), ...more), open, without),
    all = whole([], piece()),
    voice = whole(["music", "sounds"]), // This doesn't need a recording of the music.
    rest = whole(["voice"], piece()),
    quiet = whole(["sounds"], piece()),
    [from, to] = spots(all.voice)[1];
  assert.deepEqual([voice.voice, rest.voice, quiet.voice], [all.voice, all.voice, all.voice]);
  const of = (m, hz) => level(m.ears[0], hz, from + 0.02, to - 0.02);
  near(of(voice, pitch(1)) / of(all, pitch(1)), 1, 0.02, "the voice alone");
  assert.ok(of(voice, 2500) < 1e-3 * of(all, 2500) && of(rest, pitch(1)) < 0.02 * of(all, pitch(1)));
  near(of(rest, 2500) / of(all, 2500), 1, 0.02, "all but the voice");
  assert.ok(of(quiet, 2500) < 0.02 * of(all, 2500) && level(quiet.music[0], 55, 0.1, 0.45) > 1e-3, "all but the sounds");
});
test("a sound goes on until its word, and what changes in it is heard", () => {
  const m = made(`hum(t, k) = sin(τ * 2500Hz * t) * k / 5
film
  strong = 1
  "One two three four."
    circle(1)
    sound(t => hum(t, strong)) on "two" by fade in 0.2s until "seven" by fade in 0.3s
  "Five six seven eight."
    square(1)
    strong = 0.25 on "five" in 0.2s`),
    at = spots(m.voice),
    of = (a, b) => level(m.effects[0], 2500, a, b),
    full = of(at[2][0], at[2][1]);
  assert.ok(of(0, at[1][0] - 0.12) < 1e-3 * full);
  near(of(at[5][0] + 0.1, at[5][1]) / full, 0.25, 0.01, "the number that it reads");
  assert.ok(of(at[6][0] + 0.25, at[6][0] + 0.3) < 0.1 * full && of(at[7][0] + 0.2, at[7][1]) < 0.02 * full);
});
test("a short tick is heard after a long silence", () => {
  const m = made(`film
  "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen."
    circle(1)
    sound(t => if t mod 3.715s < 0.002s then 1 else 0) on "one"`),
    most = (from, to) => Math.max(...m.effects[0].subarray(Math.round(from * RATE), Math.round(to * RATE)).map(Math.abs)),
    first = m.effects[0].findIndex((v) => Math.abs(v) > 1e-3) / RATE;
  near(most(first + 3.715, first + 3.725) / most(first, first + 0.01), 1, 0.1);
  assert.ok(most(first + 2, first + 3.6) < 1e-3);
});
test("a pitch that moves is heard without clicks", () => {
  const m = made(`film
  high = 1
  "One two three four."
    circle(1)
    sound(t => sin(τ * high * 500Hz * t) / 5) until "nine"
  "Five six seven eight nine ten."
    square(1)
    high = 2 on "five" in 1s`),
    at = spots(m.voice),
    y = m.effects[0],
    share = (hz, a, b) => level(y, hz, a, b) / Math.sqrt(2 * power([y.subarray(Math.round(a * RATE), Math.round(b * RATE))], b - a)[0]);
  near(share(500, 0.5, 1.2), 1, 0.05, "the first pitch");
  near(share(1000, at[4][0] + 1.1, at[8][0] - 0.2), 1, 0.05, "the second one");
  // A click would be heard far above the tone.
  const part = y.slice(Math.round((at[4][0] - 0.3) * RATE), Math.round((at[4][0] + 1.2) * RATE)),
    all = Math.max(...power([part], 0.01));
  only(part, true, () => Math.log2(4000));
  const above = 10 * Math.log10(Math.max(...power([part], 0.01).slice(5)) / all);
  assert.ok(above < -45, `${above} dB`);
});
test("a sound that is described is taken from its recordings in turns, and repeated until its word", () => {
  const stamp = (file, hz) => {
      const y = new Float32Array(RATE / 2);
      tone(y, 0, 0.3, hz);
      return { file, about: "a stamp", sound: [y] };
    },
    src = `thud = sound("a stamp")
film
  "One two three four."
    circle(1)
    thud on "one"
    thud on "three"
  "Five six seven eight."
    square(1)
    thud on "five"
    sound("a stamp", pitch: 2) on "seven"`,
    m = made(src, [stamp("a.wav", 2000), stamp("b.wav", 2600)]),
    at = spots(m.voice),
    of = (hz, n) => level(m.effects[0], hz, at[n][0] - 0.05, at[n][0] + 0.15);
  for (const [n, hz, other] of [[0, 2000, 2600], [2, 2600, 2000], [4, 2000, 2600], [6, 5200, 2600]]) assert.ok(of(hz, n) > 10 * of(other, n), `the word ${n}`);
  const typing = { file: "typing.wav", about: "typing", sound: [new Float32Array(RATE)] };
  tone(typing.sound[0], 0, 1, 3000);
  const t = made(`film
  "One two three four five six seven eight nine ten eleven twelve."
    circle(1)
    sound("typing") on "two" until "eleven"`, [typing]),
    when = spots(t.voice),
    parts = power([t.effects[0].subarray(Math.round(when[1][0] * RATE), Math.round((when[10][0] - 0.12) * RATE))], 0.1);
  assert.ok(Math.min(...parts) > 0.3 * Math.max(...parts), "it goes on");
  assert.ok(level(t.effects[0], 3000, when[10][0] + 0.1, when[11][1]) < 1e-3);
});

// A piece of music: a beat on each quarter, and a low note and a new chord on each bar
function piece({ seconds = 40, tempo = 120, first = 0.31, file = "music.wav", root = 220, more = {} } = {}) {
  const y = new Float32Array(seconds * RATE),
    beat = 60 / tempo;
  for (let k = 0, t = first; t < seconds; t = first + ++k * beat) {
    tone(y, t, t + 0.05, 5000, 0.1);
    for (const x of [1, 1.26, 1.5]) tone(y, t, t + 0.9 * beat, root * x * [1, 1.335, 1.122, 1.498][(k >> 2) % 4], 0.05);
    if (k % 4 === 0) tone(y, t, t + beat, (root / 4) * [1, 1.335, 1.122, 1.498][(k >> 2) % 4], 0.3);
  }
  return { file, prompt: "a piano", tempo, bars: [first, 4 * beat], ...more, sound: [y, y] };
}
test("the bars of a piece of music are found from its tempo", () => {
  for (const [tempo, first] of [[120, 0.31], [96.01, 1.9]]) {
    const { first: at, bar } = bars(piece({ tempo, first }).sound, Math.round(tempo));
    near(bar, 240 / tempo, 0.001, "the length of a bar");
    near(at, first, 0.02, "the first one");
  }
});
test("music goes on until other music begins, which comes in on the bar that is nearest to its word", () => {
  const words = "one two three four five six seven eight nine ten".split(" "),
    src = (by = "") => `piano(take, bar = 1) = music("a piano", tempo: 120, take: take, bar: bar)
film
  piano(1)
  "${words.join(" ")}."
    circle(1)
  "${words.map((w) => w + "teen").join(" ")}."
    square(1)
    piano(2, bar: 3) after "threeteen"${by}`,
    pieces = [piece({ more: { take: 1 }, root: 220 }), piece({ more: { take: 2 }, first: 0.8, root: 300, file: "second.wav" })],
    m = made(src(), pieces),
    at = spots(m.voice),
    wanted = at[12][1],
    bar = Math.round(wanted / 2) * 2; // the first piece begins with a bar at 0
  // 5000 Hz is heard on each beat, in both pieces, so the beat goes on without a stumble.
  const clicks = (from, to) => Array.from({ length: Math.round((to - from) / 0.5) }, (_, k) => level(m.music[0], 5000, from + k * 0.5 + 0.005, from + k * 0.5 + 0.045));
  const all = clicks(bar - 2, bar + 2);
  assert.ok(Math.min(...all) > 0.4 * Math.max(...all), `${all}`);
  const low = (hz, from, to) => level(m.music[0], hz, from, to);
  assert.ok(low(55, 0.1, 0.45) > 5 * low(75, 0.1, 0.45), "the first piece");
  // The second one comes with its third bar, in which its third chord is.
  assert.ok(low(75 * 1.122, bar + 0.02, bar + 0.45) > 5 * low(55, bar + 0.02, bar + 0.45), "the second piece");
  const cut = made(src(" by cut"), pieces),
    there = spots(cut.voice)[12][1];
  assert.ok(level(cut.music[0], 75 * 1.122, there + 0.02, there + 0.4) > 5 * level(cut.music[0], 75 * 1.122, there - 0.4, there - 0.02), "by cut, it begins exactly there");
});
test("music is softer than the voice, and what the program says about it is heard", () => {
  const words = (n) => Array.from({ length: n }, (_, k) => `w${String.fromCharCode(97 + k)}`).join(" "),
    src = (more = "") => `film
  music("a piano", tempo: 120)
  "${words(12)}."
    circle(1)
  "This is the middle of it all, and it has some words, too."
    square(1)
    ${more}
  "${words(12)}."
    circle(2)`,
    plain = made(src(), [piece()]),
    at = spots(plain.voice),
    says = loudness([plain.says, plain.says]),
    part = (m, a, b) => loudness(m.music.map((y) => y.slice(Math.round(a * RATE), Math.round(b * RATE))));
  near(part(plain, 0.5, at[11][1]) - says, -21, 2, "how far below the voice it is");
  const a = at[14][0],
    b = at[20][0],
    soft = made(src(`music(loud: 0) on "the" by cut until "has" by cut`), [piece()]);
  assert.ok(part(soft, a + 0.2, b - 0.6) < -65, "silence");
  near(part(soft, 0.5, a - 0.5) - part(plain, 0.5, a - 0.5), 0, 0.05, "and it is the same elsewhere");
  near(part(soft, b + 1, at.at(-1)[1]) - part(plain, b + 1, at.at(-1)[1]), 0, 0.05);
  const dull = made(src(`music(below: 300Hz) on "the" until "has"`), [piece()]),
    high = (m, from, to) => power([m.music[0].slice(Math.round(from * RATE), Math.round(to * RATE))], to - from)[0];
  const click = (m) => Math.max(...[0, 1, 2, 3].map((k) => level(m.music[0], 5000, ...((t) => [t + 0.005, t + 0.045])(Math.ceil((a + 0.5) * 2) / 2 + k * 0.5))));
  assert.ok(click(dull) < 0.01 * click(plain) && high(dull, a + 0.5, b - 0.6) > 0.2 * high(plain, a + 0.5, b - 0.6), "only the low notes are left");
});
test("a list that doesn’t fit the film is a mistake that says what to do", () => {
  const src = `film
  music("a piano", tempo: 120)
  "One two."
    circle(1)
    sound("a bell") on "two"
  "Three four."
    square(1)`,
    p = () => compile(src),
    { lines } = score(p()),
    fails = (...recordings) => {
      try {
        mix(p(), lists(...recordings), open);
      } catch (e) {
        if (!(e instanceof Fault)) throw e;
        return e.message;
      }
      return null;
    },
    bell = { file: "bell.wav", about: "a bell", sound: [new Float32Array(RATE).fill(0.1)] };
  assert.match(fails(reads(lines, [0, 0]), piece(), bell), /no recording of the sentence “Three four\.”/);
  const old = reads(lines, [0, 1]);
  old.words[2][0] = "Tree";
  assert.match(fails(old, piece(), bell), /voice\.wav says “Tree” where the film has “Three”/);
  assert.match(fails(reads(lines, [0, 1]), bell), /no recording of the music “a piano”/);
  assert.match(fails(reads(lines, [0, 1]), piece()), /no recording of the sound “a bell”/);
  assert.equal(fails(reads(lines, [0, 1]), piece(), bell), null);
  const short = mix(p(), lists(reads(lines, [0, 1]), piece({ seconds: 2 }), bell), open);
  assert.match(short.notes.join(), /“a piano” ends \d\.\d s too early/);
});
