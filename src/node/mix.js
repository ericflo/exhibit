// Puts the whole sound of a film together: what its program says about it, which is the score, and recordings of what a program
// can't compute, which are the voices, the music, and the sounds that it only describes. Nothing is asked of any service here, and
// the same files always give the same sound.
//
// Whoever has recorded something writes a list of it. There can be several lists, for example one for each narrator and one for the
// music:
//
//   { voice?, recordings: [
//       { file, lines: [FIRST, LAST], words: [[WORD, START, END], …] },   the sentences FIRST to LAST of the score
//       { file, prompt, key?, tempo?, beats?, take?, bars?: [FIRST, LONG] },   music, described as in the score
//       { file, about }, … ] }   a sound, described as in the score
//
// START and END say when a word is said, in seconds from the beginning of the file. bars says when the first bar of a piece begins
// and how long a bar is. Without it, that is found from the tempo. voice is the name of the narrator.
import { spawnSync } from "node:child_process";
import { Fault } from "../lang/lex.js";
import { flatten } from "../lang/run.js";
import { Tape, keyOf } from "../stage/sound.js";
import { bars } from "./bars.js";
import { band, decibels, factor, fft, loudest, loudness, only, power, quantile, weighted } from "./levels.js";
import { lay, spoken } from "./narration.js";
import { heard, score } from "./score.js";
import { RATE } from "./sound.js";

// How loud the parts are against each other, in dB. In a program, loud says how much louder something is than usual.
const LOUD = -14, // LUFS, the whole film
  PEAK = -2, // and no moment is above this
  MUSIC = 21, // by which the music is softer than the narrator who speaks over it
  REST = 6, // and by which it is louder when nobody speaks
  CLEAR = 4.5, // less of it from 1 to 4 kHz, where speech is understood
  SOUND = 17, // by which the loudest 0.4 seconds of a sound are softer than the narration
  YIELD = 2, // by which the music makes room for a loud sound
  SIDES = 0.55, // from the middle to the edge of the picture, as a part of the way to one ear
  ROOM = [0.14, 0.16], // the sounds are in a small room: how much of it is heard, and the seconds in which that fades to 37%
  STEP = 0.01; // seconds, for everything that changes slowly
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)),
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  PIECE = ["prompt", "key", "tempo", "beats", "take"],
  asked = (p) => JSON.stringify(PIECE.map((k) => p[k] ?? null)),
  brief = (s) => `“${s.length > 50 ? `${s.slice(0, 50).trim()}…` : s}”`,
  // A list with a number for each STEP, read at a sample
  along = (xs) => (i) => {
    const at = Math.max(0, i / (STEP * RATE) - 0.5),
      k = Math.min(Math.floor(at), xs.length - 2);
    return xs[k] + Math.min(1, at - k) * (xs[k + 1] - xs[k]);
  },
  // A number of the score as a function of time. It is one number, or a list of [moment, number].
  course = (v, to = (x) => x) => {
    if (!Array.isArray(v)) return () => to(v);
    const points = v.map(([m, x]) => [m.at, to(x)]);
    return (t) => points.slice(1).reduce((y, [u, x], i) => y + (x - points[i][1]) * clamp((t - points[i][0]) / Math.max(1e-6, u - points[i][0]), 0, 1), points[0][1]);
  };

// program: a film. lists: the lists of recordings. open: reads a file of one, for so many ears and at another pitch. The result has
// the sound for both ears, its parts, the times of the words for voice.json, and notes about what is missing or not as usual.
// without: what isn't heard, which can be the "voice", the "music" and the "sounds". Everything else stays where it is.
export function mix(program, lists, open, without = []) {
  const { film } = program,
    all = lists.flatMap((l) => l.recordings),
    notes = [],
    time = (voice) => ((film.voice = voice), (film.plan = null), program.rebuild());
  time(null);
  const { speakers, lines } = score(program, null, []),
    laid = lay(lines, sentences(lines, all, open)),
    { seconds } = laid,
    voice = { voice: lists.find((l) => l.voice)?.voice ?? "narrator", lines: lines.map((l) => l.words.join(" ")), shots: laid.shots, mixed: true },
    says = spoken(laid, (i) => ({ ...speakers[lines[i].speaker], ...lines[i] })),
    kept = (part) => !without.includes(part);
  for (const { after, by, still } of laid.longer) {
    const word = lines[still.i].words[still.word]?.replace(/[.,;:!?…]+$/, "");
    if (by > 0.05) notes.push(`The silence after ${brief(lines[after].words.join(" "))} is ${by.toFixed(1)} s longer, because something ${word ? `that starts at “${word}”` : "in the picture"} moves for ${still.long} s.`);
  }
  time(voice);
  const sounds = heard(program),
    plan = score(program, null, sounds),
    n = says.length,
    pieces = kept("music") ? plan.music : [],
    music = played(pieces, all, seconds, open, notes),
    talk = quieter(music, says);
  changed(music, pieces, seconds);
  const effects = placed(program, kept("sounds") ? plan.effects : [], sounds.filter((m) => !m.music), all, { seconds, level: loudness([says, says]), open });
  room(effects);
  makeRoom(music, effects, loudness([says, says]));
  return { ears: [0, 1].map((e) => Float32Array.from({ length: n }, (_, i) => (kept("voice") ? says[i] : 0) + music.ears[e][i] + effects[e][i])), voice, seconds, notes, says, music: music.ears, effects, talk };
}

// The recordings of the sentences, with their samples. All sentences have to be in one of them, with the words that they have now.
function sentences(lines, all, open) {
  const found = all.filter((r) => r.lines);
  for (const r of found) {
    const [first, last] = r.lines,
      words = lines.slice(first, last + 1).flatMap((l, i) => l.words.map((w) => [w, first + i])),
      k = words.findIndex(([w], k) => w !== r.words[k]?.[0]);
    if (k >= 0 || words.length !== r.words.length)
      throw new Fault(`The recording ${r.file} says ${brief(r.words[Math.max(0, k)]?.[0] ?? "nothing")} where the film has ${brief(k < 0 ? "nothing" : words[k][0])}.`, null, `The sentence ${brief(lines[k < 0 ? last : words[k][1]]?.words.join(" ") ?? "")} has to be recorded again.`);
  }
  const none = lines.find((l, i) => l.words.length && !found.some(({ lines: [a, b] }) => a <= i && i <= b));
  if (none) throw new Fault(`There is no recording of the sentence ${brief(none.words.join(" "))}.`, null, "A list of recordings says which sentences of the score are in each file: lines: [0, 3]");
  // Of several recordings of a sentence, only the first is read.
  const used = new Set(lines.map((l, i) => l.words.length && found.find(({ lines: [a, b] }) => a <= i && i <= b)));
  return found.filter((r) => used.has(r)).map((r) => ({ ...r, y: open(r, 1)[0] }));
}

// The music, as loud as its pieces are. They come and go on a bar. Where one follows another at once, they change places there.
// { ears, plays }: plays says when each of them is heard, for what is changed in them later
function played(list, all, seconds, open, notes) {
  const n = Math.round(seconds * RATE),
    ears = [new Float64Array(n), new Float64Array(n)],
    known = new Map(),
    plays = list.filter((p) => p.prompt).map((p) => ({ ...p, at: p.from.at })).sort((a, b) => a.at - b.at);
  let last = null; // the piece that was read last, because the same one often goes on
  const read = (p) => {
    const key = asked(p);
    if (last?.key !== key) {
      const r = all.find((r) => r.prompt && asked(r) === key);
      if (!r) throw new Fault(`There is no recording of the music ${brief(p.prompt)}${p.take == null ? "" : `, take ${p.take}`}.`, null, "A list of recordings has the same words, key, tempo and take as the score.");
      last = { key, r, y: open(r, 2) };
    }
    if (!known.has(key)) known.set(key, measured(last.y, last.r, p));
    return { ...known.get(key), y: last.y };
  };
  let enters = plays[0]?.at; // when the bar begins with which the next piece comes in
  plays.forEach((p, i) => {
    const { y, at, bar, long, gain } = read(p),
      next = plays[i + 1],
      goes = p.until?.at,
      cut = next?.in === 0,
      begin = at[(p.bar ?? 1) - 1],
      name = `${brief(p.prompt)}${p.take == null ? "" : `, take ${p.take},`}`;
    if (begin == null) throw new Fault(`The music ${name} has ${at.length} bars, so it can’t begin with bar ${p.bar}.`);
    // It goes at its word, or on the bar line that is nearest to the word of the next one, or exactly there if that comes by cut.
    const most = enters + long - begin,
      lines = at.slice(p.bar ?? 1).map((t) => enters + t - begin),
      wanted = goes ?? next?.at ?? seconds,
      leaves = goes != null ? goes + (p.out ?? 0.02) : !next ? Math.min(seconds, most) : cut || !lines.length ? Math.min(next.at, most) : lines.reduce((a, b) => (Math.abs(b - next.at) < Math.abs(a - next.at) ? b : a)),
      follows = i > 0 && plays[i - 1].until == null,
      // The new one is heard a little before its bar, while the old one goes.
      over = (x) => Math.round((x.in === 0 ? 0.01 : (x.in ?? 0.5)) * RATE),
      pre = follows ? over(p) : 0,
      grows = follows ? 0 : Math.round((p.in ?? 0) * RATE),
      falls = goes != null ? Math.round((p.out ?? 0.02) * RATE) : next ? over(next) : 0,
      from = Math.round(begin * RATE) - pre,
      to = Math.round((begin + leaves - enters) * RATE),
      start = Math.round(enters * RATE) - pre;
    if (wanted - leaves > (next && goes == null ? 0.6 * bar : 0.1)) notes.push(`The recording of the music ${name} ends ${(wanted - leaves).toFixed(1)} s too early.`);
    Object.assign(p, { enters: start / RATE, pre: pre / RATE, leaves, falls: falls / RATE });
    for (let j = 0; j < to - from; j++) {
      const t = start + j;
      if (t < 0 || t >= n || from + j < 0) continue;
      let g = gain;
      if (j < pre) g *= Math.sin(((j / pre) * Math.PI) / 2);
      if (j < grows) g *= Math.sin(((j / grows) * Math.PI) / 2) ** 1.6;
      if (j >= to - from - falls) g *= Math.cos((((j - (to - from) + falls) / falls) * Math.PI) / 2) ** (goes != null ? 1.6 : 1);
      ears.forEach((e, k) => (e[t] += g * (y[k][from + j] ?? 0)));
    }
    enters = goes != null && next ? next.at : leaves;
  });
  for (const e of ears) {
    for (let i = 0; i < 0.05 * RATE; i++) e[i] *= (i / (0.05 * RATE)) ** 1.5;
    for (let i = 0; i < RATE; i++) e[n - 1 - i] *= (i / RATE) ** 1.5;
  }
  return { ears, plays };
}
// What is known of a piece: when each of its bars begins, and how much louder it has to be, so that the louder bars of all pieces
// are equally loud
function measured(y, r, { tempo, beats = 4 }) {
  const long = y[0].length / RATE,
    { first, bar } = r.bars ? { first: r.bars[0], bar: r.bars[1] } : tempo ? bars(y, tempo, beats) : { first: 0, bar: long },
    at = [];
  for (let t = first; t + bar <= long - 0.2; t += bar) at.push(t);
  if (!at.length) at.push(0);
  const ears = y.map(weighted),
    loud = at.map((t) => {
      const a = Math.round(t * RATE),
        b = Math.min(y[0].length, Math.round((t + bar) * RATE));
      let sum = 0;
      for (const e of ears) for (let i = a; i < b; i++) sum += (e[i] * e[i]) / (b - a) / 2;
      return 10 * Math.log10(sum + 1e-12);
    });
  return { at, bar, long, gain: factor(-20 - quantile(loud, 0.8)) };
}
// Makes the music softer while somebody speaks, and softer still where speech is understood. In the mean, it is then as far below
// the voice as it should be.
function quieter(music, says) {
  const e = Array.from(power([says], STEP), Math.sqrt),
    soft = decibels(quantile(e, 0.95)) - 30,
    speaks = new Float64Array(e.length + 1); // from 0 to 1, whether somebody speaks
  let hold = 0,
    v = 0;
  e.forEach((x, k) => {
    hold = decibels(x) > soft ? 35 : hold - 1;
    v += hold > 0 ? (1 - v) * 0.12 : -v * 0.022;
    speaks[k] = v;
  });
  speaks[e.length] = speaks[e.length - 1];
  if (!music.plays.length) return speaks;
  const g = along(speaks),
    less = 1 - factor(-CLEAR);
  for (const y of music.ears) {
    const speech = band(y, 1000, 4000);
    for (let i = 0; i < y.length; i++) y[i] = (y[i] - less * g(i) * speech[i]) * factor(-REST * g(i));
  }
  const counts = Array.from(power([says], 0.05), (x, k) => speaks[5 * k + 2] > 0.8 && 10 * Math.log10(x + 1e-12) > soft),
    mean = (ears) => 10 * Math.log10(power(ears.map(weighted), 0.05).reduce((sum, x, k) => sum + (counts[k] ? x : 0), 0) / counts.filter(Boolean).length + 1e-12),
    gain = factor(mean([says]) - MUSIC - mean(music.ears));
  if (gain < Infinity) for (const y of music.ears) for (let i = 0; i < y.length; i++) y[i] *= gain;
  return speaks;
}
// What the score says about the music: how loud it is, and what is left of it above or below a pitch. This comes after its level
// has been measured, so it changes nothing in other places. A music without a description is such a change of the one that is
// playing, until its word, or until other music begins.
function changed({ ears, plays }, list, seconds) {
  const count = Math.round(seconds / STEP) + 1,
    changes = list.filter((p) => !p.prompt).map((p) => ({ ...p, a: p.from.at, b: p.until?.at ?? Math.min(seconds + 9, ...plays.filter((x) => x.at > p.from.at).map((x) => x.at)) }));
  for (const [what, none] of [["loud", 1], ["above", Math.log2(20)], ["below", Math.log2(20000)]]) {
    if (!list.some((p) => p[what] != null)) continue;
    const pitch = what !== "loud",
      to = pitch ? Math.log2 : undefined,
      own = plays.map((p) => (p[what] == null ? null : course(p[what], to))),
      level = new Float64Array(count).fill(none),
      amount = new Float64Array(count); // how much of the music goes through the filter
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) * STEP;
      let sum = 0,
        all = 0,
        through = 0;
      plays.forEach((p, i) => {
        const here = smooth(p.pre ? (t - p.enters) / p.pre : +(t >= p.enters)) * (1 - smooth(p.falls && !p.until ? (t - p.leaves + p.falls) / p.falls : +(t > p.leaves)));
        if (!here) return;
        all += here;
        if (own[i]) through += here;
        if (own[i] || !pitch) sum += here * (own[i]?.(t) ?? none);
      });
      if (all) (level[k] = pitch ? (through ? sum / through : none) : sum / all), (amount[k] = through / all);
    }
    for (const c of changes) {
      if (c[what] == null) continue;
      const now = course(c[what], to),
        [grows, falls] = [c.in, c.out].map((x) => Math.max(0.02, x ?? 0));
      for (let k = Math.max(0, Math.floor(c.a / STEP)); k < count && (k + 0.5) * STEP < c.b + falls; k++) {
        const t = (k + 0.5) * STEP,
          here = smooth((t - c.a) / grows) * (1 - smooth((t - c.b) / falls));
        level[k] = pitch && !amount[k] ? now(t) : level[k] + (now(t) - level[k]) * here;
        amount[k] += (1 - amount[k]) * here;
      }
    }
    for (const y of ears)
      if (pitch) only(y, what === "above", along(level), along(amount));
      else for (let i = 0, g = along(level); i < y.length; i++) y[i] *= g(i);
  }
}

// The sounds, each as loud as it should be against the narration, and where it is
function placed(program, list, marks, all, { seconds, level, open }) {
  const n = Math.round(seconds * RATE),
    ears = [new Float64Array(n), new Float64Array(n)],
    turns = new Map(); // how often each description was used
  list.forEach((x, k) => {
    const start = x.from.at,
      falls = x.until ? Math.max(0.015, x.out ?? 0) : 0.015,
      end = Math.min(seconds, x.until ? x.until.at + falls : seconds),
      long = Math.round((end - start) * RATE);
    if (long <= 0) return;
    const y = x.about ? recorded(x, long, all, turns, open) : computed(program, marks[k], long),
      m = y[0].length,
      gain = factor(level - SOUND - loudest(y.length > 1 ? y : [y[0], y[0]])),
      loud = course(x.loud ?? 1),
      place = course(x.place ?? 0),
      o = Math.round(start * RATE);
    let g = [0, 0];
    for (let i = 0; i < m; i++) {
      const t = i / RATE;
      // Where it is and how loud can change, but not within a thousandth of a second.
      if (i % 48 === 0) {
        const at = start + t,
          side = SIDES * clamp(place(at), -1, 1),
          now = gain * loud(at) * (x.in ? smooth(t / x.in) : 1) * (x.until ? 1 - smooth((at - x.until.at) / falls) : 1);
        g = [now * Math.sqrt(1 - side), now * Math.sqrt(1 + side)];
      }
      if (o + i < 0 || o + i >= n) continue;
      const close = Math.min(1, (m - 1 - i) / (0.015 * RATE));
      ears.forEach((e, k) => (e[o + i] += (y[k] ?? y[0])[i] * g[k] * close));
    }
  });
  return ears;
}
// A sound that only has a description. If there are several recordings of it, they take turns. One with a word at which it ends goes
// on until then, if need be in several rounds.
function recorded(x, long, all, turns, open) {
  const found = all.filter((r) => r.about === x.about && !r.lines),
    turn = turns.get(x.about) ?? 0;
  if (!found.length) throw new Fault(`There is no recording of the sound ${brief(x.about)}.`, null, 'A list of recordings has it with the same words: { "file": "…", "about": "…" }');
  turns.set(x.about, turn + 1);
  let y = open(found[turn % found.length], 2, x.pitch ?? 1);
  if (!x.until || y[0].length >= long) return y.map((e) => e.subarray(0, long));
  const over = Math.min(Math.round(0.05 * RATE), y[0].length >> 2),
    out = y.map(() => new Float32Array(long));
  for (let at = 0, k = turn; at < long; at += y[0].length - over) {
    if (k > turn) y = open(found[k % found.length], 2, x.pitch ?? 1);
    k++;
    y.forEach((e, ear) => {
      for (let i = 0; i < e.length && at + i < long; i++) out[ear][at + i] += e[i] * (at ? Math.min(1, i / over) : 1) * Math.min(1, (e.length - 1 - i) / over);
    });
  }
  return out;
}
// A sound that is a function of the program, until nothing more is heard of it, but not longer than this many samples
const BLOCK = RATE / 10;
function computed(program, m, long) {
  if (moves(m)) return live(program, m, long);
  const { f, wide, pitch = 1 } = m,
    blocks = [], // for both ears in turns, if it has two
    at = (i) => f((i / RATE) * pitch),
    size = (v) => (wide ? Math.max(Math.abs(v[0] || 0), Math.abs(v[1] || 0)) : Math.abs(v || 0));
  let most = 0,
    still = 0, // for how many blocks it has been silent
    end = 0;
  for (let b = 0; b * BLOCK < long; b++) {
    const from = b * BLOCK,
      count = Math.min(BLOCK, long - from),
      every = still < 5 ? 1 : 48; // Of a sound that seems to be over, only one sample in a thousandth of a second is tried.
    let loud = 0;
    if (every > 1) {
      for (let i = 0; i < count; i += every) loud = Math.max(loud, size(at(from + i)));
      if (loud <= most * 3e-4) {
        still++;
        continue;
      }
    }
    for (const k of every > 1 ? [b - 1, b] : [b]) {
      const y = (blocks[k] = Array.from({ length: wide ? 2 : 1 }, () => new Float32Array(BLOCK)));
      for (let i = 0; i < count; i++) {
        const v = at(k * BLOCK + i);
        y.forEach((e, ear) => (e[i] = (wide ? v[ear] : v) || 0));
        loud = Math.max(loud, size(v));
      }
    }
    most = Math.max(most, loud);
    still = loud > most * 3e-4 ? ((end = from + count), 0) : still + 1;
  }
  return Array.from({ length: wide ? 2 : 1 }, (_, ear) => {
    const out = new Float32Array(end);
    for (let b = 0; b * BLOCK < end; b++) if (blocks[b]) out.set(blocks[b][ear].subarray(0, end - b * BLOCK), b * BLOCK);
    return out;
  });
}
// Whether the function of a sound becomes another one while it is heard, because it reads a number that moves
const moves = ({ steps, start, wide }) =>
  steps.some(([t, , , , , f], k) => {
    const before = steps[k - 1]?.[5];
    return before && [0.013, 0.037, 0.061, 0.089].some((d) => ((a, b) => (wide ? a[0] !== b[0] || a[1] !== b[1] : a !== b) && !(a !== a && b !== b))(f(t - start + d), before(t - start + d)));
  });
// Such a sound is computed as on a page, with a new function sixty times a second.
function live(program, m, long) {
  const { R } = program,
    tape = new Tape(RATE),
    out = [new Float32Array(long), new Float32Array(long)],
    key = keyOf(m),
    quiet = 0.02; // the tape compresses what is above 0.8
  let T = m.start;
  for (let at = 0; at < long; at += RATE / 60) {
    const clock = (R.clock = m.start + at / RATE),
      now = flatten(program.frame()).find((x) => x.m === "sound" && keyOf(x) === key);
    if (!now) break;
    if (Math.abs(clock - T) > 0.12) T = clock;
    T = tape.fill([{ ...now, key, left: quiet, right: quiet }], T, ...out.map((e) => e.subarray(at, at + RATE / 60)));
  }
  for (const e of out) for (let i = 0; i < long; i++) e[i] /= quiet;
  return m.wide ? out : [out[0]];
}
// The sounds share a small room: noise that fades away, another one for each ear
function room(effects) {
  const [share, fades] = ROOM,
    size = 1 << 17,
    tail = Math.round(0.9 * RATE),
    block = size - tail,
    keeps = 1 - Math.exp((-2 * Math.PI * 5200) / RATE); // what is above 5.2 kHz is lost on the walls
  effects.forEach((y, ear) => {
    const random = dice(1234567 + ear),
      hr = new Float64Array(size),
      hi = new Float64Array(size),
      dry = y.slice();
    let a = 0,
      b = 0,
      energy = 0;
    for (let i = 0; i < tail; i++) {
      a += keeps * (Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random()) - a);
      b += keeps * (a - b);
      hr[i] = i < 0.007 * RATE ? 0 : b * Math.exp(-i / RATE / fades);
      energy += hr[i] ** 2;
    }
    for (let i = 0; i < tail; i++) hr[i] *= share / Math.sqrt(energy);
    fft(hr, hi);
    for (let o = 0; o < y.length; o += block) {
      const re = new Float64Array(size),
        im = new Float64Array(size);
      re.set(dry.subarray(o, o + block));
      if (!re.some(Boolean)) continue;
      fft(re, im);
      for (let i = 0; i < size; i++) [re[i], im[i]] = [re[i] * hr[i] - im[i] * hi[i], re[i] * hi[i] + im[i] * hr[i]];
      fft(re, im, true);
      for (let i = 0; i < size && o + i < y.length; i++) y[o + i] += re[i];
    }
  });
}
// Random numbers from 0 to 1, the same ones each time
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// The music makes room for loud sounds.
function makeRoom({ ears, plays }, effects, level) {
  if (!plays.length) return;
  const near = factor(level - 10.6),
    loud = Array.from(power(effects.map(weighted), STEP), (x) => Math.min(1, Math.sqrt(x) / near)),
    shape = Array.from({ length: 21 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 20)),
    all = shape.reduce((a, b) => a + b, 0),
    g = along(loud.map((_, k) => shape.reduce((s, h, i) => s + h * (loud[k + i - 10] ?? 0), 0) / all));
  for (const y of ears) for (let i = 0; i < y.length; i++) y[i] *= factor(-YIELD * g(i));
}

// The samples of a sound file, a list for each ear. At the pitch 2 it is twice as fast and an octave higher.
export function read(file, ears = 1, pitch = 1) {
  const samples = ffmpeg(["-i", file, ...(pitch === 1 ? [] : ["-af", `aresample=${RATE},asetrate=${Math.round(RATE * pitch)}`]), "-f", "f32le", "-ar", String(RATE), "-ac", String(ears), "-"], file).stdout,
    all = new Float32Array(samples.buffer, samples.byteOffset, samples.length >> 2);
  return ears === 1 ? [all] : Array.from({ length: ears }, (_, e) => Float32Array.from({ length: all.length / ears }, (_, i) => all[i * ears + e]));
}
// Writes a sound in the format that the name of the file says. loud: in LUFS. With peak, no moment is above that many dB. This is
// done at four times the rate, so that there is nothing between two samples either.
export function write(file, ears, { loud = LOUD, peak = PEAK } = {}) {
  const both = new Float32Array(2 * ears[0].length);
  ears.forEach((y, e) => y.forEach((v, i) => (both[2 * i + e] = v)));
  const input = Buffer.from(both.buffer),
    from = ["-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", "-"];
  let gain = loud == null ? 0 : loud - loudness(ears);
  const chain = () => `volume=${gain.toFixed(2)}dB,aresample=${4 * RATE},alimiter=limit=${factor(peak).toFixed(3)}:attack=2:release=80:level=0,aresample=${RATE}`;
  if (loud != null)
    for (let i = 0; i < 3; i++) gain += loud - +ffmpeg([...from, "-af", `${chain()},ebur128`, "-f", "null", "-"], file, input).stderr.toString().split("Summary:").at(-1).match(/I:\s*(-?[\d.]+)/)[1];
  // A browser can begin to play an .m4a before it has all of it if its index comes first.
  const how = /\.wav$/i.test(file) ? ["-c:a", loud == null ? "pcm_f32le" : "pcm_s16le"] : ["-b:a", "192k", ...(/\.(m4a|mp4)$/i.test(file) ? ["-movflags", "+faststart"] : [])];
  ffmpeg([...from, ...(loud == null ? [] : ["-af", chain()]), ...how, "-y", file], file, input);
}
function ffmpeg(args, file, input) {
  const done = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", ...args].filter((x) => !input || x !== "-nostdin"), { input, maxBuffer: 2 ** 31 - 1 });
  if (done.error?.code === "ENOENT") throw new Fault("Putting the sound of a film together needs ffmpeg, which isn’t installed.");
  if (done.status) throw new Fault(`ffmpeg can’t work with ${file}: ${done.stderr.toString().trim().split("\n").at(-1)}`);
  return done;
}
