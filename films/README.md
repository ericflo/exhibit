# Films

These are the programs of the films on [exhibitlang.com/films](https://exhibitlang.com/films/). Each folder has

- `film.exhibit`, the program
- `voice.json`, the time of each spoken word in the recording. A line without words marks where a pause begins, for sounds
  that have to come at the same moment as their picture
- `voices/`, with the times of the other narrators, such as `kate.json` (see [Narrators](#narrators))
- the images that the program shows and the files with its data, such as `lies.csv`, if there are any
- `poster.webp`, `scenes.webp`, `card.jpg` (the picture in link previews) and `page.json`, which the web page needs.
  `node tools/film.mjs NAME` computes them from the program, and it has to run again after each change. It needs
  ImageMagick. It also runs the film with and without its recording, and names the lines that fail. While it does that, it
  writes down which images and shaders are needed at which time, because a film starts on its page before all of them are
  there. Then it measures how much of the picture flashes, which takes a few minutes for each narrator.

The recordings are too large for this repository. `node tools/sound.mjs` gets them from the site and puts them into
`media/`, about 500 MB. Without them the site can still be built, but the films there are silent.

`node src/node/exhibit.js draw films/upstream/film.exhibit upstream.png --at 30` draws a moment of a film, at the times of its
recording, and with an output file such as `upstream.mp4` it draws all of it, without the voice.

## Before the program

A film starts with a sentence that the viewer should believe at the end and doesn't at the start. "Programs that see" is a
subject. "An AI can write a vision program for a single video" can be doubted, so a film can show it. The script follows from
that sentence:

- It is said in the first half minute, and the film starts from what people already think about the subject.
- Scenes are joined by "but" or "so". If two of them could trade places, the script is still a list of facts.
- Somebody does something and it goes wrong. One example that fails and is repaired holds people longer than four that are
  described.
- Every, each, all, always, never and nothing make a sentence vague. Most of them can be replaced by the case on the screen
  or by a number: "It picked 11 of the 50 frames."
- For each scene, write down what somebody learns from it with the sound off.

Then ask a person who knows nothing about it, after twenty seconds and again at the end, what the film wants to tell them.

## Narrators

Most films on the site have four narrators to choose from. `voice` in `src/site/films.js` says which one it was made with. The
recording of that narrator is `voice.json`, and its sound is `media/NAME.m4a`. For each of the others there is a file of the
same form, such as `voices/kate.json`, and a sound, such as `media/NAME.kate.m4a`.

Each narrator speaks at a natural pace, with pauses of their own. The pictures of a film wait for its words, so they fit any
recording by themselves, and a film is a little longer with one narrator than with another. Don't make a voice faster or
slower so that it fits the pictures. It would sound different from one film to the next. A recording has to

- have the same words as the first one, in the same order
- have silence wherever the film has a `pause`, and where a picture is still moving at the end of its sentence
- have its music and its sound effects at the words where the first one has them.

If somebody chooses another narrator while the film plays, it goes on at the same word. The next recording starts without
sound beside the one that is heard. They change places where both are silent, and one piece of music fades into the other.

If you divide the sentences of a film in other places, its recordings still fit. If you change the words, all of them have to
be made again.

`node tools/film.mjs NAME` finds new recordings and enters them in `page.json`. The page of the film offers the narrators
that are there. A film can also have only one.

## Sound

The program of a film can also say what is heard. `exhibit score` writes that out as data, and a script can record the film
from it with whatever voices and music its author likes to use. The films here were recorded before this was possible. Their
sound is being written into their programs, one film at a time. This is what it looks like:

```
film
  voice(pace: 0.98)
  say "Gemma" as "Jemma"

  scene "Hunger"
    piano(1) until "stops" by fade in 3.2s
    "“Where does the wind come from?” Gemma asks."
    ai: "“From the east, for most of the year.”"
    "Every few years, it stops."
      wind(560Hz).at(80, 0) until "stops" by fade in 1.3s
      piano(2, bar: 16) after "stops"

ai = voice("a friendly computer", pace: 1.1)
piano(take, bar = 1) =
  music("felt grand piano, cello and viola", key: "F# minor", tempo: 100, take: take, bar: bar)
wind(pitch) = sound(t => breeze(t, pitch))
```

- A line is about the whole film if it stands at its top, about a scene above the first sentence of the scene, and about a
  sentence below it.
- `say` changes what the voice gets, and the captions still show what is written. "Gemma" is also found in “Gemma’s”. Between
  slashes is the phonetic alphabet, `say "Muon" as "/ˈmjuːɑn/"`. Of several words there have to be as many on both sides,
  because each one has its time in the film. In `say "works, but" as "works … but"` only the pause is different.
- The score has numbers as words, 59,000 as "fifty-nine thousand" and the year 1983 as "nineteen eighty-three". Those that
  people read in another way need a line, such as `say "1,800" as "eighteen hundred"`.
- A `mood` is for the few sentences that need one.
- Music goes on until other music begins. `music(loud: 0.5)` and `music(below: 420Hz)` are about the music that is playing.
- `take` is the number of a recording. The same words give another piece of music each time, so the recordings have to be kept.
- A sound that belongs to something drawn stands in its function, `stamp(words) = { seal(words); thud }`, and is heard whenever
  a stamp comes down.
- `loud: 1` is 17 dB below the narrator for a sound and 21 dB for music, in LUFS. What counts of a sound is its loudest 0.4
  seconds, and above about 1.6 it covers the words. Music that should be louder in a whole film gets its `loud` in the function
  that all of it comes from, such as `piano` here.

`node src/node/exhibit.js score films/NAME/film.exhibit score.json` writes the score. The comment at the top of
`src/node/score.js` explains its fields. A script for a voice, for music or for sounds needs nothing but the score.
`tools/narrate.py` is a short one, for a voice that runs on any computer. Beside its recordings, a script writes a list of them:

```json
{ "voice": "Clive",
  "recordings": [
    { "file": "a.wav", "lines": [0, 3], "words": [["Where", 0.12, 0.3], ["does", 0.3, 0.47], …] },
    { "file": "b.flac", "prompt": "felt grand piano, cello and viola", "key": "F# minor", "tempo": 100, "take": 2 },
    { "file": "c.wav", "about": "a stamp on paper" } ] }
```

`node src/node/exhibit.js mix films/NAME/film.exhibit voice.json music.json NAME.m4a` puts the sound together from as many
lists as there are. It also writes `NAME.json`, which has the times of the words and belongs beside the film as `voice.json`.

- `lines` are the first and the last sentence in a recording, by their numbers in the score. `words` are the words as they stand
  there, each with the seconds when it begins and ends. If a sentence has changed since it was recorded, the mix says so.
- No recording is made faster or slower. The sentences get the silences that the speaker leaves between them, and longer ones
  where the program has a pause or where something in the picture still moves. So the pictures follow the voice. If something
  that moves has made a silence longer, the mix says where, and by how much.
- Of several recordings of a sentence, the first one in the lists is used. A single sentence can be recorded again like that.
- Music is found by its words, key, tempo and take. Where its bars begin is found from the tempo. If it is known,
  `"bars": [0.31, 2.4]` says when the first one begins and how long a bar is.
- Several recordings of the same sound take turns.
- The sounds that are functions are computed by the mix, so nobody has to record them.
- `--without sounds` leaves the sounds out, `--without music` the music, and `--without voice` the voice. With the first two,
  the narration is heard alone.

If the music and the sounds are in the recording of a film, its `voice.json` says `"mixed": true`, so that the player doesn't
play the sounds of the program as well. A `voice.json` from `exhibit mix` says that.

## How the films are written

On the site, the program scrolls along beside the film. These rules keep it readable there:

- The film comes first, right after the frame, the typeface and the paper. After it come the look (the palette and
  the styles of text), the numbers with the claims about them, and the parts that are drawn. `upstream` is a good one to
  read first.
- A scene reads like a script. It names what is seen, such as `designs(labs)`, and the functions further down draw it.
  There are no coordinates in it. A thing knows its place, or stands `below` or `rightOf` another one, or in a `row`.
  Where it moves, its places have names. For a camera in front of a large picture, `wall.seen(view)`, these are
  `wholeWall = (to: (0, -400), zoom: 0.1)` and others like it, and a line in the script says `view = wholeWall in 2s`.
- A figure is drawn once, above the first sentence, and the lines below the sentences say what changes in it:
  `known = 1`, `known = 2`. A line has one change, with its thing, its value and its time in this order:
  `apart = 0..1 on "four" in 0.9s`. A name can also stand for a picture: after `reader = student.at(right)`, the student
  moves there.
- Above the first sentence is only what is there from the beginning. A picture that comes later is written below the
  sentence that brings it in, also if it stays for the rest of the scene (`until end`). One that has to lie behind the
  others stands above, in front of their lines, with the words at which it comes: `pages on "The copy writes"`.
- What most pictures of a scene do is said once, above its first sentence: `pictures until end`, or `pictures by pop`.
- A function that draws something around a picture, such as a phone or a sheet of paper, takes the picture as its first
  input. Then it can be written like `phone.at(left)`, with what is on the phone in the lines below.
- Words of the narration that the picture shows are marked in the sentence, `"It has *four sides*."`, and shown with
  `title(said)`. They aren't typed twice. If all words of a sentence are marked, the subtitles leave it out.
- Text has styles with names, such as `title(s)` and `label(s)`, and the script has no sizes. The style also says how wide a
  text can be: `title(s) = s.heavy(82).wrap(width: 960)`. Lines break by themselves where the sense allows it. A headline
  that has to stay on one line is written as `s.size(90).atMost(984)`, and a text in a box as
  `s.wrap(width: 128, height: 43)`.
- A number in a call has a name if the reader can't guess what it is: `designs(labs, height: 170)`. Numbers that the
  narrator says stand in the sentence as they are said, and a `keep` checks them.
- What is seen while nobody speaks stands below a `pause`. With a recording, a pause lasts until somebody
  speaks again. Of several pauses in a row, each one but the last is as long as it says.
- Movements belong to the picture that moves: `by pop every 0.2s`, or a range inside the function that draws it. A motion
  that the library doesn't have gets its range and its time where it is defined, `drop(p, y = 900..0 in 0.6s) = p.at(0, y)`,
  so that the script only says `by drop`. Where something overshoots or falls, the range goes by a function:
  `y = 900..0 by spring in 0.6s`.
- What happens inside a picture at some word is said where the picture is drawn, as in
  `sad = 0..1 on "forget" in 0.4s..0 on "kept" in 0.4s`. The script has one line for the picture, `learning on "team"`, and
  hands over no clocks or times. Like all others, such a cue begins 0.1 seconds before its word.
- A time is only given where the usual one isn't right. A change takes 0.7 seconds without one, and a picture comes in
  within 0.4.
- A scene gets a comment if its names don't tell what is seen.
- Nothing flashes more than three times a second over a large part of the picture, because that can cause a seizure
  (WCAG 2.3.1). Things that rush past do that too. They get a shutter, `title.at(x, 0).shutter(0.05s)`, which blurs them
  along their way. It stands right after what moves them. The shortest time that is enough is the right one: 0.05 seconds
  for a title or a falling page, 0.15 for a flight over a wall of small things. A large number that counts changes four
  times a second, `"{n}".hold(0.25s)`. `node tools/flash.mjs NAME` finds the places that are left, and a test fails if
  there are any.
- What shows how far the film has come uses `progress` and `scenes`. Times that are written as numbers belong to one
  recording.
- A line has at most 82 letters, which is what fits beside the film on a laptop.
- Numbers from a paper are defined once, with a comment that says what they are. The film computes all other numbers
  from them, and `keep` checks what the narrator says about them.
- A table that says something to the reader of the program stands in it, `table("` with its rows below. More than about
  ten rows, and everything that is hard to read, such as the layout of a maze, goes into a file next to the program,
  `table("lies.csv")` or `file("maze.txt")`. The comments at the top of a table say what its numbers are and where they
  come from.

## Open bugs and slow things

A new film can start from the newest commit on main. Each change of the language is tried on all films here, and if it changes
what a program draws, the message of the commit says so. A bug is easiest to fix with a short program that shows it, and a
sentence about what you expected.

What a new film should do without for now:

- `svg()` draws each curve as 16 straight pieces, which shows in large curves. `curve` has no such limit.
- When a name changes between two sentences without a time, the old picture turns into the new one for 0.7 seconds. If a
  value starts to move in that time, lines that are drawn with `.draw(k)` get bent. Let it start later, or write `by cut`
  behind the change.
- An angle such as `speed * time / r` spins wildly while `r` grows.
- `by push` keeps its shutter open for 0.25 seconds, so a detailed picture smears. `sea-level` has a change of scene of its
  own for that, `along`.
- `clip()` with a line as its shape is very slow without a graphics chip.
- Where the corners of three or more shapes meet, a dot of what is behind them can show through. A plain shape behind all of
  them hides it.

What makes a film slow:

- A picture that doesn't depend on the time, drawn inside of a function that takes the time or a range. It is computed again
  for every frame. With a name of its own, outside of the function, it is kept.
- Thousands of thin shapes that move, above all in space.
- A large fill with an edge somewhere in it, such as `if p.x > 0 then a else b`. All of it is computed with four points per
  pixel, so that the edge is smooth. If the part with the edge is a shape of its own, the rest needs one.

The list of films is in `src/site/films.js`, with the sources of each one. Pages of papers that appear in a film belong to
their authors.
