// The files of the typefaces. They are packed into exhibit.mjs. When the sources run without a build, they are read
// from their folder.
import { readFileSync } from "node:fs";
/* global PACKED */
export const faceFile = (id) => (typeof PACKED === "undefined" ? readFileSync(new URL(`../fonts/faces/${id}.woff2`, import.meta.url)) : Buffer.from(PACKED.faces[id], "base64"));
