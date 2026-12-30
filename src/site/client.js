// Starts the pictures on a page when they are about to become visible.
import { Piece } from "../ui/piece.js";
import { steady } from "../ui/steady.js";
import { WALLS, rgb } from "./walls.js";

steady();

export const themeFor = (el) => {
  const w = WALLS[el.closest("[data-wall]")?.dataset.wall || "white"];
  return { ink: [...rgb(w.ink), 1], paper: [...rgb(w.paper), 1] };
};
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const pieces = new Map();
const waiting = new Map();
const jobs = new Map();
const eyes = new IntersectionObserver(
  (list) => {
    for (const e of list) if (e.isIntersecting) eyes.unobserve(e.target), jobs.get(e.target).forEach((f) => f(e.target));
  },
  { rootMargin: "700px 0px" },
);
// Pictures are started between frames, the closest one first. One that has been scrolled past waits until it is close again.
const due = new Set();
let starting = false;
const soon = new IntersectionObserver(
  (list) => {
    for (const e of list) e.isIntersecting ? due.add(e.target) : due.delete(e.target);
    if (due.size && !starting) (starting = true), requestAnimationFrame(startNext);
  },
  { rootMargin: "700px 0px" },
);
function startNext() {
  const from = performance.now(),
    away = (el) => {
      const r = el.getBoundingClientRect();
      return Math.max(0, r.top - innerHeight, -r.bottom);
    };
  for (const [el] of [...due].map((el) => [el, away(el)]).sort((a, b) => a[1] - b[1])) {
    due.delete(el);
    soon.unobserve(el);
    hang(el.closest("[data-piece]"));
    if (performance.now() - from > 6) break;
  }
  starting = due.size > 0;
  if (starting) requestAnimationFrame(startNext);
}
// Calls a function when an element is about to become visible.
export function near(el, f) {
  if (!el) return;
  jobs.set(el, [...(jobs.get(el) || []), f]);
  eyes.observe(el);
}
export function hang(el) {
  if (pieces.has(el)) return pieces.get(el);
  const code = el.querySelector("[data-code]");
  const src = (code ?? el.querySelector("script"))?.textContent.trimEnd();
  const p = new Piece({ canvas: el.querySelector("canvas"), code, src, theme: themeFor(el), stage: { base: "/", scale: +(el.dataset.scale || 1), ...(el.dataset.pad && { pad: +el.dataset.pad }) }, label: ["Code", el.querySelector("canvas").getAttribute("aria-label")].filter(Boolean).join(": ") });
  // On a wide screen, a view can be placed to the side of its program.
  if (el.dataset.lean && innerWidth > 1000) p.stage.lean = [+el.dataset.lean, 0];
  if (calm) p.stage.rests(+(el.dataset.rest || 4));
  pieces.set(el, (el.piece = p));
  waiting.get(el)?.forEach((f) => f(p));
  return p;
}
export const when = (el, f) => (pieces.has(el) ? f(pieces.get(el)) : waiting.set(el, [...(waiting.get(el) || []), f]));
// The layout of a picture depends on the width of text, so load the fonts first.
export const ready = () =>
  Promise.race([Promise.all(['500 20px "Exhibit Sans"', '700 20px "Exhibit Sans"', '500 20px "Exhibit Mono"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
// The footer of every page.
function foot() {
  document.querySelectorAll("[data-copy]").forEach((el) => {
    const src = () => (el.dataset.here == null ? el.textContent : el.textContent.replace("/llms.txt", location.origin + "/llms.txt")).replaceAll('src="/', `src="${location.origin}/`);
    const b = document.createElement("button");
    b.className = "copy";
    b.textContent = "Copy";
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(src());
        b.textContent = "Copied";
      } catch {
        getSelection().selectAllChildren(el);
        b.textContent = "Selected";
      }
      setTimeout(() => (b.textContent = "Copy"), 1800);
    });
    el.after(b);
  });
  const own = document.querySelector("[data-own]");
  const ask = (e) => {
    e.preventDefault();
    location.href = `/play/#lilac=${encodeURIComponent(own.querySelector("textarea").value.replace(/\s+/g, " ").trim() || "untitled")}`;
  };
  own?.addEventListener("submit", ask);
  own?.querySelector("textarea").addEventListener("keydown", (e) => e.key === "Enter" && ask(e));
  const name = document.querySelector("[data-dots]");
  if (name) near(name, dots);
}
// The dots over the letters i are dropped from above by a program, each time the word becomes visible.
function dots(name) {
  const canvas = name.querySelector("canvas");
  const measure = () => {
    const em = parseFloat(getComputedStyle(name).fontSize);
    const at = [...name.querySelectorAll("i")].map((el) => ((el.offsetLeft + el.offsetWidth / 2 - canvas.offsetLeft) / em).toFixed(4));
    const src = `drop(from) = flow (y: from, y': 0) {
  y'' = -7
  when y == 0 => y' = -0.5y'
}
circle(0.107).at(${at[0]}, 0.685 + drop(0.9).y)
circle(0.107).at(${at[1]}, 0.685 + drop(1.3).y)`;
    // The canvas reaches from above the letters to below them. Their baseline is 0.142em above its bottom.
    return { src, frame: [0, -0.142, canvas.clientWidth / em, canvas.clientHeight / em - 0.142] };
  };
  document.fonts.ready.then(() => {
    const { src, frame } = measure();
    const piece = new Piece({ canvas, src, theme: themeFor(name), stage: { base: "/", pad: 0, frame } });
    if (calm) return piece.stage.rests(9);
    new IntersectionObserver((list) => list.at(-1).isIntersecting && piece.stage.restart(), { threshold: 0.35 }).observe(name);
    addEventListener("resize", () => {
      const { src, frame } = measure();
      piece.stage.frame = frame;
      piece.load(src);
    });
  });
}
export async function start() {
  await ready();
  foot();
  // Observe the canvas, because the figure may have no box of its own.
  document.querySelectorAll("[data-piece] canvas").forEach((el) => soon.observe(el));
}
