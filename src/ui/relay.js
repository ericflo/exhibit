// Changes the narrator of a film while it plays. Each narrator speaks at a pace of their own, so the same words come at other times
// in the next recording. It starts without sound beside the one that is heard, and they change places between two words.
import { spoken } from "../lang/film.js";

const FADE = [0.08, 0.5], // For so many seconds both are heard, one getting softer and the other one louder. It is as long as the silence between the words.
  CALM = 0.15, // So long after its start, a recording runs evenly, and its time can be measured.
  AHEAD = 5, // This many seconds after the earliest moment are searched for a good place to change.
  LONG = 10; // If there is no such place after so many seconds, the next one takes over in any case, and the film waits for its sound.

const seconds = () => performance.now() / 1000;
// How bad it is to change where both are silent for so long, after such a wait. 0.3 seconds are enough for the music. Two seconds
// more are worth it for 0.1 seconds more of silence.
const bad = (room, wait) => 3 * Math.max(0, 0.3 - room) + 0.15 * wait;

// The best moment after from to go over from one list of words to another: both narrators have said the same words by then, and
// neither is speaking. b is the next one, and by is how much later its recording is. room is how long the silence is, and if it is
// less than 0, that much of a word is lost.
export function between(a, b, by, from) {
  let best = { at: from, room: -Infinity },
    least = Infinity;
  for (let k = 0; k <= a.length; k++) {
    const said = Math.max(a[k - 1]?.[1] ?? 0, (b[k - 1]?.[1] ?? by) - by),
      next = Math.min(a[k]?.[0] ?? Infinity, (b[k]?.[0] ?? Infinity) - by);
    if (next < from) continue;
    if (said > from + AHEAD && least < Infinity) break;
    const begin = Math.max(from, said),
      room = next - begin,
      at = room > 0 ? begin + Math.min(room, 1) / 2 : Math.max(from, (said + next) / 2),
      cost = bad(room, at - from);
    if (cost < least) (least = cost), (best = { at, room });
  }
  return best;
}
// How much later the next recording has to be so that both are silent at the same time, at the best place after from. There, the
// middle of the silence between two words is at the same moment in both.
export function aim(a, b, from) {
  let best = 0,
    least = Infinity;
  for (let k = 1; k < a.length; k++) {
    const [p, q] = [a, b].map((x) => [x[k - 1][1], x[k][0]]),
      at = (p[0] + p[1]) / 2;
    if (p[1] < from) continue;
    if (at > from + AHEAD && least < Infinity) break;
    const cost = bad(Math.min(p[1] - p[0], q[1] - q[0]), Math.max(0, at - from));
    if (cost < least) (least = cost), (best = (q[0] + q[1]) / 2 - at);
  }
  // After the last word, both have the same time left.
  return least < Infinity ? best : (b.at(-1)?.[1] ?? 0) - (a.at(-1)?.[1] ?? 0);
}

// Lets the next recording take over as soon as it can. If the film isn't playing, that is at once. done says whether it has, or
// whether its sound couldn't be loaded. The result stops all of it.
export function relay(cinema, recording, next, done) {
  const [a, b] = [cinema.recording, recording].map(spoken),
    began = seconds();
  let took = null, // how long it was until the beginning of its sound was there
    by = 0, // how much later it has to be than the film, in seconds of the recordings
    ahead = null, // It is moved to this much later than that, and starts when the film has come there.
    soon = 0.3, // the same where the sound is loaded already
    even = 0, // since when it has been playing
    seen = [], // how much later it was in the last tenth of a second, each with the time
    goal = null, // when they change places, and how long the silence is there
    tries = 0,
    last = began, // when this was looked at
    pace = 0; // the longest time that it takes until it is looked at again
  // When a browser turns on a sound that was muted, it stops for a moment, so this one is only soft. On iPhones a page can't
  // change the volume. There it is muted, and they change places at once.
  const soft = ((next.volume = 0), next.volume === 0);
  next.muted = !soft || cinema.audio.muted;
  // Whether a second of its sound is loaded from t on
  const has = (t) => {
    const { buffered: b, duration } = next,
      to = Math.min(t + 1, duration - 0.1);
    return Array.from(b, (_, i) => b.start(i) <= t && to <= b.end(i)).some(Boolean);
  };
  // Moves it to where it can take over soon, after a start and a look at how it runs.
  const place = (t, rate) => {
    if (!next.paused) next.pause();
    goal = null;
    const near = (x) => ((ahead = x), (by = aim(a, b, t + (x + CALM + 0.2 + pace) * rate)), Math.max(0, t + by + x * rate));
    // The beginning has more to load than any other place.
    next.currentTime = has(near(soon)) ? near(soon) : near(Math.max(0.5, 0.6 * took));
  };
  const take = (goes) => {
    clearInterval(clock);
    const { audio } = cinema,
      long = goes && soft ? Math.min(FADE[1], Math.max(FADE[0], goal.room / audio.playbackRate)) : 0;
    cinema.recast(recording, next, goes);
    const from = performance.now(),
      fade = () => {
        const k = long ? Math.min(1, (performance.now() - from) / (1000 * long)) : 1;
        next.volume = Math.sin((Math.PI / 2) * k);
        audio.volume = Math.cos((Math.PI / 2) * k);
        if (k < 1) return void setTimeout(fade, 8);
        audio.pause();
        audio.volume = 1;
        // So that the rest of it isn't loaded
        audio.removeAttribute("src");
        audio.load();
      };
    fade();
    done(true);
  };
  const step = () => {
    const { audio } = cinema,
      { currentTime: t, playbackRate: rate } = audio,
      dt = seconds() - last;
    last += dt;
    // On a slow computer this is up to a second, so everything happens only about when it should.
    pace = Math.max(dt, 0.8 * pace);
    if (next.error) return clearInterval(clock), done(false);
    // If the film isn't playing, or is waiting for its sound, there is nothing to keep up with.
    if (cinema.mode !== "recorded" || cinema.held || cinema.silent || audio.paused || audio.readyState < 3 || (!goal && last - began > LONG)) return take(false);
    const now = next.currentTime - by - t;
    if (next.paused) {
      if (!next.readyState) return;
      took ??= last - began;
      // Somebody has moved the film back, or this is the first time.
      if (ahead === null || now > ahead * rate + 0.5) return place(t, rate);
      if (now < -Math.min(0.4, Math.max(0.05, 1.5 * pace))) {
        // The film has passed the place before its sound was there. By now there is often more of it, so that it can start a
        // little later. If there isn't, it still comes, and asking for another place would only begin all over again. Farther
        // away than this, somebody has moved the film.
        const there = has(t + by + soon * rate);
        if (there || now < -5 * rate) place(t, rate);
        if (there) soon = Math.min(2, 1.5 * soon);
      } else if (!next.seeking && next.readyState > 2 && now < Math.min(0.4, pace / 2) * rate) {
        next.playbackRate = rate;
        even = last;
        seen = [];
        next.play().catch(() => {});
      }
      return;
    }
    // Somebody has moved the film to another time, or has changed its speed.
    if (Math.abs(now) > 0.5 || next.playbackRate !== rate) return place(t, rate);
    // In some browsers the times only change every 40 ms, so this is a mean.
    seen = [...seen.filter(([when]) => when > last - 0.12), [last, next.currentTime - t]];
    if (last - even < CALM) return;
    goal ??= between(a, b, seen.reduce((sum, [, x]) => sum + x, 0) / seen.length, t + 0.05 * rate);
    // It has started late, and the silence where they could change places is over. So it looks for another one.
    if (goal.room < 0.02 && t < goal.at && tries++ < 3) return place(t, rate);
    if (t >= goal.at - Math.min(FADE[1], Math.max(FADE[0], goal.room)) / 2) take(true);
  };
  // This isn't done once per frame, because on a slow computer there are few of them.
  const clock = setInterval(step, 15);
  step();
  return () => {
    clearInterval(clock);
    next.pause();
    next.removeAttribute("src");
    next.load();
  };
}
