// The sound of programs: pitch, timing, and joins without clicks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compile } from "../src/lang/program.js";
import { flatten } from "../src/lang/run.js";
import { RATE, listen, wav } from "../src/node/sound.js";
import { Tape, sounds } from "../src/stage/sound.js";
import { root } from "./help.mjs";

const fault = (src) => {
  try {
    compile(src).frame();
  } catch (e) {
    return e;
  }
  return assert.fail(`This should be wrong: ${src}`);
};
// The strength of one pitch in a piece of sound.
const much = (x, hz, from, n = RATE / 4) => {
  let a = 0,
    b = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    a += w * x[from + i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    b += w * x[from + i] * Math.sin((2 * Math.PI * hz * i) / RATE);
  }
  return (4 * Math.hypot(a, b)) / n;
};
const program = (name) => readFileSync(join(root, "programs", name + ".exhibit"), "utf8");

test("a sound takes no space in the picture", () => {
  const p = compile("square(2)\nsound(t => sin(τ * 440Hz * t))");
  assert.equal(p.hears, true);
  const marks = flatten(p.frame());
  assert.deepEqual(marks.map((m) => m.m), ["path", "sound"]);
  assert.equal(compile("square(2)").hears, false);
  assert.equal(flatten(compile("sound(t => sin(τ * 440Hz * t)).fade(0.25)").frame())[0].alpha, 0.25);
});
test("a pitch needs a unit, and a sound is a plain number", () => {
  assert.match(fault("sound(t => sin(440t))").hint, /440Hz/);
  assert.match(fault("sound(sin)").hint, /440Hz/);
  // A mistake that is about something else keeps its own hint.
  assert.match(fault("w(s) = sound(t => sin(τ * 440Hz * t) * (0.08s + s))\nw(1)").hint, /call yours something else/);
  assert.match(fault("sound(t => 3m * sin(τ * 440Hz * t))").message, /gives a length/);
  assert.match(fault('sound(t => "la")').message, /gives some text/);
  assert.match(fault("paint(p => sound(t => 0))").hint, /line of its own/);
  compile("sound(t => 0)").frame();
});
test("hiss is a noise around a pitch", () => {
  const play = (nth = "") => listen(compile(`sound(t => hiss(t, 600Hz, 300Hz${nth}))`), 4).ears[0],
    x = play(),
    // How much there is of a pitch, over sixteen parts of it
    all = (hz) => Math.hypot(...Array.from({ length: 16 }, (_, k) => much(x, hz, (k * RATE) / 4)));
  assert.ok(x.every((v) => Math.abs(v) <= 1));
  for (const hz of [500, 600, 700]) assert.ok(all(hz) > 0.5 * all(600), `${hz} Hz`);
  for (const hz of [200, 1000, 2000]) assert.ok(all(hz) < 0.05 * all(600), `${hz} Hz`);
  assert.ok(play(", 2").some((v, i) => Math.abs(v - x[i]) > 0.5));
  assert.match(fault("sound(t => hiss(t, 600, 300Hz))").message, /hiss needs a pitch in Hz here, but this is a plain number/);
  assert.match(fault("paint(p => hue(hiss(p.x * 1s, 3Hz, 1Hz)))").hint, /noise has a random value for each point/);
});
test("pitch and stereo", () => {
  const { ears, peak } = listen(compile(program("sound/chord")), 9);
  assert.ok(Math.abs(peak - 0.5) < 0.01);
  // The left ear has a constant C. The right ear climbs from C to D, E and F.
  for (const [at, right] of [[0.5, 220], [3.4, 247.5], [5.3, 275], [7, 880 / 3]]) {
    const i = Math.round(at * RATE);
    assert.ok(much(ears[0], 220, i) > 0.45, `left at ${at} s`);
    assert.ok(much(ears[1], right, i) > 0.45, `${right} Hz on the right at ${at} s`);
    if (right !== 220) assert.ok(much(ears[1], 220, i) < 0.05);
  }
});
test("no clicks while a dial moves", () => {
  // The sharpest corner in the output compared with the sharpest one in the notes themselves.
  const bend = (x) => {
    let most = 0;
    for (let i = RATE / 50; i < x.length - RATE / 50; i++) most = Math.max(most, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
    return most;
  };
  const top = (hz, level) => level * ((2 * Math.PI * hz) / RATE) ** 2;
  const glide = listen(compile("f = 200Hz..400Hz in 3s\nsound(t => sin(τ * f * t) / 2)"), 4).ears[0];
  assert.ok(bend(glide) < 1.6 * top(400, 0.5), `glide: ${bend(glide)} against ${top(400, 0.5)}`);
  // The loudness stays the same.
  for (let i = RATE / 10; i < glide.length - RATE / 10; i += RATE / 50) {
    const loud = Math.sqrt(glide.subarray(i, i + RATE / 50).reduce((s, v) => s + v * v, 0) / (RATE / 50));
    assert.ok(loud > 0.31 && loud < 0.4, `${loud} at ${i / RATE} s`);
  }
  // A change from one note to another only changes the pitch.
  const tape = new Tape(RATE),
    out = new Float32Array(RATE);
  let T = 0;
  for (let i = 0; i < 25; i++) {
    const marks = sounds(flatten(compile(`sound(t => sin(τ * ${i % 2 ? 330 : 220}Hz * t) / 2)`).frame()));
    const part = out.subarray(i * 1920, (i + 1) * 1920);
    T = tape.fill(marks, T, part, new Float32Array(part.length));
  }
  assert.ok(bend(out) < 2.5 * top(330, 0.5), `jumps: ${bend(out)} against ${top(330, 0.5)}`);
});
test("the Shepard tone repeats after nine seconds", () => {
  const { ears } = listen(compile(program("sound/rising")), 10);
  for (const hz of [160, 320, 640]) {
    const now = much(ears[0], hz * 1.02, RATE / 4, RATE / 8),
      later = much(ears[0], hz * 1.02, RATE * 9.25, RATE / 8);
    assert.ok(now > 0.05 && Math.abs(now - later) < 0.02, `${hz} Hz: ${now}, then ${later}`);
  }
});
// A film with a ping in its first sentence, and how loud it is from one moment to another
const ping = (t) => (t < 0 ? 0 : (Math.sin(2 * Math.PI * 440 * t) * 0.5 ** (t / 0.05)) / 2);
const pinging = (line, more = "") => {
  const p = compile(`ping(t) = sin(τ * 440Hz * t) * 0.5^(t / 0.05s) / 2
film {${more}
  "One ping is here, and then nothing."
    circle(1)
    ${line}
  "Another sentence comes after it."
    square(1)
}`);
  p.frame();
  const { shots, total } = p.film.plan,
    { ears: [x] } = listen(p, total);
  return {
    word: shots[0].times[1][0] - 0.1, // A picture comes a tenth of a second before its word.
    second: shots[1].start,
    // The largest difference from a ping that begins then
    off: (at, from = 0, to = total - 0.1) => x.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((most, v, i) => Math.max(most, Math.abs(v - ping(from + i / RATE - at))), 0),
    loud: (from, to) => x.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((most, v) => Math.max(most, Math.abs(v)), 0),
  };
};
test("in a film, a sound begins at its word with its whole volume, and its time counts from there", () => {
  for (const line of ['sound(ping) on "ping"', 'sound(ping) by cut on "ping"', '{ square(2); sound(ping) } by pop on "ping"', '{ square(3); sound(ping) } on "ping" until "then"']) {
    const f = pinging(line);
    assert.ok(f.off(f.word) < 1e-3, `${line}: ${f.off(f.word)}`);
  }
  // Without a word it comes with the pictures of its sentence, and it doesn't come up again with the next one.
  const f = pinging("sound(ping)");
  assert.ok(f.off(0.25) < 0.02, `${f.off(0.25)}`);
  assert.ok(pinging("sound(ping)", "\n  pictures by rise in 0.3s until next by cut").off(0.25) < 0.02);
});
test("a sound can fade in and out, and go on in the next sentence", () => {
  const faded = pinging('sound(ping) by fade in 0.2s on "ping"');
  assert.ok(faded.loud(faded.word, faded.word + 0.02) < 0.03 && faded.off(faded.word, faded.word + 0.21) < 1e-3);
  const hum = "sound(t => sin(τ * 440Hz * t) / 2)",
    kept = pinging(`${hum} on "ping" until end`),
    gone = pinging(`${hum} on "ping" until "then"`);
  assert.ok(kept.loud(0, kept.word) < 1e-3 && kept.loud(kept.word, kept.word + 0.01) > 0.49);
  for (let t = kept.word; t < kept.second + 1; t += 0.05) assert.ok(kept.loud(t, t + 0.01) > 0.45, `at ${t} s`);
  assert.ok(gone.loud(gone.second - 0.05, gone.second + 1) < 1e-3);
});
test("a sound at the beginning of a scene has its whole volume while the scenes change", () => {
  const p = compile(`ping(t) = sin(τ * 440Hz * t) * 0.5^(t / 0.05s) / 2
film {
  scene "A" { "One two three." circle(1) }
  scene "B" {
    "Four five six."
      square(1)
      sound(ping) by cut
  }
}`);
  p.frame();
  const { start } = p.film.plan.shots[1],
    { ears: [x] } = listen(p, start + 1),
    from = Math.round(start * RATE);
  // It is only known when the scene begins, so in a file it can be a sixtieth of a second late.
  const first = x.findIndex((v) => Math.abs(v) > 0.01) - from;
  assert.ok(first >= 0 && first < RATE / 50, `${first / RATE} s after the scene`);
  assert.ok(x.subarray(from, from + RATE / 25).some((v) => v > 0.4));
});
test("a sound that is known too late for the tape is played from its beginning", () => {
  const tape = new Tape(RATE),
    out = new Float32Array(RATE),
    click = { key: "click", left: 1, right: 1, start: 0.4, f: ping };
  // The blocks are computed 0.1 s ahead, and the sound is there from its start on.
  let T = 0;
  for (let at = 0; at + 960 <= out.length; at += 960) T = tape.fill(T - 0.1 >= 0.4 ? [{ ...click }] : [], T, out.subarray(at, at + 960), new Float32Array(960));
  const first = out.findIndex((v) => Math.abs(v) > 1e-3) / RATE;
  assert.ok(first > 0.49 && first < 0.53, `${first}`);
  assert.ok(Math.max(...out) > 0.4, `${Math.max(...out)}`);
  // Whoever starts in the middle of a sound hears the rest of it at its time.
  const later = new Float32Array(RATE / 4);
  new Tape(RATE).fill([{ ...click, f: (t) => t / 2 }], 1, later, new Float32Array(later.length));
  assert.ok(Math.abs(later.at(-1) - (1 - 0.4 + 0.25) / 2) < 1e-3, `${later.at(-1)}`);
});
test("the header of a wav file", () => {
  const b = wav([new Float32Array([0, 1, -1]), new Float32Array([0.5, 0, 0])]);
  assert.equal(b.length, 44 + 12);
  assert.equal(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12), "RIFFWAVE");
  assert.deepEqual([b.readInt16LE(44), b.readInt16LE(46), b.readInt16LE(48), b.readInt16LE(52)], [0, 16384, 32767, -32767]);
});

// A sound card and a page for Voice. slow(n) says how many seconds it takes to compute the n-th sample.
let players = 0;
async function player(slow) {
  let time = 0,
    n = 0;
  const blocks = [],
    ctx = {
      sampleRate: RATE,
      state: "running",
      get currentTime() {
        return ctx.stable;
      },
      stable: 0,
      resume() {},
      destination: {},
      createGain: () => ({ gain: { setTargetAtTime() {}, cancelScheduledValues() {} }, connect() {}, disconnect() {} }),
      createBuffer: (_, n) => ({ n, both: [new Float32Array(n), new Float32Array(n)], getChannelData: (c) => ctx.last.both[c] }),
      createBufferSource: () => ({
        connect() {},
        start(at) { blocks.push((this.block = [Math.max(at, time), this.buffer.n / RATE])); },
        stop(at) { this.block[1] = Math.max(0, Math.min(this.block[1], Math.max(at, time) - this.block[0])); },
      }),
    },
    make = ctx.createBuffer;
  ctx.createBuffer = (...x) => (ctx.last = make(...x));
  const before = Object.fromEntries(["AudioContext", "IntersectionObserver", "document", "performance"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])),
    put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  put("AudioContext", function () { return ctx; });
  put("IntersectionObserver", class { observe() {} disconnect() {} });
  put("document", { addEventListener() {}, hidden: false });
  put("performance", { now: () => 1000 * time });
  const { Voice } = await import("../src/stage/sound.js?" + ++players),
    stage = { canvas: { closest: () => ({}) }, playing: true, hear() {}, R: { clock: 0 }, marks: [{ m: "sound", alpha: 1, f: (t) => ((time += slow(n++)), Math.sin(2 * Math.PI * 220 * t)) }] },
    voice = new Voice(stage);
  // Frames, with this much time between the end of one and the start of the next. late(i) says how far the clock of the sound is
  // behind when frame i begins. While the frame is computed, it catches up.
  const run = (frames, gap, late = () => 0) => {
    for (let i = 0; i < frames; i++) (stage.R.clock = time), (ctx.stable = time - late(i)), voice.feed(), (time += gap);
  };
  const restore = () => { for (const [k, d] of Object.entries(before)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; };
  return { blocks, run, restore };
}
// How much of the time after the first moment is silent, and how much of it has two blocks at once
function gaps(blocks) {
  let silent = 0,
    twice = 0;
  for (let i = 1; i < blocks.length; i++) {
    const d = blocks[i][0] - (blocks[i - 1][0] + blocks[i - 1][1]);
    if (d > 1e-6) silent += d;
    if (d < -1e-6) twice -= d;
  }
  return { silent, twice };
}
test("blocks of sound never play on top of each other, even if computing them takes too long", async () => {
  // The browser hasn't optimized the function yet when the first block is computed.
  for (const [first, then] of [[1e-6, 1e-6], [2e-4, 1e-6], [2e-5, 1.5e-5], [1e-4, 5e-5]]) {
    const { blocks, run, restore } = await player((n) => (n < 1024 ? first : then));
    try {
      run(40, 0.016);
    } finally {
      restore();
    }
    assert.ok(blocks.length > 4);
    assert.ok(gaps(blocks).twice < 1e-6, `${first}, ${then}: ${gaps(blocks).twice} s`);
  }
});
test("blocks of sound don't play on top of each other when the clock of the sound jumps", async () => {
  for (const late of [0.02, 0.1, 0.4]) {
    const { blocks, run, restore } = await player(() => 1e-6);
    try {
      run(40, 0.016, (i) => (i % 9 ? 0 : late));
    } finally {
      restore();
    }
    const { silent, twice } = gaps(blocks);
    assert.ok(blocks.length > 20 && twice < 1e-6, `${late} s behind: ${twice} s`);
    assert.ok(silent < 0.1, `${late} s behind: ${silent} s of silence`);
  }
});
test("a sound doesn't break up when there is a long time between frames", async () => {
  for (const gap of [0.05, 0.15, 0.3]) {
    const { blocks, run, restore } = await player(() => 1e-6);
    try {
      run(30, gap);
    } finally {
      restore();
    }
    const { silent, twice } = gaps(blocks.filter(([at]) => at > 3 * gap));
    assert.ok(silent < 1e-6 && twice < 1e-6, `${gap} s between frames: ${silent} s of silence`);
  }
});
