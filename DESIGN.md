# Design notes

These notes describe how Exhibit behaves where the [language reference](https://exhibitlang.com/language/)
is brief, with the reason where there was a choice. [CONTRIBUTING.md](CONTRIBUTING.md) describes the code.

## Goals

Exhibit is for small programs that draw a picture to explain something. A reader can move the picture,
ask how a value was computed, and change the code, so a program should be short enough to read next
to its picture.

The library has only general parts such as shapes, graphs, flows, pixels and sound. With a function that
draws a whole planet, a program would be shorter, but its reader couldn't see how the planet works.

## Syntax

Functions and formulas look like ordinary math notation. The table lists the other main parts of the
syntax.

| Syntax | Meaning | Example |
|---|---|---|
| `a..b` | a range | `w = 4cm..10cm` plays by itself, can be dragged, and is the domain of the proofs |
| `x' = …` | a rate of change | `at'' = -at / \|at\|³` is an orbit |
| `f(x)?` | the steps behind a value | `sort(shuffle([1..48]))?` |
| `keep …` | a claim | `keep pane.area == 16cm²` is proved for every `w` |
| `"…"` in a `film` | narration, which also sets the timing | `"Watch the ball."` |

- Definitions are `name = value` and `f(x) = value`. The order of the lines doesn't matter, because
  nothing is reassigned. The exception is a film, where a line below a sentence can give a name another value from
  there on.
- Lines that are indented more belong to the line above them. They can be the body of a function, a loop or a flow, the
  sentences of a scene, or the pictures that a function gets, as below `row(1)`. In one line, braces do the same:
  `row(1) { a; b }`. Braces can also go over several lines, as in programs from before the language had blocks by
  indentation.
- What follows a function in its line is for the whole block below it, so `row(1).at(0, 3) #red` is a red row at (0, 3).
  The lines go to the first function that still misses an input and takes pictures, and otherwise to the last one.
  `group` only takes pictures together, as in `group.at(0, 3)`.
- A program is a block, and a block draws everything in it that has no name.
- A number in front of something multiplies it: `3x`, `2(a + b)`, `9.8m/s²`. Two names need a `*`,
  because `ab` is a name of its own.
- `1..9` is a range and `[1..9]` is a list. Lists are numbered from 1.
- A color such as `#coral` after a number colors that number wherever it is used, including the
  source. At the end of a calculation it belongs to the result, so in `n * (n - 1) / 2 #blue` the 2
  is not blue. `#ink` and `#paper` are the text color and the background color of the page.
- A text goes on in the next line if that line is indented more than the one in which it began. The line break counts
  as a space, so a paragraph fits beside its picture.
- `x.f(y)` means `f(x, y)`. If the library has a function with the same name, the program's own is used.
- The cases of a function are tried from top to bottom. A case that can never be reached is an error.
- Functions are values. A list, a record or an `if` can hold different ones, as in
  `x.draw(x.color) for x in [(draw: ball, color: #red), (draw: box, color: #blue)]`.
- If a function calls itself more than once, its results are remembered while a frame is computed. That is done when
  its inputs are numbers, points, texts or yes and no, and when it draws nothing and has no clock or dial in it.
- A function that gets a block, as in `card { a; b }`, has it as one picture, and can also use the list of its lines.
- A function without a name can have its lines below it as well, as after `square(2).fill p =>`. If something follows
  it, it is in parentheses, `fill(p =>).spin(20°)`, and its lines are still below.

## Numbers and units

- The dimension of every number is checked before anything runs.
- Results are shown in the units they were computed from, unless another prefix reads better:
  `0.0049 km` is shown as `4.9 m`. At least three significant digits are kept.
- 0 can be written without a unit, as in `y == 0` or `.at(3m, 0)`.
- If a program defines its own `s`, `3s` is an error, because it could also mean three times that number.
  Where only a time makes sense, as in `0..1 in 3s`, it is a time.
- A percentage is printed with its `%`. `"{share}%"` would print two of them, so it is an error.
- `round(x)` only takes plain numbers. With a unit the step has to be given, as in `round(d, 1day)`,
  because the same length rounds differently in meters and in feet.
- Two numbers are equal if they differ by less than a billionth of the larger one. Near zero, the
  billionth is taken of the unit, or of the smallest amount of that kind in the program if that is less.
  Otherwise one nanometer would be equal to two. Whole numbers below 10¹⁴ have to match exactly.

## Tables and files

- `table("planets.csv")` is a list with a record for each row of the file. The names of its parts come from the first
  line, written as names of the language, so `First flight` becomes `firstFlight`. A unit after a name, as in
  `radius (km)`, is the unit of the numbers in that column. If the first line has only numbers, the rows are lists.
- A text with several lines is the table itself, `table("` with the rows below it, so a small table can stand in the
  program.
- A column has one type: numbers, percentages, angles, `yes` and `no`, colors or text. Numbers with a word among them
  are text, and a message about such a column names the row with the word. A missing number is an error.
- `planets.radius` is the list of all radii. This works with any list of records, and `points.x` with any list of
  points. A part is found before a function with the same name.
- `where` takes a test, as in `xs.where(> 2)`, or the names of parts, as in `planets.where(moons: 0, radius: > 3000km)`.
- The compiler reads the files, because the types and names of the columns depend on them. Their names have to be
  written in quotes for that reason, and can't be computed. In a browser, a program starts when its files have come.
- Claims about the data are proved with the numbers as they are written in the file.
- The editor shows the cells of a table in the program as what they are, and their numbers can be dragged like others.
  The columns beside them stay where they are.

## Ranges

- Anything made of numbers can be interpolated: colors, points, lists, records, shapes and whole
  arrangements. Lists need the same length.
- A range that is used as a value is called a dial. It plays until a reader takes hold of it. A full
  turn keeps going round, time only runs forward, and other dials turn back at their ends.
- With `by`, a dial moves in steps of equal duration, `1..9 by 1`. If there is a function after `by`, as in
  `0..3 by spring`, the dial goes by that. The function gets a number that goes evenly from 0 to 1 and returns how far the
  dial is, where 0 is its beginning and 1 its end. With several stops, each part goes by it.
- In a loop or a list, a range counts up by 1. A range with a unit needs a `by`, because `0m..5m` and
  `0cm..500cm` are the same range and would otherwise have different numbers of steps.
- `90°..-90° by 5°` is an error, because the range counts up and there is nothing in it. If the ends of a
  range are computed, as in `1..n - 1`, it can be empty.
- Editing a program doesn't reset the clock or the dials that a reader has moved. A flow in the program
  starts again.

## Flows

`flow start { x' = … }` is a differential equation with a starting value. It is solved with the fourth-order
Runge–Kutta method, in four steps per frame, or more if something changes fast. If even the shortest step is
too long, the program stops with an error.

- A `when` acts at the moment its condition becomes true, and acts again only after the condition has
  been false. All of its changes happen at the same instant, and at the instant `y == 0`, y is exactly 0.
- If an equation has no value any more, that variable stays where it is. For example, `h' = -√h` empties
  a tank, and h stays at 0. A variable that grows without limit becomes ∞.
- When a number in the equation changes, the flow goes on from where it is. When the starting value
  changes, it starts again. While the value is being dragged, the flow is drawn as if it had always
  started there, so that a whole path can be dragged into shape.
- A flow can be asked for any moment, as in `b(2s)`. The answer is as accurate between two steps, or
  in the middle of a bounce, as it is at a step.
- If a flow depends on something else that moves, it uses the position from that same moment, so the frame
  rate doesn't change where things go. The exception is a dial that plays while a flow uses it, because the
  flow gets one value per frame.
- Two flows with the same equation, starting value and inputs are the same flow. This holds even if
  the inputs came through a list, a record or another function.
- `stop` leaves a flow where it is, `stop x` gives it the value x, and `again` sets everything back
  to the start except what the same event sets. That is why `when landed => again, tries += 1` can
  count.
- `w' = …` applies to all of w at once if w is a list of numbers or a record of them.
- A trail shows where a flow has been, with a gap wherever an event moved the point.

A function of a point is a field if it contains a flow with `lap`. It runs on the GPU, on a grid of 360 cells
from −1 to 1. In each step a cell only sees the cells next to it, so something that spreads fast needs many short
steps. A field takes between six and 64 of them per frame, depending on the numbers in its equation. If 64 aren't
enough, the error message says which factor of `lap` would work. In a field, a `when` acts in each step for as
long as its condition is true.

## Pictures

- The view is fitted to the picture automatically, using the ends of the dials and up to 15 seconds of
  movement.
- Labels, dots and lines have a fixed size on screen. A label that would be wider than the picture is
  shrunk to fit the longest text it will show, so that its size doesn't change while it counts.
- Text, numbers, lists and explanations that have no position are stacked. Everything else is drawn
  where the program puts it.
- The first line is at the back. A loop draws its first line for every iteration before it draws the
  second line for any of them. `p.behind` is drawn behind the rest of the page. In a film, it stays in front of
  what stands above the sentences of its scene. A painting is always behind the rest.
- With `frame(w, h)`, the picture shows exactly this part of the plane, and the sizes of text, lines and dots
  are in its units. Without a frame they stay the same on screen, and the view fits the picture.
- A group that is faded, clipped, blurred or has a shadow is drawn as one picture first. Shapes that overlap in
  it don't show through each other.
- Two shapes that only touch have no line between them. A pixel on the common edge would let a part of the
  background through, so the shape that is drawn first goes on for 1.5 pixels under the other one.
- `fill(p => …)` computes the color of each point of a shape on the GPU. `p` is the point before the shape was
  moved, so a pattern moves with its shape. The result is kept while nothing in it changes. If it changes in
  every frame and the GPU can't keep up, it is computed with fewer points until it stops.
- A typeface that a program names is loaded when the program is. Until its file has arrived, the text is in the
  main typeface, and then everything is measured again.
- Something at an infinite or undefined point isn't drawn, and a curve has a gap there. The command line tool
  mentions it.
- `.glow` adds light to what was drawn before it. Something drawn later covers it.
- If there are more than 200 dots, they get smaller as the number grows.
- Colors up to white come out as written, unless something in the picture is brighter than white. Then the
  bright part glows, and the brightest tones of the whole picture are compressed with one curve so that nothing
  is clipped.
- The numbers from a `random` depend on its position among the `random` calls in the program, so adding
  an unrelated line doesn't change them.
- Dragging a picture searches for the numbers in the source that would put the point under the
  pointer, and rewrites them. A `(0, 0)` is only changed if nothing else works, because it is usually the place
  where a picture is attached.

## Pixels

- A painting always shows the square from −1 to 1, and more at the sides if there is room.
- Shaders can't recurse. A function that runs for every pixel can still call itself if that is the
  last thing it does, because it is compiled to a loop. A pixel that needs more than 10,000 iterations is black.
- A flow in a pixel takes up to 1,000 steps. If it hasn't ended by then, it ends where it is, with its
  first `stop`.
- A pixel is black if its color has no value, such as the root of a negative number.
- The compiler produces GLSL for the GPU and JavaScript for the CPU from the same source. The command
  line tool doesn't use the GPU, so it compiles the GLSL to WebAssembly. The tests compare pixels
  between the browser and the command line tool, and check that the steps shown for a pixel lead to its color.
- Clicking on a pixel runs its function again for that one point and records the steps.

## Derivatives

`∇f` is computed by automatic differentiation, in reverse mode on the CPU and in forward mode in a
shader, so it is exact up to rounding. If f contains a flow, the derivative is taken through each step
of the solver, and through the instant of a bounce. The compiler rejects what it can't differentiate:
pictures, a flow of several things, a flow in a shader, and another derivative.

## Claims

`prove` gives one of four results for each claim.

**Proved**: true for all values of the dials. If some values have to be left out because the claim divides by
zero there, the answer says "where both sides have a value".

**Held**: true at all the settings that were tested. The answer says how many there were.

**Broken**: false. The answer gives values for which it is false: of the dials, and of the items of the loops around the
claim, such as `when p.name = “Venus”`. Of a claim with `and`, it only shows the part that is false.

**Untried**: the program never reached the claim, for example because nothing calls the function that it is in.

`src/lang/trial.js` runs the program first, at all settings of the dials if there are at most 6,000 and at about
600 otherwise, and it runs flows for 30 seconds. Then `reader.js` goes through the program again with a letter
in place of each dial, using exact fractions, roots, sines, exponentials and logarithms (`algebra.js`), and
`ways.js` tries to prove the claim from that. Some claims come out as an identity. Sums can be proved by
induction, and statements about whole numbers by their remainders or one number at a time. For inequalities
there are interval bounds that are rounded outward, and the argument that a difference is positive at one end
of a range and only grows from there. A quantity in a flow is conserved if its derivative is zero and all
events leave it unchanged.

This means that the program is read in two independent ways. They are compared at some of the settings, and if
they disagree about a number, the claim isn't called proved. The two also differ in how they treat rounding. A
running program counts two numbers as equal if they agree to nine digits, whereas the proof needs them to be
equal exactly, so `355/113 == π` is broken and `0.1 + 0.2 == 0.3` is proved.

A claim in a loop is about all of its iterations, and one in a function is about all possible inputs, including
those that the program never uses.

## Explanations

The explanation of a value is made from the same calls that computed it. What `f(x)?` draws depends on those
calls. A formula is written out line by line, a sort becomes a path for each item, and a recursive function
becomes a tree. If the function for a pixel calls itself with a new point each time, the picture shows the path
of those points.

## Pages

`frame(1080, 1350, 64)` is a page with a margin of 64. Texts, rows, columns, tables and boxes without a position
of their own stand below each other on it, beginning in the upper left corner. Shapes are drawn where their
coordinates say. `left`, `right`, `top` and `bottom` are the edges of the page inside its margin, and a picture
that is placed with them touches the edge: `title.at(right, top)` ends at the right edge, however long it is. With
only one side, as in `title.at(center)`, it is still a line of the page. In `frame(1080, 1350, 64, center)`, all lines
stand in the middle. `frame(1080, 1350, 64).at(0, 339)` moves the page, and everything that is placed by its edges moves
along.

A text that is wider than the page goes on in more lines, and `title.wrap(width: 500)` does the same for a narrower
column. The lines are about equally long. They end where the sentence can be divided: before a preposition or after
a comma, and not between "the" and its noun.

In `row(20, bottom)`, texts of different sizes stand on the same line. The box behind some words of a text is as high
as the typeface needs, so letters such as g fit into it.

`#ink`, `#paper` and `#sheet`, and all colors that are mixed with them, depend on the paper that they are used
on. A film can define `blue = mix(#2d70fd, #ink, 0.2)` once and have a deeper blue on light paper and a
brighter one on dark paper.

## Films

A film is written like a script. Each sentence stands on a line of its own, with the picture that is seen while
it is said under it. A long sentence can be divided where the picture changes, and its parts are still read as
one sentence.

- What is drawn before the first sentence of a scene stays for the whole scene. A `+` in front of a picture
  keeps the picture of the sentence before it and adds to that.
- If something is in two pictures in a row, it moves from its old place to its new one. That goes for the same
  text with its box, for a shape that is drawn by the same line of the program, for a picture that has a name, also as a
  part of another one, and for items of a loop with the same `name`. Numbers in a loop, and the letters of a text,
  are known by their value, or by their place if the loop names it, as in `for i, x in xs`.
  What a function draws has a name if its first input is a text, or a record with a `name`. With another name it is
  another thing: after `title("One") by wipe`, `title("Two") by wipe` is wiped in too. Two calls with numbers are told
  apart by them: after `card(1); card(2)`, `card(2)` is still the second card. If none of the numbers is there again, the
  calls go together in order, and `bar(2)` grows into `bar(3)`.
  What looks the same in both stays in place, and if a loop in it does, so does everything around the loop.
  If there are only one or two shapes, one can also turn into another that isn't more than four times as large.
  Everything else fades in or out.
- A range such as `0..1 in 2s` plays when the picture comes that it is in, and stays at its end. With a word, as
  in `0s..20s in 10s on "hard"`, it starts when the word is spoken and goes on during the sentences after it. With
  `by 1`, it moves in steps that all take the same time. A flow starts with its picture as well.
- `by`, `on`, `after` and `every` say how and when a picture comes: `card(x) for x in cards by rise every 0.2s`.
  A motion of your own is a function of the picture with a range among its inputs, `drop(p, y = 3..0 in 0.8s) = p.at(0, y)`.
  The range plays while the picture comes and backward while it goes, and its time is how long that takes. If it shouldn't
  be slow at both ends, it can go by a function, `y = 3..0 by falling in 0.8s` with `falling(k) = k²`. A motion can also take
  a number, `turning(p, k) = p.spin(90° * (1 - k)).fade(k)`, which goes evenly from 0 to 1.
  A new picture comes a quarter of a second after its sentence begins, when the old one is leaving. With `by cut`
  it is there at once.
- What joins a list in the middle of a sentence comes in at that moment, as in `card(x) for x in 1..n by pop` when `n`
  grows. So does a picture with a condition when that becomes true.
- `on "word"` is when the narrator begins the word, and `after "word"` when it has been said. A time can be added to both,
  also one that is computed: `dot(k) on "word" - 0.3s + 0.1s * k for k in 1..5`.
- Pictures that are defined outside of the film can wait for words too, and so can the ranges in them. What happens inside
  a figure is said there, `lamp = circle(1).ink(#gray..#gold on "light" in 0.3s)`, and the script only says when the
  figure comes. The word is looked for from the sentence on below which the figure stands.
- `until` says when a picture goes, and `by` after it how: `ball until "gone" by fall`. The word can be in a later
  sentence of the scene, and then the picture stays during those before it. With `ball until next by fall`
  it goes when a sentence doesn't show it any more, and moves as usual as long as they do. The same motion works for
  both directions, because it runs backward here. `in` and `every` mean the same as for a picture that comes.
- `until end` keeps a picture for the rest of its scene. It is written below the sentence that brings it in, so the lines
  above the first sentence are for what is there from the beginning.
- Several pictures can wait for a word together, in the lines below `group until "two"`. They are laid out on the page as
  they would be without it. A picture that goes with the first word of a sentence takes no room on the page of that
  sentence.
- Below a sentence, `x = 3` gives a name another value, and from there on everything on the page that uses it has its new
  form. A figure is written once, above the sentences, and the lines below them say what changes: `known = 1`,
  `known = 2`. The same words as for pictures say when and how: `x = 3 on "three" in 1s`. A number that is given a time goes
  through the values in between. Everything else turns into its new form as a picture does between two sentences.
  `x = ..3` gets there while the sentence is said. In `designs = [...designs, skip]`, the name on the right side is
  the list from before.
- A name can have its first value below a sentence, although a picture above uses it. A text or a picture comes with that
  sentence then. A range such as `0..1 on "read"` has its first value until it starts, and what becomes true was
  false until then. A plain number needs a first value above, because nobody could tell what it was.

If the picture shows words that are said, they don't have to be typed twice: in `"It has *four sides*."`, the stars mark
some words, and below the sentence `said` stands for them, as in `title(said)`. Without stars it stands for the whole
sentence. A text that begins in the middle of a sentence can get its capital letter with `said.capital`.

Without a recording, the timing is estimated from the words. `tools/narrate.py` records the sentences from the score of a film
(see [Sound](#sound)). `exhibit mix` then lays them out, leaves room for movements that take longer than their sentence, and
writes down when each word is said. What waits for a word starts a tenth of a second before the word is said, because it looks
late otherwise.

A scene has its own names, and can have its own frame and paper. The change from one scene to the next is an
ordinary function of two pictures and a number from 0 to 1. A function of one picture, like those that bring in a
picture, works as well and brings the new scene in over the old one. With `scene "Results" by mix`, what is in
both scenes moves to its new place, as it does between two sentences.

`progress` goes from 0 to 1 over the whole film, and `scenes` is the list of its scenes, each with its title, its start
and its end on the same scale. With these, a film can draw a bar with a mark for each scene, and the marks are still right
when another recording takes longer.

`captions` above the first scene is for all scenes. The captions are drawn on top of everything, and take their ink from
the scene that is behind them, line by line.

`captions` breaks lines at the end of a phrase where it can. A line doesn't end with a word that belongs to the
next one, such as "the" or "of", and a caption doesn't go on into the next scene. If the picture changes after a
comma, a new caption begins there. A `|` and a `\n` in a sentence set the breaks by hand.

## Sound

`sound(f)` is part of the picture. It can be faded, put in a loop, or left out by an `if`. It is
computed on the CPU in blocks, a tenth of a second ahead, from the function that the latest
frame made. Each block is shifted to where it best meets the one before, so that the sound doesn't click while a
dial is dragged. Browsers only allow sound after a click, so it starts when somebody presses the word `sound`.
Only one program plays at a time.

The script of a film also says what is heard: how the narrator says a name, who speaks, and which music and sounds there are. A
program can't compute a voice or a piano, so it describes them, as in `music("a slow piano", tempo: 72)`, and names no
service. `exhibit score` lists all of it, with the words where each thing begins and ends, and a script can record the film from
that list. `exhibit mix` puts the recordings together and computes the sounds that are functions.

- A line about the sound stands where it would stand if it were a picture, and comes and goes at words in the same way. It doesn't
  count as the picture of its sentence. If a sentence has only a sound below it, the picture before it stays.
- Music goes on until other music begins, and a sound until it is over, also in later scenes. Two pieces of music change places
  on the bar line that is nearest to the word. With `by cut`, the second one begins exactly at the word.
- `say` and `voice` are about a film, a scene or a sentence, depending on where they stand. If two of them are about the same
  word, the one closer to it counts.
- A sound that belongs to something drawn stands in its function, as in `stamp(words) = { seal(words); thud }`. So it is heard
  wherever a stamp comes down, and the script doesn't have to mention it.
- `loud` is a factor, and 1 is right for most films. In a recording, that is 17 dB below the narrator for a sound and 21 dB for
  music. Whoever mixes it measures them first, so a formula doesn't have to be as loud as the others. On a page, `loud`
  multiplies the function.
- The sounds of a film are only computed for somebody who listens. If a film plays without sound, they take no time.
- The mix doesn't change how fast somebody speaks. It keeps the silences between the sentences, and makes one longer where the
  program has a pause or where something in the picture still moves. Then it writes down when each word is said, and the
  pictures follow that. So a film is a little longer or shorter with another narrator.
- The music is 6 dB louder where nobody speaks, and has less between 1 and 4 kHz where somebody does, because that is where
  speech is understood. Where its bars begin is found from the tempo in the program, by trying which beat fits its notes best. The
  film as a whole has -14 LUFS.

## Error messages

Habits from other languages, such as `let`, `return`, `//` and `xs[0]`, have messages of their own in
`src/lang/habits.js`. A broken program must never crash the compiler, and the tests try thousands of
them.

An error can also come up while a program runs, for example `xs[i]` when a dial moves i past the end of the
list. Then the last picture stays, and the message is shown until a frame works again.

## Not supported yet

- Derivatives through a flow of several things, or through a flow in a shader, and second derivatives.
- `when` in a flow that is made of a list.
- Trails inside a function that calls itself.
- Functions that are made in a loop, and a choice between functions for each pixel.
- More than one painting at a time in a program. The number of shapes with a `fill` isn't limited.
- Paintings in browsers without WebGL 2. The command line tool draws them on the CPU, but the browser
  version shows a message instead.

## The look of the site

The site is laid out like an exhibition. Each part of the language has a section (a "wall" in the
code) with its own background color, where the program sits directly on that color next to one large
punctuation mark. Headings are in Schibsted Grotesk and programs in Recursive Mono. Anything that moves
has its program beside it.
