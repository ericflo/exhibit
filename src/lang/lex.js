// Turns source text into tokens. Each token keeps its position, because errors, tints, dials and
// explanations all refer to places in the source.

import { SIGNS } from "./habits.js";

// Whether a program ran out of stack. Firefox has its own name for this error.
export const tooDeep = (e) => (e instanceof RangeError && /call stack/i.test(e.message)) || (e?.name === "InternalError" && /recursion/i.test(e.message));
export class Fault extends Error {
  constructor(message, span, hint) {
    super(message);
    this.span = span;
    this.hint = hint;
  }
}
// Any other error is a bug in Exhibit. A page shows it in the same way as a mistake in the program.
export function asFault(e) {
  if (e instanceof Fault) return e;
  console.error(e);
  return Object.assign(new Fault("Exhibit crashed. This is a bug in Exhibit, not in your program.", [0, 0], `(${e.name}: ${e.message})`), { bug: true });
}

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const OPS = [
  "...", "..", "=>", "==", "!=", "<=", ">=", "++", "+=", "-=", "->",
  "+", "-", "*", "/", "^", "=", "<", ">", "(", ")", "[", "]", "{", "}",
  ",", ":", ";", ".", "|", "?", "·", "×", "≤", "≥", "≠", "√", "∇", "−", "÷", "°", "%",
];
const STARTS = new Map(OPS.map((o) => [o[0], OPS.filter((x) => x[0] === o[0])]));
const SAME = { "≤": "<=", "≥": ">=", "≠": "!=", "−": "-", "÷": "/" };
const NUM = /(?:\d[\d_]*(?:\.\d[\d_]*)?|\.\d+)(?:e[+-]?\d+)?/y;
const NAME = /[\p{L}_][\p{L}\p{Nd}_]*'{0,2}/uy;
const COLOR = /#[\p{L}\d]+/uy;
const BLANK = /[ \t]*/y;
export const WORDS = new Set(
  "keep when stop again flow film for in by if then else and or not mod".split(" "),
);

// Words that mean something only where a film uses them: scene "One", circle(1) on "two", dots every 0.1s, pause 1s,
// pictures by pop, say "k" as "killed" until 42%.
// Elsewhere they are ordinary names. next and end are two of them after until: circle(1) until next.
export const staged = (t, next, prev) => t.k === "name" && ((!!next && !next.nl && (next.k === "str" ? ["scene", "on", "until", "after", "say"].includes(t.v) || (t.v === "as" && prev?.k === "str") : next.k === "num" ? ["after", "every", "pause"].includes(t.v) || (["until", "from"].includes(t.v) && prev?.k === "str") : t.v === "until" ? ["next", "end", "after"].includes(next.v) : t.v === "pictures" && ["by", "until"].includes(next.v))) || (["next", "end"].includes(t.v) && !t.nl && prev?.v === "until"));

const digit = (c) => c >= 48 && c <= 57,
  letter = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 95;
// A program is read several times: to compile it, to compare it with the one before, and to color it. So the tokens of the
// last text are kept, and nobody may change the list.
let last = null;
export function lex(src) {
  if (last?.src !== src) last = { src, tokens: tokens(src) };
  return last.tokens;
}
function tokens(src) {
  const out = [];
  let i = 0,
    line = 1,
    start = 0,
    fresh = true,
    gap = true,
    lit = 0;
  const push = (k, v, e, n, lit) => {
    out.push({ k, v, s: i, e, nl: fresh, sp: gap, line, col: i - start, n, lit });
    i = e;
    fresh = gap = false;
  };
  const match = (re) => ((re.lastIndex = i), re.exec(src)),
    // How far the line that begins at j is indented
    blank = (j) => ((BLANK.lastIndex = j), BLANK.exec(src)[0].length);
  while (i < src.length) {
    const c = src[i],
      code = src.charCodeAt(i);
    let m;
    if (code === 10) {
      i++;
      line++;
      start = i;
      fresh = gap = true;
    } else if (code === 32 || code === 9 || code === 13) {
      i++;
      gap = true;
    } else if (letter(code)) {
      // Most names have only these letters. The pattern is for all others.
      let e = i + 1;
      while (letter(src.charCodeAt(e)) || digit(src.charCodeAt(e))) e++;
      if (src.charCodeAt(e) > 127) e = i + match(NAME)[0].length;
      else for (let n = 0; n < 2 && src[e] === "'"; n++) e++;
      const name = src.slice(i, e);
      push(WORDS.has(name) ? "word" : "name", name, e);
    } else if (c === "-" && src[i + 1] === "-") {
      i = src.indexOf("\n", i);
      if (i < 0) i = src.length;
    } else if ((digit(code) || (c === "." && digit(src.charCodeAt(i + 1)))) && (m = match(NUM))) push("num", m[0], i + m[0].length, Number(m[0].replaceAll("_", "")), lit++);
    else if (SUP.includes(c) || c === "⁻") {
      let e = i,
        t = "";
      while (e < src.length && (SUP.includes(src[e]) || src[e] === "⁻")) {
        t += src[e] === "⁻" ? "-" : SUP.indexOf(src[e]);
        e++;
      }
      push("sup", src.slice(i, e), e, Number(t));
    } else if (code > 127 && (m = match(NAME))) push("name", m[0], i + m[0].length);
    else if (c === "#" && (m = match(COLOR))) push("color", m[0].slice(1), i + m[0].length);
    else if (c === '"') {
      const from = i,
        level = blank(start);
      let e = i + 1,
        depth = 0,
        ends = 0; // the end of its first line
      while (e < src.length && (src[e] !== '"' || depth)) {
        if (src[e] === "\n") {
          ends ||= e;
          // The text goes on in the next line if that is indented more than the one in which it began.
          const more = blank(e + 1);
          if (more <= level || src[e + 1 + more] === "\n") break;
          e += more;
        } else if (src[e] === "\\") e++;
        else if (src[e] === "{") depth++;
        else if (src[e] === "}") depth = Math.max(0, depth - 1);
        e++;
      }
      if (src[e] !== '"') throw new Fault("This text has no closing quote.", [i, ends || e], 'Close it with a double quote, like "this". If it goes on in the next line, indent that line more.');
      push("str", src.slice(i + 1, e), e + 1);
      for (let j = from; (j = src.indexOf("\n", j) + 1) && j <= i; ) line++, (start = j);
    } else {
      const op = STARTS.get(c)?.find((o) => src.startsWith(o, i));
      if (!op) throw new Fault(`Unexpected character “${c}”.`, [i, i + 1], SIGNS[c]);
      push("op", SAME[op] || op, i + op.length);
    }
  }
  push("eof", "", i);
  return out;
}

// The same for a text that is still being typed. Text that can't be read is skipped, and the rest keeps
// its position.
export function glean(src) {
  let text = src;
  for (;;) {
    try {
      return lex(text);
    } catch (e) {
      if (!e.span) throw e;
      const [a, b] = [e.span[0], Math.max(e.span[1], e.span[0] + 1)];
      text = text.slice(0, a) + text.slice(a, b).replace(/[^\n]/g, " ") + text.slice(b);
    }
  }
}

// Writes new numbers into a program. A number that becomes negative is combined with the sign before it:
// 3 - 2 becomes 3 + 1, because 3 --1 would be a comment.
export function retype(src, numbers) {
  const T = lex(src);
  for (let i = T.length - 1; i >= 0; i--) {
    const t = T[i];
    if (t.k !== "num" || !numbers.has(t.lit)) continue;
    let text = String(numbers.get(t.lit)),
      from = t.s;
    if (text[0] === "-") {
      const before = T[i - 1],
        op = before?.k === "op" ? before.v : "",
        joins = (op === "-" || op === "+") && !leads(T[i - 2]);
      const rest = text.slice(1);
      if (joins) (text = (op === "-" ? "+" : "-") + src.slice(before.e, t.s) + rest), (from = before.s);
      else if (op === "-") (text = rest), (from = before.s);
      else if (T[i + 1].k === "sup" || (T[i + 1].k === "op" && ["^", ".", "["].includes(T[i + 1].v))) text = `(${text})`;
    }
    src = src.slice(0, from) + text + src.slice(t.e);
  }
  return src;
}
// After one of these, a minus belongs to the number behind it.
const leads = (t) => !t || t.k === "word" || (t.k === "op" && ![")", "]", "}", "|", "°", "%", "?"].includes(t.v));

// Two programs have the same shape if they differ only in the numbers in them. A running program can take
// the new numbers without being compiled again. Zero is treated separately because it fits any unit.
export function shape(tokens) {
  return tokens
    .map((t) => (t.k === "num" ? (t.n === 0 ? "0" : "#") : t.v) + (t.nl ? "\n" : t.sp ? " " : ""))
    .join("");
}
