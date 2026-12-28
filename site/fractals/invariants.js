/* Pure-JS math invariants for fractals.desync.us quantitative entries.
 * Zero-dependency ES module. Runs in Node and in the browser.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import {
  PRIMES as ISO_PRIMES, expectedVertexCount, buildGraph, verifyGraph,
} from "./supersingular-isogeny-expander/graph.js";
import {
  BLOCK_LENGTHS, TAP_WEIGHT, DEFAULT_SEED, buildCode, syndrome,
  hammingWeight, xorWeight, randomError, createDecoder, decodeUntil, verifySyndromeExact,
} from "./hqc-syndrome-decoding/code.js";
import {
  DEFAULT_N, DEFAULT_B, DEFAULT_SEED as FRI_SEED, DEFAULT_QUERY_SEED,
  DEFAULT_ALPHA_PHASE, DEFAULT_FRAUD_AMP, ACCEPT_STD, REJECT_STD,
  buildInstance, foldLayer, foldExpected, evaluateOnRoots, randomPoly, domainPoint,
} from "./fri-polynomial-folding/fri.js";
import {
  PRIMES as G2_PRIMES, buildGraph as buildG2, walkInit, walkStep, massSum, firstJacobian,
} from "./genus2-richelot-humbert/richelot.js";
import {
  secretOilOilNorm, publicOilOilNorm, oilResidual, evalCentral, evalPublic, twistMatrix, mat4Inverse, mat4Vec,
} from "./multivariate-quadric-trapdoor/math.js";
import { slhMetrics, merkleRoot, merkleAuthPath, verifyMerklePath, wotsChain } from "./slh-dsa-hypertree/math.js";
import { falconMetrics } from "./falcon-fndsa-lattice/math.js";
import { fheMetrics } from "./fhe-noise-budget-cliff/math.js";
import { checkUltrametric } from "./tropical-padic-tree/math.js";
import { buildLweBasis } from "./engine.js";
import { jsonSafeMargin } from "./nearly.js";

function mat3Mul(a, b) {
  const o = new Array(9);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
    }
  }
  return o;
}

function mat3Transpose(a) {
  return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
}

function det3(m) {
  return m[0] * (m[4] * m[8] - m[7] * m[5])
    - m[3] * (m[1] * m[8] - m[7] * m[2])
    + m[6] * (m[1] * m[5] - m[4] * m[2]);
}

function maxAbsDiff(a, b) {
  let m = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

function identity3() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function frickeI(x, y, z) {
  return x * x + y * y + z * z - 2 * x * y * z - 1;
}

function traceMap(x, y, z) {
  return [y, z, 2 * y * z - x];
}

function result(ok, detail, value, extra) {
  const residual = extra && extra.residual != null ? extra.residual : (typeof value === "number" ? value : (ok ? 0 : 1));
  const tolerance = extra && extra.tolerance != null ? extra.tolerance : (ok ? 0 : 0);
  const seed = extra && extra.seed != null ? extra.seed : 0;
  return {
    ok: !!ok,
    pass: !!ok,
    detail: detail || "",
    value: value,
    residual: residual,
    tolerance: tolerance,
    margin: jsonSafeMargin(residual, tolerance),
    durationMs: extra && extra.durationMs != null ? extra.durationMs : 0,
    seed: seed,
  };
}

export const INVARIANTS = [
  {
    id: "07-lwe-unimodular-dual",
    entry: "07",
    slug: "lwe-lattice-horizon",
    name: "det(B) = 1 and dual orthogonality B^T B* = I",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "det(B) = 1, B* = B^{-T}, B^T B* = I",
    tolerance: "1e-12",
    precision: "IEEE-754 float64",
    evaluation: "exact algebraic identity det(B)=1 and B^T B*=I; finite-precision float64 check",
    paramRange: "skew in {0, 0.45, 1.2, 1.8}",
    run(deps = {}) {
      const mkBasis = deps.buildLweBasis || buildLweBasis;
      const dualOf = deps.dualFromBasis || ((B, Binv) => mat3Transpose(Binv));
      const skews = [0, 0.45, 1.2, 1.8];
      let worstDet = 0;
      let worstOrth = 0;
      for (let i = 0; i < skews.length; i++) {
        const { B, Binv } = mkBasis(skews[i]);
        const d = det3(B);
        worstDet = Math.max(worstDet, Math.abs(d - 1));
        const Bstar = dualOf(B, Binv);
        const prod = mat3Mul(mat3Transpose(B), Bstar);
        worstOrth = Math.max(worstOrth, maxAbsDiff(prod, identity3()));
        const recon = mat3Mul(Binv, B);
        worstOrth = Math.max(worstOrth, maxAbsDiff(recon, identity3()));
      }
      const residual = Math.max(worstDet, worstOrth);
      const ok = residual < 1e-12;
      return result(ok, "det err " + worstDet + ", orth err " + worstOrth, { worstDet, worstOrth }, {
        residual: residual, tolerance: 1e-12, seed: 0,
      });
    },
  },
  {
    id: "09-phi2-vertex-degree",
    entry: "09",
    slug: "supersingular-isogeny-expander",
    name: "Phi_2 supersingular vertex counts and degree multiplicity sum = 3",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "|V| = floor(p/12)+e_2+e_3; live primes p == 11 (mod 12) give floor(p/12)+2; each vertex has 3 Phi_2 neighbor slots",
    tolerance: "exact integer",
    precision: "exact integer mod p",
    evaluation: "exact integer identity |V|=floor(p/12)+2 for p == 11 (mod 12), and degree multiplicity 3",
    paramRange: "p in {419, 1019, 1787, 2531}",
    run(deps = {}) {
      const mkGraph = deps.buildGraph || buildGraph;
      const checkGraph = deps.verifyGraph || verifyGraph;
      const notes = [];
      for (let i = 0; i < ISO_PRIMES.length; i++) {
        const p = ISO_PRIMES[i];
        const g = mkGraph(p);
        const expect = expectedVertexCount(p);
        if (g.n !== expect) {
          return result(false, "p=" + p + " |V|=" + g.n + " expected " + expect, null, {
            residual: Math.abs(g.n - expect), tolerance: 0, seed: p,
          });
        }
        const report = checkGraph(g);
        if (!report || !report.ok) {
          const err = report && report.errors && report.errors[0] ? report.errors[0] : "verifyGraph failed";
          return result(false, "p=" + p + " " + err, null, { residual: 1, tolerance: 0, seed: p });
        }
        for (let u = 0; u < g.n; u++) {
          const nb = g.verts[u].neighbors;
          if (!nb || nb.length !== 3) {
            return result(false, "p=" + p + " degree slots != 3 at " + u, null, { residual: 1, tolerance: 0, seed: p });
          }
          let filled = 0;
          for (let k = 0; k < 3; k++) if (nb[k] >= 0) filled += 1;
          if (filled !== 3) return result(false, "p=" + p + " unfilled neighbor at " + u, null, { residual: 1, tolerance: 0, seed: p });
        }
        notes.push("p=" + p + " |V|=" + g.n);
      }
      return result(true, notes.join("; "), notes, { residual: 0, tolerance: 0, seed: 0 });
    },
  },
  {
    id: "10-fricke-trace-map",
    entry: "10",
    slug: "fricke-vogt-quasicrystal-cavity",
    name: "trace-map invariant I(T(x,y,z)) = I(x,y,z)",
    category: "analytic property",
    layer: "Analytic CPU Check",
    formula: "I(x,y,z) = x^2 + y^2 + z^2 - 2 x y z - 1, T(x,y,z) = (y, z, 2 y z - x)",
    tolerance: "1e-12",
    precision: "IEEE-754 float64",
    evaluation: "exact algebraic identity I(T(x))=I(x); finite-precision float64 samples",
    paramRange: "samples on and near I = C for C in {-0.22, 0, 0.2025, 0.45}",
    run(deps = {}) {
      const stepTrace = deps.traceMap || traceMap;
      const samples = [
        [0.2, -0.3, 0.4],
        [0.8, 0.8, 0.8],
        [-0.7, 0.5, 0.15],
        [0, 0, 0],
        [0.4, -0.8, 0.6],
        [0.33, 0.33, 0.33],
      ];
      let worst = 0;
      for (let i = 0; i < samples.length; i++) {
        let [x, y, z] = samples[i];
        const i0 = frickeI(x, y, z);
        for (let k = 0; k < 3; k++) {
          const n = stepTrace(x, y, z);
          x = n[0]; y = n[1]; z = n[2];
          worst = Math.max(worst, Math.abs(frickeI(x, y, z) - i0));
        }
      }
      return result(worst < 1e-12, "max |I(T)-I| = " + worst, worst, {
        residual: worst, tolerance: 1e-12, seed: 0,
      });
    },
  },
  {
    id: "11-hqc-syndrome-decode",
    entry: "11",
    slug: "hqc-syndrome-decoding",
    name: "linear syndrome s = H e^T (mod 2) and clean low-weight decode",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "s = H e^T (mod 2); min-sum / bit-flip recover wt(e) = 6",
    tolerance: "exact GF(2)",
    precision: "exact integer mod 2",
    evaluation: "exact GF(2) identity s = H e^T; decoder success is exact bit arithmetic",
    paramRange: "n in {67, 101, 139, 199}, t = 6",
    run(deps = {}) {
      const calcSyndrome = deps.syndrome || syndrome;
      const verifyExact = deps.verifySyndromeExact || verifySyndromeExact;
      for (let i = 0; i < BLOCK_LENGTHS.length; i++) {
        const n = BLOCK_LENGTHS[i];
        const code = buildCode(n, TAP_WEIGHT);
        const e = randomError(code, 6, DEFAULT_SEED + n);
        if (hammingWeight(e) !== 6) return result(false, "wt(e) != 6 n=" + n, null, { residual: 1, tolerance: 0, seed: DEFAULT_SEED + n });
        if (!verifyExact(code, e)) return result(false, "dense H mismatch n=" + n);
        const s = calcSyndrome(code, e);
        const exactS = syndrome(code, e);
        if (s.length !== n) return result(false, "syndrome length n=" + n);
        for (let c = 0; c < n; c++) {
          if ((s[c] & 1) !== (exactS[c] & 1)) {
            return result(false, "syndrome bit mismatch n=" + n + " c=" + c, null, { residual: 1, tolerance: 0, seed: DEFAULT_SEED + n });
          }
        }
        const bp = createDecoder(code, e, { decoder: 0, alpha: 0.80 });
        decodeUntil(bp, 32);
        if (hammingWeight(bp.sRes) !== 0) {
          return result(false, "BP residual n=" + n + " sres=" + hammingWeight(bp.sRes));
        }
        if (xorWeight(e, bp.eHat) !== 0) {
          return result(false, "BP recovered error mismatch n=" + n + " xor=" + xorWeight(e, bp.eHat));
        }
        for (let k = 0; k < e.length; k++) {
          if ((bp.eHat[k] & 1) !== (e[k] & 1)) {
            return result(false, "BP error coordinate mismatch n=" + n + " k=" + k);
          }
        }
        const bf = createDecoder(code, e, { decoder: 1, alpha: 0.80 });
        decodeUntil(bf, 48);
        if (hammingWeight(bf.sRes) !== 0) {
          return result(false, "BF residual n=" + n + " sres=" + hammingWeight(bf.sRes));
        }
        if (xorWeight(e, bf.eHat) !== 0) {
          return result(false, "BF recovered error mismatch n=" + n + " xor=" + xorWeight(e, bf.eHat));
        }
        for (let k = 0; k < e.length; k++) {
          if ((bf.eHat[k] & 1) !== (e[k] & 1)) {
            return result(false, "BF error coordinate mismatch n=" + n + " k=" + k);
          }
        }
      }
      return result(true, "syndrome identity and clean decode on all block lengths", 0, {
        residual: 0, tolerance: 0, seed: DEFAULT_SEED,
      });
    },
  },
  {
    id: "12-fri-honest-vs-corrupt",
    entry: "12",
    slug: "fri-polynomial-folding",
    name: "honest FRI fold to constant apex; corrupted codeword has nonzero discrepancy",
    category: "numerical regression",
    layer: "Shared CPU Generator",
    formula: "honest apex std ~ 0; single-leaf evaluation corruption apex std > 1e-2",
    tolerance: "honest < 1e-11, fraud > 1e-2",
    precision: "IEEE-754 float64",
    evaluation: "exact degree-halving fold; finite-precision IEEE-754 complex apex std",
    paramRange: "N=128, B=4, default seeds",
    run(deps = {}) {
      const mkInstance = deps.buildInstance || buildInstance;
      const foldFn = deps.foldLayer || foldLayer;
      const honest = mkInstance({
        N: DEFAULT_N, B: DEFAULT_B, seed: FRI_SEED, querySeed: DEFAULT_QUERY_SEED,
        alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
      });
      if (!(honest.apexStd < ACCEPT_STD)) {
        return result(false, "honest apexStd " + honest.apexStd);
      }
      const poly = randomPoly(3, FRI_SEED);
      const evals = evaluateOnRoots(poly, DEFAULT_N);
      const alpha = honest.alphas ? honest.alphas[0] : { re: 1, im: 0 };
      const folded = foldFn(evals, DEFAULT_N, alpha);
      const half = DEFAULT_N >> 1;
      let foldErr = 0;
      for (let j = 0; j < half; j++) {
        const expect = foldExpected(evals[j], evals[j + half], domainPoint(DEFAULT_N, j), alpha);
        foldErr = Math.max(foldErr, Math.hypot(folded[j].re - expect.re, folded[j].im - expect.im));
      }
      if (!(foldErr < 1e-12)) {
        return result(false, "fold challenge mismatch " + foldErr, { foldErr }, { residual: foldErr, tolerance: 1e-12, seed: FRI_SEED });
      }
      const fraud = buildInstance({
        N: DEFAULT_N, B: DEFAULT_B, seed: FRI_SEED, querySeed: DEFAULT_QUERY_SEED,
        alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false,
        frauds: [{ index: 3, amp: DEFAULT_FRAUD_AMP }],
      });
      if (!(fraud.apexStd > REJECT_STD)) {
        return result(false, "fraud apexStd " + fraud.apexStd);
      }
      return result(true, "honest std " + honest.apexStd + ", fraud std " + fraud.apexStd, {
        honest: honest.apexStd, fraud: fraud.apexStd,
      }, { residual: honest.apexStd, tolerance: ACCEPT_STD, seed: FRI_SEED });
    },
  },
  {
    id: "13-richelot-mass",
    entry: "13",
    slug: "genus2-richelot-humbert",
    name: "probability mass conservation sum(mu) = 1 across Richelot walk steps",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "sum_v mu_t(v) = 1 for t = 0..24",
    tolerance: "1e-12",
    precision: "IEEE-754 float64",
    evaluation: "exact probability conservation sum(mu)=1; finite-precision float64 walk mass",
    paramRange: "p in {11, 19, 23, 31}, lazy = 0.18",
    run(deps = {}) {
      const sumMass = deps.massSum || massSum;
      const stepWalk = deps.walkStep || walkStep;
      let worst = 0;
      for (let i = 0; i < G2_PRIMES.length; i++) {
        const p = G2_PRIMES[i];
        const g = buildG2(p);
        let mass = walkInit(g, firstJacobian(g));
        worst = Math.max(worst, Math.abs(sumMass(mass) - 1));
        for (let t = 0; t < 24; t++) {
          mass = stepWalk(g, mass, 0.18);
          worst = Math.max(worst, Math.abs(sumMass(mass) - 1));
        }
      }
      return result(worst < 1e-12, "max |sum(mu) - 1| = " + worst, worst, {
        residual: worst, tolerance: 1e-12, seed: 0,
      });
    },
  },
  {
    id: "14-uov-oil-restriction",
    entry: "14",
    slug: "multivariate-quadric-trapdoor",
    name: "Oil subspace restriction U^T P_i U = 0",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "|M_OO| = 0 and P(o) = 0 on Oil vectors in the secret frame",
    tolerance: "1e-12",
    precision: "IEEE-754 float64",
    evaluation: "exact algebraic identity U^T P_i U = 0 and |M_OO|=0; finite-precision float64 residual",
    paramRange: "twist in {0, 0.35, 0.85, 1.25}, whip = 0",
    run(deps = {}) {
      const secretNorm = deps.secretOilOilNorm || secretOilOilNorm;
      const evalC = deps.evalCentral || evalCentral;
      const residFn = deps.oilResidual || oilResidual;
      const secret = secretNorm();
      if (secret !== 0) return result(false, "secret |M_OO| = " + secret);
      const oils = [
        [0, 0, 1, 0],
        [0, 0, 0, 1],
        [0, 0, 0.6, -0.8],
        [0, 0, -1.1, 0.35],
      ];
      for (let i = 0; i < oils.length; i++) {
        const f = evalC(oils[i]);
        const n = Math.hypot(f[0], f[1], f[2]);
        if (n > 1e-14) return result(false, "F(o) residual " + n);
      }
      const twists = [0, 0.35, 0.85, 1.25];
      let worst = 0;
      for (let i = 0; i < twists.length; i++) {
        const th = twists[i];
        const resid = residFn(th, 0, oils);
        worst = Math.max(worst, resid);
        if (th === 0 && publicOilOilNorm(0, 0) > 1e-14) {
          return result(false, "public |M_OO| at twist 0");
        }
        const Tinv = mat4Inverse(twistMatrix(th));
        for (let k = 0; k < oils.length; k++) {
          const x = mat4Vec(Tinv, oils[k]);
          const p = evalPublic(x, th, 0);
          worst = Math.max(worst, Math.hypot(p[0], p[1], p[2]));
        }
      }
      return result(worst < 1e-12, "max Oil residual " + worst, worst, {
        residual: worst, tolerance: 1e-12, seed: 0,
      });
    },
  },
  {
    id: "15-slh-dsa-merkle-auth",
    entry: "15",
    slug: "slh-dsa-hypertree",
    name: "SLH-DSA toy Merkle auth path and avalanche",
    category: "exact discrete identity",
    layer: "Shared CPU Generator",
    formula: "verifyMerklePath(leaf_i, authPath_i, root) = true for all leaves",
    tolerance: "0",
    precision: "exact uint32",
    evaluation: "exact binary Merkle tree root and authentication path verification",
    paramRange: "depth = 4, all 16 leaves verified",
    run() {
      const leaves = [];
      for (let i = 0; i < 16; i++) leaves.push(wotsChain(0x51a70000 + i * 17, 4));
      const root = merkleRoot(leaves);
      let fails = 0;
      for (let i = 0; i < leaves.length; i++) {
        const path = merkleAuthPath(leaves, i);
        if (!verifyMerklePath(leaves[i], path, root)) fails++;
      }
      const m = slhMetrics(4, 0, 0.65);
      const ok = fails === 0 && m.rootAvalanche > 0.15;
      return result(ok, "auth failures=" + fails + ", root avalanche=" + m.rootAvalanche.toFixed(3), fails, {
        residual: fails, tolerance: 0, seed: 0,
      });
    },
  },
  {
    id: "16-falcon-ntru-det",
    entry: "16",
    slug: "falcon-fndsa-lattice",
    name: "Falcon toy integer NTRU basis determinant f*G - g*F = q",
    category: "exact integer identity",
    layer: "Shared CPU Generator",
    formula: "det([[f, g], [F, G]]) = f*G - g*F = q on the constructed integer basis (viewer skew is schematic geometry)",
    tolerance: "0",
    precision: "exact integer",
    evaluation: "exact integer determinant identity on the constructed integer NTRU basis (f, g; F, G); excludes continuous schematic viewer shear",
    paramRange: "q in {12289, 7681} on constructed integer basis",
    run() {
      let maxErr = 0;
      for (const q of [12289, 7681]) {
        const m = falconMetrics(0, 1.15, q);
        maxErr = Math.max(maxErr, Math.abs(m.det - q));
      }
      return result(maxErr === 0, "constructed integer basis max |f*G - g*F - q| = " + maxErr, maxErr, { residual: maxErr, tolerance: 0, seed: 0 });
    },
  },
  {
    id: "17-fhe-noise-cliff",
    entry: "17",
    slug: "fhe-noise-budget-cliff",
    name: "FHE noise-budget cliff monotonicity and round-trip consistency",
    category: "analytic property",
    layer: "Shared CPU Generator",
    formula: "noise(L) strictly increases with L and decodable === (withinBudget && roundTripOk) for all integer L in 0..12",
    tolerance: "0",
    precision: "IEEE-754 float64",
    evaluation: "deterministic BFV/CKKS toy multiplicative depth noise and round-trip consistency across all integer depths 0..12",
    paramRange: "L in 0..12, q = 4096",
    run() {
      let prevNoise = -1;
      let contradictions = 0;
      for (let L = 0; L <= 12; L++) {
        const m = fheMetrics(L, 3.2, 0);
        if (!(m.noise > prevNoise)) contradictions++;
        prevNoise = m.noise;
        if (m.decodable !== (m.withinBudget && m.roundTripOk)) contradictions++;
        if (m.status === "CLEAN" && !m.roundTripOk) contradictions++;
      }
      const m0 = fheMetrics(0, 3.2, 0);
      const m10 = fheMetrics(10, 3.2, 0);
      const ok = contradictions === 0 && m0.decodable && !m10.decodable;
      return result(ok, "depths 0..12 contradictions=" + contradictions + ", L0=" + m0.status + ", L10=" + m10.status, contradictions, {
        residual: contradictions, tolerance: 0, seed: 0,
      });
    },
  },
  {
    id: "18-tropical-padic-ultrametric",
    entry: "18",
    slug: "tropical-padic-tree",
    name: "p-adic strong triangle inequality",
    category: "exact discrete identity",
    layer: "Shared CPU Generator",
    formula: "|a + b|_p <= max(|a|_p, |b|_p) for p in {2, 3, 5}",
    tolerance: "0",
    precision: "IEEE-754 float64 exact powers",
    evaluation: "exact ultrametric valuation check on Z",
    paramRange: "p in {2, 3, 5}, pairs (a, b) in Z^2",
    run() {
      let fails = 0;
      const pairs = [[6, 9], [12, 18], [25, 40], [16, 24], [27, 81], [7, 11]];
      for (const p of [2, 3, 5]) {
        for (const [a, b] of pairs) {
          if (!checkUltrametric(a, b, p).strongTriangleOk) fails++;
        }
      }
      return result(fails === 0, "ultrametric violations=" + fails, fails, { residual: fails, tolerance: 0, seed: 0 });
    },
  },
];

export function listInvariants() {
  return INVARIANTS.map((inv) => ({
    id: inv.id,
    entry: inv.entry,
    slug: inv.slug,
    name: inv.name,
    category: inv.category,
    formula: inv.formula,
    tolerance: inv.tolerance,
    precision: inv.precision,
    paramRange: inv.paramRange,
    layer: inv.layer,
    evaluation: inv.evaluation,
  }));
}

export function gpuSanityCheck() {
  if (typeof document === "undefined") {
    return { ok: true, skipped: true, id: "gpu-webgl2-readback", entry: "GPU", name: "WebGL2 readback", layer: "Shader / GPU Render", detail: "Node runner skips GPU" };
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
    if (!gl) {
      canvas.width = 0;
      canvas.height = 0;
      return { ok: true, skipped: true, id: "gpu-webgl2-readback", entry: "GPU", name: "WebGL2 readback", layer: "Shader / GPU Render", detail: "WebGL2 unavailable; skipped" };
    }
    try {
      gl.viewport(0, 0, 8, 8);
      gl.clearColor(0, 1, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const px = new Uint8Array(4);
      gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ok = px[0] === 0 && px[1] === 255 && px[2] === 0 && px[3] === 255;
      return { ok, skipped: false, id: "gpu-webgl2-readback", entry: "GPU", name: "WebGL2 readback", layer: "Shader / GPU Render", detail: "rgba " + Array.from(px).join(",") };
    } finally {
      try {
        if (!gl.isContextLost()) {
          if (gl && !gl.isContextLost()) {
            const lose = gl.getExtension("WEBGL_lose_context");
            if (lose) lose.loseContext();
          }
          if (canvas) { canvas.width = 0; canvas.height = 0; }
        }
      } catch (_) {}
      canvas.width = 0;
      canvas.height = 0;
    }
  } catch (err) {
    return { ok: false, skipped: false, id: "gpu-webgl2-readback", entry: "GPU", name: "WebGL2 readback", layer: "Shader / GPU Render", detail: String(err && err.message ? err.message : err) };
  }
}

export function runInvariant(id, deps) {
  const inv = INVARIANTS.find((x) => x.id === id);
  if (!inv) return { ok: false, pass: false, detail: "unknown invariant " + id, residual: 1, tolerance: 0, margin: null, durationMs: 0, seed: 0 };
  const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  try {
    const out = inv.run(deps || {});
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const packed = Object.assign({ id: inv.id, entry: inv.entry, name: inv.name }, out);
    packed.pass = !!packed.ok;
    packed.durationMs = Math.max(0, t1 - t0);
    if (packed.margin != null && !Number.isFinite(packed.margin)) packed.margin = null;
    if (packed.residual != null && !Number.isFinite(packed.residual)) packed.residual = null;
    return packed;
  } catch (err) {
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    return {
      ok: false, pass: false, id: inv.id, entry: inv.entry, name: inv.name,
      detail: String(err && err.message ? err.message : err),
      residual: 1, tolerance: 0, margin: null, durationMs: Math.max(0, t1 - t0), seed: 0,
    };
  }
}

export function runAllInvariants() {
  return INVARIANTS.map((inv) => runInvariant(inv.id));
}
