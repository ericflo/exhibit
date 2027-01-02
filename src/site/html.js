// Parts of pages, written during the build from the program files.
import { existsSync, readFileSync } from "node:fs";
import { compile } from "../lang/program.js";
import { texts } from "../node/photos.js";
import { codeHtml, tintsOf, esc } from "../ui/code.js";

const root = new URL("../../programs/", import.meta.url),
  files = texts(root.pathname);
const cache = new Map();
export function program(name) {
  if (!cache.has(name)) {
    const src = readFileSync(new URL(name + ".exhibit", root), "utf8").trimEnd();
    cache.set(name, { src, program: compile(src, { files }) });
  }
  return cache.get(name);
}
export const has = (name) => existsSync(new URL(name + ".exhibit", root));
export const paint = (src, from, to) => {
  let p = null;
  try {
    p = compile(src, { files });
    p.frame();
  } catch {}
  return codeHtml(src, tintsOf(p), from, to);
};
export const lines = (src) => src.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).length;
export function code(name, { src = program(name).src, label = name } = {}) {
  return `<div class="code" data-code aria-label="${esc(label)}"><pre>${paint(src)}</pre></div>`;
}
// A picture and its program. The script on the page finds these and starts them. A picture whose contents
// are described in the text next to it has no text of its own (alt: null).
export function piece(name, { alt = "", cls = "", wall, src, still, attrs = "", codeless } = {}) {
  const text = src ?? program(name).src;
  return `<figure class="piece ${cls}" data-piece="${esc(name)}"${wall ? ` data-wall="${wall}"` : ""}${still ? " data-still" : ""} ${attrs}><canvas ${alt === null ? 'aria-hidden="true"' : `role="img" aria-label="${esc(alt)}"`}></canvas>${codeless ? `<script type="text/plain">${text.replace(/<\//g, "<\\/")}</script>` : code(name, { src: text, label: alt })}</figure>`;
}
export { esc };
// Code with a button that copies it. If here is set, the addresses in it get the name of the site.
export const copied = (text, here) => `<pre class="ex" data-copy${here ? " data-here" : ""}>${text}</pre><button class="copy">Copy</button>`;
