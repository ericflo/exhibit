import { Compiler } from "./check.js";
import { pic } from "./types.js";
const P = Compiler.prototype;
// film { "words" picture … }. The words set the timing: each shot lasts as long as it takes to say, its
// ranges play during that time, and each picture is blended into the next one.
P.x_film = function (n, S) {
  const inner = this.scope(S, S);
  this.declare(n, inner);
  if (!n.shots.length) this.fail(n, "This film has no sentences and no pictures.", 'For example: film { "This is a circle." circle(1) }');
  const shots = [];
  const spoken = new Set(),
    waiting = [];
  const code = n.shots.map((shot) => {
    const log = new Set();
    this.dialLogs.push(log);
    const out = { lines: [] };
    const T = this.scope(inner, S, { out });
    let drawn = null;
    try {
      const pics = shot.shown.map((x) => this.toPic(this.settle(this.ev(x, T), x, T), x, T));
      if (pics.length) {
        const t = pics.map((p) => p.t).reduce((a, b, i) => this.layers(a, b, shot.shown[i]));
        drawn = this.js(this.whole(this.val(t, this.together(pics, shot.shown), true), shot.shown[0]));
      }
    } finally {
      this.dialLogs.pop();
    }
    const say = shot.say && this.one(shot.say, inner);
    // A dial plays in the first shot that uses it and then stays at its end.
    const dials = [...log].filter((id) => !spoken.has(id));
    dials.forEach((id) => spoken.add(id));
    dials.filter((id) => this.cues.has(id)).forEach((id) => waiting.push(id));
    shots.push({
      say: shot.say && { raw: shot.say.raw, span: [shot.say.s, shot.say.e] },
      dials: dials.filter((id) => !this.cues.has(id)).map((id) => ({ id })),
      shows: !!drawn,
    });
    return `{ say: ${say ? this.js(say) : '""'}, pic: ${drawn ? `() => { ${out.lines.join("\n")}\nreturn ${drawn}; }` : "null"} }`;
  });
  // A dial that waits for a word stays at its beginning until the word is said.
  for (const id of waiting) {
    const cue = this.cues.get(id);
    const s = shots.find((s) => s.say && find(s.say.raw, cue.text));
    if (!s) this.fail({ s: cue.span[0], e: cue.span[1] }, `“${cue.text}” isn’t in the narration of this film.`, "The word after “on” has to be in one of the sentences.");
    s.dials.push({ id, cue });
  }
  this.film = { shots, span: [n.s, n.e] };
  return this.val({ k: "film" }, `R.film([${code.join(", ")}])`, true);
};
const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const wordsOf = (raw) => raw.replace(/\{[^}]*\}/g, "0").split(/\s+/).filter((w) => clean(w));
function find(raw, phrase) {
  const w = wordsOf(raw).map(clean),
    p = wordsOf(phrase).map(clean);
  const i = w.findIndex((_, i) => p.every((x, j) => w[i + j] === x));
  return i < 0 ? null : [i, i + p.length];
}
// What the pictures need to know about the sound: the words of each shot, whether a new picture comes with
// them, and how long something in it moves, counted from which word.
export const script = (film) => film.shots.map((s) => ({ say: s.say?.raw ?? "", shows: !!s.shows, waits: s.dials.filter((d) => d.time).map((d) => [d.cue ? find(s.say.raw, d.cue.text)[0] : null, d.time]) }));
// Works out when everything happens, from the word timings of a recording or, without one, from an
// estimate of how long the words take to say.
export function schedule(film, voice) {
  let t = 0;
  const lasts = film.shots.map((s, i) => {
    const words = s.say ? wordsOf(s.say.raw) : [];
    let times = voice?.shots?.[i]?.words;
    if (!times) {
      let at = 0.25;
      times = words.map((w) => {
        const d = 0.13 + 0.052 * clean(w).length;
        const r = [at, at + d];
        at += d + (/[,;:]$/.test(w) ? 0.28 : /[.?!]$/.test(w) ? 0.5 : 0.05);
        return r;
      });
    }
    const talk = times.length ? times.at(-1)[1] + 0.55 : 0;
    const need = Math.max(0, ...s.dials.map((d) => d.time && d.time + 0.4 + (d.cue ? times[find(s.say.raw, d.cue.text)[0]][0] : 0.3)));
    return { words, times, need, dur: voice?.shots?.[i]?.dur ?? Math.max(talk, words.length ? 1.2 : s.shows ? 2.6 : 0.6) };
  });
  // A picture stays until the next one, so a long movement goes on during the words that follow.
  if (!voice)
    lasts.forEach((l, i) => {
      let j = i,
        have = l.dur;
      while (j + 1 < lasts.length && !film.shots[j + 1].shows) have += lasts[++j].dur;
      if (l.need > have) lasts[j].dur += l.need - have;
    });
  const shots = film.shots.map((s, i) => {
    const { words, times, dur } = lasts[i];
    const shot = { ...s, i, start: t, dur, words, times, moves: lasts[i].need > 0 };
    shot.plays = s.dials.map((d) => {
      const from = d.cue ? times[find(s.say.raw, d.cue.text)[0]][0] : i ? 0.55 : 0.3;
      return { id: d.id, from: t + from, dur: d.time || Math.max(0.6, dur - from - 0.35) };
    });
    t += dur;
    return shot;
  });
  return { shots, total: t + 1.2 };
}
// ---- the words, for the players ----
const WORD = /(?:\{[^}]*\}|[^\s{])+/g;
// The words of one shot as they are written, and the time in the film at which each is said.
export function lines({ say, times, start }) {
  let k = 0,
    braces = 0;
  return [...(say?.raw ?? "").matchAll(WORD)].map(([w]) => {
    // A dash on its own isn't a word, so it goes with the word before it.
    const [a, b] = (wordsOf(w).length ? times[k++] : times[k - 1]) ?? [0, 0],
      parts = w.split(/\{[^}]*\}/),
      first = braces;
    braces += parts.length - 1;
    return { w, from: start + a, to: start + b, parts, first };
  });
}
// The values of the braces in a sentence, read from the sentence as it would be said.
export function filled(raw, said) {
  const solid = raw.split(/\{[^}]*\}/),
    out = [];
  let at = solid[0].length;
  for (const next of solid.slice(1)) {
    const to = next ? said.indexOf(next, at) : said.length;
    if (to < 0) return [];
    out.push(said.slice(at, to));
    at = to + next.length;
  }
  return out;
}
export const wording = ({ parts, first }, values) => parts.map((s, k) => (k ? (values[first + k - 1] ?? "") : "") + s).join("");
// The text for the narrator. A number that is still changing has its value at the end of the sentence.
export function aloud(program, i) {
  const { R, film } = program,
    { start, dur, say } = film.plan.shots[i];
  if (!say?.raw.includes("{")) return R.says?.[i] ?? say?.raw ?? "";
  return R.aside(() => {
    R.clock = start + dur - 0.01;
    program.frame();
    return R.says[i];
  });
}
// f(x)? explains f(x). If the program defines f(x)? = …, that is the explanation.
// Otherwise the call is run with every step recorded, and why.js draws the steps.
P.x_why = function (n, S) {
  if (S.gl) this.fail(n, "A “?” can’t be used in code that runs for every pixel. To see how a pixel was computed, click on it.");
  const call = n.a;
  if (call.k === "call" && call.fn.k === "name") {
    const own = this.lookup(call.fn.name + "?", S, n);
    if (own) return this.callWith(own, call.args, n, S);
  }
  const out = { lines: [] };
  const inner = this.scope(S, S, { out, trace: true });
  const v = this.one(call, inner);
  this.whys.push(n.id);
  return this.val(pic(), `R.why(${n.id}, ${call.id}, ${v.dyn}, () => { ${out.lines.join("\n")}\nreturn ${this.js(v)}; })`, true);
};
