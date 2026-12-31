// Plays the sound of a program. A sound is a function of time, so this computes a short block ahead of time and
// then the next one before it runs out. The function is taken from the latest frame each time, so a change in
// a dial is heard almost at once.
import { Fault } from "../lang/lex.js";

const BLOCK = 1024, // samples per block
  SEAM = 384, // samples that are crossfaded with the block before
  REACH = 480, // how far a new block can be shifted to fit, in samples
  AHEAD = 0.13, // how far ahead to compute, in seconds
  MOST = 0.6, // the same if there is a long time between frames
  LATE = 0.3; // how much later a sound can begin than its picture, in seconds
const EASE = Float64Array.from({ length: SEAM }, (_, i) => (i / SEAM) ** 2 * (3 - (2 * i) / SEAM));
let ctx,
  heard = null; // only one program on a page plays at a time

export const sounds = (marks) => marks.filter((m) => m.m === "sound");
// Adds up all the sounds at one moment. A point is stereo: x is the left ear and y is the right. In a film, each sound has its
// own time, which begins at its start.
export function mix(marks, t, out) {
  out[0] = out[1] = 0;
  for (const m of marks) {
    const at = m.start == null ? t : t - m.start - (m.late ?? 0);
    if (at < 0 && m.start != null) continue;
    const v = m.f(at);
    out[0] += ((m.wide ? v[0] : v) || 0) * m.alpha;
    out[1] += ((m.wide ? v[1] : v) || 0) * m.alpha;
  }
  return out;
}
// Loud sounds are compressed instead of clipped.
const soft = (v) => (Math.abs(v) <= 0.8 ? v : Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2)));

// Joins the sounds of successive frames without clicks. T is the time of the program.
export class Tape {
  constructor(rate) {
    this.rate = rate;
    this.was = null;
    this.late = new Map();
    this.peak = 0; // the largest amplitude so far
  }
  // A sound that comes with a new picture is only known when this picture is drawn, and by then the first moments of it have
  // already been computed without the sound. So that nothing is missing, it is played this much later.
  delay(marks, T) {
    const late = new Map();
    for (const m of marks) {
      if (m.start == null) continue;
      const id = [m.i, m.k, m.w, m.start.toFixed(3)].join("|"),
        missed = T - m.start;
      late.set(id, (m.late = this.late.get(id) ?? (missed > 0 && missed < LATE ? missed : 0)));
    }
    this.late = late;
  }
  // Fills left and right from time T on, and returns the time it reached.
  fill(marks, T, L, R) {
    const dt = 1 / this.rate,
      { was } = this,
      a = [0, 0];
    this.delay(marks, T);
    const head = was && Array.from({ length: SEAM }, (_, i) => [...mix(was.marks, was.T + i * dt, a)]);
    if (head) T += this.slide(marks, T, head) * dt;
    for (let i = 0; i < L.length; i++) {
      mix(marks, T + i * dt, a);
      if (i < SEAM) {
        const k = EASE[i];
        a[0] = a[0] * k + (head ? head[i][0] * (1 - k) : 0);
        a[1] = a[1] * k + (head ? head[i][1] * (1 - k) : 0);
      }
      const far = Math.max(Math.abs(a[0]), Math.abs(a[1]));
      if (far > this.peak) this.peak = far;
      L[i] = soft(a[0]);
      R[i] = soft(a[1]);
    }
    T += L.length * dt;
    this.was = { marks, T };
    return T;
  }
  // If a dial has changed the pitch, the new wave is at another point of its cycle than the old one, and the
  // join would click. Shift the new wave slightly to where the two fit best. If one of them is silent or only their volume
  // is different, they fit as they are.
  slide(marks, T, head) {
    const dt = 1 / this.rate,
      a = [0, 0],
      far = (at, next) => {
        let sum = 0;
        for (let i = 0; i < SEAM; i += 6) {
          const b = next(i + at);
          sum += (b[0] - head[i][0]) ** 2 + (b[1] - head[i][1]) ** 2;
        }
        return sum;
      };
    let energy = 0,
      other = 0,
      both = 0;
    for (let i = 0; i < SEAM; i += 6) {
      const [l, r] = mix(marks, T + i * dt, a);
      energy += head[i][0] ** 2 + head[i][1] ** 2;
      other += l * l + r * r;
      both += head[i][0] * l + head[i][1] * r;
    }
    if (Math.min(energy, other) < 1e-6 || both ** 2 > (1 - 1e-3) * energy * other) return 0;
    const near = Array.from({ length: SEAM + 2 * REACH + 1 }, (_, i) => [...mix(marks, T + (i - REACH) * dt, a)]);
    let best = 0,
      least = Infinity;
    for (let at = -REACH; at <= REACH; at++) {
      const d = far(at, (i) => near[i + REACH]) + energy * 1e-4 * Math.abs(at / REACH);
      if (d < least) (least = d), (best = at);
    }
    return best;
  }
}

export class Voice {
  constructor(stage, along) {
    if (!ctx) {
      ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)({ latencyHint: "interactive" });
      // No frames are drawn while the page is hidden, so stop the sound.
      document.addEventListener("visibilitychange", () => document.hidden && heard?.stage.hear(false));
    }
    ctx.resume();
    heard?.stage.hear(false);
    heard = this;
    this.stage = stage;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.6, ctx.currentTime, 0.03);
    this.out.connect(ctx.destination);
    this.tape = new Tape(ctx.sampleRate);
    // It plays as long as the picture, its code or the button is on the screen, or as long as the voice of a film does.
    if (!along) {
      this.eye = new IntersectionObserver((list) => !list.at(-1).isIntersecting && stage.hear(false));
      this.eye.observe(stage.canvas.closest("figure") || stage.canvas);
    }
    this.cost = 0;
    this.at = 0;
    this.gap = 0; // the time between frames
  }
  feed() {
    const { stage, tape } = this;
    if (ctx.state !== "running" || !stage.marks) return;
    const marks = sounds(stage.marks);
    const now = ctx.currentTime,
      begun = performance.now(),
      { clock } = stage.R,
      moves = stage.playing || clock !== this.clock; // The player of a film moves the clock itself.
    this.clock = clock;
    this.gap = Math.max(0.97 * this.gap, now - (this.last ?? now));
    this.last = now;
    if (this.at < now + 0.004) (this.at = now + 0.03), (this.T = clock + 0.03), (tape.was = null);
    else {
      // The clock of the picture can jump, if it is started again or if frames were dropped.
      const off = clock - (this.T - (this.at - now));
      if (moves && Math.abs(off) > 0.12) this.T += off;
    }
    const long = BLOCK / tape.rate,
      until = now + Math.min(MOST, Math.max(AHEAD, 1.5 * this.gap)),
      blocks = [];
    while (this.at + blocks.length * long < until) {
      const started = performance.now();
      const buf = ctx.createBuffer(2, BLOCK, tape.rate);
      try {
        this.T = tape.fill(marks, this.T, buf.getChannelData(0), buf.getChannelData(1));
      } catch (e) {
        if (!(e instanceof Fault)) throw e;
        return stage.hear(false);
      }
      blocks.push(buf);
      this.cost += ((performance.now() - started) / (long * 1000) - this.cost) * 0.2;
    }
    // A block whose time has passed would start at once, on top of the others. If computing them took too long, they all start later.
    // On a slow computer the clock of the sound can also jump ahead after it was read, so each block ends the one before it.
    if (blocks.length) this.at = Math.max(this.at, now + (performance.now() - begun) / 1000 + 0.004);
    for (const buffer of blocks) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.out);
      src.start(this.at);
      this.src?.stop(this.at);
      this.src = src;
      this.at += long;
    }
    // If a sound takes too long to compute, lower the sample rate.
    if (this.cost > 0.5 && tape.rate > 12000) (this.tape = new Tape(tape.rate / 2)), (this.tape.was = tape.was), (this.cost = 0);
  }
  stop() {
    this.eye?.disconnect();
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    setTimeout(() => this.out.disconnect(), 300);
    if (heard === this) heard = null;
  }
}
