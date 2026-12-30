// A bar that shows the time of a picture. A screen reader says each new value of a slider that has the focus, so then its
// value stays the same until somebody presses a key or drags it. now is the time, most is the end of the bar if it
// moves, go changes the picture to another time, done is called after that, and by is how far an arrow key goes, in seconds.
// The function that it returns is called for each frame.
export function bar(slide, { now, most, go, done, say, by = 1 }) {
  let held = false;
  const tell = () => {
    if (most) slide.max = most();
    slide.value = now();
    slide.setAttribute("aria-valuetext", say());
  };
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
  return () => held || document.activeElement === slide || tell();
}
