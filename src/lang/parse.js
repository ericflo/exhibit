// Turns tokens into a tree. Nodes are plain objects: { k: kind, s, e: span, id, ... }.
import { Fault, lex } from "./lex.js";
import { OPENERS } from "./habits.js";
import { UNITS } from "./types.js";

const LEVEL = {
  or: 2, and: 3,
  "==": 5, "!=": 5, "<": 5, ">": 5, "<=": 5, ">=": 5,
  "..": 6,
  "++": 7,
  "+": 8, "-": 8,
  "*": 9, "/": 9, "·": 9, "×": 9, mod: 9,
};
const COMPARE = new Set(["==", "!=", "<", ">", "<=", ">="]);
const TIGHT = 11;

export function parse(src, base = 0, ids = { n: 0, lits: [] }) {
  const T = lex(src);
  let i = 0,
    bars = 0,
    flowing = 0;
  const at = (v) => T[i].v === v && T[i].k !== "str" && T[i].k !== "color";
  const is = (k) => T[i].k === k;
  const next = () => T[i++];
  const prev = () => T[i - 1];
  const span = (s, e) => [base + s, base + e];
  const node = (k, s, more) => ({ k, id: ids.n++, s: base + s, e: base + (prev()?.e ?? s), ...more });
  function bad(msg, hint, t = T[i]) {
    throw new Fault(msg, span(t.s, Math.max(t.e, t.s + 1)), hint);
  }
  // The last bracket that was opened and not closed.
  function unclosed() {
    const open = [];
    for (let j = 0; T[j].k !== "eof"; j++) {
      if (T[j].k !== "op") continue;
      if ("([{".includes(T[j].v)) open.push(T[j]);
      else if (")]}".includes(T[j].v)) open.pop();
    }
    return open.at(-1);
  }
  function need(v, why) {
    const t = !at(v) && is("eof") && unclosed();
    if (t) bad(`This “${t.v}” is never closed.`, `Add a “${{ "(": ")", "[": "]", "{": "}" }[t.v]}” where it should end.`, t);
    const o = !at(v) && v === "," && T[i].nl && unclosed();
    if (o) bad(`This “${o.v}” is never closed.`, `Add a “${{ "(": ")", "[": "]", "{": "}" }[o.v]}” where it should end.`, o);
    if (!at(v) && at("->")) bad("A function is written with “=>”.", "Like this: x => x²");
    if (!at(v))
      bad(is("eof") ? `The program ends where “${v}” was expected.` : `Expected “${v}” here${why ? " " + why : ""}, but found “${T[i].v}”.`);
    return next();
  }
  function name(what = "a name") {
    if (!is("name")) bad(`Expected ${what} here, but found “${T[i].v || "the end"}”.`);
    return next().v;
  }
  // The index after the bracket that closes the one at j.
  function close(j) {
    let d = 0;
    for (; T[j].k !== "eof"; j++) {
      if (T[j].k !== "op") continue;
      if ("([{".includes(T[j].v)) d++;
      else if (")]}".includes(T[j].v) && --d === 0) return j + 1;
    }
    return -1;
  }
  const opAt = (j, v) => T[j]?.k === "op" && T[j].v === v;

  // ---- blocks: definitions, claims and unnamed values ----
  function items(end) {
    const body = { defs: [], shown: [], keeps: [], whens: [] };
    while (!is("eof") && !(end && at(end))) {
      if (at(";")) {
        next();
        continue;
      }
      item(body);
      if (!is("eof") && !(end && at(end)) && !at(";") && !T[i].nl) {
        const t = T[i];
        const first = prev().k === "name" && prev().nl !== false && OPENERS[prev().v];
        if (first) bad(...first, prev());
        if (t.v === "%") bad("“%” doesn’t mean anything here.", "For a remainder, write 7 mod 2. For seven percent, write 0.07.");
        if (t.v === "=>") bad("“=>” makes a function without a name.", "To name one, write f(x) = x².");
        if (t.v === ":" && T[i + 1].v === "=") bad("One “=” is enough.", "Write it as x = 3.");
        if (t.v === "=") bad("There is no name to the left of this “=”.", "Write a name before it, like x = 3 or f(x) = x².");
        bad(`Unexpected “${t.v}”.`, "Start a new line, or join two values with an operator.");
      }
    }
    return body;
  }
  function block() {
    const s = need("{").s;
    const keep = bars;
    bars = 0;
    const body = items("}");
    bars = keep;
    need("}");
    return node("block", s, body);
  }
  function defines() {
    const t = T[i];
    let j;
    if (t.k === "name") {
      j = i + 1;
      if (opAt(j, "(") && !T[j].sp) {
        j = close(j);
        if (j < 0) return false;
        if (opAt(j, "?")) j++;
      }
    } else if (opAt(i, "(") || opAt(i, "[")) {
      j = close(i);
      if (j < 0) return false;
    } else return false;
    return opAt(j, "=");
  }
  // "stop x" ends a flow with the answer x. "stop" on its own leaves it where it is.
  function stopped() {
    const t = next();
    const x = T[i];
    return x.nl || x.k === "eof" || (x.k === "op" && ["}", ";", ","].includes(x.v)) ? node("halt", t.s) : expr();
  }
  // "again" puts a flow back at its start. "restart" is accepted as well.
  function again_() {
    if (at("again")) return next();
    const t = T[i];
    if (t.k === "name" && ["restart", "reset", "repeat", "loop"].includes(t.v) && !["=", "+=", "-="].some((v) => opAt(i + 1, v))) bad(`Here “${t.v}” is called again.`, "Like: when y < 0 => again");
    return null;
  }
  // What an event does to a value: x = 1, x += 1 or x -= 1.
  function change(id) {
    if (at("+=") || at("-=")) return next().v;
    if ((at("*") || at("/")) && opAt(i + 1, "=")) bad(`There is no “${T[i].v}=”.`, `Write ${id} = ${T[i].v === "*" ? `2${id}` : `${id} / 2`}, for example.`);
    return need("=").v;
  }
  function item(body) {
    const t = T[i];
    if (t.k === "word" && opAt(i + 1, "=")) bad(`“${t.v}” is one of Exhibit’s own words, so nothing else can be called that.`, `Pick another name, like my${t.v[0].toUpperCase() + t.v.slice(1)}.`);
    if (at("keep")) {
      next();
      let a = expr(),
        loop = null;
      if (a.k === "for" && !a.paren && !a.wide) (loop = a), (a = a.body);
      const note = at(",") ? (next(), text()) : null;
      if (!loop && at("for") && !T[i].nl) loop = loops();
      if (loop && flowing) bad("Inside a flow, a claim is about the flow itself and can’t be in a loop.", "Say what stays the same: keep y'² / 2 + 9.8y", t);
      const keep = node("keep", t.s, { a, note });
      // keep a == b for k in 1..9 is a claim about each k.
      if (loop) body.shown.push(node("for", t.s, { clauses: loop.clauses, test: loop.test, body: node("block", t.s, { defs: [], shown: [], keeps: [keep], whens: [] }), wide: true }));
      else body.keeps.push(keep);
    } else if (at("when")) {
      if (!flowing) bad("“when” watches a flow, so it belongs inside one.", "Move it into the braces of a flow.");
      next();
      const a = expr(1);
      need("=>", "between the condition and what happens");
      if (at("{")) {
        // Several assignments at once. Flowing names are changed, and other names are only definitions.
        next();
        const set = [];
        let stop = null,
          again = false;
        while (!at("}")) {
          if (is("eof")) bad("This block never ends.", "Close it with }.");
          const s = T[i].s;
          if (at("stop")) stop = stopped();
          else if (again_()) again = true;
          else {
            const id = name("“stop”, or the name of something that flows"),
              op = change(id);
            set.push(node("set", s, { name: id, op, a: expr() }));
          }
          if (at(";") || at(",")) next();
        }
        if (stop && again) bad("It can stop or begin again, but not both.");
        next();
        body.whens.push(node("when", t.s, { a, set, stop, again, block: true }));
      } else if (at("stop")) {
        body.whens.push(node("when", t.s, { a, stop: stopped() }));
      } else {
        const set = [];
        let again = false;
        do {
          if (again_()) {
            again = true;
            continue;
          }
          const s = T[i].s,
            id = name("the name of something that flows"),
            op = change(id);
          set.push(node("set", s, { name: id, op, a: expr() }));
        } while (at(",") && next());
        body.whens.push(node("when", t.s, { a, set, again }));
      }
    } else if (defines()) {
      if (t.k !== "name") {
        const p = pattern();
        need("=");
        body.defs.push(node("def", t.s, { pattern: p, a: expr() }));
        return;
      }
      const id = next().v;
      const nameSpan = span(t.s, t.e);
      let params = null,
        why = false;
      if (at("(")) {
        params = [];
        next();
        while (!at(")")) {
          params.push(pattern());
          if (!at(")")) need(",");
        }
        next();
        if (at("?")) {
          next();
          why = true;
        }
      }
      need("=");
      body.defs.push(node("def", t.s, { name: why ? id + "?" : id, nameSpan, params, why, a: expr() }));
    } else body.shown.push(expr());
  }
  function pattern() {
    const t = T[i];
    if (at("[") || at("(")) {
      const end = next().v === "[" ? "]" : ")";
      const list = [];
      let rest = null,
        before = 0; // how many items come before the rest
      while (!at(end)) {
        if (at("...")) {
          if (end === ")") bad("Only a list has a rest.", "A point is taken apart like (x, y).");
          if (rest) bad(`The rest of this list is already called ${rest}.`, "A pattern can have one “...”.");
          next();
          rest = name();
          before = list.length;
        } else list.push(pattern());
        if (!at(end)) need(",");
      }
      next();
      return node(end === "]" ? "plist" : "ptuple", t.s, { list, rest, before });
    }
    if (is("num") || at("-")) {
      const a = expr(TIGHT - 1);
      return node("pnum", t.s, { a });
    }
    if (is("str")) return node("pstr", t.s, { text: next().v });
    return node("pname", t.s, { name: name("the name of an input") });
  }

  // ---- expressions ----
  function expr(level = 0) {
    let left = unary(level);
    for (;;) {
      const t = T[i];
      if (t.k === "eof" || t.k === "str" || t.k === "color") break;
      if (t.v === "for" && level <= 1 && !(t.nl && !bracketed())) {
        const s = left.s - base;
        next();
        const { clauses, test } = clausesOf();
        // f(a, b) for a in xs for b in ys: nested loops with one flat list as the result.
        if (left.k === "for" && !left.paren) {
          const both = left.test && test ? node("bin", s, { op: "and", a: left.test, b: test }) : left.test || test;
          left = node("for", s, { clauses: [...left.clauses, ...clauses], test: both, body: left.body });
        } else left = node("for", s, { clauses, test, body: left });
        continue;
      }
      const p = t.k === "name" ? 0 : LEVEL[t.v];
      if (!p || p <= level) break;
      const s = left.s - base;
      next();
      if (t.v === "..") {
        // "0.." has no end.
        const x = T[i];
        const open = x.nl || x.k === "eof" || x.k === "word" || (x.k === "op" && [")", "]", "}", ",", ";"].includes(x.v));
        const stops = open ? [left] : [left, expr(p)];
        while (!open && at("..")) next(), stops.push(expr(p));
        let by = null,
          time = null;
        if (at("by")) next(), (by = expr(p));
        if (at("in")) next(), (time = expr(p));
        // In a film, a range can wait for a word: 4..10 on "ten".
        let cue = null;
        if (T[i].k === "name" && T[i].v === "on" && T[i + 1].k === "str") next(), (cue = { text: next().v, span: span(prev().s, prev().e) });
        // In 1..9 in 3s #red the color belongs to the range and not to the time.
        const last = time ?? by,
          color = last?.k === "tint" && !last.paren && !cue && last;
        if (color) time ? (time = color.a) : (by = color.a);
        left = node("range", s, { stops, by, time, open, cue, op: span(t.s, t.e) });
        if (color) (left.e = color.a.e), (left = { ...color, a: left, s: left.s });
      } else if (COMPARE.has(t.v)) {
        const chain = [left],
          ops = [t.v];
        chain.push(expr(p));
        while (COMPARE.has(T[i].v) && T[i].k === "op") ops.push(next().v), chain.push(expr(p));
        left = node("compare", s, { chain, ops });
      } else {
        const b = expr(p);
        left = whole(b, (b) => node("bin", s, { op: t.v, a: left, b, at: span(t.s, t.e) }), t.v);
      }
    }
    return left;
  }
  // The color at the end of n * (n - 1) / 2 #blue belongs to the whole expression and not to the 2. The question
  // mark in 100 * f(3)? is also about the whole expression.
  function whole(last, make, op = "*") {
    if (!["tint", "why"].includes(last.k) || last.paren || !["+", "-", "*", "/", "·", "×", "mod"].includes(op)) return make(last);
    const a = whole(last.a, make, op);
    a.e = last.a.e;
    return { ...last, a, s: a.s };
  }
  let depth = 0;
  const bracketed = () => depth > 0;
  function clausesOf() {
    const clauses = [];
    do {
      const p = pattern();
      if (!at("in")) bad(`Expected “in” here, but found “${T[i].v}”.`, "Write it like this: for x in 1..9");
      next();
      clauses.push({ pattern: p, over: expr(1.5) }); // 1.5: a second “for” belongs to the outer loop
    } while (at(",") && T[i + 1]?.k !== "eof" && forward() && next());
    let test = null;
    // An "if" on the next line begins a new picture, except inside brackets.
    if (at("if") && (!T[i].nl || bracketed())) next(), (test = expr(1.5));
    return { clauses, test };
  }
  // for a in xs for b in ys: nested loops.
  function loops() {
    const { s } = T[i];
    let clauses = [],
      test = null;
    while (at("for")) {
      next();
      const more = clausesOf();
      clauses = [...clauses, ...more.clauses];
      test = test && more.test ? node("bin", s, { op: "and", a: test, b: more.test }) : test || more.test;
    }
    return { clauses, test };
  }
  // In "f(x) for x in xs, y in ys" the comma continues the loop. In "f(a for a in b, c)" it doesn't.
  function forward() {
    let j = i + 1;
    if (T[j].k === "op" && "([".includes(T[j].v)) j = close(j) - 1;
    return j > 0 && T[j + 1]?.v === "in";
  }
  function unary(level) {
    const t = T[i];
    if (at("-")) {
      next();
      return whole(expr(LEVEL["*"]), (a) => node("neg", t.s, { a }));
    }
    if (at("not")) {
      next();
      return node("not", t.s, { a: expr(4) });
    }
    if (at("√")) {
      next();
      const x = postfix(primary());
      if (x.tight && x.b.k === "sqrt" && !x.paren) bad("This could mean √2 · √3 or √(2√3).", "Write the one that you mean.", { s: t.s, e: prev().e });
      return whole(x, (a) => node("sqrt", t.s, { a }));
    }
    if (t.k === "op" && COMPARE.has(t.v)) {
      next();
      return node("section", t.s, { op: t.v, a: expr(LEVEL[t.v]) });
    }
    if (level <= 0) {
      if (is("name") && opAt(i + 1, "=>")) return lambda();
      if (at("(")) {
        const j = close(i);
        if (j > 0 && opAt(j, "=>")) return lambda();
      }
    }
    return postfix(primary());
  }
  function lambda() {
    const s = T[i].s;
    let params;
    if (at("(")) {
      params = [];
      next();
      while (!at(")")) {
        params.push(pattern());
        if (!at(")")) need(",");
      }
      next();
    } else params = [pattern()];
    need("=>");
    return node("lambda", s, { params, body: expr() });
  }
  function args() {
    need("(");
    depth++;
    const keep = bars;
    bars = 0;
    const list = [];
    while (!at(")")) {
      const label = is("name") && opAt(i + 1, ":") ? next().v : null;
      if (label) next();
      list.push({ name: label, a: expr() });
      if (!at(")")) need(",", "between inputs");
    }
    next();
    bars = keep;
    depth--;
    return list;
  }
  function power(a) {
    // Superscripts and ^ bind tighter than multiplication by juxtaposition: 2x² is 2(x²).
    for (;;) {
      if (is("sup") && !T[i].nl) {
        const n = next().n;
        a = node("pow", a.s - base, { a, n });
      } else if (at("^")) {
        next();
        // 2^3^2 is 2^(3^2), as in mathematics.
        const neg = at("-") && next();
        let b = power(postfix(primary(), true));
        if (neg) b = node("neg", neg.s, { a: b });
        a = node("pow", a.s - base, { a, b });
      } else return a;
    }
  }
  function postfix(a, noPower, noTint) {
    for (;;) {
      const t = T[i];
      if (t.nl && !at(".")) break;
      if (at("(") && !t.sp && a.k !== "num") a = node("call", a.s - base, { fn: a, args: args() });
      else if (at("[") && !t.sp && a.k !== "num") {
        next();
        depth++;
        const b = expr();
        need("]");
        depth--;
        a = node("index", a.s - base, { a, b });
      } else if (at(".") && T[i + 1]?.k === "name") {
        next();
        const nt = T[i];
        const id = name();
        const call = at("(") && !T[i].sp && !T[i].nl ? args() : null;
        a = node("dot", a.s - base, { a, name: id, args: call, nameSpan: span(nt.s, nt.e) });
      } else if (at("?") && !t.sp) {
        next();
        a = node("why", a.s - base, { a });
      } else if (t.k === "color") {
        if (noTint) break;
        next();
        const c = node("color", t.s, { name: t.v });
        if (at("..") && T[i + 1].k === "color") {
          const op = T[i],
            stops = [c];
          while (at("..") && T[i + 1].k === "color") next(), stops.push(node("color", next().s, { name: prev().v }));
          let time = null;
          if (at("in")) next(), (time = expr(LEVEL[".."]));
          a = node("tint", a.s - base, { a, by: node("range", t.s, { stops, by: null, time, op: span(op.s, op.e) }) });
        } else a = node("tint", a.s - base, { a, color: t.v, colorSpan: span(t.s, t.e) });
      } else if (!noPower && (t.k === "sup" || at("^"))) a = power(a);
      else if (a.k === "num" && beside(t)) {
        // 3x, 2(a + b), 18min, 60|p − s|, 45°
        const root = at("√") && next();
        const c = at("°") || at("%") ? node("name", next().s, { name: prev().v }) : postfix(primary(), false, true);
        const b = root ? node("sqrt", root.s, { a: c }) : c,
          n = a;
        a = whole(b, (b) => node("bin", n.s - base, { op: "*", a: n, b, tight: true }));
        // 9.8m/s² and 5kg·m²: units with no space between them are part of the number.
        if (unitish(b))
          while ((at("/") || at("·")) && !T[i].sp && !T[i].nl && T[i + 1]?.k === "name" && !T[i + 1].sp && UNITS[T[i + 1].v]) {
            const o = next();
            const u = primary();
            u.unit = true;
            a = node("bin", a.s - base, { op: o.v === "/" ? "/" : "*", a, b: is("sup") || at("^") ? power(u) : u, tight: true });
          }
        if (T[i].k === "color" && !T[i].nl) continue;
        break;
      } else break;
    }
    return a;
  }
  const unitish = (n) => (n.k === "name" && !!UNITS[n.name]) || (n.k === "pow" && unitish(n.a));
  function beside(t) {
    if (t.sp) return false;
    return t.k === "name" || at("(") || at("√") || at("°") || at("%") || (at("|") && !bars) || at("∇");
  }
  function text() {
    const t = T[i];
    if (!is("str")) bad("Expected text in double quotes here.");
    next();
    const parts = [];
    let buf = "",
      j = 0;
    const raw = t.v;
    while (j < raw.length) {
      if (raw[j] === "\\") {
        if (raw[j + 1] === "n") bad("A text is one line, so it can’t contain \\n.", 'Write the second line as a text of its own below this one, or use column(["one", "two"]).', { s: t.s + 1 + j, e: t.s + 3 + j });
        buf += raw[j + 1] ?? "";
        j += 2;
      } else if (raw[j] === "{") {
        let d = 1,
          e = j + 1;
        while (e < raw.length && d) (d += raw[e] === "{" ? 1 : raw[e] === "}" ? -1 : 0), e++;
        if (d) bad("This { in the text is never closed.", 'Write "\\{" for a plain brace.', t);
        if (buf) parts.push(buf), (buf = "");
        const inner = parse(raw.slice(j + 1, e - 1), base + t.s + 1 + j + 1, ids);
        if (inner.shown.length !== 1 || inner.defs.length) bad("Put one value inside the braces.", null, t);
        parts.push(inner.shown[0]);
        j = e;
      } else buf += raw[j++];
    }
    if (buf || !parts.length) parts.push(buf);
    return node("text", t.s, { parts, raw });
  }
  function primary() {
    const t = T[i];
    if (is("num")) {
      next();
      return node("num", t.s, { n: t.n, lit: ids.lits.push(t.n) - 1, raw: t.v });
    }
    if (is("str")) return text();
    if (is("color")) {
      next();
      return node("color", t.s, { name: t.v });
    }
    if (is("name")) {
      next();
      return node("name", t.s, { name: t.v });
    }
    if (at("(")) {
      next();
      depth++;
      const keep = bars;
      bars = 0;
      const list = [];
      let comma = false;
      while (!at(")")) {
        const label = is("name") && opAt(i + 1, ":") ? next() : null;
        if (label) next();
        list.push({ name: label?.v ?? null, a: expr() });
        if (!at(")")) need(","), (comma = true);
      }
      next();
      bars = keep;
      depth--;
      if (!list.length) bad("There’s nothing inside these parentheses.", null, t);
      if (list.length === 1 && !comma && !list[0].name) {
        const inner = list[0].a;
        return { ...inner, paren: true, s: base + t.s, e: base + prev().e };
      }
      const named = list.filter((x) => x.name).length;
      if (named && named < list.length) bad("Name all of these, or none of them.", null, t);
      return node(named ? "record" : "tuple", t.s, { fields: list });
    }
    if (at("[")) {
      next();
      depth++;
      const list = [];
      while (!at("]")) {
        const spread = at("...") && next();
        const a = expr();
        list.push(spread ? node("spread", spread.s, { a }) : a);
        if (!at("]")) need(",", "between the items");
      }
      next();
      depth--;
      return node("list", t.s, { list });
    }
    if (at("{")) return block();
    if (at("|")) {
      if (bars) bad("Put parentheses around a length inside a length.");
      next();
      bars++;
      const a = expr();
      need("|", "to close the length");
      bars--;
      return node("norm", t.s, { a });
    }
    if (at("∇")) {
      next();
      const f = primary();
      return node("grad", t.s, { a: f });
    }
    if (at(".") && T[i + 1]?.k === "name") {
      next();
      return node("getter", t.s, { name: name() });
    }
    if (at("if")) {
      next();
      const test = expr();
      let yes, no;
      if (at("then")) next(), (yes = expr());
      else yes = block();
      if (!at("else")) bad("Every “if” needs an “else”.", "An expression always has a value, whichever way the question goes.");
      next();
      no = expr(1.5); // in "if … else b for x in xs" the loop is around the whole choice
      return node("if", t.s, { test, yes, no });
    }
    if (at("for")) {
      const { clauses, test } = loops();
      return node("for", t.s, { clauses, test, body: block(), wide: true });
    }
    if (at("flow")) {
      next();
      const from = postfix(primary());
      flowing++;
      const body = block();
      flowing--;
      return node("flow", t.s, { from, body });
    }
    if (at("film")) {
      next();
      const s = need("{").s;
      const shots = [];
      const defs = [];
      while (!at("}")) {
        if (is("eof")) bad("This film never ends.", "Close it with }.");
        // Text on its own is narration. "words".above(it) is drawn.
        const drawn = (T[i + 1].v === "." && !T[i + 1].nl) || T[i + 1].k === "color";
        if (is("str") && !drawn) {
          const say = text();
          shots.push({ say, shown: [], s: say.s });
        } else if (defines()) {
          const b = { defs: [], shown: [], keeps: [], whens: [] };
          item(b);
          defs.push(...b.defs);
        } else {
          if (!shots.length) bad("A film starts with words.", 'Put a line of narration first, in "double quotes".');
          shots.at(-1).shown.push(expr());
        }
        if (at(";")) next();
      }
      next();
      return node("film", t.s, { shots, defs, open: s });
    }
    if (is("eof")) bad("The program ends in the middle of a thought.", null, { ...t, s: Math.max(0, t.s - 1) });
    if (t.v === "/" && prev()?.v === "/") bad("Comments start with two dashes.", "Like this: -- a note", prev());
    return bad(`Unexpected “${t.v}”.`);
  }

  const body = items(null);
  return node("block", 0, { ...body, root: base === 0 });
}
