// Computes the sound of a program from start to end, for a file or for a video.
import { flatten } from "../lang/run.js";
import { Tape, sounds } from "../stage/sound.js";

export const RATE = 48000;
const STEP = RATE / 60; // the picture and the dials advance 60 times per second
export function listen(program, long, from = 0) {
  const n = Math.round(long * RATE),
    ears = [new Float32Array(n), new Float32Array(n)],
    tape = new Tape(RATE);
  program.R.ears = true;
  let T = from;
  for (let at = 0; at < n; at += STEP) {
    const clock = (program.R.clock = from + at / RATE);
    if (Math.abs(clock - T) > 0.12) T = clock;
    T = tape.fill(sounds(flatten(program.frame())), T, ...ears.map((e) => e.subarray(at, at + STEP)));
  }
  // Fade out at the end.
  const tail = Math.min(n, RATE / 50);
  for (const e of ears) for (let i = 0; i < tail; i++) e[n - 1 - i] *= i / tail;
  const loud = Math.sqrt(ears.reduce((sum, e) => e.reduce((s, v) => s + v * v, sum), 0) / (2 * n || 1));
  return { ears, peak: tape.peak, loud };
}
export function wav([L, R], rate = RATE) {
  const n = L.length,
    b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0), b.writeUInt32LE(36 + n * 4, 4), b.write("WAVEfmt ", 8), b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22), b.writeUInt32LE(rate, 24), b.writeUInt32LE(rate * 4, 28);
  b.writeUInt16LE(4, 32), b.writeUInt16LE(16, 34), b.write("data", 36), b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(L[i] * 32767), 44 + i * 4), b.writeInt16LE(Math.round(R[i] * 32767), 46 + i * 4);
  return b;
}
