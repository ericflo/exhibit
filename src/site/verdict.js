// The result of a proof as a sentence.
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
export function verdict(r) {
  if (!r) return "";
  const said = r.say[0].toUpperCase() + r.say.slice(1) + ".";
  // Two long numbers are placed under each other, so that it's easy to see where they differ.
  const [, a, b] = /^([\d,]{16,}) is not ([\d,]{16,})\.$/.exec(said) || [];
  if (!a) return esc(said);
  let n = 0;
  while (a[n] === b[n]) n++;
  const row = (s) => `<i class="long">${s.slice(0, n)}<em>${s.slice(n).replaceAll(",", ",<wbr>")}</em></i>`;
  return `${row(a)} is not ${row(b)}`;
}
