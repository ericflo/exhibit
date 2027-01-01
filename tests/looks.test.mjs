// What shaders read: pictures, lists and colors. A picture is drawn as an image first. All that has been computed is used again
// until something changes that can be seen.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, flatten } from "./help.mjs";
import { picture } from "../src/node/picture.js";
import { named } from "../src/stage/looks.js";
import { Soft } from "../src/stage/soft.js";

// The names of what the shaders of a program read
const names = (src) => flatten(compile(src).frame()).filter((m) => m.paint).map((m) => m.paint.u.map((v) => named(v)).join());
// The color in the middle of a film at some moments
async function middle(src, times) {
  const draw = await picture(compile(`frame(20, 20)\n${src}`), { width: 20, height: 20, film: true, words: false }),
    out = [];
  for (const t of times) out.push([...(await draw(t)).canvas.px.slice(3 * (10 * 20 + 10)).slice(0, 3)]);
  return out;
}
// How many images are made for shaders while this is done
async function made(work) {
  const { image } = Soft.prototype;
  let n = 0;
  Soft.prototype.image = function (...a) {
    return n++, image.apply(this, a);
  };
  try {
    await work(() => n);
  } finally {
    Soft.prototype.image = image;
  }
}

test("a picture is the same for a shader, whichever part of the program has drawn it", () => {
  const [a, b, c, d] = names(`reader(p) = rect(20, 20).fill(q => sample(p, q))
reader(circle(k mod 2 + 4).blur(1)).at(30k, 0) for k in 1..3
reader(circle(5).blur(1)).at(0, 30)`);
  assert.equal(a, c, "two items of a loop");
  assert.equal(a, d, "another line");
  assert.notEqual(a, b, "another size");
  // A picture in a picture can differ in a way that only the inner one shows.
  const [e, f, g] = names(`reader(p) = rect(20, 20).fill(q => sample(p, q))
reader(reader("four words are here".size(3).wrap(width: w))).at(w, 0) for w in [10, 20, 10]`);
  assert.notEqual(e, f);
  assert.equal(e, g);
});
test("lists and colors that differ have different names", () => {
  const list = (...xs) => named({ n: xs.length, data: Float32Array.from(xs) });
  assert.equal(list(1, 2, 3), list(1, 2, 3));
  assert.notEqual(list(1, -2, 3), list(-1, 2, 3), "two signs");
  assert.notEqual(list(1, 2, 3), list(1, 3, 2));
  const mix = (k) => named([[0, 0, 0, 1], { mix: [[0, 0, 0, 0.5], [1, 0, 0, 1], k] }]);
  assert.notEqual(mix(0.2), mix(0.4));
  assert.equal(mix(0.2), mix(0.2));
});
test("a color in a shader that depends on the paper turns into another one step by step", async () => {
  const src = `film {
  scene "A" {
    c = #ink.fade(0.5)
    sheet(c)
    "One."
    "Two and some more words."
      c = #red
  }
}
sheet(c) = square(20).fill(p => mix(c, c, p.x))`,
    reds = new Set((await middle(src, Array.from({ length: 30 }, (_, i) => i / 10))).map(([r]) => r.toFixed(2)));
  assert.ok(reds.size > 4, `Its red is ${[...reds]}`);
});
test("a picture that a shader reads has the ink of the page that it is on", async () => {
  const scene = (name, paper) => `  scene "${name}" by cut {
    paper(${paper})
    copy
    "One two three four five."
  }`,
    film = (...scenes) => `film {\n${scenes.join("\n")}\n}\ncopy = square(20).fill(p => sample(spot, p))\nspot = circle(8)`,
    both = film(scene("A", "#white"), scene("B", "#black")),
    dark = film(scene("B", "#black")),
    [light, later] = await middle(both, [1, 5]),
    [alone] = await middle(dark, [1]);
  assert.ok(light[0] < 0.2 && alone[0] > 0.8);
  assert.deepEqual(later, alone);
});
test("shapes of different sizes that read the same picture each keep it", () =>
  made(async (count) => {
    const draw = await picture(compile(`frame(20, 20)
film {
  scene "A" {
    t = 0..
    square(2).fill(p => mix(sample(circle(1), p), #red, t / 9)).scale(big).at(4big, 0) for big in [1, 3]
    "One two three four five."
  }
}`), { width: 200, height: 200, film: true, words: false });
    await draw(0.5);
    const first = count();
    assert.ok(first > 1, "one image for each size");
    for (const t of [0.6, 0.7, 0.8]) await draw(t);
    assert.equal(count(), first);
  }));
