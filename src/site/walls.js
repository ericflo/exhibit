// The colors of the walls. Everything on a wall is drawn in its ink color.
export const WALLS = {
  night: { paper: "#050507", ink: "#f5f1e8", wrong: "#ff9d8a" },
  yellow: { paper: "#ffd12e", ink: "#17130a", wrong: "#b41100", sign: "#17130a" },
  blue: { paper: "#1b29d6", ink: "#ffffff", wrong: "#ffb7a8", sign: "#f9abc7" },
  white: { paper: "#ffffff", ink: "#121317", wrong: "#d5230f", sign: "#e6351f" },
  pink: { paper: "#f9abc7", ink: "#2b0716", wrong: "#a3001f", sign: "#e6351f" },
  green: { paper: "#0b5a3e", ink: "#ecfff3", wrong: "#ffb8a3", sign: "#ffd12e" },
  red: { paper: "#d8301b", ink: "#fff7f0", wrong: "#1a0200", sign: "#f9abc7", faint: 0.9 },
  orange: { paper: "#ff7a2b", ink: "#210c00", wrong: "#6d0000" },
  sky: { paper: "#bcdfff", ink: "#081a38", wrong: "#c01500", sign: "#ff7a2b" },
  lilac: { paper: "#d6cdff", ink: "#170b3b", wrong: "#a3001f", sign: "#1b29d6" },
  sand: { paper: "#ecca91", ink: "#2b1608", wrong: "#a01200", sign: "#0b5a3e" },
};
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const themeOf = (name) => ({ ink: [...rgb(WALLS[name].ink), 1], paper: [...rgb(WALLS[name].paper), 1] });
export const wallCss = () =>
  Object.entries(WALLS).map(([k, w]) => `[data-wall="${k}"]{--paper:${w.paper};--ink:${w.ink};--wrong:${w.wrong};${w.sign ? `--sign:${w.sign};` : ""}${w.faint ? `--faint:${w.faint};` : ""}background:var(--paper);color:var(--ink)}`).join("\n");
