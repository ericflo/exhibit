// A drawn hand that demonstrates how a picture can be used, until the reader moves the pointer.
import { Grab } from "../stage/grab.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export class Ghost {
  constructor(piece, el) {
    this.piece = piece;
    this.home = el;
    this.el = document.createElement("span");
    this.el.className = "ghost";
    this.el.setAttribute("aria-hidden", "true");
    el.append(this.el);
    this.at = null;
    const stop = () => this.quit();
    el.addEventListener("pointerdown", stop, { capture: true });
    el.addEventListener("focusin", stop);
    piece.stage.canvas.addEventListener("pointermove", (e) => e.pointerType === "mouse" && (this.hush = performance.now() + 4000));
  }
  quit() {
    this.over = true;
    this.el.remove();
    this.drop?.();
  }
  get free() {
    const { stage: S } = this.piece;
    return !this.over && S.awake && document.visibilityState === "visible" && !(performance.now() < this.hush);
  }
  // Moves there, calling back on the way.
  glide(to, ms, each) {
    const from = this.at || to;
    const c = this.piece.stage.canvas;
    const t0 = performance.now();
    return new Promise((done) => {
      const step = (now) => {
        if (this.over) return done(false);
        const u = Math.min(1, (now - t0) / ms),
          k = u * u * (3 - 2 * u);
        this.at = from.map((v, i) => v + (to[i] - v) * k);
        this.el.style.transform = `translate(${c.offsetLeft + this.at[0]}px, ${c.offsetTop + this.at[1]}px)`;
        each?.(...this.at);
        u < 1 ? requestAnimationFrame(step) : done(true);
      };
      requestAnimationFrame(step);
    });
  }
  show(yes) {
    this.el.classList.toggle("on", yes);
  }
  press(yes) {
    this.el.classList.toggle("down", yes);
  }
  // Takes hold of the mark near a point and drags it along a list of offsets.
  async pull(x, y, path) {
    const { stage: S } = this.piece;
    const mark = S.pick(x, y);
    if (!mark) return;
    await this.glide([x, y], 900);
    if (this.over) return;
    this.press(true);
    await wait(250);
    const g = new Grab(S, mark, x, y);
    if (this.over || !g.free) return this.press(false);
    S.held = g;
    this.drop = () => ((S.held = null), (this.drop = null));
    for (const [dx, dy, ms] of path) if (!(await this.glide([x + dx, y + dy], ms, (a, b) => S.held === g && g.drag(a, b)))) break;
    this.drop?.();
    this.press(false);
  }
}
export { wait };
