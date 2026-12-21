/* Node CI runner for the shared fractals.desync.us invariant suite.
 * Imports site/fractals/invariants.js directly. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { INVARIANTS, runAllInvariants } from "../site/fractals/invariants.js";

function pad(s, n) {
  s = String(s);
  if (s.length >= n) return s.slice(0, n);
  return s + " ".repeat(n - s.length);
}

const results = runAllInvariants();
console.log(pad("ENTRY", 6) + pad("ID", 28) + pad("TYPE", 22) + pad("STATUS", 8) + "DETAIL");
console.log("-".repeat(96));

let fail = 0;
for (let i = 0; i < results.length; i++) {
  const r = results[i];
  const inv = INVARIANTS[i];
  const status = r.ok ? "PASS" : "FAIL";
  if (!r.ok) fail += 1;
  console.log(
    pad(inv.entry, 6) +
    pad(inv.id, 28) +
    pad(inv.category, 22) +
    pad(status, 8) +
    (r.detail || ""),
  );
}

console.log("-".repeat(96));
if (fail) {
  console.log("FAIL " + fail + " / " + results.length);
  process.exit(1);
}
console.log("PASS " + results.length + " / " + results.length);
