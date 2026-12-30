// The lesson: a question that is answered with a program, which grows by a few lines in each step.
import { piece } from "./html.js";
import { yours } from "./rooms.js";

const room = (name, wall, words, alt, { cls = "", attrs = "" } = {}) => `
<section class="tall step ${cls}" data-wall="${wall}" data-room="${name}">
  <header>${words}</header>
  ${piece("steps/" + name, { alt, attrs: `data-step ${attrs}` })}
</section>`;

export const learn = () => `<div class="lesson">
${room("two", "blue", `
    <h1>Why doesn’t <br>the Moon <br>fall down?</h1>
    <p>This page answers the question with one program that gets a little longer at each step. Lines that are new have a + beside them. The pictures are live, and you can edit the code next to them.</p>
    <p>It starts with two circles for the Earth and the Moon. Their sizes are to scale but the distance isn’t. To see the real distance, change the <code>4</code> to <code>60</code>.</p>`,
  "The Earth, and the Moon above it", { attrs: 'data-pad="0.14"' })}
${room("fall", "red", `
    <h2>Let it drop</h2>
    <p><code>at''</code> is the acceleration of the Moon. The Earth pulls it toward its center, and the pull weakens with the square of the distance, so from twice as far away it is a quarter as strong. When the Moon reaches the ground, <code>again</code> puts it back.</p>
    <p>Distances here are in Earth radii and times are in hours. In those units the strength of the Earth’s gravity is 20. One second on this page is one hour.</p>`,
  "The Moon falling onto the Earth, over and over", { attrs: 'data-fresh data-pad="0.14"' })}
${room("harder", "green", `
    <h2>Throw it <br>sideways</h2>
    <p>Now each time the Moon lands it goes back up and is thrown a little harder, so it comes down a little further around the Earth. After a few tries it is going so fast that the ground curves away below it as quickly as it falls, and it doesn’t land any more.</p>
    <p>At that point the Moon is in orbit, although it is still falling the whole time.</p>`,
  "The Moon thrown harder each time, until it misses the Earth and goes round", { cls: "flip", attrs: 'data-fresh data-rest="15"' })}
${room("push", "blue", `
    <h2>Choose <br>the speed</h2>
    <p><code>push</code> is now a range, so you can drag it. It starts at 1.5, where the Moon still comes down. At 1.6 it just misses the Earth, and at 2.2 the orbit is close to a circle.</p>`,
  "The Moon, thrown as hard as you like", { attrs: 'data-hold="1.5"' })}
${room("every", "night", `
    <h2>Every speed <br>at once</h2>
    <p>With <code>for</code> in front of it, the same range means all of its values, so this draws all 24 throws. The ones that hit the ground turn red.</p>
    <p>Isaac Newton drew this picture with a cannonball fired from a mountain. It was printed in 1728, the year after he died.</p>`,
  "Twenty-four throws at once. The weak ones hit the Earth and the strong ones go round.", { cls: "most", attrs: 'data-fresh data-rest="9"' })}
${room("slices", "white", `
    <h2>Equal areas</h2>
    <p>Each slice covers one second of the Moon’s path. Near the Earth the Moon moves fast and the slice is short and wide, while far away it moves slowly and the slice is long and thin. They all have the same area, whatever speed you throw the Moon at.</p>
    <p>Johannes Kepler published this in 1609, from observations of Mars. In the program it is the line <code>keep at × at'</code>, which Exhibit proves.</p>`,
  "Six slices of the Moon’s path, all with the same area", { cls: "flip", attrs: 'data-hold="1.8"' })}
${room("real", "yellow", `
    <h2>The real Moon</h2>
    <p>A stone dropped near the ground falls 4.9 meters in its first second. The Moon is 60 times as far from the center of the Earth, so gravity there is 60 × 60 times weaker, and the same fall takes 60 times as long, which is a minute.</p>
    <p>The size of the Moon’s orbit and the length of a month show that in a minute its path bends 4.9 meters away from a straight line. Newton published this comparison in 1687, as evidence that the Moon is held by the same gravity that pulls on a stone.</p>
    <p>For the stone, change the last line to <code>fall(6371km, 1s)?</code></p>`,
  "How far the Moon falls in a minute, worked out line by line")}
<section class="room film step" data-wall="red" data-room="film">
  <div class="sign" aria-hidden="true">“</div>
  <header>
    <h2>As a film</h2>
    <p>The same explanation with narration. You write the sentences and put a picture under each one, and <code>on "falls"</code> starts a movement when that word is spoken.</p>
  </header>
  <div class="cinema" data-film="moon">
    ${piece("steps/film", { alt: "The Moon falls, lands further round, and then goes round for good", cls: "screen", attrs: "data-step" })}
    <div class="controls"><button class="playfilm"><span>Play with sound</span></button><input type="range" class="seek" min="0" max="60" step="0.01" value="0" aria-label="Position in the film"></div>
  </div>
</section>
</div>
${yours()}`;
