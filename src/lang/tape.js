import { noiseSlope } from "./color.js";

// Reverse-mode automatic differentiation. While a function runs on the tape, each number is a place on it.
// Reading the tape backwards gives the slope of the result with respect to all the inputs at once.
export class Tape {
  constructor() {
    this.size(1 << 14);
    this.n = 0;
    this.kept = []; // flows that are being differentiated, which refer to places on the tape
  }
  size(k) {
    const grow = (C, old) => {
      const a = new C(k);
      if (old) a.set(old);
      return a;
    };
    this.V = grow(Float64Array, this.V);
    this.A = grow(Int32Array, this.A);
    this.B = grow(Int32Array, this.B);
    this.P = grow(Float64Array, this.P);
    this.Q = grow(Float64Array, this.Q);
    this.G = new Float64Array(k);
    this.room = k;
  }
  put(v, a, p, b, q) {
    if (this.n === this.room) this.size(this.room * 2);
    const i = this.n++;
    this.V[i] = v;
    this.A[i] = a;
    this.P[i] = p;
    this.B[i] = b;
    this.Q[i] = q;
    return i;
  }
  c = (x) => this.put(x, -1, 0, -1, 0);
  // Whether this number depends on an input.
  loose = (i) => this.A[i] >= 0 || this.B[i] >= 0;
  // out = xs + k · as, for whole states at once.
  along(out, xs, as, k) {
    const m = xs.length;
    while (this.n + m > this.room) this.size(this.room * 2);
    const { V, A, B, P, Q } = this;
    let i = this.n;
    for (let j = 0; j < m; j++, i++) {
      const x = xs[j],
        a = as[j];
      V[i] = V[x] + k * V[a];
      A[i] = x;
      P[i] = 1;
      B[i] = a;
      Q[i] = k;
      out[j] = i;
    }
    this.n = i;
    return out;
  }
  add = (a, b) => this.put(this.V[a] + this.V[b], a, 1, b, 1);
  sub = (a, b) => this.put(this.V[a] - this.V[b], a, 1, b, -1);
  mul = (a, b) => this.put(this.V[a] * this.V[b], a, this.V[b], b, this.V[a]);
  div = (a, b) => this.put(this.V[a] / this.V[b], a, 1 / this.V[b], b, -this.V[a] / this.V[b] ** 2);
  // One of the operands is a plain number.
  addc = (a, k) => this.put(this.V[a] + k, a, 1, -1, 0);
  mulc = (a, k) => this.put(this.V[a] * k, a, k, -1, 0);
  cdiv = (k, a) => this.put(k / this.V[a], a, -k / this.V[a] ** 2, -1, 0);
  pow = (a, p) => this.put(this.V[a] ** p, a, p ? p * this.V[a] ** (p - 1) : 0, -1, 0);
  // a to the power b, when either can change.
  raise = (a, b) => {
    const x = this.V[a], y = this.V[b], v = x ** y;
    return this.put(v, a, y ? y * x ** (y - 1) : 0, b, x > 0 ? v * Math.log(x) : 0);
  };
  // a mod b.
  mod = (a, b) => {
    const k = Math.floor(this.V[a] / this.V[b]);
    return this.put(this.V[a] - k * this.V[b], a, 1, b, -k);
  };
  sqrt = (a) => this.put(Math.sqrt(this.V[a]), a, 0.5 / Math.sqrt(this.V[a]), -1, 0);
  abs = (a) => this.put(Math.abs(this.V[a]), a, Math.sign(this.V[a]), -1, 0);
  sin = (a) => this.put(Math.sin(this.V[a]), a, Math.cos(this.V[a]), -1, 0);
  cos = (a) => this.put(Math.cos(this.V[a]), a, -Math.sin(this.V[a]), -1, 0);
  tan = (a) => this.put(Math.tan(this.V[a]), a, 1 / Math.cos(this.V[a]) ** 2, -1, 0);
  asin = (a) => this.put(Math.asin(this.V[a]), a, 1 / Math.sqrt(1 - this.V[a] ** 2), -1, 0);
  acos = (a) => this.put(Math.acos(this.V[a]), a, -1 / Math.sqrt(1 - this.V[a] ** 2), -1, 0);
  angle = (y, x) => {
    const a = this.V[y], b = this.V[x], r = a * a + b * b || 1e-300;
    return this.put(Math.atan2(a + 0, b + 0), y, b / r, x, -a / r);
  };
  exp = (a) => this.put(Math.exp(this.V[a]), a, Math.exp(this.V[a]), -1, 0);
  log = (a) => this.put(Math.log(this.V[a]), a, 1 / this.V[a], -1, 0);
  tanh = (a) => {
    const t = Math.tanh(this.V[a]);
    return this.put(t, a, 1 - t * t, -1, 0);
  };
  max = (a, b) => (this.V[a] >= this.V[b] ? a : b);
  min = (a, b) => (this.V[a] <= this.V[b] ? a : b);
  sum = (xs) => xs.reduce((a, b) => this.add(a, b), this.c(0));
  most = (xs, best) => (xs.length ? xs.reduce((a, b) => best(a, b)) : this.c(best === this.max ? -Infinity : Infinity));
  // The length of a point. Where it is 0, the slope is taken to be 0, as for |x|.
  far = (...xs) => xs.reduce((a, b) => {
    const r = Math.hypot(this.V[a], this.V[b]);
    return this.put(r, a, r && this.V[a] / r, b, r && this.V[b] / r);
  }, this.c(0));
  mix = (a, b, k) => this.add(a, this.mul(this.sub(b, a), k));
  smooth = (x, from, to) => {
    const t = this.min(this.max(this.div(this.sub(x, from), this.sub(to, from)), this.c(0)), this.c(1)),
      v = this.V[t];
    return this.put(v * v * (3 - 2 * v), t, 6 * v * (1 - v), -1, 0);
  };
  noise = (x, y, z) => {
    const [v, a, b, c] = noiseSlope(this.V[x], this.V[y], this.V[z]);
    return this.put(v, this.put(v, x, a, y, b), 1, z, c);
  };
  // A number that was read from elsewhere, with its known slopes in x and y.
  link = (v, a, b, x, y) => this.put(v, x, a, y, b);
  // A copy of a structure with all of its numbers on the tape.
  lift = (x) => (typeof x === "number" ? this.c(x) : Array.isArray(x) ? x.map(this.lift) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "_k" ? v : this.lift(v)])) : x);
  rewind(n) {
    this.n = n;
    for (const k of this.kept) k.forget(n);
  }
  // Computes something without leaving anything on the tape.
  aside(f) {
    const { n } = this,
      v = f();
    this.rewind(n);
    return v;
  }
  slope(f, x) {
    // A slope can be taken inside another one, so start from the current end of the tape.
    const from = this.n,
      flows = this.kept.length;
    try {
      return this.back(from, this.lift(x), f);
    } finally {
      this.kept.length = flows;
      this.rewind(from);
    }
  }
  back(from, at, f) {
    const out = f(at),
      g = this.G;
    g.fill(0, from, this.n);
    g[out] = 1;
    const { A, B, P, Q } = this;
    for (let i = out; i >= from; i--) {
      const s = g[i];
      if (s === 0) continue;
      // A slope of 0 stays 0, even if what comes after it is infinitely steep, as at the end of √(x²).
      if (A[i] >= 0 && P[i] !== 0) g[A[i]] += s * P[i];
      if (B[i] >= 0 && Q[i] !== 0) g[B[i]] += s * Q[i];
    }
    const read = (y) => (typeof y === "number" ? g[y] : Array.isArray(y) ? y.map(read) : y && typeof y === "object" ? Object.fromEntries(Object.entries(y).map(([k, v]) => [k, k === "_k" ? v : read(v)])) : y);
    return read(at);
  }
}
// Structures of the same shape can be added and scaled.
export const tree1 = (a, f) => (typeof a === "number" ? f(a) : Array.isArray(a) ? a.map((x) => tree1(x, f)) : Object.fromEntries(Object.entries(a).map(([k, x]) => [k, k === "_k" ? x : tree1(x, f)])));
export const tree2 = (a, b, f) => (typeof a === "number" ? f(a, b) : Array.isArray(a) ? a.map((x, i) => tree2(x, b[i], f)) : Object.fromEntries(Object.entries(a).map(([k, x]) => [k, k === "_k" ? x : tree2(x, b[k], f)])));
export function flat(a, out = []) {
  if (typeof a === "number") out.push(a);
  else if (Array.isArray(a)) for (const x of a) flat(x, out);
  else for (const k in a) if (k !== "_k") flat(a[k], out);
  return out;
}
export function unflat(like, s, at = { i: 0 }) {
  if (typeof like === "number") return s[at.i++];
  if (Array.isArray(like)) return like.map((x) => unflat(x, s, at));
  const o = {};
  for (const k in like) o[k] = k === "_k" ? like[k] : unflat(like[k], s, at);
  return o;
}
