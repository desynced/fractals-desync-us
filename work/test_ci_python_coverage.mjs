
import assert from "assert";
import { readdirSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

// Python test files that CI does not run, with the reason.
const ALLOWLIST = {};

function executedPython(src) {
  // Only subprocess calls count, not comments or plain mentions.
  const out = new Set();
  for (const m of src.matchAll(/subprocess\.(?:run|check_output|check_call|Popen)\([\s\S]*?\)\s*(?:,|\n)/g)) {
    for (const n of m[0].matchAll(/test_[A-Za-z0-9_]+\.py/g)) out.add(n[0]);
  }
  return out;
}

const ci = read(".github/workflows/ci.yml");
const ext = read("work/run_extended_checks.sh");
const extWorkflow = read(".github/workflows/verify-extended.yml");
assert(extWorkflow.includes("work/run_extended_checks.sh"), "verify-extended workflow runs run_extended_checks.sh");

const reached = new Set();
for (const m of ci.matchAll(/python3?(?:\s+-u)?\s+(work\/test_[A-Za-z0-9_]+\.py)/g)) reached.add(m[1].slice(5));
const queue = [...reached];
const sources = { "test_browser_acceptance.py": read("work/test_browser_acceptance.py") };
while (queue.length) {
  const cur = queue.shift();
  let src;
  try { src = read("work/" + cur); } catch { continue; }
  for (const n of executedPython(src)) {
    if (!reached.has(n)) { reached.add(n); queue.push(n); }
  }
}
if (/for f in work\/test_exp\*_cross_check\.py/.test(ext) && /"\$PY" "\$f"/.test(ext)) {
  for (const n of readdirSync(join(ROOT, "work"))) if (/^test_exp.*_cross_check\.py$/.test(n)) reached.add(n);
}

const tests = readdirSync(join(ROOT, "work")).filter((n) => /^test_.*\.py$/.test(n)).sort();
const missed = tests.filter((n) => !reached.has(n) && !(n in ALLOWLIST));
assert.deepEqual(missed, [], "Python tests not reached by CI: " + missed.join(", "));
for (const n of Object.keys(ALLOWLIST)) assert(tests.includes(n), "allowlisted test missing: " + n);
assert(reached.has("test_offline_bundle_serve.py"), "offline bundle serve test runs in CI");
console.log("PASS CI reaches " + tests.filter((n) => reached.has(n)).length + "/" + tests.length + " work/test_*.py files");
