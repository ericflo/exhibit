// A film for reading. The sentences scroll, and the word that has reached the reading line is the current one,
// so the picture follows the reader forwards and backwards.
import { filled, lines, wording } from "../lang/film.js";

export class Reader {
  // box holds the picture in one element and the sentences in another.
  constructor(piece, box, { calm = false, onShot } = {}) {
    Object.assign(this, { piece, box, calm, onShot, sight: box.querySelector(".sight"), text: box.querySelector(".script") });
    this.S = piece.stage;
    this.S.playing = false;
    this.go = () => (this.raf ??= requestAnimationFrame((now) => this.step(now)));
    // The element that scrolls: the window, or a box around this one.
    addEventListener("scroll", this.go, { passive: true, capture: true });
    addEventListener("resize", () => (this.place(), this.go()));
    const was = this.S.onFrame;
    this.S.onFrame = (s) => (was?.(s), this.S.program !== this.program && this.go());
    this.write();
    this.go();
  }
  // The sentences of the film, each with as much space after it as its picture needs time.
  write() {
    const { S, text } = this;
    this.program = S.program;
    this.film = S.program?.film || null;
    this.text.replaceChildren();
    this.words = [];
    this.lines = [];
    this.lit = 0;
    if (!this.film) return;
    S.program.frame();
    this.plan = this.film.plan;
    this.film.shots.forEach((shot, i) => {
      const p = document.createElement("p"),
        { times, dur, start } = this.plan.shots[i],
        said = times.at(-1)?.[1] ?? 0;
      for (const w of lines(this.plan.shots[i])) {
        const el = document.createElement("span");
        el.textContent = w.w;
        this.words.push({ ...w, el, i });
        p.append(el, " ");
      }
      p.style.setProperty("--rest", (dur - said).toFixed(2));
      text.append(p);
      this.lines.push({ el: p, start, said: start + said, raw: shot.say?.raw ?? "" });
    });
    this.place();
  }
  // If the picture is much wider than high it is placed above the text, and otherwise beside it if there is
  // enough room.
  place() {
    const [a, b, c, d] = this.S.goal || this.S.box || [0, 0, 1, 1];
    const wide = !this.program?.shaders.length && (c - a) / (d - b) > 1.7;
    this.box.classList.toggle("beside", !wide && this.box.clientWidth > 860);
  }
  // The height on the screen at which a word becomes the current one.
  line() {
    const { bottom } = this.sight.getBoundingClientRect(),
      over = !this.box.classList.contains("beside");
    return over ? Math.min(bottom, innerHeight) + (innerHeight - Math.min(bottom, innerHeight)) * 0.45 : innerHeight * 0.5;
  }
  // The moment of the film at that height.
  when() {
    const y = this.line();
    let a = null;
    const past = (at, t) => {
      if (y < at) return a ? a[1] + ((t - a[1]) * (y - a[0])) / (at - a[0]) : t;
      a = [at, t];
      return null;
    };
    // A sentence is spoken while it moves past the line, over most of the distance to the next one.
    const end = this.plan.total - 1.21;
    let slack = 0;
    for (const { el, start, said } of this.lines) {
      const { top, bottom } = el.getBoundingClientRect(),
        room = parseFloat(getComputedStyle(el).marginBottom);
      slack = room * 0.38;
      const t = past(top - slack, start) ?? past(bottom + slack, said);
      if (t != null) return t;
      slack = room - slack;
    }
    return past(a[0] + slack, end) ?? end;
  }
  step(now) {
    this.raf = null;
    const { S } = this;
    if (S.program !== this.program) this.write();
    if (!this.film) return;
    const dt = Math.min(0.05, (now - (this.last ?? now)) / 1000),
      goal = this.when(),
      gap = goal - S.R.clock;
    this.last = now;
    // Scrolling on releases a dial that was held.
    if (Math.abs(gap) > 0.02) for (const c of S.R.dials.values()) if (c.film) c.held = null;
    const there = this.calm || Math.abs(gap) < 0.004;
    S.R.clock = there ? goal : S.R.clock + gap * (1 - Math.exp(-dt * 13));
    S.paint(dt);
    this.light(S.R.clock);
    there ? (this.last = null) : this.go();
  }
  light(t) {
    const { words } = this;
    let n = words.findIndex((w) => t < w.from);
    if (n < 0) n = words.length;
    for (let i = Math.min(n, this.lit); i < Math.max(n, this.lit); i++) words[i].el.classList.toggle("spoken", i < n);
    this.lit = n;
    const now = n && t < words[n - 1].to + 0.12 ? words[n - 1].el : null;
    if (now !== this.now) this.now?.classList.remove("saying"), now?.classList.add("saying"), (this.now = now);
    const { shot } = this.S.R;
    if (shot !== this.shot) this.onShot?.((this.shot = shot));
    // Numbers in the sentences have the values from the picture.
    const says = this.S.R.says;
    let values = [];
    for (const w of words) {
      if (w.parts.length < 2) continue;
      const is = wording(w, (values[w.i] ??= filled(this.lines[w.i].raw, says[w.i])));
      if (w.is !== is) w.el.textContent = w.is = is;
    }
  }
}
