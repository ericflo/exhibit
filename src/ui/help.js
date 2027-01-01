// Help beside the code. Under the pointer, a plate shows what a word is and its current value. While
// someone types, the same plate shows the inputs of the call and a list offers completions. Both are
// children of the page's body, so that nothing around the code can cut them off.
import { about, calling, offers } from "../lang/words.js";
import { reading } from "../lang/ask.js";

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = (c) => (typeof c === "string" ? `var(--${c})` : `rgb(${c.slice(0, 3).map((x) => Math.round(255 * Math.min(1, Math.max(0, x)))).join(" ")})`);
const REST = 320; // how long the pointer has to rest on a word, in milliseconds
let plate, list;
// The hint about dragging numbers is shown until somebody has dragged one.
const learned = new Set();

// The start of a long list, and its length.
function brief(s, room = 46) {
  if (s.length <= room) return s;
  if (s[0] !== "[") return s.slice(0, room).trimEnd() + "…";
  const items = [];
  let depth = 0,
    from = 1;
  for (let i = 0; i < s.length; i++) {
    if ("[(".includes(s[i])) depth++;
    else if ("])".includes(s[i])) depth--;
    if ((s[i] === "," && depth === 1) || depth === 0) items.push(s.slice(from, i).trim()), (from = i + 1);
  }
  let n = 1;
  while (n < items.length && items.slice(0, n + 1).join(", ").length < room - 14) n++;
  return `[${items.slice(0, n).join(", ")}, …] ${items.length} in all`;
}
// smooth(x, from?, to?), with the input that is being typed highlighted.
const signed = (sign, part) =>
  part ? esc(sign).replace(new RegExp(`([(,]\\s*)(${part}\\??)(?=[,)])`), "$1<mark>$2</mark>") : esc(sign);

function make() {
  if (plate) return;
  plate = document.createElement("div");
  plate.className = "plate";
  plate.id = "exhibit-plate";
  plate.setAttribute("role", "tooltip");
  plate.hidden = true;
  list = document.createElement("ul");
  list.className = "offers";
  list.id = "exhibit-offers";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Completions");
  list.hidden = true;
  // Choosing with the pointer must not take the focus from the editor.
  list.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const li = e.target.closest("li");
    if (li) list.of?.take(+li.dataset.n);
  });
  document.body.append(plate, list);
  addEventListener("scroll", () => (plate.of?.moved(), list.of?.moved()), { passive: true, capture: true });
}

export class Help {
  constructor(code) {
    this.code = code;
    this.up = null; // the word that is shown
    this.why = ""; // “point” or “type”
    this.menu = null;
    this.pick = 0;
  }
  // Does something after a while, unless later is called again before that. A page that is busy with a picture hears too late
  // that the pointer has moved on, so when the time is over, one more frame has to pass.
  later(what, ms) {
    clearTimeout(this.wait);
    const mine = (this.wait = what && setTimeout(() => requestAnimationFrame(() => setTimeout(() => this.wait === mine && what())), ms));
  }
  // ---------------------------------------------------------------- the plate
  point(i, rested) {
    this.later();
    if (this.menu || (this.why === "type" && this.up)) return;
    const { code } = this;
    // Checking a long program takes a moment, and a film that is playing would stop. A pointer that only passes by needs no help.
    if (i != null && i >= 0 && code.program?.checked === false) return this.later(() => (void code.program.compiler, this.point(i, true)), REST);
    const a = i == null || i < 0 ? null : about(code.src, i, code.program);
    const says = a && (a.drag ? !!code.stage && !code.box.readOnly && !learned.has(a.drag) : true);
    if (!says) return this.later(() => this.hide("point"), 90);
    if (this.up?.s === a.s && this.up.e === a.e) return;
    // The first tooltip waits until the pointer rests. After that they appear at once.
    if (this.up || rested) this.show(a, "point");
    else this.later(() => this.show(a, "point"), a.drag === "number" ? 2 * REST : REST);
  }
  // On a touch screen, a tap shows the tooltip and it disappears after a while.
  tap(i, number) {
    const a = i < 0 ? null : about(this.code.src, i, this.code.program);
    if (!a || (a.drag && !number)) return this.close();
    this.show(a, "point");
    this.later(() => this.hide("point"), 4000);
  }
  show(a, why) {
    make();
    const { code } = this;
    this.later();
    if (plate.of !== this) plate.of?.hide();
    plate.of = this;
    this.up = a;
    this.why = why;
    this.read = null;
    if (a.read && code.program?.src === code.src) this.read = reading(code.program, a.read);
    const drag = a.drag && !learned.has(a.drag) ? (a.drag === "number" ? "Drag to change it." : "") : "";
    const lead = code.box.readOnly && code.leadAt(a.s),
      click = lead && (lead.file || !learned.has("lead")) ? lead.say : "";
    const say = [a.code ? "" : a.say, drag, click].filter(Boolean).join(" ");
    const swatch = a.tint ? `<b style="background:${css(a.tint)}"></b>` : "";
    plate.innerHTML = `${a.sign ? `<code>${swatch}${signed(a.sign, a.part)}${a.code ? " " + esc(a.say) : ""}<output aria-live="off">${a.value ? " = " + esc(a.value) : ""}</output></code>` : ""}${say ? `<span>${esc(say)}</span>` : ""}`;
    plate.hidden = !a.sign && !say;
    this.tick(true);
    this.place();
  }
  // The value of a dial while it is dragged, at its knob: along is the knob's distance from the start of the dial.
  weigh(d, value, along) {
    make();
    this.later();
    if (plate.of !== this) plate.of?.hide();
    plate.of = this;
    this.why = "drag";
    this.read = null;
    this.up = { s: d.span[0], along };
    plate.innerHTML = `<code>${d.name ? esc(d.name) + " = " : ""}${esc(value)}</code>`;
    plate.hidden = false;
    this.place();
  }
  // The value in the tooltip follows the picture.
  tick(now) {
    const t = performance.now();
    if (!this.read || (!now && t - this.at < 90)) return;
    this.at = t;
    let s;
    try {
      s = this.read();
    } catch {
      s = null;
    }
    if (s != null && this.said !== s) plate.querySelector("output").textContent = " = " + brief(s);
    this.said = s;
  }
  hide(why) {
    if (why && this.why !== why) return;
    this.later();
    this.up = this.read = this.said = null;
    this.why = "";
    if (plate?.of === this) (plate.hidden = true), (plate.of = null);
  }
  // The colors come from the wall that the code is on.
  dress(el) {
    const s = getComputedStyle(this.code.el);
    for (const k of ["--ink", "--paper"]) el.style.setProperty(k, s.getPropertyValue(k));
    el.style.fontSize = Math.max(13.5, Math.min(17.5, parseFloat(s.fontSize) * 0.72)).toFixed(1) + "px";
  }
  corner(i) {
    const { x, y, lh, ch } = this.code.metrics();
    const [row, col] = this.code.place(Math.min(i, this.code.src.length));
    return { x: x + col * ch, y: y + row * lh, lh };
  }
  // The top and the bottom of what can be seen. On a phone, the keyboard covers a part of the page.
  seen() {
    const v = globalThis.visualViewport,
      top = v?.offsetTop ?? 0;
    return [top, Math.min(document.documentElement.clientHeight, top + (v?.height ?? Infinity))];
  }
  place() {
    const { up } = this;
    if (!up || plate.hidden) return;
    this.dress(plate);
    const { x, y, lh } = this.corner(up.s);
    const { width: w, height: h } = plate.getBoundingClientRect();
    const wide = document.documentElement.clientWidth;
    const under = y - h - 8 < this.seen()[0] + 4;
    plate.classList.toggle("under", under);
    plate.style.left = Math.round(Math.max(8, Math.min(x + (up.along ?? 0) - 6, wide - w - 8))) + "px";
    plate.style.top = Math.round(under ? y + lh + 5 : y - h - 5) + "px";
  }
  moved() {
    if (this.why === "point") this.hide();
    else this.place();
    if (this.menu) this.lay();
  }
  // ---------------------------------------------------------------- while typing
  typed() {
    const { code } = this;
    const { box, src } = code;
    if (box.selectionStart !== box.selectionEnd || document.activeElement !== box) return this.close();
    const at = box.selectionStart;
    const known = code.program;
    const menu = offers(src, at, known);
    this.menu = menu && { ...menu, list: menu.kind === "color" ? menu.list : menu.list.slice(0, 7), at };
    this.pick = 0;
    this.moving = false;
    if (this.menu) this.draw();
    else this.shut();
    const call = calling(src, at, known);
    if (call) this.show({ ...call, e: call.s + call.name.length, sign: call.sign }, "type");
    else this.hide();
  }
  // The caret moved without any typing.
  strayed() {
    if (this.menu && this.code.box.selectionStart !== this.menu.at) this.shut();
    if (this.why === "type") {
      const call = calling(this.code.src, this.code.box.selectionStart, this.code.program);
      if (!call) this.hide();
      else if (call.s !== this.up.s || call.part !== this.up.part) this.show({ ...call, e: call.s + call.name.length }, "type");
    }
  }
  draw() {
    make();
    const { menu, code } = this;
    if (list.of !== this) list.of?.shut();
    list.of = this;
    list.classList.toggle("colors", menu.kind === "color");
    list.innerHTML = menu.list
      .map((o, n) => `<li id="exhibit-offer-${n}" role="option" data-n="${n}" aria-selected="${n === this.pick}">${o.tint ? `<b style="background:${css(o.tint)}"></b>` : ""}<code>${esc(o.sign)}</code>${o.say ? `<span>${esc(o.say)}</span>` : ""}</li>`)
      .join("");
    list.hidden = false;
    code.el.classList.add("offering");
    code.box.setAttribute("aria-autocomplete", "list");
    code.box.setAttribute("aria-controls", list.id);
    code.box.setAttribute("aria-activedescendant", `exhibit-offer-${this.pick}`);
    this.lay();
  }
  lay() {
    this.dress(list);
    list.style.maxHeight = "";
    const { x, y, lh } = this.corner(this.menu.s);
    const { width: w, height: h } = list.getBoundingClientRect();
    const [top, bottom] = this.seen(),
      above = y - top - 13,
      below = bottom - y - lh - 12;
    // It goes under the line if there is room. If it doesn't fit anywhere, it can be scrolled.
    const over = h > below && above > below,
      tall = Math.min(h, over ? above : below);
    if (tall < h) list.style.maxHeight = Math.max(60, Math.floor(tall)) + "px";
    list.style.left = Math.round(Math.max(8, Math.min(x - 10, document.documentElement.clientWidth - w - 8))) + "px";
    list.style.top = Math.round(over ? y - tall - 5 : y + lh + 4) + "px";
  }
  shut() {
    if (!this.menu && list?.of !== this) return;
    this.menu = null;
    const { code } = this;
    code.el.classList.remove("offering");
    for (const k of ["autocomplete", "controls", "activedescendant"]) code.box.removeAttribute("aria-" + k);
    if (list?.of === this) (list.hidden = true), (list.of = null);
  }
  close() {
    this.shut();
    this.hide();
  }
  take(n = this.pick) {
    const { menu, code } = this;
    const o = menu.list[n];
    const { box } = code;
    this.shut();
    box.setSelectionRange(menu.s, box.selectionStart);
    code.type(o.put, o.step);
  }
  // Returns true if the key was meant for the list.
  key(e) {
    const { menu } = this;
    if (e.key === "Escape" && (menu || this.up)) {
      this.close();
      return true;
    }
    if (!menu || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.key === "Tab" && !e.shiftKey) {
      this.take();
      return true;
    }
    // Enter starts a new line, unless somebody has moved through the list.
    if (e.key === "Enter" && this.moving) {
      this.take();
      return true;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const n = menu.list.length;
      this.pick = this.moving || e.key === "ArrowUp" ? (this.pick + (e.key === "ArrowDown" ? 1 : n - 1)) % n : Math.min(1, n - 1);
      this.moving = true;
      this.draw();
      list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
      return true;
    }
    return false;
  }
}
export const dragged = (what) => learned.add(what);
