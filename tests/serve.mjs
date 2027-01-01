// Serves the built site as the host does, and starts a browser.
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { root } from "./help.mjs";

export const dist = join(root, "dist");
const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json", ".m4a": "audio/mp4", ".png": "image/png", ".webp": "image/webp", ".exhibit": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".csv": "text/plain; charset=utf-8" };
export function serve() {
  const srv = http.createServer((q, r) => {
    let u = decodeURIComponent(q.url.split("?")[0]);
    if (u.endsWith("/")) u += "index.html";
    const f = join(dist, u);
    if (!f.startsWith(dist) || !existsSync(f) || !extname(f)) return r.writeHead(404), r.end("Not found");
    const body = readFileSync(f);
    const head = { "content-type": MIME[extname(f)] || "application/octet-stream", "accept-ranges": "bytes" },
      part = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? "");
    if (!part) return r.writeHead(200, { ...head, "content-length": body.length }), r.end(body);
    const from = +part[1],
      to = part[2] ? Math.min(+part[2], body.length - 1) : body.length - 1;
    r.writeHead(206, { ...head, "content-length": to - from + 1, "content-range": `bytes ${from}-${to}/${body.length}` });
    r.end(body.subarray(from, to + 1));
  });
  return new Promise((done) => srv.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}
// Set CHROMIUM to use a particular browser. It draws on the CPU, as in the image for the tests, unless GPU=1 is set.
export const chrome = [process.env.CHROMIUM, "/usr/bin/chromium", chromium.executablePath()].find((f) => f && existsSync(f));
const gl = !process.env.GPU ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : process.platform === "linux" ? ["--use-angle=gl-egl"] : [];
export const browser = () => chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu", ...gl, "--autoplay-policy=no-user-gesture-required"] });
