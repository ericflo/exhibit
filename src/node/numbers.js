// Numbers as a narrator says them, because voices read figures in different ways:
//   2,250 two thousand two hundred and fifty   147 a hundred and forty-seven   1951 nineteen fifty-one   2005 two thousand and five
//   2.30 two point three   0.28 point two eight   45% forty-five percent   $900 nine hundred dollars   50-50 fifty-fifty
//   1990s nineteen nineties   661st six hundred and sixty-first   PRISM-4 PRISM four   Qwen3-4B Qwen three four B
//   $3.5 million three point five million dollars
// Four digits without a comma from 1100 to 2099 are a year.
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "),
  TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" "),
  SIZES = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]],
  NTH = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" },
  LARGE = /^(?:thousand|million|billion|trillion)\b/,
  N = String.raw`\d[\d,]*(?:\.\d+)?|\.\d+`;
const small = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
// first: whether the number begins with this part. Then 100 is "a hundred".
function whole(n, first = true) {
  for (const [size, name] of SIZES) {
    const rest = n % size;
    if (n >= size) return `${whole(Math.floor(n / size), first)} ${name}${rest ? ` ${rest < 100 ? "and " : ""}${whole(rest, false)}` : ""}`;
  }
  const rest = n % 100;
  return n < 100 ? small(n) : `${n < 200 && first ? "a" : ONES[Math.floor(n / 100)]} hundred${rest ? ` and ${small(rest)}` : ""}`;
}
function year(n) {
  const [a, b] = [Math.floor(n / 100), n % 100];
  if (n >= 2000 && n < 2010) return `two thousand${b ? ` and ${small(b)}` : ""}`;
  return `${small(a)} ${!b ? "hundred" : b < 10 ? `oh ${small(b)}` : small(b)}`;
}
function number(s) {
  const [a, b] = s.replaceAll(",", "").split(".");
  if (b != null) return `${+a ? `${whole(+a)} ` : ""}point ${[...(b.replace(/0+$/, "") || "0")].map((d) => ONES[d]).join(" ")}`;
  return /^(?:1[1-9]\d\d|20\d\d)$/.test(s) ? year(+s) : whole(+a);
}
// "forty-two" as "forty-second"
const nth = (said) => said.replace(/[a-z]+$/, (w) => NTH[w] ?? (w.endsWith("y") ? w.slice(0, -1) + "ieth" : w + "th"));
const many = (said) => (said.endsWith("y") ? said.slice(0, -1) + "ies" : said + "s");
// A word of a sentence with its numbers written out, or null if it has none. before, after: the words on both sides of it
export function spelledOut(word, before = "", after = "") {
  if (/\$[\d,.]+$/.test(before) && LARGE.test(word)) return word.replace(LARGE, "$& dollars");
  if (/\d[.”"’')\]]*$/.test(before) && /^[ap]\.?m\b/.test(word)) return word.replace(/^([ap])\.?m\.?/, "$1.m.");
  if (!/\d/.test(word) || /\d{16}/.test(word.replaceAll(",", ""))) return null;
  const [, open, core, close] = /^([“‘"'(\[]*)(.*?)([\s.,;:!?…”’"')\]—–-]*)$/su.exec(word),
    is = (pattern) => new RegExp(`^(?:${pattern})$`).exec(core);
  let m;
  const said =
    (m = is(`\\$(${N})`)) ? number(m[1]) + (LARGE.test(after) ? "" : " dollars")
    : (m = is(`(${N})%`)) ? `${number(m[1])} percent`
    : (m = is(`(${N})[-–](${N})`)) ? ((a) => a + (a.includes("-") ? " " : "-") + number(m[2]))(number(m[1]))
    : (m = is("(\\d\\d\\d0)s")) ? many(year(+m[1]))
    : (m = is("([\\d,]+)(?:st|nd|rd|th)")) ? nth(number(m[1]))
    : is(N) ? number(core)
    : core.replace(new RegExp(`(?<=\\p{L})-?(${N})(?:-(\\d+))?(?=\\p{Lu}|’|'|$)`, "gu"), (_, a, b) => ` ${number(a)}${b ? ` ${number(b)} ` : ""}`).replace(/\s+/g, " ").trim();
  return said === core ? null : open + said + close;
}
