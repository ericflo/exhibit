// Builds the site in dist/. The pages are written here, from the same program files that run on them.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { build } from "esbuild";
import { compile, pack } from "./src/lang/program.js";
import { rare } from "./src/embed/page.js";
import { wallCss } from "./src/site/walls.js";
import { home } from "./src/site/home.js";
import { play } from "./src/site/play.js";
import { language } from "./src/site/language.js";
import { agents } from "./src/site/agents.js";
import { learn } from "./src/site/learn.js";
import { film, films, gallery } from "./src/site/movie.js";
import { llms } from "./src/site/llms.js";
import { footer } from "./src/site/rooms.js";
import { REPO } from "./src/site/catalog.js";

const out = "dist/";
// The address of the site. Search engines and other sites use it.
const SITE = "https://exhibitlang.com/";
// The characters that the two main fonts lack, as listed in site.css.
const lacks = (font) => new RegExp(`${font}\\.woff2.*unicode-range: ([^;]+);`).exec(readFileSync("src/site/site.css", "utf8"))[1],
  range = lacks("more-500");
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync("src/fonts", out + "fonts", { recursive: true });
cpSync("src/site/icon.svg", out + "icon.svg");
cpSync("src/site/card.png", out + "card.png");
cpSync("src/site/pi.txt", out + "pi.txt"); // for an example in the word list
cpSync("programs", out + "programs", { recursive: true });
// The programs on these pages look for their data at the top of the site.
const data = readdirSync("programs").filter((f) => f.endsWith(".csv"));
for (const f of data) cpSync("programs/" + f, out + f);
// The films. Their sound isn't in the repository (see films/README.md), and without it the browser reads the text.
const mute = [];
for (const { id, sound, voices = {} } of films) {
  cpSync("films/" + id, out + "films/" + id, { recursive: true, filter: (f) => !/\.exhibit$|page\.json$/.test(f) });
  cpSync(`films/${id}/film.exhibit`, `${out}programs/films/${id}.exhibit`);
  for (const [name, to, { sha256 }] of [[id, "sound", sound], ...Object.entries(voices).map(([voice, { sound }]) => [`${id}.${voice}`, `voices/${voice}`, sound])]) {
    const file = `media/${name}.m4a`;
    if (existsSync(file) && createHash("sha256").update(readFileSync(file)).digest("hex") === sha256) cpSync(file, `${out}films/${id}/${to}.m4a`);
    else mute.push(name);
  }
}
if (mute.length) console.log(`These films are built without their sound: ${mute.join(", ")}. Run node tools/sound.mjs to get it.`);
// What the page of a film needs at once, in one file: the program and its compiled code, which images and shaders it uses
// when, the times of the words, and the files with its data
for (const { id, needs } of films) {
  const read = (name) => readFileSync(`films/${id}/${name}`, "utf8"),
    src = read("film.exhibit").trimEnd(),
    program = compile(src, { files: read });
  writeFileSync(`${out}films/${id}/film.json`, JSON.stringify({ src, made: { ...pack(program), needs }, voice: JSON.parse(read("voice.json")), texts: Object.fromEntries(program.texts.map((f) => [f, read(f)])) }));
}
// Serve programs and their data as text, so that browsers show them. The name of a part changes with its content, so a
// browser can keep it for good. A typeface changes so rarely that an old one can be used while the browser looks for a new
// one.
writeFileSync(out + "_headers", `/programs/*
  Content-Type: text/plain; charset=utf-8
${data.map((f) => `/${f}\n  Content-Type: text/plain; charset=utf-8\n`).join("")}/films/*.csv
  Content-Type: text/plain; charset=utf-8
/part-*.js
  Cache-Control: public, max-age=31536000, immutable
/fonts/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=2592000
`);
cpSync("src/voice", out + "voice", { recursive: true });
cpSync("src/site/drafts", out + "agents", { recursive: true });

const { metafile } = await build({
  metafile: true,
  entryPoints: { home: "src/site/home.client.js", play: "src/site/play.client.js", language: "src/site/language.client.js", learn: "src/site/learn.client.js", agents: "src/site/agents.client.js", movie: "src/site/movie.client.js", films: "src/site/films.client.js", prover: "src/ui/prover.js" },
  outdir: out,
  bundle: true,
  format: "esm",
  splitting: true,
  minify: true,
  target: "es2022",
  chunkNames: "part-[hash]",
  define: { PROVER: '"/prover.js"', RANGE: JSON.stringify(range) },
});
// The parts that a script imports, and those that they import. A page names them in its head, so that the browser can load
// all of them at once.
const imports = (file, all = new Set()) => {
  for (const { path, kind } of metafile.outputs[file].imports) if (kind === "import-statement" && !all.has(path)) all.add(path), imports(path, all);
  return [...all];
};
// exhibit.js, for other people's pages, in one file.
await build({
  entryPoints: { exhibit: "src/embed/show.js" },
  outdir: out,
  bundle: true,
  format: "iife",
  globalName: "Exhibit",
  minify: true,
  target: "es2022",
  loader: { ".css": "text" },
  // The typefaces of a program on another site come from here.
  define: { PROVER: '""', AT: JSON.stringify(SITE + "fonts/faces/") },
  banner: { js: "/* Exhibit: a programming language for explanations. */" },
});
// exhibit.mjs, for Node: a library and a command in one file. The large parts are compressed.
const zipped = (path) => deflateRawSync(readFileSync(path), { level: 9 }).toString("base64");
const woff = (name) => readFileSync(`src/fonts/${name}.woff2`).toString("base64");
await build({
  entryPoints: { exhibit: "src/node/exhibit.js" },
  outdir: out,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  minify: true,
  target: "node20",
  define: { PACKED: JSON.stringify({ runtime: zipped(out + "exhibit.js"), sans: woff("exhibit-sans"), more500: woff("more-500"), more700: woff("more-700"), range, faces: Object.fromEntries(readdirSync("src/fonts/faces").filter((f) => f.endsWith(".woff2")).map((f) => [f.slice(0, -6), woff("faces/" + f.slice(0, -6))])) }) },
  plugins: [
    {
      name: "packed",
      setup: (b) => b.onLoad({ filter: /glyphs\.json$/ }, ({ path }) => ({ loader: "js", contents: `import { inflateRawSync } from "node:zlib"; export default JSON.parse(inflateRawSync(Buffer.from("${zipped(path)}", "base64")).toString());` })),
    },
  ],
});
const css = ["src/site/site.css", "src/site/language.css", "src/site/rooms.css", "src/site/agents.css", "src/site/learn.css", "src/ui/code.css", "src/ui/reader.css", "src/site/small.css"].map((f) => readFileSync(f, "utf8")).join("\n") + "\n" + wallCss();
writeFileSync(out + "site.css", css);
cpSync("src/site/movie.css", out + "films.css");

writeFileSync(out + "llms.txt", llms());

const mark = `<a class="mark" href="/" aria-label="Exhibit">Exh<i>ı</i>b<i>ı</i>t</a>`;
const font = (name) => `<link rel="preload" as="font" type="font/woff2" href="/fonts/${name}.woff2" crossorigin>`;
// colors: the paper and the ink of a page that has no wall, but changes its colors. fonts: those that it needs at once,
// apart from the two that every page has. ahead: other files. On a slow line, all of this would come before the picture that
// a page begins with. So with first, a page only asks for it when somebody calls rest().
function page(path, { title, about, body, script, wall = "white", foot = true, colors, card = "card.png", shows = "A black hole, drawn by a program in Exhibit", styles, clear, fonts = [], ahead = [], first, strip }) {
  mkdirSync(out + path, { recursive: true });
  const rest = [
    ...["exhibit-mono", ...(/<i class="c/.test(body) ? ["exhibit-note"] : []), ...fonts].map(font),
    ...imports(`${out}${script}.js`).map((f) => `<link rel="modulepreload" href="/${f.slice(out.length)}">`),
    `<script type="module" src="/${script}.js"></script>`,
    ...ahead.map((x) => `<link rel="preload" ${x} crossorigin>`),
  ].join("\n");
  writeFileSync(
    out + path + "index.html",
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${about}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Exhibit">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:image" content="${SITE}${card}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${shows}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
${font("exhibit-sans")}
<link rel="stylesheet" href="/site.css">${styles ? `\n<link rel="stylesheet" href="/${styles}.css">` : ""}
<link rel="alternate" type="text/plain" href="/llms.txt" title="Exhibit for language models">
${first ? `<template id="later">\n${rest}\n</template>\n<script>const rest = () => { const t = document.getElementById("later"); if (t) t.remove(), document.head.append(t.content); };</script>` : rest}
</head>
<body${colors ? ` class="film" style="--paper:${colors[0]};--ink:${colors[1]};--strip:url(${strip})"` : ""}>
<div ${colors ? "" : `data-wall="${wall}" `}class="top${clear ? " clear" : ""}"><header class="nav">${mark}<nav><a href="/films/">Films</a><a href="/learn/">Lesson</a><a href="/language/">Language</a><a href="/play/" data-short="Play" aria-label="Playground">Playground</a><a href="/agents/" data-short="Agents">For agents</a><a data-wide href="/#download">Download</a><a data-wide href="${REPO}">GitHub</a></nav></header></div>
<main>${body}</main>
${foot ? footer() : ""}
</body>
</html>
`,
  );
}
page("", {
  title: "Exhibit, a programming language for interactive explanations",
  about: "Exhibit is a programming language for interactive explanations on web pages. Each program is a moving picture next to its code, and readers can drag the numbers in it.",
  body: home(),
  script: "home",
  wall: "night",
});
page("play/", {
  title: "Playground · Exhibit",
  about: "Write Exhibit programs in the browser. Nothing is uploaded.",
  body: play(),
  script: "play",
  wall: "yellow",
  clear: true,
  foot: false,
});
page("language/", {
  title: "Language reference · Exhibit",
  about: "The syntax and the standard library of Exhibit, with an example of everything.",
  body: language(),
  script: "language",
  wall: "lilac",
});
page("learn/", {
  title: "Why doesn’t the Moon fall down? · Exhibit",
  about: "Why the Moon stays in orbit, explained with a program that grows a few lines at each step.",
  body: learn(),
  script: "learn",
  wall: "blue",
});
page("agents/", {
  title: "For agents · Exhibit",
  about: "Three programs that an AI agent wrote after reading the Exhibit reference, with its drafts and the problems it reported.",
  body: agents(),
  script: "agents",
  wall: "night",
});
page("films/", {
  title: "Films · Exhibit",
  about: "Explainers of three to five minutes that are programs in Exhibit. You can read and change the code while they play.",
  body: gallery(),
  script: "films",
  wall: "night",
  styles: "films",
});
for (const f of films) {
  const src = readFileSync(`films/${f.id}/film.exhibit`, "utf8");
  page(`films/${f.id}/`, {
    card: `films/${f.id}/card.jpg`,
    shows: `${f.title}, a film made with Exhibit`,
    title: `${f.title} · Exhibit`,
    about: f.line,
    body: film(f),
    script: "movie",
    styles: "films",
    colors: f.poster.colors,
    strip: `/films/${f.id}/scenes.webp`,
    first: true, // the poster calls rest() when it is there
    // Its typefaces, because nothing can be laid out without them, and the images of the first three seconds
    fonts: ["exhibit-note", ...(rare(src, range) ? ["more-500", "more-700"] : []), ...(rare(src, lacks("more-mono")) ? ["more-mono"] : []), ...f.faces.map((id) => `faces/${id}`)],
    ahead: [
      `as="fetch" href="/films/${f.id}/film.json"`,
      ...f.needs.filter(([from, , , w]) => w && from < 3).map(([, , file]) => `as="image" href="/films/${f.id}/${file}"`),
    ],
  });
}
console.log("built");
