// Reads tables of data. In a file, commas or tabs stand between the columns, and in a program usually spaces:
//
//   name      radius (km)  color
//   Mercury   2440         #gray
//   Venus     6052         #sand
//
// The first line has the names of the columns, and the units of numbers that have one. A table of numbers can do without it.
import { UNITS } from "./types.js";

const NUMBER = /^([-−+]?(?:\d{1,3}(?:,\d{3})+|\d[\d_]*)?(?:\.\d+)?(?:[eE][-+]?\d+)?)([%°]?)$/,
  NOTE = /^\s*--(?:\s|$)/;
// What is in a cell: a number, yes or no, a color, a text, or nothing
function read(cell) {
  const [, said, sign] = NUMBER.exec(cell) ?? [];
  if (/\d/.test(said)) return { k: "num", sign, v: said.replace("−", "-").replace(/[,_]/g, "") };
  if (cell === "yes" || cell === "no") return { k: "bool", v: cell === "yes" };
  if (/^#[\p{L}\d]+$/u.test(cell)) return { k: "color", v: cell.slice(1) };
  return { k: cell ? "text" : "none", v: cell };
}
// The name and the unit of a column: “First flight (years)” is firstFlight, in years. What isn't a unit is left out.
function titled(title) {
  const [, name, unit] = /^(.*?)\s*(?:[([]([^()[\]]*)[)\]])?\s*$/s.exec(title),
    [first = "", ...more] = name.replace(/['’]/g, "").normalize("NFKC").match(/[\p{L}\d]+/gu) ?? [];
  return { name: (/^\p{Lu}{2}/u.test(first) || first === first.toUpperCase() ? first.toLowerCase() : first[0].toLowerCase() + first.slice(1)) + more.map((w) => w[0].toUpperCase() + w.slice(1)).join(""), unit: Object.hasOwn(UNITS, unit ?? "") ? unit : "" };
}
// The cells of each line, where each of them begins (at), and where the line is. In quotes a cell can have commas and line breaks.
function linesOf(text) {
  const head = text.split("\n").find((l) => l.trim() && !NOTE.test(l)) ?? "",
    between = ["\t", ";", ","].find((c) => head.replace(/"[^"]*"/g, "").includes(c)),
    after = (sign, i) => ((j) => (j < 0 ? text.length : j))(text.indexOf(sign, i)),
    out = [];
  for (let i = 0; i < text.length; ) {
    const s = i,
      line = text.slice(i, after("\n", i));
    if (!line.trim() || NOTE.test(line)) {
      i += line.length + 1;
      continue;
    }
    const cells = [],
      at = [];
    if (!between) {
      for (const cell of line.matchAll(/[^ \t]+(?: [^ \t]+)*/g)) cells.push(cell[0]), at.push(s + cell.index);
      i += line.length + 1;
    } else
      for (let more = true; more; ) {
        while (text[i] === " ") i++;
        at.push(i);
        let cell = "";
        if (text[i] === '"') for (i++; i < text.length && (text[i] !== '"' || text[++i] === '"'); i++) cell += text[i];
        const to = Math.min(after(between, i), after("\n", i));
        cells.push(cell + text.slice(i, to).trim());
        more = text[to] === between;
        i = to + 1;
      }
    out.push({ cells, at, from: s, s: s + /^ */.exec(line)[0].length, e: s + line.trimEnd().length });
  }
  return out;
}
// The cells of a table that is typed into a program, for the editor, if token i is its text. Each has its place in the program
// and says what it is: the name of a column, { k: "name", name, unit }, or what read finds in it. A number that recell can change
// has places, the most digits that its column has after the point, and right, whether its column is aligned on the right.
export function cellsIn(src, toks, i) {
  const { k, s, e } = toks[i] ?? {};
  if (k !== "str" || toks[i - 1]?.v !== "(" || toks[i - 2]?.v !== "table" || !src.slice(s, e).includes("\n")) return [];
  const lines = linesOf(" ".repeat(s + 1) + src.slice(s + 1, e - 1)),
    plain = lines[0]?.cells.every((c) => read(c).k === "num"),
    cells = lines.flatMap(({ cells, at, from }, row) =>
      cells.map((cell, col) => {
        const is = row || plain ? read(cell) : { k: "name", ...titled(cell) };
        return { ...is, col, from, s: at[col], e: at[col] + cell.length - (is.sign?.length ?? 0) };
      }),
    );
  for (const col of new Set(cells.map((c) => c.col))) {
    const all = cells.filter((c) => c.col === col && c.k === "num" && !/e/i.test(c.v)),
      places = Math.max(...all.map((c) => c.v.split(".")[1]?.length ?? 0)),
      aligned = (at) => new Set(all.map((c) => c[at] - c.from)).size === 1;
    for (const c of all) Object.assign(c, { places, right: aligned("e") && !aligned("s") });
  }
  return cells;
}
// Writes another number into a cell. The columns next to it stay where they are, as long as there is room.
export function recell(src, { s, e, places, right }, v) {
  const old = src.slice(s, e),
    digits = { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: old.includes(",") },
    text = (+v.toFixed(places) || 0).toLocaleString("en-US", digits).replace("-", old.includes("−") ? "−" : "-"),
    more = text.length - old.length,
    moved = (gap) => " ".repeat(Math.max(2, gap.length - more));
  const before = src.slice(0, s).replace(/ {2,}$/, (gap) => (right ? moved(gap) : gap)),
    after = src.slice(e).replace(/^([%°]?)( {2,})(?=\S)/, (_, sign, gap) => sign + (right ? gap : moved(gap)));
  return before + text + after;
}
// The columns of a table, each with its name, the kind of what is in it and the unit, and its rows. In a table without names,
// the columns have none. wrong(message, hint, place) is called if something can't be right, and file is the name for its
// message.
export function tableOf(text, wrong, file = "") {
  const lines = linesOf(text.replace(/^\uFEFF/, " ").replace(/\r/g, " ")),
    of = file && ` of ${file}`;
  if (!lines.length) wrong(`${file || "This table"} is empty.`, "The first line of a table has the names of its columns, and each line below it is a row.");
  const plain = lines[0].cells.every((c) => read(c).k === "num"),
    head = plain ? null : lines.shift(),
    { length: wide } = (head ?? lines[0]).cells,
    titles = head?.cells.map(titled);
  titles?.forEach(({ name }, i) => {
    if (!/^\p{L}/u.test(name)) wrong(head.cells[i] ? `“${head.cells[i]}” can’t be the name of a column${of && ` in ${file}`}.` : `Column ${i + 1}${of} has no name.`, "The name of a column begins with a letter.", head);
    if (titles.findIndex((t) => t.name === name) < i) wrong(`Two columns${of} have the name “${name}”.`, null, head);
  });
  if (!lines.length) wrong(`${file || "This table"} has no rows.`, "Each line below the names of the columns is a row.", head);
  const rows = lines.map((line, i) => {
    const { length } = line.cells;
    if (length !== wide) wrong(`Row ${i + 1}${of} has ${length} ${length === 1 ? "column" : "columns"} instead of ${wide}.`, file ? null : "Between two columns there are at least two spaces, or there is a comma.", line);
    return line.cells.map(read);
  });
  const columns = Array.from({ length: wide }, (_, i) => {
    const all = rows.map((r) => r[i]),
      kinds = new Set(all.map((x) => x.k)),
      { name = null, unit = "" } = titles?.[i] ?? {};
    if (kinds.size === 2 && kinds.has("num") && kinds.has("none")) {
      const j = all.findIndex((x) => x.k === "none");
      wrong(`Row ${j + 1}${of} has no number for “${name}”.`, "Write one, or leave the row out.", lines[j]);
    }
    const k = kinds.size === 1 && !kinds.has("none") ? all[0].k : "text",
      signs = new Set(k === "num" ? all.filter((x) => Number(x.v)).map((x) => x.sign) : []),
      [sign = ""] = signs;
    if (signs.size > 1) {
      const j = all.findIndex((x) => !x.sign && Number(x.v));
      wrong(`Row ${j + 1}${of} has ${lines[j].cells[i]}${name ? ` for “${name}”` : ""}, and other rows have a number with ${[...signs].find(Boolean)}.`, null, lines[j]);
    }
    // Why this is text, although there are numbers in it
    const odd = k === "text" && kinds.has("num") && all.findIndex((x) => x.k !== "num");
    return { name, k, unit: k === "num" ? unit || sign : "", odd: odd !== false && `row ${odd + 1}${of} has ${lines[odd].cells[i] ? `“${lines[odd].cells[i]}”` : "nothing"}${name ? ` for “${name}”` : ""}` };
  });
  return { columns, rows: lines.map(({ cells }, j) => columns.map(({ k }, i) => (k === "text" ? cells[i] : rows[j][i].v))) };
}
// The rows as a running program has them: records, or lists of numbers if the columns have no names, or only the numbers if there is
// just one column. colors has the values of the colors in it.
export function rowsIn(text, colors) {
  const { columns, rows } = tableOf(text, () => {}),
    worth = columns.map(({ k, unit }) => (k === "num" ? (v) => Number(v) * (UNITS[unit]?.f ?? 1) : k === "color" ? (v) => colors[v] : (v) => v));
  if (columns[0].name == null) return rows.map((r) => (r.length === 1 ? worth[0](r[0]) : r.map((v, i) => worth[i](v))));
  return rows.map((r) => Object.fromEntries(columns.map(({ name }, i) => [name, worth[i](r[i])])));
}
// The text of a file as a program gets it: with one sign for a line break, and without the one at the end
export const plainText = (text) => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
