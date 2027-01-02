// The tooltips and completions of the editor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { reading } from "../src/lang/ask.js";
import { glean, lex } from "../src/lang/lex.js";
import { SECTIONS } from "../src/lang/std.js";
import { cellsIn, recell } from "../src/lang/table.js";
import { about, calling, definition, offers } from "../src/lang/words.js";
import { paintCode, tintsOf } from "../src/ui/code.js";
import { compile, programs } from "./help.mjs";

const SRC = `-- a title
push = 1..2
-- throws the Moon sideways
throw(v) = flow (at: (0, 4), at': (v, 0)) {
  at'' = -20at / |at|³
}

moon = throw(push)
pane = rect(2cm, 3cm)
xs = [n² for n in 1..3 if n != 2]
turned = 30°  -- as far as it goes
pane.fade(0.3).label("{pane.area} and {push + 1}")`;
const p = compile(SRC);
p.frame();
// The tooltip for the nth occurrence of a text.
const say = (text, n = 0, from = 0) => {
  let i = -1;
  for (let k = 0; k <= n; k++) i = SRC.indexOf(text, i + 1);
  assert.ok(i >= 0, text);
  return about(SRC, i + from, p);
};
test("all names in all programs have a tooltip", () => {
  let n = 0;
  for (const [name, src] of programs()) {
    const p = compile(src);
    p.frame();
    for (const t of lex(src)) {
      if (t.k === "eof") continue;
      for (const i of [t.s, t.e - 1]) {
        const a = about(src, i, p);
        if (["name", "word", "color"].includes(t.k)) assert.ok(a?.sign && (a.say || a.read || a.value), `${name}: nothing to say about “${src.slice(t.s, t.e)}” at ${i}`);
        if (a) assert.ok(a.s <= i && i < a.e), n++;
        // If a tooltip has an expression for the current value, that expression has to work, unless it's a picture.
        if (a?.read && !["riders", "rings", "planets", "coins"].includes(a.read)) assert.equal(typeof reading(p, a.read)?.(), "string", `${name}: ${a.read}`);
      }
    }
    // The same words while the program doesn't compile. Nothing may crash.
    for (let i = 0; i < src.length; i += 5) about(src.slice(0, i + 1) + '"', i, p), offers(src.slice(0, i), i, p), calling(src.slice(0, i), i, p);
  }
  assert.ok(n > 3000);
});
test("the description of a function whose lines are below it", () => {
  const src = `-- a title
badge(s) =
  -- as wide as three letters
  w = 1 + 2
  rect(w, 1)
  s

-- twice as high
tall(x) = 2x

thin(x) =
  wide + y

  -- what is left
  y = 4 - x
wide = 2

badge("7")
"{tall(3) + thin(1)}"`,
    p = compile(src),
    told = (s) => about(src, src.indexOf(s), p);
  p.frame();
  assert.deepEqual([told('badge("7")').sign, told('badge("7")').say], ["badge(s)", "A function defined in this program."]);
  assert.equal(told("tall(3)").say, "twice as high");
  assert.equal(told("w, 1").say, "A plain number."); // another line follows, so the comment can be about both
  assert.equal(told("y\n\n").say, "what is left");
});
test("all library functions have a description", () => {
  for (const { items } of SECTIONS)
    for (const { name, sig, doc } of items) {
      const src = sig.startsWith("p.") ? `circle(1).${name}` : name;
      const a = about(src, src.length - 1);
      assert.equal(a.sign, sig.startsWith("p.") ? "." + name : sig);
      assert.equal(a.say, doc);
    }
});
test("names that the program defines", () => {
  assert.equal(say("push").say, "A plain number. You can drag it here or in the picture.");
  assert.equal(say("push").read, "push");
  assert.equal(say("throw", 2).sign, "throw(v)");
  assert.equal(say("throw", 2).say, "throws the Moon sideways");
  assert.equal(say("v, 0").say, "A plain number, an input of throw.");
  assert.equal(say("turned").say, "as far as it goes");
  assert.equal(say("n²").say, "Goes through 1..3.");
  assert.equal(say("xs").say, "A list of numbers.");
  // The equation and its two marks.
  assert.match(say("at'' =").say, /^A part of the flow/);
  assert.equal(say("at'' =", 0, 2).sign, "x''");
  assert.equal(say("at': (", 0, 2).sign, "x'");
  // Inside the braces of a text there is code.
  assert.equal(say("push + 1").read, "push");
  assert.equal(say("area").sign, "pane.area");
  assert.equal(reading(p, say("area").read)(), "6 cm²");
  assert.equal(say(" and ", 0, 1), null, "words in a text are just words");
});
test("marks and units", () => {
  assert.equal(say("..").drag, "dial");
  assert.equal(say("..", 1).say, "The whole numbers from the first to the last.");
  assert.equal(say(" if ", 0, 1).say, "Only the items for which the test is true.");
  assert.equal(say(" in ", 0, 1).sign, "for x in xs");
  assert.equal(say("cm").sign, "1 cm = 0.01 m");
  assert.equal(say("cm").say, "A length.");
  assert.equal(about("t = 0..", 5, compile("t = 0..")).say, "Counts seconds, with no end.");
  assert.equal(about("circle(1) #coral", 12).tint.length, 3);
});
test("the words of a film", () => {
  const src = `on = 3
wipe(old, new, k) = new
film by wipe in 0.6s {
  scene "One" {
    "One, two, three."
    circle(on) on "two" until "three" in 1s
    dot((k, 0)) for k in 1..3 on "two" by pop every 0.1s
    square(1..2 on "one" in 2s)
    pause 1s
  }
  scene "Two" by wipe in 1s { "Four." circle(1) }
}`;
  const film = compile(src);
  const sign = (words, back = 0) => about(src, src.indexOf(words) + words.length - 1 - back, film).sign;
  assert.equal(sign("film by"), "film by wipe");
  assert.equal(sign("film by wipe in"), "film by wipe in 0.6s");
  assert.equal(sign('"Two" by'), "film by wipe");
  assert.equal(sign("scene"), 'scene "Title"');
  assert.equal(sign("circle(on) on"), 'circle(1) on "word"');
  assert.equal(sign("circle(on"), "on", "a name like any other");
  assert.equal(sign("until"), 'circle(1) until "word"');
  assert.equal(sign('"three" in'), 'circle(1) on "word" in 1s');
  assert.equal(sign("for k in"), "for x in xs");
  assert.equal(sign(`1..3 on "two" by`), "circle(1) by pop");
  assert.equal(sign(`1..3 on "two" by pop every`), "pics every 0.1s");
  assert.equal(sign("square(1..2 on"), '0..1 on "word"');
  assert.equal(sign('"one" in'), "0..1 in 6s");
  assert.equal(sign("pause"), "pause 1.5s");
  // How a picture leaves, and a value that goes on
  const more = `film {
  x = 0
  circle(20).at(x, 0) until next + 0.2s by fall in 0.5s
  "One two three."
  "Four five six."
    x = 100 on "five" in 1s
  "Seven."
    x = ..50
}
fall(p, k) = p.at(0, 300k - 300)`,
    other = compile(more),
    at = (words) => about(more, more.indexOf(words) + words.length - 1, other);
  assert.equal(at("until").sign, "circle(1) until next by pop");
  assert.equal(at("until next").sign, "circle(1) until next by pop");
  assert.match(at("until next + 0.2s by").say, /^How the picture goes away/);
  assert.equal(at("x = ..").sign, "x = ..3");
  assert.equal(at('100 on').sign, 'x = 3 on "word"');
  assert.equal(at('"five" in').sign, "x = 3 in 1s");
  assert.equal(at('"Four five six."\n    x =').sign, "x = 3");
  assert.equal(at("{\n  x ="), null, "the first value is an ordinary definition");
  assert.match(at("circle(20).at(x").say, /^A plain number\. It changes below a later sentence\.$/);
  const scene = (typed) => offers(typed, typed.length)?.list.map((o) => o.put) ?? [];
  assert.equal(scene("film {\n  sce")[0], 'scene "');
  assert.ok(!scene("sce").includes('scene "'), "only in a film");
  const kinds = (code) => paintCode(code).filter(([k]) => k && k !== "o").map(([k, s]) => k + ":" + s);
  assert.deepEqual(kinds('scene "A" { x on "b" until "c" }'), ["k:scene", 's:"A"', "w:on", 's:"b"', "w:until", 's:"c"']);
  assert.deepEqual(kinds("pause 1s"), ["k:pause", "n:1", "u:s"]);
  assert.deepEqual(kinds("scene = pause + on"), []);
  // The words that said stands for are painted like the sentence.
  assert.deepEqual(kinds('film {\n  "It has *four {n} sides*."\n  said.capital\n}').slice(1), ['y:"It has ', "y:four {n} sides", 'y:."', "y:said", "f:capital"]);
  assert.deepEqual(kinds("said = 3\nsaid + 1").slice(0, 2), ["v:3", "n:1"]);
  assert.deepEqual(kinds("circle(1) until next by pop"), ["f:circle", "n:1", "w:until", "w:next", "w:by", "f:pop"]);
  assert.deepEqual(kinds("next = until + 1"), ["n:1"]);
  // The sentences of the narrator look different from texts in the picture.
  const said = (code) => paintCode(code).filter(([k]) => k === "y").map(([, s]) => s);
  const script = `"title"
film {
  "One" #red
  scene "A" by push in 1s {
    "Two,"                 -- a comment
      row { "three"
        "four" }
      + "five"
    "six".bold
    "Seven {x} eight."
  }
}
column { "nine" }`;
  assert.deepEqual(said(script), ['"Two,"', '"Seven {x} eight."']);
  assert.deepEqual(said('film { "One." }'), ['"One."']);
  assert.deepEqual(said('film\n  ada: "One."\n    row(gap: "x")'), ['"One."'], "another speaker");
  const lines = `"title"
film
  scene "A" by push in 1s
    row
      "three"
    "Two,"                 -- a comment
      "five"
      "six".bold
    "Seven {x} eight."
  "Nine."
row
  "ten"`;
  assert.deepEqual(said(lines), ['"Two,"', '"Seven {x} eight."', '"Nine."']);
  assert.deepEqual(said('film {\n  scene "A" {\n    "One.'), [], "while somebody is typing");
});
test("the cells of a table look like what they are, and its numbers can be changed", () => {
  const src = `planets = table("
  name     radius (km)  color  share
  -- measured at the equator
  Mercury        2,440  #gray  45%
  Jupiter       71,492  #lava  5%")
#lava = #red
planets.radius`;
  const kinds = paintCode(src).filter(([k]) => k && k !== "o").map(([k, s]) => k + ":" + s);
  assert.deepEqual(kinds.slice(1, 12), ["s:name", "s:radius", "u: (km)", "s:color", "s:share", "c:-- measured at the equator", "s:Mercury", "v:2,440", "h t:#gray", "v:45", "s:Jupiter"]);
  assert.equal(paintCode(src).map(([, s]) => s).join(""), src);
  const tip = (words) => about(src, src.indexOf(words) + words.length - 1);
  assert.deepEqual([tip("2,440").drag, tip("  Merc"), tip("radius").sign, tip("radius").say], ["number", null, "radius", "A column of this table, in km."]);
  // The other columns stay where they are. Numbers that end in one line keep their end, and the others their beginning.
  const cells = (src) => cellsIn(src, glean(src), glean(src).findIndex((t) => t.k === "str")),
    changed = (src, cell, v) => recell(src, cells(src).find((c) => src.slice(c.s, c.e) === cell), v).split("\n").find((l, i) => i && !/name|--|a  /.test(l));
  assert.equal(changed(src, "2,440", 999), "  Mercury          999  #gray  45%");
  assert.equal(changed(src, "2,440", -12440), "  Mercury      -12,440  #gray  45%");
  assert.equal(changed(src, "45", 5), "  Mercury        2,440  #gray  5%");
  const plain = 'table("\n  a      b\n  1.50   −2\n  2      1e-3")';
  assert.equal(changed(plain, "1.50", 10), "  10.00  −2");
  assert.equal(changed(plain, "1.50", 100), "  100.00  −2");
  assert.equal(changed(plain, "−2", -3), "  1.50   −3");
  assert.deepEqual(cells(plain).filter((c) => c.places == null).map((c) => c.v ?? c.name), ["a", "b", "1e-3"]);
  assert.deepEqual(cells('table("a.csv")'), []);
});
test("numbers and signs are paler, but not the value of a name or a range", () => {
  const all = (kind, code) => paintCode(code).filter(([k]) => k === kind).map(([, s]) => s);
  const src = 'known = 2\nx = -5 on "a" in 3s\ncircle(20).spin(0°..90° in 4s).at(-30, 1..x)';
  assert.deepEqual(all("v", src), ["2", "5", "0", "°", "90", "°", "1"]);
  assert.deepEqual([all("n", src), all("u", src)], [["3", "20", "4", "30"], ["s", "s"]]);
  // Signs that stand together are one piece.
  assert.deepEqual(all("o", "f(x) = [(1, 2), (x, 3)]"), ["(", ") = [(", ",", "), (", ",", ")]"]);
  assert.equal(paintCode(src).map(([, s]) => s).join(""), src);
});
test("the words for the sound of a film", () => {
  const src = `-- Two people talk
-- Who answers
ada = voice("a friendly computer", pace: 1.1)

thud = sound("a stamp")
film
  voice(pace: 0.9)
  say "Gemma" as "Jemma", "k" as "killed" until 42%
  "Hello Gemma, k."
    thud on "k" until "Honey"
    music("a slow piano", key: "D minor")
  ada: "Honey."
say = 1`;
  const p = compile(src),
    at = (words, back = 0) => about(src, src.indexOf(words) + words.length - 1 - back, p);
  assert.equal(at("  say").sign, 'say "Gemma" as "Jemma"');
  assert.equal(at('"Gemma" as').sign, 'say "Gemma" as "Jemma"');
  assert.equal(at('"killed" until').sign, 'say "k" as "killed" until 42%');
  assert.equal(at('"k" until').sign, 'circle(1) until "word"');
  assert.equal(at("music(", 1).shelf, "Sound");
  assert.equal(at("voice(pace").part, "pace");
  assert.equal(at('"D minor")\n  ada').say, "Who answers");
  assert.deepEqual(definition(src, src.indexOf("ada:"), p.ast)?.name, [34, 37]);
  assert.equal(at("\nsay").sign, "say", "a name like any other");
});
test("the words of a page, and the program's own colors", () => {
  const src = `frame(160, 90, 10)
inked(c) = mix(c, #ink, 0.2)
gold = inked(#f7b300)
a = (name: "a", size: 3)
b = (...a, name: "b")
film {
  scene "One" {
    "One two."
    b.name.at(right, top) #gold
    column(2, left) { "x"; "y" }.at(left: 3, bottom: 5)
    "z".below(a.name, 2, left) #sheet
  }
  scene "Two" by mix { "Three." a.name }
}`;
  const film = compile(src);
  film.frame();
  const tip = (words, back = 0) => about(src, src.indexOf(words) + words.length - 1 - back, film);
  assert.match(tip(".at(right").say, /right margin of the page/);
  assert.match(tip("right, top").say, /upper edge/);
  assert.match(tip("column(2, left").say, /line up/);
  assert.match(tip(".at(left").say, /left edge/);
  assert.match(tip("bottom").say, /lower edge/);
  assert.match(tip("a.name, 2, left").say, /edge of the other one/);
  assert.equal(tip("(...").sign, "(...r, x: 1)");
  assert.equal(tip("by mix").sign, 'scene "Title" by mix');
  assert.match(tip("#sheet").say, /sheet of paper/);
  const gold = tip("top) #gold");
  assert.equal(gold.say, "A color of this program: inked(#f7b300).");
  // The name is drawn in the color that the program computes, here on white paper.
  const drawn = paintCode(src, tintsOf(film)).filter(([, s]) => /gold/.test(s));
  assert.deepEqual(drawn.map(([, s]) => s), ["gold", "#gold"]);
  for (const [, , c] of drawn) assert.deepEqual(c, gold.tint);
  assert.ok(gold.tint[0] < 0.96 && gold.tint[0] > 0.5);
});
test("the value of a name changes with the picture", () => {
  const p = compile("b = flow (y: 2, y': 0) { y'' = -10 }\nw = 0..10 in 5s\ndot((w, b.y))\nlots = [k for k in 1..4]\nr = (size: 3cm, tint: #red)");
  const y = reading(p, "b.y"),
    w = reading(p, "w");
  p.frame();
  p.R.clock = 0.6;
  p.frame();
  assert.equal(y(), "0.2");
  assert.notEqual(w(), "0");
  p.R.hold([...p.dials.keys()][0], 0.5);
  p.frame();
  assert.equal(w(), "5");
  assert.equal(reading(p, "lots")(), "[1, 2, 3, 4]");
  assert.equal(reading(p, "r")(), "(size: 3 cm, tint: #e23b3b)");
  assert.equal(reading(p, "nobody"), null);
});
const ends = (typed) => {
  const src = `${SRC}\n${typed}`;
  return offers(src, src.length, p)?.list.map((o) => o.name) ?? [];
};
test("completions", () => {
  assert.equal(ends("cir")[0], "circle");
  assert.deepEqual(ends("thr"), ["throw"]);
  assert.equal(ends("pu")[0], "push", "your own words come first");
  assert.deepEqual(ends("c"), [], "one letter says too little");
  assert.equal(ends("fl")[0], "flow");
  assert.deepEqual(ends("-- cir"), []);
  assert.deepEqual(ends('"cir'), []);
  assert.equal(ends('"{pu')[0], "push");
  assert.deepEqual(ends("3k").slice(0, 2), ["km", "kg"]);
  assert.deepEqual(ends("3cm"), []);
  assert.ok(ends("circle(1) #").length > 25);
  assert.deepEqual(ends("circle(1) #co"), ["coral"]);
  const o = offers("squ", 3).list[0];
  assert.deepEqual([o.put, o.step], ["square()", 1]);
  assert.equal(offers("squ(1)", 3).list[0].put, "square", "the parentheses are there already");
  assert.equal(offers("square", 3), null, "not in the middle of a word");
});
test("completions after a dot depend on the type", () => {
  assert.equal(ends("circle(1).")[0], "at");
  assert.equal(ends("circle(1).at(2, 3).fa")[0], "fade");
  assert.equal(ends("pane.")[0], "at");
  assert.deepEqual(ends("moon."), ["at", "at'", "trail", "speed"]);
  assert.ok(ends("xs.").includes("sort") && !ends("xs.").includes("spin"));
  assert.ok(ends("(1, 2).at.").length === 0);
  assert.deepEqual(ends("3."), []);
  assert.deepEqual(ends("0.."), []);
});
test("which input is being typed", () => {
  const part = (src) => calling(src, src.length, p)?.part;
  assert.deepEqual([1, 2].map(() => part("square(")), ["s", "s"], "the answer is the same the second time");
  assert.equal(part("smooth("), "x");
  assert.equal(part("smooth(x, "), "from");
  assert.equal(part("circle(1).spin("), "angle");
  assert.equal(part("row(xs, gap: "), "gap");
  assert.equal(part("arc(1, sin(3), "), "to");
  assert.equal(part("throw("), "v");
  assert.equal(part('label(pic, "half a'), "text");
  assert.equal(part("(1, "), undefined);
  const def = "throw(a) = 3";
  assert.equal(calling(def, 6, p), null, "writing down a function is not calling it");
});
test("completions work while a string is unfinished", () => {
  const src = 'x = 3\ny = "never closed\nz = 4 $ 5 #\nw = 6';
  assert.deepEqual(glean(src).filter((t) => t.k === "name").map((t) => [t.v, t.s]), [["x", 0], ["y", 6], ["z", 24], ["w", src.lastIndexOf("w")]]);
});

test("the parts of a flow's state", () => {
  for (const from of ["(at: 2, v: 0)", "[(at: 1, v: 0), (at: 2, v: 0)]", "[(at: k, v: 0) for k in 1..3]"]) {
    const src = `x = flow ${from} {\n  at' = v\n  v' = -at\n}\ncircle(1)`;
    const p = compile(src);
    p.frame();
    const a = about(src, src.indexOf("at'"), p);
    assert.match(a.say, /One of the flow’s equations says how it changes/, from);
  }
});
test("the value of a flow with speed", () => {
  const p = compile("x = flow 0 { x' = 1 }.speed(10)\ncircle(1)");
  p.frame();
  p.R.clock = 2.5;
  p.frame();
  assert.equal(reading(p, "x")(), "25");
});
test("a name in a film leads to the definition that counts there", () => {
  for (const [open, close] of [["film {", "}"], ['film { scene "A" {', "} }"]]) {
    const src = `${open}\n  "One."\n    big = 1\n    circle(big)\n  "Two {big}."\n    big = 2\n    square(big)\n${close}`,
      { ast } = compile(src),
      from = (text) => src.slice(...definition(src, src.indexOf(text) + text.indexOf("big"), ast).at).trim();
    assert.equal(from("circle(big"), "big = 1");
    assert.equal(from("square(big"), "big = 2");
    assert.equal(from("{big"), "big = 2");
    assert.equal(from("big = 2"), "big = 1", "a change leads to the value before it");
  }
});
test("a name leads to its definition", () => {
  const src = `-- the first one
-- of two lines
card(0) = circle(1)
card(n) = {
  size = 2n
  square(size) #mine
}
mine = #ff0000
one = (big: 3, small: 1)
film {
  "One."
    card(one.big).at(0, 1)
}`,
    { ast } = compile(src),
    // What the definition of the word after this text covers, or null
    to = (text, more = 0) => ((d) => d && src.slice(...d.at))(definition(src, src.indexOf(text) + more, ast));
  assert.equal(to("card(one"), src.slice(0, src.indexOf("\nmine")));
  assert.equal(to("size) #"), "  size = 2n");
  assert.equal(to("mine\n}"), "mine = #ff0000");
  assert.equal(to("one.big"), "one = (big: 3, small: 1)");
  // At the definition itself, and for a word of the library, a number or a part of a record there is nothing to show.
  for (const text of ["card(n) =", "size = 2n", "square(size", "2n", "big: 3", "at(0"]) assert.equal(to(text), null, text);
});
