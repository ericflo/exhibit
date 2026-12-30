// The last sections of the home page (agents, questions, downloads) and the footer.
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { QUESTIONS, REPO } from "./catalog.js";
import { esc, lines, paint, piece, program } from "./html.js";
import { session, sizes } from "./session.js";

const zipped = (f) => Math.round(gzipSync(readFileSync("dist/" + f), { level: 9 }).length / 1024);

export const agents = () => {
  const steps = session();
  const { llms } = sizes();
  return `
<section class="room agents" data-wall="lilac" data-room="llms.txt">
  <header>
    <h2>For AI agents</h2>
    <p>Language models haven’t been trained on Exhibit, so the whole reference is in one ${llms} KB text file, <a href="/llms.txt">llms.txt</a>, which is short enough to paste into a conversation. The compiler also runs from the command line. With both, an agent can write a program, check it, and draw it to an image to see how it came out.</p>
  </header>
  <div class="bout">
    <div class="tty" tabindex="0" role="region" aria-label="A session at the command line">${steps
      .map((s, i) => `<p><b>$ ${esc(s.line)}</b></p><pre${s.ok ? "" : ' class="bad"'}>${esc(s.out)}</pre>${i === 0 ? '<p class="aside">The Moon’s gravity was written as 1.6m/s. An acceleration is measured in m/s².</p>' : ""}`)
      .join("")}</div>
    <div class="made"><pre class="ex">${paint(program("jump").src)}</pre>
    <figure class="print"><img src="/jump.png" width="1600" height="900" loading="lazy" alt="Two bouncing balls and the paths they took. The gold one makes many small hops. The blue one, on the Moon, makes a few enormous ones."><figcaption><b>jump.png</b>, drawn by the last command. Both balls leave the ground at 3 m/s, the gold one on Earth and the blue one on the Moon.</figcaption></figure></div>
  </div>
  <p class="more"><a href="/agents/">Three programs by an agent that had only these two files</a></p>
</section>`;
};

// How much heavier lines and dots are drawn in these small pictures.
const PEN = { cat: 1.2, leap: 1.6, night: 1.05, key: 1.2, five: 1.4 };
export const yours = () => {
  const sizes = QUESTIONS.map(([id]) => lines(program("questions/" + id).src));
  return `
<section class="room yours" data-wall="sand" data-room="you">
  <header>
    <h2>Short <br>answers</h2>
    <p>Each of these programs answers a question in ${Math.min(...sizes)} to ${Math.max(...sizes)} lines of code. Open one to read it and change it, or write down a question of your own and start with an empty program.</p>
  </header>
  <div class="frames">
    ${QUESTIONS.map(([id, question, wall, answer]) => `<div class="frame" data-wall="${wall}">${piece("questions/" + id, { codeless: true, attrs: `data-pad="0.1" data-scale="${PEN[id] || 1}"`, alt: null })}<h3><a href="/play/#questions/${id}">${esc(question)}</a></h3><p>${esc(answer)}</p></div>`).join("\n    ")}
    <form class="frame own" data-wall="lilac" data-own><textarea rows="3" maxlength="90" placeholder="Why does…" aria-label="Your question"></textarea><button>Start</button></form>
  </div>
</section>`;
};

const snippet = `<script src="/exhibit.js"></script>
<script type="text/exhibit" data-code>
circle(1..3) #coral
</script>`;
export const shop = () => `
<section class="room shop" id="download" data-wall="orange" data-room="exit">
  <header><h2>Download</h2><p>Exhibit is free and open source under the MIT license, with the code <a href="${REPO}">on GitHub</a>. The files below don’t send anything over the network.</p></header>
  <ul>
    <li><h3>For a web page</h3><p>Put a program in your HTML and this script draws it, in the colors of your page. Readers can drag the picture and edit the code.</p><pre class="ex" data-copy>${esc(snippet)}</pre><p class="tag"><a href="/exhibit.js" download>exhibit.js</a> ${zipped("exhibit.js")} KB gzipped</p></li>
    <li><h3>For an agent</h3><p>The whole reference as plain text. This prompt is enough to get started.</p><pre class="ex" data-copy data-here>Read /llms.txt, then write an Exhibit program that explains how a lock works.</pre><p class="tag"><a href="/llms.txt">llms.txt</a> ${sizes().llms} KB</p></li>
    <li><h3>For the command line</h3><p>Checks programs, proves claims, and draws images and videos. It’s a single file for Node 20 or later. Videos also need ffmpeg.</p><pre class="ex" data-copy>node exhibit.mjs draw jump.exhibit jump.mp4</pre><p class="tag"><a href="/exhibit.mjs" download>exhibit.mjs</a> ${Math.round(readFileSync("dist/exhibit.mjs").length / 1024)} KB</p></li>
  </ul>
  <p class="state">This is version 0.1, from December 2026, and the syntax may still change. Programs that compute every pixel need WebGL 2. The tests run in Chromium, and the site has also been tried in Firefox and in WebKit, which Safari is built on. DESIGN.md lists <a href="${REPO}/blob/main/DESIGN.md#not-supported-yet">what isn’t supported yet</a>.</p>
</section>`;

// The dots over the letters i are dropped into place by an Exhibit program.
export const footer = () => `
<footer class="foot" data-wall="night">
  <div class="name" aria-hidden="true" data-dots>Exh<i>ı</i>b<i>ı</i>t<canvas></canvas></div>
  <nav aria-label="Footer"><a href="/">Home</a><a href="/films/">Films</a><a href="/learn/">Lesson</a><a href="/language/">Language</a><a href="/play/">Playground</a><a href="/agents/">For agents</a><a href="${REPO}">GitHub</a><a href="/llms.txt">llms.txt</a><a href="/exhibit.js" download>exhibit.js</a><a href="/exhibit.mjs" download>exhibit.mjs</a><a class="dotty" href="/play/#dots">The program that drops these dots</a></nav>
</footer>`;
