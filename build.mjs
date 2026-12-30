// Builds the site in dist/. The pages are written here, from the same program files that run on them.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { build } from "esbuild";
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
// The characters that the main font lacks, as listed in site.css.
const range = /more-500\.woff2.*unicode-range: ([^;]+);/.exec(readFileSync("src/site/site.css", "utf8"))[1];
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync("src/fonts", out + "fonts", { recursive: true });
cpSync("src/site/icon.svg", out + "icon.svg");
cpSync("src/site/card.png", out + "card.png");
cpSync("programs", out + "programs", { recursive: true });
// The films. Their sound isn't in the repository (see films/README.md), and without it the browser reads the text.
const mute = [];
for (const { id, sound } of films) {
  cpSync("films/" + id, out + "films/" + id, { recursive: true, filter: (f) => !/\.exhibit$|page\.json$/.test(f) });
  cpSync(`films/${id}/film.exhibit`, `${out}programs/films/${id}.exhibit`);
  const file = `media/${id}.m4a`;
  if (existsSync(file) && createHash("sha256").update(readFileSync(file)).digest("hex") === sound.sha256) cpSync(file, `${out}films/${id}/sound.m4a`);
  else mute.push(id);
}
if (mute.length) console.log(`These films are built without their sound: ${mute.join(", ")}. Run node tools/sound.mjs to get it.`);
// Serve programs as text, so that browsers show them.
writeFileSync(out + "_headers", "/programs/*\n  Content-Type: text/plain; charset=utf-8\n");
cpSync("src/voice", out + "voice", { recursive: true });
cpSync("src/site/drafts", out + "agents", { recursive: true });

await build({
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
const pack = (path) => deflateRawSync(readFileSync(path), { level: 9 }).toString("base64");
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
  define: { PACKED: JSON.stringify({ runtime: pack(out + "exhibit.js"), sans: woff("exhibit-sans"), more500: woff("more-500"), more700: woff("more-700"), range, faces: Object.fromEntries(readdirSync("src/fonts/faces").filter((f) => f.endsWith(".woff2")).map((f) => [f.slice(0, -6), woff("faces/" + f.slice(0, -6))])) }) },
  plugins: [
    {
      name: "packed",
      setup: (b) => b.onLoad({ filter: /glyphs\.json$/ }, ({ path }) => ({ loader: "js", contents: `import { inflateRawSync } from "node:zlib"; export default JSON.parse(inflateRawSync(Buffer.from("${pack(path)}", "base64")).toString());` })),
    },
  ],
});
const css = ["src/site/site.css", "src/site/language.css", "src/site/rooms.css", "src/site/agents.css", "src/site/learn.css", "src/ui/code.css", "src/ui/reader.css", "src/site/small.css"].map((f) => readFileSync(f, "utf8")).join("\n") + "\n" + wallCss();
writeFileSync(out + "site.css", css);
cpSync("src/site/movie.css", out + "films.css");

writeFileSync(out + "llms.txt", llms());

const mark = `<a class="mark" href="/" aria-label="Exhibit">Exh<i>ı</i>b<i>ı</i>t</a>`;
// colors: the paper and the ink of a page that has no wall, but changes its colors
function page(path, { title, about, body, script, wall = "white", foot = true, colors, card = "card.png", shows = "A black hole, drawn by a program in Exhibit", styles, clear }) {
  mkdirSync(out + path, { recursive: true });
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
<link rel="preload" as="font" type="font/woff2" href="/fonts/exhibit-sans.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/exhibit-mono.woff2" crossorigin>
<link rel="stylesheet" href="/site.css">${styles ? `\n<link rel="stylesheet" href="/${styles}.css">` : ""}
<link rel="alternate" type="text/plain" href="/llms.txt" title="Exhibit for language models">
<script type="module" src="/${script}.js"></script>
</head>
<body${colors ? ` class="film" style="--paper:${colors[0]};--ink:${colors[1]}"` : ""}>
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
for (const f of films)
  page(`films/${f.id}/`, {
    card: `films/${f.id}/card.jpg`,
    shows: `${f.title}, a film made with Exhibit`,
    title: `${f.title} · Exhibit`,
    about: f.line,
    body: film(f),
    script: "movie",
    styles: "films",
    colors: f.poster.colors,
  });
console.log("built");
