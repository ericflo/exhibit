import { bar, clock } from "../ui/bar.js";
import { Cinema } from "../ui/cinema.js";
import { get } from "../ui/get.js";

export async function film(el, { when, calm }) {
  const name = el.dataset.film;
  const recording = await get(`/voice/${name}.json`, "json").catch(() => null);
  if (recording) recording.src = `/voice/${name}.m4a`;
  when(el.querySelector("[data-piece]"), (piece) => {
    const seek = el.querySelector(".seek"),
      play = el.querySelector(".playfilm"),
      words = play.firstElementChild;
    let ride;
    const cinema = new Cinema(piece, {
      recording,
      onTime: (k) => {
        ride?.();
        seek.style.setProperty("--k", k.toFixed(4));
      },
    });
    ride = bar(seek, { now: () => cinema.time, most: () => cinema.plan.total, say: () => clock(cinema.time), go: (t) => cinema.seek(t / cinema.plan.total), by: 5 });
    // When it plays without sound, it skips the opening, where there is little to see.
    if (cinema.plan?.shots[1]) calm ? piece.stage.rests(cinema.plan.total - 0.1) : (piece.stage.R.clock = cinema.plan.shots[1].start);
    cinema.onPlay = (on) => {
      play.classList.toggle("on", on);
      words.textContent = on ? "Pause" : "Play with sound";
    };
    cinema.onSilent = (on) => on && (words.textContent = "Pause (no sound)");
    play.addEventListener("click", () => (["recorded", "aloud"].includes(cinema.mode) ? cinema.pause() : cinema.resume()));
  });
}
