// The compiler from GLSL to WebAssembly. These are small shaders with known results. browser.test.mjs compares
// the large ones with a real GPU.
import test from "node:test";
import assert from "node:assert/strict";
import { OUTER, assemble } from "../src/stage/glsl.js";
import { Crew } from "../src/node/crew.js";
import { Soft } from "../src/stage/soft.js";
import { VERT } from "../src/stage/shaders.js";

// Runs main() for a picture of 4 by 4 pixels, and returns a function that reads one pixel.
function shade(body, more = "") {
  const { bytes, uniforms } = assemble(`uniform vec2 uSize; uniform sampler2D uT; uniform float L[3];\n${more}\nvoid main() { ${body} }`);
  const memory = new WebAssembly.Memory({ initial: 2 });
  const { rows } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { ...OUTER, e: { memory } }).exports;
  const f = new Float32Array(memory.buffer),
    i = new Int32Array(memory.buffer);
  const at = (name) => uniforms.get(name).at / 4;
  [i[0], i[1]] = [4, 4096];
  f.set([4, 4], at("uSize"));
  f.set([10, 20, 30], at("L"));
  i.set([32768, 4, 4], at("uT"));
  for (let k = 0; k < 64; k++) f[8192 + k] = k;
  rows(0, 4);
  return (x = 1, y = 2) => [...f.subarray(1024 + (y * 4 + x) * 4, 1028 + (y * 4 + x) * 4)];
}
const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-5 * Math.max(1, Math.abs(b[i])), `${a} should be ${b}`));

test("numbers, vectors and precedence", () => {
  near(shade("o = vec4(1. + 2. * 3., 7. - 2. - 1., 8. / 2. / 2., -3.);")(), [7, 4, 2, -3]);
  near(shade("vec3 v = vec3(1., 2., 3.); o = vec4(v.zyx * 2., v.y);")(), [6, 4, 2, 2]);
  near(shade("vec4 v = vec4(1., 2., 3., 4.); v.xy = v.yx; v.wz += v.xy; o = v;")(), [2, 1, 4, 6]);
  near(shade("vec2 p = gl_FragCoord.xy; o = vec4(p, uSize);")(3, 0), [3.5, 0.5, 4, 4]);
  near(shade("o = vec4(float(7 / 2), float(7 % 4), float(-7 / 2), float(int(-2.7)));")(), [3, 3, -3, -2]);
  near(shade("o = vec4(5. > 4. ? 1. : 2., 1. > 1. ? 1. : 2., vec2(1., 2.) == vec2(1., 2.) ? 1. : 0., vec2(1., 2.) != vec2(1., 3.) ? 1. : 0.);")(), [1, 2, 1, 1]);
});
test("unsigned integers", () => {
  const h = (n) => ((n = Math.imul(n ^ (n >>> 15), 2246822519)), (n ^= n >>> 13), n >>> 0);
  near(shade("uint n = 4000000000u; n = (n ^ (n >> 15)) * 2246822519u; n ^= n >> 13; o = vec4(float(n >> 16), float(n & 65535u), float(uint(-1.) > 5u), float(uint(int(-1)) >> 31));")(), [h(4000000000) >>> 16, h(4000000000) & 65535, 0, 1]);
});
test("loops, break and continue", () => {
  near(shade("float s = 0.; for (int i = 0; i < 10; i++) { if (i == 3) continue; if (i > 5) break; s += float(i); } o = vec4(s);")(), [12, 12, 12, 12]);
  near(shade("float s = 0.; for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) { if (j > i) break; s += 1.; } o = vec4(s);")(), [6, 6, 6, 6]);
  near(shade("o = vec4(f(5), f(1), f(0), 0.);", "float f(int n) { float r = 1.; for (int i = 0; i < 9; i++) { if (i == n) return r; r *= 2.; } return -1.; }")(), [32, 2, 1, 0]);
});
test("functions: overloads, out parameters, and use of gl_FragCoord", () => {
  const lib = "float two(float x) { return 2. * x; } vec2 two(vec2 x) { return x + x; } void split(float x, out float a, out vec2 b) { a = floor(x); b = vec2(x - a, x); } vec2 where() { return gl_FragCoord.xy; } vec2 there(vec2 d) { vec2 q = gl_FragCoord.xy; q += d; return q; }";
  near(shade("float a; vec2 b; split(3.25, a, b); o = vec4(two(a), two(b), 1.);", lib)(), [6, 0.5, 6.5, 1]);
  near(shade("o = vec4(where(), there(vec2(10., 20.)));", lib)(2, 3), [2.5, 3.5, 12.5, 23.5]);
});
test("&& and || skip the second operand", () => {
  near(shade("float n = 0.; bool a = false && bump(n), b = true || bump(n), c = true && bump(n); o = vec4(n, float(a), float(b), float(c));", "bool bump(out float n) { n = 7.; return true; }")(), [7, 0, 1, 1]);
});
test("matrices are stored by column", () => {
  near(shade("mat3 m = mat3(1., 2., 3., 4., 5., 6., 7., 8., 9.); o = vec4(m * vec3(1., 0., 2.), (vec3(1., 0., 2.) * m).y);")(), [15, 18, 21, 16]);
  near(shade("mat3 m = mat3(1., 2., 3., 4., 5., 6., 7., 8., 9.), i = mat3(1.); mat3 p = m * m; o = vec4(p[0].xyz, (i * m)[2].x);")(), [30, 36, 42, 7]);
  near(shade("mat3x2 m = mat3x2(1., 2., 3., 4., 5., 6.); o = vec4(m * vec3(1., 1., 1.), 0., 0.);")(), [9, 12, 0, 0]);
});
test("texture reads", () => {
  const here = "vec4 here(int x, int y) { return texelFetch(uT, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), ivec2(uSize) - 1), 0); }";
  near(shade("vec4 s = here(0, 0), l = here(1, 0) + here(-1, 0) - s; vec4 n = s; n.y = s.y + l.x; o = n;", here)(), [36, 73, 38, 39]);
  near(shade("o = vec4(here(9, 9).w, here(-9, -9).x, here(0, 1).yz);", here)(), [63, 0, 53, 54]);
  // In the middle between four texels.
  near(shade("o = texture(uT, vec2(.25, .5));")(), [26, 27, 28, 29]);
  near(shade("o = texture(uT, vec2(-3., 9.));")(), [48, 49, 50, 51]);
});
test("an array with a computed index", () => {
  near(shade("float s = 0.; for (int i = 0; i < 3; i++) s += L[i]; o = vec4(s, L[2], 0., 0.);")(), [60, 30, 0, 0]);
});
test("unsupported syntax gives an error with its position", () => {
  assert.throws(() => shade("o = vec4(nope(1.));"), /calls nope\(float\)/);
  assert.throws(() => shade("o = vec4(1.) @;"), /can’t be read from “@/);
  assert.throws(() => shade("if (true { }"), /where “\)” should be/);
});
test("several threads draw the same picture as one", () => {
  const src = "#version 300 es\nout vec4 o;\nuniform vec2 uSize;\nvoid main() { float s = 0.; for (int i = 0; i < 4000; i++) s += sin(float(i) * gl_FragCoord.x) * gl_FragCoord.y; o = vec4(s, gl_FragCoord.xy, 1.); }";
  assert.ok(VERT);
  const [a, b] = [null, new Crew(6)].map((crew) => {
    const g = new Soft(crew),
      t = g.target(200, 300);
    // The first pass starts the other threads, and the later ones reuse them.
    for (let i = 0; i < 4; i++) g.pass(src, t);
    if (crew) assert.ok(crew.ports.length === 6, "help came");
    return g.read(t, 0, 0, 200, 300);
  });
  assert.deepEqual(a, b);
});
