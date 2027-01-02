// When things in a film come, how they come, and that their time counts from then.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAD } from "../src/lang/film.js";
import { all, film, near, seen, wrong } from "./help.mjs";

const close = (a, b, say = "") => assert.ok(near(a, b), `${say} ${a} instead of ${b}`);
const ARRIVE = 0.25; // when new things come, after the beginning of their shot
// The dots of a picture, from left to right, as [x, y]
const dots = (marks) => seen(marks).filter((m) => m.m === "dot" || m.m === "circle").map((m) => m.p.slice(0, 2)).sort((a, b) => a[0] - b[0]);
const heights = (marks) => seen(marks).filter((m) => m.m === "path").map((m) => Math.max(...m.pts.map((p) => p[1])) - Math.min(...m.pts.map((p) => p[1])));

test("a range in a picture with a word starts at the word", () => {
  const f = film(`film {
    "One two three four five six."
    rect(1, 0..10 in 1s) on "three"
  }`);
  const at = f.word("three") - LEAD;
  close(heights(f.look(at + 0.5))[0], 5);
  close(heights(f.look(at + 1.1))[0], 10);
});
test("what comes some time before the first word of its sentence comes in from the start", () => {
  const f = film(`lower(p, k) = p.at(0, 3 - 3k)
  film {
    "One two three."
      square(1)
    "Four five six."
      circle(1).at(5, 0) by lower on "Four" - 0.4s in 0.5s
      rect(2, 0..10 on "Four" - 0.4s in 1s)
    "Seven eight nine."
      rect(3, 1)
  }`),
    at = f.start(1);
  close(dots(f.look(at + 0.01))[0][1], 3 - 0.06, "the circle");
  close(dots(f.look(at + 0.25))[0][1], 1.5, "the circle");
  close(Math.max(...heights(f.look(at + 0.75))), 10 * (0.5 + Math.SQRT1_2 / 2), "the rectangle");
});
test("a range among the inputs of a motion plays while the picture comes", () => {
  // The place of the circle at a time after it has come, or a time after the change of scene if that is negative
  const place = (way, defs, t) => {
      const f = film(`frame(20, 20)\n${defs}\nfilm by turn {
        scene "A" { "One two three four five six." circle(1) ${way} }
        scene "B" { "Five six seven eight." circle(1).at(0, 5) }
      }\nturn(old, new, x = 10..0 in 1s) = { old; new.at(x, 0) }`);
      return dots(f.look(t < 0 ? f.start(1) - t : ARRIVE + t)).at(-1);
    },
    eased = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k),
    is = ([x, y], a, b, say) => (close(x, a, say), close(y, b, say)),
    move = "move(p, y = 0, x = 4..8 in 2s) = p.at(x, y)";
  is(place("by move", move, 0.5), 4 + 4 * eased(0.25), 0);
  is(place("by move in 1s", move, 0.5), 6, 0, "in the time that the film gives");
  is(place("by move(y: 3) in 1s", move, 0.5), 6, 3, "with another input that has a name");
  is(place("by move(3) in 1s", "move(p, y, x = 4..8) = p.at(x, y)", 0.5), 6, 3, "with an input that the motion needs");
  is(place("by move", "move(p, x = 4..8) = p.at(x, 0)", 0.2), 6, 0, "in the usual time");
  is(place("by move", `long = 1s\n${move.replace("2s", "2long")}`, 1), 6, 0, "with a time that has a name");
  is(place("by move(3)", "move(y) = (p, x = 4..8 in 1s) => p.at(x, y)", 0.5), 6, 3, "in a function without a name");
  is(place("by (if 1 < 2 then move else pop)", move, 1), 6, 0, "as one of two motions");
  is(place("by move", "move(p, x = 4..8 in 2s, y = 0..1 in 1s) = p.at(x, y)", 0.5), 4 + 4 * eased(0.25), 0.5, "two ranges");
  is(place("by move", "move(p, x = 4..8 in 2s, y = 0..1 in 1s) = p.at(x, y)", 1.5), 4 + 4 * eased(0.75), 1, "after the shorter one");
  is(place("by move", "move(p, q = (4, 0)..(8, 2) in 1s) = p.at(q)", 0.5), 6, 1, "a range of points");
  is(place("by move", "move(p, x = 0..4 in 1s by 2) = p.at(x, 0)", 0.75), 2, 0, "in steps");
  is(place("by move", "move(p, t = 0s..2s in 1s) = p.at(t / 1s, 0)", 0.25), 0.5, 0, "a range of times goes evenly");
  is(place("by move", "move(p, x = 0..p.width in 1s) = p.at(x, 0)", 0.5), 1, 0, "up to a measure of the picture");
  is(place("", move, -0.25), 10 - 10 * eased(0.25), 5, "a change of scene");
  // It goes backward when the picture leaves.
  const f = film(`film { "One two three four five." circle(1) until "four" by move }\nmove(p, x = 6..0 in 1s) = p.at(x, 0)`),
    four = f.word("four") - LEAD;
  close(dots(f.look(four - 0.1))[0][0], 0);
  close(dots(f.look(four + 0.25))[0][0], 6 * eased(0.25));
  assert.deepEqual(dots(f.look(four + 1.05)), []);
});
test("a motion that needs more than the film gives it says what is missing", () => {
  const says = (way, motion) => wrong(`film { "One two three." circle(1) by ${way} }\n${motion}`).message;
  assert.match(says("move(1)", "move(p, k, x, y) = p.at(x, y * k)"), /^move still needs “y”/);
  assert.match(says("move(x: 1)", "move(p, x, y, k = 0..1) = p.at(x, y * k)"), /^move still needs “y”/);
  assert.match(says("move()", "move(y) = (p, k) => p.at(k, y)"), /^move takes one input/);
  assert.match(says("move", "move(p) = p"), /takes two inputs/);
});
test("a function with the name of a motion hides the motion, and the message says so", () => {
  const src = `film { "One two three." circle(1) by rise }\nrise(t, d) = smooth(t, 0s, d)`,
    { message, hint, at } = wrong(src);
  assert.equal(at, "rise");
  assert.match(message, /^“by rise” uses the function rise of this program\. smooth needs a number here/);
  assert.match(hint, /the library’s rise/);
  assert.match(wrong(`film { "One two three." circle(1) by pop }\npop(t, high, k) = t * high * k`).message, /^“by pop” uses the function pop .* takes two inputs/);
  assert.equal(wrong(`film { "One two three." circle(1) by pop }\npop(p, k) = p.at(0, k)`), null);
});
test("a clock in a function counts from when the function is first seen", () => {
  const f = film(`walk(y) = dot((0.. in 1s, y))
  film {
    "One two three."
    circle(9)
    "Four five six."
    walk(1)
    "Seven eight nine."
    walk(1); circle(9)
    "Ten eleven twelve."
    circle(9)
    "And a one and a two."
    walk(1)
  }`);
  const x = (t) => dots(f.look(t)).find((p) => p[1] === 1)[0];
  const [, two, three, , five] = [0, 1, 2, 3, 4].map(f.start);
  close(x(two + 1.5), 1.5 - ARRIVE);
  close(x(three + 1.5), three - two + 1.5 - ARRIVE, "it goes on while it is there");
  close(x(five + 1.5), 1.5 - ARRIVE, "and begins again when it comes back");
});
test("a new item of a loop starts its own time, and the others go on", () => {
  const f = film(`pole(name, x) = rect(0.5, 0..4 in 1s).at(x, 0)
  film {
    "One two three four five six seven."
    pole("a", 1)
    "Eight nine ten eleven twelve thirteen."
    pole("a", 1); pole("b", 3)
  }`);
  const two = f.start(1);
  const h = heights(f.look(two + ARRIVE + 0.5));
  close(h[0], 4);
  close(h[1], 2, "the second one is half way up");
});
test("a record with a name is recognized by it", () => {
  const f = film(`a = (name: "a", x: 0); b = (name: "b", x: 2); c = (name: "c", x: 4)
  all(xs) = { rect(0.5, 0..4 in 1s).at(x.x, 0) for x in xs }
  film {
    "One two three four five six seven."
    all([a, b])
    "Eight nine ten eleven twelve thirteen."
    all([c, b])
  }`);
  const marks = seen(f.look(f.start(1) + ARRIVE + 0.5)).filter((m) => m.m === "path"),
    tall = (x) => heights(marks.filter((m) => Math.abs(m.pts[0][0] - x) < 0.6))[0];
  close(tall(2), 4);
  close(tall(4), 2);
});
test("a picture comes with by, in its time, and what was there stays", () => {
  const f = film(`side(p, k) = p.at(10 - 10k, 0)
  film {
    "One two three four."
    circle(1)
    "Five six seven eight."
    circle(1); circle(2).at(0, 5) by side in 1s
  }`);
  const two = f.start(1) + ARRIVE,
    x = (t) => dots(f.look(t)).find((p) => p[1] === 5)?.[0];
  close(x(two + 0.5), 5);
  close(x(two + 0.25), 7.5, "k goes evenly");
  close(x(two + 1.1), 0);
  assert.equal(x(two - 0.05), undefined);
  assert.equal(seen(f.look(two + 0.05)).find((m) => m.p?.[1] === 0).alpha, 1);
});
test("the library's ways to come end with the whole picture", () => {
  for (const way of ["pop", "rise", "wipe", "grow", "draw", "fade", "scale"]) {
    const f = film(`film { "One two three four five." rect(4, 2) by ${way} in 1s }`);
    const now = (t) => JSON.stringify(f.look(t)),
      plain = film(`film { "One two three four five." rect(4, 2) }`);
    assert.notEqual(now(ARRIVE + 0.3), now(ARRIVE + 1.01), way);
    assert.deepEqual(seen(f.look(ARRIVE + 1.01))[0].pts, seen(plain.look(ARRIVE + 1.01))[0].pts, way);
    assert.equal(seen(f.look(ARRIVE - 0.05)).length, 0, way);
  }
});
test("with every, the items of a loop, the lines of a block and the parts of a row come one after the other", () => {
  for (const pic of ["circle(1).at(3k, 0) for k in 1..3 by pop every 0.4s", "{ circle(1); circle(2); circle(3) } by pop every 0.4s", "row([circle(1), circle(2), circle(3)]) by pop every 0.4s", "circle(1).at(3k, 0) for k in 1..3 every 0.4s"]) {
    const f = film(`film { "One two three four five six." ${pic} }`);
    const count = (t) => dots(f.look(ARRIVE + t)).length;
    assert.deepEqual([0.1, 0.5, 0.9].map(count), [1, 2, 3], pic);
  }
  // What moves in an item starts with it.
  const f = film(`film { "One two three four five six." rect(1, 0..4 in 1s).at(3k, 0) for k in 1..3 every 0.5s }`);
  const h = heights(f.look(ARRIVE + 1.5));
  close(h[0], 4);
  close(h[1], 4);
  close(h[2], 2);
});
test("what moves in a part starts with this part, also behind a name or in a function", () => {
  // In the second sentence nothing starts again.
  const view = (defs, pic, how) => {
    const f = film(`bar(k) = rect(1, 0..4 in 1s).at(3k, 0)
      ${defs}
      film {
        "One two three four five six."
          ${pic} on "three" ${how}
        "Seven eight nine."
          ${pic} ${how}
      }`);
    return [0.3, 0.8, 1.4, ...(how.includes("every") ? [1.9, 2.5, 3] : [])].map((t) => heights(f.look(f.word("three") - LEAD + t)).map((h) => +h.toFixed(4)));
  };
  for (const how of ["by cut every 0.5s", "every 0.3s", "by cut", "by draw in 0.2s"]) {
    const plain = view("", "bar(k) for k in 1..3", how);
    assert.ok(new Set(plain.flat()).size > 2, how);
    for (const [defs, pic] of [
      ["bars = bar(k) for k in 1..3", "bars"],
      ["bars = rect(1, 0..4 in 1s).at(3k, 0) for k in 1..3", "bars #red"],
      ["bars(n) = bar(k) for k in 1..n", "bars(3).at(1, 0)"],
      ["some(n) = for k in 1..n { bar(k) }\nbars = some(3)", "bars"],
      ["bars = { bar(1); bar(2); bar(3) }", "bars.fade(0.5)"],
      ["one = bar(1)\ntwo = bar(2)\nbars = { one; two; bar(3) }", "bars"],
      ["two = bar(k) for k in 1..2\nbars = { two; bar(3) }", "bars"],
    ])
      assert.deepEqual(view(defs, pic, how), plain, `${defs}, ${how}`);
  }
});
test("a list that was empty before comes in parts, and one that was there doesn't come again", () => {
  const view = (before, now) => {
    const f = film(`bars(n) = circle(1).at(3k, 0) for k in 1..n\nall = circle(1).at(3k, 0) for k in 1..3\nfilm {\n"One two."\n${before}\n"Three four five six."\n${now}\n}`);
    return [0.1, 0.5, 0.9].map((t) => dots(f.look(f.start(1) + ARRIVE + t)).length);
  };
  assert.deepEqual(view("bars(0) by cut every 0.4s", "bars(3) by cut every 0.4s"), [1, 2, 3]);
  assert.deepEqual(view("bars(1) by cut every 0.4s", "bars(3) by cut every 0.4s"), [2, 3, 3]);
  assert.deepEqual(view("bars(3)", "bars(3) by cut every 0.4s"), [3, 3, 3]);
  assert.deepEqual(view("all", "all by cut every 0.4s"), [3, 3, 3]);
  assert.deepEqual(view('all on "two" by cut every 0.1s', "all by cut every 0.4s"), [3, 3, 3]);
});
test("a part that changes doesn't come again", () => {
  const f = film(`spell(t) = for k, letter in letters(t) { letter.at(2k, 0) }
  film { "One two three four five six seven." spell("{0..90 in 2s as 00}") by fade in 0.3s every 0.2s }`);
  for (const t of [0.6, 0.9, 1.3, 1.7]) assert.deepEqual(f.look(ARRIVE + t).filter((m) => m.m === "text").map((m) => m.alpha), [1, 1], `${t}`);
});
test("after waits, and it can be combined with a word that ends it", () => {
  const f = film(`film {
    "One two three four five six seven eight."
    dot((0..1 after 1s in 1s, 0))
    circle(1).at(0, 3) by pop after 0.5s until "six"
  }`);
  const x = (t) => dots(f.look(t)).find((p) => p[1] === 0)[0];
  close(x(ARRIVE + 0.9), 0);
  close(x(ARRIVE + 1.5), 0.5);
  const there = (t) => dots(f.look(t)).some((p) => p[1] === 3);
  assert.deepEqual([ARRIVE + 0.4, ARRIVE + 0.6, f.word("six") - LEAD - 0.01, f.word("six") + 0.4].map(there), [false, true, true, false]);
});
test("a picture can leave the way it came", () => {
  const f = film(`side(p, k) = p.at(10 - 10k, 0)
  film { "One two three four five." circle(1) until "three" by side in 1s }`);
  const at = f.word("three") - LEAD;
  close(dots(f.look(at + 0.5))[0][0], 5);
  assert.equal(dots(f.look(at + 1.01)).length, 0);
});
test("the picture at a moment doesn't depend on how the film got there", () => {
  const src = `bar(name, v) = { rect(1, 0..v in 1s) by grow; name.size(1) by rise }
  film {
    scene "A" {
      "One two three four."
      bar("a", 3)
      "Five six seven eight."
      bar("a", 3); bar("b", 4).at(3, 0)
      "Nine ten eleven twelve."
      bar("b", 4).at(3, 0); bar("c", 2)
    }
    scene "B" { "Thirteen fourteen fifteen." bar("a", 1) }
  }`;
  const a = film(src),
    b = film(src),
    end = a.plan.total,
    show = (f, t) => JSON.stringify(f.look(t));
  const times = Array.from({ length: 60 }, (_, i) => (i * end) / 60);
  const forward = times.map((t) => show(a, t));
  [...times.keys()].reverse().forEach((i) => assert.equal(show(b, times[i]), forward[i], `${times[i].toFixed(2)} s`));
});
test("a new line of the picture comes as a whole, and what is in both shots goes to its new place", () => {
  const f = film(`film {
    ball = circle(1)
    "One two three four."
    ball
    "Five six seven eight."
    ball.at(8, 0)
    { circle(1); circle(2) }.at(0, 9)
  }`);
  const two = f.start(1),
    [half] = dots(f.look(two + 0.35)).filter((p) => p[1] === 0);
  assert.ok(half[0] > 2 && half[0] < 6, "on the way");
  const late = seen(f.look(two + 0.45));
  assert.ok(late.some((m) => m.m === "layer" || m.alpha < 1), "the new line isn't there completely");
  assert.deepEqual(dots(f.look(two + 0.8)).map((p) => p[1]), [9, 9, 0]);
});
test("faults explain how it is written", () => {
  assert.match(wrong(`film { "One." circle(1) on "One" by 0.2s }`).message, /name of a function/);
  assert.match(wrong(`film { "One." circle(1) on "One" by 0.2s }`).hint, /every 0\.2s/);
  assert.match(wrong(`film { "One." circle(1) for k in 1..3 on "One" by 0.2s }`).hint, /every 0\.2s/);
  assert.match(wrong(`film { "One." circle(1) by circle }`).message, /two inputs|can’t|needs/);
  assert.match(wrong(`slow = 3\nfilm { "One." circle(1) by slow }`).message, /function/);
});
test("what comes by cut is there from the first moment of its sentence", () => {
  const f = film(`film {
    "One two three four."
    clock by cut
    circle(1) until next by cut
    "Five six seven eight."
    clock
    rect(1, 2) by cut
  }
  clock = { t = 0s..; dot(t / 1s, 0) }`);
  const shown = (t) => seen(f.look(t)).map((m) => m.m).sort().join(" "),
    two = f.start(1);
  assert.equal(shown(0), "circle dot");
  close(dots(f.look(0.5))[0][0], 0, "the circle");
  close(dots(f.look(0.5))[1][0], 0.5, "its time runs from then on");
  assert.equal(shown(two - 0.01), "circle dot");
  assert.equal(shown(two + 0.01), "dot path");
  close(dots(f.look(two + 0.01))[0][0], two + 0.01, "and goes on");
});
test("after a word means when it has been said", () => {
  const f = film(`film {
    n = 0
    "Here it is killed again."
    circle(1) until after "killed" by cut
    square(1) by cut after "killed"
    dot((0..4 after "is killed" + 0.1s in 0.2s, n)) #red
    n = ..3 after "killed" in 0.2s
  }`),
    { words, times, start } = f.plan.shots[0],
    end = start + times[words.indexOf("killed")][1],
    shown = (t) => seen(f.look(t)).map((m) => m.m).sort().join(" "),
    at = (t) => seen(f.look(t)).find((m) => m.m === "dot").p;
  assert.equal(shown(end - 0.01), "circle dot");
  assert.equal(shown(end + 0.01), "dot path");
  assert.deepEqual(at(end - 0.01).slice(0, 2), [0, 0]);
  close(at(end + 0.1)[0], 0, "0.1 s after the end");
  close(at(end + 0.31)[0], 4);
  close(at(end + 0.21)[1], 3);
});
test("what joins a list in the middle of a sentence comes in by itself", () => {
  const src = (list) => `frame(900, 200)
film {
  scene "One" {
    n = 2
    ${list}
    "Here are two cards for a start,"
      n = ..4 on "start" in 0.4s by 1
    "and here comes one more."
      n = ..5 on "one" by 1
  }
}
card(k) = { t = 0s..; "{t as 0.0}".at(150(k - 3), 0) }`,
    // The clocks on the cards, and how large they are
    cards = (f, t) => all(f.look(t)).filter((m) => m.m === "text" && m.alpha > 0).map((m) => [m.s, +m.size.toFixed(1)]);
  for (const list of ["{ for k in 1..n { card(k) by pop } }", "card(k) for k in 1..n by pop", "card(k) for k in 1..n by pop every 0s", "{ card(k) by pop if k <= n for k in 1..5 }"]) {
    const f = film(src(list)),
      [a, b] = ["start", "one"].map((w) => f.word(w) - LEAD),
      full = cards(f, 1)[0][1];
    assert.equal(cards(f, a - 0.02).length, 2, list);
    // The first step of n comes at once and the second one at the end.
    const early = cards(f, a + 0.04);
    assert.equal(early.length, 3, list);
    assert.ok(early[2][1] < 0.95 * full, `${list}: it is still coming, ${early[2][1]} of ${full}`);
    assert.deepEqual(cards(f, a + 0.95).map(([, size]) => size), [full, full, full, full], list);
    // Its clock starts when it comes.
    const later = cards(f, a + 0.85).map(([s]) => parseFloat(s));
    assert.ok(Math.abs(later[2] - 0.85) < 0.1 && Math.abs(later[3] - 0.45) < 0.1, `${list}: ${later}`);
    // The others stay as they are, and the clocks go on in the next sentence.
    const last = cards(f, b + 0.04);
    assert.equal(last.length, 5, list);
    assert.ok(last[4][1] < 0.95 * full && last.slice(0, 4).every(([, size]) => size === full), list);
    assert.ok(Math.abs(parseFloat(last[2][0]) - (b + 0.04 - a)) < 0.1, `${list}: ${last}`);
  }
});
test("what was in a list when its line came doesn't come again on its own", () => {
  const sizes = (f, t) => seen(f.look(t)).filter((m) => m.m === "circle").map((m) => +m.r.toFixed(2)),
    f = film(`frame(20, 10)
swell(p, k) = p.scale(k)
film {
  "One two three four five six seven."
    circle(1).at(3k, 0) for k in 1..n by swell on "four" in 0.5s
    n = 1..3 by 1 on "one" in 0.1s
  "And eight."
    n = 4
}`),
    at = f.word("four") - LEAD;
  assert.deepEqual(sizes(f, at + 0.25), [0.5, 0.5, 0.5]);
  assert.deepEqual(sizes(f, at + 0.6), [1, 1, 1]);
  assert.deepEqual(sizes(f, f.start(1) + ARRIVE + 0.25), [1, 1, 1, 0.5]);
});
test("with every, those that come together come one after the other", () => {
  const f = film(`frame(900, 200)
film {
  "Two of them,"
    spot(k) for k in 1..2 by cut every 0.3s
  "and then two more."
    spot(k) for k in 1..4 by cut every 0.3s
}
spot(k) = dot((100k, 0))`),
    count = (t) => all(f.look(t)).filter((m) => m.m === "dot" && m.alpha > 0).length;
  assert.deepEqual([0.1, 0.4].map((d) => count(d)), [1, 2]);
  assert.deepEqual([0.1, 0.4].map((d) => count(f.start(1) + d)), [3, 4], "the first two are there already");
});
test("a picture with a condition comes in when that becomes true", () => {
  const f = film(`frame(900, 200)
film {
  n = 1
  "One two three four five six."
    "a".size(60) if n > 2 by pop
    n = ..3 on "three" in 0.2s by 1
}`),
    size = (t) => all(f.look(t)).filter((m) => m.m === "text" && m.alpha > 0).map((m) => m.size),
    at = f.word("three") - LEAD;
  assert.deepEqual(size(at - 0.02), []);
  assert.ok(size(at + 0.25)[0] < 55);
  assert.deepEqual(size(at + 0.8), [60]);
});
test("a moment of a film looks the same after a jump and when the film was played up to it", () => {
  const src = `frame(900, 200)
film {
  scene "One" {
    n = 0
    dot((100k, 0)).scale(1 + 0.2 * (0..1 in 0.4s)) for k in 1..n by pop every 0.1s
    "One two three four five six."
      n = ..5 on "two" in 1.1s
      { for k in 1..5 { circle(10).at(0, 20k) by rise if k < n } }
    "Seven eight nine."
      n = ..8 on "eight" in 0.4s
  }
}`,
    [played, jumped] = [film(src), film(src)],
    total = played.plan.total - 1.3,
    say = (ms) => JSON.stringify(ms, (k, v) => (["w", "i", "level", "via"].includes(k) ? undefined : typeof v === "number" ? +v.toFixed(6) : v)),
    kept = [];
  for (let k = 0; k < 60 * total; k++) kept.push(say(played.look(k / 60)));
  for (let k = 0; k < kept.length; k += 7) {
    const j = (k * 37) % kept.length;
    assert.equal(say(jumped.look(j / 60)), kept[j], `at ${(j / 60).toFixed(2)} s`);
  }
});
test("the first picture of a scene comes in like the others if there were only words before it", () => {
  const f = film(`film {
  scene "One" {
    square(1)
    "There are only words here."
    "Now a circle comes in."
      circle(1)
  }
  scene "Two" {
    "This circle is there at once."
      circle(2)
  }
}`),
    circles = (t) => all(f.look(t)).filter((m) => m.m === "circle").map((m) => m.alpha),
    from = f.start(1);
  assert.deepEqual([circles(from - 0.1), circles(from + ARRIVE - 0.05)], [[], []]);
  const [half] = circles(from + 0.35);
  assert.ok(half > 0.1 && half < 0.95, `${half} on its way`);
  assert.deepEqual(circles(from + 0.8), [1]);
  assert.deepEqual(circles(f.start(2) + 0.6), [1]);
});
