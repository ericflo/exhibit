#!/usr/bin/env node
// Exhibit for Node. As a module, it is the language as a library. As a command, it checks programs, proves
// claims, explains values and draws pictures.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import { compile, Fault } from "../lang/program.js";
import { prove } from "../lang/prove.js";
import { ask, pictured } from "../lang/ask.js";
import { flatten, moved, undo } from "../lang/run.js";
import { aloud } from "../lang/film.js";
import { COLORS, SECTIONS } from "../lang/std.js";
import { lens as aim } from "../stage/ray.js";
import { missing } from "./canvas.js";
import { faceFile } from "./faces.js";
import { mix, read, write } from "./mix.js";
import { page as build } from "../embed/page.js";
import { Files, texts } from "./photos.js";
import { gaps, picture, sheet } from "./picture.js";
import { Svg } from "./svg.js";
import { png } from "./png.js";
import { score, scoreText } from "./score.js";
import { RATE, listen, wav } from "./sound.js";
import { callText, explainText, plain } from "./tell.js";
/* global PACKED */

const HELP = `Exhibit, a programming language for interactive explanations.

  node exhibit.mjs check FILE…             check programs and list what is in them
  node exhibit.mjs prove FILE…             check their claims (the keep lines)
  node exhibit.mjs ask FILE "f(3, 4)"      show how a value is computed
  node exhibit.mjs ask FILE --pixel X,Y    show how the color of a point is computed
  node exhibit.mjs draw FILE OUT.png       draw a picture (.svg works too, and .mp4 or .gif with ffmpeg)
  node exhibit.mjs draw FILE OUT.wav       write the sound to a file
  node exhibit.mjs page FILE OUT.html      make a web page that works offline
  node exhibit.mjs score FILE [OUT.json]   write down what a film sounds like, for whoever records it
  node exhibit.mjs mix FILE LIST… OUT.wav  put the sound of a film together from lists of recordings
  node exhibit.mjs words [NAME]            describe the library, or one name in it

FILE can be - to read from standard input. If there is a voice.json next to a film, with the time of
each word in its recording, the film keeps to these times.

  --at SECONDS       how long the program has been running (default 2, or 0 for a sound or a question)
  --at 0,2,4,6       several moments, side by side in one picture
  --set NAME=K       where a dial is, from 0 (its start) to 1 (its end). Can be repeated
  --set NAME=0,.5,1  several positions, side by side in one picture
  --size WxH         size in pixels (default 960x540, or the size of the program's frame)
  --paper COLOR      background color, like coral or #ff6a4a (default white)
  --ink COLOR        color of whatever has no color of its own
  --mouse X,Y        where the pointer is
  --for SECONDS      length of a video or a sound (a film has its own length)
  --fps N            frames per second of a video (default 30, or 20 for .gif)
  --wordless         leave a film's sentences out of the picture
  --bare             for page: leave out the program
  --without PART     for mix: leave out the voice, the music or the sounds. Can be repeated
  --scroll           for page: show a film as an article that plays as it is scrolled
  --json             print the answer as JSON

Exit status: 0 for success, 1 for an error in the program or a false claim, 2 for a wrong
command, 3 for a bug in Exhibit.`;

export { compile, prove, ask, picture, sheet, png, Svg, Fault, explainText, callText, SECTIONS };

const place = (src, i) => {
  const before = src.slice(0, i);
  return { line: before.split("\n").length, column: i - before.lastIndexOf("\n") };
};
// A fault as data: what is wrong, where, and the hint.
export function faultJson(e, src) {
  const [a, b] = e.span || [0, 0];
  return { ok: false, message: plain(e.message), hint: plain(e.hint) || null, ...place(src, a), length: Math.max(1, b - a), code: src.slice(a, b) || null };
}
function faultText(e, src, file) {
  const f = faultJson(e, src);
  const out = [`${file}:${f.line}:${f.column}  ${f.message}`];
  if (e.span) {
    const line = src.split("\n")[f.line - 1] ?? "";
    const n = String(f.line);
    out.push(`  ${n} | ${line}`, `  ${" ".repeat(n.length)} | ${" ".repeat(f.column - 1)}${"^".repeat(Math.max(1, Math.min(f.length, line.length - f.column + 1)))}`);
  }
  if (f.hint) out.push(`  ${f.hint}`);
  return out.join("\n");
}
const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// The contents of a program that compiles.
export function summary(program, src) {
  const marks = {};
  for (const m of flatten(program.frame())) {
    const k = m.m === "gpu" ? (m.cam ? "view" : "paint") : m.m;
    marks[k] = (marks[k] || 0) + 1;
  }
  const dials = [...program.dials.values()].map((d) => ({ name: d.name || null, code: src.slice(...d.span).replace(/^= */, "").replace(/\s*\n\s*/g, " "), unit: d.unit || null, ...place(src, d.span[0]) }));
  const film = program.film && { seconds: +program.film.plan.total.toFixed(2), shots: program.film.plan.shots.map((s, i) => ({ start: +s.start.toFixed(2), seconds: +s.dur.toFixed(2), says: s.words.length ? aloud(program, i) : null })) };
  return { ok: true, lines: src.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).length, marks, dials, keeps: program.keeps.size, ...(film ? { film } : {}) };
}
export function proofs(program, src) {
  return [...prove(program)].map(([id, r]) => {
    const k = program.keeps.get(id);
    return { status: r.status, says: plain(r.say), code: src.slice(...k.span), ...place(src, k.span[0]), ...(r.count ? { [r.how === "running" ? "seconds" : "settings"]: Math.round(r.count) } : {}) };
  });
}

// ------------------------------------------------------------------ the command
class Usage extends Error {}
function options(argv) {
  const o = { _: [], set: {} };
  const need = (i) => argv[i + 1] ?? (() => { throw new Usage(`${argv[i]} needs a value after it.`); })();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-o" || a === "--out") o.out = need(i++);
    else if (a === "--json") o.json = true;
    else if (a === "--scroll") o.scroll = true;
    else if (a === "--wordless") o.wordless = true;
    else if (a === "--bare") o.bare = true;
    else if (a === "--set") {
      const [k, v] = need(i++).split("=");
      o.set[k] = numbers(v, `Write it as --set ${k || "name"}=0.5, where 0 is the start of the dial and 1 its end.`);
    } else if (a === "--size") {
      o.size = pair(need(i++), a);
      if (!o.size.every((x) => x >= 1 && Number.isInteger(x))) throw new Usage("--size needs two whole numbers above 0, like 960x540.");
    } else if (a === "--for" || a === "--fps") {
      const x = +need(i++);
      if (!(x > 0 && x < Infinity)) throw new Usage(`${a} needs a number above 0, like ${a === "--for" ? "10 for ten seconds" : 30}.`);
      o[a.slice(2)] = x;
    } else if (a === "--paper" || a === "--ink") {
      const c = COLORS(need(i++).replace(/^#/, ""));
      if (!Array.isArray(c)) throw new Usage(`${a} needs a color, like coral or #ff6a4a.`);
      o[a.slice(2)] = "#" + c.map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
    } else if (a === "--without") {
      const part = need(i++);
      if (!/^(voice|music|sounds)$/.test(part)) throw new Usage("--without needs voice, music or sounds.");
      (o.without ??= []).push(part);
    } else if (/^--(at|pixel|mouse)$/.test(a)) o[a.slice(2)] = need(i++);
    else if (a.startsWith("--")) throw new Usage(`Unknown option ${a}.`);
    else o._.push(a);
  }
  // The output file can also be the last argument.
  if (!o.out && /^(draw|page|score|mix)$/.test(o._[0]) && o._.length > 2) o.out = o._.pop();
  return o;
}
function numbers(s, help) {
  const all = String(s ?? "").split(",").map(Number);
  if (!s || !all.every((x) => x >= 0)) throw new Usage(help);
  return all;
}
const moments = (o, otherwise) => numbers(o.at ?? String(otherwise), "--at needs a number of seconds, or a few of them like 0,2,4.");
// The first value of each option, for commands that only draw one picture.
const settings = (o) => Object.fromEntries(Object.entries(o.set).map(([k, v]) => [k, v[0]]));
const pair = (s, what) => {
  const m = s.split(/[x,]/).map(Number);
  if (m.length !== 2 || m.some((x) => !isFinite(x))) throw new Usage(`${what} needs two numbers, like ${what === "--size" ? "960x540" : "0.2,0.5"}.`);
  return m;
};
const colored = (c) => (c.every(Number.isFinite) ? `rgb(${c.map((x) => +x.toFixed(3)).join(", ")})` : "undefined");
const print = (o, json, text) => (!o.json ? console.log(text) : o.all ? o.all.push({ file: o.file, ...json }) : console.log(JSON.stringify(json, null, 2)));
// What the program used that isn't available here.
const boxes = () => (missing.size ? `\nThe built-in font has no ${[...missing].join(" ")}, so a box is drawn instead. In a browser another font is used.` : "");

// Problems with the text in a picture, for a caller that can't look at it.
const grumble = (all) => (all?.length ? `\nCheck the picture: ${plain(all.slice(0, 4).join("; "))}${all.length > 4 ? `; and ${all.length - 4} more like that` : ""}.` : "");

// A program from a folder, in which the files are that it reads, and the recording of a film. One with other words isn't used.
const inFolder = (src, folder) => {
  const program = compile(src, { files: texts(folder) }),
    voice = join(folder, "voice.json");
  program.R.photos = new Files(folder);
  if (program.film && existsSync(voice)) program.film.voice = JSON.parse(readFileSync(voice, "utf8"));
  return program;
};
const load = (src, file) => inFolder(src, file === "program" ? "." : dirname(file));
// The size of a picture in pixels. A program with a frame has the shape of the frame, and its size too if that could be in
// pixels.
const sized = (program, o, many) => {
  if (o.size) return o.size;
  program.frame();
  const [w, h] = program.R.sheet ?? [960, 540],
    long = Math.max(w, h),
    k = many ? 480 / long : long >= 400 && long <= 4096 ? 1 : 960 / long;
  return [w, h].map((x) => Math.max(1, Math.round(x * k)));
};
// The pictures from files that a program asks for only when it shows them. On a page they can come too late.
function tardy(program) {
  const { R } = program,
    { all } = R.photos;
  R.clock = 0;
  program.frame();
  const known = new Set([...program.images, ...all.keys()]),
    long = program.film?.plan.total ?? 20;
  for (let i = 1; i < 60; i++) (R.clock = (long * i) / 60), program.frame();
  return [...all.keys()].filter((name) => !known.has(name));
}
// What a page needs besides the program: the typefaces, the pictures from files as text, and the other files
function carried(program, src, folder) {
  const names = new Set(program.images);
  if (/\bimage\(/.test(src)) {
    // Names that are computed are found by running the program.
    for (let t = 0; t <= (program.film?.plan.total ?? 6); t += 0.25) (program.R.clock = t), program.frame();
    for (const [name, photo] of program.R.photos?.all ?? []) if (photo) names.add(name);
  }
  const files = {},
    far = (name) => /^(?:https?:)?\/\//.test(name);
  for (const name of names) {
    if (far(name)) continue;
    const kind = name.split(".").pop().toLowerCase().replace("jpg", "jpeg").replace("svg", "svg+xml");
    files[name] = `data:image/${kind};base64,${readFileSync(resolve(folder, name)).toString("base64")}`;
  }
  return { files, texts: Object.fromEntries(program.texts.filter((f) => !far(f)).map((f) => [f, program.files(f)])), faces: Object.fromEntries(program.faces.map((id) => [id, faceFile(id).toString("base64")])) };
}
const commands = {
  check(o, src, file) {
    const program = load(src, file);
    const s = summary(program, src);
    const bits = [count(s.lines, "line"), ...Object.entries(s.marks).map(([k, n]) => count(n, k))];
    const more = s.dials.map((d) => `  dial    ${d.name ? d.name + " = " : ""}${d.code}   (line ${d.line})`);
    if (s.keeps) more.push(`  ${count(s.keeps, "claim")}. Use prove to check ${s.keeps === 1 ? "it" : "them"}.`);
    const none = gaps(program);
    if (none) {
      s.blank = none;
      more.push(`  ${none.share > 0.995 ? "All pixels are" : `${+(100 * none.share).toFixed(1)}% of the pixels are`} black because their color has no value, for example at (${none.example.join(", ")}).`);
    }
    const late = /\bimage\(/.test(src) ? tardy(program) : [];
    if (late.length) {
      s.late = late;
      more.push(`  A page loads some images only when they are shown, for example “${late[0]}”, and then they can come too late. Images in a list, such as [image("step{k}.png", 4) for k in 1..9], are loaded at the start.`);
    }
    if (s.film) more.push(`  a film of ${s.film.seconds} s`, ...s.film.shots.map((x) => `  ${String(x.start.toFixed(1)).padStart(6)} s  ${x.says ?? "(silence)"}`));
    print(o, s, [`${file}: no errors. ${bits.join(", ")}.`, ...more].join("\n"));
  },
  prove(o, src, file) {
    const program = load(src, file);
    program.frame();
    const t = performance.now();
    const all = proofs(program, src);
    const ms = performance.now() - t;
    const wide = Math.max(0, ...all.map((p) => p.code.length)),
      tall = all.some((p) => p.code.includes("\n")),
      left = " ".repeat(8);
    // If a claim has several lines, what was found out about each of them is below it.
    const row = ({ status, code, says }) => {
      const found = says.replace(/^proved:? /, "");
      return status.padEnd(8) + (tall ? code.replaceAll("\n", "\n" + left) + (found === "proved" ? "" : `\n${left}${found}`) : `${code.padEnd(wide)}   ${found}`);
    };
    print(o, { ok: all.every((p) => p.status !== "broken"), ms: +ms.toFixed(2), claims: all }, all.length ? all.map(row).join("\n") : "This program has no claims. Add one with keep.");
    if (all.some((p) => p.status === "broken")) process.exitCode = 1;
  },
  ask(o, src, file) {
    if (o.pixel) {
      const program = load(src, file);
      const [w, h] = sized(program, o);
      const read = picture(program, { width: w, height: h, at: moments(o, 2)[0], set: settings(o), dry: "fields" });
      program.R.aspect = w / h;
      const mark = flatten(program.frame()).find((m) => m.m === "gpu");
      if (!mark) throw new Fault("Only a paint or a view has pixels to ask about.", null, "For anything else, ask about a call: ask FILE \"f(3)\"");
      const at = pair(o.pixel, "--pixel"),
        edge = [w, h].map((x) => x / Math.min(w, h));
      if (at.some((x, i) => Math.abs(x) > edge[i])) throw new Usage(`(${at.join(", ")}) is outside the picture. It goes from -${+edge[0].toFixed(2)} to ${+edge[0].toFixed(2)} across and from -${+edge[1].toFixed(2)} to ${+edge[1].toFixed(2)} up.`);
      const p = moved(undo(mark.move), at);
      const args = mark.cam ? [mark.cam.from, aim(mark.cam.from, mark.cam.to, mark.cam.zoom, w, h).look((w + p[0] * Math.min(w, h)) / 2, (h - p[1] * Math.min(w, h)) / 2)] : [p];
      const a = ask(program, mark.i, args, read);
      if (!a) throw new Fault("Can’t trace this pixel back.");
      const notes = a.lens.map((l) => ({ code: src.slice(...l.span).replace(/\s+/g, " "), worth: l.count ? (l.stop ? "stopped here" : l.count === 1 ? "happened once" : `happened ${l.count} times`) : l.color ? colored(l.color) : plain(l.text), ...place(src, l.span[0]) }));
      const rgb = a.result.slice(0, 3).map((x) => +x.toFixed(3)),
        none = !rgb.every(Number.isFinite);
      const wide = Math.min(64, Math.max(...notes.map((n) => n.code.length), 0));
      print(o, { ok: true, pixel: p, color: none ? null : rgb, lines: notes }, [none ? `The point (${p.join(", ")}) is black, because its color has no value.` : `The point (${p.join(", ")}) is ${colored(rgb)}.`, ...notes.map((n) => `  ${String(n.line).padStart(3)}  ${n.code.padEnd(wide)}   ${n.worth}`)].join("\n"));
      return;
    }
    const q = o._[2]?.replace(/\?\s*$/, "").trim();
    let text = src,
      name = "",
      plainly = false;
    if (q) {
      // Replace the pictures by a question about this call. A film stays, because its words move the dials.
      const { ast } = load(src, file);
      const def = ast.defs.find((d) => d.name === q);
      if (def?.params) throw new Usage(`${q} is a function. Ask about a call of it, like ${q}(${def.params.map(() => "…").join(", ")}).`);
      // The explanation of a name is the explanation of its value. A dial or a flow has no steps to show, only a value.
      const root = (n) => (n.k === "tint" || (n.k === "dot" && n.name === "speed") ? root(n.a) : n);
      plainly = !!def && /^(num|range|flow)$/.test(root(def.a).k);
      const value = def && !plainly ? src.slice(def.a.s, def.a.e) : q,
        what = value.includes("\n") ? `{${value}\n}` : value; // in parentheses, only braces make a block
      if (def) name = def.name + " = ";
      for (const n of pictured(ast)) if (n.k !== "film") text = text.slice(0, n.s) + src.slice(n.s, n.e).replace(/[^\n]/g, " ") + text.slice(n.e);
      text = `${text.trimEnd()}\n`;
      o.asked = { from: text.length, what };
      text += plainly ? `"{${what}}"` : `(${what})?`;
    }
    const program = load(text, file);
    picture(program, { width: 32, height: 18, at: moments(o, 0)[0], set: settings(o), dry: true });
    const shown = flatten(program.frame());
    if (plainly) return print(o, { ok: true, question: q, explanation: [name + shown.at(-1).s] }, name + shown.at(-1).s);
    const why = program.compiler.whys?.at(-1);
    if (why == null) throw new Usage('Say what to ask about: ask FILE "f(3, 4)"');
    const { trace } = program.R.cache.get("why" + why).told;
    const lines = explainText(trace, program).map(plain);
    if (name) lines[0] = name + lines[0];
    print(o, { ok: true, question: q || null, explanation: lines }, lines.join("\n"));
  },
  draw(o, src, file) {
    if (!o.out) throw new Usage("Say where to put the picture: draw program.exhibit picture.png");
    const kind = o.out.split(".").pop().toLowerCase();
    const program = load(src, file);
    const at = moments(o, kind === "wav" ? 0 : 2),
      set = settings(o);
    const many = at.length > 1 || Object.values(o.set).some((v) => v.length > 1);
    const [width, height] = sized(program, o, many);
    const look = { width, height, at: at[0], set, paper: o.paper, ink: o.ink, mouse: o.mouse && pair(o.mouse, "--mouse"), words: !o.wordless };
    if (many) {
      if (kind !== "png") throw new Usage(`Several pictures side by side can only be a .png, not a .${kind}.`);
      const { canvas, cells, troubles } = sheet(() => load(src, file), at, o.set, look);
      writeFileSync(o.out, png(canvas.width, canvas.height, canvas.bytes()));
      print(o, { ok: true, file: o.out, width: canvas.width, height: canvas.height, cells, troubles: troubles.map(plain) }, `Drew ${o.out}, ${canvas.width} by ${canvas.height}: ${cells.join("; ")}.${grumble(troubles)}${boxes()}`);
    } else if (kind === "svg" || kind === "png") {
      const { canvas, troubles } = picture(program, { ...look, svg: kind === "svg" });
      writeFileSync(o.out, kind === "svg" ? String(canvas) : png(width, height, canvas.bytes()));
      print(o, { ok: true, file: o.out, width, height, troubles: troubles.map(plain) }, `Drew ${o.out}, ${width} by ${height}.${grumble(troubles)}${kind === "svg" ? "" : boxes()}`);
    } else if (kind === "wav") {
      if (!program.hears) throw new Fault("This program has no sound of its own.", null, program.film ? "Its voice and the sounds that it describes need recordings. To list them: exhibit score film.exhibit" : "Add some with sound(t => sin(τ * 440Hz * t)).");
      const from = at[0];
      picture(program, { ...look, at: from, dry: true });
      const long = o.for ?? (program.film ? program.film.plan.total - from : 6);
      const { ears, peak, loud } = listen(program, long, from);
      writeFileSync(o.out, wav(ears));
      const reach = +peak.toFixed(3);
      print(o, { ok: true, file: o.out, seconds: long, reaches: reach, loudness: +loud.toFixed(3) }, `Wrote ${o.out}: ${long.toFixed(1)} s. It reaches ${reach}${peak > 1 ? `, and anything above 1 is compressed. To avoid that, divide by ${Math.ceil(peak * 10) / 10}` : ""}.`);
    } else if (kind === "mp4" || kind === "gif" || kind === "webm") {
      if (spawnSync("ffmpeg", ["-version"]).error) throw new Usage("Making a video needs ffmpeg, which isn’t installed.");
      program.frame();
      const long = o.for ?? program.film?.plan.total ?? 6,
        fps = o.fps ?? (kind === "gif" ? 20 : 30);
      const size = `${width & ~1}x${height & ~1}`;
      // The sound is computed by a second copy of the program, because it runs ahead of the picture.
      let sound = null;
      if (program.hears && kind !== "gif") {
        const twin = load(src, file);
        picture(twin, { ...look, at: 0, dry: true });
        const { ears } = listen(twin, long);
        sound = new Float32Array(ears[0].length * 2);
        ears.forEach((e, j) => e.forEach((v, i) => (sound[2 * i + j] = v)));
      }
      const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", String(fps), "-i", "-", ...(sound ? ["-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", "pipe:3"] : []), ...(kind === "gif" ? ["-vf", "split[a][b];[a]palettegen[p];[b][p]paletteuse"] : ["-pix_fmt", "yuv420p", "-s", size]), o.out], { stdio: ["pipe", "inherit", "inherit", ...(sound ? ["pipe"] : [])] });
      if (sound) ff.stdio[3].on("error", () => {}), ff.stdio[3].end(Buffer.from(sound.buffer));
      const roll = picture(program, { ...look, at: 0, film: true });
      return (async () => {
        const n = Math.round(long * fps);
        for (let i = 0; i < n; i++) {
          const { canvas } = roll(i / fps);
          if (!ff.stdin.write(canvas.bytes())) await new Promise((r) => ff.stdin.once("drain", r));
        }
        ff.stdin.end();
        const code = await new Promise((r) => ff.on("close", r));
        if (code) throw new Usage("ffmpeg could not finish the video.");
        print(o, { ok: true, file: o.out, width, height, seconds: long, frames: n }, `Drew ${o.out}: ${long.toFixed(1)} s, ${n} frames${sound ? ", with sound" : ""}.`);
      })();
    } else throw new Usage(`Can’t draw a .${kind} file. These work: .png, .svg, .mp4, .webm, .gif and .wav.`);
  },
  page(o, src, file) {
    if (!o.out) throw new Usage("Say where to put the page: page program.exhibit page.html");
    const program = load(src, file);
    program.frame();
    if (o.scroll && !program.film) throw new Usage("--scroll needs a film, and this program has none.");
    const title = /^--\s*(.+)/.exec(src)?.[1] || "Exhibit";
    writeFileSync(o.out, page(src, { title, paper: o.paper, ink: o.ink, scroll: o.scroll, bare: o.bare, folder: file === "program" ? "." : dirname(file) }));
    print(o, { ok: true, file: o.out }, `Wrote ${o.out}. It works offline.`);
  },
  score(o, src, file) {
    const program = load(src, file);
    if (!program.film) throw new Usage("Only a film has a score.");
    const folder = resolve(file).split(/[\\/]/),
      text = scoreText(score(program, file === "program" ? null : folder.at(-1).startsWith("film.") ? folder.at(-2) : folder.at(-1).replace(/\.\w+$/, "")));
    if (!o.out) return console.log(text);
    writeFileSync(o.out, text + "\n");
    print(o, { ok: true, file: o.out }, `Wrote ${o.out}.`);
  },
  // Each list says what is in the recordings that lie beside it, see mix.js.
  mix(o, src, file) {
    const names = o._.slice(2),
      like = "mix film.exhibit voice.json music.json film.wav";
    if (!o.out || /\.json$/i.test(o.out)) throw new Usage(`Say where to put the sound: ${like}`);
    if (!names.length) throw new Usage(`Give at least one list of recordings: ${like}`);
    const lists = names.map((name) => {
        if (!existsSync(name)) throw new Usage(`Can’t read ${name}.`);
        try {
          const { voice, recordings } = JSON.parse(readFileSync(name, "utf8"));
          return { voice, recordings: recordings.map((r) => ({ ...r, path: resolve(dirname(name), r.file) })) };
        } catch {
          throw new Usage(`${name} isn’t a list of recordings. It looks like this: { "voice": "…", "recordings": [{ "file": "…", … }, …] }`);
        }
      }),
      times = o.out.replace(/\.\w+$/, "") + ".json";
    if ([file, ...names].some((name) => resolve(name) === resolve(times))) throw new Usage(`The times of the words would be written over ${times}. Give the sound another name.`);
    const program = load(src, file);
    if (!program.film) throw new Usage("Only a film has a mix.");
    let made;
    try {
      made = mix(program, lists, (r, ears, pitch) => read(r.path, ears, pitch), o.without);
      write(o.out, made.ears);
    } catch (e) {
      // A list that doesn’t fit the film isn’t a mistake in the program.
      if (e instanceof Fault && !e.span) throw new Usage([e.message, e.hint].filter(Boolean).join("\n  "));
      throw e;
    }
    const { voice, seconds, notes } = made;
    writeFileSync(times, JSON.stringify(voice) + "\n");
    print(o, { ok: true, file: o.out, times, seconds, notes }, [`Wrote ${o.out}, ${seconds.toFixed(1)} s, and when each word is said to ${times}.`, ...notes].join("\n"));
  },
  words(o) {
    const q = o._[1];
    const all = SECTIONS.map((s) => ({ title: s.title, about: plain(s.about), items: s.items.map((i) => ({ use: i.show || i.sig, does: plain(i.doc), ...(i.eg ? { example: i.eg } : {}) })) }));
    if (!q) return print(o, all, all.map((s) => [`${s.title}. ${s.about}`, ...s.items.map((i) => `  ${i.use.padEnd(34)} ${i.does}`)].join("\n")).join("\n\n"));
    const hit = all.flatMap((s) => s.items).filter((i) => new RegExp(`(^|\\W)${q.replace(/\W/g, "\\$&")}(\\W|$)`).test(i.use));
    if (!hit.length) throw new Usage(`There is nothing called ${q} in the library. Run words without a name to list it all.`);
    print(o, hit, hit.map((i) => `${i.use}\n  ${i.does}${i.example ? `\n  ${i.example}` : ""}`).join("\n"));
  },
};
// folder: where the pictures are that the program reads from files
export function page(src, { folder = ".", ...look } = {}) {
  let parts = {};
  try {
    const program = inFolder(src, folder);
    program.frame();
    parts = carried(program, src, folder);
  } catch (e) {
    // The page of a program with a mistake shows the message.
    if (!(e instanceof Fault)) throw e;
  }
  return build(src, { ...look, ...parts, runtime: inflateRawSync(Buffer.from(PACKED.runtime, "base64")).toString(), fonts: PACKED });
}
// What the other commands take besides options. check and prove take any number of programs.
const TAKES = {
  ask: [2, "one program and one question in quotes"],
  draw: [1, "one program and one file for the picture"],
  page: [1, "one program and one file for the page"],
  score: [1, "one film and one file for the score"],
  words: [1, "one name"],
};
export async function main(argv) {
  const [name] = argv;
  if (!name || name === "help" || name === "--help" || name === "-h") return void console.log(HELP);
  let o = { json: argv.includes("--json") };
  const wrong = (status, json, text) => {
    if (o.json) print(o, { ok: false, ...json });
    else console.error(text);
    process.exitCode = Math.max(process.exitCode ?? 0, status);
  };
  const report = (e, src, file) => {
    if (e instanceof Fault) {
      // A mistake in the question that was asked isn't in the program.
      if (o.asked && e.span?.[0] >= o.asked.from) {
        e.span = e.span.map((x) => Math.max(0, Math.min(o.asked.what.length, x - o.asked.from - 1)));
        [src, file] = [o.asked.what, "your question"];
      }
      wrong(1, faultJson(e, src), faultText(e, src, file));
    } else if (e instanceof Usage) wrong(2, { message: plain(e.message) }, plain(e.message));
    else {
      // Anything that isn't a Fault is a bug in Exhibit, and the message says so.
      const message = `Exhibit crashed. This is a bug in Exhibit, not in your program. (${e.name}: ${e.message})`;
      wrong(3, { bug: true, message }, message);
    }
  };
  let files = [];
  try {
    if (!Object.hasOwn(commands, name)) throw new Usage(`There is no command called ${name}. Run exhibit.mjs without arguments to see the commands.`);
    o = options(argv);
    files = o._.slice(1);
    const [most, what] = TAKES[name] ?? [Infinity];
    if (files.length > most) throw new Usage(`${name} takes ${what}, and “${files[most]}” is one too many.`);
    if (name === "words") return commands.words(o);
    if (!files.length) throw new Usage("Give the name of a program, or - to read from standard input.");
    if (name === "ask" || name === "mix") files.length = 1;
  } catch (e) {
    return report(e);
  }
  if (files.length > 1) o.all = [];
  for (let file of files) {
    let src = "";
    o.file = file;
    try {
      try {
        src = readFileSync(file === "-" ? 0 : file, "utf8").replace(/\r\n?/g, "\n").trimEnd();
      } catch {
        throw new Usage(`Can’t read ${file}.`);
      }
      if (file === "-") file = "program";
      await commands[name](o, src, file);
    } catch (e) {
      report(e, src, file);
    }
  }
  if (o.all && o.json) console.log(JSON.stringify(o.all, null, 2));
}
const here = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(here)) {
  // The reader can close the pipe early, as head does.
  process.stdout.on("error", (e) => process.exit(e.code === "EPIPE" ? 0 : 3));
  await main(process.argv.slice(2));
}
