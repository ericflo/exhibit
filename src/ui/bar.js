// A bar that shows the time of a picture. Screen readers say each new value of a slider, on phones even if it doesn't have
// the focus. So while the time runs by itself, this one gets a new value every five seconds, and none while it has the
// focus. What can be seen of it is drawn from --k, which changes with each frame.
//   now   the time in seconds, and most is the end of the bar if it moves
//   runs  whether the time goes by, also if it stands still for a moment, as that of a recording does on a slow computer
//   say   the time in words
//   go    changes the picture to another time, and done is called after that
//   by    how far an arrow key goes, in seconds
// It returns a function that has to be called for each frame.
export function bar(slide, { now, runs, most, go, done, say, by = 1 }) {
  let held = false,
    told = null;
  const tell = () => {
    if (most) slide.max = most();
    slide.value = told = now();
    slide.setAttribute("aria-valuetext", say());
  };
  slide.addEventListener("pointerdown", () => most && (slide.max = most()));
  slide.addEventListener("keydown", (e) => {
    tell(); // Home, End and the page keys do what they always do, from here.
    const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    go(Math.min(+slide.max, Math.max(0, now() + k * by)));
    tell();
    done?.();
  });
  slide.addEventListener("input", () => {
    held = true;
    go(+slide.value);
    slide.setAttribute("aria-valuetext", say());
  });
  slide.addEventListener("change", () => {
    held = false;
    done?.();
  });
  return () => {
    const t = now();
    if (held || document.activeElement === slide || t === told) return;
    if (!runs() || told == null || t < told || t >= told + 5) tell();
  };
}
export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// The same in words, for screen readers
const minutes = (t) => {
  const some = (n, unit) => (n ? [`${n} ${unit}${n === 1 ? "" : "s"}`] : []);
  return [...some(Math.floor(t / 60), "minute"), ...some(Math.floor(t % 60), "second")].join(" ");
};
// What the picture of a scene does
export const playFrom = (title, t) => `Play from ${title || "here"}, ${t < 1 ? "the beginning" : "at " + minutes(t)}`;
