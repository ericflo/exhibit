# Exhibit

Exhibit is a programming language for interactive explanations on web pages. A program draws a moving
picture, and readers can change it by dragging the numbers in the code. A `?` after a call shows how its
value was computed. A `keep` line makes a claim, for example that an area stays the same, and Exhibit
tries to prove it.

[Website](https://exhibitlang.com) ·
[Films](https://exhibitlang.com/films/) ·
[Playground](https://exhibitlang.com/play/) ·
[Lesson](https://exhibitlang.com/learn/) ·
[Language reference](https://exhibitlang.com/language/)

[![A black hole. Gravity bends the light of the disk behind it up over the top.](docs/hole.png)](https://exhibitlang.com/play/#hole)

This black hole is drawn by [15 lines of Exhibit](programs/hole.exhibit). For each pixel, the program
follows a ray of light back from the camera while gravity bends it.

An earlier version of the language had functions such as `planet()` and `prism()`. The pictures looked
good, but reading the programs taught you nothing, because the explanation was hidden inside those
functions. The library now has only general parts such as shapes, graphs, flows, pixels and sound, so a
program for a black hole has to contain the physics.

## An example

```
-- rectangles with the same area
w = 2cm..8cm
pane = rect(w, 16cm² / w)
pane #coral
"{pane.area}".above(pane)
keep pane.area == 16cm²
```

![A rectangle that gets wider and lower while its area stays at 16 square centimeters](docs/pane.gif)

`w` is a range, so it moves between 2 cm and 8 cm by itself until a reader drags it, in the code or by
pulling on the picture. Lines without a name are drawn. The last line is a claim, and Exhibit proves it
for every `w`:

```
$ node exhibit.mjs prove pane.exhibit
proved  keep pane.area == 16cm²   for every w
```

## What is in the language

| Syntax | What it does |
|---|---|
| `0°..90°` | A range, which plays by itself and can be dragged. Ranges work between numbers, colors, points, lists and pictures. |
| `y'' = -9.8m/s²` | An equation for how something changes. Exhibit solves it while the program runs. |
| `fib(6)?` | Shows how a value was computed. A formula is worked out line by line, and a recursive function becomes a tree of its calls. |
| `keep a² + b² == c²` | A claim. Exhibit tries to prove it, and if it can't, it tests many values and reports any that break the claim. |
| `film { "Watch the ball." ball }` | A narrated film. Each picture is shown for as long as its sentence takes to say. Films can have scenes, captions, and pictures that wait for a word. |
| `∇f(x)` | The derivative of a function, or its gradient at a point, by automatic differentiation. It also works if the function contains a simulation or runs for every pixel. |
| `paint(f)`, `view(f, from: p)` | Run a function for every pixel, on the GPU. |
| `sound(f)` | Plays a function of time. |
| `9.8m/s² * 3s` | Units are checked before the program runs. |
| `table("planets.csv")` | Reads data from a file. `planets.radius` is a column, and `planets.where(moons: 0)` are some of the rows. |

<p>
<a href="https://exhibitlang.com/play/#sunflower"><img src="docs/sunflower.png" width="32%" alt="1,200 dots in the spiral of a sunflower head"></a>
<a href="https://exhibitlang.com/play/#weather"><img src="docs/weather.png" width="32%" alt="The Lorenz system, with 1,500 runs that have begun to separate"></a>
<a href="https://exhibitlang.com/play/#napoleon"><img src="docs/napoleon.png" width="32%" alt="Napoleon's theorem"></a>
<a href="https://exhibitlang.com/play/#ask/sort"><img src="docs/sort.png" width="32%" alt="The path of each number through a sort"></a>
<a href="https://exhibitlang.com/play/#mercury"><img src="docs/mercury.png" width="32%" alt="Drops of mercury above a desert"></a>
<a href="https://exhibitlang.com/play/#traffic"><img src="docs/traffic.png" width="32%" alt="Traffic jams on a ring road that has no bottleneck"></a>
</p>

The programs for these pictures are in [programs/](programs). [tools/pictures.mjs](tools/pictures.mjs)
draws the pictures.

## Films

The [films](https://exhibitlang.com/films/) on the site are narrated explainers of 3 to 5 minutes, mostly about new
papers on machine learning. Their programs have 800 to 2,500 lines and are in [films/](films).

<p>
<a href="https://exhibitlang.com/films/crossed-wires/"><img src="films/crossed-wires/poster.webp" width="24%" alt="Crossed Wires: colored wires that cross above the title"></a>
<a href="https://exhibitlang.com/films/mind-the-gaps/"><img src="films/mind-the-gaps/poster.webp" width="24%" alt="Mind the Gaps: the title on three buses"></a>
<a href="https://exhibitlang.com/films/one-line/"><img src="films/one-line/poster.webp" width="24%" alt="One Line: an AI's first tries at a maze"></a>
<a href="https://exhibitlang.com/films/open-book/"><img src="films/open-book/poster.webp" width="24%" alt="Open Book: a blue book called “Wrong book”, cut from card"></a>
</p>

## Using it

### On a web page

Download [exhibit.js](https://exhibitlang.com/exhibit.js) (317 KB gzipped, no dependencies) and put a
program in the page:

```html
<script src="exhibit.js"></script>
<script type="text/exhibit" data-code>
circle(1..3) #coral
</script>
```

With `data-code`, the program is shown next to its picture and readers can edit it. `data-height="400"`
sets the height of the picture in pixels, and `data-fill` makes it fill the window or the element around
it. Files that a program reads are looked for next to the page. Programs are compiled to JavaScript in the browser, so a page with a Content Security Policy has to
allow `unsafe-eval`.

A page can also put a program into an element with JavaScript, move its dials and read its values:

```js
const figure = Exhibit.show(document.querySelector("#here"), "w = 2cm..8cm\nsquare(w)", { code: true });
figure.set("w", 0.5);  // the middle of the range. null lets it play again
figure.value("w");     // "5 cm"
figure.pause();        // and play(), restart()
```

### From the command line

[exhibit.mjs](https://exhibitlang.com/exhibit.mjs) is a single file for Node 20 or later. It doesn't need
a browser or a GPU. With the example above saved as `pane.exhibit`:

```sh
curl -O https://exhibitlang.com/exhibit.mjs
node exhibit.mjs check pane.exhibit              # find errors
node exhibit.mjs prove pane.exhibit              # check the claims
node exhibit.mjs ask pane.exhibit "16cm² / w"    # show how a value is computed
node exhibit.mjs draw pane.exhibit pane.png      # or .svg, .gif, .mp4, .wav
node exhibit.mjs page pane.exhibit pane.html     # a web page that works offline
```

Videos and GIFs need ffmpeg. Without arguments the tool lists all of its commands and options.

### With an AI agent

Give the agent [llms.txt](https://exhibitlang.com/llms.txt), which is the whole reference in one text
file, and `exhibit.mjs`, which it can use to check programs and look at the pictures.
[This page](https://exhibitlang.com/agents/) shows three programs that Claude Opus 5.6 wrote with only
those two files, and the problems it ran into.

## Status

This is the first public version, from December 2026, and the syntax may still change.
[DESIGN.md](DESIGN.md#not-supported-yet) lists what isn't supported yet. Pictures that are computed for
each pixel need WebGL 2. The browser tests run in Chromium. The site has also been tried in
Firefox and WebKit.

## Development

You need Node 24 and Python 3.

```sh
npm ci
npm run build                                   # writes the site, exhibit.js and exhibit.mjs to dist/
python3 -m http.server --directory dist 8000    # serves the site at http://localhost:8000
npm test                                        # takes about two minutes
```

The browser tests are skipped if there is no Chromium. [CONTRIBUTING.md](CONTRIBUTING.md) explains where
things are, and [DESIGN.md](DESIGN.md) has the details of how the language behaves.

## License

Exhibit is available under the [MIT license](LICENSE).

The fonts in `src/fonts` are subsets of Schibsted Grotesk, Recursive and Noto Sans, under the SIL Open
Font License. Their licenses are in the same folder. The typefaces in `src/fonts/faces`, which programs can use
by name, are under the same license, and [LICENSES.txt](src/fonts/faces/LICENSES.txt) names their authors. The narration in `src/voice` is synthetic speech,
generated with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), which is under the Apache 2.0
license.
