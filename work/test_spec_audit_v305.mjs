import assert from "node:assert/strict";
import fs from "node:fs";
import { discreteCurvature, createSim } from "../site/fractals/delay-differential-silk-attractor/silk.js";
import { solveOil2, linearOilSystem, telemetry, OIL_RESIDUAL_TOL } from "../site/fractals/multivariate-quadric-trapdoor/math.js";
import { frobeniusNorm, buildLweBasis } from "../site/fractals/engine.js";
import { CATALOG, runKernel } from "../cli/kernels.mjs";

// Entry 08: unit circle discrete curvature is 1; collinear points give 0.
const circle = [];
for (let k = 0; k < 4; k++) circle.push([Math.cos(k * 0.3), Math.sin(k * 0.3), 0]);
assert.ok(Math.abs(discreteCurvature(circle[0], circle[1], circle[2]) - 1) < 1e-12);
assert.equal(discreteCurvature([0, 0, 0], [1, 1, 1], [2, 2, 2]), 0);
assert.equal(discreteCurvature([1, 0, 0], [1, 0, 0], [0, 1, 0]), 0);
// Right triangle legs 1: circumradius sqrt(2)/2, curvature sqrt(2).
assert.ok(Math.abs(discreteCurvature([0, 0, 0], [1, 0, 0], [1, 1, 0]) - Math.SQRT2) < 1e-12);
for (const kind of [0, 2]) {
  const sim = createSim(kind);
  sim.rebuild(8, 1.85);
  sim.preroll(1.85, 1, 1, 2400);
  let nz = 0, n = 0;
  for (let t = 0; t < 512; t++) {
    for (const s of sim.strands()) {
      const p = sim.stepStrand(s, 1.85, 1, 1);
      n++;
      if (p.curv > 0) nz++;
    }
  }
  assert.equal(n, 4096);
  assert.ok(nz > 4000, "kind " + kind + " curvature nonzero count " + nz);
}

// Entry 14: default is nonsingular but inconsistent. Reference residual 0.15819959121664756, minor 0.2005248.
const def = solveOil2(linearOilSystem(0.18, 0.46, 0));
assert.equal(def.nonsingular, true);
assert.ok(Math.abs(def.det - 0.2005248) < 1e-12);
assert.ok(Math.abs(def.residual - 0.15819959121664756) < 1e-12);
assert.equal(def.ok, false);
assert.equal(telemetry(1.08, 0, [0.18, 0.46]).linearSolvable, false);
const sing = solveOil2(linearOilSystem(0, 0, 0));
assert.equal(sing.nonsingular, false);
assert.equal(sing.ok, false);
// Consistent nonsingular square system: third row is the sum of the first two.
const good = solveOil2({ L: [[1, 0], [0, 1], [1, 1]], rhs: [2, 3, 5] });
assert.equal(good.nonsingular, true);
assert.ok(good.residual <= OIL_RESIDUAL_TOL);
assert.equal(good.ok, true);
assert.deepEqual(good.o, [2, 3]);
// Nonsingular but third row inconsistent.
const bad = solveOil2({ L: [[1, 0], [0, 1], [1, 1]], rhs: [2, 3, 6] });
assert.equal(bad.nonsingular, true);
assert.ok(Math.abs(bad.residual - 1) < 1e-12);
assert.equal(bad.ok, false);
for (const [residual, accept] of [[9.99e-10, true], [1e-9, true], [1.001e-9, false]]) {
  const edge = solveOil2({ L: [[1, 0], [0, 1], [0, 0]], rhs: [0, 0, residual] });
  assert.equal(edge.ok, accept);
}
const cli = runKernel(CATALOG.find((r) => r.entry === "14"), Object.freeze({}));
assert.equal(cli.linearSolvable, false);
assert.ok(Math.abs(cli.linearResidual - 0.15819959121664756) < 1e-12);

// Entry 07: Frobenius norm without the 1 + 1e-12 factor.
const b0 = buildLweBasis(0);
assert.ok(Math.abs(b0.specB - 1.7320508075688772) < 1e-14);
assert.ok(Math.abs(b0.specBinv - 1.7320508075688772) < 1e-14);
const b1 = buildLweBasis(0.45);
assert.ok(Math.abs(b1.specB - 1.8226652448206169) < 1e-14);
assert.ok(!/return Math\.hypot\([^)]*\) \* \(1 \+ 1e-12\)/.test(fs.readFileSync(new URL("../site/fractals/engine.js", import.meta.url), "utf8")));
assert.equal(typeof frobeniusNorm, "function");

// Ordered smoothstep edges: no literal call has edge0 > edge1.
for (const f of [
  "site/fractals/twin-spiral-kleinian-column/kleinian.js",
  "site/fractals/quaternion-julia-4d/quaternion.js",
  "site/fractals/fricke-vogt-quasicrystal-cavity/cavity.js",
  "site/fractals/multivariate-quadric-trapdoor/quadric.js",
]) {
  const src = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  for (const m of src.matchAll(/smoothstep\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,/g)) {
    assert.ok(Number(m[1]) < Number(m[2]), f + " reversed " + m[0]);
  }
}

// Corrections page is listed for offline and precache.
assert.ok(fs.readFileSync(new URL("../site/sitemap.xml", import.meta.url), "utf8").includes("/corrections<"));
assert.ok(fs.readFileSync(new URL("../site/sw.js", import.meta.url), "utf8").includes('"/corrections.html"'));
assert.ok(fs.existsSync(new URL("../CORRECTIONS.md", import.meta.url)));
// A missing result must not pass a zero-valued numeric tolerance check.
const { compareRow } = await import("./result_oracle.mjs");
for (const missing of [null, false, "", "0", undefined, NaN, Infinity]) {
  assert.equal(compareRow({linearResidual: {near: 0}}, {linearResidual: missing}).length, 1);
}
assert.deepEqual(compareRow({linearResidual: {near: 0}}, {linearResidual: 0}), []);
assert.deepEqual(compareRow({linearResidual: null}, {linearResidual: null}), []);

const { fractals: registeredFractals } = await import("../site/fractals/registry.js");
const entry14Subtitle = "3D affine slice of a toy UOV-style quadric system with a hidden Oil subspace and a secret twist T";
assert.equal(registeredFractals.find((f) => f.index === "14").subtitle, entry14Subtitle);
const researchIndex = fs.readFileSync(new URL("../site/research-data/research-index.json", import.meta.url), "utf8");
assert.ok(researchIndex.includes('"subtitle": "' + entry14Subtitle + '"'));
assert.ok(!researchIndex.includes("3D affine slice of a UOV / MAYO quadric system"));
console.log("PASS Entry 14 subtitle");

// --- Follow-up audit fixes (PR #66 polish) ---
import { evalPublic, evalForm, publicForms, publicOilOilNorm } from "../site/fractals/multivariate-quadric-trapdoor/math.js";

// Entry 08: Ikeda overflow stops cleanly before nonfinite values enter history or attributes.
{
  const sim = createSim(1);
  sim.rebuild(8, 1.15);
  let stoppedAt = -1;
  outer: for (let step = 0; step < 6000; step++) {
    for (const s of sim.strands()) {
      const p = sim.stepStrand(s, 1.15, 1.85, 0.88);
      if (p === null) {
        assert.equal(s.escaped, true);
        stoppedAt = step;
        break outer;
      }
      assert.ok(Number.isFinite(p.px) && Number.isFinite(p.py) && Number.isFinite(p.pz));
      assert.ok(Number.isFinite(p.vel) && Number.isFinite(p.curv));
    }
  }
  assert.ok(stoppedAt > 0 && stoppedAt < 6000, "Ikeda escape should stop cleanly, got " + stoppedAt);
  const e08 = CATALOG.find((r) => r.entry === "08");
  for (const badTau of [-1, 0, 0.0499, 0.0499999999]) {
    assert.throws(() => runKernel(e08, Object.freeze({ tau: badTau })));
  }
  const ok08 = runKernel(e08, Object.freeze({ tau: 0.05 }));
  assert.ok(Number.isFinite(ok08.x));
}

// Entry 14: publicForms matches evalPublic off-Oil for nonzero whip, and publicOilOilNorm matches quadratic block.
{
  const x = [0.31, -0.22, 0.57, 0.35];
  let worst = 0;
  for (const theta of [0, 0.35, 0.70, 1.08, 1.35]) {
    for (const whip of [0, 0.25, 0.5, 0.84, 1.0]) {
      const forms = publicForms(theta, whip);
      const pv = evalPublic(x, theta, whip);
      for (let i = 0; i < 3; i++) {
        worst = Math.max(worst, Math.abs(evalForm(forms[i], x) - pv[i]));
      }
      // Symmetric extraction of quadratic Oil-Oil block: Q(u) = (P(u) + P(-u)) / 2, B(u,v) = (Q(u+v) - Q(u) - Q(v)) / 2
      const Q = (u) => {
        const a = evalPublic(u, theta, whip);
        const b = evalPublic(u.map((v) => -v), theta, whip);
        return [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
      };
      const e3 = [0, 0, 1, 0], e4 = [0, 0, 0, 1], e34 = [0, 0, 1, 1];
      const q33 = Q(e3), q44 = Q(e4), qSum = Q(e34);
      let s2 = 0;
      for (let i = 0; i < 3; i++) {
        const q34 = 0.5 * (qSum[i] - q33[i] - q44[i]);
        s2 += q33[i] * q33[i] + q44[i] * q44[i] + 2 * q34 * q34;
      }
      assert.ok(Math.abs(publicOilOilNorm(theta, whip) - Math.sqrt(s2)) < 1e-12);
    }
  }
  assert.ok(worst < 1e-13, "publicForms worst error " + worst);
  assert.ok(Math.abs(publicOilOilNorm(0.70, 0.84) - 3.341037239) < 1e-8);
}

// Entry 12: effective corruption amplitude scoring.
{
  const e12 = CATALOG.find((r) => r.entry === "12");
  assert.equal(runKernel(e12, Object.freeze({ fraudOn: true })).heuristicNumericalSensitivity, 11.2);
  assert.equal(runKernel(e12, Object.freeze({ fraudOn: true, fraudAmp: 0.85 })).heuristicNumericalSensitivity, 11.2);
  assert.equal(runKernel(e12, Object.freeze({ fraudOn: false, fraudAmp: 2 })).heuristicNumericalSensitivity, 1);
  assert.equal(runKernel(e12, Object.freeze({ fraudOn: false, fraudList: "2,5", fraudAmp: 1.2 })).heuristicNumericalSensitivity, 15.4);
}

// Shader guards: Entries 01, 02, 06, 18.
{
  const k = fs.readFileSync(new URL("../site/fractals/twin-spiral-kleinian-column/kleinian.js", import.meta.url), "utf8");
  assert.ok(!k.includes("abs(cJ.x - 0.2816) < 1e-7"));
  assert.ok(k.includes("float layerGrain = stipOn ? hyperbolicStipple(grainUV, t) * uStipStrength : 0.0;"));
  const h = fs.readFileSync(new URL("../site/fractals/henon-atanh-bifolium-totem/henon.js", import.meta.url), "utf8");
  assert.ok(h.includes("d1 > 0.0 ? a + (w - a) * (eps / d1) : a * (1.0 - eps)"));
  assert.ok(h.includes("r2 > 0.0 ? atan(z.y, z.x) : 0.0"));
  const m6 = fs.readFileSync(new URL("../site/fractals/hyperbolic-modular-honeycomb/honeycomb.js", import.meta.url), "utf8");
  assert.ok(m6.includes("if (uMode == 1 && uHeat == 0)"));
  const aaIdx = m6.indexOf("float aa = max(fwidth(oct), 1e-4);");
  assert.ok(aaIdx >= 0);
  const nextHitIdx = m6.indexOf("if (hit > 0.5)", aaIdx);
  assert.ok(nextHitIdx > aaIdx && nextHitIdx - aaIdx < 80);
  const t18 = fs.readFileSync(new URL("../site/fractals/tropical-padic-tree/tropical.js", import.meta.url), "utf8");
  assert.ok(t18.includes("all(equal(q.xz, vec2(0.0))) ? 0.0 : atan(q.z, q.x)"));
}

// Corrections table parity and Paper theme tokens.
{
  const md = fs.readFileSync(new URL("../CORRECTIONS.md", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../site/corrections.html", import.meta.url), "utf8");
  const unescapeMd = (s) => s.trim().replaceAll("\\|", "|");
  const unescapeHtml = (s) => s.replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').trim();
  const mdRows = md.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("|---")).map((l) => l.slice(2, -2).split(" | ").map(unescapeMd));
  const htmlRows = [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]>(.*?)<\/t[hd]>/g)].map((c) => unescapeHtml(c[1])));
  assert.equal(mdRows.length, 31, "1 header + 30 rows");
  assert.equal(htmlRows.length, 31, "1 header + 30 rows");
  for (let i = 0; i < mdRows.length; i++) {
    assert.equal(mdRows[i].length, 6, "six columns at " + i);
    assert.deepEqual(htmlRows[i], mdRows[i], "corrections row mismatch at " + i);
  }
  assert.ok(html.includes("background: var(--card);") && html.includes("background: var(--chrome);"));
  assert.ok(fs.readFileSync(new URL("../site/doc-theme.js", import.meta.url), "utf8").includes('"/corrections": 1'));
  assert.ok(fs.readFileSync(new URL("../site/doc-theme.js", import.meta.url), "utf8").includes('"/corrections.html": 1'));
}
console.log("PASS test_spec_audit_v305");
console.log("PASS follow-up audit checks");

// v3.0.5 follow-up regression checks: snapshot resets, shader guards, CLI sweep endpoint
{
  const { SNAPSHOTS } = await import("../site/fractals/snapshots.js");
  // Entry 12: every snapshot must explicitly clear fraudList and set canonical fraud fields
  const friSnaps = SNAPSHOTS["fri-polynomial-folding"];
  assert.ok(Array.isArray(friSnaps) && friSnaps.length >= 3);
  for (const snap of friSnaps) {
    assert.strictEqual(snap.state.fraudList, "", "Entry 12 snapshot must clear fraudList: " + snap.id);
    assert.strictEqual(typeof snap.state.fraudOn, "boolean", "Entry 12 snapshot must set fraudOn: " + snap.id);
    assert.strictEqual(typeof snap.state.highDegree, "boolean", "Entry 12 snapshot must set highDegree: " + snap.id);
    assert.strictEqual(typeof snap.state.fraudAmp, "number", "Entry 12 snapshot must set fraudAmp: " + snap.id);
  }
  const s12 = Object.assign({ fraudList: "11", fraudOn: true, fraudAmp: 0.85 }, friSnaps[0].state);
  assert.strictEqual(s12.fraudOn, false);
  assert.strictEqual(s12.fraudList, "");

  // Entry 14: every snapshot must explicitly reset slice, anchor, whip, twist, reveal, q3
  const q14Snaps = SNAPSHOTS["multivariate-quadric-trapdoor"];
  assert.ok(Array.isArray(q14Snaps) && q14Snaps.length >= 3);
  for (const snap of q14Snaps) {
    for (const k of ["twist", "vinegar", "vAnchor", "whip", "reveal", "q3"]) {
      assert.ok(k in snap.state, "Entry 14 snapshot missing " + k + ": " + snap.id);
    }
  }
  const revealSnap = q14Snaps.find((x) => x.id === "detail");
  assert.strictEqual(revealSnap.state.vinegar, 0);
  assert.strictEqual(revealSnap.state.vAnchor, 0);
  assert.strictEqual(revealSnap.state.whip, 0);

  // Entry 01 & Entry 02 shader guards
  const k01 = fs.readFileSync(new URL("../site/fractals/twin-spiral-kleinian-column/kleinian.js", import.meta.url), "utf8");
  assert.ok(k01.includes("float large = sqrt(0.5 * (r + abs(d.x)));"), "Entry 01 stable sqrt");
  assert.ok(k01.includes("all(equal(fanDir, vec2(0.0)))"), "Entry 01 fanDir zero guard");
  const h02 = fs.readFileSync(new URL("../site/fractals/henon-atanh-bifolium-totem/henon.js", import.meta.url), "utf8");
  assert.ok(h02.includes("(z.y == 0.0 && z.x >= 0.0) ? 0.0 : atan(z.y, z.x)"), "Entry 02 clog nonnegative real guard");

  // Entry 08 CLI sweep endpoint parity
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const cliPath = fileURLToPath(new URL("../cli/fractals-cli.mjs", import.meta.url));
  const swOut = JSON.parse(execFileSync(process.execPath, [cliPath, "sweep", "08", "--param", "tau", "--from", "0.25", "--to", "0.05", "--steps", "3", "--json"], { encoding: "utf8" }));
  const rows = swOut.rows || swOut.results || swOut;
  const lastRow = rows[rows.length - 1];
  assert.strictEqual(lastRow.tau, 0.05);
  assert.strictEqual(lastRow.delay, 1);
  for (const [from, to] of [["0.05", "0.4"], ["0.4", "0.05"]]) {
    const grid = JSON.parse(execFileSync(process.execPath, [cliPath, "sweep", "08", "--param", "tau", "--from", from, "--to", to, "--steps", "8", "--json"], { encoding: "utf8" }));
    const point = grid[Number(from) < Number(to) ? 2 : 5];
    assert.equal(point.tau, 0.15);
    assert.equal(point.delay, 2);
  }
}
console.log("PASS v3.0.5 snapshot, shader and sweep regressions");
