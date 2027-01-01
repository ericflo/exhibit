// A program with its picture, its code, and the results of its claims.
import { reading } from "../lang/ask.js";
import { Stage } from "../stage/stage.js";
import { Code } from "./code.js";

let worker,
  n = 0;
const waiting = new Map();
/* global PROVER */
// Proofs run in a worker. A page that was saved as one file has no script to start a worker from, so there
// they run between frames.
export const settings = { prover: typeof PROVER === "string" ? PROVER : "" };
export function proveLater(src, texts) {
  if (!settings.prover)
    return import("./prover.js").then(({ proveSource }) => {
      const t = performance.now();
      return { out: proveSource(src, texts), ms: performance.now() - t };
    });
  if (!worker) {
    worker = new Worker(settings.prover, { type: "module" });
    worker.onmessage = ({ data }) => (waiting.get(data.id)?.(data), waiting.delete(data.id));
  }
  return new Promise((done) => {
    waiting.set(++n, done);
    worker.postMessage({ id: n, src, texts });
  });
}

export class Piece {
  constructor({ canvas, code, src, theme, stage = {}, edit = true, touch = {}, label, onProof, onAsk, onChange, onFrame, onHear }) {
    this.onProof = onProof;
    this.onHear = onHear;
    this.stage = new Stage(canvas, { theme, touch, ...stage });
    this.src = src ?? code?.textContent ?? "";
    this.first = this.src;
    this.code = code
      ? new Code(code, {
          src: this.src, stage: this.stage, edit, label,
          onChange: (src, how) => {
            this.src = src;
            this.settle();
            if (!how.typed && this.stage.answer) this.stage.dismiss();
            onChange?.(src, how);
          },
        })
      : null;
    const { stage: S, code: C } = this;
    S.onFrame = () => {
      C?.frame();
      onFrame?.(this);
    };
    S.onHear = (on) => {
      C?.hearing(on);
      this.onHear?.(on);
    };
    if (C) S.onFault = (f) => C.stopped(f);
    S.onNumbers = (m) => C?.take(m);
    S.onGrab = () => C && (C.past.push(C.src), (C.future.length = 0));
    S.onAsk = (a) => {
      C?.lens(a?.lens);
      onAsk?.(a);
    };
    S.onOver = (m) => this.point(m);
    S.onPick = (m) => this.point(m, true);
    if (C) C.attach(S);
    else S.load(this.src);
    this.settle(0);
    // The files that the program reads have arrived.
    S.onText = () => {
      C ? (C.run(), C.draw()) : this.load(this.src);
      this.settle(0);
      this.onText?.();
    };
  }
  // Highlights the code that drew a mark.
  point(m, stay) {
    const { code: C, stage: S } = this;
    if (!C || !S.program) return;
    C.notes.get("lit")?.remove();
    C.notes.delete("lit");
    S.hot = m ? (x) => x.i === m.i && x.k === m.k : null;
    if (!m) return;
    const node = S.program.nodes().get(m.i);
    if (node) C.mark("lit", node.s, node.e, "lit" + (stay ? " stay" : ""));
  }
  settle(wait = 350) {
    clearTimeout(this.later);
    const p = this.stage.program;
    if (!p?.keeps.size) {
      this.code?.proofs(null);
      this.onProof?.(null);
      return;
    }
    this.later = setTimeout(async () => {
      const src = this.src;
      const { out, ms } = await proveLater(src, Object.fromEntries(p.texts.map((f) => [f, this.stage.text(f)])));
      if (src !== this.src) return;
      // A program with an error has no results. The picture is still the one before it.
      this.proof = new Map(this.stage.program.src === src ? out : []);
      this.code?.proofs(this.proof);
      this.onProof?.(this.proof, ms);
    }, wait);
  }
  load(src) {
    if (this.code) this.code.set(src);
    else {
      const { stage: S } = this;
      S.load((this.src = src));
      S.onFault?.(S.fault);
      this.settle();
    }
  }
  reset() {
    this.load(this.first);
  }
  destroy() {
    this.stage.destroy();
  }

  // ---- for scripts on the page
  // Puts a dial at a place in its range, from 0 for the start to 1 for the end, and keeps it there. A dial without an
  // end, such as 0.., takes a number of seconds. With null it plays again.
  set(name, place) {
    const { stage: S } = this,
      dial = [...(S.program?.dials.values() ?? [])].find((d) => d.name === name);
    if (!dial) throw new Error(`This program has no dial called ${name}.`);
    if (!S.R.dials.has(dial.id)) S.program.frame();
    if (place == null) S.R.release(dial.id);
    else S.R.hold(dial.id, place);
    if (!S.playing) S.paint(0);
  }
  // The value that a name has at the moment, as text with its unit
  value(name) {
    const { program } = this.stage;
    if (this.read?.program !== program) this.read = { program, of: new Map() };
    const { of } = this.read;
    if (!of.has(name)) of.set(name, program && reading(program, name));
    return of.get(name)?.() ?? null;
  }
  play() {
    this.stage.playing = true;
  }
  pause() {
    this.stage.playing = false;
  }
  restart() {
    this.stage.restart();
  }
}
