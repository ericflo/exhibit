// Loads the typefaces that a program asks for. AT is the address of their files, which the build fills in. A saved page
// has them in EXHIBIT_PARTS (see page.js).
const files = new Map(),
  there = new Set(),
  LATER = [1000, 4000, 15000];
export const summoned = new WeakSet();
// Returns when all of them have arrived, and tells whether one of them wasn't there before. Until then, and if one can't be
// loaded, its text is in the main typeface. When a server fails for a moment, the second try comes soon. After that nobody
// waits any more, and late is called if one of the later tries succeeds.
export function summon(ids, late) {
  const set = typeof document === "undefined" ? globalThis.fonts : document.fonts;
  if (!set || typeof FontFace === "undefined") return Promise.resolve(false);
  const fresh = ids.some((id) => !there.has(id));
  for (const id of ids) if (!files.has(id)) files.set(id, bring(id, set));
  const come = ids.map(async (id) => {
    const { soon, last } = files.get(id);
    if (!(await soon)) last.then((came) => came && late?.());
  });
  return Promise.all(come).then(() => fresh);
}
// Asks for a typeface until it comes. soon and last tell whether it is there after two tries and after all of them.
function bring(id, set) {
  const once = async () => {
      const face = new FontFace(id, `url(${globalThis.EXHIBIT_PARTS?.faces[id] ?? `${typeof AT === "undefined" ? "/fonts/faces/" : AT}${id}.woff2`})`);
      set.add(face);
      summoned.add(face);
      const came = await face.load().then(() => true, () => false);
      came ? there.add(id) : set.delete(face);
      return came;
    },
    again = (tries, waits) => waits.reduce((p, ms) => p.then((came) => came || new Promise((r) => setTimeout(r, ms)).then(once)), tries),
    soon = again(once(), [300]),
    last = again(soon, LATER);
  last.then((came) => came || files.delete(id)); // the next program with this typeface asks for it again
  return { soon, last };
}
