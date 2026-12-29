// Draws the pictures in the README, and the one that other sites show next to a link, with the command line
// tool. Build first, then: node tools/pictures.mjs. The GIF needs ffmpeg.
import { spawnSync } from "node:child_process";
import { WALLS } from "../src/site/walls.js";

// The file, the program, its wall, and the options.
const LIST = [
  ["docs/hole.png", "programs/hole", "night", "--at 6 --size 1280x560 --set gravity=1"],
  ["docs/sunflower.png", "programs/sunflower", "yellow", "--at 7.2 --size 640x400"],
  ["docs/weather.png", "programs/weather", "night", "--at 11 --size 640x400"],
  ["docs/napoleon.png", "programs/napoleon", "pink", "--at 3 --size 640x400"],
  ["docs/sort.png", "programs/ask/sort", "white", "--at 20 --size 640x400"],
  ["docs/mercury.png", "programs/mercury", "night", "--at 5 --size 640x400"],
  ["docs/traffic.png", "programs/traffic", "yellow", "--at 45 --size 640x400"],
  ["docs/pane.gif", "docs/pane", "white", "--for 8.1 --size 480x300"],
  ["src/site/card.png", "docs/card", "night", "--at 3 --size 1200x630"],
];
for (const [out, program, wall, options] of LIST) {
  const { paper, ink } = WALLS[wall];
  const { status, stdout, stderr } = spawnSync("node", ["dist/exhibit.mjs", "draw", program + ".exhibit", out, "--paper", paper, "--ink", ink, ...options.split(" ")], { encoding: "utf8" });
  console.log((stdout || stderr).trim());
  if (status) process.exit(status);
}
