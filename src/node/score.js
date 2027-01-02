// What a film sounds like, as data for whoever makes its sound: who says which words and how, the music, and the other sounds.
// It names no service and no voice. A script for any of them can record the film from this alone.
//
//   { film, seconds?,
//     speakers: { narrator: { about?, pace?, loud?, mood?, above?, below? }, … },
//     lines:    [{ scene, speaker, words, say?: { WORD: { text } or { ipa }, … }, pace?, loud?, mood?, pause, moves, shows }, …],
//     music:    [{ from, until?, in?, out?, prompt?, key?, tempo?, beats?, take?, bar?, loud?, above?, below? }, …],
//     effects:  [{ from, until?, in?, out?, place, loud?, pitch?, about? }, …] }
//
// Lines and words count from 0. A line is a sentence, and a pause belongs to the one before it. say has the words that aren't
// said as they are written, and until or from there are for a word of which only a part is said. moves: how many seconds
// something moves in the picture, and from which word on, or from the beginning of the sentence if that is null. shows: whether
// a new picture comes with the line. A music without a prompt changes the one that is playing, and an effect without about is a
// function of the program.
//
// A moment is { line, word, plus } from the beginning of a word, { line, after, plus } from its end, or { line, plus } from when
// the sentence begins, in seconds. If there is a recording with the times of the words, each moment also has its time, as at.
// What changes while it is heard is a list of [moment, number].
import { wordsOf } from "../lang/captions.js";
import { LEAD, fitted, needed, worded } from "../lang/film.js";
import { flatten } from "../lang/run.js";
import { keyOf, placeOf } from "../stage/sound.js";
import { spelledOut } from "./numbers.js";

const short = (x) => +x.toFixed(3),
  // Without what is usual
  only = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v != null)),
  differs = (a, b) => only(Object.fromEntries(Object.keys(a).map((k) => [k, a[k] === b[k] ? null : a[k]])));

// The sentences of a film. The phrases of one belong to different pictures, but they are read together, if the same speaker says
// them in the same way. at: where each shot of the film begins in them, as { line, word } or { line, after }
function sentences(program) {
  const { film, R } = program,
    lines = [],
    at = [];
  let open = null; // the scene and the speaker of a sentence that isn't over yet
  film.plan.shots.forEach((s, i) => {
    let last = lines.at(-1);
    const start = (more) => lines.push((last = { scene: film.scenes[s.scene].title, speaker: "narrator", words: [], ...more, pause: 0, moves: [], shows: false })),
      speaker = s.who ?? "narrator",
      how = s.silent ? null : differs(R.manners(i), R.manners(i, true)),
      key = JSON.stringify([s.scene, speaker, how]);
    if (s.silent) {
      if (!last) start();
      at.push({ line: lines.length - 1, ...(last.words.length && { after: last.words.length - 1 }) });
      last.pause += Math.max(s.pause, needed(s, []));
      open = null;
      return;
    }
    if (open !== key) start({ speaker, ...how });
    const from = last.words.length;
    at.push({ line: lines.length - 1, ...(from && { word: from }) });
    last.words.push(...worded(program, i));
    last.words.slice(from).forEach((w, k) => {
      const { until, from: since, ...as } = s.as?.[k] ?? {},
        text = s.as?.[k] ? null : spelledOut(w, last.words[from + k - 1], last.words[from + k + 1]);
      if (text || s.as?.[k]) (last.say ??= {})[from + k] = { ...(text ? { text } : as), ...(until && { until: program.constant(until) }), ...(since && { from: program.constant(since) }) };
    });
    last.moves.push(...s.dials.filter((d) => d.time && !d.heard).map((d) => [d.word == null ? from || (d.there ? 0 : null) : from + d.word, short(d.time)]));
    last.shows ||= !!s.shows;
    last.pause = s.pause;
    open = !s.pause && !/[.?!…]["”’')\]]*$/.test(last.words.at(-1)) ? key : null;
  });
  return { lines: lines.map(({ scene, speaker, words, say, pause, moves, shows, ...how }) => ({ scene, speaker, words, ...(say && { say }), ...how, pause: short(pause), moves, shows })), at };
}
// The sounds of a film with what changes in them. The film is played through for that, in so many steps a second.
// steps: [time, loud, place, above, below, f] at each of them. A function that reads a name that changes is another one each time.
export function heard(program, rate = 10) {
  const { R, film } = program,
    { total } = film.plan,
    all = new Map();
  R.ears = true;
  for (let n = 0; n < total * rate; n++) {
    R.clock = n / rate;
    for (const m of flatten(program.frame())) {
      if (m.m !== "sound") continue;
      const key = keyOf(m);
      if (!all.has(key)) all.set(key, { ...m, steps: [] });
      all.get(key).steps.push([R.clock, m.alpha * (m.loud ?? 1), placeOf(m), m.above ?? null, m.below ?? null, m.f]);
    }
  }
  return [...all.values()].sort((a, b) => a.start - b.start);
}
// A number of a sound over time: the points between which it goes along a line. Before the first and after the last it stays the
// same.
function along(steps, k) {
  const points = steps.map((s) => [s[0], s[k]]),
    most = Math.max(...points.map(([, v]) => Math.abs(v))),
    on = ([t, a], [v, c], [u, b]) => Math.abs(a + ((c - a) * (u - t)) / (v - t) - b) < 0.02 * most,
    from = points.findIndex(([, v]) => v !== points[0][1]) - 1,
    to = points.findLastIndex(([, v]) => v !== points.at(-1)[1]) + 1,
    out = [points[from]];
  for (let last = from, i = from + 1; i <= to; i++) if (i === to || !points.slice(last + 1, i + 1).every((x) => on(points[last], points[i + 1], x))) out.push(points[i]), (last = i);
  return out;
}
// marks: what heard() gives, if it is known already
export function score(program, name = null, marks = null) {
  program.frame();
  const { film, R } = program,
    { plan } = film,
    { lines, at } = sentences(program),
    timed = !!film.voice && (!film.voice.lines || !!fitted(film, film.voice)),
    cues = new Map(plan.shots.flatMap((s, i) => s.dials.filter((d) => d.enters && d.cue?.text != null && !d.early).map((d) => [d.id, { ...d, i }]))),
    // A time in the film, from the word of the cue with this number or else from the sentence that is said then
    moment = (time, id) => {
      const d = cues.get(id),
        i = d?.i ?? Math.max(0, plan.shots.findLastIndex((s) => s.start <= time + 1e-6)),
        { start, times } = plan.shots[i],
        spot = at[i],
        here = { line: spot.line };
      let from = start;
      if (d) (here[d.cue.end ? "after" : "word"] = (spot.word ?? 0) + (d.cue.end ? d.last : d.word)), (from += d.cue.end ? times[d.last][1] : times[d.word][0]);
      else if (spot.word) (here.word = spot.word), (from += LEAD);
      else if (spot.after != null) {
        const said = plan.shots.slice(0, i).findLast((s) => !s.silent);
        (here.after = spot.after), (from = said.start + said.times.at(-1)[1]);
      }
      const plus = short(time - from);
      return { ...here, ...(plus && { plus }), ...(timed && { at: short(time) }) };
    },
    sounds = (marks ?? heard(program)).map((m) => {
      const { comes, in: fades, goes, until, out } = m.passage ?? {},
        over = m.steps.at(-1)[0] + 0.15, // when it was there last
        gone = until != null && until <= over ? until : over < plan.total ? Math.max(...plan.shots.map((s) => s.start).filter((x) => x <= over), m.start) : null,
        // While it comes and goes, its loudness is a part of that.
        whole = ((all) => (all.length ? all : m.steps))(m.steps.filter(([t]) => t >= m.start + (fades ?? 0) && (gone == null || t <= gone))),
        // One number, or how it changes
        value = (k) => (whole.every((s) => s[k] === whole[0][k] || Math.abs(s[k] - whole[0][k]) < 1e-9) ? whole[0][k] : along(whole, k).map(([t, v]) => [moment(t), short(v)])),
        loud = value(1),
        fading = m.steps.some(([t, v]) => t > m.start && t < m.start + fades && v < 0.98 * whole[0][1]);
      return {
        music: m.music, from: moment(m.start, comes),
        ...only({ until: gone == null ? null : moment(gone, gone === until ? goes : null), in: fades && !fading ? null : fades, out: gone != null && gone === until ? out : null }),
        ...(m.music ? only({ prompt: m.about, key: m.key, tempo: m.tempo, beats: m.beats, take: m.take, bar: m.bar }) : { place: ((x) => (Array.isArray(x) ? x : short(x)))(value(2)) }),
        ...only({ loud: loud === 1 ? null : loud, pitch: m.pitch, above: value(3), below: value(4), about: m.music ? null : m.about }),
      };
    }),
    speakers = { narrator: {} };
  plan.shots.forEach((s, i) => s.silent || (speakers[s.who ?? "narrator"] = R.manners(i, true)));
  return {
    ...(name && { film: name }), ...(timed && { seconds: short(plan.total) }), speakers, lines,
    music: sounds.filter((x) => x.music).map(({ music, ...x }) => x),
    effects: sounds.filter((x) => !x.music).map(({ music, ...x }) => x),
  };
}
// The same as text, with a sentence, a piece of music or a sound in each line, so that a person can read it too
export function scoreText(score) {
  const rows = (xs) => (xs.length ? `[\n    ${xs.map((x) => JSON.stringify(x)).join(",\n    ")}\n  ]` : "[]");
  return `{\n  ${Object.entries(score).map(([k, v]) => `${JSON.stringify(k)}: ${Array.isArray(v) ? rows(v) : JSON.stringify(v)}`).join(",\n  ")}\n}`;
}
