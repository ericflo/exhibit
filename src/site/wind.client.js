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
    const tell = () => {
      const t = S.R.clock;
      far = Math.max(far, t);
      const text = `${t.toFixed(1)} s`;
      if (text === shown) return;
      shown = text;
      slide.max = far;
      slide.value = t;
      slide.setAttribute("aria-valuetext", `${t.toFixed(1)} seconds`);
      told.textContent = text;
      box.style.setProperty("--k", (t / far).toFixed(4));
    };
    const was = S.onFrame;
    S.onFrame = (s) => (was?.(s), tell());
    slide.addEventListener("input", () => {
      held ??= { on: S.playing };
      S.playing = false;
      S.R.clock = +slide.value;
      S.paint(0);
    });
    slide.addEventListener("change", () => {
      if (held?.on) S.playing = true;
      held = null;
    });
    box.classList.add("ready");
    tell();
  });
}
