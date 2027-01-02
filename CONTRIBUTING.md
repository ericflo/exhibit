# Contributing

If you report a bug, please include a short program that shows it. A claim that is called proved and isn't
true is a serious bug, even if the program is one that nobody would write. For anything larger than a small
fix, open an issue first so that we can agree on the behavior.

## Setup

You need Node 24 and Python 3.

```sh
npm ci
npm run build    # writes dist/
npm test         # build first, because the browser tests open dist/
```

The browser tests use the browser in the `CHROMIUM` environment variable, `/usr/bin/chromium`, or the one that
`npx playwright install chromium` downloads. They are skipped if there is none. The tests take about two minutes.
To run them in a container, without a GPU, use `docker build -f tests/Dockerfile .`

## Where things are

| Folder | Contents |
|---|---|
| `src/lang/` | The compiler and the runtime. A program goes through `lex`, `parse` and `check`, which works out types and units and writes JavaScript or GLSL. `gpu` makes shaders, `flow` and `flows` solve equations, `learn`, `tape` and `aim` compute derivatives, `fields` finds the steps for a field, `prove`, `trial`, `reader`, `ways` and `algebra` check claims (DESIGN.md says how), `why` and `ask` make explanations, `film` and `captions` handle narration, `faces` knows the typefaces, `table` reads tables, and `std` is the library. |
| `src/stage/` | Pictures in the browser. `stage` runs one program on one canvas, `gl` and `shaders` use the GPU, `soft` and `glsl` run the same shaders on the CPU, `draw` draws shapes and text, `sheets` draws groups as one picture, `materials` computes fills, `photos` and `texts` load files, `grab` and `hands` handle dragging, and `sound` plays sound. |
| `src/ui/` | The editor with its dials, help and proofs, and the players for films. |
| `src/embed/` | `exhibit.js`, for other web pages. |
| `src/node/` | `exhibit.mjs`, the command line tool. `canvas` and `svg` draw without a browser, `score` lists what is heard in a film, with its `numbers` in words, `mix` puts that together from recordings (`narration` lays the sentences out, `bars` finds those of the music, and `levels` measures and filters sound), and `woff2` reads the font files. |
| `src/site/` | The website. `build.mjs` writes the pages. |
| `programs/` | The programs on the site. The ones in `agents/` were written by an AI agent and are kept as it saved them. |
| `films/` | The programs of the films on the site, with a [README](films/README.md) about how to change one. |
| `tests/` | The tests. |
| `tools/` | Scripts for the pages of the films, the fonts, the narration, the pictures in the README and the source snapshot on the site. |

## Adding a program

Put it in `programs/` and list it in `src/site/catalog.js`, or in `src/site/wall.js` for a small one. The
tests check that it compiles, that it draws something at several moments, that its claims hold, and that the
browser and the command line tool compute the same pixels.

## Changing the language

The syntax is described in `src/site/manual.js`, and each library function has its description next to its code
in `src/lang/std.js`. The language page, the `words` command and `llms.txt` are generated from those two files,
and the build runs every example in them.

A change to the language needs a test of what it does and, if it can be used wrongly, a test of the error
message. `tests/claims.txt` is a list of claims with the result that each must have. If you change the prover, add
to that list.

## Documentation and messages

Say what a thing does, using its real name and its numbers. An error message says what is wrong and where, and
then what to write instead. The pictures, timings and transcripts on the site are produced by the build, so
don't edit them by hand. Avoid sales language and filler words (a test looks for some of them).

## Pull requests

Keep one change to a pull request, and run `npm run build` and `npm test` before you send it, because pull
requests aren't tested automatically. By contributing you agree that your contribution is licensed under the
[MIT license](LICENSE).
