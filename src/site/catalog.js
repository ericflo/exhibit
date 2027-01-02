// All programs on the site: file, title, wall. The list in the playground is made from this.
import { WALL } from "./wall.js";

export const REPO = "https://github.com/ericflo/exhibit";

// Questions, and what the programs in programs/questions show about them.
export const QUESTIONS = [
  ["cat", "Why do cats land on their feet?", "blue", "The front half pulls its legs in and turns. The back half keeps its legs out, which makes it hard to turn, so it goes only a little way in the other direction. Then the two halves swap."],
  ["zip", "How does a zipper hold together?", "yellow", "Each tooth has a bump on one side and a hollow on the other. The slider tilts the teeth so that the bumps go into the hollows. Once the teeth are straight again, they can’t be pulled apart."],
  ["leap", "Why are there leap years?", "white", "A year is 5 hours and 49 minutes longer than 365 days, so after four years the calendar is almost a day behind. A whole extra day is 45 minutes too much, which is why 1900 wasn’t a leap year and 2100 won’t be one."],
  ["tenth", "Why is 0.1 + 0.2 not 0.3?", "pink", "In binary, 0.1 and 0.2 have digits that go on forever. A computer keeps the first 53, so both numbers are slightly off, and it gets 0.30000000000000004 for their sum."],
  ["night", "Why is the night sky dark?", "night", "Farther away, the stars look fainter but there are more of them, so each distance adds the same amount of light. The universe is 13.8 billion years old, and light from beyond a certain distance hasn’t had time to get here."],
  ["whip", "Why does a whip crack?", "red", "A loop runs along the whip. The whip gets thinner toward its tip, so the loop has less and less to move and speeds up until it is faster than sound. The crack is a small sonic boom."],
  ["stitch", "How does a sewing machine make a stitch?", "sky", "The needle pushes a loop of red thread through the cloth. A hook catches the loop and takes it around the whole bobbin, so the blue thread is inside it when the machine pulls it tight."],
  ["key", "How does a key open a lock?", "green", "Each pin is cut in two, at a height of its own. The right key lifts all the cuts to the dashed line, where the cylinder meets the rest of the lock, and then the cylinder can turn."],
  ["five", "Why can’t regular pentagons tile a floor?", "orange", "The corners that meet at a point have to add up to 360°. A pentagon has corners of 108°, so three of them leave a gap of 36°, and four are too many."],
];
export const CATALOG = [
  ["Pictures", [
    ["hole", "A black hole", "night"],
    ["zoom", "Mandelbrot zoom", "night"],
    ["land", "Mountains at sunrise", "night"],
    ["mercury", "Liquid mercury", "night"],
    ["sky", "Sunset", "night"],
    ["rainbow", "A rainbow", "night"],
    ["slits", "The double slit", "night"],
    ["sunflower", "A sunflower", "yellow"],
    ["circles", "A square wave from circles", "white"],
    ["venus", "Earth and Venus over eight years", "pink"],
    ["boom", "Sonic boom", "white"],
    ["times", "Times tables", "lilac"],
    ["primes", "Primes in polar coordinates", "yellow"],
  ]],
  ["Simulations", [
    ["pond", "Ripples", "night"],
    ["traffic", "Phantom traffic jams", "yellow"],
    ["throws", "Aiming by gradient descent", "green"],
    ["flips", "400 coin flips", "white"],
    ["stars", "Three stars in a figure eight", "night"],
    ["weather", "The butterfly effect", "night"],
    ["spots", "Stripes and spots", "sand"],
    ["learn", "Training a neural network", "white"],
    ["laws/coffee", "Cooling coffee", "blue"],
    ["laws/spring", "A spring", "blue"],
    ["laws/ball", "A bouncing ball", "blue"],
    ["laws/rumor", "A rumor", "blue"],
  ]],
  ["The Moon lesson, step by step", [
    ["steps/two", "Two circles", "blue"],
    ["steps/fall", "Let it drop", "red"],
    ["steps/harder", "Throw it sideways", "green"],
    ["steps/push", "Choose the speed", "blue"],
    ["steps/every", "Every speed at once", "night"],
    ["steps/slices", "Equal areas", "white"],
    ["steps/real", "The real Moon", "yellow"],
    ["steps/film", "As a film", "red"],
  ]],
  ["Showing the steps", [
    ["ask/sort", "Quicksort", "white"],
    ["ask/wait", "The average wait for a bus", "white"],
    ["ask/fib", "Fibonacci calls", "white"],
    ["ask/escape", "Escape velocity", "white"],
    ["ask/tree", "A recursive tree", "white"],
    ["ask/root", "The quadratic formula", "white"],
  ]],
  ["Tables and files", [
    ["kepler", "Kepler’s third law", "lilac"],
    ["chart", "1,941 stars, sorted", "night"],
    ["quakes", "Earthquakes since 1960", "yellow"],
  ]],
  ["Claims", [
    ["square", "The missing square puzzle", "pink"],
    ["napoleon", "Napoleon’s theorem", "pink"],
    ["squares", "Sums of odd numbers", "pink"],
  ]],
  ["Sound", [
    ["sound/rising", "Shepard tone", "orange"],
    ["sound/chord", "Two notes as a curve", "orange"],
    ["sound/wave", "Square wave", "orange"],
  ]],
  ["Narrated films", [
    ["bus", "Waiting for a bus", "red"],
    ["folds", "Paper folded to the Moon", "sky"],
    ["far", "The distance to the Moon", "night"],
  ]],
  ["Written by an agent", [
    ["agents/coffee", "The bright curve in a coffee cup", "night"],
    ["agents/moon", "Phases of the Moon", "night"],
    ["agents/birthday", "The birthday problem", "white"],
  ]],
  ["Questions", QUESTIONS.map(([id, title, wall]) => ["questions/" + id, title, wall])],
  ["Others", [
    ["dots", "The dots in the footer", "night"],
    ["jump", "The same jump on Earth and the Moon", "night"],
    ["tree", "A tree", "green"],
    ["between", "A square becoming a circle", "yellow"],
  ]],
  ["Small programs", WALL.map(([id, title, wall]) => ["wall/" + id, title, wall]).concat([["wall/spin", "Rotation", "yellow"], ["wall/morph", "A square becoming a circle", "yellow"], ["wall/sorted", "Sorting bars", "white"], ["wall/times", "Times tables", "lilac"], ["wall/sum", "Sums of odd numbers", "white"]])],
];
// The films with a recorded voice: the program and the name of the recording.
export const VOICES = { bus: "bus", folds: "folds", "steps/film": "moon" };
export const ALL = new Map(CATALOG.flatMap(([, list]) => list.map(([id, title, wall]) => [id, { title, wall }])));
