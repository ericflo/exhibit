// Words between two stars in a sentence of a film, and said, which stands for them
import assert from "node:assert/strict";
import { test } from "node:test";
import { captions } from "../src/lang/captions.js";
import { score } from "../src/node/score.js";
import { about } from "../src/lang/words.js";
import { compile, film, marks, texts, wrong } from "./help.mjs";

// The texts in the picture near the end of each sentence
const reel = (lines, more = "") => {
  const f = film(`frame(1000, 1000, 50)\nfilm {\n${lines}\n}\n${more}`);
  return f.plan.shots.map((s) => texts(f.look(s.start + 0.95 * s.dur)));
};

test("said stands for the words of the sentence, without the mark at its end", () => {
  assert.deepEqual(reel('"Look at this."\n  said\n"First one thing,"\n  said\n"and then a question?"\n  said'), [["Look at this"], ["First one thing"], ["and then a question?"]]);
  assert.deepEqual(reel('n = 3\n"There are {n + 1} | of them,\\nat most."\n  said'), [["There are 4 of them, at most"]]);
});
test("said has printed apostrophes, like captions", () => {
  assert.deepEqual(reel('"It\'s *the dogs\' \'big\' day*."\n  said\n"That\'s all."\n  said'), [["the dogs’ ‘big’ day"], ["That’s all"]]);
});
test("a part of a text is found with other capital letters or quotation marks, if it isn't there as it is written", () => {
  const defs = 'page = "The sea. But here\'s the thing: the sea isn’t “far” away. That’s why."',
    part = (words, n = 1) => texts(marks(`frame(1000, 1000, 50)\npage.size(20).at(0, 0).part("${words}", ${n})\n${defs}`)).join(" ");
  assert.deepEqual([part("the sea"), part("The sea"), part("THE SEA", 2), part("here’s the thing"), part('sea isn\'t \\"far\\"'), part("that's why")], ["the sea", "The sea", "the sea", "here's the thing", "sea isn’t “far”", "That’s why"]);
  assert.match(wrong(`frame(1000, 1000, 50)\npage.size(20).part("the lake")\n${defs}`).message, /isn’t in this text/);
});
test("words between two stars are what said stands for", () => {
  assert.deepEqual(reel('"It has *four sides*, of course."\n  said'), [["four sides"]]);
  assert.deepEqual(reel('"It has *{2 + 2} | long sides*."\n  "{said}!".size(50)'), [["4 long sides!"]]);
  assert.deepEqual(reel('"One *red* and one *blue thing*."\n  said[2]\n  loud(said[1])', "loud(s) = s.capitals #red"), [["blue thing", "RED"]]);
  assert.deepEqual(reel('"Some *words*."\n  x\n  x = said'), [["words"]]);
});
test("the stars aren't said", () => {
  const f = film('film {\n"It has *four sides*, and a star is \\*."\n  said on "four"\n}');
  assert.deepEqual(f.p.R.says, ["It has four sides, and a star is *."]);
  assert.deepEqual(score(f.p).lines.map((x) => x.words.join(" ")), ["It has four sides, and a star is *."]);
  assert.ok(texts(f.look(f.word("four") + 0.5)).includes("four sides"));
  assert.ok(!texts(f.look(f.word("four") - 0.4)).includes("four sides"));
});
test("captions and spoken texts leave the stars out", () => {
  const f = film('frame(1000, 1000, 50)\nfilm {\n"It *has four sides*."\n  said.spoken\ncaptions(40)\n}'),
    marks = f.look(f.start(0) + 0.6 * f.plan.shots[0].dur).filter((m) => m.m === "text");
  assert.deepEqual(marks.map((m) => m.s).sort(), ["It has four sides.", "has four sides"]);
});
test("captions leave out what the picture shows", () => {
  const all = (lines, more = "") => captions(film(`frame(1000, 1000, 50)\nfilm {\n"One thing."\n  circle(1)\n${lines}\n"Three things."\n  circle(2)\n}\n${more}`).plan, 40, 1).map((c) => c.rows.flat().map((w) => w.w).join(" "));
  // All words are marked, in one place or in several, or said is used for the whole sentence.
  for (const lines of ['"*Two things*."\n  said', '"“*Two things*, *right?*”"\n  circle(3)', '"*{1 + 1} things* | *or more*."\n  said[1]', '"Two things."\n  said.size(50)', '"Two things."\n  "{said}!".size(50)', '"Two things."\n  x\n  x = said'])
    assert.deepEqual(all(lines), ["One thing.", "Three things."], lines);
  // These show only a part of the sentence, or something else.
  for (const [lines, more] of [['"Two *things*."\n  said'], ['"Two things."\n  said', 'said = "other ones"'], ['"Two things."\n  said(2)', 'said(k) = "{k} things"']]) assert.deepEqual(all(lines, more), ["One thing.", "Two things.", "Three things."], lines);
  // What comes before it in the same sentence has a caption of its own.
  assert.deepEqual(all('"And then,"\n"*two things*."\n  said'), ["One thing.", "And then,", "Three things."]);
});
test("a program can have something else of that name", () => {
  assert.deepEqual(reel('"Some *words*."\n  title(said)', 'said = "other ones"\ntitle(s) = s.size(50)'), [["other ones"]]);
  assert.deepEqual(reel('"Seven *words*."\n  said(2)', 'said(k) = "{k} things"'), [["2 things"]]);
});
test("what is wrong with stars and said is explained", () => {
  assert.match(wrong('film { "A *star." circle(1) }').message, /This star has no partner/);
  assert.match(wrong('film { "Two ** stars." circle(1) }').message, /no words between these two stars/);
  for (const src of ["said", 'film { "One." circle(1); pause 1s; said }', 'film { said; "One." circle(1) }', 'f = said.size(2)\nfilm { "One." f }']) assert.match(wrong(src).message, /There is no sentence for this/, src);
});
test("the tooltip of said tells what it is", () => {
  const src = 'film {\n  "It has *four sides*."\n  said\n}',
    p = compile(src);
  p.frame();
  assert.match(about(src, src.lastIndexOf("said") + 1, p).say, /words of the sentence above/);
});
test("a text can begin with a capital letter or have only those", () => {
  assert.deepEqual(reel('"One."\n  "“mind the {"gap" #red}”".capital\n  "mind the {"gap" #red}, ß".capitals\n  "4 gaps".capital'), [["“Mind the gap”", "MIND THE GAP, SS", "4 gaps"]]);
});
