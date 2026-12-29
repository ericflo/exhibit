# Design notes

These are the decisions behind Exhibit and the reasons for them. The
[language reference](https://exhibitlang.com/language/) describes the syntax, and
[CONTRIBUTING.md](CONTRIBUTING.md) describes the code.

## Goals

Exhibit is for small programs that draw a picture to explain something. A reader can move the picture,
ask how a value was computed, and change the code, so a program should be short enough to read next
to its picture.

An earlier version had functions such as `planet()` and `prism()`. The pictures looked good, but
reading the programs taught you nothing, because the explanation was hidden inside those functions.
The library now has only general parts such as shapes, graphs, flows, pixels and sound, so a program
for a black hole has to contain the physics.

Units are checked before a program runs. A claim is only called proved if there is a proof, and the
explanation of a value is made from the same calls that computed it.

The pictures, checks, error messages, timings and transcripts on the site are generated from the code
in this repository. The page for agents shows the prompt that the agent was given, its programs and
drafts, and the problems it reported.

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

- Definitions are `name = value` and `f(x) = value`. Nothing is reassigned, and the order of the
  lines doesn't matter.
- A block draws everything in it that has no name, and a program is a block.
- A number in front of something multiplies it: `3x`, `2(a + b)`, `9.8m/s²`. Two names need a `*`.
- `1..9` is a range and `[1..9]` is a list. Lists are numbered from 1.
- A color such as `#coral` after a number colors that number wherever it is used, including the
  source. At the end of a calculation it belongs to the result, so in `n * (n - 1) / 2 #blue` the 2
  is not blue. `#ink` and `#paper` are the text color and the background color of the page.
- `x.f(y)` means `f(x, y)`. Functions can be defined by cases.

## Numbers and units

- Every number has a dimension, and dimensions are checked before anything runs.
- Results are shown in the units they were computed from, unless another prefix reads better:
  `0.0049 km` is shown as `4.9 m`. At least three significant digits are kept.
- A plain 0 fits any axis. `2.4s` is a time wherever only a time makes sense, even if the program
  defines its own `s`.
- A percentage is printed with its `%`, so `"{share}%"` is an error.
- `round(x)` only takes plain numbers. With a unit, the step has to be given, as in `round(d, 1day)`.
- Two numbers are equal if they differ by less than a billionth. The billionth is relative to the
  unit and to the smallest amount of that kind in the program, so that one nanometer isn't equal
  to two.

## Ranges

- Anything made of numbers can be interpolated: colors, points, lists, records, shapes and whole
  arrangements. Lists need the same length.
- A range that is used as a value is called a dial. It plays until a reader takes hold of it. A full
  turn keeps going round, time only runs forward, and other dials turn back at their ends.
- With `by`, a dial moves in steps, and each step gets the same time.
- In a loop or a list, a range counts up. A range such as `90°..-90° by 5°`, written out in numbers, is
  empty and therefore an error. If its ends are computed, as in `1..n - 1`, it can be empty.
- Editing a program keeps the clock and the dials that are held. If the program has a flow in it,
  the flow starts again.

## Flows

- `flow start { x' = … }` is a differential equation with a starting value. It is solved with the
  fourth-order Runge–Kutta method, in four steps per frame or more if something changes fast.
- A `when` acts at the moment its condition becomes true, and acts again only after the condition has
  been false. All of its changes happen at the same instant, and at the instant `y == 0`, y is exactly 0.
- If an equation has no value any more, that variable stays where it is. For example, `h' = -√h` empties
  a tank, and h stays at 0. A variable that grows without limit becomes ∞.
- When a number in the equation changes, the flow goes on from where it is. When the starting value
  changes, it starts again. While the value is being dragged, the flow is drawn as if it had always
  started there, so that a whole path can be dragged into shape.
- A flow can be asked for any moment, as in `b(2s)`. The answer is as accurate between two steps, or
  in the middle of a bounce, as it is at a step. If a flow depends on something else that moves, it
  uses the position from that same moment, so the frame rate doesn't change where things go. The
  exception is a dial that plays while a flow uses it, because the flow gets one value per frame.
- Two flows with the same equation, starting value and inputs are the same flow. This holds even if
  the inputs came through a list, a record or another function.
- `stop` leaves a flow where it is, `stop x` gives it the value x, and `again` sets everything back
  to the start except what the same event sets. That is why `when landed => again, tries += 1` can
  count.
- `w' = …` applies to all of w at once if w is a list of numbers or a record of them.
- A trail follows a flow back through its own past, and it breaks where an event moved the point.
- A function of a point that contains a flow is a field. It runs on the GPU, six steps a frame. In a
  field, a `when` acts in each step for as long as its condition is true.

## Pictures

- The view is fitted to the picture automatically, using the ends of the dials and up to 15 seconds of
  movement.
- Labels, dots and lines have a fixed size on screen. A label that would be wider than the picture is
  shrunk to fit the longest text it will show, so that its size doesn't change while it counts.
- Text, numbers, lists and explanations that have no position are stacked. Everything else is drawn
  where the program puts it.
- The first line is at the back. A loop draws its first line for every iteration before it draws the
  second line for any of them. A painting is always behind the rest.
- `.glow` adds light to what was drawn before it. Something drawn later covers it.
- If there are more than 200 dots, they get smaller as the number grows.
- Colors up to white come out as written. Brighter colors glow, and then one tone curve is applied to
  the whole picture so that nothing is clipped.
- The numbers from a `random` depend on its position among the `random` calls in the program, so adding
  an unrelated line doesn't change them.
- Dragging a picture searches for the numbers in the source that would put the point under the
  pointer, and rewrites them.

## Pixels

- A painting always shows the square from −1 to 1, and more at the sides if there is room.
- Shaders can't recurse. A function that runs for every pixel can still call itself if that is the
  last thing it does, because it is compiled to a loop. The loop ends after 10,000
  iterations.
- A flow in a pixel takes up to 1,000 steps. If it hasn't ended by then, it ends where it is, with its
  first `stop`.
- A pixel is black if its color has no value, such as the root of a negative number.
- The compiler produces GLSL for the GPU and JavaScript for the CPU from the same source. The command
  line tool doesn't use the GPU, so it compiles the GLSL to WebAssembly. The tests compare pixels
  between the browser and the command line tool, and pixels with their explanations.
- Clicking on a pixel runs its function again for that one point and records the steps.

## Slopes

`∇f` is computed by automatic differentiation, in reverse mode on the CPU and in forward mode in a
shader, so it is exact up to rounding. If f contains a flow, the derivative is taken through each step
of the solver, and through the instant of a bounce. The compiler rejects what it can't differentiate:
pictures, a flow of several things, a flow in a shader, and the slope of a slope.

## Claims

`prove` gives one of four results for each claim.

**Proved**: true for all values of the dials. If some values have to be left out because the claim divides by
zero there, the answer says "where both sides have a value".

**Held**: true at all the settings that were tested. The answer says how many there were.

**Broken**: false. The answer gives values for which it is false.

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

The kind of picture depends on the calls that were made. A formula is written out line by line, a
sort becomes a path for each item, and a recursive function becomes a tree. If a function of a pixel
called itself with a point, the picture shows where the point went.

## Films

A picture stays until the next one. A dial such as `0s..20s in 10s on "hard"` starts when its word is
spoken and goes on during the sentences after it. Without a recording, the timing is estimated from
the words. `tools/narrate.py` makes a recording with the time of each word, and leaves room for
movements that take longer than their sentence.

## Sound

`sound(f)` is part of the picture. It can be faded, put in a loop, or left out by an `if`. It is
computed on the CPU in blocks, a tenth of a second ahead, from the function that the latest
frame made. Each block is shifted to where it best meets the one before, so that a dial can be dragged
without clicks. Sound starts when somebody presses the word `sound`, and only one program plays at a
time.

## Error messages

An error message says what is wrong and where, and gives the text to type instead if there is one.
Habits from other languages, such as `let`, `return`, `//` and `xs[0]`, have messages of their own in
`src/lang/habits.js`. A broken program must never crash the compiler, and the tests try thousands of
them.

## Not supported yet

- Slopes through a flow of several things, or through a flow in a shader.
- `when` in a flow that is made of a list.
- Trails inside a function that calls itself.
- More than one painting at a time in a program.
- Paintings in browsers without WebGL 2. The command line tool draws them on the CPU, but the browser
  version shows a message instead.

## The look of the site

The site is laid out like an exhibition. Each part of the language has a section (a "wall" in the
code) with its own background color, where the program sits directly on that color next to one large
punctuation mark. Headings are in Schibsted Grotesk and programs in Recursive Mono. Anything that moves
has its program beside it.
