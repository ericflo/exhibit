// llms.txt: the language in one text file, for language models. It is made from the same source as the language
// page, and every line of code in it is compiled first.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FACES } from "../lang/faces.js";
import { PALETTE, SECTIONS } from "../lang/std.js";
import { plain } from "../node/tell.js";
import { program } from "./html.js";
import { FORMS, MARKS, RULES, UNITS_BY_KIND } from "./manual.js";
import { worth } from "./language.js";
import { run } from "./session.js";

const SHOWN = [
  ["napoleon", "Points that can be dragged, and a claim that is proved for every position of C:"],
  ["flips", "Layout. A picture, a graph beside it with the same height, and a label for each:"],
  ["kepler", "A table in the program, and a claim about each of its rows:"],
  ["bus", "A narrated film:"],
  ["folds", "A film with scenes, a frame, captions, and a change from each scene to the next:"],
  ["laws/ball", "Motion from an equation:"],
  ["wall/swings", "Many things moving at once:"],
  ["tree", "A function that calls itself, and draws smaller copies of the picture inside it:"],
  ["pond", "A field. It has one value for each point, and each value depends on the ones around it:"],
  ["land", "A camera and a surface. A ray stops where land(at) is zero, and ∇land gives the direction that the surface faces there:"],
  ["hole", "A camera whose rays of light are bent:"],
  ["zoom", "A recursive function that runs for every pixel:"],
  ["sound/chord", "One function that is drawn as a curve and played as a sound:"],
  ["ask/sort", "The steps of a sort:"],
];
const tick = (s) => (s.includes("`") ? "`` " + s + " ``" : "`" + s + "`");
const form = ([code, says, around]) => {
  worth(code, around);
  if (!code.includes("\n")) return `- ${tick(code)}  ${plain(says)}`;
  return `- ${plain(says)}\n${code.split("\n").map((l) => "      " + l).join("\n")}`;
};

// What the tool prints for a program with an error.
const mistake = () => {
  const dir = mkdtempSync(join(tmpdir(), "exhibit-"));
  writeFileSync(join(dir, "sum.exhibit"), '"{4cm + 3s}"\n');
  const { out, ok } = run(dir, "node exhibit.mjs check sum.exhibit --json");
  rmSync(dir, { recursive: true });
  if (ok) throw new Error("The mistake was not found.");
  return JSON.stringify(JSON.parse(out), null, 2);
};

export const llms = () => `# Exhibit

> Exhibit is a programming language for interactive explanations on web pages. A program draws a picture, and people change it by dragging the numbers in the code or the picture itself. A ? after a call shows how its value was computed, and a keep line makes a claim that Exhibit tries to prove. A program can also play sound, or be a film with narration.

There are no imports, and a program doesn't set up a canvas, a draw loop or a page layout. This file describes the whole language.

## An example

${"```"}exhibit
-- rectangles with the same area
w = 2cm..8cm
pane = rect(w, 16cm² / w)
pane #coral
"{pane.area}".above(pane)
keep pane.area == 16cm²
${"```"}

Line 2 makes w a dial. It moves between 2cm and 8cm by itself, and a reader can drag it, in the code or by pulling on the picture. Line 3 names a picture. Lines 4 and 5 have no name, so they are drawn. Line 6 is a claim, and Exhibit proves it for every w.

## Rules

${RULES.map((r) => "- " + plain(r)).join("\n")}

## Ranges, rates of change, steps, claims and narration

${MARKS.map((m) => `### ${m.sign === "’" ? "x'" : m.sign === "“" ? '"…"' : m.sign}: ${m.title.toLowerCase()}

${plain(m.about)}

${m.forms.map(form).join("\n")}`).join("\n\n")}

## The rest of the syntax

${FORMS.map(([title, list]) => `### ${title}\n\n${list.map(form).join("\n")}`).join("\n\n")}

## The library

Inputs with a question mark after them are optional. Anything written f(p, …) can also be written p.f(…).

${SECTIONS.map((s) => `### ${s.title}\n\n${plain(s.about)}\n\n${s.items.map((i) => `- ${tick(i.sig)}  ${plain(i.doc)}`).join("\n")}`).join("\n\n")}

## Units

${UNITS_BY_KIND.map(([k, u]) => `- ${k}: ${u}`).join("\n")}

Write them right after a number, without a space: 9.8m/s². Results are shown in the units they were computed from.

## Colors

${Object.keys(PALETTE).map((c) => "#" + c).join(" ")}, or any hex code. #ink and #paper are the text color and the background color of the page.

## Typefaces

A name for .font("…"), with a weight after it as a word or a number: .font("Archivo Bold") or .font("Archivo 650"). Regular is 400, Medium 500, SemiBold 600, Bold 700, ExtraBold 800 and Black 900. Without a weight, it is the first one in the list.

${Object.entries(FACES).map(([name, [kind, , weights]]) => `- ${name} (${kind}): ${weights.join(", ")}`).join("\n")}

## Complete programs

${SHOWN.map(([name, says]) => `${says}\n\n${"```"}exhibit\n${program(name).src}\n${"```"}`).join("\n\n")}

## The command

exhibit.mjs, on the same site as this file, is the whole language in one file for Node 20 or later. It has no dependencies and doesn't need a browser.

${"```"}sh
node exhibit.mjs check file.exhibit                        # check a program and list what is in it (or several)
node exhibit.mjs prove file.exhibit                        # check its claims
node exhibit.mjs ask file.exhibit "f(3, 4)"                # show how a value is computed
node exhibit.mjs ask file.exhibit --pixel 0.2,0.5          # show how the color of a point in a painting is computed
node exhibit.mjs draw file.exhibit out.png --at 3          # the picture after three seconds
node exhibit.mjs draw file.exhibit out.png --at 0,2,4,6    # four moments side by side, with a label on each
node exhibit.mjs draw file.exhibit out.png --set w=0,.5,1  # the dial w at its start, in the middle and at its end
node exhibit.mjs draw file.exhibit out.mp4 --for 8         # eight seconds of video, if ffmpeg is installed
node exhibit.mjs draw file.exhibit out.wav                 # the sound, and how loud it gets
node exhibit.mjs score film.exhibit out.json               # what a film sounds like, for a script that records it
node exhibit.mjs mix film.exhibit voice.json out.wav       # the sound of a film, from lists of recordings, if ffmpeg is installed
node exhibit.mjs page file.exhibit out.html                # a web page that works offline, with the program next to the picture
node exhibit.mjs page file.exhibit out.html --bare         # the same without the program
node exhibit.mjs page film.exhibit out.html --scroll       # a film as an article, which plays as it is scrolled
node exhibit.mjs words above                               # describe one name in the library, or all of them if no name is given
${"```"}

Pictures are 960 by 540 pixels on white. A program with a frame is drawn in the shape of its frame. --size 480x300 changes the size and --paper "#050507" changes the background. On a dark background, anything without a color of its own is drawn in a light one. Paintings, cameras and fields can be drawn too. The command runs their shaders on the CPU instead of the GPU.

Files that a program reads are looked for in the folder of the program, and page puts them into the web page.

Every command takes --json. The exit status is 1 if there is an error in the program or a claim is false. This is the output of check --json for a program that consists of the line "{4cm + 3s}":

${"```"}json
${mistake()}
${"```"}

prove gives one of four results for each claim:

- proved: true for every value
- held: true everywhere it was tested. The output says how many settings that was.
- broken: false. The output gives the values that break it.
- untried: not checked, because the program never reached it

When a film is drawn, the sentence is printed under the picture, and --wordless leaves it out. A video of a film has no voice. A page of a film has a button that reads it aloud with the voice of the reader's browser.

score lists the sentences of a film with their speakers and the pronunciation of their words, the music, and the sounds. Each of them begins and ends at a word. Numbers are written out as they are said. A script can give this to any text-to-speech or music service. mix then puts the recordings together, with the silences of the speaker and the pauses of the film, computes the sounds that are functions, and writes when each word is said, so that the pictures follow the voice. If the film has a recording, voice.json next to the program has the times of its words, and the score has all times in seconds too.

A good way to work is to write a program, run check, draw several moments side by side, look at the picture and fix what is wrong with it. check only finds errors in the program. draw also reports text that overlaps, is too small to read or is outside the picture. Neither can tell whether a label covers a line or whether the picture shows the right thing, so look at it.

## Exhibit on a web page

${"```"}html
<script src="exhibit.js"></script>
<script type="text/exhibit" data-code>
circle(1..3) #coral
</script>
${"```"}

exhibit.js is on the same site as this file. With data-code, the program is shown next to its picture and readers can edit it. Without it, only the picture is shown, with the notes of any keep lines under it. A file that the program reads, as with table("planets.csv"), is looked for next to the page. data-height="400" sets the height in pixels, and data-height="60vh" or another CSS length works too. data-fill makes the picture fill the window. data-scroll shows a film as an article. Exhibit.show(element, program, { code: true, height: 400 }) does the same from JavaScript. It returns an object with set("w", 0.5), which moves the dial w to the middle of its range, set("w", null), which lets it play again, value("w"), which gives the current value as text, and pause(), play() and restart(). On a laptop there is room next to a picture for about 24 lines of 50 characters. Longer programs are shown in smaller type.
`;
