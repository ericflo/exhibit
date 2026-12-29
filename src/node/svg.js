// The same canvas, but it writes an SVG file instead of drawing pixels.
const n = (x) => +x.toFixed(2);
const ink = (s) => {
  const m = s.match(/[\d.]+/g).map(Number);
  return [`#${m.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`, m[3] ?? 1];
};
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
export class Svg {
  constructor(w, h, paper) {
    Object.assign(this, { width: w, height: h, paper, out: [], d: "", dash: [], fillStyle: "rgba(0,0,0,1)", strokeStyle: "rgba(0,0,0,1)", lineWidth: 1, globalAlpha: 1, font: "", textAlign: "center" });
  }
  setLineDash(d) {
    this.dash = d;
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
    const [c, a] = ink(this.fillStyle);
    this.out.push(`<path d="${this.d}" fill="${c}"${a < 1 ? ` fill-opacity="${n(a)}"` : ""}/>`);
  }
  stroke() {
    const [c, a] = ink(this.strokeStyle);
    this.out.push(`<path d="${this.d}" fill="none" stroke="${c}" stroke-width="${n(this.lineWidth)}"${a < 1 ? ` stroke-opacity="${n(a)}"` : ""}${this.dash.length ? ` stroke-dasharray="${this.dash.map(n).join(" ")}"` : ""}/>`);
  }
  fillText(s, x, y) {
    const [c, a] = ink(this.fillStyle);
    const [, weight, size] = /^(\d+) ([\d.e-]+)px/.exec(this.font);
    this.out.push(`<text x="${n(x)}" y="${n(y)}" font-size="${n(+size)}" font-weight="${weight}" text-anchor="${{ left: "start", right: "end" }[this.textAlign] || "middle"}" fill="${c}"${a < 1 ? ` fill-opacity="${n(a)}"` : ""}>${esc(s)}</text>`);
  }
  image(data, height) {
    this.out.push(`<image width="${this.width}" height="${height}" href="data:image/png;base64,${data.toString("base64")}"/>`);
  }
  toString() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.width} ${this.height}" width="${this.width}" height="${this.height}" stroke-linecap="round" stroke-linejoin="round" font-family="Exhibit Sans, Helvetica Neue, Arial, sans-serif"><rect width="100%" height="100%" fill="${this.paper}"/>${this.out.join("")}</svg>`;
  }
}
