// The same canvas, but it writes an SVG file instead of drawing pixels.
import { gradient, shapeOf } from "./canvas.js";
import { pngOf } from "./png.js";

const n = (x) => +x.toFixed(2);
const fine = (x) => +x.toFixed(5);
const ink = (s) => {
  const m = s.match(/[\d.]+/g).map(Number);
  return [`#${m.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`, m[3] ?? 1];
};
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const STATE = ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "globalAlpha", "font", "textAlign", "dash", "turn", "groups", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY"];
export class Svg {
  constructor(w, h, paper) {
    Object.assign(this, { width: w, height: h, paper, out: [], defs: [], d: "", dash: [], stack: [], turn: null, groups: 0, fillStyle: "rgba(0,0,0,1)", strokeStyle: "rgba(0,0,0,1)", lineWidth: 1, lineCap: "round", globalAlpha: 1, font: "", textAlign: "center", shadowBlur: 0, gradients: new Map() });
  }
  // Adds something that shapes refer to, and returns its address.
  def(make) {
    const id = "x" + this.defs.length;
    this.defs.push(make(id));
    return `url(#${id})`;
  }
  // What is drawn from here on can only be seen in this part.
  set window(at) {
    if (this.cut) this.out.push("</g>");
    if ((this.cut = !!at)) this.out.push(`<g clip-path="${this.def((id) => `<clipPath id="${id}"><rect x="${n(at[0])}" y="${n(at[1])}" width="${n(at[2])}" height="${n(at[3])}"/></clipPath>`)}">`);
  }
  save() {
    this.stack.push(Object.fromEntries(STATE.map((k) => [k, this[k]])));
    this.groups = 0;
  }
  restore() {
    this.out.push("</g>".repeat(this.groups));
    Object.assign(this, this.stack.pop());
  }
  translate(x, y) {
    this.transform(1, 0, 0, 1, x, y);
  }
  transform(a, b, c, d, e, f) {
    const m = this.turn ?? [1, 0, 0, 1, 0, 0];
    this.turn = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  }
  clip() {
    this.out.push(`<g clip-path="${this.def((id) => `<clipPath id="${id}"><path d="${this.d}"/></clipPath>`)}">`);
    this.groups++;
  }
  createPattern(image) {
    return { image, setTransform(m) { this.map = [m.a, m.b, m.c, m.d, m.e, m.f]; } };
  }
  createRadialGradient = gradient;
  createLinearGradient = gradient;
  // The attributes for a color, a gradient or a pattern
  tone(style, name) {
    if (style.stops) {
      if (!this.gradients.has(style)) {
        const stops = style.stops.map(([k, s]) => (([c, a]) => `<stop offset="${fine(k)}" stop-color="${c}"${a < 1 ? ` stop-opacity="${n(a)}"` : ""}/>`)(ink(s))).join(""),
          [x, y, ...at] = style.at.map(n),
          [kind, places] = at.length > 2 ? ["radialGradient", `fx="${x}" fy="${y}" cx="${at[1]}" cy="${at[2]}" r="${at[3]}"`] : ["linearGradient", `x1="${x}" y1="${y}" x2="${at[0]}" y2="${at[1]}"`];
        this.gradients.set(style, this.def((id) => `<${kind} ${places} id="${id}" gradientUnits="userSpaceOnUse">${stops}</${kind}>`));
      }
      return ` ${name}="${this.gradients.get(style)}"`;
    }
    if (style.image) {
      const { w, h } = style.image;
      const at = this.def((id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${w}" height="${h}" patternTransform="matrix(${style.map.map(fine).join(" ")})"><image width="${w}" height="${h}" preserveAspectRatio="none"${style.sharp ? ' style="image-rendering:pixelated"' : ""} href="data:image/png;base64,${pngOf(style.image).toString("base64")}"/></pattern>`);
      return ` ${name}="${at}"${this.globalAlpha < 1 ? ` ${name}-opacity="${n(this.globalAlpha)}"` : ""}`;
    }
    const [c, a] = ink(style);
    return ` ${name}="${c}"${a < 1 ? ` ${name}-opacity="${n(a)}"` : ""}`;
  }
  extras() {
    const shadow = this.shadowBlur ? ` filter="${this.drop({ blur: this.shadowBlur / 2, x: this.shadowOffsetX, y: this.shadowOffsetY, color: this.shadowColor })}"` : "",
      turn = this.turn ? ` transform="matrix(${this.turn.map(fine).join(" ")})"` : "";
    return shadow + turn;
  }
  drop({ blur, x, y, color }) {
    const [c, a] = ink(color);
    return this.def((id) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${n(x)}" dy="${n(y)}" stdDeviation="${n(blur)}" flood-color="${c}" flood-opacity="${n(a)}"/></filter>`);
  }
  setLineDash(d) {
    this.dash = d;
  }
  fillRect(x, y, w, h) {
    this.beginPath();
    [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].forEach(([x, y], i) => (i ? this.lineTo(x, y) : this.moveTo(x, y)));
    this.closePath();
    this.fill();
  }
  beginPath() {
    this.d = "";
  }
  moveTo(x, y) {
    this.d += `M${n(x)} ${n(y)}`;
  }
  lineTo(x, y) {
    this.d += `L${n(x)} ${n(y)}`;
  }
  closePath() {
    this.d += "Z";
  }
  arc(x, y, r) {
    r = n(r);
    this.d += `M${n(x + r)} ${n(y)}A${r} ${r} 0 1 0 ${n(x - r)} ${n(y)}A${r} ${r} 0 1 0 ${n(x + r)} ${n(y)}Z`;
  }
  fill() {
    this.out.push(`<path d="${this.d}"${this.tone(this.fillStyle, "fill")}${this.extras()}/>`);
  }
  stroke() {
    this.out.push(`<path d="${this.d}" fill="none"${this.tone(this.strokeStyle, "stroke")} stroke-width="${n(this.lineWidth)}"${this.lineCap === "butt" ? ' stroke-linecap="butt"' : ""}${this.dash.length ? ` stroke-dasharray="${this.dash.map(n).join(" ")}"${this.lineDashOffset ? ` stroke-dashoffset="${n(this.lineDashOffset)}"` : ""}` : ""}${this.extras()}/>`);
  }
  // A typeface that the reader may not have is written as outlines.
  fillText(s, x, y) {
    const [, weight, size] = /^(\d+) ([\d.e-]+)px/.exec(this.font),
      loops = shapeOf(s, this.font, this.textAlign);
    if (loops) return void this.out.push(`<path d="${loops.map((l) => l.map(([a, b], i) => `${i ? "L" : "M"}${n(x + a)} ${n(y + b)}`).join("") + "Z").join("")}"${this.tone(this.fillStyle, "fill")}${this.extras()}/>`);
    this.out.push(`<text x="${n(x)}" y="${n(y)}" font-size="${n(+size)}" font-weight="${weight}" text-anchor="${{ left: "start", right: "end" }[this.textAlign] || "middle"}"${this.tone(this.fillStyle, "fill")}${this.extras()}>${esc(s)}</text>`);
  }
  image(data, height) {
    this.out.push(`<image width="${this.width}" height="${height}" href="data:image/png;base64,${data.toString("base64")}"/>`);
  }
  toString() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.width} ${this.height}" width="${this.width}" height="${this.height}" stroke-linecap="round" stroke-linejoin="round" font-family="Exhibit Sans, Helvetica Neue, Arial, sans-serif">${this.defs.length ? `<defs>${this.defs.join("")}</defs>` : ""}<rect width="100%" height="100%" fill="${this.paper}"/>${this.out.join("")}</svg>`;
  }
}
// Marks that are drawn as one picture are a group.
export const groups = {
  open: (ctx) => ((ctx.from ??= []).push(ctx.out), (ctx.out = []), ctx),
  // Keeps only what is inside of a shape, or what a pattern lets through.
  keep(ctx, style, draw) {
    ctx.beginPath();
    draw(ctx);
    const by = style.image
      ? `mask="${ctx.def((id) => `<mask id="${id}" style="mask-type:alpha"><path d="${ctx.d}"${ctx.tone(style, "fill")}/></mask>`)}"`
      : `clip-path="${ctx.def((id) => `<clipPath id="${id}"><path d="${ctx.d}"/></clipPath>`)}"`;
    ctx.out = [`<g ${by}>`, ...ctx.out, "</g>"];
  },
  // Keeps only what is under what draw draws.
  cut(ctx, draw) {
    const inner = ctx.out;
    ctx.out = [];
    draw(ctx);
    const by = ctx.out.join("");
    ctx.out = [`<g mask="${ctx.def((id) => `<mask id="${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${ctx.width}" height="${ctx.height}">${by}</mask>`)}">`, ...inner, "</g>"];
  },
  close(ctx, _, { alpha, blur, shadow }) {
    const inner = ctx.out.join("");
    ctx.out = ctx.from.pop();
    const looks = [
      ...(alpha < 1 ? [`opacity="${n(alpha)}"`] : []),
      ...(blur > 0.2 ? [`filter="${ctx.def((id) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n(blur)}"/></filter>`)}"`] : []),
      ...(shadow ? [`filter="${ctx.drop(shadow)}"`] : []),
    ];
    ctx.out.push(looks.reduce((all, x) => `<g ${x}>${all}</g>`, inner));
  },
};
