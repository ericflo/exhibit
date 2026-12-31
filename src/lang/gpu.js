// Turns a function of a point into a shader. Values that are defined outside the function become uniforms,
// which are computed once per frame on the CPU.
import { Compiler, AROUND } from "./check.js";
import { NUM, axis, describe, num, rec, vecT } from "./types.js";
import { STD } from "./std.js";

const P = Compiler.prototype;

P.shader = function (kind, { unit, lines }, more) {
  const id = this.shaders.length,
    uniforms = unit.uniforms.map(({ name, type }) => ({ name, type })),
    fields = unit.fields.map((f) => ({ id: f.id, name: f.name }));
  // f(0) and f(1) are compiled separately, because 0 fits any unit. Where the results are the same they share a shader, so
  // that a film can turn one into the other and a browser has less to compile.
  const names = new Map(),
    text = lines.join("\n").replace(/\b_\w+/g, (x) => names.get(x) ?? (names.set(x, "_" + names.size), names.get(x))),
    same = JSON.stringify([kind, uniforms, more, text]);
  if (kind === "paint" && !fields.length) {
    const known = this.shaders.find((s) => s.same === same);
    if (known) return known.id;
  }
  this.shaders.push({ id, kind, lines, uniforms, fields, ...more });
  Object.defineProperty(this.shaders[id], "same", { value: same }); // not in the packed program
  return id;
};
P.uniform = function (v, S, b, n) {
  const { unit } = S;
  if (v.t.k === "rec") {
    // Only the fields that are used, because a pixel can't use all of them, such as a text
    const f = {};
    for (const k in v.t.f) later(f, k, () => this.uniform(this.field(v, k, n), S, (b.parts ||= {})[k] || (b.parts[k] = {}), n));
    return { t: v.t, f, dyn: true, gl: true, bound: true };
  }
  if (v.t.k === "flow") return this.uniform(this.stateOf(v, n, unit.site), S, (b.state ||= {}), n);
  if (v.t.k === "list") return { t: v.t, e: null, cpu: v, from: b, dyn: true, gl: true };
  if (v.t.k === "text") this.fail(n, `Code that runs for every pixel can’t use ${describe(v.t)}.`);
  if (v.t.k === "pic") return { t: v.t, e: null, cpu: v, from: b, dyn: true, gl: true };
  let u = unit.caps.get(b);
  if (!u) {
    u = { name: "u" + unit.uniforms.length, type: this.glType(v.t, n), js: this.js(v, n), dyn: v.dyn };
    unit.caps.set(b, u);
    unit.uniforms.push(u);
  }
  return this.val(v.t, u.name, true, { gl: true });
};
const later = (f, k, get) => Object.defineProperty(f, k, { enumerable: true, configurable: true, get });
P.builtinUniform = function (S, type, name, t) {
  return this.val(t, name, true, { gl: true });
};
// The size of a pixel, in the units of the point that the function gets
P.pixel = function (S, n) {
  if (!S.gl) this.fail(n, "pixel has a value only in a function that runs for every pixel.", "Use it in the function for fill, fade, paint or view.");
  return this.val(S.unit.spacing ?? NUM, "onePixel", true, { gl: true });
};
// The fields of a record are in alphabetical order in a texture. If they were in the order in which the program gives them,
// two shaders that do the same could have different texts.
const parts = (t) => Object.keys(t.f).filter((k) => !APART.has(t.f[k].k)).sort(),
  // What a pixel can't use. The other parts of a record can still be used if it has one of these.
  APART = new Set(["text", "fn", "pic", "flow", "range"]);
// A list that is defined outside the function becomes a texture, with a few numbers in each texel.
P.listUniform = function (xs, at, S) {
  if (xs.t.k !== "list" || !xs.cpu) this.fail(at, `Code that runs for every pixel can’t read ${describe(xs.t)}.`);
  const { unit } = S;
  const flat = (v) => (v.t.k === "num" ? [this.js(v)] : v.t.k === "vec" ? this.coords(v) : v.t.k === "color" ? (v.t.sheer ? [0, 1, 2, 3] : [0, 1, 2]).map((i) => `${this.js(v)}[${i}]`) : v.t.k === "rec" ? parts(v.t).flatMap((k) => flat(this.field(v, k, at))) : this.fail(at, `Code that runs for every pixel can’t read a list of ${describe(v.t)}.`));
  let u = unit.caps.get(xs.from);
  if (!u) {
    const numbers = flat(this.val(xs.t.of, "x", false));
    u = { name: "u" + unit.uniforms.length, type: "list", wide: Math.ceil(numbers.length / 4), js: `R.pack(${this.js(xs.cpu)}, ${Math.ceil(numbers.length / 4)}, (x) => [${numbers.join(", ")}], ${!xs.cpu.dyn})`, dyn: xs.cpu.dyn };
    unit.caps.set(xs.from, u);
    unit.uniforms.push(u);
  }
  return u;
};
// The color of a picture at a point. The picture is drawn as an image first, which the shader reads (see looks.js).
P.sample = function (x, at, n, S) {
  // It is the same for all points, so it is computed outside of the function.
  const v = x.k === "name" ? this.ev(x, S) : x.val ?? { cpu: this.settle(this.ev(x, S.unit.site), x, S.unit.site), from: x },
    { unit } = S;
  if (!v.cpu) this.fail(x, "sample reads a picture, and this is " + describe(v.t) + ".", "Define the picture outside of the function that colors the points.");
  let u = unit.caps.get(v.from);
  if (!u) {
    const pic = this.toPic(v.cpu, x, unit.site);
    u = { name: "u" + unit.uniforms.length, type: "pic", js: this.js(pic), dyn: pic.dyn };
    unit.caps.set(v.from, u);
    unit.uniforms.push(u);
  }
  return `peek(${u.name}, ${u.name}at, ${u.name}sharp, ${this.js(at)})`;
};
// Item number i of a list. Its texels are read on lines of their own, and those that nothing uses are left out later
// (see linesOf in stage/shaders.js).
P.readItem = function (u, of, i, lines, node) {
  const texels = [];
  let at = 0;
  // The next n numbers of the item. The texture has rows of 2048 texels.
  const next = (n) => {
    const from = [];
    for (let k, left = n; left; at += k, left -= k) {
      const no = at >> 2,
        c = at & 3,
        j = u.wide > 1 ? `${i} * ${u.wide} + ${no}` : i;
      if (!texels[no]) lines.push(`vec4 ${(texels[no] = this.tmp())} = texelFetch(${u.name}, ivec2((${j}) % 2048, (${j}) / 2048), 0);`);
      k = Math.min(left, 4 - c);
      from.push(texels[no] + "." + "xyzw".slice(c, c + k));
    }
    return from.length > 1 ? `vec${n}(${from.join(", ")})` : from[0];
  };
  const read = (t) => {
    if (t.k !== "rec") return this.val(t, next(t.k === "num" ? 1 : t.k === "vec" ? t.n : t.sheer ? 4 : 3), true, { gl: true });
    const f = {};
    for (const k of parts(t)) f[k] = read(t.f[k]);
    for (const k in t.f) if (!(k in f)) later(f, k, () => this.fail(node, `Code that runs for every pixel can’t use ${describe(t.f[k])}.`));
    return { t: rec(t.f), f, dyn: true, gl: true };
  };
  return read(of);
};
P.eachUniform = function (xs, c, S, lines) {
  const u = this.listUniform(xs, c.over, S),
    i = this.tmp();
  return [`for (int ${i} = 0; ${i} < ${u.name}n; ${i}++) {`, this.readItem(u, xs.t.of, i, lines, c.over), i];
};
P.nthOnGpu = function (xs, i, n, S) {
  const u = this.listUniform(xs, n, S),
    k = this.tmp();
  S.out.lines.push(`int ${k} = clamp(int(${this.js(i)} + .5) - 1, 0, max(${u.name}n, 1) - 1);`);
  return this.readItem(u, xs.t.of, k, S.out.lines, n);
};

// Shaders can't recurse, but they have loops. If a function calls itself as the last thing it does, the
// call can be replaced by assigning the new inputs and starting the loop again.
P.again = function (def) {
  if (def.again !== undefined) return def.again;
  def.again = false;
  let calls = 0,
    more = null; // a call whose result is used for something else
  const own = (x) => (x.k === "call" && x.fn.k === "name" ? x.fn.name : x.k === "dot" && x.args ? x.name : null) === def.name;
  const walk = (x, last) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, false));
    if (own(x)) calls++, last || (more ||= x);
    if (x.k === "if") walk(x.test, false), walk(x.yes, last), walk(x.no, last);
    else if (x.k === "bin" && (x.op === "and" || x.op === "or")) walk(x.a, false), walk(x.b, last);
    else if (x.k === "block") x.defs.forEach((d) => walk(d, false)), x.shown.forEach((y) => walk(y, last && x.shown.length === 1));
    else for (const k in x) if (typeof x[k] === "object") walk(x[k], false);
  };
  def.clauses.forEach((c) => walk(c.body, true));
  return (def.again = calls ? { more } : false);
};
P.aroundAgain = function (def, vals, n, S) {
  this.rounds ||= [];
  const { more } = this.again(def);
  if (more) this.fail(more, `${def.name} calls itself and then does something with the answer. In code that runs for every pixel, the call has to be the last thing it does.`, `Carry the answer along as one more input, the way count(n, so) = if n == 0 then so else count(n - 1, so + n) does.`);
  const job = this.rounds.find((r) => r.def === def);
  if (job) {
    if (this.rounds.at(-1) !== job) this.fail(n, `${this.rounds.at(-1).def.name} and ${def.name} call each other, and code that runs for every pixel can’t do that.`);
    // Compute all the new inputs before changing any of them. One that is passed on as it is needs no assignment. Often it is a
    // record of many values, and a loop that copies them all takes much longer to compile.
    const next = [];
    const change = (slot, v) => {
      if (slot.f) for (const k in slot.f) change(slot.f[k], this.field(v, k, n));
      else if (slot.c ? slot.c.some((e, i) => e !== v.c?.[i]) : slot.e !== v.e) {
        const t = this.slot(slot.t, S, n);
        this.store(t, v, S, n);
        next.push([slot, t]);
      }
    };
    vals.forEach((v, i) => {
      const slot = job.slots[i];
      if (slot.t.k === "fn" || slot.cpu) return;
      if (v.t.k !== slot.t.k || (v.t.k === "vec" && v.t.n !== slot.t.n)) this.fail(n, `${def.name} was given ${describe(slot.t)} here the first time, and now it gets ${describe(v.t)}.`);
      job.types[i] = this.join(job.types[i], v.t, n, "What it is given each time");
      change(slot, v);
    });
    next.forEach(([slot, t]) => this.store(slot, t, S, n));
    S.out.lines.push("continue;");
    return { t: { k: "never" }, e: "0.", dyn: true, gl: true };
  }
  // The type of an input can change during compilation: 0 becomes a length when a length is added to it. So
  // compile the function again until the types stay the same.
  let types = vals.map((v) => v.t);
  if (types.some((t) => t.ad)) types = types.map((t) => (t.k === "num" || t.k === "vec" ? { ...t, ad: true } : t));
  for (let round = 0; ; round++) {
    const start = { lines: [] },
      out = { lines: [] };
    const G = this.scope(S, S, { out: start });
    const slots = vals.map((v, i) => {
      if (v.t.k === "fn" || v.cpu) return v;
      const s = this.slot(types[i], G, n);
      this.store(s, v, G, n);
      return s;
    });
    const job = { def, slots, types: [...types] };
    this.rounds.push(job);
    let v;
    try {
      v = this.cases(def, slots, this.scope(S, S, { out }), n);
    } finally {
      this.rounds.pop();
    }
    const same = job.types.every((t, i) => t.d === types[i].d && !!t.ad === !!types[i].ad);
    if (!same && round < 4) {
      types = job.types;
      continue;
    }
    if (v.t.k === "never") this.fail(def.node, `${def.name} never stops calling itself.`, `Give it a case that ends, like if n == 0 then … else ${def.name}(n - 1).`);
    const r = this.slot(v.t, G, n);
    this.store(r, v, { ...G, out }, n);
    const i = this.tmp(),
      done = this.tmp();
    S.out.lines.push(...start.lines, `bool ${done} = false;`, `for (int ${i} = 0; ${i} < ${AROUND}; ${i}++) {`, ...out.lines, `${done} = true;`, "break;", "}", `if (!${done}) gone = true;`);
    return { ...r, dyn: true };
  }
};

P.onGpu = function (S, n, f, more) {
  if (S.gl) this.fail(n, "This is already running once for every pixel.");
  const unit = { uniforms: [], caps: new Map(), fields: [], site: S };
  const out = { lines: [] };
  const G = { up: null, vars: new Map(), out, gl: true, unit };
  const v = f(G);
  let e;
  if (v.t.sheer) e = `sheer(${this.js(v)})`;
  else if (v.t.k === "color") e = `vec4(${this.js(v)}, 1.)`;
  else if (v.t.k === "num") e = `vec4(vec3(${this.js(v)}), 1.)`;
  else this.fail(n, `Every pixel needs a color, but this function gives ${describe(v.t)}.`);
  out.lines.push(`o = ${e};`);
  const id = this.shader("paint", { unit, lines: out.lines }, { ...more, sheer: !!v.t.sheer });
  const send = (us) => `[${us.map((u) => u.js).join(", ")}]`;
  const fields = unit.fields.map((x) => `{ rate: ${x.rate}, u: ${send(x.uniforms)}, u0: ${send(x.startUniforms)}, ${x.law} }`);
  return this.val({ k: "pic", d: "*", tint: "" }, `R.paint(${n.id}, ${id}, ${send(unit.uniforms)}, [${fields.join(", ")}]${more?.ball ? `, ${more.ball}` : ""})`, fields.length > 0 || unit.uniforms.some((u) => u.dyn));
};
// of is the type of the picture whose points the function gets, for fill and fade.
// On a ball they are points in space. If the function has a second input, that is the light, and the ball isn't shaded.
P.paint = function (f, n, S, of, name) {
  const want = f.t.def?.clauses[0].params.filter((p) => !p.init).length ?? 1,
    ball = name === "fill" && of?.shape === "ball" ? (want === 2 ? 2 : 1) : undefined;
  return this.onGpu(S, n, (G) => {
    const t = of && of.d !== "*" ? vecT(ball ? 3 : 2, of.d, of.u) : vecT(ball ? 3 : 2),
      p = this.val(t, "p", true, { gl: true });
    G.unit.spacing = axis(t, 0);
    const v = this.one2(f, ball === 2 ? [p, this.val(NUM, "sun", true, { gl: true })] : !ball && want === 2 ? ["x", "y"].map((c, i) => this.val(axis(t, i), "p." + c, true, { gl: true })) : [p], n, G);
    if (name === "fade" && v.t.k !== "num") this.fail(n, `The opacity of a point is a number from 0 to 1, but this function gives ${describe(v.t)}.`);
    return v;
  }, { skin: !!name, ball });
};
P.one2 = function (f, args, n, G) {
  return this.settle(this.callWith(f, args.map((val) => ({ val })), n, G), n, G);
};
P.view = function ({ f, from, to, zoom }, n, S) {
  const pic = this.onGpu(S, n, (G) => {
    const u = (v, key, fallback) => (v ? this.uniform(v, G, key, n).e : fallback);
    const a = u(from, {}, "vec3(0.)"),
      b = u(to, {}, "vec3(0.)"),
      z = u(zoom, {}, "1.");
    G.out.lines.push("vec3 eye, look;", `camera(p, ${a}, ${b}, ${z}, eye, look);`);
    const V = (e) => this.val(vecT(3), e, true, { gl: true }),
      v = this.one2(f, [V("eye"), V("look")], n, G);
    // For a ray it is how much wider the pixel gets with each step away from the eye.
    if (/\bonePixel\b/.test(G.out.lines.join("\n") + this.js(v))) G.out.lines.splice(1, 0, `onePixel /= 2.4 * ${z};`);
    return v;
  });
  pic.e = pic.e.replace(/^R\.paint\(/, "R.view(").replace(/\)$/, `, ${this.js(from)}, ${to ? this.js(to) : "[0, 0, 0]"}, ${zoom ? this.js(zoom) : 1}, ${this.viewer(f, n)})`);
  return pic;
};
P.viewer = (f, n) => n.id;
export { NUM, STD, num };
