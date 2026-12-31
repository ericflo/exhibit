// Mouse and touch input for a picture.
//   move                    sets "mouse" in the program
//   drag a mark             changes the numbers that determine its position
//   drag a view             turns it, and so does dragging something in space, unless a dial moves that
//   click a mark            shows which part of the program drew it
//   click a pixel           explains its color
//   drag over a painting    explains each pixel on the way
import { Grab } from "./grab.js";

export function hands(stage, { grab = true, ask = true, orbit = true } = {}) {
  const c = stage.canvas;
  let down = null,
    sweep = 0;
  const mouse = (e) => {
    const [x, y] = stage.at(e);
    stage.hand = stage.trace = [x, y];
    if (stage.R) stage.R.mouse = stage.cam.from(x, y);
    return [x, y];
  };
  // What is behind the marks
  const ground = () => {
    const g = stage.marks?.find((m) => m.m === "gpu");
    if (g?.cam || stage.program?.turns) return ["view", g];
    return g ? ["paint", g] : [stage.space ? "space" : null];
  };
  const kind = (x, y, slack) => {
    const m = stage.pick(x, y, slack);
    return m ? ["mark", m] : ground();
  };
  const look = (x, y) => {
    const [k, m] = kind(x, y);
    const cursor = (k === "mark" && m.deep && orbit) || k === "view" || k === "space" ? "move" : k === "mark" ? (grab ? "grab" : "pointer") : k === "paint" && ask ? "crosshair" : "default";
    if (c.style.cursor !== cursor) c.style.cursor = cursor;
    const over = k === "mark" ? m : null;
    if (stage.over?.i !== over?.i) {
      stage.over = over;
      stage.onOver?.(over);
    }
  };
  const move = (e) => {
    const [x, y] = mouse(e);
    if (!down) return e.pointerType === "mouse" && look(x, y);
    const dx = x - down.x,
      dy = y - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 4) return;
    if (!down.moved) {
      down.moved = true;
      if (down.kind === "mark" && grab) {
        stage.held = new Grab(stage, down.mark, down.x, down.y, down.among);
        if (stage.held.free) (c.style.cursor = "grabbing"), stage.onGrab?.(stage.held);
        else {
          // If no number moves it, dragging it turns the picture, unless that is flat.
          stage.held = null;
          const [under] = ground();
          if (under === "view" || under === "space") down.kind = under;
        }
      }
    }
    if (stage.held) {
      stage.held.drag(x, y);
      if (!stage.playing) stage.paint(0);
    } else if (down.kind === "view" && orbit) {
      stage.orbit = [down.orbit[0] - dx * 0.006, Math.max(-1.4, Math.min(1.4, down.orbit[1] + dy * 0.006)), down.orbit[2]];
      if (!stage.playing) stage.paint(0);
    } else if (down.kind === "space" && orbit) {
      stage.cam.yaw = down.yaw + dx * 0.008;
      stage.cam.pitch = Math.max(-1.5, Math.min(1.5, down.pitch + dy * 0.006));
      stage.turning = true;
      if (!stage.playing) stage.paint(0);
    } else if (down.kind === "paint" && ask && down.sweeps) {
      // At most once per frame, because an explanation takes longer than a mouse event.
      sweep ||= requestAnimationFrame(() => {
        sweep = 0;
        if (down?.moved) stage.ask(...stage.hand, true);
      });
    }
  };
  const press = (e) => {
    if (e.button) return;
    const [x, y] = mouse(e);
    const [k, mark] = kind(x, y, e.pointerType === "mouse" ? 9 : 18);
    // If the program uses the pointer, dragging already has a meaning.
    const sweeps = e.pointerType === "mouse" && !stage.program?.points;
    down = { x, y, kind: k, mark, sweeps, among: stage.marks, orbit: [...stage.orbit], yaw: stage.cam.yaw, pitch: stage.cam.pitch };
    if (k === "mark" || k === "view" || k === "space" || sweeps) c.setPointerCapture?.(e.pointerId);
    if (k === "mark" && !mark.deep && e.pointerType !== "mouse") e.preventDefault();
  };
  const lift = (e) => {
    const d = down;
    down = null;
    if (!d) return;
    const [x, y] = mouse(e);
    if (sweep) cancelAnimationFrame(sweep), (sweep = 0), stage.ask(x, y, true);
    if (stage.held) {
      const g = stage.held;
      stage.held = null;
      stage.onDrop?.(g);
    } else if (!d.moved && e.type !== "pointercancel") {
      if (d.kind === "mark") stage.onPick?.(d.mark, x, y);
      else if ((d.kind === "view" || d.kind === "paint") && ask) stage.ask(x, y);
    }
    look(x, y);
    if (e.pointerType !== "mouse") leave();
  };
  const leave = () => {
    if (!down) (stage.hand = null), (stage.rest = 2);
    if (stage.over) (stage.over = null), stage.onOver?.(null);
  };
  // On a touch screen, a finger on something that can be dragged should drag it instead of scrolling. What is in space may
  // fill the whole screen, so a finger turns it to the sides and scrolls up and down.
  const touch = (e) => {
    if (e.touches.length > 1) return;
    const [x, y] = stage.at(e.touches[0]);
    const m = grab && stage.pick(x, y, 18);
    if (m && !m.deep) e.preventDefault();
  };
  const key = (e) => e.key === "Escape" && stage.answer && stage.dismiss();
  addEventListener("keydown", key);
  c.addEventListener("touchstart", touch, { passive: false });
  c.style.touchAction = "pan-y";
  const on = [["pointermove", move], ["pointerdown", press], ["pointerup", lift], ["pointercancel", lift], ["pointerleave", leave]];
  on.forEach(([k, f]) => c.addEventListener(k, f));
  return () => (on.forEach(([k, f]) => c.removeEventListener(k, f)), c.removeEventListener("touchstart", touch), removeEventListener("keydown", key));
}
