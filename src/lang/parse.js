// Turns tokens into a tree. Nodes are plain objects: { k: kind, s, e: span, id, ... }.
import { Fault, lex } from "./lex.js";
import { curly, wordsOf } from "./captions.js";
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
  const T = lex(src);
  let i = 0,
    bars = 0,
    flowing = 0,
    heading = false; // in what stands before a { that belongs to an if, a loop, a scene or a flow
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
        if (t.v === "%") bad("“%” doesn’t mean anything here.", "For a remainder, write 7 mod 2. A percentage has no space in it: 7%.");
        if (t.v === "=>") bad("“=>” makes a function without a name.", "To name one, write f(x) = x².");
        if (t.v === ":" && T[i + 1].v === "=") bad("One “=” is enough.", "Write it as x = 3.");
        if (t.v === "=") bad("There is no name to the left of this “=”.", "Write a name before it, like x = 3 or f(x) = x².");
        bad(`Unexpected “${t.v}”.`, advice(t));
      }
    }
    return body;
  }
  function block() {
    const s = need("{").s,
      was = [bars, depth, heading];
    // In a block that is inside parentheses, a new line ends a line again.
    bars = depth = 0;
    heading = false;
    const body = items("}");
    [bars, depth, heading] = was;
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
        params = inputs();
        if (at("?")) {
          next();
          why = true;
        }
      }
      need("=");
      if (at("..")) bad("This range has no beginning.", `Below a sentence of a film, ${id} = ..3 goes on from the value that ${id} has. Anywhere else a range needs both of its ends, like ${id} = 0..3.`);
      body.defs.push(node("def", t.s, { name: why ? id + "?" : id, nameSpan, params, why, a: expr() }));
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
      const p = t.k === "name" || i === edge ? 0 : LEVEL[t.v];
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
        // In dots for k in 1..5 by pop, the word after by is how the dots come and not a step.
        const step = () => !by && at("by") && !motion(i + 1) && (next(), (by = undyed(expr(p))));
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
  // A loop with braces is a line of its own. Braces in the next line are another picture.
  function goesOn() {
    if (!T[i].nl || bracketed() || at("in")) return true;
    if (at("by")) return motion(i + 1) || (T[i + 1].k === "name" && !T[i + 1].nl);
    if (!at("for") && !at("if")) return cued(i) || goes(i) || timed("after") || timed("every");
    let j = i + 1;
    while (T[j].k !== "eof" && !T[j].nl && !opAt(j, "{") && T[j].v !== "then") j = opAt(j, "(") || opAt(j, "[") ? Math.max(close(j), j + 1) : j + 1;
    return opAt(j, "{") ? T[j].nl : T[j].v !== "then";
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
  let edge = -1;
  // Where the picture that begins here ends, if the next line of the film begins with a +. That one is another picture.
  function adding() {
    for (let j = i, depth = 0; T[j].k !== "eof"; j++) {
      const { k, v, nl } = T[j],
        opens = k === "op" && "([{".includes(v);
      if (nl && !depth && j > i) {
        if (opAt(j, "+")) return j;
        if (opens || ["num", "str"].includes(k) || (k === "name" && !["by", "on", "after", "every", "until"].includes(v))) break;
      }
      if (opens) depth++;
      else if (k === "op" && ")]}".includes(v) && --depth < 0) break;
    }
    return -1;
  }
  // The same for a value below a sentence. It goes on with the + if that line is indented more.
  const unlessIndented = () => ((j) => (j > 0 && indent(T[j].s) <= indent(T[i].s) ? j : -1))(adding());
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
      const time = undyed(expr(LEVEL["+"]));
      // A time like 0.1s * k is known only while the program runs, so the picture waits for that long after the word.
      cue[written(time) && !cue.next ? "shift" : "wait"] = time;
    }
    return cue;
  }
  const written = (n) => n.k === "num" || (n.k === "name" && !!UNITS[n.name]) || (n.k === "bin" && n.op === "*" && written(n.a) && written(n.b));
  // After a picture or a range, "after" and "every" are followed by a time.
  const timed = (w) => T[i].k === "name" && T[i].v === w && !T[i + 1].nl && (["num", "name"].includes(T[i + 1].k) || (opAt(i + 1, "(") && T[i + 1].sp));
  // Whether a word after "by" names a way to come, and not a step of a range: by wipe(top), and by swing(90°) if swing has
  // more inputs than that, because it gets the picture and a number from the film. In by steps(3), the call is a number.
  const motion = (j) => {
    if (T[j].k !== "name") return opAt(j, "(") && close(j) > 0 && opAt(close(j), "=>");
    const inputs = made().get(T[j].v);
    return inputs == null ? MOTIONS.has(T[j].v) : !(opAt(j + 1, "(") && !T[j + 1].sp) || inputsAt(j + 1) < inputs;
  };
  // The functions that this program defines, and how many inputs without a value each one has
  let own = null;
  function made() {
    if (own) return own;
    own = new Map();
    T.forEach((t, j) => {
      if (t.k !== "name" || own.has(t.v) || !opAt(j + 1, "(") || T[j + 1].sp) return;
      const end = close(j + 1);
      if (end > 0 && opAt(end, "=")) own.set(t.v, inputsAt(j + 1, true));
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
      else if (counts && !c.how && !c.by && at("by") && !motion(i + 1)) c.by = time();
      else if (!c.how && at("by")) {
        next();
        c.how = is("name") && opAt(i + 1, "=>") ? lambda() : opAt(i, "(") && close(i) > 0 && opAt(close(i), "=>") ? lambda() : undyed(expr(LEVEL[".."]));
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
    const s = T[i].s,
      params = at("(") ? inputs() : [pattern()];
    need("=>");
    return node("lambda", s, { params, body: expr() });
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
  function postfix(a, noPower, noTint) {
    for (;;) {
      const t = T[i];
      if (t.nl && !at(".") && !dyes(t, a)) break;
      // row(40) { … } gives a function a block as its first input, and photo.clip { … } as the first one after the photo.
      if (at("{") && !heading && (a.k === "name" || (((a.k === "call" && a.fn.k === "name") || a.k === "dot") && !a.block)) && !a.paren) {
        const { s } = a,
          given = { args: [{ name: null, a: block() }, ...(a.args ?? [])], block: true };
        a = a.k === "dot" ? node("dot", s - base, { a: a.a, name: a.name, nameSpan: a.nameSpan, ...given }) : node("call", s - base, { fn: a.fn ?? a, ...given });
      } else if (at("(") && !t.sp && a.k !== "num") a = node("call", a.s - base, { fn: a, args: args() });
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
      const test = headed(expr);
      let yes, no;
      // The lines after "if test {" are lines of the page, and "then { … }" is one picture.
      const wide = !at("then");
      if (wide) yes = block();
      else next(), (yes = expr());
      if (!at("else")) return node("if", t.s, { test, yes, no: nothing(), wide });
      next();
      no = expr(1.5); // in "if … else b for x in xs" the loop is around the whole choice
      return node("if", t.s, { test, yes, no, wide });
    }
    if (at("for")) {
      const { clauses, test } = headed(loops);
      return freed(node("for", t.s, { clauses, test, body: block(), wide: true }), clauses);
    }
    if (at("flow")) {
      next();
      const from = headed(() => postfix(primary()));
      flowing++;
      const body = block();
      flowing--;
      return node("flow", t.s, { from, body });
    }
    if (at("film")) {
      next();
      const change = changes(),
        open = need("{").s;
      return node("film", t.s, { ...reel("film"), open, change });
    }
    if (is("eof")) bad("The program ends in the middle of a thought.", null, { ...t, s: Math.max(0, t.s - 1) });
    if (t.v === "/" && prev()?.v === "/") bad("Comments start with two dashes.", "Like this: -- a note", prev());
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
      moves = [];
    let own = null, // the scene for sentences that aren't in one
      ways = null;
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
      // Text on its own is narration. "words".above(it) is drawn, also if .above(it) is on the next line.
      const [t, after] = [T[i], T[i + 1]],
        dotted = after.k === "op" && after.v === ".",
        drawn = dotted || (!after.nl && (after.k === "color" || cued(i + 1) || goes(i + 1) || (after.k !== "str" && ["by", "after", "every"].includes(after.v))));
      if (is("str") && !drawn) {
        const { marks, ...say } = unbroken(text(true));
        if (!say.raw.trim()) bad("This sentence has no words.", "For silence, write how long it is: pause 2s", t);
        said = sayable({ ...say, marks: marks?.map(unbroken) });
        shoot({ say, quote: marks ? quoted(say, marks) : said.quote }, say.s);
      } else if (is("name") && t.v === "scene" && after.k === "str") {
        next();
        if (what === "scene") bad("A scene can’t be inside another scene.", "Close the first one with } before this line.", t);
        const title = text(),
          change = changes();
        if (!at("{")) bad("The lines of a scene are in braces.", `Write it like this: scene "${title.raw}" { … }`);
        next();
        settle();
        own = null;
        scenes.push(node("scene", t.s, { title, ...reel("scene", defs), change }));
      } else if (is("name") && t.v === "pause" && after.k === "num" && !after.nl) {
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
        edge = shot ? unlessIndented() : -1;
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
        if (!n.nl && !["eof", "str"].includes(n.k) && !at(";") && !at("}") && !["scene", "pause"].includes(n.v)) bad(`Unexpected “${n.v}”.`, advice(n));
      }
      if (own) own.e = prev().e;
      if (at(";")) next();
    }
    next();
    settle();
    said = null;
    if (what === "film") return { scenes, defs, under, over, moves, ways };
    if (!own) bad("There is no sentence in this scene.", 'A scene needs words, in "double quotes". For a silent one, write how long it is: pause 2s', prev());
    return { defs, under, shots: own.shots, moves, ways };
  }
  // pictures by rise in 0.3s until next by cut: how the pictures of a film or a scene come and go that don't say so themselves.
  // The words after it are read as if they were about a picture with nothing in it.
  const usually = () => is("name") && T[i].v === "pictures" && !T[i + 1].nl && ["by", "until"].includes(T[i + 1].v) && !made().has("pictures") && !T.some((t, j) => t.v === "pictures" && opAt(j + 1, "="));
  function usual() {
    const t = next(),
      ways = { come: null, go: null };
    edge = -1;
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
      let a = expr(),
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
