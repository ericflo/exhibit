// Tests of the site in a browser. Run npm run build first.
import test, { after, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { png } from "../src/node/png.js";
import { programs, root } from "./help.mjs";
import { browser, chrome, dist, serve } from "./serve.mjs";

const skip = !existsSync(join(dist, "index.html")) ? "npm run build first" : !chrome && "there is no Chromium";
let b, site;
before(async () => {
  if (!skip) (site = await serve()), (b = await browser());
});
// A page that a failed test leaves open would slow down all the tests after it.
afterEach(async () => {
  for (const c of b?.contexts() || []) await c.close();
});
after(async () => {
  await b?.close();
  site?.close();
});
// Opens a page and collects all errors.
async function open(path, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"], acceptDownloads: true, ...opts });
  const p = await ctx.newPage();
  // Without a GPU everything takes longer.
  if (!process.env.GPU) p.setDefaultTimeout(90000);
  p.wrongs = [];
  p.on("pageerror", (e) => p.wrongs.push(e.message));
  p.on("console", (m) => m.type() === "error" && p.wrongs.push(m.text()));
  p.on("response", (r) => r.status() >= 400 && p.wrongs.push(`${r.status()} ${r.url()}`));
  if (path) await p.goto(site.url + path, { waitUntil: "load" });
  return p;
}
const done = async (p) => (assert.deepEqual(p.wrongs, []), p.context().close());
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const pages = skip ? [] : readdirSync(dist, { recursive: true }).filter((f) => f.endsWith("index.html") && !f.startsWith("_")).map((f) => "/" + f.slice(0, -10)),
  films = pages.filter((f) => /^\/films\/./.test(f)),
  // The films share one layout. These two have the two shapes of a picture that there are.
  layouts = pages.filter((f) => !films.includes(f) || ["/films/upstream/", "/films/read-only/"].includes(f));

for (const path of layouts)
  for (const [kind, opts] of [["a desk", {}], ["a phone", PHONE]])
    test(`${path} on ${kind}`, { skip }, async () => {
      const tall = (p) => p.evaluate(() => document.fonts.ready.then(() => [...document.querySelectorAll("main > *, figure, .code:not([data-show] .code, .movie .code)")].map((e) => [e.id || e.dataset.piece || e.dataset.room || e.className, Math.round(e.getBoundingClientRect().height)])));
      // The page before any script has run
      const still = await open(path, { ...opts, javaScriptEnabled: false }),
        before = await tall(still);
      await still.context().close();
      const p = await open(path, opts);
      // Scroll through the whole page, so that everything on it has been visible.
      await p.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise((r) => setTimeout(r, 180));
        }
      });
      const after = await tall(p);
      assert.equal(after.length, before.length);
      assert.deepEqual(after.filter(([, h], i) => Math.abs(h - before[i][1]) > 1).map(([name, h]) => `${name} is ${h} pixels tall now`), [], "nothing may move when a picture or a slider starts");
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${wide} pixels too wide`);
      const cut = await p.evaluate(() =>
        [...document.querySelectorAll("h1, h2, h3, p, figcaption")]
          .filter((e) => !e.closest(".reels ul")) // this row can be scrolled
          .filter((e) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            const b = r.getBoundingClientRect();
            return b.width && (b.right > innerWidth + 1 || b.left < -1);
          })
          .map((e) => e.textContent.trim().slice(0, 60)),
      );
      assert.deepEqual(cut, [], "words that run off the page");
      const nameless = await p.evaluate(() => [...document.querySelectorAll("a, button, canvas, input, textarea, img")].filter((e) => !(e.textContent.trim() || e.getAttribute("aria-label") || e.getAttribute("alt") || (e.alt === "" && e.closest("a, .picture")) || e.closest("label") || e.closest("[aria-hidden]") || e.labels?.length)).map((e) => e.outerHTML.slice(0, 90)));
      assert.deepEqual(nameless, []);
      await done(p);
    });
for (const path of films)
  test(`${path} plays`, { skip }, async () => {
    const p = await open(path);
    await p.waitForSelector(".movie.ready");
    // The button lies in the picture, where the caption would be.
    const wordless = () => p.evaluate(() => window.exhibit.stage.R.wordless);
    assert.equal(await wordless(), true);
    const [box, button] = await Promise.all([".picture", "button.begin"].map((s) => p.locator(s).boundingBox()));
    assert.ok(button.y > box.y + box.height / 2 && button.y + button.height < box.y + box.height, JSON.stringify([box, button]));
    await p.click(".begin");
    await p.waitForFunction(() => window.exhibit.cinema.time > 0.4);
    assert.equal(await wordless(), false);
    // One moment in the middle of each scene. Without a GPU a scene can take seconds, so there it is only five scenes.
    const middles = await p.evaluate(() => {
      const { stage, cinema } = window.exhibit;
      return stage.program.film.scenes.map(({ from, to }) => ((cinema.plan.shots[from].start + (cinema.plan.shots[to]?.start ?? cinema.plan.total)) / 2));
    });
    for (const t of !process.env.GPU ? middles.filter((_, i) => i % Math.ceil(middles.length / 5) === 0) : middles) {
      // The film goes on while these two frames are drawn.
      const [now, marks, fault, took] = await p.evaluate((t) => new Promise((r) => {
        const { stage, cinema } = window.exhibit,
          begun = performance.now(),
          answer = () => r([cinema.time, stage.marks?.length, String(stage.fault ?? ""), (performance.now() - begun) / 1000]);
        cinema.seek(t / cinema.plan.total);
        requestAnimationFrame(() => requestAnimationFrame(answer));
      }), t);
      assert.equal(fault, "");
      assert.ok(marks > 0 && now > t - 2 && now < t + took + 2, `${marks} marks at ${now} instead of ${t}, after ${took} s`);
    }
    // The recordings aren't in the repository.
    if (!existsSync(join(dist, path, "sound.m4a"))) p.wrongs = p.wrongs.filter((w) => !/404/.test(w));
    await done(p);
  });
// Holds back the answers to some requests until the function that it returns is called.
async function gate(p, what) {
  let go;
  const opened = new Promise((r) => (go = r));
  await p.route(what, async (r) => (await opened, r.continue()));
  return go;
}
const film = (p) => p.evaluate(() => ({ time: window.exhibit.cinema.time, epoch: window.exhibit.stage.R.epoch, checked: window.exhibit.stage.program.checked, waits: !!document.querySelector(".movie.waits") }));
const silence = (p) => (p.wrongs = p.wrongs.filter((w) => !/404/.test(w))); // the recordings aren't in the repository
test("a film page begins with its poster, and a click counts before the film is there", { skip }, async () => {
  for (const early of [false, true]) {
    const p = await open(""),
      asked = [];
    p.on("request", (r) => asked.push(new URL(r.url()).pathname));
    const [poster, program] = [await gate(p, "**/poster.webp"), await gate(p, "**/film.json")];
    await p.goto(site.url + "/films/crossed-wires/", { waitUntil: "commit" });
    await p.waitForSelector(".begin");
    await p.waitForFunction(() => getComputedStyle(document.querySelector(".begin")).position === "absolute");
    await p.waitForTimeout(300);
    assert.deepEqual(asked.filter((f) => /\.(js|json|webp)$/.test(f)), ["/films/crossed-wires/poster.webp"]);
    if (!early) poster();
    else await p.click(".begin");
    await p.waitForFunction(() => document.querySelector('script[src="/movie.js"]'));
    if (!early) await p.click(".begin");
    await p.waitForSelector(".movie.on.waits");
    program();
    await p.waitForFunction(() => window.exhibit?.cinema?.time > 0.3);
    // The program came with its results, and its typefaces were there. Otherwise it would have been built again.
    assert.deepEqual({ ...(await film(p)), time: 0 }, { time: 0, epoch: 0, checked: false, waits: false });
    poster();
    silence(p);
    await done(p);
  }
});
test("while a film plays, its page changes little besides the picture", { skip }, async () => {
  const p = await open("/films/turn-of-mind/");
  await p.waitForFunction(() => window.exhibit?.stage.program?.film && !window.exhibit.stage.waits);
  const [frames, elements, fades] = await p.evaluate(async () => {
    const { stage: S, cinema } = window.exhibit,
      next = () => new Promise((r) => requestAnimationFrame(r)),
      changed = new Set(),
      ink = () => getComputedStyle(document.body).color,
      // Goes to this time and waits until what the film needs there has been loaded and the wall has its color.
      go = async (t) => {
        do (S.R.clock = t), S.paint(0), await next();
        while (S.waits || document.body.getAnimations().length);
        await new Promise((r) => setTimeout(r, 300));
      };
    let f = 0;
    // The handles of the dials that can be seen move, too.
    const eye = new MutationObserver((list) => list.some((m) => !m.target.matches?.(".dial")) && changed.add(f));
    // It plays, but the clock moves only here.
    S.step = () => {};
    S.playing = true;
    cinema.wait(false);
    await go(40);
    eye.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    for (f = 0; f < 120; f++) (S.R.clock = 40 + f / 60), S.paint(1 / 60), await next();
    eye.disconnect();
    // At 97 s the wall changes between light and dark. Only the wall itself fades, and its ink changes once.
    await go(97.5);
    await go(96.5);
    const was = ink();
    S.R.clock = 97.5;
    S.paint(0);
    const all = [document.body, document.querySelector(".movie")].map((e) => e.getAnimations().map((a) => a.transitionProperty).join(" ")),
      early = ink();
    while (ink() === was) await next();
    const now = ink();
    await new Promise((r) => setTimeout(r, 300));
    return [changed.size, document.querySelectorAll("*").length, [...all, early === was, ink() === now]];
  });
  assert.ok(frames < 50, `${frames} of 120 frames`);
  assert.ok(elements < 2000, `${elements} elements`);
  assert.deepEqual(fades, ["background-color", "background-color", true, true]);
  await done(p);
});
test("a film stops while an image is missing, goes on when it is there, and asks again for one that got lost", { skip }, async () => {
  const p = await open(""),
    cramer = await gate(p, "**/cramer.jpg");
  let tries = 0;
  await p.route("**/paper1.png", (r) => (tries++ ? r.continue() : r.abort()));
  await p.goto(site.url + "/films/medium/", { waitUntil: "commit" });
  await p.waitForSelector(".movie.ready");
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0.3);
  const seek = (t) => p.evaluate((t) => window.exhibit.cinema.seek(t / window.exhibit.cinema.plan.total), t);
  await seek(48.6);
  await p.waitForFunction(() => window.exhibit.cinema.time > 48.8);
  assert.equal(tries, 2);
  await seek(214.6);
  await p.waitForSelector(".movie.waits");
  const { time } = await film(p);
  await p.waitForTimeout(300);
  assert.equal((await film(p)).time, time);
  cramer();
  await p.waitForFunction((t) => window.exhibit.cinema.time > t + 0.3, time);
  assert.equal((await film(p)).waits, false);
  p.wrongs = p.wrongs.filter((w) => !/ERR_FAILED/.test(w));
  silence(p);
  await done(p);
});
test("where shaders can't be compiled beside the page, a film has all of them before it starts", { skip }, async () => {
  const p = await open("");
  await p.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype,
      { getExtension } = gl;
    gl.getExtension = function (name) {
      return name === "KHR_parallel_shader_compile" ? null : getExtension.call(this, name);
    };
    window.stops = [];
    for (const [type, name] of [[gl, "linkProgram"], [CanvasRenderingContext2D.prototype, "getImageData"]]) {
      const was = type[name];
      type[name] = function (...inputs) {
        window.stops.push(name);
        return was.apply(this, inputs);
      };
    }
  });
  await p.goto(site.url + "/films/open-book/");
  await p.waitForSelector(".movie.ready");
  await p.evaluate(() => void (window.stops.length = 0));
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0);
  assert.deepEqual(await p.evaluate(() => { const all = window.exhibit.stage.needs.list.filter((x) => x.shader); return [all.length > 1, all.every((x) => x.here)]; }), [true, true]);
  // While it plays, it doesn't measure the speed of the canvas, either.
  assert.deepEqual(await p.evaluate(() => {
    const { stage: S, cinema } = window.exhibit;
    cinema.pause();
    S.playing = true;
    for (let t = 0; t < 10; t += 0.2) (S.R.clock = t), S.paint(0.2);
    return window.stops;
  }), []);
  silence(p);
  await done(p);
});
test("resting the pointer on the code of a film explains it, and passing by doesn't", { skip }, async () => {
  const p = await open("/films/crossed-wires/");
  await p.waitForSelector(".movie.ready");
  const { x, y, width, height } = await p.locator(".port").boundingBox();
  await p.mouse.move(x + 30, y + 30);
  await p.mouse.move(x + 0.8 * width, y + 0.8 * height, { steps: 12 });
  await p.mouse.move(x + width / 2, y - 60);
  await p.waitForTimeout(500);
  assert.equal((await film(p)).checked, false);
  await p.evaluate(() => { const C = window.exhibit.code; document.querySelector(".port").scrollTop = (C.place(C.src.indexOf("asked("))[0] - 3) * C.metrics().lh; });
  await p.mouse.move(...(await spot(p, "asked(")));
  await p.waitForFunction(() => /^asked\(/.test(document.querySelector(".plate:not([hidden])")?.innerText));
  assert.equal((await film(p)).checked, true);
  silence(p);
  await done(p);
});
test("the program beside a film follows the narrator", { skip }, async () => {
  const p = await open("/films/upstream/");
  await p.waitForSelector(".movie.ready");
  // Measure only after the film and the font used for the lines are ready.
  await p.waitForFunction(() => window.exhibit.stage.program?.film && !window.exhibit.stage.waits);
  await p.evaluate(() => document.fonts.ready);
  const line = () => p.evaluate(() => {
    const { cinema, code } = window.exhibit,
      { shots } = cinema.plan,
      port = document.querySelector(".port").getBoundingClientRect(),
      band = document.querySelector(".band").getBoundingClientRect(),
      { lh, y } = code.metrics();
    const i = window.exhibit.stage.R.shot,
      rows = [Math.round((band.top - y) / lh), Math.round((band.bottom - y) / lh) - 1];
    return { i, first: code.src.split("\n")[rows[0]].trim(), last: rows[1] - code.place(shots[i].span[1])[0], seen: band.top >= port.top && band.bottom <= port.bottom };
  });
  const says = await p.evaluate(() => window.exhibit.cinema.plan.shots.map((s) => s.say.raw)),
    go = (i, more) => p.evaluate(([i, more]) => window.exhibit.cinema.seek((window.exhibit.cinema.plan.shots[i].start + more) / window.exhibit.cinema.plan.total), [i, more]);
  // A sentence is marked together with what is below it, and also with the sentences before it if nothing is below it. The first
  // one of a scene is marked with the lines above it.
  for (const [sentence, first] of [
    ["DeepSeek, Moonshot and Qwen", 'scene "The result"'],
    ["the same part of their AI", '"the same part of their AI models."'],
    ["Moonshot's saving goes from", '"to 7."'],
    ["to 11,", '"to 11,"'],
    ["", "pause 5s"],
  ]) {
    const i = says.findIndex((s) => (sentence ? s.startsWith(sentence) : !s));
    await go(i, 0.2);
    const want = { i, first, last: 0, seen: true };
    assert.deepEqual(await until(line, (x) => JSON.stringify(x) === JSON.stringify(want)), want);
  }
  // If a line gives a name another value, it lights up together with the places where the scene has used the name before.
  await p.evaluate(() => {
    window.lit = [];
    new MutationObserver((changes) => changes.flatMap((c) => [...c.addedNodes]).filter((e) => e.className === "came").forEach((e) => window.lit.push(window.exhibit.code.src.split("\n")[e.style.getPropertyValue("--row")].trim())))
      .observe(document.querySelector(".port"), { childList: true, subtree: true });
  });
  await go(says.findIndex((s) => s.startsWith("and a plain model with one")), 0.1);
  const lit = await until(() => p.evaluate(() => window.lit), (rows) => rows.length >= 2);
  assert.deepEqual(new Set(lit), new Set(["trained = [plain, ...labs]", "designs(trained, height: 560)"]));
  // Only the lines near the window have colors. Seek to a line that uses #blue
  // before checking that it is underlined with the program's own color.
  const blue = says.findIndex((s) => s.startsWith("and found that a few lines of code"));
  assert.ok(blue >= 0);
  await go(blue, 0.2);
  const underlined = () => p.evaluate(() => {
    const port = document.querySelector(".port").getBoundingClientRect();
    return [...document.querySelectorAll(".port .h.t")].some((e) => {
      const r = e.getBoundingClientRect();
      return e.textContent === "#blue" && r.top >= port.top && r.bottom <= port.bottom && getComputedStyle(e).textDecorationColor === "rgb(40, 97, 203)";
    });
  });
  assert.ok(await until(underlined, Boolean));
  silence(p);
  await done(p);
});
test("after a jump to the last picture of a sentence, the sentence is in sight too", { skip }, async () => {
  const p = await open("/films/headcount/");
  await p.waitForSelector(".movie.ready");
  const rows = await p.evaluate(() => {
    const { cinema, code } = window.exhibit,
      { shots, total } = cinema.plan,
      rowOf = (i) => code.place(i)[0],
      // A picture waits for a word three lines below this sentence.
      s = shots.find((s) => s.start > 60 && s.dials.some((d) => d.cue && rowOf(d.cue.span[0]) === rowOf(s.span[0]) + 3));
    cinema.seek((s.start + s.dur - 0.05) / total);
    return [rowOf(s.span[0]), rowOf(s.span[1])];
  });
  const sight = () => p.evaluate(() => {
    const port = document.querySelector(".port"),
      { lh } = window.exhibit.code.metrics();
    return [port.scrollTop / lh, (port.scrollTop + port.clientHeight) / lh];
  });
  const [from, to] = await until(sight, ([a, b]) => a <= rows[0] && b >= rows[1] + 1);
  assert.ok(from <= rows[0] && to >= rows[1] + 1, `lines ${rows} and what is in sight: ${from} to ${to}`);
  silence(p);
  await done(p);
});
test("the name of a file in the code of a film opens the file", { skip }, async () => {
  const p = await open("/films/crossed-wires/");
  await p.waitForSelector(".movie.ready");
  const at = await p.evaluate(() => {
    const { code } = window.exhibit,
      i = code.src.indexOf('"lies.csv"') + 3,
      [row, col] = code.place(i),
      port = document.querySelector(".port");
    port.scrollTo({ top: (row - 3) * code.metrics().lh, behavior: "instant" });
    const { x, y, ch, lh } = code.metrics();
    return [x + (col + 0.5) * ch, y + (row + 0.5) * lh];
  });
  await p.mouse.move(at[0], at[1]);
  await p.mouse.move(at[0] + 2, at[1]);
  await p.waitForFunction(() => document.querySelector(".plate:not([hidden])")?.textContent.includes("32 rows of 64 numbers. Click to open it."));
  const [page] = await Promise.all([p.context().waitForEvent("page"), p.mouse.click(at[0] + 2, at[1])]);
  await page.waitForLoadState();
  assert.match(await page.evaluate(() => document.body.innerText), /^-- [^]*\n[\d,]+\n/);
  await page.close();
  // The section below the film has links to the same files.
  const links = await p.evaluate(() => [...document.querySelectorAll(".about a[href$='.csv']")].map((a) => a.getAttribute("href")));
  assert.deepEqual(links.sort(), ["carried.csv", "lies.csv", "questions.csv"].map((f) => "/films/crossed-wires/" + f));
  silence(p);
  await done(p);
});
test("in the code of a film, a name leads to its definition and a sentence to its moment", { skip }, async () => {
  const p = await open("/films/upstream/");
  await p.waitForSelector(".movie.ready");
  // What is in sight: the first whole line of the code, and whether the button that leads back is there
  const seen = () => p.evaluate(() => {
    const { code } = window.exhibit,
      port = document.querySelector(".port").getBoundingClientRect(),
      { lh, y } = code.metrics(),
      found = document.querySelectorAll(".band");
    return { rows: [Math.ceil((port.top - y) / lh), Math.floor((port.bottom - y) / lh)], back: !document.querySelector(".rejoin").hidden, bands: found.length };
  });
  const row = (s) => p.evaluate((s) => window.exhibit.code.place(window.exhibit.code.src.indexOf(s))[0], s);
  const inSight = async (s) => ((r, { rows }) => r >= rows[0] && r < rows[1])(await row(s), await seen());
  const begin = await p.evaluate(() => window.exhibit.cinema.plan.shots.find((s) => /^Moonshot's design keeps/.test(s.say.raw)).start);
  await p.evaluate(() => document.querySelector(".go").click());
  await p.evaluate((t) => window.exhibit.cinema.seek(t / window.exhibit.cinema.plan.total), begin + 0.2);
  await until(() => inSight("sign(moonshot"), (x) => x);
  await p.mouse.move(...(await spot(p, "sign(moonshot")));
  assert.equal(await p.evaluate(() => window.exhibit.code.box.style.cursor), "pointer");
  await p.mouse.click(...(await spot(p, "sign(moonshot")));
  assert.ok(await until(() => inSight("sign(x, s) ="), (x) => x), "the definition is in sight");
  assert.deepEqual(await seen().then(({ back, bands }) => ({ back, bands })), { back: true, bands: 2 });
  // The film goes on, and the code stays until somebody wants it to follow again.
  await p.waitForTimeout(300);
  assert.ok(await inSight("sign(x, s) ="));
  await p.click(".rejoin");
  // Now the lines that belong to what is being said are in sight.
  const follows = () => p.evaluate(() => {
    const [port, ...bands] = [".port", ".band"].flatMap((s) => [...document.querySelectorAll(s)]).map((e) => e.getBoundingClientRect());
    return bands.length === 1 && bands[0].top > port.top - 1 && bands[0].bottom < port.bottom + 1;
  });
  assert.ok(await until(follows, (x) => x));
  assert.equal((await seen()).back, false);
  const say = '"but each layer can also read';
  const then = await p.evaluate(() => window.exhibit.cinema.plan.shots.find((s) => /^but each layer can also read/.test(s.say.raw)).start);
  await p.mouse.click(...(await spot(p, say)));
  assert.ok((await until(async () => (await film(p)).time - then, (d) => d >= 0 && d < 3)) < 3, "the film goes on from the sentence");
  silence(p);
  await done(p);
});
test("a film plays without its sound if that can't be loaded, and the sound button tries again", { skip }, async () => {
  const p = await open(""),
    gone = (r) => r.abort();
  await p.route("**/sound.m4a", gone);
  await p.goto(site.url + "/films/upstream/");
  await p.waitForSelector(".movie.ready");
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0.4);
  const hush = () => p.evaluate(() => [document.querySelector(".movie").classList.contains("silent"), document.querySelector(".hush").getAttribute("aria-label")]);
  assert.deepEqual(await hush(), [true, "The sound couldn’t be loaded. Try again"]);
  // It stops at the end like with sound.
  await p.evaluate(() => window.exhibit.cinema.seek(0.9995));
  await p.waitForSelector(".movie:not(.on)");
  if (existsSync(join(dist, "films/upstream/sound.m4a"))) {
    await p.click(".go");
    await p.waitForFunction(() => window.exhibit.cinema.silent);
    await p.unroute("**/sound.m4a", gone);
    await p.click(".hush");
    await p.waitForSelector(".movie.on:not(.silent)");
    assert.deepEqual(await hush(), [false, "Mute"]);
    await p.waitForFunction(() => window.exhibit.cinema.audio.currentTime > 0.3);
  }
  await p.context().close();
});
// Answers requests for the recordings with silence of five minutes, and says which ones were asked for.
async function hushed(c) {
  const rate = 8000,
    sound = Buffer.alloc(44 + 300 * rate, 128),
    asked = [];
  sound.write("RIFF\0\0\0\0WAVEfmt ", "latin1");
  [[4, 36 + 300 * rate], [16, 16], [24, rate], [28, rate], [40, 300 * rate]].forEach(([i, x]) => sound.writeUInt32LE(x, i));
  [[20, 1], [22, 1], [32, 1], [34, 8]].forEach(([i, x]) => sound.writeUInt16LE(x, i));
  sound.write("data", 36, "latin1");
  await c.route("**/*.m4a", (r) => {
    asked.push(new URL(r.request().url()).pathname);
    const [, from = 0, to] = /^bytes=(\d+)-(\d*)$/.exec(r.request().headers().range ?? "") ?? [],
      end = to ? +to + 1 : sound.length;
    r.fulfill({ status: 206, headers: { "content-type": "audio/wav", "accept-ranges": "bytes", "content-range": `bytes ${from}-${end - 1}/${sound.length}` }, body: sound.subarray(+from, end) });
  });
  return asked;
}
const said = (p) => p.evaluate(() => {
  const { cinema } = window.exhibit;
  return { voice: document.querySelector(".voices :checked").value, sound: cinema.audio.src.split("/").slice(-2).join("/"), note: document.querySelector(".voices [role=status]").textContent, runs: cinema.runs, time: cinema.time, total: cinema.plan.total, words: cinema.plan.shots.flatMap((s) => s.times.map(([a]) => s.start + a)), scenes: cinema.film.scenes.map((s) => cinema.plan.shots[s.from].start) };
});
test("a film has four narrators, and the one that is chosen goes on at the same word and reads the next film too", { skip }, async () => {
  const p = await open(""),
    asked = await hushed(p.context());
  await p.goto(site.url + "/films/sea-level/");
  await p.waitForSelector(".movie.ready");
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".voices label")].map((x) => x.textContent)), ["Adrian", "Clive", "Kate", "Blanca"]);
  // Before the film plays, nothing is loaded for a narrator but the times of the words.
  await p.click("[value=adrian]");
  await p.waitForFunction(() => window.exhibit.cinema.audio.src.endsWith("/voices/adrian.m4a"));
  await p.click("[value=clive]");
  await p.waitForFunction(() => window.exhibit.cinema.audio.src.endsWith("/sound.m4a"));
  assert.deepEqual(asked, []);
  // How many words have been said, and what the page says about the times
  const look = () => p.evaluate(() => {
    const { cinema } = window.exhibit,
      { shots, scenes } = cinema.film,
      starts = cinema.plan.shots.flatMap((s) => s.times.map(([a]) => s.start + a)),
      part = document.querySelectorAll(".parts i")[5];
    return {
      count: starts.filter((t) => t <= cinema.time).length,
      starts,
      scene: cinema.plan.shots[scenes[5].from].start,
      shown: [document.querySelector(".now span").textContent, +document.querySelector(".track input").max, document.querySelectorAll(".scenes time")[5].textContent, (parseFloat(part.style.left) / 100) * cinema.plan.total],
      shots: shots.length,
    };
  });
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`,
    before = { ...(await said(p)), ...(await look()) };
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 2);
  // While it plays, they change places between two words, and the film goes on with the next one.
  const jumps = p.evaluate(() => new Promise((r) => {
    const { cinema } = window.exhibit,
      first = cinema.audio,
      count = () => cinema.plan.shots.flatMap((s) => s.times.map(([a]) => s.start + a)).filter((t) => t <= cinema.time).length;
    let was = count(),
      most = 0;
    const look = () => {
      const now = count();
      most = Math.max(most, Math.abs(now - was));
      was = now;
      cinema.audio === first ? setTimeout(look, 5) : setTimeout(() => r([most, first.paused, first.hasAttribute("src"), cinema.audio.paused, cinema.audio.volume, document.querySelectorAll(".picture canvas").length]), 1000);
    };
    look();
  }));
  await p.click("[value=kate]");
  const [words, paused, kept, still, volume, pictures] = await jumps,
    after = { ...(await said(p)), ...(await look()) };
  assert.ok(words <= 1, `the film jumped over ${words} words`);
  assert.deepEqual([paused, kept, still, volume, pictures], [true, false, false, 1, 1]);
  assert.deepEqual([after.voice, after.sound, after.runs, after.note], ["kate", "voices/kate.m4a", true, ""]);
  // Her film is longer, and the page has its times.
  assert.ok(after.starts.length === before.starts.length && after.total > before.total + 5 && after.scene > before.scene + 2);
  for (const { shown, total, scene } of [before, after]) {
    const [long, most, begins, left] = shown;
    assert.deepEqual([long, begins], ["/ " + clock(total), clock(scene)]);
    assert.ok(Math.abs(most - total) < 0.01 && Math.abs(left - scene) < 0.5, `${most} and ${left} instead of ${total} and ${scene}`);
  }
  // A sentence on the page leads to the moment at which she says it.
  await p.evaluate(() => document.querySelectorAll(".scenes span[data-at]")[30].click());
  const [time, begins] = await p.evaluate(() => {
    const { cinema } = window.exhibit,
      s = cinema.plan.shots.filter((s) => s.words.length)[30];
    return [cinema.time, s.start + s.times[0][0]];
  });
  assert.ok(Math.abs(time - begins) < 0.5, `${time} instead of ${begins}`);
  // While it is paused, the next one is there at once, at the same word.
  await p.click(".go");
  const { count } = await look();
  await p.click("[value=blanca]");
  await p.waitForFunction(() => window.exhibit.cinema.audio.src.endsWith("/voices/blanca.m4a"));
  const now = { ...(await said(p)), ...(await look()) };
  assert.ok(!now.runs && now.count === count && Math.abs(now.time - time) > 1, `${now.count} words instead of ${count}, at ${now.time} s`);
  await p.goto(site.url + "/films/crossed-wires/");
  await p.waitForSelector(".movie.ready");
  const { voice, sound } = await said(p);
  assert.deepEqual([voice, sound], ["blanca", "voices/blanca.m4a"]);
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0.5);
  assert.ok(asked.includes("/films/crossed-wires/voices/blanca.m4a") && !asked.includes("/films/crossed-wires/sound.m4a"), asked.join(" "));
  await done(p);
});
test("if the next narrator can't be loaded, the film goes on with the one before, and the keys still work", { skip }, async () => {
  const p = await open("");
  await hushed(p.context());
  for (const f of ["**/voices/kate.m4a", "**/voices/clive.json"]) await p.route(f, (r) => r.abort());
  await p.goto(site.url + "/films/upstream/");
  await p.waitForSelector(".movie.ready");
  await p.click(".begin");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0.5);
  for (const [name, id] of [["Kate", "kate"], ["Clive", "clive"]]) {
    await p.click(`[value=${id}]`);
    await p.waitForFunction((name) => document.querySelector(".voices [role=status]").textContent === `${name}’s recording couldn’t be loaded.`, name);
    const now = await said(p);
    assert.deepEqual([now.voice, now.sound, now.runs, await p.evaluate(() => localStorage.getItem("voice"))], ["adrian", "upstream/sound.m4a", true, "adrian"], id);
  }
  // On a name, an arrow key leads to the next one and doesn't move the film. The space key stops the film, as everywhere.
  await p.focus(".voices :checked");
  await p.keyboard.press("ArrowLeft");
  await p.waitForFunction(() => window.exhibit.cinema.audio.src.endsWith("/voices/blanca.m4a"));
  assert.equal((await said(p)).voice, "blanca");
  await p.keyboard.press(" ");
  await p.waitForFunction(() => !window.exhibit.cinema.runs);
  p.wrongs = p.wrongs.filter((w) => !/ERR_FAILED/.test(w));
  await done(p);
});
test("on a phone the whole picture of a film fits on the screen, and where there is no full screen it fills the window", { skip }, async () => {
  const sizes = [[390, 664], [844, 340]];
  await Promise.all(sizes.map(async ([width, height]) => {
    const p = await open("", { ...PHONE, viewport: { width, height } });
    await p.addInitScript(() => Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false }));
    await p.goto(site.url + "/films/read-only/");
    await p.waitForSelector(".movie.ready");
    const look = () => p.evaluate(() => {
      const box = (s) => (({ top, bottom, left, right }) => [top, bottom, left, right].map(Math.round))(document.querySelector(s).getBoundingClientRect());
      return { picture: box(".picture"), deck: box(".deck"), movie: box(".movie"), wide: document.documentElement.scrollWidth, says: document.querySelector(".wide").getAttribute("aria-label") };
    });
    const a = await look();
    assert.ok(a.picture[1] <= height && a.picture[1] - a.picture[0] > 0.7 * height && a.wide <= width, `${width}: ${JSON.stringify(a)}`);
    assert.ok(Math.abs(a.picture[2] - (width - a.picture[3])) <= 1, "the picture is in the middle");
    await p.tap(".wide");
    const b = await look();
    assert.deepEqual(b.movie, [0, height, 0, width]);
    assert.ok(b.picture[0] >= 0 && b.picture[1] <= b.deck[0] + 1 && b.deck[1] <= height, `${width}: ${JSON.stringify(b)}`);
    assert.equal(b.says, "Leave full screen");
    await p.keyboard.press("Escape");
    const c = await look();
    assert.deepEqual([c.picture[1] - c.picture[0], c.says], [a.picture[1] - a.picture[0], "Full screen"]);
    p.wrongs = p.wrongs.filter((w) => !/404/.test(w)); // the recordings aren't in the repository
    await done(p);
  }));
});
test("nothing on a page grows by itself", { skip }, async () => {
  const sizes = [[1440, 900], [1024, 768], [390, 844]];
  await Promise.all(sizes.map(async ([width, height]) => {
    const p = await open("/", width < 500 ? PHONE : { viewport: { width, height } });
    const look = () => p.evaluate(() => [...document.querySelectorAll("section, figure, .code")].map((e) => [e.id || e.dataset.piece || e.className, Math.round(e.getBoundingClientRect().height)]));
    // The text at the top changes with the demonstration.
    await p.waitForFunction(() => document.querySelector(".hero [data-piece]")?.piece?.stage.R);
    const high = () => p.evaluate(() => Math.round(document.querySelector(".hero").getBoundingClientRect().height)),
      first = await high();
    for (const [x, y] of [[0, 0.24], [0, 0], [0.05, 0.03], [0.45, 0.4]]) {
      const said = await p.evaluate(async ([x, y]) => {
        const S = document.querySelector(".hero [data-piece]").piece.stage, [cx, cy] = S.middle();
        S.dismiss(); // A click on a picture that shows a path only removes the path.
        S.ask(cx + x * S.h, cy - y * S.h);
        await new Promise((f) => setTimeout(f, 60));
        return document.querySelector(".told span b").textContent;
      }, [x, y]);
      assert.match(said, /^This (light comes from|is the)/);
      assert.equal(await high(), first, `${width} wide, “${said}”`);
    }
    // The wall, whose rows have no fixed height, and the wrong programs, whose messages are below their code.
    for (const at of [`.all .grid figure:nth-child(${width < 500 ? 9 : 20})`, "[data-wrong]", "[data-film]"]) {
      await p.locator(at).first().scrollIntoViewIfNeeded();
      await p.waitForTimeout(700);
      const before = await look();
      await p.waitForTimeout(900);
      const after = await look();
      assert.deepEqual(after.filter(([, h], i) => Math.abs(h - before[i][1]) > 1), [], `${width} wide, at ${at}`);
    }
    await done(p);
  }));
});
test("a claim keeps its size when its result arrives", { skip }, async () => {
  await Promise.all([PHONE, { viewport: { width: 1024, height: 768 } }, { viewport: { width: 1440, height: 900 } }].map(async (opts) => {
    const p = await open(null, opts);
    let go;
    const gate = new Promise((r) => (go = r));
    await p.route("**/prover.js", async (r) => (await gate, r.continue()));
    await p.goto(site.url + "/");
    await p.evaluate(() => document.fonts.ready);
    const look = () => p.evaluate(() => [...document.querySelectorAll(".claim")].map((e) => e.getBoundingClientRect().height));
    const all = p.locator(".claim"),
      n = await all.count();
    assert.equal(n, 12);
    for (let i = 0; i < n; i++) await all.nth(i).scrollIntoViewIfNeeded();
    const before = await look();
    assert.ok(await p.evaluate(() => [...document.querySelectorAll(".claim small")].every((e) => !e.textContent)), "a result came without the prover");
    go();
    await p.waitForFunction(() => [...document.querySelectorAll(".claim small")].every((e) => e.textContent));
    const after = await look();
    assert.ok(after.every((h, i) => Math.abs(h - before[i]) < 0.5), `${opts.viewport.width} wide: ${before} became ${after}`);
    await done(p);
  }));
});
test("the page keeps its height with every example in the word list", { skip }, async () => {
  await Promise.all([920, 1280, 1440, 1920].map(async (width) => {
    const p = await open("/language/#polar", { viewport: { width, height: 900 } });
    await p.waitForFunction(() => document.querySelector("[data-show] textarea"));
    const got = await p.evaluate(async () => {
      const out = new Map();
      for (const a of document.querySelectorAll("[data-word]")) {
        a.focus({ preventScroll: true });
        await new Promise((r) => requestAnimationFrame(r));
        const tall = Math.round(document.querySelector(".lexicon").getBoundingClientRect().height);
        out.set(tall, [...(out.get(tall) || []), a.dataset.word]);
      }
      return [...out];
    });
    assert.equal(got.length, 1, `${width} wide: ${got.map(([tall, words]) => `${tall} pixels with ${words.slice(0, 5)}`).join("; ")}`);
    await done(p);
  }));
});
test("all links work", { skip }, async () => {
  const p = await open();
  const seen = new Set();
  for (const path of pages) {
    await p.goto(site.url + path);
    for (const href of await p.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href))) {
      const u = new URL(href);
      if (u.origin !== site.url || seen.has(href)) continue;
      seen.add(href);
      const r = await fetch(u.origin + u.pathname);
      assert.equal(r.status, 200, `${path} links to ${u.pathname}`);
      if (u.hash && !u.pathname.startsWith("/play/")) assert.ok((await r.text()).includes(`id="${decodeURIComponent(u.hash.slice(1))}"`), `${path} links to ${u.pathname}${u.hash}`);
      if (u.pathname === "/play/" && u.hash && !/[~=]|^#new$/.test(u.hash)) assert.ok(existsSync(join(dist, "programs", u.hash.slice(1) + ".exhibit")), `${path} links to ${u.hash}`);
    }
  }
  await done(p);
});

// The peak level of the audio output over a quarter of a second.
const loud = (p) =>
  p.evaluate(async () => {
    const pieces = [...document.querySelectorAll("[data-piece]")].map((e) => [e.dataset.piece, e.piece]).concat([["", window.exhibit]]),
      all = pieces.filter(([, piece]) => piece?.stage?.voice).map(([name, piece]) => [name, piece.stage.voice.out]);
    if (!all.length) return [null, 0];
    const [[name, out]] = all,
      ear = out.context.createAnalyser(),
      x = new Float32Array((ear.fftSize = 8192));
    out.connect(ear);
    await new Promise((r) => setTimeout(r, 400));
    ear.getFloatTimeDomainData(x);
    try {
      out.disconnect(ear);
    } catch {
      // It was stopped in the meantime.
    }
    return [name, +Math.max(...x).toFixed(3), all.length];
  });
// Repeats a measurement until it is as expected, for up to 15 seconds.
async function until(measure, expected) {
  for (const end = Date.now() + 15000; ; ) {
    const x = await measure();
    if (expected(x) || Date.now() > end) return x;
    await new Promise((r) => setTimeout(r, 50)); // the page needs time to draw
  }
}
test("nothing lies on top of a link, a button or a field", { skip }, async () => {
  for (const path of layouts)
    for (const width of [1600, 390]) {
      const p = await open(path, { viewport: { width, height: 900 } });
      const covered = await p.evaluate(() =>
        document.fonts.ready.then(() => {
          const arrives = (el, x, y) => {
            const top = document.elementFromPoint(x, y);
            return !top || el.contains(top) || (top.tagName === "LABEL" && top.contains(el));
          };
          // The part of an element that its scrolling box shows
          const shown = (el, r) => {
            const b = el.closest(".port")?.getBoundingClientRect() ?? r,
              [left, top] = [Math.max(r.left, b.left), Math.max(r.top, b.top)];
            return { left, top, width: Math.min(r.right, b.right) - left, height: Math.min(r.bottom, b.bottom) - top };
          };
          return [...document.querySelectorAll("a[href], button, input, textarea, select")]
            .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility === "visible")
            .filter((el) => {
              el.scrollIntoView({ block: "center", behavior: "instant" });
              // A link that runs over two lines has two boxes.
              return [...el.getClientRects()].map((r) => shown(el, r)).some((r) => ![0.2, 0.5, 0.8].every((x) => [0.3, 0.5, 0.7].every((y) => arrives(el, r.left + r.width * x, r.top + r.height * y))));
            })
            .map((el) => el.textContent.trim() || el.ariaLabel || el.outerHTML.slice(0, 80));
        }),
      );
      assert.deepEqual(covered, [], `${path} at a width of ${width}`);
      await done(p);
    }
});
test("no text runs into another one, and no page is wider than its window", { skip }, async () => {
  // The most common windows of laptops, and of tablets and phones held upright
  for (const [width, height] of [[1366, 657], [1280, 600], [1440, 789], [1024, 768], [768, 1024], [390, 844], [320, 640]])
    await Promise.all(layouts.map(async (path) => {
      const p = await open(path, { ...(width < 500 && PHONE), viewport: { width, height } });
      const clashes = await p.evaluate((width) => {
        const texts = [...document.querySelectorAll("h1, h2, h3, p, li, td, button, figcaption, .code pre")].filter((el) => el.innerText.trim() && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("dialog"));
        // The boxes of its lines, as far as the scrolling boxes around it show them
        const boxes = texts.map((el) => {
          const all = document.createRange(),
            around = [];
          all.selectNodeContents(el);
          for (let up = el; up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflow !== "visible") around.push(up.getBoundingClientRect());
          return [...all.getClientRects()].map((r) => [Math.max(r.left, ...around.map((b) => b.left)), Math.max(r.top, ...around.map((b) => b.top)), Math.min(r.right, ...around.map((b) => b.right)), Math.min(r.bottom, ...around.map((b) => b.bottom))]);
        });
        const meet = ([a, b, c, d], [e, f, g, h]) => Math.min(c, g) - Math.max(a, e) > 4 && Math.min(d, h) - Math.max(b, f) > 4,
          found = [];
        texts.forEach((x, i) => {
          for (let k = i + 1; k < texts.length; k++) if (!x.contains(texts[k]) && !texts[k].contains(x) && boxes[i].some((a) => boxes[k].some((b) => meet(a, b)))) found.push([x, texts[k]].map((el) => el.innerText.trim().slice(0, 40)));
        });
        return { found, wide: document.documentElement.scrollWidth - width };
      }, width);
      assert.deepEqual(clashes, { found: [], wide: 0 }, `${path} in a window of ${width} by ${height}`);
      await done(p);
    }));
});
test("sound plays on request, one program at a time, and stops when it is out of view", { skip }, async () => {
  const p = await open("/");
  const at = (name) => p.locator(`[data-piece="${name}"]`);
  await p.locator(".hear .hearit").scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  assert.deepEqual(await loud(p), [null, 0], "nothing makes a sound by itself");
  const quiet = () => until(() => loud(p), ([name]) => name === null);
  await p.click(".hear .hearit");
  let [name, level] = await until(() => loud(p), ([, level]) => level > 0.25);
  assert.equal(name, "sound/chord");
  assert.ok(level > 0.25 && level < 0.35, `${level}`);
  assert.equal(await p.textContent(".hear .hearit"), "Stop");
  // The word in the code is a button for the same sound.
  await at("sound/chord").locator(".ear").click();
  assert.deepEqual(await quiet(), [null, 0]);
  await at("sound/chord").locator(".ear").click();
  // When another one starts, this one stops.
  await at("sound/rising").locator(".hearit").scrollIntoViewIfNeeded();
  await at("sound/rising").locator(".hearit").click();
  [name, level] = await until(() => loud(p), ([name, level]) => name === "sound/rising" && level > 0.2);
  assert.equal(name, "sound/rising");
  assert.ok(level > 0.2, `${level}`);
  assert.equal(await p.textContent(".hear .hearit"), "Play sound");
  // When it leaves the screen, it stops.
  await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  assert.deepEqual(await quiet(), [null, 0]);
  await done(p);
});
test("a program can be edited while it plays", { skip }, async () => {
  const p = await open("/play/#sound/wave");
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  await p.click('[data-do="aloud"]');
  assert.equal(await p.textContent('[data-do="aloud"]'), "Stop sound");
  const box = p.locator(".desk textarea");
  await box.fill("sound(t => sin(τ * 300Hz * t))");
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => !!exhibit.stage.voice), true, "still playing");
  // While the text doesn't compile, the last working program continues.
  await box.fill("sound(t => sin(τ * 300Hz * ");
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => !!exhibit.stage.voice), true, "still playing");
  // A program without sound has no button.
  await box.fill("circle(1)");
  await p.waitForTimeout(200);
  assert.equal(await p.evaluate(() => !!exhibit.stage.voice), false);
  assert.equal(await p.isVisible('[data-do="aloud"]'), false);
  await done(p);
});

// Moves the pointer in small steps over many frames, as a hand would. A single jump would miss some bugs.
async function pull(p, x, y, steps = 20) {
  const [x0, y0] = p.hand || [x, y];
  for (let k = 1; k <= steps; k++) await p.mouse.move(x0 + ((x - x0) * k) / steps, y0 + ((y - y0) * k) / steps), await p.waitForTimeout(12);
  p.hand = [x, y];
}
const now = (p) => p.evaluate(() => window.exhibit.code.src);
const drawn = (p) => p.waitForFunction(() => window.exhibit?.stage.program && window.exhibit.stage.marks);
test("dragging a dot changes the numbers", { skip }, async () => {
  const p = await open("/play/#napoleon");
  await drawn(p);
  await p.waitForTimeout(600);
  const was = await now(p);
  const [x, y] = await p.evaluate(() => {
    const S = window.exhibit.stage;
    const r = S.canvas.getBoundingClientRect();
    // The lowest dot is a corner that stays in place until it is dragged.
    for (let y = r.height - 90; y > 20; y -= 5) for (let x = 20; x < r.width - 20; x += 5) if (S.pick(x, y, 2)?.m === "dot") return S.cam.to(S.pick(x, y, 2).p).map((v, i) => v + [r.left, r.top][i]);
  });
  // To the right and down first, and then across both axes. The dot stays under the pointer.
  p.hand = [x, y];
  await p.mouse.move(x, y);
  await p.waitForTimeout(80);
  await p.mouse.down();
  for (const [dx, dy] of [[40, 25], [-60, -50], [30, -20]]) {
    await pull(p, x + dx, y + dy);
    const [px, py] = await p.evaluate(() => {
      const S = window.exhibit.stage,
        r = S.canvas.getBoundingClientRect(),
        q = S.cam.to(S.held.where());
      return [r.left + q[0], r.top + q[1]];
    });
    assert.ok(Math.hypot(px - x - dx, py - y - dy) < 6, `the dot is at ${[px, py]}, and the pointer at ${[x + dx, y + dy]}`);
  }
  await p.mouse.up();
  assert.notEqual(await now(p), was);
  assert.doesNotMatch(await now(p), /[-+(]\s*-\s*-/);
  await done(p);
});
test("dragging a picture in space turns it, unless a dial moves what is dragged", { skip }, async () => {
  const p = await open("/play/#new", { hasTouch: true });
  await load(p, "h = 1..4\neye = (from: (3, -12, 7), to: (0, 0, 1))\n{\n  square(9) #leaf\n  square(2).raised(h) #coral\n  square(1).raised(2).at(3, 2) #blue\n}.seen(eye)\ndot((0, 0, h).seen(eye))");
  const state = () => p.evaluate(() => ({ src: window.exhibit.code.src, orbit: window.exhibit.stage.orbit.join(), held: [...window.exhibit.stage.R.dials.values()].some((d) => d.held != null) })),
    // A place in space, on the screen
    at = (q) => p.evaluate(([x, y, z]) => {
      const S = window.exhibit.stage,
        r = S.canvas.getBoundingClientRect(),
        q = S.cam.to(S.R.spotted([x, y, z], { from: [3, -12, 7], to: [0, 0, 1], zoom: 1 }));
      return [r.left + q[0], r.top + q[1]];
    }, q),
    drag = async ([x, y], dx, dy) => {
      await p.mouse.move(x, y);
      await p.waitForTimeout(80);
      const cursor = await p.evaluate(() => window.exhibit.stage.canvas.style.cursor);
      await p.mouse.down();
      for (let i = 1; i <= 8; i++) await p.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8), await p.waitForTimeout(16);
      await p.mouse.up();
      return cursor;
    };
  const first = await state();
  // The blue block and the ground turn, and so does the background.
  for (const [q, dx] of [[[3, 1.6, 1], 60], [[-3, -3, 0], -40], [[-9, 9, 0], 50]]) {
    const was = await state();
    assert.equal(await drag(await at(q), dx, 10), "move");
    const now = await state();
    assert.notEqual(now.orbit, was.orbit, `${q}`);
    assert.equal(now.held, false, `${q}`);
    // Back to where it was
    await p.evaluate(() => (window.exhibit.stage.orbit = [0, 0, 1]));
    await p.waitForTimeout(60);
  }
  // A finger on a block can scroll the page, and one on a dot moves that.
  const taken = (q) => at(q).then((spot) => p.evaluate(([x, y]) => {
    const c = window.exhibit.stage.canvas;
    return !c.dispatchEvent(new TouchEvent("touchstart", { cancelable: true, touches: [new Touch({ identifier: 1, target: c, clientX: x, clientY: y })] }));
  }, spot));
  assert.equal(await taken([3, 1.6, 1]), false);
  // The top of the red block is as high as h, and the pointer takes it along.
  await p.evaluate(() => {
    const { R } = window.exhibit.stage;
    R.hold([...R.dials.keys()][0], 0.3);
  });
  await p.waitForTimeout(100);
  assert.equal(await taken([0, 0, 1 + 3 * 0.3]), true);
  await drag(await at([0, -1, 1 + 3 * 0.3]), 0, -40);
  const end = await state();
  assert.equal(end.orbit, "0,0,1");
  assert.ok(end.held);
  assert.equal(end.src, first.src, "no number in the program has changed");
  await done(p);
});
test("touch: marks can be dragged, and the page still scrolls", { skip }, async () => {
  const p = await open("/", PHONE);
  const cdp = await p.context().newCDPSession(p);
  const swipe = async (x, y, dx, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * k) / 10, y: y + (dy * k) / 10 }] }), await p.waitForTimeout(16);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  // The corners in napoleon.exhibit can be dragged.
  const el = p.locator('[data-piece="napoleon"]');
  await el.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => document.querySelector('[data-piece="napoleon"]').piece?.stage.marks?.length);
  await p.waitForTimeout(900);
  const spot = await el.evaluate((f) => {
    const S = f.piece.stage,
      r = S.canvas.getBoundingClientRect();
    for (let y = r.height - 10; y > 10; y -= 4) for (let x = 10; x < r.width - 10; x += 4) if (S.pick(x, y, 2)?.m === "dot") return [r.left + x, r.top + y, f.piece.src];
  });
  assert.ok(spot, "no corner in sight");
  const top = await p.evaluate(() => scrollY);
  await swipe(spot[0], spot[1], 30, 24);
  await p.waitForFunction((src) => document.querySelector('[data-piece="napoleon"]').piece.src !== src, spot[2]);
  assert.equal(await p.evaluate(() => scrollY), top, "the page scrolled instead");
  // The pond is a painting, so a finger on it scrolls the page.
  await p.locator('[data-piece="pond"]').scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  const y0 = await p.evaluate(() => scrollY);
  await swipe(200, 600, 0, -300);
  await p.waitForFunction((y) => scrollY > y + 100, y0);
  await done(p);
});
test("a click on a pixel explains it, and another one closes the explanation", { skip }, async () => {
  const p = await open("/play/#rainbow");
  await drawn(p);
  await p.goto(site.url + "/play/#wall/ripples");
  await p.waitForFunction(() => /ripple|water|sin/i.test(window.exhibit.code.src));
  await p.waitForTimeout(400);
  await p.mouse.click(900, 300);
  assert.ok(await p.evaluate(() => !!window.exhibit.stage.answer), "no answer");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(100);
  assert.ok(await p.evaluate(() => !window.exhibit.stage.answer), "still answering");
  await done(p);
});
test("dragging over a painting explains the pixels on the way", { skip }, async () => {
  const p = await open("/play/#zoom");
  await drawn(p);
  await p.waitForTimeout(300);
  await p.mouse.move(700, 300);
  await p.mouse.down();
  const seen = new Set();
  for (let i = 1; i <= 8; i++) {
    await p.mouse.move(700 + 40 * i, 300 + 5 * i);
    await p.waitForTimeout(60);
    seen.add(await p.evaluate(() => JSON.stringify(window.exhibit.stage.answer?.p)));
  }
  await p.mouse.up();
  assert.ok(seen.size >= 7 && !seen.has(undefined), `only ${seen.size} answers`);
  const a = await p.evaluate(() => { const S = window.exhibit.stage, { orbit, x, y, p: at } = S.answer, r = S.canvas.getBoundingClientRect(); return { orbit, x: x + r.left, y: y + r.top, at }; });
  assert.ok(Math.hypot(a.x - 1020, a.y - 340) < 60, `the ring is at ${a.x}, ${a.y}`);
  // z² + c, computed here
  let [x, y] = a.at;
  for (const [X, Y] of a.orbit.slice(0, 12)) {
    assert.ok(Math.hypot(X - x, Y - y) < 1e-3, `${[X, Y]} should be ${[x, y]}`);
    [x, y] = [X * X - Y * Y + a.at[0], 2 * X * Y + a.at[1]];
  }
  await done(p);
});
// The position of a word of the program on the screen, and the text of the tooltip.
const spot = (p, text, dx = 0.5) =>
  p.evaluate(([text, dx]) => {
    const C = window.exhibit.code,
      { x, y, lh, ch } = C.metrics(),
      [row, col] = C.place(C.src.indexOf(text));
    return [x + (col + dx) * ch, y + (row + 0.5) * lh];
  }, [text, dx]);
const plate = (p) => p.evaluate(() => ((e) => (e && !e.hidden ? e.innerText : null))(document.querySelector(".plate")));
const offered = (p) => p.evaluate(() => ((e) => (e && !e.hidden ? [...e.children].map((li) => li.querySelector("code").textContent) : null))(document.querySelector(".offers")));
const inside = (p, what) =>
  p.evaluate((what) => {
    const r = document.querySelector(what).getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }, what);
test("tooltips for words in the code", { skip }, async () => {
  const p = await open("/play/#steps/push");
  await p.waitForFunction(() => window.exhibit?.stage.program);
  await p.mouse.move(...(await spot(p, "push = ")));
  await p.waitForFunction(() => /^push = [\d.]+\nA plain number/.test(document.querySelector(".plate")?.innerText));
  assert.ok(await inside(p, ".plate"));
  const first = await plate(p);
  await p.waitForFunction((was) => document.querySelector(".plate").innerText !== was, first); // the value changes with the picture
  await p.mouse.move(...(await spot(p, "circle(1)")));
  await p.waitForFunction(() => /A filled circle of radius r/.test(document.querySelector(".plate").innerText));
  await p.mouse.move(900, 700);
  await p.waitForFunction(() => document.querySelector(".plate").hidden);
  // A number has a hint that it can be dragged, until somebody has dragged one.
  const [x, y] = await spot(p, "1.27");
  await p.mouse.move(x, y);
  await p.waitForFunction(() => /Drag to change it/.test(document.querySelector(".plate").innerText) && !document.querySelector(".plate").hidden);
  await p.mouse.down();
  await p.mouse.move(x + 20, y, { steps: 4 });
  assert.equal(await plate(p), null);
  await p.mouse.up();
  await p.mouse.move(900, 700);
  await p.mouse.move(x, y);
  await p.waitForTimeout(1000);
  assert.equal(await plate(p), null);
  await done(p);
});
test("completions", { skip }, async () => {
  const p = await open("/play/#new");
  await p.waitForFunction(() => window.exhibit?.stage.program);
  const last = () => p.evaluate(() => window.exhibit.code.src.split("\n").at(-1));
  await p.locator("textarea").click({ position: { x: 5, y: 5 } });
  await p.keyboard.press("Control+End");
  await p.keyboard.press("Enter");
  await p.keyboard.type("squ");
  assert.deepEqual(await offered(p), ["square(s, corner?)"]);
  await p.keyboard.press("Tab");
  assert.equal(await last(), "square()");
  assert.equal(await offered(p), null);
  assert.match(await plate(p), /^square\(s, corner\?\)\n/);
  await p.keyboard.type("2)"); // types over the parenthesis that is already there
  assert.equal(await last(), "square(2)");
  assert.equal(await plate(p), null);
  await p.keyboard.type(".");
  assert.equal((await offered(p))[0], ".at(point)");
  assert.ok(await inside(p, ".offers"));
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter"); // after moving through the list, Enter takes the selected word
  assert.equal(await last(), "square(2).spin()");
  await p.keyboard.type("30°) #co");
  assert.deepEqual(await offered(p), ["coral"]);
  await p.locator(".offers li").click();
  assert.equal(await last(), "square(2).spin(30°) #coral");
  assert.ok(await p.evaluate(() => document.activeElement === document.querySelector("textarea")), "the caret stays where it was");
  assert.equal(await p.evaluate(() => window.exhibit.stage.fault), null);
  // Escape closes the list, and Tab inserts two spaces again.
  await p.keyboard.press("Enter");
  await p.keyboard.type("cir");
  await p.keyboard.press("Escape");
  assert.equal(await offered(p), null);
  await p.keyboard.type("c");
  await p.keyboard.press("Enter"); // a new line, and not the first completion
  assert.equal(await last(), "");
  assert.equal(await offered(p), null);
  await done(p);
});
test("pause, wind back, and change a number", { skip }, async () => {
  const p = await open("/play/#laws/ball");
  await p.waitForFunction(() => window.exhibit?.stage.R?.clock > 2.2);
  const clock = () => p.evaluate(() => window.exhibit.stage.R.clock);
  const bar = p.locator(".time input");
  const { x, y, width, height } = await bar.boundingBox();
  await p.mouse.move(x + (width * (await clock())) / 10, y + height / 2);
  await p.mouse.down();
  await p.mouse.move(x + width * 0.05, y + height / 2, { steps: 6 });
  const back = await clock();
  assert.ok(Math.abs(back - 0.5) < 0.1, `wound back to ${back}`);
  await p.waitForTimeout(200);
  assert.equal(await clock(), back, "it waits while a hand is on it");
  await p.mouse.up();
  await p.waitForFunction((t) => window.exhibit.stage.R.clock > t + 0.1, back); // and goes on
  await p.click('[data-do="pause"]');
  const still = await clock();
  assert.equal(await p.locator('[data-do="pause"]').textContent(), "Play");
  // Change the equation while it is paused. The ball stays where it is and falls differently from there.
  const height_ = () => p.evaluate(() => [...window.exhibit.stage.R.flows.values()].at(-1).at(null)[0]);
  const was = await height_();
  await p.evaluate(() => window.exhibit.code.set(window.exhibit.code.src.replace("-10", "-2"), { carry: true }));
  assert.ok(Math.abs((await height_()) - was) < 1e-6);
  assert.equal(await clock(), still);
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press("Space");
  await p.waitForFunction((t) => window.exhibit.stage.R.clock > t + 0.1, still);
  await done(p);
});
test("pictures on the home page can be wound back too", { skip }, async () => {
  const p = await open("/");
  const el = p.locator('[data-piece="traffic"]');
  await el.scrollIntoViewIfNeeded();
  const bar = el.locator("[data-wind] input");
  await bar.waitFor({ state: "visible" });
  await bar.scrollIntoViewIfNeeded();
  const clock = () => el.evaluate((f) => f.piece.stage.R.clock);
  await p.waitForFunction((f) => f.piece.stage.R.clock > 2, await el.elementHandle());
  const { x, y, width, height } = await bar.boundingBox();
  await p.mouse.move(x + (width * (await clock())) / 20, y + height / 2);
  await p.mouse.down();
  await p.mouse.move(x + width * 0.03, y + height / 2, { steps: 5 });
  const back = await clock();
  assert.ok(back < 1.2, `wound back to ${back}`);
  await p.mouse.up();
  await p.waitForFunction(([f, t]) => f.piece.stage.R.clock > t + 0.1, [await el.elementHandle(), back]);
  await done(p);
});
test("the playground's toolbar fits at all widths", { skip }, async () => {
  const p = await open("/play/#bus");
  await p.waitForFunction(() => window.exhibit?.stage.program);
  for (const width of [1600, 1440, 1280, 1131, 1080, 1000, 901, 900, 700, 390, 340]) {
    await p.setViewportSize({ width, height: 760 });
    const out = await p.evaluate(() => [...document.querySelectorAll(".tools > *")].filter((e) => e.offsetWidth && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map((e) => e.textContent.trim().slice(0, 20)));
    assert.deepEqual(out, [], `at ${width}`);
  }
  await done(p);
});
test("while somebody types on a phone, the picture and the code are above the keyboard", { skip }, async () => {
  const p = await open("/play/#wall/spin", { ...PHONE, viewport: { width: 390, height: 800 } });
  await p.waitForFunction(() => window.exhibit?.stage.program);
  // This browser has no keyboard on its screen, so the test covers a part of the page as one would.
  const cover = (h, top = 0) =>
    p.evaluate(([h, top]) => {
      for (const [k, v] of [["height", h], ["offsetTop", top]]) Object.defineProperty(visualViewport, k, { get: () => v, configurable: true });
      visualViewport.dispatchEvent(new Event("resize"));
    }, [h, top]);
  const places = () => p.evaluate(() => ["canvas", ".desk", ".tools"].map((s) => (({ top, bottom }) => [Math.round(top), Math.round(bottom)])(document.querySelector(".studio " + s).getBoundingClientRect())));
  const before = await places();
  await cover(500, 40);
  assert.deepEqual(await places(), before, "the bar of the browser changes nothing");
  await p.evaluate(() => window.exhibit.code.box.focus());
  await cover(500, 40);
  const [canvas, desk] = await places();
  assert.ok(canvas[0] === 40 && canvas[1] > 180 && desk[0] >= canvas[1] && desk[1] <= 540, `${canvas} ${desk}`);
  // Completions stay above the keyboard too.
  await p.evaluate(() => window.exhibit.load("a = 1\n".repeat(9).replace(/a/g, (_, i) => "abcdefghi"[i / 6]) + "x = 3"));
  await p.evaluate(() => (window.exhibit.code.box.focus(), window.exhibit.code.box.setSelectionRange(54, 59)));
  await p.keyboard.type("sq");
  await p.waitForFunction(() => !document.querySelector(".offers").hidden);
  const list = await p.evaluate(() => (({ top, bottom }) => [top, bottom])(document.querySelector(".offers").getBoundingClientRect()));
  assert.ok(list[0] >= 40 && list[1] <= 540, `${list}`);
  await p.evaluate(() => document.activeElement.blur());
  await cover(800);
  assert.equal(await p.evaluate(() => !!document.querySelector(".typing")), false);
  await done(p);
});
test("on a phone, a tap shows the tooltip", { skip }, async () => {
  const p = await open("/play/#sunflower", PHONE);
  await p.waitForFunction(() => window.exhibit?.stage.program);
  await p.evaluate(() => document.querySelector(".code").scrollIntoView({ block: "center", behavior: "instant" }));
  await p.waitForTimeout(300);
  await p.touchscreen.tap(...(await spot(p, "polar")));
  await p.waitForFunction(() => /^polar\(r, angle, up\?\)/.test(document.querySelector(".plate")?.innerText));
  assert.ok(await inside(p, ".plate"));
  await done(p);
});
test("colors come out as written", { skip }, async () => {
  const p = await open("/play/#new");
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  for (const [name, hex] of [["#gold", "ffbf2f"], ["#336699", "336699"], ["#coral", null], ["#mint", null], ["#white", "ffffff"]]) {
    await p.evaluate((name) => ((window.exhibit.stage.painted = false), window.exhibit.load(`paint(p => ${name})`)), name);
    await p.waitForFunction(() => window.exhibit.stage.painted);
    await p.waitForTimeout(200);
    const [got, want] = await p.evaluate((name) => {
      const S = window.exhibit.stage, c = S.canvas;
      const d = c.getContext("2d").getImageData(c.width * 0.8, c.height / 2, 1, 1).data;
      const a = S.ask(S.w * 0.8, S.h / 2).result.slice(0, 3).map((v) => Math.round(v * 255));
      S.dismiss();
      return [[...d].slice(0, 3), a];
    }, name);
    assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= 1), `${name} is ${want} and was drawn as ${got}`);
    if (hex && name !== "#gold") assert.deepEqual(want, hex.match(/../g).map((h) => parseInt(h, 16)));
  }
  await done(p);
});
// Safari and Firefox have no timer queries, and some browsers have no WebGL.
const without = (p, what) =>
  p.addInitScript((what) => {
    const extension = WebGL2RenderingContext.prototype.getExtension;
    if (what === "a timer")
      WebGL2RenderingContext.prototype.getExtension = function (name) {
        return /timer/.test(name) ? null : extension.call(this, name);
      };
    else
      for (const C of [HTMLCanvasElement, OffscreenCanvas]) {
        const context = C.prototype.getContext;
        C.prototype.getContext = function (kind, ...rest) {
          return /webgl/.test(kind) ? null : context.call(this, kind, ...rest);
        };
      }
  }, what);
test("the resolution is the same when the GPU can't be timed", { skip: skip || (!process.env.GPU && "this needs a GPU") }, async () => {
  const p = await open();
  await without(p, "a timer");
  // Frames arrive half as often here, as on a phone in low-power mode.
  await p.addInitScript(() => {
    const next = requestAnimationFrame;
    window.requestAnimationFrame = (f) => next(() => next(f));
  });
  await p.goto(site.url + "/play/#white=" + encodeURIComponent("t = 0..\npaint(p => mix(#navy, #coral, 0.5 + sin(t + 3p.x) / 2))"));
  await p.waitForFunction(() => window.exhibit?.stage.painted);
  await p.waitForTimeout(3000);
  const { sharp, turns } = await p.evaluate(() => {
    const [painting] = window.exhibit.stage.paintings.values();
    return { sharp: painting.sharp, turns: painting.turn };
  });
  assert.ok(turns > 20, `only ${turns} frames`);
  assert.equal(sharp, 1);
  await done(p);
});
test("where the GPU can't be timed, the page doesn't wait for it any more once it knows how fast it is", { skip }, async () => {
  const p = await open();
  await without(p, "a timer");
  // When frames come late, it measures again. Here they come at an even pace, however busy the computer is.
  await p.addInitScript(() => {
    const next = requestAnimationFrame;
    let t = 0;
    window.requestAnimationFrame = (f) => next(() => f((t += 1000 / 60)));
  });
  await p.goto(site.url + "/play/#white=" + encodeURIComponent("t = 0..\npaint(p => mix(#navy, #coral, 0.5 + sin(t + 3p.x) / 2))"));
  await p.waitForFunction(() => window.exhibit?.stage.painted);
  const waits = await p.evaluate(async () => {
    const S = window.exhibit.stage,
      [painting] = S.paintings.values(),
      { g: painter } = painting,
      { clock } = painter,
      all = [0, 0];
    S.step = () => {};
    S.budget = 0.001; // No computer is that fast, so this is also what happens on a slow one.
    painting.ms = null; // It may have been measured already.
    for (let i = 0; i < 90; i++) {
      painter.clock = (work) => (all[i < 60 ? 0 : 1]++, clock.call(painter, work));
      S.R.clock += 1 / 60;
      S.paint(1 / 60);
      await new Promise((r) => setTimeout(r, 31));
    }
    return all;
  });
  assert.ok(waits[0] > 0, "it was measured");
  assert.equal(waits[1], 0);
  await done(p);
});
test("without WebGL the pages work and show a message", { skip }, async () => {
  const p = await open();
  await without(p, "a chip");
  for (const path of pages) {
    await p.goto(site.url + path);
    await p.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 60));
      }
    });
  }
  await p.goto(site.url + "/play/#hole");
  // The message is drawn on the canvas.
  await p.waitForFunction(() => {
    const c = window.exhibit?.stage.canvas;
    return c?.width && c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
  });
  await done(p);
});
test("a syntax error doesn't restart the program", { skip }, async () => {
  const p = await open("/play/#new");
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  const now = () => p.evaluate(() => window.exhibit.stage.R.clock);
  await p.evaluate(() => window.exhibit.load("t = 0..\ncircle(1 + sin(t))"));
  await p.waitForFunction(() => window.exhibit.stage.R.clock > 0.9);
  await p.evaluate(() => window.exhibit.code.set("t = 0..\ncircle(1 + sin(t", { typed: true }));
  await p.waitForTimeout(200);
  await p.evaluate(() => window.exhibit.code.set("t = 0..\ncircle(2 + sin(t))", { typed: true }));
  await p.waitForTimeout(100);
  assert.ok((await now()) > 0.9, `the clock says ${await now()}`);
  await done(p);
});
test("a link contains the whole program", { skip }, async () => {
  const p = await open("/play/#sunflower");
  await drawn(p);
  const src = '-- π, “quotes” & ünïcode\nn = 1..9 by 1\ndot(polar(√k, k * 137.5°)) #coral for k in 1..40n';
  await p.evaluate((s) => window.exhibit.load(s), src);
  await p.click('[data-paint="blue"]');
  await p.click('[data-do="link"]');
  await p.waitForFunction(() => /copied/.test(document.querySelector(".fact").textContent));
  const url = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(url, /\/play\/#blue~/);
  const q = await open();
  await q.goto(url);
  await drawn(q);
  assert.equal(await now(q), src);
  assert.equal(await q.evaluate(() => document.querySelector(".studio").dataset.wall), "blue");
  // The same program as a part of another page
  await p.click('[data-do="html"]');
  await p.waitForFunction(() => /^HTML copied/.test(document.querySelector(".fact").textContent));
  const html = await p.evaluate(() => navigator.clipboard.readText());
  await q.route("**/blog.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><p>A blog post</p>${html}` }));
  await q.goto(site.url + "/blog.html");
  await q.waitForFunction((src) => document.querySelector("figure.exhibit textarea")?.value === src, src);
  await done(q);
  await done(p);
});
test("a saved page works with the network off", { skip }, async () => {
  const p = await open("/play/#sunflower");
  await drawn(p);
  const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-do="save"]')]);
  const q = await open(null, { offline: true });
  const at = join(mkdtempSync(join(tmpdir(), "exhibit-page-")), "page.html");
  await file.saveAs(at);
  await q.goto("file://" + at);
  await q.waitForFunction(() => document.querySelector("canvas")?.width > 300);
  await q.waitForTimeout(500);
  const ink = await q.evaluate(() => {
    const c = document.querySelector("canvas"),
      x = Object.assign(document.createElement("canvas"), { width: 60, height: 60 }).getContext("2d");
    x.drawImage(c, 0, 0, 60, 60);
    return x.getImageData(0, 0, 60, 60).data.filter((v, i) => i % 4 === 3 && v > 20).length;
  });
  assert.ok(ink > 100, `only ${ink} of 3600 spots have anything on them`);
  await done(q);
  await done(p);
});
async function load(p, src) {
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  await p.evaluate((src) => window.exhibit.load(src), src);
  assert.equal(await p.evaluate(() => String(window.exhibit.stage.fault?.message ?? "")), "");
}
test("a saved page has its typefaces and pictures", { skip }, async () => {
  const p = await open("/play/#new");
  await load(p, 'image("card.png", 6).at(0, 2)\n"In a file".font("Fraunces SemiBold").size(1).at(0, -1.4)');
  await p.waitForFunction(() => [...document.fonts].some((f) => f.family === "fraunces-600" && f.status === "loaded") && window.exhibit.stage.photos.get("card.png"));
  const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-do="save"]')]);
  const q = await open(null, { offline: true });
  const at = join(mkdtempSync(join(tmpdir(), "exhibit-page-")), "page.html");
  await file.saveAs(at);
  await q.goto("file://" + at);
  await q.waitForFunction(() => [...document.fonts].some((f) => f.family === "fraunces-600" && f.status === "loaded"));
  await q.waitForTimeout(400);
  const colors = await q.evaluate(() => {
    const c = document.querySelector("canvas"),
      { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    return new Set(Array.from({ length: data.length / 4 }, (_, i) => (data[4 * i + 3] > 250 ? data.slice(4 * i, 4 * i + 3).map((v) => v >> 4).join() : ""))).size;
  });
  assert.ok(colors > 60, `the picture has only ${colors} colors`);
  await done(q);
  await done(p);
});
const PLANETS = "name,radius (km)\nVenus,6052\nEarth,6371\n";
test("a program waits for the files that it reads", { skip }, async () => {
  const p = await open("/language/#file");
  const words = () => p.evaluate(() => window.exhibit?.stage.marks?.filter((m) => m.m === "text").map((m) => m.s) ?? []);
  // In the word list, with a file of the site
  await p.waitForFunction(() => document.querySelector("[data-show] canvas, .show canvas, canvas")?.__stage?.marks?.filter((m) => m.m === "circle").length === 1000);
  await p.goto(site.url + "/play/#new");
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  // While the file is on its way, the last picture stays. If that takes long, the editor says so.
  let arrives;
  const there = new Promise((r) => (arrives = r));
  await p.route("**/planets.csv", async (r) => (await there, r.fulfill({ contentType: "text/csv", body: PLANETS })));
  const src = 'planets = table("planets.csv")\n"{planets.radius}"\nkeep max(planets.radius) == 6371km, "Earth is the largest"';
  await p.evaluate((src) => window.exhibit.load(src), src);
  assert.deepEqual(await p.evaluate(() => [window.exhibit.code.fault, window.exhibit.stage.marks.length > 0]), [null, true]);
  await p.waitForFunction(() => window.exhibit.code.fault);
  assert.equal(await p.evaluate(() => window.exhibit.code.fault.message), "“planets.csv” is still being loaded.");
  arrives();
  await p.waitForFunction(() => window.exhibit.stage.program.src.startsWith("planets"));
  assert.deepEqual(await words(), ["[6052 km, 6371 km]"]);
  await p.waitForFunction(() => window.exhibit.proof?.size === 1);
  assert.deepEqual(await p.evaluate(() => [...window.exhibit.proof.values()].map((r) => r.status)), ["proved"]);
  // The page that it's saved as has the file in it.
  const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-do="save"]')]);
  const q = await open(null, { offline: true }),
    at = join(mkdtempSync(join(tmpdir(), "exhibit-page-")), "page.html");
  await file.saveAs(at);
  await q.goto("file://" + at);
  await q.waitForFunction(() => document.querySelector("canvas")?.__stage?.marks?.some((m) => m.s === "[6052 km, 6371 km]"));
  await done(q);
  // There is no such file.
  await p.route("**/moons.csv", (r) => r.fulfill({ status: 404, body: "" }));
  await p.evaluate((src) => window.exhibit.load(src), src.replace("planets.csv", "moons.csv"));
  await p.waitForFunction(() => window.exhibit.code.fault);
  assert.equal(await p.evaluate(() => window.exhibit.code.fault.message), "There is no file “moons.csv”.");
  assert.deepEqual(p.wrongs.splice(0).filter((w) => !/404/.test(w)), []);
  await done(p);
});
test("a page with exhibit.js and a program that reads a file", { skip }, async () => {
  const p = await open(null);
  await p.route("**/x.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><body><script src="/exhibit.js"></script><script type="text/exhibit">planets = table("data/planets.csv")\nfilm\n  "There are {|planets|} planets."\n    planets.name[2]</script>` }));
  await p.route("**/data/planets.csv", (r) => r.fulfill({ contentType: "text/csv", body: PLANETS }));
  await p.goto(site.url + "/x.html");
  await p.waitForSelector(".teller"); // the controls of a film
  await p.evaluate(() => document.querySelector("canvas").__stage.R.clock = 1.5);
  await p.waitForFunction(() => document.querySelector("canvas").__stage.marks?.some((m) => m.s === "Earth"));
  assert.equal(await p.locator("figure.exhibit > p:not([hidden])").count(), 0);
  await done(p);
});
// Shows a program that has a square frame, and reads its pixels without the outermost ones. read runs in the page.
async function pixels(p, src, read) {
  if (!p.url().includes("/play/")) await p.goto(site.url + "/play/#new");
  await load(p, src);
  return p.evaluate(async (read) => {
    const S = window.exhibit.stage;
    S.playing = false;
    S.R.clock = 0;
    await new Promise((r) => setTimeout(r, 300));
    S.paint(0);
    const side = Math.floor(0.96 * Math.min(S.canvas.width, S.canvas.height)),
      { data } = S.canvas.getContext("2d").getImageData((S.canvas.width - side) >> 1, (S.canvas.height - side) >> 1, side, side);
    return new Function("data", "side", `return (${read})(data, side)`)(data, side);
  }, String(read));
}
// Draws a stage with k pixels in place of one, on a canvas of a size.
const enlarged = (S, { width, height }, k = 1) => {
  Object.assign(S.canvas, { width: k * width, height: k * height });
  S.dpr = k;
  S.stills.clear();
  S.paint(0);
  return S.canvas;
};
// The mean colors of the squares of N pixels of a canvas. Each browser smooths edges in its own way, so single pixels can't be
// compared.
const squares = (canvas, N = 6) => {
  const { width, height } = canvas,
    c = new OffscreenCanvas(width, height).getContext("2d"),
    out = [];
  c.drawImage(canvas, 0, 0);
  const { data } = c.getImageData(0, 0, width, height);
  for (let y = 0; y + N <= height; y += N)
    for (let x = 0; x + N <= width; x += N)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = y; j < y + N; j++) for (let i = x; i < x + N; i++) sum += data[4 * (j * width + i) + c];
        out.push(sum / N ** 2);
      }
  return out;
};
const GROUPS = `frame(100, 100)
paper(#1c2030)
card = { rect(30, 20, 3) #cream; circle(6) #coral; "ab".size(6).at(0, -6) }
card.fade(0.6).at(-25, 25)
card.lift(2).at(25, 25)
{ card; card.at(6, -6) }.lift((1, -2)).fade(0.8).at(-25, -20)
card.clip(circle(9)).at(20, -20)
card.fade(p => 0.5 + p.x / 40).at(35, -30)
circle(4).fade(0.5).blur(2).at(0, 0) #gold`;
test("groups leave no see-through spots on the paper", { skip }, async () => {
  for (const scale of [1, 1.37, 2]) {
    const q = await open(null, { deviceScaleFactor: scale });
    assert.equal(await pixels(q, GROUPS, (data) => data.filter((v, i) => i % 4 === 3 && v < 255).length), 0, `at ${scale} pixels for each point`);
    await done(q);
  }
});
test("groups look the same without filters", { skip }, async () => {
  const small = { viewport: { width: 700, height: 520 } },
    [p, q] = [await open(null, small), await open(null, small)];
  await q.addInitScript(() => delete CanvasRenderingContext2D.prototype.filter);
  const [a, b] = await Promise.all([p, q].map((x) => pixels(x, GROUPS, (data) => [...data])));
  assert.equal(await q.evaluate(() => "filter" in document.createElement("canvas").getContext("2d")), false);
  const off = Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0) / a.length);
  assert.ok(off < 1.5, `the colors differ by ${off.toFixed(2)} of 255`);
  await done(p);
  await done(q);
});
test("a blurred group looks the same when it is drawn smaller", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  await p.evaluate(`window.squares = ${squares}; window.enlarged = ${enlarged}`);
  const [frame, paper, card, ...rest] = GROUPS.split("\n"),
    // Many small shapes that lie on each other show their edges if they are drawn too small.
    small = "{ circle(1.4) #black; circle(1.1) #cream }.at(polar(4 * √k, 137.5° * k)) for k in 1..99",
    group = [frame, paper, card, "{", ...rest, "rect(90, 1).at(0, 3).spin(40°) #gold", small, "}"].join("\n");
  await load(p, group);
  const off = await p.evaluate((group) => {
    const S = window.exhibit.stage,
      side = S.canvas.height, // The page covers the whole canvas.
      wide = 13; // A blur of so many pixels is drawn in full size, and twice and four times as many of them at a half and a quarter.
    Object.assign(S, { playing: false, w: side, h: side });
    const draw = (src, k) => {
      S.load(src);
      return window.enlarged(S, { width: side, height: side }, k);
    };
    // The same blur computed exactly, in rows and then in columns. The paper goes on beyond the edges.
    const c = new OffscreenCanvas(side, side),
      x = c.getContext("2d"),
      far = 4 * wide,
      share = Array.from({ length: 2 * far + 1 }, (_, i) => Math.exp(-((i - far) ** 2) / (2 * wide * wide))),
      all = share.reduce((a, b) => a + b);
    x.drawImage(draw(group, 1), 0, 0);
    const image = x.getImageData(0, 0, side, side);
    let from = Float32Array.from(image.data);
    for (const [next, line] of [[1, side], [side, 1]]) {
      const to = new Float32Array(from.length);
      for (let n = 0; n < side; n++)
        for (let at = 0; at < side; at++)
          for (let c = 0; c < 4; c++) {
            let sum = 0;
            for (let i = at - far; i <= at + far; i++) sum += share[i - at + far] * from[c + (i < 0 || i >= side ? 0 : 4 * (n * line + i * next))];
            to[c + 4 * (n * line + at * next)] = sum / all;
          }
      from = to;
    }
    image.data.set(from);
    x.putImageData(image, 0, 0);
    const exact = window.squares(c);
    return [1, 2, 4].map((k) => window.squares(draw(`${group}.blur(${wide / S.cam.s})`, k), 6 * k).reduce((most, v, i) => Math.max(most, Math.abs(v - exact[i])), 0));
  }, group);
  assert.ok(off.every((v) => v < 6), `colors differ by up to ${off.map((v) => v.toFixed(1)).join(", ")} of 255 at 1, 1/2 and 1/4 of the size`);
  await done(p);
});
test("a blur that is wider than the page doesn't need a canvas that is much larger than the page", { skip }, async () => {
  const p = await open(null);
  await p.addInitScript(() => {
    const { width } = Object.getOwnPropertyDescriptors(HTMLCanvasElement.prototype);
    window.widest = 0;
    Object.defineProperty(HTMLCanvasElement.prototype, "width", { ...width, set(v) { width.set.call(this, v), (window.widest = Math.max(window.widest, v)); } });
  });
  await pixels(p, "frame(100, 100)\n{ circle(300) #navy; rect(40, 500) #gold }.blur(150)", () => null);
  const [widest, width] = await p.evaluate(() => [window.widest, Math.max(window.exhibit.stage.canvas.width, window.exhibit.stage.canvas.height)]);
  assert.ok(widest <= 2 * width, `a canvas of ${widest} pixels for a page of ${width}`);
  await done(p);
});
test("what stands still looks the same when it is copied from an image", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  // Cards below and above a ball that moves, letters, a dashed circle, and a color that is computed for each point
  await load(p, `${GROUPS}
circle(3).at(-40 + 20(0..), 5) #red
card.lift(1).at(5, -38)
"Still".size(9).at(0, 42) #cream
circle(20).outline.dashed(3, 2).at(-10, -10) #gold
rect(30, 8).at(20, 2).fill(p => mix(#teal, #violet, p.x / 15))`);
  const { images, off } = await p.evaluate(() => {
    const S = window.exhibit.stage,
      // Chromium draws a canvas in another way after its pixels have been read, so those of a copy are read.
      read = () => {
        const x = new OffscreenCanvas(S.canvas.width, S.canvas.height).getContext("2d");
        x.drawImage(S.canvas, 0, 0);
        return x.getImageData(0, 0, S.canvas.width, S.canvas.height).data;
      };
    S.playing = false;
    for (let i = 0; i <= 45; i++) (S.R.clock = i / 60), S.paint(1 / 60);
    const a = read(),
      images = S.stills.images.size;
    S.stills.clear();
    S.paint(0);
    const b = read();
    return { images, off: a.filter((v, i) => Math.abs(v - b[i]) > 8).length };
  });
  // There can be one below the ball and one above it. How many are worth it depends on how fast this computer copies them.
  assert.ok(images > 0, "nothing was drawn as an image");
  // A browser can smooth the corner of a shape in another way on another canvas, which is a few numbers.
  assert.ok(off < 24, `${off} numbers differ by more than 8 of 255`);
  await done(p);
});
test("while one scene changes into the next, both keep the colors of their paper", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  // Two shapes that are pale together, in the color of the writing
  await load(p, `frame(100, 100)
paper(#ffffff, #000000)
pair(x) = { circle(9); circle(5) }.fade(0.5).at(x, 20)
wipe(old, new, k) = { old; new.clip(rect(50, 100).at(-25, 0)) }
film {
  scene "One" { paper(#000000, #ffffff); "One two three." pair(25) }
  scene "Two" by wipe { paper(#ffffff, #000000); "Four five six." pair(-25) }
}`);
  const colors = await p.evaluate(() => {
    const S = window.exhibit.stage;
    S.playing = false;
    S.R.clock = 0;
    S.paint(0);
    const { start } = S.program.film.plan.shots[1];
    // Both are drawn again in each frame, and a little later both come from images.
    return [0.05, 0.35].map((later) => {
      for (let i = 0; i < 12; i++) (S.R.clock = start + later + i / 100), S.paint(1 / 60);
      const x = new OffscreenCanvas(100, 100).getContext("2d");
      x.drawImage(S.canvas, 0, 0, 100, 100);
      return [75, 25].map((at) => x.getImageData(at, 30, 1, 1).data[0]);
    });
  });
  for (const pair of colors) for (const v of pair) assert.ok(Math.abs(v - 128) < 12, `the shapes are ${colors.join(" and ")} instead of gray`);
  await done(p);
});
// Every kind of shape that the shader for crowds draws: lines with corners, closed ones, dashes, lines that run back or cross themselves,
// discs, circles, balls, shapes with holes, shapes that touch, solids whose faces meet, shapes beyond the edge, and groups that are
// pale, cut off or soft
const CROWD = `frame(100, 100)
paper(#cream)
for k in 0..20 {
  path([(0, 0), (3, 0), (1, 3), (3, 3)]).pen(1.1).at(-46 + 4.5k, 42).fade(0.5) #blue
  rect(3, 3, 1).outline.pen(0.2 + 0.05k).at(-45 + 4.5k, 36.5) #violet
  path([(0, 0), (3, 0), (0, 0), (0, 3), (3, 3), (0, 0)]).pen(0.9).at(-46 + 4.5k, 29).fade(0.5) #red
  path([(0, 0), (3, 0), (3, 3)]).pen(0.8).dashed(1.4, 0.9).at(-46 + 4.5k, 23) #navy
  circle(0.3 + 0.1k).at(-45 + 4.5k, 18) #teal
  circle(1.6).outline.pen(0.2 + 0.06k).at(-45 + 4.5k, 12) #coral
  svg("M-2 -2H2V2H-2Z M-1 -1V1H1V-1Z").at(-45 + 4.5k, 6.5).fade(0.2 + 0.04k) #leaf
  rect(4, 9).spin(20° * k).at(-50, -14).fade(0.9) #gold
  polygon([(0, 0), (4, 0), (0, 3)]).at(-46 + 4.5k, -45) #navy
  polygon([(4, 0), (4, 3), (0, 3)]).at(-46 + 4.5k, -45) #navy
  polygon([(0, 0), (4, 0), (0, 3)]).at(-46 + 4.5k, 46.5).fade(0.7) #black
  polygon([(4, 0), (4, 3), (0, 3)]).at(-46 + 4.5k, 46.5) #slate
}
{ circle(2.4).at(-45 + 4.5k, 0.5) #rose for k in 0..20 }.fade(0.5)
{ rect(3, 3).at(-45 + 4.5k, -5.5) #plum for k in 0..20 }.blur(0.6)
band(y) = { rect(1.5, 0.6).at(-39 + 2.5k, y) #navy for k in 0..30 }.clip(rect(80, 0.6).at(0, y))
band(-9); band(-11.05); band(-13.1)
{ ball(0.6 + 0.07k).at(-45 + 4.5k, 0, 0) #orange for k in 0..20 }.seen((from: (0, -60, 60), to: (0, 35, 0)))
{ rect(0.3, 0.3).raised(9).at(-40 + 0.3k, 3 * chance(k), 0) #white for k in 0..250 }.seen((from: (-45, -60, 50), to: (0, 50, 0)))`;
test("the shader for crowds of shapes is as exact as the canvas", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  await p.evaluate(`window.squares = ${squares}; window.enlarged = ${enlarged}`);
  await load(p, CROWD);
  const r = await p.evaluate(async () => {
    const S = window.exhibit.stage,
      { width, height } = S.canvas,
      draw = (crowded, k) => {
        S.crowded = crowded;
        return window.squares(window.enlarged(S, { width, height }, k), 6 * (k ?? 1));
      };
    S.playing = false;
    draw(true); // compiles the shaders
    for (let i = 0; i < 100 && !S.crowds.programs.every((p) => S.crowds.gpu.ready(p)); i++) await new Promise((r) => setTimeout(r, 50));
    S.crowds.from = 0;
    const exact = draw(false, 3),
      off = (squares) => squares.map((v, i) => Math.abs(v - exact[i])),
      [canvas, shader] = [false, true].map((crowded) => off(draw(crowded)));
    return {
      shapes: S.crowds.shapes.n / 14,
      edges: S.crowds.edges.n / 5,
      parts: S.crowds.parts.n / 14,
      worse: Math.max(...shader.map((v, i) => v - canvas[i])),
      mean: [canvas, shader].map((v) => v.reduce((a, b) => a + b) / v.length),
    };
  });
  assert.ok(r.shapes > 400 && r.edges > 400 && r.parts > 100, `the shader drew ${r.shapes} shapes, ${r.edges} edges and ${r.parts} parts of lines`);
  assert.ok(r.mean[1] <= r.mean[0] && r.worse < 6, `the squares differ by ${r.mean[1].toFixed(2)} of 255 (the canvas: ${r.mean[0].toFixed(2)}), and one by ${r.worse.toFixed(1)} more`);
  await done(p);
});
test("an error while something is drawn costs one frame", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  await load(p, `${GROUPS}
circle(3).at(-40 + 20(0..), 5) #red
"Still".size(9).at(0, 42) #cream`);
  const off = await p.evaluate(() => {
    const S = window.exhibit.stage,
      C = CanvasRenderingContext2D.prototype,
      { fill } = C,
      read = () => {
        const x = new OffscreenCanvas(S.canvas.width, S.canvas.height).getContext("2d");
        x.drawImage(S.canvas, 0, 0);
        return x.getImageData(0, 0, S.canvas.width, S.canvas.height).data;
      },
      go = (from, to) => {
        for (let i = from; i <= to; i++) (S.R.clock = i / 60), S.paint(1 / 60);
        return read();
      };
    S.playing = false;
    const a = go(0, 9);
    S.stills.clear();
    // The seventh shape of a frame is in a group.
    let n = 0;
    C.fill = function (...x) {
      if (++n === 7) throw new Error("This is a test.");
      fill.apply(this, x);
    };
    go(0, 0);
    C.fill = fill;
    const b = go(1, 9);
    return [n, a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0)];
  });
  assert.ok(off[0] >= 7 && off[1] < 9, `${off}`);
  assert.deepEqual(p.wrongs.splice(0).filter((x) => !x.includes("This is a test.")), []);
  await done(p);
});
test("an open shutter leaves the light of the last moments on its film", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  // A white bar that moves by one unit in each frame. Each point is lit for the part of a frame in which the bar covers it.
  await load(p, "frame(100, 100)\npaper(#000000, #ffffff)\nrect(10, 100).at(-40 + 60(0..), 0).shutter(0.2s)");
  const { off, films } = await p.evaluate(() => {
    const S = window.exhibit.stage,
      x = new OffscreenCanvas(S.canvas.width, S.canvas.height).getContext("2d");
    S.playing = false;
    for (let i = 0; i <= 60; i++) (S.R.clock = i / 60), S.paint(1 / 60);
    x.drawImage(S.canvas, 0, 0);
    // How much of its light a moment leaves in each frame
    const q = Math.exp(-2 / 60 / 0.2),
      off = Array.from({ length: 96 }, (_, i) => {
        const at = i + 2.5,
          lit = (age) => Math.max(0, Math.min(1, 75 - age - at) - Math.max(0, 65 - age - at)),
          light = Array.from({ length: 61 }, (_, age) => (1 - q) * q ** age * lit(age)).reduce((a, b) => a + b);
        return Math.abs(x.getImageData(Math.floor(S.dpr * (S.cam.x + S.cam.s * (at - 50))), Math.floor(S.dpr * S.cam.y), 1, 1).data[0] - 255 * light);
      });
    return { off, films: S.shutters.films.size };
  });
  // The way of a frame is drawn in steps of up to two pixels, so the edges of the light can be one pixel off.
  assert.ok(Math.max(...off) < 8, `the light differs by ${off.map((v) => v.toFixed(1)).join(" ")} of 255`);
  assert.equal(films, 1);
  // The way of a slow one is too short for a step.
  for (const v of [1, 3, 6, 10, 15, 25]) {
    await load(p, `frame(100, 100)\nrect(10, 100).at(-40 + ${v}(0..), 0).shutter(0.2s)`);
    await p.evaluate(() => { const S = window.exhibit.stage; S.playing = false; for (let i = 0; i <= 5; i++) (S.R.clock = i / 60), S.paint(1 / 60); });
  }
  // A film that isn't needed any more is given back.
  await load(p, "circle(1)");
  assert.equal(await p.evaluate(() => (window.exhibit.stage.paint(0), window.exhibit.stage.paint(0), window.exhibit.stage.shutters.films.size)), 0);
  await done(p);
});
test("an image without smoothing keeps the colors of its pixels", { skip }, async () => {
  const p = await open("");
  // 16 by 16 pixels that are black and white by turns
  const turns = png(16, 16, Uint8Array.from({ length: 768 }, (_, i) => 255 * ((Math.floor(i / 3) + Math.floor(i / 48)) % 2)));
  await p.route("**/turns.png", (r) => r.fulfill({ body: turns, contentType: "image/png" }));
  await p.goto(site.url + "/play/");
  // The image is drawn on the left, and read by a fill on the right. The fill doesn't know that a unit of the image is
  // much larger on the screen, so it would read a smaller copy.
  await load(p, `frame(4000, 2000)
turns = image("/turns.png", 16).pixelated
turns.scale(100).at(-1000, 0)
rect(1600, 1600).fill(q => sample(turns, q / 100)).at(1000, 0)`);
  await p.waitForFunction(() => window.exhibit.stage.photos?.get("/turns.png") && window.exhibit.stage.materials?.images.size);
  await p.waitForTimeout(300);
  const wrong = await p.evaluate(() => {
    const { canvas, cam, dpr } = window.exhibit.stage,
      x = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d"),
      bad = [];
    x.drawImage(canvas, 0, 0);
    for (const side of [-1000, 1000])
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 16; j++)
          for (const d of [-0.35, 0, 0.35]) {
            const [u, v] = [side + 100 * (i - 7.5 + d), 100 * (7.5 - j + d)],
              [c] = x.getImageData(Math.floor(dpr * (cam.x + cam.s * u)), Math.floor(dpr * (cam.y - cam.s * v)), 1, 1).data;
            if (Math.abs(c - 255 * ((i + j) % 2)) > 1) bad.push([side, i, j, d, c].join(" "));
          }
    return bad;
  });
  assert.deepEqual(wrong, []);
  await done(p);
});
test("a shader with a loop is ready soon without a graphics chip", { skip }, async () => {
  const p = await open("/play/#new"),
    // Chromium's own renderer needed more than 20 seconds for these 16 remainders, because the function for them had several ways out.
    shown = load(p, `level(k) = k mod 11 mod 7 mod 5 mod 3
rect(10, 4).fill(p => mix(#red, #white, min(|p.y - level(k) + level(k + 1) - level(k + 2) + level(k + 3)| for k in 1..40)))`)
      .then(() => p.waitForFunction(() => window.exhibit.stage.materials?.images.size))
      .then(() => true),
    late = new Promise((done) => setTimeout(done, 15000, false).unref());
  assert.ok(await Promise.race([shown, late]), "The picture should be there after 15 seconds.");
  await done(p);
});
test("fills that are out of use give their memory back", { skip }, async () => {
  const p = await open("");
  await p.addInitScript(() => {
    // All canvases of the page, whether or not the garbage has been collected
    const make = document.createElement.bind(document);
    window.made = [];
    document.createElement = (name, how) => {
      const el = make(name, how);
      if (name === "canvas") window.made.push(el);
      return el;
    };
  });
  await p.goto(site.url + "/play/");
  // The first square has another size in each frame, and the second one reads a picture that changes in each frame.
  await load(p, "a = 1..6 in 9s\nb = 0..1 in 9s\nring = circle(2).at(b, 0) #red\nsquare(a).fill(p => mix(#red, #blue, p.x / a)).at(-3.5, 0)\nsquare(5).fill(p => sample(ring, p)).at(3.5, 0)");
  await p.waitForFunction(() => window.exhibit.stage.materials?.images.size);
  const [pixels, page, count] = await p.evaluate(async () => {
    const { stage } = window.exhibit,
      from = window.made.length;
    for (let i = 0; i < 200; i++) {
      stage.R.clock += 1 / 60;
      stage.paint(1 / 60);
      if (i % 20 === 0) await new Promise(requestAnimationFrame);
    }
    return [window.made.reduce((sum, c) => sum + c.width * c.height, 0), stage.canvas.width * stage.canvas.height, window.made.length - from];
  });
  assert.ok(count > 100, `only ${count} canvases were made`);
  assert.ok(pixels < 10 * page, `the canvases have ${(pixels / page).toFixed(1)} times as many pixels as the picture`);
  await done(p);
});
test("the shader of a painting is compiled before the picture comes into view", { skip }, async () => {
  const p = await open("/", {});
  const r = await p.evaluate(async () => {
    const el = document.querySelector('[data-piece="zoom"]'),
      canvas = el.querySelector("canvas");
    scrollTo({ top: canvas.getBoundingClientRect().top + scrollY - innerHeight - 400, behavior: "instant" });
    const until = async (f) => {
      for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 20));
      return !!f();
    };
    const made = await until(() => el.piece?.stage.program),
      { stage } = el.piece;
    return { made, ready: await until(() => [...stage.paintings.values()].some((x) => x.ready())), awake: stage.awake, painted: !!stage.painted };
  });
  assert.deepEqual(r, { made: true, ready: true, awake: false, painted: false });
  await done(p);
});
test("a shader with two lists, and one in a program with many numbers", { skip }, async () => {
  const p = await open(null);
  const near = (got, want) => assert.ok(want.every((v, i) => Math.abs(v - got[i]) < 3), `${got} instead of ${want}`),
    middle = (data, side) => [...data.slice(4 * (side >> 1) * (side + 1)).slice(0, 4)];
  near(await pixels(p, "frame(100, 100)\na = [1, 0]\nb = [0, 1]\nrect(90, 90).fill(p => rgb(a[1], b[1], 0))", middle), [255, 0, 0, 255]);
  const many = Array.from({ length: 1300 }, (_, i) => `x${i} = ${i}.5`).join("\n");
  near(await pixels(p, `frame(100, 100)\n${many}\nrect(90, 90).fill(p => rgb(x1299 / 1299.5, x3 / 7, 0))\ndot((x1 + x2, 0)).fade(0)`, middle), [255, 128, 0, 255]);
  await done(p);
});
test("a fill that changes gets the resolution that the GPU manages", { skip }, async () => {
  const p = await open("/play/#new");
  await load(p, "frame(100, 100)\nt = 0..\nrect(100, 100).fill(p => if |p| < 40 + 5 * sin(t) then #coral else #navy)");
  await p.waitForFunction(() => window.exhibit.stage.materials?.images.size);
  const [quick, slow, still] = await p.evaluate(() => {
    const S = window.exhibit.stage,
      M = S.materials,
      [fill] = M.paintings.values(),
      points = () => Math.max(...[...M.images.values()].filter((x) => x.at === M.frame).map((x) => x.points)),
      // Plays 30 frames with a GPU that needs so many milliseconds for the picture in full.
      play = (ms) => {
        Object.defineProperty(fill, "ms", { configurable: true, get: () => ({ avg: ms * fill.share ** 2, n: 9 }), set() {} });
        for (let i = 0; i < 30; i++) (S.R.clock += 1 / 60), S.paint(1 / 60);
        return points();
      };
    S.step = () => {};
    Object.assign(M.painter, { slow: false, rate: 1e-6 });
    fill.main.still = null;
    const moving = [play(1), play(40)];
    S.paint(0, true);
    return [...moving, points()];
  });
  assert.ok(slow < 0.3 * quick && slow > 0.05 * quick, `${slow} points instead of ${quick}`);
  assert.equal(still, quick, "When it stops, it is drawn in full.");
  await done(p);
});
test("fills look the same while they change as in a still picture", { skip }, async () => {
  const p = await open("");
  await p.goto(site.url + "/play/#new");
  await p.evaluate(`window.squares = ${squares}`);
  await load(p, `frame(100, 100)
paper(#1c2030)
t = 0s..
stripes(p) = if (p.x + p.y + 9t / 1s) mod 8 < 4 then #coral else #cream
waves(p) = mix(#navy, #gold, 0.5 + 0.5 * sin(p.x / 5 + 2t / 1s))
circle(15).fill(stripes).at(-32, 32)
rect(30, 20, 4).fill(stripes).spin(25°).at(3, 30)
circle(14).fade(p => 0.5 + 0.5 * sin(p.y + 3t / 1s)).at(34, 30) #leaf
rect(400, 12).fill(waves).at(100, 5)
{ circle(12).fill(stripes); rect(24, 6).fill(waves) }.blur(1.5).at(-32, -25)
{ rect(40, 40).fill(stripes).spin(t / 1s) }.clip(circle(14)).at(2, -25)
{ rect(20, 20).fill(waves); circle(6).fill(stripes) }.scale(1 + 0.3 * sin(t / 1s)).fade(0.7).at(34, -25)`);
  const [direct, off] = await p.evaluate(() => {
    const S = window.exhibit.stage;
    S.step = () => {};
    const at = (t, eager) => {
      S.eager = eager;
      S.R.clock = t;
      S.paint(1 / 60);
      S.materials.least = () => 1; // all points, also without a graphics chip
      return S.canvas;
    };
    at(0, true);
    for (let i = 0; i < 12; i++) at(1 + i / 60, false);
    const playing = window.squares(S.canvas),
      direct = [...S.materials.places.values()].filter((x) => x.direct).length,
      still = window.squares(at(1 + 11 / 60, true));
    return [direct, playing.reduce((sum, v, i) => sum + Math.abs(v - still[i]), 0) / still.length];
  });
  assert.equal(direct, 9, "Each of them has a picture with the pixels of the canvas.");
  // If they were shifted by a pixel, it would be 0.6.
  assert.ok(off < 0.4, `the colors differ by ${off.toFixed(2)} of 255 on average`);
  await done(p);
});
test("the browser can take the GPU away for a moment", { skip }, async () => {
  const p = await open("/play/#new");
  await p.evaluate(`window.squares = ${squares}`);
  await load(p, "frame(100, 100)\nt = 0..\nrect(80, 60).fill(p => if |p| < 20 + 9 * sin(t) then #coral else #navy).at(0, 15)\ncircle(8).at(0, -30) #gold");
  const [stays, waits, back, plain] = await p.evaluate(async () => {
    const S = window.exhibit.stage,
      chip = () => S.materials.painter,
      heard = (name) => new Promise((r) => chip().canvas.addEventListener(name, () => requestAnimationFrame(r))),
      // Draws some frames up to this time, and gives the colors of the picture.
      at = (t) => {
        for (let i = 9; i >= 0; i--) (S.R.clock = t - i / 60), S.paint(1 / 60);
        return window.squares(S.canvas);
      },
      off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    window.stayed = true;
    S.step = () => {};
    const [early, late] = [at(1), at(2)],
      lose = chip().gl.getExtension("WEBGL_lose_context"),
      [lost, restored] = ["webglcontextlost", "webglcontextrestored"].map(heard);
    lose.loseContext();
    const out = [off(at(1), late), S.late];
    await lost;
    lose.restoreContext();
    await restored;
    while (!S.materials || S.late) S.paint(0), await new Promise(requestAnimationFrame);
    out.push(off(at(1), early));
    // If it doesn't come back, the picture goes on without these colors.
    chip().gl.getExtension("WEBGL_lose_context").loseContext();
    at(1);
    chip().since -= 1e4;
    at(1);
    // The middle of the shape, and a place near its edge
    const [a, b] = [[0.5, 0.35], [0.2, 0.15]].map(([x, y]) => [...S.ctx.getImageData(x * S.canvas.width, y * S.canvas.height, 1, 1).data].join());
    return [...out, [S.late, a === b]];
  });
  assert.equal(stays, 0, "The last picture stays.");
  assert.ok(waits, "The stage says that it waits.");
  assert.ok(back < 3, `After that, it looks the same as before (the colors differ by ${back} of 255).`);
  assert.deepEqual(plain, [false, true], "After a few seconds, the shape has a plain color.");
  assert.ok(await p.evaluate(() => window.stayed), "The page hasn't been loaded again.");
  await done(p);
});
test("a picture at rest is drawn again when its canvases have been emptied", { skip }, async () => {
  const p = await open("");
  await p.addInitScript(() => {
    const make = document.createElement;
    window.canvases = [];
    document.createElement = function (...a) {
      const x = make.apply(this, a);
      if (x instanceof HTMLCanvasElement) window.canvases.push(x);
      return x;
    };
  });
  await p.goto(site.url + "/play/#new");
  await p.evaluate(`window.squares = ${squares}`);
  await load(p, `frame(100, 100)
paper(#1c2030)
rect(30, 30).fill(p => if (p.x + p.y) mod 8 < 4 then #coral else #cream).at(-30, 30)
{ rect(20, 20) #gold; circle(8) #navy }.blur(0.5).at(20, 30)
{ square(20) #coral }.spin(20 * sin(0..)).shutter(0.1s).at(20, -20)
circle(3).at(-45 + 5i, -35) #leaf for i in 0..18`);
  const [before, empty, after] = await p.evaluate(async () => {
    const S = window.exhibit.stage;
    S.playing = false;
    S.R.clock = 1;
    for (let i = 0; i < 20; i++) S.paint(0), await new Promise(requestAnimationFrame);
    const before = window.squares(S.canvas);
    for (const c of [S.canvas, ...window.canvases]) c.width = c.width;
    const empty = window.squares(S.canvas);
    S.canvas.dispatchEvent(new Event("contextrestored"));
    for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
    return [before, empty, window.squares(S.canvas)];
  });
  assert.notDeepEqual(empty, before);
  const most = Math.max(...after.map((v, i) => Math.abs(v - before[i])));
  assert.ok(most < 3, `the colors differ by ${most} of 255`);
  await done(p);
});
test("a function can read a picture that it has made itself", { skip }, async () => {
  const p = await open("/play/#new"),
    warnings = [];
  p.on("console", (m) => m.type() === "warning" && /GL_|INVALID/.test(m.text()) && warnings.push(m.text()));
  // On the left, two functions that do the same take turns. On the right, one function reads its own picture.
  await load(p, `frame(400, 200)
soft(picture, r) = rect(180, 180).fill(p => mix(sample(picture, p + (r, 0)), sample(picture, p - (r, 0)), 0.5))
same(picture, r) = rect(180, 180).fill(p => mix(sample(picture, p - (r, 0)), sample(picture, p + (r, 0)), 0.5))
stripes = rect(180, 180).fill(p => if p.x mod 40 < 20 then #1144cc else #ffffff)
dots = rect(120, 120).fill(p => if |(p.x mod 40 - 20, p.y mod 40 - 20)| < 12 then #cc3311 else #ffffff)
soft(stripes, 3).at(0, 300)
soft(same(dots, 3), 6).at(-100, 0)
soft(soft(dots, 3), 6).at(100, 0)`);
  await p.waitForTimeout(400);
  const [most, painted] = await p.evaluate(() => {
    const { canvas } = window.exhibit.stage, c = document.createElement("canvas");
    (c.width = canvas.width), (c.height = canvas.height);
    const to = c.getContext("2d");
    to.drawImage(canvas, 0, 0);
    // The picture is twice as wide as it is high, and it fills the width or the height of the canvas.
    const s = Math.min(c.width / 400, c.height / 200), read = (x) => to.getImageData(Math.round(c.width / 2 + (x - 75) * s), Math.round(c.height / 2 - 75 * s), Math.round(150 * s), Math.round(150 * s)).data;
    const [a, b] = [read(-100), read(100)];
    let most = 0, painted = 0;
    for (let i = 0; i < a.length; i += 4) (most = Math.max(most, Math.abs(a[i + 1] - b[i + 1]))), a[i + 1] < 200 && painted++;
    return [most, painted / (a.length / 4)];
  });
  assert.ok(painted > 0.05, `${painted} of the square has dots`);
  assert.ok(most <= 60, `the squares differ by ${most}`);
  assert.deepEqual(warnings, []);
  await done(p);
});
test("a fill is computed once while its shape slides, and a photo is sent to the GPU once", { skip }, async () => {
  const p = await open(null);
  await p.addInitScript(() => {
    window.sent = 0;
    const send = WebGL2RenderingContext.prototype.texImage2D;
    WebGL2RenderingContext.prototype.texImage2D = function (...a) {
      if (a.length === 6) window.sent++;
      return send.apply(this, a);
    };
  });
  await p.goto(site.url + "/play/#new");
  // The two photos are read by the same function, and the second shape grows.
  await load(p, `frame(100, 100)
t = 0s..
look(photo) = rect(60, 30).fill(p => sample(photo, p))
a = image("/card.png", 60); b = image("/jump.png", 60)
look(a).at(3 * sin(t / 1s) - 0.1, 25).scale(0.94)
look(b).at(0, -25).scale(0.9 + 0.1 * sin(t / 1s))`);
  await p.waitForFunction(() => window.exhibit?.stage.materials?.images.size >= 2 && window.sent >= 2);
  await p.waitForTimeout(500);
  const [computed, sent] = await p.evaluate(async () => {
    const S = window.exhibit.stage, M = S.materials, copy = M.copy;
    S.playing = false;
    let made = 0;
    const play = async (from, to) => {
      for (let t = from; t < to; t += 1 / 60) (S.R.clock = t), S.paint(1 / 60), await new Promise((r) => requestAnimationFrame(r));
    };
    await play(0.8, 1);
    M.copy = (...x) => (made++, copy.apply(M, x));
    const before = window.sent;
    await play(1, 1.9);
    return [made, window.sent - before];
  });
  // The one that grows is computed at a few sizes.
  assert.ok(computed <= 3, `${computed} fills were computed`);
  assert.equal(sent, 0);
  await done(p);
});
test("fills that change at the same time are copied from the GPU together, and the canvas needs one pattern for all", { skip }, async () => {
  const p = await open("/play/#new");
  // Each square has its own shade of gray, which changes in each frame, and its own size.
  await load(p, `frame(200, 40)
t = 0s..
square(5 + k / 8).fill(p => mix(#black, #white, (k + 0.4 * sin(t / 1s + p.x)) / 21)).at(10k - 105, 0) for k in 1..20`);
  await p.waitForFunction(() => window.exhibit.stage.materials?.images.size);
  const [copies, patterns, grays] = await p.evaluate(async () => {
    const S = window.exhibit.stage,
      M = S.materials,
      copy = M.copy,
      { prototype } = CanvasRenderingContext2D,
      pattern = prototype.createPattern;
    let n = 0,
      made = 0;
    S.step = () => {};
    M.copy = (...x) => (n++, copy.apply(M, x));
    // For a pattern, a browser copies the whole image.
    prototype.createPattern = function (...x) {
      made++;
      return pattern.apply(this, x);
    };
    for (let i = 0; i < 20; i++) {
      S.R.clock += 1 / 60;
      S.paint(1 / 60);
      if (i % 5 === 0) await new Promise(requestAnimationFrame);
    }
    const c = Object.assign(new OffscreenCanvas(S.canvas.width, S.canvas.height).getContext("2d"), { globalCompositeOperation: "copy" });
    c.drawImage(S.canvas, 0, 0);
    return [n, made, Array.from({ length: 20 }, (_, i) => c.getImageData(...S.cam.to([10 * i - 95, 0]).map((v) => Math.round(v * S.dpr)), 1, 1).data[0])];
  });
  assert.ok(copies <= 22, `${copies} copies in 20 frames`);
  assert.ok(patterns <= 22, `${patterns} patterns in 20 frames`);
  assert.ok(grays.every((v, i) => !i || v > grays[i - 1]), `the squares have the shades ${grays}`);
  await done(p);
});
test("record a video", { skip }, async () => {
  const p = await open("/play/#laws/ball");
  await drawn(p);
  await p.click('[data-do="film"]');
  await p.waitForTimeout(1500);
  const [file] = await Promise.all([p.waitForEvent("download"), p.click('[data-do="film"]')]);
  assert.match(file.suggestedFilename(), /\.(mp4|webm)$/);
  assert.ok(readFileSync(await file.path()).length > 5000);
  await done(p);
});
test("a question from the home page becomes a program", { skip }, async () => {
  const p = await open("/");
  await p.fill("[data-own] textarea", "Why do cats land on their feet?");
  await p.press("[data-own] textarea", "Enter");
  await p.waitForURL(/\/play\//);
  await drawn(p);
  assert.match(await now(p), /^-- Why do cats land on their feet\?\n/);
  await done(p);
});
test("copy", { skip }, async () => {
  const p = await open("/");
  const n = await p.locator(".copy").count();
  assert.ok(n > 0);
  for (let k = 0; k < n; k++) {
    await p.locator(".copy").nth(k).click();
    const text = await p.evaluate(() => navigator.clipboard.readText());
    assert.ok(text.trim().length > 8);
    assert.doesNotMatch(text, /src="\//);
  }
  await done(p);
});
test("a link to a program with an error, and the button that corrects it", { skip }, async () => {
  const { linkTo } = await import("../src/site/link.js");
  const p = await open(await linkTo('labl = 3\ncircel(labl)\n"{lable}"', "blue"));
  const better = p.locator(".fault button");
  await better.waitFor();
  assert.equal(await p.locator(".time").isVisible(), false, "there is no time without a program");
  // The whole note is readable at all sizes of the code.
  const [note, desk] = await p.evaluate(() => [".fault", ".desk"].map((s) => document.querySelector(s).getBoundingClientRect().right));
  assert.ok(note <= desk + 1, `the note ends at ${note} and is cut off at ${desk}`);
  assert.match(await better.textContent(), /circle/);
  await better.click();
  await p.waitForFunction(() => /lable/.test(document.querySelector(".fault")?.textContent));
  // Names from the program come before the library.
  assert.match(await better.textContent(), /“labl”/);
  await better.click();
  await p.waitForFunction(() => window.exhibit.stage.program && !window.exhibit.stage.fault);
  assert.equal(await p.locator(".desk textarea").inputValue(), 'labl = 3\ncircle(labl)\n"{labl}"');
  await done(p);
});
test("the second font is loaded only when a program needs it", { skip }, async () => {
  const { linkTo } = await import("../src/site/link.js");
  const p = await open(null);
  const got = [];
  p.on("request", (r) => /woff2/.test(r.url()) && got.push(/([\w-]+)\.woff2/.exec(r.url())[1]));
  await p.goto(site.url + (await linkTo('"plain"', "white")));
  await p.waitForFunction(() => window.exhibit?.stage.program);
  await p.waitForTimeout(400);
  assert.deepEqual(got.sort(), ["exhibit-mono", "exhibit-sans"]);
  await p.evaluate(() => window.exhibit.load('"θ and Я"'));
  await p.waitForFunction(() => [...document.fonts].some((f) => f.status === "loaded" && /3b/i.test(f.unicodeRange) && /Sans/.test(f.family)));
  await p.waitForTimeout(200);
  assert.ok(got.includes("more-500"), "the letters came");
  // The main font is still used beside them.
  const wide = await p.evaluate(() => {
    const x = document.createElement("canvas").getContext("2d");
    return ['500 100px "Exhibit Sans"', "500 100px Arial, sans-serif"].map((f) => ((x.font = f), x.measureText("Exhibit").width));
  });
  assert.notEqual(wide[0], wide[1]);
  await done(p);
});
test("the six wrong programs can be corrected", { skip }, async () => {
  const p = await open("/");
  for (const el of await p.locator(".mend").all()) {
    const wrong = el.locator(".code.wrong");
    await el.scrollIntoViewIfNeeded();
    await wrong.waitFor();
    await el.locator("> button").click();
    await wrong.waitFor({ state: "detached" });
  }
  await done(p);
});
test("reduced motion: nothing moves until somebody starts it", { skip }, async () => {
  const p = await open("/", { reducedMotion: "reduce" });
  await p.waitForTimeout(700);
  for (const name of ["hole", "sunflower", "pond", "laws/ball"]) {
    const el = p.locator(`[data-piece="${name}"]`).first();
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(500);
    const [a, c] = await el.evaluate(async (f) => {
      const a = f.piece.stage.R.clock;
      await new Promise((r) => setTimeout(r, 400));
      return [a, f.piece.stage.R.clock];
    });
    assert.equal(a, c, `${name} is moving`);
  }
  await done(p);
});
test("scrolling through a film moves the picture, and back", { skip }, async () => {
  const p = await open("/");
  const el = p.locator("[data-reads]").first();
  await el.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => document.querySelector("[data-reads] .script p span"));
  const at = (k) =>
    el.evaluate(async (e, k) => {
      const lines = [...e.querySelectorAll(".script p")],
        r = lines[k].getBoundingClientRect();
      scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight * 0.75, behavior: "instant" });
      const S = e.closest("[data-piece]").piece?.stage ?? e.piece.stage,
        frame = () => new Promise((f) => requestAnimationFrame(f));
      // The picture catches up with the scrolling. Wait until it has stood still for a few frames.
      for (let last = NaN, still = 0, n = 0; still < 8 && n < 300; n++) await frame(), (still = S.R.clock === last ? still + 1 : 0), (last = S.R.clock);
      return { clock: S.R.clock, spoken: e.querySelectorAll(".spoken").length, words: e.querySelectorAll(".script span").length, saying: e.querySelectorAll(".saying").length };
    }, k);
  const one = await at(1),
    five = await at(5),
    back = await at(1);
  assert.ok(five.clock > one.clock + 3, `${one.clock} then ${five.clock}`);
  assert.ok(five.spoken > one.spoken && five.spoken < five.words, JSON.stringify([one, five]));
  assert.ok(one.saying <= 1);
  assert.ok(Math.abs(back.clock - one.clock) < 0.1 && back.spoken === one.spoken, `back again: ${JSON.stringify([one, back])}`);
  await done(p);
});
test("a film on another page shows its sentences", { skip }, async () => {
  const film = '-- counting\nn = 1..5 by 1\nfilm {\n  "Count up to {n}."\n  circle(n)\n  "That was all of them."\n}';
  const p = await open(null);
  const at = (body) => p.route("**/f.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><body>${body}<script src="/exhibit.js"></script>` })).then(() => p.goto(site.url + "/f.html")).then(() => p.waitForSelector("figure.exhibit canvas"));
  await at(`<script type="text/exhibit">${film}</script>`);
  await p.waitForFunction(() => /^Count up to 5/.test(document.querySelector(".teller .caption").textContent) && document.querySelectorAll(".teller .heard").length === 4);
  // Drag the slider to the end, and it stays there.
  await p.locator(".teller input").evaluate((e) => ((e.value = 960), e.dispatchEvent(new Event("input", { bubbles: true })), e.dispatchEvent(new Event("change", { bubbles: true }))));
  await p.waitForFunction(() => /^That was all/.test(document.querySelector(".teller .caption").textContent));
  assert.equal(await p.locator(".teller button").textContent(), "Read it aloud");
  // The version for reading.
  await p.unroute("**/f.html");
  await at(`<h1>Counting</h1><script type="text/exhibit" data-scroll>${film}</script><script type="text/exhibit" data-scroll>circle(1)</script>`);
  assert.equal(await p.locator("figure.told .script p").count(), 2);
  assert.match(await p.locator("figure.told").nth(1).textContent(), /data-scroll needs a film/);
  // The note of a claim, under a picture without its program.
  await p.unroute("**/f.html");
  await at('<script type="text/exhibit">w = 1..4\nsquare(w)\nkeep square(w).width == w, "as wide as it is high"</script>');
  await p.waitForSelector(".vows .proved");
  assert.match(await p.locator(".vows").textContent(), /✓ As wide as it is high proved for every w/);
  await done(p);
});
test("a number in a table can be dragged, and a claim about the table says for which row it is false", { skip }, async () => {
  const p = await open("/play/#kepler");
  await p.waitForFunction(() => window.exhibit?.stage.program?.keeps.size);
  const says = (what) => p.waitForFunction((what) => new RegExp(what).test(document.querySelector(".proof")?.textContent), what);
  await says("✓ proved");
  const src = () => p.evaluate(() => window.exhibit.code.src);
  const was = await src(),
    [x, y] = await spot(p, "0.387", 2.5);
  await p.mouse.move(x, y);
  await p.waitForFunction(() => /Drag to change it/.test(document.querySelector(".plate:not([hidden])")?.innerText));
  await p.mouse.down();
  await p.mouse.move(x + 60, y, { steps: 6 });
  const now = await src(),
    row = now.match(/Mercury +[\d.]+/)[0];
  assert.notEqual(now, was);
  assert.equal(now.length, was.length, "the other columns have moved");
  assert.equal(now.replace(row, "Mercury  0.387"), was, "something else has changed");
  await p.mouse.up();
  await says("✗.*when p.name = “Mercury”");
  // The color of a row is underlined with itself.
  assert.match(await p.evaluate(() => [...document.querySelectorAll(".code i.t")].find((e) => e.textContent === "#sand").getAttribute("style")), /^--t:rgb/);
  await done(p);
});
test("the pictures of tables on the home page get their files", { skip }, async () => {
  const p = await open("/");
  for (const [name, least] of [["chart", 1941], ["quakes", 2848]]) {
    await p.evaluate((name) => document.querySelector(`[data-piece="${name}"]`).scrollIntoView({ behavior: "instant" }), name);
    await p.waitForFunction((name) => document.querySelector(`[data-piece="${name}"]`).piece?.stage.marks?.length, name);
    const n = await p.evaluate((name) => {
      const S = document.querySelector(`[data-piece="${name}"]`).piece.stage;
      S.playing = false;
      S.R.clock = 30;
      S.paint(0);
      return S.marks.length;
    }, name);
    assert.ok(n >= least, `${n} marks for ${least} rows`);
  }
  await done(p);
});
test("a dial shows its value while it is dragged", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  const plate = () => p.evaluate(() => [...document.querySelectorAll("#exhibit-plate:not([hidden])")].map((e) => e.textContent)[0] ?? null);
  for (const [src, k, says] of [
    ["w = 2cm..8cm\nsquare(w)", 0.5, "w = 5 cm"],
    ["square(1).spin(0°..90°)", 1.05, "90°"],
    ["n = 1..5 by 1\ndot((k, 0)) for k in 1..n", 0.25, "n = 2"],
  ]) {
    await p.evaluate((s) => window.exhibit.load(s), src);
    const { x, y, width, height } = await p.locator(".dial").boundingBox();
    await p.mouse.move(x + 0.8 * width, y + height - 4);
    await p.mouse.down();
    for (const to of [0.6, k]) await p.mouse.move(x + to * width, y + height - 4);
    await p.waitForFunction((says) => document.querySelector("#exhibit-plate")?.textContent === says, says);
    assert.equal(await plate(), says);
    await p.mouse.up();
    assert.equal(await plate(), null, "still there after the drag");
  }
  await done(p);
});
test("a script on the page can move the dials and read the values", { skip }, async () => {
  const p = await open(null);
  await p.route("**/s.html", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><body><div id="here"></div><p id="out"></p><script src="/exhibit.js"></script><script type="text/exhibit">xs = [1, 2, 3]\ni = 1..5 by 1\ndot((xs[i], 0))</script>' }));
  await p.goto(site.url + "/s.html");
  const got = await p.evaluate(async () => {
    const out = document.querySelector("#out");
    window.frames = 0;
    window.piece = Exhibit.show(document.querySelector("#here"), "w = 2cm..8cm\npane = rect(w, 16cm² / w)\npane", { height: 200, onFrame: (p) => (window.frames++, out.textContent = p.value("pane.area") && p.value("w")) });
    // until two more frames are drawn
    const soon = async () => {
      for (const to = window.frames + 2; window.frames < to; ) await new Promise((r) => setTimeout(r, 20));
    };
    const seen = [];
    for (const k of [0, 0.5, 1]) window.piece.set("w", k), await soon(), seen.push(window.piece.value("w"), out.textContent);
    window.piece.pause();
    window.piece.set("w", 0.25);
    seen.push(window.piece.value("w"), window.piece.value("nothing"));
    window.piece.play();
    window.piece.set("w", null);
    await new Promise((r) => setTimeout(r, 600));
    seen.push(window.piece.value("w") !== seen[6]);
    try {
      window.piece.set("h", 1);
    } catch (e) {
      seen.push(e.message);
    }
    return seen;
  });
  assert.deepEqual(got, ["2 cm", "2 cm", "5 cm", "5 cm", "8 cm", "8 cm", "3.5 cm", null, true, "This program has no dial called h."]);
  // An error in a figure without code is under its picture, for as long as it lasts.
  const note = p.locator("figure.exhibit > p").last();
  await p.evaluate(() => [...document.querySelectorAll("figure.exhibit")].at(-1).piece.set("i", 1));
  await note.waitFor({ state: "visible" });
  assert.match(await note.textContent(), /^This list has 3 items, so there is no item 5/);
  await p.evaluate(() => [...document.querySelectorAll("figure.exhibit")].at(-1).piece.set("i", 0));
  await note.waitFor({ state: "hidden" });
  await done(p);
});
// Replaces the program in the playground, as if it had been pasted.
const paste = (p, src) => p.evaluate((src) => {
  const t = document.querySelector("textarea");
  t.focus();
  t.value = src;
  t.dispatchEvent(new Event("input", { bubbles: true }));
}, src);
const message = (p) => p.evaluate(() => document.querySelector(".fault")?.innerText.replace(/\s+/g, " ") ?? null);
test("an error that comes up while a program runs is shown until it is over", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, "xs = [1, 2, 3]\ni = 1..5 by 1 in 1s\ndot((xs[i], 0))");
  await p.waitForFunction(() => /no item [45]/.test(document.querySelector(".fault")?.innerText));
  await p.waitForFunction(() => !document.querySelector(".fault"));
  // A larger number that the program can't handle: the message appears, and the old picture stays until it is changed back.
  const f = (n) => `f(n) = if n < 1 then 0 else 1 + f(n - 1)\n"{f(${n})}"`;
  await paste(p, f(100));
  await p.waitForFunction(() => window.exhibit.stage.marks?.[0].s === "100");
  await paste(p, f(100000));
  await p.waitForFunction(() => /^f calls itself too many times/.test(document.querySelector(".fault")?.innerText));
  assert.equal(await p.evaluate(() => window.exhibit.stage.marks[0].s), "100");
  await paste(p, f(101));
  await p.waitForFunction(() => window.exhibit.stage.marks[0].s === "101" && !document.querySelector(".fault"));
  await done(p);
});
test("a crash of Exhibit is shown like an error in the program", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, "x = 0..1\ncircle(1 + x)\nkeep x <= 1");
  await p.waitForSelector(".proof.proved");
  await p.evaluate(() => {
    const { Function } = window,
      t = document.querySelector("textarea");
    window.Function = function () {
      throw new TypeError("boom");
    };
    t.value = "x = 0..1\nsquare(1 + x)\nkeep x <= 1";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    window.Function = Function;
  });
  await p.waitForFunction(() => /^Exhibit crashed\. This is a bug in Exhibit/.test(document.querySelector(".fault")?.innerText));
  await p.waitForFunction(() => !document.querySelector(".proof")); // the result for the program before it is gone
  await paste(p, "circle(1)");
  await p.waitForFunction(() => !document.querySelector(".fault"));
  p.wrongs.length = 0; // the crash is in the console too
  await done(p);
});
test("the message for a mistake in the last line can be read on a page of its own", { skip }, async () => {
  const file = join(mkdtempSync(join(tmpdir(), "exhibit-")), "last.html");
  const { page } = await import("../dist/exhibit.mjs");
  writeFileSync(file, page("x = 0..1\ncircle(1 + y)"));
  const p = await open(null);
  await p.goto("file://" + file);
  await p.waitForSelector(".fault");
  const [panel, words] = await p.evaluate(() => [".code", ".fault"].map((s) => document.querySelector(s).getBoundingClientRect().bottom));
  assert.ok(words <= panel, `the message ends ${words - panel} pixels below the panel`);
  assert.equal(await message(p), "“y” is not defined. Give it a value: y = …");
  await done(p);
});
test("dragging a number or a dial selects no text", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, "x = 0..1\nsquare(20)\nsquare(30)\ncircle(x)");
  await p.waitForTimeout(700); // the size of the letters changes after a moment
  // A place on the left half of a letter, and what is selected in the program and on the page.
  const letter = (i) => p.evaluate((i) => { const c = window.exhibit.code, { x, y, lh, ch } = c.metrics(), [row, col] = c.place(i); return [x + (col + 0.3) * ch, y + (row + 0.5) * lh]; }, i);
  const picked = () => p.evaluate(() => { const b = document.querySelector("textarea"); return [b.selectionStart, b.selectionEnd, document.activeElement === b, String(getSelection())]; });
  const src = await p.locator("textarea").inputValue(),
    [x, y] = await letter(src.indexOf("20"));
  // A click puts the cursor next to the letter, and a second one selects the number.
  await p.mouse.click(x, y);
  const at = src.indexOf("20");
  assert.deepEqual((await picked()).slice(0, 3), [at, at, true]);
  await p.mouse.dblclick(x, y);
  assert.deepEqual((await picked()).slice(0, 3), [at, at + 2, true]);
  // The pointer goes across the lines below while the number changes.
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await p.mouse.move(x + 10 * i, y + 6 * i);
    const [a, b, , page] = await picked();
    assert.ok(a === b && !page, `selected after ${i} steps: ${JSON.stringify(src.slice(a, b) + page)}`);
  }
  await p.mouse.up();
  const now = await p.locator("textarea").inputValue();
  assert.equal(now, src.replace("20", "36"));
  // The cursor is after the number, so typing goes on there.
  assert.deepEqual(await picked(), [at + 2, at + 2, true, ""]);
  await p.keyboard.type("0");
  assert.equal(await p.locator("textarea").inputValue(), src.replace("20", "360"));
  const [u, v] = await letter(src.indexOf("0..1") + 1);
  await p.mouse.move(u, v);
  await p.mouse.down();
  await p.mouse.move(u + 40, v + 50, { steps: 6 });
  const [a, b, , page] = await picked();
  assert.ok(a === b && !page);
  await p.mouse.up();
  await done(p);
});
test("both halves of a knob can be pulled, and it stays in place while the code is edited", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, "x = 0..10\ncircle(1 + x)");
  await p.waitForTimeout(700); // the size of the letters changes after a moment
  const box = (s) => p.evaluate((s) => (({ x, y, width, height }) => [x + width / 2, y + height / 2, width])(document.querySelector(s).getBoundingClientRect()), s);
  const [x, y, w] = await box(".dial");
  const pull = async (from, to) => (await p.mouse.move(from, y), await p.mouse.down(), await p.mouse.move(to, y, { steps: 5 }), await p.mouse.up());
  const value = () => p.evaluate(() => { const { R } = window.exhibit.stage; return R.position([...R.dials.values()][0]); });
  for (const side of [-1, 1]) {
    await pull(x, x + side * (w / 2 + 30));
    assert.equal(await value(), side < 0 ? 0 : 1);
    const [k, , size] = await box(".dial u");
    await pull(k + side * 0.4 * size, x);
    assert.ok(Math.abs((await value()) - 0.5) < 0.02, `${await value()}`);
  }
  const [before] = await box(".dial u");
  await paste(p, "x = 0..10\ncircle(1 + x) ");
  const [after] = await box(".dial u");
  assert.ok(Math.abs(after - before) < 1, `the knob went from ${before} to ${after}`);
  assert.equal(await p.locator("textarea").inputValue(), "x = 0..10\ncircle(1 + x) ");
  // A number, and Ctrl+Z after it.
  await paste(p, "square(2cm)");
  await p.waitForTimeout(700);
  const [n, row] = await p.evaluate(() => { const c = window.exhibit.code, { x, y, lh, ch } = c.metrics(); return [x + 7.5 * ch, y + lh / 2]; });
  await p.mouse.move(n, row);
  await p.mouse.down();
  await p.mouse.move(n + 25, row, { steps: 5 });
  await p.mouse.up();
  assert.equal(await p.locator("textarea").inputValue(), "square(2.5cm)");
  await p.keyboard.press("Control+z");
  assert.equal(await p.locator("textarea").inputValue(), "square(2cm)");
  await done(p);
});
test("a film plays without sound where the browser has no voice", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, 'n = 1..5 by 1\nfilm {\n  "Count up to {n}."\n  circle(n)\n}');
  await p.evaluate(() => {
    speechSynthesis.speak = (u) => setTimeout(() => u.onerror({ error: "synthesis-failed" }), 50);
  });
  await p.locator('[data-do="aloud"]').click();
  await p.waitForFunction(() => /This browser has no voice/.test(document.querySelector(".fact").textContent));
  const t = await p.evaluate(() => window.exhibit.stage.R.clock);
  await p.waitForFunction((t) => window.exhibit.stage.R.clock > t + 0.3, t);
  await done(p);
});
test("a film page can be used with the keyboard, and its slider is still while the film plays", { skip }, async () => {
  const p = await open("/films/mind-the-gaps/"),
    slider = () => p.evaluate(() => { const s = document.querySelector(".track input"); return [+s.value, s.getAttribute("aria-valuetext"), window.exhibit.cinema.time]; });
  await p.waitForSelector(".movie.ready");
  await p.focus(".begin");
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => window.exhibit.cinema.time > 0.2);
  assert.equal(await p.evaluate(() => document.activeElement.className), "go");
  await p.keyboard.press("Tab");
  const [was] = await slider();
  await p.waitForFunction((t) => window.exhibit.cinema.time > t + 0.5, was);
  assert.equal((await slider())[0], was);
  await p.keyboard.press("ArrowRight");
  const [now, said, time] = await slider();
  assert.ok(now > was + 5 && now < was + 9 && Math.abs(time - now) < 0.6, `${was} → ${now} at ${time}`);
  assert.match(said, /^0:0\d, \w/);
  await p.keyboard.press("Home");
  assert.ok((await slider())[2] < 1);
  // The screen reader of a phone says each new value even if the slider doesn't have the focus.
  await p.evaluate(() => (document.activeElement.blur(), (window.told = 0), new MutationObserver(() => window.told++).observe(document.querySelector(".track input"), { attributes: true, attributeFilter: ["aria-valuetext"] })));
  await p.waitForFunction(() => window.exhibit.cinema.time > 3);
  assert.ok((await p.evaluate(() => window.told)) <= 1);
  // On a slow computer the time of a recording stands still now and then. When the film is stopped, the slider has its time.
  const still = () => p.evaluate(async () => { const { cinema: c } = window.exhibit, t = c.time; c.listen = () => c.S.R.clock; await new Promise((r) => setTimeout(r, 600)); const moved = c.time - t; delete c.listen; return [moved, window.told]; });
  const before = await p.evaluate(() => window.told);
  assert.deepEqual(await still(), [0, before]);
  await p.evaluate(() => window.exhibit.cinema.pause());
  await p.waitForFunction(() => Math.abs(document.querySelector(".track input").value - window.exhibit.cinema.time) < 0.02);
  // Copies of words in the code, and signs without a label, would be read out one by one.
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".code .over *")].filter((e) => e.textContent && !e.closest("[aria-hidden=true], [aria-label]")).map((e) => e.outerHTML)), []);
  await p.waitForSelector(".code .proof", { state: "attached" });
  assert.match(await p.evaluate(() => document.querySelector(".code .proof").getAttribute("aria-label")), /^The claim in line \d+: /);
  p.wrongs = p.wrongs.filter((w) => !/404/.test(w));
  await done(p);
});
test("a new line is indented if it belongs to the one before, and Backspace goes back to an earlier one", { skip }, async () => {
  const p = await open("/play/#new");
  await p.waitForFunction(() => window.exhibit?.stage.program);
  const typed = async (...lines) => {
    await p.locator("textarea").click({ position: { x: 5, y: 5 } });
    await p.keyboard.press("Control+A");
    for (const [i, line] of lines.entries()) {
      if (i) await p.keyboard.press("Enter");
      for (const part of line.split(/(<)/)) await (part === "<" ? p.keyboard.press("Backspace") : p.keyboard.type(part));
    }
    return p.evaluate(() => [window.exhibit.code.src, window.exhibit.stage.fault?.message]);
  };
  assert.deepEqual(await typed("film", '"One two."', "circle(1)", '<"Three four."', "row(1)", "square(1)", "circle(1)", "<<<x = 3"), [
    'film\n  "One two."\n    circle(1)\n  "Three four."\n    row(1)\n      square(1)\n      circle(1)\nx = 3', undefined]);
  assert.deepEqual(await typed("b = flow (y: 2)", "y' = -1", "<dot((0, b.y))", "f(x) =", "x²", "<for k in 1..3", "dot((k, f(k)))", "<circle(1)", "circle(2)"), [
    "b = flow (y: 2)\n  y' = -1\ndot((0, b.y))\nf(x) =\n  x²\nfor k in 1..3\n  dot((k, f(k)))\ncircle(1)\ncircle(2)", undefined]);
  await done(p);
});
test("Tab goes through the code, and in code that somebody has typed it indents", { skip }, async () => {
  const p = await open("/play/#new");
  await load(p, "a = 3\nw = 1..2\ndot((a, w))");
  const box = p.locator(".bench textarea"),
    code = () => p.evaluate(() => window.exhibit.code.src),
    on = () => p.evaluate(() => document.activeElement.tagName),
    told = () => p.evaluate(() => [...document.querySelectorAll("body > [role=status]")].map((x) => x.textContent).join());
  const enter = async () => { await p.evaluate(() => document.activeElement.blur()); await p.locator(".top a").last().focus(); await p.keyboard.press("Tab"); };
  await enter();
  assert.equal(await on(), "TEXTAREA");
  await p.keyboard.press("Tab");
  assert.notEqual(await on(), "TEXTAREA");
  await p.keyboard.press("Shift+Tab");
  assert.equal(await on(), "TEXTAREA");
  // Alt with the arrows changes the number or the dial at the cursor.
  await box.evaluate((b) => b.setSelectionRange(5, 5));
  await p.keyboard.press("Alt+ArrowUp");
  assert.equal(await code(), "a = 4\nw = 1..2\ndot((a, w))");
  assert.equal(await told(), "4");
  await p.keyboard.press("Alt+Shift+ArrowUp");
  assert.equal(await code(), "a = 14\nw = 1..2\ndot((a, w))");
  await box.evaluate((b) => b.setSelectionRange(12, 12));
  for (let i = 0; i < 60; i++) await p.keyboard.press("Alt+ArrowDown");
  assert.equal(await told(), "1");
  await p.keyboard.press("Alt+Shift+ArrowUp");
  assert.equal(await told(), "1.2");
  // After typing, Tab indents, and Escape makes it go on again.
  await box.evaluate((b) => b.setSelectionRange(0, 0));
  await p.keyboard.type("b = 1\n");
  await p.keyboard.press("Tab");
  assert.equal(await code(), "b = 1\n  a = 14\nw = 1..2\ndot((a, w))");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Tab");
  assert.notEqual(await on(), "TEXTAREA");
  // An error is announced.
  await box.focus();
  await box.evaluate((b) => b.setSelectionRange(b.value.length, b.value.length));
  await p.keyboard.type("\ncirle(1)");
  await p.waitForFunction(() => /circle/.test([...document.querySelectorAll("body > [role=status]")].map((x) => x.textContent).join()));
  await done(p);
});
test("the sounds that a film makes itself play along with its voice", { skip }, async () => {
  const p = await open("/play/");
  await drawn(p);
  await paste(p, 'hum(t) = sin(τ * 440Hz * t) / 2\nfilm {\n  "One hum is here, and it goes on."\n    circle(1)\n    sound(hum) on "hum"\n}');
  // A voice that says a word every 0.3 seconds
  await p.evaluate(() => {
    speechSynthesis.speak = (u) => {
      u.onstart();
      const words = [...u.text.matchAll(/\S+/g)];
      words.forEach(({ index }, i) => setTimeout(() => u.onboundary({ name: "word", charIndex: index }), 300 * i));
      setTimeout(() => u.onend(), 300 * words.length + 9000);
    };
  });
  const button = p.locator('[data-do="aloud"]');
  assert.deepEqual(await loud(p), [null, 0]);
  await button.click();
  const [, level] = await until(() => loud(p), ([, level]) => level > 0.25);
  assert.ok(level > 0.25 && level < 0.35, `${level}`);
  assert.equal(await button.textContent(), "Stop sound");
  await button.click();
  assert.deepEqual(await until(() => loud(p), ([name]) => name === null), [null, 0]);
  assert.equal(await button.textContent(), "Play with sound");
  await done(p);
});
test("the sound of a film can be turned off and on again while it plays", { skip }, async () => {
  const p = await open("/play/#folds");
  await drawn(p);
  const sound = p.locator('[data-do="aloud"]'),
    clock = () => p.evaluate(() => window.exhibit.stage.R.clock),
    names = () => p.evaluate(() => ["aloud", "pause"].map((k) => document.querySelector(`[data-do="${k}"]`).textContent));
  await p.waitForFunction(() => document.querySelector('[data-do="aloud"]:not([hidden])'));
  await sound.click();
  // It starts at the beginning.
  await p.waitForFunction(() => window.exhibit.stage.R.clock > 0.5 && window.exhibit.stage.R.clock < 5);
  assert.deepEqual(await names(), ["Stop sound", "Pause"]);
  await sound.click();
  const off = await clock();
  await p.waitForFunction((t) => window.exhibit.stage.R.clock > t + 0.3, off);
  assert.deepEqual(await names(), ["Play with sound", "Pause"]);
  await sound.click();
  await p.waitForFunction((t) => window.exhibit.stage.R.clock > t + 0.6, off);
  assert.deepEqual(await names(), ["Stop sound", "Pause"]);
  await p.locator('[data-do="pause"]').click();
  assert.deepEqual(await names(), ["Play with sound", "Play"]);
  await done(p);
});
test("fingers: long lines scroll sideways, and an example opens under its name", { skip }, async () => {
  const p = await open("/play/", PHONE);
  await drawn(p);
  await paste(p, "circle(1).at(0, 0) -- " + "a very long line ".repeat(9));
  await p.waitForTimeout(500);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
  const { x, y } = await p.evaluate(() => { const c = window.exhibit.code; c.port().scrollLeft = 0; return ((r) => ({ x: 300, y: r.top + 8 }))(c.pre.getBoundingClientRect()); });
  await touch("touchStart", x, y);
  for (let k = 1; k <= 8; k++) await touch("touchMove", x - 20 * k, y), await p.waitForTimeout(16);
  await touch("touchEnd");
  assert.ok((await p.evaluate(() => window.exhibit.code.port().scrollLeft)) > 100, "the line didn’t move");
  // The code glides on after a swipe, and a tap during that time would only stop it.
  const rest = () => p.evaluate(async () => { const el = window.exhibit.code.el; for (let x = NaN, k = 0; k < 8; k = el.scrollLeft === x ? k + 1 : 0) (x = el.scrollLeft), await new Promise(requestAnimationFrame); });
  await rest();
  // The code fades out where it goes on. A swipe that starts on a number scrolls too, until the number has been tapped.
  const wide = "x = 111 -- " + "a very long line ".repeat(9) + "\ny = 0..5\ncircle(1).at(x - 111, y)";
  await paste(p, wide);
  const look = () => p.evaluate(() => { const c = window.exhibit.code; return { left: Math.round(c.el.scrollLeft), more: c.el.dataset.more, first: c.src.split("\n")[0].slice(0, 9), held: [...window.exhibit.stage.R.dials.values()].some((d) => d.held) }; });
  const at = (row, col) => p.evaluate(([row, col]) => { const c = window.exhibit.code; c.el.scrollLeft = 0; const m = c.metrics(), r = c.pre.getBoundingClientRect(); return [r.left + (col + 0.5) * m.ch, r.top + (row + 0.5) * m.lh]; }, [row, col]);
  const drag = async ([x, y], dx, dy = 0) => {
    await touch("touchStart", x, y);
    for (let k = 1; k <= 8; k++) await touch("touchMove", x + (dx * k) / 8, y + (dy * k) / 8), await p.waitForTimeout(16);
    await touch("touchEnd");
    await rest();
  };
  await p.evaluate(() => (window.exhibit.code.el.scrollLeft = 0));
  await p.waitForFunction(() => window.exhibit.code.el.dataset.more === "r");
  const number = await at(0, 5);
  await drag(number, -60);
  let now = await look();
  assert.ok(now.left > 30 && now.more.startsWith("l"), `a swipe on a number scrolled by ${now.left}, faded at ${now.more}`);
  assert.equal(now.first, "x = 111 -");
  await p.touchscreen.tap(...(await at(0, 5)));
  await p.waitForSelector(".code .lit");
  await drag(await at(0, 5), 40);
  now = await look();
  assert.match(now.first, /^x = 1[12]\d /);
  assert.notEqual(now.first, "x = 111 -", "the tapped number can’t be dragged");
  assert.equal(now.left, 0);
  // A dial can be dragged without a tap.
  await drag(await at(1, 5), 40);
  now = await look();
  assert.deepEqual([now.held, now.left], [true, 0]);
  await p.goto(site.url + "/language/");
  await p.locator('[data-word="plot"]').scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  const tops = () => p.evaluate(() => ["[data-word=plot]", "[data-show]"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
  await p.locator('[data-word="plot"]').tap();
  await p.waitForTimeout(700);
  const [word, show] = await tops();
  assert.ok(word >= 0 && show > word && show < 700, `the word is at ${word} and its example at ${show}`);
  await done(p);
});
test("a question about a straight ray leaves the camera where it is", { skip }, async () => {
  const p = await open("/play/#land");
  await p.waitForFunction(() => window.exhibit?.stage.painted);
  await p.mouse.click(1000, 520);
  const [ray, answer] = await p.evaluate(() => [!!window.exhibit.stage.ray, !!window.exhibit.stage.answer]);
  assert.deepEqual([ray, answer], [false, true]);
  // Gravity bends this one.
  await p.goto(site.url + "/play/#hole");
  await p.waitForFunction(() => {
    const { stage: S } = window.exhibit,
      [x, y] = S.middle();
    if (!/gravity/.test(S.program?.src)) return false;
    S.ask(x, y - 0.24 * S.h);
    return !!S.ray;
  });
  // The next question can be asked while the camera is on its way back, also if gravity is 0 by then.
  for (const gravity of [1, 0]) {
    const got = await p.evaluate(async (gravity) => {
      const { stage: S } = window.exhibit,
        [x, y] = S.middle(),
        dial = [...S.program.dials.values()].find((d) => d.name === "gravity").id,
        until = async (f, n = 4000) => {
          while (!f()) {
            if (!n--) throw new Error(`still waiting for ${f}`);
            await new Promise((r) => setTimeout(r, 15));
          }
        };
      S.R.hold(dial, 1);
      if (S.ray) S.dismiss();
      await until(() => !S.ray);
      S.ask(x, y - 0.24 * S.h);
      await until(() => S.ray?.t > 0.4);
      S.dismiss();
      await until(() => S.ray.leaving > 0.1);
      S.R.hold(dial, gravity);
      const there = x + 0.3 * S.h;
      S.ask(there, y);
      return [S.answer.x === there, S.answer.y === y, !!S.ray, S.ray?.leaving ?? null];
    }, gravity);
    assert.deepEqual(got, [true, true, !!gravity, null], `with gravity ${gravity}`);
  }
  await done(p);
});
test("exhibit.js on another page", { skip }, async () => {
  const p = await open(null);
  await p.route("**/x.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><body style="font: 16px serif; color: #234; background: #fed"><p>Before</p><script src="/exhibit.js"></script><script type="text/exhibit" data-code>w = 1..4\nsquare(w) #coral</script><p>Between</p><script type="text/exhibit">circel(2)</script><p>After</p>` }));
  await p.goto(site.url + "/x.html");
  await p.waitForSelector("figure.exhibit canvas");
  assert.equal(await p.locator("figure.exhibit").count(), 2);
  assert.match(await p.locator("figure.exhibit").nth(1).textContent(), /circel/);
  // The sizes that can be asked for.
  const size = async (how) => {
    await p.unroute("**/x.html");
    await p.route("**/x.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><body><script src="/exhibit.js"></script><script type="text/exhibit" ${how}>circle(1)</script>` }));
    await p.goto(site.url + "/x.html");
    return (await p.waitForSelector("figure.exhibit canvas")).evaluate((c) => c.getBoundingClientRect().height);
  };
  assert.equal(await size('data-height="400"'), 400);
  assert.equal(await size('data-height="50vh"'), 400);
  assert.equal(await size('data-height="tall"'), 384);
  assert.equal(await size("data-fill"), 784); // the window without the margins of the body
  await done(p);
});

test("the GPU, WebAssembly and JavaScript compute the same pixels", { skip }, async () => {
  const { outputFiles } = await build({ stdin: { contents: `export { compile } from "./src/lang/program.js"; export { ask } from "./src/lang/ask.js"; export { gpu } from "./src/stage/gl.js"; export { Soft } from "./src/stage/soft.js"; export { Painting } from "./src/stage/painter.js"; export { flatten, moved, undo } from "./src/lang/run.js"; export { lens } from "./src/stage/ray.js";`, resolveDir: root }, bundle: true, format: "iife", globalName: "X", write: false });
  const p = await open();
  await p.goto("about:blank");
  await p.addScriptTag({ content: outputFiles[0].text });
  let count = 0;
  // None of the programs that read a file has a painting.
  for (const [name, src] of [...programs().filter(([, src]) => !src.includes(".csv")), ...PAINTINGS]) {
    const t = Date.now();
    const r = await p.evaluate(agree, src);
    if (!r) continue;
    if (Date.now() - t > 2000) console.log(name, Date.now() - t);
    count++;
    assert.ok(r.off <= 1, `${name}: ${r.off} of 60 pixels disagree, the worst by ${r.worst} at ${r.at}`);
    // The same shader on the GPU and as WebAssembly. Where a picture depends on the last bit of each
    // multiplication, as at the edge of the Mandelbrot set, a few pixels may differ. So may a whole column
    // that lies exactly where something is rounded, which is 0.2% of the pixels.
    assert.ok(r.apart < (name === "zoom" ? 0.02 : 0.005), `${name}: ${(100 * r.apart).toFixed(2)}% of the numbers differ between the GPU and the CPU`);
    assert.ok(r.shown < (name === "zoom" ? 0.02 : 0.005), `${name}: ${(100 * r.shown).toFixed(2)}% of what is shown differs`);
  }
  assert.ok(count >= 12, `only ${count} paintings`);
  await done(p);
});
// Features and combinations that the programs on the site don't use.
const PAINTINGS = Object.entries({
  "moved, scaled and turned": "paint(p => rgb(p.x mod 1, p.y mod 1, 0.2)).at(0.3, 0.1).scale(0.6).spin(40°)",
  "places on a globe": "paint(p => { q = polar(1, 90° * p.x, 60° * p.y); rgb(q.x², q.y², q.z²) })",
  "moved in a group": "g = paint(p => rgb(sin(9p.x)², cos(9p.y)², 0.2)).scale(0.5)\ng.at(-0.5, 0).spin(10°)",
  "a loop with three ways out": "f(n, x) = if n > 40 then 0 else if x > 3 then n / 40 else if x < -3 then x / 9 + 1 else f(n + 1, x * 1.3 + 0.1)\npaint(p => rgb(f(0, p.x), f(3, p.y), 0))",
  "a loop that changes places": "gcd(a, b) = if b < 0.01 then a else gcd(b, a mod b)\npaint(p => rgb(gcd(|p.x| + 0.1, |p.y| + 0.1), 0, 0))",
  "colors with an opacity": "dyes = [#coral, #navy.fade(0.3), #teal.fade(0.6)]\nring(p) = if |p| < 0.5 then #sky.fade(0.55) else if |p| < 0.6 then #navy else #white.fade(0)\npaint(p => if p.x > 1 then dyes[2 + floor(p.y + 1/2)] else if p.x > 0 then mean(ring(p + (0.02k - 1/2, 0)) for k in -4..4) else mix(ring(p + (1/2, 0)), 1.5 * #gold.fade(|p.y|), 0.4))",
  "a loop inside a loop": "g(k, s) = if k == 0 then s else g(k - 1, s + 0.1k)\nf(n, s) = if n == 0 then s else f(n - 1, s + g(n, 0) / 9)\npaint(p => rgb(f(round(3|p.x|), 0), 0.5, p.y))",
  "a loop through cases": "f(0, s) = s\nf(n, s) = f(n - 1, s / 2 + p0 * n)\np0 = 0.1\npaint(p => rgb(f(round(4|p.x|), p.y), 0.5, 0))",
  "a loop that goes on in two ways": "f(n, x, s) = if n == 12 then s else if x > 1 then f(n + 1, x / 2, s) else f(n + 1, 1.7x + 0.2, s + x / 12)\npaint(p => rgb(f(0, |p.x|, 0), f(0, |p.y|, 0), 0.3))",
  "a loop with a record that stays": "f(c, a, b, n) = if n == 0 then a * c.tall else f(c, b, a + c.wide / 9, n - 1)\npaint(p => { c = (wide: |p.x|, tall: 1 - |p.y| / 3); rgb(f(c, 0.1, 0.2, 7), 0.4, c.wide) })",
  "a loop carrying a color": "f(n, c) = if n == 0 then c else f(n - 1, mix(c, #gold, 0.3))\npaint(p => f(round(5|p.x|), #navy))",
  "a derivative through a loop": "f(p, n, s) = if n == 0 then s else f(p, n - 1, s + sin(n * p.x) * cos(p.y) / n)\npaint(p => { g = ∇(q => f(q, 5, 0))(p); rgb(0.5 + g.x / 8, 0.5 + g.y / 8, 0.5) })",
});
/* global X */
// Computes sixty pixels of a painting on the GPU and again in the interpreter.
function agree(src) {
  const { compile, ask, Painting, Soft, flatten, lens, gpu, moved, undo } = X;
  const W = 480,
    H = 270,
    prog = compile(src);
  prog.R.aspect = W / H;
  prog.R.mouse = [0.3, 0.2];
  prog.frame();
  prog.R.clock = 2.5;
  const m = flatten(prog.frame()).find((x) => x.m === "gpu");
  if (!m) return null;
  const chip = gpu(),
    { gl } = chip;
  const [[P, all, shown], [, other, other2]] = [chip, (window.soft ??= new Soft())].map((g) => {
    const P = new Painting(prog, m.shader, g);
    P.ready(true);
    if (P.fields.length) P.flow(m, prog.R, W / H, 0.15);
    const t = g.target(W, H, { float: true });
    P.look(m, prog.R, t);
    const raw = g.read(t, 0, 0, W, H);
    g.free(t);
    // And once more on the screen.
    P.render(m, prog.R, W, H, 0);
    if (g !== chip) return [P, raw, Array.from(g.shown(W, H), (x) => 255 * Math.min(1, Math.max(0, x)))];
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return [P, raw, px];
  });
  const share = (a, b, by) => a.reduce((n, x, i) => n + (Math.abs(Math.min(4, x) - Math.min(4, b[i])) > by), 0) / a.length;
  let worst = 0,
    off = 0,
    at = null;
  for (let k = 0; k < 60; k++) {
    const x = Math.floor(((k * 0.754877) % 1) * W),
      y = Math.floor(((k * 0.56984) % 1) * H);
    const px = x + 0.5,
      py = H - (y + 0.5);
    const args = m.cam ? [m.cam.from, lens(m.cam.from, m.cam.to, m.cam.zoom, W, H).look(px, py)] : [moved(undo(m.move), [(2 * px - W) / H, 1 - (2 * py) / H])];
    const c = ask(prog, m.i, args, P.fields.length ? (nm, q) => P.peek(nm, q, W / H) : null).result;
    // In the shader, the numbers of a color are multiplied by its opacity.
    const e = Math.max(...[0, 1, 2].map((i) => Math.abs(Math.min(1.5, c[i] * (c[3] ?? 1)) - Math.min(1.5, all[4 * (y * W + x) + i]))));
    if (e > 0.02) off++;
    if (e > worst) (worst = +e.toFixed(4)), (at = [x, y]);
  }
  return { worst, off, at, apart: share(all, other, 0.004), shown: shown.reduce((n, x, i) => n + (Math.abs(x - other2[i]) > 3), 0) / shown.length };
}
test("each line of a program is on the page after an edit", { skip }, async () => {
  const p = await open("/play/#new");
  const texts = ["circle(1)", "circle(1)\nsquare(2)\n\ncircle(3) #coral", "circle(1)\ncircle(3) #coral", "-- a\ncircle(1)\ncircle(3) #coral\n", "circle(3)", "x = 1\n\n\ncircle(x)", "x = 1\n\ny = 2\n\ncircle(x)"];
  const shown = await p.evaluate((texts) => {
    const { code } = window.exhibit;
    return texts.map((src) => (code.set(src), [...code.pre.children].flatMap((b) => [...b.children].map((e) => e.textContent.replace(/\n$/, ""))).join("\n")));
  }, texts);
  assert.deepEqual(shown, texts);
  // The lines of a long program are in blocks, which have to know how many they hold. Blocks out of sight hold one piece of text.
  const edits = async (long) => {
    const { code } = window.exhibit;
    let lines = Array.from({ length: long }, (_, i) => `a${i} = ${i}`),
      seed = 7;
    const any = (n) => (seed = (seed * 16807) % 2147483647) % n;
    code.set(lines.join("\n"));
    for (let i = 0; i < 120; i++) {
      const at = any(lines.length + 1),
        cut = any(3) ? any(4) : any(90),
        more = Array.from({ length: any(3) ? any(4) : any(60) }, (_, k) => `b${i}x${k} = ${k}`);
      lines.splice(at, cut, ...more);
      if (!lines.length) lines = ["c = 1"];
      code.set(lines.join("\n"));
      // What has come into sight or left it
      if (i % 10 === 0) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
      const blocks = [...code.pre.children],
        rows = blocks.flatMap((b) => (b.children.length ? [...b.children].map((e) => e.textContent.replace(/\n$/, "")) : b.textContent.split("\n"))),
        sizes = blocks.map((b) => b.children.length || b.textContent.split("\n").length);
      if (rows.join("\n") !== lines.join("\n")) return `other text after edit ${i}`;
      if (blocks.some((b, k) => +b.style.getPropertyValue("--n") !== sizes[k] || sizes[k] > 80)) return `a wrong block after edit ${i}`;
      if (lines.length <= 200 && blocks.some((b) => !b.children.length)) return `a short program without colors after edit ${i}`;
      if (i % 10 === 0 && lines.length > 400 && blocks.every((b) => b.children.length)) return `colors everywhere after edit ${i}`;
    }
  };
  for (const long of [170, 700]) assert.equal(await p.evaluate(edits, long), undefined, `${long} lines`);
  await done(p);
});
test("in a long program the text field and the colored text have lines of the same height", { skip }, async () => {
  for (const width of [390, 1187, 1531]) {
    const p = await open("/play/#new", { viewport: { width, height: 800 } });
    const [typed, drawn, last] = await p.evaluate(() => {
      const { code } = window.exhibit,
        n = 2000;
      code.set(Array.from({ length: n }, (_, i) => `a${i} = ${i}`).join("\n"));
      Object.assign(code.box.style, { height: 0, minHeight: 0 });
      const { top } = code.pre.getBoundingClientRect(),
        { bottom } = code.pre.lastChild.getBoundingClientRect(),
        each = parseFloat(getComputedStyle(code.box).lineHeight);
      return [code.box.scrollHeight, bottom - top, n * each];
    });
    assert.deepEqual([typed, drawn], [last, last], `${width} pixels wide`);
    await done(p);
  }
});
test("a film starts when its typefaces are there", { skip }, async () => {
  const p = await open("/play/#new");
  let go;
  const gate = new Promise((r) => (go = r));
  await p.route("**/fonts/faces/*", async (r) => (await gate, r.continue()));
  await load(p, 'film { "One word."; "Hello".font("Fraunces").size(1) }');
  await p.waitForTimeout(400);
  assert.deepEqual(await p.evaluate(() => [window.exhibit.stage.R.clock, !!window.exhibit.stage.waits]), [0, true]);
  go();
  await p.waitForFunction(() => !window.exhibit.stage.waits && window.exhibit.stage.R.clock > 0);
  await done(p);
});
test("the playground asks again when the server fails, and says so if that doesn't help", { skip }, async () => {
  const p = await open("/play/"),
    said = () => p.evaluate(() => document.querySelector(".fact").textContent),
    code = () => p.evaluate(() => window.exhibit.code.src);
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  const before = await code();
  let tries = 0,
    most = 2;
  await p.route("**/programs/*.exhibit", (r) => (tries++ < most ? r.fulfill({ status: 503, body: "This site is temporarily unavailable." }) : r.continue()));
  await p.evaluate(() => (location.hash = "#primes"));
  const src = await until(code, (x) => x !== before);
  assert.ok(!/unavailable/.test(src) && src !== before, src.slice(0, 60));
  assert.equal(tries, 3);
  // Nothing comes at all: there is a program to start with, and the reason.
  most = Infinity;
  await p.clock.install();
  await p.evaluate(() => (location.hash = "#tree"));
  const last = await until(async () => (await p.clock.runFor(500), code()), (x) => x !== src);
  assert.match(last, /untitled/);
  assert.match(await said(), /The server doesn’t answer/);
  p.wrongs.length = 0;
  await done(p);
});
test("a link that is damaged says so", { skip }, async () => {
  const p = await open("/play/#red~nonsense");
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  assert.match(await p.evaluate(() => document.querySelector(".fact").textContent), /That link is damaged/);
  await done(p);
});
test("a typeface that the server fails to send is asked for again", { skip }, async () => {
  const p = await open("/play/#new"),
    src = 'film { "One word."; "Hello".font("Fraunces").size(1).boxed }',
    // How wide the box is around the text, which depends on the typeface
    wide = () => p.evaluate(() => Math.max(...window.exhibit.stage.marks.filter((m) => m.pts).flatMap((m) => m.pts.map(([x]) => x))));
  let tries = 0;
  await p.route("**/fonts/faces/fraunces*", (r) => (tries++ < 2 ? r.fulfill({ status: 503, body: "" }) : r.continue()));
  await load(p, src);
  // The film doesn't wait for the third try.
  await p.waitForFunction(() => !window.exhibit.stage.waits && window.exhibit.stage.R.clock > 0);
  assert.equal(tries, 2);
  const before = await wide(),
    after = await until(wide, (x) => Math.abs(x - before) > 0.01);
  assert.ok(Math.abs(after - before) > 0.01, "the text gets its typeface");
  assert.equal(tries, 3);
  await load(p, src + " ");
  await p.waitForFunction(() => !window.exhibit.stage.waits && window.exhibit.stage.R.clock > 0);
  assert.ok(Math.abs((await wide()) - after) < 1e-6);
  assert.equal(tries, 3);
  p.wrongs.length = 0; // the two answers from the server
  await done(p);
});
// The names of these files are computed, so the program doesn't say which ones there are.
test("a film waits for the images in its lists", { skip }, async () => {
  const p = await open("/play/"),
    asked = [];
  await p.waitForFunction(() => window.exhibit?.stage.marks);
  await p.route("**/slow-*.png", async (r) => {
    asked.push(new URL(r.request().url()).pathname);
    await new Promise((go) => setTimeout(go, 400));
    await r.fulfill({ contentType: "image/png", body: png(2, 2, new Uint8Array(12).fill(200)) });
  });
  await p.evaluate(() => window.exhibit.load('film {\n  scene "One" { circle(1); "Hello." }\n  scene "Two" {\n    all = [image("/slow-{k}.png", 2) for k in 1..3]\n    k = 1..3 by 1 in 3s\n    all[k]\n    "Hello again."\n  }\n}'));
  assert.equal(await p.evaluate(() => !!window.exhibit.stage.waits), true);
  await p.waitForFunction(() => !window.exhibit.stage.waits);
  assert.deepEqual(asked.sort(), ["/slow-1.png", "/slow-2.png", "/slow-3.png"]);
  assert.equal(await p.evaluate(() => [1, 2, 3].every((k) => window.exhibit.stage.photos.get(`/slow-${k}.png`))), true);
  await done(p);
});
