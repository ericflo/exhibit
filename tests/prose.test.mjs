// Style checks for the text on the site and in the documents: sales language, filler words and stock phrases.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SECTIONS } from "../src/lang/std.js";
import { FILMS } from "../src/site/films.js";
import { programs } from "./help.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(join(root, f), "utf8");
const STYLE = [
  ["an em dash", /—/],
  ["“not just …”", /\bnot (just|only|merely|simply)\b/i],
  ["“it isn’t … it’s …”", /\b(is|are|was|do|does)n[’']t\b[^.?!]{0,60}[.;,:]\s*(it|they|this|that)([’']s|[’']re| is| are| was)\b/i],
  ["“no …, no …”", /\bno [\w -]+[.,;] (and )?no \w/i],
  ["a sales word", /\b(seamless|effortless|elegant|powerful|robust|leverag|unlock|empower|elevat|supercharg|game-chang|cutting-edge|magic|delight|stunning|gorgeous|blazing|journey|landscape|realm|tapestr|testament|showcas|underscor|pivotal|crucial|vibrant|foster|delve|harness|unleash|first-class|world-class|next-level|beautiful)/i],
  ["a filler word", /\b(simply|quietly|truly|literally|honestly|actually|basically|really|very)\b/i],
  ["“just”", /\bjust\b(?! misses)/i],
  ["a stock phrase", /\b(turns out|in fact|of course|in other words|at its core|worth noting|needless to say|think of it as|let[’']s|imagine|here[’']s the|the best part|say hello|welcome to|look no further|all you need|everything you need|whether you[’']re|under the hood|out of the box|that[’']s it|no more, no less)\b/i],
  ["a moral at the end", /(^|[.?!] )That[’']s (the|what|why|how|all|when)\b/],
  ["an exclamation mark", /\w!(\s|$)/],
  ["four short sentences in a row", /(?:(?:^|(?<=[.?!] ))(?:[\w’',-]+ ){0,4}[\w’'-]+[.?!](?: |$)){4,}/],
];
// The sentences of a page, without code and without quotations.
const pieces = (html) =>
  html
    .replace(/<(script|style|pre|svg|textarea|noscript)\b[^>]*>.*?<\/\1>/gs, " ")
    .replace(/<(blockquote|details)\b[^>]*>.*?<\/\1>|<(\w+)[^>]*\bdata-verbatim\b[^>]*>.*?<\/\2>/gs, "\n")
    .replace(/<code\b[^>]*>.*?<\/code>/gs, "x")
    .replace(/<\/?(a|b|i|em|strong|span|small|sup|sub|br)\b[^>]*>/g, "")
    .replace(/<[^>]*>/g, "\n")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ")
    .split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => /\w \w/.test(s));
const markdown = (s) => s.replace(/^```.*?^```/gms, "\n").replace(/^ {4,}.*$/gm, "").replace(/`+[^`]*`+/g, "x").replace(/^\s*[-*#>|]+/gm, "").split(/\n\s*\n|\n(?=\s*[-*#|])/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
const check = (where, texts) => {
  const bad = texts.flatMap((s) => STYLE.filter(([, r]) => r.test(s)).map(([what, r]) => `${where}: ${what} in “${s.length > 160 ? "…" + s.slice(Math.max(0, r.exec(s).index - 60), r.exec(s).index + 90) + "…" : s}”`));
  assert.deepEqual(bad, []);
};

const dist = existsSync(join(root, "dist/index.html"));
const PAGES = ["index.html", "films/index.html", "learn/index.html", "language/index.html", "play/index.html", "agents/index.html"];
for (const page of PAGES)
  test(`the text of ${page}`, { skip: !dist }, () => {
    const html = read("dist/" + page);
    check(page, pieces(html));
    const heads = [...html.matchAll(/<h([1-3])\b[^>]*>(.*?)<\/h\1>/gs)].map((m) => m[2].replace(/<[^>]*>/g, "").trim());
    assert.deepEqual(heads.filter((h) => /[.!]$/.test(h)), [], "headings end without a full stop");
    const meta = [...html.matchAll(/<(?:title>([^<]*)|meta (?:name|property)="(?:description|og:description)" content="([^"]*)")/g)].map((m) => m[1] || m[2]);
    check(page + ", in its head", meta);
  });
test("the text about the films", { skip: !dist }, () => {
  for (const { id, title, line, sources } of FILMS) check(title, [line, ...pieces(sources)]);
  // The scenes have the narration, and the claims are lines of the program.
  check("the page of a film", pieces(read("dist/films/upstream/index.html").replace(/<(ol|ul)\b[^>]*>.*?<\/\1>/gs, "\n")));
});
test("the text of the documents", () => {
  for (const f of ["README.md", "DESIGN.md", "CONTRIBUTING.md", "AGENTS.md", "SOURCE.md", "SECURITY.md"]) if (existsSync(join(root, f))) check(f, markdown(read(f)));
  if (dist) check("llms.txt", markdown(read("dist/llms.txt")));
});
test("the library, the messages and the command", () => {
  check("the library", SECTIONS.flatMap((s) => [s.about, ...s.items.map((i) => i.doc)]));
  // All strings in the source that are sentences.
  const said = (f) => [...read(f).matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2]).filter((s) => /^[A-Z“].* .*[.?]$/s.test(s) && s.length < 400);
  for (const dir of ["src/lang", "src/node", "src/ui", "src/embed", "src/stage"])
    for (const f of readdirSync(join(root, dir)).filter((f) => f.endsWith(".js"))) check(f, said(`${dir}/${f}`));
});
test("the comments and the narration in the programs", () => {
  for (const [name, src] of programs()) if (!name.startsWith("agents/")) check(name, [...src.matchAll(/--\s*(.+)$|^\s*"([^"]+)"\s*$/gm)].map((m) => m[1] || m[2]));
});
test("plain text has plain quotes", { skip: !dist }, () => {
  const prose = markdown(read("dist/llms.txt")).join("\n");
  assert.equal(/[“”’]/.exec(prose), null);
  assert.equal(/[“”’]/.exec(/const HELP = `([^`]*)`/.exec(read("src/node/exhibit.js"))[1]), null);
});
