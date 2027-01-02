// Names of a film that get another value below a sentence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAD } from "../src/lang/film.js";
import { film, near, seen, texts, wrong } from "./help.mjs";

const close = (a, b, say = "", by = 1e-6) => assert.ok(near(a, b, by), `${say} ${a} instead of ${b}`);
const circles = (marks) => seen(marks).filter((m) => m.m === "circle").sort((a, b) => a.p[0] - b.p[0]);
const xs = (marks) => circles(marks).map((m) => m.p[0]);
const TURN = 0.7; // how long a picture takes to turn into another one
// A film with a circle at x, a sentence, and a second one with these lines below it
const reel = (lines, { first = "x = 0", shape = "circle(20).at(x, 0)", more = "" } = {}) =>
  film(`film {
    ${first}
    ${shape}
    "One two three four five."
    "Six seven eight nine ten eleven."
      ${lines}
    "Twelve thirteen fourteen fifteen."
      ${more}
  }`);

test("x = 3 below a sentence: everything that uses x turns into its new form", () => {
  const f = reel("x = 100"),
    x = (t) => xs(f.look(f.start(1) + t))[0];
  close(x(-0.01), 0);
  close(x(0), 0);
  close(x(TURN / 2), 50);
  close(x(TURN), 100);
  close(xs(f.look(f.start(2) + 1))[0], 100, "it stays so");
});
test("x = 3 on a word, a moment before or after it, after it, or after a time", () => {
  for (const [cue, from] of [
    ['on "eight"', (f) => f.word("eight") - LEAD],
    ['on "eight" + 0.3s', (f) => f.word("eight") - LEAD + 0.3],
    ['on "nine" - 0.1s', (f) => f.word("nine") - LEAD - 0.1],
    ["after 0.4s", (f) => f.start(1) + 0.4],
    ['on "Six"', (f) => f.start(1)],
  ]) {
    const f = reel(`x = 100 ${cue}`),
      at = from(f),
      x = (t) => xs(f.look(at + t))[0];
    close(x(-0.001), 0, cue);
    close(x(TURN / 2), 50, cue);
    close(x(TURN), 100, cue);
  }
  const f = reel('x = 100 after "eight"'),
    s = f.plan.shots[1],
    end = s.start + s.times[2][1];
  close(xs(f.look(end - 0.001))[0], 0);
  close(xs(f.look(end + TURN / 2))[0], 50);
});
test("x = 3 in 1s goes through the values between them, and by 1 in whole steps", () => {
  const shows = (line) => {
    const f = reel(line, { shape: '"{x}".size(40)' }),
      at = f.word("eight") - LEAD;
    return [...new Set(Array.from({ length: 120 }, (_, i) => texts(f.look(at - 0.1 + i / 80)).join()))];
  };
  assert.deepEqual(shows('x = 4 on "eight" in 1s by 1'), ["0", "1", "2", "3", "4"]);
  assert.ok(shows('x = 4 on "eight" in 1s').length > 40);
  // Without a time, the text with the old number fades and the one with the new number comes.
  assert.deepEqual(shows('x = 4 on "eight"').filter(Boolean), ["0", "4"]);
  const f = reel('x = 100 on "eight" in 1s'),
    at = f.word("eight") - LEAD;
  for (const [t, x] of [[0, 0], [0.25, 50 - 50 * Math.cos(Math.PI / 4)], [0.5, 50], [1, 100]]) close(xs(f.look(at + t))[0], x, `after ${t} s`);
});
test("x = ..3 goes there while the sentence is said, or from a word to its end", () => {
  const f = reel("x = ..100"),
    x = (t) => xs(f.look(t))[0],
    end = f.word("eleven");
  close(x(f.start(1)), 0);
  assert.ok(x(end) > 80 && x(end) < 100, `${x(end)} at the last word`);
  close(x(f.start(2)), 100);
  const g = reel('x = ..100 on "nine"');
  close(xs(g.look(g.word("nine") - LEAD))[0], 0);
  assert.ok(xs(g.look(g.word("eleven")))[0] > 50);
  close(xs(g.look(g.start(2)))[0], 100);
});
test("several changes of a name, one line for each", () => {
  const f = reel('x = 100 on "seven" in 0.2s\n      x = 200 on "ten" in 0.4s', { more: "x = 0 in 0.5s" }),
    x = (t) => xs(f.look(t))[0];
  close(x(f.word("seven") - LEAD + 0.1), 50);
  close(x(f.word("ten") - LEAD), 100);
  close(x(f.word("ten") - LEAD + 0.2), 150);
  close(x(f.start(2)), 200);
  close(x(f.start(2) + 0.5), 0);
  // The first picture is over when the second change begins, even if that is soon.
  const g = reel('x = 100 on "seven"\n      x = 300 on "seven" + 0.3s'),
    at = g.word("seven") - LEAD;
  close(xs(g.look(at + 0.15))[0], 50);
  close(xs(g.look(at + 0.3))[0], 100);
  close(xs(g.look(at + 0.3 + TURN / 2))[0], 200);
  close(xs(g.look(at + 1.1))[0], 300);
});
test("on the right side, x is the value from before", () => {
  const f = reel("x = x + 40 in 0.5s", { more: "x = 2x + 20 in 0.5s" });
  close(xs(f.look(f.start(2)))[0], 40);
  close(xs(f.look(f.start(2) + 0.5))[0], 100);
  const g = reel('xs = [...xs, 300] on "eight"', { first: "xs = [100, 200]", shape: "circle(20).at(x, 0) for x in xs" });
  assert.deepEqual(xs(g.look(g.word("eight") - LEAD - 0.01)), [100, 200]);
  assert.deepEqual(xs(g.look(g.word("eight") + TURN)), [100, 200, 300]);
  const third = circles(g.look(g.word("eight") - LEAD + 0.5))[2];
  assert.ok(third.alpha > 0 && third.alpha < 1, "the new one fades in");
});
test("values of all kinds can change", () => {
  const at = (first, shape, line, t) => {
    const f = reel(line, { first, shape });
    return f.look(f.word("eight") - LEAD + t);
  };
  // A text
  const word = (t) => at('animal = "cat"', "animal", 'animal = "dog" on "eight"', t);
  assert.deepEqual(texts(word(-0.01)), ["cat"]);
  assert.deepEqual(texts(word(TURN)), ["dog"]);
  // Yes or no
  const big = (t) => circles(at("big = no", "circle(if big then 60 else 20)", 'big = yes on "eight"', t))[0].r;
  close(big(TURN / 2), 40);
  close(big(TURN), 60);
  // A condition for a whole picture, which comes and goes with it
  const there = (line, first) => (t) => circles(at(first, "circle(5); circle(20).at(300, 0) if shown", line, t)).length;
  const [comes, goes] = [there('shown = yes on "eight"', "shown = no"), there('shown = no on "eight"', "shown = yes")];
  assert.deepEqual([comes(-0.01), comes(TURN)], [1, 2]);
  assert.deepEqual([goes(-0.01), goes(TURN)], [2, 1]);
  // A point, a record, a color and a picture
  close(circles(at("p = (0, 0)", "circle(20).at(p)", 'p = (0, 80) on "eight" in 1s', 0.5))[0].p[1], 40);
  close(circles(at("ball = (x: 10, r: 20)", "circle(ball.r).at(ball.x, 0)", 'ball = (...ball, r: 40) on "eight"', TURN))[0].r, 40);
  close(circles(at("c = #red", "circle(20).ink(c)", 'c = #ff0000 on "eight" in 1s', 1))[0].ink[0], 1);
  const shape = (t) => seen(at("shape = circle(20)", "shape", 'shape = square(30) on "eight"', t)).map((m) => m.m);
  assert.deepEqual([shape(-0.01), shape(TURN)], [["circle"], ["path"]]);
});
test("a change with a time of its own for what has no values in between, and by cut", () => {
  const list = (more) => {
    const f = reel(`xs = [100, 200] on "eight"${more}`, { first: "xs = [0]", shape: "circle(20).at(x, 0) for x in xs" });
    return (t) => circles(f.look(f.word("eight") - LEAD + t));
  };
  assert.throws(() => list(" in 2s"), /The list had 1 in it, and now it has 2/);
  assert.ok(list("")(1).every((m) => m.alpha === 1));
  assert.deepEqual(list(" by cut")(0.001).map((m) => [m.p[0], m.alpha]), [[100, 1], [200, 1]]);
  const alpha = (more) => {
    const f = reel(`shown = yes on "eight"${more}`, { first: "shown = no", shape: "circle(20) if shown" });
    return circles(f.look(f.word("eight") - LEAD + 0.6))[0].alpha;
  };
  assert.ok(alpha("") > 0.95 && alpha(" in 2s") < 0.7, "it takes longer");
});
test("a range below a sentence has its first value before that, also for a picture above", () => {
  const f = reel('x = 0..100 on "eight" in 1s', { first: "" }),
    at = f.word("eight") - LEAD;
  close(xs(f.look(0.5))[0], 0);
  close(xs(f.look(at))[0], 0);
  close(xs(f.look(at + 0.5))[0], 50);
  close(xs(f.look(f.start(2) + 1))[0], 100);
  // Without a word it starts with the sentence.
  const g = reel("x = 0..100 in 1s", { first: "" });
  close(xs(g.look(g.start(1)))[0], 0);
  close(xs(g.look(g.start(1) + 0.5))[0], 50);
  // For a name that has a value already, it is that range from the sentence on.
  const h = reel('x = 200..100 on "eight" in 1s');
  close(xs(h.look(h.start(1) + TURN + 0.01))[0], 200);
  close(xs(h.look(h.word("eight") - LEAD + 0.5))[0], 150);
});
test("a range below a sentence starts with the picture that it is for, as if it stood there", () => {
  const f = (picture, line = "k = 0..100 in 1s\n") => film(`film { "One two." circle(5)\n"Three four five six seven."\n ${line} ${picture} }`),
    x = (f, t) => xs(f.look(f.start(1) + t)).at(-1);
  const [named, inside] = [f("circle(20).at(k, 0)"), f("circle(20).at(0..100 in 1s, 0)", "")];
  for (const t of [0.4, 0.6, 0.9, 1.3]) close(x(named, t), x(inside, t), `after ${t} s`);
});
test("what is said to become true at a word wasn’t before", () => {
  const f = reel('heard = yes on "eight"', { first: "", shape: "circle(if heard then 60 else 20)" }),
    at = f.word("eight") - LEAD;
  close(circles(f.look(1))[0].r, 20);
  close(circles(f.look(at + TURN))[0].r, 60);
  const g = reel('open = no on "eight"', { first: "", shape: "circle(if open then 60 else 20)" });
  close(circles(g.look(1))[0].r, 60);
  close(circles(g.look(g.word("eight") - LEAD + TURN))[0].r, 20);
  const h = reel('heard = yes on "eight" by cut', { first: "", shape: "circle(if heard then 60 else 20)" });
  assert.deepEqual([-0.01, 0.01].map((t) => circles(h.look(h.word("eight") - LEAD + t))[0].r), [20, 60], "at once");
  // Without a word it becomes true with its sentence.
  for (const [line, before, after] of [["big = yes", 20, 60], ["big = no", 60, 20]]) {
    const f = film(`film {\n circle(if big then 60 else 20)\n "One two three."\n "Four five six."\n  ${line}\n}`);
    assert.deepEqual([1, f.start(1) - 0.05, f.start(1) + TURN + 0.05].map((t) => Math.round(circles(f.look(t))[0].r)), [before, before, after], line);
  }
  const { message, hint } = wrong('film { circle(n)\n "One two." n = 5 on "two" }');
  assert.equal(message, "What is n before that?");
  assert.match(hint, /n = 0..5 on "two"/);
  assert.match(wrong('film { n = 0\n circle(n)\n "One two." n = 5 in 0s }').hint, /write by cut/);
});
test("a picture that is named before the sentence below which it is defined comes with this sentence", () => {
  const page = (body) => film(`frame(1000, 1000, 50)\nfilm {\n${body}\n}`),
    f = page(`note
    "below".size(40)
    "One two three."
    "Four five six."
      note = "hello"
    "Seven eight nine."
      note = "goodbye"`),
    said = (t) => texts(f.look(t)).filter((s) => s && s !== "below");
  assert.deepEqual([said(1), said(f.start(1)), said(f.start(1) + TURN), said(f.start(2)), said(f.start(2) + TURN)], [[], [], ["hello"], ["hello"], ["goodbye"]]);
  // Until then it takes no room on the page.
  const y = (t) => seen(f.look(t)).find((m) => m.s === "below").p[1];
  assert.ok(y(1) > y(f.start(1) + TURN) + 20, `${y(1)}, then ${y(f.start(1) + TURN)}`);
  // The same with a shape, a list of pictures, and a name that only another definition uses
  for (const [use, line] of [["shape", "shape = circle(20)"], ["x.at(100k, 0) for k, x in shapes", "shapes = [circle(20)]"], ["both", "both = { circle(20) }"]]) {
    const g = page(`${use}\n"One two three."\n"Four five six."\n  ${line}`);
    assert.deepEqual([1, g.start(1) + TURN].map((t) => circles(g.look(t)).length), [0, 1], line);
  }
  // Functions are there from the beginning.
  const h = page('drop(3)\n"One two."\n"Three four."\n  drop(n) = circle(20n)');
  assert.equal(circles(h.look(1))[0].r, 60);
});
test("a number that is used before the sentence below which it is defined needs a first value", () => {
  for (const [use, value, hint] of [
    ["circle(n)", "5", /like n = 0/],
    ['"{n}".size(20)', "n2\n n2 = 7", /like n = 0/],
    ["circle(x) for x in n", "[1, 2]", /like n = \[\]/],
  ]) {
    const { message, hint: help } = wrong(`film {\n ${use}\n "One two."\n "Three four."\n n = ${value}\n}`);
    assert.equal(message, "What is n before this sentence?", use);
    assert.match(help, hint);
  }
});
test("until next: the first value of a name can be the next thing", () => {
  const f = film(`film {
    note
    "One two three."
      circle(20) until next
      square(50)
    "Four five six."
      note = "hello"
  }`);
  const kinds = (t) => seen(f.look(t)).filter((m) => m.s !== "").map((m) => m.m).sort();
  assert.deepEqual([kinds(f.start(1) - 0.01), kinds(f.start(1) + 1)], [["circle", "path"], ["path", "text"]]);
});
test("the names of a film change for all of its scenes, and a scene can have its own", () => {
  const f = film(`film {
    x = 10
    circle(5).at(x, 500)
    scene "A" {
      circle(20).at(x, 0)
      "One two three."
      "Four five six."
        x = 50 on "five" in 0.2s
    }
    scene "B" {
      x = 70
      circle(20).at(x, 0)
      "Seven eight nine."
      "Ten eleven twelve."
        x = 90
    }
    scene "C" { circle(20).at(x, 0)
      "Thirteen fourteen." }
  }`);
  const at = (t) => circles(f.look(t)).sort((a, b) => a.r - b.r).map((m) => Math.round(m.p[0]));
  assert.deepEqual(at(1), [10, 10]);
  assert.deepEqual(at(f.start(2) - 0.01), [50, 50]);
  assert.deepEqual(at(f.start(3) - 0.01), [50, 70]);
  assert.deepEqual(at(f.start(4) - 0.01), [50, 90]);
  assert.deepEqual(at(f.start(4) + 1), [50, 50]);
});
test("a change goes together with the picture of its sentence", () => {
  // The circle was in the sentence before, and the square is new.
  const f = film(`film {
    x = 0
    "One two three."
      circle(20).at(x, 0)
    "Four five six seven."
      x = 100
      circle(20).at(x, 0)
      square(50).at(x, 200)
  }`);
  const at = (t) => seen(f.look(f.start(1) + t));
  close(xs(at(TURN / 2))[0], 50);
  close(xs(at(TURN))[0], 100);
  const square = at(TURN).find((m) => m.m === "path");
  close(Math.min(...square.pts.map((p) => p[0])), 75);
  // What stays from an earlier sentence changes too, and so does what is added to it.
  const g = film(`film {
    x = 0
    "One two three."
      circle(20).at(x, 0) until end
    "Four five six seven."
      + circle(10).at(x, 100)
    "Eight nine ten."
      x = 100
  }`);
  assert.deepEqual(xs(g.look(g.start(2))).map(Math.round), [0, 0]);
  assert.deepEqual(xs(g.look(g.start(2) + TURN)).map(Math.round), [100, 100]);
});
test("clocks and flows in a picture go on while a name changes", () => {
  const f = film(`fall = flow (y: 0, y': 0) { y'' = -10 }
  film {
    x = 0
    circle(20).at(10 * (0s.. / 1s), x)
    circle(5).at(500, fall.y)
    "One two three."
    "Four five six seven."
      x = 100
  }`);
  const at = (t) => circles(f.look(t)),
    from = f.start(1);
  const [a, b, c] = [-0.1, 0.35, 0.8].map((t) => at(from + t));
  close(b[0].p[0] - a[0].p[0], 4.5, "the clock");
  close(c[0].p[0] - b[0].p[0], 4.5, "the clock");
  const y = (marks) => marks.find((m) => m.r === 5).p[1];
  close(Math.sqrt(-y(c) / 5) - Math.sqrt(-y(a) / 5), 0.9, "the flow", 1e-3);
});
test("a moment looks the same after a jump as when it is played", () => {
  const src = `film {
    x = 0; shown = [1, 2]
    circle(20).at(x, 0)
    circle(5).at(100k, 100) by pop for k in shown
    "One two three."
      square(10).at(x, 300)
    "Four five six seven eight."
      x = 100 on "five"
      shown = [...shown, 3] on "seven"
      square(10).at(x, 300)
    "Nine ten."
      x = ..0
  }`;
  const [played, jumped] = [film(src), film(src)],
    total = played.plan.total,
    look = (f, t) => seen(f.look(t)).map((m) => [m.m, m.p?.map((v) => +v.toFixed(4)) ?? m.pts.map((p) => p.map((v) => +v.toFixed(4))), +m.alpha.toFixed(4)]);
  const times = Array.from({ length: Math.floor(total * 30) }, (_, i) => i / 30),
    shown = new Map(times.map((t) => [t, look(played, t)]));
  for (const t of times.toReversed()) assert.deepEqual(look(jumped, t), shown.get(t), `at ${t.toFixed(2)} s`);
});
test("the dots before a value can still have a time or several parts", () => {
  const values = (line) => {
    const f = reel(line, { shape: "circle(x + 1)" });
    return [...new Set(Array.from({ length: 340 }, (_, i) => +(circles(f.look(f.start(1) + 0.01 * i))[0].r - 1).toFixed(3)))];
  };
  for (const line of ['x = ..3 in 0.3s..7 on "nine" in 1s by 1', 'x = ..3 on "Six" in 0.3s..7 on "nine" in 1s by 1', "x = ..7 in 1s by 1", "x = ..7 by 1 in 1s", "x = 7 in 1s by 1", "x = 7 by 1 in 1s", "x = ..7 by 1"])
    assert.deepEqual(values(line), [0, 1, 2, 3, 4, 5, 6, 7], line);
  assert.ok(values('x = ..3 in 0.3s..7 on "nine" in 1s').length > 50);
  const f = reel("p = ..[20, 40] in 1s", { first: "p = [10, 20]", shape: "circle(5).at(p[1], p[2])" });
  assert.deepEqual(circles(f.look(f.start(1) + 0.5))[0].p.slice(0, 2).map(Math.round), [15, 30]);
  const { p } = film('film { "One." dot((1..4 in 1s by 1, 0)) }');
  assert.equal(p.film.plan.shots.length, 1);
});
test("a line with + below a change is a picture", () => {
  const src = (more) => `film {
    x = 0
    "One two three."
      circle(20).at(x, 0)
    "Four five six."
      x = 100 in 1s
    ${more}+ circle(5)
  }`;
  const f = film(src("  "));
  assert.equal(circles(f.look(f.start(1) + 1.2)).length, 2);
  assert.match(wrong(src("      ")).message, /Can’t add/, "it goes on with the number if it is indented more");
});
test("pictures by …: what comes and goes because a name changes does so in the way of its scene", () => {
  const f = film(`frame(1000, 1000)
  film {
    pictures by slide(left) in 0.5s until next by cut
    two = no
    circle(20).at(0, 100)
    circle(20).at(0, 200) if two
    "One two three."
    "Four five six."
      two = yes
  }`);
  const at = (t) => circles(f.look(f.start(1) + t));
  assert.equal(at(0.2).length, 1);
  const x = at(0.4).find((m) => Math.round(m.p[1]) === 200).p[0];
  assert.ok(x < -10, `it slides in and is at ${x}`);
  assert.equal(at(0.76).length, 2);
});
test("messages about names that change", () => {
  const below = (line, first = "x = 0") => wrong(`film {\n ${first}\n r(n) = n\n circle(r(1) + x)\n "One."\n "Two three."\n ${line}\n "Five."\n}`);
  for (const [line, message, hint] of [
    ["x = 1\n x = 2", /Below this sentence, x already has another value/, /x = 2 on "word"/],
    ["r(n) = 5", /r is a function, so it can’t change below a sentence/, /Let a value change that it uses/],
    ["x = 2 by 1", /Steps need a time/, /x = 2 in 1s by 1/],
    ["x = 2 by spring", /“spring” needs a time/, /x = 2 in 1s by spring/],
    ['x = 3 on "nowhere"', /“nowhere” isn’t said from here on/, /in the sentence above this line, or later in the same scene/],
    ['x = 3 on "One"', /“One” isn’t said from here on/, /./],
    ['x = 3 on "Five"\n "Five."\n x = 4', /the change of x above it is still to come/, /in the order in which they come/],
    ['x = "two"', /What x was and what it is now should be the same kind of thing/, /^$/],
  ]) {
    const e = below(line);
    assert.match(e?.message ?? "no error", message, line);
    assert.match(e.hint, hint, line);
  }
  assert.match(wrong('film { "One two." x = ..3\n circle(x) }').message, /x has no value yet that it could go on from/);
  assert.match(wrong('film { x = ..3\n "One two." circle(x) }').message, /This range has no beginning/);
  assert.match(wrong("x = ..3\ncircle(x)").message, /This range has no beginning/);
  assert.match(wrong("x = 1\nx = 2\ncircle(x)").message, /“x” already has a value/);
});

test("the time of a change can stand on the next line", () => {
  const f = reel('x = 100 on "eight"\n        in 0.4s'),
    at = f.word("eight") - LEAD,
    x = (t) => xs(f.look(at + t))[0];
  close(x(0), 0);
  close(x(0.2), 50);
  close(x(0.4), 100);
  const g = film('film {\n "One two three."\n  circle(20) by pop\n    on "two"\n    in 0.4s\n}');
  assert.equal(circles(g.look(g.word("two") - LEAD - 0.05)).length, 0);
  assert.equal(circles(g.look(g.word("two") - LEAD + 0.2)).length, 1);
});

test("a picture with a name is found among others of the same function", () => {
  const f = film(`face(c) = { circle(100).ink(c); { circle(50).at(0, 20) #gold; circle(40).at(0, -60) #gold }.clip(circle(90)) }
you = face(#coral)
us = { face(#teal).at(-500, 0); you.at(500, 0) }
film {\n "One two three."\n  you\n "Four five six."\n  us\n}`),
    at = (t) => circles(f.look(f.start(1) + t)).filter((m) => m.alpha > 0.99);
  // The face and what is clipped inside of it go to the new place together.
  const half = at(0.3).filter((m) => m.p[0] > 100 && m.p[0] < 400);
  assert.deepEqual(half.map((m) => m.r).sort((a, b) => a - b), [40, 50, 100]);
  for (const m of half) close(m.p[0], half[0].p[0]);
  assert.deepEqual(at(TURN + 0.5).map((m) => m.p[0]), [-500, -500, -500, 500, 500, 500]);
});

test("a picture with a name keeps its parts when it is used inside another one", () => {
  const f = film(`sheet(c) = square(200).ink(c)
blue = { sheet(#black).at(20, -20); sheet(#white).at(10, -10); sheet(#blue) }
desk = { circle(40).at(-300, 0) #gold; blue.at(0, 50) }
film {\n "One two three."\n  desk\n "Four five six."\n  blue.at(-100, 50)\n  circle(10).at(200, 0)\n}`),
    at = (t) => seen(f.look(f.start(1) + t)).filter((m) => m.m === "path"),
    left = (t) => at(t).map((m) => Math.min(...m.pts.map((p) => p[0])));
  // All three sheets go there together, and none of them fades.
  for (const t of [0.1, 0.3, 0.6]) {
    assert.ok(at(t).every((m) => m.alpha > 0.99), `at ${t}`);
    const [a, b, c] = left(t);
    close(a, c + 20), close(b, c + 10);
    assert.ok(c > -200 && c < -100, `${c} at ${t}`);
    assert.deepEqual(at(t).map((m) => `${m.ink}`), at(2).map((m) => `${m.ink}`));
  }
});

test("a drawn outline doesn't turn into another one", () => {
  const shapes = `shape("a") = "M0 0H100V-100H0Z"
shape("b") = "M0 0H100L50 -100Z"
shape("c") = "M0 0H50V-100H0Z"
word(s) = for k in 1..3 { svg(shape(letters(s)[k])).at(150k, 0) }`,
    points = (one, two, t) => {
      const f = film(`${shapes}\nfilm {\n "One two three."\n  word("${one}")\n "Four five six."\n  word("${two}").at(0, 300)\n}`);
      return seen(f.look(f.start(1) + t)).filter((m) => m.m === "path").map((m) => m.pts.length);
    };
  // The same word moves as a whole. In another one, no letter is something in between, which would have many more points.
  for (const t of [-0.1, 0.1, 0.3, 0.5, 0.9]) {
    assert.deepEqual(points("abc", "abc", t), [4, 3, 4], `at ${t}`);
    for (const n of points("aab", "abc", t)) assert.ok(n < 5, `${n} points at ${t}`);
  }
});
