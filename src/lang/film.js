import { Compiler, numberOf, vows } from "./check.js";
import { filled, plain, spelled, split, unmarked, wording, wordsOf, lines as written } from "./captions.js";
import { Fault } from "./lex.js";
import { clean } from "./type.js";
import { STD } from "./std.js";
import { MOTIONS, named, ranged } from "./parse.js";
import { looks } from "./flow.js";
import { NUM, TIME, describe, pic } from "./types.js";
import { ARRIVE } from "./run.js";
const P = Compiler.prototype;
// Whether this is the number of a line like x = 5 below a sentence, where x has its new value at once
P.turns = function (id) {
  return !this.dials.has(id) && this.timed.get(id)?.k === "move";
};
// A film is a list of sentences with pictures. The words set the timing: each shot lasts as long as it takes to say, its
// ranges play during that time, and each picture is blended into the next one.
P.x_film = function (n, S) {
  if (this.film) this.fail(n, "A program can only have one film.", "Put all sentences below the same “film”, and use scenes to divide them.");
  if (!n.scenes.length) this.fail(n, "This film has no sentences.", 'For example: film { "This is a circle." circle(1) }');
  const inner = this.scope(S, S, { wide: true });
  this.declare(n, inner);
  // The names of a scene are known in all of it. A name of the film can get a new value in a scene, from the names there.
  const scopes = n.scenes.map((scene) => this.scope(inner, S, { wide: true })),
    places = (this.places = new Map(n.moves.map((m) => [m, inner])));
  n.scenes.forEach((scene, k) => {
    this.declare(scene, scopes[k]);
    for (const m of scene.moves ?? []) places.set(m, scopes[k]);
    for (const d of scene.defs)
      for (const name of d.below == null ? [] : d.pattern ? named(d.pattern) : [d.name])
        if (inner.vars.has(name)) this.fail(d, `“${name}” already has a value in the whole film.`, d.params || d.pattern ? "Give this one another name." : `If ${name} should change here, write its first value above the scenes.`);
  });
  this.sooner = new Set([...n.scenes, { ...n, shots: n.scenes.flatMap((x) => x.shots) }].flatMap(sooner));
  const film = (this.film = { shots: [], scenes: [], span: [n.s, n.e] }),
    early = new Set(),
    used = [[early, 0, true]];
  // What is only heard isn't a part of the picture, and neither is what says how somebody speaks. The result has the lines that
  // are seen and the functions for the others. from: the number of the shot with them. all: whether they are for the whole film
  const sorted = (lines, T, from, all = false) => {
    const kinds = new Map(lines.map((x) => [x, this.unseen(x, T)])),
      of = (kind) => lines.filter((x) => kinds.get(x) === kind),
      make = (lines, type, code) => {
        if (!lines.length) return "";
        const log = new Set(),
          out = { lines: [] },
          U = this.scope(T, S, { out, shot: new Map() });
        used.push([log, from, all, true]);
        this.dialLogs.push(log);
        this.sounding = true;
        try {
          const [open, close] = code.split("…"),
            each = lines.map((x) => this.js(type === "voice" ? this.spokenBy(x, U) : this.toPic(this.settle(this.ev(soundly(x, (...why) => this.fail(...why)), U), x, U), x, U)));
          return `${type}: () => { ${out.lines.join("\n")}\nreturn ${open}${each.join(", ")}${close}; }, `;
        } finally {
          this.sounding = false;
          this.dialLogs.pop();
        }
      };
    return { seen: of(null), code: make(of("heard"), "heard", "R.group([…])") + make(of("voice"), "voice", "Object.assign({}, …)") };
  };
  // The code for some lines of the film, the calls that draw them, and the dials and cues in it. leaving: those of the lines
  // that go with the first word
  const drawn = (nodes, up, log, leaving) => {
    if (!nodes.length) return null;
    const out = { lines: [] },
      shot = new Map(),
      heard = new Set();
    this.dialLogs.push(log, heard);
    try {
      // Each line is only drawn again if something in it has changed or moves.
      const line = (x) => {
          const own = { lines: [] },
            T = this.scope(up, S, { out: own, shot }),
            v = this.toPic(this.settle(this.ev(x, T), x, T), x, T),
            code = [...own.lines, `return ${this.js(v)};`],
            uses = this.usesOf(code);
          if (uses && !/^return R\.drawAgain\([^()]*\)/.test(code[0])) return { ...v, e: `R.again(${this.memory()}, [${uses.join(", ")}], () => {\n${code.join("\n")}\n})` };
          out.lines.push(...own.lines);
          return v;
        },
        pics = nodes.map((x) => line(paged(x))),
        t = pics.map((p) => p.t).reduce((a, b, i) => this.layers(a, b, nodes[i])),
        v = this.whole(this.val(t, this.together(pics, nodes, true, leaving), true), nodes[0]),
        code = `() => { ${out.lines.join("\n")}\nreturn ${this.js(v)}; }`,
        // The names that get another value below a sentence, by the numbers of these lines
        turns = [...heard].filter((id) => this.turns(id));
      return { t: v.t, calls: shot, code: turns.length ? `R.turning([${turns}], ${code})` : code };
    } finally {
      this.dialLogs.pop();
      this.dialLogs.pop();
    }
  };
  // How the pictures come and go that don't say so themselves. A scene has the ways of the film unless it names its own.
  const usual = ({ come, go } = {}, T, was = {}) => ({
      come: come ? `{ ${this.manner(come, T, pic("*"))} }` : was.come,
      go: go ? (go.cue.rest ? null : `{ ${this.manner(go, T, pic("*"))}${go.cue.wait ? `wait: ${this.js(this.number(go.cue.wait, T, TIME))}, ` : ""} }`) : was.go,
      stay: go ? go.cue.rest && go : was.stay,
      next: go ? !!go.cue.next : was.next,
    }),
    code = ({ come, go }) => (come || go ? `[${come ?? "null"}, ${go ?? "null"}]` : ""),
    ways = usual(n.ways ?? {}, inner);
  // What is there during the whole film
  const whole = sorted([...n.under, ...n.over], inner, 0, true),
    [under, over] = [false, true].map((top) => drawn(whole.seen.filter((x) => (n.over.includes(x) || this.isCaptions(x, inner)) === top), inner, early)),
    around = new Map([...(under?.calls ?? []), ...(over?.calls ?? [])]);
  this.tell(around);
  let shown = new Map(); // the calls in the picture before this one
  // A function of the old picture, the new one and a number from 0 to 1 draws what is seen between two scenes.
  const change = ({ by, takes }) => {
    const f = this.motionOf(by, inner, 3, 2);
    // By mix, the last picture of a scene turns into the first one of the next, as between two sentences.
    if (f.t.std === "mix") return `mixes: true, ${takes ? `takes: ${this.js(this.number(takes, inner, TIME))}, ` : ""}`;
    if (f.t.k !== "fn") this.fail(by, `The change between two scenes is a function, and this is ${describe(f.t)}.`, CHANGE);
    // By a motion of one picture, such as wipe, the new picture comes in over the old one.
    const far = plays(f, 1, 2),
      inputs = f.t.std ? (MOTIONS.has(f.t.std) ? 2 : f.t.std === "push" ? 3 : 0) : wants(f) + far;
    if (inputs !== 2 && inputs !== 3) this.fail(by, "The change between two scenes is a function of the old picture, the new one and a number from 0 to 1.", CHANGE);
    const g = this.fnFor(f, [pic("*"), ...(inputs === 3 ? [pic("*")] : []), NUM], by, far);
    if (!["pic", "text"].includes(g.ret.k)) this.fail(by, `The change between two scenes has to be a picture, and this function gives ${describe(g.ret)}.`, CHANGE);
    const change = inputs === 3 ? g.name : `(a, b, k) => R.group([a, ${g.name}(b, ${(f.t.std ? STD[f.t.std].soft : f.t.soft) ? "R.smooth(0, 1, k)" : "k"})])`;
    return `by: ${change}, takes: ${takes ? this.js(this.number(takes, inner, TIME)) : this.lasting(f) ?? (f.t.std === "cut" ? 0 : 0.5)}, `;
  };
  const scenes = n.scenes.map((scene, k) => {
    const T = scopes[k],
      from = film.shots.length,
      log = new Set(),
      mine = usual(scene.ways ?? {}, T, ways),
      begins = sorted(scene.under, T, from),
      lines = scene.shots.map((shot, i) => sorted(shot.shown, T, from + i)),
      base = drawn(begins.seen, T, log),
      stays = new Map([...around, ...(base?.calls ?? [])]);
    used.push([log, from]);
    if (!k || (scene.change ?? n.change)?.by.name !== "mix") shown = new Map();
    this.tell(base?.calls ?? new Map(), shown, around);
    let last = [];
    const came = new Map(), // the sentence below which each line stands
      staying = stayers(lines.map((x) => ({ shown: x.seen })), scene.shots, (this.held ??= new Set()), mine.stay);
    const shots = scene.shots.map((shot, i) => {
      const kept = shot.adds ? last : staying[i],
        { seen } = lines[i];
      for (const x of seen) came.set(x, i);
      const log = new Set(),
        below = [n, scene].flatMap((x) => [...x.defs, ...(x.moves ?? [])]).filter((x) => x.below === shot.s),
        turns = !!shot.goesOn || below.some((x) => this.sooner.has(x)),
        // Below a sentence with x = 3 and no picture, everything stays except for what goes until next. If that is said for
        // all pictures, the ones that show x stay as well.
        names = new Set(below.map((x) => x.name)),
        goes = turns ? last.filter((x) => this.goesNext(x, T) ?? (mine.next && !this.shows(x, names, T))) : [],
        rest = goes.length ? last.filter((x) => !goes.includes(x)) : null,
        nodes = shot.adds ? [...kept, ...seen] : seen.length ? joined(seen, kept, last, (n) => this.text(n)) : rest ? (rest.length ? rest : [nothing(shot.say)]) : [],
        pic = drawn(nodes, T, log, staying[i].leaving),
        say = this.one(shot.say, T);
      if (pic) {
        last = nodes;
        for (const other of [under, over, base]) if (other) this.layers(other.t, pic.t, seen[0]);
        this.tell(pic.calls, shown, stays);
        shown = i ? pic.calls : new Map([...pic.calls, ...stays]);
      }
      used.push([log, film.shots.length]);
      for (const x of shot.rests) this.number(x, T, TIME);
      const to = Math.max(shot.say.e, ...[...shot.shown, ...(shot.says ?? []), ...below].map((x) => x.e));
      film.shots.push({ say: { raw: shot.say.raw, span: [shot.say.s, shot.say.e] }, span: [shot.say.s, to], ...(shot.who && { who: shot.who.name }), rests: shot.rests, silent: !!shot.silent, ...(shot.quote?.all && !knows(T, "said") && { quoted: true }), dials: [], shows: !!pic, turns, scene: film.scenes.length });
      const known = shot.say.fixed?.some((x) => x !== "null") ? `known: [${shot.say.fixed.join(", ")}], ` : "";
      // A line that stays keeps its place on the page, and the new ones go on below it.
      const since = i - Math.min(i, ...nodes.map((x) => came.get(x) ?? i));
      return `{ say: ${this.js(say)}, ${known}${since ? `since: ${since}, ` : ""}${lines[i].code}${shot.who ? this.speaker(shot.who, T) : ""}pic: ${pic?.code ?? "null"} }`;
    });
    this.unused(scene, T);
    film.scenes.push({ title: scene.title?.raw ?? null, from, to: film.shots.length, span: [scene.s, scene.e] });
    const by = k ? (scene.change ?? n.change) : null,
      title = scene.title?.raw.includes("{") ? `title: ${this.js(this.one(scene.title, T))}, ` : "";
    return `{ ${title}${by ? change(by) : ""}${code(mine) && `ways: ${code(mine)}, `}${begins.code}under: ${base?.code ?? "null"}, shots: [${shots.join(", ")}] }`;
  });
  this.unused(n, inner);
  this.plays = used;
  this.pronounce(n.says, 0, film.shots.length, inner);
  n.scenes.forEach(({ says, shots }, k) => {
    const { from, to } = film.scenes[k];
    this.pronounce(says, from, to, scopes[k]);
    shots.forEach(({ says }, i) => this.pronounce(says, from + i, from + i + 1, scopes[k]));
  });
  return this.val({ k: "film" }, `R.film([${scenes.join(", ")}], ${under?.code ?? "null"}, ${over?.code ?? "null"}${code(ways) || whole.code ? `, ${code(ways) || "undefined"}` : ""}${whole.code && `, { ${whole.code}}`})`, true);
};
// A line that says how somebody speaks
P.spokenBy = function (n, S) {
  const log = new Set();
  if (["cue", "tint", "for", "block"].includes(n.k)) this.fail(n, "voice stands on a line of its own.", "Somebody speaks in the same way from the beginning of a sentence to its end. For example: voice(pace: 0.9)");
  this.dialLogs.push(log);
  const v = this.ev(n, S);
  this.dialLogs.pop();
  if (log.size) this.fail(n, "How somebody speaks can’t change in the middle of a sentence.", "Use a plain number, like voice(pace: 0.9), below each sentence that should be different.");
  return v;
};
// The function that says how another speaker than the narrator speaks
P.speaker = function (n, S) {
  const like = `A speaker is defined like this: ${n.name} = voice("a friendly computer")`;
  if (!knows(S, n.name)) this.fail(n, `Nobody called ${n.name} speaks in this program.`, like);
  const out = { lines: [] },
    v = this.spokenBy(n, this.scope(S, S, { out }));
  if (v.t.k !== "voice") this.fail(n, `${n.name} isn’t a speaker, but ${describe(v.t)}.`, like);
  return `who: () => { ${out.lines.join("\n")}\nreturn ${this.js(v)}; }, `;
};
// A word as it is said, with the marks that it has in the sentence: “Gemma’s,” with “Jemma” is “Jemma’s,”. If it has marks of its
// own at its end, these count. owns: whether the ’s wasn't a part of what it stands for
const OPEN = /^[“‘"'(\[]*/,
  CLOSE = /[.,;:!?…”’"')\]—–-]*$/;
const uttered = (word, as, owns) => OPEN.exec(word)[0] + as + (owns ? "’s" : "") + (CLOSE.exec(as)[0] ? "" : CLOSE.exec(word)[0]),
  // The same ending in sounds, as in Jack’s, Liz’s and Gemma’s
  ending = (ipa) => (/(?:[szʃʒ]|tʃ|dʒ)$/.test(ipa) ? "ɪz" : /[ptkfθ]$/.test(ipa) ? "s" : "z");
// Notes in these shots which words aren't said as they are written, { the number of the word: { text } or { ipa } }. What stands
// closer to a sentence counts, so this is called for the film first and for the sentences last.
P.pronounce = function (says = [], from, to, S) {
  const { shots } = this.film,
    where = to - from === 1 ? "in this sentence" : to - from < shots.length ? "in this scene" : "in this film";
  for (const { of, as, until, from: since, s, e } of says) {
    const words = split(of.raw),
      // A dash on its own goes with the word before it.
      spoken = /^\/.+\/$/.test(as.raw) ? [as.raw] : unmarked(as.raw).split(" ").reduce((all, w) => (split(w).length || !all.length ? [...all, w] : [...all.slice(0, -1), `${all.at(-1)} ${w}`]), []),
      parts = of.raw.split(/…|\.\.\./).filter((x) => split(x).length),
      exact = /\p{Lu}/u.test(of.raw),
      places = [];
    for (const x of [until, since]) if (x && !this.sameDim(this.number(x, S).t.d, "")) this.fail(x, "This is a share of the word, so it needs no unit but percent.", `Like this: say "k" as "killed" until 42%`);
    // "two … two" is the second one.
    if (parts.length > 1) places.push(said({ shots }, { shot: from, word: 0 }, to, of.raw));
    else for (let i = from; i < to; i++) for (let k = 0, x; (x = find(shots[i].say.raw, of.raw, k, exact, true)); [, k] = x) places.push({ shot: i, word: x[0], next: x[1] });
    if (!places.some(Boolean)) this.fail(of, `“${of.raw}” isn’t said ${where}.`, exact ? "Capital letters have to be the same as in the sentence." : null);
    const many = split(parts.at(-1)).length;
    if (many > 1 && spoken.length !== many) this.fail({ s, e }, `“${of.raw}” has ${many} words, and “${as.raw}” has ${spoken.length}.`, "Each word has its own time in the film, so both need the same number of words. One word can become several.");
    for (const { shot, word } of places)
      (many > 1 ? spoken : [spoken.join(" ")]).forEach((w, k) => {
        const ipa = /^\/(.+)\/$/.exec(w)?.[1],
          written = wordsOf(shots[shot].say.raw)[word + k],
          owns = /['’]s\P{L}*$/u.test(written) && !/['’]s\P{L}*$/u.test(wordsOf(parts.at(-1))[k]);
        (shots[shot].as ??= {})[word + k] = { ...(ipa ? { ipa: ipa + (owns ? ending(ipa) : "") } : { text: uttered(written, plain(w), owns) }), ...(until && { until }), ...(since && { from: since }) };
      });
  }
};
// The name of a sound, as a function without inputs. So each place where it stands plays the sound anew and has a clock of its own.
P.playing = function (name, S) {
  const b = binding(S, name);
  if (!b?.def?.a || b.def.params || b.def.moves?.length) return null;
  if (b.plays === undefined) {
    b.plays = null;
    if (this.unseen(b.def.a, b.scope) === "heard") {
      const body = b.def.a;
      b.plays = { t: { k: "fn", def: { uid: ++this.ids, name, clauses: [{ params: [], body, node: b.def }], scope: b.scope, inst: new Map(), node: b.def } }, dyn: false };
      this.names.set(b.def.id, { t: { k: "pic", d: "*", tint: "" }, tint: "", name });
    }
  }
  return b.plays;
};
const binding = (S, name) => (S ? (S.vars.get(name) ?? binding(S.up, name)) : null);
// What a line of a film is if it isn't a picture: "heard" if all of its parts are sound or music, and "voice" if it says how somebody
// speaks. own: the names in the blocks and the functions around it. known: what it is in, so that this comes to an end
P.unseen = function (n, S, own = new Map(), known = []) {
  const all = (nodes, T = S, names = own, path = known) => {
    let kind = null;
    for (const [i, x] of nodes.entries()) {
      const its = x && this.unseen(x, T, names, path);
      if (!its || (i && its !== kind)) return null;
      kind = its;
    }
    return kind;
  };
  if (["cue", "tint"].includes(n.k)) return all([n.a]);
  if (n.k === "for") return all([n.body]);
  if (n.k === "if") return all(n.no?.none ? [n.yes] : [n.yes, n.no]);
  if (n.k === "list") return all(n.list);
  if (n.k === "block") {
    const names = new Map(own);
    for (const d of n.defs) if (!d.params && !d.pattern) names.set(d.name, { n: d.a, S, own: names });
    return all(n.shown.filter((x) => !vows(x)), S, names);
  }
  const { name } = n.k === "call" ? n.fn : ["name", "dot"].includes(n.k) ? n : {},
    given = n.k === "dot" ? [{ a: n.a }, ...(n.args ?? [])] : (n.args ?? []),
    local = n.k === "name" && own.get(name);
  if (!name) return null;
  if (local) return all([local.n], local.S, local.own);
  const b = binding(S, name);
  if (b) {
    if (known.includes(b)) return null;
    const { clauses = [], scope } = b.val?.t.def ?? {};
    if (!clauses.length) return all([b.def?.a], b.scope ?? S, new Map(), [...known, b]);
    return all(clauses.map((c) => c.body), scope ?? S, new Map(clauses[0].params.flatMap((p, i) => ((x) => (x ? [[p.name, { n: x.a, S, own }]] : []))(given.find((x) => x.name === p.name) ?? given[i]))), [...known, b]);
  }
  if (["sound", "music"].includes(name)) return "heard";
  if (name === "voice") return "voice";
  const shown = given.filter((_, i) => ["pic", "look", "list"].includes(STD[name]?.params[i]?.kind));
  return shown.length ? all(shown.map((x) => x.a)) : null;
};
// What is only heard comes and goes by fade or by cut, and not by a motion for pictures. With a time alone, it is a fade.
const INSIDE = { cue: ["a"], tint: ["a"], for: ["body"], if: ["yes", "no"], block: ["shown"] };
function soundly(n, fail) {
  if (Array.isArray(n)) return n.map((x) => soundly(x, fail));
  const { how, takes } = n;
  if (!INSIDE[n.k] || n.none) return n;
  if (how?.k === "name" && MOTIONS.has(how.name) && !["fade", "cut"].includes(how.name)) fail(how, `“${how.name}” is a motion for pictures.`, "A sound comes and goes by fade or by cut.");
  return { ...n, ...(takes && !how && { how: { ...takes, k: "name", name: "fade" } }), ...Object.fromEntries(INSIDE[n.k].map((k) => [k, soundly(n[k], fail)])) };
}
// Whether the program itself has something of this name
const knows = (S, name) => !!binding(S, name);
// The cue with which a line goes: the one in x until next, also in a loop
function going(x) {
  while (x && !x.goes) x = x.k === "for" ? x.body : x.k === "if" ? x.no?.none && x.yes : ["cue", "tint"].includes(x.k) && x.a;
  return x || null;
}
// Whether a line goes with the next sentence. It can say so itself, or the picture or the function that it names does. If
// nothing says when it goes, this is undefined.
P.goesNext = function (x, S, known = new Set()) {
  const own = going(x);
  if (own) return !!own.cue.next;
  while (x?.k === "for" || x?.k === "if") x = x.k === "for" ? x.body : x.no?.none && x.yes;
  if (x?.k === "block" && x.shown.length === 1) return this.goesNext(x.shown[0], S, known);
  const n = x && called(x)?.n,
    name = n?.k === "call" ? n.fn.name : n?.name;
  if (!name || known.has(name)) return;
  known.add(name);
  let b = null;
  for (let s = S; s && !b; s = s.up) b = s.vars.get(name);
  const a = b?.def?.a ?? b?.val?.t.def?.clauses[0].body;
  if (a) return this.goesNext(a, b.scope ?? S, known);
};
// Whether a line shows the value of one of these names, also by what it calls
P.shows = function (x, names, S, known = new Set()) {
  if (!x || typeof x !== "object" || !names.size) return false;
  if (x.k === "name" && names.has(x.name)) return true;
  const name = { name: x.name, dot: x.name, call: x.fn?.name }[x.k];
  if (name && !known.has(name)) {
    known.add(name);
    let b = null;
    for (let s = S; s && !b; s = s.up) b = s.vars.get(name);
    const scope = b?.scope ?? S;
    if (this.shows(b?.def?.a, names, scope, known)) return true;
    // The inputs of a function can have the same names.
    for (const { params, body } of b?.val?.t.def?.clauses ?? []) if (this.shows(body, new Set([...names].filter((n) => !params.some((p) => p.name === n))), scope, known)) return true;
  }
  return Object.values(x).some((y) => this.shows(y, names, S, known));
};
// Which of these lines leave at a word, as { its number: the id of its cue }
P.passing = function (nodes) {
  const all = nodes.map(going).flatMap((x, i) => (x?.cue.text && !x.cue.wait ? [`${i}: ${x.id}`] : []));
  return all.length ? `, { ${all.join(", ")} }` : "";
};
// Whether a line above the scenes draws the captions, maybe by a name for them or in a block with other things. It lies over all pictures.
P.isCaptions = function (n, S, known = new Set(), own = new Map()) {
  if (!n || known.has(n)) return false;
  known.add(n);
  if (["cue", "tint", "dot"].includes(n.k)) return this.isCaptions(n.a, S, known, own);
  if (n.k === "block") return (own = new Map([...own, ...n.defs.map((d) => [d.name, d.a])])), n.shown.some((x) => this.isCaptions(x, S, known, own));
  const name = n.k === "name" ? n.name : n.fn?.name;
  if (own.has(name)) return this.isCaptions(own.get(name), S, known, own);
  let b = null;
  for (let s = S; s && !b; s = s.up) b = s.vars.get(name);
  return b ? this.isCaptions(b.def?.a ?? b.val?.t.def?.clauses[0].body, S, known) : name === "captions";
};
// The names that get their first value below a sentence of this scene, or of a film without scenes, and are used before it
function sooner({ defs, under, shots }) {
  const used = new Map(), // where each name is used first
    see = (n, at) => {
      if (n?.k === "name") used.set(n.name, Math.min(at, used.get(n.name) ?? at));
      for (const [k, x] of Object.entries(n ?? {})) if (x && typeof x === "object" && k !== "moves") see(x, at);
    };
  see(under, -1);
  for (const { s, shown } of shots) see(shown, s);
  for (const d of defs) {
    see(d.a, d.below ?? -1);
    for (const m of d.moves ?? []) see(m.stops, m.below);
  }
  return defs.filter((d) => d.below != null && !d.params && !d.pattern && used.get(d.name) < d.below);
}
// A picture with nothing in it: {}
const nothing = ({ id, s, e }) => ({ k: "block", id: `${id}{}`, s, e, defs: [], shown: [], keeps: [], whens: [] });
// { a; b } until "word": the lines of a block that is a line of the page are lines of the page as well.
const paged = (n) => (["cue", "tint"].includes(n.k) ? { ...n, a: paged(n.a) } : n.k === "block" && n.shown.length > 1 ? { ...n, page: true } : n);
// The lines of earlier sentences that are still there in each one, and with them those that go with its first word. A picture
// can stay until a word of a later sentence, or until the end of the scene. held: the lines that have an end to stay for.
// stay: with "pictures until end", what counts for lines that don't say when they go. seen: the lines of each shot
function stayers(seen, shots, held, stay) {
  const all = shots.map(() => Object.assign([], { leaving: new Set() }));
  seen.forEach(({ shown }, i) => {
    for (const x of shown) {
      const c = going(x) ?? stay;
      if (!c) continue;
      if (c.cue.rest) held.add(c.id);
      const find = (text, from) => text && said({ shots }, from, shots.length, text),
        begin = { shot: i, word: 0 },
        { shot: last = i, word } = c.cue.rest ? { shot: shots.length - 1 } : find(c.cue.text, find(opens(c), begin) || begin) || {};
      for (let j = i + 1; j <= last; j++) all[j].push(x);
      if (word === 0 && last > i && !(c.cue.sign > 0)) all[last].leaving.add(x);
    }
  });
  return all;
}
// The lines of a sentence with those that stay. These are still in front of what they were in front of. last: all lines of the
// picture before this one. text: gives the code of a node
function joined(lines, stay, last, text) {
  const all = [...lines],
    // The function or the picture that a line shows: its name and its first input
    heart = (n) => (["cue", "tint", "for"].includes(n.k) ? heart(n.a ?? n.body) : n.k === "if" ? heart(n.yes) : n.k === "dot" && STD[n.name] ? heart(n.a) : n.k === "call" ? [n.fn.name, n.args[0]?.a] : n.k === "dot" ? [n.name, n.a] : n.k === "name" ? [n.name] : []),
    // Whether a new line shows the same thing as one that has gone. If another call of this function stays, only one with the
    // same first input does (see tell).
    same = (x, y) => {
      if (x === y || stay.includes(y)) return x === y;
      const [[a, i], [b, j]] = [heart(x), heart(y)];
      return a != null && a === b && ((i && text(i)) === (j && text(j)) || !stay.some((z) => heart(z)[0] === a));
    };
  for (const x of stay) {
    const under = last.slice(0, last.indexOf(x));
    all.splice(all.findLastIndex((y) => under.some((z) => same(y, z))) + 1, 0, x);
  }
  return all;
}
// Which calls in a picture of the film are the same thing as in the picture before it. The same line always is, and so is a call
// with the same first input, as in card(1); card(2) and then card(2). If none has the same first input as before, the calls of
// a function go together in order, as in bar(10) and then bar(20). around: the calls that are drawn around this picture
P.tell = function (calls, before = new Map(), around = new Map()) {
  const nth = (this.nth ??= new Map()),
    of = (calls, name) => [...calls].filter(([, x]) => x.of === name),
    place = ([id]) => nth.get(id);
  for (const name of new Set([...calls.values()].map((x) => x.of))) {
    const now = of(calls, name),
      was = of(before, name),
      all = new Set([...now, ...was, ...of(around, name)].map(place).filter(Boolean)),
      taken = new Set([...now, ...of(around, name)].map(place)),
      free = was.filter((x) => !taken.has(place(x))),
      take = (x, i) => nth.set(x[0], place(free.splice(i, 1)[0])),
      fresh = () => now.filter((x) => !place(x));
    for (const x of fresh()) if (x[1].by != null) ((i) => i >= 0 && take(x, i))(free.findIndex(([, y]) => y.by === x[1].by));
    const known = was.some((y) => now.some((x) => place(x) === place(y)));
    for (const x of fresh()) {
      if (free.length && !known) take(x, 0);
      else nth.set(x[0], Math.max(0, ...all) + 1), all.add(place(x));
    }
  }
};
// Gives each dial to the first shot that uses it, where it plays and then stays at its end. One that waits for a word
// goes to the shot with that word. A function can be given another text in each scene, so with .spoken it goes to the first
// shot of each scene. around: the dials of what is drawn outside of the film
P.giveOut = function (around) {
  const { film } = this,
    done = new Set();
  if (!film) {
    const [[, cue] = []] = this.cues;
    if (cue && !this.loose) this.fail({ s: cue.span[0], e: cue.span[1] }, cue.next ? "Only in a film is there a next sentence." : "Only the pictures of a film can wait for a word.", 'A film is written like this: film { "Here is a circle." circle(1) on "circle" }');
    return;
  }
  const found = new Map(), // where the last word is said at which a name changes
    shotOf = (s) => film.shots.findIndex((x) => x.say.span[0] === s);
  // heard: no sentence waits for what moves in a sound, and it can go on until a word in another scene. These come last, because
  // what a picture uses too is a movement.
  for (const [ids, from, all, heard] of [[around, 0, true], ...this.plays].sort((a, b) => !!a[3] - !!b[3]))
    for (const id of ids) {
      const cue = this.cues.get(id);
      if (cue?.next) {
        if (!heard) film.parting = true;
        continue;
      }
      const scene = cue?.anew && !all && `${id} ${film.shots[from].scene}`;
      if (done.has(id) || done.has(scene)) continue;
      done.add(scene || id);
      const n = this.timed.get(id),
        to = all || (heard && n.goes) ? film.shots.length : film.scenes[film.shots[from].scene].to,
        // Whether it is a picture that comes or goes, whether a range has no end, and how long it takes
        dial = { id, enters: n.k === "cue", open: !!n.open || n.k === "flow", takes: n.time, ...(this.turns(id) && { turns: true, cut: !!n.cut }), ...(heard && { heard }) };
      const home = this.homes.get(id);
      if (!cue || cue.spoken) {
        const at = home == null ? from : shotOf(home);
        // there: whether the picture that uses it was there before
        film.shots[at].dials.push({ ...dial, home, there: at > from || (home != null && all), spoken: cue?.spoken, to });
        continue;
      }
      let after = { shot: from, word: 0 };
      // What comes with one word and goes with another goes with the first one after that.
      if (cue.opens) after = said(film, after, to, cue.opens) ?? after;
      (cue.legs ?? [cue]).forEach((c, leg) => {
        // What stands below a sentence begins with it, or at a word of it.
        const line = c.below ?? home,
          below = line != null && { shot: shotOf(line), word: 0 },
          end = below ? film.scenes[film.shots[below.shot].scene].to : to;
        if (below && !(leg && after.shot === below.shot)) after = below;
        // A name changes at one word after the other, in the order of the lines.
        const last = found.get(n.of),
          late = last && (last.shot > after.shot || (last.shot === after.shot && last.word > after.word));
        if (late && c.text == null) this.fail(n, `At this sentence, the change of ${n.name} above it is still to come.`, "The changes of a name stand in the order in which they come, each below its sentence.");
        // x = 1 on "yes" and then x = 0 on "yes" + 0.3s mean the same word.
        if (late) after = c.text === last.text && (c.end || (c.shift && c.sign > 0)) ? { ...last, word: last.first } : last;
        const at = c.text == null ? below : said(film, after, end, c.text);
        if (at && n.of) found.set(n.of, { shot: at.shot, word: at.next ?? 0, first: at.word, text: c.text });
        if (!at && below) this.fail({ s: c.span[0], e: c.span[1] }, `“${c.text}” isn’t said from here on.`, "The word has to be in the sentence above this line, or later in the same scene.");
        if (!at) {
          const before = said(film, { shot: 0, word: 0 }, from + 1, c.text),
            where = film.scenes.length > 1 && !all ? "scene" : "film";
          // A number in braces is known only when the film runs.
          const [braces] = film.shots.slice(from, to).flatMap((s) => s.say.raw.match(/\{[^}]*\}/g) ?? []),
            number = braces && /^\W*[\d.,−-]+\W*$/.test(c.text);
          this.fail(
            { s: c.span[0], e: c.span[1] },
            before ? `“${c.text}” is said before ${leg ? "the word in front of it" : "this picture is shown"}.` : `“${c.text}” isn’t in the narration of this ${where}.`,
            before ? (film.shots[from].silent ? "What is below a pause comes when it begins, so it needs no word." : `The word has to be in the sentence above the picture, or later in this ${where}.`) : number ? `If it is a number that the sentence computes, write what is in the braces: on "${braces}".` : `The word after “on” has to be in one of the sentences.${/…|\.\.\./.test(c.text) ? " With “…” between them, the words have to come in this order." : ""}`,
          );
        }
        after = at;
        // With the first word of a sentence a picture goes as that of the sentence before does, before the new one comes, and
        // a name changes when the sentence begins.
        const early = (c.below != null || (!!n.goes && at.shot > from)) && !at.word && !c.end && !c.shift && !c.wait;
        // What belongs to a sentence can't begin before it, as in on "The" - 0.3s with its first word.
        const own = at.shot === from && !n.goes;
        film.shots[at.shot].dials.push({ ...dial, takes: c.time ?? n.time, cue: c, word: at.word, last: at.next - 1, leg, early, own });
      });
    }
};
// Where a phrase is said, starting from a word of a shot. In "streams … four" it is the first “four” after “streams”.
// "So" is the next one with a capital letter, if there is one, and "so" is either.
function said(film, { shot, word }, to, text) {
  let at = null;
  const seek = (part, exact) => {
    for (let i = shot, from = word; i < to; i++, from = 0) {
      const found = find(film.shots[i].say.raw, part, from, exact);
      if (found) return { shot: i, word: found[0], next: found[1] };
    }
    return null;
  };
  for (const part of text.split(/…|\.\.\./).filter((x) => clean(x))) {
    at = (/\p{Lu}/u.test(part) && seek(part, true)) || seek(part, false);
    if (!at) return null;
    shot = at.shot;
    word = at.next;
  }
  return at;
}
// How a picture comes and goes: x by rise on "word" in 0.3s every 0.1s until "word". Without a word it comes with the picture
// that it is in. It gets a clock of its own, so that what moves in it starts to move when it comes.
P.x_cue = function (n, S) {
  if (S.gl) this.fail(n, `A pixel can’t ${n.cue ? "wait for a word" : "come in"}. Put “${n.goes ? "until" : n.cue ? "on" : n.how ? "by" : "after"}” after the whole painting.`);
  const ends = n.cue?.rest && this.sounding;
  if (n.cue?.rest && !ends) {
    const at = { s: n.cue.span[0], e: n.cue.span[1] };
    if (!this.held?.has(n.id) && !this.loose) this.fail(at, "Only a picture below a sentence of a film can stay until the end.", "It goes at the end of the picture’s line. What is above the sentences is there for the whole scene anyway.");
    if (n.how || n.takes || n.every || n.cue.wait || n.cue.shift) this.fail(at, "This picture leaves with its scene, so it has no motion or time of its own.", "How a scene changes is written in front of it: film by wipe, or scene \"Two\" by wipe.");
    return this.ev(n.a, S);
  }
  if (n.joins && !this.growing) return this.ev(n.a, S);
  // What has a condition comes when that becomes true.
  if (n.a.k === "if" && n.a.no?.none && !n.goes) return this.ev({ ...n.a, yes: { ...n, a: n.a.yes } }, S);
  // In dot(k) for k in 1..5 on "two" + 0.1s * k, the time depends on the item, so each item comes on its own.
  const times = [n.cue?.wait, n.wait, n.takes].filter(Boolean),
    each = (a) => {
      if (a.k === "tint") return ((x) => x && { ...a, a: x })(each(a.a));
      return a.k === "for" && a.clauses.some((c) => named([c.pattern, c.nth]).some((x) => looks(times, x))) ? { ...a, body: { ...n, a: a.body } } : null;
    },
    apart = times.length && each(n.a);
  if (apart) return this.ev(apart, S);
  if (n.cue?.shift) this.number(n.cue.shift, S, TIME);
  if (n.cue && !ends) this.cues.set(n.id, n.goes ? { ...n.cue, opens: opens(n) } : n.cue), this.hearDial(n);
  const time = (x) => x && this.js(this.number(x, S, TIME));
  // With every, each item of a loop and each line of a block has its own time. Other pictures are taken apart later.
  const turn = n.every && this.tmp(),
    split = (a) => {
      const one = (a) => ({ ...n, a, every: null, turn: { name: turn, every: n.every } });
      if (a.k === "tint") return ((x) => x && { ...a, a: x })(split(a.a));
      if (a.k === "for") return { ...a, body: one(a.body) };
      if (a.k === "block" && a.shown.length > 1) return { ...a, shown: a.shown.map((x) => split(x) ?? one(x)) };
      return null;
    },
    items = n.every && split(n.a);
  if (items) {
    S.out.lines.push(`const ${turn} = ${n.goes ? "{ n: 0 }" : "new Map()"};`);
    return this.ev(items, S);
  }
  const later = (...times) => {
    const wait = [...times, n.turn && n.goes && `${time(n.turn.every)} * ${n.turn.name}.n++`].filter(Boolean).join(" + ");
    return `${wait ? `wait: ${wait}, ` : ""}${n.every ? `every: ${time(n.every)}, ` : ""}${n.turn && !n.goes ? `turn: [${n.turn.name}, ${time(n.turn.every)}], ` : ""}`;
  };
  if (n.goes) {
    const out = { lines: [] },
      subject = n.cue.next && called(n.a),
      T = this.scope(S, S, { out, subject }),
      p = this.toPic(this.settle(this.ev(n.a, T), n.a, T), n.a, T),
      next = n.cue.next ? `next: true, ${T.subject?.place ? `of: [${T.subject.place}], ` : ""}` : ends ? "end: true, " : "",
      wait = n.cue.wait ?? (ends && n.cue.shift);
    return this.val(p.t, `R.leave(() => { ${out.lines.join("\n")}\nreturn ${this.js(p)}; }, ${n.id}, { ${next}${later(wait && `${n.cue.sign} * ${time(wait)}`)}${this.manner(n, S, p.t)}})`, true);
  }
  // What joins a loop later comes in the same way, at its own moment.
  const joining = (a) => (a.k === "tint" ? { ...a, a: joining(a.a) } : a.k === "for" ? { ...a, body: { ...n, a: a.body, cue: null, wait: null, joins: true } } : a),
    a = n.how && !n.every && !n.joins ? joining(n.a) : n.a,
    out = { lines: [] },
    subject = called(a),
    T = this.scope(S, S, { out, subject }),
    draw = (a) => this.toPic(this.settle(this.ev(a, T), a, T), a, T);
  let p = draw(a),
    by = "";
  // If something moves in the parts that come one after the other, each of them has to know when it comes.
  if (n.every && this.inParts(a, T) && this.stirs([...out.lines, this.js(p)])) {
    by = this.tmp();
    out.lines.length = 0;
    p = draw({ ...a, k: "inturn", a, by });
  }
  // A thing that was in the picture before doesn't come again, so it is known by the function that draws it and its name.
  const of = (!n.cue || n.every) && T.subject?.place && `of: [${T.subject.place}], `;
  return this.val(
    p.t,
    `R.come(${n.id}, (${by}) => { ${out.lines.join("\n")}\nreturn ${this.js(p)}; }, { ${n.cue ? "cue: true, " : ""}${n.joins ? "joins: true, " : ""}${of || ""}${later(n.wait && time(n.wait), n.cue?.wait && `${n.cue.sign} * ${time(n.cue.wait)}`)}${this.manner(n, S, p.t)}})`,
    true,
  );
};
// dots #red and dots.at(3, 0) have the same parts as dots.
const MOVED = new Set(["at", "scale", "spin", "fade", "shutter"]);
P.moved = function (a, S) {
  return a.k === "tint" || (a.k === "dot" && !!a.args && MOVED.has(a.name) && !!this.lookup(a.name, S, a)?.t.std);
};
// What a name or a function of the program draws, if that can be written out where it is used
P.drawing = function (a, S) {
  if (a.k === "call" && a.fn.k === "name") {
    const f = this.lookup(a.fn.name, S, a.fn),
      def = f?.t.k === "fn" && !f.param && f.t.def;
    return def && !def.hands ? { f, def, scope: def.scope, all: def.clauses.map((c) => c.body) } : null;
  }
  if (a.k !== "name") return null;
  let s = S;
  while (s && !s.vars.has(a.name)) s = s.up;
  const { def, scope } = s?.vars.get(a.name) ?? {};
  return def?.a && !def.moves?.length && def.below == null && (scope.root || scope.wide) ? { def, scope, all: [def.a] } : null;
};
// Whether the items of a loop or the lines of a block can be found in the code of a picture. line: it is one of these itself, and
// of a line only the items of a loop come one after the other (see inTurn in run.js).
P.inParts = function (a, S, line = false, seen = []) {
  if (a.k === "for") return true;
  if (a.k === "block") return a.shown.length === 1 ? this.inParts(a.shown[0], S, line, seen) : !line && a.shown.length > 1;
  if (!line && this.moved(a, S)) return this.inParts(a.a, S, line, seen);
  const { def, scope, all } = this.drawing(a, S) ?? {};
  return !!def && !seen.includes(def) && all.some((x) => this.inParts(x, scope, line, [...seen, def]));
};
// The value of a picture of which the parts come one after the other, as in dots on "one" every 0.1s with dots = dot(k) for k in
// 1..5. What it draws is written out here, and each part is told by the function n.by when it comes.
P.x_inturn = function ({ a, by, line }, S) {
  const turn = (a, line, k = "inturn") => ({ k, a, by, line, id: a.id, s: a.s, e: a.e });
  if (!this.inParts(a, S, line)) return line ? this.x_itsturn({ a, by }, S) : this.ev(a, S);
  if (a.k === "for") return this.ev({ ...a, body: turn(a.body, true, line ? "itsturn" : "inturn") }, S);
  if (a.k === "block") return this.ev({ ...a, shown: a.shown.map((x) => (vows(x) ? x : turn(x, line || a.shown.length > 1))) }, S);
  if (this.moved(a, S)) return this.ev({ ...a, a: turn(a.a) }, S);
  const { f, def, scope } = this.drawing(a, S);
  if (f) return this.callOf({ ...f, t: { ...f.t, def: { ...def, hands: true, open: true, clauses: def.clauses.map((c) => ({ ...c, body: turn(c.body, line) })) } } }, a.args, a, S);
  // The value of a name has no path, see once in run.js.
  const was = this.tmp();
  S.out.lines.push(`const ${was} = R.nowhere();`);
  const v = this.bind(this.ev(turn(def.a, line), this.scope(scope, S, { shot: null, subject: null, root: false })), S, a);
  S.out.lines.push(`Object.assign(R, ${was});`);
  return this.byName(v, a, S);
};
// One of these parts
P.x_itsturn = function ({ a, by }, S) {
  const out = { lines: [] },
    v = this.one(a, this.scope(S, S, { out }));
  return this.val(v.t, `R.itsTurn(${by}, () => { ${out.lines.join("\n")}\nreturn ${this.js(v)}; })`, true);
};
// The motion with which pictures of this type come or go, and how long it takes: by rise in 0.3s
P.manner = function ({ how, takes }, S, type) {
  let own = null; // how long the motion takes if the film doesn't say so
  const way = (f) => {
      if (f.t.k !== "fn") this.fail(how, `After “by” there is a function that brings the picture in, and this is ${describe(f.t)}.`, WAY);
      if (f.t.std === "push") this.fail(how, ...PUSH);
      const far = plays(f, 1),
        { name } = f.t.def ?? {},
        // The program can have a function with the name of a motion for something else, as rise(t, d) in a formula for a sound.
        wrong = (why, hint) => (MOTIONS.has(name) ? this.fail(how, `“by ${name}” uses the function ${name} of this program. ${why}`, `If you mean the library’s ${name}, give this function another name.`) : this.fail(how, why, hint));
      if (!f.t.std && wants(f) + far !== 2) wrong("A function that brings a picture in takes two inputs: the picture, and a number that goes from 0 to 1.", WAY);
      let g;
      try {
        g = this.fnFor(f, [type, NUM], how, far);
      } catch (e) {
        if (e instanceof Fault && MOTIONS.has(name)) wrong(e.message);
        throw e;
      }
      if (!["pic", "text"].includes(g.ret.k)) this.fail(how, `A function that brings a picture in gives a picture, and this one gives ${describe(g.ret)}.`, WAY);
      own = f.t.std === "cut" ? 0 : this.lasting(f);
      return { name: g.name, soft: f.t.std ? STD[f.t.std].soft : f.t.soft };
    },
    motion = () => {
      const f = this.motionOf(how, S, 2);
      if (f.t.k !== "pick") return ((g) => `how: ${g.name}, ${g.soft ? "soft: true, " : ""}`)(way(f));
      // by (if k > 3 then pop else rise)
      const which = this.js(this.bind(f, S, how)),
        times = [],
        one = (t, g) => `${which} === ${numberOf(t)} ? (${g.name})(p, ${g.soft ? "R.smooth(0, 1, k)" : "k"}) : `,
        code = f.t.of.map((t) => {
          const line = one(t, way({ t }));
          if (own != null) times.push(`${which} === ${numberOf(t)} ? ${own} : `);
          return line;
        });
      own = times.length ? `${times.join("")}undefined` : null;
      return `how: (p, k) => ${code.join("")}p, `;
    },
    code = how ? motion() : "",
    time = takes ? this.js(this.number(takes, S, TIME)) : own;
  return `${code}${time == null ? "" : `takes: ${time}, `}`;
};
// A motion gets its pictures from the film, and a number from 0 to 1 that says how far it is. If it has a range among its
// inputs, as in drop(p, y = 3..0 in 0.5s), it needs no number: the film plays the range.
const inputsOf = (f) => f.t.def?.clauses[0].params ?? [],
  wants = (f) => inputsOf(f).filter((p) => !p.init).length,
  plays = (f, ...pictures) => pictures.includes(wants(f)) && inputsOf(f).some(ranged);
// How long a motion takes that says so itself. If its ranges have different times, the longest of them counts.
P.lasting = function (f) {
  if (f.t.lasts) return f.t.lasts;
  const times = inputsOf(f).filter((p) => ranged(p) && p.init.time);
  return times.length ? `Math.max(${times.map((p) => this.timeOf(p, f.t.def)).join(", ")})` : null;
};
P.timeOf = function (p, def) {
  return this.js(this.number(p.init.time, def.scope, TIME));
};
// The number that one of these ranges goes along with. A shorter one is over before the motion is.
P.farIn = function (p, def, { far }, S) {
  const k = this.js(far.t ? far : this.one(far, S)),
    others = def.clauses[0].params.some((x) => x !== p && ranged(x) && x.init.time);
  return p.init.time && others ? `Math.min(1, ${k} * ${this.lasting({ t: { def } })} / ${this.timeOf(p, def)})` : k;
};
// The word that a picture comes with
const opening = (n) => (n.k === "cue" && !n.goes && n.cue?.text) || (["cue", "tint", "dot"].includes(n.k) ? opening(n.a) : null);
// The word behind which the one is sought that it goes with. on "now" until "now" + 2s means the same word twice.
const opens = (n) => ((word) => (word && (n.cue.shift || n.cue.wait) && word.toLowerCase() === n.cue.text?.toLowerCase() ? null : word))(opening(n.a));
// The call or the name at the heart of a picture: that of plate in plate(lab).at(3, 0) #red. A part of a text isn't the text,
// so page.part("the lamp") is known by its words as well.
function called(n) {
  let words = "";
  while (["dot", "tint", "cue"].includes(n.k)) {
    if (n.k === "dot" && !STD[n.name]) break;
    if (n.k === "dot" && n.name === "part") {
      const said = n.args?.[0]?.a;
      if (said?.k !== "text" || said.parts.some((p) => typeof p !== "string")) return null;
      words += ` ${said.raw}`;
    }
    n = n.a;
  }
  return ["call", "dot", "name"].includes(n.k) ? { id: n.id, words, n } : null;
}
// If a picture is a call, as in small = box("tea", 80).at(-3, 0), then the box("tea", 200) of another sentence is the same thing.
// This gives the function and the name of what it draws.
P.kinOf = function (name, S) {
  let b = null;
  for (let s = S; s && !b; s = s.up) b = s.vars.get(name);
  const at = b?.def?.a && called(b.def.a)?.n,
    f = at && (at.k === "call" ? at.fn?.k === "name" && at.fn.name : at.k === "dot" && at.args && at.name),
    fn = f && this.lookup(f, b.scope, at),
    own = fn?.t?.k === "fn" && fn.t.def && this.nameOf(at, b.scope);
  return own ? `, "${fn.t.def.uid} " + ${own}` : "";
};
// The function after by. In by push(bottom), the film gives it the pictures and the number, and bottom is the input that comes
// after them. counts says how many of its inputs can come from the film.
P.motionOf = function (n, S, ...counts) {
  const f = n.k === "call" && n.fn.k === "name" && this.ev(n.fn, S);
  if (f?.t?.k !== "fn") return this.ev(n, S);
  const params = f.t.std ? STD[f.t.std].params : inputsOf(f),
    open = params.filter((p) => !p.optional && !p.init),
    played = params.some(ranged) ? 1 : 0, // instead of the number
    mine = n.args.length,
    filled = n.args.filter((a) => !a.name || open.some((p) => p.name === a.name)).length,
    more = filled < open.length && counts.map((c) => c - played).find((c) => open.length <= c + filled && c + mine <= params.length);
  if (f.t.std === "push" && !counts.includes(3)) this.fail(n, ...PUSH);
  // drop(p, from, k) needs one more input than the film gives it.
  const gets = counts.at(-1) - played,
    lacks = !more && !f.t.std && filled < open.length && params.length > gets && open.slice(gets).filter((p) => !n.args.some((a) => a.name === p.name))[n.args.filter((a) => !a.name).length];
  if (lacks) this.fail(n, `${f.t.def.name} still needs “${lacks.name}”.`, `The film gives it only the picture${played ? "" : " and a number from 0 to 1"}. Its other inputs stand in the parentheses after by.`);
  if (!more) return this.ev(n, S);
  const at = { s: n.s, e: n.e },
    its = Array.from({ length: more + played }, (_, i) => ({ k: "pname", name: ` input ${i + 1}`, ...at })),
    given = its.map(({ name }) => ({ k: "name", name, id: n.id, ...at }));
  const g = this.lambda({ k: "lambda", id: n.id, ...at, params: its, body: { ...n, args: [...given.slice(0, more).map((a) => ({ a })), ...n.args], far: given[more] } }, S);
  g.t.soft = !!f.t.std && STD[f.t.std].soft;
  g.t.lasts = this.lasting(f);
  return g;
};
const WAY = "Like pop, or a function of your own: drop(p, y = 3..0) = p.at(0, y)";
const PUSH = ["push turns one scene into the next, so it can’t bring in a picture.", "A picture that comes from one side is written like this: circle(1) by slide(left)"];
// since("three") is the time since the narrator said this word, and it is negative before that.
P.sinceSaid = function (n, said, S) {
  this.cues.set(n.id, { text: said.raw, span: [said.s, said.e], since: true });
  this.hearDial(n);
  return `R.sinceSaid(${n.id})`;
};
// The words of a text appear as they are said.
P.spoken = function (p, n, later) {
  this.cues.set(n.id, { spoken: true, text: "", span: [n.s, n.e], anew: this.deep > 0 });
  this.hearDial(n);
  return this.val(p.t, `R.spoken(${this.js(p)}, ${n.id}${later ? `, ${this.js(later)}` : ""})`, true);
};
const CHANGE = "For example: wipe(old, new, k) = { old; new.clip(rect(8, 10).at(0, 10 - 10k)) }";
export const LEAD = 0.1; // how long before its word something starts, in seconds
const BREATH = 0.25; // how long after the last word a pause begins
const AFTER = 1.2; // how long a film goes on after its last sentence
// When a dial starts that waits for a word, or for the end of one, from the beginning of the sentence. times: those of its words
export const moment = ({ cue, word, last, early, shift = 0 }, times) => (cue.text == null || early ? 0 : cue.end ? times[last][1] : times[word][0] - LEAD) + shift;
// Where a phrase is in a sentence, at a word or after it. What is in braces has to be the same in both. exact: capital letters
// have to be the same too. owns: "Gemma" is also in Gemma’s
function find(raw, phrase, from = 0, exact = false, owns = false) {
  const lower = (w) => (exact ? w : w.toLowerCase()),
    same = (w) => lower(w.includes("{") ? spelled(w).replace(/\{([^}]*)\}/g, (_, x) => "0" + x) : w).replace(/[^\p{L}\p{N}]/gu, ""),
    words = split(raw),
    w = words.map(same),
    p = split(phrase).map(same);
  if (!p.length) return null;
  const i = w.findIndex((_, i) => i >= from && p.every((x, j) => w[i + j] === x || (owns && words[i + j] && same(words[i + j].replace(/['’]s(?=\P{L}*$)/u, "")) === x)));
  return i < 0 ? null : [i, i + p.length];
}
// How long something in the picture of a sentence moves, from the beginning of the sentence. times: those of its words
export const needed = ({ dials }, times) => Math.max(0, ...dials.map((d) => d.time && !d.heard && d.time + 0.5 + (d.cue ? moment(d, times) : 0.2)));
// A recording for the phrases of a film, however its sentences are divided, or null if other words were recorded. A phrase
// that begins inside of a recorded sentence starts a little before its first word.
export function fitted(film, { lines, shots, ...rest }) {
  const said = [], // the recorded words
    still = [], // when each line without words begins, by the number of words before it
    key = (w) => (spelled(w).includes("{") ? null : clean(plain(w))); // a number that the program computes is any word
  let t = 0;
  lines.forEach((line, i) => {
    const words = split(line);
    if (!words.length) (still[said.length] ??= []).push(t);
    words.forEach((w, k) => {
      const [a, b] = shots[i].words[k] ?? [0, 0];
      said.push({ w: key(w), a: t + a, b: t + b, from: k ? t + a - LEAD : t });
    });
    t += shots[i].dur;
  });
  let n = 0;
  const firsts = []; // the number of words before each shot
  for (const s of film.shots) {
    firsts.push(n);
    for (const w of split(s.say.raw).map(key)) {
      const x = said[n++];
      if (!x || (w !== x.w && w != null && x.w != null)) return null;
    }
  }
  if (n !== said.length) return null;
  // A pause can be a line of its own in the recording. Otherwise it begins after the last word before it. Of several pauses, each
  // is as long as it says, and the last one fills the silence. If the silence is too short for that, all of them are shorter.
  const starts = [],
    fixed = new Set();
  film.shots.forEach((s, i) => {
    if (starts[i] != null) return;
    const at = firsts[i];
    if (!s.silent) return void (starts[i] = said[at].from);
    let j = i;
    while (film.shots[j]?.silent) j++;
    const lines = still[at],
      to = !said[at] ? t : at || lines ? said[at].from : said[at].a - LEAD,
      from = lines ? lines[0] : at ? said[at - 1].b + Math.min(BREATH, (to - said[at - 1].b) / 2) : 0,
      long = [lines ? 0 : (film.shots[i - 1]?.pause ?? 0), ...film.shots.slice(i, j).map((x) => x.pause ?? 1)],
      fits = Math.min(1, (to - from + (said[at] ? 0 : AFTER)) / long.reduce((a, b) => a + b));
    for (let k = i, sum = 0; k < j; k++) {
      sum += long[k - i];
      starts[k] = lines?.length === j - i ? lines[k - i] : from + sum * fits;
      if (lines) fixed.add(k);
    }
    if (j < film.shots.length) starts[j] = to;
  });
  starts.push(t);
  return {
    ...rest,
    total: t + AFTER,
    shots: firsts.map((at, i) => ({
      words: said.slice(at, firsts[i + 1]).map((x) => [x.a - starts[i], x.b - starts[i]]),
      dur: Math.max(0, starts[i + 1] - starts[i]),
      fixed: fixed.has(i),
    })),
  };
}
// The start and the end of each word of a recording, in seconds from the beginning
export function spoken({ shots }) {
  let t = 0;
  return shots.flatMap(({ dur, words }) => {
    const from = t;
    t += dur;
    return words.map(([a, b]) => [from + a, from + b]);
  });
}
// The moment in one recording that belongs to the moment t in another. It is as far along in the same word, or between the same two
// words. from and to are the words of the two, as spoken gives them.
export function meet(t, from, to) {
  const k = from.findIndex(([a]) => t < a), // the first word that comes later
    [i, j] = [k < 0 ? from.length - 1 : k - 1, k],
    along = (a, b, c, d) => c + (b > a ? ((t - a) / (b - a)) * (d - c) : 0);
  if (i < 0) return along(0, from[0]?.[0] ?? 0, 0, to[0]?.[0] ?? 0) + (from.length ? 0 : t);
  if (t < from[i][1]) return along(...from[i], ...to[i]);
  return j < 0 ? t - from[i][1] + to[i][1] : along(from[i][1], from[j][0], to[i][1], to[j][0]);
}

// Works out when everything happens, from the word timings of a recording or, without one, from an
// estimate of how long the words take to say.
export function schedule(film, voice) {
  if (voice?.lines) voice = fitted(film, voice);
  let t = 0;
  const lasts = film.shots.map((s, i) => {
    const words = wordsOf(s.say.raw);
    let times = voice?.shots?.[i]?.words;
    if (!times) {
      let at = 0.25;
      times = words.map((w, k) => {
        const d = 0.13 + 0.052 * clean(s.as?.[k]?.text ?? w).length;
        const r = [at, at + d];
        at += d + (/[,;:]$/.test(w) ? 0.28 : /[.?!]$/.test(w) ? 0.5 : 0.05);
        return r;
      });
    }
    const talk = s.silent ? 0 : Math.max(1.2, (times.at(-1)?.[1] ?? 0) + 0.55);
    return { words, times, need: needed(s, times), dur: voice?.shots?.[i]?.dur ?? talk + s.pause };
  });
  // A picture stays until the next one, so a long movement goes on during the words that follow.
  if (!voice)
    lasts.forEach((l, i) => {
      let j = i,
        have = l.dur;
      while (j + 1 < lasts.length && !film.shots[j + 1].shows && !film.shots[j + 1].silent) have += lasts[++j].dur;
      if (l.need > have) lasts[j].dur += l.need - have;
    });
  // The pictures of a pause come after the last word before it, or later if something is still moving then and the silence is
  // longer than the pause.
  film.shots.forEach((s, i) => {
    const [a, b] = [lasts[i - 1], lasts[i]];
    if (!s.silent || !a || film.shots[i - 1].silent || voice?.shots[i]?.fixed) return;
    const end = Math.max(a.need, (a.times.at(-1)?.[1] ?? 0) + BREATH + film.shots[i - 1].pause),
      more = voice ? Math.min(Math.max(0, end - a.dur), Math.max(0, b.dur - s.pause)) : end - a.dur;
    (a.dur += more), (b.dur -= more);
  });
  const enters = new Map(), // when each picture with a word comes in or goes
    turns = new Map(), // when each name has a new value, and how long the picture takes to turn into the new one
    speaks = new Map(), // from which word to which the words of a text can be said, for each scene that has the text
    said = new Map(); // when the word of each since("word") is said
  const shots = film.shots.map((s, i) => {
    const { words, times, dur } = lasts[i];
    const shot = { ...s, i, start: t, dur, words, times, moves: lasts[i].need > 0 };
    // What belongs to a word starts a little before it, and what has none starts with the sentence.
    const when = (d) => t + Math.max(d.own ? 0 : -t, moment(d, times));
    shot.plays = s.dials.filter((d) => !d.enters && !d.spoken && !d.turns && !d.cue?.since).map((d) => {
      // A movement starts when the picture before it has turned into this one. 0s.. counts from the start of the shot.
      const from = d.cue ? when(d) - t : d.open || d.there ? 0 : d.home != null ? ARRIVE : i ? 0.55 : 0.3;
      return { id: d.id, from: t + from, dur: d.time || Math.max(0.6, dur - from - 0.35), to: d.cue?.to, cued: !!d.cue, home: d.home == null ? -Infinity : t };
    });
    for (const d of s.dials) {
      if (d.turns) turns.set(d.id, { at: when(d), takes: d.time });
      else if (d.enters) enters.set(d.id, when(d));
      else if (d.spoken) speaks.set(d.id, (speaks.get(d.id) ?? new Map()).set(s.scene, [i, d.to]));
      else if (d.cue?.since) said.set(d.id, t + times[d.word][0]);
    }
    t += dur;
    return shot;
  });
  const first = [0]; // the number of words before each shot
  for (const s of shots) first.push(first.at(-1) + s.words.length);
  for (const scenes of speaks.values()) for (const range of scenes.values()) range.forEach((i, k) => (range[k] = first[i]));
  const heard = shots.flatMap((s) => s.words.map((w, k) => [clean(w), s.start + s.times[k][0] - LEAD, s.start + s.times[k][1]]));
  return { shots, enters, turns, speaks, said, heard, parting: film.parting, total: voice?.total ?? t + AFTER };
}
// The text for the narrator. A number that is still changing has its value at the end of the sentence.
export function aloud(program, i) {
  const { R, film } = program,
    { start, dur, say } = film.plan.shots[i];
  if (!say.raw.includes("{")) return R.says?.[i] ?? unmarked(say.raw);
  return R.aside(() => {
    R.clock = start + dur - 0.01;
    program.frame();
    return R.says[i];
  });
}
// The words of a shot with their marks, as the captions show them. A mark that stands alone, such as a dash, goes with the word
// before it.
export function worded(program, i) {
  const shot = program.film.plan.shots[i],
    { raw } = shot.say,
    values = raw.includes("{") ? filled(raw, aloud(program, i)) : [],
    out = [];
  let lone = "";
  for (const w of written(shot)) {
    const text = wording(w, values);
    if (split(w.w).length) out.push(lone + text), (lone = "");
    else if (out.length) out.push(`${out.pop()} ${text}`);
    else lone += `${text} `;
  }
  return out;
}
// f(x)? explains f(x). If the program defines f(x)? = …, that is the explanation.
// Otherwise the call is run with every step recorded, and why.js draws the steps.
P.x_why = function (n, S) {
  if (S.gl) this.fail(n, "A “?” can’t be used in code that runs for every pixel. To see how a pixel was computed, click on it.");
  const call = n.a;
  if (call.k === "call" && call.fn.k === "name") {
    const own = this.lookup(call.fn.name + "?", S, n);
    if (own) return this.callWith(own, call.args, n, S);
  }
  const out = { lines: [] };
  const inner = this.scope(S, S, { out, trace: true });
  const v = this.one(call, inner);
  this.whys.push(n.id);
  return this.val(pic(), `R.why(${n.id}, ${call.id}, ${v.dyn}, () => { ${out.lines.join("\n")}\nreturn ${this.js(v)}; })`, true);
};
