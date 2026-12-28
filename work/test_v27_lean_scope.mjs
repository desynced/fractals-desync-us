/* v2.7.0 Track 1 / P3 regression suite for Entry 08 Lean 4 Hermite08 proofs and scope copy.
 * Verifies Init-only imports, 4 named theorems, 4 AxiomAudit directives, unchanged historical
 * principal count in FractalsProofs.lean, and exact synchronized copy across verify.html & research.html.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const EXPECTED_COPY = "Entry 08. Lean checks two endpoint identities and the midpoint identity for an integer-scaled cubic Hermite polynomial, plus the delayed-history index inequality for positive whole-step lags after warm-up. These proofs do not establish JavaScript correctness, floating-point error bounds, solver convergence or properties of the attractor.";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("Hermite08.lean imports only Init, uses namespace FractalsProofs.Hermite08, zero sorry", () => {
  const h = read("lean/FractalsProofs/Hermite08.lean");
  const imports = h.match(/^import\s+.+$/gm) || [];
  assert.deepEqual(imports, ["import Init"]);
  assert.ok(h.includes("namespace FractalsProofs.Hermite08"));
  const noComments = h.replace(/\/-([\s\S]*?)-\//g, "").replace(/--.*$/gm, "");
  assert.ok(!/\bsorry\b/.test(noComments), "sorry must never appear in Hermite08.lean code");
  for (const name of ["left_scaled", "right_scaled", "midpoint_scaled", "history_causal"]) {
    assert.ok(new RegExp("theorem\\s+" + name + "\\b").test(h), "missing theorem " + name);
  }
});

check("FractalsProofs.lean imports Hermite08 without changing historical principal count", () => {
  const root = read("lean/FractalsProofs.lean");
  assert.ok(root.includes("import FractalsProofs.Hermite08"));
  assert.ok(root.includes("18 principal displayed theorems"), "historical principal count comment must stay intact");
});

check("AxiomAudit.lean audits all 4 Hermite08 declarations", () => {
  const audit = read("lean/AxiomAudit.lean");
  for (const name of ["left_scaled", "right_scaled", "midpoint_scaled", "history_causal"]) {
    assert.ok(audit.includes("#print axioms FractalsProofs.Hermite08." + name), "missing axiom audit for " + name);
  }
});

check("Exact shared Entry 08 Lean scope copy synchronized in verify.html and research.html", () => {
  assert.ok(read("site/verify.html").includes(EXPECTED_COPY), "site/verify.html missing exact Entry 08 Lean scope copy");
  assert.ok(read("site/research.html").includes(EXPECTED_COPY), "site/research.html missing exact Entry 08 Lean scope copy");
});

console.log("PASS test_v27_lean_scope (" + passed + " checks)");
