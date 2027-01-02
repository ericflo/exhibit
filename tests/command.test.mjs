// Tests of the command line tool, run as a separate process with one file and no browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { root } from "./help.mjs";
import { png } from "../src/node/png.js";
import { wav } from "../src/node/sound.js";

const dir = mkdtempSync(join(tmpdir(), "exhibit-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const tool = join(root, "dist/exhibit.mjs");
const run = (args, input) => {
  const r = spawnSync(process.execPath, [tool, ...args], { cwd: dir, encoding: "utf8", input });
  return { ...r, out: r.stdout + r.stderr };
};
const file = (name, src) => (writeFileSync(join(dir, name), src), name);

test("check", { skip: !existsSync(tool) && "npm run build first" }, () => {
  const good = file("good.exhibit", "w = 4cm..10cm\npane = rect(w, 16cm² / w)\npane #coral\nkeep pane.area == 16cm²");
  assert.equal(run(["check", good]).status, 0);
  const j = JSON.parse(run(["check", good, "--json"]).stdout);
  assert.equal(j.ok, true);
  const bad = file("bad.exhibit", "x = 4cm\n\"{x + 3s}\"");
  const r = run(["check", bad]);
  assert.equal(r.status, 1);
  assert.match(r.out, /add a length to a time/);
  const e = JSON.parse(run(["check", bad, "--json"]).stdout);
  assert.equal(e.ok, false);
  assert.equal(e.line, 2);
  assert.equal(e.column, 3);
});
// A page asks for the images in a list at the start, and for others when it shows them for the first time.
test("check names an image that a page would load too late", () => {
  for (const k of [1, 2, 3]) writeFileSync(join(dir, `step${k}.png`), png(2, 2, new Uint8Array(12).fill(90)));
  const late = (src) => JSON.parse(run(["check", file("steps.exhibit", src), "--json"]).stdout).late;
  assert.deepEqual(late('k = 1..3 by 1\nimage("step{k}.png", 4)'), ["step2.png", "step3.png"]);
  assert.deepEqual(late('one(k) = image("step{k}.png", 4)\nfilm { scene "A" { t = 0s..; one(1 + floor(t / 1s) mod 3); "Hello there, and once more." } }'), ["step2.png", "step3.png"]);
  assert.equal(late('k = 1..3 by 1\nall = [image("step{k}.png", 4) for k in 1..3]\nall[k]'), undefined);
  assert.equal(late('image("step1.png", 4)'), undefined);
  assert.match(run(["check", file("steps.exhibit", 'k = 1..3 by 1\nimage("step{k}.png", 4)')]).stdout, /only when they are shown, for example “step2\.png”/);
});
test("check and prove take several programs", () => {
  const [a, b] = [file("one.exhibit", "circle(1)"), file("two.exhibit", "circel(1)")];
  const r = run(["check", a, b, a]);
  assert.equal(r.status, 1);
  assert.equal(r.stdout.match(/one\.exhibit: no errors/g).length, 2);
  assert.match(r.stderr, /two\.exhibit:1:1/);
  const j = JSON.parse(run(["check", a, b, "--json"]).stdout);
  assert.deepEqual(j.map((x) => [x.file, x.ok]), [["one.exhibit", true], ["two.exhibit", false]]);
  assert.equal(run(["prove", file("three.exhibit", "keep 1 + 1 == 2\ncircle(1)"), file("four.exhibit", "keep 1 + 1 == 3\ncircle(1)")]).status, 1);
});
test("an argument that a command can’t use is an error", () => {
  const a = file("one.exhibit", "f(x) = 2x\ncircle(1)");
  for (const [args, says] of [
    [["draw", a, "a.png", "b.png"], '"a.png" is one too many'],
    [["ask", a, "f(3", "4)"], '"4)" is one too many'],
    [["words", "circle", "square"], '"square" is one too many'],
  ]) {
    const r = run(args);
    assert.equal(r.status, 2);
    assert.ok(r.out.includes(says), r.out);
  }
});
test("a program on standard input", () => {
  assert.equal(run(["check", "-"], "circle(1)").status, 0);
  assert.equal(run(["check", "-"], "circel(1)").status, 1);
});
test("prove", () => {
  const good = file("p.exhibit", "n = 1..30 by 1\nkeep sum(2k - 1 for k in 1..n) == n²\ncircle(n)");
  const r = run(["prove", good]);
  assert.equal(r.status, 0);
  assert.match(r.out, /proved/);
  const bad = file("q.exhibit", "x = 0..5\nkeep x² < 20\ncircle(x)");
  assert.equal(run(["prove", bad]).status, 1);
  assert.equal(JSON.parse(run(["prove", bad, "--json"]).stdout).claims[0].status, "broken");
  // A claim with its note on a second line is printed like that, and the result is below it.
  const tall = file("r.exhibit", 'x = 0..5\nkeep x + 1 > x,\n  "one more is more"\nkeep x² < 20\ncircle(x)');
  const lines = run(["prove", tall]).stdout.split("\n");
  assert.deepEqual(lines.slice(0, 4), ["proved  keep x + 1 > x,", '          "one more is more"', "        for every x", "broken  keep x² < 20"]);
  assert.match(lines[4], /^ {8}25 is not less than 20/);
});
test("ask", () => {
  const f = file("w.exhibit", "wait(a, b) = (a² + b²) / 2(a + b)\nwait(2min, 18min)");
  const r = run(["ask", f, "wait(2min, 18min)"]);
  assert.equal(r.status, 0);
  assert.match(r.out, /8\.2 min/);
});
const size = (name) => ((b) => [b.readUInt32BE(16), b.readUInt32BE(20)])(readFileSync(join(dir, name)));
test("the output file can be the last argument", () => {
  const f = file("last.exhibit", "circle(1)");
  assert.match(run(["draw", f, "last.png"]).out, /Drew last\.png, 960 by 540/);
  assert.equal(run(["page", f, "last.html"]).status, 0);
  assert.match(run(["draw", f]).out, /draw program\.exhibit picture\.png/);
});
test("several moments or settings on one sheet", () => {
  const f = file("sheet.exhibit", "k = 0..1\nt = 0..\ncircle(1 + k).at(t, 0)");
  assert.match(run(["draw", f, "s.png", "--at", "0,2,4,6"]).out, /0 s; 2 s; 4 s; 6 s/);
  assert.deepEqual(size("s.png"), [966, 584]);
  // Three pictures are placed in one row, without a gap.
  run(["draw", f, "s.png", "--at", "0,2,4", "--size", "200x100"]);
  assert.deepEqual(size("s.png"), [612, 122]);
  assert.match(run(["draw", f, "s.png", "--set", "k=0,1", "--at", "1,2,3", "--size", "200x100"]).out, /1 s, k at 0; 2 s, k at 0; 3 s, k at 0; 1 s, k at 1/);
  assert.deepEqual(size("s.png"), [612, 244]);
  assert.equal(run(["draw", f, "s.svg", "--at", "0,1"]).status, 2);
  assert.match(run(["draw", f, "s.png", "--at", "soon"]).out, /--at needs a number of seconds/);
});
test("a field runs without a browser, and later moments carry on from earlier ones", () => {
  const f = file("heat.exhibit", "heat(p) = flow (if |p| < 0.3 then 1 else 0) { heat' = lap(heat) / 100 }\npaint(p => rgb(heat(p), 0, 0))");
  const r = run(["check", f]);
  if (r.status) return assert.fail(r.out);
  assert.equal(run(["draw", f, "h.png", "--size", "96x96", "--at", "0"]).status, 0);
  assert.equal(run(["draw", f, "i.png", "--size", "96x96", "--at", "1"]).status, 0);
  assert.notDeepEqual(readFileSync(join(dir, "h.png")), readFileSync(join(dir, "i.png")));
});
test("a question about a point outside the picture gives an error with the limits", () => {
  const f = file("out.exhibit", "paint(p => rgb(|p|, 0, 0))");
  assert.match(run(["ask", f, "--pixel", "3,0"]).out, /\(3, 0\) is outside the picture\. It goes from -1\.78 to 1\.78 across and from -1 to 1 up/);
  assert.equal(run(["ask", f, "--pixel", "1.5,0"]).status, 0);
});
test("fonts: Greek is included, and missing characters are reported", () => {
  const f = file("greek.exhibit", '"θ, λ and Я" #coral');
  assert.doesNotMatch(run(["draw", f, "g.png"]).out, /no letter/);
  assert.match(run(["draw", file("kanji.exhibit", '"日"'), "g.png"]).out, /has no 日/);
  // A page contains the fonts, and the second font only if it is needed.
  run(["page", f, "g.html"]), run(["page", file("latin.exhibit", '"plain"'), "l.html"]);
  const faces = (name) => readFileSync(join(dir, name), "utf8").match(/@font-face/g).length;
  assert.deepEqual([faces("g.html"), faces("l.html")], [4, 1]);
});
test("draw a picture, at a moment, at a setting", () => {
  const f = file("d.exhibit", "w = 1..5\nsquare(w) #coral");
  assert.equal(run(["draw", f, "-o", "a.png", "--set", "w=1", "--size", "200x200"]).status, 0);
  assert.equal(run(["draw", f, "-o", "b.png", "--set", "w=5", "--size", "200x200"]).status, 0);
  const png = readFileSync(join(dir, "a.png"));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [200, 200]);
  assert.equal(run(["draw", f, "-o", "a.svg"]).status, 0);
  assert.match(readFileSync(join(dir, "a.svg"), "utf8"), /^<svg[\s\S]*<\/svg>\s*$/);
});
test("a program with a file of data", () => {
  file("planets.csv", "-- Mean radii\nname,radius (km),color\nVenus,6052,#sand\nEarth,6371,#blue\n");
  const a = file("planets.exhibit", 'planets = table("planets.csv")\nhalf(k) = planets[k].radius / 2\nfor k, p in planets\n  circle(p.radius).at(15000km * k, 0).ink(p.color)\nkeep max(planets.radius) == 6371km, "Earth is larger"');
  assert.match(run(["check", a]).stdout, /2 circles/);
  assert.match(run(["prove", a]).stdout, /^proved/);
  assert.equal(run(["draw", a, "planets.png"]).status, 0);
  assert.match(run(["ask", a, "half(2)"]).stdout, /= 6371 km \/ 2\n.*= 3186 km/);
  // A list of records is printed as a table, with the names of its parts above it.
  assert.match(run(["ask", a, "planets"]).stdout, /= name {3}radius {3}color\n {4}Venus {2}6052 km {2}#\w+\n {4}Earth {2}6371 km/);
  assert.match(run(["ask", a, "planets.where(p => p.radius > 6100km)"]).stdout, /Earth/);
  // Its page has the file in it.
  assert.equal(run(["page", a, "planets.html"]).status, 0);
  assert.match(readFileSync(join(dir, "planets.html"), "utf8"), /"texts":\{"planets\.csv":"-- Mean radii/);
  const r = run(["check", file("moons.exhibit", 'table("moons.csv")')]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /There is no file "moons\.csv"/);
});
test("a web page in one file", () => {
  const f = file("g.exhibit", "circle(1..3) #coral");
  assert.equal(run(["page", f, "-o", "g.html"]).status, 0);
  const html = readFileSync(join(dir, "g.html"), "utf8");
  assert.match(html, /circle\(1\.\.3\)/);
  assert.doesNotMatch(html, /(src|href)="(https?:)?\//);
});
test("a film is drawn with its sentences", () => {
  const f = file("film.exhibit", '-- counting\nn = 1..5 by 1\nfilm {\n  "Count up to {n}."\n  circle(n)\n  "All done."\n}');
  const svg = (...more) => (assert.equal(run(["draw", f, "f.svg", ...more]).status, 0), readFileSync(join(dir, "f.svg"), "utf8"));
  const words = (s) => [...s.matchAll(/<text[^>]*?(fill-opacity="([\d.]+)")?>([^<]*)<\/text>/g)].map((m) => [m[3], m[2] ?? "1"]);
  // The words that have been spoken are solid, and the others are faint.
  assert.deepEqual(words(svg("--at", "0.3")), [["Count", "1"], ["up", "0.34"], ["to", "0.34"], ["1.", "0.34"]]);
  assert.deepEqual(words(svg("--at", "1.9")).map(([w]) => w), ["Count", "up", "to", "5."]);
  assert.deepEqual(words(svg("--at", "0.3", "--wordless")), []);
  assert.equal(JSON.parse(run(["check", f, "--json"]).stdout).film.shots[0].says, "Count up to 5.");
  // As a page: with the program, without it, and for reading.
  const page = (...more) => (assert.equal(run(["page", f, "f.html", ...more]).status, 0), readFileSync(join(dir, "f.html"), "utf8").match(/<script type="text\/exhibit"[^>]*>/)[0]);
  assert.deepEqual([page(), page("--bare"), page("--scroll")].map((s) => s.match(/data-\w+/g).join()), ["data-code,data-fill", "data-fill", "data-code,data-scroll"]);
  const still = run(["page", file("still.exhibit", "circle(1)"), "s.html", "--scroll"]);
  assert.equal(still.status, 2);
  assert.match(still.out, /--scroll needs a film/);
  // On a dark background the ink is light by default.
  run(["page", f, "dark.html", "--paper", "#050507"]);
  assert.match(readFileSync(join(dir, "dark.html"), "utf8"), /background: #050507; color: #f5f1e8/);
});
test("a film keeps to the times of the recording next to it", () => {
  const f = file("film.exhibit", 'film {\n  "One two."\n  circle(1)\n  "Three."\n}'),
    start = () => JSON.parse(run(["check", f, "--json"]).stdout).film.shots.map((s) => s.start),
    voice = (...lines) => file("voice.json", JSON.stringify({ total: 9, lines, shots: [{ words: [[0.2, 0.5], [3, 3.4]], dur: 5 }, { words: [[0.1, 0.6]], dur: 4 }] })),
    alone = start();
  voice("One two.", "Three.");
  assert.deepEqual(start(), [0, 5]);
  // A recording of other words belongs to another film.
  voice("One two.", "Four.");
  assert.deepEqual(start(), alone);
  rmSync(join(dir, "voice.json"));
});
test("the sound of a film is as long as the film, and its score is for whoever records it", () => {
  const film = file("sound.exhibit", `film
  say "Gemma" as "Jemma"
  "Hello Gemma, this takes longer than six seconds to say, because the sentence goes on and on and on and on."
    circle(1)
    music("a slow piano", tempo: 72)
    sound(t => hiss(t, 600Hz, 300Hz) / 2) on "on … on"`),
    { seconds } = JSON.parse(run(["check", film, "--json"]).stdout).film;
  assert.ok(seconds > 7);
  const wav = JSON.parse(run(["draw", film, "sound.wav", "--json"]).stdout);
  assert.ok(Math.abs(wav.seconds - seconds) < 0.01, `${wav.seconds} of ${seconds}`);
  assert.ok(wav.reaches > 0.3);
  assert.equal(run(["score", film, "score.json"]).status, 0);
  const score = JSON.parse(readFileSync(join(dir, "score.json"), "utf8"));
  assert.equal(score.film, "sound");
  assert.deepEqual([score.lines.length, score.lines[0].say, score.music.length, score.effects.length], [1, { 1: { text: "Jemma," } }, 1, 1]);
  assert.match(run(["score", file("one.exhibit", "circle(1)")]).out, /Only a film has a score/);
  assert.match(run(["draw", file("quiet.exhibit", 'film { music("a piano") "One." circle(1) }'), "quiet.wav"]).out, /need recordings/);
});
test("the note of a claim is under the picture", () => {
  const svg = (keep) => (run(["draw", file("vow.exhibit", `w = 1..4\nsquare(w)\nkeep ${keep}, "as wide as it is high"`), "v.svg"]), readFileSync(join(dir, "v.svg"), "utf8"));
  assert.match(svg("square(w).width == w"), />✓ <[\s\S]*>As wide as it is high<[\s\S]*>for every w</);
  assert.match(svg("square(w).width < 3"), />✗ <[\s\S]*>As wide as it is high</);
});
test("draw warns about overlapping text", () => {
  const f = file("clash.exhibit", '"a long label".at(0, 0)\n"another one".at(0.2, 0)\ncircle(3).outline\n"far away".at(0, 2)');
  assert.match(run(["draw", f, "c.png"]).out, /Check the picture: "a long label" and "another one" overlap\.$/m);
  assert.deepEqual(JSON.parse(run(["draw", f, "c.png", "--json"]).stdout).troubles, ['"a long label" and "another one" overlap']);
  assert.match(run(["draw", f, "c.png", "--at", "0,1"]).out, /at 0 s, "a long label" and "another one" overlap; at 1 s,/);
  assert.doesNotMatch(run(["draw", file("clear.exhibit", '"one".above(circle(1))\ncircle(1)\n"two".below(circle(1))'), "c.png"]).out, /Check the picture/);
});
test("ask about a film at a time", () => {
  const f = file("two.exhibit", 'film\n  scene "One"\n    "One two three."\n  scene "Two"\n    "Four five six."'),
    at = (t) => +/= ([\d.]+)$/.exec(run(["ask", f, "progress", "--at", t]).out.trim())[1];
  const [a, b, c] = [at("0"), at("1"), at("2")];
  assert.ok(a === 0 && b > 0.1 && Math.abs(c - 2 * b) < 0.002, `${a}, ${b}, ${c}`);
});
test("ask about a program whose page is moved", () => {
  const f = file("frame.exhibit", "frame(100, 100, 5).at(0, 20)\nedge(k) = left + k\ncircle(3).at(edge(4), 0)");
  assert.match(run(["ask", f, "edge(4)"]).out, /^edge\(4\) = left \+ k\s+= left \+ 4\s+= -41/);
});
test("ask about colors, and about functions that return functions", () => {
  const f = file("hand.exhibit", "e(k) = flow (s: 1, i: 0) { s' = -k * s; i' = k * s }\nadd(a) = b => a + b\nc = mix(#red, #blue, 0.5)\ncircle(1)");
  assert.match(run(["ask", f, "add(3)(4)"]).out, /= 3 \+ 4\s+= 7/);
  assert.match(run(["ask", f, "e(1)(2).i"]).out, /= 0\.865/);
  assert.match(run(["ask", f, "c"]).out, /^c = mix\(#red, #blue, 0\.5\)\s+= #[0-9a-f]{6}/);
});
test("ask about a pixel of a field, and about one that has no value", () => {
  const heat = file("heat.exhibit", "heat(p) = flow (h: if |p| < 0.2 then 1 else 0) { h' = lap(h) / 50 }\nlook(p) = fire(heat(p).h)\npaint(look)");
  const [early, late] = ["0", "1"].map((t) => JSON.parse(run(["ask", heat, "--pixel", "0.4,0", "--at", t, "--json"]).stdout));
  assert.ok(early.ok && late.ok && late.color[0] > early.color[0] + 0.1, `${early.color} ${late.color}`);
  const root = file("root.exhibit", "paint(p => if p.x > 0 then #coral else #white * √(p.x))");
  assert.match(run(["ask", root, "--pixel", "-0.5,0"]).out, /^The point \(-0\.5, 0\) is black, because its color has no value\./);
  assert.equal(JSON.parse(run(["ask", root, "--pixel", "-0.5,0", "--json"]).stdout).color, null);
});
test("ask leaves out what is only the page around the answer", () => {
  const page = file("page.exhibit", 'frame(1080, 1350, 60)\ntotal = 3 + 4\n"the total".at(left, top)\ncircle(total)');
  assert.match(run(["ask", page, "total"]).out, /3 \+ 4/);
});
test("draw says when a part of the picture has no place", () => {
  const f = file("far.exhibit", "far = 1/0\ndot((far, 0))\ncircle(1)");
  const { out } = run(["draw", f, "far.svg"]);
  assert.match(out, /Check the picture: .*has an infinite or undefined coordinate, so that part isn't drawn/);
  assert.doesNotMatch(readFileSync(join(dir, "far.svg"), "utf8"), /NaN|Infinity/);
});
test("words", () => {
  assert.match(run(["words"]).out, /circle\(r\)/);
  assert.match(run(["words", "noise"]).out, /smooth random value/);
});
test("an unknown command", () => {
  const r = run(["frobnicate"]);
  assert.equal(r.status, 2);
  assert.match(r.out, /no command called frobnicate/);
});
const ffmpeg = (() => {
  try {
    return !!execFileSync("ffmpeg", ["-version"], { stdio: "pipe" });
  } catch {
    return false;
  }
})();
test("a video", { skip: !ffmpeg && "ffmpeg is not installed" }, () => {
  const f = file("v.exhibit", "square(1).spin(0..90°)");
  for (const kind of ["mp4", "gif", "webm"]) {
    const r = run(["draw", f, "-o", "v." + kind, "--for", "0.5", "--fps", "10", "--size", "160x120"]);
    assert.equal(r.status, 0, r.out);
    assert.ok(readFileSync(join(dir, "v." + kind)).length > 500);
  }
});
test("mix puts a film together from a list of recordings", { skip: spawnSync("ffmpeg", ["-version"]).error && "needs ffmpeg" }, () => {
  file("short.exhibit", `film
  "One two."
    circle(1)
    sound("a bell") on "two"`);
  // Two words and a bell, as tones
  const tones = (name, spans, long) => {
    const y = new Float32Array(long * 48000);
    for (const [from, to, hz] of spans) for (let i = Math.round(from * 48000); i < to * 48000; i++) y[i] = 0.2 * Math.sin((2 * Math.PI * hz * i) / 48000);
    writeFileSync(join(dir, name), wav([y, y]));
  };
  tones("words.wav", [[0.2, 0.5, 400], [0.6, 0.9, 500]], 1.2);
  tones("bell.wav", [[0, 0.3, 2000]], 0.5);
  const voice = file("voice.list.json", JSON.stringify({ voice: "Ann", recordings: [{ file: "words.wav", lines: [0, 0], words: [["One", 0.2, 0.5], ["two.", 0.6, 0.9]] }] })),
    bell = file("bell.list.json", JSON.stringify({ recordings: [{ file: "bell.wav", about: "a bell" }] })),
    r = run(["mix", "short.exhibit", voice, bell, "short.wav"]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /Wrote short\.wav, 2\.0 s, and when each word is said to short\.json\./);
  const times = JSON.parse(readFileSync(join(dir, "short.json"), "utf8"));
  assert.deepEqual([times.voice, times.mixed, times.lines], ["Ann", true, ["One two."]]);
  assert.deepEqual(times.shots[0].words, [[0.125, 0.425], [0.525, 0.825]]);
  assert.equal(readFileSync(join(dir, "short.wav")).toString("latin1", 0, 4), "RIFF");
  const fails = (...args) => ((x) => [x.status, x.stderr.trim()])(run(["mix", ...args]));
  assert.deepEqual(fails("short.exhibit", voice, bell), [2, "Say where to put the sound: mix film.exhibit voice.json music.json film.wav"]);
  assert.match(fails("short.exhibit", voice, "short.wav")[1], /^There is no recording of the sound "a bell"/);
  assert.equal(run(["mix", "short.exhibit", voice, "alone.wav", "--without", "sounds"]).status, 0);
  assert.deepEqual(fails("short.exhibit", voice, "alone.wav", "--without", "words"), [2, "--without needs voice, music or sounds."]);
  assert.match(fails("short.exhibit", "short.json", "other.wav")[1], /short\.json isn't a list of recordings/);
  assert.match(fails("short.exhibit", voice, bell, "bell.list.wav")[1], /would be written over bell\.list\.json/);
  assert.match(fails("one.exhibit", voice, "one.wav")[1], /Only a film has a mix/);
});
