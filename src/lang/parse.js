// Turns tokens into a tree. Nodes are plain objects: { k: kind, s, e: span, id, ... }.
import { Fault, lex } from "./lex.js";
import { curly, wordsOf } from "./captions.js";
import { OPENERS } from "./habits.js";
import { STD } from "./std.js";
import { UNITS } from "./types.js";

const LEVEL = {
  or: 2, and: 3,
  "==": 5, "!=": 5, "<": 5, ">": 5, "<=": 5, ">=": 5,
  "..": 6,
  "++": 7,
  "+": 8, "-": 8,
  "*": 9, "/": 9, "·": 9, "×": 9, mod: 9,
};
// The library's ways for a picture to come and go, which can stand after "by"
export const MOTIONS = new Set(["cut", "draw", "fade", "grow", "land", "pop", "rise", "scale", "slide", "wipe"]);
// An input like y in drop(p, y = 3..0) = p.at(0, y). In a film, circle(1) by drop goes through this range while it comes in.
export const ranged = ({ init }) => init?.k === "range" && !init.open && !init.cue && !init.wait;
const COMPARE = new Set(["==", "!=", "<", ">", "<=", ">="]);
const TIGHT = 11;
// The names that a definition, a loop or an input gives: (x, y) = p has two.
export const named = (p) => (!p ? [] : Array.isArray(p) ? p.flatMap(named) : [...(p.k === "pname" ? [p.name] : []), ...named(p.list), ...(p.rest ? [p.rest] : [])]);
const namesOf = (d) => (d.pattern ? named(d.pattern) : [d.name]);

// A number as a model for others, as in "{x as 1,000.0}"
const FORM = /^\+?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?%?$|^\d+(?::\d\d){1,2}$/;
// said: what the name said stands for, if this is the code in the braces of a text in a film
export function parse(src, base = 0, ids = { n: 0, lits: [] }, said = null) {
  const T = [...lex(src)]; // brace adds to it
  let i = 0,
    far = 0, // the end of what has been read
    bars = 0,
    flowing = 0,
    margin = 0, // the column in which this item begins
    heading = false; // in what stands before a { that belongs to an if, a loop, a scene or a flow
  const at = (v) => T[i].v === v && T[i].k !== "str" && T[i].k !== "color";
  const is = (k) => T[i].k === k;
  const next = () => ((far = Math.max(far, T[i].e)), T[i++]);
  const prev = () => T[i - 1];
  const span = (s, e) => [base + s, base + e];
  // Ends where its last part does. That isn't always the last one that was read: see gather.
  const node = (k, s, more = {}) => {
    let e = base + (prev()?.e ?? s);
    for (const x of [more.a, more.body, more.yes, ...(more.args ?? []).map((x) => x.a)]) if (x?.e > e) e = x.e;
    return { k, id: ids.n++, s: base + s, e, ...more };
  };
  function bad(msg, hint, t = T[i]) {
    throw new Fault(msg, span(t.s, Math.max(t.e, t.s + 1)), hint);
  }
  // The last bracket that was opened and not closed.
  function unclosed() {
    const open = [];
    for (let j = 0; T[j].k !== "eof"; j++) {
      if (T[j].k !== "op" || T[j].unseen) continue;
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
    if (!at(v)) foreign();
    if (!at(v))
      bad(is("eof") || T[i].unseen ? `The ${is("eof") ? "program" : "line"} ends where “${v}” was expected.` : `Expected “${v}” here${why ? " " + why : ""}, but found “${T[i].v}”.`, null, T[i].unseen ? prev() : T[i]);
    return next();
  }
  function name(what = "a name") {
    if (!is("name")) bad(`Expected ${what} here, but found “${(!T[i].unseen && T[i].v) || "the end"}”.`);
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
  // Signs that would stand here in other languages
  function foreign() {
    if (at("->") || prev()?.v === "lambda") bad("A function without a name is written with “=>”.", "Like this: x => x²", at("->") ? T[i] : prev());
    if (!at(":")) return;
    let j = i;
    while (j && !T[j].nl) j--;
    const { k, v } = T[j],
      after = T[i + 1];
    if (k === "name" && opAt(j + 1, "(") && close(j + 1) === i && !STD[v]) bad("A function is written with “=”.", `Like this: ${v}(x) = x²`);
    if (after.nl || after.unseen || after.k === "eof") bad("There’s no colon at the end of a line.", "The lines below belong to this one if they are indented more.");
  }
  // Whether there is an operator between two values at the end of a line, so that the next line goes on with it
  const wants = (j) => ["op", "word"].includes(T[j]?.k) && T[j].v !== ".." && !!LEVEL[T[j].v];

  // ---- lines that are indented ----
  // What can stand in braces can also stand in the lines below, if they are indented more:
  //   row(24)
  //     circle(9)
  //     square(9)
  const deeper = () => T[i].nl && !is("eof") && !bracketed() && T[i].col > margin;
  // Puts braces around the lines that begin at from. Everything else only knows blocks with braces. to: where they belong
  function brace(from = i, to = from) {
    const { col } = T[from],
      put = (j, v) => T.splice(j, 0, { ...T[j - 1], k: "op", v, s: T[j - 1].e, nl: false, sp: true, unseen: true });
    let j = from;
    for (let deep = 0; T[j].k !== "eof"; j++) {
      const { k, v, nl } = T[j];
      if (nl && !deep && T[j].col < col) break;
      if (k === "op") deep += "([{".includes(v) ? 1 : ")]}".includes(v) ? -1 : 0;
      if (deep < 0) break;
    }
    if (T[j].nl && T[j].col > margin && begins(j)) bad("No line above this one that it could go with begins in the same column.", "Lines that belong together begin in the same column.", T[j]);
    put(j, "}");
    put(from, "{");
    if (to < from) T.splice(to, 0, ...T.splice(from, j + 2 - from));
  }
  // What stands behind the first function of a line is about all of the lines below it, so they are read as if they stood
  // in front of that:
  //   column(20).at(0, 300) #blue
  //     circle(9)
  // is column(20) { circle(9) }.at(0, 300) #blue. to: where that is. name: what the function is called, if no dot is before it
  function gather(to, name) {
    if (!opAt(to, ".") && T[to].k !== "color" && !["by", "on", "after", "until", "every", "for", "if", ")", ","].includes(T[to].v)) return;
    const open = depth;
    depth = 0; // for the lines below, which are in no brackets
    for (let j = to, deep = open; T[j].k !== "eof"; j++) {
      const { k, v, nl, col } = T[j];
      if (!deep && nl && begins(j)) {
        if (col > margin && !(name && valued(name))) brace(j, to);
        break;
      }
      if (!deep && (["then", "else"].includes(v) || (k === "op" && ["=", "=>", ";", ",", ")", "]", "}"].includes(v)))) break;
      if (k === "op") deep += "([{".includes(v) ? 1 : ")]}".includes(v) ? -1 : 0;
    }
    depth = open;
  }
  // Whether the lines below a function can be its input number k, if it has been given so many others. A block can have a
  // function of its own that is called like one of the library.
  function holds(name, given, k = 0) {
    const { params } = STD[name] ?? {};
    return made().get(name)?.all > given || (params?.length > given && ["pic", "list", "look"].includes(params[k].kind));
  }
  // Whether a name that stands for no function of the program is a value here, so that it isn't the library's function with
  // this name either. It has one at the top of the program, or in the definition or film that token i is in, where it can also
  // be an input or what a loop goes through.
  function valued(name) {
    if (made().has(name)) return false;
    const top = (j) => j === 0 || (T[j].nl && T[j].col === T[0].col);
    let from = i,
      to = i + 1;
    while (!top(from)) from--;
    while (T[to] && !top(to)) to++;
    return T.some((t, j) => t.k === "name" && t.v === name && ((top(j) && opAt(j + 1, "=")) || (j >= from && j < to && binds(j, from))));
  }
  // Whether the name at j gets a value there: x = 2, (x, y) = p, f(x) = 2x, x => 2x or for x in xs
  function binds(j, from) {
    if (opAt(j + 1, "=") || opAt(j + 1, "=>")) return true;
    let deep = 0,
      listed = true;
    for (let k = j - 1; k >= from; k--) {
      const { k: kind, v } = T[k];
      if (listed && v === "for") return true;
      if (kind !== "name" && !["(", ")", "[", "]", ","].includes(v)) listed = false;
      if (kind !== "op") continue;
      if (")]}".includes(v)) deep++;
      else if ("([{".includes(v) && --deep < 0) {
        if (v === "{") return false;
        const end = close(k);
        if (opAt(end, "=") || opAt(end, "=>")) return true;
        deep = 0;
      }
    }
    return false;
  }
  // Whether there is a function in these tokens that has its lines below: p =>)
  const open = (from, to) => T.slice(from, to).some((t, k) => opAt(from + k, "=>") && (opAt(from + k + 1, ")") || opAt(from + k + 1, ",")));
  // Whether a function begins at j: p => 2p or (x, y) => x + y
  const arrow = (j) => (T[j].k === "name" && opAt(j + 1, "=>")) || (opAt(j, "(") && close(j) > 0 && opAt(close(j), "=>"));
  // The lines that go with a loop, a scene or another heading. They are in braces or indented.
  function filled(what, t) {
    if (deeper()) brace();
    else if (!at("{") && (is("eof") || T[i].unseen || T[i].nl)) bad(`This ${what} is empty.`, "What belongs to it stands in the lines below it, and they are indented more.", { s: t.s, e: prev().e });
  }
  // In lines that are indented, each one begins in the same column as the one before it.
  function even(col) {
    if (T[i].nl && T[i].col > col) bad("This line is indented more than the one above it, and that one can’t have lines of its own.", "If this is something new, let it begin where the line above it begins.");
  }
  // Whether the line that begins at j begins something new, and doesn't go on with what is above it
  function begins(j = i) {
    const { k, v } = T[j];
    if (wants(j - 1)) return false;
    if (k === "op") return ["(", "[", "{", "|", "√", "∇"].includes(v);
    if (k === "word") return ["keep", "when", "stop", "again", "flow", "film", "not"].includes(v) || (["for", "if"].includes(v) && !goesOn(j));
    return ["num", "str"].includes(k) || (k === "name" && !goesOn(j));
  }
  // What stands after “=”, “=>” or “then”. If it is a block in the lines below, one picture or value alone is only that.
  function value(level) {
    if (!deeper()) return expr(level);
    const a = block(),
      { defs, shown, keeps, whens } = a;
    return expr(level, postfix(shown.length === 1 && !defs.length && !keeps.length && !whens.length ? shown[0] : a));
  }

  // ---- blocks: definitions, claims and unnamed values ----
  function items(end) {
    const body = { defs: [], shown: [], keeps: [], whens: [] },
      { col } = T[i],
      lined = prev()?.unseen;
    margin = col;
    while (!is("eof") && !(end && at(end))) {
      if (at(";")) {
        next();
        continue;
      }
      if (lined) even(col);
      if (T[i].nl) margin = T[i].col;
      item(body);
      if (!is("eof") && !(end && at(end)) && !at(";") && !T[i].nl) {
        const t = T[i];
        const first = prev().k === "name" && prev().nl !== false && OPENERS[prev().v];
        if (first) bad(...first, prev());
        if (t.v === "%") bad("“%” doesn’t mean anything here.", "For a remainder, write 7 mod 2. A percentage has no space in it: 7%.");
        if (t.v === "=>") bad("“=>” makes a function without a name.", "To name one, write f(x) = x².");
        if (t.v === ":" && T[i + 1].v === "=") bad("One “=” is enough.", "Write it as x = 3.");
        if (t.v === "=") bad("There is no name to the left of this “=”.", "Write a name before it, like x = 3 or f(x) = x².");
        foreign();
        bad(`Unexpected “${t.v}”.`, advice(t));
      }
    }
    return body;
  }
  function block() {
    if (deeper()) brace();
    const { s } = need("{"),
      was = [bars, depth, heading, margin];
    // In a block that is inside parentheses, a new line ends a line again.
    bars = depth = 0;
    heading = false;
    const body = items("}");
    [bars, depth, heading, margin] = was;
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
      if (!loop && at("for") && goesOn()) loop = loops();
      if (loop && flowing) bad("Inside a flow, a claim is about the flow itself and can’t be in a loop.", "Say what stays the same: keep y'² / 2 + 9.8y", t);
      const keep = node("keep", t.s, { a, note });
      // keep a == b for k in 1..9 is a claim about each k.
      if (loop) body.shown.push(node("for", t.s, { clauses: loop.clauses, test: loop.test, body: node("block", t.s, { defs: [], shown: [], keeps: [keep], whens: [] }), wide: true }));
      else body.keeps.push(keep);
    } else if (at("when")) {
      if (!flowing) bad("“when” watches a flow, so it belongs inside one.", "Move it to the lines of a flow.");
      next();
      const a = expr(1);
      need("=>", "between the condition and what happens");
      if (deeper()) brace();
      if (at("{")) {
        // Several assignments at once. Flowing names are changed, and other names are only definitions.
        next();
        const set = [],
          was = margin;
        let stop = null,
          again = false;
        margin = T[i].col;
        while (!at("}")) {
          if (is("eof")) bad("This block never ends.", "Close it with }.");
          const { s } = T[i];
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
        margin = was;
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
        body.defs.push(node("def", t.s, { pattern: p, a: value() }));
        return;
      }
      const id = next().v;
      const nameSpan = span(t.s, t.e);
      let params = null,
        why = false;
      if (at("(")) {
        params = inputs();
        if (at("?")) {
          next();
          why = true;
        }
      }
      need("=");
      if (at("..")) bad("This range has no beginning.", `Below a sentence of a film, ${id} = ..3 goes on from the value that ${id} has. Anywhere else a range needs both of its ends, like ${id} = 0..3.`);
      body.defs.push(node("def", t.s, { name: why ? id + "?" : id, nameSpan, params, why, a: value() }));
    } else body.shown.push(expr());
  }
  function inputs() {
    const params = [];
    next();
    while (!at(")")) {
      const from = T[i],
        p = pattern();
      // f(x, gap = 20) = …: an input that can be left out
      if (at("=")) {
        if (p.k !== "pname") bad("Only an input with a name can have a value of its own.", null);
        next();
        p.init = expr();
      } else if (params.at(-1)?.init) bad(`${params.at(-1).name} can be left out, so what comes after it needs a value as well.`, `Give it one, like ${p.name ?? "x"} = 1, or put it first.`, from);
      params.push(p);
      if (!at(")")) need(",");
    }
    next();
    return params;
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
  // begun: what stands in front, if it has been read already
  function expr(level = 0, begun) {
    let left = begun ?? unary(level);
    for (;;) {
      const t = T[i];
      if (t.k === "eof" || t.k === "str" || t.k === "color") break;
      if (t.v === "for" && level <= 1 && goesOn()) {
        const s = left.s - base;
        next();
        const { clauses, test } = clausesOf(true);
        // f(a, b) for a in xs for b in ys: nested loops with one flat list as the result.
        if (left.k === "for" && !left.paren) {
          const both = left.test && test ? node("bin", s, { op: "and", a: left.test, b: test }) : left.test || test;
          left = node("for", s, { clauses: [...left.clauses, ...clauses], test: both, body: dyed(left.body) });
        } else left = node("for", s, { clauses, test, body: dyed(left) });
        left = freed(left, clauses);
        continue;
      }
      // A picture with a condition: circle(1) if x > 0
      if (t.v === "if" && level <= 1 && goesOn()) {
        const s = left.s - base;
        next();
        const test = plain(expr(1.5));
        if (at("else")) bad("The condition comes first when there is an “else”.", "Write it like this: if x > 0 then 1 else 2", t);
        left = node("if", s, { test, yes: dyed(left), no: nothing() });
        continue;
      }
      // How and when a picture comes: circle(1) by pop on "circle". With until it goes at a word.
      if (level <= 1 && goesOn() && (cued(i) || goes(i) || at("by") || timed("after") || timed("every"))) {
        const s = left.s - base,
          how = moving(goes(i) ? { goes: true, cue: spoken() } : {});
        if (at(".") && !T[i].nl) bad(how.cue ? "This belongs to the word." : "This belongs to the way that the picture comes.", 'Put the picture and what comes after it in parentheses: (circle(1) on "circle").at(3, 0).');
        left = node("cue", s, { ...how, a: dyed(left) });
        continue;
      }
      const p = t.k === "name" || t === edge ? 0 : LEVEL[t.v];
      if (!p || p <= level) break;
      const s = left.s - base;
      next();
      if (t.v === "..") {
        // "0.." has no end. With spaces on both sides of the minus, "0s.. - 1s" is a clock that is one second behind.
        const x = T[i],
          sum = x.sp && T[i + 1]?.sp && LEVEL[x.v] > p;
        const open = x.nl || x.k === "eof" || x.k === "word" || cued(i) || timed("after") || (x.k === "op" && (sum || [")", "]", "}", ",", ";"].includes(x.v)));
        const stops = open ? [left] : [left, expr(p)];
        let by = null,
          time = null,
          cue = null,
          wait = null,
          late = null; // what comes after the word
        // In a film, a range can wait for a word: 4..10 on "ten". A part of it can have a word of its own, and stays where
        // it is until then: 4..10 on "ten"..12 on "twelve".
        const legs = [],
          more = () => {
            while (!open && at("..")) next(), stops.push(expr(p));
          },
          // Each part can take a time of its own: 0..8 on "eight" in 1s..15 on "fifteen" in 2s
          word = (own = null) => {
            if (!cued(i)) return;
            cue = { ...spoken(), to: stops.length - 1, ...(own && { time: own }) };
            legs.push(cue);
            if (open) return;
            if (at("in")) {
              next();
              const t = undyed(expr(p));
              at("..") ? (cue.time = t) : (late = { time: (time = t) });
            }
            if (at("..")) more(), word(at("in") ? (next(), expr(p)) : null);
          };
        more();
        word();
        // In dots for k in 1..5 by pop, the word after by is how the dots come and not a step. In 0..1 by spring, it is how
        // the range gets from one end to the other.
        const step = () => !by && at("by") && (!motion(i + 1) || pace(i + 1)) && (next(), (by = undyed(expr(p))));
        step();
        // In a film, 0..1 after 0.3s begins that much later than the picture that it is in.
        if (!cue && timed("after")) next(), (wait = undyed(expr(p)));
        if (at("in")) next(), (time = undyed(expr(p))), (cue || wait) && (late = { time });
        if (!cue && !wait) word();
        step();
        if (cue && !open && cue.to < stops.length - 1) bad("The last part of this range has no word.", 'Each part has one, as in 0..8 on "eight"..15 on "fifteen".');
        if (legs.length > 1) cue = { ...cue, legs };
        left = node("range", s, { stops, by, time, open, cue, wait, late, op: span(t.s, t.e) });
        left = dyed(left);
      } else if (COMPARE.has(t.v)) {
        const chain = [left],
          ops = [t.v];
        chain.push(expr(p));
        while (COMPARE.has(T[i].v) && T[i].k === "op") ops.push(next().v), chain.push(expr(p));
        left = whole(chain.pop(), (b) => node("compare", s, { chain: [...chain, b], ops }), t.v);
      } else {
        const b = expr(p);
        left = whole(b, (b) => node("bin", s, { op: t.v, a: left, b, at: span(t.s, t.e) }), t.v);
      }
    }
    return left;
  }
  // The color at the end of n * (n - 1) / 2 #blue belongs to the whole expression and not to the 2. The question
  // mark in 100 * f(3)? is also about the whole expression, and so is the one in f(3) > 2?
  function whole(last, make, op = "*") {
    if (last.paren || !(last.k === "why" || (last.k === "tint" && ["+", "-", "*", "/", "·", "×", "mod"].includes(op)))) return make(last);
    const a = whole(last.a, make, op);
    a.e = last.a.e;
    return { ...last, a, s: a.s };
  }
  // What there is to see if a condition without an else is false
  const nothing = () => node("block", prev().s, { defs: [], shown: [], keeps: [], none: true });
  let depth = 0;
  const bracketed = () => depth > 0;
  // A line can begin with the loop that the picture before it is in, or with how it comes:
  //   circle(9).at(20k, 0) #red
  //     for k in 1..5 by pop every 0.1s
  // A loop with a block is a line of its own. Braces in the next line are another picture, unless they are indented more.
  function goesOn(from = i) {
    const { k, v, nl, col } = T[from],
      is = (...words) => k === "word" && words.includes(v);
    if (!nl || bracketed() || is("in")) return true;
    if (is("by")) return motion(from + 1) || (T[from + 1].k === "name" && !T[from + 1].nl);
    if (!is("for", "if")) return cued(from) || goes(from) || timed("after", from) || timed("every", from);
    let j = from + 1;
    while (T[j].k !== "eof" && !(T[j].nl && !wants(j - 1) && (T[j].col <= col || begins(j))) && !opAt(j, "{") && T[j].v !== "then") j = opAt(j, "(") || opAt(j, "[") ? Math.max(close(j), j + 1) : j + 1;
    return T[j].k === "eof" || (T[j].nl && T[j].col <= col);
  }
  // on "word" is when it is said, and after "word" when it has been said.
  const told = (i, w) => T[i].k === "name" && T[i].v === w && T[i + 1].k === "str",
    cued = (i) => told(i, "on") || told(i, "after");
  // until "word", until after "word", until next: a picture that the next sentence doesn't show leaves then, and until end: it
  // stays for the rest of the scene.
  const goes = (i) => told(i, "until") || (T[i].k === "name" && T[i].v === "until" && !T[i + 1].nl && (told(i + 1, "after") || (T[i + 1].k === "name" && ["next", "end"].includes(T[i + 1].v))));
  // In 1..9 in 3s #red the color belongs to the range and not to the time, and in dot(p) on "word" by 0.2s #red to the
  // picture. undyed keeps the color until dyed gives it to what is in front.
  let dye = null;
  function undyed(a) {
    if (a.k !== "tint" || a.paren) return a;
    dye = a;
    return a.a;
  }
  // The color at the end of a loop or a condition belongs to the picture in front of it: circle(k) for k in 1..5 if k > 2 #red
  function plain(n) {
    if (n.k === "tint") return undyed(n);
    // the part that comes last
    const { k, chain, stops } = n,
      [of, i] = n.paren ? [] : k === "compare" ? [chain, chain.length - 1] : k === "range" && n.e === stops.at(-1).e ? [stops, stops.length - 1] : k === "bin" ? [n, "b"] : k === "not" ? [n, "a"] : [];
    if (of) (of[i] = plain(of[i])), (n.e = of[i].e);
    return n;
  }
  function dyed(a) {
    if (dye) (a = { ...dye, a: { ...a, e: Math.max(a.e, dye.a.e) }, s: a.s }), (dye = null);
    return T[i].k === "color" && (!T[i].nl || dyes(T[i], a)) ? postfix(a, true) : a;
  }
  // A color can be the first thing in a line that is indented more than the one in which its picture begins.
  const indent = (at) => /^\s*/.exec(src.slice(src.lastIndexOf("\n", at - 1) + 1))[0].length;
  function dyes(t, a) {
    return t.k === "color" && indent(t.s) > indent(a.s - base);
  }
  // Where the picture that begins here ends, if the next line of the film begins with a +. That one is another picture.
  let edge = null;
  function adding() {
    for (let j = i, depth = 0; T[j].k !== "eof"; j++) {
      const t = T[j],
        { k, v, nl } = t,
        opens = k === "op" && "([{".includes(v);
      if (nl && !depth && j > i) {
        if (opAt(j, "+")) return t;
        if (t.col <= margin && (opens || ["num", "str"].includes(k) || (k === "name" && !["by", "on", "after", "every", "until"].includes(v)))) break;
      }
      if (opens) depth++;
      else if (k === "op" && ")]}".includes(v) && --depth < 0) break;
    }
    return null;
  }
  // The same for a value below a sentence. It goes on with the + if that line is indented more.
  const unlessIndented = () => ((t) => (t && t.col <= margin ? t : null))(adding());
  // In x = 5 in 1s by 1, the number after by is a step.
  let counts = false;
  // The word after on or until, with the time before or after it: on "word" - 0.5s
  function spoken() {
    next();
    const end = prev().v === "after" || (at("after") && !!next()),
      cue = is("str") ? { text: next().v, end } : next().v === "end" ? { rest: true } : { next: true };
    cue.span = span(prev().s, prev().e);
    if ((at("+") || at("-")) && !T[i].nl && (["num", "name"].includes(T[i + 1].k) || opAt(i + 1, "("))) {
      cue.sign = next().v === "-" ? -1 : 1;
      let time = undyed(expr(LEVEL["+"]));
      // on "two" - 0.3s + 0.1s * k
      while ((at("+") || at("-")) && !T[i].nl && T[i + 1].k === "num" && UNITS[T[i + 2].v]?.d === UNITS.s.d && !T[i + 2].sp) {
        const t = next(),
          b = undyed(expr(LEVEL["+"]));
        time = node("bin", time.s - base, { op: (t.v === "-") === cue.sign < 0 ? "+" : "-", a: time, b, at: span(t.s, t.e) });
      }
      // A time like 0.1s * k is known only while the program runs, so the picture waits for that long after the word.
      cue[written(time) && !cue.next ? "shift" : "wait"] = time;
    }
    return cue;
  }
  const written = (n) => n.k === "num" || (n.k === "name" && !!UNITS[n.name]) || (n.k === "bin" && n.op === "*" && written(n.a) && written(n.b));
  // After a picture or a range, "after" and "every" are followed by a time.
  const timed = (w, j = i) => T[j].k === "name" && T[j].v === w && !T[j + 1].nl && (["num", "name"].includes(T[j + 1].k) || (opAt(j + 1, "(") && T[j + 1].sp));
  // Whether a word after "by" names a way to come, and not a step of a range: by wipe(top), and by swing(90°) if swing has
  // more inputs than that, because it gets the picture and a number from the film. In by steps(3), the call is a number.
  const motion = (j) => {
    if (T[j].k !== "name") return opAt(j, "(") && close(j) > 0 && opAt(close(j), "=>");
    const inputs = made().get(T[j].v)?.bare;
    return inputs == null ? MOTIONS.has(T[j].v) : !(opAt(j + 1, "(") && !T[j + 1].sp) || inputsAt(j + 1) < inputs;
  };
  // Whether that word names a function of this program with one input, which takes a range from 0 to 1 and no picture
  const pace = (j) => T[j].k === "name" && made().get(T[j].v)?.all === 1 && !(opAt(j + 1, "(") && !T[j + 1].sp);
  // The functions that this program defines, and how many inputs each one has: all of them, and those without a value
  let own = null;
  function made() {
    if (own) return own;
    own = new Map();
    T.forEach((t, j) => {
      if (t.k !== "name" || own.has(t.v) || !opAt(j + 1, "(") || T[j + 1].sp) return;
      const end = close(j + 1);
      if (end > 0 && opAt(end, "=")) own.set(t.v, { all: inputsAt(j + 1), bare: inputsAt(j + 1, true) });
    });
    return own;
  }
  // How many inputs are between the parentheses that begin at token j, all of them or only those without a value
  function inputsAt(j, bare) {
    const end = close(j) - 1;
    let n = 0,
      valued = false;
    for (let deep = 0, k = j + 1; k <= end; k++) {
      const t = T[k];
      if (!deep && k > j + 1 && (k === end || opAt(k, ","))) (n += !(bare && valued)), (valued = false);
      else if (!deep && opAt(k, "=")) valued = true;
      if (t.k === "op") deep += "([{".includes(t.v) ? 1 : ")]}".includes(t.v) ? -1 : 0;
    }
    return n;
  }
  // The parts of how something comes or goes, in any order: by rise on "word" + 0.1s in 0.3s every 0.1s
  function moving(c) {
    const time = () => (next(), undyed(expr(LEVEL[".."])));
    while (goesOn()) {
      const t = T[i];
      if (!c.goes && !c.cue && !c.wait && cued(i)) c.cue = spoken();
      else if (counts && !c.how && !c.by && at("by") && (!motion(i + 1) || pace(i + 1))) c.by = time();
      else if (!c.how && at("by")) {
        next();
        c.how = arrow(i) ? lambda() : undyed(headed(() => expr(LEVEL[".."])));
        if (c.how.k === "num" || (c.how.k === "bin" && c.how.a.k === "num")) bad("After “by” there is the name of a function that brings the picture in, like pop.", `For the time from one part to the next, write every ${src.slice(c.how.s - base, c.how.e - base)}.`, t);
      } else if (!c.goes && !c.cue && !c.wait && timed("after")) c.wait = time();
      else if (!c.every && timed("every")) c.every = time();
      else if (!c.takes && at("in")) c.takes = time();
      else break;
    }
    return c;
  }
  // In dots for k in 1..5 on "word", the word is for the whole loop and not for its range.
  function freed(loop, clauses) {
    const { over } = clauses.at(-1);
    if (over.k !== "range" || !(over.cue || over.wait) || over.cue?.legs || over.paren) return loop;
    const { cue, wait, late } = over;
    over.cue = over.wait = null;
    if (late?.time) over.time = null;
    // The word belongs to the pictures and not to the range.
    over.e = [over.by, over.time, over.stops.at(-1)].find(Boolean).e;
    const how = moving({ cue, wait, takes: late?.time });
    return node("cue", loop.s - base, { ...how, a: dyed(loop) });
  }
  // after: the loop comes after its picture
  function clausesOf(after) {
    const clauses = [];
    do {
      let p = pattern(),
        nth = null;
      // for i, x in xs: i is the number of the item.
      if (at(",") && p.k === "pname") next(), ([nth, p] = [p, pattern()]);
      if (!at("in")) bad(`Expected “in” here, but found “${T[i].v}”.`, "Write it like this: for x in 1..9");
      next();
      clauses.push({ pattern: p, nth, over: expr(1.5) }); // 1.5: a second “for” belongs to the outer loop
    } while (at(",") && T[i + 1]?.k !== "eof" && forward() && next());
    let test = null;
    // An "if" with "then" or braces on the next line begins a new picture, except inside brackets.
    if (at("if") && goesOn()) next(), (test = expr(1.5));
    if (after && test) test = plain(test);
    else if (after) clauses.at(-1).over = plain(clauses.at(-1).over);
    return { clauses, test };
  }
  // for a in xs for b in ys: nested loops.
  function loops() {
    const { s } = T[i];
    let clauses = [],
      test = null;
    while (at("for") && !(clauses.length && deeper())) {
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
    if (j > 0 && T[j].k === "name" && T[j + 1]?.v === "," && T[j + 2]?.k === "name" && T[j + 3]?.v === "in") return true;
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
    return level <= 0 && arrow(i) ? lambda() : postfix(primary());
  }
  function lambda() {
    const s = T[i].s,
      params = at("(") ? inputs() : [pattern()];
    need("=>");
    // square(2).fill(p =>).at(3, 0) has the lines of its function below it.
    if ((at(")") || at(",")) && !T[i].nl) {
      gather(i);
      if (!at("{")) bad("This function is empty.", "What it does stands behind the arrow, or in the lines below it if they are indented more.", { s, e: prev().e });
    }
    return node("lambda", s, { params, body: value() });
  }
  function args() {
    need("(");
    depth++;
    const keep = [bars, heading];
    bars = 0;
    heading = false;
    const list = [];
    while (!at(")")) {
      const label = is("name") && opAt(i + 1, ":") ? next().v : null;
      if (label) next();
      list.push({ name: label, a: expr() });
      if (!at(")")) need(",", "between inputs");
    }
    next();
    [bars, heading] = keep;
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
  // The function or the .name in a with these inputs
  const called = (a, args, more) => (a.k === "dot" ? node("dot", a.s - base, { a: a.a, name: a.name, nameSpan: a.nameSpan, args, ...more }) : node("call", a.s - base, { fn: a.fn ?? a, args, ...more }));
  function postfix(a, noPower, noTint) {
    if (a.k === "name" && !a.paren && !heading && !noTint && !bracketed()) {
      const end = at("(") && !T[i].sp ? close(i) : i;
      if (end >= i && holds(a.name, end > i ? inputsAt(i) : 0) && !open(i, end)) gather(end, a.name);
    }
    for (;;) {
      const t = T[i],
        takes = !heading && (a.k === "name" || (((a.k === "call" && a.fn.k === "name") || a.k === "dot") && !a.block)) && !a.paren;
      if (t.nl && !at(".") && !dyes(t, a)) {
        // The 2s in "pause 2s" is a number.
        const given = (a.args?.length ?? 0) + (a.k === "dot"),
          f = a.name ?? a.fn?.name;
        if (!takes || noTint || !deeper() || !begins() || !holds(f, given, +(a.k === "dot")) || (a.k !== "dot" && valued(f))) break;
        brace();
      }
      // group { … } is only { … }.
      if (at("{") && a.k === "name" && a.name === "group" && takes && !made().has("group")) a = { ...block(), s: a.s };
      // row(40) { … } gives a function a block as its first input, and photo.clip { … } as the first one after the photo.
      else if (at("{") && takes) a = called(a, [{ name: null, a: block() }, ...(a.args ?? [])], { block: true });
      else if (at("(") && !t.sp && a.k !== "num") a = node("call", a.s - base, { fn: a, args: args() });
      // square(1).fill p => … is square(1).fill(p => …).
      else if (!t.nl && t.sp && ["name", "call", "dot"].includes(a.k) && !a.paren && arrow(i)) a = called(a, [...(a.args ?? []), { name: null, a: lambda() }]);
      else if (at("[") && !t.sp && a.k !== "num") {
        next();
        depth++;
        const keep = bars;
        bars = 0;
        const b = expr();
        need("]");
        bars = keep;
        depth--;
        a = node("index", a.s - base, { a, b });
      } else if (at(".") && T[i + 1]?.k === "name") {
        next();
        const nt = T[i];
        const id = name();
        const call = at("(") && !T[i].sp && !T[i].nl ? args() : null;
        if (!call && !heading && !noTint && !bracketed() && !T[i].nl && !made().has(id) && holds(id, 1, 1)) gather(i);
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
        if (T[i].k === "color" && (!T[i].nl || dyes(T[i], a))) continue;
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
  // With starred, the words between two stars are marked.
  function text(starred = false) {
    const t = T[i];
    if (!is("str")) bad("Expected text in double quotes here.");
    next();
    const parts = [],
      marks = [];
    let buf = "",
      j = 0,
      star = null; // where the marked words begin
    const raw = t.v,
      wrong = (msg, hint, j) => {
        throw new Fault(msg, span(t.s + 1 + j, t.s + 2 + j), hint);
      };
    while (j < raw.length) {
      if (raw[j] === "\\") {
        buf += raw[j + 1] === "n" ? "\n" : (raw[j + 1] ?? "");
        j += 2;
      } else if (starred && raw[j] === "*") {
        if (star) {
          const words = [...parts.slice(star.part), buf].map((x, k) => (k || typeof x !== "string" ? x : x.slice(star.at))).filter((x) => x !== "");
          if (!words.length) wrong("There are no words between these two stars.", null, star.j);
          marks.push(textOf(words, raw.slice(star.j + 1, j), base + t.s + 2 + star.j, base + t.s + 1 + j));
          star = null;
        } else star = { part: parts.length, at: buf.length, j };
        j++;
      } else if (raw[j] === "{") {
        let d = 1,
          e = j + 1;
        while (e < raw.length && d) (d += raw[e] === "{" ? 1 : raw[e] === "}" ? -1 : 0), e++;
        if (d) bad("This { in the text is never closed.", 'Write "\\{" for a plain brace.', t);
        if (buf) parts.push(buf), (buf = "");
        // {x as 0.0} is written like the number after “as”.
        const [, code, form] = /^(.*?)(?:\s+as\s+([^{}"]*?)\s*)?$/s.exec(raw.slice(j + 1, e - 1)),
          inner = parse(code, base + t.s + 1 + j + 1, ids, said);
        if (inner.shown.length !== 1 || inner.defs.length) bad("Put one value inside the braces.", null, t);
        if (form != null && !FORM.test(form)) bad(`Numbers can’t be written like “${form}”.`, "After “as” there is a number that shows how: 0.0 for one decimal, 1,000 for commas, 007 for three digits, +0 for a sign, 0% for a percentage, 0:00 for minutes and seconds.", t);
        parts.push(form == null ? inner.shown[0] : { ...inner.shown[0], form });
        j = e;
      } else if (raw[j] === "\n" || /^[ \t]+\n/.test(raw.slice(j, j + 99))) {
        // The text goes on in the next line of the program.
        while (/\s/.test(raw[j] ?? "")) j++;
        if (j < raw.length && (buf ? !buf.endsWith("\n") : parts.length)) buf += " ";
      } else buf += raw[j++];
    }
    if (star) wrong("This star has no partner.", 'The words between two stars can be shown with said: "It has *four streams*." For a star that is said, write \\*.', star.j);
    if (buf || !parts.length) parts.push(buf);
    return node("text", t.s, { parts, raw, ...(marks.length && { marks }) });
  }
  const textOf = (parts, raw, s, e) => ({ k: "text", id: ids.n++, s, e, parts, raw });
  // In a sentence, a | is where a new caption begins and a line break is where a new line of it does. They aren't part of what
  // is said.
  const unbroken = (x) => ({ ...x, parts: x.parts.map((x, k, { length }) => (typeof x !== "string" ? x : (k ? x : x.replace(/^ *[|\n] */, "")).replace(k === length - 1 ? / *[|\n] *$/ : /$^/, "").replace(/ *[|\n] */g, " "))) });
  // What said stands for below a sentence: the words that are marked in it, as a list if they are in several places. If none
  // are, all of its words without the period or the comma after them. Like captions, it has printed apostrophes.
  function sayable({ marks: marked = [], ...sentence }) {
    const printed = (x) => ({ ...x, parts: x.parts.map((s) => (typeof s === "string" ? curly(s) : s)) }),
      say = printed(sentence),
      marks = marked.map(printed);
    if (marks.length) return marks.length > 1 ? { ...say, k: "list", id: ids.n++, list: marks } : marks[0];
    const end = (x) => (typeof x === "string" ? x.replace(/[\s.,:;—–]+$/, "") : x);
    return { ...textOf(say.parts.map((x, k, { length }) => (k === length - 1 ? end(x) : x)), end(say.raw), say.s, say.e), quote: { all: false } };
  }
  // all: whether the picture shows all words of a sentence, because they are all marked or said is used for the whole of it
  const quoted = ({ raw, s }, marks) => ({ all: !wordsOf(marks.reduceRight((rest, m) => `${rest.slice(0, m.s - s - 2)} ${rest.slice(m.e - s)}`, raw)).length });
  // Reads what stands before a { that belongs to something else than the name in front of it: if x < y { … }
  function headed(read) {
    const was = heading;
    heading = true;
    const a = read();
    heading = was;
    return a;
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
      if (t.v === "said" && said?.quote) said.quote.all = true;
      return node("name", t.s, { name: t.v, ...(t.v === "said" && said && { said }) });
    }
    if (at("(")) {
      next();
      depth++;
      const keep = [bars, heading];
      bars = 0;
      heading = false;
      const list = [];
      let comma = false;
      while (!at(")")) {
        // (...p, y: 2) is the record p with another y.
        const spread = at("...") && !!next(),
          label = !spread && is("name") && opAt(i + 1, ":") ? next() : null;
        if (label) next();
        list.push({ name: label?.v ?? null, a: expr(), ...(spread && { spread }) });
        if (!at(")")) need(","), (comma = true);
      }
      next();
      [bars, heading] = keep;
      depth--;
      if (!list.length) bad("There’s nothing inside these parentheses.", null, t);
      if (list.length === 1 && !comma && !list[0].name && !list[0].spread) {
        const inner = list[0].a;
        return { ...inner, paren: true, s: base + t.s, e: base + prev().e };
      }
      const named = list.filter((x) => x.name || x.spread).length;
      if (named && named < list.length) bad("Name all of these, or none of them.", null, t);
      return node(named ? "record" : "tuple", t.s, { fields: list });
    }
    if (at("[")) {
      next();
      depth++;
      const list = [],
        keep = [bars, heading];
      bars = 0;
      heading = false;
      while (!at("]")) {
        const spread = at("...") && next();
        const a = expr();
        list.push(spread ? node("spread", spread.s, { a }) : a);
        if (!at("]")) need(",", "between the items");
      }
      next();
      [bars, heading] = keep;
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
      const test = headed(() => expr(1.5));
      let yes, no;
      // The lines after "if test {" are lines of the page, and "then { … }" is one picture.
      const wide = !at("then");
      if (wide) gather(i);
      if (wide) filled("“if”", t), (yes = block());
      else next(), (yes = value());
      if (!at("else")) return node("if", t.s, { test, yes, no: nothing(), wide });
      const other = next();
      if (wide) filled("“else”", other);
      no = wide && T[i].unseen ? block() : value(1.5); // in "if … else b for x in xs" the loop is around the whole choice
      return node("if", t.s, { test, yes, no, wide });
    }
    if (at("for")) {
      const { clauses, test } = headed(loops);
      gather(i);
      filled("loop", t);
      return freed(node("for", t.s, { clauses, test, body: block(), wide: true }), clauses);
    }
    if (at("flow")) {
      next();
      // In flow (x: 0).speed(2) the speed is that of the flow and not a part of its first state.
      let j = i;
      while (T[j].k !== "eof" && (j === i || !T[j].nl) && !(opAt(j, ".") && T[j + 1].v === "speed" && opAt(j + 2, "("))) j = opAt(j, "(") || opAt(j, "[") ? Math.max(close(j), j + 1) : j + 1;
      if (opAt(j, ".")) gather(j);
      const from = headed(() => postfix(primary()));
      filled("flow", t);
      flowing++;
      const body = block();
      flowing--;
      return node("flow", t.s, { from, body });
    }
    if (at("film")) {
      next();
      const change = changes();
      filled("film", t);
      const open = need("{").s;
      return node("film", t.s, { ...reel("film"), open, change });
    }
    if (is("eof") || t.unseen) bad(`The ${t.unseen ? "line" : "program"} ends in the middle of a thought.`, null, { ...t, s: Math.max(0, t.s - 1) });
    if (t.v === "/" && prev()?.v === "/") bad("Comments start with two dashes.", "Like this: -- a note", prev());
    foreign();
    return bad(`Unexpected “${t.v}”.`, t.v === "mod" ? "It goes between two numbers: 7 mod 2" : "");
  }

  const advice = (n) =>
    n.k === "name" && ["on", "after", "until"].includes(n.v)
      ? `A picture in a film waits for words in quotes: circle(1) ${n.v} "two"`
      : "Start a new line, or join two values with an operator." + (n.k === "name" ? ` If ${n.v} is a color, write .ink(${n.v}).` : "");
  // How a scene takes the place of the one before it: scene "Two" by wipe in 0.5s { … }
  const changes = () => (at("by") ? headed(() => (next(), { by: expr(1.5), takes: at("in") ? (next(), expr(1.5)) : null })) : null);
  // The lines of a film or a scene. A sentence starts a new shot, and the pictures after it belong to it. What is drawn
  // before the first sentence stays until the end.
  // around: the definitions of the film that a scene is in
  function reel(what, around = []) {
    const defs = [],
      under = [],
      over = [],
      scenes = [],
      moves = [],
      says = []; // how words are said in all of it
    let own = null, // the scene for sentences that aren't in one
      ways = null,
      inner = null; // the column of the lines below a sentence
    const was = margin,
      { col } = T[i],
      lined = prev().unseen;
    said = null;
    // Another sentence or pause of this scene
    const shoot = (shot, s) => {
      settle();
      own ??= (scenes.push(node("scene", s, { title: null, defs: [], under: [], shots: [] })), scenes.at(-1));
      own.shots.push({ shown: [], rests: [], s, ...shot });
    };
    // A pause with nothing below it makes the sentence before it longer.
    const settle = () => {
      const [before, last] = own?.shots.slice(-2) ?? [];
      if (last?.silent && !last.shown.length && !last.goesOn && !last.sets) before.rests.push(...own.shots.pop().rests);
    };
    while (!at("}")) {
      if (is("eof")) bad(`This ${what} never ends.`, "Close it with }.");
      if (T[i].nl) margin = T[i].col;
      // Text on its own is narration, unless it is indented more than the sentence above it. "words".above(it) is drawn, also if
      // .above(it) is on the next line.
      const [t, after] = [T[i], T[i + 1]],
        dotted = after.k === "op" && after.v === ".",
        drawn = dotted || (!after.nl && (after.k === "color" || cued(i + 1) || goes(i + 1) || (after.k !== "str" && ["by", "after", "every"].includes(after.v)))) || (lined && !!own && t.nl && t.col > col),
        rests = is("name") && t.v === "pause" && after.k === "num" && !after.nl,
        speaks = speaker(i);
      if (lined && t.nl) {
        // What goes with a sentence is indented more than the sentence.
        if (!own || t.col <= col) {
          even(col);
          if (own && !rests && !speaks && !(is("str") && !drawn)) bad("This belongs to the sentence above it, so it has to be indented more.", "What is there from the beginning of a scene stands above its first sentence.");
          inner = null;
        } else if (rests || speaks) bad(`A ${rests ? "pause" : "sentence"} stands between the ${rests ? "" : "other "}sentences.`, "Let it begin where they begin.");
        else even((inner ??= t.col));
      }
      if (speaks || (is("str") && !drawn)) {
        const who = speaks ? (next(), node("name", t.s, { name: t.v })) : null;
        if (who) next();
        const { marks, ...say } = unbroken(text(true));
        if (!say.raw.trim()) bad("This sentence has no words.", "For silence, write how long it is: pause 2s", t);
        said = sayable({ ...say, marks: marks?.map(unbroken) });
        shoot({ say, quote: marks ? quoted(say, marks) : said.quote, ...(who && { who }) }, say.s);
      } else if (saying(i)) {
        const shot = own?.shots.at(-1);
        if (shot?.silent) bad("Nobody speaks in a pause.", "This line belongs to the sentence with the word, or above the sentences if it is for all of them.");
        (shot ? (shot.says ??= []) : says).push(...sayings());
      } else if (is("name") && t.v === "scene" && after.k === "str") {
        next();
        if (what === "scene") bad("A scene can’t be inside another scene.", lined ? "Let it begin where the first one begins." : "Close the first one with } before this line.", t);
        const title = text(),
          change = changes();
        filled("scene", t);
        need("{");
        settle();
        own = null;
        scenes.push(node("scene", t.s, { title, ...reel("scene", defs), change }));
      } else if (rests) {
        // Silence. The pictures below it come when it begins: pause 1.5s
        next();
        edge = adding();
        const rest = expr(),
          say = node("text", t.s, { parts: [""], raw: "" });
        shoot({ say, rests: [rest], silent: true }, say.s);
        said = null;
      } else if (usually()) {
        if (own) bad("This line belongs above the sentences.", `It is for all pictures of the ${what}. A picture can have a way of its own: circle(1) by pop`, t);
        if (ways) bad(`This ${what} already has a line that begins like this.`, "One line can say how pictures come and how they go: pictures by rise until next by cut", t);
        ways = usual();
      } else if (own && is("name") && opAt(i + 1, "=") && (opAt(i + 2, "..") || valueOf(t.v, defs, around))) {
        const shot = own.shots.at(-1);
        edge = unlessIndented();
        shot.goesOn = true;
        moves.push(...onward(shot, valueOf(t.v, defs, around)));
      } else if (defines()) {
        const b = { defs: [], shown: [], keeps: [], whens: [] },
          shot = own?.shots.at(-1);
        edge = shot ? unlessIndented() : null;
        item(b);
        for (const d of b.defs) {
          if (shot) (d.below = shot.s), (shot.sets = true);
          defs.push(d);
        }
      } else {
        const shot = own?.shots.at(-1);
        if (at("+")) {
          if (!shot || (shot.shown.length && !shot.adds)) bad("A + comes right after a sentence or a pause.", "It keeps the picture that is there and adds to it.");
          next();
          shot.adds = true;
        }
        edge = adding();
        (shot ? shot.shown : scenes.length ? over : under).push(expr());
        const n = T[i];
        if (!n.nl && !["eof", "str"].includes(n.k) && !at(";") && !at("}") && !["scene", "pause"].includes(n.v) && !speaker(i) && !saying(i)) foreign(), bad(`Unexpected “${n.v}”.`, advice(n));
      }
      if (own) own.e = far;
      if (at(";")) next();
    }
    next();
    settle();
    said = null;
    margin = was;
    if (what === "film") return { scenes, defs, under, over, moves, ways, says };
    if (!own) bad("There is no sentence in this scene.", 'A scene needs words, in "double quotes". For a silent one, write how long it is: pause 2s', prev());
    return { defs, under, shots: own.shots, moves, ways, says };
  }
  // ai: "Paris." is a sentence of another speaker.
  const speaker = (j) => T[j].k === "name" && opAt(j + 1, ":") && T[j + 2].k === "str";
  // say "Gemma" as "Jemma", "Muon" as "/ˈmjuːɑn/": how the voice says words, while the captions show them as they are written. In
  // say "k" as "killed" until 42%, a word breaks off, and from 42% is the rest of it.
  const saying = (j) => T[j].k === "name" && T[j].v === "say" && T[j + 1].k === "str" && !T[j + 1].nl;
  function sayings() {
    const out = [],
      words = () => {
        const t = T[i],
          x = text();
        if (x.parts.some((p) => typeof p !== "string") || !wordsOf(x.raw).length) bad("These have to be plain words.", 'Like this: say "Gemma" as "Jemma"', t);
        return x;
      };
    next();
    do {
      if (out.length) next();
      const t = T[i],
        of = words();
      if (!(is("name") && T[i].v === "as")) bad(`This doesn’t say how “${of.raw}” is said.`, `Write it like this: say "${of.raw}" as "…"`, t);
      next();
      const more = { of, as: words() };
      while (is("name") && ["until", "from"].includes(T[i].v) && T[i + 1].k === "num" && !T[i].nl) more[next().v] = undyed(expr(LEVEL[".."]));
      out.push(node("saying", t.s, more));
    } while (at(",") && T[i + 1].k === "str");
    return out;
  }
  // pictures by rise in 0.3s until next by cut: how the pictures of a film or a scene come and go that don't say so themselves.
  // The words after it are read as if they were about a picture with nothing in it.
  const usually = () => is("name") && T[i].v === "pictures" && !T[i + 1].nl && ["by", "until"].includes(T[i + 1].v) && !made().has("pictures") && !T.some((t, j) => t.v === "pictures" && opAt(j + 1, "="));
  function usual() {
    const t = next(),
      ways = { come: null, go: null };
    edge = null;
    let x = expr(0, nothing());
    for (; x.k === "cue"; x = x.a) {
      const { cue, wait, every } = x;
      if (cue?.text || (cue && !x.goes) || wait) bad("This line is about all pictures, so it can’t wait for one word or time.", "A picture has its own: circle(1) on \"circle\". Here, until is followed by next or end.", t);
      if (every) bad("This line is about whole pictures, and every is about the parts of one.", "It belongs to the picture itself: pics every 0.1s", t);
      if (cue?.sign < 0) bad("With this line, pictures stay until the next sentence begins.", "A picture can say for itself that it goes earlier: circle(1) until next - 0.5s", t);
      ways[x.goes ? "go" : "come"] ??= x;
    }
    if (!x.none) bad("This line says how the pictures come and go.", `Write it like this: pictures by rise in 0.3s until next by cut`, t);
    return ways;
  }
  // The definition that gives a name its value in a scene, or in the film around it
  const valueOf = (name, defs, around) => [defs, around].map((ds) => ds.findLast((d) => !d.params && namesOf(d).includes(name))).find(Boolean);
  // after 0.3s, as a part of a cue
  const later = (wait) => ({ sign: 1, [written(wait) ? "shift" : "wait"]: wait });
  // x = 5 below a sentence: from there on, x has this value. With a time, as in x = 5 on "five" in 1s, it goes there through
  // all values in between, and x = ..5 takes as long as the sentence. Everything that uses x changes with it. was: the
  // definition that x has. The result is one node for each part of x = ..3 on "three"..5 on "five".
  function onward(shot, was) {
    const t = next(),
      op = next(),
      goes = at(".."),
      more = { name: t.v, nameSpan: span(t.s, t.e), op: span(op.s, op.e), goes },
      moves = [];
    if (!was) bad(`In this film, ${t.v} has no value yet that it could go on from.`, `Give it one above, for example at the beginning of the scene: ${t.v} = 0`, t);
    if (goes) {
      const begun = node("block", op.s, { none: true }),
        ranges = [],
        // The dots in front of a stop
        dots = (x) => ((t) => span(t.s, t.e))(T.findLast((t) => t.k === "op" && t.v === ".." && base + t.s < x.s));
      let a = expr(0, begun),
        dye = null,
        by = null; // in x = ..3 in 1s..9 on "nine" by 1, the steps are for all of it
      for (; a !== begun; a = a.k === "range" ? a.stops[0] : a.a) a.k === "range" ? ranges.unshift(a) : (dye ??= a);
      if (dye) ((stops) => stops.push({ ...dye, a: stops.pop() }))(ranges.at(-1).stops);
      for (const { stops, cue, wait, time, op, by: own } of ranges) {
        by ??= own;
        let from = 1;
        for (const c of cue?.legs ?? [cue ?? { to: stops.length - 1, span: op, ...(wait && later(wait)) }]) {
          const all = stops.slice(from, (from = c.to + 1));
          moves.push(node("move", t.s, { ...more, op: dots(all[0]), stops: all, cue: { ...c, to: all.length, legs: null }, time: c.time ?? time }));
        }
      }
      moves.forEach((m, i) => {
        m.by = by;
        if (i) m.s = m.op[0];
        if (moves[i + 1]) m.e = moves[i + 1].op[0];
      });
    } else {
      counts = true;
      let a = value(),
        c = { cue: null, wait: null, takes: null, by: null };
      if (a.k === "cue" && !a.goes) {
        // In x = card by pop on "card", the motion and its time belong to the card.
        const cut = a.how?.k === "name" && a.how.name === "cut" && !made().has("cut"),
          own = (a.how && !cut) || a.every;
        c = { ...c, cue: a.cue, wait: a.wait, by: a.by, cut, takes: own ? null : a.takes };
        a = own ? { ...a, cue: null, wait: null } : a.a;
      }
      moving(c);
      counts = false;
      if (c.how || c.every) bad(`This belongs to a picture, and ${t.v} is a value.`, null, T[i - 1]);
      // The first value would never be seen.
      if (!c.cue && !c.wait && !c.takes && (was.moves?.at(-1) ?? was).below === shot.s) bad(`Below this sentence, ${t.v} already has another value.`, `If it changes once more, say when, with a word of the sentence: ${t.v} = ${src.slice(a.s - base, a.e - base)} on "word"`, t);
      const cue = { ...(c.cue ?? { span: more.op, ...(c.wait && later(c.wait)) }), to: 1 };
      moves.push(node("move", t.s, { ...more, stops: [dyed(a)], cue, time: c.takes, by: c.by, cut: c.cut }));
    }
    for (const m of moves) (m.cue.below = m.below = shot.s), (m.of = was.id);
    (was.moves ??= []).push(...moves);
    return moves;
  }

  const body = items(null);
  return node("block", 0, { ...body, root: base === 0 });
}
