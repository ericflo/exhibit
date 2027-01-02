// The pages of the films, and the one that lists them. Everything here was computed by tools/film.mjs.
import { clock, playFrom } from "../ui/bar.js";
import { readFileSync } from "node:fs";
import { filesIn } from "../stage/texts.js";
import { FILMS, VOICES } from "./films.js";
import { esc } from "./html.js";

export const films = FILMS.map((f) => ({ ...f, ...JSON.parse(readFileSync(new URL(`../../films/${f.id}/page.json`, import.meta.url), "utf8")) }));
// Where the picture of scene i is on the sheet, which has two columns
const place = (i, n) => `${100 * (i % 2)}% ${((100 * (i >> 1)) / Math.max(1, Math.ceil(n / 2) - 1)).toFixed(3)}%`;
const program = (id) => readFileSync(new URL(`../../films/${id}/film.exhibit`, import.meta.url), "utf8");
const kb = (id) => Math.round(Buffer.byteLength(program(id)) / 1024);
const reads = (id) => {
  const links = filesIn(program(id)).map((file) => `<a href="/films/${id}/${file}">${file}</a>`);
  return links.length ? ` It reads ${links.length > 1 ? links.slice(0, -1).join(", ") + " and " : ""}${links.at(-1)}.` : "";
};
const count = (n) => n.toLocaleString("en-US");
const ICONS = {
  play: "M7 4.5v15l12.5-7.5z",
  pause: "M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z",
  loud: "M4 9.2h3.4L12 5v14l-4.6-4.2H4zM14.6 8.6a4.8 4.8 0 0 1 0 6.8l1.3 1.3a6.6 6.6 0 0 0 0-9.4zM17.1 6.1a8.3 8.3 0 0 1 0 11.8l1.3 1.3a10.1 10.1 0 0 0 0-14.4z",
  mute: "M4 9.2h3.4L12 5v14l-4.6-4.2H4zM14.4 9.7l1.3-1.3 2.3 2.3 2.3-2.3 1.3 1.3-2.3 2.3 2.3 2.3-1.3 1.3-2.3-2.3-2.3 2.3-1.3-1.3 2.3-2.3z",
  full: "M4.5 4.5h6v2h-4v4h-2zM13.5 4.5h6v6h-2v-4h-4zM4.5 13.5h2v4h4v2h-6zM17.5 13.5h2v6h-6v-2h4z",
};
// The narrators of a film: its own one and those whose recordings tools/film.mjs has found
const narrators = (f) => Object.entries(VOICES).filter(([id]) => id === f.voice || f.voices?.[id]);
const voices = (f) => narrators(f).length < 2 ? "" : `
    <div class="voices" role="radiogroup" aria-labelledby="voice"><b id="voice">Voice</b>${narrators(f).map(([id, name]) => `<label><input type="radio" name="voice" value="${id}" autocomplete="off"${id === f.voice ? " checked" : ""}><span>${name}</span></label>`).join("")}<p role="status"></p></div>`;
const icon = (name) => `<svg class="${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

export const film = (f) => {
  const { id, title, line, size, total, scenes, claims, poster, lines } = f,
    [w, h] = size,
    at = (t) => ((100 * t) / total).toFixed(3);
  return `
<section class="movie" data-movie="${id}" data-poster="${poster.at}" data-colors="${poster.colors.join(" ")}" style="--w:${w};--h:${h};--button:${Math.round(100 * poster.button.at)}%">
  <header>
    <h1>${esc(title)}</h1>
    <p>${esc(line)}</p>
  </header>
  <div class="picture">
    <canvas role="img" aria-label="${esc(title)}. ${esc(line)} The words are under Scenes"></canvas>
    <img src="/films/${id}/poster.webp" alt="" width="${w}" height="${h}" fetchpriority="high" onload="rest()" onerror="rest()">
    <button class="begin${poster.button.on === "paper" ? " light" : ""}" onclick="this.early = true; rest()">${icon("play")}<span>Play</span><small>${clock(total)}</small></button>
    <p class="begin wait${poster.button.on === "paper" ? " light" : ""}" aria-hidden="true"><i></i>Loading</p>
  </div>
  <div class="deck">
    <button class="go" aria-label="Play">${icon("play")}${icon("pause")}</button>
    <div class="track">
      <div class="parts" aria-hidden="true">${scenes.map((s) => `<i style="left:${at(s.from)}%;width:${at(s.to - s.from)}%"></i>`).join("")}</div>
      <input type="range" min="0" max="${total}" step="0.01" value="0" aria-label="Position in the film" aria-valuetext="0:00">
      <div class="title" aria-hidden="true"></div>
      <div class="peek" aria-hidden="true" hidden><i></i><b></b></div>
    </div>
    <p class="now"><time>0:00</time> <span>/ ${clock(total)}</span></p>${voices(f)}
    <button class="pace" aria-label="Speed 1×">1×</button>
    <button class="hush" aria-label="Mute">${icon("loud")}${icon("mute")}</button>
    <button class="wide" aria-label="Full screen">${icon("full")}</button>
  </div>
  <div class="reel">
    <p class="told"><span>${count(lines)} lines. Click a name to see its definition, or a sentence to play it.</span> <a href="/play/#films/${id}">Open in the playground</a></p>
    <div class="port"><div class="code" data-code aria-label="The program of the film"></div></div>
    <button class="rejoin" hidden>Follow the film</button>
  </div>
</section>
<section class="room scenes" data-wall="white" style="--w:${w};--h:${h};--n:${scenes.length}">
  <header><h2>Scenes</h2><p>Click a picture or a sentence to jump to that moment in the film.</p></header>
  <ol>
    ${scenes.map((s, i) => `<li><button class="still" data-at="${s.from}" aria-label="${esc(playFrom(s.title, s.from))}" style="background-position:${place(i, scenes.length)}"></button>
      <div>${s.title ? `<h3>${esc(s.title)}</h3>` : ""}<time>${clock(s.from)}</time><p>${s.said.map(([t, text]) => `<span data-at="${t}">${esc(text)}</span>`).join(" ")}</p></div></li>`).join("\n    ")}
  </ol>
  <script>addEventListener("scroll", () => document.querySelector(".scenes").classList.add("there"), { once: true, passive: true });</script>
  <noscript><style>.still { background-image: var(--strip) }</style></noscript>
</section>
${claims.length ? `<section class="room checks" data-wall="green">
  <header><h2>Checked by the program</h2><p>Each fact is a line of the program that begins with <code>keep</code>. Exhibit checks these lines again whenever the program is edited. ✓ means that it has proved the fact${claims.some((c) => c.status === "held") ? ", and ~ that it found the fact true in all cases that it tried" : ""}. The checks are about the numbers in the program, and the sources below say where those come from.</p></header>
  <ul>
    ${claims.map((c) => `<li class="${c.status}"><b role="img" aria-label="${{ proved: "Proved", held: "Not proved, but true when tried", broken: "False", untried: "Not checked" }[c.status]}">${{ proved: "✓", held: "~", broken: "✗", untried: "?" }[c.status]}</b><div><p>${esc((c.note || c.say).replace(/^./, (x) => x.toUpperCase()).replace(/\.$/, "").replaceAll("'", "’"))}</p><code>${esc(c.claim)}</code></div></li>`).join("\n    ")}
  </ul>
</section>` : ""}
<section class="room about" data-wall="sand">
  <div><h2>Sources</h2>${f.sources}</div>
  <div><h2>About this ${f.native ? "film" : "version"}</h2><p>${f.native ? "This film was made in Exhibit from the start." : `This film was first made as a video. Its pictures were then recreated by a program in Exhibit, while the script and ${narrators(f).length > 1 ? `${VOICES[f.voice]}’s` : "the voice"} recording stayed the same.`} ${f.read ?? (narrators(f).length > 1 ? "The narrators are synthetic voices" : "The narration is read by a synthetic voice")}${f.by === null ? "" : `, and ${f.by ?? "the authors of the paper"} had no part in the film`}.</p><p>The program is ${kb(f.id)} KB of text: <a href="/programs/films/${id}.exhibit">${id}.exhibit</a>.${reads(id)}</p></div>
</section>`;
};

const poster = (f, tag = "h2") => `<li><a href="/films/${f.id}/"><img src="/films/${f.id}/poster.webp" alt="" width="${f.size[0]}" height="${f.size[1]}" loading="lazy"${f.from ? ` style="--from:${f.from}"` : ""}><${tag}>${esc(f.title)}</${tag}><time>${clock(f.total)}</time></a>`;
const shortest = Math.round(Math.min(...films.map((f) => f.total)) / 60);
// The section on the home page
export const reels = () => `
<section class="room reels" data-wall="night" data-room="film">
  <header>
    <h2>Films</h2>
    <p>These explainers are ${shortest} to 5 minutes long. They are programs that run in your browser, and the code scrolls along while a film plays. If you pause it and point at something in the picture, the page marks the lines that draw it. <a href="/films/">All films</a></p>
  </header>
  <ul tabindex="0" aria-label="Films">
    ${films.map((f) => poster(f, "h3") + "</li>").join("\n    ")}
  </ul>
</section>`;
export const gallery = () => `
<section class="room films" data-wall="night">
  <header>
    <h1>Films</h1>
    <p>These explainers are ${shortest} to 5 minutes long. They are programs in Exhibit, and ${films.every((f) => narrators(f).length > 3) ? "" : "in most of them "}you can switch between four narrators while they play. The page of a film shows its code, which you can change in the <a href="/play/">playground</a>, the editor on this site.</p>
  </header>
  <ul>
    ${films.map((f) => `${poster(f)}<p>${esc(f.line)}</p></li>`).join("\n    ")}
  </ul>
</section>`;
