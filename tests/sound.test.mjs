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
  assert.match(fault("sound(t => 3m * sin(τ * 440Hz * t))").message, /gives a length/);
  assert.match(fault('sound(t => "la")').message, /gives some text/);
  assert.match(fault("paint(p => sound(t => 0))").hint, /line of its own/);
  compile("sound(t => 0)").frame();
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
test("the header of a wav file", () => {
  const b = wav([new Float32Array([0, 1, -1]), new Float32Array([0.5, 0, 0])]);
  assert.equal(b.length, 44 + 12);
  assert.equal(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12), "RIFFWAVE");
  assert.deepEqual([b.readInt16LE(44), b.readInt16LE(46), b.readInt16LE(48), b.readInt16LE(52)], [0, 16384, 32767, -32767]);
});
