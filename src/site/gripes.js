// Problems that the first agent reported, in its own words. On the left is what the compiler did with its
// drafts at the time. On the right is what the current compiler does with the same files. The pictures run in
// the page, and the messages are produced by the tool during each build.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { esc, piece } from "./html.js";

const here = (f) => fileURLToPath(new URL("drafts/" + f, import.meta.url));
const tool = fileURLToPath(new URL("../../dist/exhibit.mjs", import.meta.url));
const ask = (...args) => {
  const { stdout, stderr, status } = spawnSync(process.execPath, [tool, ...args, "--json"], { encoding: "utf8" });
  if (status > 1) throw new Error(`The tool broke on ${args.join(" ")}: ${stdout}${stderr}`);
  return JSON.parse(stdout);
};
const source = (name) => readFileSync(here(name + ".exhibit"), "utf8").trimEnd();

// The kinds of result: an old picture, a new picture, a message, a note, or an explanation.
const was = (name, alt) => `<img src="/agents/then-${name}.webp" width="960" height="540" loading="lazy" alt="${esc(alt)}">`;
const live = (name, wall, alt) => piece("draft-" + name, { src: source(name), codeless: true, wall, alt });
const panel = (inner, more = "") => `<div class="panel${more}" data-wall="night">${inner}</div>`;
const plate = (line, bad, message, hint) => panel(`<code>${bad ? esc(line).replace(esc(bad), (m) => `<u>${m}</u>`) : esc(line)}</code><p class="plated"><b>${esc(message)}</b> ${esc(hint || "")}</p>`);
const fault = (name, line) => {
  const f = ask("check", here(name + ".exhibit"));
  return plate(line, f.code, f.message, f.hint);
};
const working = (name, question) => {
  const [first, ...more] = ask("ask", here(name + ".exhibit"), question).explanation;
  const steps = more.slice(0, more.findIndex((l) => !l.startsWith(" ")));
  return panel(`<pre>${esc([first, ...steps].join("\n"))}</pre>`);
};
const note = (line, sign, says) => panel(`<code>${esc(line)}</code><p><b>${sign}</b> ${esc(says)}</p>`);
const proved = (name, line) => {
  const [p] = ask("prove", here(name + ".exhibit")).claims;
  return note(line, { proved: "✓", held: "~", broken: "✗" }[p.status], p.says);
};

const GRIPES = () => [
  {
    wrote: "line(hit, hit - 2(bounce · hit) * bounce).thick(0.5).fade(0.4).glow #gold",
    says: "No message. The rays were hidden behind the circle.",
    then: was("coffee1", "A cup of coffee seen from above, with no light on it"),
    now: live("coffee1", "night", "The same program today. The rays lie on the coffee and crowd into a bright curve"),
  },
  {
    wrote: `words = column(["always half lit" #gold, "we see {round(seen(a) / 1%)}%" #sky])`,
    says: "No message. The two lines landed far apart, even with gap 0. […] I think this is Exhibit’s fault.",
    then: was("moon6", "The words “always half lit” lying across the arrows of sunlight, far from “we see 31%”"),
    now: live("moon6", "night", "The same program today. The two lines stand together, next to the Moon"),
  },
  {
    wrote: "pairs = n * (n - 1) / 2 #sky",
    says: "No message, and no color in the picture.",
    then: was("birthday5", "“25 people make 300 pairs”, all in black"),
    now: live("birthday5", "white", "The same program today. The number of pairs has the color of the lines it counts"),
  },
  {
    wrote: "for b in 90°..-90° by 5°",
    says: "No message. The list was empty, so the big Moon stayed at half.",
    then: was("moon1", "The big Moon drawn half dark, over the words “1 lit”"),
    now: fault("moon1", "for b in 90°..-90° by 5°"),
  },
  {
    asked: "100 * seen(65°)",
    says: "Brackets around the whole question avoid the error. I think this is Exhibit’s fault.",
    then: plate("100 * seen(65°)", "", "I can’t multiply a plain number by a picture.", "“100” is a plain number. “seen(65°)?” is a picture."),
    now: working("moon4", "100 * seen(65°)"),
  },
  {
    claimed: "keep into · wall == -(out · wall)",
    says: "I moved it outside, onto one ray, and it was proved.",
    then: note("keep into · wall == -(out · wall)", "~", "true at all 1,125 settings tried"),
    now: proved("coffee4", "keep into · wall == -(out · wall)"),
  },
  {
    wrote: "light = { ray(k) for k in 1..rays }",
    says: "A JavaScript stack followed. check and prove had passed. […] This is Exhibit’s fault.",
    then: panel(`<pre class="raw">${esc("<anonymous_script>:55\nconst _13 = (_t * _w(_v)[0] + _u * _w(_v)[1]);\n            ^\n\nReferenceError: _t is not defined")}</pre>`),
    now: live("coffee5", "night", "The same program today: straight rays in a coffee cup, and the bright curve they make"),
  },
];

// stills: with an image, and messages: with nothing but words
const kind = (s) => (s.includes("<img") ? "stills" : s.includes("<canvas") ? "" : "messages");
export const gripes = () => `
<section class="room gripes" data-wall="red" data-room="gripes">
  <header>
    <h2>Problems it <br>ran into</h2>
    <p>The prompt asked for a blunt list of everything that went wrong. The agent listed 22 problems. It blamed Exhibit for four of them, and all four were real bugs.</p>
    <p>Here are seven of the 22, with its comments. The first picture or message is what Exhibit produced at the time, and the second is what the current version makes of the same file.</p>
  </header>
  <ol>
    ${GRIPES().map((g) => `<li class="${kind(g.then + g.now)}">
      <div><code>${esc(g.wrote || g.asked || g.claimed)}</code><blockquote>“${esc(g.says)}”</blockquote></div>
      <div data-when="At the time">${g.then}</div>
      <div data-when="Now"${g.now.includes('class="panel') ? ' class="message"' : ""}>${g.now}</div>
    </li>`).join("\n    ")}
  </ol>
</section>`;
