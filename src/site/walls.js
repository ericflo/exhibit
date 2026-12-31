// The colors of the walls. Everything on a wall is drawn in its ink color.
export const WALLS = {
  night: { paper: "#050507", ink: "#f5f1e8", wrong: "#ff9d8a" },
  yellow: { paper: "#ffd12e", ink: "#17130a", wrong: "#b41100", sign: "#17130a" },
  blue: { paper: "#1b29d6", ink: "#ffffff", wrong: "#ffb7a8", sign: "#f9abc7" },
  white: { paper: "#ffffff", ink: "#121317", wrong: "#d5230f", sign: "#e6351f" },
  pink: { paper: "#f9abc7", ink: "#2b0716", wrong: "#a3001f", sign: "#e6351f" },
  green: { paper: "#0b5a3e", ink: "#ecfff3", wrong: "#ffb8a3", sign: "#ffd12e" },
  red: { paper: "#d8301b", ink: "#fff7f0", wrong: "#1a0200", sign: "#f9abc7" },
  orange: { paper: "#ff7a2b", ink: "#210c00", wrong: "#6d0000" },
  sky: { paper: "#bcdfff", ink: "#081a38", wrong: "#c01500", sign: "#ff7a2b" },
  lilac: { paper: "#d6cdff", ink: "#170b3b", wrong: "#a3001f", sign: "#1b29d6" },
  sand: { paper: "#ecca91", ink: "#2b1608", wrong: "#a01200", sign: "#0b5a3e" },
};
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const themeOf = (name) => ({ ink: [...rgb(WALLS[name].ink), 1], paper: [...rgb(WALLS[name].paper), 1] });
// How pale some of the text can be: the opacity at which this ink still has a contrast of 4.5 to the paper. All of it has less on
// the red wall, and there it is 0.9.
export function pale(ink, paper) {
  const light = (c) => c.reduce((all, x, i) => all + [0.2126, 0.7152, 0.0722][i] * (x > 0.04045 ? ((x + 0.055) / 1.055) ** 2.4 : x / 12.92), 0.05),
    contrast = (k) => light([0, 1, 2].map((i) => k * ink[i] + (1 - k) * paper[i])) / light(paper.slice(0, 3));
  let k = 0.5;
  while (k < 0.9 && Math.max(contrast(k), 1 / contrast(k)) < 4.5) k += 0.01;
  return k.toFixed(2);
}
export const wallCss = () =>
  Object.entries(WALLS).map(([k, w]) => `[data-wall="${k}"]{--paper:${w.paper};--ink:${w.ink};--wrong:${w.wrong};${w.sign ? `--sign:${w.sign};` : ""}--faint:${pale(rgb(w.ink), rgb(w.paper))};background:var(--paper);color:var(--ink)}`).join("\n");
