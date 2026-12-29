// Draws one picture with several threads. Each thread takes a few rows at a time until none are left. The
// main thread works too, and finishes most small pictures before the others have started.
import { availableParallelism } from "node:os";
import { MessageChannel, Worker } from "node:worker_threads";
import { OUTER } from "../stage/glsl.js";

// The shared memory: [the number of the job and the next row, which shader, how many rows, how many rows to
// take at a time, how many are done]. This is a string because the other threads need the code too.
const TAKE = `(ctl) => {
  for (;;) {
    const now = Atomics.load(ctl, 0), y = now & 65535, which = ctl[1], rows = ctl[2], end = Math.min(rows, y + ctl[3]);
    if (y >= rows) return [now];
    if (Atomics.compareExchange(ctl, 0, now, now + end - y) === now) return [now, which, y, end];
  }
}`;
const HAND = `
const { workerData: { ctl, memory, port, names }, receiveMessageOnPort } = require("node:worker_threads");
const take = ${TAKE};
const m = Object.fromEntries(names.map((n) => [n, Math[n]])), known = [];
for (;;) {
  const [now, which, from, to] = take(ctl);
  if (which === undefined) {
    // The next job often comes very soon, so wait briefly before sleeping.
    for (let i = 0; i < 4000 && Atomics.load(ctl, 0) === now; i++);
    Atomics.wait(ctl, 0, now);
    continue;
  }
  while (known.length <= which) {
    const got = receiveMessageOnPort(port);
    if (got) known.push(new WebAssembly.Instance(got.message, { m, e: { memory } }).exports.rows);
  }
  known[which](from, to);
  Atomics.add(ctl, 4, to - from);
  Atomics.notify(ctl, 4);
}`;
const take = new Function(`return ${TAKE}`)();

export class Crew {
  ctl = new Int32Array(new SharedArrayBuffer(20));
  modules = [];
  ports = [];
  spent = 0;
  constructor(most = Math.min(16, availableParallelism()) - 1) {
    this.most = most;
  }
  start(memory) {
    this.memory = memory;
  }
  learn(module) {
    this.modules.push(module);
    this.ports.forEach((p) => p.postMessage(module));
  }
  hire() {
    while (this.ports.length < this.most) {
      const { port1, port2 } = new MessageChannel();
      const { ctl, memory } = this;
      this.modules.forEach((m) => port1.postMessage(m));
      new Worker(HAND, { eval: true, workerData: { ctl, memory, port: port2, names: Object.keys(OUTER.m) }, transferList: [port2] }).unref();
      port1.unref();
      this.ports.push(port1);
    }
  }
  run(p, rows) {
    const { ctl } = this;
    ctl[1] = p.id;
    ctl[2] = rows;
    ctl[3] = Math.max(1, Math.ceil(rows / 128));
    ctl[4] = 0;
    Atomics.store(ctl, 0, ((Atomics.load(ctl, 0) & ~65535) + 65536) | 0);
    Atomics.notify(ctl, 0);
    const start = performance.now();
    for (;;) {
      const [, which, from, to] = take(ctl);
      if (which === undefined) break;
      p.rows(from, to);
      Atomics.add(ctl, 4, to - from);
      // Start the other threads only if there is enough work.
      if (!this.ports.length && this.spent + performance.now() - start > 40) this.hire();
    }
    this.spent += performance.now() - start;
    for (let d; (d = Atomics.load(ctl, 4)) < rows; ) Atomics.wait(ctl, 4, d);
  }
}
