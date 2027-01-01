#!/usr/bin/env node
/* v1.6.0 Phase 1: Versioned SVD Lyapunov Hardening (SVD-LYAP-04-v2).
 * Checks the additive module site/fractals/research/svd-lyapunov.js, the
 * side-by-side panel on /learn/investigate/entry-04, frozen v1.4.0 hash
 * integrity, SW precache, build stamps, and plain ASCII.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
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

const S = await import(site("fractals/research/svd-lyapunov.js"));
const E = await import(site("fractals/experiments/entries/exp04_quat_julia.js"));
const C = await import(site("fractals/lessons/entry04-calc.js"));

function close(a, b, tol, msg) {
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, (msg || "") + " expected " + b + " got " + a);
}

// Deterministic LCG for test matrices (test-only).
let seed = 0x25496500;
function rnd() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296 * 2 - 1;
}
function randMat(scale) {
  return [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => rnd() * (scale || 1)));
}
function givens4(i, j, t) {
  const R = S.identity4();
  const c = Math.cos(t), s = Math.sin(t);
  R[i][i] = c; R[j][j] = c; R[i][j] = -s; R[j][i] = s;
  return R;
}
function orth() {
  let Q = S.identity4();
  for (const [i, j] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) Q = S.matMul4(Q, givens4(i, j, rnd() * 3));
  return Q;
}
function diag(v) {
  return v.map((x, i) => v.map((_, j) => (i === j ? x : 0)));
}

await check("method identity SVD-LYAP-04-v2 2.0.0 distinct from frozen EXP-04-001", () => {
  assert.equal(S.SVD_LYAP_METHOD_ID, "SVD-LYAP-04-v2");
  assert.equal(S.SVD_LYAP_METHOD_VERSION, "2.0.0");
  assert.equal(S.BASELINE_METHOD_ID, "EXP-04-001");
  assert.equal(S.BASELINE_METHOD_VERSION, "1.0.0");
  assert.equal(E.EXP04_ID, "EXP-04-001");
});

await check("quatSqJacobian4x4 matches the frozen quatDiffMatrix and the q*dq + dq*q formula", () => {
  for (let k = 0; k < 50; k++) {
    const q = [rnd(), rnd(), rnd(), rnd()];
    const J = S.quatSqJacobian4x4(q);
    assert.deepEqual(J, E.quatDiffMatrix(q));
    for (let col = 0; col < 4; col++) {
      const dq = [0, 0, 0, 0]; dq[col] = 1;
      const lhs = S.quatMul(q, dq), rhs = S.quatMul(dq, q);
      for (let r = 0; r < 4; r++) close(J[r][col], lhs[r] + rhs[r], 1e-15, "jacobian column");
    }
    const [a, b, c, d] = q;
    assert.deepEqual(J[0], [2 * a, -2 * b, -2 * c, -2 * d]);
  }
});

await check("svd4x4 analytic matrices: identity, diagonal, orthogonal, rank-deficient, ill-conditioned", () => {
  assert.deepEqual(S.svd4x4(S.identity4()).singularValues, [1, 1, 1, 1]);
  const d = S.svd4x4(diag([3, -7, 0.5, 2])).singularValues;
  [7, 3, 2, 0.5].forEach((x, i) => close(d[i], x, 1e-15, "diag"));
  for (let k = 0; k < 20; k++) {
    const Q = orth();
    S.svd4x4(Q).singularValues.forEach((x) => close(x, 1, 1e-14, "orthogonal"));
  }
  const rk = S.svd4x4(diag([2, 0, 5, 0])).singularValues;
  close(rk[0], 5, 1e-15); close(rk[1], 2, 1e-15); assert.equal(rk[2], 0); assert.equal(rk[3], 0);
  const ill = S.svd4x4(diag([1, 1e-9, 1e-16, 1e-3])).singularValues;
  close(ill[1], 1e-3, 1e-14); close(ill[2], 1e-9, 1e-13); close(ill[3], 1e-16, 1e-12, "tiny singular value");
  // Random matrices with prescribed spectrum: U diag(s) V^T, compared with the frozen Gram-Jacobi SVD.
  for (let k = 0; k < 60; k++) {
    const s = [1 + Math.abs(rnd()) * 5, Math.abs(rnd()) * 2, Math.abs(rnd()) * 1e-3, Math.abs(rnd()) * 1e-8].sort((a, b) => b - a);
    const M = S.matMul4(S.matMul4(orth(), diag(s)), orth());
    const got = S.svd4x4(M);
    assert.equal(got.status, "OK");
    const ref = E.singularValues4x4(M).singularValues;
    for (let i = 0; i < 4; i++) {
      assert.ok(Math.abs(got.singularValues[i] - s[i]) <= 1e-12 * s[0] + 1e-18, "prescribed " + i + ": expected " + s[i] + " got " + got.singularValues[i]);
      assert.ok(i === 3 || got.singularValues[i] >= got.singularValues[i + 1], "descending");
      assert.ok(Math.abs(ref[i] - s[i]) <= 1e-6 * s[0] + 1e-15, "frozen Gram-Jacobi reference consistent " + i);
    }
  }
  assert.equal(S.svd4x4([[1, 0, 0, 0]]).status, "NONFINITE_OR_INVALID");
  assert.equal(S.svd4x4([[NaN, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]).status, "NONFINITE_OR_INVALID");
});

await check("single-step Jacobian spectrum {2|q|, 2|q|, 2|Re(q)|, 2|Re(q)|} (3D invariant subspace {2|q|, 2|q|, 2|Re(q)|})", () => {
  const qs = [[0.3, 0.5, -0.2, 0.7], [-0.5, 1, 0.3, 0], [2, 0, 0, 0], [-1, 0.2, 0, 0.1], [0, 1, 0, 0], [0, 0, 0, 0], [1e-8, 0.4, -0.3, 0.2]];
  for (let k = 0; k < 40; k++) qs.push([rnd(), rnd(), rnd(), rnd()]);
  for (const q of qs) {
    const got = S.svd4x4(S.quatSqJacobian4x4(q)).singularValues;
    const want = S.analyticJacobianSingularValues(q);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(got[i] - want[i]) <= 1e-13 * Math.max(1, want[0]), "spectrum q=" + q + " i=" + i);
  }
});

await check("stepwise repeatability within this engine: repeated runs bit-identical (cross-engine comparison is tolerance-based, outside the frozen exact-hash contract)", () => {
  const probes = C.buildProbes();
  for (const p of probes.slice(0, 6)) {
    const a = JSON.stringify(S.computeSvdLyapunovStepwise(p.q, p.c, 12));
    const b = JSON.stringify(S.computeSvdLyapunovStepwise(p.q, p.c, 12));
    assert.equal(a, b);
  }
  const w = S.qSqrt2Cycle();
  assert.equal(
    JSON.stringify(S.computeSvdLyapunovStepwise(w.q0, w.c, 64, { path: "constrained", q1: w.q1 })),
    JSON.stringify(S.computeSvdLyapunovStepwise(w.q0, w.c, 64, { path: "constrained", q1: w.q1 })),
  );
});

await check("log-scale rescaling stays finite on long orbits where direct products overflow", () => {
  const w = S.qSqrt2Cycle();
  for (const n of [200, 1000, 4000]) {
    const r = S.computeSvdLyapunovStepwise(w.q0, w.c, n, { path: "constrained", q1: w.q1 });
    assert.equal(r.status, "OK");
    assert.ok(Number.isFinite(r.logSigmaMax) && Number.isFinite(r.logD));
    close(r.lambdaSvd, Math.log(S.A_CONST), 1e-9, "lambda_svd on cycle");
    close(r.lambdaV14, 1.5 * Math.log(S.A_CONST), 1e-9, "lambda_v14 on cycle");
    assert.ok(r.gap > 0);
  }
  // Direct (unscaled) product overflows for large n: confirm the contrast.
  let J = S.identity4(), q = w.q0.slice();
  for (let k = 0; k < 1200; k++) { J = E.mat4MulF64(E.quatDiffMatrix(q), J); q = (k % 2 === 0 ? w.q1 : w.q0).slice(); }
  assert.ok(!J.every((row) => row.every(Number.isFinite)), "direct product should overflow by step 1200");
  // Growing orbit: c real, q real.
  const g = S.computeSvdLyapunovStepwise([0.5, 0, 0, 0], [1.2, 0, 0, 0], 30);
  assert.ok(Number.isFinite(g.logSigmaMax));
  // B47: a failed step keeps a consistent prefix (sigma_1 <= d_n on the prefix).
  assert.ok(g.status !== "OK" && g.steps < 30 && g.steps > 0, "growth fixture stops early: " + g.status + " " + g.steps);
  assert.ok(g.logSigmaMax <= g.logD + 1e-9, "prefix consistent: log sigma_1 " + g.logSigmaMax + " <= log d " + g.logD);
  assert.ok(g.ratioRn >= 1 - 1e-9);
});

await check("agrees with frozen EXP-04-001 instrument on free-running orbits (sigmaMax, scalar ratio; small singular values within the Gram-matrix floor 1e-7 sigmaMax)", () => {
  for (const p of C.buildProbes()) {
    for (const n of [3, 5, 8]) {
      const r = S.computeSvdLyapunovStepwise(p.q, p.c, n);
      const f = E.finiteDiffJacobianCheck(p.q, p.c, n);
      if (r.status !== "OK" || f.status !== "OK") continue;
      close(r.sigmaMax, f.sigmaMax, 1e-11, "sigmaMax probe " + p.id);
      if (f.scalarOverestRatio !== null && r.ratioRn !== null) close(r.ratioRn, f.scalarOverestRatio, 1e-10, "ratio probe " + p.id);
      for (let i = 0; i < 4; i++) {
        if (f.singularValues && r.singularValues[i] !== null) assert.ok(Math.abs(r.singularValues[i] - f.singularValues[i]) <= 1e-7 * Math.max(1, f.sigmaMax), "sv " + i);
      }
    }
  }
});

await check("FINDING-04-002 sandwich bound holds on real, complex, and full quaternion orbits", () => {
  const inputs = [
    { q: [0.3, 0, 0, 0], c: [-0.8, 0, 0, 0] },
    { q: [0.1, 0.4, 0, 0], c: [-0.5, 0.3, 0, 0] },
    { q: [0.2, -0.3, 0.1, 0.25], c: [-0.4, 0.6, 0.2, -0.1] },
    { q: [-0.2, 0.1, -0.35, 0.3], c: [0.1, -0.2, 0.3, 0.25] },
    { q: [0, 0.3, 0.2, 0.1], c: [-0.3, 0.1, 0.2, 0] },
  ].concat(C.buildProbes().map((p) => ({ q: p.q, c: p.c })));
  let tested = 0;
  for (const p of inputs) {
    for (let n = 1; n <= 14; n++) {
      const r = S.computeSvdLyapunovStepwise(p.q, p.c, n, { bailoutRadius: 4 });
      if (r.status !== "OK") continue;
      tested++;
      assert.ok(r.boundHolds, "bound failed n=" + n + " q=" + p.q);
      if (r.logLowerBound !== null && r.logSigmaMax !== null) assert.ok(r.logLowerBound <= r.logSigmaMax + 1e-10);
      if (r.logSigmaMax !== null && r.logD !== null) assert.ok(r.logSigmaMax <= r.logD + 1e-10);
      if (r.gap !== null) assert.ok(r.gap >= -1e-12, "gap negative");
    }
  }
  assert.ok(tested > 100, "enough orbits tested: " + tested);
});

await check("Q(sqrt(2)) two-cycle witness: R_3 > 1 strictly, matches proof.md / free_run path within 1e-12", () => {
  const w = S.qSqrt2Cycle();
  const r3 = S.computeSvdLyapunovStepwise(w.q0, w.c, 3, { path: "constrained", q1: w.q1 });
  assert.ok(r3.ratioRn > 1 + 1e-6, "R_3 > 1");
  assert.ok(r3.boundHolds);
  // Independent reference: unscaled product with the frozen instrument SVD.
  let J = S.identity4(), d = 1, q = w.q0.slice();
  for (let k = 0; k < 3; k++) { J = E.mat4MulF64(E.quatDiffMatrix(q), J); d *= 2 * Math.hypot(...q); q = (k % 2 === 0 ? w.q1 : w.q0).slice(); }
  close(r3.ratioRn, d / E.singularValues4x4(J).sigmaMax, 1e-12, "R_3 reference");
  const r8 = S.computeSvdLyapunovStepwise(w.q0, w.c, 8, { path: "constrained", q1: w.q1 });
  close(r8.ratioRn, 17 + 12 * Math.SQRT2, 1e-12, "R_8 = 17 + 12 sqrt(2)");
  close(r8.ratioRn, C.A_CONST ** 4, 1e-12, "R_8 lesson constant");
  close(r8.lowerRatio, 1, 1e-12, "lower bound attained at step 8");
  const cmp = S.compareBaselineVsSvd({ q0: w.q0, c: w.c, q1: w.q1, path: "constrained", steps: 3, witness: true });
  assert.equal(cmp.witnessVerified, true);
  assert.equal(cmp.boundHolds, true);
  // Family witnesses at N = 40: constrained-cycle normalized scores agree with entry04-calc path 2.
  for (const wit of C.WITNESSES) {
    const p = S.cycleFamilyState(wit.degrees);
    const r = S.computeSvdLyapunovStepwise(p.q0, p.c, 40, { path: "constrained", q1: p.q1 });
    const score = 100 * r.ratioRn / S.A_CONST ** 20;
    close(score, 100 * C.constrainedNormalized(wit.degrees, 40).score, 1e-9, "witness " + wit.label);
  }
});

await check("compareBaselineVsSvd attaches the frozen instrument cross-check without mutating it", () => {
  const cmp = S.compareBaselineVsSvd({ q0: [0.2, -0.3, 0.1, 0.25], c: [-0.4, 0.6, 0, 0], steps: 8, baselineCheck: E.finiteDiffJacobianCheck });
  assert.ok(cmp.frozenBaselineInstrument && Number.isFinite(cmp.frozenBaselineInstrument.sigmaMax));
  close(cmp.frozenBaselineInstrument.sigmaMax, cmp.svd.sigmaMax, 1e-11);
  const refFd = E.finiteDiffJacobianCheck([0.2, -0.3, 0.1, 0.25], [-0.4, 0.6, 0, 0], 8);
  assert.equal(cmp.frozenBaselineInstrument.verified, refFd.verified, "verified forwarded");
  assert.equal(cmp.frozenBaselineInstrument.maxErr, refFd.maxErr, "maxErr forwarded");
  assert.equal(cmp.baselineImplementationVersion, "1.4.0-exp04-v1");
  assert.equal(cmp.investigationMethodVersion, "1.0.0");
  assert.equal(cmp.methodId, "SVD-LYAP-04-v2");
});

const FROZEN_ROOTS = ["site/fractals/experiments/", ".github/workflows/"];
const FROZEN_FILES = ["paper.md", "paper.bib"];

function walk(dir, out) {
  for (const ent of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + "/" + ent.name;
    if (ent.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

await check("zero frozen-hash drift (fail-closed): repo-local SHA-256 manifest of site/fractals/experiments/, paper.md, paper.bib, .github/workflows/ vs 407a8da, plus git diff when history is available, and 15/15 frozen hashes", () => {
  const manifest = read("work/frozen_baseline_manifest.sha256").split("\n").filter(Boolean).map((line) => {
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    assert.ok(m, "bad manifest line: " + line);
    return { hash: m[1], file: m[2] };
  });
  assert.ok(manifest.length >= 30, "manifest lists all frozen files: " + manifest.length);
  const listed = new Set(manifest.map((e) => e.file));
  for (const e of manifest) {
    const full = path.join(ROOT, e.file);
    assert.ok(fs.existsSync(full), "frozen file missing: " + e.file);
    const h = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
    assert.equal(h, e.hash, "frozen file changed: " + e.file);
  }
  // No added files under the frozen directories.
  for (const f of walk("site/fractals/experiments", [])) assert.ok(listed.has(f), "unexpected file in frozen path: " + f);
  for (const f of FROZEN_FILES) assert.ok(listed.has(f), "manifest missing " + f);
  assert.ok(manifest.some((e) => e.file === "site/fractals/experiments/entries/exp04_quat_julia.js"));
  void FROZEN_ROOTS;
  // Supplementary git diff: if the base commit is unavailable (shallow checkout), the manifest above still gates.
  // .github/workflows/ci.yml is gated by its manifest digest only: the CI timeout bump (15 -> 20 minutes,
  // commit 4f6bd0c) is an intentional change recorded in work/frozen_baseline_manifest.sha256.
  const base = "407a8dacedf00926a843143b05aa3f134a0a4f86";
  const have = spawnSync("git", ["cat-file", "-e", base + "^{commit}"], { cwd: ROOT, encoding: "utf8" });
  if (have.status === 0) {
    const diff = spawnSync("git", ["diff", "--stat", base, "--", "site/fractals/experiments/", ".github/workflows/verify-lean.yml", ".github/workflows/verify-sagemath.yml"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(diff.status, 0, "git diff failed: " + diff.stderr);
    assert.equal(diff.stdout.trim(), "", "frozen paths changed");
    console.log("     git diff executed against base commit " + base + ": frozen paths unchanged");
  } else {
    console.log("     (base commit 407a8da not in local history; manifest check is the gate)");
  }
  const atlas = spawnSync(process.execPath, ["work/build_failure_atlas_dataset.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(atlas.status, 0, atlas.stdout + atlas.stderr);
  assert.ok(/15\/15 frozen hashes verified/.test(atlas.stdout), atlas.stdout);
});

await check("SW precache: desync-v82, svd-lyapunov.js and svd-compare.js?v=79 precached", () => {
  const sw = read("site/sw.js");
  assert.ok(sw.includes('const CACHE_NAME = "desync-v82";'));
  assert.ok(sw.includes('"/fractals/research/svd-lyapunov.js"'));
  assert.ok(sw.includes('"/learn/investigate/entry-04/svd-compare.js?v=79"'));
  const html = read("site/learn/investigate/entry-04/index.html");
  assert.ok(html.includes('src="/learn/investigate/entry-04/svd-compare.js?v=79"'));
  assert.ok(html.includes("Versioned SVD Comparison (v1.4.0 Frozen vs v1.6.0 SVD)"));
  assert.ok(html.includes('id="gdNotebook"'), "notebook section preserved");
  const panel = read("site/learn/investigate/entry-04/svd-compare.js");
  for (const bad of ["localStorage", "sessionStorage", "document.cookie", "innerHTML", "fetch("]) assert.ok(!panel.includes(bad), "panel uses " + bad);
  const mod = read("site/fractals/research/svd-lyapunov.js");
  for (const bad of ["localStorage", "sessionStorage", "document.cookie", "fetch(", "import "]) assert.ok(!mod.includes(bad), "module uses " + bad);
});

await check("build stamps: 1.6.0 / v57 / preview / stamped-at-deploy", () => {
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "3.0.5");
  assert.equal(meta.assetVersion, "v79");
  assert.equal(meta.releaseStatus, "preview");
  assert.equal(meta.commit, "stamped-at-deploy");
  const stamp = spawnSync(process.execPath, ["work/stamp_build_meta.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(stamp.status, 0, stamp.stdout + stamp.stderr);
});

/* Every file added or modified on v1.6.0 relative to main 728ff73 (explicit
 * list, so the check works without git history), plus any file git reports
 * as changed or untracked when git is available. */
const V160_TOUCHED_FILES = [
    "CHANGELOG.md",
    "CITATION.cff",
    "HANDOFF.md",
    "README.md",
    "cli/fractals-cli.mjs",
    "docs/ROADMAP.md",
    "docs/VERIFICATION.md",
    "docs/investigations/entry-04/proof.md",
    "site/apollonian-crystal-tunnel.html",
    "site/app.js",
    "site/benchmarks.html",
    "site/benchmarks.js",
    "site/build-meta.json",
    "site/delay-differential-silk-attractor.html",
    "site/findings.html",
    "site/fractals/a11y.js",
    "site/fractals/apollonian-crystal-tunnel/apollonian.js",
    "site/fractals/apollonian-crystal-tunnel/index.js",
    "site/fractals/citation-export.js",
    "site/fractals/compare-mode.js",
    "site/fractals/delay-differential-silk-attractor/index.js",
    "site/fractals/delay-differential-silk-attractor/silk.js",
    "site/fractals/engine.js",
    "site/fractals/fri-polynomial-folding/folding.js",
    "site/fractals/fri-polynomial-folding/fri.js",
    "site/fractals/fri-polynomial-folding/index.js",
    "site/fractals/fricke-vogt-quasicrystal-cavity/cavity.js",
    "site/fractals/fricke-vogt-quasicrystal-cavity/index.js",
    "site/fractals/genus2-richelot-humbert/humbert.js",
    "site/fractals/genus2-richelot-humbert/index.js",
    "site/fractals/gpu-verify.js",
    "site/fractals/guided-tour.js",
    "site/fractals/henon-atanh-bifolium-totem/henon.js",
    "site/fractals/henon-atanh-bifolium-totem/index.js",
    "site/fractals/hqc-syndrome-decoding/index.js",
    "site/fractals/hqc-syndrome-decoding/syndrome.js",
    "site/fractals/hyperbolic-modular-honeycomb/honeycomb.js",
    "site/fractals/hyperbolic-modular-honeycomb/index.js",
    "site/fractals/lessons/lessons-data.js",
    "site/fractals/lineage.js",
    "site/fractals/lwe-lattice-horizon/index.js",
    "site/fractals/lwe-lattice-horizon/lwe.js",
    "site/fractals/mandelbox-cathedral/index.js",
    "site/fractals/mandelbox-cathedral/mandelbox.js",
    "site/fractals/multivariate-quadric-trapdoor/index.js",
    "site/fractals/multivariate-quadric-trapdoor/math.js",
    "site/fractals/multivariate-quadric-trapdoor/quadric.js",
    "site/fractals/quaternion-julia-4d/index.js",
    "site/fractals/quaternion-julia-4d/quaternion.js",
    "site/fractals/recipe.js",
    "site/fractals/registry.js",
    "site/fractals/research/investigations-data.js",
    "site/fractals/research/svd-lyapunov.js",
    "site/fractals/supersingular-isogeny-expander/expander.js",
    "site/fractals/supersingular-isogeny-expander/graph.js",
    "site/fractals/supersingular-isogeny-expander/index.js",
    "site/fractals/tour-engine.js",
    "site/fractals/twin-spiral-kleinian-column/index.js",
    "site/fractals/twin-spiral-kleinian-column/kleinian.js",
    "site/fractals/viewer-chrome.js",
    "site/fractals/viewer-tools.js",
    "site/fri-polynomial-folding.html",
    "site/fricke-vogt-quasicrystal-cavity.html",
    "site/genus2-richelot-humbert.html",
    "site/henon-atanh-bifolium-totem.html",
    "site/hqc-syndrome-decoding.html",
    "site/hyperbolic-modular-honeycomb.html",
    "site/index.html",
    "site/labs.html",
    "site/labs.js",
    "site/learn/investigate/entry-04/entry-04.css",
    "site/learn/investigate/entry-04/index.html",
    "site/learn/investigate/entry-04/svd-compare.js",
    "site/learn/pqc.html",
    "site/lwe-lattice-horizon.html",
    "site/mandelbox-cathedral.html",
    "site/multivariate-quadric-trapdoor.html",
    "site/quaternion-julia-4d.html",
    "site/research.css",
    "site/research.html",
    "site/supersingular-isogeny-expander.html",
    "site/sw.js",
    "site/teach.html",
    "site/teach.js",
    "site/twin-spiral-kleinian-column.html",
    "site/verify.html",
    "site/verify.js",
    "work/frozen_baseline_manifest.sha256",
    "work/stamp_build_meta.mjs",
    "work/test_deployed_acceptance.py",
    "work/test_entry04_discovery.mjs",
    "work/test_experiment_runner.mjs",
    "work/test_lab_csv.mjs",
    "work/test_research_platform.mjs",
    "work/test_v15_audit_fixes.mjs",
    "work/test_v16_svd_hardening.mjs",
];

function assertAsciiFile(f) {
  const full = path.join(ROOT, f);
  assert.ok(fs.existsSync(full), "listed v1.6.0 file missing: " + f);
  const buf = fs.readFileSync(full);
  for (let i = 0; i < buf.length; i++) assert.ok(buf[i] < 128, "non-ASCII byte in " + f + " at " + i);
}

await check("plain ASCII (fail-closed): 0 non-ASCII bytes in all v1.6.0 new/modified files", () => {
  assert.ok(V160_TOUCHED_FILES.length >= 90, "explicit list present");
  const files = V160_TOUCHED_FILES.slice();
  const base = "728ff73636abbf368f34cf8f935c9542588ac495";
  const have = spawnSync("git", ["cat-file", "-e", base + "^{commit}"], { cwd: ROOT, encoding: "utf8" });
  if (have.status === 0) {
    const changed = spawnSync("git", ["diff", "--name-only", base], { cwd: ROOT, encoding: "utf8" });
    assert.equal(changed.status, 0, "git diff failed: " + changed.stderr);
    for (const f of changed.stdout.split("\n").filter(Boolean)) if (!files.includes(f)) files.push(f);
  }
  const untracked = spawnSync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" });
  if (untracked.status === 0) {
    for (const f of untracked.stdout.split("\n").filter(Boolean)) if (!files.includes(f) && !f.includes("__pycache__")) files.push(f);
  }
  for (const f of files) {
    if (!fs.existsSync(path.join(ROOT, f))) continue; // deleted file
    if (/\.(png|webp|jpg|jpeg|gif|ico|pdf|zip|woff2?)$/i.test(f)) continue; // binary assets (e.g. paper/figure1-overview.png)
    assertAsciiFile(f);
  }
});

// ---------------------------------------------------------------------------
// Independent audit regression probes for PR #40 (adversarial audit of
// 6f6bd76, pr40-svd-regression.mjs). All 17 checks are integrated here so CI
// runs them automatically. Predicates mirror the audit script.
// ---------------------------------------------------------------------------
const auditClose = (x, y, t = 1e-11) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= t * Math.abs(y);
const auditCycle = (n) => { const w = S.qSqrt2Cycle(); return S.computeSvdLyapunovStepwise(w.q0, w.c, n, { path: "constrained", q1: w.q1 }); };
function auditCoherent(a) {
  if (a.status === "OK") return a.boundHolds && a.steps === a.requestedSteps;
  if (a.logSigmaMax == null) return a.ratioRn == null && a.boundHolds !== true && a.sigmaMax == null;
  return Number.isFinite(a.logD) && a.logSigmaMax <= a.logD + 1e-9 && a.ratioRn >= 1 - 1e-9;
}
let auditPasses = 0;
async function auditCheck(name, fn) {
  await check("audit regression: " + name, async () => { await fn(); auditPasses += 1; });
}

for (const [n, expected] of [[3, 2.335561604124048], [8, 17 + 12 * Math.SQRT2]]) {
  await auditCheck("cycle depth " + n, () => {
    const a = auditCycle(n);
    assert.equal(a.status, "OK");
    assert.ok(a.boundHolds);
    assert.ok(auditClose(a.ratioRn, expected), "R_" + n + " = " + a.ratioRn);
  });
}
for (const sc of [1, 1e80, 1e-180]) {
  await auditCheck("scaled 2x2 shear plus identity, scale " + sc, () => {
    const A = S.identity4().map((row) => row.map((x) => x * sc));
    A[0][1] = sc;
    const r = S.svd4x4(A);
    assert.equal(r.status, "OK");
    const v = r.singularValues.map((x) => x / sc);
    const phi = (1 + Math.sqrt(5)) / 2;
    [phi, 1, 1, 1 / phi].forEach((x, i) => assert.ok(auditClose(v[i], x), "sv " + i + " " + v[i]));
  });
}
await auditCheck("single tiny real factor is nonsingular", () => {
  const a = S.computeSvdLyapunovStepwise([1e-200, 0, 0, 0], [0, 0, 0, 0], 1);
  assert.equal(a.status, "OK");
  assert.ok(auditClose(a.sigmaMax, 2e-200), "sigmaMax " + a.sigmaMax);
  assert.equal(a.boundHolds, true);
});
await auditCheck("one-step unresolved SVD cannot silently pass", () => {
  const a = S.computeSvdLyapunovStepwise([1e-140, 0.3, 0.7, 0.9], [0, 0, 0, 0], 1);
  assert.ok(a.svdStatus === "OK" || (a.status !== "OK" && a.boundHolds !== true), JSON.stringify([a.status, a.svdStatus, a.boundHolds]));
  assert.equal(a.svdStatus, "OK", "scale-safe Jacobi converges on this input");
  assert.ok(auditClose(a.singularValues[2], 2e-140), "small singular value " + a.singularValues[2]);
});
{
  const pk = S.cycleFamilyState(C.PEAK_DEGREES);
  for (const [qq, cc, n, label] of [
    [[1e100, 0, 0, 0], [0, 0, 0, 0], 2, "atomic prefix"],
    [[0.5, 0, 0, 0], [1.2, 0, 0, 0], 30, "existing growth fixture"],
    [pk.q0, pk.c, 64, "free family peak"],
  ]) {
    await auditCheck(label, () => {
      const a = S.computeSvdLyapunovStepwise(qq, cc, n);
      assert.ok(auditCoherent(a), JSON.stringify([a.status, a.steps, a.logD, a.logSigmaMax, a.ratioRn]));
    });
  }
}
await auditCheck("rank two after pure-imaginary first point", () => {
  const pr = C.buildProbes()[11];
  const a = S.computeSvdLyapunovStepwise(pr.q, pr.c, 64);
  for (const i of [2, 3]) {
    assert.equal(a.spectrum[i], null, "spectrum " + i);
    assert.ok(a.singularValues[i] == null || a.singularValues[i] === 0, "singular value " + i);
  }
  assert.equal(a.singularValues[2], 0);
  assert.equal(a.singularValues[3], 0);
});
await auditCheck("probe 02 sigma4 equals e_n or is unresolved", () => {
  const pr = C.buildProbes()[2];
  const a = S.computeSvdLyapunovStepwise(pr.q, pr.c, 64);
  const sv = a.singularValues[3];
  assert.ok(auditClose(sv, a.e) || (sv == null && a.spectrum[3] == null), JSON.stringify([sv, a.e]));
  assert.ok(auditClose(sv, a.e), "sigma_4 equals e_n");
});
await auditCheck("witness transverse singular value stays one or is flagged unresolved", () => {
  const a = auditCycle(1000);
  const v = a.singularValues[3];
  assert.ok((auditClose(v, 1) && Math.abs(a.logSingularValues[3] ?? Infinity) < 1e-9) || (v == null && a.status !== "OK"), JSON.stringify([a.status, v, a.logSingularValues[3]]));
  assert.equal(a.status, "OK");
  assert.ok(auditClose(v, 1));
});
await auditCheck("4000-step witness still saturates bound", () => {
  const a = auditCycle(4000);
  assert.equal(a.status, "OK");
  assert.equal(a.boundHolds, true, "gap " + (a.logLowerBound - a.logSigmaMax));
  assert.ok(Math.abs(a.logLowerBound - a.logSigmaMax) < 1e-10);
});
await auditCheck("non-cycle cannot claim constrained exact orbit", () => {
  const a = S.computeSvdLyapunovStepwise([1, 0, 0, 0], [9, 9, 9, 9], 3, { path: "constrained", q1: [1, 0, 0, 0] });
  assert.ok(a.status !== "OK" || !a.path.includes("exact-cycle"), JSON.stringify([a.status, a.path]));
  assert.equal(a.status, "INVALID_CYCLE");
  // Valid cycles are still accepted and labeled as the constrained exact-cycle path.
  for (const w of [S.qSqrt2Cycle(), S.binaryExactCycle(), S.cycleFamilyState(45), S.cycleFamilyState(96.25)]) {
    const ok = S.computeSvdLyapunovStepwise(w.q0, w.c, 8, { path: "constrained", q1: w.q1 });
    assert.equal(ok.status, "OK", "valid cycle accepted");
    assert.equal(ok.path, "constrained exact-cycle Float64");
    assert.ok(ok.cycleResidual <= S.CYCLE_RESIDUAL_TOLERANCE);
  }
});
await auditCheck("quaternion square avoids cancellation on i component", () => {
  const v = S.quatStep([1, 1e-25, 1, 1], [0, 0, 0, 0]);
  assert.ok(auditClose(v[1], 2e-25), JSON.stringify(v));
  assert.deepEqual(v, E.quatStepF64([1, 1e-25, 1, 1], [0, 0, 0, 0]));
});
await auditCheck("finite-difference verification failure retained", () => {
  const pc = S.binaryExactCycle(), n = 64;
  const ref = E.finiteDiffJacobianCheck(pc.q0, pc.c, n);
  const b = S.compareBaselineVsSvd({ ...pc, steps: n, path: "free", baselineCheck: E.finiteDiffJacobianCheck }).frozenBaselineInstrument;
  assert.equal(ref.verified, false);
  assert.equal(b?.verified, false);
  assert.ok(auditClose(b.maxErr, ref.maxErr));
});
await check("audit regression: all 17 integrated probes ran", () => {
  assert.equal(auditPasses, 17);
});

await check("sparse, non-finite, and wrong-length inputs are rejected cleanly", () => {
  const sparse = [0.5, , 0, 0];
  assert.equal(S.computeSvdLyapunovStepwise(sparse, [0, 0, 0, 0], 2).status, "INVALID_INPUT");
  assert.equal(S.computeSvdLyapunovStepwise([0.5, 0, 0, 0], [0, , 0, 0], 2).status, "INVALID_INPUT");
  assert.equal(S.computeSvdLyapunovStepwise([0.5, 0, 0, 0], [0, 0, 0, 0], 2, { path: "constrained", q1: [0.5, , 0, 0] }).status, "INVALID_INPUT");
  assert.equal(S.computeSvdLyapunovStepwise([0.5, NaN, 0, 0], [0, 0, 0, 0], 2).status, "INVALID_INPUT");
  assert.equal(S.computeSvdLyapunovStepwise([0.5, 0, 0], [0, 0, 0, 0], 2).status, "INVALID_INPUT");
  const sm = S.identity4(); sm[1] = [0, , 0, 0];
  assert.equal(S.svd4x4(sm).status, "NONFINITE_OR_INVALID");
  const sh = [[1, 0, 0, 0], , [0, 0, 1, 0], [0, 0, 0, 1]];
  assert.equal(S.svd4x4(sh).status, "NONFINITE_OR_INVALID");
  assert.throws(() => S.quatMul(sparse, [1, 0, 0, 0]), TypeError);
});

await check("separate statuses: SWEEP_LIMIT or non-convergence never yields outer OK; statuses reported", () => {
  const w = S.qSqrt2Cycle();
  const a = S.computeSvdLyapunovStepwise(w.q0, w.c, 8, { path: "constrained", q1: w.q1 });
  assert.equal(a.orbitStatus, "OK");
  assert.equal(a.svdStatus, "OK");
  assert.equal(a.maxStretchStatus, "OK");
  assert.equal(a.exponentResolution.length, 4);
  assert.equal(a.sigma4Consistency, "consistent");
  // Force non-convergence by checking the gate logic on a synthetic SWEEP_LIMIT is not possible
  // from outside; instead confirm no OK result carries a non-OK svdStatus across probes.
  for (const pr of C.buildProbes()) {
    for (const n of [1, 3, 8, 32]) {
      const r = S.computeSvdLyapunovStepwise(pr.q, pr.c, n);
      if (r.svdStatus !== "OK") { assert.notEqual(r.status, "OK"); assert.equal(r.boundHolds, false); }
    }
  }
});

await check("prior art: Nakane (2002) credited for the quaternionic two-cycle family; classification unchanged", () => {
  const proof = read("docs/investigations/entry-04/proof.md");
  assert.ok(proof.includes("Shizuo Nakane") && proof.includes("25(1), 1-5 (2002)"));
  assert.ok(proof.includes("derived\nproposition awaiting review") || proof.includes("derived proposition awaiting review"));
  assert.ok(read("site/fractals/research/investigations-data.js").includes("Nakane (2002)"));
  assert.ok(read("site/fractals/lessons/lessons-data.js").includes("Shizuo Nakane (2002)"));
});


// ---------------------------------------------------------------------------
// v1.7.1 hardening (H1): adversarial SVD matrices.
// ---------------------------------------------------------------------------
await check("H1: large column exponent gap keeps the small singular value (no silent rank drop)", () => {
  const cases = [
    { M: [[1e200, 1e-150, 0, 0], [1e200, 2e-150, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], small: Math.SQRT1_2 * 1e-150 },
    { M: [[1e100, 1e-230, 0, 0], [1e100, -1e-230, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], small: Math.SQRT2 * 1e-230 },
  ];
  for (const c of cases) {
    const r = S.svd4x4(c.M);
    assert.equal(r.status, "OK");
    assert.ok(r.singularValues[3] > 0, "smallest singular value must not drop to zero: " + JSON.stringify(r.singularValues));
    assert.ok(Math.abs(r.singularValues[3] - c.small) <= 1e-12 * c.small, "smallest singular value " + r.singularValues[3] + " expected " + c.small);
    assert.ok(Math.abs(r.log2SingularValues[3] - Math.log2(c.small)) <= 1e-9, "log2 smallest " + r.log2SingularValues[3]);
    assert.ok(Math.abs(r.singularValues[0] - Math.SQRT2 * Math.abs(c.M[0][0])) <= 1e-12 * r.singularValues[0], "largest " + r.singularValues[0]);
    close(r.singularValues[1], 1, 1e-12, "unit singular value");
    close(r.singularValues[2], 1, 1e-12, "unit singular value");
  }
});

await check("H1: sigma_1 above Number.MAX_VALUE keeps finite log2SingularValues and status OK", () => {
  const a = 1e308;
  const blocks = [
    [[a, a, a, 0], [a, a, -a, 0], [a, -a, 0, a], [a, -a, 0, -a]],
    [[a, a, a, a], [a, -a, a, -a], [a, a, -a, -a], [a, -a, -a, a]],
  ];
  for (const M of blocks) {
    const r = S.svd4x4(M);
    assert.equal(r.status, "OK", "overflowing sigma must not be NONFINITE_OR_INVALID: " + JSON.stringify(r));
    assert.ok(r.log2SingularValues.every((l) => Number.isFinite(l)), "finite log2 values " + JSON.stringify(r.log2SingularValues));
    // Each block is sqrt(2) * 1e308 or 2 * 1e308 times an orthogonal matrix.
    assert.ok(r.log2SingularValues[0] > 1024, "log2 sigma above 1024");
    assert.ok(r.singularValues.every((v) => v === Infinity || (Number.isFinite(v) && v > 1e308)), "singularValues finite or Infinity");
    for (let i = 1; i < 4; i++) assert.ok(r.log2SingularValues[i] <= r.log2SingularValues[i - 1], "sorted descending by log2");
  }
  const had = S.svd4x4(blocks[1]);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(had.log2SingularValues[i] - (Math.log2(2) + Math.log2(1e308))) < 1e-9, "Hadamard log2 " + had.log2SingularValues[i]);
  // Truly invalid input still fails closed.
  assert.equal(S.svd4x4([[NaN, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]).status, "NONFINITE_OR_INVALID");
});

console.log("PASS test_v16_svd_hardening: " + passed + " checks");
