// Makes a web page in one file, with a program and everything that it needs, including the fonts. The command
// line tool and "Save page" in the playground both use this.
import { steady } from "../ui/steady.js";
const escape = (s) => s.replace(/[&<]/g, (c) => ({ "&": "&amp;", "<": "&lt;" })[c]);
const dark = (hex) => {
  const [r, g, b] = (/^#(..)(..)(..)/.exec(hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")) ?? [0, "ff", "ff", "ff"]).slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.3 * r + 0.59 * g + 0.11 * b < 0.45;
};
// fonts: sans, more500 and more700 as base64, and range, the characters that need the last two.
// faces: the files of the typefaces that the program asks for, as base64, by the names in faces.js
// files: the pictures that it reads, as addresses with their data, by their names in the program. texts: its other files
// scroll: a film becomes an article, and scrolling moves the picture.
// bare: only the picture, without the program.
export function page(src, { title = "Exhibit", paper = "#ffffff", ink = dark(paper) ? "#f5f1e8" : "#121317", scroll = false, bare = false, runtime, fonts, faces: own = {}, files = {}, texts = {} }) {
  const face = (weight, data, range) => `@font-face { font-family: "Exhibit Sans"; src: url(data:font/woff2;base64,${data}) format("woff2"); font-weight: ${weight};${range ? ` unicode-range: ${range};` : ""} }`;
  const faces = rare(src, fonts.range) ? ["400 649", "650 900"].flatMap((w, i) => [face(w, fonts.sans), face(w, i ? fonts.more700 : fonts.more500, fonts.range)]) : [face("400 900", fonts.sans)];
  const parts = JSON.stringify({ faces: Object.fromEntries(Object.entries(own).map(([id, data]) => [id, `data:font/woff2;base64,${data}`])), files, texts }).replace(/<\//g, "<\\/"),
    more = [own, files, texts].some((x) => Object.keys(x).length) ? `<script>EXHIBIT_PARTS = ${parts};</script>\n` : "";
  return `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
${faces.join("\n")}
html { height: 100%; background: ${paper}; color: ${ink}; } body { margin: 0; height: 100%; }${scroll ? `
h1 { margin: 12vh 5vw 4vh; max-width: 9em; font: 900 clamp(2.8rem, 9.4vw, 9.6rem)/.9 "Exhibit Sans", system-ui, sans-serif; letter-spacing: -.045em; text-wrap: balance; }` : ""}
</style>
<body>${scroll ? `
<h1>${escape(title[0].toUpperCase() + title.slice(1))}</h1>` : ""}
<script type="text/exhibit"${bare ? "" : " data-code"} ${scroll ? "data-scroll" : "data-fill"}>
${src.trim().replace(/<\//g, "<\\/")}
</script>
${more}${bare ? "" : `<script>(${steady})()</script>\n`}<script>${runtime.replace(/<\/script/g, "<\\/script")}</script>
`;
}
// Whether the text uses a character that the main font lacks. The range has the same format as in CSS.
export const rare = (src, range) => {
  const spans = range.split(", ").map((r) => r.slice(2).split("-").map((x) => parseInt(x, 16)));
  return [...src].some((c) => spans.some(([a, b = a]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b));
};
