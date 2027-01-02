// Lays recordings of the sentences of a film out in time. Nothing is made faster or slower: the pictures follow the voice. The
// silences are those of the speaker, and they are only longer where the program has a pause, or where something in the picture is
// still moving.
import { RATE } from "./sound.js";
import { factor, loudness, only, power, quantile } from "./levels.js";

const LEAD = 0.12, // the picture of a sentence comes so many seconds before its first word
  STILL = 0.2, // and what has moved in it stands still for so long before the next picture
  AFTER = 1.2, // how long a film goes on after its last sentence
  HOP = 0.005, // silence is measured in blocks of so many seconds
  SOFT = 33, // and it is so many dB below the loud parts
  LEVEL = -20; // LUFS, for each recording

// Whether each block of a recording is silent
function quiet(y) {
  const p = power([y], HOP),
    e = Array.from(p, (_, k) => Math.sqrt(((p[k - 1] ?? 0) + p[k] + (p[k + 1] ?? 0)) / 3)),
    loud = quantile(e, 0.95);
  return e.map((x) => x < loud * factor(-SOFT));
}
// The longest silence near the end of one word and the beginning of the next, in seconds
function between(still, [a, b], [c, d]) {
  const from = Math.floor(Math.max(b - 0.1, (a + b) / 2) / HOP),
    to = Math.floor(Math.min(c + 0.1, (c + d) / 2) / HOP) + 1;
  let best = [b, c],
    most = 0;
  for (let i = from; i < to; i++) {
    let j = i;
    while (j < still.length && still[j]) j++;
    if (j - i > most) (most = j - i), (best = [i * HOP, j * HOP]);
    i = Math.max(i, j);
  }
  return best;
}
// What is known of a recording: when each of its sentences begins and ends, and what isn't used of it, because a word breaks off
function looked(r, lines) {
  const [from, last] = r.lines,
    first = from + lines.slice(from).findIndex((l) => l.words.length), // a film can begin with a pause, and that is a line without words
    { y } = r,
    still = quiet(y),
    words = [],
    cuts = [];
  let k = 0;
  for (let l = first; l <= last; l++) words.push(r.words.slice(k, (k += lines[l].words.length)).map(([, a, b]) => [a, b]));
  const silent = words.slice(1).map((w, i) => between(still, words[i].at(-1), w[0])),
    on = [still.indexOf(false) * HOP, ...silent.map(([, b]) => b)],
    off = [...silent.map(([a]) => a), (still.lastIndexOf(false) + 1) * HOP];
  words.forEach((all, i) =>
    all.forEach((w, n) => {
      const { until, from } = lines[first + i].say?.[n] ?? {},
        [a, b] = w;
      // The rest of the word is left out, up to the silence after it, or its beginning from the silence before it on.
      if (until != null) cuts.push([(w[1] = a + until * (b - a)), n + 1 < all.length ? between(still, [a, b], all[n + 1])[0] : off[i]]);
      if (from != null) cuts.push([n ? between(still, all[n - 1], [a, b])[1] : on[i], (w[0] = a + from * (b - a))]);
    })
  );
  return { first, last, y, words, on, off, cuts: cuts.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]) };
}
// lines: those of the score. recordings: those of its sentences, each with its samples y. Of several recordings of a sentence, the
// first one in the list is used. The result has the parts of the recordings with their places in the film, the time of each word,
// and how long the film is. longer says which silences were made longer because something still moved: after which sentence, by how
// much, and what it was, with the word at which it began and the seconds that it takes.
export function lay(lines, recordings) {
  const known = new Map(),
    source = lines.map((l, i) => {
      if (!l.words.length) return null;
      const r = recordings.find(({ lines: [a, b] }) => a <= i && i <= b);
      if (!known.has(r)) known.set(r, looked(r, lines));
      return known.get(r);
    }),
    said = lines.map((_, i) => i).filter((i) => source[i]),
    // Sentences that follow each other in a recording keep the silence between them.
    follows = (i) => i > 0 && !!source[i] && source[i - 1] === source[i],
    gaps = said.filter(follows).map((i) => ((r) => r.on[i - r.first] - r.off[i - 1 - r.first])(source[i])),
    usual = gaps.length ? quantile(gaps) : 0.5, // how long this speaker is silent between two sentences
    change = gaps.length ? quantile(gaps, 0.75) : 0.7, // and between two scenes
    more = lines.map((l) => l.pause);
  const place = () => {
    const parts = [],
      words = lines.map(() => []);
    let end = 0,
      part = null,
      shift = 0;
    for (const i of said) {
      const r = source[i],
        k = i - r.first,
        middle = k ? (r.off[k - 1] + r.on[k]) / 2 : 0;
      if (!follows(i)) {
        const before = said[said.indexOf(i) - 1],
          at = before == null ? LEAD + more.slice(0, i).reduce((a, b) => a + b, 0) : end + Math.max(lines[before].scene === lines[i].scene ? usual : change, usual + more[before]);
        shift = at - r.on[k];
        parts.push((part = { r, from: middle, at: middle + shift }));
      } else if (more[i - 1]) {
        // The silence is longer from its middle on.
        part.to = middle;
        shift += more[i - 1];
        parts.push((part = { r, from: middle, at: middle + shift }));
      }
      const until = k + 1 < r.on.length ? (r.off[k] + r.on[k + 1]) / 2 : r.y.length / RATE,
        cuts = r.cuts.filter(([a]) => a >= r.on[k] - 1e-9 && a < until);
      words[i] = r.words[k].map(([a, b]) => {
        const gone = cuts.reduce((sum, [c, d]) => sum + (d <= a + 1e-9 ? d - c : 0), 0);
        return [a + shift - gone, b + shift - gone];
      });
      for (const [a, b] of cuts) {
        part.to = a;
        shift -= b - a;
        parts.push((part = { r, from: b, at: b + shift }));
      }
      part.to = until;
      end = r.off[k] + shift;
    }
    return { parts, words, end };
  };
  // A picture stays until the next one comes. If something in it still moves then, the silence before the next one gets longer.
  const longer = new Map();
  let made;
  for (let round = 0; round < 3 * lines.length; round++) {
    made = place();
    const begins = (i) => (made.words[i]?.length ? made.words[i][0][0] - LEAD : null);
    let late = null;
    for (let i = 0, j; i < lines.length && !late; i++) {
      for (j = i; j + 1 < lines.length && !lines[j + 1].shows; j++);
      if (j + 1 === lines.length || begins(j + 1) == null || begins(i) == null) continue;
      const still = lines[i].moves.map(([word, long]) => ({ i, word, long, end: (word == null ? begins(i) + 0.3 : made.words[i][word][0]) + long + STILL })).sort((a, b) => b.end - a.end)[0],
        missing = (still?.end ?? 0) - begins(j + 1);
      if (missing > 0.02) late = { j, missing, still };
    }
    if (!late) break;
    const { j, missing, still } = late;
    more[j] += missing;
    longer.set(j, { after: j, by: (longer.get(j)?.by ?? 0) + missing, still });
  }
  const { parts, words, end } = made,
    // The film goes on until nothing moves in it. What moves in its last picture can have begun some sentences before.
    over = Math.max(end + lines.at(-1).pause, ...lines.flatMap((l, i) => l.moves.map(([word, long]) => (words[i][word ?? 0]?.[0] ?? 0) + long))),
    short = (x) => +x.toFixed(3),
    starts = lines.map((_, i) => (i ? short(words[i][0][0] - LEAD) : 0));
  return {
    parts, words, usual, change, longer: [...longer.values()],
    seconds: short(over + AFTER),
    shots: lines.map((_, i) => ({ words: words[i].map((w) => w.map((t) => short(t - starts[i]))), dur: short((starts[i + 1] ?? over) - starts[i]) })),
  };
}
// The narration as one sound. All recordings are equally loud, and where one is cut, it fades within a hundredth of a second.
// manner(i): how the sentence i is spoken. Its loudness and what is left of the voice above or below a pitch belong to the mix.
export function spoken({ parts, seconds }, manner = () => ({})) {
  const out = new Float32Array(Math.round(seconds * RATE)),
    fade = RATE / 100,
    sounds = new Map();
  for (const { r, from, to, at } of parts) {
    if (!sounds.has(r)) sounds.set(r, treated(r, manner));
    const y = sounds.get(r),
      a = Math.round(from * RATE),
      n = Math.min(Math.round(to * RATE), y.length) - a,
      o = Math.round(at * RATE);
    for (let i = 0; i < n; i++) if (o + i >= 0 && o + i < out.length) out[o + i] += y[a + i] * Math.min(1, i / fade, (n - 1 - i) / fade);
  }
  return out;
}
function treated({ y, first, on, off }, manner) {
  const gain = factor(LEVEL - loudness([y])),
    out = Float32Array.from(y, (v) => v * gain);
  on.forEach((_, k) => {
    const { loud = 1, above, below } = manner(first + k),
      a = k ? Math.round(((off[k - 1] + on[k]) / 2) * RATE) : 0,
      b = k + 1 < on.length ? Math.round(((off[k] + on[k + 1]) / 2) * RATE) : out.length;
    if (loud === 1 && above == null && below == null) return;
    const part = out.subarray(a, b),
      before = loudness([part]);
    if (above != null) only(part, true, () => Math.log2(above));
    if (below != null) only(part, false, () => Math.log2(below));
    const g = loud * (above == null && below == null ? 1 : factor(before - loudness([part]))); // a voice through a small speaker is as loud as the others
    for (let i = 0; i < part.length; i++) part[i] *= g;
  });
  return out;
}
