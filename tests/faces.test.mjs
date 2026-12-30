// The typefaces that the command line tool reads from the files of the web fonts
import assert from "node:assert/strict";
import { test } from "node:test";
import { FACES } from "../src/lang/faces.js";
import { faceOf, styleOf } from "../src/lang/type.js";
import { measure } from "../src/node/canvas.js";
import { faceFile } from "../src/node/faces.js";
import { readFont } from "../src/node/woff2.js";
import { near, wrong } from "./help.mjs";

const wide = (s, font) => measure(s, styleOf(font, false));
test("letters with a shape of their own when they stand together", () => {
  const caslon = readFont(faceFile("libre-caslon-text-italic-400")),
    title = readFont(faceFile("libre-caslon-display-400"));
  assert.deepEqual(caslon.split("contest"), ["c", "o", "n", "t", "e", "st"]);
  assert.deepEqual(caslon.split("office"), ["o", "ffi", "c", "e"]);
  // The T of Th is narrower than another one.
  const [T] = title.split("Th");
  assert.notEqual(T, "T");
  assert.equal(title.split("To")[0], "T");
  assert.ok(title.letter(T).wide < title.letter("T").wide || title.letter(T).loops[0].length !== title.letter("T").loops[0].length);
  assert.ok(wide("Thanks", "Libre Caslon Display") < wide("T", "Libre Caslon Display") + wide("hanks", "Libre Caslon Display"));
});
test("the Greek letters of a formula", () => {
  for (const id of ["old-standard-italic-400", "old-standard-400", "literata-400", "inter-400", "jetbrains-mono-400"]) for (const c of "μσπθΣ") assert.ok(readFont(faceFile(id)).has(c), `${c} in ${id}`);
});
test("a weight can be given by its name or its number", () => {
  assert.equal(faceOf("Archivo SemiBold").id, "archivo-600");
  assert.equal(faceOf("Archivo 650").id, "archivo-650");
  assert.equal(faceOf("Archivo Semi Condensed 750").id, "archivo-semi-condensed-750");
  assert.equal(faceOf("B612 Mono 700").id, "b612-mono-700");
  const e = wrong('"a".font("Archivo Condensed 640")');
  assert.equal(`${e.message} ${e.hint}`, "Archivo Condensed doesn’t have this weight. It has Medium, SemiBold, Bold, ExtraBold, 850.");
});
test("each typeface has the letters that programs use", () => {
  for (const [name, [, , weights]] of Object.entries(FACES))
    for (const w of weights) {
      const font = readFont(faceFile(`${name.toLowerCase().replaceAll(" ", "-")}-${w}`));
      for (const c of "AZaz09.,éß–’“%") assert.ok(font.has(c), `${c} in ${name} ${w}`);
      assert.ok(font.letter("H").wide > 0.2 && font.letter("H").loops.length, `${name} ${w}`);
    }
  assert.ok(near(wide("H", "Inter"), readFont(faceFile("inter-400")).letter("H").wide));
});
