// The picture at the top of the home page. Until somebody clicks on it, it demonstrates that this is possible.
import { Ghost, wait } from "./ghost.js";

const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const turned = (a, b) => (Math.acos(Math.min(1, Math.max(-1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * 180) / Math.PI;
// Describes the path of a ray of light, from the points that were computed for it.
export function story({ points, marks }) {
  const eye = points[0];
  const start = sub(points[1], eye);
  const gas = marks.filter((m) => m.color && Math.max(...m.color) > 0.03);
  const way = (i) => sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i)]);
  const angle = (i) => turned(start, way(i));
  const bent = (x) => (x < 0.05 ? "didn’t bend it" : x < 0.5 ? "bent it by less than 1°" : `bent it by ${Math.round(x)}°`);
  const [first] = gas;
  if (first) {
    const behind = dot(first.p, eye) < 0;
    const i = Math.max(0, Math.floor(first.at) - 1);
    // Which side of the hole it passed, from the point where it came closest.
    const near = points.slice(0, i + 2).reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
    if (behind) return [`This light comes from the back of the disk.`, `Gravity ${bent(angle(i))} as it passed ${near[2] > 0 ? "over" : "under"} the hole.`];
    return [`This light comes from gas in front of the hole.`, `Gravity ${bent(angle(i))} on the way to the camera.`];
  }
  if (Math.hypot(...points.at(-1)) < 2) return ["This is the shadow of the hole.", "Traced back from the camera, this path ends in the hole, so no light comes from this direction."];
  return ["This is the sky behind the hole.", `The path misses the gas. Gravity ${bent(angle(points.length - 3))} on the way to the camera.`];
}

export function hero(el, { when, calm }) {
  when(el, async (p) => {
    const { stage: S } = p;
    const told = document.querySelector(".told");
    // The first text is the longest. On a phone it keeps its room while another one is shown, so that the page below doesn't move.
    const intro = told.innerHTML,
      spacer = `<span class="spacer" aria-hidden="true">${intro}</span>`;
    // Let gravity rise once, then keep it.
    const g = [...S.program.dials.values()].find((d) => d.name === "gravity");
    let mine = true;
    const was = S.onFrame;
    S.onFrame = (s) => {
      was?.(s);
      const c = g && S.R.dials.get(g.id);
      if (mine && c && c.held == null && S.R.position(c) > 0.995) S.R.hold(g.id, 1);
    };
    const old = S.onAsk;
    S.onAsk = (a) => {
      old?.(a);
      // The demonstration isn't announced, but the answer to a click is.
      told.setAttribute("aria-live", mine ? "off" : "polite");
      told.classList.toggle("spaced", !!a);
      if (!a) return (told.innerHTML = intro);
      const [what, how] = story(a.journey);
      told.innerHTML = `<span><b>${what}</b> ${how} The numbers in the code are the values along this path.</span>${spacer}`;
    };
    el.addEventListener("pointerdown", () => (mine = false), { capture: true });
    if (calm) return;
    // Demonstrates a click until the reader moves the pointer. Positions are fractions of the picture's height.
    const ghost = new Ghost(p, el);
    const spots = [[0, 0.24], [0.14, 0.1], [0.05, 0.03]];
    await wait(4200);
    for (let i = 0; !ghost.over; ) {
      if (!ghost.free || S.ray) {
        await wait(600);
        continue;
      }
      const [x, y] = spots[i++ % spots.length];
      const [cx, cy] = S.middle();
      const to = [cx + x * S.h, cy - y * S.h];
      ghost.at ||= [to[0] - 160, to[1] + 220];
      ghost.show(true);
      if (!(await ghost.glide(to, 1500))) break;
      ghost.press(true);
      await wait(180);
      if (ghost.over) break;
      S.ask(...to);
      ghost.press(false);
      await wait(700);
      ghost.show(false);
      await wait(9500);
      if (!ghost.over && S.ray) S.dismiss();
      await wait(5200);
    }
  });
}
