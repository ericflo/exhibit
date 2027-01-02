// Dimensions, units, tints, and how values are printed.

const BASE = ["m", "s", "kg", "K", "A", "bit", "$"];
const DAY = 86400;
const YEAR = 365.25 * DAY;

// name: [factor in base units, dimension exponents by base name, plural phrase]
const table = {};
const unit = (names, f, d) => names.split(" ").forEach((n) => (table[n] = { f, d: dim(d) }));
function dim(o) {
  const v = BASE.map((b) => o[b] || 0);
  return v.some(Boolean) ? v.join() : "";
}
unit("m metre metres meter meters", 1, { m: 1 });
unit("km", 1e3, { m: 1 });
unit("cm", 1e-2, { m: 1 });
unit("mm", 1e-3, { m: 1 });
unit("µm um", 1e-6, { m: 1 });
unit("nm", 1e-9, { m: 1 });
unit("Mm", 1e6, { m: 1 });
unit("Gm", 1e9, { m: 1 });
unit("AU", 149597870700, { m: 1 });
unit("ly", 9460730472580800, { m: 1 });
unit("ft", 0.3048, { m: 1 });
unit("inch", 0.0254, { m: 1 });
unit("mile miles", 1609.344, { m: 1 });
unit("s second seconds", 1, { s: 1 });
unit("ms", 1e-3, { s: 1 });
unit("µs us", 1e-6, { s: 1 });
unit("ns", 1e-9, { s: 1 });
unit("min minute minutes", 60, { s: 1 });
unit("h hr hour hours", 3600, { s: 1 });
unit("day days", DAY, { s: 1 });
unit("week weeks", 7 * DAY, { s: 1 });
unit("yr year years", YEAR, { s: 1 });
unit("kg", 1, { kg: 1 });
unit("g", 1e-3, { kg: 1 });
unit("mg", 1e-6, { kg: 1 });
unit("tonne tonnes", 1e3, { kg: 1 });
unit("K", 1, { K: 1 });
unit("N", 1, { kg: 1, m: 1, s: -2 });
unit("J", 1, { kg: 1, m: 2, s: -2 });
unit("kJ", 1e3, { kg: 1, m: 2, s: -2 });
unit("W", 1, { kg: 1, m: 2, s: -3 });
unit("kW", 1e3, { kg: 1, m: 2, s: -3 });
unit("Pa", 1, { kg: 1, m: -1, s: -2 });
unit("Hz", 1, { s: -1 });
unit("kHz", 1e3, { s: -1 });
unit("MHz", 1e6, { s: -1 });
unit("GHz", 1e9, { s: -1 });
unit("mph", 0.44704, { m: 1, s: -1 });
unit("kph", 1 / 3.6, { m: 1, s: -1 });
table.kph.exact = [5, 18]; // for proofs, because 1/3.6 is not a finite decimal
unit("bit bits", 1, { bit: 1 });
unit("byte bytes", 8, { bit: 1 });
unit("kB", 8e3, { bit: 1 });
unit("MB", 8e6, { bit: 1 });
unit("GB", 8e9, { bit: 1 });
unit("° deg", Math.PI / 180, {});
unit("%", 0.01, {});
export const UNITS = table;

const PHRASE = {
  "": "a plain number",
  "*": "zero",
  [dim({ m: 1 })]: "a length",
  [dim({ m: 2 })]: "an area",
  [dim({ m: 3 })]: "a volume",
  [dim({ s: 1 })]: "a time",
  [dim({ s: -1 })]: "a rate",
  [dim({ m: 1, s: -1 })]: "a speed",
  [dim({ m: 1, s: -2 })]: "an acceleration",
  [dim({ kg: 1 })]: "a mass",
  [dim({ kg: 1, m: 1, s: -2 })]: "a force",
  [dim({ kg: 1, m: 2, s: -2 })]: "an energy",
  [dim({ bit: 1 })]: "an amount of data",
  [dim({ bit: 1, s: -1 })]: "a data rate",
  [dim({ K: 1 })]: "a temperature",
};
// What a record has that is a camera
export const CAMERA = ["from", "to", "zoom", "blur", "light"];
export const LENGTH = dim({ m: 1 });
export const TIME = dim({ s: 1 });

const memo = new Map();
const cached = (key, f) => {
  if (!memo.has(key)) memo.set(key, f());
  return memo.get(key);
};
const vec = (d) => (d === "" || d === "*" ? BASE.map(() => 0) : d.split(",").map(Number));
// A graph can have different dimensions on its two axes. Its dimension is then written "x|y".
export const mixed = (d) => typeof d === "string" && d.includes("|");
export const axes = (d) => (mixed(d) ? d.split("|") : [d, d]);
export const across = (x, y) => (x === y || y === "*" ? x : x === "*" ? y : x + "|" + y);
export const axis = (t, i) => (i < 2 && (mixed(t.d) || mixed(t.u)) ? { ...t, k: "num", d: axes(t.d)[i], u: axes(t.u)[i] } : { ...t, k: "num" });
const each = (f, a, b) => across(f(axes(a)[0], axes(b)[0]), f(axes(a)[1], axes(b)[1]));
const eachUnit = (f, a, b) => {
  const [x, y] = [0, 1].map((i) => f(axes(a)[i], axes(b)[i]));
  return x === y ? x : x + "|" + y;
};
const pack = (v) => (v.some((x) => Math.abs(x) > 1e-9) ? v.map((x) => +x.toFixed(6)).join() : "");
export function dmul(a, b, sign = 1) {
  if (a === "*" || (b === "*" && sign > 0)) return "*";
  if (b === "") return a;
  if (mixed(a) || mixed(b)) return each((x, y) => dmul(x, y, sign), a, b);
  return cached("d" + sign + a + "|" + b, () => {
    const x = vec(a),
      y = vec(b);
    return pack(x.map((v, i) => v + sign * y[i]));
  });
}
export const dpow = (a, p) => (a === "*" || a === "" ? a : mixed(a) ? each((x) => dpow(x, p), a, a) : pack(vec(a).map((v) => v * p)));

// Display units travel as "cm:2,s:-1".
const MADE = { mph: "mile:1,h:-1", kph: "km:1,h:-1" };
const NAMED = Object.fromEntries(["N", "J", "W", "Pa"].map((n) => [table[n].d, n]));
const uparse = (u) => (u ? u.split(",").map((x) => [x.slice(0, x.lastIndexOf(":")), +x.slice(x.lastIndexOf(":") + 1)]) : []);
const upack = (list) =>
  list
    .filter(([, p]) => Math.abs(p) > 1e-9)
    .map(([n, p]) => n + ":" + +p.toFixed(6))
    .join();
export function umul(a, b, sign = 1, d) {
  if (mixed(a) || mixed(b)) return eachUnit((x, y) => umul(x, y, sign), a, b);
  // A percentage of something is measured like that thing: 5% of 80 km are 4 km, 5% of 80 are 4, and 5% of 20% are 1%.
  const [x, y] = [a, b].map((u) => uparse(u).some(([n]) => n === "%"));
  if (x || y) {
    const rest = [a, b].map((u) => upack(uparse(u).filter(([n]) => n !== "%"))),
      u = umul(...rest, sign, d),
      // 5% in a second is 15% in 3 seconds.
      stays = sign < 0 ? x && !y : (x && y) || (!u && rest[x ? 1 : 0]);
    return stays ? upack([["%", 1], ...uparse(u)]) : u;
  }
  if (!b) return a && d === "" && !plain(a) ? "" : a;
  // mi/h times h is mi.
  const parts = (u, other) => uparse(u).flatMap(([n, p]) => (MADE[n] && other ? uparse(MADE[n]).map(([m, q]) => [m, q * p]) : [[n, p]]));
  const map = new Map(parts(a, b));
  for (const [n, p] of parts(b, a)) {
    // m and km have the same dimension. The result has the unit that comes first.
    const k = map.has(n) ? n : ([...map.keys()].find((m) => table[m].d === table[n].d) ?? n);
    map.set(k, (map.get(k) || 0) + sign * p);
  }
  const u = upack([...map]);
  return d === "" && !plain(u) ? "" : u;
}
const plain = (u) => u === "°:1" || u === "%:1";
export const upow = (a, p) => mixed(a) ? eachUnit((x) => upow(x, p), a, a) : upack(uparse(a).map(([n, q]) => [n, n === "%" ? +(p > 0) : q * p]));

export const num = (d = "", u = "", tint = "") => ({ k: "num", d, u, tint });
export const NUM = num();
export const ANGLE = num("", "°:1");
export const BOOL = { k: "bool" };
export const TEXT = { k: "text" };
export const LETTER = { k: "text", one: true }; // one of the letters of a text
export const COLOR = { k: "color", tint: "" };
// A color with an opacity. In a shader it has four numbers instead of three.
export const SHEER = { ...COLOR, sheer: true };
export const NEVER = { k: "never" };
// A plain 0 fits any unit, so (0, y) can be on any graph whose vertical axis is in the units of y.
// loose says which coordinate was a plain 0: 0 for x and 1 for y.
export const vecT = (n, d = "", u = "", tint = "", loose) => ({ k: "vec", n, d, u, tint, ...(loose != null && { loose }) });
export const loosely = (a, b) => (a.d === "*" ? b.loose : b.d === "*" || a.loose === b.loose ? a.loose : undefined);
export const list = (of) => ({ k: "list", of });
// A shape remembers the units it was drawn in, so that its measurements are in the same ones.
// free: this picture has no position of its own, like text, a row or a box, so a page can put it below what is above it.
// For captions it is "low", because they are at the bottom of the page. After .at(…) it is false. It is "some" if one case
// of a function has a position and another doesn't. none: nothing is drawn.
export const pic = (d = "*", more) => ({ k: "pic", d, u: "", tint: "", ...more });
export const either = (a, b) => (a === b ? a : !a && !b ? false : "some"); // free, if the picture is one of two
export const rec = (f) => ({ k: "rec", f });

export function key(t) {
  switch (t.k) {
    case "num":
      return (t.ad ? "∇" : "n") + t.d + ";" + t.u + ";" + t.tint + (t.side ? "|" + t.side : "");
    case "vec":
      return (t.ad ? "∇v" : "v") + t.n + t.d + ";" + t.u + ";" + t.tint + (t.loose ?? "");
    case "list":
      return "[" + key(t.of) + "]";
    case "rec":
      return "(" + Object.entries(t.f).map(([n, x]) => n + ":" + key(x)).join() + ")";
    case "fn":
      return "f" + (t.def?.uid ?? t.std);
    case "pick":
      return "f{" + t.of.map(key).sort().join() + "}";
    case "pic":
      return "p" + t.d + ";" + (t.u || "") + ";" + t.tint + (t.shape || "") + (t.loose ?? "") + (t.free ?? "") + (t.lines ? `[${key(t.lines)}]` : "") + (t.lone ? "1" : "");
    case "mat":
      return "m" + t.r + "x" + t.c;
    case "flow":
      return "w" + t.uid + (t.ad ? "∇" : "");
    default:
      return t.k + (t.tint || "") + (t.sheer ? "~" : "") + (t.lone || t.one ? "1" : "");
  }
}

const some = (n, w) => (n === 1 ? w : w + "s");
// Is this expression a number written with its unit, such as 3m, 16cm² or 9.8m/s²? seen gives the value and the
// type of a node, to tell a unit from a name that the program defines itself.
export function quantity(n, seen, types) {
  if (n.k === "num") return true;
  if (n.k !== "bin" || !n.tight) return false;
  if (n.a.k === "bin") return !!n.a.tight;
  const u = n.b.k === "pow" && !n.b.b ? n.b.a : n.b;
  if (n.a.k !== "num" || u.k !== "name") return false;
  const s = seen(u);
  return s ? types[s[1]].u === u.name + ":1" : !!UNITS[u.name];
}
export function describe(t, units = true) {
  switch (t.k) {
    case "num": {
      if (mixed(t.d)) return [0, 1].map((i) => describe(axis(t, i)) + [" across", " up"][i]).join(" and ");
      if (plain(t.u) && t.d === "") return t.u === "°:1" ? "an angle" : "a percentage";
      const p = PHRASE[t.d] || "a quantity in " + (unitName(t) || "mixed units");
      return units && t.d && t.d !== "*" && PHRASE[t.d] && t.u ? `${p} (${unitName(t)})` : p;
    }
    case "vec":
      return t.n === 2 ? "a point" : t.n === 3 ? "a point in space" : `a list of ${t.n} ${some(t.n, "number")}`;
    case "list":
      return "a list";
    case "rec":
      return "a record with " + Object.keys(t.f).join(", ");
    case "fn":
    case "pick":
      return "a function";
    case "pic":
      return "a picture";
    case "bool":
      return "true or false";
    case "text":
      return t.odd && units ? `some text (${t.odd})` : "some text";
    case "color":
      return "a color";
    case "range":
      return "a range";
    case "flow":
      return "a flow";
    case "voice":
      return "a voice";
    default:
      return "nothing yet";
  }
}
const SUP = { "-": "⁻", ".": "·", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const sup = (p) => (p === 1 ? "" : [...String(p)].map((c) => SUP[c]).join(""));
export function unitOf(t) {
  let u = uparse(t.u);
  if (!u.length && t.d && t.d !== "*") u = vec(t.d).flatMap((p, i) => (p ? [[BASE[i], p]] : []));
  let f = 1;
  for (const [n, p] of u) f *= table[n].f ** p;
  if (u.length > 1 && Math.abs(f - 1) < 1e-9 && NAMED[t.d]) return { f: 1, name: NAMED[t.d] };
  const top = u.filter(([, p]) => p > 0).map(([n, p]) => n + sup(p)),
    low = u.filter(([, p]) => p < 0);
  const name = top.length
    ? top.join("·") + (low.length ? "/" + low.map(([n, p]) => n + sup(-p)).join("·") : "")
    : low.map(([n, p]) => n + sup(p)).join("·");
  return { f, name };
}
export const unitName = (t) => unitOf(t).name;

// Quantities with a unit switch to powers of ten earlier than plain numbers.
export function digits(x, places = 3, measured = false) {
  if (!Number.isFinite(x)) return x > 0 ? "∞" : x < 0 ? "−∞" : "undefined";
  // cos(90°) is computed as 6 × 10⁻¹⁷. Show 0 instead.
  if (!measured && Math.abs(x) < 1e-12) x = 0;
  const a = Math.abs(x);
  let s;
  if (a !== 0 && (a >= (measured ? 1e9 : 1e15) || a < 1e-4)) {
    const e = Math.floor(Math.log10(a) + 1e-12);
    return digits(+(x / 10 ** e).toPrecision(3)) + " × 10" + sup(e);
  }
  if (Number.isInteger(x)) s = String(x);
  else {
    // Leading zeros aren't significant digits, as in 0.0166 and 0.000275.
    const lead = Math.floor(Math.log10(a)) + 1;
    s = String(+x.toFixed(Math.max(0, a < 1 ? places - lead : places - lead + (lead > 1 ? 1 : 0))));
  }
  let [w, f] = s.replace("-", "").split(".");
  if (w.length > 4) w = w.replace(/\B(?=(\d{3})+$)/g, ",");
  return (x < 0 && Number(s) !== 0 ? "−" : "") + w + (f ? "." + f : "");
}
// A number written like another one: 0.0 has one decimal, 1,000 has commas, 007 has at least three digits, and + also
// shows the sign of a number above 0.
export function like(x, form) {
  if (!Number.isFinite(x)) return digits(x);
  // 0:00 shows minutes and seconds, 0:00:00 also hours.
  if (form.includes(":")) {
    const n = form.split(":").length,
      s = Math.round(Math.abs(x)),
      parts = Array.from({ length: n }, (_, i) => (i ? Math.floor(s / 60 ** (n - 1 - i)) % 60 : Math.floor(s / 60 ** (n - 1))));
    return (x < 0 && s ? "−" : "") + parts.map((p, i) => String(p).padStart(i ? 2 : form.indexOf(":"), "0")).join(":");
  }
  const [, plus, whole, part = ""] = /^(\+?)([\d,]+)(?:\.(\d+))?$/.exec(form),
    a = Math.abs(x),
    n = part.length,
    // toFixed would write a very large number as a power of ten, and 1.005 is slightly less than it looks.
    [i, d] = a >= 1e15 ? [((m, e) => m.replace(".", "") + "0".repeat(e - 14))(...a.toExponential(14).split("e+")), "0".repeat(n)] : (Math.round(a * 10 ** n * (1 + 1e-15)) / 10 ** n).toFixed(n).split("."),
    least = whole.replaceAll(",", ""),
    w = /^0/.test(least) ? i.padStart(least.length, "0") : i,
    sign = +(i + "." + (d ?? 0)) === 0 ? "" : x < 0 ? "−" : plus;
  return sign + (whole.includes(",") ? w.replace(/\B(?=(\d{3})+$)/g, ",") : w) + (n ? "." + d : "");
}
// 0.0049 km is shown as 4.9 m.
const LADDERS = ["nm µm mm m km", "ns µs ms s", "mg g kg", "J kJ", "W kW", "Hz kHz MHz GHz", "bytes kB MB GB"].map((l) => l.split(" "));
export function handy(x, f, name) {
  const a = Math.abs(x / f);
  if (!name || !(a > 0) || a === Infinity) return [f, name];
  // In a rate only the unit on top changes: 11,184 m/s is shown as 11.18 km/s.
  const [top, per] = name.split("/");
  const ladder = LADDERS.find((l) => l.includes(top) || (top === "cm" && l.includes("mm")));
  if (!ladder || (a >= 0.01 && a < (per ? 1e4 : 1e6))) return [f, name];
  const best = ladder.findLast((u) => a * table[top].f >= table[u].f * (1 - 1e-9)) ?? ladder[0];
  return [(f * table[best].f) / table[top].f, best + (per ? "/" + per : "")];
}
// The types that have a printed form.
export const SAYABLE = ["num", "vec", "bool", "text", "list", "color"];
export function print(x, t, places) {
  if (t.k === "vec") return "(" + x.map((v, i) => print(v, axis(t, i), places)).join(", ") + ")";
  if (t.k === "bool") return x ? "yes" : "no";
  if (t.k === "text") return "“" + x + "”";
  if (t.k === "list") return "[" + x.slice(0, 6).map((v) => print(v, t.of, places)).join(", ") + (x.length > 6 ? ", …]" : "]");
  // Colors brighter than white are printed as rgb(…).
  if (t.k === "color") {
    const c = Math.max(...x.slice(0, 3)) > 1.002 ? `rgb(${Array.from(x.slice(0, 3), (v) => digits(v, 2)).join(", ")})` : "#" + Array.from(x.slice(0, 3), (v) => Math.round(255 * Math.max(0, v)).toString(16).padStart(2, "0")).join("");
    return x[3] < 1 ? `${c}.fade(${digits(x[3], 2)})` : c;
  }
  if (t.k !== "num") return "…";
  const u = unitOf(t),
    [f, name] = handy(x, u.f, u.name);
  return digits(x / f, places, !!name) + unitTail(name);
}
// A unit behind its number. There is a space between them, except before ° and %.
export const unitTail = (unit) => (!unit || unit === "°" || unit === "%" ? unit || "" : " " + unit);
