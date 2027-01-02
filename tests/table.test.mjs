// Tables and files: what table("planets.csv") and file("pi.txt") read, and what they say about mistakes in them.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten } from "./help.mjs";
import { prove } from "../src/lang/prove.js";
import { tableOf } from "../src/lang/table.js";

const FILES = {
  "planets.csv": '-- From a fact sheet\nname,radius (km),moons,color\nMercury,"2,440",0,#gray\nVenus,6052,0,#sand\n"Earth, our own",6371,1,#blue\n',
  "grid.csv": "1,2,3\r\n4,5,6\r\n",
  "list.txt": "3\n1\n2",
  "pi.txt": "3141\n592\n",
};
const run = (src) => compile(src, { files: (name) => FILES[name] ?? null });
const texts = (src) => flatten(run(src).frame()).filter((m) => m.m === "text").map((m) => m.s);
const shown = (src) => texts(src).join(" | ");
const PLANETS = 'planets = table("planets.csv")\n';
const fault = (src, options = { files: (name) => FILES[name] ?? null }) => {
  try {
    compile(src, options).frame();
  } catch (e) {
    return e;
  }
  assert.fail("it compiles");
};
// The columns and the first row of a small table
const read = (text) => {
  const { columns, rows } = tableOf(text, (message) => assert.fail(message));
  return [columns.map((c) => c.name), rows[0]];
};

test("the rows of a file are records, and a name after the table is a whole column", () => {
  assert.equal(shown(PLANETS + '"{planets[3].name}: {planets[3].radius}, {|planets|} planets, {sum(planets.moons)} moon"'), "Earth, our own: 6371 km, 3 planets, 1 moon");
  assert.equal(shown(PLANETS + '"{planets.radius} {max(planets.radius)}"'), "[2440 km, 6052 km, 6371 km] 6371 km");
  assert.equal(shown(PLANETS + '"{planets.where(p => p.moons == 0).name}"'), "[Mercury, Venus]");
  const marks = flatten(run(PLANETS + "for k, p in planets\n  circle(p.radius).at(20000km * k, 0).ink(p.color)").frame());
  assert.deepEqual(marks.map((m) => m.r), [2440e3, 6052e3, 6371e3]);
  assert.equal(new Set(marks.map((m) => m.ink.join())).size, 3);
});
test("a column of any list of records", () => {
  assert.equal(shown('towns = [(name: "A", at: (1, 2)), (name: "B", at: (3, 4))]\n"{towns.at} {towns.name}"'), "[(1, 2), (3, 4)] [A, B]");
  // The name of a part comes before a function of the same name.
  assert.equal(shown('tests = [(sum: 1, k: 2), (sum: 3, k: 4)]\n"{tests.sum} {sum(tests.k)}"'), "[1, 3] 6");
  // The coordinates of a list of points
  assert.equal(shown('p = [(1cm, 2), (3cm, 4)]\n"{p.x} {max(p.y)}"'), "[1 cm, 3 cm] 4");
  assert.equal(fault('p = [(1, 2), (3, 4)]\n"{p.z}"').message, "“z” is not defined.");
});
test("where takes the names of parts", () => {
  assert.equal(shown(PLANETS + '"{planets.where(moons: 0, radius: > 3000km).name} {|planets.where(name: "Venus")|}"'), "[Venus] 1");
  // An input of a function can have the name of the part that it is compared with.
  assert.equal(shown(PLANETS + 'with_(moons) = planets.where(moons: moons).name\n"{with_(0)} {with_(1)}"'), "[Mercury, Venus] [Earth, our own]");
});
test("split takes a text apart", () => {
  for (const [src, parts] of [
    ['"a, b,c".split(", ")', "[a, b,c]"],
    ['"abc".split("")', "[a, b, c]"],
    ['"one {"two" #red}".split(" ")', "[one, two]"],
    ['file("pi.txt").split', "[3141, 592]"],
    ['"a-b".split("-").join("+")', "a+b"],
  ]) assert.equal(shown(`"{${src}}"`), parts, src);
  assert.equal(shown('"{"{3}|{4}".split("|")[2]}"'), "4");
  assert.equal(fault('split(3, ",")').message, "split needs some text here, but this is a plain number.");
});
test("a table in the program", () => {
  const T = 't = table("\n  name    share   ok\n  Ada     12%     yes\n  Grace   30%     no\n  Alan T  8.5%    yes")\n';
  assert.equal(shown(T + '"{t.name} {t.share} {[p.name for p in t if p.ok]}"'), "[Ada, Grace, Alan T] [12%, 30%, 8.5%] [Ada, Alan T]");
  // The colors can be the program's own.
  const [m] = flatten(run('brand = #ffaa00\nt = table("\n  c       n\n  #brand  1")\ncircle(1).ink(t[1].c)').frame());
  assert.deepEqual(m.ink.slice(0, 3).map((x) => Math.round(255 * x)), [255, 170, 0]);
});
test("tables without names, and files of text", () => {
  assert.equal(shown('g = table("grid.csv")\n"{g[2][3]} {|g|}"'), "6 2");
  assert.equal(shown('"{table("list.txt")}"'), "[3, 1, 2]");
  assert.equal(shown('"{digits(file("pi.txt"))}"'), "[3, 1, 4, 1, 5, 9, 2]");
  assert.deepEqual(run('file("pi.txt").size(1)\n"{|table("grid.csv")|}"').texts, ["pi.txt", "grid.csv"]);
});
test("what a column is called, and how its cells are written", () => {
  assert.deepEqual(read("First flight (years)\tGDP per capita\tCO₂ per capita [t]\n3\t4\t5"), [["firstFlight", "gdpPerCapita", "co2PerCapita"], ["3", "4", "5"]]);
  assert.deepEqual(read("DSPy\tOpenClaw\tGPUs\tX\n3\t4\t5\t6")[0], ["dspy", "openClaw", "gpus", "x"]);
  assert.deepEqual(read("a;b;c\n1,903;−2.5;1e-3"), [["a", "b", "c"], ["1903", "-2.5", "1e-3"]]);
  assert.deepEqual(read('say,who\n"one, ""two""" , me'), [["say", "who"], ['one, "two"', "me"]]);
  // In quotes, spaces and line breaks count.
  assert.deepEqual(read('say,who\n" one\ntwo ",me'), [["say", "who"], [" one\ntwo ", "me"]]);
  // What begins with a number can still be a word.
  assert.deepEqual(read("when  size\n1950s  10K"), [["when", "size"], ["1950s", "10K"]]);
});
test("a list of records shown by itself is a table with names above it", () => {
  assert.deepEqual(texts('table("\n  name  legs\n  ant   6\n  crab  10")'), ["name", "legs", "ant", "6", "crab", "10"]);
  const marks = flatten(run(PLANETS + "planets").frame());
  assert.equal(marks.filter((m) => m.m === "circle").length, 3); // the colors
});
test("claims about data are proved", () => {
  const p = run(PLANETS + 'keep sum(planets.moons) == 1, "a moon"\nkeep all(p.radius > 2000km for p in planets), "large"\nkeep planets.radius[1] == 2440km, "small"\nkeep |digits(file("pi.txt"))| == 7, "digits"\ncircle(1)');
  assert.deepEqual([...prove(p).values()].map((r) => r.status), ["proved", "proved", "proved", "held"]);
  for (const [claim, status] of [
    ["max(planets.radius) < 6371km", "broken"],
    ["|planets.where(moons: 0)| == 2", "proved"],
    ["|planets.where(moons: 0)| == 3", "broken"],
    ["|planets.where(radius: > 3000km, moons: 0)| == 1", "proved"],
    ['planets.where(name: "Venus").radius == [6052km]', "proved"],
    ['planets[1].name == "Venus"', "broken"],
    ['all(p.name != "Mars" for p in planets)', "proved"],
    ["max(p.x for p in [(1, 2), (3, 4)]) == max([(1, 2), (3, 4)].x)", "proved"],
  ]) assert.deepEqual([...prove(run(PLANETS + `keep ${claim}, "note"\ncircle(1)`)).values()].map((r) => r.status), [status], claim);
});
test("mistakes in tables and in their names", () => {
  for (const [src, message, hint, at] of [
    ['table("nix.csv")', "There is no file “nix.csv”.", "Files are looked for next to the program.", '"nix.csv"'],
    ['n = "planets.csv"\ntable(n)', "The name of a file has to be written here in quotes, because the file is read before the program runs.", 'Like this: table("planets.csv")', "n"],
    ['table("\n  a  b\n  1  2\n  3")', "Row 2 has 1 column instead of 2.", "Between two columns there are at least two spaces, or there is a comma.", "3"],
    [PLANETS + "planets.radios", "There’s no “radios” here.", "Did you mean “radius”?", "radios"],
  ]) {
    const e = fault(src);
    assert.deepEqual([e.message, e.hint, src.slice(...e.span)], [message, hint, at]);
  }
  for (const [text, more, message] of [
    ["a  b\n1  2\nx  3", ".a.sum", "Can’t do arithmetic with some text (row 2 has “x” for “a”)."],
    ["a,b\n1,2\n,3", "", "Row 2 has no number for “a”."],
    ["a  b\n1%  2\n3  4", "", "Row 2 has 3 for “a”, and other rows have a number with %."],
    ["a  a\n1  2", "", "Two columns have the name “a”."],
    ["a  2\n1  2", "", "“2” can’t be the name of a column."],
    ["a  b", "", "This table has no rows."],
    ["a  {2}\n1  2", "", "A table can’t have values in braces."],
  ]) {
    const e = fault(`table("\n${text.replace(/^/gm, "  ")}")${more}`);
    assert.equal(e.message, message, text);
  }
  // A browser may not have the file yet.
  const e = fault(PLANETS, { files: () => undefined });
  assert.deepEqual([e.message, e.waits], ["“planets.csv” is still being loaded.", "planets.csv"]);
});
