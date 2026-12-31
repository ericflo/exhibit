// The text under a picture that is drawn without its program: the current sentence of a film, and the notes
// of claims. It has a strip of its own, so that it never covers the picture.
import { filled, lines, wording } from "../lang/captions.js";
import { aloud } from "../lang/film.js";
import { prove } from "../lang/prove.js";
import { wide } from "../lang/type.js";

const SIGN = { proved: "✓", broken: "✗", held: "~", untried: "?" };
const LEAD = 1.34; // line height, in ems
// Breaks words into lines. Each word has its width, and gets its position.
function wrap(words, room) {
  const gap = wide(" ", true),
    rows = [];
  let row = null;
  for (const w of words) {
    if (!row || row.wide + gap + w.wide > room) rows.push((row = { words: [], wide: -gap }));
    w.at = row.wide + gap;
    row.wide = w.at + w.wide;
    row.words.push(w);
  }
  return rows;
}
// The same number of lines, with the lengths as even as possible.
function even(words, room) {
  const n = wrap(words, room).length;
  let lo = Math.max(0, ...words.map((w) => w.wide));
  for (let i = 0; n > 1 && i < 12; i++) {
    const mid = (lo + room) / 2;
    wrap(words, mid).length > n ? (lo = mid) : (room = mid);
  }
  return wrap(words, room);
}
export class Caption {
  constructor(program, { width, height }) {
    this.program = program;
    this.width = width;
    const { film } = program;
    // The text is large enough to read from across a room, and smaller only if a sentence is very long.
    let size = Math.max(11, height * (film ? 0.052 : 0.036));
    if (film) {
      const said = film.plan.shots.map((s, i) => {
        const at = filled(s.say.raw, aloud(program, i));
        return lines(s).map((w) => ({ ...w, wide: wide(wording(w, at), true) }));
      });
      for (;; size *= 0.92) {
        this.shots = said.map((words) => even(words, (width * 0.88) / size));
        if (size < 9 || Math.max(0, ...this.shots.map((r) => r.length)) <= 3) break;
      }
      this.rows = Math.max(0, ...this.shots.map((r) => r.length));
    } else {
      const notes = [...program.keeps.values()].filter((k) => k.note);
      const how = notes.length ? prove(program) : new Map();
      this.notes = notes.map(({ id, note }) => {
        const { status, say } = how.get(id);
        const [first, ...more] = [...note.trim()];
        return { status, note: first.toUpperCase() + more.join(""), say: say.replace(/^proved:? ?/, "") };
      });
      this.rows = notes.length;
    }
    this.size = size;
    this.tall = this.rows ? Math.round((this.rows * LEAD + 1.3) * size) : 0;
  }
  draw(canvas, top, { ink, dark }) {
    const { size, width } = this;
    const c = (a) => `rgba(${ink.slice(0, 3).map((x) => Math.round(x * 255)).join(", ")}, ${a})`;
    const put = (s, x, y, a, bold = true) => {
      Object.assign(canvas, { font: `${bold ? 700 : 500} ${size.toFixed(2)}px x`, textAlign: "left", fillStyle: typeof a === "string" ? a : c(a) });
      canvas.fillText(s, x, y);
    };
    const line = (n, of) => top + (this.rows - of) * LEAD * size * 0.5 + (n + 1) * LEAD * size;
    if (this.notes) {
      this.notes.forEach(({ status, note, say }, n) => {
        const sign = SIGN[status] + " ",
          a = wide(sign, true) * size,
          b = wide(note + "  ", true) * size;
        // How the claim was checked, if there is room for it.
        const more = a + b + wide(say, false) * size < width * 0.92 ? say : "";
        const x = (width - (a + (more ? b + wide(more, false) * size : wide(note, true) * size))) / 2,
          y = line(n, this.notes.length);
        const wrong = status === "broken" && (dark ? "rgba(255, 120, 100, 1)" : "rgba(213, 35, 15, 1)");
        put(sign, x, y, wrong || 1);
        put(note, x + a, y, wrong || 1);
        if (more) put(more, x + a + b, y, 0.6, false);
      });
      return;
    }
    const { R, film } = this.program,
      { shots } = film.plan,
      // During a pause, the sentence before it stays.
      i = shots.findLastIndex((s, i) => i <= R.shot && s.words.length && s.scene === shots[R.shot].scene),
      rows = this.shots[i] || [],
      t = R.clock % film.plan.total;
    const at = rows.length ? filled(film.shots[i].say.raw, R.says[i]) : [];
    rows.forEach((row, n) => {
      const x = (width - row.wide * size) / 2;
      for (const w of row.words) put(wording(w, at), x + w.at * size, line(n, rows.length), t >= w.from ? 1 : 0.34);
    });
  }
}
