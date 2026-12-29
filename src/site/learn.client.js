import { calm, near, start, when } from "./client.js";

// The lines that are new since the step before, in order.
function fresh(was, now) {
  const a = was.split("\n"),
    b = now.split("\n"),
    bare = (l) => l.trim();
  const best = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = bare(a[i]) === bare(b[j]) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; j < b.length; ) {
    if (i < a.length && bare(a[i]) === bare(b[j])) i++, j++;
    else if (i < a.length && best[i + 1][j] >= best[i][j + 1]) i++;
    else out.push(j++);
  }
  return out.filter((j) => bare(b[j]));
}

const steps = [...document.querySelectorAll("[data-step]")];
const words = steps.map((el) => el.querySelector("[data-code]").textContent.trimEnd());
steps.forEach((el, i) =>
  when(el, (piece) => {
    if (!i || el.closest('[data-film], [data-room="real"]')) return;
    const show = () => {
      const { code, src } = piece;
      code.unnote("new");
      const at = [0];
      for (const l of src.split("\n")) at.push(at.at(-1) + l.length + 1);
      for (const j of fresh(words[i - 1], src)) code.mark("new" + j, at[j], at[j + 1] - 1, "plus");
    };
    show();
    el.querySelector("textarea").addEventListener("input", show);
  }),
);

// The reader's own throw is kept.
document.querySelectorAll("[data-hold]").forEach((el) =>
  when(el, ({ stage }) => {
    const [d] = stage.program.dials.values();
    const [from, to] = d.ends.map(([a, b]) => +stage.program.src.slice(a, b));
    stage.R.hold(d.id, (el.dataset.hold - from) / (to - from));
  }),
);

start().then(() => {
  // The film starts from the beginning when it becomes visible.
  if (!calm)
    document.querySelectorAll("[data-fresh]").forEach((el) => when(el, (piece) => new IntersectionObserver((list) => list.at(-1).isIntersecting && piece.stage.restart(), { threshold: 0.3 }).observe(el.querySelector("canvas"))));
  near(document.querySelector("[data-film]"), async () => (await import("./film.client.js")).film(document.querySelector("[data-film]"), { when, calm }));
});
