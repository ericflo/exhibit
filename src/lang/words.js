// Descriptions of the words in a program: what each one means, how it is written, where it is defined and its
// value. The editor shows them beside the word under the pointer and while somebody is typing.
import { glean, staged } from "./lex.js";
import { named } from "./parse.js";
import { COLORS, PALETTE, SECTIONS, STD, constant } from "./std.js";
import { cellsIn, tableOf } from "./table.js";
import { UNITS, describe, digits } from "./types.js";

const BOOK = new Map(SECTIONS.flatMap((s) => s.items.map((i) => [i.name, { name: i.name, sig: i.sig, doc: i.doc, shelf: s.title }])));
BOOK.set("speed", { name: "speed", sig: "speed(flow, k)", doc: "Run a flow k times as fast.", shelf: "Flows" });

// Signs and reserved words: how each is written, and what it does.
const MARK = {
  dial: ["a..b", "A dial between a and b. It plays by itself until somebody drags it."],
  count: ["1..n", "The whole numbers from the first to the last."],
  open: ["t = 0..", "Counts seconds, with no end."],
  rate: ["x'", "How fast x changes."],
  bend: ["x''", "How fast x' changes. For a position, this is the acceleration."],
  why: ["f(x)?", "Shows how this value was computed."],
  keep: ["keep a == b", "A claim. Exhibit proves it for every position of every dial, or else tests it at many of them."],
  flow: ["flow (x: 1) { x' = -x }", "Has a starting value and an equation for how it changes."],
  when: ["when x < 0 => x' = 1", "Changes something at the instant a condition becomes true."],
  again: ["again", "Goes back to the start."],
  stop: ["stop", "Ends the flow and leaves it where it is. “stop x” ends it with the value x."],
  film: ["film", "The sentences and pictures in the lines below. Each picture stays for as long as its sentence takes to say."],
  scene: ['scene "Title"', "A part of a film, with its own names, frame and paper. The title isn’t read aloud."],
  pause: ["pause 1.5s", "Silence. The pictures below it come when it begins, and with nothing below it, the picture stays."],
  pictures: ["pictures by pop until end", "How the pictures of this film or scene come in and go away, unless a picture says so itself."],
  change: ["film by wipe", "The function that draws the change from one scene to the next. It gets the old picture, the new one and a number that goes from 0 to 1. A function that brings one picture in, like push, brings in the new scene."],
  lasts: ["film by wipe in 0.6s", "How long the change from one scene to the next takes."],
  enter: ['circle(1) on "word"', "The picture comes in when the narrator says this word."],
  until: ['circle(1) until "word"', "The picture goes away when the narrator says this word."],
  next: ["circle(1) until next by pop", "The picture goes away with the next sentence that doesn’t show it. The motion after “by” runs backward, from 1 to 0."],
  rest: ["circle(1) until end", "The picture stays for the rest of the scene, also when later sentences show other pictures."],
  leaves: ["circle(1) until next by pop", "How the picture goes away. The function gets the picture and a number that goes from 1 to 0."],
  said: ['title(said)', "The words of the sentence above. If some of them are between two stars, as in “It has *four sides*”, only those."],
  onward: ["x = ..3", "x goes to 3 while the sentence is said, and everything that uses x moves along."],
  turn: ["x = 3", "From this sentence on, x is 3, and everything that uses x changes with it."],
  turns: ['x = 3 on "word"', "x changes when the narrator says this word."],
  going: ["x = 3 in 1s", "x goes there in this time, through all the values in between."],
  way: ["circle(1) by pop", "How the picture comes in. The function gets the picture and a number that goes from 0 to 1."],
  after: ["circle(1) after 0.5s", "How long this waits before it starts."],
  end: ['circle(1) after "word"', "This happens when the narrator has said this word."],
  every: ["pics every 0.1s", "The time from one part of the picture to the next."],
  takes: ['circle(1) on "word" in 1s', "How long it takes to come in or go away. With 0s it happens at once."],
  time: ["0..1 in 6s", "The time that one pass takes."],
  loop: ["for x in xs", "Once for each x in xs."],
  by: ["0..1 by 0.1", "Moves in steps of this size."],
  on: ['0..1 on "word"', "Starts when the narrator says this word."],
  if: ["if a then b else c", "b if a is true, and c if it is false."],
  only: ["for x in xs if test", "Only the items for which the test is true."],
  and: ["a and b", "True if both are true."],
  or: ["a or b", "True if at least one of them is true."],
  not: ["not a", "True if a is false."],
  mod: ["7 mod 2", "The remainder of a division."],
  "=>": ["x => x²", "A function without a name."],
  "∇": ["∇f(x)", "The derivative of f at x, or its gradient if x is a point."],
  "√": ["√x", "The square root."],
  "·": ["p · q", "The dot product of two points."],
  "×": ["p × q", "The cross product of two points."],
  "|": ["|x|", "The absolute value of a number, the length of a point, or the number of items in a list."],
  "++": ["xs ++ ys", "Joins two lists."],
  "...": ["[first, ...rest]", "The remaining items."],
  same: ["(...r, x: 1)", "All fields of the record r. Those that are written after it replace its own."],
  mixes: ['scene "Title" by mix', "The last picture of the scene before turns into the first one of this scene."],
  "+=": ["x += 1", "Adds this to the value it had."],
  "-=": ["x -= 1", "Subtracts this from the value it had."],
  others: ["others", "The other things in this flow."],
  everyone: ["everyone", "All the things in this flow."],
  say: ['"Words."', "Read aloud by the narrator. The picture after it stays until the sentence is over."],
  utter: ['say "Gemma" as "Jemma"', "How the voice says a word. The captions still show it as it is written. Between slashes, it is written in the phonetic alphabet: “/ˈmjuːɑn/”."],
  part: ['say "k" as "killed" until 42%', "The word breaks off here, and with “from 42%” only the rest of it is said."],
};
// The sides of a page, where they are used as places
const EDGE = Object.fromEntries(["left", "right", "top", "bottom"].map((x) => [x, `The ${x} margin of the page. A picture at this place has its own ${{ top: "upper", bottom: "lower" }[x] ?? x} edge there.${/t$/.test(x) ? ` title.at(${x}) is a line of the page at this side.` : ""}`]));
EDGE.center = "The middle. A picture at this place has its own middle there.";
const AXIS = { x: "The horizontal coordinate.", y: "The vertical coordinate.", z: "The depth. Larger is closer to the viewer." };
// Words that the editor can complete, and what follows them.
const OPENING = { flow: "flow ", film: "film", when: "when ", keep: "keep ", again: "again", stop: "stop", scene: 'scene "', until: 'until "', pause: "pause ", pictures: "pictures " };
const IN_FILMS = ["scene", "until", "pause", "pictures"];

const holds = (n, i) => n.e == null || (n.s <= i && i < n.e);
// The tokens, or the tokens inside the braces if i is inside a text such as "{x} of {n}".
function tokens(src, i) {
  const T = glean(src);
  const t = T.find((t) => t.k === "str" && t.s < i && i < t.e - 1);
  if (!t) return T;
  let depth = 0,
    from = -1;
  for (let j = t.s + 1; j < t.e - 1; j++) {
    if (src[j] === "\\") j++;
    else if (src[j] === "{" && !depth++) from = j + 1;
    else if (src[j] === "}" && depth && !--depth && from <= i && i < j) return tokens(" ".repeat(from) + src.slice(from, j), i);
  }
  return T;
}
const each = (n, f) => {
  if (!n || typeof n !== "object") return;
  if (Array.isArray(n)) return n.forEach((x) => each(x, f));
  if (f(n) === false) return;
  for (const k in n) if (typeof n[k] === "object") each(n[k], f);
};
// The smallest node of one of these kinds around a position.
function around(ast, i, ...kinds) {
  let out = null;
  each(ast, (n) => {
    if (n.s != null && !holds(n, i)) return false;
    if (kinds.includes(n.k)) out = n;
  });
  return out;
}
// All the names that are defined at a position. An inner name hides an outer one.
function scope(ast, i) {
  const out = new Map();
  const give = (name, how) => name && out.set(name, how);
  const names = (p, how) => (p.k === "pname" ? give(p.name, how) : (p.list?.forEach((q) => names(q, how)), give(p.rest, how)));
  each(ast, (n) => {
    if (n.s != null && !holds(n, i)) return false;
    if (n.k === "block" || n.k === "film" || n.k === "scene") {
      const here = new Map();
      for (const d of n.defs) {
        const own = d.pattern ? named(d.pattern) : [d.name],
          { def } = here.get(own[0]) ?? {};
        // In a film a name can get another value below a later sentence, and all of that sentence has it.
        const at = d.moves?.findIndex((m) => holds(m, i)) ?? -1,
          now = at < 0 ? d.moves?.findLast((m) => m.below <= i) : d.moves[at - 1];
        if (d.pattern) for (const x of own) here.set(x, { kind: "part", def: d, now, root: n.root });
        else if (!/['?]$/.test(d.name)) def ? here.get(d.name).cases.push(d) : here.set(d.name, { kind: d.params ? "function" : "value", def: d, now, cases: [d], root: n.root });
      }
      for (const [k, v] of here) give(k, v);
    }
    if (n.k === "flow") {
      // The parts of a flow's state have names. They can be written in the flow, defined elsewhere, or be the same for each item of a list.
      let from = n.from;
      while (from && ["list", "for"].includes(from.k)) from = from.k === "list" ? from.list[0] : from.body;
      // If the equation is about the whole state, the names belong to its parts and don't flow by themselves.
      const ruled = (f) => n.body.defs.some((d) => d.name?.replace(/'+$/, "") === f.name) || n.body.whens.some((w) => w.set?.some((s) => s.name === f.name));
      if (from?.k === "record" && from.fields.some(ruled)) for (const f of from.fields) give(f.name, { kind: "flowing", def: n });
      if (n.from.k !== "record") for (const k of ["others", "everyone"]) give(k, { kind: k, def: n });
    }
    // Names that are defined inside a "when" with several lines.
    if (n.k === "when") for (const d of [...(n.set || []), ...(n.defs || [])]) if (d.name && !out.has(d.name)) give(d.name, { kind: "value", def: d });
    if (n.k === "def") n.params?.forEach((p) => names(p, { kind: "input", def: n }));
    if (n.k === "lambda") [n.params].flat().forEach((p) => names(p, { kind: "input", def: n }));
    if (n.k === "for") for (const c of n.clauses) names(c.pattern, { kind: "item", def: c }), c.nth && give(c.nth.name, { kind: "nth", def: c });
  });
  return out;
}
const squeeze = (s) => s.replace(/\s+/g, " ").trim();
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const MANY = { num: "numbers", vec: "points", rec: "records", color: "colors", pic: "pictures", text: "texts", list: "lists", bool: "answers" };
const kind = (t) => upper(t.k === "num" && /^°/.test(t.u) ? "an angle" : t.k === "list" ? `a list of ${t.of?.k === "num" && t.of.d ? describe({ ...t.of, u: "" }).replace(/^an? /, "").replace(/y$/, "ie").replace(/ss$/, "sse") + "s" : MANY[t.of?.k] || "things"}` : describe(t));
// A comment at the end of the line, or on the lines above it, describes the name. The first line of a
// program is its title and doesn't count, and neither does the heading of a group of lines.
function comment(src, d) {
  const end = src.indexOf("\n", d.e) < 0 ? src.length : src.indexOf("\n", d.e);
  const behind = /^\s*--\s*(.+)$/.exec(src.slice(d.e, end));
  if (behind) return behind[1].trim();
  // Another line of the same block follows.
  const after = /^\n( *)[^\s-}]/.exec(src.slice(end));
  if (after && after[1].length >= d.s - src.lastIndexOf("\n", d.s - 1) - 1) return "";
  const above = [];
  const lines = src.slice(0, src.lastIndexOf("\n", d.s) + 1).split("\n").slice(0, -1);
  while (lines.length > 1 && /^\s*--/.test(lines.at(-1))) above.unshift(lines.pop().replace(/^\s*--\s*/, ""));
  return above.join(" ").trim();
}
// What stands in front of the =, and behind it if that is in the same line. Then f(x) = x² can be shown instead of "a function".
function heading(src, { cases }) {
  const d = cases.find((d) => d.params.every((p) => p.k === "pname")) || cases[0];
  let e = d.nameSpan[1],
    depth = 0;
  do depth += src[e] === "(" ? 1 : src[e] === ")" ? -1 : 0;
  while (e++ < src.length && depth);
  const body = src.slice(d.a.s, d.a.e);
  return { sign: squeeze(src.slice(d.s, e)), body: body.includes("\n") ? null : squeeze(body), d };
}
// How a library function is written: turn(p, angle), or .turn(angle) when p came before it.
function written(name, dotted) {
  const { sig } = BOOK.get(name);
  if (sig.startsWith("p.")) return dotted ? sig.slice(1) : sig;
  if (!dotted) return sig;
  const rest = inputs(sig).slice(1);
  return `.${name}${rest.length ? `(${rest.join(", ")})` : ""}`;
}
const inputs = (sig) => (/\((.*)\)$/.exec(sig)?.[1] || "").split(",").map((s) => s.trim()).filter(Boolean);

// Where the name at position i is defined: s and e are its place, name is where the definition has it, and at is the whole
// definition with the comment above it. For a name that isn’t the program’s own, and at the definition itself, this is null.
export function definition(src, i, ast) {
  const T = tokens(src, i),
    n = T.findIndex((t) => holds(t, i)),
    t = T[n],
    is = (t, v) => t?.k === "op" && t.v === v;
  // In f(x, gap: 20) and (gap: 20), gap is the name of an input or of a part. In ada: "Hello." it is the one who speaks.
  if (!["name", "color"].includes(t?.k) || (is(T[n + 1], ":") && !around(ast, i, "name"))) return null;
  const found = scope(ast, i).get(t.v.replace(/'+$/, ""));
  if (!found || !["function", "value", "part", "flowing"].includes(found.kind) || (is(T[n - 1], ".") && found.kind !== "function")) return null;
  const all = found.now ? [found.now] : (found.cases ?? [found.def]),
    [first, last] = [all[0], all.at(-1)];
  if (all.some((d) => i >= d.s && i < (d.a?.s ?? d.e))) return null;
  let from = src.lastIndexOf("\n", first.s) + 1;
  for (let up; from > 0 && /^\s*--/.test(src.slice((up = src.lastIndexOf("\n", from - 2) + 1), from)); ) from = up;
  return { s: t.s, e: t.e, name: first.nameSpan ?? [first.s, first.s + t.v.length], at: [from, last.e] };
}
// The name of a file at position i, if the program reads that file: { s, e, file }, or null
export function fileAt(src, i, program) {
  const t = program?.src === src && tokens(src, i).find((t) => t.k === "str" && holds(t, i)),
    file = t && src.slice(t.s + 1, t.e - 1);
  return file && program.texts.includes(file) ? { s: t.s, e: t.e, file } : null;
}
// What is in a file
function contents(text, table) {
  if (!table) return `A text of ${text.trimEnd().split("\n").length} lines.`;
  const { columns, rows } = tableOf(text, () => {}),
    size = `A table with ${rows.length} rows`;
  return columns[0].name != null ? `${size}. Its column${columns.length > 1 ? "s" : ""}: ${columns.map((c) => c.name).join(", ")}.` : columns.length > 1 ? `${size} of ${columns.length} numbers.` : `A list of ${rows.length} numbers.`;
}
// The description of the word at position i, or null.
//   s, e: its position.  sign: how it is written.  say: what it does.
//   read: the expression that gives its current value.  tint: its color.
export function about(src, i, program = null) {
  const T = tokens(src, i);
  const n = T.findIndex((t) => holds(t, i));
  if (n < 0 || T[n].k === "eof") return null;
  const t = T[n],
    prev = T[n - 1],
    next = T[n + 1];
  const good = program?.src === src ? program : null;
  const tell = (sign, say, more) => ({ s: t.s, e: t.e, sign, say, ...more });
  const mark = (k) => tell(...MARK[k]);
  const typed = (f) => {
    for (const n of good.nodes().values()) if (f(n)) return { n, type: good.types.get(n.id) };
    return {};
  };
  if (t.k === "num") return { ...tell("", ""), drag: "number" };
  if (t.k === "color") {
    const mine = good && scope(good.ast, i).get(t.v)?.def;
    if (mine?.a && good.types.get(mine.a.id)?.k === "color") return tell("#" + t.v, `A color of this program: ${squeeze(src.slice(mine.a.s, mine.a.e))}.`, { own: true, tint: good.R.dyes.get(t.v), def: [mine.s, mine.e] });
    const c = COLORS(t.v);
    if (!c) return null;
    if (typeof c === "string") return tell("#" + t.v, { ink: "The text color of the page.", paper: "The background color of the page.", sheet: "The color of a sheet of paper that lies on the page." }[c]);
    const on = good && typed((n) => n.k === "tint" && n.colorSpan?.[0] === t.s);
    const base = on?.n && good.types.get(on.n.a.id);
    const hex = "#" + c.map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
    return tell("#" + t.v, base?.k === "num" ? "Colors this number wherever it is used." : base ? "Colors what is before it." : hex === "#" + t.v ? "A color." : `A color. Also written ${hex}.`, { tint: c });
  }
  if (t.k === "str") {
    const read = fileAt(src, i, good);
    if (read) return tell(`"${read.file}"`, contents(good.files(read.file), /\btable\(\s*$/.test(src.slice(0, t.s))));
    const cell = cellsIn(src, T, n).find((c) => holds(c, i));
    if (cell) return cell.places != null ? { s: cell.s, e: cell.e, sign: "", say: "", drag: "number" } : cell.k === "name" ? { s: cell.s, e: cell.e, sign: cell.name, say: `A column of this table${cell.unit ? `, in ${cell.unit}` : ""}.` } : null;
    const film = good && around(good.ast, i, "film");
    return film?.scenes.some((x) => x.shots.some((s) => s.say.s <= i && i < s.say.e)) ? mark("say") : null;
  }
  if (t.k === "word") {
    if (["in", "by", "if"].includes(t.v)) {
      const home = good ? around(good.ast, i, "for", "range", "if", "cue", "scene", "film", "move") : null;
      if (home?.k === "for" && t.v === "if") return mark("only");
      // In “… for k in 1..3 on "all" by pop”, everything after the range is about the pictures.
      if (t.v !== "if" && (home?.k === "cue" || (home?.k === "for" && i >= home.clauses.at(-1).over.e))) return mark(t.v === "in" ? "takes" : home.goes ? "leaves" : "way");
      if (t.v !== "if" && ["scene", "film"].includes(home?.k)) return mark(t.v === "by" ? "change" : "lasts");
      if (t.v === "by") return mark("by");
      if (home?.k === "move") return mark("going");
      if (home?.k === "range") return mark("time");
      return t.v === "in" ? (good ? mark("loop") : null) : mark("if");
    }
    return mark({ then: "if", else: "if", for: "loop" }[t.v] || t.v);
  }
  if (t.k === "op") {
    if (t.v === "..") {
      const r = good && around(good.ast, i, "range", "move");
      if (!r) return null;
      if (r.k === "move") return mark("onward");
      if (r.open) return mark("open");
      if (good.dials.has(r.id)) return { ...mark("dial"), drag: "dial" };
      return typed((n) => (n.k === "for" && n.clauses.some((c) => c.over === r)) || (n.k === "list" && n.list.includes(r))).n ? mark("count") : tell("a..b", "The range from a to b.");
    }
    if (t.v === "?") return mark("why");
    if (t.v === "..." && good && around(good.ast, i, "record", "list", "def")?.k === "record") return mark("same");
    if (t.v === "=" && good && around(good.ast, i, "move")?.op[0] === t.s) return mark("turn");
    if (t.v === "=>") return !good || around(good.ast, i, "lambda", "when")?.k !== "when" ? mark("=>") : mark("when");
    return MARK[t.v] ? mark(t.v) : null;
  }
  if (t.k !== "name") return null;
  if (staged(t, next, prev) && !(prev?.v === "." && prev.k === "op")) {
    if (t.v === "until" && next.v === "next") return mark("next");
    if (t.v === "end" || (t.v === "until" && next.v === "end")) return mark("rest");
    if (t.v === "after" && next.k === "str") return mark("end");
    if (t.v === "say" || t.v === "as") return mark("utter");
    if (next?.k === "num" && ["until", "from"].includes(t.v)) return mark("part");
    const home = good && around(good.ast, i, "range", "cue", "move")?.k;
    if (home === "move") return mark("turns");
    return mark(t.v !== "on" || home === "range" ? t.v : "enter");
  }

  const base = t.v.replace(/'+$/, "");
  if (base !== t.v && i >= t.s + base.length) return { ...mark(t.v.endsWith("''") ? "bend" : "rate"), s: t.s + base.length };
  const dotted = prev?.v === "." && prev.k === "op";
  // 9.8m/s² is one number, so the s is part of a unit here.
  if (UNITS[t.v] && !dotted) {
    let j = n - 1;
    while (T[j + 1].s === T[j]?.e && (T[j].k === "sup" || "/·".includes(T[j].v) || (T[j].k === "name" && UNITS[T[j].v]))) j--;
    if (T[j]?.k === "num" && T[j].e === T[j + 1].s && (j === n - 1 || UNITS[T[j + 1].v])) return tell(...unit(t.v));
  }
  const names = good ? scope(good.ast, i) : new Map();
  const root = (id) => {
    const own = names.get(id.replace(/'+$/, ""));
    return own ? own.root && ["value", "part"].includes(own.kind) : id === "mouse";
  };
  if (dotted) {
    const { n: at, type } = good ? typed((n) => n.k === "dot" && n.nameSpan[0] === t.s) : {};
    const of = at && good.types.get(at.a.id);
    // The value of moon.at can be shown while it changes if moon is defined at the top of the program.
    const text = at && src.slice(at.a.s, t.e);
    const read = text && !at.args && /^[\p{L}\p{Nd}_'.]+$/u.test(text) && root(text.split(".")[0]) && ["num", "vec", "bool", "text", "list"].includes(type?.k) ? text : undefined;
    const column = of?.k === "list" && of.of?.k === "rec" && of.of.f[t.v];
    const field = column || (of?.k === "rec" ? of.f[t.v] : of?.k === "flow" ? of.vars?.some((v) => v.id === base) || of.whole?.f?.[base] : null);
    if (field) return tell(text.length < 24 ? text : "." + t.v, `${type ? kind(type) : "A field of a record"}${of.k === "flow" ? " that changes with time" : ""}.`, { read, own: true });
    if (!BOOK.has(t.v)) return /^[xyz]$/.test(t.v) && type ? tell("." + t.v, AXIS[t.v], { read }) : null;
    return tell(read && text.length < 24 ? text : written(t.v, true), BOOK.get(t.v).doc, { read, shelf: BOOK.get(t.v).shelf });
  }
  const own = names.get(base);
  if (!own && t.v === "said" && good && around(good.ast, i, "name")?.said) return mark("said");
  // The name of an input, or of a field of a record: row(pics, gap: 1)
  if (next?.v === ":" && next.k === "op" && !(good && around(good.ast, i, "name"))) {
    const c = calling(src.slice(0, t.s), t.s, good);
    if (c?.name === "at" && EDGE[t.v]) return tell(`.at(${t.v}: 20)`, `The place of the picture’s ${{ top: "upper", bottom: "lower" }[t.v] ?? t.v} edge.`);
    if (c && c.of !== "own" && inputs(BOOK.get(c.name).sig).some((p) => p.replace("?", "") === t.v)) return tell(c.sign, c.say, { part: t.v });
    return good && around(good.ast, i, "flow", "record") ? tell(t.v, "A field of this record.", { own: true }) : null;
  }
  if (own) {
    if (MARK[own.kind]) return mark(own.kind);
    const { def: d } = own;
    // The input of a function has the type it got where the function was first used.
    const { type } = own.kind === "function" ? {} : typed((n) => n.k === "name" && n.name === base && (own.kind === "input" ? holds(d.a ?? d.body, n.s) : holds(n, i)));
    const val = own.root && good.compiler.root.vars.get(base)?.val?.t;
    const what = type || (["value", "part"].includes(own.kind) && (val || (d.a && good.types.get(d.a.id)))) || null;
    const is = what && what.k !== "fn" ? kind(what) : "";
    if (own.kind === "function") {
      const { sign, body, d: at } = heading(src, own),
        short = body?.length < 70;
      return tell(sign, comment(src, at) || (short ? "= " + body : "A function defined in this program."), { own: true, code: !comment(src, at) && short, def: [at.s, at.e] });
    }
    const more = { own: true, def: d.s != null ? [d.s, d.e] : undefined };
    if (own.kind === "input") return tell(base, `${is ? is + ", an input" : "An input"} of ${d.k === "def" ? d.name.replace(/\?$/, "") : "this function"}.`, more);
    if (own.kind === "nth") return tell(base, "The number of the item, counted from 1.", more);
    if (own.kind === "item") return tell(base, `Goes through ${squeeze(src.slice(d.over.s, d.over.e))}.`, more);
    if (own.kind === "flowing") return tell(base, `${is || "A part of the flow"}. One of the flow’s equations says how it changes.`, more);
    const dial = d.a?.k === "range" && good.dials.get(d.a.id);
    if (d.moves && !comment(src, d)) return tell(base, `${kind(what?.k === "range" ? what.of : (what ?? { k: "num" }))}. It changes below a later sentence.`, more);
    return tell(base, comment(src, d) || (dial ? `${is}. You can drag it here or in the picture.` : is ? is + "." : ""), { ...more, read: own.root && !["pic", "fn", "film"].includes(what?.k) ? base : undefined, tint: tintIn(good, base) });
  }
  const c = constant(t.v);
  if (c) return tell(t.v, c.t.k === "bool" ? (t.v === "yes" ? "True." : "False.") : { π: "The circumference of a circle divided by its diameter. As an angle, half a turn.", φ: "The golden ratio.", τ: "2π. As an angle, a full turn.", e: "The base of the natural logarithm." }[t.v] || "", { value: c.t.k === "bool" ? null : digits(Number(c.e), 6) });
  if (!BOOK.has(t.v)) return UNITS[t.v] ? tell(...unit(t.v)) : null; // 6.67m³/(kg·s²)
  if (EDGE[t.v] && !(next?.v === "(" && next.k === "op")) {
    const { name } = calling(src.slice(0, t.s), t.s, good) ?? {};
    if (["row", "column", "grid"].includes(name)) return tell(`${name}(…, ${t.v})`, t.v === "center" ? "The pictures line up at their middles." : "The pictures line up at this edge.");
    if (["above", "below", "leftOf", "rightOf"].includes(name)) return tell(`.${name}(p, ${t.v})`, t.v === "center" ? "The picture lines up with the middle of the other one." : "The picture lines up with this edge of the other one.");
    return tell(t.v, EDGE[t.v]);
  }
  if (t.v === "mix" && prev?.v === "by" && good && ["scene", "film"].includes(around(good.ast, i, "scene", "film", "cue")?.k)) return mark("mixes");
  const { sig, doc, shelf } = BOOK.get(t.v);
  return tell(sig, doc, { shelf, read: good && t.v === "mouse" ? "mouse" : undefined });
}
const unit = (name) => {
  const { f, d } = UNITS[name];
  const plain = Object.keys(UNITS).find((u) => UNITS[u].f === 1 && UNITS[u].d === d);
  return [f === 1 || !plain ? `1 ${name}` : `1 ${name} = ${digits(f, 4)} ${plain}`, upper(describe({ k: "num", d, u: "" })) + "."];
};
const tintIn = (program, name) => {
  for (const v of program.names.values()) if (v.name === name && v.tint) return Array.isArray(COLORS(v.tint)) ? COLORS(v.tint) : undefined;
};

// The call around the caret, and which of its inputs is being typed.
export function calling(src, i, program = null) {
  const T = glean(src.slice(0, i)).slice(0, -1);
  const open = [];
  T.forEach((t, j) => {
    if (t.k !== "op") return;
    if ("([{".includes(t.v)) open.push({ j, commas: 0, label: null });
    else if (")]}".includes(t.v)) open.pop();
    else if (t.v === "," && open.length) open.at(-1).commas++, (open.at(-1).label = null);
    else if (t.v === ":" && open.length && T[j - 1]?.k === "name") open.at(-1).label = T[j - 1].v;
  });
  const o = open.at(-1);
  const t = o && T[o.j].v === "(" && T[o.j].e - 1 === T[o.j - 1]?.e ? T[o.j - 1] : null;
  if (!t || t.k !== "name") return null;
  const dotted = T[o.j - 2]?.v === ".";
  const last = program && [...program.ast.defs].filter((d) => d.name === t.v && d.params);
  const answer = (sign, say, of) => {
    const list = inputs(sign);
    const which = o.label ? list.findIndex((p) => p.replace("?", "") === o.label) : o.commas;
    return { name: t.v, s: t.s, sign, say, of, part: list[Math.min(which, list.length - 1)]?.replace("?", "") ?? null };
  };
  if (last?.length) {
    const { sign, d } = heading(program.src, { cases: last });
    // In f(x) = … the function is being defined, not called.
    if (/^[^()\n]*\)?\s*=(?!=)/.test(src.slice(i))) return null;
    return answer(dotted ? `.${t.v}(${inputs(sign).slice(1).join(", ")})` : sign, comment(program.src, d), "own");
  }
  return BOOK.has(t.v) ? answer(written(t.v, dotted), BOOK.get(t.v).doc, "library") : null;
}

// The types that each function can come after: xs.sort, p.spin(30°)
const TAKES = { pic: ["pic", "look"], list: ["list", "node"], num: ["num", "plain"], vec: ["point", "space", "one"], text: [], fn: ["fn"], flow: [], rec: [], color: ["look"] };
const ALSO = { text: ["label", "at", "above", "below", "leftOf", "rightOf", "scale", "fade"], vec: ["dot", "trail"], flow: ["speed", "trail"], pic: ["mix"] };
// Ordered by how often they are needed.
const FIRST = ["at", "scale", "spin", "fade", "thick", "label", "above", "below", "ink", "outline", "dashed", "area", "width", "height"];
// The type of what is written before a dot, from the last version of the program that compiled.
function before(src, dot, program) {
  const T = glean(src.slice(0, dot)).slice(0, -1);
  let j = T.length - 1;
  if (j < 0 || T[j].e !== dot) return null;
  for (;;) {
    if (T[j]?.k === "op" && ")]}".includes(T[j].v)) {
      for (let depth = 0; j >= 0; j--) {
        if (T[j].k === "op" && ")]}".includes(T[j].v)) depth++;
        else if (T[j].k === "op" && "([{".includes(T[j].v) && !--depth) break;
      }
      if (j < 0) return null;
      if (T[j - 1]?.k === "name" && T[j - 1].e === T[j].s) j--;
    }
    if (T[j - 1]?.k === "op" && T[j - 1].v === "." && T[j - 2]) j -= 2;
    else break;
  }
  const text = src.slice(T[j].s, dot);
  if (T[j].k === "str") return { k: "text" };
  for (const n of program?.nodes().values() ?? []) if (program.src.slice(n.s, n.e) === text && program.types.get(n.id)) return program.types.get(n.id);
  const mine = program && T[j].s + T[j].v.length === dot && program.compiler.root.vars.get(text);
  if (mine) return mine.val?.t ?? program.types.get(mine.def?.a?.id) ?? null;
  // It hasn't been compiled yet, but the return type of a library function is known.
  const s = T[j].k === "name" && !program?.ast.defs.some((d) => d.name === T[j].v) && BOOK.get(T[j].v)?.shelf;
  if (["Shapes", "Graphs", "Changing pictures", "Arranging pictures", "Painting"].includes(s)) return { k: "pic" };
  return ["[", "scenes"].includes(T[j].v) ? { k: "list" } : s === "Lists" ? { k: "list" } : s === "Points" ? { k: "vec" } : null;
}

// Completions for the word that ends at the caret.
//   s: where the word starts.  list: [{ name, sign, say, put, step }], best first.
//   step: how far to move back afterwards, to put the caret between the parentheses.
export function offers(src, i, program = null) {
  if (/[\p{L}\p{Nd}_']/u.test(src[i] ?? "")) return null; // in the middle of a word
  const line = src.slice(src.lastIndexOf("\n", i - 1) + 1, i);
  // Not in a comment, and in a text only between braces.
  let quote = false,
    depth = 0,
    from = 0; // where the braces begin
  for (let j = 0; j < line.length; j++) {
    if (quote) {
      if (line[j] === "\\") j++;
      else if (line[j] === "{") depth++ || (from = i - line.length + j + 1);
      else if (line[j] === "}") depth--;
      else if (line[j] === '"' && depth <= 0) quote = false;
    } else if (line[j] === '"') (quote = true), (depth = 0);
    else if (line.startsWith("--", j)) return null;
  }
  if (quote && depth <= 0) return null;
  const m = /([#.]?)([\p{L}_][\p{L}\p{Nd}_]*)?$/u.exec(line);
  const [, lead, word = ""] = m;
  const s = i - word.length;
  const low = word.toLowerCase();
  // A complete word is still offered if it needs parentheses.
  const fits = (name, step) => name.toLowerCase().startsWith(low) && (name !== word || step > 0);
  if (lead === "#") {
    const list = ["ink", "paper", ...Object.keys(PALETTE).filter((c) => c !== "gray")].filter((c) => fits(c));
    return list.length ? { s, kind: "color", list: list.map((name) => ({ name, sign: name, say: "", put: name, step: 0, tint: COLORS(name) })) } : null;
  }
  const make = (name, dotted) => {
    const sign = written(name, dotted),
      open = sign.endsWith(")") && src[i] !== "(";
    return { name, sign, say: BOOK.get(name).doc, put: name + (open ? "()" : ""), step: open ? 1 : 0 };
  };
  if (lead === ".") {
    const dot = s - 1;
    if (/[\d.]$/.test(src.slice(0, dot)) && !/[\p{L}_]\p{Nd}*$/u.test(src.slice(0, dot))) return null; // 3.5, or 0..
    const t = before(quote ? " ".repeat(from) + src.slice(from) : src, dot, program);
    if (!t && !word) return null;
    const parts = t?.k === "rec" ? t.f : t?.k === "list" && t.of?.k === "rec" ? Object.fromEntries(Object.entries(t.of.f).map(([name, of]) => [name, { k: "list", of }])) : t?.whole?.f;
    const own = parts ? Object.entries(parts).map(([name, x]) => ({ name, t: x })) : t?.vars ? t.vars.flatMap((v) => [{ name: v.id, t: v.t }, ...(v.speed ? [{ name: v.id + "'", t: v.speed }] : [])]) : t?.k === "vec" ? ["x", "y", "z"].slice(0, t.n).map((name) => ({ name, t: null })) : [];
    const kinds = t ? TAKES[t.k] ?? [] : null;
    const std = [...BOOK.keys()].filter((name) => {
      const [first] = STD[name].params;
      return first && (!kinds || kinds.includes(first.kind) || ALSO[t.k]?.includes(name));
    });
    std.sort((a, b) => (FIRST.indexOf(a) + 1 || 99) - (FIRST.indexOf(b) + 1 || 99));
    const list = [...own.map(({ name, t }) => ({ name, sign: "." + name, say: t ? kind(t) + "." : AXIS[name], put: name, step: 0 })), ...std.map((n) => make(n, true))].filter((o) => fits(o.name, o.step));
    return list.length ? { s, kind: "word", list } : null;
  }
  // After a number it may be a unit.
  if (word && !UNITS[word] && /[\d.]$/.test(src.slice(0, s)) && !/[\p{L}_]\p{Nd}*$/u.test(src.slice(0, s))) {
    const units = Object.keys(UNITS).filter((u) => fits(u));
    if (units.length) return { s, kind: "word", list: units.map((u) => ({ name: u, sign: u, say: upper(describe({ k: "num", d: UNITS[u].d, u: "" })) + ".", put: u, step: 0 })) };
  }
  if (word.length < 2) return null;
  const mine = new Map();
  if (program) {
    const here = scope(program.ast, Math.min(s, Math.max(0, program.src.length - 1)));
    for (const [name, own] of here) {
      const { sign, d } = own.kind === "function" ? heading(program.src, own) : { sign: name, d: own.def };
      const what = own.kind === "value" && own.root && program.compiler.root.vars.get(name)?.val?.t;
      const open = own.kind === "function" && src[i] !== "(";
      mine.set(name, { name, sign, say: (d.a && comment(program.src, d)) || (what && what.k !== "fn" ? kind(what) + "." : "In this program."), put: name + (open ? "()" : ""), step: open ? 1 : 0, own: true });
    }
  }
  const words = Object.keys(OPENING).filter((k) => !IN_FILMS.includes(k) || /\bfilm\b/.test(src.slice(0, s))).map((k) => ({ name: k, sign: MARK[k][0], say: MARK[k][1], put: OPENING[k], step: 0 }));
  const std = [...BOOK.values()].filter((b) => !mine.has(b.name) && !b.sig.startsWith("p.") && b.name !== "speed").map((b) => make(b.name, false));
  // Functions that change a picture are usually written as circle(1).spin(a), so they come last.
  const late = (o) => /pictures$/.test(BOOK.get(o.name)?.shelf);
  std.sort((a, b) => late(a) - late(b));
  const list = [...mine.values(), ...words, ...std].filter((o) => fits(o.name, o.step));
  return list.length ? { s, kind: "word", list } : null;
}
