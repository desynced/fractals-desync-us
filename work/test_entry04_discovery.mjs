#!/usr/bin/env node
/* Automated checks for the v1.5.x Entry 04 Guided Discovery pilot.
 * Covers:
 *   1. INV-04-002 (methodVersion 1.0.0) and FINDING-04-002
 *      ("derived proposition awaiting review", leanStatus partial-integer-domain, no
 *      EXP-04-001 report hash reuse).
 *   2. lessons-data.js and lesson-engine.js: 6 stages (01 PROBE .. 06 EXPLORE),
 *      3 hint levels, Predict -> Manipulate -> Check fields, separate
 *      evidence-classification fields, hash parsing, in-memory notebook.
 *   3. entry04-calc.js: live depth 1/2/3/5 probe counts 0/0/22/22, exact orbit
 *      ratio 17 + 12 sqrt(2), 4-point N = 40 secondary-peak certificate, and
 *      the 40-step bailout |q|^2 = (7 + 5 sqrt(2)) / 4 < 16.
 *   4. work/investigations/entry-04/free_run.mjs and generate_pilot.mjs --check.
 *   5. Route wiring: page JSON-LD, SW precache, sitemap, and cross-links.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = (p) => pathToFileURL(path.join(ROOT, "site", p)).href;
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok   " + name);
}

const inv = await import(site("fractals/research/investigations-data.js"));
const data = await import(site("fractals/lessons/lessons-data.js"));
const engine = await import(site("fractals/lessons/lesson-engine.js"));
const C = await import(site("fractals/lessons/entry04-calc.js"));

await check("INV-04-002 methodVersion 1.0.0 and FINDING-04-002 awaiting review, leanStatus unified integer-quaternion scope, no EXP-04-001 hash reuse", () => {
  const v = inv.validateInvestigationCatalog();
  assert.equal(v.valid, true, v.errors.join("; "));
  const i = inv.INVESTIGATIONS.find((x) => x.id === "INV-04-002");
  assert.ok(i, "INV-04-002 missing");
  assert.equal(i.methodVersion, "1.0.0");
  assert.equal(i.url, "/learn/investigate/entry-04/");
  assert.deepEqual(i.stages, ["01 PROBE", "02 EXPLAIN", "03 ORBIT", "04 INSPECT", "05 BAILOUT & DRIFT", "06 EXPLORE"]);
  for (const s of i.verificationScripts) assert.ok(fs.existsSync(path.join(ROOT, s)), "missing script " + s);
  assert.ok(fs.existsSync(path.join(ROOT, i.proofPath)), "missing proof");
  const f = inv.INVESTIGATION_FINDINGS.find((x) => x.id === "FINDING-04-002");
  assert.ok(f, "FINDING-04-002 missing");
  assert.equal(f.investigationId, "INV-04-002");
  assert.equal(f.methodVersion, "1.0.0");
  assert.equal(f.claimStatus, "derived proposition awaiting review");
  const ev = f.evidenceClassification;
  assert.equal(ev.claimStatus, "derived proposition awaiting review");
  assert.equal(ev.leanStatus, "Lean checks six exact statements over integer quaternions for FINDING-04-002. The real-valued derivation, cycle certificates and floating-point implementation have separate evidence. External review remains open.");
  assert.equal(ev.formalProofStatus, "partial-integer-domain");
  assert.equal(ev.newTheoremClaim, false);
  for (const k of ["symbolicCheck", "numericalCheck", "peerReviewStatus"]) assert.equal(typeof ev[k], "string");
  assert.equal(f.archivedHashes, undefined);
  const text = JSON.stringify([i, f]);
  assert.ok(!/[0-9a-f]{64}/.test(text), "investigation metadata must not embed report hashes");
  assert.ok(!/new theorem/i.test(f.claim), "must not claim a new theorem");
  assert.equal(C.INV_ID, "INV-04-002");
  assert.equal(C.METHOD_VERSION, "1.0.0");
  assert.equal(C.FINDING_ID, "FINDING-04-002");
  // The validator must reject a tampered record that reuses a frozen report hash.
  const bad = JSON.parse(JSON.stringify(inv.INVESTIGATION_FINDINGS));
  bad[0].claim += " " + "a".repeat(64);
  assert.equal(inv.validateInvestigationCatalog(inv.INVESTIGATIONS, bad).valid, false);
});

await check("lessons-data.js: 6 stages, 3 hint levels, Predict -> Manipulate -> Check fields", () => {
  const L = data.ENTRY04_LESSON;
  assert.equal(data.LESSONS["entry-04"], L);
  assert.equal(L.investigationId, "INV-04-002");
  assert.equal(L.methodVersion, "1.0.0");
  assert.equal(L.findingId, "FINDING-04-002");
  assert.deepEqual([...data.HINT_LEVELS], ["NOTICE", "TRY ONE CHANGE", "CHECK THE EVIDENCE"]);
  assert.deepEqual([...data.PMC_PHASES], ["Predict", "Manipulate", "Check"]);
  assert.equal(L.stages.length, 6);
  const navs = ["PROBE", "EXPLAIN", "ORBIT", "INSPECT", "BAILOUT & DRIFT", "EXPLORE"];
  L.stages.forEach((s, k) => {
    const n = String(k + 1).padStart(2, "0");
    assert.equal(s.hash, "stage-" + n, "stage hash " + n);
    assert.equal(s.nav, navs[k], "stage nav " + n);
    assert.ok(s.label.startsWith(n), "stage label " + n);
    assert.ok(s.title && s.summary && s.method, "stage text " + n);
    assert.ok(s.predict && typeof s.predict.prompt === "string" && /^Predict/.test(s.predict.prompt), "predict " + n);
    assert.ok(Array.isArray(s.predict.options) && s.predict.options.length >= 2, "predict options " + n);
    if (k < 5) assert.ok(Number.isInteger(s.predict.answer) && s.predict.answer < s.predict.options.length, "predict answer " + n);
    else assert.equal(s.predict.answer, null, "stage 06 is intentionally unresolved (no answer key)");
    assert.ok(typeof s.predict.reveal === "string" && s.predict.reveal.length > 0, "predict reveal " + n);
    assert.ok(/Manipulate:/.test(s.task) && /Check:/.test(s.task), "manipulate/check task " + n);
    assert.equal(s.hints.length, 3, "3 hints " + n);
    for (const h of s.hints) assert.ok(typeof h === "string" && h.length > 0);
  });
});

await check("lesson-engine.js: stage hash parsing and presenter navigation keys", () => {
  const L = data.ENTRY04_LESSON;
  assert.equal(engine.stageIndexFromHash(L, ""), 0);
  assert.equal(engine.stageIndexFromHash(L, "#stage-03"), 2);
  assert.equal(engine.stageIndexFromHash(L, "#stage-05"), 4);
  assert.equal(engine.stageIndexFromHash(L, "#06"), 5);
  assert.equal(engine.stageIndexFromHash(L, "#orbit"), 2);
  for (const k of ["ArrowRight", "PageDown", "ArrowDown"]) assert.ok(engine.NEXT_KEYS.includes(k));
  for (const k of ["ArrowLeft", "PageUp", "ArrowUp"]) assert.ok(engine.PREV_KEYS.includes(k));
  const e = engine.createLessonEngine(L, {});
  assert.equal(e.index, 0);
  e.next(); assert.equal(e.index, 1);
  e.prev(); e.prev(); assert.equal(e.index, 0);
  e.go(99); assert.equal(e.index, 5);
  e.setPrediction(5, 1); assert.equal(e.getPrediction(5), 1);
  assert.equal(e.toggleHint(5, 2), true);
  assert.equal(e.hintOpen(5, 2), true);
  e.markChecked(5); assert.equal(e.isChecked(5), true);
  e.resetAll(); assert.equal(e.hintOpen(5, 2), false); assert.equal(e.getPrediction(5), null);
});

await check("lesson-engine.js: in-memory notebook JSON record and CSV export", () => {
  const nb = engine.createNotebook({
    investigationId: "INV-04-002", methodVersion: "1.0.0", findingId: "FINDING-04-002",
    claimStatus: "derived proposition awaiting review", evidenceClassification: {},
  });
  nb.add({ stage: 1, stageName: "PROBE", measurement: "gaps at depth 3", value: 22, tolerance: "1e-10", path: "Float64", details: { a: "x,y" } });
  nb.setNotes("note with, comma");
  assert.equal(nb.size, 1);
  const rec = JSON.parse(JSON.stringify(nb.toRecord()));
  assert.equal(rec.format, "fractals-guided-discovery-notebook-1");
  assert.equal(rec.investigationId, "INV-04-002");
  assert.equal(rec.entries.length, 1);
  assert.equal(rec.notes, "note with, comma");
  const csv = engine.notebookToCsv(nb.toRecord());
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "recordedAtIndex,stage,stageName,measurement,value,tolerance,path,details");
  assert.ok(csv.includes('"{""a"":""x,y""}"'), "CSV escapes JSON details");
  assert.ok(csv.includes('"note with, comma"'), "CSV escapes notes");
  nb.clear(); assert.equal(nb.size, 0);
  for (const f of ["site/fractals/lessons/lesson-engine.js", "site/learn/investigate/entry-04/entry-04.js"]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(code), f + " must not use client storage");
  }
});

await check("entry04-calc.js: live depth 1/2/3/5 probe counts 0/0/22/22", () => {
  const probes = C.buildProbes();
  assert.equal(probes.length, 24);
  const counts = [1, 2, 3, 5].map((n) => C.probeDepth(probes, n).gaps);
  assert.deepEqual(counts, [0, 0, 22, 22]);
  for (const n of [3, 5]) assert.deepEqual(C.probeDepth(probes, n).exceptions, [2, 11]);
  const p02 = probes[2], p11 = probes[11];
  assert.ok(Math.abs(C.offsetProbe(p02, 0).ratio - 1) < 1e-10);
  assert.ok(Math.abs(C.offsetProbe(p11, 0).ratio - 1) < 1e-10);
  assert.ok(C.offsetProbe(p02, 0.05).ratio > 1 + 1e-10);
  assert.ok(C.offsetProbe(p11, 0.05).ratio > 1 + 1e-10);
});

await check("entry04-calc.js: exact orbit ratio 17 + 12 sqrt(2) at depth 8", () => {
  const exact = 17 + 12 * Math.SQRT2;
  assert.ok(Math.abs(C.A_CONST ** 4 - exact) < 1e-12);
  const r = C.constrainedRatio(C.PEAK_DEGREES, 8);
  assert.ok(Math.abs(r - exact) < 1e-9, "orbit ratio " + r + " vs " + exact);
  for (let d = 0; d <= 180; d += 5) {
    const rr = C.constrainedRatio(d, 8);
    assert.ok(rr <= exact + 1e-8, "ratio above sharp bound at " + d);
  }
});

await check("entry04-calc.js: 4-point N = 40 secondary-peak certificate (< 19% / > 19% / < 19% / > 19%)", () => {
  assert.deepEqual(C.WITNESSES.map((w) => w.cosText), ["1/100", "0", "-1/80", "-1/25"]);
  assert.equal(C.EXACT_CERTIFICATE.thresholdPercent, 19);
  assert.deepEqual([...C.EXACT_CERTIFICATE.above], [false, true, false, true]);
  const rows = C.witnessComparison(40);
  assert.deepEqual(rows.map((w) => w.exactCertificate), ["< 19%", "> 19%", "< 19%", "> 19%"]);
  // Constrained exact-cycle Float64 agrees with the exact sign pattern.
  rows.forEach((w, j) => {
    assert.equal(w.constrainedCyclePercent > 19, C.EXACT_CERTIFICATE.above[j], "constrained sign " + w.label);
    assert.equal(w.highPrecisionPercent > 19, C.EXACT_CERTIFICATE.above[j], "high-precision sign " + w.label);
  });
});

await check("entry04-calc.js: 40-step bailout |q|^2 = (7 + 5 sqrt(2)) / 4 < 16 for all 4 witnesses", () => {
  const r2 = (7 + 5 * Math.SQRT2) / 4;
  assert.ok(Math.abs(C.EXACT_CERTIFICATE.radiusSquaredApprox - r2) < 1e-15);
  assert.equal(C.EXACT_CERTIFICATE.steps, 40);
  assert.equal(C.BAILOUT_RADIUS, 4);
  assert.ok(r2 < C.BAILOUT_RADIUS * C.BAILOUT_RADIUS);
  const norm2 = (q) => q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
  for (const w of C.WITNESSES) {
    const s = C.cycleState(w.degrees);
    assert.ok(Math.abs(norm2(s.q) - r2) < 1e-12, "witness " + w.label + " |q|^2");
    assert.ok(Math.abs(norm2(s.q2) - r2) < 1e-12, "witness " + w.label + " |q2|^2");
    const free = C.freeRunOrbit(w.degrees, 40);
    assert.equal(free.steps, 40, "free run steps " + w.label);
    assert.equal(free.escaped, false, "free run escaped " + w.label);
  }
});

await check("work/investigations/entry-04/free_run.mjs and generate_pilot.mjs --check", () => {
  const a = spawnSync(process.execPath, ["work/investigations/entry-04/free_run.mjs"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.ok(/PASS free_run/.test(a.stdout));
  const b = spawnSync(process.execPath, ["work/investigations/entry-04/generate_pilot.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(b.status, 0, b.stdout + b.stderr);
  assert.ok(/PASS generate_pilot --check/.test(b.stdout));
});

await check("route wiring: inline JSON-LD, SW precache, sitemap, and cross-links", () => {
  const html = read("site/learn/investigate/entry-04/index.html");
  assert.ok(/<script type="application\/ld\+json">/.test(html), "inline JSON-LD required");
  assert.ok(!/entry-04\.jsonld/.test(html), "external JSON-LD must not be referenced");
  assert.ok(!fs.existsSync(path.join(ROOT, "site/learn/investigate/entry-04/entry-04.jsonld")));
  assert.ok(!/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)/.test(html), "no inline executable script");
  assert.ok(!/\sstyle="/.test(html), "no inline style attributes");
  const sw = read("site/sw.js");
  for (const u of [
    "/learn/investigate/entry-04", "/learn/investigate/entry-04/index.html",
    "/learn/investigate/entry-04/entry-04.js?v=79", "/learn/investigate/entry-04/entry-04.css?v=79",
    "/fractals/lessons/lesson-engine.js", "/fractals/lessons/lessons-data.js",
    "/fractals/lessons/entry04-calc.js", "/fractals/research/investigations-data.js",
  ]) assert.ok(sw.includes('"' + u + '"'), "SW PRECACHE missing " + u);
  const sm = read("site/sitemap.xml");
  assert.ok(/<loc>https:\/\/fractals\.desync\.us\/learn\/investigate\/entry-04\/<\/loc>\s*<lastmod>2026-12-24<\/lastmod>/.test(sm));
  for (const p of ["site/research.html", "site/findings.html", "site/teach.html"]) {
    const h = read(p);
    assert.ok(h.includes('href="/learn/investigate/entry-04/"'), p + " missing pilot link");
    assert.ok(h.includes("derived proposition awaiting review"), p + " missing honest claim status");
  }
  const theme = read("site/doc-theme.js");
  assert.ok(theme.includes('"/learn/investigate/entry-04": 1'), "doc-theme must preserve ?theme= on pilot links");
});

console.log("PASS test_entry04_discovery: " + passed + " checks passed");
