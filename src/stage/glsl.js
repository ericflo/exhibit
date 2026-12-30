// Compiles the shaders that Exhibit generates to WebAssembly, so that they can run on the CPU. It reads
// the same GLSL text that a browser gives to the GPU and uses 32-bit numbers as well, so the
// pictures are the same.
//
// Vectors are split into single numbers. The value of an expression is a list of them, each a constant or a
// local variable, so reading one twice costs nothing. Often only some of them are needed. The parameter
// "want" says which, and the others can be left out.

// ------------------------------------------------------------------ parsing
const TOKEN = /\s+|\/\/[^\n]*|#[^\n]*|((?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?[uf]?)|([A-Za-z_]\w*)|(<<=|>>=|[-+*/%&|^<>=!]=|<<|>>|&&|\|\||\+\+|--|[-+*/%&|^<>=!~?:;,.(){}[\]])/gy;
function tokens(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex,
      m = TOKEN.exec(src);
    if (!m) throw new Error(`This shader can’t be read from “${src.slice(at, at + 30)}”.`);
    const k = m[1] ? "num" : m[2] ? "name" : m[3] ? "op" : null;
    if (k) out.push({ k, v: m[0] });
  }
  out.push({ k: "end", v: "the end" });
  return out;
}

// Each type consists of a number of components of one kind. A matrix is stored column by column.
const TYPES = { float: { base: "f", n: 1 }, int: { base: "i", n: 1 }, uint: { base: "u", n: 1 }, bool: { base: "b", n: 1 }, sampler2D: { base: "i", n: 3 }, mat3: { base: "f", n: 9, cols: 3, rows: 3 }, mat3x2: { base: "f", n: 6, cols: 3, rows: 2 }, void: { base: "f", n: 0 } };
const PREFIX = { f: "vec", i: "ivec", u: "uvec", b: "bvec" };
for (const [base, name] of Object.entries(PREFIX)) for (const n of [2, 3, 4]) TYPES[name + n] = { base, n };
const typeOf = (base, n) => (n === 1 ? { f: "float", i: "int", u: "uint", b: "bool" }[base] : PREFIX[base] + n);

const BIND = new Map([["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]].flatMap((ops, i) => ops.map((o) => [o, i + 1])));
function parse(src) {
  const T = tokens(src);
  let i = 0;
  const at = (v) => T[i].v === v;
  const eat = (v) => at(v) && !!++i;
  const need = (v) => eat(v) || wrong(v);
  const wrong = (v) => {
    throw new Error(`This shader has “${T.slice(i, i + 6).map((t) => t.v).join(" ")}” where “${v}” should be.`);
  };
  const several = (one, end) => {
    const out = [];
    if (!eat(end)) {
      do out.push(one());
      while (eat(","));
      need(end);
    }
    return out;
  };
  const expr = () => {
    const a = pick();
    if (T[i].k !== "op" || !/^([-+*/%&|^]|<<|>>)?=$/.test(T[i].v)) return a;
    const op = T[i++].v.slice(0, -1);
    return { k: "set", op, a, b: expr() };
  };
  const pick = () => {
    const c = binary(1);
    if (!eat("?")) return c;
    const a = expr();
    need(":");
    return { k: "pick", c, a, b: expr() };
  };
  const binary = (min) => {
    let a = unary();
    for (;;) {
      const p = T[i].k === "op" && BIND.get(T[i].v);
      if (!p || p < min) return a;
      const op = T[i++].v;
      a = { k: "bin", op, a, b: binary(p + 1) };
    }
  };
  const unary = () => {
    const { k, v } = T[i];
    if (k !== "op" || !["-", "!", "~", "+", "++", "--"].includes(v)) return postfix();
    i++;
    const a = unary();
    return v.length > 1 ? { k: "set", op: v[0], a, b: { k: "one" } } : { k: "un", op: v, a };
  };
  const postfix = () => {
    let a = first();
    for (;;) {
      if (eat(".")) a = { k: "dot", a, s: T[i++].v };
      else if (eat("[")) (a = { k: "at", a, i: expr() }), need("]");
      else if (at("++") || at("--")) a = { k: "set", op: T[i++].v[0], a, b: { k: "one" } };
      else return a;
    }
  };
  const first = () => {
    const t = T[i++];
    if (t.k === "num") return { k: "num", v: t.v };
    if (t.k === "name") return eat("(") ? { k: "call", f: t.v, args: several(expr, ")") } : { k: "name", n: t.v };
    if (t.v !== "(") i--, wrong("a value");
    const e = expr();
    need(")");
    return e;
  };
  const statement = () => {
    if (eat("{")) {
      const list = [];
      while (!eat("}")) list.push(statement());
      return { k: "block", list };
    }
    if (eat("if")) {
      need("(");
      const c = expr();
      need(")");
      const a = statement();
      return { k: "if", c, a, b: eat("else") ? statement() : null };
    }
    if (eat("for")) {
      need("(");
      const from = statement(),
        test = expr();
      need(";");
      return { k: "for", from, test, step: several(expr, ")"), body: statement() };
    }
    if (eat("return")) {
      const e = at(";") ? null : expr();
      need(";");
      return { k: "return", e };
    }
    if (at("break") || at("continue")) return { k: T[i++].v, end: need(";") };
    const fixed = eat("const");
    if (TYPES[T[i].v] && T[i + 1].k === "name") {
      const t = T[i++].v,
        items = [];
      do items.push({ n: T[i++].v, v: eat("=") ? expr() : null });
      while (eat(","));
      need(";");
      return { k: "var", t, items, fixed };
    }
    const e = expr();
    need(";");
    return { k: "do", e };
  };
  const uniforms = [],
    fns = new Map();
  while (T[i].k !== "end") {
    if (eat("precision")) i += 2, need(";");
    else if (eat("out")) i += 2, need(";");
    else if (eat("uniform")) {
      const t = T[i++].v;
      do {
        const n = T[i++].v;
        let many = 0;
        if (eat("[")) (many = +T[i++].v), need("]");
        uniforms.push({ n, t, many });
      } while (eat(","));
      need(";");
    } else {
      const t = T[i++].v,
        n = T[i++].v;
      need("(");
      const params = several(() => {
        const out = eat("out");
        return { out, t: T[i++].v, n: T[i++].v };
      }, ")");
      if (!fns.has(n)) fns.set(n, []);
      fns.get(n).push({ n, t, params, body: statement() });
    }
  }
  return { uniforms, fns };
}

// ------------------------------------------------------------------ code generation
const F32 = 0x7d,
  I32 = 0x7f,
  F64 = 0x7c;
const leb = (n) => {
  const out = [];
  do {
    const b = n & 127;
    n >>>= 7;
    out.push(n ? b | 128 : b);
  } while (n);
  return out;
};
const signed = (n) => {
  n |= 0;
  for (const out = []; ; ) {
    const b = n & 127;
    n >>= 7;
    if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) return out.push(b), out;
    out.push(b | 128);
  }
};
const bits = new DataView(new ArrayBuffer(4));
const single = (x) => (bits.setFloat32(0, x, true), [0, 1, 2, 3].map((i) => bits.getUint8(i)));
const text = (s) => [...leb(s.length), ...[...s].map((c) => c.charCodeAt(0))];
const list = (items) => [...leb(items.length), ...items.flat()];

const COMPARE = { "==": [0x5b, 0x46, 0x46], "!=": [0x5c, 0x47, 0x47], "<": [0x5d, 0x48, 0x49], ">": [0x5e, 0x4a, 0x4b], "<=": [0x5f, 0x4c, 0x4d], ">=": [0x60, 0x4e, 0x4f] };
const ARITH = { "+": [0x92, 0x6a, 0x6a], "-": [0x93, 0x6b, 0x6b], "*": [0x94, 0x6c, 0x6c], "/": [0x95, 0x6d, 0x6e], "%": [0, 0x6f, 0x70], "&": [0, 0x71, 0x71], "|": [0, 0x72, 0x72], "^": [0, 0x73, 0x73], "<<": [0, 0x74, 0x74], ">>": [0, 0x75, 0x76] };
const KIND = { f: 0, i: 1, u: 2, b: 1 };
const FOLD = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b };
// Functions such as sin are imported from JavaScript and use 64 bits.
const OUTSIDE = { sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, atan2: 2, exp: 1, log: 1, pow: 2, tanh: 1 };

const num = (c) => ({ c: Math.fround(c), w: "f" });
const int = (c) => ({ c: c | 0, w: "i" });

// Compiles one function.
class Body {
  constructor(chip) {
    this.chip = chip;
    this.kinds = []; // the type of each local variable
    this.code = [];
    this.head = []; // uniforms are read once, at the start
    this.sent = new Map();
    this.scopes = [new Map()];
    this.depth = 0;
    this.loops = [];
  }
  emit(...bytes) {
    for (const b of bytes) this.code.push(b);
  }
  local(w) {
    this.kinds.push(w);
    return { l: this.kinds.length - 1, w };
  }
  push(r) {
    if (r.l !== undefined) this.emit(0x20, ...leb(r.l));
    else if (r.w === "f") this.emit(0x43, ...single(r.c));
    else this.emit(0x41, ...signed(r.c));
  }
  into(r) {
    this.emit(0x21, ...leb(r.l));
    return r;
  }
  keep(w) {
    return this.into(this.local(w));
  }
  do(w, code, ...refs) {
    refs.forEach((r) => this.push(r));
    this.emit(...[code].flat());
    return this.keep(w);
  }
  // Arithmetic and comparison of two numbers.
  two(base, op, a, b) {
    if (COMPARE[op]) return this.do("i", COMPARE[op][KIND[base]], a, b);
    if (base === "f" && a.c !== undefined && b.c !== undefined) return num(FOLD[op](a.c, b.c));
    return this.do(base === "f" ? "f" : "i", ARITH[op][KIND[base]], a, b);
  }
  f(op, a, b) {
    return this.two("f", op, a, b);
  }
  choose(w, test, yes, no) {
    return this.do(w, 0x1b, yes, no, test);
  }
  outside(name, ...refs) {
    for (const r of refs) this.push(r), this.emit(0xbb);
    this.emit(0x10, ...leb(this.chip.outside(name)), 0xb6);
    return this.keep("f");
  }
  sum(xs) {
    return xs.reduce((a, b) => this.f("+", a, b));
  }
  // ---- names
  look(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(name)) return this.scopes[i].get(name);
    if (this.sent.has(name)) return this.sent.get(name);
    if (name === "gl_FragCoord") {
      // main() stores it where the other functions can read it.
      this.chip.asked = true;
      const at = [0, 1].map((i) => (this.head.push(0x23, i, 0x21, ...leb(this.kinds.length)), this.local("f")));
      this.sent.set(name, { t: "vec4", r: [...at, num(0), num(1)] });
      return this.sent.get(name);
    }
    const u = this.chip.uniforms.get(name);
    if (!u || u.many) throw new Error(`This shader has no ${name}.`);
    const { base, n } = TYPES[u.t],
      w = base === "f" ? "f" : "i";
    const r = Array.from({ length: n }, (_, i) => {
      const l = this.local(w);
      this.head.push(0x41, 0, w === "f" ? 0x2a : 0x28, 2, ...leb(u.at + 4 * i), 0x21, ...leb(l.l));
      return l;
    });
    const v = { t: u.t, r };
    this.sent.set(name, v);
    return v;
  }
  lanes(s) {
    return [...s].map((c) => ["xyzw", "rgba", "stpq"].map((set) => set.indexOf(c)).find((i) => i >= 0));
  }
  place(n) {
    if (n.k === "name") return this.look(n.n);
    const a = this.place(n.a),
      at = n.k === "dot" ? this.lanes(n.s) : [this.expr(n.i).r[0].c];
    return { t: typeOf(TYPES[a.t].base, at.length), r: at.map((i) => a.r[i]) };
  }
  store(to, v) {
    // All values are on the stack before any is stored, so p.xy = p.yx works.
    const some = to.r.map((_, i) => i).filter((i) => to.r[i]);
    some.forEach((i) => this.push(v.r[i]));
    some.reverse().forEach((i) => this.into(to.r[i]));
  }
  fresh(t, v, want) {
    const to = { t, r: Array.from({ length: TYPES[t].n }, (_, i) => (!want || want.includes(i) ? this.local(TYPES[t].base === "f" ? "f" : "i") : undefined)) };
    if (v) this.store(to, v);
    return to;
  }
  // ---- values. A single number is always computed.
  expr(n, want) {
    switch (n.k) {
      case "num": return /u$/.test(n.v) ? { t: "uint", r: [int(+n.v.slice(0, -1))] } : /[.e]/.test(n.v) ? { t: "float", r: [num(+n.v)] } : { t: "int", r: [int(+n.v)] };
      case "name":
        if (n.n === "true" || n.n === "false") return { t: "bool", r: [int(+(n.n === "true"))] };
        return this.look(n.n);
      case "dot": {
        const at = this.lanes(n.s),
          a = this.expr(n.a, want && at.length > 1 ? at.filter((_, i) => want.includes(i)) : at);
        return { t: typeOf(TYPES[a.t].base, at.length), r: at.map((i) => a.r[i]) };
      }
      case "at": return this.item(n);
      case "un": return this.unary(n, want);
      case "bin": {
        if (n.op === "&&" || n.op === "||") return this.either(n);
        let a = this.expr(n.a, want),
          b = this.expr(n.b, want);
        // A matrix needs all of its numbers.
        if (want && (TYPES[a.t].cols || TYPES[b.t].cols)) (a = this.expr(n.a)), (b = this.expr(n.b));
        return this.binary(n.op, a, b);
      }
      case "pick": {
        this.push(this.expr(n.c).r[0]);
        this.open(0x04);
        const a = this.expr(n.a, want),
          out = this.fresh(a.t, a, TYPES[a.t].n > 1 ? want : null);
        this.emit(0x05);
        this.store(out, this.expr(n.b, want));
        this.close();
        return out;
      }
      case "set": {
        const to = this.place(n.a),
          { base } = TYPES[to.t];
        let v = n.b.k === "one" ? { t: typeOf(base, 1), r: [base === "f" ? num(1) : int(1)] } : this.expr(n.b);
        if (n.op) v = this.binary(n.op, to, v);
        this.store(to, v);
        return to;
      }
      case "call": return this.call(n, want);
    }
    throw new Error(`This shader has a ${n.k} in it.`);
  }
  item(n) {
    const u = n.a.k === "name" && this.chip.uniforms.get(n.a.n),
      i = this.expr(n.i).r[0];
    if (!u?.many) {
      const a = this.expr(n.a),
        { base, cols, rows } = TYPES[a.t];
      return cols ? { t: typeOf(base, rows), r: a.r.slice(i.c * rows, (i.c + 1) * rows) } : { t: typeOf(base, 1), r: [a.r[i.c]] };
    }
    const key = `${n.a.n}[${i.c}]`;
    if (i.c === undefined) {
      this.push(i);
      this.emit(0x41, 2, 0x74, 0x2a, 2, ...leb(u.at));
      return { t: "float", r: [this.keep("f")] };
    }
    if (!this.sent.has(key)) {
      const { n } = TYPES[u.t];
      const r = Array.from({ length: n }, (_, j) => {
        const l = this.local("f");
        this.head.push(0x41, 0, 0x2a, 2, ...leb(u.at + 4 * (n * i.c + j)), 0x21, ...leb(l.l));
        return l;
      });
      this.sent.set(key, { t: u.t, r });
    }
    return this.sent.get(key);
  }
  unary(n, want) {
    const a = this.expr(n.a, want),
      { base } = TYPES[a.t];
    const f = { "+": (x) => x, "!": (x) => this.do("i", 0x45, x), "~": (x) => this.two(base, "^", x, int(-1)), "-": (x) => (x.c !== undefined ? (base === "f" ? num(-x.c) : int(-x.c)) : base === "f" ? this.do("f", 0x8c, x) : this.two(base, "-", int(0), x)) }[n.op];
    return { t: a.t, r: a.r.map((x) => x && f(x)) };
  }
  // The second operand is only evaluated if it can change the result.
  either(n) {
    const out = this.fresh("bool", this.expr(n.a));
    this.push(out.r[0]);
    if (n.op === "||") this.emit(0x45);
    this.open(0x04);
    this.store(out, this.expr(n.b));
    this.close();
    return out;
  }
  binary(op, a, b) {
    const A = TYPES[a.t],
      B = TYPES[b.t];
    if (op === "*" && (A.cols || B.cols) && A.n > 1 && B.n > 1) return this.product(a, b);
    const n = Math.max(A.n, B.n);
    const r = Array.from({ length: n }, (_, i) => {
      const x = a.r[A.n > 1 ? i : 0],
        y = b.r[B.n > 1 ? i : 0];
      return x && y && this.two(A.base, op, x, y);
    });
    if (COMPARE[op]) return { t: "bool", r: [r.reduce((p, q) => this.two("i", op === "!=" ? "|" : "&", p, q))] };
    return { t: A.n >= B.n ? a.t : b.t, r };
  }
  product(a, b) {
    const A = TYPES[a.t],
      B = TYPES[b.t];
    const line = (xs, ys) => this.sum(xs.map((x, i) => this.f("*", x, ys[i])));
    const row = (m, M, j) => Array.from({ length: M.cols }, (_, c) => m.r[c * M.rows + j]),
      col = (m, M, c) => m.r.slice(c * M.rows, (c + 1) * M.rows);
    if (!B.cols) return { t: typeOf("f", A.rows), r: Array.from({ length: A.rows }, (_, j) => line(row(a, A, j), b.r)) };
    if (!A.cols) return { t: typeOf("f", B.cols), r: Array.from({ length: B.cols }, (_, c) => line(a.r, col(b, B, c))) };
    return { t: a.t, r: Array.from({ length: B.cols }, (_, c) => Array.from({ length: A.rows }, (_, j) => line(row(a, A, j), col(b, B, c)))).flat() };
  }
  turn(x, from, to) {
    if (from === to || (from !== "f" && to !== "f" && to !== "b")) return x;
    if (x.c !== undefined && to === "f") return num(from === "u" ? x.c >>> 0 : x.c);
    if (to === "f") return this.do("f", from === "u" ? 0xb3 : 0xb2, x);
    if (to === "b") return from === "f" ? this.f("!=", x, num(0)) : this.two("i", "!=", x, int(0));
    return this.do("i", [0xfc, to === "u" ? 1 : 0], x);
  }
  make(t, args) {
    const T = TYPES[t];
    const all = args.flatMap((a) => a.r.map((x) => this.turn(x, TYPES[a.t].base, T.base)));
    if (all.length > 1 || T.n === 1) return { t, r: all.slice(0, T.n) };
    return { t, r: Array.from({ length: T.n }, (_, i) => (T.cols && i % (T.rows + 1) ? num(0) : all[0])) };
  }
  texel([s, p], want) {
    const [ptr, w] = this.expr(s).r,
      at = this.expr(p).r;
    const i = this.two("i", "+", this.two("i", "*", at[1], w), at[0]);
    const here = this.two("i", "+", ptr, this.two("i", "<<", i, int(4)));
    const r = [];
    for (const k of new Set(want || [0, 1, 2, 3])) r[k] = this.do("f", [0x2a, 2, 4 * k], here);
    return { t: "vec4", r };
  }
  call(n, want) {
    if (TYPES[n.f]) return this.make(n.f, n.args.map((a) => this.expr(a)));
    if (n.f === "texelFetch") return this.texel(n.args, want);
    const args = n.args.map((a) => this.expr(a, BUILT[n.f]?.each && want));
    const fits = this.chip.fns.get(n.f)?.find((f) => f.params.length === args.length && f.params.every((p, i) => p.t === args[i].t));
    if (!fits) {
      if (!BUILT[n.f]) throw new Error(`This shader calls ${n.f}(${args.map((a) => a.t).join(", ")}), and there is no such thing.`);
      return BUILT[n.f](this, ...args);
    }
    // A function with a single line is inlined.
    const [line, more] = fits.body.list;
    if (line?.k === "return" && !more) {
      const { scopes } = this;
      this.scopes = [new Map(fits.params.map((p, i) => [p.n, args[i]]))];
      const out = this.expr(line.e, TYPES[fits.t].n > 1 ? want : undefined);
      this.scopes = scopes;
      return out;
    }
    fits.params.forEach((p, i) => p.out || args[i].r.forEach((r) => this.push(r)));
    this.emit(0x10, ...leb(this.chip.need(fits)));
    const back = this.fresh(fits.t);
    // The results are on the stack, the last one on top.
    const all = [...back.r, ...fits.params.flatMap((p, i) => (p.out ? args[i].r : []))];
    all.reverse().forEach((r) => this.into(r));
    return back;
  }
  // ---- statements
  open(code) {
    this.emit(code, 0x40);
    return ++this.depth;
  }
  close() {
    this.emit(0x0b);
    this.depth--;
  }
  go(label) {
    this.emit(0x0c, ...leb(this.depth - label));
  }
  run(n) {
    switch (n.k) {
      case "block":
        this.scopes.push(new Map());
        n.list.forEach((x) => this.run(x));
        this.scopes.pop();
        return;
      case "var":
        for (const { n: name, v } of n.items) {
          const read = TYPES[n.t].n > 1 ? this.uses.get(name) : null;
          const x = v && this.expr(v, read);
          this.scopes.at(-1).set(name, n.fixed && x.r.every((r) => r?.c !== undefined) ? x : this.fresh(n.t, x, read));
        }
        return;
      case "do": return void this.expr(n.e);
      case "if":
        this.push(this.expr(n.c).r[0]);
        this.open(0x04);
        this.run({ k: "block", list: [n.a] });
        if (n.b) this.emit(0x05), this.run({ k: "block", list: [n.b] });
        return this.close();
      case "for": {
        this.scopes.push(new Map());
        this.run(n.from);
        const out = this.open(0x02),
          top = this.open(0x03);
        this.push(this.expr(n.test).r[0]);
        this.emit(0x45, 0x0d, ...leb(this.depth - out));
        const next = this.open(0x02);
        this.loops.push({ out, next });
        this.run(n.body);
        this.loops.pop();
        this.close();
        n.step.forEach((x) => this.expr(x));
        this.go(top);
        this.close();
        this.close();
        this.scopes.pop();
        return;
      }
      case "break": return this.go(this.loops.at(-1).out);
      case "continue": return this.go(this.loops.at(-1).next);
      case "return":
        if (n.e) this.expr(n.e).r.forEach((r) => this.push(r));
        this.leave();
        return this.emit(0x0f);
    }
    throw new Error(`This shader has a ${n.k} in it.`);
  }
  // Which components of each variable are read, if not all of them.
  body(n) {
    this.uses = new Map();
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== "object") return;
      if (n.k === "name") return void this.uses.set(n.n, null);
      if (n.k !== "dot" || n.a.k !== "name") return Object.values(n).forEach(walk);
      if (this.uses.get(n.a.n) !== null) this.uses.set(n.a.n, [...(this.uses.get(n.a.n) || []), ...this.lanes(n.s)]);
    };
    walk(n);
    this.run(n);
  }
  leave() {
    this.outs.forEach((v) => v.r.forEach((r) => this.push(r)));
  }
  finish(params) {
    const kinds = this.kinds.slice(params).map((w) => [1, w === "f" ? F32 : w === "d" ? F64 : I32]);
    const code = [...list(kinds), ...this.head, ...this.code, 0x0b];
    return [...leb(code.length), ...code];
  }
}

// ------------------------------------------------------------------ built-in functions
// A function of numbers, applied to each component of a vector. A single number is used for all of them.
const each = (f, t) =>
  Object.assign(
    (g, ...vs) => {
      const n = Math.max(...vs.map((v) => TYPES[v.t].n));
      const first = vs.find((v) => TYPES[v.t].n === n);
      g.base = TYPES[vs[0].t].base;
      const row = (i) => vs.map((v) => v.r[TYPES[v.t].n > 1 ? i : 0]);
      return { t: t ? typeOf(t, n) : first.t, r: Array.from({ length: n }, (_, i) => (row(i).includes(undefined) ? undefined : f(g, ...row(i)))) };
    },
    { each: true },
  );
const op = (code) => each((g, x) => g.do("f", code, x));
const far = (name) => each((g, ...xs) => g.outside(name, ...xs));
const least = (g, x, y) => g.choose(x.w, g.two(g.base, "<", y, x), y, x),
  most = (g, x, y) => g.choose(x.w, g.two(g.base, "<", x, y), y, x);
const dot = (g, a, b) => g.sum(a.r.map((x, i) => g.f("*", x, b.r[i])));
const between = (g, x, lo, hi) => least(g, most(g, x, lo), hi);
const blend = (g, a, b, k) => g.f("+", g.f("*", a, g.f("-", num(1), k)), g.f("*", b, k));
const BUILT = {
  floatBitsToUint: each((g, x) => g.do("i", 0xbc, x), "u"),
  sqrt: op(0x91), abs: op(0x8b), floor: op(0x8e), ceil: op(0x8d),
  sin: far("sin"), cos: far("cos"), tan: far("tan"), asin: far("asin"), acos: far("acos"), exp: far("exp"), log: far("log"), tanh: far("tanh"), pow: far("pow"),
  atan: each((g, ...yx) => g.outside(yx.length > 1 ? "atan2" : "atan", ...yx)),
  fract: each((g, x) => g.f("-", x, g.do("f", 0x8e, x))),
  mod: each((g, x, y) => g.f("-", x, g.f("*", y, g.do("f", 0x8e, g.f("/", x, y))))),
  sign: each((g, x) => g.do("f", 0xb2, g.two("i", "-", g.f(">", x, num(0)), g.f("<", x, num(0))))),
  min: each(least), max: each(most), clamp: each(between),
  step: each((g, e, x) => g.choose("f", g.f("<", x, e), num(0), num(1))),
  mix: each((g, a, b, k) => (k.w === "i" ? g.choose("f", k, b, a) : blend(g, a, b, k))),
  smoothstep: each((g, a, b, x) => {
    const t = between(g, g.f("/", g.f("-", x, a), g.f("-", b, a)), num(0), num(1));
    return g.f("*", g.f("*", t, t), g.f("-", num(3), g.f("*", num(2), t)));
  }),
  dot: (g, a, b) => ({ t: "float", r: [dot(g, a, b)] }),
  length: (g, a) => ({ t: "float", r: [g.do("f", 0x91, dot(g, a, a))] }),
  distance: (g, a, b) => BUILT.length(g, g.binary("-", a, b)),
  normalize: (g, a) => g.binary("/", a, BUILT.length(g, a)),
  cross: (g, { r: [a, b, c] }, { r: [x, y, z] }) => ({ t: "vec3", r: [[b, z, c, y], [c, x, a, z], [a, y, b, x]].map(([p, q, r, s]) => g.f("-", g.f("*", p, q), g.f("*", r, s))) }),
  textureSize: (g, s) => ({ t: "ivec2", r: s.r.slice(1) }),
};
for (const [name, o] of [["lessThan", "<"], ["greaterThan", ">"], ["equal", "=="]]) BUILT[name] = (g, a, b) => each((g, x, y) => g.two(TYPES[a.t].base, o, x, y), "b")(g, a, b);
// Interpolates between texels, as the GPU does.
const MORE = `
vec4 texture(sampler2D s, vec2 p) {
  vec2 z = vec2(textureSize(s, 0)), q = p * z - .5, i = floor(q), f = q - i;
  ivec2 a = ivec2(clamp(i, vec2(0.), z - 1.)), b = ivec2(clamp(i + 1., vec2(0.), z - 1.));
  return mix(mix(texelFetch(s, a, 0), texelFetch(s, ivec2(b.x, a.y), 0), f.x), mix(texelFetch(s, ivec2(a.x, b.y), 0), texelFetch(s, b, 0), f.x), f.y);
}
vec4 textureLod(sampler2D s, vec2 p, float k) { return texture(s, p); }`;

// ------------------------------------------------------------------ the module
// Returns the bytes of a module with one function, rows(from, to), and the position of each uniform in
// memory. The first two words at "base" are the width of the picture and the address of its pixels.
export function assemble(source, { base = 0, shared = false, most = 65536 } = {}) {
  const { uniforms, fns } = parse(source + MORE);
  const places = new Map();
  let end = base + 8;
  for (const u of uniforms) {
    places.set(u.n, { t: u.t, many: u.many, at: end, n: TYPES[u.t].n * (u.many || 1), whole: TYPES[u.t].base !== "f" });
    end += 4 * TYPES[u.t].n * (u.many || 1);
  }
  const signatures = [],
    imports = [],
    bodies = [];
  const signature = (from, to) => {
    const s = [0x60, ...list(from.map((x) => [x])), ...list(to.map((x) => [x]))],
      i = signatures.findIndex((x) => x.join() === s.join());
    return i >= 0 ? i : signatures.push(s) - 1;
  };
  const wide = (t) => Array(TYPES[t].n).fill(TYPES[t].base === "f" ? F32 : I32);
  // Imports have to come first, so their places are reserved whether they are used or not.
  const names = Object.keys(OUTSIDE);
  for (const n of names) imports.push([...text("m"), ...text(n), 0, signature(Array(OUTSIDE[n]).fill(F64), [F64])]);
  const chip = {
    uniforms: places,
    fns,
    outside: (name) => names.indexOf(name),
    need(def) {
      if (def.index === undefined) {
        def.index = names.length + bodies.length;
        const slot = { of: signature(def.params.flatMap((p) => (p.out ? [] : wide(p.t))), [...wide(def.t), ...def.params.flatMap((p) => (p.out ? wide(p.t) : []))]) };
        bodies.push(slot);
        const g = new Body(chip);
        const scope = g.scopes[0];
        for (const p of def.params) if (!p.out) scope.set(p.n, g.fresh(p.t));
        const params = g.kinds.length;
        for (const p of def.params) if (p.out) scope.set(p.n, g.fresh(p.t));
        g.outs = def.params.filter((p) => p.out).map((p) => scope.get(p.n));
        g.body(def.body);
        def.t === "void" ? g.leave() : g.emit(0x00);
        slot.code = g.finish(params);
      }
      return def.index;
    },
  };
  // main() becomes a function of the position of the pixel, and its result is what it stores in "o".
  const [main] = fns.get("main");
  const pixel = new Body(chip),
    where = [pixel.local("f"), pixel.local("f")],
    slot = { of: signature([F32, F32], [F32, F32, F32, F32]) };
  bodies.push(slot);
  pixel.sent.set("gl_FragCoord", { t: "vec4", r: [...where, num(0), num(1)] });
  pixel.scopes[0].set("o", pixel.fresh("vec4"));
  pixel.outs = [pixel.scopes[0].get("o")];
  const mine = names.length;
  pixel.body(main.body);
  pixel.leave();
  if (chip.asked) where.forEach((r, i) => pixel.head.push(0x20, ...leb(r.l), 0x24, i));
  slot.code = pixel.finish(2);

  const g = new Body(chip);
  const [y, to] = [g.local("i"), g.local("i")],
    [x, w, at] = [g.local("i"), g.local("i"), g.local("i")],
    c = [0, 1, 2, 3].map(() => g.local("f"));
  const word = (r, i) => (g.emit(0x41, 0, 0x28, 2, ...leb(base + 4 * i)), g.into(r));
  const add = (r, n) => (g.push(r), g.emit(0x41, ...signed(n), 0x6a), g.into(r));
  const until = (r, end, body) => {
    const out = g.open(0x02),
      top = g.open(0x03);
    g.push(r), g.push(end), g.emit(0x4e, 0x0d, ...leb(g.depth - out));
    body();
    add(r, 1);
    g.go(top);
    g.close();
    g.close();
  };
  word(w, 0);
  word(at, 1);
  g.push(at), g.push(y), g.push(w), g.emit(0x6c, 0x41, 4, 0x74, 0x6a), g.into(at);
  until(y, to, () => {
    g.emit(0x41, 0), g.into(x);
    until(x, w, () => {
      for (const r of [x, y]) g.push(r), g.emit(0xb2, 0x43, ...single(0.5), 0x92);
      g.emit(0x10, ...leb(mine));
      [...c].reverse().forEach((r) => g.into(r));
      c.forEach((r, i) => (g.push(at), g.push(r), g.emit(0x38, 2, 4 * i)));
      add(at, 16);
    });
  });
  const rows = { of: signature([I32, I32], []), code: g.finish(2) };
  bodies.push(rows);
  const section = (id, bytes) => [id, ...leb(bytes.length), ...bytes];
  const memory = [...text("e"), ...text("memory"), 2, ...(shared ? [3, 0, ...leb(most)] : [0, 0])];
  const bytes = Uint8Array.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, list(signatures)),
    ...section(2, list([...imports, memory])),
    ...section(3, list(bodies.map((b) => [b.of]))),
    ...section(6, list([0, 1].map(() => [F32, 1, 0x43, 0, 0, 0, 0, 0x0b]))),
    ...section(7, list([[...text("rows"), 0, ...leb(names.length + bodies.length - 1)], [...text("pixel"), 0, ...leb(mine)]])),
    ...section(10, list(bodies.map((b) => b.code))),
  ]);
  return { bytes, uniforms: places, base, end };
}
// The functions that a module imports.
export const OUTER = { m: Object.fromEntries(Object.keys(OUTSIDE).map((n) => [n, Math[n]])) };
