// The code editor. A plain textarea does the typing. Under it, the same text is drawn with its colors. On top
// of it are the controls that depend on the program: the dials, the values of lines, and the results of
// claims.
import { announce } from "./announce.js";
import { glean, lex, retype, staged, WORDS } from "../lang/lex.js";
import { COLORS, STD, constant } from "../lang/std.js";
import { cellsIn, recell } from "../lang/table.js";
import { UNITS, digits, unitOf } from "../lang/types.js";
import { definition, fileAt } from "../lang/words.js";
import { tidy } from "../stage/grab.js";
import { Help, dragged } from "./help.js";

const BLOCK = 40, // lines
  SHORT = 200; // A program with fewer lines has all of its colors all the time.
const follow = (to) => (dragged("lead"), to.go());
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = (c) => `rgb(${c.slice(0, 3).map((x) => Math.round(255 * Math.min(1, Math.max(0, x)))).join(" ")})`;

// #ink and #paper depend on the page, so they aren't colored.
const paintOf = (name) => {
  const c = COLORS(name);
  return Array.isArray(c) ? c : null;
};

// Tokens and comments, each with the class that it is drawn in. The numbers and signs around the names are paler, except for
// those of a range and the number that a name stands for, as in x = 5.
export function paintCode(src, tints = new Map()) {
  const toks = glean(src);
  const out = [];
  const dots = (i) => toks[i]?.v === "..";
  let value = false; // whether the last number was one of those
  let at = 0;
  const gap = (to) => {
    const s = src.slice(at, to);
    s.split(/(--[^\n]*)/).forEach((p) => p && out.push([p.startsWith("--") ? "c" : "", p]));
    at = to;
  };
  let lastUnit = -1;
  const said = narration(src, toks),
    // said stands for words of the sentence above it, if the program has nothing else of that name.
    words = !toks.some((t, i) => t.k === "name" && t.v === "said" && ["=", "("].includes(toks[i + 1]?.v));
  toks.forEach((t, i) => {
    if (t.k === "eof") return;
    gap(t.s);
    const raw = src.slice(t.s, t.e);
    at = t.e;
    let k = "",
      tint = null;
    if (t.k === "num" || t.k === "sup") {
      const before = toks[i - 1]?.v === "-" ? i - 2 : i - 1;
      if (t.k === "num") value = toks[before]?.v === "=" || dots(before) || dots(i + 1) || (dots(i + 2) && !!UNITS[toks[i + 1].v] && !toks[i + 1].sp);
      k = value ? "v" : "n";
    } else if (t.k === "word") k = ["keep", "film", "flow", "when", "stop", "again"].includes(t.v) ? "k" : "w";
    else if (t.k === "str" && said.has(i)) {
      // The stars around words that the picture shows are signs.
      raw.split(/((?:\{[^}]*\}|\\.|[^*\\{])+)/).forEach((x) => x && out.push([x[0] === "*" ? "o" : "y", x]));
      return;
    } else if (t.k === "str") {
      // In a table each cell is drawn as what it is.
      const cells = cellsIn(src, toks, i);
      if (cells.length) at = t.s;
      for (const c of cells) {
        gap(c.s);
        const cell = src.slice(c.s, c.e),
          unit = c.k === "name" ? /\s*[([].*$/.exec(cell)?.index : null,
          tint = c.k === "color" ? (tints.get(cell) ?? paintOf(c.v)) : null;
        out.push(tint ? ["h t", cell, tint] : [c.k === "num" ? "v" : "s", cell.slice(0, unit ?? cell.length)]);
        if (unit != null) out.push(["u", cell.slice(unit)]);
        at = c.e;
      }
      if (cells.length) return gap(t.e);
      k = "s";
    } else if (t.k === "color") {
      k = "h";
      tint = tints.get("#" + t.v) ?? paintOf(t.v);
    } else if (staged(t, toks[i + 1], toks[i - 1])) k = ["scene", "pause", "pictures", "say"].includes(t.v) ? "k" : "w";
    else if (t.k === "name") {
      const base = t.v.replace(/'+$/, "");
      const prev = toks[i - 1];
      // 9.8m/s² is one number, so the s is part of a unit here.
      const more = prev?.k === "op" && "/·".includes(prev.v) && prev.e === t.s && !prev.sp && UNITS[t.v] && lastUnit === i - 2 - (toks[i - 2]?.k === "sup");
      const unit = (prev?.k === "num" && prev.e === t.s && UNITS[t.v]) || more;
      if (unit) lastUnit = i;
      if (unit) k = value ? "v" : "u";
      else if (t.v === "said" && words) k = "y";
      else if (STD[t.v] && !tints.has(t.v)) k = "f";
      else tint = tints.get(base) || null;
      if (/'$/.test(t.v)) {
        out.push([k + (tint ? " t" : ""), raw.replace(/'+$/, ""), tint]);
        out.push(["m", raw.match(/'+$/)[0]]);
        return;
      }
    } else if (t.v === ".." || t.v === "?" || t.v === "=>") k = "m";
    else if (toks[i - 1]?.k === "num" && UNITS[t.v] && !t.sp) k = value ? "v" : "u"; // 90° or 50%
    else if (t.k === "op") k = "o";
    const last = out.at(-1),
      blank = last && !last[0] && !last[1].trim() && out.at(-2)?.[0] === "o" && !last[1].includes("\n");
    // Signs in a row are one element.
    if (k === "o" && (last?.[0] === "o" || blank)) out[out.length - (blank ? 2 : 1)][1] += (blank ? out.pop()[1] : "") + raw;
    else out.push([k + (tint ? " t" : ""), raw, tint]);
  });
  gap(src.length);
  return out;
}
// The sentences that the narrator of a film says: the texts that are alone on a line, directly in the film or in a scene
function narration(src, toks) {
  const out = new Set(),
    // The blocks around this place. reel: whether this is a film or a scene. If its lines are indented and not in braces, col
    // is the column of the line that it belongs to, and inner the one in which its own lines begin.
    open = [];
  let line = 0; // where the line begins
  const ends = (i) => !toks[i] || toks[i].k === "eof" || src.slice(toks[i - 1].e, toks[i].s).includes("\n"),
    reel = (i) => ["film", "scene"].includes(toks[i].v) && toks[i].k !== "str";
  toks.forEach((t, i) => {
    if (i && ends(i)) {
      while (open.at(-1)?.col >= t.col) open.pop();
      if (reel(line) && toks[i - 1].v !== "{" && t.col > toks[line].col) open.push({ reel: true, col: toks[line].col, inner: t.col });
      line = i;
    }
    const now = open.at(-1);
    if (t.k === "str") {
      // In ai: "Hello." the one who speaks stands in front.
      const at = toks[i - 1]?.v === ":" && toks[i - 2]?.k === "name" ? i - 2 : i;
      if (now?.reel && (at === line ? !now.inner || toks[at].col === now.inner : toks[at - 1].v === "{") && (ends(i + 1) || toks[i + 1].v === "}")) out.add(i);
    } else if (t.v === "{") open.push({ reel: reel(line) });
    else if (t.v === "}") open.pop();
  });
  return out;
}
// Whether the next line is going to belong to this one and is indented more
function opens(src) {
  const toks = glean(src).filter((t) => t.k !== "eof"),
    last = toks.at(-1),
    first = toks.findLast((t, i) => t.nl || !i);
  if (!last || src.slice(last.e).includes("\n")) return false;
  // What a name on the left stands for begins after the =, as in ball = flow (y: 2, y': 0).
  const line = toks.slice(toks.indexOf(first)),
    words = line.slice(line.findLastIndex((t) => t.k === "op" && ["=", "=>"].includes(t.v)) + 1),
    heads = (...names) => words[0] && words[0].k !== "str" && names.includes(words[0].v);
  if (last.k === "str") return heads("scene") || narration(src, toks).has(toks.length - 1);
  if (["{", "(", "[", "=", "=>", "then", "else"].includes(last.v)) return true;
  return heads("film", "scene", "flow", "for", "if", "pause", "row", "column", "grid", "group") && !words.some((t) => t.k !== "str" && ["{", "then"].includes(t.v));
}
// Colors source text. With two positions it returns only the part between them, colored as in the whole.
export function codeHtml(src, tints, from = 0, to = Infinity) {
  let at = 0;
  const parts = paintCode(src, tints).map(([k, s, tint]) => {
    const here = at;
    at += s.length;
    return dressed(k, s.slice(Math.max(0, from - here), Math.max(0, to - here)), tint);
  });
  return parts.join("");
}
const dressed = (k, s, tint) => (s && (k || tint) ? `<i class="${k}"${tint ? ` style="--t:${css(tint)}"` : ""}>${esc(s)}</i>` : esc(s));
// The same for each line
function codeLines(src, tints) {
  const out = [""];
  for (const [k, s, tint] of paintCode(src, tints))
    s.split("\n").forEach((part, i) => {
      if (i) out.push("");
      out[out.length - 1] += dressed(k, part, tint);
    });
  return out;
}
export function tintsOf(program) {
  const out = new Map();
  if (!program) return out;
  for (const [name, tint] of program.tints) if (paintOf(tint)) out.set(name.replace(/'+$/, ""), paintOf(tint));
  // The program's own colors, once they have been computed
  for (const [name, c] of program.R.dyes) out.set(name, c), out.set("#" + name, c);
  return out;
}

export class Code {
  // stage: the picture of this code. Numbers dragged here change the picture, and dragging the picture changes the numbers.
  constructor(el, { src = el.textContent, stage = null, edit = true, onChange, label = "Exhibit program" } = {}) {
    this.el = el;
    this.stage = stage;
    this.onChange = onChange;
    this.src = src.replace(/\n+$/, "");
    this.program = null;
    el.classList.add("code");
    el.textContent = "";
    el.innerHTML = `<div class="under" aria-hidden="true"></div><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="${esc(label)}"></textarea><div class="over"></div>`;
    [this.under, this.pre, this.box, this.over] = el.children;
    this.box.readOnly = !edit;
    this.rows = []; // the HTML of each line that is on the page
    this.blocks = []; // these lines in blocks, each with its element and whether it has its colors
    this.dials = new Map();
    this.notes = new Map();
    this.ears = [];
    this.past = [];
    this.future = [];
    this.help = new Help(this);
    if (typeof IntersectionObserver === "function") this.sight = new IntersectionObserver((list) => (list.forEach((e) => this.light(e.target.block, e.isIntersecting)), this.frame()), { rootMargin: "100% 0px", scrollMargin: "100% 0px" });
    this.listen();
    // With a stage it is drawn when the program has been compiled (see attach), because then the colors are known.
    if (!stage) this.set(this.src, { quiet: true });
    this.watch();
  }
  listen() {
    const { box, el } = this;
    box.addEventListener("input", () => {
      this.remember();
      this.leave = false;
      this.set(box.value, { typed: true });
      this.help.typed();
    });
    box.addEventListener("scroll", () => ((el.scrollLeft += box.scrollLeft), (box.scrollLeft = 0), (box.scrollTop = 0)));
    box.addEventListener("keydown", (e) => this.key(e));
    // Tab goes on to the next thing on the page, unless somebody has clicked into the code or typed something. Escape makes it
    // go on again.
    box.addEventListener("focus", () => ((this.leave = !this.clicked), announce()));
    box.addEventListener("blur", () => (this.clicked = false));
    box.addEventListener("pointermove", (e) => this.hover(e));
    box.addEventListener("pointerleave", () => (this.glance(null), this.lead(null), this.help.point(null)));
    box.addEventListener("keyup", () => this.help.strayed());
    box.addEventListener("blur", () => this.help.close());
    box.addEventListener("click", (e) => {
      const to = this.leadUnder(e);
      if (to && box.selectionStart === box.selectionEnd) follow(to);
      else if (e.pointerType === "touch") this.tap(this.index(e));
    });
    box.addEventListener("pointerdown", (e) => this.press(e));
    // Otherwise the browser selects text while a number or a dial is dragged.
    box.addEventListener("mousedown", (e) => this.grabbed && e.preventDefault());
    // A finger scrolls the code and the page, except when it drags a dial or a number sideways.
    box.addEventListener("touchmove", (e) => {
      const g = this.held,
        t = e.touches[0];
      if (!g) return;
      g.aside ??= Math.abs(t.clientX - g.x) > Math.abs(t.clientY - g.y);
      if (g.aside && e.cancelable) e.preventDefault();
    }, { passive: false });
    el.addEventListener("scroll", () => this.fade());
    box.addEventListener("dblclick", (e) => {
      const d = this.dialUnder(e),
        n = !d && this.stage && this.numberAt(this.index(e));
      if (d) (this.stage.R.release(d.id), e.preventDefault());
      if (n) box.setSelectionRange(n.s, n.e);
    });
  }

  // ---------------------------------------------------------------- text
  // carry: src is the current program after an edit, so keep the clock and the dials.
  set(src, { quiet, typed, carry = typed } = {}) {
    this.src = src;
    if (this.box.value !== src) {
      const { selectionStart: a, selectionEnd: b } = this.box;
      this.box.value = src;
      if (document.activeElement === this.box) this.box.setSelectionRange(a, b);
    }
    this.lines = this.toks = null;
    if (!quiet) {
      if (this.stage) this.run(typed, carry);
      this.onChange?.(src, { typed });
    }
    this.draw();
  }
  // Gives the text to the stage. If it doesn't compile, the last working picture stays.
  run(typed, carry) {
    const p = this.stage.load(this.src, { carry });
    clearTimeout(this.wait);
    if (p) {
      this.program = p;
      this.fault = this.stage.stopped;
    } else {
      // Wait for a pause in the typing before showing an error.
      this.fault = null;
      const f = this.stage.fault;
      this.wait = setTimeout(() => ((this.fault = f), this.draw()), typed || f.waits ? 600 : 0);
    }
    return p;
  }
  // An error that comes up while the program runs. It is null when a frame works again.
  stopped(f) {
    if (this.program?.src !== this.src) return;
    this.fault = f;
    this.layFault();
  }
  attach(stage) {
    this.stage = stage;
    const p = this.run();
    this.set(this.src, { quiet: true });
    return p;
  }
  remember() {
    const now = Date.now();
    if (!this.past.length || now - this.typedAt > 700) this.past.push(this.src), (this.future.length = 0);
    this.typedAt = now;
    if (this.past.length > 300) this.past.shift();
  }
  travel(from, to) {
    if (!from.length) return;
    to.push(this.src);
    this.set(from.pop(), { carry: true });
    this.typedAt = 0;
  }
  key(e) {
    if (this.help.key(e)) return e.preventDefault();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? this.travel(this.future, this.past) : this.travel(this.past, this.future);
    } else if (mod && e.key.toLowerCase() === "y") e.preventDefault(), this.travel(this.future, this.past);
    else if (e.key === "Escape") this.leave = true;
    else if (e.altKey && !mod && ["ArrowUp", "ArrowDown"].includes(e.key)) {
      if (this.turn((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1))) e.preventDefault();
    } else if (e.key === "Tab" && !e.shiftKey && !this.leave && !this.box.readOnly) {
      e.preventDefault();
      this.type("  ");
    } else if (e.key === "F12" || (e.key === "Enter" && this.box.readOnly)) {
      const i = this.box.selectionStart,
        to = this.leadAt(i) ?? this.leadAt(i - 1);
      if (to) e.preventDefault(), follow(to);
    } else if (e.key === "Enter") {
      const before = this.src.slice(0, this.box.selectionStart),
        pad = /^ */.exec(before.slice(before.lastIndexOf("\n") + 1))[0] + (opens(before) ? "  " : "");
      if (pad) e.preventDefault(), this.type("\n" + pad);
    } else if (e.key === "Backspace" && !mod && !this.box.readOnly && this.box.selectionStart === this.box.selectionEnd) {
      // In front of a line it goes back to the one that this line could belong to.
      const { selectionStart: i } = this.box,
        pad = /(?:^|\n)( +)$/.exec(this.src.slice(0, i))?.[1];
      if (pad) e.preventDefault(), this.box.setSelectionRange(i - (pad.length % 2 || 2), i), this.type("");
    } else if (e.key === ")" && !this.box.readOnly && this.closed()) {
      // The closing sign is already there, so step over it.
      e.preventDefault();
      this.box.setSelectionRange(this.box.selectionStart + 1, this.box.selectionStart + 1);
      this.help.typed();
    }
  }
  // Moves the dial at the cursor, or changes the number there, as dragging it does. by is the number of steps.
  turn(by) {
    const { box, stage } = this,
      i = box.selectionStart,
      d = this.stage && (this.dialAt(i) ?? this.dialAt(i - 1)),
      n = this.stage && !d && (this.numberAt(i) ?? this.numberAt(i - 1));
    if (d) {
      const c = stage.R.dials.get(d.id),
        k = this.knob(d) + by * (c.mode === "open" ? 0.1 : 0.02);
      stage.R.hold(d.id, c.mode === "open" ? Math.max(0, k) : Math.min(1, Math.max(0, k)));
      stage.paint(0);
      announce(stage.R.say(c.value, d.f, d.unit));
      this.onDial?.(d);
    } else if (n && !box.readOnly) {
      this.remember();
      this.scale(n)(by);
      const now = this.numberAt(n.s);
      box.setSelectionRange(now?.e ?? n.s, now?.e ?? n.s);
      announce(this.src.slice(now?.s, now?.e));
    }
    return !!(d || n);
  }
  // back: how far to move the caret back afterwards, to put it between the parentheses.
  type(s, back = 0) {
    const { box } = this;
    this.remember();
    box.setRangeText(s, box.selectionStart, box.selectionEnd, "end");
    if (back) box.setSelectionRange(box.selectionEnd - back, box.selectionEnd - back);
    this.set(box.value, { typed: true });
    this.help.typed();
  }
  // Whether the next letter is a parenthesis that closes one that is already open.
  closed() {
    const { src, box } = this;
    if (box.selectionStart !== box.selectionEnd || src[box.selectionStart] !== ")") return false;
    let depth = 0;
    for (const c of src) depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    return depth === 0;
  }

  // ---------------------------------------------------------------- positions
  starts() {
    if (this.lines) return this.lines;
    const out = [0];
    for (let i = 0; i < this.src.length; i++) if (this.src[i] === "\n") out.push(i + 1);
    return (this.lines = out);
  }
  // The tokens of the text, or none if it has an error that stops the lexer.
  tokens() {
    if (this.toks) return this.toks;
    try {
      return (this.toks = lex(this.src));
    } catch {
      return (this.toks = []);
    }
  }
  place(i) {
    const L = this.starts();
    let a = 0,
      b = L.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (L[m] <= i) a = m;
      else b = m - 1;
    }
    return [a, i - L[a]];
  }
  width(row) {
    const L = this.starts();
    return (row + 1 < L.length ? L[row + 1] - 1 : this.src.length) - L[row];
  }
  metrics() {
    const r = this.pre.getBoundingClientRect();
    const s = getComputedStyle(this.pre);
    const lh = parseFloat(s.lineHeight);
    if (!this.ch || this.chFor !== s.fontSize) {
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(50);
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      this.pre.append(probe);
      this.ch = probe.getBoundingClientRect().width / 50;
      this.chFor = s.fontSize;
      probe.remove();
    }
    return { x: r.left, y: r.top, lh, ch: this.ch };
  }
  index(e) {
    const { x, y, lh, ch } = this.metrics();
    const row = Math.floor((e.clientY - y) / lh),
      col = (e.clientX - x) / ch;
    const L = this.starts();
    if (row < 0 || row >= L.length || col < 0 || col > this.width(row)) return -1;
    return L[row] + Math.floor(col);
  }
  dialAt(i) {
    if (i < 0 || !this.program) return null;
    for (const d of this.program.dials.values()) if (i >= d.span[0] && i < d.span[1]) return d;
    return null;
  }
  // The dial under the pointer. At either end, half of the knob is outside of the dial's letters.
  dialUnder(e) {
    const on = this.dialAt(this.index(e));
    if (on || this.program?.src !== this.src) return on;
    const { lh } = this.metrics();
    for (const [id, el] of this.dials) {
      const r = el.firstChild.getBoundingClientRect();
      if (Math.abs(e.clientX - (r.left + r.right) / 2) < 0.9 * r.width && e.clientY > r.bottom - lh && e.clientY < r.bottom + 0.3 * r.width) return this.program.dials.get(id);
    }
    return null;
  }
  // The number at a position, in the program or in a cell of one of its tables
  numberAt(i) {
    const toks = this.tokens(),
      n = toks.findIndex((t) => i >= t.s && i < t.e);
    if (toks[n]?.k === "num") return toks[n];
    const cell = cellsIn(this.src, toks, n).find((c) => c.places != null && i >= c.s && i < c.e);
    return cell ? { ...cell, n: Number(cell.v), cell: true } : null;
  }

  // ---------------------------------------------------------------- pointer
  hover(e) {
    if (this.busy) return;
    const i = this.index(e);
    const d = this.dialUnder(e),
      n = !d && this.numberAt(i);
    const to = !d && !n && !e.buttons && this.leadUnder(e);
    this.box.style.cursor = d || n ? "ew-resize" : to ? "pointer" : this.box.readOnly ? "default" : "";
    this.lead(to);
    this.el.classList.toggle("onDial", !!d);
    this.glance(i);
    if (e.pointerType === "mouse" && !e.buttons) this.help.point(i);
  }
  // Some words lead to another place, as a name does to its definition. This gives null, or the word with what a click on it
  // does. A page can have its own leads. Where the code can be edited, a click is for the cursor, so it takes the Ctrl or ⌘ key.
  leads(i) {
    const d = definition(this.src, i, this.program.ast);
    return d ? { ...d, say: "Click to go to its definition.", go: () => this.goTo(...d.name) } : this.reads(i);
  }
  // The name of a file leads to the file, as the program has read it.
  reads(i) {
    const f = fileAt(this.src, i, this.program);
    return f && { ...f, say: "Click to open it.", go: () => open(URL.createObjectURL(new Blob([this.program.files(f.file)], { type: "text/plain;charset=utf-8" }))) };
  }
  leadAt(i) {
    return i >= 0 && this.program?.src === this.src ? this.leads(i) : null;
  }
  // Selects some letters and scrolls to them.
  goTo(a, b) {
    this.box.focus({ preventScroll: true });
    this.box.setSelectionRange(a, b);
    this.mark("gone", a, b, "moved", 700).scrollIntoView({ block: "center" });
  }
  leadUnder(e) {
    const i = this.box.readOnly || e.ctrlKey || e.metaKey ? this.index(e) : -1;
    return this.numberAt(i) || this.dialAt(i) ? null : this.leadAt(i);
  }
  // Underlines it.
  lead(to) {
    if (this.led?.s === to?.s) return;
    this.led = to;
    to ? this.mark("lead", to.s, to.e, "lead") : this.unnote("lead");
  }
  // Pointing at code highlights what it drew.
  glance(i) {
    const { stage, program } = this;
    if (!stage || !program) return;
    const was = stage.hot;
    const nodes = program.nodes();
    stage.hot =
      i == null || i < 0
        ? null
        : (m) => {
            const n = nodes.get(m.i);
            return n && i >= n.s && i < n.e && n.e - n.s < this.src.length * 0.6;
          };
    if (!stage.playing && (was || stage.hot)) stage.paint(0);
  }
  // On a touch screen, a tap explains the word under it. If the code scrolls sideways, a number has to be tapped before
  // it can be dragged, so that a swipe that starts on a number scrolls.
  tap(i) {
    const n = this.stage && this.wide() ? this.numberAt(i) : null;
    this.unnote("tapped");
    this.tapped = n?.s;
    if (n) this.mark("tapped", n.s, n.e, "lit");
    this.help.tap(i, !!n);
  }
  // How a number changes when it is dragged: a function of the number of steps
  scale(n) {
    const { src } = this;
    // 1s changes in tenths, because a small number with a unit isn't a count.
    const measured = Math.abs(n.n) < 10 && /^(?:°|%|\p{L}+)/u.exec(src.slice(n.e))?.[0] in UNITS;
    const places = n.places ?? Math.max((src.slice(n.s, n.e).split(".")[1] || "").length, measured ? 1 : 0);
    // A number such as 3.14159 takes at most 200 steps to zero.
    const step = Math.max(10 ** -places, Math.abs(n.n) >= 100 ? 1 : 0, places > 2 && n.n ? 10 ** Math.floor(Math.log10(Math.abs(n.n) / 20)) : 0);
    // In -3 the direction is reversed.
    const sign = !n.cell && /(^|[=(,[{:<>*/^]|\.\.)\s*[-−]$/.test(src.slice(0, n.s)) ? -1 : 1;
    const to = (v) => this.set(n.cell ? recell(src, n, v) : retype(src, new Map([[n.lit, String(+v.toFixed(places))]])), { carry: true });
    return (k) => {
      const v = n.n + sign * k * step;
      to(v);
      // If a program fails below zero, such as a tree with −1 levels, the number stops at zero.
      if (v < 0 && this.stage.fault) to(0);
    };
  }
  press(e) {
    this.grabbed = this.leave = false;
    this.clicked = true;
    if (e.button) return;
    this.help.close();
    const i = this.index(e),
      finger = e.pointerType === "touch";
    const d = this.stage && this.dialUnder(e),
      n = !d && this.stage && this.numberAt(i);
    if (!d && !n) return;
    if (finger && n && n.s !== this.tapped && this.wide()) return;
    if (finger) this.held = { x: e.clientX, y: e.clientY };
    else this.grabbed = true;
    const { x: left, ch } = this.metrics();
    const x0 = e.clientX;
    let moved = false;
    const { R } = this.stage;
    const start = d && this.knob(d);
    const wide = d ? this.spread(d) * ch : 0;
    const x = d && this.metrics().x + this.place(d.span[0])[1] * ch;
    if (d) {
      e.preventDefault();
      const c = R.dials.get(d.id);
      const to = (e) => (c.mode === "open" ? R.hold(d.id, Math.max(0, start + (e.clientX - x0) / 40)) : R.hold(d.id, Math.min(1, Math.max(0, (e.clientX - x) / wide))));
      if (e.detail < 2 && c.mode !== "open") to(e);
      const move = (e) => ((moved = true), to(e), this.touch());
      this.grip = d;
      this.touch();
      this.busy = true;
      this.track(e, move, () => {
        this.busy = false;
        this.grip = null;
        this.help.hide("drag");
        dragged("dial");
        // The clock continues when it is released.
        if (c.mode === "open") R.release(d.id);
        this.onDial?.(d);
      });
      return;
    }
    const change = this.scale(n);
    const move = (e) => {
      const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) (moved = true), this.unnote("tapped"), this.past.push(this.src), (this.future.length = 0), this.box.blur(), getSelection()?.removeAllRanges(), document.body.classList.add("scrubbing");
      change(Math.round(dx / 5) * (e.shiftKey ? 10 : 1));
      e.preventDefault();
    };
    this.track(e, move, () => {
      document.body.classList.remove("scrubbing");
      if (moved) dragged("number");
      if (finger || (moved && this.box.readOnly)) return;
      // The browser didn't handle this click, so put the cursor where it was. After a drag it goes to the end of the
      // number, and with the focus here Ctrl+Z undoes the change.
      const { box } = this,
        at = moved ? (this.numberAt(n.s)?.e ?? n.s) : i + Math.round(((x0 - left) / ch) % 1),
        from = e.shiftKey && !moved ? (box.selectionDirection === "backward" ? box.selectionEnd : box.selectionStart) : at;
      box.focus({ preventScroll: true });
      box.setSelectionRange(Math.min(from, at), Math.max(from, at), at < from ? "backward" : "forward");
    });
  }
  track(e, move, done) {
    const { box } = this;
    const end = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      this.held = null;
      done();
    };
    if (e.pointerType !== "mouse") box.setPointerCapture?.(e.pointerId);
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }
  touch() {
    if (this.stage && !this.stage.playing) this.stage.paint(0);
    this.frame();
  }
  // Numbers that were changed by dragging the picture.
  take(numbers) {
    const src = retype(this.src, numbers);
    if (src === this.src) return;
    this.set(src, { carry: true });
    this.flash(numbers);
  }
  flash(numbers) {
    const toks = this.tokens().filter((t) => t.k === "num" && numbers.has(t.lit));
    for (const t of toks) this.mark("moved" + t.lit, t.s, t.e, "moved", 700);
  }

  // ---------------------------------------------------------------- drawing
  draw() {
    this.lay(codeLines(this.src, tintsOf(this.program)));
    this.dyed = this.program?.R.dyes.size;
    const cols = this.starts().reduce((most, _, row) => Math.max(most, this.width(row)), 12);
    this.el.style.setProperty("--cols", cols);
    if (this.cols !== cols) (this.cols = cols), this.fade();
    this.el.style.setProperty("--rows", this.starts().length);
    this.layDials();
    this.layEars();
    this.layFault();
  }
  // Each line has its own element, and only those that have changed are written again. The lines are in blocks, because the
  // browser leaves out what is out of sight, and to find that out for each of 2,000 lines takes it several milliseconds.
  lay(rows) {
    const { pre, rows: was, blocks } = this,
      least = Math.min(was.length, rows.length),
      long = rows.length > SHORT && !!this.sight;
    let first = 0,
      last = 0; // how many lines at the end are still the same
    while (first < least && was[first] === rows[first]) first++;
    if (first === was.length && first === rows.length) return;
    while (last < least - first && was[was.length - 1 - last] === rows[rows.length - 1 - last]) last++;
    this.rows = rows;
    // The blocks from i to j have changed. The first one begins at the line top, and low lines follow the last one.
    let i = 0,
      j = blocks.length,
      top = 0,
      low = 0;
    while (i < j && top + blocks[i].rows.length <= first) top += blocks[i++].rows.length;
    while (j > i && low + blocks[j - 1].rows.length <= last) low += blocks[--j].rows.length;
    if (i === j && i) top -= blocks[--i].rows.length;
    const old = blocks.slice(i, j),
      lines = rows.slice(top, rows.length - low);
    if (rows.length === was.length) for (const b of old) this.write(b, lines.splice(0, b.rows.length));
    else if (old.length === 1 && lines.length && lines.length <= 2 * BLOCK) this.write(old[0], lines);
    else {
      const now = [];
      for (let k = 0; k < lines.length; k += BLOCK) now.push({ el: document.createElement("div"), rows: lines.slice(k, k + BLOCK), lit: null });
      for (const b of old) b.el.remove(), this.sight?.unobserve(b.el);
      blocks.splice(i, old.length, ...now);
      const next = blocks[i + now.length]?.el ?? null;
      for (const [k, b] of now.entries()) {
        b.el.block = b;
        b.el.style.setProperty("--n", b.rows.length);
        pre.insertBefore(b.el, next);
        this.light(b, !long || (was.length ? old.some((x) => x.lit) : k < 2));
        if (long) this.sight.observe(b.el);
      }
    }
    if (long !== this.long) for (const b of blocks) long ? this.sight.observe(b.el) : (this.sight?.unobserve(b.el), this.light(b, true));
    this.long = long;
  }
  // Colors these lines now, because the page is about to scroll there.
  meet(from, to) {
    let row = 0;
    for (const b of this.blocks) {
      if (row < to && row + b.rows.length > from) this.light(b, true);
      row += b.rows.length;
    }
  }
  blockOf(row) {
    return this.blocks.find((b) => (row -= b.rows.length) < 0);
  }
  // Gives a block these lines instead of its own.
  write(b, rows) {
    const { el, rows: was, lit } = b;
    b.rows = rows;
    el.style.setProperty("--n", rows.length);
    if (!lit) return (b.lit = null), this.light(b, false);
    let old = was.length,
      now = rows.length;
    while (old && now && was[old - 1] === rows[now - 1]) old--, now--;
    const divs = [...el.children];
    for (let i = 0; i < Math.max(old, now); i++) {
      if (i >= now) divs[i].remove();
      else if (i >= old) el.insertBefore(document.createElement("div"), divs[old] ?? null).innerHTML = rows[i] || "\n";
      else if (rows[i] !== was[i]) divs[i].innerHTML = rows[i] || "\n";
    }
  }
  // Lines that are far out of sight in a long program have no colors. With all of their parts, the page of a film would have
  // 8,000 elements, and when its colors change, the browser has to go through them in each frame.
  light(b, on) {
    if (b.lit === on) return;
    b.lit = on;
    if (on) return void (b.el.innerHTML = b.rows.map((r) => `<div>${r || "\n"}</div>`).join(""));
    const { blocks, src } = this,
      from = blocks.slice(0, blocks.indexOf(b)).reduce((n, x) => n + x.rows.length, 0),
      starts = this.starts();
    b.el.textContent = src.slice(starts[from], (starts[from + b.rows.length] ?? src.length + 1) - 1);
  }
  // The width of a dial, in characters.
  spread(d) {
    const [r0, c0] = this.place(d.ends[0][0]);
    const last = d.ends.at(-1);
    const [r1, c1] = this.place(last[1]);
    return r0 === r1 ? c1 - c0 : this.width(r0) - c0;
  }
  layDials() {
    const P = this.program;
    const seen = new Set();
    if (P && P.src === this.src)
      for (const d of P.dials.values()) {
        const [row, col] = this.place(d.ends[0][0]);
        const w = d.ends.length > 1 ? this.spread(d) : d.span[1] - d.span[0];
        let el = this.dials.get(d.id);
        if (!el) {
          el = document.createElement("b");
          el.className = "dial";
          el.innerHTML = "<u></u>";
          this.under.append(el);
          this.dials.set(d.id, el);
        }
        el.style.cssText = `--row:${row};--col:${col};--w:${w};--k:${el.k ?? 0}`;
        el.classList.toggle("open", d.ends.length < 2);
        el.wide = w;
        el.block = this.long ? this.blockOf(row) : null;
        seen.add(d.id);
      }
    for (const [id, el] of this.dials) if (!seen.has(id)) el.remove(), this.dials.delete(id);
    this.frame();
  }
  // The word "sound" is a button that plays it. A film plays its own sounds.
  layEars() {
    const { program: P, src, ears } = this;
    const at = P?.hears && !P.film && P.src === src ? this.tokens().filter((t) => t.v === "sound" && src[t.e] === "(") : [];
    while (ears.length > at.length) ears.pop().remove();
    at.forEach((t, i) => {
      if (!ears[i]) {
        const b = (ears[i] = document.createElement("button"));
        b.type = "button";
        b.className = "ear";
        b.textContent = "sound";
        b.addEventListener("click", () => this.stage.hear());
        this.over.append(b);
      }
      const [row, col] = this.place(t.s);
      ears[i].style.cssText = `--row:${row};--col:${col}`;
    });
    this.hearing(!!this.stage?.voice);
  }
  hearing(on) {
    for (const b of this.ears) b.setAttribute("aria-pressed", on), b.setAttribute("aria-label", on ? "Stop sound" : "Play sound");
  }
  knob(d) {
    const { R } = this.stage;
    const c = R.dials.get(d.id);
    return c ? (c.mode === "open" ? (c.held ?? R.clock - c.start) : R.position(c)) : 0;
  }
  // Called in every frame of the stage, to move the handles of the dials.
  frame() {
    const { stage, program: p } = this;
    if (!p || !stage?.R || stage.program !== p) return;
    // The program's own colors are known after its first frame.
    if (this.dyed !== p.R.dyes.size) this.draw();
    this.help.tick();
    for (const [id, el] of this.dials) {
      const d = p.dials.get(id),
        c = stage.R.dials.get(id);
      // Each change is work for the browser, so a handle doesn't move by less than can be seen, nor out of sight.
      if (!d || !c || el.block?.lit === false) continue;
      const k = c.mode === "open" ? 0.5 : stage.R.position(c),
        now = k.toFixed(3);
      if (el.k !== now) el.style.setProperty("--k", (el.k = now));
      const held = c.held != null;
      if (el.held !== held) (el.held = held), el.classList.toggle("held", held);
      if (this.grip?.id === id && d.of === "num" && c.value != null) this.help.weigh(d, stage.R.say(c.value, d.f, d.unit), k * el.wide * this.metrics().ch);
    }
  }
  // A note beside a line, with its value or the result of a claim.
  note(key, i, html, kind = "") {
    const [row] = this.place(i);
    const col = this.width(row);
    let el = this.notes.get(key);
    if (!el) {
      el = document.createElement("span");
      this.over.append(el);
      this.notes.set(key, el);
    }
    el.className = "note " + kind;
    el.style.cssText = `--row:${row};--col:${col}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    return el;
  }
  unnote(prefix = "") {
    for (const [k, el] of this.notes) if (String(k).startsWith(prefix)) el.remove(), this.notes.delete(k);
  }
  mark(key, a, b, kind, life) {
    const [row, col] = this.place(a);
    const el = document.createElement("em");
    el.className = kind;
    el.style.cssText = `--row:${row};--col:${col};--w:${Math.max(1, Math.min(b - a, this.width(row) - col))}`;
    this.notes.get(key)?.remove();
    this.notes.set(key, el);
    // It is a copy of a word in the code, so a screen reader leaves it out.
    if (kind === "word") (el.textContent = this.src.slice(a, b)), el.setAttribute("aria-hidden", "true");
    (kind === "word" ? this.over : this.under).append(el);
    if (life) setTimeout(() => (el.remove(), this.notes.get(key) === el && this.notes.delete(key)), life);
    return el;
  }
  // Marks whole lines, from the one with a to the one with b. If there are other lines with the same mark, it moves to these.
  band(key, a, b) {
    let el = this.notes.get(key);
    if (!el) (el = document.createElement("em")), (el.className = "band"), this.notes.set(key, el), this.under.prepend(el);
    const from = this.place(a)[0],
      to = this.place(b)[0];
    el.style.cssText = `--row:${from};--n:${to - from + 1}`;
    return el;
  }
  // The element that the code scrolls in, if there is one.
  port() {
    let port = this.el;
    while (port && getComputedStyle(port).overflowX === "visible") port = port.parentElement;
    return port;
  }
  // How far the code can be scrolled sideways, if it can.
  wide() {
    const port = this.port();
    return port && port !== document.documentElement ? Math.max(0, port.scrollWidth - port.clientWidth - 1) : 0;
  }
  // Fades the code out at the edges where it goes on.
  fade() {
    const { el } = this,
      max = getComputedStyle(el).overflowX === "visible" ? 0 : el.scrollWidth - el.clientWidth;
    const more = max > 1 ? (el.scrollLeft > 1 ? "l" : "") + (el.scrollLeft < max - 1 ? "r" : "") : "";
    if ((el.dataset.more ?? "") !== more) more ? (el.dataset.more = more) : delete el.dataset.more;
  }
  // The right edge of the visible code, which is either the edge of a scrolling element or of the screen.
  edge() {
    return Math.min(this.port()?.getBoundingClientRect().right ?? Infinity, innerWidth - 8);
  }
  watch() {
    this.watching ??= new ResizeObserver(() => (this.fade(), this.verdicts && this.proofs(this.verdicts), this.fault && this.layFault()));
    this.watching.observe(this.el);
  }
  layFault() {
    this.unnote("fault");
    this.el.classList.toggle("wrong", !!this.fault);
    const f = this.fault;
    this.onFault?.(f);
    // An error disappears while somebody types and comes back afterwards, but it is announced only once.
    const told = f ? [f.message, f.hint].filter(Boolean).join(" ") : "";
    if (document.activeElement === this.box && told !== this.told && (f || !this.stage?.fault)) announce((this.told = told));
    if (!f) return this.reveal(null);
    const [a, b] = f.span || [0, 1];
    this.mark("faultline", Math.min(a, this.src.length), b, "squiggle");
    const [row] = this.place(Math.min(a, this.src.length));
    const el = document.createElement("div");
    el.className = "fault";
    // If the error message suggests a word, a click inserts it.
    const [, name, color] = /^Did you mean (?:“([^”]+)”|(#\w+))\?$/.exec(f.hint || "") || [],
      better = !this.box.readOnly && /^#?[\p{L}_][\p{L}\w]*$/u.test(this.src.slice(a, b)) && (name || color);
    el.innerHTML = `<strong>${esc(f.message)}</strong>${better ? ` <button type="button">${esc(f.hint)}</button>` : f.hint ? ` <span>${esc(f.hint)}</span>` : ""}`;
    el.querySelector("button")?.addEventListener("click", () => {
      this.remember();
      this.box.setRangeText(better, a, b, "end");
      this.set(this.box.value, { typed: true });
      this.box.focus();
    });
    el.style.cssText = `--row:${row};--room:${Math.max(180, this.edge() - this.el.getBoundingClientRect().left)}px`;
    this.over.append(el);
    this.watch();
    this.notes.set("fault", el);
    this.reveal(el);
  }
  // Makes room for a message below the last line. If the code scrolls, scroll until the message is in view.
  reveal(el) {
    const { pre } = this,
      shown = !!el?.offsetHeight, // the home page shows its messages in another place
      below = shown ? el.getBoundingClientRect().bottom - pre.getBoundingClientRect().bottom : 0;
    pre.style.marginBottom = below > 0 ? `${Math.ceil(below)}px` : "";
    const port = shown && this.port();
    if (port) port.scrollTop += Math.max(0, el.getBoundingClientRect().bottom - port.getBoundingClientRect().bottom + 2);
  }
  // The value of each line for the pixel that was clicked.
  lens(list) {
    if (!list) return this.unnote("lens");
    const kept = new Set(list.map((l) => "lens" + l.span[0]));
    for (const [k, el] of this.notes) if (String(k).startsWith("lens") && !kept.has(k)) el.remove(), this.notes.delete(k);
    for (const l of list) {
      const end = Math.max(l.span[0], l.span[1] - 1);
      const html = l.count ? (l.stop ? "stopped here" : `× ${l.count}`) : l.color ? `<b style="background:${css(l.color)}"></b>` : esc(l.text);
      this.note("lens" + l.span[0], end, html, "lens").setAttribute("aria-hidden", "true");
    }
  }
  // The result of each claim, in as many words as there is room for. Without any room only the sign is shown,
  // in the margin. The full sentence is in the tooltip.
  proofs(map) {
    this.unnote("keep");
    this.verdicts = map;
    if (!map) return;
    this.watch();
    const edge = this.edge();
    for (const [id, r] of map) {
      const k = this.program?.keeps.get(id);
      if (!k) continue;
      const sign = r.status === "proved" ? "✓" : r.status === "broken" ? "✗" : r.status === "untried" ? "?" : "~";
      const say = (s, kind = "") => this.note("keep" + id, Math.max(k.span[0], k.span[1] - 1), `<b>${sign}</b> ${esc(s).replace(/^proved(.*)/, "proved<span>$1</span>")}`, `proof ${r.status} ${kind}`);
      const briefly = { proved: "proved", broken: "false", held: "true so far", untried: "not tested" }[r.status],
        where = (r.status === "broken" && r.say.match(/ when .+/)?.[0]) || "";
      const fits = [r.say, r.say.split(/[:,] /)[0].replace(/^[\d,]{16,}.*/, briefly), briefly + where, briefly].some((s) => {
        const box = say(s).getBoundingClientRect();
        return !box.width || box.right <= edge;
      });
      if (!fits) say("", "aside");
      const el = this.notes.get("keep" + id);
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", `The claim in line ${this.place(k.span[0])[0] + 1}: ${r.say}`);
      const whole = { s: k.span[0], e: k.span[1], say: r.say[0].toUpperCase() + r.say.slice(1) + "." };
      if (el.textContent.trim().endsWith(r.say) || !this.help) continue;
      el.onpointerenter = () => this.help.show(whole, "point");
      el.onpointerleave = () => this.help.hide("point");
      el.style.pointerEvents = "auto";
      el.style.cursor = "help";
    }
  }
}
export { css, digits, esc, tidy, unitOf, WORDS, constant };
