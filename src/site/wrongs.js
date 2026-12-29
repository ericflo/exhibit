// Programs with a mistake in them. The messages come from the compiler, during the build and again in the
// reader's browser.
import { compile, Fault } from "../lang/program.js";
import { esc, paint } from "./html.js";

export const WRONGS = [
  ["Adding a distance to a speed", `sun   = 149.6e6km
light = 299792km/s
"Sunlight is {sun + light} old.".scale(2)`, ["sun + light", "sun / light"]],
  ["Giving a name two values", `x = 1
x = x + 1

"{x}".scale(4)`, ["x = 1\nx = x + 1", "x = 1.. by 1"]],
  ["The wrong unit for an acceleration", `y = flow 9m {
  y'' = -9.8m/s
  when y == 0m => y' = -0.8y'
}
circle(1m).at(0m, y + 1m)
line((-6m, 0m), (6m, 0m))`, ["m/s\n", "m/s²\n"]],
  ["A typo", `for k in 1..12 {
  circel(k).fade(0.14)
}`, ["circel", "circle"]],
  ["Recursion without an end", `arm(n) = {
  line((0, 0), (0, 1))
  arm(n - 1).scale(0.93).spin(24°).at(0, 1)
}
arm(60)`, ["arm(n) = {", "arm(0) = dot((0, 0))\narm(n) = {"]],
  ["A circular definition", `chicken = circle(1).above(egg)
egg     = circle(0.4).below(chicken)

chicken #red; egg`, [".below(chicken)", ""]],
];
const say = (src) => {
  try {
    compile(src).frame();
  } catch (e) {
    if (e instanceof Fault) return e;
    throw e;
  }
  throw new Error("This was supposed to be wrong:\n" + src);
};
export const wrongs = () =>
  WRONGS.map(([title, src, fix]) => {
    const f = say(src);
    const right = src.replace(...fix);
    if (right === src) throw new Error("This fix changes nothing: " + title);
    compile(right).frame();
    return `<article class="mend" data-wrong='${esc(JSON.stringify(fix))}' aria-label="${esc(title)}"><div class="easel"><canvas role="img" aria-label="${esc(title)}"></canvas><p class="says" role="status"><strong>${esc(f.message)}</strong> <span>${esc(f.hint || "")}</span></p></div><div class="code" data-code><pre>${paint(src)}</pre></div><button type="button">Fix it</button></article>`;
  }).join("");
