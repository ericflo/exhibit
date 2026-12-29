import { calm, hang, near, start, when } from "./client.js";

const $ = (s, e = document) => e.querySelector(s);

// ---- questions ----
const asks = JSON.parse($("#asks").textContent);
const answer = $(".answer");
document.querySelectorAll("[data-ask]").forEach((b) =>
  b.addEventListener("click", () => {
    const p = hang(answer);
    document.querySelectorAll("[data-ask]").forEach((x) => x.setAttribute("aria-selected", x === b));
    p.first = asks[b.dataset.ask].src;
    p.load(p.first);
    p.stage.restart();
    $(".gist").textContent = asks[b.dataset.ask].gist;
  }),
);

// ---- sounds ----
document.querySelectorAll("[data-hear]").forEach((b) =>
  b.addEventListener("click", () => {
    const p = hang(b.closest("figure") || $("figure", b.closest("section")));
    p.onHear ||= (on) => {
      b.textContent = on ? "Stop" : "Play sound";
      b.classList.toggle("on", on);
    };
    p.stage.hear();
  }),
);

$("[data-rest]").addEventListener("click", () => $(".all .grid").classList.add("open"));

start().then(() => {
  import("./hero.js").then((m) => m.hero($("[data-hero]"), { when, calm }));
  near($(".claims"), () => import("./claims.client.js").then((m) => document.querySelectorAll("[data-claim]").forEach(m.claim)));
  // The bar is hidden until it works, so observe the picture that it belongs to.
  document.querySelectorAll("[data-wind]").forEach((el) => near($("canvas", el.closest("figure")), () => import("./wind.client.js").then((m) => m.wind(el.closest("figure"), { when }))));
  document.querySelectorAll("[data-wrong]").forEach((el) => near(el, () => import("./wrongs.client.js").then((m) => m.wrong(el))));
  near($("[data-film]"), async () => (await import("./film.client.js")).film($("[data-film]"), { when, calm }));
  near($("[data-reads] canvas"), async (canvas) => {
    const { Reader } = await import("../ui/reader.js"),
      el = canvas.closest("[data-reads]");
    const cues = [...el.querySelectorAll("[data-shot]")];
    when(el, (p) => new Reader(p, $(".reads", el), { calm, onShot: (i) => cues.forEach((c, k) => c.classList.toggle("on", k === i)) }));
  });
  if (!calm) near($("[data-ghost]"), async () => (await import("./tree.client.js")).tree($("[data-ghost]"), { when }));
});
