import { deflateSync, crc32 } from "node:zlib";
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
// type is 2 for colors and 6 for colors with an opacity.
function file(w, h, type, rows) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
export function png(w, h, rgb) {
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(rows, y * (w * 3 + 1) + 1);
  return file(w, h, 2, rows);
}
// The same for an image with transparent parts, whose colors have been multiplied by their opacity (see materials.js)
export function pngOf({ w, h, data }) {
  const rows = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0, at = y * (w * 4 + 1) + 1; x < w; x++, i += 4, at += 4) {
      const a = Math.min(1, Math.max(0, data[i + 3]));
      for (let n = 0; n < 3; n++) rows[at + n] = Math.round(255 * Math.min(1, Math.max(0, a ? data[i + n] / a : 0)));
      rows[at + 3] = Math.round(255 * a);
    }
  return file(w, h, 6, rows);
}
