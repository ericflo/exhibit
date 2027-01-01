import { Piece } from "../ui/piece.js";
import { announce } from "../ui/announce.js";
import { bar } from "../ui/bar.js";
import { get } from "../ui/get.js";
import { ready } from "./client.js";
import { ALL, VOICES } from "./catalog.js";
import { row } from "./keys.js";
import { linkTo, unpack } from "./link.js";
import { Cinema } from "../ui/cinema.js";
import { bringAll } from "../stage/texts.js";
import { page, rare } from "../embed/page.js";
import { WALLS, themeOf } from "./walls.js";
/* global RANGE */

const $ = (s) => document.querySelector(s);
const bench = $("[data-bench]"),
  shelf = $(".shelf"),
  fact = $(".fact");
let piece,
  wall = "white";

const paints = [...document.querySelectorAll("[data-paint]")];
const dress = (name) => {
  wall = WALLS[name] ? name : "white";
  document.querySelectorAll("[data-room-wall], .top, .studio").forEach((el) => (el.dataset.wall = wall));
  document.body.style.background = WALLS[wall].paper;
  paints.forEach((b) => (b.setAttribute("aria-checked", b.dataset.paint === wall), (b.tabIndex = b.dataset.paint === wall ? 0 : -1)));
  if (!piece) return;
  const S = piece.stage;
  S.theme = themeOf(wall);
  if (S.R) (S.R.theme = S.theme), S.R.epoch++, S.paint(0);
};
row(paints, (b) => dress(b.dataset.paint));
// A view fills the whole wall, and the code is in front of it.
const spread = () => {
  const p = piece.stage.program;
  const view = !!p?.shaders.some((s) => /\bcamera\(/.test(s.lines.join()));
  const paint = !view && !!p?.painted;
  bench.classList.toggle("wide", view);
  bench.classList.toggle("painted", paint);
  // A frame begins below the links at the top.
  bench.classList.toggle("framed", !!p?.film && !!piece.stage.R.sheet);
  piece.stage.lean = view && innerWidth > 900 ? [0.2, 0] : [0, 0];
  clockwork();
  piece.stage.size();
  $('[data-do="aloud"]').hidden = !p?.film && !p?.hears;
  if (!p?.film) piece.onHear(!!piece.stage.voice);
};
let cinema;
// The time bar. It covers everything that has been shown so far. After winding back, a changed number leads
// to a different result from there.
const time = $(".time"),
  slide = time.querySelector("input"),
  told = time.querySelector("output"),
  hold = $('[data-do="pause"]');
let far = 10,
  winding = null;
const clockwork = () => {
  const { stage: S } = piece,
    p = S.program;
  // A program from a link can contain an error, and then there is no time to show.
  if (!p) return void (time.hidden = hold.hidden = true);
  const film = p.film && cinema?.plan;
  // A field is stored on the GPU, which doesn't keep earlier states.
  const none = p.quiet || (!film && p.shaders.some((s) => s.fields.length));
  if (time.hidden !== none) time.hidden = none;
  if (hold.hidden !== p.quiet) hold.hidden = p.quiet;
  const word = S.playing || (film && cinema.speaks) || winding ? "Pause" : "Play";
  if (hold.textContent !== word) hold.textContent = word;
  if (none) return;
  const t = film ? cinema.time : S.R.clock;
  far = film ? cinema.plan.total : Math.max(10, t, far);
  const k = (t / far).toFixed(4),
    key = k + t.toFixed(1);
  ride();
  if (time.key === key) return;
  time.key = key;
  told.textContent = `${t.toFixed(1)} s`;
  time.style.setProperty("--k", k);
};
const pause = (on = piece.stage.playing) => {
  const { stage: S } = piece;
  if (!S.program) return;
  if (S.program.film) return cinema.speaks ? cinema.pause() : cinema.mode === "paused" && cinema.voice && cinema.audio ? cinema.resume() : ((S.playing = !on), (cinema.mode = on ? "paused" : "quiet"), S.paint(0));
  if (on) S.hear(false);
  S.playing = !on;
  S.paint(0);
};
const when = () => (piece.stage.program?.film && cinema.plan ? cinema.time : piece.stage.R.clock);
const ride = bar(slide, {
  now: when,
  runs: () => piece.stage.playing || !!(piece.stage.program?.film && cinema.speaks),
  most: () => far,
  say: () => `${when().toFixed(1)} seconds`,
  go: (t) => {
    const { stage: S } = piece;
    winding ??= { on: S.playing };
    if (S.program.film) return cinema.seek(t / far);
    S.hear(false);
    S.playing = false;
    S.R.clock = t;
    S.paint(0);
  },
  // After letting go it continues from here, if it was playing before.
  done: () => {
    if (winding?.on && !piece.stage.program.film) piece.stage.playing = true;
    winding = null;
    clockwork();
  },
});
addEventListener("keydown", (e) => {
  const { code } = piece || {};
  // Ctrl+Z also works after dragging the picture, when the code doesn't have the focus.
  if (code && (e.ctrlKey || e.metaKey) && !e.altKey && ["z", "y"].includes(e.key.toLowerCase()) && !e.target.closest("textarea, input[type=text], dialog[open]")) return code.key(e);
  if (e.key !== " " || e.target.closest("textarea, button, a, dialog[open], summary")) return;
  e.preventDefault();
  pause();
  clockwork();
});
const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
let hush = null; // while there is a message
const tell = () => {
  const p = piece?.stage.program;
  if (!p || hush) return;
  const lines = piece.code.src.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).length;
  const bits = [count(lines, "line")];
  if (p.dials.size) bits.push(count(p.dials.size, "dial"));
  if (piece.proof?.size) {
    const all = [...piece.proof.values()];
    const broken = all.filter((r) => r.status === "broken").length,
      idle = all.filter((r) => r.status === "untried").length;
    bits.push(broken ? count(broken, "false claim") : idle ? count(idle, "untested claim") : all.every((r) => r.status === "proved") ? count(all.length, "claim") + " proved" : count(all.length, "claim") + " true so far");
  }
  fact.textContent = bits.join(", ");
  fact.classList.remove("said");
  // Between all the buttons there isn't always room for it.
  fact.style.visibility = fact.clientWidth < 90 ? "hidden" : "";
};
// Shows a message for a moment, then the status again.
const say = (s, ms = 2600) => {
  clearTimeout(hush);
  announce(s);
  fact.textContent = s;
  fact.classList.add("said");
  fact.style.visibility = "";
  hush = setTimeout(() => ((hush = null), tell()), ms);
};
const starter = (title) => `-- ${title || "untitled"}
t = 0..
dot(polar(1, 60° * t)).thick(6) #red
ring(1).fade(0.3)`;
let opened = 0;
async function open() {
  const hash = decodeURIComponent(location.hash.slice(1)),
    turn = ++opened,
    program = async (name) => (await get(`/programs/${name}.exhibit`))?.trimEnd();
  let src = null,
    paint = "white",
    voice = VOICES[hash] && `/voice/${VOICES[hash]}`;
  const packed = /^([a-z]*)~(.+)$/.exec(hash);
  try {
    if (packed) {
      try {
        src = await unpack(packed[2]);
        paint = packed[1] || "white";
      } catch {
        say("That link is damaged, so this is the default program.", 5000);
      }
    } else if (/^[a-z]+=/.test(hash)) {
      // A question to start with, and the color of its wall: #blue=Why do cats land on their feet?
      const [on] = hash.split("=", 1);
      src = starter(hash.slice(on.length + 1));
      paint = WALLS[on] ? on : "white";
    } else if (hash === "new") {
      src = starter();
    } else if (ALL.has(hash)) {
      paint = ALL.get(hash).wall;
      src = await program(hash);
    } else if (hash.startsWith("films/")) {
      // With their whole address, the files are also found by a page or a link that is made from this program.
      src = (await program(hash))?.replace(/\b(image|table|file)\("(?![/\n])/g, `$1("/${hash}/`);
      if (src) (paint = "night"), (voice = `/${hash}/voice`);
    }
    if (src == null) {
      paint = "yellow";
      src = await program("sunflower");
    }
  } catch {
    if (turn === opened) say("The server doesn’t answer. Reload the page to try again.", 9000);
    src ??= starter();
  }
  await bringAll(src, "/");
  // Somebody has already gone on to another program.
  if (turn !== opened) return;
  dress(paint);
  if (!piece) make(src);
  else {
    piece.stage.dismiss();
    piece.stage.orbit = [0, 0, 1];
    piece.load(src);
    does.restart();
  }
  piece.first = src;
  cinema.recording = null;
  if (voice) {
    const recording = await get(voice + ".json", "json").catch(() => null);
    if (turn !== opened) return;
    if (recording) recording.src = voice.replace(/^(\/films\/.*)voice$/, "$1sound") + ".m4a";
    cinema.recording = recording;
  }
  cinema.tune();
  spread();
  // Typing replaces the program that a new one starts with.
  if (hash === "new" && matchMedia("(pointer: fine)").matches) piece.code.box.focus(), piece.code.box.select();
  document.title = (/^--\s*(.+)/.exec(src)?.[1] || ALL.get(hash)?.title || "Playground") + " · Exhibit";
  fit();
  tell();
}
// Long lines get smaller letters, down to a size that is still readable.
const fit = () => {
  // The result of a claim is written after it, so leave room for that.
  const cols = Math.max(24, ...piece.code.src.split("\n").map((l) => l.length + (/^\s*keep\b/.test(l) ? 26 : 0))),
    rows = piece.code.src.split("\n").length;
  const desk = $(".desk");
  // While somebody types on a phone, the code area is low, and the letters keep their size.
  const w = desk.clientWidth / (cols * 0.602),
    h = bench.classList.contains("typing") ? Infinity : desk.clientHeight / (rows * 1.78);
  desk.style.setProperty("--fs", Math.max(12.5, Math.min(26, w, h * 1.02)) + "px");
};
// The keyboard of a phone covers half of the page. While somebody types, the picture and the code share what is left.
const eye = window.visualViewport;
let tallest = 0,
  across = 0,
  kept = 0;
const share = () => {
  if (eye.scale > 1.01) return;
  if (across !== eye.width) (across = eye.width), (tallest = 0);
  tallest = Math.max(tallest, eye.height);
  const on = innerWidth <= 900 && eye.height < 0.8 * tallest && document.activeElement === piece?.code.box;
  if (on !== bench.classList.contains("typing")) {
    if (on) kept = scrollY;
    bench.classList.toggle("typing", on);
    if (!on) scrollTo({ top: kept, behavior: "instant" });
  }
  if (on) bench.style.setProperty("--eye", `${eye.height}px`), bench.style.setProperty("--from", `${eye.offsetTop}px`);
};
if (eye) for (const k of ["resize", "scroll"]) eye.addEventListener(k, share);
eye && share();
function make(src) {
  piece = new Piece({
    canvas: bench.querySelector("canvas"), code: bench.querySelector("[data-code]"), src, theme: themeOf(wall), label: "Your program",
    stage: { base: "/", pad: 0.1 },
    onProof: tell,
    onFrame: () => piece && clockwork(),
    onChange: () => (tell(), piece && spread(), clearTimeout(make.later), (make.later = setTimeout(fit, 400))),
  });
  cinema = new Cinema(piece);
  cinema.onPlay = (on) => ($('[data-do="aloud"]').textContent = on ? "Stop sound" : "Play with sound");
  cinema.onMute = () => say("This browser has no voice, so the film plays without sound.", 6000);
  cinema.onSilent = (on) => on && say("The sound couldn’t be loaded, so the film plays without it.", 6000);
  // For a film, the player says what the button does.
  piece.onHear = (on) => !piece.stage.program?.film && ($('[data-do="aloud"]').textContent = on ? "Stop sound" : "Play sound");
  window.exhibit = piece;
}
const download = (blob, name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
const slug = () => (document.title.split(" · ")[0].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "exhibit").slice(0, 50);
const does = {
  shelf: () => shelf.showModal(),
  pause: () => (pause(), clockwork()),
  restart() {
    if (cinema?.film && cinema.mode !== "quiet") cinema.pause(true);
    far = 10;
    piece.stage.playing = true;
    piece.stage.restart();
  },
  aloud: () => (!piece.stage.program?.film ? piece.stage.hear() : cinema.speaks ? cinema.hush() : cinema.resume()),
  async link() {
    const link = linkTo(piece.code.src, wall).then((to) => new URL(to, location.origin).href);
    link.then((url) => history.replaceState(null, "", url));
    try {
      // Safari only lets a page copy during the click, so it gets a promise of the link.
      const { clipboard } = navigator;
      if (clipboard.write && globalThis.ClipboardItem) await clipboard.write([new ClipboardItem({ "text/plain": link.then((url) => new Blob([url], { type: "text/plain" })) })]);
      else await clipboard.writeText(await link);
      say("Link copied. The program is stored in the link itself.");
    } catch {
      say("Copying failed, but the link is also in the address bar.");
    }
  },
  // The program as a part of another page
  async html() {
    try {
      await navigator.clipboard.writeText(`<script src="${location.origin}/exhibit.js"></script>\n<script type="text/exhibit" data-code>\n${piece.code.src.trim().replace(/<\//g, "<\\/")}\n</script>\n`);
      say("HTML copied. Paste it into a page to show the program there.", 4000);
    } catch {
      say("Copying failed.");
    }
  },
  async save() {
    say("Saving…");
    const { paper, ink } = WALLS[wall],
      src = piece.code.src,
      title = document.title.split(" · ")[0];
    const text = (bytes) => btoa([...new Uint8Array(bytes)].map((x) => String.fromCharCode(x)).join("")),
      font = async (name) => text(await get(`/fonts/${name}.woff2`, "arrayBuffer"));
    let html;
    try {
      const fonts = { range: RANGE, sans: await font("exhibit-sans"), ...(rare(src, RANGE) ? { more500: await font("more-500"), more700: await font("more-700") } : {}) };
      const faces = Object.fromEntries(await Promise.all(piece.stage.program.faces.map(async (id) => [id, await font(`faces/${id}`)])));
      const files = {};
      for (const [name, photo] of piece.stage.photos.all) {
        const image = photo && (await get(new URL(name, location.origin), "blob", 2).catch(() => null)); // another site may not allow it
        if (image) files[name] = `data:${image.type};base64,${text(await image.arrayBuffer())}`;
      }
      const texts = Object.fromEntries(piece.stage.program.texts.map((f) => [f, piece.stage.text(f)]));
      html = page(src, { title, paper, ink, fonts, faces, files, texts, runtime: await get("/exhibit.js") });
    } catch {
      return say("Saving failed because the server doesn’t answer.", 4000);
    }
    download(new Blob([html], { type: "text/html" }), slug() + ".html");
    say(`Saved as one ${Math.round(html.length / 1024)} KB file that works offline.`, 4000);
  },
  film(b) {
    if (does.tape) return does.tape.stop();
    const S = piece.stage,
      { hears } = S.program || {};
    const kind = [hears ? "video/mp4;codecs=avc1.42E01E,mp4a.40.2" : "video/mp4;codecs=avc1.42E01E", hears ? "video/webm;codecs=vp9,opus" : "video/webm;codecs=vp9", "video/webm"].find((t) => globalThis.MediaRecorder?.isTypeSupported(t));
    if (!kind) return say("This browser can’t record a canvas.");
    // The canvas is transparent, so record a copy with a background.
    const c = document.createElement("canvas");
    c.width = S.canvas.width & ~1;
    c.height = S.canvas.height & ~1;
    const x = c.getContext("2d");
    const was = S.onFrame;
    S.onFrame = (s) => {
      was?.(s);
      x.fillStyle = WALLS[wall].paper;
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(S.canvas, 0, 0);
    };
    const reel = c.captureStream(60);
    if (hears) {
      S.hear(true);
      const { out } = S.voice,
        ear = out.context.createMediaStreamDestination();
      out.connect(ear);
      reel.addTrack(ear.stream.getAudioTracks()[0]);
    }
    const tape = (does.tape = new MediaRecorder(reel, { mimeType: kind, videoBitsPerSecond: 12e6 }));
    const parts = [];
    tape.ondataavailable = (e) => parts.push(e.data);
    tape.onstop = () => {
      S.onFrame = was;
      if (hears) S.hear(false);
      does.tape = null;
      b.innerHTML = label;
      b.classList.remove("on");
      download(new Blob(parts, { type: kind.split(";")[0] }), slug() + (kind.includes("mp4") ? ".mp4" : ".webm"));
      say("Video saved.");
    };
    S.restart();
    tape.start();
    const label = b.innerHTML;
    b.textContent = "Stop and save";
    b.classList.add("on");
    say("Recording. If you drag something, that will be in the video too.", 4000);
  },
};
document.querySelectorAll("[data-do]").forEach((b) => b.addEventListener("click", () => does[b.dataset.do](b)));
paints.forEach((b) => b.addEventListener("click", () => dress(b.dataset.paint)));
shelf.addEventListener("click", (e) => (e.target === shelf || e.target.closest("a")) && shelf.close());
addEventListener("hashchange", open);
addEventListener("resize", () => piece && fit());
ready().then(open);
