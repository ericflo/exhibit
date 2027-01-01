// The files that programs read with table and file. A program can only be compiled when they are there.
const texts = new Map(), // what is in each file, by its address, or null if there is none
  coming = new Map(); // what has been asked for

const address = (file, base) => {
  try {
    return new URL(file, new URL(base || ".", document.baseURI)).href;
  } catch {
    return file; // on a page without an address of its own
  }
};
// Takes files that have come with the page: their texts by their names
export function give(all, base) {
  for (const file in all) texts.set(address(file, base), all[file]);
}
// The text of a file, null if there is none, or undefined if it isn't there yet
export const textOf = (file, base) => texts.get(address(file, base));
// Gets a file. The result says when its text is there.
export function bring(file, base) {
  const at = address(file, base);
  if (texts.has(at)) return Promise.resolve();
  if (!coming.has(at)) coming.set(at, fetch(at).then((r) => (r.ok ? r.text() : null)).catch(() => null).then((text) => void texts.set(at, text)));
  return coming.get(at);
}
// The files whose names are written in a program
export const filesIn = (src) => [...new Set(Array.from(src.matchAll(/\b(?:table|file)\(\s*"([^"\n]+)"/g), ([, file]) => file))];
export const bringAll = (src, base) => Promise.all(filesIn(src).map((file) => bring(file, base)));
if (globalThis.EXHIBIT_PARTS?.texts) give(EXHIBIT_PARTS.texts);
