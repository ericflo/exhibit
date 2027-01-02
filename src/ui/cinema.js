// Plays a film: the clock, the voice, and the highlighted words in the code. If there is a recording, its
// audio is the clock. Otherwise the browser's own voice reads the text, and each word that it reaches moves
// the picture on.
import { PART, wordsOf } from "../lang/captions.js";
import { fitted, meet, spoken, worded } from "../lang/film.js";

// The position of each word of a line of narration in the source.
function places(say) {
  const out = [];
  if (say) for (const m of say.raw.matchAll(PART)) if (wordsOf(m[0]).length) out.push([say.span[0] + 1 + m.index + /^\**/.exec(m[0])[0].length, say.span[0] + 1 + m.index + m[0].length]);
  return out;
}

export class Cinema {
  // A film plays without sound until somebody presses play. With rests, it shows this moment instead, and at the end
  // it stops.
  constructor(piece, { recording = null, onTime, rests = null, audio = null } = {}) {
    Object.assign(this, { piece, recording, onTime, rests, audio });
    this.mode = "quiet";
    const S = piece.stage;
    const was = S.onFrame;
    S.onFrame = (s) => (was?.(s), this.frame());
    this.tune();
    if (rests != null) (this.mode = "paused"), this.wait(true), S.rests(rests);
  }
  // Until it is played, the picture that a film rests on has no caption.
  wait(on) {
    this.unseen = this.S.R.wordless = on;
  }
  get S() {
    return this.piece.stage;
  }
  // For a new program, the recording is used if the words are still the ones that were recorded.
  tune() {
    const p = (this.program = this.S.program);
    this.film = p?.film || null;
    if (!this.film) return;
    this.voice = this.recording && fitted(this.film, this.recording) ? this.recording : null;
    this.film.voice = this.voice;
    this.film.plan = null;
    p.frame();
    this.begin();
  }
  // What is known about the plan of a film. It gets another one when a number in the program changes.
  begin() {
    const { S, program, plan } = this,
      steps = program.ahead();
    this.known = plan;
    this.words = this.film.shots.map((s) => places(s.say));
    this.lit = "";
    // Looks at the sentences before they are said, when everything has been loaded and the browser has nothing else to do. While
    // the film plays, a step has to be over before the next picture. takes: about how many milliseconds one needs. After a slow
    // one, it takes a while until the next one is tried.
    let takes = 2;
    const go = (idle) => {
      if (S.program !== program || this.plan !== plan) return;
      takes *= 0.99;
      try {
        while (idle.timeRemaining() > (this.runs ? takes : 0) && !S.lacks(0, plan.total)) {
          const now = performance.now();
          if (steps.next().done) return;
          takes += (performance.now() - now - takes) / 2;
        }
      } catch {
        return; // If something is wrong with a sentence, the film says so when it gets there.
      }
      requestIdleCallback(go);
    };
    globalThis.requestIdleCallback?.(go);
  }
  get plan() {
    return this.film?.plan;
  }
  get time() {
    return this.S.R.clock % this.plan.total;
  }
  // Whether it plays with its voice. In quiet mode it plays without, and then the stage moves the clock.
  get speaks() {
    return ["recorded", "aloud"].includes(this.mode);
  }
  get runs() {
    return this.speaks || this.S.playing;
  }
  get over() {
    return this.time > this.plan.total - 1.4;
  }
  // Whether something that the film shows soon is still being loaded. A film that is already waiting for it goes on when
  // the next three seconds are there, so that it doesn't stop again right away.
  get short() {
    const { S, time } = this;
    return S.lacks(time, time + (this.held ? 3 : 0.25));
  }
  frame() {
    if (this.S.program !== this.program) {
      if (this.mode !== "quiet") this.pause();
      this.tune();
    }
    if (!this.film || !this.plan) return;
    if (this.plan !== this.known) this.begin();
    this.tell();
    const i = this.S.R.shot,
      shot = this.plan.shots[i];
    if (!shot) return;
    const u = this.time - shot.start;
    let k = shot.times.findIndex(([a, b], j) => u >= a && u < (shot.times[j + 1]?.[0] ?? b + 0.2));
    const key = i + ":" + k;
    if (key === this.lit) return;
    this.lit = key;
    const { code } = this.piece;
    if (!code) return;
    code.unnote("said-word");
    if (shot.span) code.band("said", ...this.lines(i));
    const w = this.words[i]?.[k];
    if (w) code.mark("said-word", w[0], w[1], "word");
  }
  tell() {
    if (this.plan) this.onTime?.(this.time / this.plan.total, this);
  }
  // The lines that make the picture of a shot: the sentence with what is below it. For a sentence with nothing below it, those
  // before it in the scene too, and for the first one of a scene, the lines above it.
  lines(i) {
    const { shots, scenes } = this.film,
      scene = scenes[shots[i].scene];
    let from = i;
    while (from > scene.from && !shots[from].shows && !shots[from].turns) from--;
    return [(from === scene.from ? scene : shots[from]).span?.[0] ?? shots[from].span[0], shots[i].span[1]];
  }
  seek(k) {
    const { S } = this;
    this.wait(false);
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
    if (this.over || (this.mode === "quiet" && !this.hushed) || this.unseen) this.S.R.clock = 0;
    this.wait((this.hushed = false));
    this.ring(true);
    if (this.voice) {
      this.mode = "recorded";
      this.audio ||= new Audio(this.recording.src);
      this.audio.onended = () => this.pause(true);
      this.S.playing = false;
      this.hold(this.short);
      this.follow();
    } else if (typeof speechSynthesis !== "undefined") {
      this.mode = "aloud";
      this.S.playing = false;
      this.hold(this.short);
      this.follow();
    } else this.S.playing = true;
    this.onPlay?.(true);
  }
  // The film's own sounds play along with the voice, if they aren't in the recording.
  ring(on) {
    this.S.hear(on && !this.audio?.muted && !this.voice?.mixed, true);
  }
  // Starts the voice, or stops the clock and the voice until the film has what it shows next.
  hold(on) {
    const { audio } = this,
      other = !!this.held !== on;
    this.held = on;
    if (this.mode === "aloud") on ? ((this.turn = null), speechSynthesis.cancel()) : this.read(this.plan.shots.findIndex((s) => this.time < s.start + s.dur));
    else if (!on) this.sound();
    // Browsers let a page start its sound later only if it has begun to play in answer to a click.
    else audio.play().catch(() => {}), audio.pause();
    if (other) this.onHold?.(on);
  }
  // Starts the recording at the moment that the picture shows. If it can't be loaded, the picture goes on without it,
  // because the captions have the words, and the next click on play tries again.
  sound() {
    const { audio } = this;
    if (audio.error) audio.load();
    this.silent = false;
    audio.onerror = () => this.lacksSound();
    audio.currentTime = this.heard = this.time;
    this.still = 1;
    audio.play().then(
      () => this.onSilent?.(false),
      () => this.audio === audio && (audio.error ? this.lacksSound() : audio.paused && !this.held && this.pause()),
    );
  }
  lacksSound() {
    if (this.silent || this.mode !== "recorded") return;
    this.silent = true;
    this.onSilent?.(true);
  }
  // Gives the film another narrator, at the same word. audio is the sound of this recording. If it goes, it is playing already, at
  // the right place (see relay.js). The one before it isn't stopped here.
  recast(recording, audio, goes = false) {
    const { playbackRate, muted, onended } = this.audio,
      time = goes ? audio.currentTime : meet(this.time, spoken(this.recording), spoken(recording));
    this.audio.onended = this.audio.onerror = null;
    Object.assign(audio, { defaultPlaybackRate: playbackRate, playbackRate, muted, onended });
    Object.assign(this, { recording, audio });
    this.tune();
    this.S.R.clock = time;
    if (this.speaks) this.ring(true);
    if (this.mode !== "recorded" || this.held) return this.S.paint(0);
    if (!goes) return this.sound();
    audio.onerror = () => this.lacksSound();
    this.heard = audio.currentTime;
    this.still = 0;
  }
  pause(over) {
    this.ring(false);
    this.audio?.pause();
    if (typeof speechSynthesis !== "undefined" && this.mode === "aloud") speechSynthesis.cancel();
    this.turn = null;
    const goesOn = !!over && this.rests == null;
    this.mode = goesOn ? "quiet" : "paused";
    cancelAnimationFrame(this.raf);
    if (this.held) (this.held = false), this.onHold?.(false);
    this.S.playing = goesOn;
    // A film that has ended goes on showing its last picture.
    if (over && !goesOn) (this.S.R.clock = this.plan.total - 0.01), this.S.paint(0);
    this.tell();
    this.onPlay?.(false);
  }
  resume() {
    if (this.mode !== "paused" || !this.voice || !this.audio?.onended || this.unseen || this.over) return this.play();
    this.mode = "recorded";
    this.ring(true);
    this.hold(this.short);
    this.follow();
    this.onPlay?.(true);
  }
  follow() {
    cancelAnimationFrame(this.raf);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!this.speaks) return;
      this.S.needs?.load(this.time, !this.held);
      if (this.short !== this.held) this.hold(!this.held);
      if (!this.held) {
        const { R } = this.S;
        if (this.mode === "recorded") R.clock = this.listen(dt);
        else if (this.turn) R.clock = Math.min(R.clock + dt, this.turn.until);
        else return;
        this.S.paint(dt);
        if (this.silent && R.clock >= this.plan.total - 0.01) return this.pause(true);
      }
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
    if (this.silent) return Math.min(clock + dt * audio.playbackRate, this.plan.total - 0.01);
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
    // The picture can still be moving after the last word, and there can be a pause.
    const finish = () => ((turn.until = shot.start + shot.dur - 0.01), setTimeout(next, Math.max(shot.moves || shot.pause ? (turn.until - R.clock) * 1000 : 0, 250)));
    if (!shot.words.length) return void finish();
    // The words as they are said, and where each of them begins. The browser can't read the phonetic alphabet.
    const words = worded(this.program, i).map((w, k) => shot.as?.[k]?.text ?? w),
      from = words.map((_, k) => words.slice(0, k).join(" ").length + !!k),
      u = Object.assign(new SpeechSynthesisUtterance(words.join(" ")), this.manner(i));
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
  // How the browser's voice reads a shot. It reads for all speakers, each with a pitch of their own.
  manner(i) {
    const { shots } = this.plan,
      { pace = 1, loud = 1 } = this.S.R.manners(i),
      others = [...new Set(shots.map((s) => s.who))].filter(Boolean);
    return { rate: pace, volume: Math.min(1, loud), pitch: shots[i].who ? [0.6, 1.5, 0.8, 1.2][others.indexOf(shots[i].who) % 4] : 1 };
  }
  // Turns off the sound while the film goes on. The sound comes back at the same place.
  hush() {
    this.pause(true);
    this.hushed = true;
  }
  // Some browsers have no voice. There the film goes on without sound.
  mute() {
    this.pause(true);
    this.onMute?.();
  }
}
