/* Research experiment EXP-09-001: Supersingular Isogeny Expander.
 * Exact F_{p^2} supersingular 2-isogeny graph G_2(F_{p^2}) for p = 3 (mod 4),
 * classical modular polynomial Phi_2(X, Y) = 0, Eichler-Deuring mass formula,
 * exact Aut-weighted stationary law pi(j) proportional to 1/|Aut(E_j)/{+-1}|,
 * exact rational P^t random-walk mixing, and symmetric Jacobi spectral gap vs
 * the Ramanujan bound 2*sqrt(2)/3.
 *
 * Algorithmically independent truth oracles (no circular Phi_2 self-checks):
 *   1. Hasse invariant H_p(lambda) = sum_{k=0}^{(p-1)/2} C((p-1)/2, k)^2 lambda^k = 0
 *      in Legendre form y^2 = x(x-1)(x-lambda) -> j(lambda) independently enumerates
 *      all supersingular j-invariants.
 *   2. Velu's explicit 2-isogeny formulas on short Weierstrass curves E_j / <(r, 0)>
 *      independently verify all 3 outgoing neighbors (with multiplicity) at every vertex.
 *
 * Pure ES module (Node + browser Web Worker). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP09_ID = "EXP-09-001";
export const EXP09_IMPLEMENTATION_VERSION = "1.0.0";
export const RAMANUJAN_BOUND = (2 * Math.SQRT2) / 3;

export const EXP09_MIN_PRIME = 11;
export const EXP09_MAX_PRIME = 503;
export const EXP09_MIN_WALK_STEPS = 1;
export const EXP09_MAX_WALK_STEPS = 32;
export const EXP09_MIN_EMPIRICAL_WALKS = 16;
export const EXP09_MAX_EMPIRICAL_WALKS = 512;
export const EXP09_TV_THRESHOLD_GRID_SCALE = 1000000;
export const EXP09_MIN_TV_THRESHOLD = 0.000001;
export const EXP09_MAX_TV_THRESHOLD = 1;

export const EXP09_F64_WALK_EXECUTION_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
  "MASS_DRIFT",
  "REVERSIBILITY_DRIFT",
]);

export const EXP09_F64_WALK_DISAGREE_REASON_CODES = Object.freeze([
  "NONE",
  "NONFINITE_VALUE",
  "MASS_DRIFT",
  "FLOATING_ROUNDING_DRIFT",
]);

export const EXP09_F64_SPECTRAL_EXECUTION_STATUS_CODES = Object.freeze([
  "OK",
  "JACOBI_ITERATION_LIMIT",
  "NONFINITE_EIGENVALUE",
  "RESIDUAL_EXCEEDED",
]);

export const EXP09_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP09_PARAMETER_SCHEMA = Object.freeze({
  startMode: Object.freeze({
    type: "enum",
    values: Object.freeze(["uniform", "exceptional"]),
    description: "starting vertex selection mode: uniform over all vertices or weighted toward j=0, 1728",
  }),
  tvThreshold: Object.freeze({
    type: "number",
    min: EXP09_MIN_TV_THRESHOLD,
    max: EXP09_MAX_TV_THRESHOLD,
    description: "exact 6-decimal total-variation mixing threshold in [0.000001, 1]",
  }),
  empiricalWalks: Object.freeze({
    type: "integer",
    min: EXP09_MIN_EMPIRICAL_WALKS,
    max: EXP09_MAX_EMPIRICAL_WALKS,
    description: "number of independent empirical t-step random walks per sample",
  }),
});

export const EXP09_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["prime", "walkSteps"]),
  allowAdditionalAxes: false,
  axes: Object.freeze({
    prime: Object.freeze({
      type: "integer",
      min: EXP09_MIN_PRIME,
      max: EXP09_MAX_PRIME,
      required: true,
      description: "prime p = 3 (mod 4) in [11, 503]",
    }),
    walkSteps: Object.freeze({
      type: "integer",
      min: EXP09_MIN_WALK_STEPS,
      max: EXP09_MAX_WALK_STEPS,
      required: true,
      description: "random-walk horizon t in [1, 32]",
    }),
  }),
});

export const EXP09_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({
    sampleIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndexTuple: Object.freeze({ type: "integer-array", min: 0 }),
    replicateIndex: Object.freeze({ type: "integer", min: 0 }),
    replicates: Object.freeze({ type: "integer", min: 1 }),
    seed: Object.freeze({ type: "hex64" }),
    prime: Object.freeze({ type: "integer", min: EXP09_MIN_PRIME, max: EXP09_MAX_PRIME }),
    walkSteps: Object.freeze({ type: "integer", min: EXP09_MIN_WALK_STEPS, max: EXP09_MAX_WALK_STEPS }),
    startMode: Object.freeze({ type: "string" }),
    tvThreshold: Object.freeze({ type: "float64", min: EXP09_MIN_TV_THRESHOLD, max: EXP09_MAX_TV_THRESHOLD }),
    empiricalWalks: Object.freeze({ type: "integer", min: EXP09_MIN_EMPIRICAL_WALKS, max: EXP09_MAX_EMPIRICAL_WALKS }),
    vertexCount: Object.freeze({ type: "integer", min: 2 }),
    expectedVertexCount: Object.freeze({ type: "integer", min: 2 }),
    startVertex: Object.freeze({ type: "integer", min: 0 }),
    startJKey: Object.freeze({ type: "string" }),
    startAutHalfOrder: Object.freeze({ type: "integer", min: 1, max: 3 }),
    massFormulaExact: Object.freeze({ type: "boolean" }),
    hasseOracleMatch: Object.freeze({ type: "boolean" }),
    veluOracleMatch: Object.freeze({ type: "boolean" }),
    piReversibleExact: Object.freeze({ type: "boolean" }),
    lambdaStar: Object.freeze({ type: "float64", min: 0 }),
    spectralGap: Object.freeze({ type: "float64" }),
    ramanujanMargin: Object.freeze({ type: "float64" }),
    ramanujanSatisfied: Object.freeze({ type: "boolean" }),
    eigenResidual: Object.freeze({ type: "float64", min: 0 }),
    orthoResidual: Object.freeze({ type: "float64", min: 0 }),
    jacobiConverged: Object.freeze({ type: "boolean" }),
    tvAutExact: Object.freeze({ type: "float64", min: 0, max: 1 }),
    tvUnifExact: Object.freeze({ type: "float64", min: 0, max: 1 }),
    l2PiExact: Object.freeze({ type: "float64", min: 0 }),
    ramanujanTvBound: Object.freeze({ type: "float64", min: 0 }),
    exactWithinRamanujanBound: Object.freeze({ type: "boolean" }),
    tvAutF64: Object.freeze({ type: "float64", min: 0 }),
    f64TvAbsDiff: Object.freeze({ type: "float64", min: 0 }),
    maxCoordProbResidual: Object.freeze({ type: "float64", min: 0 }),
    f64WalkExecutionStatus: Object.freeze({ type: "string" }),
    f64WalkDisagrees: Object.freeze({ type: "boolean" }),
    f64WalkDisagreeReason: Object.freeze({ type: "string" }),
    f64SpectralExecutionStatus: Object.freeze({ type: "string" }),
    empTvAut: Object.freeze({ type: "float64", min: 0, max: 1 }),
    empTvUnif: Object.freeze({ type: "float64", min: 0, max: 1 }),
    autWithinThreshold: Object.freeze({ type: "boolean" }),
    unifWithinThreshold: Object.freeze({ type: "boolean" }),
    empWithinThreshold: Object.freeze({ type: "boolean" }),
    empBeatsUnif: Object.freeze({ type: "boolean" }),
  }),
  summaryFields: Object.freeze({
    count: Object.freeze({ type: "integer", min: 0 }),
    primes: Object.freeze({ type: "array" }),
    walkSteps: Object.freeze({ type: "array" }),
    cellCount: Object.freeze({ type: "integer", min: 0 }),
    stratified: Object.freeze({ type: "array" }),
    pooledDescriptive: Object.freeze({ type: "object" }),
    invariants: Object.freeze({ type: "object" }),
  }),
});

const SAMPLE_KEYS = Object.freeze(Object.keys(EXP09_METRIC_SCHEMA.sampleFields));
const SUMMARY_KEYS = Object.freeze(Object.keys(EXP09_METRIC_SCHEMA.summaryFields));

/* ---- Strict canonical parameter helpers (B24 pattern) ---- */

export function isPrimeInt(n) {
  if (!Number.isSafeInteger(n) || n < 2) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let d = 5; d * d <= n; d += 6) {
    if (n % d === 0 || n % (d + 2) === 0) return false;
  }
  return true;
}

export function isValidExp09Prime(p) {
  return Number.isSafeInteger(p) &&
    p >= EXP09_MIN_PRIME &&
    p <= EXP09_MAX_PRIME &&
    (p % 4) === 3 &&
    isPrimeInt(p);
}

export function isExactSixDecimalGrid(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  const k = Math.round(x * EXP09_TV_THRESHOLD_GRID_SCALE);
  return Number.isSafeInteger(k) && x === k / EXP09_TV_THRESHOLD_GRID_SCALE;
}

export function expectedSupersingularCount(p) {
  return Math.floor(p / 12) + ((p % 4) === 3 ? 1 : 0) + ((p % 3) === 2 ? 1 : 0);
}

/* ---- Exact BigInt rational arithmetic ---- */

export function gcdBig(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function rat(n, d = 1n) {
  if (d === 0n) throw new Error("zero denominator in exact rational");
  let num = BigInt(n);
  let den = BigInt(d);
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  if (num === 0n) return { n: 0n, d: 1n };
  const g = gcdBig(num, den);
  return { n: num / g, d: den / g };
}

export function ratAdd(a, b) {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratSub(a, b) {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function ratMul(a, b) {
  return rat(a.n * b.n, a.d * b.d);
}

export function ratDiv(a, b) {
  if (b.n === 0n) throw new Error("division by zero in exact rational");
  return rat(a.n * b.d, a.d * b.n);
}

export function ratAbs(a) {
  return a.n < 0n ? { n: -a.n, d: a.d } : a;
}

export function ratEq(a, b) {
  return a.n * b.d === b.n * a.d;
}

export function ratToNumber(r) {
  if (r.n === 0n) return 0;
  const neg = r.n < 0n;
  const num = neg ? -r.n : r.n;
  const den = r.d;
  const bitsN = num.toString(2).length;
  const bitsD = den.toString(2).length;
  if (bitsN <= 53 && bitsD <= 53) {
    const v = Number(num) / Number(den);
    return neg ? -v : v;
  }
  // Scale to 64-bit integer quotient for full IEEE-754 precision.
  const shift = 64n;
  const scaled = (num << shift) / den;
  const v = Number(scaled) * (1 / 18446744073709551616);
  return neg ? -v : v;
}

/* ---- Exact BigInt F_{p^2} = F_p[i]/(i^2 + 1) arithmetic (p = 3 mod 4) ---- */

function modBig(x, p) {
  const r = x % p;
  return r < 0n ? r + p : r;
}

function invModBig(a, p) {
  let t = 0n;
  let nt = 1n;
  let r = p;
  let nr = modBig(a, p);
  while (nr !== 0n) {
    const q = r / nr;
    const tmpT = t - q * nt;
    t = nt;
    nt = tmpT;
    const tmpR = r - q * nr;
    r = nr;
    nr = tmpR;
  }
  if (r !== 1n) throw new Error("invModBig failed: non-invertible residue");
  return modBig(t, p);
}

function powModBig(a, e, m) {
  let base = modBig(a, m);
  let exp = e;
  let acc = 1n;
  while (exp > 0n) {
    if ((exp & 1n) === 1n) acc = (acc * base) % m;
    base = (base * base) % m;
    exp >>= 1n;
  }
  return acc;
}

export function makeFp2Exact(pInput) {
  const p = BigInt(pInput);
  const q = p * p;

  function f(a, b) {
    return { a: modBig(a, p), b: modBig(b, p) };
  }
  const ZERO = f(0n, 0n);
  const ONE = f(1n, 0n);

  function eq(x, y) { return x.a === y.a && x.b === y.b; }
  function isZero(x) { return x.a === 0n && x.b === 0n; }
  function add(x, y) { return f(x.a + y.a, x.b + y.b); }
  function sub(x, y) { return f(x.a - y.a, x.b - y.b); }
  function neg(x) { return f(-x.a, -x.b); }
  function mul(x, y) {
    return f(x.a * y.a - x.b * y.b, x.a * y.b + x.b * y.a);
  }
  function sqr(x) { return mul(x, x); }
  function scale(x, k) {
    const kb = BigInt(k);
    return f(x.a * kb, x.b * kb);
  }
  function fromInt(n) { return f(BigInt(n), 0n); }
  function inv(x) {
    const norm = modBig(x.a * x.a + x.b * x.b, p);
    if (norm === 0n) throw new Error("inv(0) in F_{p^2}");
    const ni = invModBig(norm, p);
    return f(x.a * ni, -x.b * ni);
  }
  function div(x, y) { return mul(x, inv(y)); }
  function pow(x, eInput) {
    let exp = BigInt(eInput);
    if (exp < 0n) return pow(inv(x), -exp);
    let base = x;
    let acc = ONE;
    while (exp > 0n) {
      if ((exp & 1n) === 1n) acc = mul(acc, base);
      base = sqr(base);
      exp >>= 1n;
    }
    return acc;
  }
  function key(x) { return x.a.toString() + "," + x.b.toString(); }

  function sqrtFp(a) {
    const r = modBig(a, p);
    if (r === 0n) return 0n;
    const leg = powModBig(r, (p - 1n) >> 1n, p);
    if (leg !== 1n) return null;
    return powModBig(r, (p + 1n) >> 2n, p);
  }

  function isSquare(x) {
    if (isZero(x)) return true;
    return eq(pow(x, (q - 1n) >> 1n), ONE);
  }

  let tsReady = false;
  let tsS = 0n;
  let tsT = 0n;
  let tsZ = ONE;
  function ensureTs() {
    if (tsReady) return;
    let q1 = q - 1n;
    tsS = 0n;
    while ((q1 & 1n) === 0n) {
      q1 >>= 1n;
      tsS += 1n;
    }
    tsT = q1;
    let probe = 1n;
    tsZ = f(probe, 1n);
    while (isSquare(tsZ)) {
      probe += 1n;
      tsZ = f(probe, 1n);
    }
    tsReady = true;
  }

  function sqrt(x) {
    if (isZero(x)) return ZERO;
    if (!isSquare(x)) return null;
    if (x.b === 0n) {
      const s = sqrtFp(x.a);
      if (s !== null) return f(s, 0n);
      const t = sqrtFp(-x.a);
      if (t === null) return null;
      return f(0n, t);
    }
    ensureTs();
    let m = tsS;
    let c = pow(tsZ, tsT);
    let r = pow(x, (tsT + 1n) >> 1n);
    let tt = pow(x, tsT);
    while (!eq(tt, ONE)) {
      let i = 1n;
      let tmp = sqr(tt);
      while (!eq(tmp, ONE)) {
        tmp = sqr(tmp);
        i += 1n;
        if (i >= m) return null;
      }
      const b = pow(c, 1n << (m - i - 1n));
      r = mul(r, b);
      c = sqr(b);
      tt = mul(tt, c);
      m = i;
    }
    return r;
  }

  return {
    p, q, f, ZERO, ONE,
    eq, isZero, add, sub, neg, mul, sqr, scale, fromInt, inv, div, pow,
    key, sqrt, isSquare,
  };
}

/* ---- Exact polynomials over F_{p^2} (low degree first) ---- */

function polyTrim(F, a) {
  let n = a.length;
  while (n > 1 && F.isZero(a[n - 1])) n--;
  return a.slice(0, Math.max(1, n));
}

function polyDeg(F, a) {
  const t = polyTrim(F, a);
  if (t.length === 1 && F.isZero(t[0])) return -1;
  return t.length - 1;
}

function polySub(F, a, b) {
  const n = Math.max(a.length, b.length);
  const o = new Array(n);
  for (let i = 0; i < n; i++) {
    o[i] = F.sub(i < a.length ? a[i] : F.ZERO, i < b.length ? b[i] : F.ZERO);
  }
  return polyTrim(F, o);
}

function polyMul(F, a, b) {
  const o = new Array(a.length + b.length - 1);
  for (let i = 0; i < o.length; i++) o[i] = F.ZERO;
  for (let i = 0; i < a.length; i++) {
    if (F.isZero(a[i])) continue;
    for (let j = 0; j < b.length; j++) {
      o[i + j] = F.add(o[i + j], F.mul(a[i], b[j]));
    }
  }
  return polyTrim(F, o);
}

function polyMonic(F, a) {
  const t = polyTrim(F, a);
  const lc = t[t.length - 1];
  if (F.isZero(lc) || F.eq(lc, F.ONE)) return t;
  const invLc = F.inv(lc);
  return polyTrim(F, t.map((c) => F.mul(c, invLc)));
}

function polyDivMod(F, a, b) {
  const aa = polyTrim(F, a);
  const bb = polyTrim(F, b);
  const db = polyDeg(F, bb);
  if (db < 0) throw new Error("polyDivMod: division by zero");
  const da = polyDeg(F, aa);
  if (da < db) return { q: [F.ZERO], r: aa };
  const q = new Array(da - db + 1);
  for (let i = 0; i < q.length; i++) q[i] = F.ZERO;
  const r = aa.slice();
  const invLc = F.inv(bb[db]);
  for (let k = da - db; k >= 0; k--) {
    const coef = F.mul(r[k + db], invLc);
    q[k] = coef;
    if (!F.isZero(coef)) {
      for (let j = 0; j <= db; j++) {
        r[k + j] = F.sub(r[k + j], F.mul(coef, bb[j]));
      }
    }
  }
  return { q: polyTrim(F, q), r: polyTrim(F, r) };
}

function polyGcd(F, a, b) {
  let x = polyTrim(F, a);
  let y = polyTrim(F, b);
  while (polyDeg(F, y) >= 0) {
    const r = polyDivMod(F, x, y).r;
    x = y;
    y = r;
  }
  return polyMonic(F, x);
}

function polyEval(F, a, x) {
  let acc = F.ZERO;
  for (let i = a.length - 1; i >= 0; i--) {
    acc = F.add(F.mul(acc, x), a[i]);
  }
  return acc;
}

function polyPowMod(F, base, expInput, modPoly) {
  let b = polyDivMod(F, base, modPoly).r;
  let acc = [F.ONE];
  let e = BigInt(expInput);
  while (e > 0n) {
    if ((e & 1n) === 1n) acc = polyDivMod(F, polyMul(F, acc, b), modPoly).r;
    b = polyDivMod(F, polyMul(F, b, b), modPoly).r;
    e >>= 1n;
  }
  return acc;
}

function makeDetLcg(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}

function quadRootsFp2(F, poly) {
  const m = polyMonic(F, poly);
  const b = m[1];
  const c = m[0];
  const disc = F.sub(F.sqr(b), F.scale(c, 4n));
  const sd = F.sqrt(disc);
  if (!sd) return [];
  const inv2 = F.inv(F.fromInt(2n));
  return [
    F.mul(F.sub(F.neg(b), sd), inv2),
    F.mul(F.add(F.neg(b), sd), inv2),
  ];
}

/* Cantor-Zassenhaus root finder over F_{p^2} returning roots with exact multiplicity
 * for a polynomial that splits completely over F_{p^2}.
 */
export function polyRootsWithMultiplicity(F, poly, seed = 202609) {
  let cur = polyMonic(F, poly);
  const deg = polyDeg(F, cur);
  if (deg <= 0) return [];
  const rng = makeDetLcg(seed);
  const roots = [];
  const halfExp = (F.q - 1n) >> 1n;

  function factorSquareFree(sf) {
    const f = polyMonic(F, sf);
    const d = polyDeg(F, f);
    if (d <= 0) return [];
    if (d === 1) return [F.neg(f[0])];
    if (d === 2) return quadRootsFp2(F, f);
    for (let attempt = 0; attempt < 256; attempt++) {
      const a = F.f(BigInt(rng()), BigInt(rng()));
      const shifted = [a, F.ONE]; // X + a
      const g0 = polyGcd(F, shifted, f);
      if (polyDeg(F, g0) === 1) {
        const r = F.neg(g0[0]);
        const rest = polyDivMod(F, f, g0).q;
        return [r].concat(factorSquareFree(rest));
      }
      const pwr = polyPowMod(F, shifted, halfExp, f);
      const h = polySub(F, pwr, [F.ONE]);
      const g = polyGcd(F, h, f);
      const dg = polyDeg(F, g);
      if (dg > 0 && dg < d) {
        const q = polyDivMod(F, f, g).q;
        return factorSquareFree(g).concat(factorSquareFree(q));
      }
    }
    throw new Error("Cantor-Zassenhaus failed to split polynomial of degree " + d);
  }

  // Extract roots iteratively, dividing out each factor to preserve exact multiplicity.
  while (polyDeg(F, cur) > 0) {
    const d = polyDeg(F, cur);
    if (d === 1) {
      roots.push(F.neg(cur[0]));
      break;
    }
    if (d === 2) {
      const qr = quadRootsFp2(F, cur);
      if (qr.length !== 2) throw new Error("expected 2 roots for quadratic in F_{p^2}");
      roots.push(qr[0], qr[1]);
      break;
    }
    // Compute square-free part via gcd(cur, cur')
    const deriv = [];
    for (let i = 1; i < cur.length; i++) deriv.push(F.scale(cur[i], BigInt(i)));
    const g = polyGcd(F, cur, polyTrim(F, deriv.length ? deriv : [F.ZERO]));
    const sf = polyDivMod(F, cur, g).q;
    const sfRoots = factorSquareFree(sf);
    if (sfRoots.length === 0) throw new Error("square-free factor had no roots in F_{p^2}");
    for (let i = 0; i < sfRoots.length; i++) {
      const r = sfRoots[i];
      const lin = [F.neg(r), F.ONE];
      while (polyDeg(F, cur) > 0 && F.isZero(polyEval(F, cur, r))) {
        roots.push(r);
        cur = polyDivMod(F, cur, lin).q;
      }
    }
  }
  return roots;
}

/* ---- Classical modular polynomial Phi_2(X, Y) ---- */

const PHI2_C1 = 1488n;
const PHI2_C2 = 162000n;
const PHI2_C3 = 40773375n;
const PHI2_C4 = 8748000000n;
const PHI2_C5 = 157464000000000n;

export function phi2CubicForJ(F, j) {
  const j2 = F.sqr(j);
  const j3 = F.mul(j2, j);
  const c3 = F.ONE;
  const c2 = F.sub(F.sub(F.scale(j, PHI2_C1), j2), F.fromInt(PHI2_C2));
  const c1 = F.add(F.add(F.scale(j2, PHI2_C1), F.scale(j, PHI2_C3)), F.fromInt(PHI2_C4));
  const c0 = F.sub(
    F.add(F.sub(j3, F.scale(j2, PHI2_C2)), F.scale(j, PHI2_C4)),
    F.fromInt(PHI2_C5)
  );
  return [c0, c1, c2, c3];
}

export function phi2Neighbors(F, j) {
  const cubic = phi2CubicForJ(F, j);
  const roots = polyRootsWithMultiplicity(F, cubic, Number(F.p) * 31 + Number(j.a) * 7 + Number(j.b) + 17);
  if (roots.length !== 3) {
    throw new Error("Phi_2(j, Y) did not yield 3 roots over F_{p^2} for j=" + F.key(j));
  }
  // Exact Vieta verification against cubic coefficients.
  const s1 = F.add(F.add(roots[0], roots[1]), roots[2]);
  const s2 = F.add(F.add(F.mul(roots[0], roots[1]), F.mul(roots[0], roots[2])), F.mul(roots[1], roots[2]));
  const s3 = F.mul(F.mul(roots[0], roots[1]), roots[2]);
  if (!F.eq(F.neg(s1), cubic[2]) || !F.eq(s2, cubic[1]) || !F.eq(F.neg(s3), cubic[0])) {
    throw new Error("Phi_2 Vieta identity check failed");
  }
  return roots;
}

/* |Aut(E_j) / {+-1}| = 3 for j=0, 2 for j=1728, 1 otherwise (p >= 11). */
export function autHalfOrder(j, pBig) {
  if (j.b !== 0n) return 1;
  if (j.a === 0n) return 3;
  const j1728 = modBig(1728n, pBig);
  if (j.a === j1728) return 2;
  return 1;
}

function cmpFp2(x, y) {
  if (x.a !== y.a) return x.a < y.a ? -1 : 1;
  if (x.b !== y.b) return x.b < y.b ? -1 : 1;
  return 0;
}

/* ---- Build exact supersingular 2-isogeny graph via Phi_2 ---- */

export function buildSupersingularGraphExact(pNum) {
  if (!isValidExp09Prime(pNum)) {
    throw new Error("unsupported prime for EXP-09-001: " + String(pNum));
  }
  const F = makeFp2Exact(pNum);
  const startJ = F.fromInt(1728n); // always supersingular for p = 3 (mod 4)
  const visited = new Map();
  const queue = [startJ];
  visited.set(F.key(startJ), startJ);
  const rawNbrs = new Map();

  while (queue.length > 0) {
    const cur = queue.shift();
    const k = F.key(cur);
    const nbrs = phi2Neighbors(F, cur);
    rawNbrs.set(k, nbrs);
    for (let i = 0; i < nbrs.length; i++) {
      const nk = F.key(nbrs[i]);
      if (!visited.has(nk)) {
        visited.set(nk, nbrs[i]);
        queue.push(nbrs[i]);
      }
    }
  }

  // Canonical deterministic vertex ordering by (j.a, j.b).
  const verts = Array.from(visited.values()).sort(cmpFp2);
  const n = verts.length;
  const idxByKey = new Map();
  const vertKeys = new Array(n);
  const halfOrders = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = F.key(verts[i]);
    idxByKey.set(k, i);
    vertKeys[i] = k;
    halfOrders[i] = autHalfOrder(verts[i], F.p);
  }

  // Exact integer adjacency matrix A[u][v] (row sum = 3) and sorted neighbor list.
  const adjMat = Array.from({ length: n }, () => new Array(n).fill(0));
  const adjList = new Array(n);
  for (let u = 0; u < n; u++) {
    const nbrs = rawNbrs.get(vertKeys[u]);
    const list = new Array(3);
    for (let m = 0; m < 3; m++) {
      const v = idxByKey.get(F.key(nbrs[m]));
      adjMat[u][v] += 1;
      list[m] = v;
    }
    list.sort((a, b) => a - b);
    adjList[u] = list;
  }

  // Exact Eichler-Deuring mass formula: sum_u 1/|Aut(E_u)/{+-1}| = (p - 1) / 12.
  let totalWeight = rat(0n, 1n);
  const weights = new Array(n);
  for (let u = 0; u < n; u++) {
    weights[u] = rat(1n, BigInt(halfOrders[u]));
    totalWeight = ratAdd(totalWeight, weights[u]);
  }
  const expectedMass = rat(BigInt(pNum - 1), 12n);
  const massFormulaExact = ratEq(totalWeight, expectedMass);

  // Exact Aut-weighted stationary distribution pi(u) = w(u) / totalWeight.
  const piExact = weights.map((w) => ratDiv(w, totalWeight));
  const piF64 = piExact.map((r) => ratToNumber(r));

  // Exact rational transition matrix P[u][v] = A[u][v] / 3.
  const PExact = Array.from({ length: n }, (_, u) =>
    Array.from({ length: n }, (_, v) => rat(BigInt(adjMat[u][v]), 3n))
  );
  const PF64 = Array.from({ length: n }, (_, u) =>
    Array.from({ length: n }, (_, v) => adjMat[u][v] / 3)
  );

  // Exact pi-reversibility check: pi[u] * P[u][v] == pi[v] * P[v][u] for all u, v.
  let piReversibleExact = true;
  for (let u = 0; u < n && piReversibleExact; u++) {
    for (let v = u; v < n; v++) {
      const lhs = ratMul(piExact[u], PExact[u][v]);
      const rhs = ratMul(piExact[v], PExact[v][u]);
      if (!ratEq(lhs, rhs)) {
        piReversibleExact = false;
        break;
      }
    }
  }

  return {
    p: pNum,
    F,
    n,
    expectedN: expectedSupersingularCount(pNum),
    verts,
    vertKeys,
    idxByKey,
    halfOrders,
    adjMat,
    adjList,
    weights,
    totalWeight,
    expectedMass,
    massFormulaExact,
    piExact,
    piF64,
    PExact,
    PF64,
    piReversibleExact,
  };
}

/* ---- Algorithmically Independent Oracles (B22 pattern) ----
 * 1. Hasse invariant oracle: H_p(lambda) = sum_{k=0}^{(p-1)/2} C((p-1)/2, k)^2 lambda^k = 0
 *    in Legendre form y^2 = x(x-1)(x-lambda) -> j(lambda) = 256 (lambda^2 - lambda + 1)^3 / (lambda^2 (lambda - 1)^2).
 * 2. Velu 2-isogeny oracle: explicit short Weierstrass curve E_u -> 2-torsion roots r_1, r_2, r_3
 *    -> A' = A - 5(3 r^2 + A), B' = B - 7 r (3 r^2 + A) -> j(E') with exact multiplicity.
 */

export function hasseInvariantSupersingularOracle(pNum) {
  const F = makeFp2Exact(pNum);
  const m = (pNum - 1) >> 1;
  // Exact binomial coefficients C(m, k) mod p using BigInt.
  const coeffs = new Array(m + 1);
  let binom = 1n;
  for (let k = 0; k <= m; k++) {
    const cMod = modBig(binom, F.p);
    coeffs[k] = F.fromInt(modBig(cMod * cMod, F.p));
    if (k < m) {
      binom = (binom * BigInt(m - k)) / BigInt(k + 1);
    }
  }
  const lambdas = polyRootsWithMultiplicity(F, coeffs, pNum * 97 + 13);
  if (lambdas.length !== m) {
    throw new Error("Hasse polynomial did not split into (p-1)/2 roots over F_{p^2}");
  }
  const jSet = new Map();
  const c256 = F.fromInt(256n);
  for (let i = 0; i < lambdas.length; i++) {
    const lam = lambdas[i];
    const lam2 = F.sqr(lam);
    const numBase = F.add(F.sub(lam2, lam), F.ONE);
    const num = F.mul(c256, F.mul(F.sqr(numBase), numBase));
    const lamMinus1 = F.sub(lam, F.ONE);
    const den = F.mul(lam2, F.sqr(lamMinus1));
    const jVal = F.div(num, den);
    jSet.set(F.key(jVal), jVal);
  }
  return Array.from(jSet.values()).sort(cmpFp2);
}

export function velu2IsogenyNeighborsOracle(F, j) {
  const j1728 = F.fromInt(1728n);
  let A;
  let B;
  if (F.isZero(j)) {
    A = F.ZERO;
    B = F.ONE;
  } else if (F.eq(j, j1728)) {
    A = F.ONE;
    B = F.ZERO;
  } else {
    const k = F.div(j, F.sub(j1728, j));
    A = F.scale(k, 3n);
    B = F.scale(k, 2n);
  }
  // 2-torsion cubic f(x) = x^3 + A x + B
  const cubic = [B, A, F.ZERO, F.ONE];
  const roots = polyRootsWithMultiplicity(F, cubic, Number(F.p) * 53 + Number(j.a) * 11 + Number(j.b) + 29);
  if (roots.length !== 3) {
    throw new Error("2-torsion cubic did not have 3 roots over F_{p^2}");
  }
  const out = new Array(3);
  for (let i = 0; i < 3; i++) {
    const r = roots[i];
    const t = F.add(F.scale(F.sqr(r), 3n), A);
    const w = F.mul(r, t);
    const Aprime = F.sub(A, F.scale(t, 5n));
    const Bprime = F.sub(B, F.scale(w, 7n));
    const a3 = F.mul(F.sqr(Aprime), Aprime);
    const b2 = F.sqr(Bprime);
    const num = F.mul(j1728, F.scale(a3, 4n));
    const den = F.add(F.scale(a3, 4n), F.scale(b2, 27n));
    out[i] = F.div(num, den);
  }
  return out;
}

export function verifyGraphWithIndependentOracles(g) {
  // 1. Hasse invariant vertex set comparison.
  const hasseVerts = hasseInvariantSupersingularOracle(g.p);
  let hasseOracleMatch = hasseVerts.length === g.n;
  if (hasseOracleMatch) {
    for (let i = 0; i < g.n; i++) {
      if (!g.F.eq(hasseVerts[i], g.verts[i])) {
        hasseOracleMatch = false;
        break;
      }
    }
  }

  // 2. Velu 2-isogeny adjacency matrix comparison (with exact multiplicity).
  let veluOracleMatch = true;
  for (let u = 0; u < g.n && veluOracleMatch; u++) {
    const veluNbrs = velu2IsogenyNeighborsOracle(g.F, g.verts[u]);
    const row = new Array(g.n).fill(0);
    for (let m = 0; m < 3; m++) {
      const k = g.F.key(veluNbrs[m]);
      if (!g.idxByKey.has(k)) {
        veluOracleMatch = false;
        break;
      }
      row[g.idxByKey.get(k)] += 1;
    }
    if (veluOracleMatch) {
      for (let v = 0; v < g.n; v++) {
        if (row[v] !== g.adjMat[u][v]) {
          veluOracleMatch = false;
          break;
        }
      }
    }
  }

  return { hasseOracleMatch, veluOracleMatch };
}

/* ---- Symmetric Jacobi Eigensolver for pi-similarity S = D^{1/2} P D^{-1/2} ---- */

export function computeSymmetricSpectrum(g, options = {}) {
  const n = g.n;
  const maxSweeps = options.maxSweeps !== undefined ? options.maxSweeps : Math.max(64, n * n * 4);
  const tol = options.tol !== undefined ? options.tol : 1e-14;

  // Build symmetric matrix S[u][v] = sqrt(pi[u]) * P[u][v] / sqrt(pi[v]).
  const sqrtPi = g.piF64.map((x) => Math.sqrt(x));
  const Sorig = Array.from({ length: n }, (_, u) =>
    Array.from({ length: n }, (_, v) => (sqrtPi[u] * g.PF64[u][v]) / sqrtPi[v])
  );
  // Symmetrize floating-point representation S = 0.5*(S + S^T)
  const A = Array.from({ length: n }, (_, u) =>
    Array.from({ length: n }, (_, v) => 0.5 * (Sorig[u][v] + Sorig[v][u]))
  );
  const V = Array.from({ length: n }, (_, u) =>
    Array.from({ length: n }, (_, v) => (u === v ? 1 : 0))
  );

  let converged = false;
  let sweeps = 0;
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    sweeps = sweep + 1;
    let maxOff = 0;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = Math.abs(A[p][q]);
        if (apq > maxOff) maxOff = apq;
      }
    }
    if (maxOff <= tol) {
      converged = true;
      break;
    }
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p][q];
        if (Math.abs(apq) <= tol) continue;
        const app = A[p][p];
        const aqq = A[q][q];
        const tau = (aqq - app) / (2 * apq);
        const t = tau >= 0
          ? 1 / (tau + Math.sqrt(1 + tau * tau))
          : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        A[p][p] = app - t * apq;
        A[q][q] = aqq + t * apq;
        A[p][q] = 0;
        A[q][p] = 0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = A[r][p];
          const arq = A[r][q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          A[r][p] = nrp;
          A[p][r] = nrp;
          A[r][q] = nrq;
          A[q][r] = nrq;
        }
        for (let r = 0; r < n; r++) {
          const vrp = V[r][p];
          const vrq = V[r][q];
          V[r][p] = c * vrp - s * vrq;
          V[r][q] = s * vrp + c * vrq;
        }
      }
    }
  }

  const rawEigs = Array.from({ length: n }, (_, i) => ({ val: A[i][i], idx: i }));
  rawEigs.sort((a, b) => b.val - a.val);
  const eigenvalues = rawEigs.map((e) => e.val);

  let nonFinite = false;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(eigenvalues[i])) nonFinite = true;
  }

  // Eigenpair residual max_i ||Sorig * v_i - lambda_i * v_i||_2
  let eigenResidual = 0;
  for (let k = 0; k < n; k++) {
    const col = rawEigs[k].idx;
    const lam = rawEigs[k].val;
    let sumSq = 0;
    for (let u = 0; u < n; u++) {
      let sv = 0;
      for (let v = 0; v < n; v++) sv += Sorig[u][v] * V[v][col];
      const d = sv - lam * V[u][col];
      sumSq += d * d;
    }
    const res = Math.sqrt(sumSq);
    if (res > eigenResidual) eigenResidual = res;
  }

  // Orthogonality residual ||V^T V - I||_F
  let orthoSq = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let dot = 0;
      for (let r = 0; r < n; r++) dot += V[r][i] * V[r][j];
      const diff = dot - (i === j ? 1 : 0);
      orthoSq += diff * diff;
    }
  }
  const orthoResidual = Math.sqrt(orthoSq);

  let lambdaStar = 0;
  for (let i = 1; i < n; i++) {
    const a = Math.abs(eigenvalues[i]);
    if (a > lambdaStar) lambdaStar = a;
  }
  const spectralGap = 1 - lambdaStar;
  const ramanujanMargin = RAMANUJAN_BOUND - lambdaStar;
  const ramanujanSatisfied = !nonFinite && lambdaStar <= RAMANUJAN_BOUND + 1e-11;

  let executionStatus = "OK";
  if (nonFinite) executionStatus = "NONFINITE_EIGENVALUE";
  else if (!converged) executionStatus = "JACOBI_ITERATION_LIMIT";
  else if (eigenResidual > 1e-10 || orthoResidual > 1e-10) executionStatus = "RESIDUAL_EXCEEDED";

  return {
    eigenvalues,
    lambdaStar,
    spectralGap,
    ramanujanMargin,
    ramanujanSatisfied,
    eigenResidual,
    orthoResidual,
    sweeps,
    converged,
    executionStatus,
  };
}

/* ---- Exact rational & Float64 t-step Markov walk mixing ---- */

export function exactWalkDistribution(g, startVertex, walkSteps) {
  const n = g.n;
  let dist = new Array(n);
  for (let i = 0; i < n; i++) dist[i] = rat(i === startVertex ? 1n : 0n, 1n);

  // Use integer numerator tracking over common denominator 3^t for speed & exactness.
  let num = new Array(n).fill(0n);
  num[startVertex] = 1n;
  let denom = 1n;
  for (let step = 0; step < walkSteps; step++) {
    const next = new Array(n).fill(0n);
    for (let u = 0; u < n; u++) {
      const c = num[u];
      if (c === 0n) continue;
      const list = g.adjList[u];
      next[list[0]] += c;
      next[list[1]] += c;
      next[list[2]] += c;
    }
    num = next;
    denom *= 3n;
  }
  for (let i = 0; i < n; i++) dist[i] = rat(num[i], denom);

  // Exact TV to Aut-weighted pi and to naive uniform 1/n.
  const unif = rat(1n, BigInt(n));
  let sumAbsAut = rat(0n, 1n);
  let sumAbsUnif = rat(0n, 1n);
  let l2Sq = rat(0n, 1n);
  for (let i = 0; i < n; i++) {
    const diffAut = ratSub(dist[i], g.piExact[i]);
    sumAbsAut = ratAdd(sumAbsAut, ratAbs(diffAut));
    const diffUnif = ratSub(dist[i], unif);
    sumAbsUnif = ratAdd(sumAbsUnif, ratAbs(diffUnif));
    const term = ratDiv(ratMul(diffAut, diffAut), g.piExact[i]);
    l2Sq = ratAdd(l2Sq, term);
  }
  const tvAutRat = ratDiv(sumAbsAut, rat(2n, 1n));
  const tvUnifRat = ratDiv(sumAbsUnif, rat(2n, 1n));
  return {
    dist,
    tvAutRat,
    tvUnifRat,
    l2SqRat: l2Sq,
    tvAutExact: ratToNumber(tvAutRat),
    tvUnifExact: ratToNumber(tvUnifRat),
    l2PiExact: Math.sqrt(Math.max(0, ratToNumber(l2Sq))),
  };
}

export function f64WalkDistribution(g, startVertex, walkSteps, options = {}) {
  const n = g.n;
  const massTol = options.massTol !== undefined ? options.massTol : 1e-11;
  const revTol = options.revTol !== undefined ? options.revTol : 1e-11;

  // Check Float64 reversibility residual.
  let maxRev = 0;
  for (let u = 0; u < n; u++) {
    for (let v = u; v < n; v++) {
      const d = Math.abs(g.piF64[u] * g.PF64[u][v] - g.piF64[v] * g.PF64[v][u]);
      if (d > maxRev) maxRev = d;
    }
  }

  let cur = new Float64Array(n);
  cur[startVertex] = 1;
  for (let step = 0; step < walkSteps; step++) {
    const next = new Float64Array(n);
    for (let u = 0; u < n; u++) {
      const c = cur[u];
      if (c === 0) continue;
      const share = c / 3;
      const list = g.adjList[u];
      next[list[0]] += share;
      next[list[1]] += share;
      next[list[2]] += share;
    }
    cur = next;
  }

  let mass = 0;
  let sumAbs = 0;
  let nonFinite = false;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(cur[i])) nonFinite = true;
    mass += cur[i];
    sumAbs += Math.abs(cur[i] - g.piF64[i]);
  }
  const tvAutF64 = 0.5 * sumAbs;
  if (!Number.isFinite(tvAutF64) || !Number.isFinite(mass)) nonFinite = true;
  const massDrift = Math.abs(mass - 1);

  return {
    dist: cur,
    tvAutF64,
    massDrift,
    maxRev,
    nonFinite,
    massTol,
    revTol,
  };
}

/* N03 pattern: executionStatus is strictly independent of outputDisagrees. */
export function classifyF64WalkExecutionStatus(f64Res) {
  if (f64Res.nonFinite) return "NONFINITE_VALUE";
  if (f64Res.massDrift > f64Res.massTol) return "MASS_DRIFT";
  if (f64Res.maxRev > f64Res.revTol) return "REVERSIBILITY_DRIFT";
  return "OK";
}

export function classifyF64WalkDisagreement(f64Res, tvAutExact, exactDist = null, tol = 1e-12) {
  if (f64Res.nonFinite) {
    return {
      disagrees: true,
      reason: "NONFINITE_VALUE",
      absDiff: Number.POSITIVE_INFINITY,
      maxCoordProbResidual: Number.POSITIVE_INFINITY,
    };
  }
  const absDiff = Math.abs(f64Res.tvAutF64 - tvAutExact);
  let maxCoordProbResidual = 0;
  if (exactDist !== null && exactDist !== undefined) {
    if (!Array.isArray(exactDist) || !f64Res.dist || f64Res.dist.length !== exactDist.length) {
      return {
        disagrees: true,
        reason: "DIMENSION_MISMATCH",
        absDiff,
        maxCoordProbResidual: Number.POSITIVE_INFINITY,
      };
    }
    for (let i = 0; i < exactDist.length; i++) {
      const fVal = f64Res.dist[i];
      if (!Number.isFinite(fVal)) {
        return {
          disagrees: true,
          reason: "NONFINITE_VALUE",
          absDiff: Number.POSITIVE_INFINITY,
          maxCoordProbResidual: Number.POSITIVE_INFINITY,
        };
      }
      const d = Math.abs(fVal - ratToNumber(exactDist[i]));
      if (d > maxCoordProbResidual) maxCoordProbResidual = d;
    }
  }
  if (absDiff <= tol && maxCoordProbResidual <= tol) {
    return { disagrees: false, reason: "NONE", absDiff, maxCoordProbResidual };
  }
  if (f64Res.massDrift > f64Res.massTol) {
    return { disagrees: true, reason: "MASS_DRIFT", absDiff, maxCoordProbResidual };
  }
  return { disagrees: true, reason: "FLOATING_ROUNDING_DRIFT", absDiff, maxCoordProbResidual };
}

/* ---- Read-only deterministic per-prime bundle cache ---- */

const PRIME_BUNDLE_CACHE = new Map();

export function getPrimeBundle(pNum) {
  let bundle = PRIME_BUNDLE_CACHE.get(pNum);
  if (bundle) return bundle;
  const graph = buildSupersingularGraphExact(pNum);
  const oracles = verifyGraphWithIndependentOracles(graph);
  const spectrum = computeSymmetricSpectrum(graph);
  bundle = Object.freeze({ graph, oracles, spectrum });
  PRIME_BUNDLE_CACHE.set(pNum, bundle);
  return bundle;
}

/* ---- Default recipe, sweep validation, workload estimation ---- */

export function buildDefaultExp09Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP09_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 4,
    sweep: [
      { name: "prime", values: [47, 83, 131] },
      { name: "walkSteps", values: [2, 4, 8] },
    ],
    parameters: {
      startMode: "uniform",
      tvThreshold: 0.15,
      empiricalWalks: 64,
    },
    budget: Object.assign({}, EXP09_DEFAULT_BUDGET),
  };
}

export function validateExp09Params(params, path, report) {
  let n = 0;
  if (params === undefined) return 0;
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    report(path, "NOT_OBJECT", "parameters must be a plain object");
    return 1;
  }
  if (params.tvThreshold !== undefined) {
    const tv = params.tvThreshold;
    if (typeof tv !== "number" || !Number.isFinite(tv)) {
      report(path + ".tvThreshold", "NOT_FINITE", "tvThreshold must be a finite number");
      n++;
    } else if (tv < EXP09_MIN_TV_THRESHOLD || tv > EXP09_MAX_TV_THRESHOLD) {
      report(path + ".tvThreshold", "OUT_OF_RANGE",
        "tvThreshold must be in [" + EXP09_MIN_TV_THRESHOLD + ", " + EXP09_MAX_TV_THRESHOLD + "]");
      n++;
    } else if (!isExactSixDecimalGrid(tv)) {
      report(path + ".tvThreshold", "SUBRESOLUTION_TV_THRESHOLD",
        "tvThreshold must lie on the exact 6-decimal grid (step 1e-6)");
      n++;
    }
  }
  return n;
}

export function validateExp09Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!ax || typeof ax !== "object" || typeof ax.name !== "string") continue;
    seen.add(ax.name);
    if (ax.name !== "prime" && ax.name !== "walkSteps") {
      fail(ap + ".name", "UNKNOWN_SWEEP_AXIS", "EXP-09-001 only accepts prime and walkSteps sweep axes");
      continue;
    }
    if (!Array.isArray(ax.values) || ax.values.length === 0) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "prime") {
        if (!Number.isSafeInteger(v) || v < EXP09_MIN_PRIME || v > EXP09_MAX_PRIME) {
          fail(vp, "INVALID_PRIME", "prime must be an integer in [" + EXP09_MIN_PRIME + ", " + EXP09_MAX_PRIME + "]");
        } else if (!isPrimeInt(v)) {
          fail(vp, "NOT_PRIME", "prime sweep value " + v + " is not prime");
        } else if ((v % 4) !== 3) {
          fail(vp, "PRIME_MOD4_INVALID", "prime sweep value " + v + " must satisfy p = 3 (mod 4)");
        }
      } else if (ax.name === "walkSteps") {
        if (!Number.isSafeInteger(v) || v < EXP09_MIN_WALK_STEPS || v > EXP09_MAX_WALK_STEPS) {
          fail(vp, "INVALID_WALK_STEPS",
            "walkSteps must be an integer in [" + EXP09_MIN_WALK_STEPS + ", " + EXP09_MAX_WALK_STEPS + "]");
        }
      }
    }
  }
  // Omitted axes fall back to canonical defaults (prime=47, walkSteps=4) in executeExp09Sample.
  return n;
}

export function estimateExp09Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  let maxP = EXP09_MIN_PRIME;
  let maxT = EXP09_MIN_WALK_STEPS;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) {
      sweepPoints *= ax.values.length;
      if (ax.name === "prime") {
        for (const v of ax.values) if (typeof v === "number" && v > maxP) maxP = v;
      } else if (ax.name === "walkSteps") {
        for (const v of ax.values) if (typeof v === "number" && v > maxT) maxT = v;
      }
    }
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const empWalks = (recipe && recipe.parameters && Number.isSafeInteger(recipe.parameters.empiricalWalks))
    ? recipe.parameters.empiricalWalks : 64;
  const samples = sweepPoints * replicates;
  const estimatedBytes = samples * 1024;
  const estimatedWorkUnits = samples * (maxP * 2 + maxT * 16 + empWalks * maxT);
  return { sweepPoints, replicates, samples, estimatedBytes, estimatedWorkUnits };
}

/* ---- Sample execution ---- */

export function executeExp09Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const sweepIndex = point.sweepIndex;
  const sweepIndexTuple = point.indexTuple.slice();
  const seedHex = sampleSeed;
  const prng = createPrng(sampleSeed);
  const prime = point.values.prime !== undefined ? point.values.prime : 47;
  const walkSteps = point.values.walkSteps !== undefined ? point.values.walkSteps : 4;
  const params = (recipe && recipe.parameters) || {};
  const startMode = params.startMode !== undefined ? params.startMode : "uniform";
  const tvThreshold = params.tvThreshold !== undefined ? params.tvThreshold : 0.15;
  const empiricalWalks = params.empiricalWalks !== undefined ? params.empiricalWalks : 64;

  const { graph, oracles, spectrum } = getPrimeBundle(prime);
  const n = graph.n;

  // Deterministic starting vertex selection from sample PRNG.
  let startVertex = 0;
  if (startMode === "exceptional") {
    const exc = [];
    for (let i = 0; i < n; i++) {
      if (graph.halfOrders[i] > 1) exc.push(i);
    }
    const pool = exc.length > 0 ? exc : [0];
    startVertex = pool[Math.floor(prng.nextFloat() * pool.length) % pool.length];
  } else {
    startVertex = Math.floor(prng.nextFloat() * n) % n;
  }

  const exactWalk = exactWalkDistribution(graph, startVertex, walkSteps);
  const f64Walk = f64WalkDistribution(graph, startVertex, walkSteps);
  const f64WalkExecutionStatus = classifyF64WalkExecutionStatus(f64Walk);
  const f64Dis = classifyF64WalkDisagreement(f64Walk, exactWalk.tvAutExact, exactWalk.dist);

  // Exact Ramanujan mixing upper bound: 0.5 * (2*sqrt(2)/3)^t * sqrt(1/pi(start) - 1)
  const piStart = graph.piF64[startVertex];
  let ramPow = 1;
  for (let s = 0; s < walkSteps; s++) ramPow *= RAMANUJAN_BOUND;
  const ramanujanTvBound = 0.5 * ramPow * Math.sqrt(Math.max(0, (1 / piStart) - 1));
  const exactWithinRamanujanBound = exactWalk.tvAutExact <= ramanujanTvBound + 1e-12;

  // Empirical Monte Carlo ensemble of empiricalWalks independent t-step walks.
  const counts = new Int32Array(n);
  for (let w = 0; w < empiricalWalks; w++) {
    let cur = startVertex;
    for (let step = 0; step < walkSteps; step++) {
      const choice = Math.floor(prng.nextFloat() * 3) % 3;
      cur = graph.adjList[cur][choice];
    }
    counts[cur] += 1;
  }
  // Refinement B: exact BigInt rational empirical TV (count / empiricalWalks) vs exact stationary laws.
  const empWalksBig = BigInt(empiricalWalks);
  const unifRat = rat(1n, BigInt(n));
  let empSumAutRat = rat(0n, 1n);
  let empSumUnifRat = rat(0n, 1n);
  for (let i = 0; i < n; i++) {
    const freqRat = rat(BigInt(counts[i]), empWalksBig);
    empSumAutRat = ratAdd(empSumAutRat, ratAbs(ratSub(freqRat, graph.piExact[i])));
    empSumUnifRat = ratAdd(empSumUnifRat, ratAbs(ratSub(freqRat, unifRat)));
  }
  const empTvAutRat = ratDiv(empSumAutRat, rat(2n, 1n));
  const empTvUnifRat = ratDiv(empSumUnifRat, rat(2n, 1n));
  const empTvAut = ratToNumber(empTvAutRat);
  const empTvUnif = ratToNumber(empTvUnifRat);

  // N07 + Refinement B: exact rational TV threshold comparisons against canonical 6-decimal tvThreshold.
  const tvThresholdInt = BigInt(Math.round(tvThreshold * EXP09_TV_THRESHOLD_GRID_SCALE));
  const tvScaleBig = BigInt(EXP09_TV_THRESHOLD_GRID_SCALE);
  const autWithinThreshold = exactWalk.tvAutRat.n * tvScaleBig <= tvThresholdInt * exactWalk.tvAutRat.d;
  const unifWithinThreshold = exactWalk.tvUnifRat.n * tvScaleBig <= tvThresholdInt * exactWalk.tvUnifRat.d;
  const empWithinThreshold = empTvAutRat.n * tvScaleBig <= tvThresholdInt * empTvAutRat.d;
  const empBeatsUnif = empTvAutRat.n * empTvUnifRat.d < empTvUnifRat.n * empTvAutRat.d;

  return {
    sampleIndex,
    sweepIndex,
    sweepIndexTuple,
    replicateIndex,
    replicates,
    seed: seedHex,
    prime,
    walkSteps,
    startMode,
    tvThreshold,
    empiricalWalks,
    vertexCount: n,
    expectedVertexCount: graph.expectedN,
    startVertex,
    startJKey: graph.vertKeys[startVertex],
    startAutHalfOrder: graph.halfOrders[startVertex],
    massFormulaExact: graph.massFormulaExact,
    hasseOracleMatch: oracles.hasseOracleMatch,
    veluOracleMatch: oracles.veluOracleMatch,
    piReversibleExact: graph.piReversibleExact,
    lambdaStar: spectrum.lambdaStar,
    spectralGap: spectrum.spectralGap,
    ramanujanMargin: spectrum.ramanujanMargin,
    ramanujanSatisfied: spectrum.ramanujanSatisfied,
    eigenResidual: spectrum.eigenResidual,
    orthoResidual: spectrum.orthoResidual,
    jacobiConverged: spectrum.converged,
    tvAutExact: exactWalk.tvAutExact,
    tvUnifExact: exactWalk.tvUnifExact,
    l2PiExact: exactWalk.l2PiExact,
    ramanujanTvBound,
    exactWithinRamanujanBound,
    tvAutF64: f64Walk.tvAutF64,
    f64TvAbsDiff: Number.isFinite(f64Dis.absDiff) ? f64Dis.absDiff : 1,
    maxCoordProbResidual: Number.isFinite(f64Dis.maxCoordProbResidual) ? f64Dis.maxCoordProbResidual : 1,
    f64WalkExecutionStatus,
    f64WalkDisagrees: f64Dis.disagrees,
    f64WalkDisagreeReason: f64Dis.reason,
    f64SpectralExecutionStatus: spectrum.executionStatus,
    empTvAut,
    empTvUnif,
    autWithinThreshold,
    unifWithinThreshold,
    empWithinThreshold,
    empBeatsUnif,
  };
}

/* ---- Stratified summaries & directional paired discordance (B23 pattern) ---- */

function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i][field]) count++;
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return {
    count,
    rate: n > 0 ? count / n : 0,
    wilson95: { low: w.low, high: w.high },
  };
}

function distBlock(values) {
  const w = welfordSummary(values);
  return {
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(values, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0;
  let n01 = 0;
  let n10 = 0;
  let n11 = 0;
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    const a = rows[i][keyA] ? 1 : 0;
    const b = rows[i][keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const discordantCount = n01 + n10;
  return {
    n00,
    n01,
    n10,
    n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp09(samples, _recipe) {
  const groups = new Map();
  const primeSet = new Set();
  const stepSet = new Set();

  let allVertexCountsMatch = true;
  let allMassFormulaExact = true;
  let allHasseOracleMatch = true;
  let allVeluOracleMatch = true;
  let allPiReversibleExact = true;
  let allRamanujanSatisfied = true;
  let allJacobiConverged = true;
  let allSpectralResidualsOk = true;
  let allExactWithinRamanujanTvBound = true;
  let maxEigenResidual = 0;
  let maxOrthoResidual = 0;
  let maxF64TvDiff = 0;
  let maxF64CoordProbResidual = 0;
  let minRamanujanMargin = Number.POSITIVE_INFINITY;

  let autWithinThresholdCount = 0;
  let unifWithinThresholdCount = 0;
  let empWithinThresholdCount = 0;
  let empBeatsUnifCount = 0;
  let f64WalkDisagreeCount = 0;
  let f64WalkExecutionFailureCount = 0;
  let f64SpectralExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    primeSet.add(s.prime);
    stepSet.add(s.walkSteps);

    if (s.vertexCount !== s.expectedVertexCount) allVertexCountsMatch = false;
    if (!s.massFormulaExact) allMassFormulaExact = false;
    if (!s.hasseOracleMatch) allHasseOracleMatch = false;
    if (!s.veluOracleMatch) allVeluOracleMatch = false;
    if (!s.piReversibleExact) allPiReversibleExact = false;
    if (!s.ramanujanSatisfied) allRamanujanSatisfied = false;
    if (!s.jacobiConverged) allJacobiConverged = false;
    if (!s.jacobiConverged || s.f64SpectralExecutionStatus !== "OK" || s.eigenResidual > 1e-10 || s.orthoResidual > 1e-10) {
      allSpectralResidualsOk = false;
    }
    if (!s.exactWithinRamanujanBound) allExactWithinRamanujanTvBound = false;

    if (s.eigenResidual > maxEigenResidual) maxEigenResidual = s.eigenResidual;
    if (s.orthoResidual > maxOrthoResidual) maxOrthoResidual = s.orthoResidual;
    if (s.f64TvAbsDiff > maxF64TvDiff) maxF64TvDiff = s.f64TvAbsDiff;
    if (s.maxCoordProbResidual > maxF64CoordProbResidual) maxF64CoordProbResidual = s.maxCoordProbResidual;
    if (s.ramanujanMargin < minRamanujanMargin) minRamanujanMargin = s.ramanujanMargin;

    if (s.autWithinThreshold) autWithinThresholdCount++;
    if (s.unifWithinThreshold) unifWithinThresholdCount++;
    if (s.empWithinThreshold) empWithinThresholdCount++;
    if (s.empBeatsUnif) empBeatsUnifCount++;
    if (s.f64WalkDisagrees) f64WalkDisagreeCount++;
    if (s.f64WalkExecutionStatus !== "OK") f64WalkExecutionFailureCount++;
    if (s.f64SpectralExecutionStatus !== "OK") f64SpectralExecutionFailureCount++;

    const key = "p=" + s.prime + "|t=" + s.walkSteps + "|start=" + s.startMode
      + "|tv=" + s.tvThreshold + "|walks=" + s.empiricalWalks;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        key,
        prime: s.prime,
        walkSteps: s.walkSteps,
        startMode: s.startMode,
        tvThreshold: s.tvThreshold,
        empiricalWalks: s.empiricalWalks,
        rows: [],
      };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.prime !== b.prime) return a.prime - b.prime;
    if (a.walkSteps !== b.walkSteps) return a.walkSteps - b.walkSteps;
    if (a.startMode !== b.startMode) return a.startMode < b.startMode ? -1 : 1;
    if (a.tvThreshold !== b.tvThreshold) return a.tvThreshold - b.tvThreshold;
    return a.empiricalWalks - b.empiricalWalks;
  });

  const stratified = ordered.map((g) => {
    const rows = g.rows;
    const first = rows[0];
    let walkDisagreeCount = 0;
    let walkExecFail = 0;
    let specExecFail = 0;
    let maxDiff = 0;
    let maxCoordRes = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].f64WalkDisagrees) walkDisagreeCount++;
      if (rows[i].f64WalkExecutionStatus !== "OK") walkExecFail++;
      if (rows[i].f64SpectralExecutionStatus !== "OK") specExecFail++;
      if (rows[i].f64TvAbsDiff > maxDiff) maxDiff = rows[i].f64TvAbsDiff;
      if (rows[i].maxCoordProbResidual > maxCoordRes) maxCoordRes = rows[i].maxCoordProbResidual;
    }
    return {
      key: g.key,
      prime: g.prime,
      walkSteps: g.walkSteps,
      startMode: g.startMode,
      tvThreshold: g.tvThreshold,
      empiricalWalks: g.empiricalWalks,
      n: rows.length,
      vertexCount: first.vertexCount,
      lambdaStar: first.lambdaStar,
      spectralGap: first.spectralGap,
      ramanujanMargin: first.ramanujanMargin,
      ramanujanSatisfied: first.ramanujanSatisfied,
      tvAutExact: distBlock(rows.map((r) => r.tvAutExact)),
      tvUnifExact: distBlock(rows.map((r) => r.tvUnifExact)),
      empTvAut: distBlock(rows.map((r) => r.empTvAut)),
      autWithinThreshold: rateWilsonBlock(rows, "autWithinThreshold"),
      unifWithinThreshold: rateWilsonBlock(rows, "unifWithinThreshold"),
      empWithinThreshold: rateWilsonBlock(rows, "empWithinThreshold"),
      empBeatsUnif: rateWilsonBlock(rows, "empBeatsUnif"),
      pairedDiscordance: {
        autVsUnifThreshold: pairedDiscordanceBlock(rows, "autWithinThreshold", "unifWithinThreshold"),
        exactVsEmpThreshold: pairedDiscordanceBlock(rows, "autWithinThreshold", "empWithinThreshold"),
      },
      f64Diagnostics: {
        walkDisagreeCount,
        walkExecutionFailureCount: walkExecFail,
        spectralExecutionFailureCount: specExecFail,
        maxAbsTvDiff: maxDiff,
        maxCoordProbResidual: maxCoordRes,
      },
    };
  });

  const primes = Array.from(primeSet).sort((a, b) => a - b);
  const walkSteps = Array.from(stepSet).sort((a, b) => a - b);

  return {
    count: samples.length,
    primes,
    walkSteps,
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (prime, walkSteps) cells; use stratified[].* wilson95 for per-cell inference.",
      autWithinThresholdCount,
      unifWithinThresholdCount,
      empWithinThresholdCount,
      empBeatsUnifCount,
      f64WalkDisagreeCount,
      f64WalkExecutionFailureCount,
      f64SpectralExecutionFailureCount,
    },
    invariants: {
      allVertexCountsMatch,
      allMassFormulaExact,
      allHasseOracleMatch,
      allVeluOracleMatch,
      allPiReversibleExact,
      allRamanujanSatisfied,
      allJacobiConverged,
      allSpectralResidualsOk,
      allExactWithinRamanujanTvBound,
      maxEigenResidual,
      maxOrthoResidual,
      maxF64TvDiff,
      maxF64CoordProbResidual,
      minRamanujanMargin: samples.length > 0 ? minRamanujanMargin : 0,
    },
  };
}

export function evaluateExp09Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-09-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (
    !inv ||
    !inv.allVertexCountsMatch ||
    !inv.allMassFormulaExact ||
    !inv.allHasseOracleMatch ||
    !inv.allVeluOracleMatch ||
    !inv.allPiReversibleExact ||
    !inv.allRamanujanSatisfied ||
    !inv.allJacobiConverged ||
    !inv.allSpectralResidualsOk ||
    !inv.allExactWithinRamanujanTvBound
  ) {
    return { status: "FAIL", errors: ["EXP-09-001 mandatory isogeny invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---- Strict schema/integrity verifiers ---- */

function isPlainObj(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function verifyExp09Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObj(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!isValidExp09Prime(s.prime)) {
    reportError(sp + ".prime", "INVALID_PRIME", "invalid prime in sample");
  }
  if (!Number.isSafeInteger(s.walkSteps) || s.walkSteps < EXP09_MIN_WALK_STEPS || s.walkSteps > EXP09_MAX_WALK_STEPS) {
    reportError(sp + ".walkSteps", "INVALID_WALK_STEPS", "invalid walkSteps in sample");
  }
  if (!EXP09_F64_WALK_EXECUTION_STATUS_CODES.includes(s.f64WalkExecutionStatus)) {
    reportError(sp + ".f64WalkExecutionStatus", "INVALID_STATUS_CODE", "unknown f64WalkExecutionStatus");
  }
  if (!EXP09_F64_WALK_DISAGREE_REASON_CODES.includes(s.f64WalkDisagreeReason)) {
    reportError(sp + ".f64WalkDisagreeReason", "INVALID_REASON_CODE", "unknown f64WalkDisagreeReason");
  }
  if (!EXP09_F64_SPECTRAL_EXECUTION_STATUS_CODES.includes(s.f64SpectralExecutionStatus)) {
    reportError(sp + ".f64SpectralExecutionStatus", "INVALID_STATUS_CODE", "unknown f64SpectralExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp09Sample({
      recipe: ctx.recipe,
      point: {
        sweepIndex: ctx.expectedSweepIndex,
        indexTuple: ctx.expectedSweepTuple,
        values: ctx.expectedSweepValues,
      },
      replicateIndex: ctx.expectedReplicateIndex,
      sampleIndex: ctx.expectedSampleIndex,
      replicates: ctx.recipe.replicates,
      sampleSeed: ctx.expectedSeed,
    });
    for (const k of SAMPLE_KEYS) {
      if (k === "sweepIndexTuple") continue;
      if (s[k] !== expected[k]) {
        reportError(sp + "." + k, "SAMPLE_INCONSISTENT",
          "EXP-09-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp09Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObj(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObj(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp09(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-09-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp09Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-09-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}

