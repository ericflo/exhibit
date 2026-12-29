// Tests of the built pages that don't need a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./help.mjs";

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
