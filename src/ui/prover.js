// A worker that checks claims, because a proof can take up to a second.
import { compile } from "../lang/program.js";
import { prove } from "../lang/prove.js";

const plain = (r) => ({ status: r.status, how: r.how, say: r.say, every: r.every, count: r.count, t: r.t });
export function proveSource(src, texts = {}) {
  try {
    return [...prove(compile(src, { files: (name) => texts[name] }))].map(([id, r]) => [id, plain(r)]);
  } catch {
    return [];
  }
}
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope)
  self.onmessage = ({ data: { id, src, texts } }) => {
    const t = performance.now();
    const out = proveSource(src, texts);
    self.postMessage({ id, out, ms: performance.now() - t });
  };
