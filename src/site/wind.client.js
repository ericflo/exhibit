import { bar } from "../ui/bar.js";

// The time bar of a picture on the home page. It covers everything that has been shown so far, and after
// winding back the picture continues from there.
export function wind(figure, { when }) {
  const box = figure.querySelector("[data-wind]"),
    slide = box.querySelector("input"),
    told = box.querySelector("output");
  when(figure, ({ stage: S }) => {
    let far = +slide.max,
      held = null,
      shown = null;
    const ride = bar(slide, {
      now: () => S.R.clock,
      runs: () => S.playing,
      most: () => far,
      say: () => `${S.R.clock.toFixed(1)} seconds`,
      go: (t) => {
        held ??= { on: S.playing };
        S.playing = false;
        S.R.clock = t;
        S.paint(0);
      },
      done: () => {
        if (held?.on) S.playing = true;
        held = null;
      },
    });
    const tell = () => {
      const t = S.R.clock;
      far = Math.max(far, t);
      ride();
      const text = `${t.toFixed(1)} s`;
      if (text === shown) return;
      shown = text;
      told.textContent = text;
      box.style.setProperty("--k", (t / far).toFixed(4));
    };
    const was = S.onFrame;
    S.onFrame = (s) => (was?.(s), tell());
    box.classList.add("ready");
    tell();
  });
}
