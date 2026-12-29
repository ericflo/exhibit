// Prints the words of a film, shot by shot, and how long each picture needs.
import { readFileSync } from "node:fs";
import { compile } from "../src/lang/program.js";
import { script } from "../src/lang/film.js";
const p = compile(readFileSync(process.argv[2], "utf8"));
p.frame();
console.log(JSON.stringify(script(p.film)));
