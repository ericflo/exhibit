// The narration of a film under its picture. It highlights the words, and has a button to play the audio and
// a slider for the time. It also shows the notes of claims.
import { filled, lines, wording } from "../lang/captions.js";
import { bar, clock } from "./bar.js";
import { Cinema } from "./cinema.js";

export class Teller {
  constructor(piece, { recording = null, calm = false } = {}) {
    this.S = piece.stage;
    const el = (this.el = document.createElement("div"));
    el.className = "teller";
    el.innerHTML = '<p class="caption"></p><div class="reel"><button type="button"></button><input type="range" min="0" max="60" step="0.01" value="0" aria-label="Position in the film"></div>';
    const [play, wind] = el.lastChild.children;
    this.text = el.firstChild;
    let ride;
    const cinema = (this.cinema = new Cinema(piece, {
      recording,
      onTime: (k) => {
        ride?.();
        wind.style.setProperty("--k", k.toFixed(4));
        this.show();
      },
    }));
    ride = bar(wind, { now: () => cinema.time, most: () => cinema.plan?.total ?? 60, say: () => clock(cinema.time), go: (t) => cinema.seek(t / cinema.plan.total), by: 5 });
    const aloud = recording || typeof speechSynthesis !== "undefined";
    const name = (on) => (play.textContent = on ? "Pause" : aloud ? "Read it aloud" : "Play");
    name(false);
    cinema.onPlay = name;
    cinema.onMute = () => ((play.textContent = "This browser can’t read aloud"), (play.disabled = true));
    play.onclick = () => (["recorded", "aloud"].includes(cinema.mode) ? cinema.pause() : cinema.resume());
    const was = this.S.onFrame;
    this.S.onFrame = (s) => {
      const film = this.S.program?.film;
      was?.(s);
      el.hidden = !film;
      // A film can have captions of its own in the picture.
      this.text.hidden = !!film?.captioned;
    };
    if (calm && cinema.plan) this.S.rests(cinema.plan.total - 0.1);
  }
  show() {
    const { R, program } = this.S,
      { film } = program,
      { shots } = film.plan,
      // During a pause, the sentence before it stays.
      now = shots.findLastIndex((s, i) => i <= R.shot && s.words.length && s.scene === shots[R.shot].scene),
      shot = shots[now < 0 ? R.shot : now];
    if (shot !== this.shot) {
      this.shot = shot;
      this.words = lines(shot).map((w) => ({ ...w, el: Object.assign(document.createElement("span"), { textContent: w.w }) }));
      this.text.replaceChildren(...this.words.flatMap((w) => [w.el, " "]));
    }
    const t = R.clock % film.plan.total;
    let values = null;
    for (const w of this.words) {
      if (w.heard !== t >= w.from) w.el.classList.toggle("heard", (w.heard = t >= w.from));
      if (w.parts.length < 2) continue;
      // Numbers in the sentences have the values from the picture.
      const is = wording(w, (values ??= filled(shot.say.raw, R.says[now])));
      if (w.is !== is) w.el.textContent = w.is = is;
    }
  }
}
// The claims that have a note, for a page that doesn't show the program.
const SIGN = { proved: "✓", broken: "✗", held: "~", untried: "?" };
export function vows(program, proof) {
  const notes = [...program.keeps.values()].filter((k) => k.note && proof.has(k.id));
  if (!notes.length) return null;
  const el = document.createElement("ul");
  el.className = "vows";
  for (const { id, note } of notes) {
    const { status, say } = proof.get(id),
      li = document.createElement("li"),
      put = (tag, s) => li.append(Object.assign(document.createElement(tag), { textContent: s }), " ");
    li.className = status;
    put("b", SIGN[status]);
    put("strong", note.trim()[0].toUpperCase() + note.trim().slice(1));
    put("span", say);
    el.append(li);
  }
  return el;
}
