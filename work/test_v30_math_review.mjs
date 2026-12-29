/* Regression checks for the Entries 15-18 math and scope review fixes.
 * Expected values are computed independently of the code under test.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as slh from "../site/fractals/slh-dsa-hypertree/math.js";
import * as fal from "../site/fractals/falcon-fndsa-lattice/math.js";
import * as fhe from "../site/fractals/fhe-noise-budget-cliff/math.js";
import * as trop from "../site/fractals/tropical-padic-tree/math.js";
import { MATH_SCOPE, SCOPE_BADGES } from "../site/fractals/math-scope.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let passed = 0;
let failed = 0;
function check(name, fn) {
  try { fn(); } catch (e) { failed++; console.log("FAIL", name, "-", String(e.message).split("\n")[0].slice(0, 200)); return; }
  passed += 1;
  console.log("ok  ", name);
}

// ---------- Entry 16 ----------
check("Entry 16 toy basis uses f=111, g=110 with exact determinant and rising defect", () => {
  const q = 12289;
  const f = 111, g = 110;
  const k = Math.round((q * g + q * f) / (f * f + g * g));
  const F0 = q - k * f, G0 = q - k * g;
  assert.equal(F0, -32);
  assert.equal(G0, 79);
  const b = fal.ntruToyBasis(0, q);
  assert.deepEqual([b.f, b.g, b.F, b.G, b.det], [f, g, F0, G0, q]);
  const defect = (s) => {
    const b2 = [F0 + s * f, G0 + s * g];
    return (Math.hypot(f, g) * Math.hypot(b2[0], b2[1])) / q;
  };
  const want = { 0: 1.084, 0.12: 1.196, 0.35: 1.497, 1.85: 4.215, 2.2: 4.893 };
  for (const [s, w] of Object.entries(want)) {
    const m = fal.falconMetrics(Number(s), 1.15, q);
    assert.ok(Math.abs(m.orthogonalityDefect - defect(Number(s))) < 1e-9, "defect at skew " + s);
    assert.equal(Number(m.orthogonalityDefect.toFixed(3)), w, "defect at skew " + s + " is " + m.orthogonalityDefect);
  }
  let prev = 0;
  for (let i = 0; i <= 220; i++) {
    const d = fal.falconMetrics(i / 100, 1.15, q).orthogonalityDefect;
    assert.ok(d > prev, "defect rises at skew " + i / 100);
    prev = d;
  }
  // The skewed preset is visibly skewed.
  assert.ok(fal.falconMetrics(1.85, 0.95, q).orthogonalityDefect > 4);
});

check("Entry 16 comments and scope describe the 2D integer toy basis honestly", () => {
  const src = read("site/fractals/falcon-fndsa-lattice/math.js");
  assert.ok(!src.includes("for odd q"), "identity comment no longer says odd q");
  assert.ok(/integer\s*\n?\s*(\/\/ )?basis change only at integer skew/.test(src), "shear comment says integer only at integer skew");
  assert.ok(/heuristic/.test(src), "anisotropy labeled heuristic");
  const sc = MATH_SCOPE["falcon-fndsa-lattice"];
  const all = JSON.stringify(sc);
  assert.ok(/background/i.test(all) && /no (discrete Gaussian )?(sampler|density)/i.test(all), "scope says Gaussian equation is background");
  assert.ok(/2D/.test(all), "scope says the toy basis is 2D");
});

check("Entry 16 HUD prints defect-1 and anisotropy in fixed notation", () => {
  const v = read("site/fractals/falcon-fndsa-lattice/falcon.js");
  assert.ok(!/defect-1=" \+ [^\n]*toExponential/.test(v), "defect-1 not exponential");
  assert.ok(!/anisotropy=" \+ [^\n]*toExponential/.test(v), "anisotropy not exponential");
  const w = read("work/replay_worker.mjs");
  assert.ok(!/sci\("defect-1="/.test(w), "replay worker compares fixed defect-1");
});

// ---------- Entry 17 ----------
check("Entry 17 round trip uses Q=65536, t=16, limit Q/(2t)=2048 and no hidden 0.12", () => {
  const src = read("site/fractals/fhe-noise-budget-cliff/math.js");
  assert.ok(!/0\.12/.test(src), "no 0.12 scaling");
  const m = fhe.fheMetrics(4, 3.2, 0);
  assert.equal(m.bound, 2048);
  assert.equal(m.Q, 65536);
  assert.equal(m.t, 16);
  assert.equal(m.delta, 4096);
  // Independent decode: c = Delta*m + e mod Q, decode round(c*t/Q) mod t.
  const decodeOk = (noise) => {
    const Q = 65536, t = 16, delta = 4096;
    const c = ((5 * delta + Math.floor(noise)) % Q + Q) % Q;
    return Math.round((c * t) / Q) % t === 5;
  };
  for (const n of [0, 100, 2047, 2047.9, 2048, 3000, 63487.5, 63488, 67583.9, 67584]) {
    assert.equal(fhe.fheRoundTrip(5, n).ok, decodeOk(n), "round trip at noise " + n);
  }
  assert.equal(fhe.fheRoundTrip(5, 2047.9).ok, true);
  assert.equal(fhe.fheRoundTrip(5, 2048).ok, false);
});

check("Entry 17 withinBudget implies roundTripOk across the reachable input range", () => {
  let n = 0, wrappedOk = 0;
  for (let d = 0; d <= 120; d++) {
    for (let b = 5; b <= 120; b++) {
      for (let s = 0; s <= 20; s++) {
        const m = fhe.fheMetrics(d / 10, b / 10, s / 20);
        if (m.withinBudget) assert.ok(m.roundTripOk, "budget ok but round trip failed at " + [d / 10, b / 10, s / 20] + " noise " + m.noise);
        if (!m.withinBudget && m.roundTripOk) wrappedOk++;
        assert.equal(m.decodable, m.withinBudget && m.roundTripOk);
        n++;
      }
    }
  }
  assert.ok(n > 20000);
  assert.ok(wrappedOk > 0, "wrapped noise can decode again, so CLEAN needs both checks");
});

check("Entry 17 reports the clamped effective depth used for the noise", () => {
  const m = fhe.fheMetrics(40, 3.2, 0);
  assert.equal(m.effectiveDepth, 12);
  const st = fhe.fheNoiseAtDepth(40, 3.2, 2.15, 4096);
  assert.equal(m.noise, st.noise);
});

check("Entry 17 wording names the decoding limit Q/(2t) and discloses Q, t, Delta", () => {
  const files = ["site/fractals/fhe-noise-budget-cliff/math.js", "site/fractals/fhe-noise-budget-cliff/panel.js",
    "site/fractals/fhe-noise-budget-cliff/fhe.js", "site/fractals/math-scope.js", "site/fractals/registry.js",
    "site/fractals/tours-data.js", "site/fractals/numerical.js", "site/fractals/property-sweeps.js",
    "work/replay_worker.mjs", "work/make_meta.py", "work/make_og.py", "site/fhe-noise-budget-cliff.html"];
  for (const f of files) {
    const s = read(f);
    assert.ok(!s.includes("q/2") && !s.includes("q / 2"), f + " still says q/2");
  }
  for (const f of fs.readdirSync(path.join(ROOT, "site")).filter((x) => x.endsWith(".html"))) {
    assert.ok(!read("site/" + f).includes("modulus q/2 boundary"), "site/" + f + " index card list");
  }
  const sc = JSON.stringify(MATH_SCOPE["fhe-noise-budget-cliff"]);
  assert.ok(sc.includes("Q/(2t)"), "scope names Q/(2t)");
  assert.ok(sc.includes("65536") && sc.includes("Delta"), "scope discloses Q and Delta");
  assert.ok(!/budget can be positive while round-trip fails|does not always mean/.test(sc + read("site/fractals/registry.js")), "old disagreement wording removed");
});

// ---------- Entry 15 ----------
check("Entry 15 FORS comment and scope define s as total signatures including the current one", () => {
  const src = read("site/fractals/slh-dsa-hypertree/math.js");
  assert.ok(/sigCount - 1 earlier/.test(src), "comment says s-1 earlier signatures");
  const sc = JSON.stringify(MATH_SCOPE["slh-dsa-hypertree"]);
  assert.ok(/including the current/.test(sc), "scope defines s");
  assert.ok(sc.includes("F(c_k, k+1)") || sc.includes("F(c_k, k + 1)"), "WOTS+ toy chain uses the step number");
  assert.ok(/address/.test(sc), "scope says real WOTS+ uses a full address");
  assert.equal(slh.forsExposure(0, 4).exposedFrac, 0);
});

// ---------- Entry 18 ----------
check("Entry 18 badges match its disclosure", () => {
  assert.deepEqual(MATH_SCOPE["tropical-padic-tree"].badges, ["EXACT ULTRAMETRIC", "NUMERICAL MODEL", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"]);
});

check("Entry 18 ultrametric check uses exact integer valuations", () => {
  const src = read("site/fractals/tropical-padic-tree/math.js");
  const body = src.slice(src.indexOf("export function checkUltrametric"), src.indexOf("export function tropicalPadicMetrics"));
  assert.ok(!/1e-15/.test(body) && /strongTriangleOk: vab >= Math\.min\(va, vb\)/.test(body), "no Float64 norm comparison");
  const v = (n, p) => { n = Math.abs(n); if (n === 0) return Infinity; let k = 0; while (n % p === 0) { n /= p; k++; } return k; };
  for (const p of [2, 3, 5]) {
    for (let a = -400; a <= 400; a += 1) {
      for (let b = -60; b <= 60; b += 1) {
        const want = v(a + b, p) >= Math.min(v(a, p), v(b, p));
        assert.equal(trop.checkUltrametric(a, b, p).strongTriangleOk, want, [a, b, p].join(","));
      }
    }
  }
  // Beyond 2^53 the sum is not exact; the check must not claim a wrong answer silently.
  const big = 2 ** 53;
  assert.throws(() => trop.checkUltrametric(big * 2, -big * 2 + 1, 2));
  // p=5 sample pair has distinct valuations.
  const m = trop.tropicalPadicMetrics(5, 0.35, 4);
  assert.equal(m.ultrametricOk, true);
  const src2 = read("site/fractals/tropical-padic-tree/math.js");
  assert.ok(!/p \* p \* 7, p \* 5/.test(src2), "sample pair changed for distinct valuations");
});

check("Entry 18 rejects unsupported primes instead of using 3", () => {
  for (const p of [7, 4, 0, -3, 3.5]) {
    assert.throws(() => trop.padicValuation(7, p), "valuation p=" + p);
    assert.throws(() => trop.padicNorm(7, p), "norm p=" + p);
    assert.throws(() => trop.checkUltrametric(7, 7, p), "ultrametric p=" + p);
    assert.throws(() => trop.tropicalPadicMetrics(p, 0.35, 4), "metrics p=" + p);
  }
  assert.equal(trop.padicValuation(9, 3), 2);
  assert.equal(trop.tropicalPadicMetrics(undefined, 0.35, 4).prime, 3);
});

// ---------- falsy zero ----------
check("Entries 15-18 treat explicit 0 as 0 and missing or NaN as the default", () => {
  assert.equal(fal.falconMetrics(0.25, 0).sigma, 0.35);
  assert.equal(fal.falconMetrics(0.25, undefined).sigma, 1.15);
  assert.equal(fal.falconMetrics(0.25, NaN).sigma, 1.15);
  assert.equal(fal.falconMetrics(0.25, null).sigma, 1.15);
  assert.equal(fal.falconMetrics(0.25, "").sigma, 1.15);
  assert.equal(fal.falconMetrics(0.25, 1.15, 0).q, 17);
  assert.equal(fhe.fheNoiseAtDepth(4, 0).noise, 0.5 * Math.pow(2.15, 4));
  assert.equal(fhe.fheNoiseAtDepth(4, null).noise, 2.4 * Math.pow(2.15, 4));
  assert.equal(fhe.fheNoiseAtDepth(0, 3.2).depth, 0);
  assert.equal(slh.slhMetrics(0, 0, 0).depth, 2);
  assert.equal(slh.slhMetrics(undefined, 0, 0).depth, 4);
  assert.equal(slh.forsExposure(0, 0).leaves, 4);
  assert.equal(trop.tropicalPadicMetrics(3, 0.35, 0).treeNodes, trop.tropicalPadicMetrics(3, 0.35, 2).treeNodes);
  assert.equal(trop.tropicalPadicMetrics(3, 0.35, undefined).treeNodes, trop.tropicalPadicMetrics(3, 0.35, 4).treeNodes);
});

// ---------- direct API edge cases ----------
check("Entry 17 fheMetrics clamps depth to [0, 12] before effective depth and returned depth", () => {
  for (const boot of [0, 0.5, 1]) {
    for (const d of [12.5, 13, 20, 1e6]) {
      const m = fhe.fheMetrics(d, 2.4, boot);
      const ref = fhe.fheMetrics(12, 2.4, boot);
      assert.equal(m.depth, 12, "depth " + d);
      assert.equal(m.effectiveDepth, ref.effectiveDepth, "effDepth " + d + " boot " + boot);
      assert.equal(m.effectiveDepth, 12 * (1 - 0.65 * boot));
      assert.equal(m.noise, ref.noise);
      assert.equal(m.status, ref.status);
    }
    for (const d of [-0.5, -3, -1e6]) {
      const m = fhe.fheMetrics(d, 2.4, boot);
      const ref = fhe.fheMetrics(0, 2.4, boot);
      assert.equal(m.depth, 0, "depth " + d);
      assert.equal(m.effectiveDepth, ref.effectiveDepth);
      assert.equal(m.noise, ref.noise);
    }
  }
  // In-range depths and defaults are unchanged.
  assert.equal(fhe.fheMetrics(1.5, 2.4, 0).depth, 1.5);
  assert.equal(fhe.fheMetrics(undefined).depth, 1.5);
  assert.equal(fhe.fheMetrics(null).depth, 1.5);
  assert.equal(fhe.fheMetrics(0).depth, 0);
  assert.equal(fhe.fheMetrics(12).depth, 12);
  assert.equal(fhe.fheMetrics(6, 2.4, 1).effectiveDepth, 6 * (1 - 0.65));
});

check("Entries 15 and 16 fall back to documented defaults for null, empty and NaN, keeping a real 0", () => {
  for (const missing of [undefined, null, "", NaN, "abc"]) {
    assert.equal(slh.slhMetrics(4, 0, missing).avalancheParam, 0.65, "avalanche " + String(missing));
    assert.equal(fal.falconMetrics(missing, 1.15).skew, 0.12, "skew " + String(missing));
    assert.equal(fal.ntruToyBasis(missing).skew, 0.12, "basis skew " + String(missing));
  }
  assert.equal(slh.slhMetrics(4, 0).avalancheParam, 0.65);
  assert.equal(fal.falconMetrics().skew, 0.12);
  assert.equal(slh.slhMetrics(4, 0, 0).avalancheParam, 0);
  assert.equal(slh.slhMetrics(4, 0, "0").avalancheParam, 0);
  assert.equal(fal.falconMetrics(0, 1.15).skew, 0);
  assert.equal(fal.falconMetrics("0", 1.15).skew, 0);
  assert.equal(fal.falconMetrics(0.5, 1.15).skew, 0.5);
  assert.equal(slh.slhMetrics(4, 0, 0.3).avalancheParam, 0.3);
  assert.equal(slh.slhMetrics(4, 0, 5).avalancheParam, 1);
  assert.equal(fal.falconMetrics(9, 1.15).skew, 2.2);
  // Missing skew now matches the default skew result.
  assert.equal(fal.falconMetrics(null, 1.15).orthogonalityDefect, fal.falconMetrics(0.12, 1.15).orthogonalityDefect);
});

check("Entry 18 padicValuation and padicNorm enforce safe integers like checkUltrametric", () => {
  const unsafe = [2 ** 53, -(2 ** 53), 2 ** 60, 1e21, 2 ** 53 + 4];
  for (const n of unsafe) {
    for (const p of [2, 3, 5]) {
      assert.throws(() => trop.padicValuation(n, p), RangeError, "valuation " + n);
      assert.throws(() => trop.padicNorm(n, p), RangeError, "norm " + n);
      assert.throws(() => trop.checkUltrametric(n, 1, p), RangeError, "ultrametric " + n);
    }
  }
  // Safe inputs keep their previous results, including rounding like checkUltrametric.
  assert.equal(trop.padicValuation(0), Infinity);
  assert.equal(trop.padicNorm(0), 0);
  assert.equal(trop.padicValuation(undefined), Infinity);
  // Non-finite input falls back to 0, the same as checkUltrametric.
  assert.equal(trop.padicValuation(Infinity), Infinity);
  assert.equal(trop.checkUltrametric(Infinity, 0, 3).na, 0);
  assert.equal(trop.padicValuation(null), Infinity);
  assert.equal(trop.padicValuation(9, 3), 2);
  assert.equal(trop.padicValuation(-45, 3), 2);
  assert.equal(trop.padicValuation(9.2, 3), 2);
  assert.equal(trop.padicValuation(Number.MAX_SAFE_INTEGER, 2), 0);
  assert.equal(trop.padicNorm(45, 3), 1 / 9);
  assert.equal(trop.padicNorm(7, 5), 1);
  for (const p of [2, 3, 5]) for (let a = -400; a <= 400; a++) {
    let k = 0;
    if (a !== 0) while (a % p ** (k + 1) === 0) k++;
    assert.equal(trop.padicValuation(a, p), a === 0 ? Infinity : k);
  }
});

// ---------- badges ----------
check("every math scope badge is registered in SCOPE_BADGES", () => {
  for (const [slug, sc] of Object.entries(MATH_SCOPE)) {
    for (const b of sc.badges) assert.ok(SCOPE_BADGES.includes(b), slug + " badge " + b + " is not registered");
  }
});

// ---------- Lean ----------
check("AxiomAudit.lean prints axioms for every intended theorem", () => {
  const intended = [
    "unimodular_shear2_det_one", "unimodular_shear2_preserves_det", "unimodular_shear3_preserves_det",
    "vieta_involution", "vieta_preserves_fricke", "trace_map_preserves_fricke",
    "gf2_xor_involution", "vecXor_involution", "gf2_dot_xor_linear", "gf2_syndrome_linear",
    "uov_oil_vanishes", "uov_oil_linear_in_oil",
    "gf2_xor_comm", "gf2_xor_assoc", "gf2_xor_self", "gf2_and_xor_distrib",
    "finding04_sandwich_upper", "finding04_volSq_eq", "finding04_sandwich_lower",
    "finding04_step2_full_stretch", "finding04_step3_onset", "finding04_step3_strict_witness",
    "Hermite08.left_scaled", "Hermite08.right_scaled", "Hermite08.midpoint_scaled", "Hermite08.history_causal",
  ];
  assert.equal(intended.length, 26);
  const audit = read("lean/AxiomAudit.lean");
  const printed = [...audit.matchAll(/^#print axioms FractalsProofs\.(\S+)/gm)].map((m) => m[1]);
  assert.deepEqual(printed.slice().sort(), intended.slice().sort());
  // Every printed name is declared in the Lean sources.
  const decl = read("lean/FractalsProofs.lean") + read("lean/FractalsProofs/Finding04002.lean") + read("lean/FractalsProofs/Hermite08.lean");
  for (const n of intended) {
    const short = n.split(".").pop();
    assert.ok(new RegExp("theorem\\s+" + short + "\\b").test(decl), "declared " + n);
  }
});

check("FractalsProofs.lean header names Entry 08 and accurate counts", () => {
  const root = read("lean/FractalsProofs.lean");
  const head = root.slice(0, root.indexOf("-/"));
  assert.ok(/Entry 08/.test(head), "header names Entry 08");
  assert.ok(head.includes("18 principal displayed theorems"), "historical phrase kept");
  assert.ok(/26/.test(head), "header states the 26 audited theorems");
});

console.log((failed ? "FAIL" : "PASS") + " test_v30_math_review (" + passed + " passed, " + failed + " failed)");
if (failed) process.exit(1);
