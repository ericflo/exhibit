// Compiles flows: flow start { x' = … }
//
// An equation can be compiled in three ways:
//   Processor: a trajectory, integrated with Runge-Kutta and stored, so that time can go backwards.
//   Pixel:     a loop in a shader, which ends when a "when … => stop" is reached.
//   Field:     a function of a point whose equation refers to its neighbors. All cells of a grid are
//              computed together.
import { Compiler, float } from "./check.js";
import { NUM, TIME, describe, dmul, dpow, list, num, rec, umul, unitName, unitOf, vecT } from "./types.js";
import { STD } from "./std.js";
import { isTraced, traced } from "./learn.js";

const P = Compiler.prototype;
const q = JSON.stringify;
const base = (name) => name.replace(/'+$/, "");
const strip = (n) => n;

P.flowParts = function (n, from, name) {
  // Finds the values that change, and the order of the equation for each.
  const defs = new Map(n.body.defs.filter((d) => d.name && !d.params).map((d) => [d.name, d]));
  const vars = [];
  const add = (id, x, v) => {
    if (!["num", "vec", "color"].includes(x.t.k)) this.fail(n.from, `“${id}” starts as ${describe(x.t)}, and only numbers, points and colors can flow.`);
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

P.checkRate = function (v, value, tau) {
  const want = dmul(v.t.d ?? "", v.order === 2 ? dpow(tau, 2) : tau, -1);
  if (value.t.k !== v.t.k || value.t.n !== v.t.n)
    this.fail(v.eq, `${v.id} is ${describe(v.t)}, so its rate of change should be too, but this is ${describe(value.t)}.`);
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
      this.checkRate(v, e, tau);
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
      const [a, b] = w.a.chain.map((x) => this.number(x, inner));
      if (!this.sameDim(a.t.d, b.t.d)) this.fail(w.a, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
      const [i, j] = w.a.chain.map(slot);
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
        const speed = s.name.endsWith("'");
        const cur = pick(speed ? v.speed : v.t, speed ? v.vat : v.at);
        let e = this.one(s.a, inner);
        if (s.op === "+=") e = this.arith("+", cur, e, { ...s, a: s.a, b: s.a }, inner);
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
    return `{ id: ${w.id}, cross: ${crossing}, stop: ${!!w.stop && !halt}, halt: ${halt}, g: (s) => { ${go.lines.join(" ")} return ${g}; }, ${turns.length ? `turns: [${turns.map(([o, e]) => `(s) => { ${o.lines.join(" ")} return ${e}; }`).join(", ")}], ` : ""}${snap ? `snap: (s) => { ${go.lines.join(" ")} ${snap} }, ` : ""}act: (s, begin) => { ${ao.lines.join(" ")} return ${act}; } }`;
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
  const dyn = caught.some((v) => v.dyn) || from.dyn;
  // The numbers that are positions and not speeds.
  const stays = events.length ? `stays: [${vars.flatMap((v) => Array.from({ length: v.size }, (_, i) => v.at + i)).join(", ")}], ` : "";
  // Each slope takes a whole flow, so an equation that contains one uses larger steps.
  const sub = uses.has("a slope through a flow") ? "sub: 1, " : "";
  const spec = `{ n: ${size}, ${live(caught)}${sub}${stays}s: [${start.join(", ")}], d: (s, d) => { ${d.lines.join("\n")} }, events: [${events.join(", ")}], keeps: [${steady.join(", ")}] }`;
  if (answer) return this.val(answer, `R.follow(${n.id}, ${spec}, ${q(vars.map((v) => ({ id: v.id, kind: v.t.k, at: v.at, size: v.size, t: this.typeNo(v.t), moves: v.order === 2 })))})`, dyn);
  const t = { k: "flow", uid: n.id, vars: vars.map((v) => ({ id: v.id, t: v.t, at: v.at, speed: v.speed, vat: v.vat })), single: from.t.k !== "rec", tau };
  return this.bind(this.val(t, `R.flow(${n.id}, [${[...sig, ...start].join(", ")}], () => (${spec}))`, dyn), S);
};

// In a flow, keep checks that a number doesn't change or that a condition stays true.
P.flowKeep = function (k, n, name, part, tau) {
  const about = { id: k.id, span: [k.s, k.e], at: [k.a.s, k.a.e], note: k.note?.raw, node: k, flow: n, name, timed: !!tau };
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
    this.checkRate(v, e, tau);
    scalars(this.bind(e, inner)).forEach((x, i) => out.lines.push(`d[o + ${(v.order === 2 ? v.vat : v.at) + i}] = ${x};`));
    if (v.order === 2) for (let i = 0; i < v.size; i++) out.lines.push(`d[o + ${v.at + i}] = s[o + ${v.vat + i}];`);
  }
  this.trackers.pop();
  for (const [k, v] of uses) this.used(k, v);
  const record = (o) => `{ ${vars.flatMap((v) => [`${q(v.id)}: ${this.js(get(v.t, v.at, o))}`, ...(v.order === 2 ? [`${q(v.id + "'")}: ${this.js(get(v.speed, v.vat, o))}`] : [])]).join(", ")}, _k: j }`;
  const start = vars.flatMap((v) => [...scalars(this.field(item, v.id, n)), ...(v.order === 2 ? (v.v ? scalars(this.field(item, v.id + "'", n)) : Array(v.size).fill("0")) : [])]);
  const src = this.js(this.bind(from, S));
  const sig = this.signature(uses);
  const dyn = [...uses.values()].some((v) => v.dyn) || from.dyn;
  const spec = `{ many: true, ${live([...uses.values()])}m: ${m}, n: ${m} * ${src}.length, s: ${src}.flatMap((x) => [${start.join(", ")}]), events: [], keeps: [${steady.join(", ")}],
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
  const loop = { lines: [] };
  const L = this.scope(S, S, { out: loop });
  const at = (state, f) => f(this.flowScope(n, L, loop, bind(state)));
  const V = (t, e) => this.val(t, e, true, { gl: true });
  const slopes = (state) =>
    at(state, (inner) =>
      vars.map((v, i) => {
        if (!v.order) return null;
        const e = this.bind(this.one(v.eq.a, inner), inner);
        this.checkRate(v, e, tau);
        return v.order === 2 ? { x: this.js(state[i].r), r: this.js(e) } : { x: this.js(e) };
      }),
    );
  // The result has the type of the value that the flow stops with.
  const probe = { lines: [] };
  const ending = (w, scope) => {
    if (w.defs) this.declare({ defs: w.defs }, scope);
    return this.one(w.stop, scope);
  };
  const types = stops.map((w) => ending(w, this.flowScope(n, S, probe, bind(now))).t);
  const t = types.reduce((a, b) => this.join(a, b, n, "Every way this flow can stop"));
  const result = this.slot(t, S, n);
  const h = this.tmp();
  const lead = vars.find((v) => v.order === 2) || vars.find((v) => v.order);
  const k1 = slopes(now);
  const size = (v, e) => (v.size === 1 ? `abs(${e})` : `length(${e})`);
  const far = size(lead, lead.slot.e),
    pace = `max(${size(lead, k1[vars.indexOf(lead)].x)}, 1e-6)`;
  loop.lines.push(`float ${h} = clamp(@stride * ${far} / ${pace}, .012, 2.5);`);
  // A flow that ends where something reaches zero is looking for a surface. Its steps get shorter near the
  // surface, based on the fastest change measured so far.
  const crosses = (w) => w.a.k === "compare" && w.a.ops.length === 1 && w.a.ops[0] === "==";
  const still = vars.filter((v) => !v.order).map((v) => v.id);
  const above = (w, state) =>
    at(state, (inner) => {
      const [a, b] = w.a.chain.map((x) => this.number(x, inner));
      if (!this.sameDim(a.t.d, b.t.d)) this.fail(w.a, `Can’t compare ${describe(a.t)} with ${describe(b.t)}.`);
      return this.js(this.bind(V(NUM, `(${this.js(a)} - ${this.js(b)})`), inner));
    });
  const lands = n.body.whens.filter((w) => crosses(w) && w.stop && !still.some((id) => looks(w.a, id))).map((w) => ({ w, g: this.tmp(), rate: this.tmp() }));
  for (const l of lands) {
    const first = { lines: [] };
    const e = this.flowScope(n, this.scope(S, S, { out: first }), first, bind(now));
    const [a, b] = l.w.a.chain.map((x) => this.number(x, e));
    S.out.lines.push(...first.lines, `float ${l.g} = ${this.js(a)} - ${this.js(b)}, ${l.rate} = 0.;`);
    loop.lines.push(`if (${l.rate} > 0.) ${h} = min(${h}, max(.9 * abs(${l.g}) / ${l.rate}, .003 * ${far} / ${pace} + .001));`);
  }
  // Runge-Kutta, as on the CPU. If the equation doesn't depend on the position, the path is straight
  // and one evaluation is enough.
  const along = (k, f) =>
    vars.map((v, i) => {
      if (!v.order) return { v, x: v.slot };
      const x = this.bind(V(v.t, `${v.slot.e} + ${k((j) => j[i].x)} * ${f}`), L);
      return { v, x, r: v.order === 2 ? this.bind(V(v.speed, `${v.rate.e} + ${k((j) => j[i].r)} * ${f}`), L) : null };
    });
  let next;
  if (vars.every((v) => v.order < 2 && !looks(n.body.defs, v.id))) next = along((x) => x(k1), h);
  else {
    const k2 = slopes(along((x) => x(k1), `(${h} * .5)`)),
      k3 = slopes(along((x) => x(k2), `(${h} * .5)`)),
      k4 = slopes(along((x) => x(k3), h));
    next = along((x) => `(${x(k1)} + 2. * (${x(k2)} + ${x(k3)}) + ${x(k4)})`, `(${h} / 6.)`);
  }
  for (const w of n.body.whens) {
    if (crosses(w)) {
      const land = lands.find((l) => l.w === w);
      const g0 = land ? land.g : above(w, now),
        g1 = above(w, next);
      const f = this.tmp();
      const part = () => vars.map((v, i) =>
        v.order ? { v, x: this.bind(V(v.t, `mix(${v.slot.e}, ${next[i].x.e}, ${f})`), L), r: v.order === 2 ? this.bind(V(v.speed, `mix(${v.rate.e}, ${next[i].r.e}, ${f})`), L) : null } : { v, x: v.slot },
      );
      loop.lines.push(`if (${g0} * ${g1} < 0.) {`, `float ${f} = ${g0} / (${g0} - ${g1});`);
      if (land) {
        const [lo, hi, k] = [this.tmp(), this.tmp(), this.tmp()];
        loop.lines.push(`float ${lo} = 0., ${hi} = 1.;`, `for (int ${k} = 0; ${k} < 5; ${k}++) {`);
        const g = above(w, part());
        loop.lines.push(`if (${g0} * ${g} < 0.) ${hi} = ${f}; else ${lo} = ${f};`, `${f} = .5 * (${lo} + ${hi});`, "}");
      }
      this.actOnGpu(w, part(), vars, L, loop, result, at, n);
      loop.lines.push("}");
      if (land) loop.lines.push(`${land.rate} = max(${land.rate}, abs(${g1} - ${g0}) / ${h});`, `${g0} = ${g1};`);
    } else {
      const test = at(next, (inner) => this.js(this.truth(w.a, inner)));
      loop.lines.push(`if (${test}) {`);
      this.actOnGpu(w, next, vars, L, loop, result, at, n);
      loop.lines.push("}");
    }
  }
  vars.forEach((v, i) => {
    if (!v.order) return;
    loop.lines.push(`${v.slot.e} = ${next[i].x.e};`);
    if (v.order === 2) loop.lines.push(`${v.rate.e} = ${next[i].r.e};`);
  });
  // A straight path can use longer steps than a curved one.
  const stride = lands.length && vars.every((v) => v.order < 2) ? ".2" : ".085";
  const i = this.tmp();
  // If a path runs out of steps, it ends where it is, with the first "stop" that allows it.
  const tail = { lines: [] };
  const last = ending(stops[0], this.flowScope(n, this.scope(S, S, { out: tail }), tail, bind(now)));
  const done = this.tmp();
  S.out.lines.push(`bool ${done} = false;`, `for (int ${i} = 0; ${i} < 260; ${i}++) {`, ...loop.lines.map((l) => l.replaceAll("@done", done).replace("@stride", stride)), "}");
  S.out.lines.push(`if (!${done}) {`, ...tail.lines);
  this.store(result, last, S, n);
  S.out.lines.push("}");
  return result;
};
P.actOnGpu = function (w, state, vars, L, loop, result, at, n) {
  if (w.again) this.fail(w, "“again” isn’t available in a flow that runs for every pixel.", "Use “stop” to end the flow, like: when |at| > 30 => stop glow");
  at(state, (inner) => {
    if (w.defs) this.declare({ defs: w.defs }, inner);
    const changes = (w.set || []).map((s) => {
      const v = vars.find((v) => v.id === base(s.name));
      if (!v) this.fail(s, `${s.name} isn’t part of this flow.`);
      if (v.order) this.fail(s, `${v.id} follows an equation here, and in a flow that runs for every pixel it can’t also jump.`);
      const e = this.one(s.a, inner);
      if (e.t.k !== v.t.k) this.fail(s, `${v.id} is ${describe(v.t)}, but this is ${describe(e.t)}.`);
      const id = this.tmp();
      loop.lines.push(`${this.glType(e.t, s)} ${id} = ${this.js(e)};`);
      return `${v.slot.e} ${s.op} ${id};`;
    });
    loop.lines.push(...changes);
    if (!w.stop) return;
    this.store(result, this.one(w.stop, inner), inner, n);
    loop.lines.push("@done = true;", "break;");
  });
};

// ---------------------------------------------------------------- fields
const looks = (n, name) => {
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
    out.lines.push("vec4 s = here(0, 0);", "vec4 l = (here(1,0) + here(-1,0) + here(0,1) + here(0,-1)) * .2 + (here(1,1) + here(-1,1) + here(1,-1) + here(-1,-1)) * .05 - s;", "vec4 n = s;");
    u.laps = new Map(ch.filter((c) => !c.speed).map((c) => [c.v.id, `l.${lane[ch.indexOf(c)]}`]));
    const V = (t, e) => this.val(t, e, true, { gl: true });
    const bound = ch.map((c, i) => [c.v.id + (c.speed ? "'" : ""), V(NUM, `s.${lane[i]}`)]);
    const inner = this.flowScope(flow, G, out, bound);
    for (const v of parts.vars) {
      if (!v.order) continue;
      const i = ch.findIndex((c) => c.v === v && !c.speed);
      const e = this.js(this.bind(this.number(v.eq.a, inner), inner));
      if (v.order === 1) out.lines.push(`n.${lane[i]} = s.${lane[i]} + ${e} * dt;`);
      else out.lines.push(`n.${lane[i + 1]} = s.${lane[i + 1]} + ${e} * dt;`, `n.${lane[i]} = s.${lane[i]} + n.${lane[i + 1]} * dt;`);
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
        const id = this.tmp();
        act.lines.push(`float ${id} = ${this.js(this.number(x.a, inner3))};`);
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
  def.built = { id, channels: ch, single: !(flow.from.k === "record"), rate: rate ? this.js(rate) : "1", vars: parts.vars, step, start };
  return def.built;
};
P.sampleField = function (def, [p], n, S) {
  if (S.unit.step) this.fail(n, "The equation of a field can’t use another field.");
  const f = this.buildField(def, S.unit, n);
  let use = S.unit.fields.find((x) => x.id === f.id);
  if (!use) S.unit.fields.push((use = { id: f.id, name: "uField" + S.unit.fields.length, rate: f.rate, uniforms: f.step.unit.uniforms, startUniforms: f.start.unit.uniforms }));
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
  const id = h.k === "name" && S.unit?.laps?.get(h.name);
  if (!id) this.fail(n, "lap compares a flowing value with its neighbors, so it only makes sense inside a field.", "A field is a function of a point that gives back a flow, like h(p) = flow 0 { h'' = lap(h) }");
  return this.val(NUM, id, true, { gl: true });
};
export { strip, float, STD };
