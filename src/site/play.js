// The page of the playground.
import { CATALOG } from "./catalog.js";
import { WALLS } from "./walls.js";
import { esc, paint, program } from "./html.js";

const first = "sunflower";
// Some small programs on the home page are shorter versions of others and have the same title. The list has only
// the longer ones.
const titles = new Set();
const once = ([, title]) => !titles.has(title) && titles.add(title);
const list = CATALOG.map(([group, items]) => `<h2>${esc(group)}</h2><ul>${items.filter(once).map(([id, title]) => `<li><a href="#${id}">${esc(title)}</a></li>`).join("")}</ul>`).join("");
export const play = () => `
<section class="studio">
  <h1 class="gone">Playground</h1>
  <figure class="bench piece" data-bench>
    <div class="desk"><div class="code" data-code aria-label="Your program"><pre>${paint(program(first).src)}</pre></div></div>
    <canvas role="img" aria-label="What the program draws"></canvas>
  </figure>
  <div class="time" hidden><input type="range" min="0" max="10" step="0.01" value="0" aria-label="Time"><output aria-hidden="true"></output></div>
  <div class="tools">
    <button data-do="shelf" class="big">Programs</button>
    <div class="paints" role="radiogroup" aria-label="Background">${Object.entries(WALLS).map(([k, w]) => `<button role="radio" aria-checked="false" data-paint="${k}" aria-label="${k}" style="--dot:${w.paper}"></button>`).join("")}</div>
    <span class="fact"></span>
    <button data-do="aloud" hidden>Play with sound</button>
    <button data-do="pause">Pause</button>
    <button data-do="restart">Restart</button>
    <button data-do="link">Copy link</button>
    <button data-do="html">Copy HTML</button>
    <button data-do="save">Save<span> as a web</span> page</button>
    <button data-do="film">Record<span> video</span></button>
  </div>
  <dialog class="shelf" data-wall="night" aria-label="Programs">
    <form method="dialog"><button class="shut">Close</button></form>
    <p class="blank"><a href="#new">New program</a></p>
    ${list}
  </dialog>
</section>`;
