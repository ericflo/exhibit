// Reads pictures from files, for programs that run without a browser.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { Fault } from "../lang/lex.js";
import { Photo } from "../stage/photos.js";

const PNG = "89504e470d0a1a0a";
// The colors in a PNG file, as floats that are multiplied by their opacity (see materials.js)
export function unpng(file) {
  let at = 8,
    head,
    colors,
    clear;
  const parts = [];
  while (at < file.length) {
    const n = file.readUInt32BE(at),
      kind = file.toString("latin1", at + 4, at + 8),
      data = file.subarray(at + 8, at + 8 + n);
    if (kind === "IHDR") head = data;
    if (kind === "PLTE") colors = data;
    if (kind === "tRNS") clear = data;
    if (kind === "IDAT") parts.push(data);
    at += 12 + n;
  }
  const [w, h, bits, type, laced] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9], head[12]];
  if (laced) return null;
  const lanes = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type],
    step = Math.max(1, (lanes * bits) >> 3),
    wide = Math.ceil((w * lanes * bits) / 8),
    raw = inflateSync(Buffer.concat(parts)),
    data = new Float32Array(w * h * 4),
    top = 2 ** bits - 1;
  let row = new Uint8Array(wide),
    last = new Uint8Array(wide);
  for (let y = 0, i = 0; y < h; y++) {
    const how = raw[i++];
    for (let x = 0; x < wide; x++) {
      const a = x < step ? 0 : row[x - step],
        b = last[x],
        c = x < step ? 0 : last[x - step];
      let more = 0;
      if (how === 1) more = a;
      else if (how === 2) more = b;
      else if (how === 3) more = (a + b) >> 1;
      else if (how === 4) {
        const p = a + b - c,
          [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        more = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[x] = raw[i++] + more;
    }
    const lane = (k) => (bits === 8 ? row[k] : bits === 16 ? (row[2 * k] << 8) | row[2 * k + 1] : (row[(k * bits) >> 3] >> (8 - bits - ((k * bits) & 7))) & top);
    for (let x = 0; x < w; x++) {
      const o = 4 * (y * w + x),
        k = x * lanes;
      let r, g, b,
        a = 1;
      if (type === 3) {
        const n = lane(k);
        [r, g, b] = [0, 1, 2].map((j) => colors[3 * n + j] / 255);
        if (clear && n < clear.length) a = clear[n] / 255;
      } else {
        r = lane(k) / top;
        [g, b] = lanes > 2 ? [lane(k + 1) / top, lane(k + 2) / top] : [r, r];
        if (lanes === 4 || lanes === 2) a = lane(k + lanes - 1) / top;
      }
      (data[o] = r * a), (data[o + 1] = g * a), (data[o + 2] = b * a), (data[o + 3] = a);
    }
    [row, last] = [last, row];
  }
  return { w, h, data };
}
// Each pixel of the smaller copy is the average of what it covers.
function shrink({ w, h, data }, a, b) {
  return { w: a, h: b, data: narrow(narrow(data, w, h, a), h, a, b) };
}
// Makes w columns into a, and exchanges rows and columns.
function narrow(data, w, h, a) {
  const out = new Float32Array(a * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < a; x++) {
      const [from, to] = [(x * w) / a, Math.min(w, ((x + 1) * w) / a)],
        o = 4 * (x * h + y);
      for (let i = Math.floor(from); i < to; i++) {
        const k = ((Math.min(i + 1, to) - Math.max(i, from)) * a) / w,
          p = 4 * (y * w + i);
        for (let n = 0; n < 4; n++) out[o + n] += k * data[p + n];
      }
    }
  return out;
}
// What is in the files that a program reads as text (see compile)
export const texts = (folder) => (file) => {
  try {
    return readFileSync(resolve(folder, file), "utf8");
  } catch {
    return null;
  }
};
// Pictures are looked for in the folder of the program, too.
export class Files {
  all = new Map();
  constructor(folder) {
    this.folder = folder;
  }
  get(file) {
    if (!this.all.has(file)) this.all.set(file, this.read(resolve(this.folder, file)));
    return this.all.get(file);
  }
  read(path) {
    let bytes;
    try {
      bytes = readFileSync(path);
    } catch {
      return false;
    }
    let image = bytes.toString("hex", 0, 8) === PNG ? unpng(bytes) : null;
    if (!image) {
      const { stdout, error } = spawnSync("ffmpeg", ["-v", "error", "-i", path, "-frames:v", "1", "-pix_fmt", "rgba", "-f", "image2pipe", "-c:v", "png", "-"], { maxBuffer: 2 ** 30 });
      if (error) throw new Fault(`Reading ${path.split("/").pop()} needs ffmpeg, which isn’t installed.`, null, "Without it, only PNG files can be read.");
      if (!stdout.length) return false;
      image = unpng(stdout);
    }
    return new Photo(image, image.w, image.h, shrink);
  }
}
