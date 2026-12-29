// How long the steps of a field can be. A field is a grid of cells, and in each step a cell only sees the cells
// around it. If something spreads or changes faster than that, the errors grow until they fill the picture.
import { Fault } from "./lex.js";

export const CELLS = 360; // from -1 to 1
export const LAP = 1 / (0.3 * (2 / CELLS) ** 2); // turns the sum of differences in the shader into the Laplacian
const LEAST = 6 * 60; // steps in a second
const MOST = 64 * 60;

const { abs, max, min, sqrt } = Math;
// The field of a painting, with the number of steps that it needs in a second. "law" gives the equations at a point p for the
// values s and their Laplacians l, and "begin" gives the starting values. The equations are tried at a few points.
export function paced(field) {
  const { n, eqs, law, begin } = field,
    rate = max(0, field.rate);
  const points = Array.from({ length: 16 }, (_, i) => [((i % 4) - 1.5) * 0.6, ((i >> 2) - 1.5) * 0.6]),
    starts = points.map((p) => begin(p).map((x) => (Number.isFinite(x) ? x : 0)));
  const ends = Array.from({ length: n }, (_, i) => [min(...starts.map((s) => s[i])), max(...starts.map((s) => s[i]))]),
    none = eqs.map(() => 0);
  let spread = 0, // how much faster it spreads than the longest step allows
    change = 0,
    most = 0;
  points.forEach((p, k) => {
    // The starting values at that point, and a combination of the largest and the smallest ones
    for (const s of [starts[k], ends.map((e, i) => e[(k >> i) & 1])]) {
      eqs.forEach(({ to, order, of }, e) => {
        const f = (s, l) => law(p, s, l)[e] || 0;
        let [near, own] = [0, 0];
        none.forEach((_, j) => {
          const by = (f(s, none.with(j, 1)) - f(s, none.with(j, -1))) / 2;
          if (j === e && by < -1e-9) throw new Fault(`Here ${of} moves away from the average of its neighbors, so every small difference grows.`, field.at, "Check the sign in front of lap.");
          near += abs(by);
        });
        s.forEach((x, j) => {
          const d = 1e-3 * max(1, abs(x)),
            by = abs(f(s.with(j, x + d), none) - f(s.with(j, x - d), none)) / (2 * d);
          own += order === 2 && j !== to + 1 ? sqrt(by) : by;
        });
        most = max(most, near);
        spread = max(spread, order === 2 ? sqrt(near * LAP) : near * LAP);
        change = max(change, own / 1.5);
      });
    }
  });
  const pace = max(LEAST, rate * max(spread, change));
  if (pace > 1.0001 * MOST) {
    if (change > spread) throw new Fault("This field changes too fast to be computed.", field.at, "Slow it down with .speed, or make the numbers in the equation smaller.");
    const two = eqs.some((e) => e.order === 2),
      room = (MOST / rate) ** (two ? 2 : 1) / LAP;
    throw new Fault("This field spreads too fast to be computed.", field.at, `${rate === 1 ? "The" : "At this speed, the"} number that lap is multiplied by can be ${say(room)} at most, and here it is ${say(most)}. Divide it by ${say(up(most / room))}.`);
  }
  return { ...field, rate, pace };
}
const say = (x) => String(+x.toPrecision(2));
// The next larger number with one digit
const up = (x) => {
  const size = 10 ** Math.floor(Math.log10(x));
  return Math.ceil(x / size - 1e-9) * size;
};
