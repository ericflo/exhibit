# Films

These are the programs of the films on [exhibitlang.com/films](https://exhibitlang.com/films/). Each folder has

- `film.exhibit`, the program
- `voice.json`, the time of each spoken word in the recording
- the images that the program shows, if there are any
- `poster.webp`, `scenes.webp`, `card.jpg` (the picture in link previews) and `page.json`, which the web page needs.
  `node tools/film.mjs NAME` computes them from the program, and it has to run again after each change. It needs
  ImageMagick. It also runs the film with and without its recording, and names the lines that fail. While it does that, it
  writes down which images and shaders are needed at which time, because a film starts on its page before all of them are
  there.

The recordings are too large for this repository. `node tools/sound.mjs` gets them from the site and puts them into
`media/`. Without them the site can still be built, but the films there are silent.

`node src/node/exhibit.js draw films/upstream/film.exhibit --at 30` draws a moment of a film, and with an output file such
as `upstream.mp4` it draws all of it.

The list of films is in `src/site/films.js`, with the sources of each one. Pages of papers that appear in a film belong to
their authors.
