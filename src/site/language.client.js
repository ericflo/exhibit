import { SECTIONS } from "../lang/std.js";
import { compile, Fault } from "../lang/program.js";
import { flatten } from "../lang/run.js";
import { Piece } from "../ui/piece.js";
import { faceOf } from "../lang/type.js";
import { summon } from "../stage/faces.js";
import { calm, near, ready, start, themeFor } from "./client.js";
import { row } from "./keys.js";
import { SPECIMENS } from "./specimens.js";

const $ = (s) => document.querySelector(s);
const items = new Map(SECTIONS.flatMap((s) => s.items.map((i) => [i.name, i])));
const show = $("[data-show]"),
  words = $(".words");
let piece,
  pinned = null,
  now = null;
function put(name) {
  if (name === now || !items.has(name)) return;
  now = name;
  const { sig, doc } = items.get(name);
  $("[data-sig]").textContent = sig;
  $("[data-doc]").textContent = doc;
  words.querySelector(".on")?.classList.remove("on");
  words.querySelector(`[data-word="${name}"]`).classList.add("on");
  const src = SPECIMENS[name];
  if (!piece) {
    piece = new Piece({ canvas: show.querySelector("canvas"), code: show.querySelector("[data-code]"), src, theme: themeFor(show), stage: { base: "/", pad: 0.09, scale: 1.35 }, label: "Code of the example" });
    if (calm) piece.stage.rests();
  } else {
    piece.stage.dismiss();
    piece.load(src);
    piece.stage.restart();
  }
}
// Until somebody chooses an example, the page goes through them by itself.
let tour;
const wander = () => {
  const all = "polar trail bars hue morph sunflower axes spectrum curve arrow glow polygon all noise plot view row turn".split(" ").filter((n) => items.has(n));
  let i = 0;
  tour = setInterval(() => document.visibilityState === "visible" && put(all[++i % all.length]), 3200);
};
const mine = () => clearInterval(tour);
ready().then(() => {
  const asked = decodeURIComponent(location.hash.slice(1));
  near(show, () => {
    put(items.has(asked) ? (pinned = asked) : "polar");
    // On a small screen the example is above the list, which would move with every example.
    if (!pinned && !calm && getComputedStyle(show).position === "sticky") wander();
  });
  if (items.has(asked)) scrollTo(0, 0);
});
let rest;
words.addEventListener("pointerover", (e) => {
  const w = e.target.closest("[data-word]");
  if (!w || e.pointerType === "touch") return;
  mine();
  clearTimeout(rest);
  rest = setTimeout(() => put(w.dataset.word), 70);
});
// Moving the pointer from the text to the picture shouldn't change the picture.
words.addEventListener("pointerleave", () => {
  clearTimeout(rest);
  if (pinned) put(pinned);
});
words.addEventListener("focusin", (e) => (mine(), put(e.target.dataset.word)));
words.addEventListener("click", (e) => {
  const w = e.target.closest("[data-word]");
  if (!w) return;
  e.preventDefault();
  mine();
  // On a small screen the example is above the list, which is long. Put it under the row that was tapped, and leave that
  // row where it is.
  if (getComputedStyle(show).position === "static") {
    const { top } = w.getBoundingClientRect();
    w.closest("p").after(show);
    scrollBy({ top: w.getBoundingClientRect().top - top, behavior: "instant" });
  }
  put((pinned = w.dataset.word));
  history.replaceState(null, "", "#" + pinned);
  if (show.getBoundingClientRect().bottom > innerHeight) show.scrollIntoView({ block: "nearest", behavior: calm ? "instant" : "smooth" });
});
show.addEventListener("pointerdown", mine);

// The calculator, for expressions with units.
const sum = $("[data-sum]"),
  total = $("[data-total]");
const work = () => {
  const src = sum.value.trim();
  total.classList.remove("wrong");
  if (!src) return void (total.textContent = "");
  try {
    const p = compile(src);
    p.frame();
    const [m] = flatten(p.frame());
    total.textContent = m?.m === "text" ? m.s : "That’s a picture, not a number.";
    total.classList.toggle("small", total.textContent.length > 14);
  } catch (e) {
    total.classList.add("wrong");
    total.textContent = e instanceof Fault ? e.message : "Something went wrong.";
  }
};
sum.addEventListener("input", work);
$(".tries").addEventListener("click", (e) => {
  const b = e.target.closest("[data-try]");
  if (b) (sum.value = b.dataset.try), work();
});

// Each typeface is shown in itself once it is near, and in another weight when that is chosen.
const wear = (li, b) => {
  const { id } = faceOf(`${li.dataset.face} ${b.dataset.weight}`);
  li.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  summon([id]).then(() => b.getAttribute("aria-pressed") === "true" && (li.querySelector("b").style.fontFamily = `"${id}"`));
};
document.querySelectorAll("[data-face]").forEach((li) => near(li, () => wear(li, li.querySelector("button"))));
$("[data-types]").addEventListener("click", (e) => e.target.dataset.weight && wear(e.target.closest("[data-face]"), e.target));
row([...document.querySelectorAll("[data-weight]")]);
start();
