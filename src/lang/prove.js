// Claims (keep lines): whether they are true, and how that is known.
//
// Each claim is tested first, at many settings of the dials (trial.js). If it passes, exact arithmetic tries to prove it
// (ways.js, which uses reader.js and algebra.js). There are four results:
//   proved   it is true for all values, by one of the ways in ways.js
//   held     it was true at all settings that were tested
//   broken   it is false, and the result has the values for which it is
//   untried  the program never reached it
import { Trial, rehearse } from "./trial.js";
import { digits, unitTail } from "./types.js";
import { byCalculus, edges, gaveUp, middle, settle } from "./ways.js";

const attempt = (f) => {
  try {
    return f();
  } catch (e) {
    if (gaveUp(e)) return null;
    throw e;
  }
};
const finite = (c) => Number.isFinite(c.l) && Number.isFinite(c.r);
const many = (n) => n.toLocaleString("en-US");
const IS_NOT = { "==": "", "<": "less than ", ">": "more than ", "<=": "at most ", ">=": "at least " };

// Two numbers with as many digits as are needed to tell them apart.
function apart(l, r, measured) {
  for (let n = 4; n < 16; n++) {
    const [a, b] = [l, r].map((x) => digits(x, n, measured));
    if (a !== b) return [a, b];
  }
  return [l, r].map((x) => (Number.isFinite(x) ? String(x) : digits(x)));
}
// Where a claim is false: the settings of the dials, and the items of the loops around it
function when(program, { c, used, places = 3, mouse }) {
  // If a name changes in a film, the last of its dials has the value that it has then.
  const known = [...program.dials.values()].filter((d) => d.name && typeof used.get(d.id)?.x === "number"),
    is = (name, x, f, unit) => `${name} = ${digits(x / f, Math.max(3, places), !!unit)}${unitTail(unit)}`,
    all = known.filter((d, i) => !(known[i + 1]?.onward && known[i + 1].name === d.name)).map(({ id, name, f, unit }) => is(name, used.get(id).x, f, unit));
  for (const [name, x, f, unit] of c.of?.() ?? []) all.push(typeof x === "number" ? is(name, x, f, unit) : x == null ? `${name} is item ${f}` : `${name} = “${x}”`);
  if (mouse) all.push(`the pointer is at (${mouse.map((x) => digits(x)).join(", ")})`);
  return all.length ? " when " + all.join(", ") : "";
}
function broken(program, k, bad, after = "") {
  const { c, exact } = bad,
    { f = 1, u, op = k.op } = c,
    [l, r] = exact ? exact.sides.map((x) => middle(exact.F, x)) : [c.l, c.r];
  // Whole numbers are shown with all of their digits. If the difference is smaller than the computer's rounding errors, only
  // the difference is shown.
  const whole = f === 1 && exact?.sides.map((x) => x.rational()).map((x) => (x?.[1] === 1n ? x[0].toLocaleString("en-US").replace("-", "−") : null));
  const unit = unitTail(u),
    gap = exact && Math.abs(middle(exact.F, exact.sides[0].sub(exact.sides[1]))) / f,
    tiny = gap && gap < 1e-14 * Math.abs(l / f),
    [a, b] = whole && whole.every(Boolean) ? whole : c.l == null ? [] : tiny ? [digits(l / f, 4, !!u), digits(l / f, 4, !!u)] : apart(l / f, r / f, !!u),
    none = ["left", "right"].filter((_, i) => Number.isNaN([c.l, c.r][i])); // for example asin(2)
  let say = "not true";
  if (none.length) say = `the ${none.join(" and the ")} side has no value`;
  else if (c.l != null && c.l === c.r && !Number.isFinite(c.l) && !exact) say = bad.sure ? "not true" : "both sides are too large to compute";
  else if (a && op === "!=") say = `both sides are ${(whole && a === b ? a : digits(l / f, 4, !!u)) + unit}`;
  else if (a && a === b && gap && op === "==") say = `not equal: they differ by ${digits(gap, 3, true)}${unit}`;
  else if (a) say = `${a + unit} is not ${IS_NOT[op] ?? ""}${b + unit}`;
  return { status: "broken", l, r, say: say + (after || when(program, bad)) };
}
const untried = (k) => ({ status: "untried", how: "never", say: typeof k.idle === "string" ? `not tested, because nothing uses ${k.idle}` : "not tested, because the program never gets this far" });

// A claim outside of the flows.
function claim(program, trial, id, k) {
  const agree = trial.check(id),
    got = trial.tally.get(id) || 0;
  let v = trial.bad.get(id)?.sure ? null : attempt(() => settle(program, k.node));
  if (v?.never) {
    if (!got) return untried(k);
    v = null;
  }
  if (!agree) v = null;
  if (v?.open.length && !trial.bad.has(id)) {
    // If all settings were tested, both sides have a value at each of them. But the inputs of a function could be others.
    const given = ({ R, f }) => [...R.F.inner(f)].some((i) => R.F.symbols[i].given);
    if (trial.complete && got === trial.count) v.open = v.open.filter(given);
    trial.probe(id, v.open);
  }
  const bad = trial.bad.get(id);
  if (bad && (bad.sure || (!v && trial.touches(id)) || (v?.open.length && !finite(bad.c)))) return broken(program, k, trial.round(id));
  if (v) {
    const { how, every, say, open } = v,
      where = !open.length ? "" : k.node.a.k === "compare" ? " where both sides have a value" : " where everything in it has a value";
    return { status: "proved", how, every: every + where, say: (!where && say) || `proved${every ? " " + every : ""}${where}` };
  }
  if (!got) return untried(k);
  if (!trial.complete) {
    trial.probe(id, attempt(() => edges(program, k.node)) || []);
    if (!trial.bad.has(id)) trial.search(id);
    if (trial.bad.has(id) && trial.touches(id)) return broken(program, k, trial.round(id));
  }
  const held = { status: "held", how: "sampling", count: got };
  // In a function or a loop, a claim that looks constant can still depend on an input.
  if (!k.dyn && (trial.count === 1 || !trial.inside(id))) return { ...held, count: 1, say: `true${trial.samples.get(id)[0].c.op === "==" ? " to 9 digits" : ""}, and nothing in it depends on a dial` };
  if (got < trial.count) return { ...held, say: `true at all ${many(got)} settings that reach this line` };
  if (trial.complete && got === 1) return { ...held, say: "true when it is computed" };
  return { ...held, say: `true at all ${many(got)} ${trial.complete ? "possible settings" : "settings tested"}` };
}
// A claim in a flow.
function flowing(program, trial, id, k, v, run) {
  const proved = { status: "proved", how: v?.how, every: v?.every, say: v?.say };
  if (k.idle) return v ? proved : untried(k);
  const ran = run(),
    b = ran.broke.get(id) || trial.bad.get(id),
    w = ran.went.get(id);
  // The program may only ask for one moment, or run the flow until something stops it.
  const asked = b?.c.at != null || w?.to != null || w?.ends,
    second = asked && !k.timed ? "" : " s";
  if (b) {
    const { c, t = c.at ?? 0 } = b,
      worth = (x) => digits(x / c.f, 3, !!c.u) + unitTail(c.u);
    const after = ` after ${digits(t, 2)}${second}`,
      say = !c.conserved ? "not true" + after : finite(c) ? `it started at ${worth(c.r)} and was ${worth(c.l)}` + after : "it has no value" + (Number.isFinite(c.r) ? after : " at the start");
    return { status: "broken", how: "running", l: c.l, r: c.r, t, say: say + when(program, b) };
  }
  if (v) return proved;
  if (!w) return untried(k);
  if (!asked) return { status: "held", how: "running", count: ran.t, say: ran.count > 1 ? `true for ${Math.round(ran.t)} seconds at all ${ran.count} settings tested` : `true for the ${Math.round(ran.t)} seconds that were tested` };
  const n = trial.tally.get(id) || 0;
  return { status: "held", how: "sampling", count: n || 1, say: `true all the way to ${w.ends ? "where it stops" : digits(w.to, 3) + second}${n > 1 ? `, at all ${many(n)} settings tested` : ""}` };
}

export function prove(program) {
  const keeps = [...program.keeps],
    out = new Map(keeps.map(([id]) => [id, null]));
  if (!keeps.length) return out;
  const trial = new Trial(program);
  for (const [id, k] of keeps) if (!k.flow) out.set(id, claim(program, trial, id, k));
  // A claim outside of a flow can be about the current state of the flow, so it has to be tested at later times too.
  const later = program.flows ? keeps.filter(([id, k]) => k.dyn && out.get(id)?.status === "held") : [];
  // Running a flow also checks the proofs about it, and a few settings are enough for that.
  const sure = new Map(keeps.map(([id, k]) => [id, k.flow && (k.conserved || k.idle) && attempt(() => byCalculus(program, k))])),
    unsettled = later.length > 0 || keeps.some(([id, k]) => k.flow && !k.idle && !sure.get(id));
  let ran = null;
  const run = () => (ran ??= attempt(() => rehearse(program, unsettled ? 40 : 3, later.length > 0)) || { broke: new Map(), went: new Map(), t: 0, count: 1 });
  for (const [id, k] of keeps) if (k.flow) out.set(id, flowing(program, trial, id, k, sure.get(id), run));
  for (const [id, k] of later) {
    const { broke, t } = run(),
      b = broke.get(id),
      was = out.get(id);
    if (b) out.set(id, { ...broken(program, k, b, ` after ${digits(b.t, 2)} s`), t: b.t });
    else out.set(id, { ...was, say: `${was.say.replace("possible settings", "settings tested")}, and for ${Math.round(t)} seconds` });
  }
  return out;
}
// For the tests: the result of the prover alone, without looking for a counterexample first.
export function argue(program) {
  const [k] = program.keeps.values(),
    v = attempt(() => settle(program, k.node));
  return v?.never ? null : v;
}
