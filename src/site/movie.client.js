// The page of a film. The wall has the colors of the scene that is playing, and the code follows the film.
import { meet, moment, spoken } from "../lang/film.js";
import { definition } from "../lang/words.js";
import { Cinema } from "../ui/cinema.js";
import { Piece } from "../ui/piece.js";
import { bar, clock, playFrom } from "../ui/bar.js";
import { get } from "../ui/get.js";
import { relay } from "../ui/relay.js";
import { summon } from "../stage/faces.js";
import { give } from "../stage/texts.js";
import { calm, start } from "./client.js";
import { pale, rgb } from "./walls.js";

const movie = document.querySelector("[data-movie]"),
  $ = (s) => movie.querySelector(s),
  id = movie.dataset.movie,
  here = `/films/${id}/`,
  line = $(".track"),
  track = $(".track input"),
  time = $(".now time"),
  rejoin = $(".rejoin"),
  port = $(".port"),
  peek = $(".peek"),
  title = $(".title"),
  scenes = document.querySelector(".scenes"),
  buttons = [$(".go"), $(".begin")],
  voices = [...movie.querySelectorAll("[name=voice]")];

// The narrator that somebody has chosen on the page of a film reads the other films too. A browser can forbid a page to keep
// something.
const own = voices.find((x) => x.defaultChecked)?.value;
const kept = (v) => {
  try {
    if (v) localStorage.setItem("voice", v);
    return localStorage.getItem("voice");
  } catch {
    return null;
  }
};
let narrator = voices.find((x) => x.value === kept())?.value ?? own;
const mark = (v) => voices.forEach((x) => (x.checked = x.value === v));
mark(narrator);
const soundOf = (v) => `${here}${v === own ? "sound" : `voices/${v}`}.m4a`;
// When each narrator says each word. The times of the film's own one come with the program.
const recordings = new Map();
const recorded = (v) => recordings.get(v) ?? recordings.set(v, get(`${here}voices/${v}.json`, "json").catch(() => (recordings.delete(v), null))).get(v);
if (narrator !== own) recorded(narrator);

// Browsers let a page play sound only in answer to a click, so if somebody clicks before the film is here, the audio
// starts at once and stops again.
let audio = new Audio();
audio.preload = "none";
audio.src = soundOf(narrator);
let film = null,
  wanted = false;
voices.forEach((x) =>
  x.addEventListener("change", () => {
    kept(x.value);
    if (film) return film.narrate(x.value);
    narrator = x.value;
    audio.src = soundOf(narrator);
  }),
);
const show = (on) => {
  movie.classList.toggle("on", on);
  buttons.forEach((b) => b.setAttribute("aria-label", on ? "Pause" : "Play"));
};
// Somebody waits for the film.
const waits = (on) => {
  movie.classList.toggle("waits", on);
  $(".picture").setAttribute("aria-busy", on);
};
function toggle() {
  if (film) return film.toggle();
  wanted = !wanted;
  show(wanted);
  waits(wanted);
  if (wanted) audio.play().catch(() => {}), audio.pause();
}
buttons.forEach((b) => b.addEventListener("click", toggle));
// The sound has several megabytes, so it's only loaded when the pointer has reached a button.
buttons.forEach((b) => b.addEventListener("pointerenter", () => (audio.preload = "auto")));
// Somebody has clicked before this script was here.
if (buttons[1].early) toggle();
// The large button disappears when the film starts, so the focus goes to the one below the picture.
buttons[1].addEventListener("click", () => buttons[0].focus({ preventScroll: true }));

// On a slow line, the pictures of the scenes would hold up the film. So they are loaded when somebody scrolls (see movie.js),
// or here if the window is so tall that they are visible at once.
new IntersectionObserver((list) => list.at(-1).isIntersecting && scenes.classList.add("there")).observe(scenes.querySelector("ol"));

async function open() {
  // The head of the page has already asked for this file (see build.mjs).
  const [{ src, made, voice, texts }] = await Promise.all([get(here + "film.json", "json", Infinity), start()]);
  // Without its typefaces, a program computes its layout for others and then once more. They have been asked for, too. The
  // fonts of the site come in parts, and load gets those that have the characters of the program.
  const fonts = ['500 1em "Exhibit Sans"', '700 1em "Exhibit Sans"', '1em "Exhibit Mono"', '1em "Exhibit Note"'].map((f) => document.fonts.load(f, src));
  await Promise.race([Promise.all([summon(made.faces), ...fonts]), new Promise((r) => setTimeout(r, 500))]);
  give(texts, here);
  const [paper, ink] = movie.dataset.colors.split(" ").map((c) => [...rgb(c), 1]);
  recordings.set(own, voice);
  let recording, v;
  do recording = await recorded((v = narrator));
  while (v !== narrator);
  // If the times of another narrator aren't there, the film has its own.
  if (!recording) (recording = voice), mark((narrator = own)), (audio.src = soundOf(own));
  const piece = new Piece({
    canvas: $("canvas"), code: $("[data-code]"), edit: false, src, theme: { paper, ink }, label: `The program of ${document.querySelector("h1").textContent}`,
    stage: { base: here, pad: 0, made },
    touch: { grab: false, ask: false, orbit: false },
  });
  const { stage, code } = piece,
    cinema = new Cinema(piece, { recording, audio, rests: meet(+movie.dataset.poster, spoken(voice), spoken(recording)) });
  window.exhibit = piece;
  piece.cinema = cinema;
  film = { toggle: () => (cinema.speaks ? cinema.pause() : (follows(true), cinema.resume())), narrate, cinema, piece };
  cinema.onPlay = (on) => {
    show(on);
    if (on) movie.classList.add("seen"), piece.point(null);
  };
  // The poster needs no sign that the film is still being loaded.
  cinema.onHold = stage.onLate = () => waits(!!cinema.held || (!!stage.late && !cinema.unseen));

  // ---- the wall
  // Only the wall itself fades to another color. What stands on it changes once, when the wall is halfway there: these colors are
  // inherited, so the browser has to go through the whole page for each change.
  let worn = "",
    later;
  const css = (c) => `rgb(${c.slice(0, 3).map((x) => Math.round(255 * x)).join(" ")})`;
  const dress = () => {
    const { paper, ink } = stage.wall ?? stage.theme,
      now = css(paper) + css(ink);
    if (now === worn) return;
    worn = now;
    // In full screen the film has a wall of its own.
    for (const el of [document.body, movie]) el.style.backgroundColor = css(paper);
    clearTimeout(later);
    later = setTimeout(() => {
      const { style, classList } = document.body;
      style.setProperty("--paper", css(paper));
      style.setProperty("--ink", css(ink));
      style.setProperty("--faint", pale(ink, paper));
      classList.toggle("dark", paper[0] + paper[1] + paper[2] < 1.4);
    }, calm ? 0 : 180);
  };

  // ---- the code
  // It follows the film until somebody scrolls in it or goes to another place. Then a button leads back.
  let following = true;
  const follows = (on) => {
    following = on;
    rejoin.hidden = on || cinema.unseen;
    if (on) code.unnote("found");
  };
  // Scrolls to these lines if they aren't all in sight. They come near the top, so that the next ones are there already.
  // If there is room, they come with what belongs to them: the sentence before with the picture, or the title of the scene.
  let aim = { at: -1 };
  const bring = ({ at, to = at, with: also = [] }, always) => {
    if (!following && !always) return;
    const { lh } = code.metrics(),
      tall = port.clientHeight,
      room = tall - 2.4 * lh,
      from = performance.now() < aim.at + 700 ? aim.top : port.scrollTop,
      end = lh * (code.place(to)[0] + 1),
      row = (i) => lh * code.place(i)[0],
      top = row(also.find((i) => end - row(i) <= room) ?? at);
    if (top >= from && end <= from + room) return;
    aim = { at: performance.now(), top: top - Math.max(0, Math.min(2 * lh, room - (end - top))) };
    code.meet(aim.top / lh, (aim.top + tall) / lh);
    // To a place that is far away it jumps, because hundreds of lines that rush past are no help.
    port.scrollTo({ top: aim.top, behavior: calm || Math.abs(top - from) > 2.5 * tall ? "auto" : "smooth" });
  };
  ["wheel", "touchmove", "pointerdown", "keydown"].forEach((k) => port.addEventListener(k, () => follows(false), { passive: true }));
  rejoin.addEventListener("click", (e) => {
    if (!e.detail) buttons[0].focus({ preventScroll: true }); // it was pressed with a key, and now it disappears
    follows(true);
    for (const c of last) bring(c);
  });
  // A name leads to its definition, and a sentence to its moment in the film.
  code.leads = (i) => {
    const d = definition(code.src, i, code.program.ast);
    if (d) return { ...d, say: "Click to see its definition.", go: () => (follows(false), code.band("found", ...d.at), bring({ at: d.at[0], to: d.at[1] }, true)) };
    const s = cinema.plan.shots.find(({ say }) => i >= say.span[0] && i < say.span[1]);
    return s ? { s: s.say.span[0], e: s.say.span[1], say: "Click to play the film from here.", go: () => go(s.start) } : code.reads(i);
  };
  // The places in the code that do something at a moment: the scenes, the sentences with their pictures, and the pictures that
  // wait for a word
  let cues = [],
    of = null,
    was = 0,
    last = []; // the sentence that is being said, and its pictures that have come
  // Where the scene has used the name before that changes in this line
  const uses = ({ span: [i], below }, { span }) => {
    const all = code.tokens(),
      k = all.findIndex((t) => t.s >= code.starts()[code.place(i)[0]]);
    return all.filter((t, j) => t.k === "name" && t.v === all[k].v && t.s > span[0] && t.s < below && all[j + 1].v !== "=").map((t) => [t.s, t.e]);
  };
  const collect = () => {
    const { film, plan } = cinema;
    of = plan;
    cues = plan.shots.flatMap((s) => s.dials.filter((d) => d.cue).map((d) => ({ t: s.start + moment(d, s.times), at: d.cue.span[0], to: d.cue.span[1], uses: d.cue.below == null ? [] : uses(d.cue, film.scenes[s.scene]) })));
    for (const [i, s] of plan.shots.entries()) {
      if (!s.span) continue;
      const [at, to] = s.span,
        scene = film.scenes[s.scene];
      // Of the pictures that wait for a word, the code follows only those of this sentence.
      for (const c of cues) if (c.t >= s.start && c.t < s.start + s.dur && c.at >= at && c.to <= to) c.near = true;
      cues.push({ t: s.start, at, to, said: true, with: [...(i === scene?.from && scene.span ? [scene.span[0]] : []), cinema.lines(i)[0]] });
    }
    // A sentence comes before what it changes as it begins.
    cues.sort((a, b) => a.t - b.t || !!b.said - !!a.said);
  };
  const light = (t) => {
    if (cinema.plan !== of) collect();
    const jumped = t < was || t > was + 0.5,
      now = jumped ? cues.slice(Math.max(0, cues.findLastIndex((c) => c.said && c.t <= t))).filter((c) => c.t <= t) : cues.filter((c) => c.t > was && c.t <= t);
    was = t;
    for (const c of now.filter((c) => c.said || c.near)) {
      last = c.said ? [c] : [...last, c];
      bring(c);
    }
    const rows = new Set(now.filter((c) => !c.said).map((c) => code.place(c.at)[0]));
    for (const row of rows) {
      const from = code.starts()[row],
        text = /^\s*/.exec(code.src.slice(from))[0].length;
      code.mark("came" + row, from + text, from + code.width(row), "came", 1800);
    }
    for (const [a, b] of now.flatMap((c) => c.uses ?? [])) code.mark("uses" + a, a, b, "came", 1800);
  };
  // While the film is paused, resting the pointer on a part of the picture shows the code that drew it.
  let rest;
  stage.onOver = (m) => {
    clearTimeout(rest);
    if (!m || cinema.mode !== "paused" || stage.waits) return;
    rest = setTimeout(() => {
      if (cinema.mode !== "paused") return;
      piece.point(m);
      stage.paint(0);
      const node = stage.program.nodes().get(m.i);
      if (node) follows(true), bring({ at: node.s, to: node.e });
    }, 140);
  };
  stage.onPick = null;
  $("canvas").addEventListener("click", toggle);

  // ---- the narrators
  // The next one takes over when their sound is there. Until then the film goes on with the one before.
  const note = $(".voices [role=status]");
  let change = null;
  // What moves all the time, such as the waves of a sea, is somewhere else at the same word of another recording. So the picture that
  // was there fades out over the next one.
  const melt = () => {
    const from = $("canvas"),
      was = Object.assign(document.createElement("canvas"), { width: from.width, height: from.height });
    was.getContext("2d").drawImage(from, 0, 0);
    was.style.pointerEvents = "none";
    from.after(was);
    was.animate({ opacity: [1, 0] }, 400).onfinish = () => was.remove();
  };
  async function narrate(v) {
    change?.();
    change = null;
    note.textContent = "";
    voices.forEach((x) => x.parentElement.classList.toggle("comes", x.value === v && v !== narrator));
    if (v === narrator) return;
    const next = new Audio();
    next.preload = cinema.runs ? "auto" : "none";
    next.src = soundOf(v);
    // As above: this is the click that allows its sound.
    if (cinema.runs) (next.volume = 0), next.play().catch(() => {}), next.pause();
    let stopped = false,
      stop = () => (stopped = true);
    const mine = (change = () => stop());
    const done = (there) => {
      if (change !== mine) return;
      change = null;
      voices.forEach((x) => x.parentElement.classList.remove("comes"));
      if (there) return melt(), (narrator = v), (audio = next), hushed(), lay();
      mark(narrator);
      kept(narrator);
      note.textContent = `${voices.find((x) => x.value === v).parentElement.textContent.trim()}’s recording couldn’t be loaded.`;
    };
    const recording = await recorded(v);
    if (stopped) return;
    if (recording) stop = relay(cinema, recording, next, done);
    else done(false);
  }

  // ---- the times
  // The page comes with those of the film's own narrator. With another one, each scene begins at another moment.
  const stills = [...scenes.querySelectorAll(".still")],
    told = [...scenes.querySelectorAll("span[data-at]")],
    begins = (i) => cinema.plan.shots[cinema.film.scenes[i].from].start;
  const lay = () => {
    const { total, shots } = cinema.plan,
      long = clock(total);
    track.max = total;
    $(".now span").textContent = "/ " + long;
    $(".begin small").textContent = long;
    movie.querySelectorAll(".parts i").forEach((part, i) => {
      const last = shots[cinema.film.scenes[i].to - 1],
        from = begins(i);
      part.style.left = `${(100 * from) / total}%`;
      part.style.width = `${(100 * (last.start + last.dur - from)) / total}%`;
    });
    scenes.querySelectorAll("time").forEach((time, i) => {
      time.textContent = clock(begins(i));
      stills[i].setAttribute("aria-label", playFrom(cinema.film.scenes[i].title, begins(i)));
    });
  };
  if (narrator !== own) lay();

  // ---- the controls
  const go = (t) => {
    movie.classList.add("seen");
    cinema.seek(t / cinema.plan.total);
    follows(true);
  };
  const scene = (t) => cinema.film.scenes.findLast((s) => cinema.plan.shots[s.from].start <= t);
  const at = () => (cinema.unseen ? 0 : cinema.time);
  const ride = bar(track, {
    now: at, runs: () => cinema.runs, go, by: 5,
    say: () => [clock(at()), scene(at())?.title].filter(Boolean).join(", "),
  });
  // The line of time moves in steps of a quarter of a pixel. The browser has to lay it out for each step, and in most frames it
  // would move by less than that.
  let steps = 1,
    along = "";
  new ResizeObserver(() => (steps = 4 * Math.max(1, line.clientWidth))).observe(line);
  const tell = () => {
    const t = at(),
      k = (Math.round((steps * t) / cinema.plan.total) / steps).toFixed(5);
    ride();
    if (k !== along) line.style.setProperty("--k", (along = k));
    const now = clock(t);
    if (time.textContent === now) return;
    time.textContent = now;
    const s = scene(t)?.title;
    if (title.textContent !== s) title.textContent = s ?? "";
  };
  cinema.onTime = () => {
    if (!movie.classList.contains("ready")) movie.classList.add("ready");
    dress();
    tell();
    light(cinema.time);
  };
  // The scene and the time under the pointer
  track.addEventListener("pointermove", (e) => {
    const r = track.getBoundingClientRect(),
      { total } = cinema.plan,
      t = Math.min(total, Math.max(0, ((e.clientX - r.left) / r.width) * total)),
      s = scene(t);
    peek.hidden = e.pointerType !== "mouse";
    peek.style.setProperty("--x", `${e.clientX - r.left}px`);
    peek.firstElementChild.style.cssText = stills[cinema.film.scenes.indexOf(s)]?.style.cssText ?? "";
    peek.lastElementChild.textContent = s?.title ? `${s.title}, ${clock(t)}` : clock(t);
  });
  track.addEventListener("pointerleave", () => (peek.hidden = true));
  scenes.addEventListener("click", (e) => {
    const el = e.target.closest("[data-at]");
    if (!el || getSelection().toString()) return;
    if (el.matches(".still")) go(begins(stills.indexOf(el)));
    else {
      const s = cinema.plan.shots.filter((s) => s.words.length)[told.indexOf(el)];
      go(s.start + s.times[0][0]);
    }
    movie.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
    if (cinema.mode === "paused") cinema.resume();
  });
  const pace = $(".pace"),
    SPEEDS = [1, 1.25, 1.5, 2, 0.75];
  pace.addEventListener("click", () => {
    audio.defaultPlaybackRate = audio.playbackRate = SPEEDS[(SPEEDS.indexOf(audio.playbackRate) + 1) % SPEEDS.length];
    pace.textContent = audio.playbackRate + "×";
    pace.setAttribute("aria-label", "Speed " + pace.textContent);
  });
  const hush = $(".hush");
  const hushed = () => {
    movie.classList.toggle("muted", audio.muted || !!cinema.silent);
    movie.classList.toggle("silent", !!cinema.silent);
    hush.setAttribute("aria-label", cinema.silent ? "The sound couldn’t be loaded. Try again" : audio.muted ? "Unmute" : "Mute");
  };
  cinema.onSilent = hushed;
  hush.addEventListener("click", () => {
    if (movie.classList.contains("silent")) return void (cinema.mode === "recorded" && cinema.sound());
    audio.muted = !audio.muted;
    cinema.ring(cinema.mode === "recorded");
    hushed();
  });
  // iPhones have no full screen for a part of a page. There the film fills the window.
  const wide = $(".wide"),
    page = document.documentElement;
  const fill = (on) => {
    movie.classList.toggle("full", on);
    wide.setAttribute("aria-label", on ? "Leave full screen" : "Full screen");
    stage.size();
    stage.again();
  };
  wide.addEventListener("click", () => {
    if (!document.fullscreenEnabled) fill(page.classList.toggle("filled"));
    else document.fullscreenElement ? document.exitFullscreen() : movie.requestFullscreen();
  });
  document.addEventListener("fullscreenchange", () => fill(!!document.fullscreenElement));
  // In full screen the controls go away when the pointer rests.
  let idle;
  movie.addEventListener("pointermove", () => {
    movie.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => movie.classList.add("idle"), 2200);
  });
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("textarea, input:not([type=range], [name=voice]), summary, a")) return;
    // Among the names of the narrators, the arrow keys go from one to the next.
    const by = e.target.name !== "voice" && { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (by) go(Math.min(cinema.plan.total - 0.1, Math.max(0, cinema.time + by)));
    else if ((e.key === " " && !e.target.closest("button")) || e.key === "k") toggle();
    else if (e.key === "m") hush.click();
    else if (e.key === "f" || (e.key === "Escape" && page.classList.contains("filled"))) wide.click();
    else return;
    e.preventDefault();
  });

  if (wanted) cinema.play();
  else stage.paint(0);
}
open();
