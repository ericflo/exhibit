// Tests of the built pages that don't need a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { lines } from "../src/site/html.js";
import { pale, rgb, WALLS } from "../src/site/walls.js";
import { root } from "./help.mjs";

test("paler text can be read on each wall", () => {
  const light = (c) => c.map((x) => (x > 0.04045 ? ((x + 0.055) / 1.055) ** 2.4 : x / 12.92)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0.05),
    contrast = (a, b) => Math.max(light(a) / light(b), light(b) / light(a));
  for (const [name, { ink, paper }] of Object.entries(WALLS)) {
    const [a, b] = [rgb(ink), rgb(paper)],
      k = +pale(a, b),
      least = Math.min(4.5, 0.85 * contrast(a, b));
    assert.ok(k < 1 && contrast(a.map((x, i) => k * x + (1 - k) * b[i]), b) >= least, `${name}: ${k}`);
  }
});
const dist = join(root, "dist");
const skip = !existsSync(join(dist, "index.html")) && "npm run build first";
test("each page has an address, and a picture for links to it", { skip }, () => {
  for (const path of ["", "learn/", "language/", "play/", "agents/"]) {
    const html = readFileSync(join(dist, path, "index.html"), "utf8");
    const tag = (name) => new RegExp(`<meta property="${name}" content="([^"]*)"`).exec(html)?.[1];
    assert.equal(/<link rel="canonical" href="([^"]*)"/.exec(html)?.[1], "https://exhibitlang.com/" + path);
    assert.equal(tag("og:url"), "https://exhibitlang.com/" + path);
    assert.ok(tag("og:title") && tag("og:description"), path);
    // A PNG file has its width and height in bytes 16 to 23.
    const picture = readFileSync(join(dist, new URL(tag("og:image")).pathname));
    assert.deepEqual([picture.readUInt32BE(16), picture.readUInt32BE(20)], [1200, 630]);
  }
});
test("the numbers in the README", { skip }, () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const [, kb] = /\((\d+) KB gzipped/.exec(readme);
  const now = gzipSync(readFileSync(join(dist, "exhibit.js")), { level: 9 }).length / 1024;
  assert.ok(Math.abs(kb - now) < 4, `exhibit.js has ${now.toFixed(1)} KB, and the README says ${kb}`);
  const [, count] = /\[(\d+) lines of Exhibit\]/.exec(readme);
  assert.equal(+count, lines(readFileSync(join(root, "programs/hole.exhibit"), "utf8")));
});
