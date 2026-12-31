// How things in a film leave, and values that go on below a later sentence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAD } from "../src/lang/film.js";
import { film, near, seen, wrong } from "./help.mjs";

const close = (a, b, say = "", by) => assert.ok(near(a, b, by), `${say} ${a} instead of ${b}`);
const circles = (marks) => seen(marks).filter((m) => m.m === "circle").sort((a, b) => a.p[0] - b.p[0]);
const xs = (marks) => circles(marks).map((m) => m.p[0]);
const ys = (marks) => circles(marks).map((m) => m.p[1]);
const FALL = "fall(p, k) = p.at(0, 300k - 300)\nball = circle(60)\n";

test("until next: a picture leaves by a motion when the next one doesn't show it", () => {
  const f = film(`${FALL}film {
    "One two three four five."
      ball until next by fall in 0.6s
    "Six seven eight nine ten eleven."
      square(200).at(-300, 0)
  }`);
  const two = f.start(1);
  close(ys(f.look(two - 0.01))[0], 0, "it stays to the end of its sentence");
  close(ys(f.look(two + 0.3))[0], -150);
  assert.equal(circles(f.look(two + 0.3))[0].alpha, 1, "it falls and doesn't fade");
  assert.equal(circles(f.look(two + 0.61)).length, 0);
});
test("a word with a capital letter is the next one that is written so", () => {
  const f = (word) => film(`film {
    "It was so cold that day."
      circle(60) until "${word}" by cut
    "So we left."
      + square(80).at(300, 0)
  }`);
  const there = (word, t) => circles(f(word).look(t)).length;
  const [so, So] = [f("so").word("so"), f("So").start(1)];
  assert.deepEqual([there("so", so - 0.2), there("so", so + 0.1)], [1, 0]);
  assert.deepEqual([there("So", so + 0.1), there("So", So - 0.1), there("So", So + 0.1)], [1, 1, 0]);
  // If there is none, it is any of them.
  assert.deepEqual([there("SO", so - 0.2), there("SO", so + 0.1)], [1, 0]);
});
test("until next can take longer than the change of the picture, and fades if it has no motion", () => {
  // Each moment is seen without the ones before it.
  const at = (t) => {
    const f = film(`${FALL}film {
      "One two three four five."
        ball until next by fall in 1.5s; circle(50).at(500, 0) until next in 1s
      "Six seven eight nine ten eleven."
        square(200).at(-300, 0)
    }`);
    return circles(f.look(f.start(1) + t));
  };
  const [a, b] = at(0.9);
  close(a.p[1], -180);
  assert.ok(b.alpha > 0.02 && b.alpha < 0.3, `it fades: ${b.alpha}`);
  assert.equal(at(1.2).length, 1);
  assert.equal(at(1.51).length, 0);
});
test("until next: what the next picture shows too stays, and leaves when it isn't there any more", () => {
  const f = film(`${FALL}film {
    "One two three four five."
      ball until next by fall in 0.6s
    "Six seven eight nine ten eleven."
      ball.at(100, 0) until next by fall in 0.6s
    "Twelve thirteen fourteen fifteen sixteen."
      + square(80).at(300, 0)
    "Seventeen eighteen nineteen."
      square(80).at(300, 0)
  }`);
  const ball = (t) => circles(f.look(t))[0].p.slice(0, 2);
  const [, y] = ball(f.start(1) + 0.3);
  close(y, 0);
  assert.deepEqual(ball(f.start(1) + 1), [100, 0]);
  assert.deepEqual(ball(f.start(2) + 0.3), [100, 0], "a line with + keeps the picture before it");
  close(ball(f.start(3) + 0.3)[1], -150);
});
test("until next: the things of a loop are known by their names, and can leave one after the other", () => {
  const f = film(`${FALL}a = (name: "a", x: -200); b = (name: "b", x: 0); c = (name: "c", x: 200)
  dots(all) = for i, d in all { circle(30).at(d.x, 0) until next + 0.2s * i by fall in 0.5s }
  film {
    "One two three four five."
      dots([a, b, c])
    "Six seven eight nine ten eleven."
      dots([b])
  }`);
  const [a, b, c] = ys(f.look(f.start(1) + 0.45));
  close(a, -150);
  close(b, 0);
  assert.equal(c, 0, "the third one is still there");
  close(ys(f.look(f.start(1) + 0.85)).at(-1), -150);
});
test("until next - 0.5s: a picture leaves before the next sentence", () => {
  const f = film(`${FALL}film {
    "One two three four five."
      ball until next - 0.5s by fall in 0.5s
    "Six seven eight nine ten eleven."
      square(200).at(-300, 0)
  }`);
  close(ys(f.look(f.start(1) - 0.25))[0], -150);
  assert.equal(circles(f.look(f.start(1) + 0.01)).length, 0);
});
test("until next: between scenes that turn into each other, pictures leave in their own way", () => {
  const two = (how) => film(`${FALL}film {
    scene "A" {
      square(50).at(0, 200) until next by fall in 0.6s
      "One two three four five."
        ball until next by fall in 0.6s
    }
    scene "B" ${how} {
      "Six seven eight nine ten eleven."
        square(200).at(-300, 0)
    }
  }`);
  const f = two("by mix"),
    marks = seen(f.look(f.start(1) + 0.3));
  close(ys(marks)[0], -150);
  const small = marks.find((m) => m.m === "path" && Math.abs(m.pts[0][0]) === 25);
  close(Math.max(...small.pts.map((p) => p[1])), 75, "a picture of the whole scene, too");
  // Where one scene slides over the other, it goes with its scene.
  const g = two("by wipe");
  close(circles(g.look(g.start(1) - 0.02))[0].p[1], 0);
});
test("until next is only special after until, and only in a film", () => {
  const f = film(`${FALL}next(v) = v + 1
  film { "One two three." circle(next(10)) until next by fall
    "Four five six." square(next(20)) }`);
  assert.equal(circles(f.look(1))[0].r, 11);
  assert.match(wrong("circle(1) until next by pop").message, /Only in a film is there a next sentence/);
});

test("until end: a picture stays for the rest of its scene, behind what later sentences show", () => {
  const f = film(`frame(1000, 1000)
  film by cut {
    scene "One" {
      "Here is a ball."
        circle(20) by pop on "ball" #red until end
        square(100)
      "Then a larger one."
        circle(30)
      "And only words."
      "Then a smaller one."
        { circle(10); circle(5) } until end
      "And nothing new."
        square(60)
    }
    scene "Two" { "The next scene has a square." square(50) }
  }`),
    radii = (t) => circles(f.look(t)).map((c) => Math.round(c.r));
  assert.deepEqual(radii(f.word("Here") + 0.1), [], "it comes with its word");
  const last = f.plan.shots.map((s) => radii(s.start + s.dur - 0.1));
  assert.deepEqual(last, [[20], [20, 30], [20, 30], [20, 10, 5], [20, 10, 5], []]);
  // Between two sentences it doesn't move, and it doesn't come a second time.
  for (const t of [0.02, 0.1, 0.3]) assert.equal(circles(f.look(f.start(1) + t))[0].r, 20);
});
test("until end says where it can stand, and that it has no motion of its own", () => {
  for (const src of ["circle(1) until end", 'film { circle(1) until end\n "One." square(1) }', 'film { "One." f }\nf = circle(1) until end', 'film { "One." row { circle(1) until end; square(1) } }'])
    assert.match(wrong(src).message, /Only a picture below a sentence of a film can stay until the end/, src);
  for (const more of [" by pop", " in 1s", " every 1s", " - 0.5s"]) assert.match(wrong(`film { "One." circle(1) until end${more} }`).message, /leaves with its scene/, more);
  // Elsewhere, end is an ordinary name.
  assert.equal(circles(film('end = 3\nfilm { "One." circle(end) until next }').look(0.5))[0].r, 3);
});

test("by 1 can stand before or after the time, and in x = ..3 it goes for all parts", () => {
  const values = (line) => {
    const f = film(`frame(100, 100)
    film {
      n = 0
      circle(n + 1)
      "Nothing yet."
      "After fifteen tries it works."
        ${line}
      "Done."
    }`);
    return [...new Set(Array.from({ length: 200 }, (_, i) => +(circles(f.look(f.start(1) + 0.01 * i))[0].r - 1).toFixed(3)))];
  };
  for (const line of ['n = ..3 in 0.3s..7 on "fifteen" in 1s by 1', 'n = ..3 on "After" in 0.3s..7 on "fifteen" in 1s by 1', "n = ..7 in 1s by 1", "n = ..7 by 1 in 1s"])
    assert.deepEqual(values(line), [0, 1, 2, 3, 4, 5, 6, 7], line);
  assert.ok(values('n = ..3 in 0.3s..7 on "fifteen" in 1s').length > 50);
  const { p } = film('film { "One." dot((1..4 in 1s by 1, 0)) }');
  assert.equal(p.film.plan.shots.length, 1);
});
test("x = ..3 below a sentence: the value goes on from where it is, and what uses it moves along", () => {
  const f = film(`film {
    x = 0
    circle(20).at(x, 0)
    "One two three four five."
    "Six seven eight nine ten eleven."
      x = ..100 in 1s
    "Twelve thirteen fourteen fifteen."
      x = ..200 on "fourteen" in 0.5s
  }`);
  const x = (t) => xs(f.look(t))[0];
  close(x(f.start(1)), 0);
  close(x(f.start(1) + 0.5), 50);
  close(x(f.start(2)), 100);
  const at = f.word("fourteen") - LEAD;
  close(x(at - 0.01), 100);
  close(x(at + 0.25), 150);
  close(x(at + 0.6), 200);
});
test("x = ..3 without a time lasts as long as its sentence", () => {
  const f = film(`film { x = 0
    circle(20).at(x, 0)
    "One two three."
    "Four five six seven eight."
      x = ..100
    "Nine ten eleven." }`);
  const x = (t) => xs(f.look(t))[0],
    end = f.word("eight");
  close(x(f.start(1)), 0);
  assert.ok(x(end) > 80 && x(end) < 100, `${x(end)} at the last word`);
  close(x(f.start(2)), 100);
});
test("x = ..3 in several parts, after a time, for a value of the whole film, and for lists", () => {
  const f = film(`film {
    y = 0; a = [10, 20]
    scene "A" {
      x = 0..10 in 0.5s
      circle(20).at(x, y); circle(5).at(a[1] + 900, a[2])
      "One two three four five."
      "Six seven eight nine ten eleven."
        x = ..100 on "seven" in 0.2s..200 on "nine" in 0.4s
        y = ..50 after 0.3s in 0.5s
        a = ..[20, 40] in 1s
    }
    scene "B" { circle(20).at(0, y)
      "Twelve thirteen fourteen fifteen."
        y = ..-50 in 1s }
  }`);
  const at = (t) => circles(f.look(t)).map((m) => m.p.slice(0, 2));
  close(at(1)[0][0], 10);
  close(at(f.start(1))[0][0], 10);
  close(at(f.word("seven") - LEAD + 0.3)[0][0], 100);
  close(at(f.word("nine") - LEAD + 0.2)[0][0], 150);
  close(at(f.start(1) + 0.55)[0][1], 25);
  const [x, y] = at(f.start(1) + 0.5)[1];
  close(x, 915);
  close(y, 30);
  close(at(f.start(2) + 0.5)[0][1], 0, "the next scene goes on from there");
});
test("with every, the things in a picture leave one after the other", () => {
  const src = (row) => `${FALL}
    dots(n) = circle(20).at(100k, 0) for k in 1..n
    film {
      "One two three."
        ${row} until next by fall in 0.5s every 0.2s
        square(10).at(-300, 0)
      "Four five six seven eight nine."
        square(10).at(-300, 0)
    }`;
  // It works for a loop, for the lines of a block, and for what a function draws.
  for (const row of ["circle(20).at(100k, 0) for k in 1..3", "{ circle(20).at(100, 0); circle(20).at(200, 0); circle(20).at(300, 0) }", "dots(3)"]) {
    const at = (t) => {
      const f = film(src(row));
      return circles(f.look(f.start(1) + t));
    };
    assert.deepEqual(at(-0.01).map((m) => Math.round(m.p[1])), [0, 0, 0], row);
    assert.deepEqual(at(0.3).map((m) => Math.round(m.p[1])), [-180, -60, 0], row);
    assert.deepEqual(at(0.6).map((m) => Math.round(m.p[0])), [200, 300], row);
    assert.equal(at(0.95).length, 0, row);
  }
});
test("by cut, a picture is gone at once", () => {
  for (const until of ["next", '"Four"']) {
    const f = film(`film {
      "One two three."
        circle(20) until ${until} by cut
        circle(8)
      "Four five six."
        circle(8)
    }`);
    assert.equal(circles(f.look(f.start(1) - 0.02)).length, 2, until);
    assert.equal(circles(f.look((until === "next" ? f.start(1) : f.word("Four")) + 0.01)).length, 1, until);
  }
});
test("a line with + below x = ..3 is a picture", () => {
  const src = (more) => `film {
    x = 0
    "One two three."
      circle(20).at(x, 0)
    "Four five six."
      x = ..100 in 1s
    ${more}+ circle(5)
  }`;
  const f = film(src("  "));
  assert.equal(circles(f.look(f.start(1) + 1.2)).length, 2);
  assert.match(wrong(src("      ")).message, /Can’t add/, "it goes on with the number if it is indented more");
});
test("x = ..3 needs a value to go on from, and a word that is said below it", () => {
  assert.match(wrong('film { "One two." x = ..3\n circle(x) }').message, /x has no value yet that it could go on from/);
  assert.match(wrong('film { x = ..3\n "One two." circle(x) }').message, /This range has no beginning/);
  assert.match(wrong("x = ..3\ncircle(x)").message, /This range has no beginning/);
  assert.match(wrong('film { x = 0\n circle(x)\n "One two three."\n "Four five."\n x = ..3 on "two" }').message, /“two” isn’t said from here on/);
});
test("a motion with inputs can begin a line", () => {
  const f = film(`slide(x) = (p, k) => p.at((1 - k) * x, 0)
  film { "One two three four."
    circle(5)
      by slide(100) in 1s
  }`);
  close(xs(f.look(0.75))[0], 50);
});
test("a new value under a sentence that a standing picture would ignore is an error", () => {
  const src = (line) => `frame(400, 200)\nfilm {\n  said = "one"\n  said.at(0, 50)\n  "One comes first."\n    circle(9)\n  "Then comes two."\n    ${line}\n    square(9)\n}`;
  const e = wrong(src('said = "two"'));
  assert.match(e.message, /A picture of the whole film uses “said”/);
  assert.match(e.hint, /said = \.\."two"/);
  assert.equal(wrong(src('said = .."two"')), null);
  assert.equal(wrong(src('other = "two"')), null);
  // Only the pictures below use it.
  assert.equal(wrong('frame(400, 200)\nfilm {\n  r = 5\n  "One comes first."\n    circle(r)\n  "Then comes two."\n    r = 9\n    circle(r)\n}'), null);
});
test("a text that goes on to another one changes as fast as a picture between two sentences", () => {
  const f = film('frame(400, 200)\nfilm {\n  said = "one"\n  said.at(0, 50)\n  "One comes first."\n    circle(9)\n  "Then comes the second one, and it takes a while."\n    said = .."two"\n    square(9)\n}'),
    there = (t) => seen(f.look(f.start(1) + t)).filter((m) => m.m === "text" && m.alpha > 0.99).map((m) => m.s);
  assert.deepEqual([there(-0.01), there(0.4), there(0.95)], [["one"], [], ["two"]]);
});
test("until the first word of a later sentence: a picture leaves as with the change to that sentence", () => {
  const f = film(`film {
    "One two three four five."
      circle(60) until "Eleven"
      circle(20).at(200, 0)
    "Six seven eight nine ten."
      circle(20).at(200, 0)
    "Eleven twelve thirteen."
      circle(20).at(200, 0)
  }`);
  const big = (t) => circles(f.look(t)).find((m) => m.r > 40)?.alpha ?? 0;
  assert.equal(big(f.start(2) - 0.01), 1);
  assert.ok(big(f.start(2) + 0.1) < 0.8);
  assert.equal(big(f.start(2) + 0.31), 0, "it is gone when the new pictures come");
});
test("until looks for its word after the one with which the picture comes", () => {
  const f = film(`film {
    "It is late, but the shop is open."
      circle(60) on "Now" until "but the"
    "Now a ball comes to stay."
    "It rolls away, but the shop is open."
  }`);
  const there = (t) => circles(f.look(t)).length > 0,
    last = f.plan.heard.filter(([w]) => w === "but")[1][1] + LEAD;
  assert.deepEqual([1, f.word("Now") + 0.3, last - 0.2, last + 0.4].map(there), [false, true, true, false]);
  const g = film(`film {
    "One ball rolls by, and one stays for a while."
      circle(60) on "one" + 0.5s until "one" + 1s
  }`);
  assert.deepEqual([0.3, 0.8, 1.7].map((t) => circles(g.look(t)).length > 0), [false, true, false], "the same word with a later time is the same word");
});
test("until next also ends with a sentence that only changes a value", () => {
  const src = (more) => `film { scene "One" {
    n = 0
    dot((n, 100))
    "Here is a ball."
      circle(60) until next
      ${more}
    "Only the number changes."
      n = ..9 in 0.5s
    "And only words."
  } }`;
  const f = film(src("circle(20).at(200, 0)"));
  assert.deepEqual([f.start(1) - 0.01, f.start(1) + 1, f.start(2) + 1].map((t) => circles(f.look(t)).map((m) => Math.round(m.r))), [[60, 20], [20], [20]]);
  const g = film(src(""));
  assert.deepEqual([g.start(1) - 0.01, g.start(1) + 1].map((t) => circles(g.look(t)).length), [1, 0], "also if nothing else is there");
});
test("a clock that starts at a word in a picture that stays: the message says how", () => {
  const e = wrong('film { scene "One" { n = 0; dot((n, 0)); "This time we go."; n = 0.. after "time" } }');
  assert.match(e.hint, /n = max\(0s, since\("time"\)\)/);
  assert.equal(wrong('film { scene "One" { n = max(0s, since("time")); dot((n / 1s, 0)); "This time we go." } }'), null);
  assert.match(wrong('film { scene "One" { n = 0; dot((n, 0)); "This time we go."; n = 0..3 on "time" } }').hint, /n = \.\.3 on "time"/);
});
