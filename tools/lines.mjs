// Prints the words of a film, shot by shot, and how long each picture needs.
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { compile } from "../src/lang/program.js";
import { script } from "../src/lang/film.js";
import { texts } from "../src/node/photos.js";
const p = compile(readFileSync(process.argv[2], "utf8"), { files: texts(dirname(process.argv[2])) });
p.frame();
console.log(JSON.stringify(script(p.film)));
