import { Ghost, wait } from "./ghost.js";

export function tree(el, { when }) {
  when(el, async (piece) => {
    const { stage: S } = piece;
    const ghost = new Ghost(piece, el);
    // Hold the end of the first branch on either side.
    const tip = (side) => {
      const arms = S.marks.filter((m) => m.m === "path" && m.pts.length === 2).map((m) => ({ m, l: Math.hypot(m.pts[1][0] - m.pts[0][0], m.pts[1][1] - m.pts[0][1]) })).sort((a, b) => b.l - a.l).slice(1, 3);
      const ends = arms.map(({ m }) => m.pts[1]).sort((a, b) => a[0] - b[0]);
      const p = ends[side];
      return p && [S.cam.x + S.cam.s * p[0], S.cam.y - S.cam.s * p[1]];
    };
    const k = () => Math.min(S.w, S.h) / 900;
    const moves = [
      [1, [[46, 30, 1700], [-70, -30, 2400], [0, 0, 1500]]],
      [0, [[-80, 30, 1800], [70, -14, 2400], [0, 0, 1500]]],
    ];
    for (let i = 0; !ghost.over; i++) {
      await wait(i ? 3200 : 1400);
      if (!ghost.free || !S.marks) continue;
      const [side, path] = moves[i % 2];
      const at = tip(side);
      if (!at) continue;
      ghost.show(true);
      await ghost.pull(...at, path.map(([x, y, ms]) => [x * k(), y * k(), ms]));
      ghost.show(false);
      if (!ghost.over && piece.code.src !== piece.first) piece.load(piece.first);
    }
  });
}
