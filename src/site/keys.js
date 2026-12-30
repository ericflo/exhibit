// A row of buttons with a single tab stop. The arrow keys go from one button to the next.
export function row(buttons, moved = () => {}) {
  const only = (b) => buttons.forEach((x) => (x.tabIndex = x === b ? 0 : -1));
  only(buttons[0]);
  buttons.forEach((b, i) => {
    b.addEventListener("focus", () => only(b));
    b.addEventListener("keydown", (e) => {
      const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!k || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const next = buttons[(i + k + buttons.length) % buttons.length];
      next.focus();
      moved(next);
    });
  });
}
