import { Piece } from "../ui/piece.js";
import { themeFor } from "./client.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function wrong(el) {
  const fix = JSON.parse(el.dataset.wrong);
  const says = el.querySelector(".says"),
    [what, how] = says.children,
    button = el.querySelector("button");
  const p = new Piece({ canvas: el.querySelector("canvas"), code: el.querySelector("[data-code]"), theme: themeFor(el), label: `Code: ${el.getAttribute("aria-label")}`, stage: { pad: 0.1 } });
  const first = p.first,
    right = first.replace(...fix);
  // The message is shown in place of the picture.
  const tell = () => {
    const f = p.code.fault;
    el.classList.toggle("right", !f);
    if (f) (what.textContent = f.message), (how.textContent = f.hint || "");
    button.textContent = f ? "Fix it" : "Break it again";
  };
  p.code.onFault = tell;
  let busy = 0;
  button.addEventListener("click", async () => {
    const mine = ++busy;
    // The errors that come up while it is typed aren't announced.
    says.setAttribute("aria-live", "off");
    const goal = p.code.fault ? right : first;
    // Types the correction letter by letter, and leaves the parts at both ends that are already right.
    const from = p.code.src;
    let a = 0,
      b = 0;
    while (a < from.length && a < goal.length && from[a] === goal[a]) a++;
    while (b < from.length - a && b < goal.length - a && from.at(-1 - b) === goal.at(-1 - b)) b++;
    const tail = from.slice(from.length - b),
      cut = from.slice(a, from.length - b),
      add = goal.slice(a, goal.length - b);
    const speed = Math.min(70, 900 / Math.max(1, cut.length + add.length));
    for (let i = cut.length - 1; i >= 0; i--) (p.code.set(from.slice(0, a) + cut.slice(0, i) + tail, { typed: true }), await wait(speed));
    for (let i = 1; i <= add.length && mine === busy; i++) (p.code.set(from.slice(0, a) + add.slice(0, i) + tail, { typed: i < add.length }), await wait(speed));
    if (mine === busy) says.setAttribute("aria-live", "polite"), p.code.set(goal), p.stage.restart();
  });
  tell();
}
