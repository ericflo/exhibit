// The language page, made from the same definitions that the compiler uses.
import { SECTIONS, PALETTE } from "../lang/std.js";
import { FACES } from "../lang/faces.js";
import { weightName } from "../lang/type.js";
import { compile } from "../lang/program.js";
import { flatten } from "../lang/run.js";
import { esc, paint, piece } from "./html.js";
import { FILES, FORMS, MARKS, SUMS, UNITS_BY_KIND } from "./manual.js";
import { SPECIMENS } from "./specimens.js";

// The value of a line of code, if it is a word or a number, computed during the build.
export function worth(code, around) {
  const program = compile(around ? around.replace("@", () => code) : code, { files: (name) => FILES[name] ?? null });
  const { R, film } = program;
  let marks = [];
  // A film may show nothing until some word is said.
  for (let t = 0; !marks.length && t <= (film?.plan?.total ?? 0); t += 0.2) {
    R.clock = t;
    program.frame();
    marks = flatten(program.frame()).filter((m) => m.m !== "frame" && m.m !== "paper");
  }
  if (!marks.length) throw new Error(`“${code}” shows nothing`);
  if (film) return null;
  return marks.length === 1 && marks[0].m === "text" ? marks[0].s : null;
}
// A line of code, colored as it is among the lines around it.
export const inline = (code, around) => {
  if (!around) return paint(code);
  const [before, after] = around.split("@");
  // Only the colors of the names are needed, and those come from the whole program.
  return paint(before + code + after, before.length, before.length + code.length);
};
const row = ([code, says, around], show = true) => {
  const w = worth(code, around);
  return `<div><dt><pre class="ex">${inline(code, around)}</pre>${show && w && w !== code && !code.startsWith(`"${w}"`) ? `<output>${esc(w)}</output>` : ""}</dt><dd>${esc(says).replace(/`([^`]+)`/g, "<code>$1</code>")}</dd></div>`;
};
const id = (item) => item.name;
const words = SECTIONS.map((s) => `<section><h3>${s.title}</h3><p>${s.items.map((i) => `<a id="${id(i)}" href="#${id(i)}" data-word="${id(i)}">${id(i)}</a>`).join(" ")}</p></section>`).join("");
const total = SECTIONS.reduce((n, s) => n + s.items.length, 0);
const first = SECTIONS.flatMap((s) => s.items).find((i) => i.name === "polar");

for (const s of SECTIONS) for (const i of s.items) if (!SPECIMENS[i.name]) throw new Error(`No specimen for ${i.name}`);

// The typefaces, each with its weights. The first one is used if a name has no weight.
const faces = [["sans", "Sans serif"], ["serif", "Serif"], ["mono", "Monospaced"]]
  .map(([kind, title]) => `<section><h3>${title}</h3><ul>${Object.entries(FACES).filter(([, f]) => f[0] === kind).map(([name, [, , weights]]) =>
    `<li data-face="${name}"><b>${name}</b><p>${weights.map((w, i) => `<button data-weight="${w}" aria-pressed="${!i}" aria-label="${name} ${weightName(w)}">${weightName(w)}</button>`).join("")}</p></li>`).join("")}</ul></section>`)
  .join("");
// Whether black has more contrast with this color than white
const light = (h) => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
};

export const language = () => `
<section class="room lexicon" data-wall="lilac">
  <header>
    <h1>Language <br>reference</h1>
    <p>These are the ${total} names in the standard library. Choose one to see what it does, with an example you can edit. The syntax comes after them.</p>
  </header>
  <div class="lex">
    <div class="words">${words}</div>
    <div class="show" data-show>
      <canvas role="img" aria-label="The word at work"></canvas>
      <div class="what"><h2><code data-sig>${esc(first.sig)}</code></h2><p data-doc>${esc(first.doc)}</p></div>
      <div class="code" data-code><pre>${paint(SPECIMENS.polar)}</pre></div>
    </div>
  </div>
</section>
${MARKS.map((m) => `
<section class="room mark-room" data-wall="${m.wall}" id="${m.name}">
  <div class="glyph${m.sign.length > 2 ? " long" : ""}" aria-hidden="true">${m.sign === ".." ? "<i></i><i></i>" : m.sign}</div>
  <div class="said">
    <h2>${m.title}</h2>
    <p>${esc(m.about).replace(/\bx''|\bx'|\bx\b/g, "<code>$&</code>")}</p>
    ${piece("mark/" + m.name, { src: m.demo, alt: m.title, cls: "demo" })}
  </div>
  <dl>${m.forms.map((f) => row(f, false)).join("")}</dl>
</section>`).join("")}
<section class="room forms" data-wall="night" id="everything">
  <header><h2>The rest of <br>the syntax</h2><p>All the lines on this page are run when the site is built. If a line has a value, it is shown next to it.</p></header>
  <div class="cols">${FORMS.map(([title, list]) => `<section><h3>${title}</h3><dl>${list.map((f) => row(f)).join("")}</dl></section>`).join("")}</div>
</section>
<section class="room sums" data-wall="green" id="units">
  <header>
    <h2>Units</h2>
    <p>Write a unit straight after a number. Units multiply, cancel and convert, and adding a length to a time is an error. You can edit this sum.</p>
  </header>
  <label class="sum"><span class="gone">A sum</span><input value="${esc(SUMS[6])}" spellcheck="false" autocapitalize="off" autocomplete="off" data-sum></label>
  <output class="total" data-total>${esc(worth(`"{${SUMS[6]}}"`))}</output>
  <p class="tries">${SUMS.map((s) => `<button data-try="${esc(s)}"><code>${esc(s)}</code></button>`).join("")}</p>
  <dl class="units">${UNITS_BY_KIND.map(([kind, list]) => `<div><dt>${kind}</dt><dd><code>${list}</code></dd></div>`).join("")}</dl>
</section>
<section class="room types" data-wall="sand" id="typefaces">
  <header>
    <h2>Typefaces</h2>
    <p>Write <code>"Hello".font("Archivo Bold")</code>, or <code>paper(#navy).font("Literata")</code> for all the text of a picture. Without a weight, a name stands for the first one in its row. The files are loaded only if a program uses them.</p>
  </header>
  <div class="cols" data-types>${faces}</div>
</section>
<section class="swatches" data-wall="white" id="colors" aria-label="Colors">
  ${Object.entries(PALETTE).filter(([n]) => n !== "gray").map(([n, h]) => `<span style="background:#${h};color:${light(h) ? "#111" : "#fff"}"><code>#${n}</code></span>`).join("")}<span class="hex"><code>#any hex</code></span>
</section>`;
