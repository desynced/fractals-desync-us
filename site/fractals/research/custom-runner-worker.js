/* v1.8.0 Custom Recipe Runner Web Worker (module worker, worker-src 'self').
 * Receives { id, recipe } and replies { id, ok, status, errors, receipt, result, csv }.
 * No eval, no network, no storage. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { runCustomRecipe, resultToCsv } from "./custom-runner-core.js";

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  const id = msg.id;
  try {
    const run = runCustomRecipe(msg.recipe);
    if (!run.ok) {
      self.postMessage({ id, ok: false, status: run.status, errors: run.errors });
      return;
    }
    self.postMessage({ id, ok: true, status: "OK", errors: [], recipe: run.recipe, receipt: run.receipt, result: run.result, csv: resultToCsv(run) });
  } catch (err) {
    self.postMessage({ id, ok: false, status: "ERROR", errors: [String(err && err.message ? err.message : err)] });
  }
});
