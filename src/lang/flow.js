// Compiles flows: flow start { x' = … }
//
// An equation can be compiled in three ways:
//   Processor: a trajectory, integrated with Runge-Kutta and stored, so that time can go backwards.
//   Pixel:     a loop in a shader, which ends when a "when … => stop" is reached.
//   Field:     a function of a point whose equation refers to its neighbors. All cells of a grid are
//              computed together.
import { Compiler, float, plainly } from "./check.js";
import { NUM, TIME, axis, describe, dmul, dpow, list, mixed, num, rec, umul, unitName, unitOf, vecT } from "./types.js";
import { joined } from "./captions.js";
import { STD } from "./std.js";
import { isTraced, traced } from "./learn.js";
import { LAP } from "./fields.js";
import { ROUGH, ROUNDS } from "./flows.js";

const P = Compiler.prototype;
const q = JSON.stringify;
const base = (name) => name.replace(/'+$/, "");
const strip = (n) => n;

P.flowParts = function (n, from, name) {
  // Finds the values that change, and the order of the equation for each.
  const defs = new Map(n.body.defs.filter((d) => d.name && !d.params).map((d) => [d.name, d]));
  const vars = [];
  const add = (id, x, v) => {
    if (x.t.sheer) this.fail(startOf(n, id), `“${id}” starts as a color with an opacity, and an opacity can’t flow.`, "Use two names, one for the color and one for the opacity.");
    if (!["num", "vec", "color"].includes(x.t.k)) this.fail(startOf(n, id), `“${id}” starts as ${describe(x.t)}, and only numbers, points and colors can flow.`);
    if (mixed(x.t.d)) this.fail(startOf(n, id), `In a flow, both coordinates of a point need the same unit. Here ${id} starts with ${describe(axis(x.t, 0))} and ${describe(axis(x.t, 1))}.`);
    if (v && (v.t.k !== x.t.k || v.t.n !== x.t.n)) this.fail(startOf(n, id + "'"), `${id} is ${describe(x.t)}, so ${id}' has to be ${x.t.k === "num" ? "a number" : describe(x.t)} too, and this is ${describe(v.t)}.`);
    const two = defs.get(id + "''"),
      one = defs.get(id + "'");
    if (two && one) this.fail(one, `This flow has two equations for ${id}.`, `Keep ${id}'' or ${id}', and drop the other.`);
    if (one && v) this.fail(one, `${id}' is given a starting value and an equation.`, `If the equation is for the speed, drop the starting value. If you meant the acceleration, write ${id}''.`);
    const order = two ? 2 : one ? 1 : 0;
    vars.push({ id, x, v, order, eq: two || one });
  };
  if (from.t.k === "rec") {
    for (const id in from.t.f) {
      if (id.endsWith("'")) {
        if (!from.t.f[base(id)]) this.fail(n.from, `${id} says how fast ${base(id)} starts, but ${base(id)} has no starting value.`);
        continue;
      }
      add(id, this.field(from, id, n), from.t.f[id + "'"] ? this.field(from, id + "'", n) : null);
    }
  } else {
    if (!name) this.fail(n, "This flow needs a name that its equation can refer to.", "For example: height = flow 3m { height'' = -9.8m/s² }");
    add(name, from, null);
  }
  for (const d of defs.values())
    if (/'$/.test(d.name) && !vars.some((v) => v.id === base(d.name)))
      this.fail(d, `This is an equation for ${base(d.name)}, but ${base(d.name)} has no starting value.`, `Start it in the parentheses after flow, like (${base(d.name)}: 0).`);
  for (const d of n.body.defs)
    if (vars.some((v) => v.id === d.name)) this.fail(d, `${d.name} is changed by this flow, so it can’t be given a value as well.`, `Say how it changes, like ${d.name}' = …, or when it jumps: when … => ${d.name} = …`);
  // In a block after "when", a name that doesn't flow is an ordinary definition.
  for (const w of n.body.whens) {
    if (!w.block || w.defs) continue;
    const ours = (s) => vars.some((v) => v.id === base(s.name));
    w.defs = w.set.filter((s) => s.op === "=" && !ours(s)).map((s) => ({ ...s, k: "def" }));
    w.set = w.set.filter((s) => s.op !== "=" || ours(s));
  }
  const set = new Set(n.body.whens.flatMap((w) => (w.set || []).map((s) => base(s.name))));
  for (const v of vars) if (!v.order && !set.has(v.id)) this.fail(n.from, `Nothing here says how ${v.id} changes.`, `Add a line like ${v.id}' = …`);
  if (!vars.some((v) => v.order)) this.fail(n, "A flow needs at least one equation.", "Say how something changes, like x' = 1");
  // The dimension of time in this flow. It is seconds if the speeds are per second.
  let tau = null;
  for (const v of vars) if (v.v && v.x.t.d !== "*" && v.v.t.d !== "*") tau ??= dmul(v.x.t.d, v.v.t.d, -1);
  if (tau == null) tau = vars.some((v) => v.order && v.x.t.d && v.x.t.d !== "*") ? TIME : "";
  for (const v of vars) {
    const { x } = v;
    const d = x.t.d ?? "";
    v.t = x.t.k === "color" ? x.t : { ...x.t, d: d === "*" ? "" : d };
    v.size = x.t.k === "num" ? 1 : x.t.k === "color" ? 3 : x.t.n;
    v.speed = v.order === 2 ? { ...v.t, d: dmul(v.t.d, tau, -1), u: tau ? umul(v.t.u, "s:1", -1, dmul(v.t.d, tau, -1)) : "", tint: "" } : null;
  }
  return { vars, tau };
};

// Where the starting value of a name is written.
const startOf = (n, id) => (n.from.k === "record" && n.from.fields.find((f) => f.name === id)?.a) || n.from;

P.checkRate = function (v, value, tau, n) {
  const want = dmul(v.t.d ?? "", v.order === 2 ? dpow(tau, 2) : tau, -1);
  if (value.t.k !== v.t.k || value.t.n !== v.t.n)
    this.fail(v.eq, `${v.id} is ${describe(v.t)}, so its rate of change should be too, but this is ${describe(value.t)}.`);
  // With y: 2m, y': 3m and y'' = -9.8m/s², the mistake is in y'.
  if (v.v && value.t.k !== "color" && !this.sameDim(value.t.d, want) && tau !== TIME && this.sameDim(value.t.d, dmul(v.t.d, dpow(TIME, 2), -1))) {
    const d = dmul(v.t.d, TIME, -1);
    this.fail(startOf(n, v.id + "'"), `${v.id}' should start as ${describe(num(d, umul(v.t.u, "s:1", -1, d)))}, but this is ${describe(num(v.v.t.d, v.v.t.u))}.`);
  }
  if (value.t.k !== "color" && !this.sameDim(value.t.d, want)) {
    const unit = unitName(num(want, tau ? umul(v.t.u, "s:1", -v.order, want) : v.t.u));
    this.fail(v.eq, `${v.eq.name} should be ${describe(num(want))}${unit ? ` (${unit})` : ""}, but this is ${describe(num(value.t.d, value.t.u))}.`, unit ? `${v.eq.name} says how fast ${v.order === 2 ? "the speed of " + v.id : v.id} changes.` : this.sameDim(value.t.d, dpow(TIME, -v.order)) && `The time in this flow is a plain number, like ${v.id}. Leave the unit of time out, and decide what 1 stands for: / 5 for five days, say.`);
  }
};

// A scope in which the flowing names stand for a given state.
P.flowScope = function (n, S, out, bound, extra) {
  const inner = this.scope(S, S, { out, ...extra });
  for (const [name, v] of bound) inner.vars.set(name, { val: v });
  this.declare({ defs: n.body.defs.filter((d) => !inner.vars.has(d.name)) }, inner);
  return inner;
};

// The two sides of ==. The moment that is looked for is when their difference changes its sign, and |x| never does that at 0,
// so |x| == 0 is taken as x == 0.
P.crossed = function (chain, S) {
  return chain.map((x, i) => {
    if (x.k !== "norm" || plainly(chain[1 - i]) !== 0) return { node: x, v: this.number(x, S) };
    const v = this.one(x.a, S);
    if (v.t.k === "vec") this.fail(x, "A distance touches 0 and never passes it, so the moment can’t be found with ==.", `Write ${this.text(x)} < 0.01, for example.`);
    return v.t.k === "num" ? { node: x.a, v } : { node: x, v: this.number(x, S) };
  });
};
// Checks the value that an event gives to something: x = 1, x += 1 or x -= 1.
P.checkChange = function (s, t, e) {
  const same = e.t.k === t.k && e.t.n === t.n && (t.k === "color" || this.sameDim(e.t.d ?? "", t.d ?? ""));
  if (!same) this.fail(s.a, `${s.name} is ${describe(t)}, and this ${{ "=": "sets it to", "+=": "adds", "-=": "subtracts" }[s.op]} ${describe(e.t)}.`);
};
P.checkSpeed = function (s, v) {
  if (!s.name.endsWith("'") || (v.speed && s.name === v.id + "'")) return;
  if (!v.order) this.fail(s, `${v.id} only changes when something happens, so it has no speed.`, `Set ${v.id} itself.`);
  this.fail(s, `${s.name} is given by an equation, so an event can’t set it.`, v.order === 1 ? `Let the speed be a value of its own, like flow (${v.id}: 2, v: -1) { ${v.id}' = v }, and set v here.` : `Set ${v.id} or ${v.id}'.`);
};
// If the equation uses something else that moves, the moment at which it is evaluated matters.
const live = (caught) => (caught.some((v) => v.t.k === "flow" || (v.t.k === "never" && v.dyn)) ? "live: true, " : "");
// The pairs of numbers whose order decides whether a condition is true.
P.turnings = function (a, n) {
  if (a.k === "bin" && (a.op === "and" || a.op === "or")) return [...this.turnings(a.a, n), ...this.turnings(a.b, n)];
  if (a.k === "not") return this.turnings(a.a, n);
  if (a.k !== "compare") this.fail(n, "To take a slope through this flow, the condition has to be a comparison that is written out here.", "For example: when |at| < 1 => …");
  return a.chain.slice(1).map((x, i) => [a.chain[i], x]);
};
// Whether the equation, or a condition in it, uses a number whose slope is being taken.
P.touches = function (n, S, own) {
  let any = false;
  for (let s = S; s && !any; s = s.up) any = [...s.vars.values()].some((b) => b.val && isTraced(b.val.t));
  if (!any) return false;
  const names = new Set();
  const walk = (x) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (x.k === "name" && !own.has(x.name)) names.add(x.name);
    for (const k in x) if (typeof x[k] === "object") walk(x[k]);
  };
  walk(n.body);
  return [...names].some((name) => {
    const v = this.lookup(name, S, n);
    return v && isTraced(v.t);
  });
};
P.x_flow = function (n, S, follow) {
  const name = this.naming?.replace("?", "");
  if (S.gl) return this.flowOnGpu(n, S, name);
  if (this.filming) this.hearDial(n);
  const from = this.settle(this.ev(n.from, S), n.from, S);
  const own = new Set([...(from.t.k === "rec" ? Object.keys(from.t.f) : [name]), "others", "everyone", ...n.body.defs.map((d) => d.name)]);
  follow = follow === true || isTraced(from.t) || this.touches(n, S, own);
  if (follow && from.t.k === "list") this.fail(n, "Slopes through several things flowing together aren’t supported yet.", "One at a time works.");
  // w' = … applies to the whole of w, whatever it consists of.
  if (["list", "rec"].includes(from.t.k) && name && !from.t.f?.[name] && n.body.defs.some((d) => d.name === name + "'" || d.name === name + "''")) return this.flowWhole(n, S, from, name);
  if (from.t.k === "list") return this.flowTogether(n, S, from, name);
  const { vars, tau } = this.flowParts(n, from, name);
  let size = 0,
    hidden = false; // whether a number whose slope is taken came in by an indirect way
  for (const v of vars) {
    v.at = size;
    size += v.size;
    if (v.order === 2) (v.vat = size), (size += v.size);
    if (!follow) continue;
    if (v.t.k === "color") this.fail(n.from, "Slopes through a flow of colors aren’t supported yet.");
    v.t = traced(v.t);
    v.speed &&= traced(v.speed);
  }
  // If the slope of one part is taken, all the inputs go on the tape.
  const F = (v, S) => (follow ? this.lift(v, traced(v.t), S) : ((hidden ||= isTraced(v.t)), v));
  const pick = (t, at, dyn) => (t.k === "num" ? this.val(t, `s[${at}]`, dyn) : t.k === "color" ? this.val(t, `[s[${at}], s[${at + 1}], s[${at + 2}], 1]`, dyn) : this.val(t, null, dyn, { c: Array.from({ length: t.n }, (_, i) => `s[${at + i}]`) }));
  const bound = vars.flatMap((v) => [[v.id, pick(v.t, v.at)], ...(v.order === 2 ? [[v.id + "'", pick(v.speed, v.vat)]] : [])]);
  const scalars = (x) => (x.t.k === "num" ? [this.js(x)] : x.t.k === "color" ? [0, 1, 2].map((i) => `${this.js(x)}[${i}]`) : this.coords(x));
  const uses = new Map();
  this.trackers.push(uses);
  const outer = (uses.home = this.scope(S, S)),
    { weighed } = this;
  // An explanation records what each "when" did. It leaves out the equation, which is evaluated thousands
  // of times.
  const part = (f, trace) => {
    const out = { lines: [] };
    const inner = this.flowScope(n, outer, out, bound, { trace });
    return [out, f(inner, out)];
  };
  const [d] = part((inner, out) => {
    for (const v of vars) {
      if (!v.order) {
        for (let i = 0; i < v.size; i++) out.lines.push(`d[${v.at + i}] = ${follow ? "R.tape.c(0)" : 0};`);
        continue;
      }
      const e = F(this.one(v.eq.a, inner), inner);
      this.checkRate(v, e, tau, n);
      const to = v.order === 2 ? v.vat : v.at;
      scalars(this.bind(e, inner)).forEach((x, i) => out.lines.push(`d[${to + i}] = ${x};`));
      if (v.order === 2) for (let i = 0; i < v.size; i++) out.lines.push(`d[${v.at + i}] = s[${v.vat + i}];`);
    }
  });
  let answer = null;
  const halts = n.body.whens.filter((w) => w.stop?.k === "halt"),
    ends = n.body.whens.find((w) => w.stop && w.stop.k !== "halt");
  if (halts.length && ends) this.fail(halts[0].stop, "Another line here stops with a value, and this one stops without one.", "Give it a value here too, like stop 0.");
  const events = n.body.whens.map((w) => {
    const halt = w.stop?.k === "halt";
    const crossing = w.a.k === "compare" && w.a.ops.length === 1 && w.a.ops[0] === "==";
    // At the instant y == 0, y is set to exactly 0.
    const slot = (x) => {
      const speed = x.k === "name" && x.name.endsWith("'");
      const v = vars.find((v) => v.id === (x.k === "name" ? base(x.name) : x.k === "dot" && x.a?.k === "name" ? x.a.name : null));
      if (!v) return -1;
      if (x.k === "name") return v.size > 1 || (speed && v.order < 2) ? -1 : speed ? v.vat : v.at;
      const i = v.t.k === "vec" && !x.args ? "xyz".indexOf(x.name) : -1;
      return i < 0 || i >= v.size ? -1 : v.at + i;
    };
    let snap = "";
    const [go, g] = part((inner) => {
      if (!crossing) return this.js(this.truth(w.a, inner));
      const sides = this.crossed(w.a.chain, inner),
        [a, b] = sides.map((x) => x.v);
      if (!this.sameDim(a.t.d, b.t.d)) this.fail(w.a, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
      const [i, j] = sides.map((x) => slot(x.node));
      if (i >= 0 !== j >= 0) snap = i >= 0 ? `s[${i}] = ${this.js(F(b, inner))};` : `s[${j}] = ${this.js(F(a, inner))};`;
      if (follow) return this.js(this.arith("-", F(a, inner), F(b, inner), w.a, inner));
      hidden ||= isTraced(a.t) || isTraced(b.t);
      return `${this.js(a)} - ${this.js(b)}`;
    });
    // A slope also depends on when the condition becomes true, so the tape needs the numbers behind it.
    const turns = follow && !crossing ? this.turnings(w.a, w.a).map((x) => part((inner) => this.js(this.arith("-", ...x.map((y) => F(this.number(y, inner), inner)), w.a, inner)))) : [];
    const [ao, act] = part((inner, out) => {
      if (w.defs) this.declare({ defs: w.defs }, inner);
      if (w.stop && !halt && !w.set?.length) {
        const v = F(this.one(w.stop, inner), inner);
        answer = answer ? this.join(answer, v.t, w, "Every way this flow can stop") : v.t;
        return this.js(v);
      }
      const left = new Set(w.again ? Array.from({ length: size }, (_, i) => i) : []);
      const changes = (w.set || []).map((s) => {
        const v = vars.find((v) => v.id === base(s.name));
        if (!v) this.fail(s, `${s.name} isn’t part of this flow.`);
        this.checkSpeed(s, v);
        const speed = s.name.endsWith("'");
        const cur = pick(speed ? v.speed : v.t, speed ? v.vat : v.at);
        let e = this.one(s.a, inner);
        this.checkChange(s, cur.t, e);
        if (s.op !== "=") e = this.arith(s.op[0], cur, e, { ...s, a: s.a, b: s.a }, inner);
        // The changes made by one event are simultaneous, so all of them are computed before any is applied.
        const now = scalars(this.bind(F(e, inner), inner)).map((x) => {
          const id = this.tmp();
          out.lines.push(`const ${id} = ${x};`);
          return id;
        });
        return { to: speed ? v.vat : v.at, e: now };
      });
      for (const { to, e } of changes) e.forEach((x, i) => (left.delete(to + i), out.lines.push(`s[${to + i}] = ${x};`)));
      // With "again", the values that this event doesn't set go back to the start.
      for (const i of left) out.lines.push(`s[${i}] = begin[${i}];`);
      if (!w.stop || halt) return "undefined";
      const v = F(this.one(w.stop, inner), inner);
      answer = answer ? this.join(answer, v.t, w, "Every way this flow can stop") : v.t;
      return this.js(v);
    }, S.trace);
    // A question about a pixel follows the path as the shader does, which uses the difference of the two sides.
    let quick = "";
    if (ends) {
      const { of, strict } = gapOf(w.a);
      quick = `land: ${!!w.stop && !vars.some((v) => !v.order && looks(w.a, v.id))}, `;
      if (of && !crossing) {
        const [o, y] = part((inner) => of.map((x) => this.js(this.worth(this.number(x, inner), inner))).join(" - "));
        quick += `strict: ${strict}, gap: (s) => { ${o.lines.join(" ")} return ${y}; }, `;
      }
    }
    return `{ id: ${w.id}, cross: ${crossing}, stop: ${!!w.stop && !halt}, halt: ${halt}, ${quick}g: (s) => { ${go.lines.join(" ")} return ${g}; }, ${turns.length ? `turns: [${turns.map(([o, e]) => `(s) => { ${o.lines.join(" ")} return ${e}; }`).join(", ")}], ` : ""}${snap ? `snap: (s) => { ${go.lines.join(" ")} ${snap} }, ` : ""}act: (s, begin) => { ${ao.lines.join(" ")} return ${act}; } }`;
  });
  const steady = follow ? [] : n.body.keeps.map((k) => this.flowKeep(k, n, name, part, tau));
  this.trackers.pop();
  if (!follow && (hidden || this.weighed !== weighed)) return this.x_flow(n, S, true);
  const start = [];
  const init = { lines: [] };
  const iS = this.scope(S, S, { out: init });
  for (const v of vars) {
    start.push(...scalars(this.bind(F(v.x, iS), iS)));
    if (v.order === 2) start.push(...(v.v ? scalars(this.bind(F(v.v, iS), iS)) : Array(v.size).fill(follow ? "R.tape.c(0)" : "0")));
  }
  S.out.lines.push(...init.lines);
  for (const [k, v] of uses) this.used(k, v);
  const caught = [...uses.values()];
  if (follow) {
    const dyn = caught.some((v) => v.dyn) || from.dyn;
    const spec = `{ s: [${start.join(", ")}], d: (s, d) => { ${d.lines.join("\n")} }, events: [${events.join(", ")}] }`;
    this.used("a slope through a flow", { t: { k: "never" }, dyn: false });
    if (answer) return this.bind(this.val(answer, `R.followed(${spec}).end()`, dyn), S);
    const t = { k: "flow", ad: true, uid: n.id, vars: vars.map((v) => ({ id: v.id, t: v.t, at: v.at, speed: v.speed, vat: v.vat })), single: from.t.k !== "rec", tau };
    return this.bind(this.val(t, `R.followed(${spec})`, dyn), S);
  }
  const sig = this.signature(uses);
  const dyn = caught.some((v) => v.dyn) || from.dyn || !!this.filming;
  // The numbers that are positions and not speeds.
  const stays = events.length ? `stays: [${vars.flatMap((v) => Array.from({ length: v.size }, (_, i) => v.at + i)).join(", ")}], ` : "";
  // Each slope takes a whole flow, so an equation that contains one uses larger steps.
  const sub = uses.has("a slope through a flow") ? "sub: 1, " : "";
  // The numbers of each variable. If one of them has no value any more, all of them stay as they are.
  const parts = `parts: ${q(vars.map((v) => Array.from({ length: v.order === 2 ? 2 * v.size : v.size }, (_, i) => v.at + i)))}, `;
  const still = vars.filter((v) => !v.order).map((v) => v.id);
  const straight = !answer ? "" : `straight: ${vars.every((v) => v.order < 2 && !looks(n.body.defs, v.id))}, free: ${!still.some((id) => vars.some((v) => v.order && looks(v.eq.a, id)) || looks(n.body.defs, id))}, `;
  const spec = `{ n: ${size}, ${parts}${straight}${live(caught)}${sub}${stays}s: [${start.join(", ")}], d: (s, d) => { ${d.lines.join("\n")} }, events: [${events.join(", ")}], keeps: [${steady.join(", ")}] }`;
  if (answer) return this.val(answer, `R.follow(${n.id}, ${spec}, ${q(vars.map((v) => ({ id: v.id, kind: v.t.k, at: v.at, size: v.size, t: this.typeNo(v.t), order: v.order, lead: v === leader(vars, n) })))})`, dyn);
  const t = { k: "flow", uid: n.id, vars: vars.map((v) => ({ id: v.id, t: v.t, at: v.at, speed: v.speed, vat: v.vat })), single: from.t.k !== "rec", tau };
  return this.bind(this.val(t, `R.flow(${n.id}, [${[...sig, ...start].join(", ")}], () => (${spec}))`, dyn), S);
};

// In a flow, keep checks that a number doesn't change or that a condition stays true.
P.flowKeep = function (k, n, name, part, tau) {
  const about = { id: k.id, span: [k.s, k.e], at: [k.a.s, k.a.e], note: joined(k.note?.raw), node: k, flow: n, name, timed: !!tau };
  const [o, r] = part((inner) => {
    const v = this.one(k.a, inner);
    if (v.t.k === "num" || v.t.k === "vec") {
      const u = unitOf(v.t),
        all = (v) => (v.t.k === "num" ? `[${this.js(v)}]` : this.js(v));
      this.keeps.set(k.id, { ...about, conserved: true });
      // In a sum, a change is small if it is small compared with the largest part. The sum itself can be 0.
      const parts = (n) => (n.k === "bin" && (n.op === "+" || n.op === "-") ? [...parts(n.a), ...parts(n.b)] : [n]),
        sizes = parts(k.a).length > 1 ? parts(k.a).map((n) => `...${all(this.one(n, inner))}.map(Math.abs)`) : [];
      return `{ v: ${all(v)}, ${sizes.length ? `size: Math.max(${sizes.join(", ")}), ` : ""}f: ${u.f}, u: ${q(u.name)} }`;
    }
    if (v.t.k !== "bool") this.fail(k.a, "Inside a flow, keep needs something that never changes, or something that stays true.");
    this.keeps.set(k.id, about);
    return `{ ok: ${this.js(v)} }`;
  });
  return `{ id: ${k.id}, f: (s) => { ${o.lines.join(" ")} return ${r}; } }`;
};

// A flow with a list of starting values. All items follow the same equation and can refer to each other.
P.flowTogether = function (n, S, from, name) {
  if (from.t.of.k !== "rec") this.fail(n.from, "To let several things flow together, start with a list of records.", "Like [(at: (1, 0), at': (0, 1)), …]");
  const item = this.val(from.t.of, "x", false);
  const { vars, tau } = this.flowParts(n, item, name);
  let m = 0;
  for (const v of vars) (v.at = m), (m += v.size), v.order === 2 && ((v.vat = m), (m += v.size));
  if (n.body.whens.length) this.fail(n.body.whens[0], "“when” isn’t available in a flow of several things yet.");
  const get = (t, at, o = "o") => (t.k === "num" ? this.val(t, `s[${o} + ${at}]`) : this.val(t, null, false, { c: Array.from({ length: t.n }, (_, i) => `s[${o} + ${at + i}]`) }));
  const uses = new Map();
  this.trackers.push(uses);
  const outer = (uses.home = this.scope(S, S));
  const out = { lines: [] };
  const each = Object.fromEntries(vars.flatMap((v) => [[v.id, v.t], ...(v.order === 2 ? [[v.id + "'", v.speed]] : [])]));
  const bound = vars.flatMap((v) => [[v.id, get(v.t, v.at)], ...(v.order === 2 ? [[v.id + "'", get(v.speed, v.vat)]] : [])]);
  bound.push(["others", this.val(list(rec(each)), "R.others(all, i)", false)], ["everyone", this.val(list(rec(each)), "all", false)]);
  const inner = this.flowScope(n, outer, out, bound);
  // A claim in such a flow is about all of the items.
  const steady = n.body.keeps.map((k) =>
    this.flowKeep(k, n, name, (f) => {
      const o = { lines: ["const all = spec.all(s);"] };
      const S = this.scope(outer, outer, { out: o });
      S.vars.set("everyone", { val: this.val(list(rec(each)), "all", false) });
      return [o, f(S)];
    }, tau).replace("f: (s) =>", "f: (s, spec) =>"),
  );
  const scalars = (x) => (x.t.k === "num" ? [this.js(x)] : this.coords(x));
  for (const v of vars) {
    const e = this.one(v.eq.a, inner);
    this.checkRate(v, e, tau, n);
    scalars(this.bind(e, inner)).forEach((x, i) => out.lines.push(`d[o + ${(v.order === 2 ? v.vat : v.at) + i}] = ${x};`));
    if (v.order === 2) for (let i = 0; i < v.size; i++) out.lines.push(`d[o + ${v.at + i}] = s[o + ${v.vat + i}];`);
  }
  this.trackers.pop();
  for (const [k, v] of uses) this.used(k, v);
  const record = (o) => `{ ${vars.flatMap((v) => [`${q(v.id)}: ${this.js(get(v.t, v.at, o))}`, ...(v.order === 2 ? [`${q(v.id + "'")}: ${this.js(get(v.speed, v.vat, o))}`] : [])]).join(", ")}, _k: j }`;
  const start = vars.flatMap((v) => [...scalars(this.field(item, v.id, n)), ...(v.order === 2 ? (v.v ? scalars(this.field(item, v.id + "'", n)) : Array(v.size).fill("0")) : [])]);
  const src = this.js(this.bind(from, S));
  const sig = this.signature(uses);
  const dyn = [...uses.values()].some((v) => v.dyn) || from.dyn || !!this.filming;
  const parts = q(vars.map((v) => Array.from({ length: v.order === 2 ? 2 * v.size : v.size }, (_, i) => v.at + i)));
  const spec = `{ many: true, ${live([...uses.values()])}m: ${m}, parts: ${parts}, n: ${m} * ${src}.length, s: ${src}.flatMap((x) => [${start.join(", ")}]), events: [], keeps: [${steady.join(", ")}],
    all: (s) => { const all = []; for (let j = 0, o = 0; o < s.length; j++, o += ${m}) all.push(${record("o")}); return all; },
    d: (s, d, spec) => { const all = spec.all(s); for (let i = 0, o = 0; o < s.length; i++, o += ${m}) { ${out.lines.join("\n")} } } }`;
  const t = { k: "flow", uid: n.id, many: rec(each), tau };
  return this.bind(this.val(t, `R.flow(${n.id}, [${sig.join(", ")}${sig.length ? ", " : ""}R.sig(${src})], () => (${spec}))`, dyn), S);
};

// The state of a flow at a moment, by default now.
P.stateOf = function (v, n, S, when) {
  const t = v.t;
  // A flow without units still counts in seconds, so 3 and 3s are the same moment.
  if (when && t.tau === "" && !["", "*", TIME].includes(when.t.d)) this.fail(n, `This flow’s clock counts plain numbers, but this is ${describe(when.t)}.`);
  // A slope is taken through the flow or through the moment.
  if (t.ad || when?.t.ad) {
    if (!when) this.fail(n, "A slope needs a fixed time, and this uses the current value of the flow.", "Give it a time, like throw(v)(2s).");
    if (t.many || t.whole) this.fail(n, "Slopes through several things flowing together aren’t supported yet.");
    const s = this.tmp(),
      at = this.js(this.lift(when, traced(when.t), S));
    S.out.lines.push(`const ${s} = ${t.ad ? `${v.e}.at(${at})` : `R.askAlong(${v.e}, ${at})`};`);
    return this.parts({ ...t, vars: t.vars.map((x) => ({ ...x, t: traced(x.t), speed: x.speed && traced(x.speed) })) }, s, v.dyn || !!when.dyn);
  }
  const cache = (S.out.states ||= new Map());
  const k = when ? null : v.e;
  let s = k && cache.get(k);
  if (!s) {
    s = this.tmp();
    S.out.lines.push(`const ${s} = ${v.e}.${t.many ? "list" : t.whole ? "whole" : "at"}(${when ? this.js(when) : "null"});`);
    if (k) cache.set(k, s);
  }
  if (t.many) return this.val(list(t.many), s, true);
  if (t.whole) return this.val(t.whole, s, true);
  return this.parts(t, s);
};
// The parts of a state, by name.
P.parts = function (t, s, dyn = true) {
  const pick = (t, at) => (t.k === "num" ? this.val(t, `${s}[${at}]`, dyn) : t.k === "color" ? this.val(t, `[${s}[${at}], ${s}[${at + 1}], ${s}[${at + 2}], 1]`, dyn) : this.val(t, null, dyn, { c: Array.from({ length: t.n }, (_, i) => `${s}[${at + i}]`) }));
  if (t.single && t.vars.length === 1) return pick(t.vars[0].t, t.vars[0].at);
  const f = {},
    ft = {};
  for (const x of t.vars) {
    f[x.id] = pick(x.t, x.at);
    ft[x.id] = x.t;
    if (x.speed) (f[x.id + "'"] = pick(x.speed, x.vat)), (ft[x.id + "'"] = x.speed);
  }
  return { t: rec(ft), f, dyn };
};
P.speed = function (f, k, n, S) {
  // A flow that is asked for a fixed moment uses its own clock, whatever its speed.
  if (f.t.ad) return f;
  if (isTraced(k.t)) return this.val({ ...f.t, ad: true }, `{ at: (t) => R.askAlong(${f.e}, t) }`, true);
  return this.val(f.t, `${f.e}.faster(${this.js(k)})`, f.dyn || k.dyn);
};

// ---------------------------------------------------------------- flows in a pixel
P.flowOnGpu = function (n, S, name) {
  const from = this.fixed(this.settle(this.ev(n.from, S), n.from, S), n.from, "a flow");
  if (from.t.k === "list") this.fail(n.from, "A flow of several things can’t run for every pixel.");
  const { vars, tau } = this.flowParts(n, from, name);
  const stops = n.body.whens.filter((w) => w.stop);
  for (const w of stops) if (w.stop.k === "halt") this.fail(w, "In code that runs for every pixel, “stop” has to give the flow a value.", "For example: stop #black");
  if (!stops.length) this.fail(n, "This flow runs for every pixel, so it needs a “when” that stops it.", "For example: when |at| > 30 => stop glow");
  for (const v of vars) {
    v.slot = this.slot(v.t, S, n, v.x);
    if (v.order === 2) v.rate = this.slot(v.speed, S, n, v.v || this.val(v.speed, v.size === 1 ? "0." : `vec${v.size}(0.)`, false, { gl: true }));
  }
  const bind = (xs) => xs.flatMap(({ v, x, r }) => [[v.id, x], ...(v.order === 2 ? [[v.id + "'", r]] : [])]);
  const now = vars.map((v) => ({ v, x: v.slot, r: v.rate }));
  const loop = { lines: [] },
    L = this.scope(S, S, { out: loop });
  const V = (t, e) => this.val(t, e, true, { gl: true });
  const slopes = (state, L) => {
    const inner = this.flowScope(n, L, L.out, bind(state));
    return vars.map((v, i) => {
      if (!v.order) return null;
      const e = this.bind(this.one(v.eq.a, inner), inner);
      this.checkRate(v, e, tau, n);
      return v.order === 2 ? { x: this.js(state[i].r), r: this.js(e) } : { x: this.js(e) };
    });
  };
  // The result has the type of the value that the flow stops with.
  const probe = { lines: [] };
  const types = stops.map((w) => {
    const scope = this.flowScope(n, S, probe, bind(now));
    if (w.defs) this.declare({ defs: w.defs }, scope);
    return this.one(w.stop, scope).t;
  });
  const t = types.reduce((a, b) => this.join(a, b, n, "Every way this flow can stop"));
  const result = this.slot(t, S, n);
  const put = (to, type, e) => {
    const id = this.tmp();
    to.out.lines.push(`${type} ${id} = ${e};`);
    return id;
  };
  const size = (v, e) => (v.size === 1 ? `abs(${e})` : `length(${e})`);
  const lead = leader(vars, n),
    j = vars.indexOf(lead);
  const straight = vars.every((v) => v.order < 2 && !looks(n.body.defs, v.id));
  const still = vars.filter((v) => !v.order).map((v) => v.id);
  // A comparison becomes the difference of its two sides, which is positive before it comes true. This way the moment can be
  // found quickly, and the steps can get shorter on the way to it. The value of any other condition is yes or no.
  const events = n.body.whens.map((w, i) => {
    const e = { w, no: i + 1, ...gapOf(w.a), stop: !!w.stop, g: this.tmp(), side: this.tmp(), rate: this.tmp(), on: this.tmp(), end: this.tmp() };
    e.land = e.stop && e.of && !still.some((id) => looks(w.a, id));
    e.at = (state, L) => {
      const inner = this.flowScope(n, L, L.out, bind(state));
      if (!e.of) return this.js(this.truth(w.a, inner));
      const [a, b] = e.cross ? this.crossed(e.of, inner).map((x) => x.v) : e.of.map((x) => this.number(x, inner));
      if (!this.sameDim(a.t.d, b.t.d)) this.fail(w.a, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
      return `(${this.js(a)} - ${this.js(b)})`;
    };
    return e;
  });
  // If an event doesn't change the path, the step it happens in doesn't have to end there.
  const free = !still.some((id) => vars.some((v) => v.order && looks(v.eq.a, id)) || looks(n.body.defs, id));
  const [hit, least, last, far, i] = Array.from({ length: 5 }, () => this.tmp());
  const away = size(lead, lead.slot.e),
    over = events.filter((e) => e.stop).map((e) => `${hit} == ${e.no}`);
  S.out.lines.push(`float ${far} = ${away}, ${least} = ${far} > 0. ? min(.012, 5e-4 * ${far}) : .012, ${last} = 0.;`, `int ${hit} = 0;`);
  for (const e of events) {
    const now0 = e.at(now, S);
    if (e.of) S.out.lines.push(`float ${e.g} = ${now0}${e.land ? `, ${e.rate} = 1e30` : ""};`);
    if (e.cross) S.out.lines.push(`float ${e.side} = sign(${e.g});`);
    else {
      const yes = e.of ? `${e.g} ${e.strict ? "<" : "<="} 0.` : now0;
      if (e.stop) S.out.lines.push(`if (${hit} == 0 && ${yes}) ${hit} = ${e.no};`);
      else {
        S.out.lines.push(`bool ${e.on} = ${yes};`, `if (${e.on}) {`);
        this.actOnGpu(e.w, now, vars, S, result, n);
        S.out.lines.push("}");
      }
    }
  }
  // Runge-Kutta, as on the CPU. If the equation doesn't depend on the position, the path is straight
  // and one evaluation is enough.
  const along = (L, k, f) =>
    vars.map((v, i) => {
      if (!v.order) return { v, x: v.slot };
      const x = this.bind(V(v.t, `${v.slot.e} + ${k((j) => j[i].x)} * ${f}`), L);
      return { v, x, r: v.order === 2 ? this.bind(V(v.speed, `${v.rate.e} + ${k((j) => j[i].r)} * ${f}`), L) : null };
    });
  const slopesFrom = (L, k1, h) => {
    if (straight) return [k1];
    const k2 = slopes(along(L, (x) => x(k1), `(${h} * .5)`), L),
      k3 = slopes(along(L, (x) => x(k2), `(${h} * .5)`), L);
    return [k1, k2, k3, slopes(along(L, (x) => x(k3), h), L)];
  };
  // The state at a moment inside the step: f is 0 at its start and 1 at its end.
  const part = (L, [k1, k2, k3, k4], h, f) => {
    if (straight) return along(L, (x) => x(k1), `(${h} * ${f})`);
    const [a, b, d] = [`${f} * (1. + ${f} * (${f} * 2. / 3. - 1.5))`, `${f} * ${f} * (1. - ${f} * 2. / 3.)`, `${f} * ${f} * (${f} * 2. / 3. - .5)`].map((e) => put(L, "float", e));
    return along(L, (x) => `(${a} * ${x(k1)} + ${b} * (${x(k2)} + ${x(k3)}) + ${d} * ${x(k4)})`, h);
  };
  const move = (L, state) =>
    vars.forEach((v, i) => {
      if (!v.order) return;
      L.out.lines.push(`${v.slot.e} = ${state[i].x.e};`);
      if (v.order === 2) L.out.lines.push(`${v.rate.e} = ${state[i].r.e};`);
    });
  // Finds the moment of an event in a step, and stores it in f.
  const solve = (L, e, ks, h, f) => {
    const { lines } = L.out,
      k = this.tmp(),
      [lo, hi] = [put(L, "float", "0."), put(L, "float", "1.")];
    if (!e.of) return void lines.push(`for (int ${k} = 0; ${k} < 12; ${k}++) {`, `${f} = .5 * (${lo} + ${hi});`, `if (${e.at(part(L, ks, h, f), L)}) ${hi} = ${f}; else ${lo} = ${f};`, "}", `${f} = ${hi};`);
    // Regula falsi, with the Illinois rule
    const a = put(L, "float", `abs(${e.g})`),
      b = put(L, "float", `abs(${e.end})`),
      way = put(L, "int", "0");
    lines.push(`for (int ${k} = 0; ${k} < ${e.land ? 7 : 3}; ${k}++) {`, `${f} = mix(${lo}, ${hi}, ${a} / max(${a} + ${b}, 1e-30));`);
    const y = put(L, "float", `${e.at(part(L, ks, h, f), L)}${e.cross ? ` * ${e.side}` : ""}`);
    lines.push(`if (${y} > 0.) { ${lo} = ${f}; ${a} = ${y}; if (${way} == 1) ${b} *= .5; ${way} = 1; }`, `else { ${hi} = ${f}; ${b} = -${y}; if (${way} == 2) ${a} *= .5; ${way} = 2; }`, "}");
  };

  // ---- the loop
  const { lines } = loop;
  for (const e of events) if (e.stop) S.out.lines.push(`float ${e.end} = 0.;`);
  // How far to go: a part of the distance from the origin, and less near something that ends the flow. The first steps
  // are short, because nothing is known about the path yet. A plain number can swing through 0, so for one the largest
  // distance counts.
  lines.push(`${far} = ${lead.size > 1 ? away : `max(${far}, ${away})`};`);
  const k1 = slopes(now, L);
  const stride = straight && events.some((e) => e.land && e.cross) ? ".2" : ".085",
    fast = put(L, "float", `max(${size(lead, k1[j].x)}, 1e-30)`),
    len = put(L, "float", `max(${stride} * ${far}, ${least})`),
    h = put(L, "float", `${len} / ${fast}`);
  if (lead.order === 2) lines.push(`${h} = min(${h}, 2. * sqrt(${stride} * ${len} / max(${size(lead, k1[j].r)}, 1e-30)));`);
  lines.push(`${h} = ${last} > 0. ? min(${h}, 2. * ${last}) : .125 * min(${h}, 1.);`);
  if (events.some((e) => e.land)) {
    const near = put(L, "float", `(.003 * ${far} + .1 * ${least}) / ${fast}`);
    for (const e of events) if (e.land) lines.push(`${h} = min(${h}, max(1.2 * abs(${e.g}) * ${e.rate}, ${near}));`);
  }
  const ks = slopesFrom(L, k1, h);
  let next;
  if (straight) next = along(L, (x) => x(k1), h);
  else {
    // The error, as in flows.js (judge), but squared and with more room, because a pixel has 8 bits. If it is too large, the step
    // is tried again with half the length.
    const [k1, k2, k3, k4] = ks,
      hh = put(L, "float", `${h} * ${h}`),
      off = [];
    const square = (v, e) => ((e = put(L, v.size === 1 ? "float" : `vec${v.size}`, e)), v.size === 1 ? `${e} * ${e}` : `dot(${e}, ${e})`);
    vars.forEach((v, i) => {
      for (const [k, s] of [["x", v.slot], ["r", v.rate]].slice(0, v.order)) off.push(`${square(v, `${k1[i][k]} - ${k2[i][k]} - ${k3[i][k]} + ${k4[i][k]}`)} * ${hh} > ${ROUGH ** 2} * max(${square(v, s.e)}, 256. * ${hh} * ${square(v, k1[i][k])})`);
    });
    lines.push(`if (${off.join(" || ")}) ${last} = .25 * ${h};`, "else {");
    next = along(L, (x) => `(${x(k1)} + 2. * (${x(k2)} + ${x(k3)}) + ${x(k4)})`, `(${h} / 6.)`);
  }
  // What happens in this step? If it is more than one thing, a shorter step shows which one is first.
  const many = put(L, "int", "0");
  for (const { of, cross, stop, side, on, end, at, no } of events) {
    const type = of ? "float" : "bool";
    lines.push(`${of && stop ? "" : `${type} `}${of ? end : (end + "b")} = ${at(next, L)};`);
    const seen = cross ? `${end} * ${side} < 0.` : of ? `${end} < 0.` : `${end}b`;
    lines.push(`if (${seen}${cross || stop ? "" : ` && !${on}`}) { ${many}++; if (${hit} == 0) ${hit} = ${no}; }`);
  }
  if (events.length > 1) lines.push(`if (${many} > 1 && ${h} * ${fast} > .01 * ${least}) { ${hit} = 0; ${last} = .25 * ${h}; }`, "else {");
  // At a "stop" the loop ends, and the state stays at the start of the step. At any other event, do what it says.
  lines.push(`${last} = ${h};`, `if (${over.map((x) => `!(${x})`).join(" && ")}) {`);
  const acts = events.filter((e) => !e.stop),
    f = acts.length ? put(L, "float", "1.") : "1.";
  for (const { of, cross, land, stop, g, side, rate, on, end } of events) {
    if (!cross && !stop) lines.push(`${on} = ${of ? `${end} < 0.` : `${end}b`};`);
    if (cross) lines.push(`if (${side} == 0.) ${side} = sign(${end});`);
    if (land) lines.push(`${rate} = min(${rate}, ${h} / max(abs(${end} - ${g}), 1e-30));`);
  }
  for (const e of acts) {
    lines.push(`if (${hit} == ${e.no}) {`);
    solve(L, e, ks, h, f);
    if (e.cross) lines.push(`${e.side} = -${e.side};`);
    else lines.push(`${e.on} = true;`);
    const there = part(L, ks, h, f);
    if (!free) move(L, there);
    this.actOnGpu(e.w, free ? there : now, vars, L, result, n);
    lines.push("}");
  }
  for (const { of, g, end } of events) if (of) lines.push(`${g} = ${acts.length && !free ? `mix(${g}, ${end}, ${f})` : end};`);
  if (acts.length && !free) lines.push(`if (${hit} == 0) {`), move(L, next), lines.push("}");
  else move(L, next);
  if (acts.length) lines.push(`${hit} = 0;`);
  lines.push("}");
  if (events.length > 1) lines.push("}");
  if (!straight) lines.push("}");
  S.out.lines.push(`for (int ${i} = 0; ${i} < ${ROUNDS}; ${i}++) {`, `if (${over.join(" || ")} || lost(${far})) break;`, ...lines, "}");

  // ---- after it
  // The end is worked out here and not in the loop. A GPU runs the same code for many pixels at once, and in the loop all of
  // them would have to wait each time that one gets there. If a path runs out of steps, it ends where it is, with the first
  // "stop".
  const end = { lines: [] },
    E = this.scope(S, S, { out: end }),
    k0 = slopes(now, E),
    all = slopesFrom(E, k0, last),
    g = put(E, "float", "0.");
  const first = events.find((e) => e.stop);
  for (const e of events) if (e.stop) end.lines.push(`if (${hit} == ${e.no} && ${last} > 0.) {`), solve(E, e, all, last, g), end.lines.push("}");
  move(E, part(E, all, last, g));
  for (const e of events) if (e.stop && e !== first) end.lines.push(`if (${hit} == ${e.no}) {`), this.actOnGpu(e.w, now, vars, E, result, n), end.lines.push("} else");
  end.lines.push("{");
  this.actOnGpu(first.w, now, vars, E, result, n);
  end.lines.push("}");
  S.out.lines.push("{", ...end.lines, "}");
  return result;
};
P.actOnGpu = function (w, state, vars, L, result, n) {
  if (w.again) this.fail(w, "“again” isn’t available in a flow that runs for every pixel.", "Use “stop” to end the flow, like: when |at| > 30 => stop glow");
  const inner = this.flowScope(n, L, L.out, state.flatMap(({ v, x, r }) => [[v.id, x], ...(v.order === 2 ? [[v.id + "'", r]] : [])]));
  if (w.defs) this.declare({ defs: w.defs }, inner);
  const changes = (w.set || []).map((s) => {
    const v = vars.find((v) => v.id === base(s.name));
    if (!v) this.fail(s, `${s.name} isn’t part of this flow.`);
    if (v.order) this.fail(s, `${v.id} follows an equation here, and in a flow that runs for every pixel it can’t also jump.`);
    this.checkSpeed(s, v);
    const e = this.one(s.a, inner);
    this.checkChange(s, v.t, e);
    const id = this.tmp();
    L.out.lines.push(`${this.glType(e.t, s)} ${id} = ${this.js(e)};`);
    return `${v.slot.e} ${s.op} ${id};`;
  });
  L.out.lines.push(...changes);
  if (w.stop) this.store(result, this.one(w.stop, inner), { ...L, out: L.out }, n);
};
// The variable whose position sets the length of the steps: one that the conditions are about, and if possible a point.
function leader(vars, n) {
  const about = (name, seen = new Set()) => n.body.whens.some((w) => looks(w.a, name)) || n.body.defs.some((d) => !vars.some((v) => v.id === base(d.name || "")) && !seen.has(d) && looks(d, name) && (seen.add(d), about(d.name, seen)));
  const flows = vars.filter((v) => v.order),
    asked = flows.filter((v) => about(v.id));
  const from = asked.length ? asked : flows;
  return from.find((v) => v.order === 2) || from.find((v) => v.size > 1) || from[0];
}
// A comparison of two numbers, as two sides whose difference is above 0 until it comes true. For == any change of sign counts.
function gapOf(a) {
  if (a.k !== "compare" || a.ops.length !== 1) return {};
  const [op] = a.ops,
    [x, y] = a.chain;
  if (op === "==") return { cross: true, of: [x, y] };
  return op[0] === "<" ? { of: [x, y], strict: op === "<" } : op[0] === ">" ? { of: [y, x], strict: op === ">" } : {};
}

// ---------------------------------------------------------------- fields
export const looks = (n, name) => {
  if (!n || typeof n !== "object") return false;
  if (Array.isArray(n)) return n.some((x) => looks(x, name));
  if (n.k === "name" && n.name === name) return true;
  return Object.values(n).some((x) => typeof x === "object" && looks(x, name));
};
const flowNode = (n) => (n.k === "flow" ? { flow: n, speed: null } : n.k === "dot" && n.name === "speed" && n.a.k === "flow" ? { flow: n.a, speed: n.args[0].a } : null);
P.isField = function (def) {
  if (def.field !== undefined) return def.field;
  const c = def.clauses[0];
  const f = def.clauses.length === 1 && c.params.length === 1 && flowNode(c.body);
  return (def.field = !!(f && looks(f.flow.body, "lap")));
};
P.buildField = function (def, unit, n) {
  if (def.fieldId != null) return def.built;
  const { flow, speed } = flowNode(def.clauses[0].body);
  const site = unit.site;
  const make = () => ({ uniforms: [], caps: new Map(), fields: [], site, lits: false });
  const run = (f) => {
    const u = make();
    const out = { lines: [] };
    const G = { up: def.scope, vars: new Map(), out, gl: true, unit: u };
    this.take(def.clauses[0].params[0], this.val(vecT(2), "p", true, { gl: true }), G);
    f(G, out, u);
    return { unit: u, lines: out.lines };
  };
  let parts;
  const ch = [];
  const start = run((G, out) => {
    const from = this.one(flow.from, G);
    parts = this.flowParts(flow, from, def.name);
    for (const v of parts.vars) {
      if (v.size !== 1) this.fail(flow.from, `“${v.id}” is ${describe(v.t)}. A field can only carry plain numbers for now.`);
      ch.push({ v, speed: false, e: this.js(v.x) });
      if (v.order === 2) ch.push({ v, speed: true, e: v.v ? this.js(v.v) : "0." });
    }
    if (ch.length > 4) this.fail(flow, "This field carries too many numbers per point. The limit is four.");
    const c = [...ch.map((x) => x.e), "0.", "0.", "0.", "0."].slice(0, 4);
    out.lines.push(`o = vec4(${c.join(", ")});`);
  });
  const lane = "xyzw";
  const step = run((G, out, u) => {
    out.lines.push("vec4 s = here(0, 0);", `vec4 l = ${float(LAP)} * ((here(1,0) + here(-1,0) + here(0,1) + here(0,-1)) * .2 + (here(1,1) + here(-1,1) + here(1,-1) + here(-1,-1)) * .05 - s);`, "vec4 n = s;");
    u.laps = new Map(ch.filter((c) => !c.speed).map((c) => [c.v.id, `l.${lane[ch.indexOf(c)]}`]));
    const V = (t, e) => this.val(t, e, true, { gl: true });
    const bound = ch.map((c, i) => [c.v.id + (c.speed ? "'" : ""), V(NUM, `s.${lane[i]}`)]);
    const inner = this.flowScope(flow, G, out, bound);
    for (const v of parts.vars) {
      if (!v.order) continue;
      const i = ch.findIndex((c) => c.v === v && !c.speed);
      const e = this.js(this.bind(this.number(v.eq.a, inner), inner));
      if (v.order === 1) out.lines.push(`n.${lane[i]} = s.${lane[i]} + ${e} * uStep;`);
      else out.lines.push(`n.${lane[i + 1]} = s.${lane[i + 1]} + ${e} * uKick;`, `n.${lane[i]} = s.${lane[i]} + n.${lane[i + 1]} * uStep;`);
    }
    for (const w of flow.body.whens) {
      if (w.stop) this.fail(w, "“stop” isn’t available in a field.");
      const body = { lines: [] };
      const inner2 = this.flowScope(flow, this.scope(G, G, { out: body }), body, ch.map((c, i) => [c.v.id + (c.speed ? "'" : ""), V(NUM, `n.${lane[i]}`)]));
      const test = this.js(this.truth(w.a, inner2));
      const act = { lines: [] },
        after = [];
      const inner3 = { ...inner2, out: act, up: inner2.up, vars: inner2.vars };
      for (const x of w.set) {
        const i = ch.findIndex((c) => c.v.id + (c.speed ? "'" : "") === x.name);
        if (i < 0) this.fail(x, `${x.name} isn’t part of this field.`);
        const id = this.tmp(),
          e = this.number(x.a, inner3);
        this.checkChange(x, ch[i].speed ? ch[i].v.speed : ch[i].v.t, e);
        act.lines.push(`float ${id} = ${this.js(e)};`);
        after.push(`n.${lane[i]} ${x.op} ${id};`);
      }
      if (w.again) {
        const from = this.flowParts(flow, this.one(flow.from, { ...G, out: act }), def.name).vars;
        const set = new Set(w.set.map((x) => x.name));
        ch.forEach((c, i) => {
          if (set.has(c.v.id + (c.speed ? "'" : ""))) return;
          const v = from.find((v) => v.id === c.v.id);
          after.push(`n.${lane[i]} = ${c.speed ? (v.v ? this.js(v.v) : "0.") : this.js(v.x)};`);
        });
      }
      out.lines.push(...body.lines, `if (${test}) {`, ...act.lines, ...after, "}");
    }
    out.lines.push("o = n;");
  });
  def.fieldId = this.shaders.length;
  const rate = speed ? this.number(speed, this.scope(site, site, { gl: false }), "") : null;
  const id = this.shader("field", step, { start: this.shader("field", start), channels: ch.length, of: def.name });
  def.built = { id, channels: ch, single: !(flow.from.k === "record"), rate: rate ? this.js(rate) : "1", vars: parts.vars, step, start, law: this.fieldLaw(def, flow, site) };
  return def.built;
};
// The same starting values and equations on the CPU, from which fields.js finds out how long a step can be.
P.fieldLaw = function (def, flow, site) {
  const on = (more) => {
    const out = { lines: [] },
      S = { ...this.scope(site, site, { out, ...more }), up: def.scope };
    this.take(def.clauses[0].params[0], this.val(vecT(2), "p", true), S);
    return [S, out];
  };
  const eqs = [];
  const [S0, begin] = on();
  const { vars } = this.flowParts(flow, this.one(flow.from, S0), def.name);
  const first = vars.flatMap((v) => [v.x, ...(v.order === 2 ? [v.v] : [])]).map((x) => (x ? this.js(x) : "0"));
  const moving = vars.filter((v) => v.order);
  const [S, law] = on({ laps: new Map(moving.map((v, i) => [v.id, `l[${i}]`])) });
  const bound = [];
  let n = 0;
  for (const v of vars) {
    if (v.order) eqs.push({ to: n, order: v.order, of: v.id });
    bound.push([v.id, this.val(NUM, `s[${n++}]`, true)]);
    if (v.order === 2) bound.push([v.id + "'", this.val(NUM, `s[${n++}]`, true)]);
  }
  const inner = this.flowScope(flow, S, law, bound, { laps: S.laps });
  const rates = moving.map((v) => this.js(this.bind(this.number(v.eq.a, inner), inner)));
  const lap = find(flow.body, "lap");
  return `n: ${n}, eqs: ${q(eqs)}, at: ${q(lap && [lap.s, lap.e])}, begin: (p) => { ${begin.lines.join(" ")} return [${first.join(", ")}]; }, law: (p, s, l) => { ${law.lines.join(" ")} return [${rates.join(", ")}]; }`;
};
// The first call of a function
const find = (n, name) => {
  if (!n || typeof n !== "object") return null;
  if (n.k === "call" && n.fn.name === name) return n;
  for (const x of Array.isArray(n) ? n : Object.values(n)) {
    const y = find(x, name);
    if (y) return y;
  }
  return null;
};
P.sampleField = function (def, [p], n, S) {
  if (S.unit.step) this.fail(n, "The equation of a field can’t use another field.");
  const f = this.buildField(def, S.unit, n);
  let use = S.unit.fields.find((x) => x.id === f.id);
  if (!use) S.unit.fields.push((use = { id: f.id, name: "uField" + S.unit.fields.length, rate: f.rate, law: f.law, uniforms: f.step.unit.uniforms, startUniforms: f.start.unit.uniforms }));
  const id = this.tmp();
  S.out.lines.push(`vec4 ${id} = field(${use.name}, ${this.js(p)});`);
  const V = (e) => this.val(NUM, e, true, { gl: true });
  if (f.single) return V(`${id}.x`);
  const out = {},
    t = {};
  f.channels.forEach((c, i) => {
    const k = c.v.id + (c.speed ? "'" : "");
    out[k] = V(`${id}.${"xyzw"[i]}`);
    t[k] = NUM;
  });
  return { t: rec(t), f: out, dyn: true, gl: true };
};
// Without a GPU, a field can't be computed for a single point. If the field is already running
// on one, its value can be read from there.
P.readField = function (def, [p], n, S) {
  const f = this.buildField(def, { site: S }, n);
  const id = this.tmp();
  S.out.lines.push(`const ${id} = R.readField(${JSON.stringify(def.name)}, [${this.coords(this.bind(p, S)).join(", ")}]);`);
  if (f.single) return this.val(NUM, `${id}[0]`, true);
  const out = {},
    t = {};
  f.channels.forEach((c, i) => {
    const k = c.v.id + (c.speed ? "'" : "");
    out[k] = this.val(NUM, `${id}[${i}]`, true);
    t[k] = NUM;
  });
  return { t: rec(t), f: out, dyn: true };
};
P.laplacian = function (h, n, S) {
  let laps = S.unit?.laps;
  for (let s = S; s && !laps; s = s.up) laps = s.laps;
  const id = h.k === "name" && laps?.get(h.name);
  if (!id) this.fail(n, "lap compares a flowing value with its neighbors, so it only makes sense inside a field.", "A field is a function of a point that gives back a flow, like h(p) = flow 0 { h'' = lap(h) }");
  return this.val(NUM, id, true, { gl: S.gl });
};
export { strip, float, STD };
