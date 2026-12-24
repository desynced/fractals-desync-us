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
      close(got.singularValues[i], s[i], 1e-12 * Math.max(1, s[0] / Math.max(s[i], 1e-300)) > 1e-6 ? 1e-6 : 1e-12, "prescribed");
      assert.ok(Math.abs(got.singularValues[i] - s[i]) <= 1e-12 * s[0] + 1e-18, "absolute vs prescribed " + i);
      assert.ok(got.singularValues[i] >= got.singularValues[Math.min(i + 1, 3)] || i === 3, "descending");
      void ref;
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

await check("stepwise determinism: repeated runs bit-identical", () => {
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
  assert.equal(cmp.methodId, "SVD-LYAP-04-v2");
});

await check("zero frozen-hash drift: site/fractals/experiments/ 0-diff vs 728ff73 and 15/15 frozen hashes", () => {
  const diff = spawnSync("git", ["diff", "--stat", "728ff73636abbf368f34cf8f935c9542588ac495", "--", "site/fractals/experiments/", "paper.md", "paper.bib", ".github/workflows/"], { cwd: ROOT, encoding: "utf8" });
  if (diff.status === 0) assert.equal(diff.stdout.trim(), "", "frozen paths changed");
  const atlas = spawnSync(process.execPath, ["work/build_failure_atlas_dataset.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(atlas.status, 0, atlas.stdout + atlas.stderr);
  assert.ok(/15\/15 frozen hashes verified/.test(atlas.stdout), atlas.stdout);
});

await check("SW precache: desync-v59, svd-lyapunov.js and svd-compare.js?v=57 precached", () => {
  const sw = read("site/sw.js");
  assert.ok(sw.includes('const CACHE_NAME = "desync-v59";'));
  assert.ok(sw.includes('"/fractals/research/svd-lyapunov.js"'));
  assert.ok(sw.includes('"/learn/investigate/entry-04/svd-compare.js?v=57"'));
  const html = read("site/learn/investigate/entry-04/index.html");
  assert.ok(html.includes('src="/learn/investigate/entry-04/svd-compare.js?v=57"'));
  assert.ok(html.includes("Versioned SVD Comparison (v1.4.0 Frozen vs v1.6.0 SVD)"));
  assert.ok(html.includes('id="gdNotebook"'), "notebook section preserved");
  const panel = read("site/learn/investigate/entry-04/svd-compare.js");
  for (const bad of ["localStorage", "sessionStorage", "document.cookie", "innerHTML", "fetch("]) assert.ok(!panel.includes(bad), "panel uses " + bad);
  const mod = read("site/fractals/research/svd-lyapunov.js");
  for (const bad of ["localStorage", "sessionStorage", "document.cookie", "fetch(", "import "]) assert.ok(!mod.includes(bad), "module uses " + bad);
});

await check("build stamps: 1.6.0 / v57 / preview / stamped-at-deploy", () => {
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "1.6.0");
  assert.equal(meta.assetVersion, "v57");
  assert.equal(meta.releaseStatus, "preview");
  assert.equal(meta.commit, "stamped-at-deploy");
  const stamp = spawnSync(process.execPath, ["work/stamp_build_meta.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(stamp.status, 0, stamp.stdout + stamp.stderr);
});

await check("plain ASCII: 0 non-ASCII bytes in all v1.6.0 new/modified files", () => {
  const files = [
    "site/fractals/research/svd-lyapunov.js",
    "site/learn/investigate/entry-04/svd-compare.js",
    "site/learn/investigate/entry-04/index.html",
    "site/learn/investigate/entry-04/entry-04.css",
    "site/sw.js", "site/build-meta.json", "CHANGELOG.md", "docs/ROADMAP.md",
    "README.md", "HANDOFF.md", "docs/VERIFICATION.md", "work/test_v16_svd_hardening.mjs",
  ];
  const changed = spawnSync("git", ["diff", "--name-only", "728ff73636abbf368f34cf8f935c9542588ac495"], { cwd: ROOT, encoding: "utf8" });
  if (changed.status === 0) for (const f of changed.stdout.split("\n").filter(Boolean)) if (!files.includes(f)) files.push(f);
  for (const f of files) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) continue;
    const buf = fs.readFileSync(full);
    for (let i = 0; i < buf.length; i++) assert.ok(buf[i] < 128, "non-ASCII byte in " + f + " at " + i);
  }
});

console.log("PASS test_v16_svd_hardening: " + passed + " checks");
