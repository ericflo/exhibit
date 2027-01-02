// The narration of a film as text: its words with the times at which they are said, and the captions that show them.
import { clean } from "./type.js";
import { UNITS } from "./types.js";

// A number and the short unit behind it stay on one line, as in 9 pm and 2.7 GB.
const SHORT = new Set(["am", "pm", "a.m", "p.m", ...Object.keys(UNITS).filter((u) => u.length < 4 && u !== "in")]); // 2 in 100 isn't a length
export const tied = (a, b) => /\d$/.test(a) && SHORT.has(b.replace(/[.,;:!?…"”’')\]]+$/, ""));

// What is in braces is one word, or a part of one. Between two words, a | is where a new caption begins, and a \n is where
// a new line of it does.
export const PART = /(?:\{[^}]*\}|\\[^n]|[^\s{|\\])+|\||\\n/g;
const mark = (w) => w === "|" || w === "\\n";
// A text that goes on in the next line of the program has a space there.
export const joined = (raw) => raw?.replace(/\s*\n\s*/g, " ");
// A sentence without those marks, and without the stars around words that the picture shows
export const unmarked = (raw) => (/[|*]|\\n/.test(raw) ? joined(raw).replace(/ *(?:\||\\n) *|(\{[^}]*\}|\\.)|\*/g, (mark, kept) => kept ?? (mark === "*" ? "" : " ")).trim() : joined(raw));
// \" is a quotation mark, and \* a star that isn't a mark.
const bare = (w) => w.replace(/\\(.)|\*/g, (_, c) => c ?? "");
// In "so {"much".bold} better", the word in the braces is written out. Other values are only known when the film runs.
export const spelled = (w) => w.replace(/\{\s*"((?:[^"\\]|\\.)*)"[^}]*\}/g, "$1");
export const plain = (w) => bare(spelled(w).replace(/\{[^}]*\}/g, "0"));
export const split = (raw) => (raw.match(PART) ?? []).filter((w) => !mark(w) && clean(plain(w)));
export const wordsOf = (raw) => split(raw).map(plain);
// The words of one shot as they are written, and the time in the film at which each is said.
export function lines({ say, times, start }) {
  let k = 0,
    braces = 0,
    cut = false,
    line = false;
  const out = [];
  for (const [w] of (say?.raw ?? "").matchAll(PART)) {
    if (w === "|") {
      out.length ? (out.at(-1).cut = true) : (cut = true);
      continue;
    }
    if (w === "\\n") {
      line = true;
      continue;
    }
    // A dash on its own isn't a word, so it goes with the word before it.
    const [a, b] = (wordsOf(w).length ? times[k++] : times[k - 1]) ?? [0, 0],
      parts = w.split(/\{[^}]*\}/).map(bare),
      first = braces;
    braces += parts.length - 1;
    out.push({ w, from: start + a, to: start + b, parts, first, line });
    line = false;
  }
  if (cut && out.length) out[0].fresh = true;
  return out;
}
// The values of the braces in a sentence, read from the sentence as it would be said.
export function filled(raw, said) {
  const solid = unmarked(raw).split(/\{[^}]*\}/).map((s) => bare(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${solid.join("(.*?)")}$`, "s").exec(said)?.slice(1) ?? [];
}
export const wording = ({ parts, first }, values) => parts.map((s, k) => (k ? (values[first + k - 1] ?? "") : "") + s).join("");

// ---------------------------------------------------------------- captions
const SHOWN = 0.08, // how long before its first word a caption appears, in seconds
  STAYS = 0.35, // and how long it stays after its last word, if no other one follows
  NEAR = 0.7; // the longest silence in which it stays until the next one comes
const set = (s) => new Set(s.split(" "));
const JOINT = set("and but or so because that which who when where while if as than whatever before after until since though"),
  PREP = set("in on at with from for to by into through without inside about across between over under"),
  TIGHT = set("a an the of to in on at for with from by and or but its their his her our your my this that these those is are was were be been it as than every each more most how very no not all nearly almost only just has have had can could would will may might don't doesn't didn't can't isn't they he she we you i who which about into because if when so"),
  LOOSE = set("it them him us me out right wrong up down away itself themselves alone too again"),
  AFTER = set("percent hours tokens moves times attempts updates words tries in out to p.m a.m"),
  PAIRS = new Set(["talking about", "goes through", "well as", "such as", "how much", "how likely", "how easy", "how easily", "so far", "at first", "at most"]),
  NUMBERS = set("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion");
const core = (w) => w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
const number = (w) => /^\d/.test(core(w)) || core(w).split("-").some((x) => NUMBERS.has(x));
// How bad it is to begin a new caption between two words. Below 0 it is a good place, and the best ones are where the
// picture changes, too: after a comma almost always.
const between = (a, b) => apart(a.w, b.w) - (a.shot === b.shot ? 0 : /[,:;—]["”’']?$/.test(a.w) ? 40 : 14);
function apart(a, b) {
  if (tied(a, b)) return 100;
  const p = core(a),
    n = core(b),
    quote = /^["“‘(]/.test(b) ? -10 : 0;
  if (/[:;—]["”’']?$/.test(a)) return quote - 16;
  if (/,["”’']?$/.test(a)) return number(a) && number(b) ? 10 : quote - 14;
  if (PAIRS.has(`${p} ${n}`)) return 30;
  let c = quote;
  if (TIGHT.has(p) || PREP.has(p)) c += /^(an?|the)$/.test(p) ? 20 : 14;
  if (/['’]s$|s['’]$/.test(a)) c += 14;
  if (/^[A-Z]/.test(a) && /^[A-Z]/.test(b)) c += 14;
  if (LOOSE.has(n)) c += 10;
  if (number(a) && (number(b) || AFTER.has(n))) c += 14;
  if (/(hundred|thousand|million)$/.test(p) && n === "and") c += 40;
  if (n === "of") c += 5;
  return c - (JOINT.has(n) ? 7 : PREP.has(n) ? 4 : 0);
}
const long = (words) => words.reduce((n, w) => n + w.w.length + 1, -1);
// The best way to divide words into groups. cost(group, i, j) is what it costs to have the words from i to j in one.
function cheapest(words, cost) {
  const best = [{ c: 0 }];
  for (let j = 1; j <= words.length; j++)
    for (let i = 0; i < j; i++) {
      if (!best[i]) continue;
      const more = cost(words.slice(i, j), i, j, best[i].n ?? 0);
      if (more == null) continue;
      const c = best[i].c + more + (j < words.length ? between(words[j - 1], words[j]) : 0);
      if (!best[j] || c < best[j].c) best[j] = { c, from: i, n: (best[i].n ?? 0) + 1 };
    }
  const out = [];
  for (let j = words.length; j > 0; j = best[j].from) out.unshift(words.slice(best[j].from, j));
  return out;
}
// Divides a sentence into captions with at most this many letters.
function cut(words, most, set) {
  // Between two marks it is only divided if it is too long.
  if (set && long(words) <= most) return [words];
  if (long(words) <= Math.min(most, 46) || (long(words) <= most && !words.slice(0, -1).some((x, i) => /[,:;]["”’']?$/.test(x.w) || x.shot !== words[i + 1].shot))) return [words];
  return cheapest(words, (part, i, j) => {
    const n = long(part),
      lasts = part.at(-1).to - part[0].from;
    if (n > most && part.length > 1) return null;
    let c = 11 + ((42 - Math.min(n, 42)) / 42) ** 2 * 22 + (n > 52 ? 2 : 0);
    if (part.length < words.length) c += (part.length <= 2 ? 26 : Math.max(0, 18 - n) * 1.6) + Math.max(0, 0.9 - lasts) * 22;
    return c;
  });
}
// How much worse it is to begin a new line between a and b, in letters. The longer line of a caption should be short, but a
// line shouldn't end with a small word that belongs to the next one.
const HANGS = set("a an the of to in on at for with from by and or but its it is are was were be that this than as only not very so if when because one more"),
  NAMES = set("a an the wrong right whole same best new different"),
  RETURNS = set("up out off down away back too again it them"),
  FEW = set("two three four six eight");
export function parting(w, next) {
  const [a, b] = [w.toLowerCase(), core(next)];
  return (tied(a, next) ? 50 : 0) + (HANGS.has(a) ? 5.7 : 0) + (NAMES.has(a) ? 4 : 0) - (/[,:;.]["”’']?$/.test(a) ? 4.3 : 0) + (RETURNS.has(b) ? 5 : 0) + ((FEW.has(a) || /^\$?\d+$/.test(a)) && !/^(out|to)$/.test(b) ? 4 : 0);
}
// The same for a title, whose lines are shorter: they begin with a word such as "that" or "with" rather than end with it, and
// the verb of a sentence is a good first word, too.
const ASKS = set("why what which who whether how where"),
  BEGINS = new Set([...JOINT, ...PREP, ...ASKS, "of"]),
  WHO = set("i you he she it we they"),
  IS = set("is are was were has have had can could will would must should"),
  WHOSE = set("my your his her its our their");
const rate = (a, b, c) => /^\d/.test(a) && b === "in" && /^\d/.test(c); // 2 in 100
export function sense(words, c) {
  const [last, a, b, next] = [words[c - 2] ?? "", words[c - 1], words[c], words[c + 1] ?? ""].map(core),
    away = b === "out" && next === "of"; // out of ten
  let cost = parting(words[c - 1], words[c]) - (away ? 5 : 0) + (rate(last, a, b) || rate(a, b, next) ? 8 : 0);
  if (/^(an?|the)$/.test(a)) cost += 4;
  else if (a === "how") cost += 9;
  else if (WHOSE.has(a)) cost += 7;
  else if (WHO.has(a) && BEGINS.has(last)) cost += 4; // what it / means
  else if (!HANGS.has(a) && !ASKS.has(b) && (TIGHT.has(a) || BEGINS.has(a))) cost += 4;
  if (IS.has(b) && !HANGS.has(a) && !WHO.has(a) && !BEGINS.has(a)) return cost - 4.5;
  return cost - ((BEGINS.has(b) || away) && !BEGINS.has(a) ? 3 : 0);
}
// The same for the two lines of a caption, where one word alone isn't a good line
const BIG = set("hundred thousand million billion");
function turned(words, c) {
  const [a, b] = [words[c - 1].w, words[c].w],
    [last, x, y, next] = [words[c - 2]?.w ?? "", a, b, words[c + 1]?.w ?? ""].map(core),
    ends = (w, verb) => PREP.has(w) && w !== "to" && IS.has(verb);
  let cost = parting(a, b) + (c === 1 && !a.includes(",") ? 4 : 0) + (c === words.length - 1 ? 6.7 : 0);
  if (/[,:;.]["”’')\]]*$/.test(a)) return cost;
  if (BIG.has(y)) cost += 12; // half a / million
  else if (number(a) && !TIGHT.has(y) && !BEGINS.has(y)) cost += FEW.has(x) || HANGS.has(x) || /^\d+$/.test(x) ? 4 : 8; // eighteen / minutes
  if (/^(have|has|had)$/.test(x) && !IS.has(last)) cost += 5.7; // people have / a lot of friends
  if (x === "off" && /^(an?|the)$/.test(y)) cost += 5.7; // eight minutes off / the average
  if (c < words.length - 1 && /[,:;.]["”’')\]]*$/.test(b)) cost += 5; // the average / gap, ten
  if (ends(x, y) && HANGS.has(x)) cost -= 5.7; // the gap that people wait in / is long
  if (ends(y, next)) cost += 5.7;
  return cost;
}
// Divides a caption into lines. One of two lines can have more letters than most if the sentence breaks better there. over(line)
// is how much too wide a line is for the page, if that is known.
export function divided(words, most, rows, over = () => 0) {
  const by = words.flatMap((x, i) => (i && x.line ? [i] : []));
  if (by.length) return [0, ...by].map((from, i) => words.slice(from, by[i]));
  const n = Math.min(rows, Math.ceil(long(words) / most));
  if (n < 2) return [words];
  if (n === 2) {
    const cost = (c) => {
        const two = [words.slice(0, c), words.slice(c)];
        return Math.max(...two.map(long)) + turned(words, c) + 99 * Math.max(...two.map(over));
      },
      best = words.slice(1).reduce((best, _, i) => (cost(i + 1) < cost(best) ? i + 1 : best), 1);
    return [words.slice(0, best), words.slice(best)];
  }
  const even = long(words) / n,
    all = cheapest(words, (part, i, j, before) => (before >= n || (before === n - 1 && j < words.length) ? null : ((long(part) - even) / 3) ** 2));
  return all;
}
// Quotation marks and apostrophes as they are printed
export const curly = (s) => s.replace(/(^|[\s([—–-])"/g, "$1“").replace(/"/g, "”").replace(/(^|[\s([“])'(?=[A-Za-z])/g, "$1‘").replace(/'/g, "’");
// Where the words of a text are said: for each word its place in heard, or -1. The words are looked for in heard from one
// place to another, and they stay in order. Of all ways to find as many as possible, this takes the one whose words are
// closest together, or the first of them.
export function follow(words, heard, from, to) {
  const n = to - from,
    best = new Array(n).fill(null); // the best way that ends at each place
  for (const [i, word] of words.entries()) {
    if (!word) continue;
    const found = [];
    let near = null, // the best earlier way, if the distance counts, and if it is so long that it doesn't matter
      far = null;
    for (let j = 0; j < n; j++) {
      if (heard[from + j][0] === word) {
        let way = { worth: 1 - Math.min(0.45, 0.01 * j), i, j, last: null };
        const a = near && near.worth - 0.02 * (j - near.j - 1),
          b = far && far.worth - 0.5,
          last = a != null && a >= (b ?? -1) ? near : far;
        if (last && 1 + Math.max(a, b) > way.worth) way = { worth: 1 + Math.max(a, b), i, j, last };
        found.push(way);
      }
      const w = best[j];
      if (!w) continue;
      if (!near || w.worth > near.worth - 0.02 * (j - near.j)) near = w;
      if (!far || w.worth > far.worth) far = w;
    }
    for (const w of found) if (!best[w.j] || w.worth > best[w.j].worth) best[w.j] = w;
  }
  const out = words.map(() => -1);
  let way = best.reduce((a, b) => (b && (!a || b.worth > a.worth) ? b : a), null);
  for (; way; way = way.last) out[way.i] = from + way.j;
  return out;
}
// The captions of a film, each with the time at which it comes and goes and with its lines.
export function captions(plan, most, rows) {
  const out = [];
  let words = [],
    scene = null;
  // Captions belong to one scene. If the next one begins with a pause, the last caption can stay a little longer.
  const over = plan.shots.reduce((all, s, i) => ((all[s.scene] = s.start + s.dur + (plan.shots[i + 1]?.silent ? STAYS : 0)), all), []);
  // The last scene stays until the film is over.
  over[over.length - 1] = plan.total;
  const flush = (set) => {
    if (words.length) {
      for (const part of cut(words, most * rows, set)) {
        const lines = divided(part, most, rows);
        out.push({
          scene,
          from: Math.max(scene ? over[scene - 1] : 0, part[0].from - SHOWN),
          to: Math.min(over[scene], part.at(-1).to + STAYS),
          end: part.at(-1).to,
          rows: lines,
          stretched: lines.some((line) => long(line) > most), // see crowded in run.js
        });
      }
    }
    words = [];
  };
  for (const shot of plan.shots) {
    if (shot.scene !== scene) flush(), (scene = shot.scene);
    // What the picture shows itself isn't there twice.
    if (shot.quoted) {
      flush();
      continue;
    }
    const marked = lines(shot),
      set = marked.some((x) => x.cut || x.fresh);
    for (const x of marked) {
      if (x.fresh) flush();
      // A number that changes counts as three digits.
      const w = wording(x, x.parts.map((_, k) => shot.known?.[x.first + k] ?? "000").reduce((all, v, k) => ((all[x.first + k] = v), all), []));
      words.push({ ...x, shot: shot.i, w });
      if (x.cut || /[.?!…]["”’')\]]*$/.test(w)) flush(set);
    }
  }
  flush();
  out.forEach((c, i) => {
    const next = out[i + 1];
    c.follows = i > 0 && out[i - 1].joined;
    c.joined = next?.scene === c.scene && next.from + SHOWN - c.end < NEAR;
    if (c.joined) c.to = next.from;
  });
  return out;
}
