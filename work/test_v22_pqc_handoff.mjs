/* v2.2.0 PQC handoff and knowledge-level regression suite (static + unit).
 * Checks ?level= wiring, [data-for-level] copy, Predict-Before-Run markup,
 * Hybrid Rollout strip, Hybrid Wire-Budget byte numbers, handoff snippets,
 * CSP/storage safety, and SW precache of doc-level.js. The browser checks
 * live in work/test_v22_pqc_browser.py (run from test_browser_acceptance.py).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log("PASS " + name);
}

const html = read("site/learn/pqc.html");
const css = read("site/learn/pqc.css");
const labs = read("site/learn/pqc-failure-labs.js");
const level = read("site/doc-level.js");
const sw = read("site/sw.js");

await check("html default data-level=practitioner and doc-level.js loaded", () => {
  assert.ok(/<html[^>]*data-level="practitioner"/.test(html));
  assert.ok(/<script type="module" src="\/doc-level\.js\?v=\d+"><\/script>/.test(html));
  for (const lv of ["intuitive", "practitioner", "research"]) {
    assert.ok(html.includes('data-level-set="' + lv + '"'), "toggle button " + lv);
  }
  assert.ok(html.includes('data-level-set="practitioner" aria-pressed="true"'));
});

await check("CSS hides non-matching [data-for-level] with 3 rules", () => {
  for (const lv of ["intuitive", "practitioner", "research"]) {
    assert.ok(css.includes('html[data-level="' + lv + '"] [data-for-level]:not([data-for-level="' + lv + '"])'), "rule " + lv);
  }
});

await check("each of the 5 labs has intuitive, practitioner, and research copy", () => {
  for (const lab of ["lab1", "lab2", "lab3", "lab4", "lab5"]) {
    const start = html.indexOf('data-lab-panel="' + lab + '"');
    const end = html.indexOf('<div class="pqc-lab-grid">', start);
    const block = html.slice(start, end);
    for (const lv of ["intuitive", "practitioner", "research"]) {
      assert.ok(block.includes('data-for-level="' + lv + '"'), lab + " missing " + lv);
    }
    assert.ok(block.includes('data-predict="' + lab + '"'), lab + " missing predict check");
    assert.equal((block.match(/data-predict-correct="1"/g) || []).length, 1, lab + " predict correct marker");
  }
});

await check("level copy matches the v2.2.0 copy matrix", () => {
  const needles = [
    "noisy messages snap to the wrong point.",
    "creates Fujisaki-Okamoto (FO) decapsulation oracles",
    "unimodular_shear2_preserves_det",
    "the leftover signatures quietly pile up in the direction of your secret key.",
    "introduces measurable mean drift that leaks the secret vector",
    "toy 2D model; not full FIPS 204 parameter scale",
    "Error-correcting codes act like a dam holding back flipped bits.",
    "sharp phase transition in decoding failure rate (DFR)",
    "gf2_syndrome_linear",
    "literally snaps in two whenever you guess a piece of the secret path correctly.",
    "breaking SIDH/SIKE in classical polynomial time regardless of prime size.",
    "SageMath cross-checked on reference invariants",
    "letting an attacker spot where the surface flattens to zero and forge signatures.",
    "Kipnis-Shamir and reconciliation key-recovery attacks.",
    "numerical residual tracking under valid vs. rank-deficient mixing.",
    "[Yes, noise cancels out]",
  ];
  for (const n of needles) {
    const plain = n.replace("[", "").replace("]", "");
    assert.ok(html.includes(plain), "missing copy: " + n);
  }
});

await check("doc-level.js: zero storage, safe DOM, replaceState, theme-safe propagation", () => {
  assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(level));
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(level));
  assert.ok(level.includes("history.replaceState"));
  assert.ok(level.includes('url.searchParams.set("level", level)'));
  assert.ok(level.includes('const DEFAULT_LEVEL = "practitioner"'));
  assert.ok(level.includes("aria-pressed"));
});

await check("Hybrid Rollout strip: 3 lines above the lab tabs", () => {
  const strip = html.indexOf('class="pqc-hybrid-strip"');
  const tabs = html.indexOf('class="pqc-lab-tabs"');
  assert.ok(strip > 0 && strip < tabs, "strip must be above the tabs");
  const block = html.slice(strip, tabs);
  assert.equal((block.match(/<p>/g) || []).length, 3);
  assert.ok(block.includes("Blend first (Confidentiality / HNDL):"));
  assert.ok(block.includes("Blend second (Authentication / Code Signing):"));
  assert.ok(block.includes("Why hybrid instead of rip-and-replace:"));
  assert.ok(!html.includes("?role=") && !html.includes("data-role-set"), "no role toggle");
});

await check("Hybrid Wire-Budget exact FIPS byte numbers", () => {
  const expect = {
    "kem-classical": [32, 32, 64],
    "kem-hybrid": [1216, 1120, 2336],
    "kem-pqc": [1184, 1088, 2272],
    "sig-classical": [64, 64, 384],
    "sig-hybrid": [2016, 3373, 16167],
    "sig-pqc": [1952, 3309, 15783],
    "sig-slh": [32, 7856, 23664],
  };
  for (const [row, [pk, payload, chain]] of Object.entries(expect)) {
    const m = new RegExp('data-wire-row="' + row + '" data-pk="(\\d+)" data-payload="(\\d+)" data-chain="(\\d+)"').exec(html);
    assert.ok(m, "row " + row);
    assert.deepEqual([Number(m[1]), Number(m[2]), Number(m[3])], [pk, payload, chain], row);
  }
  // Arithmetic consistency of the documented formulas.
  assert.equal(32 + 1184, 1216);
  assert.equal(32 + 1088, 1120);
  assert.equal(64 + 1952, 2016);
  assert.equal(64 + 3309, 3373);
  assert.equal(3 * (2016 + 3373), 16167);
  assert.equal(3 * (1952 + 3309), 15783);
  assert.equal(3 * (32 + 7856), 23664);
  assert.ok(labs.includes("export const WIRE_MTU_LOW = 1200;"));
  assert.ok(labs.includes("export const WIRE_MTU_HIGH = 1460;"));
  assert.ok(html.includes("64 B raw public key"));
});

await check("Auditor checklist handoff lines and Copy Handoff Snippet on all 5 labs", () => {
  assert.equal((html.match(/<strong>Admin gate:<\/strong>/g) || []).length, 5);
  assert.equal((html.match(/<strong>Engineer proof:<\/strong>/g) || []).length, 5);
  assert.equal((html.match(/>Copy Handoff Snippet<\/button>/g) || []).length, 5);
  for (const lab of ["lab1", "lab2", "lab3", "lab4", "lab5"]) assert.ok(html.includes('data-handoff-lab="' + lab + '"'));
});

await check("handoff snippet builder: fields, live recipe, lab2 link, plain ASCII", async () => {
  const L = await import("../site/learn/pqc-failure-labs.js");
  for (const lab of ["lab1", "lab2", "lab3", "lab4", "lab5"]) {
    const s = L.buildHandoffSnippet(lab, "https://fractals.desync.us");
    for (const f of ["- Failure Mode: ", "- Admin Gate: ", "- Engineer Proof: ", "- Hybrid Rollback: "]) assert.ok(s.includes(f), lab + " " + f);
    assert.ok(!/[^\x00-\x7F]/.test(s), lab + " snippet non-ASCII");
    if (lab === "lab2") assert.ok(s.includes("https://fractals.desync.us/learn/pqc#demo-lab2"));
    else assert.ok(s.includes("https://fractals.desync.us/research#customRunnerSection&recipe="), lab + " recipe link");
  }
  assert.ok(labs.includes('done("Copied!")'));
});

await check("Booth Mode hides v2.2.0 extras; SW precaches doc-level.js", () => {
  assert.ok(css.includes("body.pqc-booth .pqc-hybrid-strip"));
  assert.ok(css.includes("html body.pqc-booth .pqc-level-copy"));
  assert.ok(sw.includes('"/doc-level.js?v='), "versioned doc-level precache");
  assert.ok(sw.includes('"/doc-level.js"'), "bare doc-level precache");
});

await check("no storage or unsafe HTML in new code", () => {
  for (const t of [labs, level]) {
    assert.ok(!/(localStorage|sessionStorage)\s*[.[=]/.test(t));
    assert.ok(!/\.innerHTML\b|insertAdjacentHTML/.test(t));
  }
});

console.log("PASS test_v22_pqc_handoff: " + passed + " checks");
