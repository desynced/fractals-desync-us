/* v2.7.1 regression test for staged JOSS manuscript bibliography, Lean theorem
 * accounting, and commit-bound release/DOI metadata (P2-05, P2-06, P2-07).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("P2-05: paper/joss/paper.md citations all resolve and paper/joss/paper.bib has zero duplicate keys", () => {
  const md = fs.readFileSync(path.join(ROOT, "paper/joss/paper.md"), "utf8");
  const bib = fs.readFileSync(path.join(ROOT, "paper/joss/paper.bib"), "utf8");
  const cited = [...new Set([...md.matchAll(/@([a-zA-Z0-9_:-]+)/g)].map((m) => m[1]))];
  const counts = {};
  for (const m of bib.matchAll(/@\w+\{([^,\s]+)\s*,/g)) {
    counts[m[1]] = (counts[m[1]] || 0) + 1;
  }
  const missing = cited.filter((k) => !counts[k]);
  const duplicates = Object.entries(counts).filter(([, n]) => n > 1).map(([k]) => k);
  assert.deepEqual(missing, [], "unresolved citations: " + missing.join(", "));
  assert.deepEqual(duplicates, [], "duplicate bib keys: " + duplicates.join(", "));
  assert.ok(counts.harris2020array === 1, "harris2020array present");
  assert.ok(counts.meurer2017sympy === 1, "meurer2017sympy present");
  assert.ok(counts.nist2024fips203 === 1, "single nist2024fips203 record");
});

check("P2-06: paper/joss/paper.md does not double-count FINDING-04-002 theorems", () => {
  const md = fs.readFileSync(path.join(ROOT, "paper/joss/paper.md"), "utf8");
  assert.ok(!md.includes("Alongside 18 historical principal theorems and 6 exact integer-quaternion"), "double-count phrasing still present");
  assert.ok(md.includes("18 principal theorems, including six exact integer-quaternion statements for FINDING-04-002"), "corrected theorem count wording missing");
  assert.ok(md.includes("zero application telemetry and writes zero persistent user data"), "zero application telemetry wording missing");
  assert.ok(md.includes("Offline caching is restricted to allowlisted static assets."), "updated line 29 static-cache privacy wording missing");
  assert.ok(!md.includes("zero persistent browser storage"), "overbroad browser storage wording still present");
});

check("P2-07: commit-bound v2.7.0 DOI manifest and preview build-meta consistency", () => {
  const dois = JSON.parse(fs.readFileSync(path.join(ROOT, "work/release-dois.json"), "utf8"));
  assert.equal(dois.conceptDoi, "10.5281/zenodo.25496500");
  assert.equal(dois.versions["2.7.0"].versionDoi, "10.5281/zenodo.25719661");
  assert.equal(dois.versions["2.7.0"].commit, "655f85b662495ca959d46d5e906fad2ecb151b28");
  assert.equal(dois.versions["2.7.1"].versionDoi, "10.5281/zenodo.25722441");
  assert.equal(dois.versions["2.7.1"].commit, "71ad9eabe6505813c8566317b97287a3daf5ad72");
  assert.equal(dois.versions["3.0.0"].versionDoi, "10.5281/zenodo.25756298");
  assert.equal(dois.versions["3.0.0"].commit, "8a3d66bc3c80fcb6c666e7c708190153797ec29b");
  assert.equal(dois.versions["3.0.1"].versionDoi, "10.5281/zenodo.25817338");
  assert.equal(dois.versions["3.0.1"].commit, "07db1fcc46a18b562567eeca150391c2c87a9eab");
  assert.equal(dois.versions["3.0.5"].versionDoi, "10.5281/zenodo.25874519");
  assert.equal(dois.versions["3.0.5"].commit, "62620d107670348b03fc96813a05fb5cb69c1ccf");

  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "site/build-meta.json"), "utf8"));
  assert.equal(meta.version, "3.0.5");
  assert.equal(meta.assetVersion, "v80");
  assert.equal(meta.releaseStatus, "preview");
  assert.equal(meta.commit, "stamped-at-deploy");
  assert.equal(meta.versionDoi, null);

  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.ok(!readme.includes("Current release target: v2.6.0 preview"), "stale v2.6.0 preview text in README");
  assert.ok(readme.includes("10.5281/zenodo.25719661"), "v2.7.0 Version DOI missing in README");
  assert.ok(readme.includes("10.5281/zenodo.25722441"), "v2.7.1 Version DOI missing in README");
  assert.ok(readme.includes("10.5281/zenodo.25756298"), "v3.0.0 Version DOI missing in README");
  assert.ok(fs.readFileSync(path.join(ROOT, "CITATION.cff"), "utf8").includes("10.5281/zenodo.25756298"), "v3.0.0 Version DOI missing in CITATION.cff");
  assert.ok(readme.includes("10.5281/zenodo.25817338"), "v3.0.1 Version DOI missing in README");
  assert.ok(fs.readFileSync(path.join(ROOT, "CITATION.cff"), "utf8").includes("10.5281/zenodo.25817338"), "v3.0.1 Version DOI missing in CITATION.cff");
  assert.ok(readme.includes("10.5281/zenodo.25874519"), "v3.0.5 Version DOI missing in README");
  assert.ok(fs.readFileSync(path.join(ROOT, "CITATION.cff"), "utf8").includes("10.5281/zenodo.25874519"), "v3.0.5 Version DOI missing in CITATION.cff");
});

console.log("PASS test_v27_joss_bib (" + passed + " checks)");
