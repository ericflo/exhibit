// The page about agents: what one of them made with only the reference and the command line tool. Its programs
// and drafts are shown as it saved them, and the times are those of its files.
import { esc, lines, piece, program } from "./html.js";
import { gripes } from "./gripes.js";

const room = (name, wall, question, text, { flip, alt, cls = "", tag = "h2" } = {}) => `
<section class="tall ${flip ? "flip " : ""}${cls}" data-wall="${wall}" data-room="${name}">
  <header>
    <${tag}>${question}</${tag}>
    ${text}
  </header>
  ${piece("agents/" + name, { alt })}
</section>`;

// The prompt, word for word, except that the names of folders are left out.
const BRIEF = `You are testing whether a new programming language can be learned from one file. The language is called Exhibit. It is for making explanations: small programs that draw, move, and can be questioned.

Your folder is […]. It holds two files:
- llms.txt: the whole language, in one document. Read it all first.
- exhibit.mjs: a command-line tool (Node) that checks, proves, asks, and draws.

Important: use only those two files. Do not look anywhere else on this machine for Exhibit's source, examples or notes (in particular, stay out of […]), and do not read inside exhibit.mjs, which is minified. The point is to find out what the document alone teaches.

Your task: make three exhibits that each answer a real question a curious person might ask. Use these three questions:
1. moon.exhibit: "Why does the Moon have phases?"
2. birthday.exhibit: "Why do 23 people so often share a birthday?"
3. gears.exhibit, or a question of your own choosing that you think would look wonderful. Pick something visual and surprising.

Make each one as clear and beautiful as you can. Good exhibits here are short (roughly 8 to 25 lines), use color with intent, move, and make the idea click by looking. Where something is a fact, compute it instead of typing it in. Use at least one keep where there is something worth promising.

Work the way the document suggests: write, check, draw to PNG at a few moments, look at the PNGs with your Read tool, and fix what you see. Try a dark wall too when it suits the picture (--paper "#050507"). Iterate until you would be proud to show each of them.

When you are done, reply with:
1. The final source of each program, exactly as saved.
2. A frank friction log, which is the most valuable part: every error you hit (the exact program line and the exact message), whether the message was enough to fix it, everything the document left unclear or that you had to guess, anything you wanted to write but could not express, anything that drew differently from what you expected, and any result you believe is actually wrong. Be specific and critical. Do not be polite about it.
3. What you would add to or cut from llms.txt.`;

// Pictures of its own drafts, each at four seconds, with the time at which it saved the program.
const DRAFTS = [
  [1, "02:45:43", "The Moon is drawn half lit, but the label says 0.75."],
  [2, "02:47:10", "The Moon is now a painted ball with craters made of <code>noise</code>, and the label matches it."],
  [3, "02:47:48", "Blue marks the half that faces us, in both views."],
  [4, "02:51:21", "On a web page the sides had been cut off, so everything is closer together."],
  [5, "02:52:07", "The label says “We see 5000%%.”"],
  [6, "02:52:48", "The number is right, but the words overlap the arrows."],
  [7, "02:53:51", "The version it kept. It came back later to tidy the code."],
];

export const agents = () => `
${room("coffee", "night", "Written by <br>an agent", `<p>Claude Opus 5.6 was given a folder containing only the Exhibit reference and the compiler, and was asked for three programs that each answer a question. It had never seen the language before. It chose the third question itself: <b>why is there a bright curve in my coffee cup?</b></p>
    <p>It finished all three in 26 minutes. The one shown here is about the coffee cup. Each ray of light is straight, and the bright curve is where many of them cross close together.</p>`, { alt: "Straight rays of light entering a coffee cup, bouncing off its wall, and crowding into a bright curve with a sharp point", tag: "h1" })}

<section class="room brief" data-wall="lilac" data-room="brief">
  <header>
    <h2>The prompt</h2>
    <p>The reference was 18 KB at the time. The agent got no help or feedback until it had finished.</p>
  </header>
  <blockquote>
    <p>Your task: make three exhibits that each answer a real question a curious person might ask.</p>
    <ol><li>Why does the Moon have phases?</li><li>Why do 23 people so often share a birthday?</li><li>… or a question of your own choosing that you think would look wonderful. Pick something visual and surprising.</li></ol>
    <p>Work the way the document suggests: write, check, draw to PNG at a few moments, look at the PNGs with your Read tool, and fix what you see.</p>
  </blockquote>
  <details class="whole"><summary>Read the whole prompt</summary><pre>${esc(BRIEF)}</pre></details>
</section>

${room("moon", "night", "Why does the Moon have phases?", `<p>Yellow marks the half of the Moon that the Sun lights, and blue the half that faces us. The agent drew the overlap twice, from above and as we see it from the Earth.</p>
    <p>Its <code>keep</code> line claims that two opposite phases add up to a full Moon. Exhibit proves that for every angle.</p>`, { flip: true, alt: "The Moon going around the Earth, seen from above and as it looks from the ground" })}

<section class="room drafts" data-wall="night" data-room="drafts">
  <header>
    <h2>Drafts of the <br>Moon program</h2>
    <p>An agent can’t watch a picture move, so it drew each draft at a few moments, looked at the images, and went back to the code. These are the images it drew, with the time each draft was saved.</p>
  </header>
  <ol>
    ${DRAFTS.map(([n, at, says]) => `<li><img src="/agents/moon-${n}.webp" width="960" height="540" loading="lazy" alt="Draft ${n}"><p><b>${n}</b> <time>${at}</time><span>${says}</span></p></li>`).join("\n    ")}
  </ol>
</section>

${room("birthday", "white", "Why do 23 people so often share a birthday?", `<p>There are 253 pairs among 23 people, and each pair has a 1 in 365 chance of a shared birthday. The chance that at least one of them matches is about 51%. Drag <code>crowd</code> to change the number of people, or <code>room</code> to try other random groups.</p>`, { alt: "People in a circle, a line for every pair of them, and an arc showing the chance that two share a birthday" })}

${gripes()}

<section class="room yourturn" data-wall="yellow" data-room="yours">
  <header>
    <h2>Try it with <br>your own agent</h2>
    <p>It should work with any agent that can read files and run commands. If yours can only read, paste <a href="/llms.txt">llms.txt</a> into the conversation, and paste the program it writes into the <a href="/play/#new">playground</a>.</p>
  </header>
  <pre class="ex" data-copy data-here>Read /llms.txt. It is the reference for a programming language called Exhibit, and exhibit.mjs, next to it, is the compiler. Write a program that explains why bicycles stay up. Check it, prove its claims, draw it at a few moments, look at the pictures, and fix what you see.</pre>
</section>`;
