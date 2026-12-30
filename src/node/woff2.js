// Reads a web font: the outlines, widths, kerning and ligatures of its letters. It only knows what the files made by
// tools/make-faces.py contain, which is TrueType outlines, and kerning by pairs or classes.
import { brotliDecompressSync } from "node:zlib";

const KNOWN = "cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB".split(" ");

class Bytes {
  constructor(b, at = 0) {
    this.b = b;
    this.at = at;
  }
  u8 = () => this.b[this.at++];
  u16 = () => (this.u8() << 8) | this.u8();
  i16 = () => (this.u16() << 16) >> 16;
  u32 = () => this.u16() * 65536 + this.u16();
  // A number in one to five bytes, seven bits in each
  long() {
    for (let v = 0; ; ) {
      const x = this.u8();
      v = v * 128 + (x & 127);
      if (x < 128) return v;
    }
  }
  // A number in one to three bytes
  short() {
    const c = this.u8();
    return c === 253 ? this.u16() : c === 255 ? this.u8() + 253 : c === 254 ? this.u8() + 506 : c;
  }
}

export function readFont(file) {
  const d = new Bytes(file, 12),
    n = d.u16();
  d.at = 20;
  const packed = d.u32();
  d.at = 48;
  const tables = {};
  let at = 0;
  for (let i = 0; i < n; i++) {
    const flags = d.u8(),
      own = (flags & 63) === 63 ? String.fromCharCode(d.u8(), d.u8(), d.u8(), d.u8()) : KNOWN[flags & 63],
      whole = d.long(),
      changed = own === "glyf" || own === "loca" ? flags >> 6 !== 3 : flags >> 6 !== 0,
      size = changed ? d.long() : whole;
    tables[own] = { at, size, changed };
    at += size;
  }
  const all = brotliDecompressSync(file.subarray(d.at, d.at + packed));
  const table = (name) => (tables[name] ? new Bytes(all.subarray(tables[name].at, tables[name].at + tables[name].size)) : null);
  const head = table("head");
  head.at = 18;
  const em = head.u16();
  const letters = characters(table("cmap")),
    widths = advances(table("hmtx"), tables.hmtx.changed, table("hhea")),
    shapes = outlines(table("glyf")),
    kern = pairing(table("GPOS")),
    joined = new Map(), // the ligatures that a text has used
    glyph = (c) => joined.get(c) ?? letters.get(c.codePointAt(0)),
    joins = ligatures(table("GSUB"));
  return {
    has: (c) => glyph(c) != null,
    // The letters of a text. Those that have a common shape, such as fi, are one.
    split(s) {
      let all = [...s];
      for (const find of joins) {
        const out = [];
        for (let i = 0; i < all.length; ) {
          const [g, n] = find(all, i, glyph) ?? [null, 1],
            c = all.slice(i, i + n).join("") + (g != null && n === 1 ? "\ufe00" + g : "");
          if (g != null) joined.set(c, g);
          out.push(c);
          i += n;
        }
        all = out;
      }
      return all;
    },
    // The width of a letter and its outline as closed curves of points, with a height of 1 em
    letter(c) {
      const g = glyph(c) ?? 0;
      return { wide: (widths[g] ?? widths.at(-1)) / em, loops: shapes(g).map((pts) => bends(pts).map(([x, y]) => [x / em, y / em])) };
    },
    // How far the first letter moves the second
    pull: (a, b) => kern(glyph(a), glyph(b)) / em,
  };
}

function characters(t) {
  const out = new Map();
  t.at = 2;
  const subs = Array.from({ length: t.u16() }, () => [t.u16(), t.u16(), t.u32()]);
  for (const [, , at] of subs) {
    t.at = at;
    const format = t.u16();
    if (format === 12) {
      t.at = at + 12;
      for (let i = t.u32(); i > 0; i--) {
        const [a, b, g] = [t.u32(), t.u32(), t.u32()];
        for (let c = a; c <= b; c++) out.set(c, g + c - a);
      }
    } else if (format === 4) {
      t.at = at + 6;
      const n = t.u16() / 2,
        list = (from, read) => ((t.at = from), Array.from({ length: n }, read)),
        ends = list(at + 14, t.u16),
        starts = list(at + 16 + 2 * n, t.u16),
        deltas = list(at + 16 + 4 * n, t.u16),
        ranges = at + 16 + 6 * n,
        offsets = list(ranges, t.u16);
      for (let i = 0; i < n; i++)
        for (let c = starts[i]; c <= ends[i] && c < 65535; c++) {
          let g = c;
          if (offsets[i]) (t.at = ranges + 2 * i + offsets[i] + 2 * (c - starts[i])), (g = t.u16());
          if (g || !offsets[i]) g = (g + deltas[i]) & 65535;
          if (g) out.set(c, g);
        }
    }
  }
  return out;
}
function advances(t, changed, hhea) {
  hhea.at = 34;
  const n = hhea.u16();
  if (changed) t.at = 1;
  return Array.from({ length: n }, () => {
    const w = t.u16();
    if (!changed) t.at += 2;
    return w;
  });
}
// The points of each glyph: closed curves of [x, y, whether the point is on the curve]
function outlines(t) {
  t.at = 4;
  const n = t.u16();
  t.at = 8;
  const sizes = Array.from({ length: 7 }, t.u32);
  let at = t.at;
  const [counts, points, flags, data, parts] = sizes.map((s) => ((at += s), new Bytes(t.b, at - s)));
  const sign = (f, v) => (f & 1 ? v : -v);
  const all = Array.from({ length: n }, () => {
    const curves = counts.i16();
    if (!curves) return [];
    if (curves < 0) {
      const out = [];
      for (let more = true, hints = false; more || (hints && void data.short()); ) {
        const f = parts.u16(),
          g = parts.u16(),
          read = f & 1 ? parts.i16 : () => (parts.u8() << 24) >> 24,
          [x, y] = [read(), read()],
          two = () => parts.i16() / 16384;
        let m = [1, 0, 0, 1];
        if (f & 8) m = ((k) => [k, 0, 0, k])(two());
        else if (f & 64) m = ((a, b) => [a, 0, 0, b])(two(), two());
        else if (f & 128) m = [two(), two(), two(), two()];
        out.push({ g, m, x, y });
        hints ||= !!(f & 256);
        more = !!(f & 32);
      }
      return { parts: out };
    }
    const lengths = Array.from({ length: curves }, () => points.short());
    let x = 0,
      y = 0;
    const out = lengths.map((k) =>
      Array.from({ length: k }, () => {
        const all = flags.u8(),
          f = all & 127;
        if (f < 10) y += sign(f, ((f & 14) << 7) + data.u8());
        else if (f < 20) x += sign(f, (((f - 10) & 14) << 7) + data.u8());
        else if (f < 84) {
          const a = f - 20,
            b = data.u8();
          x += sign(f, 1 + (a & 48) + (b >> 4));
          y += sign(f >> 1, 1 + ((a & 12) << 2) + (b & 15));
        } else if (f < 120) {
          const a = f - 84;
          x += sign(f, 1 + (Math.floor(a / 12) << 8) + data.u8());
          y += sign(f >> 1, 1 + ((a % 12 >> 2) << 8) + data.u8());
        } else if (f < 124) {
          const a = data.u8(),
            b = data.u8();
          x += sign(f, (a << 4) + (b >> 4));
          y += sign(f >> 1, ((b & 15) << 8) + data.u8());
        } else (x += sign(f, data.u16())), (y += sign(f >> 1, data.u16()));
        return [x, y, all < 128];
      }),
    );
    data.short(); // the length of its hints
    return out;
  });
  const shape = (g) => {
    const s = all[g] ?? [];
    return s.parts ? s.parts.flatMap(({ g, m, x, y }) => shape(g).map((pts) => pts.map(([a, b, on]) => [m[0] * a + m[2] * b + x, m[1] * a + m[3] * b + y, on]))) : s;
  };
  return shape;
}
// A closed curve with straight pieces. Between two points that are off the curve there is one on it.
function bends(pts) {
  const n = pts.length,
    first = pts.findIndex((p) => p[2]),
    mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (n < 2) return pts;
  const start = first < 0 ? mid(pts[n - 1], pts[0]) : pts[first],
    out = [[start[0], start[1]]];
  let from = start,
    off = null;
  const bend = (to) => {
    for (let i = 1; i <= 6; i++) {
      const t = i / 6,
        u = 1 - t;
      out.push([u * u * from[0] + 2 * u * t * off[0] + t * t * to[0], u * u * from[1] + 2 * u * t * off[1] + t * t * to[1]]);
    }
    from = to;
  };
  for (let i = first < 0 ? 0 : 1; i < n + (first < 0 ? 0 : 1); i++) {
    const p = pts[(Math.max(0, first) + i) % n];
    if (p[2]) off ? bend(p) : out.push([(from = p)[0], p[1]]), (off = null);
    else {
      if (off) bend(mid(off, p));
      off = p;
    }
  }
  if (off) bend(start);
  return out;
}
// What GPOS and GSUB have in common: the steps of a feature, each with its kind and the places of its tables
function steps(t, feature) {
  const at = (p) => ((t.at = p), t),
    listed = (p, size) => Array.from({ length: at(p).u16() }, (_, i) => p + 2 + i * size),
    coverage = (p) => {
      const out = new Map(),
        format = at(p).u16();
      if (format === 1) Array.from({ length: t.u16() }, t.u16).forEach((g, i) => out.set(g, i));
      else for (let k = t.u16(); k > 0; k--) for (let [a, b, i] = [t.u16(), t.u16(), t.u16()]; a <= b; a++, i++) out.set(a, i);
      return out;
    },
    features = at(6).u16(),
    lookups = at(8).u16(),
    used = new Set();
  for (const f of listed(features, 6)) {
    const name = String.fromCharCode(...t.b.subarray(f, f + 4)),
      p = features + at(f + 4).u16();
    if (name === feature) for (const i of listed(p + 2, 2)) used.add(at(i).u16());
  }
  const step = (i) => {
    const p = lookups + at(lookups + 2 + 2 * i).u16(),
      kind = at(p).u16();
    return { kind, tables: listed(p + 4, 2).map((s) => p + at(s).u16()) };
  };
  return { at, listed, coverage, step, all: [...used].sort((a, b) => a - b).map(step) };
}
// For each step a function that finds the shape which begins at a letter, and says how many letters it takes: a ligature,
// or a letter that has another shape next to certain others, like the T of Th.
function ligatures(t) {
  if (!t) return [];
  const { at, listed, coverage, step, all } = steps(t, "liga");
  const other = (i) => step(i).tables.map((q) => {
    const format = at(q).u16(),
      covered = q + t.u16(),
      to = format === 1 ? t.i16() : Array.from({ length: t.u16() }, t.u16),
      cover = coverage(covered);
    return (g) => (cover.has(g) ? (format === 1 ? (g + to) & 65535 : to[cover.get(g)]) : null);
  });
  return all.flatMap(({ kind, tables }) => {
    if (kind === 6)
      return tables.flatMap((q) => {
        if (at(q).u16() !== 3) return [];
        const places = [0, 1, 2].map(() => Array.from({ length: t.u16() }, t.u16)),
          [n, where, which] = [t.u16(), t.u16(), t.u16()],
          [before, here, after] = places.map((l) => l.map((o) => coverage(q + o)));
        if (n !== 1 || where || here.length !== 1 || step(which).kind !== 1) return [];
        const shapes = other(which);
        return (s, i, glyph) => {
          const g = glyph(s[i]),
            fits = (list, by) => list.every((c, k) => s[i + by * (k + 1)] != null && c.has(glyph(s[i + by * (k + 1)])));
          if (!here[0].has(g) || !fits(before, -1) || !fits(after, 1)) return;
          for (const f of shapes) if (f(g) != null) return [f(g), 1];
        };
      });
    const sets = new Map();
    for (let q of tables) {
      if (kind === 7 && at(q + 2).u16() === 4) q += t.u32();
      else if (kind !== 4) continue;
      const covered = coverage(q + at(q + 2).u16()),
        found = listed(q + 4, 2).map((s) => q + at(s).u16());
      for (const [g, i] of covered)
        if (!sets.has(g)) sets.set(g, listed(found[i], 2).map((s) => {
          const [to, n] = [at(found[i] + at(s).u16()).u16(), t.u16()];
          return { to, rest: Array.from({ length: n - 1 }, t.u16) };
        }));
    }
    return sets.size ? [(s, i, glyph) => {
      const l = sets.get(glyph(s[i]))?.find(({ rest }) => rest.every((g, k) => s[i + 1 + k] != null && glyph(s[i + 1 + k]) === g));
      return l && [l.to, l.rest.length + 1];
    }] : [];
  });
}
function pairing(t) {
  if (!t) return () => 0;
  const { at, listed, coverage, all } = steps(t, "kern");
  const classes = (p) => {
    const out = new Map(),
      format = at(p).u16();
    if (format === 1) {
      const from = t.u16();
      Array.from({ length: t.u16() }, t.u16).forEach((c, i) => out.set(from + i, c));
    } else for (let k = t.u16(); k > 0; k--) for (let [a, b, c] = [t.u16(), t.u16(), t.u16()]; a <= b; a++) out.set(a, c);
    return out;
  };
  const bits = (f) => [...Array(8).keys()].filter((i) => (f >> i) & 1);
  const kerns = all.map(({ kind, tables }) => {
    return tables.map((q) => {
      if (kind === 9) q += at(q + 4).u32();
      else if (kind !== 2) return null;
      const format = at(q).u16(),
        covered = q + t.u16(),
        [f1, f2] = [t.u16(), t.u16()],
        wide = 2 * (bits(f1).length + bits(f2).length),
        across = bits(f1).indexOf(2); // where the change of the width is among the values
      if (format === 1) {
        const sets = listed(q + 8, 2).map((s) => q + at(s).u16());
        return { cover: coverage(covered), across, find: (i, b) => listed(sets[i], 2 + wide).find((r) => at(r).u16() === b) + 2 };
      }
      const [one, two] = [q + t.u16(), q + t.u16()];
      t.at = q + 14;
      const many = t.u16(),
        [A, B] = [classes(one), classes(two)];
      return { cover: coverage(covered), across, find: (_, b, a) => q + 16 + ((A.get(a) ?? 0) * many + (B.get(b) ?? 0)) * wide };
    }).filter(Boolean);
  });
  const known = new Map();
  return (a, b) => {
    if (a == null || b == null) return 0;
    const key = a * 65536 + b;
    if (!known.has(key)) {
      let v = 0;
      for (const subs of kerns)
        for (const { cover, across, find } of subs) {
          const r = cover.has(a) ? find(cover.get(a), b, a) : NaN;
          if (r - r !== 0) continue;
          if (across >= 0) v += at(r + 2 * across).i16();
          break;
        }
      known.set(key, v);
    }
    return known.get(key);
  };
}
