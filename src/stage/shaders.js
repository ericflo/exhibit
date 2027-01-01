// The part of the standard library that runs in shaders. color.js has the same functions for the CPU,
// and the tests check that the two agree.
export const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;
uniform vec2 uSize;
uniform vec2 uMouse;
uniform vec3 uInk, uPaper;
`;

const PLACE = `vec2 place(vec2 at) { return (2. * at - uSize) / min(uSize.x, uSize.y); }`;
const COLOR = `
float toLin(float c) { return abs(c) <= .04045 ? c / 12.92 : sign(c) * pow((abs(c) + .055) / 1.055, 2.4); }
float toGam(float c) { return abs(c) <= .0031308 ? c * 12.92 : sign(c) * (1.055 * pow(abs(c), 1. / 2.4) - .055); }
vec3 toLin(vec3 c) { return vec3(toLin(c.r), toLin(c.g), toLin(c.b)); }
vec3 toGam(vec3 c) { return vec3(toGam(c.r), toGam(c.g), toGam(c.b)); }
vec3 cbrt3(vec3 v) { return sign(v) * pow(abs(v), vec3(1. / 3.)); }
vec3 oklab(vec3 c) {
  c = toLin(c);
  vec3 l = cbrt3(vec3(dot(c, vec3(.4122214708, .5363325363, .0514459929)), dot(c, vec3(.2119034982, .6806995451, .1073969566)), dot(c, vec3(.0883024619, .2817188376, .6299787005))));
  return vec3(dot(l, vec3(.2104542553, .793617785, -.0040720468)), dot(l, vec3(1.9779984951, -2.428592205, .4505937099)), dot(l, vec3(.0259040371, .7827717662, -.808675766)));
}
vec3 unlab(vec3 c) {
  vec3 l = vec3(c.x + .3963377774 * c.y + .2158037573 * c.z, c.x - .1055613458 * c.y - .0638541728 * c.z, c.x - .0894841775 * c.y - 1.291485548 * c.z);
  l = l * l * l;
  return toGam(vec3(dot(l, vec3(4.0767416621, -3.3077115913, .2309699292)), dot(l, vec3(-1.2684380046, 2.6097574011, -.3413193965)), dot(l, vec3(-.0041960863, -.7034186147, 1.707614701))));
}
vec3 mixc(vec3 a, vec3 b, float k) { return k <= 0. ? a : k >= 1. ? b : unlab(mix(oklab(a), oklab(b), k)); }
// Colors with an opacity. One that is nearly transparent adds little of its color to a mixture.
vec4 mixc(vec4 a, vec4 b, float k) {
  k = clamp(k, 0., 1.);
  float o = mix(a.a, b.a, k);
  return vec4(mixc(a.rgb, b.rgb, o > 0. ? k * b.a / o : k), o);
}
vec4 fadec(vec3 c, float k) { return vec4(c, clamp(k, 0., 1.)); }
vec4 fadec(vec4 c, float k) { return vec4(c.rgb, c.a * clamp(k, 0., 1.)); }
vec4 bright(vec4 c, float k) { return vec4(c.rgb * k, c.a); }
vec4 sheer(vec4 c) { return vec4(c.rgb * c.a, c.a); }
vec4 blended(vec4 c) { return c.a > 0. ? vec4(c.rgb / c.a, c.a) : vec4(0.); }
vec3 rgb(float r, float g, float b) { return vec3(r, g, b); }
vec3 sheetOf(vec3 p) { return mix(p, vec3(1.), dot(p, vec3(.2126, .7152, .0722)) > .5 ? .75 : .08); }
vec3 hue(float k) {
  float h = 6.283185307 * (k + .07), c = .146 - .022 * cos(h - 3.5);
  return clamp(unlab(vec3(.73 + .09 * cos(h - 1.75), c * cos(h), c * sin(h))), 0., 1.);
}
vec3 fire(float k) { float x = max(0., k); return vec3(1.75 * pow(x, 1.05), .98 * pow(x, 2.1), .62 * pow(x, 3.6)); }
float lobe(float x, float mu, float a, float b) { float t = (x - mu) * (x < mu ? a : b); return exp(-.5 * t * t); }
vec3 spectrum(float nm) {
  float X = 1.056 * lobe(nm, 599.8, .0264, .0323) + .362 * lobe(nm, 442., .0624, .0374) - .065 * lobe(nm, 501.1, .049, .0382);
  float Y = .821 * lobe(nm, 568.8, .0213, .0247) + .286 * lobe(nm, 530.9, .0613, .0322);
  float Z = 1.217 * lobe(nm, 437., .0845, .0278) + .681 * lobe(nm, 459., .0385, .0725);
  vec3 c = vec3(dot(vec3(X, Y, Z), vec3(3.2406, -1.5372, -.4986)), dot(vec3(X, Y, Z), vec3(-.9689, 1.8758, .0415)), dot(vec3(X, Y, Z), vec3(.0557, -.204, 1.057)));
  return toGam(max(vec3(0.), c - .3 * min(0., min(c.r, min(c.g, c.b)))) * .55);
}`;

const NOISE = `
uint mixed(ivec3 p) {
  uint n = uint(p.x) * 1597334677u ^ uint(p.y) * 3812015801u ^ uint(p.z) * 2798796415u;
  n = (n ^ (n >> 15)) * 2246822519u;
  n ^= n >> 13;
  n *= 3266489917u;
  return n ^ (n >> 16);
}
float hash3(ivec3 p) { return float(mixed(p)) / 4294967295.; }
// Computes eight corners at once: four on the near side and four on the far side.
vec4 lean(uvec4 n, vec4 x, vec4 y, float z) {
  n = (n ^ (n >> 15)) * 2246822519u;
  n ^= n >> 13;
  n *= 3266489917u;
  n = (n ^ (n >> 16)) & 15u;
  vec4 u = mix(y, x, lessThan(n, uvec4(8u))), v = mix(mix(vec4(z), x, equal(n & 13u, uvec4(12u))), y, lessThan(n, uvec4(4u)));
  return u * (1. - 2. * vec4(n & 1u)) + v * (1. - vec4(n & 2u));
}
float hills(vec3 p) {
  const uvec3 K = uvec3(1597334677u, 3812015801u, 2798796415u);
  vec3 i = floor(p), f = p - i, e = f * f * f * (f * (f * 6. - 15.) + 10.);
  uvec3 a = uvec3(ivec3(i)) * K, b = a + K;
  uvec4 n = uvec4(a.x ^ a.y, b.x ^ a.y, a.x ^ b.y, b.x ^ b.y);
  vec4 x = f.x - vec4(0., 1., 0., 1.), y = f.y - vec4(0., 0., 1., 1.);
  vec4 c = mix(lean(n ^ a.z, x, y, f.z), lean(n ^ b.z, x, y, f.z - 1.), e.z);
  vec2 d = mix(c.xz, c.yw, e.x);
  return mix(d.x, d.y, e.y);
}
float noise(vec3 p) {
  float a = .81, r = 0.;
  p += vec3(.37, .71, .53);
  for (int i = 0; i < 4; i++) {
    r += a * hills(p);
    p = vec3(.8 * p.y + .6 * p.z, -.8 * p.x + .36 * p.y - .48 * p.z, -.6 * p.x - .48 * p.y + .64 * p.z) * 2.03 + vec3(17.1, 9.2, 5.4);
    a *= .5;
  }
  return r;
}
float chance(vec3 p) { return float(mixed(ivec3(floor(p + 1e-4)) + ivec3(37, 71, 53)) >> 8u) / 16777216.; }
vec4 noiseSlope(vec3 p) {
  float k = .81;
  vec4 r = vec4(0.);
  mat3 M = mat3(1.); // the axes of this layer, in the coordinates of the first
  const mat3 T = mat3(0., -.8, -.6, .8, .36, -.48, .6, -.48, .64);
  p += vec3(.37, .71, .53);
  for (int i = 0; i < 4; i++) {
    ivec3 c = ivec3(floor(p));
    vec3 f = fract(p), e = f * f * f * (f * (f * 6. - 15.) + 10.), d = 30. * f * f * (f - 1.) * (f - 1.);
    vec4 h = vec4(0.);
    for (int n = 0; n < 8; n++) {
      ivec3 o = ivec3(n & 1, (n >> 1) & 1, n >> 2);
      vec3 q = vec3(o), w = mix(1. - e, e, q), s = d * (q * 2. - 1.), t = f - q;
      uint m = mixed(c + o) & 15u;
      vec3 a = m < 8u ? vec3(1., 0., 0.) : vec3(0., 1., 0.), b = m < 4u ? vec3(0., 1., 0.) : m == 12u || m == 14u ? vec3(1., 0., 0.) : vec3(0., 0., 1.);
      vec3 g = ((m & 1u) == 1u ? -a : a) + ((m & 2u) == 2u ? -b : b);
      float v = dot(g, t);
      h += vec4(w.x * w.y * w.z * v, w.x * w.y * w.z * g + v * vec3(s.x * w.y * w.z, w.x * s.y * w.z, w.x * w.y * s.z));
    }
    r += k * vec4(h.x, h.yzw * M);
    M = T * M * 2.03;
    p = T * p * 2.03 + vec3(17.1, 9.2, 5.4);
    k *= .5;
  }
  return r;
}
vec3 stars(vec3 d) {
  d = normalize(d.xzy);
  vec3 g = vec3(0.);
  for (int q = 0; q < 3; q++) {
    vec3 p = d * float(q == 0 ? 34 : q == 1 ? 61 : 110);
    ivec3 i = ivec3(floor(p));
    float h = hash3(i + ivec3(0, 0, 77 * q));
    if (h > .93) {
      vec3 c = vec3(hash3(i.yzx + ivec3(0, 0, 5)), hash3(i.zxy + ivec3(0, 0, 9)), hash3(i.xzy + ivec3(0, 0, 3)));
      float e = length(p - vec3(i) - .25 - .5 * c);
      float b = pow(max(0., 1. - e / .2), 2.5) * (h - .93) * 60.;
      g += b * vec3(.75 + .5 * c.x, .92, .75 + .5 * c.y);
    }
  }
  return g;
}`;

// Numbers with their derivatives: the value, then its slope in x, y and z. tape.js does the same on the
// CPU, in reverse mode.
const SLOPES = `
vec4 s_c(float x) { return vec4(x, 0., 0., 0.); }
vec4 s_via(vec4 a, float v, float d) { return vec4(v, d * a.yzw); }
vec4 s_add(vec4 a, vec4 b) { return a + b; }
vec4 s_sub(vec4 a, vec4 b) { return a - b; }
vec4 s_mul(vec4 a, vec4 b) { return vec4(a.x * b.x, a.x * b.yzw + b.x * a.yzw); }
vec4 s_div(vec4 a, vec4 b) { float q = a.x / b.x; return vec4(q, (a.yzw - q * b.yzw) / b.x); }
vec4 s_addc(vec4 a, float k) { return vec4(a.x + k, a.yzw); }
vec4 s_mulc(vec4 a, float k) { return a * k; }
vec4 s_cdiv(float k, vec4 a) { return s_via(a, k / a.x, -k / (a.x * a.x)); }
vec4 s_pow(vec4 a, float p) { return s_via(a, raise(a.x, p), p * raise(a.x, p - 1.)); }
vec4 s_raise(vec4 a, vec4 b) {
  float v = raise(a.x, b.x);
  return vec4(v, (b.x == 0. ? 0. : b.x * raise(a.x, b.x - 1.)) * a.yzw + (a.x > 0. ? v * log(a.x) : 0.) * b.yzw);
}
vec4 s_mod(vec4 a, vec4 b) { return a - floor(a.x / b.x) * b; }
vec4 s_sqrt(vec4 a) { float r = sqrt(a.x); return s_via(a, r, .5 / max(r, 1e-9)); }
vec4 s_abs(vec4 a) { return a * sign(a.x); }
vec4 s_sin(vec4 a) { return s_via(a, sin(a.x), cos(a.x)); }
vec4 s_cos(vec4 a) { return s_via(a, cos(a.x), -sin(a.x)); }
vec4 s_tan(vec4 a) { float c = cos(a.x); return s_via(a, tan(a.x), 1. / (c * c)); }
vec4 s_asin(vec4 a) { return s_via(a, asin(a.x), 1. / sqrt(1. - a.x * a.x)); }
vec4 s_acos(vec4 a) { return s_via(a, acos(a.x), -1. / sqrt(1. - a.x * a.x)); }
vec4 s_exp(vec4 a) { float e = exp(a.x); return s_via(a, e, e); }
vec4 s_log(vec4 a) { return s_via(a, log(a.x), 1. / a.x); }
vec4 s_tanh(vec4 a) { float t = tanh(a.x); return s_via(a, t, 1. - t * t); }
vec4 s_angle(vec4 y, vec4 x) { return vec4(atan(y.x, x.x), (x.x * y.yzw - y.x * x.yzw) / max(x.x * x.x + y.x * y.x, 1e-20)); }
vec4 s_max(vec4 a, vec4 b) { return a.x >= b.x ? a : b; }
vec4 s_min(vec4 a, vec4 b) { return a.x <= b.x ? a : b; }
vec4 s_mix(vec4 a, vec4 b, vec4 k) { return a + s_mul(b - a, k); }
vec4 s_smooth(vec4 x, vec4 a, vec4 b) { vec4 t = s_max(s_min(s_div(x - a, b - a), s_c(1.)), s_c(0.)); return s_via(t, t.x * t.x * (3. - 2. * t.x), 6. * t.x * (1. - t.x)); }
vec4 s_far(vec4 x, vec4 y, vec4 z) { return s_sqrt(s_mul(x, x) + s_mul(y, y) + s_mul(z, z)); }
vec4 s_noise(vec4 x, vec4 y, vec4 z) { vec4 h = noiseSlope(vec3(x.x, y.x, z.x)); return vec4(h.x, h.y * x.yzw + h.z * y.yzw + h.w * z.yzw); }
vec4 s_link(float v, float a, float b, vec4 x, vec4 y) { return vec4(v, a * x.yzw + b * y.yzw); }`;

const TOOLS = `
// Whether a number has no value, like 0/0. The bits are compared because some drivers leave out isnan.
bool lost(float x) { return (floatBitsToUint(x) & 2147483647u) > 2139095040u; }
float real(float x) { return lost(x) ? 0. : clamp(x, -1e4, 1e4); }
vec4 real(vec4 v) { return vec4(real(v.x), real(v.y), real(v.z), real(v.w)); }
// The whole number below a / b, and what is left over. Many GPUs multiply by 1 / b instead, and then 7 / 7 is .99999994.
float whole(float a, float b) {
  float q = floor(a / b);
  return q - float((a - q * b) * b < 0.) + float((a - (q + 1.) * b) * b >= 0.);
}
float rest(float a, float b) { float r = a - b * whole(a, b); return abs(r) >= abs(b) ? b * .99999994 : r; }
// How often a loop runs again after the first time
int turns(float n) { return n > -.001 ? int(min(n + .001, 1e4)) : -1; }
float raise(float a, float b) {
  if (b == 0.) return 1.;
  if (a > 0.) return pow(a, b);
  if (a == 0.) return b > 0. ? 0. : 1e38;
  float odd = mod(b, 2.);
  return odd == 0. ? pow(-a, b) : odd == 1. ? -pow(-a, b) : pow(a, b);
}
// The square from -1 to 1 is always visible, and the longer sides show more.
${PLACE}
// The color of an image at a point. at is the place of its upper left corner and 1 over its width and height. If sharp is
// true, it is the color of the nearest pixel.
vec3 peek(sampler2D s, vec4 at, bool sharp, vec2 p) {
  vec2 q = (p - at.xy) * at.zw, z = vec2(textureSize(s, 0));
  if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return vec3(1.);
  if (sharp) q = (min(floor(q * z), z - 1.) + .5) / z;
  vec4 c = textureLod(s, q, 0.);
  return c.rgb + (1. - c.a);
}
vec4 field(sampler2D f, vec2 p) { return textureLod(f, p * min(uSize.x, uSize.y) / uSize * .5 + .5, 0.); }
void camera(vec2 p, vec3 from, vec3 to, float zoom, out vec3 eye, out vec3 look) {
  eye = from;
  vec3 f = normalize(to - from);
  vec3 r = length(f.xy) < 1e-6 ? vec3(1., 0., 0.) : normalize(vec3(f.y, -f.x, 0.));
  look = normalize(f * 2.4 * zoom + p.x * r + p.y * cross(r, f));
}`;

// The numbers of the program that a shader uses. It gets only those, four to a vector, because there is room for 1,024 vectors
// on most computers and for 224 on many phones.
export const numbersIn = (s) => (s.numbers ??= [...new Set([...s.lines.join("\n").matchAll(/\bL\[(\d+)\]/g)].map((m) => +m[1]))]);
// The variables are numbered in the order in which they appear, so that two shaders that do the same have the same text and
// the driver compiles only one of them. The values that are read from a list and never used are left out.
const linesOf = (s) => {
  const at = new Map(numbersIn(s).map((n, i) => [n, i])),
    names = new Map(),
    uses = new Map(),
    all = s.lines.join("\n");
  for (const [x] of all.matchAll(/\b_\w+/g)) uses.set(x, (uses.get(x) ?? 0) + 1);
  return all
    .replace(/^vec4 (_\w+) = texelFetch\(.*\n/gm, (line, x) => (uses.get(x) > 1 ? line : ""))
    .replace(/\bL\[(\d+)\]/g, (_, n) => `L[${at.get(+n) >> 2}].${"xyzw"[at.get(+n) & 3]}`)
    .replace(/\b_\w+/g, (x) => names.get(x) ?? (names.set(x, "_" + names.size.toString(36)), names.get(x)));
};
const uniforms = (s) =>
  (numbersIn(s).length ? `uniform vec4 L[${Math.ceil(numbersIn(s).length / 4)}];\n` : "") +
  s.uniforms.map((u) => (u.type === "pic" ? `uniform sampler2D ${u.name};\nuniform vec4 ${u.name}at;\nuniform bool ${u.name}sharp;\n` : u.type === "list" ? `uniform sampler2D ${u.name};\nuniform int ${u.name}n;\n` : `uniform ${u.type} ${u.name};\n`)).join("") +
  s.fields.map((f) => `uniform sampler2D ${f.name};\n`).join("");

const library = (body) => COLOR + NOISE + TOOLS + (body.includes("s_") ? SLOPES : "");
const sized = (body, scale = "") => (/\bonePixel\b/.test(body) ? `  float onePixel = ${scale}2. / min(uSize.x, uSize.y);\n` : "");
// How a color comes to the screen: t is the color at the pixel p, with an opacity if uClear is set, b is the light around it, and heat
// is how much the bright parts are compressed.
const ONSCREEN = `
uniform float uSeed, uSheer, uGrain, uMask, uClear;
uniform vec2 uCorner; // where the picture begins on the screen. Beyond its edge its last pixels are repeated.
float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
vec3 shoulder(vec3 x) { return mix(x, .82 + .18 * (1. - exp(-(x - .82) / .42)), step(.82, x)); }
vec4 onScreen(vec4 t, vec3 b, float heat, vec2 p) {
  vec3 c = max(vec3(0.), t.rgb);
  // Colors with an opacity come multiplied by it.
  float a = uClear > 0. ? clamp(t.a, 0., 1.) : 1.;
  if (a > 0.) c /= a;
  // Very bright colors spill into the other channels, so that they turn white.
  vec3 h = c + b;
  float over = max(0., max(h.r, max(h.g, h.b)) - 1.1);
  h += over * vec3(.10, .13, .16);
  h = mix(h, shoulder(h), heat);
  h += (speck(p) - .5) / 255. * uGrain;
  // Where a painting is transparent, only its glow is left.
  if (uClear > 0.) c = min(vec3(1.), mix(b, max(vec3(0.), h), a));
  // The opacity of each point, for fade
  if (uMask > 0.) return vec4(0., 0., 0., clamp(c.r, 0., 1.));
  // A layer of light is transparent where there is no light.
  return uClear > 0. ? vec4(c, max(a, max(c.r, max(c.g, c.b)))) : vec4(h, mix(1., clamp(max(h.r, max(h.g, h.b)), 0., 1.), uSheer));
}`;
const INSIDE = "clamp(gl_FragCoord.xy - uCorner, vec2(.5), uSize - .5)";
// The color of a shape comes right to the screen, unless it has to be blurred first.
const FILL = ONSCREEN + `
uniform bool uShow;
uniform float uSkew;
vec4 filled(vec4 c, vec2 p) { return uShow ? onScreen(c, vec3(0.), 0., p) : c; }
// If four points are mixed for each pixel of the canvas, none of them is level with another one or above it. That gives the most
// shades to level and upright edges.
vec2 skewed(vec2 p) {
  vec2 odd = mod(floor(p), 2.);
  return p + uSkew * vec2(.5 - odd.y, odd.x - .5);
}`;
// The point p that a pixel shows. On a surface that is seen in perspective, a pixel is as wide as the longer side of what it
// covers there. With the shorter one, thin lines would be broken in the distance, and flicker when the camera moves.
const onPlane = (body, point, end) => `  vec3 at = uMove * vec3(place(${point} + uJitter), 1.);
  if (at.z <= 0.) { o = ${end("vec4(0.)")}; return; } // beyond the horizon
  vec2 p = at.xy / at.z;
${sized(body, "uDense * max(length(uMove[0].xy - p * uMove[0].z), length(uMove[1].xy - p * uMove[1].z)) / at.z * ")}`;
// On a ball it is a point in space. n is the direction out of the ball there: to the right, up and towards the reader. Of a ball
// that is near, one sees less than half. sun is how much the light falls on it.
const onGlobe = (body, point) => `  vec2 seen = (uMove * vec3(place(${point} + uJitter), 1.)).xy;
  seen /= max(1., length(seen));
  vec3 n = vec3(seen * sqrt(1. - uNear * uNear) / (1. + uNear * sqrt(max(0., 1. - dot(seen, seen)))), 0.);
  n.z = sqrt(max(0., 1. - dot(n, n)));
  vec3 p = uAt + uTurn * n;
  float sun = dot(n, uSun);
${sized(body, "uDense * length(uMove[0].xy) * length(uTurn[0]) / max(n.z, .1) * ")}`;
export function paintSource(s) {
  const body = linesOf(s),
    pixel = s.skin ? INSIDE : "gl_FragCoord.xy",
    point = s.skin ? `skewed(${INSIDE})` : pixel,
    end = (color) => (s.skin ? `filled(${color}, ${pixel})` : color);
  return HEAD + uniforms(s) + library(body) + (s.skin ? FILL : "") + `
uniform vec2 uJitter;
uniform mat3 uMove;
uniform float uDense;
${s.ball ? "uniform mat3 uTurn;\nuniform vec3 uAt, uSun;\nuniform float uNear;\n" : ""}void main() {
  bool gone = false;
${(s.ball ? onGlobe : onPlane)(body, point, end)}${body}${s.ball === 1 ? "\n  o.xyz *= sqrt(.25 + .8 * max(0., sun + .05)); // the same as bright in color.js" : ""}
  // A pixel without a value is black, with an alpha of 0. Otherwise it would spread to the whole picture through the glow.
  // If the colors have an opacity, 0 is one of those, and the alpha is -1.
  o = ${end(`gone || lost(o.x) || lost(o.y) || lost(o.z) ? vec4(0., 0., 0., ${s.sheer ? "-1." : "0."}) : real(o)`)};
}`;
}
export function fieldSource(s) {
  const body = linesOf(s);
  return HEAD + uniforms(s) + library(body) + `
uniform sampler2D uPrev;
uniform float uStep, uKick;
vec4 here(int x, int y) { return texelFetch(uPrev, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), ivec2(uSize) - 1), 0); }
void main() {
  bool gone = false;
  vec2 p = place(gl_FragCoord.xy);
${sized(body)}${body}
  o = real(o);
}`;
}

// ------------------------------------------------------------------ light
const POST = `#version 300 es
precision highp float;
uniform sampler2D uTex, uMore;
uniform vec2 uSize;
uniform float uK;
out vec4 o;
`;
// Keeps only what is brighter than uK, which is white for a painting.
export const BRIGHT = POST + `
void main() {
  vec2 q = gl_FragCoord.xy / uSize, d = .5 / uSize;
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 s = texture(uTex, q + d * vec2(i & 1 ? .5 : -.5, i & 2 ? .5 : -.5) * 1.).rgb;
    c += min(s, vec3(24.));
  }
  c /= 4.;
  float b = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(uK, 1.5, b), 1.);
}`.replaceAll("i & 1 ?", "(i & 1) == 1 ?").replaceAll("i & 2 ?", "(i & 2) == 2 ?");
// Blurs a surface where a lens is out of focus for it, in the direction uWay. uLens has the distance that is in focus, and how
// wide the blur is far away from there, in pixels. A wide blur leaves gaps between the pixels that it reads, so before that
// each gap is blurred (uFine).
export const LENS = POST + PLACE + `
uniform mat3 uMove;
uniform vec2 uLens, uWay;
uniform bool uFine, uClear;
void main() {
  float z = (uMove * vec3(place(gl_FragCoord.xy), 1.)).z, r = uLens.y * abs(uLens.x * z - 1.), gap = max(2., r / 8.), all = 1.;
  if (z <= 0.) { o = vec4(0.); return; }
  if (uFine) { r = gap > 2. ? .45 * gap : 0.; gap = 2.; }
  vec2 q = gl_FragCoord.xy / uSize;
  vec4 sum = texture(uTex, q);
  int n = r > .2 ? int(ceil(3. * r / gap)) : 0;
  for (int i = 0; i < n; i++) {
    // Two neighbors are read at once, from a place between them.
    float x = (float(i) + .5) * gap, a = exp(-.5 * x * x / (r * r)), b = exp(-.5 * (x + 1.) * (x + 1.) / (r * r)), w = (a + b) * gap / 2.;
    vec2 d = (x + b / (a + b)) * uWay / uSize;
    sum += w * (texture(uTex, q + d) + texture(uTex, q - d));
    all += 2. * w;
  }
  // Without an opacity, points beyond the horizon have an alpha of 0 and don't count.
  o = uClear ? sum / all : sum.a > 0. ? vec4(sum.rgb / sum.a, 1.) : vec4(0.);
}`;
// A picture as light. Its first row is the one at the top.
export const ADD = POST + `
void main() {
  o = vec4(texelFetch(uTex, ivec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), 0).rgb, 0.);
}`;
export const DOWN = POST + `
void main() {
  vec2 q = gl_FragCoord.xy / uSize, d = .5 / uSize;
  vec3 c = texture(uTex, q).rgb * 4.;
  c += texture(uTex, q - d).rgb + texture(uTex, q + d).rgb + texture(uTex, q + vec2(d.x, -d.y)).rgb + texture(uTex, q + vec2(-d.x, d.y)).rgb;
  o = vec4(c / 8., 1.);
}`;
export const UP = POST + `
void main() {
  vec2 q = gl_FragCoord.xy / uSize, d = 1. / vec2(textureSize(uTex, 0));
  vec3 c = vec3(0.);
  c += texture(uTex, q + vec2(-2., 0.) * d).rgb + texture(uTex, q + vec2(2., 0.) * d).rgb + texture(uTex, q + vec2(0., 2.) * d).rgb + texture(uTex, q + vec2(0., -2.) * d).rgb;
  c += 2. * (texture(uTex, q + d).rgb + texture(uTex, q - d).rgb + texture(uTex, q + vec2(d.x, -d.y)).rgb + texture(uTex, q + vec2(-d.x, d.y)).rgb);
  o = vec4(texture(uMore, q).rgb + c / 12. * uK, 1.);
}`;
// A finished picture that has more pixels than its place on the canvas. Up to four of them are mixed there.
export const SMALL = POST + `
uniform vec2 uCorner, uPart; // uPart is how much of the texture the picture takes
void main() { o = texture(uTex, ${INSIDE} / uSize * uPart); }`;
// How much of the picture is brighter than white, from 0 up.
export const HEAT = POST + `
void main() {
  float s = 0.;
  for (int i = 0; i < 256; i++) {
    vec3 c = texture(uTex, (vec2(i % 16, i / 16) + .5) / 16.).rgb;
    s += min(1., max(c.r, max(c.g, c.b)));
  }
  o = vec4(smoothstep(0., .004, s / 256.));
}`;
// Colors up to white come out as written. If something in the picture is brighter, the bright parts are
// compressed instead of clipped, with one curve for the whole picture, so that the order of brightness is
// kept.
export const SHOW = POST + ONSCREEN + `
uniform sampler2D uHeat;
uniform float uBloom;
void main() {
  vec2 p = ${INSIDE}, q = p / uSize;
  o = onScreen(texture(uTex, q), texture(uMore, q).rgb * uBloom, uBloom > 0. ? max(uSheer, texelFetch(uHeat, ivec2(0), 0).r) : 0., p);
}`;

// Lines and dots drawn as light, which adds up. Neighboring segments of a line share the joint between them
// exactly, so that no joint is lit twice. JOINT moves the joints by less than anybody can see, because rounding would
// decide about the middles of pixels that are exactly on one.
export const JOINT = [0.0137, 0.0071];
export const LINE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ab;
layout(location = 1) in vec4 cut;
layout(location = 2) in vec4 c0;
layout(location = 3) in vec2 more;
uniform vec2 uSize;
out vec4 c;
out vec2 q;
out vec2 k;
flat out vec2 e;
void main() {
  vec2 v = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 d = ab.zw - ab.xy;
  float l = length(d);
  d = l > 1e-4 ? d / l : vec2(1., 0.);
  float w = more.y + 1.;
  vec2 at = mix(ab.xy - d * w, ab.zw + d * w, v.x) + vec2(-d.y, d.x) * (v.y * 2. - 1.) * w;
  q = vec2(mix(-w, l + w, v.x), (v.y * 2. - 1.) * w);
  const vec2 J = vec2(${JOINT});
  k = vec2(cut.xy == vec2(0.) ? 1. : dot(at - ab.xy + J, cut.xy), cut.zw == vec2(0.) ? -1. : dot(at - ab.zw + J, cut.zw));
  e = vec2(l, more.y);
  c = vec4(c0.rgb, mix(c0.a, more.x, clamp(q.x / max(l, 1e-4), 0., 1.)));
  gl_Position = vec4(at / uSize * 2. - 1., 0., 1.);
  gl_Position.y *= -1.;
}`;
export const LINE_FRAG = `#version 300 es
precision highp float;
in vec4 c;
in vec2 q;
in vec2 k;
flat in vec2 e;
out vec4 o;
void main() {
  if (k.x < 0. || k.y >= 0.) discard;
  float d = length(vec2(q.x - clamp(q.x, 0., e.x), q.y));
  o = vec4(c.rgb * c.a * clamp(e.y + .5 - d, 0., 1.), 1.);
}`;

// Rows of small shapes (see crowds.js). First, the edges of shapes are added up. Each pixel gets the part of it that is to the right
// of an edge that goes down, and what is to the right of one that goes up is taken away again.
export const EDGE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aEdge;
layout(location = 1) in float aEnd;
uniform vec2 uSize;
flat out vec4 e;
void main() {
  e = aEdge;
  vec2 low = floor(min(e.xy, e.zw)), high = vec2(aEnd, ceil(max(e.y, e.w)));
  gl_Position = vec4(mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1)) / uSize * 2. - 1., 0., 1.);
}`;
export const EDGE_FRAG = `#version 300 es
precision highp float;
flat in vec4 e;
out vec4 o;
float sum(float x) { return x <= 0. ? 0. : x >= 1. ? x - .5 : .5 * x * x; }
void main() {
  vec2 p = gl_FragCoord.xy + .5;
  float low = min(e.y, e.w), high = max(e.y, e.w), k = (e.z - e.x) / (e.w - e.y),
    a = clamp(p.y - 1., low, high), b = clamp(p.y, low, high),
    u = p.x - e.x - (a - e.y) * k, v = p.x - e.x - (b - e.y) * k,
    part = min(u, v) >= 1. ? 1. : max(u, v) <= 0. ? 0. : abs(u - v) < 1e-3 ? clamp(.5 * (u + v), 0., 1.) : (sum(u) - sum(v)) / (u - v);
  o = vec4((b - a) * part * sign(e.w - e.y));
}`;
// Then there is a rectangle for each shape, for each disc and for each part of a line. The colors of a ball are the gradients that
// glossy has (see draw.js).
export const CROWD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aMore;
layout(location = 2) in vec4 aInk;
layout(location = 3) in vec2 aKind;
uniform vec2 uSize, uShift;
flat out vec4 at, more, ink;
flat out vec2 kind;
void main() {
  at = aAt;
  more = aMore;
  ink = aInk;
  kind = aKind;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1), d = at.zw - at.xy;
  float l = length(d), far = kind.y + 1.;
  d = l > 0. ? d / l : vec2(1., 0.);
  vec2 p = kind.x == 0. ? mix(at.xy, at.zw, c)
    : kind.x < 4. ? at.xy + (2. * c - 1.) * (at.z + far)
    : at.xy + d * mix(-far, l + far, c.x) + vec2(-d.y, d.x) * (2. * c.y - 1.) * far;
  p = (p + uShift) / uSize;
  gl_Position = vec4(2. * p.x - 1., 1. - 2. * p.y, 0., 1.);
}`;
export const CROWD_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uSize, uShift;
uniform sampler2D uEdges;
flat in vec4 at, more, ink;
flat in vec2 kind;
out vec4 o;
// How much of a pixel at x is between a and b
float between(float x, float a, float b) { return max(0., min(x + .5, b) - max(x - .5, a)); }
// A disc whose pixels add up to its area, also if it is smaller than one of them
float disc(float d, float r) { return r > .57735 ? clamp(sqrt(r * r - 1. / 12.) + .5 - d, 0., 1.) : 3. * r * r * max(0., 1. - d); }
vec4 over(vec4 a, vec4 b) { return b + a * (1. - b.a); }
float bright(float k) { return sqrt(.25 + .8 * max(0., k + .05)); }
// How far a place of the ball, at which it mirrors the window, is from the middle of that
float pane(vec2 u, vec3 light) {
  vec3 n = vec3(u.x, -u.y, sqrt(max(0., 1. - dot(u, u)))), way = 2. * n.z * n - vec3(0., 0., 1.),
    p = vec3(light.z, 0., -light.x);
  p = length(p) > 1e-6 ? normalize(p) : vec3(1., 0., 0.);
  float far = dot(way, light);
  return far > .1 ? max(abs(dot(way, p)), abs(dot(way, cross(light, p)))) / far : 9.;
}
vec4 ball(vec2 u, float r, vec3 light, float white) {
  float lean = length(light.xy), side = light.z < 0. ? -1. : 1., most = light.z < 0. ? .5 : 1.02, l = length(u);
  vec2 way = lean > 1e-6 ? vec2(light.x, -light.y) / lean : vec2(0., -1.);
  // The steps of the two gradients
  float a = clamp(.5 + .5 * dot(u, way), 0., 1.) * 5., i = min(floor(a), 4.);
  vec3 rim = mix(min(vec3(1.), ink.rgb * bright(lean * (.4 * i - 1.))), min(vec3(1.), ink.rgb * bright(lean * (.4 * i - .6))), a - i);
  vec2 f = side * min(lean, .999) * way, q = u - f;
  float g = dot(f, q), b = clamp((g + sqrt(max(0., g * g + (1. - dot(f, f)) * dot(q, q)))) / (1. - dot(f, f)), 0., 1.) * 5., j = min(floor(b), 4.), s[2];
  for (int n = 0; n < 2; n++) {
    float k = (j + float(n)) / 5., x = side * (lean * (1. - k) - k), low = bright(lean * x);
    s[n] = most == low ? 1. : clamp((bright(lean * x + light.z * sqrt(max(0., 1. - x * x))) - low) / (most - low), 0., 1.);
  }
  vec4 c = over(vec4(rim, 1.) * ink.a, vec4(min(vec3(1.), ink.rgb * most), 1.) * ink.a * mix(s[0], s[1], b - j));
  if (r < 2.) return c;
  c = over(c, vec4(white * (l < .9 ? .15 * max(0., l - .8) : l < .96 ? mix(.015, .05, (l - .9) / .06) : mix(.05, .16, min(1., (l - .96) / .04)))));
  // The edge of the window is smooth over one pixel.
  float m = pane(u, light), w = length(vec2(pane(u + vec2(.5 / r, 0.), light) - pane(u - vec2(.5 / r, 0.), light), pane(u + vec2(0., .5 / r), light) - pane(u - vec2(0., .5 / r), light)));
  return m < 1. ? over(c, vec4(white * .8 * clamp(.5 + (.3 - m) / max(w, 1e-5), 0., 1.))) : c;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) - uShift, q = p - at.xy;
  int what = int(kind.x);
  vec4 c = vec4(ink.rgb, 1.) * ink.a;
  float k;
  if (what == 0) k = min(1., abs(texelFetch(uEdges, ivec2(floor(p) + more.xy), 0).r));
  else if (what == 1) k = kind.y > 0. ? between(length(q) - at.z, -kind.y, kind.y) : disc(length(q), at.z);
  else if (what == 2) k = disc(length(q), at.z), c = ball(q / max(at.z, .01) * min(1., at.z / max(length(q), 1e-6)), at.z, more.xyz, more.w);
  else {
    const vec2 J = vec2(${JOINT});
    if (what > 7) { if (any(lessThan(p, more.xy)) || any(greaterThan(p, more.zw))) discard; }
    else if (dot(q + J, more.xy) < 0. || (more.zw != vec2(0.) && dot(p - at.zw + J, more.zw) >= 0.)) discard;
    vec2 d = at.zw - at.xy;
    float l = length(d);
    d = l > 0. ? d / l : vec2(1., 0.);
    bool a = (what & 1) > 0, b = (what & 2) > 0;
    float x = dot(q, d), on = x - clamp(x, a ? min(x, 0.) : 0., b ? max(x, l) : l);
    k = between(length(vec2(on, dot(q, vec2(-d.y, d.x)))), -kind.y, kind.y) * between(x, a ? 0. : -1e6, b ? l : 1e6);
  }
  if (k <= 0.) discard;
  o = c * k;
}`;
