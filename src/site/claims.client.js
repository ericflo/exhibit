import { Code } from "../ui/code.js";
import { proveLater } from "../ui/piece.js";
import { verdict } from "./verdict.js";

const SIGN = { proved: "✓", held: "~", broken: "✗" };
export function claim(el) {
  const box = el.querySelector("[data-code]");
  const [sign, say, how] = ["b", "span", "small"].map((s) => el.querySelector(".verdict " + s));
  let turn = 0;
  const check = async (src, first) => {
    const mine = ++turn;
    const { out, ms } = await proveLater(src);
    if (mine !== turn) return;
    const r = out[0]?.[1];
    el.dataset.claim = r?.status || "none";
    sign.textContent = SIGN[r?.status] || "?";
    say.innerHTML = verdict(r) || "This doesn’t compile yet.";
    how.textContent = r ? `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms in this browser` : "";
  };
  let later;
  const code = new Code(box, {
    label: `Code: ${el.querySelector("h3").textContent}`,
    onChange: (src) => {
      // Only the result of a change is announced, not the ones from when the page is opened.
      el.querySelector(".verdict").setAttribute("aria-live", "polite");
      clearTimeout(later);
      later = setTimeout(() => check(src), 250);
    },
  });
  // Run one proof first, because the timing of the next one would otherwise include compiling this code.
  check(code.src).then(() => check(code.src));
}
