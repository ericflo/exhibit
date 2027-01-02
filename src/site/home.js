// The home page, with a section for each part of the language on a wall of its own color.
import { code, copied, esc, lines, paint, piece, program } from "./html.js";
import { WALL } from "./wall.js";
import { COUNT, claims } from "./claims.js";
import { wrongs } from "./wrongs.js";
import { reels } from "./movie.js";
import { agents, shop, yours } from "./rooms.js";

const label = (title, text, name) => `<figcaption><a href="/play/#${name}">${title}</a><p>${text}</p></figcaption>`;
const hang = (name, title, text, { wind, ...opts } = {}) => piece(name, { alt: title, ...opts }).replace("</figure>", label(title, text, name).replace("</figcaption>", (wind ? bar(wind) : "") + "</figcaption>") + "</figure>");
const bar = (what) => `<div class="time wind" data-wind><span>${what}</span><input type="range" min="0" max="20" step="0.01" value="0" aria-label="Time"><output aria-hidden="true"></output></div>`;

// The program of a film, with each sentence and its picture marked as a unit.
const cues = (name) => {
  const { src, program: P } = program(name),
    { shots, span } = P.film;
  const starts = shots.map((s) => src.lastIndexOf("\n", s.say.span[0]) + 1);
  const cut = [...starts, src[span[1] - 1] === "}" ? src.lastIndexOf("}", span[1]) : span[1]];
  return `${paint(src, span[0], starts[0] - 1)}${starts.map((a, i) => `<span data-shot="${i}">${paint(src, a, cut[i + 1] - 1)}</span>`).join("")}${paint(src, cut.at(-1), span[1])}`;
};

// The sentences of a film, as Reader writes them, so that the page keeps its height when it starts.
const sentences = (name) => {
  const { program: P } = program(name);
  P.frame();
  return P.film.plan.shots.map(({ times, dur }, i) => `<p style="--rest:${(dur - (times.at(-1)?.[1] ?? 0)).toFixed(2)}">${esc(P.R.says[i])}</p>`).join("");
};

const questions = [
  ["ask/sort", "sort(shuffle([1..48]))?", "Each line follows one number through a quicksort."],
  ["ask/wait", "wait(short, long)?", "The average wait for a bus when the gaps are 2 and 18 minutes."],
  ["ask/fib", "fib(6)?", "The calls that fib(6) makes. fib(2) is worked out five times."],
  ["ask/escape", "escape(5.97e24kg, 6371km)?", "Escape velocity from the Earth, with the units carried through every step."],
  ["ask/tree", "tree(5)?", "The recursion, from a single dot to the whole tree."],
  ["ask/root", "root(1, -3, 2)?", "One root of x² − 3x + 2, by the quadratic formula."],
];

// Links to the sections about the five new forms.
const doors = [
  ["between", "yellow", "<i></i><i></i>", "Ranges", "0°..90°"],
  ["changes", "blue", "’", "Motion", "y'' = -9.8m/s²"],
  ["why", "white", "?", "Steps", "fib(6)?"],
  ["keep", "pink", "keep", "Claims", "keep a² + b² == c²"],
  ["say", "red", "“", "Narration", '"Watch the ball."'],
];

export const home = () => `
<section class="hero" data-wall="night" data-room="top">
  ${piece("hole", { alt: "A black hole. Its far side is lifted into view by gravity bending light.", cls: "full", attrs: 'data-hero' })}
  <div class="banner">
    <h1>A programming language <br>for interactive explanations</h1>
  </div>
  <p class="told" role="status" aria-live="off"><b>Exhibit draws this black hole from the ${lines(program("hole").src)} lines of code shown here.</b> For each pixel it follows a ray of light back from the camera while gravity bends it. Click the glowing gas to see the path of one ray.</p>
</section>

<nav class="doors" data-wall="night" aria-label="Syntax">
  <p>Syntax <span>Functions and formulas are written as they are in math, for example <code>f(x) = x²</code> and <code>2x + 1</code>. The programs on this page also use the notation below.</span></p>
  ${doors.map(([to, wall, sign, means, code]) => `<a class="to-${to}" href="#${to}" data-wall="${wall}"><b aria-hidden="true">${sign}</b><span>${means}</span><code>${esc(code)}</code></a>`).join("\n  ")}
</nav>

${reels()}
<section class="room dots" id="between" data-wall="yellow" data-room="..">
  <div class="sign two"><i></i>${piece("between", { alt: "A red square sliding from one dot to the other, becoming a blue circle on the way" })}<i></i></div>
  <header>
    <h2>Ranges</h2>
    <p><code>0°..90°</code> stands for any angle between 0° and 90°. A program sweeps through its ranges by itself, and a reader can take over by dragging the number in the code. You can also put <code>..</code> between two colors, points, lists or pictures.</p>
  </header>
  <div class="four">
    ${hang("wall/spin", "Rotation", "Drag <code>0°..90°</code> to turn it yourself.")}
    ${hang("wall/morph", "Shapes", "A red square turns into a blue circle.")}
    ${hang("wall/sorted", "Lists", "24 random numbers on one side of the <code>..</code> and the same numbers sorted on the other.")}
    ${hang("wall/times", "Times tables", "Each point on the circle is joined to the point <code>k</code> times as far around.")}
  </div>
  <div class="flower">
    ${piece("sunflower", { alt: "1,200 dots arranged like the seeds of a sunflower", cls: "big" })}
    <div class="aside">
      <h3>Sunflower seeds are 137.5° apart</h3>
      <p>Each seed forms about 137.5° around from the one before it. This is the golden angle (137.508°), at which the seeds pack evenly however many there are. At 137.6° the head already breaks up into spiral arms with gaps between them.</p>
    </div>
  </div>
</section>

<section class="room prime" id="changes" data-wall="blue" data-room="'">
  <div class="sign" aria-hidden="true">’</div>
  <header>
    <h2>Motion from <br>equations</h2>
    <p><code>x'</code> is the rate at which <code>x</code> changes and <code>x''</code> is the rate at which that changes, as in calculus. <code>flow</code> takes a starting value and an equation, and Exhibit solves the equation while the program runs. <code>when</code> handles sudden events, such as hitting the floor.</p>
  </header>
  <div class="four laws">
    ${hang("laws/coffee", "Cooling coffee", "Coffee loses heat faster the hotter it is. When it has nearly reached room temperature, <code>again</code> starts over with a hot cup.", { attrs: 'data-scale="2.4"' })}
    ${hang("laws/spring", "A spring", "The pull is proportional to the stretch, so the solution is a sine wave.", { attrs: 'data-scale="2.4"' })}
    ${hang("laws/ball", "A bouncing ball", "The acceleration is constant, and the <code>when</code> line reverses the velocity at the floor.", { attrs: 'data-scale="2.4"' })}
    ${hang("laws/rumor", "A rumor", "It spreads when someone who knows meets someone who doesn’t. Those meetings are most frequent when half of the people know.", { attrs: 'data-scale="2.4"' })}
  </div>
  <p class="more"><a href="/learn/">Lesson: why doesn’t the Moon fall down?</a></p>
</section>
<section class="hall" data-room="'">
  ${hang("pond", "Ripples", "This is the wave equation, in which each point of the surface is pulled toward the average height of the points around it. Your pointer shakes the water. If you move it, the waves bunch up ahead of it (the Doppler effect).", { cls: "bleed", wall: "night", alt: "Ripples spreading over dark water" })}
  ${hang("traffic", "Phantom traffic jams", "22 drivers on a 230-meter ring road want to go 30 km/h and keep a safe distance, but they take a second to react, and one of them starts a meter out of place. The line behind each car shows its last minute, winding inward. The kinks are jams. They travel backward around the ring. If you set <code>late</code> to <code>0.3s</code>, none form. The number of cars, the length of the road and the 30 km/h are from an experiment in Japan, published in 2008, in which real drivers produced jams like these.", { cls: "side", wall: "yellow", wind: "Rewind", alt: "Cars on a ring road. Behind each one a line winds inward, and where there was a jam the lines have a kink" })}
  ${hang("stars", "Three stars in a figure eight", "Three equal masses can chase each other around this curve, held together by their own gravity. Cristopher Moore found the orbit in 1993. The line that begins with <code>keep</code> checks that their total momentum doesn’t change.", { cls: "side flip", wall: "night", alt: "Three stars chasing each other around a figure eight" })}
  ${hang("weather", "The butterfly effect", "Edward Lorenz’s model of convection in the air, from 1963, run 1,500 times from starting points a millionth apart. Each run has its own color. While the runs stay together their colors add up to white, and after about eight seconds they separate.", { cls: "bleed", wall: "night", alt: "1,500 colored trails sweeping out a butterfly shape" })}
  ${hang("spots", "Stripes and spots", "Two chemicals spread and react, and one of them feeds on the other. The one that feeds is removed a little faster on the right than on the left. That is enough to break the stripes up into spots. Alan Turing suggested in 1952 that animals get their markings this way.", { cls: "side flip", wall: "sand", alt: "Dark stripes on the left that break up into spots toward the right" })}
  ${hang("sky", "Why the sky is blue", "Air scatters blue light much more than red. When you look away from the sun you see scattered light, so the sky is blue. When the sun is low, its own light crosses a lot more air and loses most of its blue on the way, so it looks orange or red. Drag <code>24°..0°</code> to move the sun.", { cls: "bleed high", wall: "night", alt: "The sun going down in a clear sky" })}
</section>

<section class="vista" data-wall="night" data-room="∇">
  ${piece("land", { alt: "The sun coming up over blue mountains" })}
  <header>
    <h2><b>∇</b> is the <br>gradient</h2>
  </header>
  <p class="told"><code>∇land(p)</code> gives the direction in which <code>land</code> rises fastest at the point <code>p</code>, and how steep it is there. Exhibit finds it by automatic differentiation, which is exact up to rounding and can be done for every pixel. The gradient shows which way the ground faces, so the program can calculate how much sun each hillside gets.</p>
</section>
<section class="hall" data-room="∇">
  ${hang("throws", "Aiming by gradient descent", "Twelve balls start out badly aimed at your pointer. <code>∇miss(w)</code> says which changes to a throw and its timing make the miss larger or smaller, taking the whole flight and the bounce into account. The program uses it to correct each throw a little at a time. If you move the pointer, the throws are corrected for its new position.", { cls: "court", wall: "green", attrs: 'data-pad="0.05" data-scale="0.6"', alt: "Twelve bouncing throws bending until they all land on one point" })}
  ${hang("mercury", "Liquid mercury", "The surface is where <code>shape</code> is zero. The reflection is calculated from <code>∇shape</code>, the direction that the surface faces at each point. The five drops merge when they come close because <code>shape</code> is a sum with one term for each drop.", { cls: "bleed", wall: "night", attrs: 'data-lean="0.15"', alt: "Drops of liquid metal merging and parting above a desert, which they reflect" })}
  ${hang("learn", "Training a neural network", "32 neurons learn to tell two spirals apart by gradient descent on <code>loss</code>. The background is the network’s current answer for each point.", { cls: "side", wall: "white", alt: "A blue and coral map wrapping itself around two spirals of dots" })}
</section>

<section class="room tables" id="tables" data-wall="lilac" data-room="table">
  <header>
    <h2>Tables and files</h2>
    <p><code>table</code> reads a table that is typed into the program, or a CSV file next to it. Each row becomes a record with the names of the columns, so a loop can draw the rows. A column can have a unit, as in <code>distance (ly)</code>.</p>
  </header>
  ${hang("kepler", "Kepler’s third law", "The square of a planet’s year is the cube of its distance from the Sun, if both are multiples of the Earth’s. The last line claims this for the planets in the table, to within 1%. If you drag one of the numbers, it says for which planet the claim is now false.", { cls: "side wide", alt: "Mercury, Venus, Earth and Mars on their way around the Sun" })}
</section>
<section class="split" data-wall="night" data-room="table">
  <header>
    <h2>1,941 stars</h2>
    <p>At first each star is where you see it in the sky, with the North Star in the middle. Then it moves to the right the redder it is, and up the more light it gives off. This chart is called a Hertzsprung–Russell diagram. The blue and white stars on the long band burn hydrogen in their cores, as the Sun does. Most of the orange ones have used theirs up and swollen into giants. The data in <a href="/stars.csv">stars.csv</a> is from ESA’s Hipparcos catalogue.</p>
  </header>
  ${piece("chart", { alt: "A round map of the sky turning into a chart in which most stars form two groups", attrs: 'data-pad="0.05"' })}
</section>
<section class="hall" data-room="table">
  ${hang("quakes", "Earthquakes since 1960", "There is no map in this program. Most earthquakes happen where two of the Earth’s plates meet, so the dots follow the edges of the plates. Yellow ones were near the surface, and purple ones up to 676 km below it. At the west coast of South America they get deeper toward the east, because the floor of the Pacific slides under the continent there. You can turn the globe. The data in <a href='/quakes.csv'>quakes.csv</a> is from the U.S. Geological Survey.", { cls: "side flip", wall: "yellow", alt: "A globe on which dots trace the west coast of the Americas" })}
</section>

<section class="room why" id="why" data-wall="white" data-room="?">
  <div class="sign" aria-hidden="true">?</div>
  <header>
    <h2>Add ? to <br>see the steps</h2>
    <p>With a <code>?</code> after a call, Exhibit shows how it computed the value. A formula is worked out line by line, a sort that you define yourself shows where each number went, and a recursive function is drawn as the tree of its calls.</p>
  </header>
  <div class="asks" role="tablist" aria-label="Questions">
    ${questions.map(([id, q], i) => `<button role="tab" aria-selected="${!i}" data-ask="${id}"><code>${paint(q)}</code></button>`).join("")}
  </div>
  ${piece(questions[0][0], { cls: "answer", alt: "The explanation" }).replace("</figure>", `<figcaption><span class="gist">${questions[0][2]}</span></figcaption></figure>`)}
  <script type="application/json" id="asks">${JSON.stringify(Object.fromEntries(questions.map(([id, , gist]) => [id, { src: program(id).src, gist }]))).replace(/</g, "\\u003c")}</script>
</section>

<section class="split" data-wall="night" data-room="?">
  <header>
    <h2>Ask about <br>one pixel</h2>
    <p>If a picture is computed pixel by pixel, you can click on any point to see how it got its color. This one is the Mandelbrot set, where <code>stay</code> calls itself up to 600 times for each pixel. The line shows the points it went through. Hold the mouse button down and move to compare neighboring pixels, or drag <code>0..13</code> to zoom in as far as 8,000×.</p>
  </header>
  ${piece("zoom", { alt: "The edge of the Mandelbrot set, coming closer" })}
</section>

<section class="split hear" data-wall="orange" data-room="♪">
  <header>
    <h2>Sound</h2>
    <p><code>sound</code> plays a function of time. This function returns two numbers, one for each ear, and the curve is drawn from the same two. Two notes in a simple ratio such as 3:2 sound good together, and the curve they draw soon closes on itself.</p>
    <button class="hearit" data-hear>Play sound</button>
  </header>
  ${piece("sound/chord", { alt: "The curve that two notes draw together, turning slowly" })}
</section>
<section class="room tunes" data-wall="orange" data-room="♪">
  <div class="pair on">
    ${hang("sound/rising", "Shepard tone", "Nine notes an octave apart rise together. Each one fades out near the top while a new one fades in at the bottom, so the pitch seems to rise forever. Roger Shepard described the illusion in 1964, and Jean-Claude Risset made this gliding version of it.", { cls: "half", alt: "White dots climbing a spiral, largest halfway up" }).replace("</figcaption>", '<button class="hearit" data-hear>Play sound</button></figcaption>')}
    ${hang("sound/wave", "Square wave", "This is a sine wave with its odd harmonics added one at a time, up to the 25th. The sound goes from a hum to a buzz. You can drag <code>1..25</code> while it plays.", { cls: "half", alt: "A smooth wave turning square as harmonics are added" }).replace("</figcaption>", '<button class="hearit" data-hear>Play sound</button></figcaption>')}
  </div>
</section>

<section class="room keep" id="keep" data-wall="pink" data-room="keep">
  <div class="sign word" aria-hidden="true">keep</div>
  <header>
    <h2>Proving claims</h2>
    <p>A <code>keep</code> line claims that something is true for all values of the ranges in the program. Exhibit tries to prove it, for example with algebra, induction or interval arithmetic. If it can’t, it tests as many values as it has time for and tells you how many. For a false claim it shows a case where the claim fails.</p>
  </header>
  ${hang("square", "The missing square puzzle", "The same four pieces can be rearranged so that a hole of one square appears. The last line claims that the red and blue triangles have the same slope, but one is 3/8 and the other is 2/5, so the long edge isn’t quite straight. It bends inward in one arrangement and outward in the other, and the area between the two is exactly one square.", { cls: "side wide", alt: "Four pieces rearranging inside a triangle, leaving a one-square hole" })}
  <div class="claims">
    <header><h3>${COUNT} claims, checked in your browser</h3><p>Two of them are false. If you edit one, it’s checked again as you type.</p></header>
    ${claims()}
  </div>
  <div class="pair on">
    ${hang("napoleon", "Napoleon’s theorem", "If you build an equilateral triangle on each side of a triangle, the centers of the three form another equilateral triangle. You can drag the corners. The last line is proved for every position of <code>C</code>.", { cls: "half", alt: "Three triangles around a triangle, with a red one joining their centers" })}
    ${hang("squares", "Sums of odd numbers", "The first <code>n</code> odd numbers add up to n². The picture stops at 9, but the proof is by induction and covers every whole number <code>n</code>.", { cls: "half", alt: "Colored layers building up a square" })}
  </div>
</section>

<section class="room errs" data-wall="sky" data-room="≠">
  <div class="sign" aria-hidden="true">≠</div>
  <header>
    <h2>Error messages</h2>
    <p>Exhibit checks units before a program runs, so adding a distance to a speed is an error, like mixing up types in other languages. A message says what is wrong and where, and usually what to write instead. The programs below contain some typical mistakes.</p>
  </header>
  <div class="wrongs">${wrongs()}</div>
</section>

<section class="room film" id="say" data-wall="red" data-room="&quot;…&quot;">
  <div class="sign" aria-hidden="true">“</div>
  <header>
    <h2>Narrated films</h2>
    <p>A <code>film</code> is a list of sentences and pictures. A picture stays on screen until the next one. <code>on "bunch"</code> starts a change when that word is spoken. The command line tool can save a film as a video, without the voice but with the sentences printed under the pictures.</p>
  </header>
  <div class="cinema" data-film="bus">
    ${piece("bus", { cls: "screen", alt: "People arriving at a bus stop, drawn as tall as the time they wait" })}
    <div class="controls"><button class="playfilm"><span>Play with sound</span></button><input type="range" class="seek" min="0" max="60" step="0.01" value="0" aria-label="Position in the film"></div>
  </div>
</section>

<section class="room scrolls" data-wall="night" data-room="↓">
  <figure data-piece="far" data-reads>
    <header>
      <h2>Films as <br>articles</h2>
      <p>A film can also be a page that you read. The picture moves forward as you scroll down through the sentences and backward as you scroll up.</p>
      <svg class="down" viewBox="0 0 100 120" aria-hidden="true"><path d="M35 0h30v62l17-17 18 18v14L50 120 0 77V63l18-18 17 17z"/></svg>
    </header>
    ${code("far")}
    <div class="reads">
      <div class="sight"><canvas role="img" aria-label="The Earth on the left and the Moon on the right, at their true sizes and their true distance, with the seven other planets side by side in between"></canvas></div>
      <pre class="ex cues" aria-hidden="true">${cues("far")}</pre>
      <div class="script">${sentences("far")}</div>
    </div>
  </figure>
  <footer class="pagelike">
    <p>This command turns a film into a page like the one above.</p>
    ${copied("node exhibit.mjs page far.exhibit far.html --scroll")}
  </footer>
</section>

<section class="room back" data-wall="green" data-room="←">
  <header>
    <h2>Dragging edits <br>the code</h2>
    <p>When you pull on a branch, Exhibit changes the numbers in the program as you drag, so that the branch stays under your pointer.</p>
  </header>
  ${piece("tree", { cls: "grove", alt: "A branching tree. Drag any part of it.", attrs: 'data-ghost data-pad="0"' })}
</section>

<section class="room all" data-wall="white" data-room="*">
  <header>
    <h2>More programs</h2>
    <p>These are complete programs that you can edit here.</p>
  </header>
  <div class="grid">${WALL.map(([id, title, wall]) => piece("wall/" + id, { cls: "cell", wall, alt: title }).replace("</figure>", `<figcaption><b>${esc(title)}</b></figcaption></figure>`)).join("")}</div>
  <button class="rest" data-rest>Show the other ${WALL.length - 12}</button>
</section>
${agents()}
${yours()}
${shop()}`;
