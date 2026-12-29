// All programs on the site: file, title, wall. The list in the playground is made from this.
import { WALL } from "./wall.js";

export const REPO = "https://github.com/ericflo/exhibit";

// The unfinished programs, in programs/starts.
export const QUESTIONS = [
  ["cat", "Why do cats land on their feet?", "blue"],
  ["zip", "How does a zipper hold together?", "yellow"],
  ["leap", "Why are there leap years?", "white"],
  ["tenth", "Why is 0.1 + 0.2 not 0.3?", "pink"],
  ["night", "Why is the night sky dark?", "night"],
  ["whip", "Why does a whip crack?", "red"],
  ["stitch", "How does a sewing machine make a stitch?", "sky"],
  ["key", "How does a key open a lock?", "green"],
  ["five", "Why can’t regular pentagons tile a floor?", "orange"],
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
    ["far", "The distance to the Moon", "night"],
  ]],
  ["Written by an agent", [
    ["agents/coffee", "The bright curve in a coffee cup", "night"],
    ["agents/moon", "Phases of the Moon", "night"],
    ["agents/birthday", "The birthday problem", "white"],
  ]],
  ["Unfinished", QUESTIONS.map(([id, title, wall]) => ["starts/" + id, title, wall])],
  ["Others", [
    ["dots", "The dots in the footer", "night"],
    ["jump", "The same jump on Earth and the Moon", "night"],
    ["tree", "A tree", "green"],
    ["between", "A square becoming a circle", "yellow"],
  ]],
  ["Small programs", WALL.map(([id, title, wall]) => ["wall/" + id, title, wall]).concat([["wall/spin", "Rotation", "yellow"], ["wall/morph", "A square becoming a circle", "yellow"], ["wall/sorted", "Sorting bars", "white"], ["wall/times", "Times tables", "lilac"], ["wall/sum", "Sums of odd numbers", "white"]])],
];
// The films with a recorded voice: the program and the name of the recording.
export const VOICES = { bus: "bus", "steps/film": "moon" };
export const ALL = new Map(CATALOG.flatMap(([, list]) => list.map(([id, title, wall]) => [id, { title, wall }])));
