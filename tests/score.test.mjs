// The sound of a film in its program: who says what and how, the music, and the sounds, as the score writes them down.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, film, near, wrong } from "./help.mjs";
import { flatten } from "../src/lang/run.js";
import { spelledOut } from "../src/node/numbers.js";
import { heard, score } from "../src/node/score.js";
import { RATE, listen } from "../src/node/sound.js";

const scored = (src, voice = null) => {
  const p = compile(src);
  if (voice) p.film.voice = voice;
  return score(p, "test");
};
// The words of a line as the narrator gets them
const said = ({ words, say = {} }) => words.map((w, k) => say[k]?.text ?? (say[k] ? `/${say[k].ipa}/` : w)).join(" ");

test("say gives a word another pronunciation, in the film, in a scene or in a sentence", () => {
  const { lines } = scored(`film
  say "Gemma" as "Jemma", "read" as "red"
  scene "One"
    say "read" as "reed"
    "Gemma read it."
      circle(1)
    "“Gemma’s,” they said: read!"
      say "read" as "/ɹɛd/"
      say "said" as "sed…"
  scene "Two"
    "I read Gemma."
      square(1)`);
  assert.deepEqual(lines.map(said), ["Jemma reed it.", "“Jemma’s,” they sed… /ɹɛd/", "I red Jemma."]);
  // The captions show what is written.
  assert.deepEqual(lines[1].words, ["“Gemma’s,”", "they", "said:", "read!"]);
});
test("say works for several words, for one of them that is said twice, and for a part of a word", () => {
  const { lines } = scored(`film
  "Two and two is $4,600, but not k."
    circle(1)
    say "Two … two" as "too"
    say "$4,600" as "forty-six hundred dollars"
    say "but not" as "but … not"
    say "k" as "killed" until 42%
  "Jack’s and Liz’s and Muon’s."
    say "Jack" as "/dʒæk/", "Liz" as "/lɪz/", "Muon" as "/ˈmjuːɑn/"`);
  assert.equal(said(lines[0]), "Two and too is forty-six hundred dollars, but … not killed.");
  assert.equal(lines[0].say[7].until, 0.42);
  assert.equal(said(lines[1]), "/dʒæks/ and /lɪzɪz/ and /ˈmjuːɑnz/");
});
test("numbers are written out, and say has the exceptions", () => {
  const { lines } = scored(`n = 3
film
  "In 1951, 1,800 of 2,250 people, or {n}%, came at 9 pm."
    circle(1)
    say "1,800" as "eighteen hundred"`);
  assert.equal(said(lines[0]), "In nineteen fifty-one, eighteen hundred of two thousand two hundred and fifty people, or three percent, came at nine p.m.");
  for (const [written, spoken] of Object.entries({
    147: "a hundred and forty-seven", "1,000": "one thousand", "1,000,001": "one million and one", 2005: "two thousand and five", "0.90": "point nine", "$900": "nine hundred dollars",
    "50-50,": "fifty-fifty,", "1990s": "nineteen nineties", "661st": "six hundred and sixty-first", "“PRISM-4.”": "“PRISM four.”", "Qwen3.5": "Qwen three point five", "Qwen3-4B": "Qwen three four B",
    "1983 —": "nineteen eighty-three —",
  })) assert.equal(spelledOut(written), spoken);
  assert.equal(spelledOut("word"), null);
  assert.equal(said(scored('film\n  "It cost $3.5 million, and not $900."').lines[0]), "It cost three point five million dollars, and not nine hundred dollars.");
});
test("a sentence can have another speaker, and voice says how somebody speaks", () => {
  const { speakers, lines } = scored(`ai = voice("a friendly computer", pace: 1.1)
bus = voice("a loudspeaker", above: 300Hz, below: 4.6kHz)
film
  voice(pace: 0.98)
  scene "One"
    "Who is there,"
      circle(1)
    ai: "“A computer,”"
    ai: "it said."
    bus: "Mind the gap."
      square(1)
  scene "Two"
    voice(mood: "sad")
    "It was all over."
      voice(pace: 0.8)
    ai: "Was it?"`);
  assert.deepEqual(speakers, { narrator: { pace: 0.98 }, ai: { about: "a friendly computer", pace: 1.1 }, bus: { about: "a loudspeaker", above: 300, below: 4600 } });
  // The phrases of one speaker are read together, and those of two aren't.
  assert.deepEqual(lines.map((l) => [l.speaker, l.words.join(" ")]), [["narrator", "Who is there,"], ["ai", "“A computer,” it said."], ["bus", "Mind the gap."], ["narrator", "It was all over."], ["ai", "Was it?"]]);
  assert.deepEqual(lines.slice(3).map(({ pace, mood }) => [pace, mood]), [[0.8, "sad"], [undefined, "sad"]]);
});
test("the lines of a score have the pauses, and what moves in the pictures", () => {
  const { lines } = scored(`film
  pause 1s
  "One — two"
    circle(0..1 on "two" in 2s)
  "three."
  pause 2s
  pause 1s
    square(1)
  "Four."`);
  assert.deepEqual(lines.map(({ words, pause, moves, shows }) => [words.join(" "), pause, moves, shows]), [["", 1, [], false], ["One — two three.", 3, [[1, 2]], true], ["Four.", 0, [], false]]);
});
test("what moves without a word begins with its sentence if the picture is there already", () => {
  const { lines } = scored(`film
  circle(wide)
  "One two."
  "Three."
    wide = 0..1 in 2s
  "Four."
    square(0..1 in 2s)`);
  assert.deepEqual(lines.map((l) => l.moves), [[], [[0, 2]], [[null, 2]]]);
});
test("music goes on until its word, also in a later scene, and can be changed while it plays", () => {
  const { music, effects } = scored(`piano(take, bar = 1) = music("a slow piano", key: "D minor", tempo: 72, take: take, bar: bar)
film
  scene "One"
    piano(3096) until "five" by fade in 3.2s
    "One two three."
      circle(1)
      music(loud: 0) on "two" by cut until next by cut
    "Four."
  scene "Two"
    "Five six seven."
      square(1)
      piano(2, bar: 16) after "six" + 0.5s
      music(below: 800Hz..200Hz on "seven" in 1s)`);
  const piano = { prompt: "a slow piano", key: "D minor", tempo: 72 };
  // Like a picture, it goes at the beginning of the sentence if its word is the first one.
  assert.deepEqual(music[0], { from: { line: 0 }, until: { line: 2 }, out: 3.2, ...piano, take: 3096, bar: 1 });
  assert.deepEqual(music[1], { from: { line: 0, word: 1, plus: -0.1 }, until: { line: 1 }, in: 0, out: 0, loud: 0 });
  assert.deepEqual(music.find((x) => x.take === 2), { from: { line: 2, after: 1, plus: 0.5 }, ...piano, take: 2, bar: 16 });
  const low = music.find((x) => x.below).below.map(([, hz]) => hz);
  assert.ok(Math.abs(low[0] - 800) < 20 && low.at(-1) === 200, `${low}`);
  assert.deepEqual(effects, []);
});
test("the effects of a score: loops, sounds in pictures, and where they are", () => {
  const { effects } = scored(`thud = sound("a stamp", loud: 1.2)
stamp(words) = { text(words); rect(4, 1); thud }
film
  "First a stamp and another one."
    stamp("ONE").at(-4, 0) by land on "stamp"
    stamp("TWO").at(4, 1) by pop on "another"
  "Then a clock."
    circle(1)
    sound("a tick", pitch: 2) for k in 1..3 on "clock" + 0.2s every 0.5s`);
  const stamp = { about: "a stamp", loud: 1.2, until: { line: 1 } };
  assert.deepEqual(effects.slice(0, 2), [{ from: { line: 0, word: 2, plus: -0.1 }, place: -0.5, ...stamp }, { from: { line: 0, word: 4, plus: -0.1 }, place: 0.5, ...stamp }]);
  assert.deepEqual(effects.slice(2), [0.1, 0.6, 1.1].map((plus) => ({ from: { line: 1, word: 2, plus }, place: 0, pitch: 2, about: "a tick" })));
});
test("a sound keeps reading the names of its film in later sentences", () => {
  const { effects } = scored(`film
  strength = 1
  "One two three."
    circle(1)
    sound("wind", loud: strength) on "two" in 1s
  "Four five six."
    square(1)
    strength = 0.2 on "five" in 1s`);
  assert.equal(effects.length, 1);
  assert.equal(effects[0].in, 1);
  assert.deepEqual([effects[0].loud[0][1], effects[0].loud.at(-1)[1], effects[0].loud[0][0].line], [1, 0.2, 1]);
});
test("with a recording, the moments of a score have their times", () => {
  const src = `film
  "One two three."
    circle(1)
    sound("a horn") on "two" until "four"
  "Four five."
    square(1)`,
    voice = { lines: ["One two three.", "Four five."], shots: [{ words: [[0.1, 0.5], [0.6, 0.9], [1, 1.4]], dur: 2 }, { words: [[0.1, 0.5], [0.6, 1]], dur: 1.5 }] },
    { seconds, effects } = scored(src, voice);
  assert.equal(seconds, 4.7);
  assert.deepEqual([effects[0].from, effects[0].until], [{ line: 0, word: 1, plus: -0.1, at: 0.5 }, { line: 1, at: 2 }]);
  // A recording of other words has other times.
  assert.equal(scored(src, { ...voice, lines: ["One two three.", "Four six."] }).seconds, undefined);
});
test("what is only heard isn't the picture of its sentence", () => {
  const { look, start, p } = film(`hum = sound(t => sin(τ * 440Hz * t) / 2)
film
  "One two three."
    circle(1)
  "Four five six."
    hum on "five" until "eight"
  "Seven eight nine."`);
  assert.deepEqual(look(start(1) + 1).map((m) => m.m), ["circle"]);
  // It is only computed if somebody listens.
  p.R.ears = true;
  assert.deepEqual(look(start(1) + 1).map((m) => m.m), ["circle", "sound"]);
  assert.equal(p.hears, true);
  assert.equal(compile('film\n  "One."\n    circle(1)\n    sound("a horn")').hears, false);
});
test("a sound can be louder, higher, and come from one side", () => {
  const ears = (line) => {
    const p = compile(`frame(16, 9)\nping(t) = sin(τ * 440Hz * t) / 4\n${line}`);
    return listen(p, 0.5).ears.map((x) => {
      let loud = 0,
        turns = 0;
      for (let i = RATE / 10; i < 0.4 * RATE; i++) (loud = Math.max(loud, Math.abs(x[i]))), (turns += x[i] < 0 !== x[i + 1] < 0);
      return [+loud.toFixed(3), Math.round(turns / 0.6)];
    });
  };
  assert.deepEqual(ears("sound(ping)"), [[0.25, 440], [0.25, 440]]);
  assert.deepEqual(ears("sound(ping, loud: 2, pitch: 0.5)"), [[0.5, 220], [0.5, 220]]);
  const [[left], [right]] = ears("sound(ping).at(-8, 0)");
  assert.ok(Math.abs(left - 0.25 * Math.SQRT2) < 1e-3 && right < 1e-3, `${left}, ${right}`);
  assert.ok(ears("sound(ping).at(4, 0)")[1][0] > ears("sound(ping).at(4, 0)")[0][0]);
});
test("mistakes in the lines about sound", () => {
  const inFilm = (line) => wrong(`film\n  "One two three."\n    circle(1)\n    ${line}\n  "Four five six."\n    square(1)`),
    cases = {
      'sound("a knock") by pop on "two"': /“pop” is a motion for pictures/,
      'say "nine" as "nein"': /“nine” isn’t said in this sentence/,
      'say "Two" as "too"': /“Two” isn’t said/,
      'say "two three" as "too"': /“two three” has 2 words, and “too” has 1/,
      'say "two"': /doesn’t say how “two” is said/,
      "voice(pace: 0.8..1 in 1s)": /can’t change in the middle of a sentence/,
      'voice(pace: 2) on "two"': /on a line of its own/,
      "voice(above: 300)": /“above” is a pitch/,
      'music(key: "C")': /“key” is about new music/,
      "music()": /doesn’t say anything/,
      "sound(3)": /needs a function of time or a description/,
      "{ circle(1); voice(pace: 2) }": /Can’t draw a voice/,
    };
  for (const [line, message] of Object.entries(cases)) assert.match(inFilm(line)?.message ?? "no error", message, line);
  assert.match(wrong('film\n  ai: "One."\n    circle(1)').message, /Nobody called ai/);
  assert.match(wrong('ai = 3\nfilm\n  ai: "One."\n    circle(1)').message, /ai isn’t a speaker, but a plain number/);
  for (const line of ['music("x")', 'sound("x")']) assert.match(wrong(line).message, /Only a film can have/);
});
test("names of a program can be called say, voice and music", () => {
  const p = compile(`voice = circle(1)
music = 3
say(x) = square(x)
film
  "One."
    { voice; say(music) }`);
  assert.deepEqual(flatten(p.frame()).map((m) => m.m), ["circle", "path"]);
});
test("what moves in a picture counts, also if a sound reads the same name", () => {
  const p = compile(`film
  strong = 1
  circle(strong)
  wind(strong) on "It"
  "It blows."
  "Now it is weaker, for a while."
    strong = 0.5 on "weaker" in 1s
  "Done."
wind(s) = sound(t => s * sin(τ * 440Hz * t))`);
  assert.deepEqual(score(p).lines.map((l) => l.moves), [[], [[3, 1]], []]);
  // The function of a sound is the one of each moment.
  const [{ steps }] = heard(p),
    peak = ([, , , , , f]) => f(0.25 / 440);
  near(peak(steps[0]), 1, 1e-9);
  near(peak(steps.at(-1)), 0.5, 1e-9);
});
