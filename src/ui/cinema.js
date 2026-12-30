// Plays a film: the clock, the voice, and the highlighted words in the code. If there is a recording, its
// audio is the clock. Otherwise the browser's own voice reads the text, and each word that it reaches moves
// the picture on.
import { PART, unmarked, wordsOf } from "../lang/captions.js";
import { aloud } from "../lang/film.js";

// The position of each word of a line of narration in the source.
function places(say) {
  const out = [];
  if (say) for (const m of say.raw.matchAll(PART)) if (wordsOf(m[0]).length) out.push([say.span[0] + 1 + m.index, say.span[0] + 1 + m.index + m[0].length]);
  return out;
}

export class Cinema {
  constructor(piece, { recording = null, onTime } = {}) {
    Object.assign(this, { piece, recording, onTime });
    this.mode = "quiet";
    const S = piece.stage;
    const was = S.onFrame;
    S.onFrame = (s) => (was?.(s), this.frame());
    this.tune();
  }
  get S() {
    return this.piece.stage;
  }
  // For a new program, use the recording only if the words are still the ones that were recorded.
  tune() {
    const p = (this.program = this.S.program);
    this.film = p?.film || null;
    if (!this.film) return;
    const same = this.recording && this.film.shots.every((s, i) => unmarked(s.say?.raw ?? "") === this.recording.lines[i]) && this.film.shots.length === this.recording.lines.length;
    this.voice = same ? this.recording : null;
    this.film.voice = this.voice;
    this.film.plan = null;
    p.frame();
    this.words = this.film.shots.map((s) => places(s.say));
    this.lit = "";
  }
  get plan() {
    return this.film?.plan;
  }
  get time() {
    return this.S.R.clock % this.plan.total;
  }
  frame() {
    if (this.S.program !== this.program) {
      if (this.mode !== "quiet") this.pause();
      this.tune();
    }
    if (!this.film || !this.plan) return;
    const t = this.time;
    this.onTime?.(t / this.plan.total, this);
    const i = this.S.R.shot,
      shot = this.plan.shots[i];
    if (!shot) return;
    const u = t - shot.start;
    let k = shot.times.findIndex(([a, b], j) => u >= a && u < (shot.times[j + 1]?.[0] ?? b + 0.2));
    const key = i + ":" + k;
    if (key === this.lit) return;
    this.lit = key;
    const { code } = this.piece;
    if (!code) return;
    code.unnote("said");
    if (shot.say) code.mark("said-line", shot.say.span[0], shot.say.span[1], "line");
    const w = this.words[i]?.[k];
    if (w) code.mark("said-word", w[0], w[1], "word");
  }
  seek(k) {
    const { S } = this;
    const t = Math.min(0.999, Math.max(0, k)) * this.plan.total;
    S.R.clock = t;
    // If somebody chooses a moment, stay there and play from there.
    if (this.mode === "quiet") (this.mode = "paused"), (S.playing = false);
    if (this.mode === "recorded") this.audio.currentTime = Math.min(t, this.audio.duration || t);
    if (this.mode === "aloud") this.read(this.plan.shots.findIndex((s) => t < s.start + s.dur));
    S.paint(0);
  }
  play() {
    if (!this.film) return;
    if (this.time > this.plan.total - 1.4 || this.mode === "quiet") this.S.R.clock = 0;
    if (this.voice) {
      this.mode = "recorded";
      const a = (this.audio ||= new Audio(this.recording.src));
      a.onended = () => this.pause(true);
      a.currentTime = this.time;
      this.S.playing = false;
      a.play().catch(() => this.pause());
      this.follow();
    } else if (typeof speechSynthesis !== "undefined") {
      this.mode = "aloud";
      this.S.playing = false;
      this.read(0);
      this.follow();
    } else this.S.playing = true;
    this.onPlay?.(true);
  }
  pause(over) {
    this.audio?.pause();
    if (typeof speechSynthesis !== "undefined" && this.mode === "aloud") speechSynthesis.cancel();
    this.turn = null;
    this.mode = over ? "quiet" : "paused";
    cancelAnimationFrame(this.raf);
    this.S.playing = !!over;
    this.onPlay?.(false);
  }
  resume() {
    if (this.mode !== "paused" || !this.voice || !this.audio) return this.play();
    this.mode = "recorded";
    this.audio.currentTime = this.time;
    this.audio.play().catch(() => this.pause());
    this.follow();
    this.onPlay?.(true);
  }
  follow() {
    let last = performance.now();
    this.heard = this.audio?.currentTime;
    this.still = 1;
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { R } = this.S;
      if (this.mode === "recorded") R.clock = this.listen(dt);
      else if (this.mode === "aloud" && this.turn) R.clock = Math.min(R.clock + dt, this.turn.until);
      else return;
      this.S.paint(dt);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  // The time in the recording. In Firefox, currentTime only moves every 40 ms, and a picture that follows it stutters. So
  // the clock goes on by itself and is pulled toward the audio. It stops while the audio is waiting for data.
  listen(dt) {
    const { audio, S } = this,
      { clock } = S.R,
      t = audio.currentTime;
    if (t !== this.heard) (this.heard = t), (this.still = 0);
    else this.still += dt;
    if (this.still > 0.1) return clock;
    const next = clock + dt * audio.playbackRate,
      off = t - next;
    return Math.abs(off) > 0.2 ? t : next + off * Math.min(1, 2 * dt);
  }
  // Reads one shot aloud, then the next.
  read(i) {
    speechSynthesis.cancel();
    const shot = this.plan.shots[i];
    if (!shot) return this.pause(true);
    const { R } = this.S;
    const turn = (this.turn = { until: shot.start + shot.dur - 0.01 });
    R.clock = Math.max(shot.start, Math.min(R.clock, turn.until));
    const next = () => this.turn === turn && this.mode === "aloud" && ((R.clock = shot.start + shot.dur), this.read(i + 1));
    // The picture can still be moving after the last word.
    const finish = () => ((turn.until = shot.start + shot.dur - 0.01), setTimeout(next, Math.max(shot.moves ? (turn.until - R.clock) * 1000 : 0, 250)));
    if (!shot.say) return void finish();
    const said = aloud(this.program, i),
      u = new SpeechSynthesisUtterance(said),
      from = [...said.matchAll(/\S+/g)].map((m) => m.index);
    let k = -1;
    const hold = () => (turn.until = shot.start + (shot.times[k + 1]?.[0] ?? shot.dur) - 0.01);
    u.onboundary = (e) => {
      if (e.name && e.name !== "word") return;
      while (from[k + 1] <= e.charIndex) k++;
      if (shot.times[k]) R.clock = Math.max(R.clock, shot.start + shot.times[k][0]);
      hold();
    };
    let began = false;
    const mute = () => this.turn === turn && !began && this.mute();
    u.onstart = () => (began = true);
    u.onend = finish;
    u.onerror = () => (began ? this.turn === turn && this.pause() : mute());
    setTimeout(mute, 5000);
    speechSynthesis.speak(u);
  }
  // Some browsers have no voice. There the film goes on without sound.
  mute() {
    this.pause(true);
    this.onMute?.();
  }
}
