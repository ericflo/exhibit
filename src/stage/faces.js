// Loads the typefaces that a program asks for. AT is the address of their files, which the build fills in. A saved page
// has them in EXHIBIT_PARTS (see page.js).
const files = new Map(),
  there = new Set();
export const summoned = new WeakSet();
// Returns when all of them have arrived, and tells whether one of them wasn't there before. Until then, and if one can't be
// loaded, its text is in the main typeface.
export function summon(ids, at = typeof AT === "undefined" ? "/fonts/faces/" : AT) {
  const set = typeof document === "undefined" ? globalThis.fonts : document.fonts;
  if (!set || typeof FontFace === "undefined") return Promise.resolve(false);
  const fresh = ids.some((id) => !there.has(id));
  return Promise.all(
    ids.map((id) => {
      if (!files.has(id)) {
        const face = new FontFace(id, `url(${globalThis.EXHIBIT_PARTS?.faces[id] ?? `${at}${id}.woff2`})`);
        set.add(face);
        summoned.add(face);
        files.set(id, face.load().then(() => there.add(id)).catch(() => files.delete(id)));
      }
      return files.get(id);
    }),
  ).then(() => fresh);
}
