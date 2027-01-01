// Exhibit for other web pages, in one file without dependencies.
//
//   <script src="exhibit.js"></script>
//   <script type="text/exhibit">dot(polar(√n, n * 137.5°)) for n in 1..500</script>
//
// The picture appears in place of the script, in the color of the text around it.
//   data-code     shows the program beside the picture, where it can be edited
//   data-height   the height of the picture: 400 for pixels, or a CSS length such as 60vh (default 24rem)
//   data-fill     fills the parent element, or the window if that is the body
//   data-scroll   for a film: its sentences scroll, and scrolling moves the picture
//
// Exhibit.show(element, program, options) does the same from JavaScript. The figure's property "piece", which show also
// returns, has set("w", 0.5), value("w"), play(), pause() and restart().
import css from "../ui/code.css";
import reads from "../ui/reader.css";
import tells from "../ui/teller.css";
import { compile, Fault } from "../lang/program.js";
import { prove } from "../lang/prove.js";
import { Piece } from "../ui/piece.js";
import { Reader } from "../ui/reader.js";
import { Teller, vows } from "../ui/teller.js";
import { Stage } from "../stage/stage.js";

const colorOf = (s, or) => {
  const m = s.match(/[\d.]+/g)?.map(Number);
  return m && m[3] !== 0 ? [m[0] / 255, m[1] / 255, m[2] / 255, 1] : or;
};
// The colors of the page at this place.
export function themeAt(el) {
  const ink = colorOf(getComputedStyle(el).color, [0.07, 0.07, 0.09, 1]);
  let paper = null;
  for (let e = el; e && !paper; e = e.parentElement) paper = colorOf(getComputedStyle(e).backgroundColor, null);
  return { ink, paper: paper || [1, 1, 1, 1] };
}
let styled;
function style() {
  if (styled) return;
  styled = document.createElement("style");
  styled.textContent = `${css}
${reads}
${tells}
.exhibit { margin: 0; position: relative; }
.exhibit > canvas { display: block; width: 100%; }
.exhibit.fill { height: 100%; min-height: 320px; display: grid; }
.exhibit > .teller { order: 1; }
.exhibit > .code { order: 2; }
.exhibit.speaks.fill { grid-template-rows: minmax(0, 1fr) auto; }
.exhibit.speaks.has-code.fill { grid-template-rows: minmax(320px, 1fr) auto auto; }
.exhibit.fill > canvas { height: 100%; min-height: 0; }
.exhibit.has-code { display: grid; gap: 1.5rem; }
.exhibit > .code { overflow-x: auto; overflow-y: hidden; }
.exhibit.told > .code { margin: 0 5vw 12vh; }
.exhibit > .hearit { position: absolute; left: 1rem; bottom: 1rem; border: 0; padding: .6em 1em; font: 700 1rem "Exhibit Sans", system-ui, sans-serif; background: var(--ink); color: var(--paper); cursor: pointer; }
.exhibit.fill > .code { padding: 0; margin: clamp(16px, 4vw, 56px); overflow: auto; align-self: start; max-height: calc(100% - clamp(32px, 8vw, 112px)); }
.exhibit.speaks > .hearit { top: 1rem; bottom: auto; }
@media (min-width: 900px) { .exhibit.has-code.fill { grid-template-columns: minmax(0, 45fr) minmax(0, 55fr); gap: 0; } .exhibit.has-code.fill > canvas { grid-column: 2; grid-row: 1; } .exhibit.has-code.fill > .code { grid-column: 1; grid-row: 1; } .exhibit.has-code.fill.painted > canvas { mask-image: linear-gradient(90deg, transparent, #000 9%); } .exhibit.speaks.has-code.fill { grid-template-rows: minmax(0, 1fr) auto; } .exhibit.speaks.has-code.fill > .code { grid-row: 1 / 3; } .exhibit.speaks.has-code.fill > .teller { grid-column: 2; } }`;
  document.head.prepend(styled);
}
// Puts a program into an element, and returns an object to control it with.
export function show(el, src, { code = false, height, fill = false, scroll = false, label = "A picture made with Exhibit", onFrame, ...stage } = {}) {
  style();
  const fig = document.createElement("figure");
  if (scroll) fill = false;
  fig.className = "exhibit" + (fill ? " fill" : "") + (code && !scroll ? " has-code" : "") + (scroll ? " told" : "");
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  let reads = null;
  if (scroll) {
    reads = document.createElement("div");
    reads.className = "reads";
    reads.innerHTML = '<div class="sight"></div><div class="script"></div>';
    reads.firstChild.append(canvas);
    fig.append(reads);
  } else {
    if (!fill) canvas.style.height = height > 0 ? `${height}px` : CSS.supports("height", height) ? height : "24rem";
    fig.append(canvas);
  }
  let box = null;
  if (code) {
    box = document.createElement("div");
    fig.append(box);
  }
  el.append(fig);
  const theme = themeAt(fig);
  fig.style.setProperty("--ink", `rgb(${theme.ink.slice(0, 3).map((x) => Math.round(x * 255)).join(" ")})`);
  fig.style.setProperty("--paper", `rgb(${theme.paper.slice(0, 3).map((x) => Math.round(x * 255)).join(" ")})`);
  // If the program has a page to itself, long lines get smaller letters so that they fit.
  const fit = () => {
    if (!piece || !box || !fill) return;
    const all = piece.src.split("\n"),
      size = Math.min(box.clientWidth / (Math.max(24, ...all.map((l) => l.length + (/^\s*keep\b/.test(l) ? 22 : 0))) * 0.615), (fig.clientHeight * 0.88) / (all.length * 1.72));
    box.style.setProperty("--fs", `${Math.max(10.5, Math.min(20, size))}px`);
    fig.classList.toggle("painted", !!piece.stage.program?.painted);
  };
  let later;
  const piece = new Piece({ canvas, code: box, src: src.replace(/^\n+|\s+$/g, ""), theme, stage, label, onFrame, onChange: () => (clearTimeout(later), (later = setTimeout(fit, 400))) });
  fig.piece = piece;
  fit();
  if (box && fill) addEventListener("resize", fit);
  // Without the code, an error is shown under the picture.
  if (!box) {
    const note = Object.assign(document.createElement("p"), { hidden: true });
    fig.append(note);
    piece.stage.onFault = (f) => {
      note.hidden = !f || !!f.waits;
      note.textContent = f ? `${f.message} ${f.hint || ""}` : "";
    };
    piece.stage.onFault(piece.stage.fault);
  }
  const equip = () => equipped(piece, { fig, canvas, box, reads });
  if (piece.stage.fault?.waits) piece.onText = equip;
  else equip();
  return piece;
}
// What is around the picture depends on the program. If it reads files, it can only be compiled when they are there.
function equipped(piece, { fig, canvas, box, reads }) {
  // If the code is shown, the word "sound" in it is the button. A film has one that also plays its voice.
  if (!box && piece.stage.program?.hears && !piece.stage.program.film) {
    const b = document.createElement("button");
    Object.assign(b, { type: "button", className: "hearit", textContent: "Play sound", onclick: () => piece.stage.hear() });
    piece.onHear = (on) => (b.textContent = on ? "Stop" : "Play sound");
    fig.append(b);
  }
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) piece.stage.playing = false;
  // A film without a recording is read aloud by the browser when somebody starts it. Until then its sentences are shown as text.
  if (!reads && piece.stage.program?.film) {
    piece.teller = new Teller(piece, { calm });
    fig.classList.add("speaks");
    canvas.after(piece.teller.el);
  }
  if (!box && piece.stage.program && [...piece.stage.program.keeps.values()].some((k) => k.note))
    piece.onProof = (proof) => {
      const list = vows(piece.stage.program, proof);
      if (list) canvas.after(list);
    };
  if (reads && piece.stage.program?.film) piece.reader = new Reader(piece, reads, { calm });
  else if (reads && piece.stage.program) reads.replaceWith(Object.assign(document.createElement("p"), { textContent: "data-scroll needs a film, and this program has none." }));
}
function find() {
  for (const s of document.querySelectorAll('script[type="text/exhibit"]:not([data-shown])')) {
    s.dataset.shown = "";
    const box = document.createElement("div");
    // Without a <body> tag, a script at the top of a file belongs to the head.
    if (s.closest("head")) document.body.append(box);
    else s.after(box);
    if ("fill" in s.dataset) {
      const { marginTop, marginBottom } = getComputedStyle(document.body);
      box.style.height = box.parentElement === document.body ? `calc(100dvh - ${marginTop} - ${marginBottom})` : "100%";
    }
    show(box, s.textContent.replace(/<\\\//g, "</"), { code: "code" in s.dataset, height: s.dataset.height, fill: "fill" in s.dataset, scroll: "scroll" in s.dataset, label: s.dataset.label });
  }
}
if (typeof document !== "undefined") {
  document.body && document.readyState !== "loading" ? find() : addEventListener("DOMContentLoaded", find);
}
export { compile, prove, Fault, Piece, Stage };
