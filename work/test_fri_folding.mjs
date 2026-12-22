/* Node math unit test for Entry 12 ZK-STARK / FRI Polynomial Folding.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  DOMAIN_SIZES, BLOWUPS, DEFAULT_SEED, DEFAULT_QUERY_SEED, DEFAULT_ALPHA_PHASE,
  DEFAULT_FRAUD_AMP, ACCEPT_STD, REJECT_STD,
  degreeBound, foldRounds, evaluateOnRoots, randomPoly, withHighDegreeTerm,
  applyPointFraud, foldTower, alphaList, complexStd, highFreqEnergy,
  towerCollinearity, queryCollinearity, queryIndices, queryPath,
  buildInstance, foldExpected, domainPoint, cAbs, cSub,
} from "../site/fractals/fri-polynomial-folding/fri.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

for (const N of DOMAIN_SIZES) {
  for (const B of BLOWUPS) {
    const D = degreeBound(N, B);
    const R = foldRounds(N, B);
    check(D === (N / B) - 1, "D = N/B - 1 N=" + N + " B=" + B);
    check(R === Math.log2(N / B), "R = log2(N/B) N=" + N + " B=" + B);

    const honest = buildInstance({
      N: N, B: B, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
      alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
    });
    check(honest.layers[0].length === N, "base domain N=" + N + " B=" + B);
    check(honest.apex.length === B, "apex length B N=" + N + " B=" + B);
    check(honest.apexStd < ACCEPT_STD, "honest apexStd < 1e-11 N=" + N + " B=" + B + " std=" + honest.apexStd);
    check(honest.eHi < 1e-20, "honest E_hi ~ 0 N=" + N + " B=" + B + " E=" + honest.eHi);
    check(honest.status === "ACCEPT", "honest ACCEPT N=" + N + " B=" + B);
    check(honest.honestColi.maxErr < 1e-12, "honest collinearity N=" + N + " B=" + B + " err=" + honest.honestColi.maxErr);
    check(honest.queryErr < 1e-12, "honest query pairs N=" + N + " B=" + B + " err=" + honest.queryErr);

    const fraudEvals = applyPointFraud(honest.honest0, 3, DEFAULT_FRAUD_AMP, N, B);
    const fraudInst = buildInstance({
      N: N, B: B, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
      alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false,
      frauds: [{ index: 3, amp: DEFAULT_FRAUD_AMP }],
    });
    check(fraudInst.apexStd > REJECT_STD, "single-leaf corruption apexStd > 1e-2 N=" + N + " B=" + B + " std=" + fraudInst.apexStd);
    check(fraudInst.status === "REJECT", "single-leaf corruption REJECT N=" + N + " B=" + B);
    check(fraudInst.coli.maxErr < 1e-12, "fraud fold still collinear N=" + N + " B=" + B);

    const cheat = buildInstance({
      N: N, B: B, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
      alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: true, frauds: [],
    });
    check(cheat.liveCoeffs.length === D + 2, "degree D+1 coeffs N=" + N + " B=" + B);
    check(cheat.apexStd > REJECT_STD, "degree-(D+1) apexStd > 1e-2 N=" + N + " B=" + B + " std=" + cheat.apexStd);
    check(cheat.status === "REJECT", "degree-(D+1) REJECT N=" + N + " B=" + B);

    const alphas = alphaList(DEFAULT_ALPHA_PHASE, R);
    const coeffs = randomPoly(D, DEFAULT_SEED + N + B);
    const ev = evaluateOnRoots(coeffs, N);
    const layers = foldTower(ev, N, alphas);
    const coli = towerCollinearity(layers, N, alphas);
    check(coli.maxErr < 1e-12, "independent honest fold collinear N=" + N + " B=" + B);
    check(complexStd(layers[R]) < ACCEPT_STD, "independent honest constant N=" + N + " B=" + B);

    const qs = queryIndices(N, DEFAULT_QUERY_SEED, 6);
    const qErr = queryCollinearity(layers, N, alphas, qs);
    check(qErr < 1e-12, "independent query pairs N=" + N + " B=" + B);

    const path = queryPath(qs[0], N, R);
    check(path.length === R + 1, "query path length N=" + N + " B=" + B);
    check(path[R].M === B, "query path ends at B N=" + N + " B=" + B);
    for (let r = 0; r < R; r++) {
      const child = path[r].queried % (path[r].M >> 1);
      check(path[r + 1].queried === child,
        "query folds q -> q mod (M/2) N=" + N + " B=" + B + " r=" + r);
    }

    // Direct pair check at the base ring.
    const j = 5;
    const x = domainPoint(N, j);
    const expected = foldExpected(ev[j], ev[j + (N >> 1)], x, alphas[0]);
    const err = cAbs(cSub(layers[1][j], expected));
    check(err < 1e-12, "base pair fold identity N=" + N + " B=" + B + " err=" + err);

    // Independent even/odd butterfly from first principles. This block does
    // not call foldLayer, foldExpected, or foldTower.
    const half = N >> 1;
    let refMax = 0;
    for (let k = 0; k < half; k++) {
      const fx = ev[k];
      const fnx = ev[k + half];
      const ang = (2 * Math.PI * (k % N)) / N;
      const xr = Math.cos(ang);
      const xi = Math.sin(ang);
      const evenRe = 0.5 * (fx.re + fnx.re);
      const evenIm = 0.5 * (fx.im + fnx.im);
      const diffRe = 0.5 * (fx.re - fnx.re);
      const diffIm = 0.5 * (fx.im - fnx.im);
      const oddRe = diffRe * xr + diffIm * xi;
      const oddIm = diffIm * xr - diffRe * xi;
      const ar = alphas[0].re;
      const ai = alphas[0].im;
      const refRe = evenRe + ar * oddRe - ai * oddIm;
      const refIm = evenIm + ar * oddIm + ai * oddRe;
      const d = Math.hypot(layers[1][k].re - refRe, layers[1][k].im - refIm);
      if (d > refMax) refMax = d;
    }
    check(refMax < 1e-12, "independent butterfly matches production fold N=" + N + " B=" + B + " err=" + refMax);

    const cheatCoeffs = withHighDegreeTerm(coeffs, 0.62);
    const cheatEv = evaluateOnRoots(cheatCoeffs, N);
    const cheatLayers = foldTower(cheatEv, N, alphas);
    check(complexStd(cheatLayers[R]) > REJECT_STD, "independent degree cheat N=" + N + " B=" + B);
    check(highFreqEnergy(cheatLayers[R]) > 1e-6, "degree cheat E_hi N=" + N + " B=" + B);

    void fraudEvals;
  }
}

if (fail) {
  console.log("failures", fail);
  process.exit(1);
}
console.log("all math checks passed");
