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

// Where a sound is in the frame, from -1 at its left edge to 1 at its right one
export const placeOf = ({ move, room: [middle, half] = [0, 8] }) => (move ? Math.max(-1, Math.min(1, (move[4] - middle) / half)) : 0);
// How loud something at this place is for each ear. Both together are as loud everywhere, and in the middle each has 1.
export const earsAt = (place) => (place ? [Math.cos, Math.sin].map((f) => Math.SQRT2 * f(((place + 1) * Math.PI) / 4)) : [1, 1]);
export const keyOf = (m) => [m.i, m.k, m.w, m.start?.toFixed(3)].join("|");
// The sounds of a picture that are functions, each with its loudness for the left and the right ear. Music and sounds that are
// described in words need a recording, so they aren't heard here.
export const sounds = (marks) =>
  marks
    .filter((m) => m.m === "sound" && m.f)
    .map((m) => {
      const [left, right] = earsAt(placeOf(m)).map((x) => x * m.alpha * (m.loud ?? 1));
      return { ...m, key: keyOf(m), left, right };
    });
// Adds n samples of a sound to what the two ears hear, from time T on, and returns the largest of them. A point is stereo: x is
// the left ear and y is the right. In a film, each sound has its own time, which begins at its start.
function add(m, T, dt, n, [L, R]) {
  const { f, wide, start, left, right, late = 0, pitch = 1 } = m,
    from = start == null ? T : T - start - late;
  let most = 0;
  for (let i = 0; i < n; i++) {
    const at = from + i * dt;
    if (at < 0 && start != null) continue;
    const v = f(at * pitch),
      a = (wide ? v[0] : v) || 0,
      b = (wide ? v[1] : v) || 0;
    L[i] += a * left;
    R[i] += b * right;
    most = Math.max(most, Math.abs(a), Math.abs(b));
  }
  return most;
}
// Two ears for n samples
const ears = (n) => [new Float64Array(n), new Float64Array(n)];
const mix = (marks, T, dt, n) => marks.reduce((to, m) => (add(m, T, dt, n, to), to), ears(n));
// Loud sounds are compressed instead of clipped.
const soft = (v) => (Math.abs(v) <= 0.8 ? v : Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2)));

// Joins the sounds of successive frames without clicks. T is the time of the program.
export class Tape {
  constructor(rate) {
    this.rate = rate;
    this.was = null;
    this.late = new Map();
    this.still = new Map(); // since when nothing has been heard of a sound
    this.peak = 0; // the largest amplitude so far
  }
  // A sound that comes with a new picture is only known when this picture is drawn, and by then the first moments of it have
  // already been computed without the sound. So that nothing is missing, it is played this much later.
  delay(marks, T) {
    const late = new Map();
    for (const m of marks) {
      if (m.start == null) continue;
      const missed = T - m.start;
      late.set(m.key, (m.late = this.late.get(m.key) ?? (missed > 0 && missed < LATE ? missed : 0)));
    }
    this.late = late;
  }
  // What the sounds add up to. In a film, most of them are over long before its end. Of one that has been silent for three
  // seconds, only a few samples are computed to see whether it goes on.
  sum(marks, T, dt, n) {
    const to = ears(n),
      still = new Map();
    for (const m of marks) {
      const since = this.still.get(m.key) ?? T;
      if (T - since > 3 && !add(m, T, (n / 16) * dt, 16, ears(16))) still.set(m.key, since);
      else if (!add(m, T, dt, n, to)) still.set(m.key, since);
    }
    this.still = still;
    return to;
  }
  // Fills left and right from time T on, and returns the time it reached.
  fill(marks, T, L, R) {
    const dt = 1 / this.rate,
      { was } = this;
    this.delay(marks, T);
    const head = was && mix(was.marks, was.T, dt, SEAM);
    if (head) T += this.slide(marks, T, head) * dt;
    const now = this.sum(marks, T, dt, L.length);
    [L, R].forEach((out, ear) => {
      for (let i = 0; i < out.length; i++) {
        const k = i < SEAM ? EASE[i] : 1,
          v = now[ear][i] * k + (head && k < 1 ? head[ear][i] * (1 - k) : 0);
        if (Math.abs(v) > this.peak) this.peak = Math.abs(v);
        out[i] = soft(v);
      }
    });
    T += L.length * dt;
    this.was = { marks, T };
    return T;
  }
  // If a dial has changed the pitch, the new wave is at another point of its cycle than the old one, and the
  // join would click. Shift the new wave slightly to where the two fit best. If one of them is silent or only their volume
  // is different, they fit as they are.
  slide(marks, T, head) {
    const dt = 1 / this.rate,
      [l, r] = mix(marks, T, 6 * dt, SEAM / 6),
      [L, R] = head;
    let energy = 0,
      other = 0,
      both = 0;
    for (let i = 0, j = 0; i < SEAM; i += 6, j++) {
      energy += L[i] ** 2 + R[i] ** 2;
      other += l[j] ** 2 + r[j] ** 2;
      both += L[i] * l[j] + R[i] * r[j];
    }
    if (Math.min(energy, other) < 1e-6 || both ** 2 > (1 - 1e-3) * energy * other) return 0;
    const [nearL, nearR] = mix(marks, T - REACH * dt, dt, SEAM + 2 * REACH + 1);
    let best = 0,
      least = Infinity;
    for (let at = -REACH; at <= REACH; at++) {
      let d = energy * 1e-4 * Math.abs(at / REACH);
      for (let i = 0; i < SEAM; i += 6) d += (nearL[i + at + REACH] - L[i]) ** 2 + (nearR[i + at + REACH] - R[i]) ** 2;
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
