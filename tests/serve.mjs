// Serves the built site as the host does, and starts a browser.
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { root } from "./help.mjs";

export const dist = join(root, "dist");
const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json", ".m4a": "audio/mp4", ".png": "image/png", ".exhibit": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
export function serve() {
  const srv = http.createServer((q, r) => {
    let u = decodeURIComponent(q.url.split("?")[0]);
    if (u.endsWith("/")) u += "index.html";
    const f = join(dist, u);
    if (!f.startsWith(dist) || !existsSync(f) || !extname(f)) return r.writeHead(404), r.end("Not found");
    const body = readFileSync(f);
    r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream", "content-length": body.length });
    r.end(body);
  });
  return new Promise((done) => srv.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}
// Set CHROMIUM to use a particular browser, and SOFTWARE_GL=1 on a machine without a GPU.
export const chrome = [process.env.CHROMIUM, "/usr/bin/chromium", chromium.executablePath()].find((f) => f && existsSync(f));
const gl = process.env.SOFTWARE_GL ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : process.platform === "linux" ? ["--use-angle=gl-egl"] : [];
export const browser = () => chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu", ...gl, "--autoplay-policy=no-user-gesture-required"] });
