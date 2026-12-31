/* Exact FRI polynomial folding on a multiplicative roots-of-unity domain.
 * This viewer evaluates Reed-Solomon codewords on the complex N-th roots of
 * unity. It is a geometric FRI butterfly demo, not a production finite-field
 * FRI protocol. The apex ACCEPT / REJECT lamp uses the standard deviation of
 * the folded evaluations, not Merkle commitments or Fiat-Shamir queries.
 * Reed-Solomon evaluations of P(x) = sum_{k=0}^{deg} c_k x^k on the N-th roots
 * of unity, then the FRI butterfly
 *   f_even(x^2) = 0.5 * (f(x) + f(-x))
 *   f_odd(x^2)  = 0.5 * (f(x) - f(-x)) / x
 *   f_next(x^2) = f_even + alpha * f_odd
 * Honest degree <= D = N/B - 1 folds to a strictly constant B-point apex.
 * Discrepancy |live - honest| is an oracle-reference teaching diagnostic.
 * A real FRI verifier does not hold the honest polynomial to compute it.
 * Single-leaf evaluation corruption is a teaching perturbation, not a 1-bit flip.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const DOMAIN_SIZES = [64, 128, 256];
export const BLOWUPS = [2, 4, 8];
export const DEFAULT_N = 128;
export const DEFAULT_B = 4;
export const DEFAULT_SEED = 7;
export const DEFAULT_QUERY_SEED = 11;
export const DEFAULT_FRAUD_INDEX = 11;
export const DEFAULT_ALPHA_PHASE = 0.70;
export const DEFAULT_FRAUD_AMP = 0.85;
export const ACCEPT_STD = 1e-11;
export const REJECT_STD = 1e-2;
export const QUERY_COUNT = 6;

export function clampInt(v, lo, hi) {
  const n = Math.round(Number(v) || 0);
  return Math.min(hi, Math.max(lo, n));
}

export function log2i(n) {
  let r = 0;
  let x = n | 0;
  while (x > 1) {
    x >>= 1;
    r += 1;
  }
  return r;
}

export function nFromIndex(idx) {
  return DOMAIN_SIZES[clampInt(idx, 0, DOMAIN_SIZES.length - 1)];
}

export function bFromIndex(idx) {
  return BLOWUPS[clampInt(idx, 0, BLOWUPS.length - 1)];
}

export function nIndex(N) {
  const i = DOMAIN_SIZES.indexOf(N | 0);
  return i < 0 ? DOMAIN_SIZES.indexOf(DEFAULT_N) : i;
}

export function bIndex(B) {
  const i = BLOWUPS.indexOf(B | 0);
  return i < 0 ? BLOWUPS.indexOf(DEFAULT_B) : i;
}

export function degreeBound(N, B) {
  return ((N / B) | 0) - 1;
}

export function foldRounds(N, B) {
  return log2i((N / B) | 0);
}

export function rateRho(B) {
  return 1 / B;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function c(re, im) {
  return { re: re, im: im || 0 };
}

export function cAdd(a, b) {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a, b) {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a, b) {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

export function cScale(a, s) {
  return { re: a.re * s, im: a.im * s };
}

export function cConj(a) {
  return { re: a.re, im: -a.im };
}

export function cAbs(a) {
  return Math.hypot(a.re, a.im);
}

export function cAbs2(a) {
  return a.re * a.re + a.im * a.im;
}

export function cis(theta) {
  return { re: Math.cos(theta), im: Math.sin(theta) };
}

/* Unit-circle inverse: 1/x = conj(x) when |x| = 1. */
export function cInvUnit(x) {
  return cConj(x);
}

export function domainPoint(M, j) {
  const a = (2 * Math.PI * (j % M)) / M;
  return { re: Math.cos(a), im: Math.sin(a) };
}

export function evalPoly(coeffs, x) {
  let re = 0;
  let im = 0;
  for (let k = coeffs.length - 1; k >= 0; k--) {
    const ck = coeffs[k];
    const nr = re * x.re - im * x.im + ck.re;
    const ni = re * x.im + im * x.re + ck.im;
    re = nr;
    im = ni;
  }
  return { re: re, im: im };
}

export function randomPoly(degree, seed) {
  const rng = mulberry32(seed >>> 0);
  const D = Math.max(0, degree | 0);
  const coeffs = new Array(D + 1);
  for (let k = 0; k <= D; k++) {
    const mag = 0.16 + 0.52 * rng();
    const ph = rng() * Math.PI * 2;
    coeffs[k] = { re: mag * Math.cos(ph), im: mag * Math.sin(ph) };
  }
  coeffs[0].re += 0.42;
  coeffs[0].im += 0.11;
  if (D >= 1) {
    coeffs[D].re += 0.18;
    coeffs[D].im -= 0.09;
  }
  return coeffs;
}

export function clonePoly(coeffs) {
  return coeffs.map((z) => ({ re: z.re, im: z.im }));
}

export function withHighDegreeTerm(coeffs, extra) {
  const out = clonePoly(coeffs);
  const mag = extra == null ? 0.62 : extra;
  out.push({ re: mag, im: -0.27 * mag });
  return out;
}

export function evaluateOnRoots(coeffs, N) {
  const out = new Array(N);
  for (let j = 0; j < N; j++) out[j] = evalPoly(coeffs, domainPoint(N, j));
  return out;
}

export function cloneEvals(evals) {
  return evals.map((z) => ({ re: z.re, im: z.im }));
}

export function alphaAt(phase, r) {
  return cis(phase + r * 1.17);
}

export function alphaList(phase, rounds) {
  const out = new Array(rounds);
  for (let r = 0; r < rounds; r++) out[r] = alphaAt(phase, r);
  return out;
}

/* Exact FRI fold of one layer of size M (M even) onto M/2. */
export function foldLayer(evals, M, alpha) {
  const half = M >> 1;
  const next = new Array(half);
  for (let j = 0; j < half; j++) {
    const fx = evals[j];
    const fnx = evals[j + half];
    const x = domainPoint(M, j);
    const even = cScale(cAdd(fx, fnx), 0.5);
    const diff = cScale(cSub(fx, fnx), 0.5);
    const odd = cMul(diff, cInvUnit(x));
    next[j] = cAdd(even, cMul(alpha, odd));
  }
  return next;
}

export function foldExpected(fx, fnx, x, alpha) {
  const even = cScale(cAdd(fx, fnx), 0.5);
  const diff = cScale(cSub(fx, fnx), 0.5);
  const odd = cMul(diff, cInvUnit(x));
  return cAdd(even, cMul(alpha, odd));
}

export function foldTower(evals0, N, alphas) {
  const layers = [cloneEvals(evals0)];
  let M = N;
  for (let r = 0; r < alphas.length; r++) {
    if (M < 2) break;
    layers.push(foldLayer(layers[r], M, alphas[r]));
    M >>= 1;
  }
  return layers;
}

export function complexMean(evals) {
  let re = 0;
  let im = 0;
  const n = evals.length || 1;
  for (let i = 0; i < evals.length; i++) {
    re += evals[i].re;
    im += evals[i].im;
  }
  return { re: re / n, im: im / n };
}

export function complexStd(evals) {
  const n = evals.length;
  if (!n) return 0;
  const mu = complexMean(evals);
  let acc = 0;
  for (let i = 0; i < n; i++) acc += cAbs2(cSub(evals[i], mu));
  return Math.sqrt(acc / n);
}

export function dftCoeffs(evals) {
  const M = evals.length;
  const out = new Array(M);
  for (let k = 0; k < M; k++) {
    let re = 0;
    let im = 0;
    for (let j = 0; j < M; j++) {
      const a = (-2 * Math.PI * k * j) / M;
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      re += evals[j].re * cs - evals[j].im * sn;
      im += evals[j].re * sn + evals[j].im * cs;
    }
    out[k] = { re: re, im: im };
  }
  return out;
}

export function highFreqEnergy(evals) {
  const spec = dftCoeffs(evals);
  const M = spec.length || 1;
  let eHi = 0;
  for (let k = 1; k < spec.length; k++) eHi += cAbs2(spec[k]);
  return eHi / (M * M);
}

export function residualMagnitude(evals) {
  const mu = complexMean(evals);
  let acc = 0;
  for (let i = 0; i < evals.length; i++) acc += cAbs(cSub(evals[i], mu));
  return evals.length ? acc / evals.length : 0;
}

/* UI amplitude 0..2 is mapped by N/B so a 1-leaf spike survives R averaging
 * folds and still breaks the B-point constant check (apexStd > 1e-2). */
export function fraudDelta(amp, N, B) {
  return (Number(amp) || 0) * (2 * N / B);
}

export function applyPointFraud(evals, index, amp, N, B) {
  const out = cloneEvals(evals);
  const n = out.length;
  const k = ((index % n) + n) % n;
  const a = (N && B) ? fraudDelta(amp, N, B) : (Number(amp) || 0);
  out[k] = { re: out[k].re + a, im: out[k].im + 0.37 * a };
  return out;
}

export function applyFraudList(evals, frauds, N, B) {
  let out = cloneEvals(evals);
  if (!frauds) return out;
  for (let i = 0; i < frauds.length; i++) {
    const f = frauds[i];
    if (!f) continue;
    out = applyPointFraud(out, f.index, f.amp, N, B);
  }
  return out;
}

export function queryIndices(N, seed, count) {
  const rng = mulberry32(seed >>> 0);
  const nQ = count == null ? QUERY_COUNT : count;
  const half = N >> 1;
  const used = new Uint8Array(half);
  const qs = [];
  let guard = 0;
  while (qs.length < nQ && guard < N * 8) {
    const q = Math.floor(rng() * half) % half;
    if (!used[q]) {
      used[q] = 1;
      qs.push(q);
    }
    guard += 1;
  }
  while (qs.length < nQ) qs.push(qs.length % half);
  return qs;
}

export function queryPath(q0, N, rounds) {
  const path = [];
  let q = ((q0 % N) + N) % N;
  let M = N;
  for (let r = 0; r <= rounds; r++) {
    if (r < rounds) {
      const half = M >> 1;
      const j = q % half;
      path.push({
        layer: r,
        index: j,
        queried: q,
        antipode: j + half,
        M: M,
      });
      q = j;
      M = half;
    } else {
      const idx = ((q % M) + M) % M;
      path.push({
        layer: r,
        index: idx,
        queried: idx,
        antipode: -1,
        M: M,
      });
    }
  }
  return path;
}

export function layerCollinearity(layerEvals, nextEvals, M, alpha) {
  const half = M >> 1;
  let maxErr = 0;
  let sumErr = 0;
  for (let j = 0; j < half; j++) {
    const x = domainPoint(M, j);
    const expected = foldExpected(layerEvals[j], layerEvals[j + half], x, alpha);
    const err = cAbs(cSub(nextEvals[j], expected));
    if (err > maxErr) maxErr = err;
    sumErr += err;
  }
  return { maxErr: maxErr, meanErr: half ? sumErr / half : 0 };
}

export function towerCollinearity(layers, N, alphas) {
  let maxErr = 0;
  let M = N;
  const perLayer = [];
  for (let r = 0; r < alphas.length; r++) {
    const chk = layerCollinearity(layers[r], layers[r + 1], M, alphas[r]);
    perLayer.push(chk);
    if (chk.maxErr > maxErr) maxErr = chk.maxErr;
    M >>= 1;
  }
  return { maxErr: maxErr, perLayer: perLayer };
}

export function queryCollinearity(layers, N, alphas, queries) {
  let maxErr = 0;
  for (let qi = 0; qi < queries.length; qi++) {
    const path = queryPath(queries[qi], N, alphas.length);
    for (let r = 0; r < alphas.length; r++) {
      const step = path[r];
      const child = path[r + 1];
      const x = domainPoint(step.M, step.index);
      const expected = foldExpected(
        layers[r][step.index],
        layers[r][step.antipode],
        x,
        alphas[r]
      );
      const err = cAbs(cSub(layers[r + 1][child.queried], expected));
      if (err > maxErr) maxErr = err;
    }
  }
  return maxErr;
}

export function discrepancyTower(layers, honestLayers) {
  const out = [];
  for (let r = 0; r < layers.length; r++) {
    const a = layers[r];
    const b = honestLayers[r];
    const row = new Array(a.length);
    for (let j = 0; j < a.length; j++) row[j] = cAbs(cSub(a[j], b[j]));
    out.push(row);
  }
  return out;
}

export function layerSpectrum(evals) {
  const spec = dftCoeffs(evals);
  const mag = new Array(spec.length);
  for (let k = 0; k < spec.length; k++) mag[k] = cAbs(spec[k]) / spec.length;
  return mag;
}

export function verifierStatus(apexStd) {
  return apexStd < ACCEPT_STD ? "ACCEPT" : "REJECT";
}

export function buildInstance(opts) {
  const N = opts.N || DEFAULT_N;
  const B = opts.B || DEFAULT_B;
  const seed = (opts.seed == null ? DEFAULT_SEED : opts.seed) >>> 0;
  const querySeed = (opts.querySeed == null ? DEFAULT_QUERY_SEED : opts.querySeed) >>> 0;
  const alphaPhase = opts.alphaPhase == null ? DEFAULT_ALPHA_PHASE : opts.alphaPhase;
  const highDegree = !!opts.highDegree;
  const D = degreeBound(N, B);
  const R = foldRounds(N, B);
  const rho = rateRho(B);
  const honestCoeffs = randomPoly(D, seed);
  const liveCoeffs = highDegree ? withHighDegreeTerm(honestCoeffs, 0.62) : clonePoly(honestCoeffs);
  const honest0 = evaluateOnRoots(honestCoeffs, N);
  let live0 = evaluateOnRoots(liveCoeffs, N);
  const frauds = opts.frauds || [];
  live0 = applyFraudList(live0, frauds, N, B);
  const alphas = alphaList(alphaPhase, R);
  const honestLayers = foldTower(honest0, N, alphas);
  const layers = foldTower(live0, N, alphas);
  const apex = layers[R];
  const apexStd = complexStd(apex);
  const eHi = highFreqEnergy(apex);
  const residual = residualMagnitude(apex);
  const queries = queryIndices(N, querySeed, opts.queryCount || QUERY_COUNT);
  const coli = towerCollinearity(layers, N, alphas);
  const queryErr = queryCollinearity(layers, N, alphas, queries);
  const honestColi = towerCollinearity(honestLayers, N, alphas);
  const status = verifierStatus(apexStd);
  const disc = discrepancyTower(layers, honestLayers);
  const residuals = layers.map((ev) => residualMagnitude(ev));
  const stds = layers.map((ev) => complexStd(ev));
  const energies = layers.map((ev) => highFreqEnergy(ev));
  return {
    N: N,
    B: B,
    D: D,
    R: R,
    rho: rho,
    seed: seed,
    querySeed: querySeed,
    alphaPhase: alphaPhase,
    highDegree: highDegree,
    honestCoeffs: honestCoeffs,
    liveCoeffs: liveCoeffs,
    honest0: honest0,
    live0: live0,
    alphas: alphas,
    honestLayers: honestLayers,
    layers: layers,
    apex: apex,
    apexStd: apexStd,
    eHi: eHi,
    residual: residual,
    queries: queries,
    coli: coli,
    queryErr: queryErr,
    honestColi: honestColi,
    status: status,
    disc: disc,
    residuals: residuals,
    stds: stds,
    energies: energies,
    frauds: frauds,
  };
}

export function telemetry(inst, visMode, heatOn) {
  if (!inst) return "";
  const mode = ["ART", "MATH", "DEBUG"][visMode | 0] || "ART";
  return "12 FRI FOLDING  " + mode +
    ((heatOn || visMode === 2) ? "  HEAT" : "") +
    "  N " + inst.N +
    "  deg <= " + inst.D +
    "  rho 1/" + inst.B +
    "  rounds " + inst.R +
    "  apex std " + inst.apexStd.toExponential(3) +
    "  " + inst.status;
}

export const LAB_BUILD = "v1.8.0 / ?v=75";

export function friModeName(inst) {
  if (!inst) return "unknown";
  if (inst.highDegree) return "high-degree";
  if (inst.frauds && inst.frauds.length) return "fraud";
  return "honest";
}

export function friLayerDiscrepancy(inst, r) {
  const row = (inst && inst.disc && inst.disc[r]) || [];
  let worst = 0;
  for (let j = 0; j < row.length; j++) if (row[j] > worst) worst = row[j];
  return worst;
}

/* One deterministic row per folding round 0..R from the tower state.
 * Independent of animation frames and render sampling. */
export function friCsvRows(inst) {
  const rows = [];
  if (!inst) return rows;
  for (let r = 0; r <= inst.R; r++) {
    rows.push({
      round: r,
      discrepancy: friLayerDiscrepancy(inst, r),
      residual: inst.residuals[r],
      std: inst.stds[r],
      apex_std: inst.apexStd,
      status: inst.status,
    });
  }
  return rows;
}

export function friCsv(inst, version) {
  if (!inst) return "";
  const ver = version || LAB_BUILD;
  const rows = friCsvRows(inst);
  const lines = [
    "# Entry 12 FRI polynomial folding",
    "# seed " + inst.seed,
    "# mode " + friModeName(inst),
    "# domain " + inst.N,
    "# degree " + inst.D,
    "# blowup " + inst.B,
    "# alpha_phase " + inst.alphaPhase,
    "# query_seed " + inst.querySeed,
    "# queries " + (inst.queries || []).join(","),
    "# fraud_on " + ((inst.frauds && inst.frauds.length) ? 1 : 0),
    "# fraud_index " + ((inst.frauds && inst.frauds.length) ? inst.frauds.map((f) => f.index).join(",") : "none"),
    "# fraud_amp " + ((inst.frauds && inst.frauds.length) ? inst.frauds.map((f) => f.amp).join(",") : "0"),
    "# discrepancy is an oracle-reference teaching diagnostic",
    "# a real FRI verifier does not hold the honest polynomial",
    "# version " + ver,
    "round,discrepancy,residual,std,apex_std,status",
  ];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    lines.push([
      row.round,
      row.discrepancy,
      row.residual,
      row.std,
      row.apex_std,
      row.status,
    ].join(","));
  }
  return lines.join("\n") + "\n";
}

/* Corruption mask for a restored viewer state. A nonempty list wins over
 * fraudOn; fraudOn with an empty list marks fraudIdx. */
export function fraudMaskFromState(N, fraudList, fraudOn, fraudIdx) {
  const mask = new Uint8Array(N);
  const raw = String(fraudList || "");
  if (raw) {
    raw.split(",").forEach((part) => {
      const i = Number(part);
      if (Number.isInteger(i) && i >= 0 && i < N) mask[i] = 1;
    });
  } else if (fraudOn) {
    const i = fraudIdx == null ? DEFAULT_FRAUD_INDEX : fraudIdx;
    mask[((i % N) + N) % N] = 1;
  }
  return mask;
}

export function fraudsFromMask(mask, amp) {
  const frauds = [];
  if (!mask || !((Number(amp) || 0) > 0)) return frauds;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) frauds.push({ index: i, amp: amp });
  }
  return frauds;
}

/* Shared instance setup for the viewer and the CLI kernel. */
export function buildViewerInstance(N, B, state, mask) {
  return buildInstance({
    N: N, B: B, seed: state.seed >>> 0, querySeed: state.querySeed >>> 0,
    alphaPhase: state.alphaPhase, highDegree: !!state.highDegree,
    frauds: fraudsFromMask(mask, state.fraudAmp), queryCount: QUERY_COUNT,
  });
}
