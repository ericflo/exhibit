// What a film can do with its words: scenes, pictures that come and go at a word, pauses, captions and numbers as text.
import assert from "node:assert/strict";
import { test } from "node:test";
import { filled } from "../src/lang/captions.js";
import { LEAD } from "../src/lang/film.js";
import { score } from "../src/node/score.js";
import { bounds, leaves } from "../src/lang/run.js";
import { picture } from "../src/node/picture.js";
import { all, compile, film, flatten, marks, near, says, seen, texts, worth, wrong } from "./help.mjs";

test("a picture comes in at its word and goes at another", () => {
  const f = film(`film {
    "One two three four."
    circle(1) on "two" until "four"
  }`);
  const come = f.word("two") - LEAD,
    go = f.word("four") - LEAD;
  assert.equal(seen(f.look(come - 0.01)).length, 0);
  assert.equal(seen(f.look(come + 0.5)).length, 1);
  assert.equal(seen(f.look(go - 0.01)).length, 1);
  assert.equal(seen(f.look(go + 0.4)).length, 0);
});
test("it can come earlier, at once, and a loop one by one", () => {
  const f = film(`film {
    "One two three four."
    circle(1) on "two" - 0.3s in 0s
    square(1).at(k, 0) for k in 1..3 on "three" every 0.2s
  }`);
  const two = f.word("two") - LEAD - 0.3,
    three = f.word("three") - LEAD;
  assert.equal(seen(f.look(two - 0.001)).length, 0);
  assert.equal(seen(f.look(two + 0.001))[0].alpha, 1, "at once");
  const count = (t) => seen(f.look(t)).filter((m) => m.m === "path").length;
  assert.deepEqual([count(three - 0.01), count(three + 0.1), count(three + 0.3), count(three + 0.5)], [0, 1, 2, 3]);
});
test("the color after a word belongs to the picture", () => {
  const f = film(`film {
    "One two."
    circle(1) on "one" #red
    square(1) for k in 1..2 on "one" every 0s #blue
    circle(2) on "one" - 0.1s in 0s #green
  }`);
  assert.deepEqual(seen(f.look(2)).map((m) => m.ink), ["red", "blue", "blue", "green"].map((c) => marks(`circle(1) #${c}`)[0].ink));
});
test("a cue finds a later word and a word in braces", () => {
  const f = film(`n = 19
film {
    "The red bus and the blue bus and the bus number {n}."
    circle(1) on "blue … bus" in 0s
    square(1) on "{n}" in 0s
  }`);
  const [s] = f.plan.shots,
    at = (k) => s.times[k][0] - LEAD;
  assert.equal(seen(f.look(at(6) - 0.01)).length, 0);
  assert.equal(seen(f.look(at(6) + 0.01)).length, 1);
  assert.equal(seen(f.look(at(11) - 0.01)).length, 1);
  assert.equal(seen(f.look(at(11) + 0.01)).length, 2);
});
test("each part of a range can have its word and its time", () => {
  const f = film(`x = 0..8 in 0.3s on "two"..15 in 0.5s on "five"
film { "One two three four five." dot((x, 0)) }`);
  const x = (t) => f.look(t).find((m) => m.p).p[0],
    [a, b] = [f.word("two") - LEAD, f.word("five") - LEAD];
  assert.ok(b - a > 0.3);
  assert.deepEqual([x(a - 0.01), x(a + 0.31), x(b - 0.01), x(b + 0.51)], [0, 8, 8, 15]);
  assert.ok(x(a + 0.15) > 2 && x(a + 0.15) < 6);
});
test("0s.. counts from the start of its shot, or from a word", () => {
  const f = film(`film {
    scene "One" { "One two." circle(1) }
    scene "Two" {
      t = 0s..
      "Three four."
      dot((t, 0s)); dot((0s.. on "four", 1s))
    }
  }`);
  const at = f.start(1) + 1.2,
    [a, b] = f.look(at).filter((m) => m.m === "dot");
  assert.ok(near(a.p[0], 1.2), String(a.p[0]));
  assert.ok(near(b.p[0], at - f.word("four") + LEAD), String(b.p[0]));
});
test("a list of clocks", () => {
  const f = film(`film {
    "One two three."
    t = [0s.. on "one", 0s.. on "two", 0..1s in 0.2s on "three"]
    for k in 1..3 { dot((t[k], 0s)) }
  }`);
  const now = f.word("three") + 1,
    x = f.look(now).filter((m) => m.m === "dot").map((m) => m.p[0]);
  assert.ok(near(x[0], now - f.word("One") + LEAD) && near(x[1], now - f.word("two") + LEAD) && x[2] === 1, String(x));
});
test("a pause makes a shot longer", () => {
  const [a, b] = ["", "pause 1.5s\n"].map((x) => film(`film {\n"One."\n${x}"Two."\ncircle(1)\n}`));
  assert.ok(near(b.start(1) - a.start(1), 1.5));
});
// The radii of the circles that there are at a moment
const radii = (f, t) => seen(f.look(t)).filter((m) => m.m === "circle").map((m) => +m.r.toFixed(3));
test("the pictures below a pause come after the last word", () => {
  const [short, long] = ["", "pause 2s\ncircle(3)"].map((x) => film(`film {\n"One."\ncircle(1)\n${x}\n"Two."\ncircle(2)\n}`));
  // It takes as long as it does without a picture.
  assert.ok(near(long.start(2) - short.start(1), 2), `${long.start(2)} ${short.start(1)}`);
  assert.ok(near(long.start(1), long.word("One") + 0.13 + 0.052 * 3 + 0.25), "it begins a little after the end of the word");
  assert.deepEqual([long.start(1) - 0.1, long.start(1) + 1.5, long.start(2) + 1.5].map((t) => radii(long, t)), [[1], [3], [2]]);
  // With a +, the picture that is there stays. A number can go on, and a range without a time takes the whole pause.
  const more = film(`film {\n"One."\nx = 1\ncircle(x)\npause 2s\n+ circle(3)\nx = ..5 in 1s\npause 3s\ncircle(0..1)\n"Two."\nrect(1, 1)\n}`),
    [a, b, c] = [1, 2, 3].map((i) => more.start(i));
  assert.deepEqual(radii(more, a + 1.5), [5, 3]);
  const [early, late] = [b + 0.8, c - 0.8].map((t) => radii(more, t)[0]);
  assert.ok(early > 0.05 && early < 0.3 && late > 0.8 && late < 1, `${early} ${late}`);
});
test("a scene can begin with a pause or be silent", () => {
  const f = film(`film {
    pause 1s
    circle(1)
    scene "One" { pause 2s; circle(3); "One."; circle(2) }
    scene "Two" { circle(4); pause 3s }
  }`);
  const { shots } = f.plan;
  assert.deepEqual(shots.map((s) => [s.scene, s.words.length, s.pause]), [[0, 0, 1], [1, 0, 2], [1, 1, 0], [2, 0, 3]]);
  assert.deepEqual([0.5, 2.5, shots[2].start + 0.75, shots[3].start + 2].map((t) => radii(f, t)), [[1], [3], [2], [4]]);
  assert.equal(wrong('film { "" circle(1) }').hint, "For silence, write how long it is: pause 2s");
  assert.match(wrong('film { scene "A" { circle(1) } }').hint, /pause 2s/);
});
test("a scene has its own names, and nothing of it stays", () => {
  const f = film(`film {
    circle(5)
    scene "One" { r = 1 "One." circle(r) }
    scene "Two" { r = 2 "Two." circle(r) }
    "over".at(0, 3)
  }`);
  assert.deepEqual(radii(f, f.start(1) - 0.7), [5, 1]);
  assert.deepEqual(radii(f, f.start(1) + 1), [5, 2]);
  assert.equal(seen(f.look(1)).at(-1).s, "over", "what comes after the scenes is on top");
  assert.deepEqual(f.p.film.scenes.map((s) => s.title), ["One", "Two"]);
});
test("the title of a scene can have values in it", () => {
  const { p } = film('film {\n  scene "One" {\n    "one"\n  }\n  scene "The extra {mean([4, 9]) as 0.0}" {\n    "two"\n  }\n}');
  assert.deepEqual(p.film.scenes.map((s) => s.title), ["One", "The extra 6.5"]);
});
test("a change of scene is a function of both pictures", () => {
  const src = `push(old, new, k) = { old.at(-10k, 0); new.at(10 - 10k, 0) }
cut(old, new, k) = new
film by push in 1s {
  scene "One" { "One." circle(1) }
  scene "Two" { "Two." square(1) }
  scene "Three" by cut { "Three." dot((0, 0)) }
}`;
  const f = film(src),
    at = f.start(1);
  // The page that a scene is on during the change has no line of the program.
  const x = (t, kind) => all(f.look(t)).filter((m) => m.m === kind && m.i !== undefined).map((m) => (m.p ? m.p[0] : (m.pts[0][0] + m.pts[2][0]) / 2));
  assert.deepEqual([x(at - 0.01, "circle"), x(at - 0.01, "path")], [[0], []]);
  const [a, b] = [x(at + 0.5, "circle")[0], x(at + 0.5, "path")[0]];
  assert.ok(a < -0.1 && b > 0.1 && near(b - a, 10), `${a} ${b}`);
  assert.deepEqual([x(at + 1.01, "circle"), x(at + 1.01, "path")], [[], [0]]);
  assert.deepEqual([x(f.start(2) + 0.01, "path"), x(f.start(2) + 0.01, "dot")], [[], [0]], "at once");
});
test("a text appears word by word as it is said", () => {
  const f = film(`film { "One two three." "One two three".spoken }`);
  const said = (t) => f.look(t).find((m) => m.m === "text").said?.map((k) => +(k > 0.99));
  assert.deepEqual(said(f.word("two") + 0.3), [1, 1, 0]);
  assert.equal(said(f.word("three") + 0.3), undefined, "all of it");
  // With a time, all words come that much later.
  const starts = ["", "0.5s", "-0.05s"].map((later) => {
    const g = film(`film { "One two three." "One two three".spoken(${later}) }`);
    let t = 0;
    while (g.look(t).find((m) => m.m === "text").said?.[1] === 0) t += 0.01;
    return t - g.word("two");
  });
  assert.ok(near(starts[1] - starts[0], 0.5, 0.02) && near(starts[2] - starts[0], -0.05, 0.02), `${starts}`);
});
test("a named picture is only made when a scene that uses it is shown, and one that never changes is made once", () => {
  const { p, look } = film(`film {
  scene "One" {
    "The first scene draws many dots."
    t = 0s..
    moving = { circle(0.1).at(k / 100, t / 1s) for k in 1..1000 }
    still = { circle(0.1).at(k / 100, 0) for k in 1..1000 }
    more = moving
    more; still
  }
  scene "Two" {
    "The second one draws a circle."
    circle(1)
  }
}`),
    parts = (t) => (look(t), look(t + 0.05), p.R.leaves);
  const one = parts(0.5),
    two = parts(p.film.plan.total - 0.3);
  assert.ok(one >= 1000 && one < 1100, `${one} parts in the first scene`);
  assert.ok(two < 20, `${two} parts in the second scene`);
});
test("a text is looked for where its words follow each other", () => {
  const start = (f, s, say) => {
    const shown = (t) => all(f.look(t)).filter((m) => m.m === "text" && m.s === say).map((m) => m.said ?? [1])[0];
    let t = 0;
    while (shown(t)?.[0] === 0) t += 0.02;
    return t;
  };
  // “the” is also a word of the sentence before.
  const f = film(`film { "It hid the step in a row of words, like these:" "the West Coast is far".spoken
"The West Coast is far from here." }`);
  assert.ok(near(start(f, 0, "the West Coast is far"), f.word("West") - 0.4, 0.45), `${start(f, 0, "the West Coast is far")} instead of ${f.word("West")}`);
  // The words of a list can be far from each other, and words of the next scene don't count.
  const g = film(`film {
  scene "One" { "An apple is red, and a pear, if it is ripe, is green." "apple pear plum".spoken }
  scene "Two" { "A plum is blue." }
}`);
  const said = (t) => g.look(t).find((m) => m.m === "text").said?.map((k) => +(k > 0.99));
  assert.deepEqual(said(g.word("apple") + 0.3), [1, 0, 0]);
  assert.equal(said(g.word("pear") + 0.3), undefined, "“plum” comes with “pear”, because this scene doesn't say it");
});
test("captions show what is being said", () => {
  const f = film(`n = 4
film { "This is the first line of the text, and this is the second one, with {n} words more." circle(1)
captions(24) }`);
  assert.equal(f.p.film.captioned, true);
  const line = (t) => all(f.look(t)).filter((m) => m.m === "text").map((m) => m.s).join("|");
  assert.match(line(f.word("first")), /^This is the first/);
  assert.match(line(f.word("more")), /4 words more\.$/);
  for (const s of f.plan.shots[0].times) for (const l of line(s[0]).split("|")) assert.ok(l.length <= 24, l);
  assert.deepEqual(filled("From {a}. to {b}.", "From 78.7. to 9.05."), ["78.7", "9.05"], "a point can be a part of the number");
});
test("captions that are written above the scenes lie over what the scenes show", () => {
  const order = (body, defs = "") => {
    const f = film(`frame(1000, 1000)\n${defs}\nfilm { ${body} }`);
    return seen(f.look(1)).filter((m) => ["path", "circle", "text"].includes(m.m)).map((m) => m.m);
  };
  const scene = 'scene "A" { "One two three four." square(900) }';
  assert.deepEqual(order(`captions(30); circle(5); ${scene}`), ["circle", "path", "text"]);
  // Also if a function or a name of the program draws them
  assert.deepEqual(order(`subtitles; circle(5); ${scene}`, "subtitles = captions(30) #red"), ["circle", "path", "text"]);
  assert.deepEqual(order(`words(30).at(0, -400); circle(5); ${scene}`, "words(n) = captions(n)"), ["circle", "path", "text"]);
  assert.deepEqual(order(`subtitles; circle(5); ${scene}`, "subtitles = { ring(300); captions(30) }"), ["circle", "path", "circle", "text"], "with a frame of their own");
  assert.deepEqual(order(`subtitles; circle(5); ${scene}`, "subtitles = { words = captions(30); ring(300); words.size(9) #red }"), ["circle", "path", "circle", "text"], "with a name in the block");
  assert.deepEqual(order('captions(30); circle(5); "One two three four." square(900)'), ["circle", "path", "text"], "without scenes");
});
test("a | in a sentence begins a new caption", () => {
  const f = film(`n = 3
film { "| So we gave {n} agents|a longer job, | and this time we killed them at the worst moments we could think of. |" circle(1)
captions(40) }`);
  const [s] = f.plan.shots,
    line = (t) => all(f.look(t)).filter((m) => m.m === "text").map((m) => m.s).join("");
  assert.deepEqual([...new Set(s.times.map(([a]) => line(a)))], ["So we gave 3 agents", "a longer job,", "and this time we killed them", "at the worst moments we could think of."]);
  assert.equal(f.p.R.says[0], "So we gave 3 agents a longer job, and this time we killed them at the worst moments we could think of.");
  assert.equal(score(f.p).lines[0].words.join(" "), "So we gave 3 agents a longer job, and this time we killed them at the worst moments we could think of.");
  assert.equal(s.words.length, 22);
});
test("the lines of a text and the word that is being said", () => {
  const f = film(`film { "This is the first line, and this is the second."
words = captions(14, 2).size(1)
rect(l.width, 1).at(l.center) for l in words.lines
words.now }`);
  const at = (t) => all(f.look(t)),
    now = (t) => at(t).filter((m) => m.m === "text").map((m) => m.s);
  assert.deepEqual([now(f.word("first") + 0.05), now(f.word("second") + 0.05)], [["first"], ["second."]]);
  const [a, b] = at(f.word("second")).filter((m) => m.m === "path");
  assert.ok(a.pts[2][1] > b.pts[2][1], "one line is above the other");
  assert.deepEqual(now(f.word("second") + 1.5), [], "nothing while the narrator is silent");
});
test("the words of a text, each at its place", () => {
  const [whole, ...words] = marks('t = "mind the\\ngap {4 #red}".size(1)\nt; w for w in t.words').filter((m) => m.m === "text").slice(1);
  assert.deepEqual([whole.s, ...words.map((m) => m.s)], ["gap 4", "mind", "the", "gap", "4"]);
  assert.ok(words[0].p[0] < words[1].p[0] && words[2].p[1] < words[1].p[1], "one after the other, and the last two below");
  assert.equal(worth("|t.words|", 't = "  two  words "'), "2");
});
test("a function shows the words of its text as they are said in the scene that calls it", () => {
  const f = film(`loud(t) = t.size(1).spoken
film {
  scene "One" { "Here is one thing." loud("one thing") }
  scene "Two" { "One thing, and another thing." loud("another thing") }
}`);
  const [first, second] = f.plan.shots,
    at = (s, w, by) => f.look(s.start + s.times[s.words.indexOf(w)][0] + by),
    there = (...a) => seen(at(...a)).filter((m) => m.m === "text" && (m.said ?? [1]).some((k) => k > 0)).length;
  assert.equal(there(first, "one", -0.3), 0, "before “one”");
  assert.equal(there(first, "one", 0.4), 1);
  assert.equal(there(second, "another", -0.3), 0, "“thing” was said before, but “another” wasn’t");
  assert.equal(there(second, "another", 0.4), 1);
});
test("words with room between their letters stay at their places", () => {
  const all = (src) => marks(`frame(100, 100)\n${src}`).filter((m) => m.m === "text"),
    text = 'a = "Six of the\\ntags".size(10).spaced(-0.05).align(0.5)\n',
    [whole] = all(text + "a"),
    left = (m) => m.p[0] - m.wide / 2,
    words = all(text + "a.words");
  assert.equal(words.length, 4);
  assert.ok(near(left(words[0]), left(whole)), `${left(words[0])} and ${left(whole)}`);
});
test("each scene is seen by its own camera while one turns into the other", () => {
  const f = film(`frame(16, 20)
wipe(old, new, k) = { old; new.clip(rect(16, 20).at(0, 20 - 20k)) }
film by wipe in 1s {
  scene "One" { "One." circle(2) }
  scene "Two" { frame(16, 20).scale(0.5).at(2, 2); "Two." square(4).at(2, 2) }
}`);
  const marks = f.look(f.start(1) + 0.5),
    [circle] = all(marks).filter((m) => m.m === "circle"),
    [square] = all(marks).filter((m) => m.m === "path" && m.i !== undefined),
    frames = marks.filter((m) => m.m === "frame");
  assert.deepEqual([circle.p, circle.r], [[0, 0], 2]);
  assert.ok(near(square.pts[0][0], -4) && near(square.pts[0][1], -4), "twice as large, and in the middle");
  assert.deepEqual(frames.at(-1).box, [-8, -10, 8, 10]);
});
test("a change of scenes says which paper comes next, so that the page around a film can take its color", () => {
  const f = film(`
  wipe(old, new, k) = { old; new.clip(rect(16, 20).at(0, 20 - 20k)) }
  film {
    paper(#ff0000)
    scene "One" { paper(#ffffff); "One." circle(1) }
    scene "Two" { paper(#ffffff); "Two." circle(2) }
    scene "Three" by wipe { paper(#0000ff); "Three." circle(3) }
    scene "Four" by wipe { "Four." circle(4) }
  }`);
  const next = (i, more) => f.look(f.start(i) + more).next?.c.slice(0, 3).join();
  assert.equal(next(0, 0.2), undefined);
  assert.deepEqual([1, 2, 3].map((i) => next(i, 0.02)), ["1,1,1", "0,0,1", "1,0,0"]);
  assert.deepEqual([1, 2, 3].map((i) => next(i, 0.45)), ["1,1,1", "0,0,1", "1,0,0"]);
  assert.deepEqual([1, 2, 3].map((i) => next(i, 0.6)), [undefined, undefined, undefined]);
});
test("the paper of a scene hides the one of the film", () => {
  // The color in a corner, away from what is written
  const p = compile(`frame(100, 100)
paper(#ffffff, #000000).fill(p => #ff0000)
film {
  scene "One" { "One." circle(9) }
  scene "Two" { paper(#0000ff, #ffffff); "Two." circle(9) }
  scene "Three" { paper(#000000, #ffffff).fill(p => #00ff00); "Three." circle(9) }
}`);
  p.frame();
  const [, two, three] = p.film.plan.shots.map((s) => s.start),
    draw = picture(p, { width: 40, height: 40, film: true, words: false }),
    corner = (t) => [...draw(t).canvas.bytes().slice(0, 3)].join();
  assert.equal(corner(0.5), "255,0,0");
  assert.equal(corner(two + 0.8), "0,0,255", "a plain paper on top of one with a pattern");
  const [r, g, b] = corner(three + 0.25).split(",").map(Number);
  assert.ok(r === 0 && g > 40 && b > 40, `halfway between blue and green, and not ${[r, g, b]}`);
  assert.equal(corner(three + 0.8), "0,255,0");
});
test("a number in a text is written as its example", () => {
  const as = (x, form) => says(`"{${x} as ${form}}"`);
  assert.equal(as("2", "0.0"), "2.0");
  assert.equal(as("16.374", "0.00"), "16.37");
  assert.equal(as("4970000", "1,000"), "4,970,000");
  assert.equal(as("7", "007"), "007");
  assert.equal(as("1.5", "+0.0"), "+1.5");
  assert.equal(as("-1.1", "+0.0"), "−1.1");
  assert.equal(as("1089", "0:00"), "18:09");
  assert.equal(as("65s", "0:00"), "1:05");
  assert.equal(as("7303s", "0:00:00"), "2:01:43");
  assert.equal(as("0.374", "0%"), "37%");
  assert.equal(as("37.4%", "0.0%"), "37.4%");
  assert.equal(as("-0.05", "+0%"), "−5%");
  assert.match(wrong('"{3m as 0%}"').message, /Only a plain number/);
  assert.match(wrong('"{30° as 0%}"').message, /this is one in °/);
  assert.match(wrong('"{0.5 as 0%}%"').message, /% twice/);
  assert.match(wrong('"{"a" as 0.0}"').message, /Only a number/);
  assert.match(wrong('"{3 as x}"').message, /number|written/);
});
test("texts can be taken apart", () => {
  assert.equal(worth('|"north"|'), "5");
  assert.equal(says('letters("abc")[2]'), "b");
  assert.equal(worth("sum(digits(\"3141\"))"), "9");
  const [whole, part] = marks('t = "mind the gap".size(1)\nt; t.part("gap")');
  assert.equal(part.s, "gap");
  assert.ok(part.p[0] > whole.p[0] + 1);
  assert.match(wrong('"mind the gap".size(1).part("map")').message, /map/);
});
test("lines in a text", () => {
  const left = (k) => marks(`frame(10, 10)\n"one\\nlonger".size(1).align(${k})`).filter((m) => m.m === "text").map((m) => m.p[0] - m.wide / 2);
  assert.ok(near(...left(0)) && left(0.5)[0] > left(0.5)[1] && near(left(0)[1], left(1)[1]));
  assert.ok(near(left(0.5)[0] - left(0)[0], left(1)[0] - left(0.5)[0]));
  const two = marks('"one\\ntwo"');
  assert.deepEqual(two.map((m) => m.s), ["one", "two"]);
  assert.equal(texts(marks('"a \\"b\\""'))[0], 'a "b"');
});
test("a picture with a condition needs no else", () => {
  assert.equal(marks("circle(1) if 1 > 2").length, 0);
  assert.equal(marks("circle(1) if 2 > 1").length, 1);
  assert.equal(marks("if 2 > 1 { circle(1); square(1) }").length, 2);
  assert.match(wrong("x = 1 if 2 > 1\nx + 1").message, /else|picture/);
});
test("mistakes with words and scenes are explained", () => {
  const at = (body) => wrong(`film { "One two." ${body} }`);
  assert.match(at('circle(1) on "three"').message, /“three” isn’t in the narration/);
  assert.match(at('dot((0..1 on "two"..3, 0))').message, /last part/);
  assert.match(at("circle(1) square(2)").message, /Unexpected “square”/);
  assert.match(wrong('circle(1) on "two"').message, /Only the pictures of a film/);
  assert.match(wrong('film by fold { scene "One" { "One." circle(1) } scene "Two" { "Two." circle(1) } }').message, /fold/);
});
// The captions of a film, in the order in which they are shown, with a / between two lines
function captioned(src) {
  const f = film(src),
    out = [];
  for (let t = 0; t < f.plan.total; t += 0.05) {
    const s = texts(f.look(t)).join(" / ");
    if (s && s !== out.at(-1)) out.push(s);
  }
  return out;
}
test("captions can be computed before the film", () => {
  const body = 'film {\n  "It is {n} now, and it stays there."\n';
  for (const src of [
    `n = 0..5 in 1s\nc = captions(40)\n${body} circle(1) }\nc`,
    `n = 0..5 in 1s\n${body} c = captions(40)\n circle(c.width) }`,
    `n = 0..5 in 1s\n${body} c = captions(40)\n rect(l.width, 1) for l in c.lines }`,
    `n = 0..5 in 1s\n${body} circle(1)\n captions(40) }`,
  ]) assert.ok(marks(src, 0.5).length, src);
  const p = compile(`n = 0..50 in 5s\nc = captions(40)\n${body} circle(1) }\nc`);
  // After a jump it has the number of this moment and not of the one before.
  for (const t of [1, 2.5, 0.5]) {
    p.R.clock = t;
    assert.deepEqual(texts(flatten(p.frame())), [p.R.says[0]]);
  }
});
test("a number that stays the same counts as it is written", () => {
  const f = (low) => captioned(`low = ${low}\nfilm { "Each step of | training took {low} to {low + 3} percent | longer."; circle(1)\n captions(30) }`);
  assert.deepEqual(f("15"), ["Each step of", "training took 15 to 18 percent", "longer."]);
  assert.ok(f("1500000").length > 3);
});
test("the lines of a caption", () => {
  const lines = (s, n = 22) => captioned(`film { ${JSON.stringify(s)}; circle(1)\n captions(${n}, 2) }`);
  // By hand
  assert.deepEqual(lines("and then the area of\nthe whole triangle | is 588."), ["and then the area of / the whole triangle", "is 588."]);
  // Otherwise a line doesn't end with a word that belongs to the next one, and ends with a comma if there is one.
  assert.deepEqual(lines("So the answer had to be in the code."), ["So the answer / had to be in the code."]);
  assert.deepEqual(lines("This is the new way, and it works well."), ["This is the new way, / and it works well."]);
  // A number stays with what it counts, and the last word before a comma isn't the first one of a line.
  for (const s of ["You wait eighteen minutes / for a bus.", "It won 14 of 16 games / with them.", "from one and a half billion / parameters to 27 billion.", "That is almost / forty percent less waiting.", "Each gap is eight minutes / off the average.", "Divide it by / the average gap, ten.", "With normal rounding, / it said so.", "that people wait in / is 16.4 minutes."]) assert.deepEqual(lines(s.replace(" / ", " "), 30), [s]);
  // A sentence ends with its period, also if there is a star, a quotation mark or a brace behind that.
  for (const s of ["It says: *no.*", "It says: *no*.", "It says: “*no.*”", 'It says: {"no.".bold}']) assert.equal(captioned(`film { captions(40, 2); "${s}" circle(1)\n "And then it stops." }`).length, 2, s);
  const f = film('film { "one two\nthree four." circle(1) on "three"; "x".size(1) }'.replace("\n", "\\n"));
  assert.equal(f.p.R.says[0], "one two three four.");
  assert.equal(score(f.p).lines[0].words.join(" "), "one two three four.");
});
test("a line of a caption isn't wider than the page if there is another way", () => {
  const src = (wide) => `frame(${wide}, 500)\nfilm { "And add that there are two mistakes, in row 15 and row 30."\n circle(9)\n captions(30, 2).size(50) }`,
    lines = (f, t) => texts(f.look(t).map((m) => ({ ...m, said: null }))).join(" / ");
  for (const [wide, want] of [
    [1400, "And add that there are two mistakes, / in row 15 and row 30."],
    [910, "And add that there are / two mistakes, in row 15 and row 30."],
    // Both lines stick out here, and these do so the least.
    [500, "And add that there are two / mistakes, in row 15 and row 30."],
  ]) {
    const f = film(src(wide));
    for (const t of [0.5, 2, 1]) assert.equal(lines(f, t), want, `${wide} wide, after ${t} s`);
    assert.equal(lines(film(src(wide)), 2), want, "the same in the middle of a sentence");
  }
});
test("a time after a word can be computed, also for each item of a loop", () => {
  // What comes on a word starts 0.1 seconds before it.
  const f = film('film { "One two three four five."\n  circle(1).at(3k, 0) for k in 0..2 by cut on "two" + 0.2s * k\n  square(1).at(3k, 0) for k in 0..1 until "four" + (0.1s + 0.2s * k) }'),
    count = (m, t) => all(f.look(t)).filter((x) => x.m === m && x.alpha > 0.99).length,
    [two, four] = [f.word("two") - 0.1, f.word("four") - 0.1];
  assert.deepEqual([-0.05, 0.05, 0.25, 0.45].map((t) => count("circle", two + t)), [0, 1, 2, 3]);
  assert.deepEqual([0.05, 0.15, 0.35].map((t) => count("path", four + t)), [2, 1, 0]);
  const g = film('film { "One two three."\n  circle(0..1 on "two" + 0.1s * k in 0.2s).at(3k, 0) for k in 1..2 }'),
    sizes = (t) => all(g.look(t)).map((x) => +x.r.toFixed(2)),
    at = g.word("two") - 0.1;
  assert.deepEqual(sizes(at + 0.2), [0.5, 0]);
  assert.deepEqual(sizes(at + 0.4), [1, 1]);
  assert.match(wrong('film { "One two three." circle(0..1 on "one" + 0.1s * k..2 on "three") for k in 1..2 }').message, /the time after it has to be a number/);
  // It can be a sum.
  const come = (time) => {
    const f = film(`film {\n  (dot((k, 0)) if (0.. on "two" ${time}) > 0) for k in 1..2\n  dot((k, 1)) by cut on "two" ${time} for k in 1..2\n  "One two three four."\n}`),
      two = f.word("two") - 0.1,
      // When each of the four dots is there for the first time, counted from the word
      first = new Map();
    for (let d = -0.5; d < 0.6; d += 0.01) for (const { p } of all(f.look(two + d)).filter((m) => m.m === "dot" && m.alpha > 0.99)) if (!first.has(p.join())) first.set(p.join(), +d.toFixed(2));
    return ["1,0", "2,0", "1,1", "2,1"].map((p) => first.get(p));
  };
  for (const [time, one, two] of [["+ 0.1s + 0.2s", 0.3, 0.3], ["- 0.3s + 0.1s * k", -0.2, -0.1], ["+ 0.5s - 0.1s * k", 0.4, 0.3], ["- 0.1s - 0.1s", -0.2, -0.2]])
    for (const [i, t] of come(time).entries()) assert.ok(near(t, [one, two][i % 2], 0.011), `“two” ${time}: dot ${i + 1} comes at ${t} s`);
  assert.match(wrong('n = 5\nfilm { "It is {n + 1} now." circle(1) on "6" }').hint, /on "\{n \+ 1\}"/);
});
test("a sentence can go on in the next line of the program", () => {
  const one = film('film { "One two three. | Four five\\nsix {3 + 4} eight."\n circle(1) on "six"\n}'),
    two = film('film {\n  "One two three. |\n    Four five\\n\n    six {3 + 4}\n    eight."\n  circle(1) on "six"\n}');
  assert.deepEqual(two.plan.shots.map((s) => [s.words, s.times]), one.plan.shots.map((s) => [s.words, s.times]));
  assert.equal(two.p.R.says[0], one.p.R.says[0]);
  assert.deepEqual(score(two.p), score(one.p));
  const lines = (src) => {
    const f = film(src.replace(/\n}$/, "\n  captions(20, 2)\n}"));
    return [0.3, 1.2, 2.5].map((t) => texts(f.look(t).map((m) => ({ ...m, said: null }))));
  };
  assert.deepEqual(lines('film { "One two three. | Four five\\nsix {3 + 4} eight."\n circle(1)\n}'), lines('film {\n  "One two three. |\n    Four five\\n\n    six {3 + 4}\n    eight."\n  circle(1)\n}'));
});
test("the opacity of a picture", () => {
  assert.equal(worth("circle(1).fade(0.4).opacity"), "0.4");
  assert.equal(worth("p.fade(0.5).opacity", "p = { circle(1).fade(0.5); circle(2).fade(0.2) }"), "0.25");
  const f = film('film { "One two three." words = captions(30)\n words\n circle(1 + words.opacity).fade(0.5) }');
  assert.ok(near(all(f.look(0.05)).find((m) => m.m === "circle").r, 1 + (texts(f.look(0.05)).length ? all(f.look(0.05)).find((m) => m.m === "text").alpha : 0)));
});
test("the time since a caption or a word", () => {
  const f = film(`film {
    "One, two. | And three and four."
    words = captions(30)
    words
    dot((words.since / 1s, words.now.since / 1s))
    t = "three and four".spoken
    t
    dot((t.since / 1s, t.now.since / 1s)) #red
  }`);
  const dots = (t) => all(f.look(t)).filter((m) => m.m === "dot").map((m) => m.p);
  const same = (got, want) => assert.ok(got.every((v, i) => near(v, want[i])), `${got} instead of ${want}`);
  assert.deepEqual(dots(0)[0], [0, 0], "nothing has been said yet");
  // Captions come 0.08 s before their first word, and a word is the current one 0.02 s before it is said.
  const [one, two, and, four] = [f.word("One"), f.word("two"), f.word("And"), f.word("four")];
  same(dots(two + 0.1)[0], [two + 0.1 - one + 0.08, 0.12]);
  same(dots(and + 0.05)[0], [0.13, 0.07]);
  same(dots(four + 0.05)[1], [four + 0.05 - f.word("three") + LEAD, 0.05 + LEAD]);
});
const TWO = `film
  bar
  scene "One"
    "The first scene is short."
      circle(1)
  scene "The other {mean([1, 3])}"
    "The second one takes a little longer than that."
      circle(2)
`;
test("how far the film has come, and when its scenes begin", () => {
  const f = film(`${TWO}bar =
  rect(100 * progress, 1)
  for s in scenes if s.start <= progress
    rect(s.end - s.start, 2).at(s.start, 0)
  scenes[2].title`),
    { total, shots } = f.p.film.plan,
    share = shots[1].start / total,
    bars = (t) => all(f.look(t)).filter((m) => m.m === "path").map((m) => Math.max(...m.pts.map(([x]) => x)) - Math.min(...m.pts.map(([x]) => x)));
  for (const t of [0, 1, shots[1].start + 0.01, total - 0.01]) {
    const [done, ...scenes] = bars(t);
    assert.ok(near(done, (100 * t) / total), `at ${t} s`);
    assert.equal(scenes.length, t < shots[1].start ? 1 : 2);
    assert.ok(scenes.every((w, i) => near(w, [share, 1 - share][i])));
  }
  assert.ok(texts(f.look(0)).includes("The other 2"), "in the first frame, too");
  // A recording has other times.
  f.p.film.voice = { shots: shots.map(({ times, dur }, i) => ({ words: times, dur: dur + 3 * i })) };
  f.p.film.plan = null;
  const [done, first] = bars(1),
    { plan } = f.p.film;
  assert.ok(near(plan.total, total + 3));
  assert.ok(near(done, 100 / plan.total) && near(first, plan.shots[1].start / plan.total));
});
test("the scenes of a film that has none are one", () => {
  assert.equal(says('film { "One two." "{[s.start for s in scenes]} {[s.end for s in scenes]}".at(0, 0) }'), "[0] [1]");
});
test("progress and scenes can be names of a program, and are only known in one with a film", () => {
  assert.equal(says('scenes = 3\nprogress(x) = 2x\nfilm { "One two." "{scenes} {progress(2)}".at(0, 0) }'), "3 4");
  assert.match(wrong("rect(progress, 1)").message, /no film in this program/);
  assert.match(wrong("circle(|scenes|)").message, /no film in this program/);
});
test("the time since a word, which is negative before it", () => {
  const f = film(`frame(9, 9)
film {
  scene "One" { "Ready, set, go." go = since("go"); circle(1).at(go / 1s, 0) }
  scene "Two" { "Now go." circle(1).at(since("go") / 1s, 1) }
}`);
  const x = (t) => seen(f.look(t)).find((m) => m.m === "circle").p[0],
    go = f.word("go");
  assert.ok(near(x(go), 0));
  assert.ok(near(x(go - 0.75), -0.75));
  assert.ok(near(x(go + 0.25), 0.25));
  const second = f.plan.shots[1];
  assert.ok(near(x(second.start + second.times[1][0] + 0.2), 0.2), "each scene has its own words");
  assert.match(wrong('film { "One." circle(since("two") / 1s) }').message, /“two” isn’t in the narration/);
});
test("a caption goes with its scene", () => {
  const f = film('film { scene "One" { "The first." circle(1) } scene "Two" { "The second." circle(1) }\n captions(30) }');
  const { shots } = f.plan;
  // The last word of the first scene is said right before the second one, and the first word of that comes at once.
  const early = { shots: shots.map((s, i) => ({ words: s.times.map(([a, b]) => (i ? [a - 0.2, b - 0.2] : [a, b])), dur: i ? s.dur : s.times.at(-1)[1] + 0.05 })) };
  f.p.film.voice = early;
  f.p.film.plan = null;
  f.look(0);
  const next = f.p.film.plan.shots[1].start;
  assert.deepEqual(texts(f.look(next - 0.01)), ["The first."]);
  assert.deepEqual(texts(f.look(next + 0.01)).filter((s) => s === "The first."), []);
  const [text] = all(f.look(next + 0.03)).filter((m) => m.m === "text");
  assert.ok(text.s === "The second." && text.alpha < 0.6, "it fades in like the first caption of a film");
});
test("paler words", () => {
  const inks = (m) => m.runs.map(([s, ink, look]) => [s, ink ?? look?.fade ?? null]);
  const f = (third) => all(film(`film { "One two."\n captions(30, 1${third}) }`).look(0.4)).find((m) => m.m === "text");
  assert.deepEqual(inks(f(""))[1], [" two.", 0.5]);
  assert.deepEqual(inks(f(", 0.3"))[1], [" two.", 0.3]);
  assert.deepEqual(inks(f(", #ff0000"))[1][1].slice(0, 3), [1, 0, 0]);
  assert.match(wrong('film { "One." captions(30, 1, "red") }').message, /color or a number/);
  const [text] = marks('k = 0.123456\n"one {"two".fade(0.4)} three {4.fade(k)}"');
  assert.deepEqual(inks(text), [["one ", null], ["two", 0.4], [" three ", null], ["4", 0.125]]);
});
test("words of a text that are bold or have another typeface", () => {
  const text = (src, t) => marks(src, t).filter((m) => m.m === "text"),
    looks = (src, t) => text(src, t)[0].runs.map(([s, ink, look]) => [s, ink && "ink", ...Object.keys(look ?? {}).sort()].filter(Boolean).join(" "));
  assert.deepEqual(looks('"so {"much".bold} better"'), ["so ", "much bold", " better"]);
  assert.deepEqual(looks('n = 2250\n"so {n.bold.fade(0.4) as 1,000} or {"none".font("Literata Italic") #red}"'), ["so ", "2,250 bold fade", " or ", "none ink font"]);
  assert.deepEqual(looks('c = #red\n"a {"b {"c".ink(c)} d".bold} e"'), ["a ", "b  bold", "c ink bold", " d bold", " e"]);
  // Each part is as wide as in its own typeface.
  const wide = (s) => +worth(`(${s}).size(1).width`);
  assert.ok(near(wide('"so {"much".bold} better"'), wide('"so "') + wide('"much".bold') + wide('" better"'), 0.01));
  assert.ok(near(wide('"so {"much".mono} better"'), wide('"so "') + wide('"much".mono') + wide('" better"'), 0.01));
  assert.ok(near(wide('"so {"much".bold} better".part("better")'), wide('"better"'), 0.01));
  // Wrapped lines keep it.
  assert.deepEqual(text('wrap("one two {"three four".bold} five", 9)').map((m) => m.runs.map(([s, , look]) => s + (look?.bold ? "*" : "")).join("|")), ["one two", "three*", "four*| five"]);
  // A record can have a part called bold, and a picture can't be put into a text.
  assert.equal(worth("r.bold", "r = (bold: 3)"), "3");
  assert.match(wrong('"so {circle(1).bold}"').message, /picture into text/);
  assert.match(wrong('"so {"much".font("Nope")}"').message, /no typeface called “Nope”/);
});
test("the last caption stays while its words are said", () => {
  // The recording ends right after the last word, which is said after the end of the last shot.
  const p = compile('film {\n  "Read it on arXiv."\n  captions(30)\n}');
  p.film.voice = { shots: [{ dur: 0.9, words: [[0.1, 0.3], [0.3, 0.5], [0.8, 1], [1, 1.6]] }] };
  p.R.clock = 1.5;
  assert.deepEqual(texts(flatten(p.frame())), ["Read it on arXiv."]);
});
test("each line of a long text has the place that it has alone", () => {
  // Each of them needs the width of the longest one, which is remembered.
  const long = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\\n"),
    p = compile(`t = "${long}"\nframe(16, 9)\nt.lines[k] for k in 1..100`);
  p.frame();
  const [first, last] = [1, 100].map((k) => flatten(compile(`frame(16, 9)\n"${long}".lines[${k}]`).frame()).find((m) => m.m === "text").p),
    marks = flatten(p.frame()).filter((m) => m.m === "text");
  assert.deepEqual([marks[0].p, marks.at(-1).p], [first, last]);
});
test("colored words in captions", () => {
  const f = film('film { "This is {"red" #ff0000} and {"bold".bold}." circle(1) }\ncaptions(40).size(1)'),
    at = (word) => all(f.look(f.word(word) + 0.05)).find((m) => m.m === "text").runs.map(([s, ink, look]) => [s, ink?.[0] ?? null, look?.fade ?? 1, !!look?.bold]);
  assert.deepEqual(at("This").slice(-4), [["red", 1, 0.5, false], [" and ", null, 0.5, false], ["bold", null, 0.5, true], [".", null, 0.5, false]]);
  assert.deepEqual(at("bold")[1], ["red", 1, 1, false]);
});
test("a part of captions is empty while they don't have the word", () => {
  const src = 'film { "One two. Three four." circle(1) }\nwords = captions(9)\nwords.part("four")',
    f = film(src);
  assert.deepEqual([0.2, f.word("four") + 0.05].map((t) => all(f.look(t)).filter((m) => m.m === "text").map((m) => m.s)), [[], ["four"]]);
  assert.match(wrong('film { "One two." }\ncaptions(9).part("six")', 0.3).message, /“six” isn’t in the captions/);
});
test("lists of lists of pictures", () => {
  const balls = "ball(n) = { circle(n); square(n) }\nrow(m) = [ball(n * m) for n in 1..3]\nballs = [row(m) for m in 1..2]\n",
    kinds = (src) => marks(src).map((m) => m.m).join(" ");
  assert.equal(kinds(balls + "balls[1][2]"), "circle path");
  assert.equal(kinds(balls + "balls[2]"), "circle path circle path circle path");
  assert.equal(kinds(balls + "balls.at(1, 1)").split(" ").length, 12);
  assert.equal(worth("{|balls|} and {|balls[1]|}".replace("{", "").replace(/}$/, ""), balls), "2 and 3");
  // Numbers are in the boxes of a table, and its rows begin at the same place.
  const cells = marks("[[1, 2], [3]]").filter((m) => m.m === "text");
  assert.deepEqual(cells.map((m) => [m.s, ...m.p]), [["1", -0.5, 0.5], ["2", 0.5, 0.5], ["3", -0.5, -0.5]]);
});
test("room between words", () => {
  const wide = (more) => worth(`"a small tilt".size(1)${more}.width`);
  const [plain, letters, words] = [wide(""), wide(".spaced(0.1)"), wide(".spaced(0, 0.5)")].map(Number);
  assert.ok(near(letters - plain, 1.1, 1e-3) && near(words - plain, 1, 1e-3), `${plain}, ${letters}, ${words}`);
  // A part of it is where it is drawn.
  const at = Number(worth('t.part("tilt").right.x - t.right.x', 't = "a small tilt".size(1).spaced(0.05, 0.5)'));
  assert.ok(Math.abs(at) < 1e-6, String(at));
});
test("words of a text in a box", () => {
  const boxes = (src) => marks(src).filter((m) => m.m === "text").flatMap((m) => (m.runs ?? []).filter(([, , look]) => look?.box).map(([s, ink, { box }]) => [s, !!ink, ...box]));
  assert.deepEqual(boxes('"so the track is a {"hill".boxed #ff0000}"').map(([s, own, [r]]) => [s, own, r]), [["hill", false, 1]]);
  // The color after boxed is that of the box, and the one before it that of the letters.
  assert.deepEqual(boxes('"a {"b" #ff0000 .boxed(0.4, 0) #0000ff} c"').map(([s, own, [r, , b], ...room]) => [s, own, r, b, ...room]), [["b", true, 0, 1, 0.4, 0]]);
  assert.deepEqual(boxes('"a {"b".boxed(corner: 2)}"').map((x) => x.slice(-2)), [[null, 2]]);
  // It makes room for itself, and in a frame that room is written in the units of the frame.
  const wide = (s) => +worth(`(${s}).size(1).width`);
  assert.ok(near(wide('"so {"much".boxed} better"') - wide('"so much better"'), 0.3, 0.01));
  assert.ok(near(wide('"so {"much".boxed(1)} better"') - wide('"so much better"'), 2, 0.01));
  const [a, b] = ['"so {"much".boxed(14)} better"', '"so much better"'].map((s) => +worth(`(${s}).size(80).width`, "frame(1000, 500)"));
  assert.ok(near(a - b, 28, 0.2), `${a - b}`);
  assert.match(wrong('"so {"much".boxed("x")}"').message, /number/);
});
test("the words in a box are drawn on it", () => {
  const at = (src) => {
      const { canvas } = picture(compile(src), { width: 200, height: 100, at: 0 });
      return (x, y) => canvas.px.slice(3 * (y * 200 + x), 3 * (y * 200 + x) + 3).map((v) => Math.round(v * 9));
    },
    see = at('frame(200, 100)\npaper(#ffffff)\n"{"mm".boxed(20, 0) #ff0000}".size(40)');
  // The box reaches 20 units past the letters, and is about as high as a line.
  assert.deepEqual([see(100, 20), see(100, 79), see(50, 50)].map(String), ["9,9,9", "9,9,9", "9,0,0"]);
  assert.deepEqual(String(see(5, 50)), "9,9,9");
});
test("a picture that comes in its own way comes again if it has another name", () => {
  const f = film(`film {
    "One two three."
      title("The first") by wipe in 0.4s
    "Two three four."
      title("The second") by wipe in 0.4s
    "Three four five."
      title("The second") by wipe in 0.4s
    "Four five six."
      step(1) by wipe in 0.4s
    "Five six seven."
      step(2) by wipe in 0.4s
  }
  title(s) = s.size(1)
  step(n) = square(n)`),
    // What is there at a time after the beginning of a shot: complete, on its way (cut by a wipe) or leaving
    look = (i, after) => f.look(f.start(i) + after).flatMap((m) => (m.m === "layer" ? m.of.map((x) => [x.s ?? x.m, "cut"]) : [[m.s ?? m.m, m.alpha < 0.99 ? "fades" : "whole"]])).map((x) => x.join(" ")).join(", ");
  assert.equal(look(1, 0.1), "The first fades");
  assert.equal(look(1, 0.45), "The second cut");
  assert.equal(look(1, 0.8), "The second whole");
  assert.equal(look(2, 0.1), "The second whole");
  // step(1) and step(2) are the same square.
  assert.equal(look(4, 0.1), "path whole");
});
test("what leaves a picture stays in front of what it was in front of", () => {
  const f = film(`film {
    "One two three."
      plate(2)
      dot((0, 0)) #red
    "Two three four."
      plate(3)
  }
  plate(n) = square(n) #gold`),
    order = all(f.look(f.start(1) + 0.1)).map((m) => m.m);
  assert.deepEqual(order, ["path", "dot"]);
});
test("what stays is behind a new line, also if both are the same function", () => {
  const heights = (body, at) => {
    const f = film(`frame(800, 1000)
film {
  ${body}
}
band(n) = rect(800, 900 - 250n).at(0, -500 + (900 - 250n) / 2).ink([#red, #gold, #blue][n])
floor(w) = rect(w, 10)
boat = circle(20)`);
    return seen(f.look(f.start(at) + 1.5)).filter((m) => m.m !== "frame").map((m) => (m.m === "circle" ? "boat" : Math.round(bounds([m])[3] - bounds([m])[1])));
  };
  assert.deepEqual(heights(`"First comes one strip,"
    band(1) by rise until end
  "then the next one,"
    band(2) by rise until end
  "and then a third."
    band(3) by rise until end`, 2), [650, 400, 150]);
  // The first strip has gone, but the third is no new version of it, because the second one is still there.
  assert.deepEqual(heights(`"First comes one strip,"
    band(1)
    band(2) until end
  "and then a third."
    band(3)`, 1), [400, 150]);
  // The new floor is the old one with another width, so the boat stays in front of it.
  assert.deepEqual(heights(`"A boat is on the floor."
    floor(300)
    boat until end
  "The floor gets wider."
    floor(700)`, 1), [10, "boat"]);
  // With the same first input it is the same strip, although another one stays.
  assert.deepEqual(heights(`"Two strips and a boat are here."
    band(1)
    boat until end
    band(3) until end
  "The first one is drawn again."
    band(1)`, 1), [650, "boat", 150]);
});
test("a caption begins where the picture changes", () => {
  const cut = (...parts) => captioned(`film { ${parts.map((s, i) => `${JSON.stringify(s)}; circle(${i + 1})\n`).join("")}}\ncaptions(30)`);
  assert.deepEqual(cut("They started a new chat for every try, and it solved more."), ["They started a new", "chat for every try,", "and it solved more."]);
  assert.deepEqual(cut("They started a new chat", "for every try, and it solved more."), ["They started a new chat", "for every try,", "and it solved more."]);
  // After a comma this matters more than how long the captions are.
  assert.deepEqual(cut("The model is a stack of layers,", "and each layer reads the list and adds to it."), ["The model is", "a stack of layers,", "and each layer reads the list", "and adds to it."]);
  // Names stay together.
  assert.deepEqual(cut("Researchers at Carnegie Mellon and Tufa Labs started with one of them."), ["Researchers at Carnegie Mellon", "and Tufa Labs started", "with one of them."]);
});
test("a marker on words goes from line to line, as far as they have been said", () => {
  const src = (more) => `frame(1000, 700, 60)
font("Inter", 52)
film {
  novel
  "Here is a page of a novel."
    novel.part("The lamp was lit before the train came").boxed(20, 8)${more} #gold
  "The lamp was lit before the train came, and nobody saw it."
    novel.part("The lamp was lit before the train came").boxed(20, 8)${more} #gold
}
novel = wrap("It was a cold evening. The lamp was lit before the train came, and nobody on the platform looked up.", 28)`,
    boxes = (marks) => all(marks).filter((m) => m.m === "path").map((m) => bounds([m]).map(Math.round));
  // Each line has a box of its own, around its letters.
  const f = film(src("")),
    whole = boxes(f.look(f.start(1) + 1));
  assert.equal(whole.length, 3);
  assert.ok(whole[0][0] > 0 && whole[1][0] < -450 && whole[1][3] <= whole[0][3] - 60, JSON.stringify(whole));
  // With the voice, it ends where the word ends.
  const g = film(src(".spoken")),
    { times } = g.plan.shots[1],
    at = (t) => boxes(g.look(g.start(1) + t));
  assert.equal(at(times[0][0] - LEAD - 0.01).length, 0);
  assert.equal(at(times[0][0] + 0.2).length, 1, "the first word is alone in its line");
  const lit = at(times[3][0] + 0.26);
  assert.equal(lit.length, 2);
  assert.ok(lit[1][0] === whole[1][0] && lit[1][2] < whole[1][2] - 100, JSON.stringify(lit));
  assert.deepEqual(at(times.at(-1)[1]), whole);
});
test("a marker on another part of a text that was there before comes like a new thing", () => {
  const f = film(`frame(1000, 700, 60)
font("Inter", 52)
film {
  page
  "Here is one marker."
    page.part("lamp was lit").boxed(20, 8) #gold by wipe every 0.3s
  "Here is another one, on two lines."
    page.part("lit before the train").boxed(20, 8) #gold by wipe every 0.3s
  "It stays while these words are said."
    page.part("lit before the train").boxed(20, 8) #gold by wipe every 0.3s
}
page = "The lamp was lit\\nbefore the train came".at(center, 0)`),
    // The boxes that aren't going, each with the part of its width that has been wiped over
    lit = (i, t) => {
      const out = [];
      const look = (marks, to) => {
        for (const m of marks.filter((m) => m.alpha === 1)) {
          if (m.m === "layer") look(m.of, m.clip ? Math.max(...m.clip[0].map((p) => p[0])) : to);
          else if (m.m === "path" && m.fill) out.push(((b) => Math.min(1, Math.max(0, (to - b[0]) / (b[2] - b[0]))))(bounds([m])));
        }
      };
      look(f.look(f.start(i) + t), Infinity);
      return out.map((k) => +k.toFixed(1));
    };
  // The box comes with its words, not before them.
  assert.ok(lit(0, 0.25 + 0.2)[0] > 0.3 && lit(0, 0.25 + 0.2)[0] < 0.7, `${lit(0, 0.25 + 0.2)}`);
  assert.deepEqual(lit(0, 0.25 + 0.5), [1]);
  assert.deepEqual(lit(1, 0.25 - 0.02), []);
  assert.equal(lit(1, 0.25 + 0.2).length, 1, "the second line waits for the first one");
  assert.deepEqual(lit(1, 0.25 + 0.8), [1, 1]);
  assert.deepEqual(lit(2, 0.1), [1, 1]);
});
test("a marker without a frame ends where the word ends", () => {
  const f = film('film { "A circle has a center." }\nwords = captions(40)\nwords; words.part("circle has a center").boxed.spoken #gold'),
    { times } = f.plan.shots[0],
    far = (t) => f.look(f.start(0) + t).filter((m) => m.m === "plate").map((m) => m.far);
  assert.deepEqual(far(times[1][0] - LEAD - 0.01), []);
  const [half] = far(times[2][0] + 0.26);
  assert.ok(half > 0.3 && half < 0.7, `${half}`);
  assert.deepEqual(far(times[4][1] + 0.2), [undefined]);
});
test("a line of a text stands on the page like the text, also when the text isn’t there", () => {
  const texts = (src) => marks(`frame(1000, 700, 60)\nt = "one\\ntwo"\n${src}`).filter((m) => m.m === "text").map((m) => [m.s, ...m.p.map(Math.round)]);
  assert.equal(texts("t; lines(t)[2].boxed").length, 3);
  const [alone] = texts("lines(t)[2].boxed");
  assert.equal(alone[0], "two");
});
test("a picture with a name is the same thing when it is a part of another one", () => {
  const f = film(`frame(1000, 700)
film {
  "The cover comes with its title."
    cover
  "Then the book is there alone."
    book.at(300, 0)
  "And now another one."
    diary.at(250, 100)
}
cover = { "TITLE".at(0, 300); book }
book = bound(rect(200, 300)) #red
diary = bound(rect(200, 300)) #blue
bound(p) = { p.at(9, -9).fade(0.3); p.at(5, -5).fade(0.5); p }`);
  const books = (t) => all(f.look(t)).filter((m) => m.m === "path"),
    [one, two] = [f.start(1), f.start(2)];
  // It has three parts that the same line has drawn. All of them go to the new place.
  for (const [dt, [from, to]] of [[0.05, [0, 60]], [0.35, [60, 280]], [0.8, [299, 301]]]) {
    const all = books(one + dt);
    assert.equal(all.length, 3, `${dt} s`);
    const [x] = bounds([all[2]]);
    assert.ok(x + 100 >= from && x + 100 <= to, `${dt} s: ${x + 100}`);
  }
  // Another name is another thing, so nothing red turns blue.
  const inks = (t) => [...new Set(books(t).map((m) => JSON.stringify(m.ink)))];
  assert.deepEqual(inks(two + 0.27).sort(), [...inks(two - 0.1), ...inks(two + 1)].sort());
});
test("the steps of a range take the same time", () => {
  const f = film(`film {
  killed = 9
  "{killed}"#red
  "Here it is killed again and again."
    killed = ..16 on "killed" in 1.2s by 1
  "And now we count."
    "{0..5 by 1 in 1s}"#blue
}`);
  // When the number that is drawn changes, counted from the moment t
  const changes = (t, i) => {
    const out = [];
    let was = texts(f.look(t - 0.02))[i];
    for (let d = -0.02; d < 1.5; d += 0.01) {
      const now = texts(f.look(t + d))[i];
      if (now !== was && was !== undefined) out.push([now, +d.toFixed(1)]);
      was = now;
    }
    return out;
  };
  // The number has had its value before the sentence, so the first step comes with the word.
  assert.deepEqual(changes(f.word("killed") - LEAD, 0), [["10", 0], ["11", 0.2], ["12", 0.4], ["13", 0.6], ["14", 0.8], ["15", 1], ["16", 1.2]]);
  assert.deepEqual(changes(f.start(1) + 0.25, 1), [["1", 0.2], ["2", 0.4], ["3", 0.6], ["4", 0.8], ["5", 1]]);
});
test("a range can go by a function", () => {
  const spring = (k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2,
    words = '"One two three four five six seven eight nine."',
    // Where the dot of a film is at some times
    lies = (src, ...places) => {
      const f = film(src);
      for (const [t, x, y] of places) {
        const { p } = all(f.look(t)).find((m) => m.m === "dot");
        assert.ok(near(p[0], x) && near(p[1], y), `${src}\nat ${t} s, the dot is at ${p} and not at ${[x, y]}`);
      }
    };
  lies(`film\n  dot((0..3 by spring in 1s, 0))\n  ${words}`, [0.25, 3 * spring(0.25), 0], [0.5, 3 * spring(0.5), 0], [2, 3, 0]);
  // By one of the program, or by one that is written there
  lies(`falling(k) = k²\nfilm\n  dot((0, 3..0 by falling in 1s))\n  ${words}`, [0.5, 0, 2.25], [2, 0, 0]);
  lies(`film\n  dot((0..3 by (k => 4k * (1 - k)) in 1s, 0))\n  ${words}`, [0.25, 2.25, 0], [0.5, 3, 0], [2, 0, 0]);
  // Each part of a range goes by it, also if the range is one of points.
  lies(`film\n  dot((0..3..1 by spring in 2s, 0))\n  ${words}`, [0.5, 3 * spring(0.5), 0], [1, 3, 0], [1.5, 3 - 2 * spring(0.5), 0], [3, 1, 0]);
  lies(`film\n  dot((0, 0)..(3, 1)..(4, 0) by spring in 2s)\n  ${words}`, [0.5, 3 * spring(0.5), spring(0.5)], [1.5, 3 + spring(0.5), 1 - spring(0.5)], [3, 4, 0]);
  const falls = (range, at = 0.5) => film(`falling(k) = k²\nfilm\n  ${range} by falling in 1s\n  ${words}`).look(at)[0];
  assert.deepEqual(film(`falling(k) = k²\nfilm\n  circle(1).ink(#red..#blue by falling in 1s)\n  ${words}`).look(0.5)[0].ink, marks("circle(1).ink(mix(#red, #blue, 0.25))")[0].ink);
  assert.deepEqual([falls("circle(1)..circle(3)").r, falls("circle(1)..circle(3)", 2).r], [1.5, 3]);
  // The word, the time and the function can be in any order, in a picture and for a name that changes.
  const at = film(`film\n  ${words}`).word("three") - LEAD + 0.1,
    way = [[at - 0.01, 0, 0], [at + 0.5, 3 * spring(0.5), 0], [at + 1.01, 3, 0]];
  for (const how of ['by spring on "three" + 0.1s in 1s', 'on "three" + 0.1s by spring in 1s', 'on "three" + 0.1s in 1s by spring']) {
    lies(`film\n  dot((0..3 ${how}, 0))\n  ${words}`, ...way);
    lies(`film\n  x = 0\n  dot((x, 0))\n  ${words}\n    x = 3 ${how}`, ...way);
  }
  lies(`film\n  dot((0..3 by spring after 0.5s in 1s, 0))\n  ${words}`, [0.4, 0, 0], [1, 3 * spring(0.5), 0], [2, 3, 0]);
  // A picture below a sentence comes a quarter of a second after it.
  lies(`up(p, y = -3..0 by spring in 1s) = p.at(0, y)\nfilm\n  ${words}\n    dot((0, 0)) by up`, [0.75, 0, 3 * spring(0.5) - 3], [2, 0, 0]);
});
test("a picture stays until a word of a later sentence", () => {
  const f = film(`frame(900, 600)
film {
  "First there is a table,"
    table
    card until "takes"
  "then comes a lamp,"
    table
    circle(60).at(200, 100) #gold
  "and somebody takes the card."
    table
  "The table is empty."
    table
}
table = rect(700, 40).at(0, -200)
card = { t = 0s..; "{t as 0.0}".at(-200, 0) }`),
    kinds = (t) => seen(f.look(t)).filter((m) => m.m !== "frame").map((m) => m.m).join(" "),
    takes = f.word("takes") - LEAD;
  assert.equal(kinds(f.start(1) - 0.1), "path text");
  assert.equal(kinds(f.start(2) - 0.1), "path text circle", "it stays in front of the table and behind what is new");
  assert.equal(kinds(takes - 0.05), "path text");
  assert.equal(kinds(takes + 0.4), "path");
  assert.equal(kinds(f.start(3) + 1), "path");
  // Its clock goes on.
  assert.equal(texts(f.look(takes - 0.05))[0], `${(takes - 0.05 - 0.25).toFixed(1)} s`);
});
test("calls below a sentence are told apart by their first input", () => {
  const f = film(`frame(900, 400)
film {
  "First there are two cards."
    card(1).at(-200, 0)
    card(2).at(200, 0)
  "Then only the second one is left."
    card(2).at(200, 0)
  "It makes room for a third one."
    card(3).at(200, 0)
    card(2).at(-200, 0)
  "Now there are two bars."
    bar(100).at(-200, 0)
    bar(200).at(200, 0)
  "And both of them grow."
    bar(150).at(-200, 0)
    bar(300).at(200, 0)
}
card(n) = { rect(200, 280).outline; "{n}".size(100) }
bar(h) = rect(80, h)`),
    // The numbers on the cards, with their places
    cards = (t) => seen(f.look(t)).filter((m) => m.m === "text").map((m) => [m.s, Math.round(bounds([m])[0] + bounds([m])[2]) / 2]);
  assert.deepEqual(cards(f.start(1) + 0.1).at(-1), ["2", 200]);
  assert.deepEqual(cards(f.start(1) + 0.6), [["2", 200]]);
  const [, x] = cards(f.start(2) + 0.35).find(([s]) => s === "2");
  assert.ok(x > -190 && x < 190, `on its way: ${x}`);
  assert.deepEqual(cards(f.start(2) + 1), [["3", 200], ["2", -200]]);
  // Numbers that aren't there again are values, so the bars change in their places.
  const bars = (t) => seen(f.look(t)).filter((m) => m.m === "path").map((m) => bounds([m]));
  const all = bars(f.start(4) + 0.35);
  assert.equal(all.length, 2);
  assert.ok(all[0][3] - all[0][1] > 105 && all[0][3] - all[0][1] < 145 && Math.abs(all[0][0] + 240) < 1);
});
test("a call with a new first input is a new thing if one of the others is still there", () => {
  const f = film(`frame(900, 400)
film {
  "First and second."
    card(1).at(-300, 0)
    card(2).at(0, 0)
  "Second and third."
    card(2).at(0, 0)
    card(3).at(300, 0)
}
card(n) = { rect(200, 280).outline; "{n}".size(100) }`);
  for (const d of [0.1, 0.35, 0.6]) {
    const x = seen(f.look(f.start(1) + d)).filter((m) => m.m === "text").map((m) => [m.s, (bounds([m])[0] + bounds([m])[2]) / 2, m.alpha]);
    assert.ok(x.length > 1);
    for (const [s, at, alpha] of x) assert.ok(Math.abs(at - { 1: -300, 2: 0, 3: 300 }[s]) < 1 && (s !== "2" || alpha === 1), `${d} s: ${x.join(" ")}`);
  }
});
test("a line that is drawn only sometimes doesn't change which call is which", () => {
  const f = film(`film {
  "One two three."
    mark(1, yes)
    mark(2, yes)
  "Four five six."
    mark(1, no)
    mark(2, yes)
}
mark(n, there) = circle(1).at(3n, 0) if there`);
  for (const d of [0.1, 0.35, 0.8]) assert.ok(f.look(f.start(1) + d).some((m) => m.m === "circle" && m.p[0] === 6 && m.alpha === 1), `${d} s`);
});
test("the things of a group that stay don't go and come back when the first of them leaves", () => {
  for (const look of ["lift(12)", "blur(3)", "fade(0.5)", "clip(square(900))", "seen(from: (0, 0, 9))", "shadow.seen(from: (0, 0, 9))"]) {
    const f = film(`frame(1000, 1000)
dots(xs) = { for x in xs { circle(0.2).at(x, 0).scale(${look.includes("seen") ? 1 : 200}) } }.${look}
film {
  "One two three."
    dots([-1, 0, 1])
  "Four five six."
    dots([0, 1, 2])
}`),
      at = (t) => leaves(f.look(t)).filter((m) => m.m === "circle" || m.pts).flatMap((m) => [0, ...(m.cuts ?? [])].map((from, i) => (m.pts ? m.pts.slice(from, m.cuts?.[i]) : [m.p])))
        .map((ring) => ring.reduce((sum, p) => sum + p[0], 0) / ring.length),
      middle = at(0.5).sort((a, b) => a - b)[1];
    for (let dt = 0; dt < 0.8; dt += 0.05) assert.ok(at(f.start(1) + dt).some((x) => near(x, middle, 1e-3 * (1 + Math.abs(middle)))), `${look}: the second one is missing after ${dt.toFixed(2)} s`);
  }
});
test("the items of a loop over equal texts stay in their places when some of them get paler", () => {
  const f = film(`frame(1400, 400)
film {
  "First the halves."
    shown(== "½")
  "Then the quarter."
    shown(== "¼")
}
answers = ["½", "½", "¼", "½"]
shown(meant) = for k, answer in answers {
  { ring(60); answer.size(90) }.fade(if meant(answer) then 1 else 0.3).at(200k - 500, 0)
}`),
    places = (t) => seen(f.look(t)).filter((m) => m.m === "circle").map((m) => [m.p[0], +m.alpha.toFixed(2)]).sort((a, b) => a[0] - b[0]);
  for (const d of [0.05, 0.2, 0.35, 0.5, 0.65]) {
    const now = places(f.start(1) + d);
    assert.deepEqual(now.map(([x]) => x), [-300, -100, 100, 300], `${d} s`);
    assert.ok(now[0][1] === now[1][1] && now[1][1] === now[3][1] && Math.abs(now[0][1] + now[2][1] - 1.3) < 0.02, `${now}`);
  }
});
test("a text in a film can go on with a dot on the next line", () => {
  const f = film(`frame(900, 400, 20)
film {
  "One sentence."
    "a title"
      .size(36)
      .at(0, 50)
  "Another one."
}`);
  assert.equal(f.plan.shots.length, 2);
  assert.deepEqual(texts(f.look(1)), ["a title"]);
});
test("the time since a word of a text that appears as it is said", () => {
  const f = film(`film {
    "Each word gets a ball."
      said = "Each word gets a ball".spoken
      said
      circle(clamp(since(word) / 0.1s, 0, 1)).at(i, 5) for i, word in said.words
  }`);
  const full = (t) => seen(f.look(t)).filter((m) => m.m === "circle" && m.r > 0.99).length;
  ["Each", "word", "gets", "a", "ball"].forEach((w, i) => {
    assert.equal(full(f.word(w) - LEAD - 0.01), i, w);
    assert.equal(full(f.word(w) - LEAD + 0.11), i + 1, w);
  });
});
test("a text that comes by a motion knows when its words are said", () => {
  const ball = (title) => {
    const f = film(`frame(1000, 1000, 50)\ntitle(s) = s.size(50) by rise\nplain(s) = s.size(50)\nfall(p, y = 300..0 in 0.5s) = p.at(0, y)
    withBall(s, word) = { s; circle(20 * clamp(since(s.part(word)) / 0.1s, 0, 1)) }
    film { "Each word gets a ball." ${title} }`);
    return ["word", "gets", "ball"].map((w) => seen(f.look(f.word(w) + 0.05)).find((m) => m.m === "circle")?.r ?? 0);
  };
  const want = ball('plain("Each word gets a ball").spoken.withBall("gets")');
  assert.ok(want[0] === 0 && want[1] > 9 && want[2] === 20, want);
  for (const title of ['title("Each word gets a ball").spoken.withBall("gets")', '("Each word gets a ball".size(50) by fall).spoken.withBall("gets")', '{ title("Each word gets a ball") }.spoken.withBall("gets")']) assert.deepEqual(ball(title), want, title);
});
test("loops over the same numbers in two lines have the same things", () => {
  const f = film(`bar(n, wide) = rect(wide, 14n)
  film {
    "Here are three of the bars."
      bar(n, 60).at(80n, 0) for n in 4..6
    "And here they are among all of them."
      bar(n, 10).at(40n, 0) for n in 1..14
  }`);
  // On the way, the bars from the first line are the ones that are completely there.
  const old = seen(f.look(f.start(1) + 0.35)).filter((m) => m.m === "path" && m.alpha === 1).map((m) => Math.max(...m.pts.map((p) => p[1])) - Math.min(...m.pts.map((p) => p[1])));
  assert.deepEqual(old.map(Math.round), [56, 70, 84]);
});
test("in a loop over two things, an item is known by both of them", () => {
  const f = film(`film {
    "Here are six dots."
      dots(1)
    "And now there are four."
      dots(2)
  }
  dots(first) = circle(k / 10).at(k, n) for k in first..3 for n in 1..2`);
  // The dots of the second and the third column stay where they are, and don't take over from those before them.
  for (const d of [0.05, 0.2, 0.35, 0.6]) {
    const there = seen(f.look(f.start(1) + d)).filter((m) => m.m === "circle" && m.alpha === 1).map((m) => [m.r, ...m.p]);
    assert.deepEqual(there, [[0.2, 2, 1], [0.2, 2, 2], [0.3, 3, 1], [0.3, 3, 2]], `${d} s`);
  }
});
test("a shape and the line around it go together, also if many of them go to new places", () => {
  const f = film(`film {
    "Thirty dots stand on the left."
      dots(-1)
    "They all go to the right."
      dots(1)
  }
  dots(side) = circle(0.3).edged(0.1, #red).at(side * (3 + n² / 10), n) for n in 1..30`);
  for (const d of [0.1, 0.2, 0.3, 0.45]) {
    const dots = Map.groupBy(seen(f.look(f.start(1) + d)).filter((m) => m.m === "circle"), (m) => m.k),
      ways = [...dots.values()].map(([a, b]) => (assert.deepEqual(a.p, b.p, `${d} s`), (a.p[0] / (3 + a.p[1] ** 2 / 10) + 1) / 2));
    assert.equal(ways.length, 30);
    // They don't all start at the same time.
    if (d === 0.2) assert.ok(Math.max(...ways) - Math.min(...ways) > 0.15, `${ways}`);
  }
});
test("while one scene changes into the next, each has the colors for its own paper", () => {
  const f = film(`frame(600, 200, 20)
  film by sweep in 1s {
    scene "Light" { paper(#cream); "One two three four."; circle(60).at(-150, 0) #accent; ball.at(-150, 0) }
    scene "Dark" { paper(#navy); "Five six seven eight."; circle(60).at(150, 0) #accent; ball.at(150, 0) }
  }
  accent = mix(#000000, #ffffff, if #ink.g > 0.5 then 1 else 0)
  ball = circle(20) #accent
  sweep(old, new, k) = { old; new.clip(rect(600, 200).at(600 - 600k, 0)); line((-300, 0), (300, 0)); circle(5) #ink }`);
  const marks = seen(f.look(f.start(1) + 0.7)),
    tone = (side, r) => marks.find((m) => m.m === "circle" && m.r === r && Math.sign(m.p[0]) === side).ink[0];
  assert.deepEqual([tone(-1, 60), tone(1, 60), tone(-1, 20), tone(1, 20)], [0, 1, 0, 1]);
});
test("what a change of scene draws itself is on the paper of the scene that comes", () => {
  const src = (paper) => `frame(400, 200, 20)
  film by over in 1s {
    scene "One" { paper(#white); "One two three four." }
    scene "Two" { ${paper}; "Five six seven eight." }
  }
  over(old, new, k) = { old; new.clip(rect(400, 200).at(0, 200 - 200k)); rect(400, 20).at(0, 0) }`;
  const at = (paper) => {
    const p = compile(src(paper)),
      look = picture(p, { width: 200, height: 100, film: true, words: false });
    p.frame();
    const { canvas } = look(p.film.plan.shots[1].start + 0.2);
    return canvas.px[3 * (50 * 200 + 100)];
  };
  assert.ok(at("paper(#navy)") > 0.9, "light on a dark paper");
  assert.ok(at("paper(#cream)") < 0.2);
});
test("a color that asks for the paper gets that of its scene, also if several scenes share one that has a name", () => {
  const { look, start } = film(`day = paper(#e6cda4, #2b211c)
  night = paper(#3a3c41, #f6f1e8)
  plain = if #ink.r > 0.5 then #ff0000 else #0000ff
  day
  film {
    scene "One" { night; circle(1).ink(plain) "One two three." }
    scene "Two" { circle(1).ink(plain) "Four five six." }
    scene "Three" { night "Seven eight nine." circle(1).ink(plain) }
    scene "Four" { night; circle(1).ink(plain) "Ten eleven twelve." }
  }`);
  const red = (i) => seen(look(start(i) + 1)).find((m) => m.m === "circle").ink[0];
  assert.deepEqual([0, 1, 2, 3].map(red), [1, 0, 1, 1]);
});
test("during a change, a scene without a paper of its own is on the paper of the page", () => {
  // The brightness at the left and at the right, a bit before the middle of a wipe from left to right
  const sides = (one, two) => {
    const p = compile(`frame(400, 200, 20)
    film by wipe in 1s {
      scene "One" { ${one} "One two three four." }
      scene "Two" { ${two} "Five six seven eight." }
    }`);
    p.frame();
    const { canvas } = picture(p, { width: 200, height: 100, film: true, words: false })(p.film.plan.shots[1].start + 0.45);
    return [10, 190].map((x) => (canvas.px[3 * (50 * 200 + x)] > 0.5 ? "light" : "dark"));
  };
  const dark = "paper(#navy)";
  assert.deepEqual([sides("", dark), sides(dark, ""), sides("", ""), sides(dark, dark)], [["dark", "light"], ["light", "dark"], ["light", "light"], ["dark", "dark"]]);
  // Without any paper, the second scene covers the first one as well.
  const f = film(`frame(400, 200, 20)
  film by wipe in 1s {
    scene "One" { "One two three four." circle(30).at(-150, 0) }
    scene "Two" { "Five six seven eight." circle(30).at(150, 0) }
  }`);
  const paint = picture(f.p, { width: 200, height: 100, film: true, words: false });
  const left = (t) => paint(t).canvas.px[3 * (50 * 200 + 25)] > 0.5;
  assert.deepEqual([0.05, 0.6].map((k) => left(f.start(1) + k)), [false, true]);
  // Without a frame, the pages are as large as what is in both scenes.
  const g = film(`film by push in 1s {
    scene "One" { "One two three four." circle(1).at(-3, 0) }
    scene "Two" { "Five six seven eight." circle(1).at(3, 2) }
  }
  push(old, new, k) = { old.at(-10k, 0); new.at(10 - 10k, 0) }`);
  const pages = all(g.look(g.start(1) + 0.5)).filter((m) => m.m === "path").map(({ pts }) => [0, 1].map((i) => Math.round(Math.max(...pts.map((p) => p[i])) - Math.min(...pts.map((p) => p[i])))));
  assert.deepEqual(pages, [[8, 4], [8, 4]]);
});
test("a picture that covers the page only fades in", () => {
  const f = film(`frame(600, 300, 20)
  film {
    "Only a ball."
      circle(40)
    "Now a page comes, and at this word another one."
      rect(600, 300)
      rect(600, 300) #red on "word"
      rect(300, 150)
  }`);
  const wide = (t) => seen(f.look(t)).filter((m) => m.m === "path").map((m) => Math.round(Math.max(...m.pts.map((p) => p[0])) - Math.min(...m.pts.map((p) => p[0]))));
  assert.deepEqual(wide(f.start(1) + 0.3).map((x) => x === 600), [true, false]);
  assert.deepEqual(wide(f.word("word") - LEAD + 0.05), [600, 600, 300]);
});
// The color of a film's picture at a point, at a moment. Each channel is rounded to tenths.
function colorsOf(src) {
  const p = compile(src);
  p.frame();
  const roll = picture(p, { width: 100, height: 100, at: 0, film: true, words: false }),
    { plan } = p.film;
  return { plan, at: (t) => ((px) => (x, y) => [0, 1, 2].map((i) => +px[3 * (Math.round(50 - y) * 100 + Math.round(x + 50)) + i].toFixed(1)))(roll(t).canvas.px.slice()) };
}
test("a paper comes and goes by any motion, behind what is there, and what stands on it changes its ink with it", () => {
  const [BLUE, WHITE, INK, LIGHT] = [[0, 0, 1], [1, 1, 1], [0.1, 0.1, 0.1], [1, 0.9, 0.9]];
  const { plan, at } = colorsOf(`frame(100, 100)
paper(#ffffff)
flood(p, k) = p.clip(circle(100k))
film {
  "One two three four five six seven eight."
    square(10)
    square(10).at(30, 0)
    paper(#0000ff) by flood on "two" in 1s until "seven" by push in 1s
}
push(p, k) = p.at(0, 100k - 100)`);
  const word = (n) => plan.shots[0].start + plan.shots[0].times[n][0] - LEAD;
  const before = at(word(1) - 0.05);
  assert.deepEqual([before(0, 0), before(30, 0), before(15, 0)], [INK, INK, WHITE]);
  const floods = at(word(1) + 0.2);
  assert.deepEqual([floods(0, 0), floods(30, 0), floods(15, 0), floods(22, 0)], [LIGHT, INK, BLUE, WHITE]);
  const there = at(word(1) + 1.1);
  assert.deepEqual([there(0, 0), there(30, 0), there(45, 45)], [LIGHT, LIGHT, BLUE]);
  const goes = at(word(6) + 0.3);
  assert.deepEqual([goes(0, 0), goes(15, 15), goes(15, 25), goes(-45, 45)], [LIGHT, BLUE, WHITE, WHITE]);
});
test("a paper that is cut out shows the one behind it", () => {
  const [BLUE, WHITE, INK, LIGHT] = [[0, 0, 1], [1, 1, 1], [0.1, 0.1, 0.1], [1, 0.9, 0.9]];
  const { canvas } = picture(compile("frame(100, 100)\npaper(#ffffff)\n{ paper(#0000ff); square(10) }.clip(circle(20))\nsquare(10).at(30, 0)"), { width: 100, height: 100 }),
    at = (x, y) => [0, 1, 2].map((i) => +canvas.px[3 * ((50 - y) * 100 + x + 50) + i].toFixed(1));
  assert.deepEqual([at(0, 0), at(15, 0), at(22, 0), at(30, 0)], [LIGHT, BLUE, WHITE, INK]);
});
test("only text that can be seen is reported as overlapping", () => {
  const troubles = (src) => picture(compile(`frame(100, 100)\n${src}`), { width: 300, height: 300 }).troubles;
  const [A, B] = ['"first text".size(12)', '"second text".size(12)'];
  assert.deepEqual(troubles(`${A}.at(0, 0); ${B}.at(0, 0)`), ["“first text” and “second text” overlap"]);
  for (const cover of ["rect(90, 30) #sand", "ring(70).pen(140) #sand", "{ rect(90, 30) #sand }.clip(rect(80, 40))", "rect(90, 30).fill(p => rgb(p.x / 90 + 0.5, 1, 1))"])
    assert.equal(troubles(`${A}.at(0, 0); ${cover}; ${B}.at(0, 0)`).length, cover.startsWith("ring") ? 1 : 0, cover);
  for (const open of ["rect(90, 30).fade(0.5) #sand", "rect(90, 30).outline", "rect(20, 30) #sand", "{ rect(90, 30) #sand }.clip(rect(40, 40))", "rect(90, 30).fill(p => rgb(p.x / 90 + 0.5, 1, 1)).fade(0.5)"])
    assert.equal(troubles(`${A}.at(0, 0); ${open}; ${B}.at(0, 0)`).length, 1, open);
});
test("while one scene pushes another away, their texts aren't compared", () => {
  const p = compile(`frame(100, 100)
film by over in 1s {
  scene "One" { "One two."; "first text".size(12).at(0, 0) }
  scene "Two" { "Three four."; "second text".size(12).at(0, 0) }
}
over(old, new, k) = { old; new.clip(rect(100, 100).at(100 - 100k, 0)) }`);
  p.frame();
  const roll = picture(p, { width: 300, height: 300, at: 0, film: true, words: false }),
    from = p.film.plan.shots[1].start;
  for (const k of [0.1, 0.3, 0.5, 0.7, 0.9]) assert.deepEqual(roll(from + k).troubles, [], `at ${k}`);
});
test("while a light scene gives way to a dark one, each keeps its ink", () => {
  const { plan, at } = colorsOf(`frame(100, 100)
film by push in 1s {
  scene "Day" { paper(#ffffff); "One two."; square(40) }
  scene "Night" { paper(#000000); "Three four."; square(40) }
}`);
  // Halfway, each scene shows the inner half of its square.
  const both = at(plan.shots[1].start + 0.5);
  assert.deepEqual([both(-45, 0), both(-20, 0), both(20, 0), both(45, 0)], [[0.1, 0.1, 0.1], [1, 1, 1], [0, 0, 0], [1, 0.9, 0.9]]);
});

test("what a function has from others goes along when its picture turns into another one", () => {
  const f = film(`wheel = circle(20) #black
car = {
  box(200, 60) #red
  wheel.at(-60, -30)
  box(20, 30).at(40k - 80, 50) #sky for k in 1..3
  wheel.at(60, -30)
}
small = car.scale(0.5)
film {
  frame(400, 300)
  scene "One" {
    "This is a car."
      car.at(0, 10)
  }
  scene "Two" by mix {
    "And these are two."
      small.at(-90, 0)
      small.at(90, 0)
  }
}`);
  // In the middle of the change, the wheels are on their way to those of the first small car. The second one is still coming in.
  const wheels = all(f.look(f.start(1) + 0.35)).filter((m) => m.m === "circle" && m.alpha === 1);
  assert.equal(wheels.length, 2);
  for (const m of wheels) assert.ok(m.r > 11 && m.r < 19, `${m.r}`);
});
