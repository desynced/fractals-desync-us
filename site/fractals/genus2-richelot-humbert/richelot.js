import { createKahanAccumulator } from "../numerical.js";
/* Exact superspecial genus-2 Richelot (2,2)-isogeny graph over F_{p^2}.
 * Primes p = 11, 19, 23, 31 with p = 3 (mod 4), so F_{p^2} = F_p[i], i^2 = -1.
 * Jacobian vertices are Igusa-Clebsch isomorphism classes. A vanishing Richelot
 * determinant delta splits onto the Humbert wall H_1, an elliptic product
 * E_1 x E_2. The translucent membrane is a schematic 3D embedding of that
 * Humbert locus, not a literal Euclidean realization of the moduli space.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const PRIMES = [11, 19, 23, 31];

function modp(x, p) {
  let r = x % p;
  if (r < 0) r += p;
  return r;
}

function invMod(a, p) {
  let t = 0, nt = 1;
  let r = p, nr = modp(a, p);
  while (nr !== 0) {
    const q = Math.floor(r / nr);
    const tmpT = t - q * nt; t = nt; nt = tmpT;
    const tmpR = r - q * nr; r = nr; nr = tmpR;
  }
  if (r !== 1) throw new Error("invMod fail");
  return modp(t, p);
}

function powMod(a, e, m) {
  let base = modp(a, m);
  let exp = e;
  let acc = 1;
  while (exp > 0) {
    if (exp & 1) acc = (acc * base) % m;
    base = (base * base) % m;
    exp = Math.floor(exp / 2);
  }
  return acc;
}

/* ---- F_{p^2} arithmetic: a + b i, i^2 = -1 ---- */

export function makeFp2(p) {
  const P = p | 0;
  const Q = P * P;

  function f(a, b) {
    return { a: modp(a, P), b: modp(b, P) };
  }
  const ZERO = f(0, 0);
  const ONE = f(1, 0);

  function eq(x, y) { return x.a === y.a && x.b === y.b; }
  function isZero(x) { return x.a === 0 && x.b === 0; }
  function add(x, y) { return f(x.a + y.a, x.b + y.b); }
  function sub(x, y) { return f(x.a - y.a, x.b - y.b); }
  function neg(x) { return f(-x.a, -x.b); }
  function conj(x) { return f(x.a, -x.b); }
  function mul(x, y) {
    return f(x.a * y.a - x.b * y.b, x.a * y.b + x.b * y.a);
  }
  function sqr(x) { return mul(x, x); }
  function scale(x, k) { return f(x.a * k, x.b * k); }
  function fromInt(n) { return f(modp(n, P), 0); }
  function inv(x) {
    const n = modp(x.a * x.a + x.b * x.b, P);
    if (n === 0) throw new Error("inv(0) in F_p2");
    const ni = invMod(n, P);
    return f(x.a * ni, -x.b * ni);
  }
  function div(x, y) { return mul(x, inv(y)); }
  function pow(x, e) {
    let exp = e;
    if (exp < 0) return pow(inv(x), -exp);
    let base = x;
    let acc = ONE;
    while (exp > 0) {
      if (exp & 1) acc = mul(acc, base);
      base = sqr(base);
      exp = Math.floor(exp / 2);
    }
    return acc;
  }
  function key(x) { return x.a + "," + x.b; }

  function legendreFp(a) {
    a = modp(a, P);
    if (a === 0) return 0;
    const t = powMod(a, (P - 1) >> 1, P);
    return t === P - 1 ? -1 : t;
  }
  function sqrtFp(a) {
    a = modp(a, P);
    if (a === 0) return 0;
    if (legendreFp(a) !== 1) return null;
    return powMod(a, (P + 1) >> 2, P);
  }
  function isSquare(x) {
    if (isZero(x)) return true;
    return eq(pow(x, (Q - 1) >> 1), ONE);
  }
  let tsReady = false;
  let tsS = 0;
  let tsT = 0;
  let tsZ = ONE;
  function ensureTs() {
    if (tsReady) return;
    let q1 = Q - 1;
    tsS = 0;
    while ((q1 & 1) === 0) { q1 >>= 1; tsS++; }
    tsT = q1;
    tsZ = f(1, 1);
    let probe = 2;
    while (isSquare(tsZ)) {
      tsZ = f(probe, 1);
      probe++;
    }
    tsReady = true;
  }

  function sqrt(x) {
    if (isZero(x)) return ZERO;
    if (!isSquare(x)) return null;
    if (x.b === 0) {
      const s = sqrtFp(x.a);
      if (s !== null) return f(s, 0);
      const t = sqrtFp(modp(-x.a, P));
      if (t === null) return null;
      return f(0, t);
    }
    ensureTs();
    let m = tsS;
    let c = pow(tsZ, tsT);
    let r = pow(x, (tsT + 1) >> 1);
    let tt = pow(x, tsT);
    while (!eq(tt, ONE)) {
      let i = 1;
      let tmp = sqr(tt);
      while (!eq(tmp, ONE)) {
        tmp = sqr(tmp);
        i++;
        if (i >= m) return null;
      }
      const b = pow(c, 2 ** (m - i - 1));
      r = mul(r, b);
      c = sqr(b);
      tt = mul(tt, c);
      m = i;
    }
    return r;
  }

  const ELEMENTS = [];
  for (let b = 0; b < P; b++) {
    for (let a = 0; a < P; a++) ELEMENTS.push(f(a, b));
  }

  return {
    p: P, q: Q,
    f, ZERO, ONE, ELEMENTS,
    eq, isZero, add, sub, neg, conj, mul, sqr, scale, fromInt, inv, div, pow,
    key, sqrt, isSquare,
  };
}

/* ---- Polynomials over F_{p^2}, low degree first ---- */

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
function polyAdd(F, a, b) {
  const n = Math.max(a.length, b.length);
  const o = [];
  for (let i = 0; i < n; i++) {
    o.push(F.add(i < a.length ? a[i] : F.ZERO, i < b.length ? b[i] : F.ZERO));
  }
  return polyTrim(F, o);
}
function polySub(F, a, b) {
  const n = Math.max(a.length, b.length);
  const o = [];
  for (let i = 0; i < n; i++) {
    o.push(F.sub(i < a.length ? a[i] : F.ZERO, i < b.length ? b[i] : F.ZERO));
  }
  return polyTrim(F, o);
}
function polyMul(F, a, b) {
  const da = polyDeg(F, a), db = polyDeg(F, b);
  if (da < 0 || db < 0) return [F.ZERO];
  const o = new Array(da + db + 1);
  for (let i = 0; i < o.length; i++) o[i] = F.ZERO;
  for (let i = 0; i <= da; i++) {
    for (let j = 0; j <= db; j++) o[i + j] = F.add(o[i + j], F.mul(a[i], b[j]));
  }
  return polyTrim(F, o);
}
function polyScale(F, a, s) {
  return polyTrim(F, a.map((c) => F.mul(c, s)));
}
function polyMonic(F, a) {
  const t = polyTrim(F, a);
  const lc = t[t.length - 1];
  if (F.isZero(lc) || F.eq(lc, F.ONE)) return t;
  return polyScale(F, t, F.inv(lc));
}
function polyDivMod(F, a, b) {
  a = polyTrim(F, a);
  b = polyTrim(F, b);
  const db = polyDeg(F, b);
  if (db < 0) throw new Error("poly div by 0");
  const da = polyDeg(F, a);
  if (da < db) return { q: [F.ZERO], r: a };
  const q = new Array(da - db + 1);
  for (let i = 0; i < q.length; i++) q[i] = F.ZERO;
  const r = a.slice();
  const invLc = F.inv(b[db]);
  for (let k = da - db; k >= 0; k--) {
    const coef = F.mul(r[k + db] || F.ZERO, invLc);
    q[k] = coef;
    for (let j = 0; j <= db; j++) {
      r[k + j] = F.sub(r[k + j] || F.ZERO, F.mul(coef, b[j]));
    }
  }
  return { q: polyTrim(F, q), r: polyTrim(F, r) };
}
function polyGcd(F, a, b) {
  a = polyTrim(F, a);
  b = polyTrim(F, b);
  while (polyDeg(F, b) >= 0) {
    const r = polyDivMod(F, a, b).r;
    a = b;
    b = r;
  }
  return polyMonic(F, a);
}
function polyDeriv(F, a) {
  if (a.length <= 1) return [F.ZERO];
  const o = [];
  for (let i = 1; i < a.length; i++) o.push(F.scale(a[i], i));
  return polyTrim(F, o);
}
function polyEval(F, a, x) {
  let acc = F.ZERO;
  for (let i = a.length - 1; i >= 0; i--) acc = F.add(F.mul(acc, x), a[i]);
  return acc;
}
function polyPow(F, base, exp) {
  let b = polyTrim(F, base);
  let e = exp | 0;
  let acc = [F.ONE];
  while (e > 0) {
    if (e & 1) acc = polyMul(F, acc, b);
    b = polyMul(F, b, b);
    e = Math.floor(e / 2);
  }
  return acc;
}
function polyEq(F, a, b) {
  a = polyTrim(F, a); b = polyTrim(F, b);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!F.eq(a[i], b[i])) return false;
  return true;
}

function allFieldRoots(F, f) {
  const roots = [];
  const els = F.ELEMENTS;
  for (let i = 0; i < els.length; i++) {
    if (F.isZero(polyEval(F, f, els[i]))) roots.push(els[i]);
  }
  return roots;
}

function weierstrassPoints(F, f) {
  const d = polyDeg(F, f);
  const roots = allFieldRoots(F, f);
  const pts = roots.map((r) => ({ inf: false, x: r }));
  if (d === 5) pts.push({ inf: true, x: null });
  return pts;
}

function pairPoly(F, p, q) {
  /* Quadratic (or linear) vanishing at two Weierstrass points. */
  if (!p.inf && !q.inf) {
    /* (x - p)(x - q) = x^2 - (p+q)x + pq */
    return [F.mul(p.x, q.x), F.neg(F.add(p.x, q.x)), F.ONE];
  }
  const finite = p.inf ? q : p;
  return [F.neg(finite.x), F.ONE];
}

function partitions15(pts) {
  /* 15 unordered partitions of 6 labeled points into 3 unordered pairs. */
  const out = [];
  const idx = [0, 1, 2, 3, 4, 5];
  function rec(remain, acc) {
    if (remain.length === 0) {
      out.push(acc.map((pair) => pair.slice()));
      return;
    }
    const a = remain[0];
    for (let i = 1; i < remain.length; i++) {
      const b = remain[i];
      const next = [];
      for (let k = 1; k < remain.length; k++) if (k !== i) next.push(remain[k]);
      acc.push([a, b]);
      rec(next, acc);
      acc.pop();
    }
  }
  rec(idx, []);
  return out;
}

function asQuad(F, g) {
  /* Pad a linear factor (root at infinity paired) to a degree-2 slot with
   * leading coefficient 0, matching the binary-quadratic Richelot matrix. */
  const t = polyTrim(F, g);
  if (t.length === 3) return t;
  if (t.length === 2) return [t[0], t[1], F.ZERO];
  if (t.length === 1) return [t[0], F.ZERO, F.ZERO];
  return [F.ZERO, F.ZERO, F.ZERO];
}

function det3(F, G1, G2, G3) {
  const a = asQuad(F, G1), b = asQuad(F, G2), c = asQuad(F, G3);
  /* rows are (const, linear, quad) coefficients */
  const m00 = a[0], m01 = a[1], m02 = a[2];
  const m10 = b[0], m11 = b[1], m12 = b[2];
  const m20 = c[0], m21 = c[1], m22 = c[2];
  const t1 = F.mul(m00, F.sub(F.mul(m11, m22), F.mul(m12, m21)));
  const t2 = F.mul(m01, F.sub(F.mul(m10, m22), F.mul(m12, m20)));
  const t3 = F.mul(m02, F.sub(F.mul(m10, m21), F.mul(m11, m20)));
  return F.add(F.sub(t1, t2), t3);
}

function richelotDual(F, Gj, Gk, delta) {
  const dGj = polyDeriv(F, Gj);
  const dGk = polyDeriv(F, Gk);
  const num = polySub(F, polyMul(F, dGj, Gk), polyMul(F, Gj, dGk));
  return polyScale(F, num, F.inv(delta));
}

function squarefree(F, f) {
  const g = polyGcd(F, f, polyDeriv(F, f));
  return polyDeg(F, g) <= 0;
}

/* ---- Cartier-Manin matrix ---- */

export function cartierManin(F, f) {
  const p = F.p;
  const h = polyPow(F, f, (p - 1) >> 1);
  function coeff(k) {
    return k < h.length ? h[k] : F.ZERO;
  }
  return [
    [coeff(p - 1), coeff(p - 2)],
    [coeff(2 * p - 1), coeff(2 * p - 2)],
  ];
}

export function isSuperspecial(F, f) {
  const M = cartierManin(F, f);
  return F.isZero(M[0][0]) && F.isZero(M[0][1]) && F.isZero(M[1][0]) && F.isZero(M[1][1]);
}

export function seedCurve(F) {
  /* y^2 = x^5 - x. Superspecial iff p = 5 or 7 (mod 8). */
  const f = [F.ZERO, F.neg(F.ONE), F.ZERO, F.ZERO, F.ZERO, F.ONE];
  return polyTrim(F, f);
}

export function seedCurveAlt(F) {
  /* y^2 = x^6 + 1. Superspecial iff p = 5 (mod 6). */
  return [F.ONE, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ONE];
}

export function seedCurveX5p1(F) {
  /* y^2 = x^5 + 1. Takashima model, superspecial for p = 4 (mod 5). */
  return [F.ONE, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ONE];
}

export function chooseSeed(F) {
  const candidates = [seedCurveAlt(F), seedCurve(F), seedCurveX5p1(F)];
  for (let i = 0; i < candidates.length; i++) {
    if (isSuperspecial(F, candidates[i])) return candidates[i];
  }
  /* Last resort: scan a small family of even sextics / translated models. */
  const els = F.ELEMENTS;
  for (let i = 0; i < els.length; i++) {
    const a = els[i];
    if (F.isZero(a)) continue;
    const f = [F.ONE, F.ZERO, a, F.ZERO, F.ONE, F.ZERO, F.ONE]; /* x^6 + x^4 + a x^2 + 1 */
    if (squarefree(F, f) && isSuperspecial(F, f) && weierstrassPoints(F, f).length === 6) return f;
  }
  throw new Error("no superspecial seed for p=" + F.p);
}

/* ---- Binary forms and transvectants for Igusa-Clebsch invariants ---- */

function binFromUni(F, f, deg) {
  /* Binary form of degree `deg`: coeff[k] of X^{deg-k} Y^k. */
  const c = new Array(deg + 1);
  for (let k = 0; k <= deg; k++) c[k] = F.ZERO;
  const d = polyDeg(F, f);
  for (let i = 0; i <= d; i++) {
    /* uni x^i contributes X^i Y^{deg-i}, so k = deg-i */
    c[deg - i] = f[i] || F.ZERO;
  }
  return { deg, c };
}

function binDx(F, form) {
  const n = form.deg;
  if (n <= 0) return { deg: 0, c: [F.ZERO] };
  const c = new Array(n);
  for (let k = 0; k < n; k++) c[k] = F.scale(form.c[k], n - k);
  return { deg: n - 1, c };
}
function binDy(F, form) {
  const n = form.deg;
  if (n <= 0) return { deg: 0, c: [F.ZERO] };
  const c = new Array(n);
  for (let k = 0; k < n; k++) c[k] = F.scale(form.c[k + 1], k + 1);
  return { deg: n - 1, c };
}
function binDeriv(F, form, dx, dy) {
  let g = form;
  for (let i = 0; i < dx; i++) g = binDx(F, g);
  for (let i = 0; i < dy; i++) g = binDy(F, g);
  return g;
}
function binMul(F, A, B) {
  const n = A.deg + B.deg;
  const c = new Array(n + 1);
  for (let i = 0; i <= n; i++) c[i] = F.ZERO;
  for (let i = 0; i <= A.deg; i++) {
    for (let j = 0; j <= B.deg; j++) c[i + j] = F.add(c[i + j], F.mul(A.c[i], B.c[j]));
  }
  return { deg: n, c };
}
function binAdd(F, A, B) {
  const n = Math.max(A.deg, B.deg);
  const c = new Array(n + 1);
  for (let k = 0; k <= n; k++) {
    const ak = k <= A.deg ? A.c[k] : F.ZERO;
    const bk = k <= B.deg ? B.c[k] : F.ZERO;
    /* Align by the Y-power from the top: both stored as X^{deg-k} Y^k.
     * Degrees may differ, so re-home to degree n by multiplying by Y^{n-deg}. */
    c[k] = F.ZERO;
    void ak; void bk;
  }
  function coeffAt(form, yPow) {
    /* yPow is the power of Y in the degree-n homogenization. */
    const shift = n - form.deg;
    const k = yPow - shift;
    if (k < 0 || k > form.deg) return F.ZERO;
    return form.c[k];
  }
  for (let k = 0; k <= n; k++) c[k] = F.add(coeffAt(A, k), coeffAt(B, k));
  return { deg: n, c };
}
function binScale(F, A, s) {
  return { deg: A.deg, c: A.c.map((v) => F.mul(v, s)) };
}
function binNeg(F, A) { return binScale(F, A, F.neg(F.ONE)); }

function fact(n) {
  let a = 1;
  for (let i = 2; i <= n; i++) a *= i;
  return a;
}
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let num = 1, den = 1;
  for (let i = 1; i <= k; i++) {
    num *= n - k + i;
    den *= i;
  }
  return num / den;
}

function transvectant(F, f, g, r) {
  const m = f.deg, n = g.deg;
  if (r > m || r > n) return { deg: 0, c: [F.ZERO] };
  const outDeg = m + n - 2 * r;
  let acc = { deg: outDeg, c: new Array(outDeg + 1).fill(F.ZERO) };
  for (let i = 0; i <= r; i++) {
    const df = binDeriv(F, f, r - i, i);
    const dg = binDeriv(F, g, i, r - i);
    let term = binMul(F, df, dg);
    const sign = (i & 1) ? F.neg(F.ONE) : F.ONE;
    const comb = F.fromInt(binom(r, i) | 0);
    term = binScale(F, term, F.mul(sign, comb));
    acc = binAdd(F, acc, term);
  }
  /* Scale by (m-r)! (n-r)! / (m! n!) */
  const num = fact(m - r) * fact(n - r);
  const den = fact(m) * fact(n);
  /* Work in the field: num/den. factorials may exceed p, so reduce carefully. */
  let nMod = 1, dMod = 1;
  for (let i = 1; i <= m - r; i++) nMod = (nMod * (i % F.p)) % F.p;
  for (let i = 1; i <= n - r; i++) nMod = (nMod * (i % F.p)) % F.p;
  for (let i = 1; i <= m; i++) dMod = (dMod * (i % F.p)) % F.p;
  for (let i = 1; i <= n; i++) dMod = (dMod * (i % F.p)) % F.p;
  void num; void den;
  if (dMod === 0) {
    /* Characteristic divides a factorial: fall back to un-normalized transvectant.
     * Our primes are >= 11 and degrees <= 6, so m! is invertible. */
    throw new Error("transvectant factorial vanished");
  }
  const scale = F.mul(F.fromInt(nMod), F.inv(F.fromInt(dMod)));
  return binScale(F, acc, scale);
}

function binInvariantValue(F, form) {
  /* Degree-0 binary form is a constant, stored as c[0] for X^0. */
  if (form.deg !== 0) throw new Error("expected invariant");
  return form.c[0];
}

export function igusaClebsch(F, f) {
  /* Clebsch A, B, C, D from transvectants (Mestre / Bolza), then the
   * Igusa-Clebsch invariants I2, I4, I6, I10. Characteristic not 2, 3, 5. */
  const sextic = binFromUni(F, f, 6);
  const iQuart = transvectant(F, sextic, sextic, 4);
  const Delta = transvectant(F, iQuart, iQuart, 2);
  const Y1 = transvectant(F, sextic, iQuart, 4);
  const Y2 = transvectant(F, iQuart, Y1, 2);
  const Y3 = transvectant(F, iQuart, Y2, 2);
  const A = binInvariantValue(F, transvectant(F, sextic, sextic, 6));
  const B = binInvariantValue(F, transvectant(F, iQuart, iQuart, 4));
  const C = binInvariantValue(F, transvectant(F, iQuart, Delta, 4));
  const D = binInvariantValue(F, transvectant(F, Y3, Y1, 2));

  const A2 = F.sqr(A);
  const A3 = F.mul(A2, A);
  const A5 = F.mul(A3, A2);
  const I2 = F.mul(F.fromInt(-120), A);
  const I4 = F.add(F.mul(F.fromInt(-720), A2), F.mul(F.fromInt(6750), B));
  const I6 = F.add(
    F.sub(F.mul(F.fromInt(8640), A3), F.mul(F.fromInt(108000), F.mul(A, B))),
    F.mul(F.fromInt(202500), C),
  );
  const I10 = F.add(
    F.add(
      F.sub(F.mul(F.fromInt(-62208), A5), F.mul(F.fromInt(-972000), F.mul(A3, B))),
      F.mul(F.fromInt(1620000), F.mul(A2, C)),
    ),
    F.add(
      F.mul(F.fromInt(-3037500), F.mul(A, F.sqr(B))),
      F.add(
        F.mul(F.fromInt(-6075000), F.mul(B, C)),
        F.mul(F.fromInt(-4556250), D),
      ),
    ),
  );
  return { I2, I4, I6, I10, A, B, C, D };
}

function fp2Key(F, x) { return F.key(x); }

export function absoluteIgusa(F, inv) {
  const { I2, I4, I6, I10 } = inv;
  if (F.isZero(I10)) return { kind: "singular", key: "sing" };
  if (!F.isZero(I2)) {
    const I2_2 = F.sqr(I2);
    const I2_3 = F.mul(I2_2, I2);
    const I2_5 = F.mul(I2_3, I2_2);
    const j1 = F.div(I2_5, I10);
    const j2 = F.div(F.mul(I2_3, I4), I10);
    const j3 = F.div(F.mul(I2_2, I6), I10);
    return {
      kind: "generic",
      j1, j2, j3,
      key: "g:" + fp2Key(F, j1) + ":" + fp2Key(F, j2) + ":" + fp2Key(F, j3),
    };
  }
  if (!F.isZero(I4)) {
    const I4_2 = F.sqr(I4);
    const I4_4 = F.sqr(I4_2);
    const I4_5 = F.mul(I4_4, I4);
    const I10_2 = F.sqr(I10);
    const j2 = F.div(I4_5, I10_2);
    const j3 = F.div(F.mul(I4, I6), I10);
    return {
      kind: "i2zero",
      j1: F.ZERO, j2, j3,
      key: "z:" + fp2Key(F, j2) + ":" + fp2Key(F, j3),
    };
  }
  if (!F.isZero(I6)) {
    const I6_2 = F.sqr(I6);
    const I6_4 = F.sqr(I6_2);
    const I6_5 = F.mul(I6_4, I6);
    const I10_3 = F.mul(F.sqr(I10), I10);
    const j3 = F.div(I6_5, I10_3);
    return {
      kind: "i2i4zero",
      j1: F.ZERO, j2: F.ZERO, j3,
      key: "w:" + fp2Key(F, j3),
    };
  }
  return { kind: "deep", j1: F.ZERO, j2: F.ZERO, j3: F.ZERO, key: "d:0" };
}

export function curveKey(F, f) {
  return absoluteIgusa(F, igusaClebsch(F, f)).key;
}

/* ---- Mobius action on a curve ---- */

export function mobiusPoly(F, f, a, b, c, d) {
  /* Return (c u + d)^6 f((a u + b)/(c u + d)), degree <= 6. */
  const deg = 6;
  let acc = [F.ZERO];
  const linNum = [b, a]; /* a u + b */
  const linDen = [d, c]; /* c u + d */
  for (let k = 0; k <= deg; k++) {
    const fk = k < f.length ? f[k] : F.ZERO;
    if (F.isZero(fk)) continue;
    let term = [fk];
    for (let i = 0; i < k; i++) term = polyMul(F, term, linNum);
    for (let i = 0; i < deg - k; i++) term = polyMul(F, term, linDen);
    acc = polyAdd(F, acc, term);
  }
  return polyTrim(F, acc);
}

function randomMobius(F, rng) {
  for (let t = 0; t < 40; t++) {
    const a = F.f(rng() % F.p, rng() % F.p);
    const b = F.f(rng() % F.p, rng() % F.p);
    const c = F.f(rng() % F.p, rng() % F.p);
    const d = F.f(rng() % F.p, rng() % F.p);
    const det = F.sub(F.mul(a, d), F.mul(b, c));
    if (!F.isZero(det)) return { a, b, c, d };
  }
  return { a: F.ONE, b: F.ZERO, c: F.ZERO, d: F.ONE };
}

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}

/* ---- Elliptic j-invariant ---- */

function ellipticJFromCubic(F, cub) {
  /* cub: c0 + c1 x + c2 x^2 + c3 x^3, possibly degree < 3. */
  let c = cub.slice();
  while (c.length < 4) c.push(F.ZERO);
  const a = c[3], b = c[2], cc = c[1], d = c[0];
  if (F.isZero(a)) return null;
  /* Depress: x = z - b/(3a) */
  const inv3a = F.inv(F.scale(a, 3));
  const shift = F.mul(b, inv3a); /* b/(3a) */
  /* z^3 + A z + B after monic and shift. First monic. */
  const invA = F.inv(a);
  const B1 = F.mul(b, invA);
  const C1 = F.mul(cc, invA);
  const D1 = F.mul(d, invA);
  /* x = z - B1/3 */
  const s = F.div(B1, F.fromInt(3));
  /* (z-s)^3 + B1 (z-s)^2 + C1 (z-s) + D1
   * = z^3 + (C1 - B1^2/3) z + (D1 - C1 s + 2 B1 s^2 / 3? standard:
   * A = C1 - B1^2 / 3
   * B = D1 + (2 B1^3)/27 - (B1 C1)/3
   */
  const B1sq = F.sqr(B1);
  const Acoef = F.sub(C1, F.div(B1sq, F.fromInt(3)));
  const Bcoef = F.add(
    F.sub(D1, F.div(F.mul(B1, C1), F.fromInt(3))),
    F.div(F.mul(F.scale(B1sq, 2), B1), F.fromInt(27)),
  );
  void shift;
  /* j = 1728 * 4 A^3 / (4 A^3 + 27 B^2) */
  const A3 = F.mul(F.sqr(Acoef), Acoef);
  const B2 = F.sqr(Bcoef);
  const disc = F.add(F.scale(A3, 4), F.scale(B2, 27));
  if (F.isZero(disc)) return null;
  const num = F.mul(F.fromInt(1728), F.scale(A3, 4));
  return F.div(num, disc);
}

function jKey(F, j) { return F.key(j); }

function productKey(F, j1, j2) {
  const a = jKey(F, j1), b = jKey(F, j2);
  return a < b ? "e:" + a + "|" + b : "e:" + b + "|" + a;
}

function isSupersingularJ(F, j, cache) {
  const k = F.key(j);
  if (cache.has(k)) return cache.get(k);
  /* Supersingular iff the elliptic curve is supersingular. Use j and
   * Cartier-Manin of a short model, or the Hasse invariant.
   * For y^2 = x^3 + A x + B, supersingular iff the coeff of x^{p-1} in
   * (x^3 + A x + B)^{(p-1)/2} is zero. */
  let A = F.ZERO, B = F.ZERO;
  if (F.isZero(j)) {
    A = F.ZERO; B = F.ONE;
  } else if (F.eq(j, F.fromInt(1728))) {
    A = F.ONE; B = F.ZERO;
  } else {
    /* A = 3 j / (1728 - j), B = 2 j / (1728 - j) up to isomorphism.
     * Standard: y^2 = x^3 + 3 j /(1728-j) x + 2 j /(1728-j). */
    const den = F.sub(F.fromInt(1728), j);
    if (F.isZero(den)) {
      cache.set(k, false);
      return false;
    }
    A = F.div(F.scale(j, 3), den);
    B = F.div(F.scale(j, 2), den);
  }
  const f = [B, A, F.ZERO, F.ONE];
  const h = polyPow(F, f, (F.p - 1) >> 1);
  const hp = F.p - 1;
  const hass = hp < h.length ? h[hp] : F.ZERO;
  const ok = F.isZero(hass);
  cache.set(k, ok);
  return ok;
}

/* ---- Split recovery: make the three quadratics even ---- */

function pairSumProd(F, pair) {
  const p = pair[0], q = pair[1];
  if (p.inf || q.inf) return null;
  return { S: F.add(p.x, q.x), P: F.mul(p.x, q.x) };
}

function solveInvolution(F, pairs) {
  /* Find [a, b; c, -a] swapping each finite pair: a S + b - c P = 0. */
  const eqs = [];
  for (let i = 0; i < 3; i++) {
    const sp = pairSumProd(F, pairs[i]);
    if (!sp) return null;
    eqs.push(sp);
  }
  /* Rows: [S, 1, -P] * [a, b, c]^T = 0 */
  /* Nullspace of 3x3. */
  const M = eqs.map((e) => [e.S, F.ONE, F.neg(e.P)]);
  const ns = nullspace3(F, M);
  if (!ns) return null;
  const a = ns[0], b = ns[1], c = ns[2];
  /* det = -a^2 - b c must be nonzero */
  const det = F.neg(F.add(F.sqr(a), F.mul(b, c)));
  if (F.isZero(det)) return null;
  return { a, b, c, d: F.neg(a) };
}

function nullspace3(F, M) {
  /* Return a nonzero kernel vector of 3x3 M, or null if rank 3. */
  const A = M.map((row) => row.slice());
  const n = 3;
  let rank = 0;
  const pivotCol = [-1, -1, -1];
  const colUsed = [false, false, false];
  for (let col = 0; col < n && rank < n; col++) {
    let piv = -1;
    for (let r = rank; r < n; r++) {
      if (!F.isZero(A[r][col])) { piv = r; break; }
    }
    if (piv < 0) continue;
    const tmp = A[rank]; A[rank] = A[piv]; A[piv] = tmp;
    const inv = F.inv(A[rank][col]);
    for (let c = 0; c < n; c++) A[rank][c] = F.mul(A[rank][c], inv);
    for (let r = 0; r < n; r++) {
      if (r === rank) continue;
      const f = A[r][col];
      if (F.isZero(f)) continue;
      for (let c = 0; c < n; c++) A[r][c] = F.sub(A[r][c], F.mul(f, A[rank][c]));
    }
    pivotCol[rank] = col;
    colUsed[col] = true;
    rank++;
  }
  if (rank === 3) return null;
  /* Free variable: first unused column. */
  let free = -1;
  for (let c = 0; c < n; c++) if (!colUsed[c]) { free = c; break; }
  if (free < 0) return null;
  const v = [F.ZERO, F.ZERO, F.ZERO];
  v[free] = F.ONE;
  for (let r = 0; r < rank; r++) {
    const pc = pivotCol[r];
    v[pc] = F.neg(A[r][free]);
  }
  if (F.isZero(v[0]) && F.isZero(v[1]) && F.isZero(v[2])) return null;
  return v;
}

function fixedPointsInvolution(F, inv) {
  /* iota(x) = (a x + b)/(c x - a). Fixed: c x^2 - 2 a x - b = 0. */
  const A = inv.c;
  const B = F.scale(inv.a, -2);
  const C = F.neg(inv.b);
  if (F.isZero(A)) {
    if (F.isZero(B)) return null;
    return { alpha: F.div(F.neg(C), B), beta: null, betaInf: true };
  }
  const disc = F.sub(F.sqr(B), F.scale(F.mul(A, C), 4));
  const sd = F.sqrt(disc);
  if (!sd) return null;
  const inv2A = F.inv(F.scale(A, 2));
  return {
    alpha: F.mul(F.add(F.neg(B), sd), inv2A),
    beta: F.mul(F.sub(F.neg(B), sd), inv2A),
    betaInf: false,
  };
}

function evenModelFromPairs(F, f, pairs) {
  const inv = solveInvolution(F, pairs);
  if (!inv) return null;
  const fp = fixedPointsInvolution(F, inv);
  if (!fp) return null;
  /* S(x) = (x - alpha) / (x - beta) sends alpha -> 0, beta -> infinity,
   * and conjugates the involution to u -> -u.
   * Inverse: x = (beta u - alpha) / (u - 1) if beta finite?
   * u = (x - alpha)/(x - beta) => x (u - 1) = beta u - alpha? 
   * u (x - beta) = x - alpha => u x - u beta = x - alpha
   * u x - x = u beta - alpha => x (u - 1) = beta u - alpha
   * x = (beta u - alpha) / (u - 1)
   * so a = beta, b = -alpha, c = 1, d = -1.
   */
  let a, b, c, d;
  if (fp.betaInf) {
    /* beta = infinity, alpha finite. u = x - alpha, then shift.
     * After translation the involution fixing alpha and infinity is
     * reflection through alpha: x -> 2 alpha - x, which is u -> -u. */
    a = F.ONE; b = F.neg(fp.alpha); c = F.ZERO; d = F.ONE;
  } else {
    a = fp.beta; b = F.neg(fp.alpha); c = F.ONE; d = F.neg(F.ONE);
  }
  const det = F.sub(F.mul(a, d), F.mul(b, c));
  if (F.isZero(det)) return null;
  const g = mobiusPoly(F, f, a, b, c, d);
  return { poly: g, a, b, c, d };
}

function extractEllipticPair(F, evenPoly) {
  /* evenPoly should have vanishing odd coefficients. Then X = u^2 gives
   * E1: Y^2 = even(X) as a cubic, E2 the reverse cubic. */
  const c = evenPoly.slice();
  while (c.length < 7) c.push(F.ZERO);
  const odd = F.isZero(c[1]) && F.isZero(c[3]) && F.isZero(c[5]);
  if (!odd) return null;
  const cub1 = [c[0], c[2], c[4], c[6]];
  const cub2 = [c[6], c[4], c[2], c[0]];
  const j1 = ellipticJFromCubic(F, cub1);
  const j2 = ellipticJFromCubic(F, cub2);
  if (!j1 || !j2) return null;
  return { j1, j2 };
}

function quadDisc(F, g) {
  const q = asQuad(F, g);
  /* disc = b^2 - 4 a c for a x^2 + b x + c */
  return F.sub(F.sqr(q[1]), F.scale(F.mul(q[2], q[0]), 4));
}

function isSquareQuad(F, g) {
  return F.isZero(quadDisc(F, g)) && polyDeg(F, g) >= 1;
}

function linearRootOfSquare(F, g) {
  /* g is a square of a linear form; return the double root, or inf. */
  const q = asQuad(F, g);
  if (F.isZero(q[2])) {
    if (F.isZero(q[1])) return null;
    return { inf: false, x: F.neg(F.div(q[0], q[1])) };
  }
  const inv2a = F.inv(F.scale(q[2], 2));
  return { inf: false, x: F.neg(F.mul(q[1], inv2a)) };
}

function scaleQuad(F, g, s) {
  const q = asQuad(F, g);
  return [F.mul(q[0], s), F.mul(q[1], s), F.mul(q[2], s)];
}
function addQuad(F, a, b) {
  const A = asQuad(F, a), B = asQuad(F, b);
  return [F.add(A[0], B[0]), F.add(A[1], B[1]), F.add(A[2], B[2])];
}
function indepQuads(F, G1, G2) {
  /* True if G1, G2 are linearly independent as coefficient vectors. */
  const a = asQuad(F, G1), b = asQuad(F, G2);
  const c01 = F.sub(F.mul(a[0], b[1]), F.mul(a[1], b[0]));
  const c02 = F.sub(F.mul(a[0], b[2]), F.mul(a[2], b[0]));
  const c12 = F.sub(F.mul(a[1], b[2]), F.mul(a[2], b[1]));
  return !(F.isZero(c01) && F.isZero(c02) && F.isZero(c12));
}

function findPencilSquares(F, G1, G2, G3) {
  /* When delta = 0 the three quadratics span a pencil. The two singular
   * members of the pencil are squares of linear forms (x - s1), (x - s2). */
  let A = G1, B = G2;
  if (!indepQuads(F, A, B)) {
    B = G3;
    if (!indepQuads(F, A, B)) return null;
  }
  /* disc(s A + t B) = 0. Homogeneous quadratic in (s, t).
   * Sample the affine line A + t B, plus the point B itself. */
  const squares = [];
  function consider(g) {
    if (!isSquareQuad(F, g)) return;
    const r = linearRootOfSquare(F, g);
    if (!r) return;
    for (let i = 0; i < squares.length; i++) {
      if (!squares[i].inf && !r.inf && F.eq(squares[i].x, r.x)) return;
    }
    squares.push(r);
  }
  consider(B);
  const els = F.ELEMENTS;
  for (let i = 0; i < els.length; i++) {
    consider(addQuad(F, A, scaleQuad(F, B, els[i])));
    if (squares.length >= 2) break;
  }
  if (squares.length < 2) return null;
  return { s1: squares[0], s2: squares[1], A, B };
}

function expressInSquares(F, G, s1, s2) {
  /* Solve G = alpha (x - s1)^2 + beta (x - s2)^2. */
  if (s1.inf || s2.inf) return null;
  const U2 = [F.sqr(s1.x), F.scale(s1.x, -2), F.ONE];
  const V2 = [F.sqr(s2.x), F.scale(s2.x, -2), F.ONE];
  const g = asQuad(F, G);
  /* [ U2c  V2c ] [alpha] = [gc]
   * [ U2b  V2b ] [beta ]   [gb]
   * Use the 2x2 minor with the quadratic and linear rows, then check const. */
  const det = F.sub(F.mul(U2[2], V2[1]), F.mul(V2[2], U2[1]));
  let alpha, beta;
  if (!F.isZero(det)) {
    alpha = F.div(F.sub(F.mul(g[2], V2[1]), F.mul(V2[2], g[1])), det);
    beta = F.div(F.sub(F.mul(U2[2], g[1]), F.mul(g[2], U2[1])), det);
  } else {
    const det2 = F.sub(F.mul(U2[2], V2[0]), F.mul(V2[2], U2[0]));
    if (F.isZero(det2)) return null;
    alpha = F.div(F.sub(F.mul(g[2], V2[0]), F.mul(V2[2], g[0])), det2);
    beta = F.div(F.sub(F.mul(U2[2], g[0]), F.mul(g[2], U2[0])), det2);
  }
  const recon = addQuad(F, scaleQuad(F, U2, alpha), scaleQuad(F, V2, beta));
  if (!F.eq(recon[0], g[0]) || !F.eq(recon[1], g[1]) || !F.eq(recon[2], g[2])) return null;
  return { alpha, beta };
}

function splitProduct(F, f, pairs) {
  const G1 = pairPoly(F, pairs[0][0], pairs[0][1]);
  const G2 = pairPoly(F, pairs[1][0], pairs[1][1]);
  const G3 = pairPoly(F, pairs[2][0], pairs[2][1]);
  const found = findPencilSquares(F, G1, G2, G3);
  if (!found) return evenFallback(F, f, pairs);
  const c1 = expressInSquares(F, G1, found.s1, found.s2);
  const c2 = expressInSquares(F, G2, found.s1, found.s2);
  const c3 = expressInSquares(F, G3, found.s1, found.s2);
  if (!c1 || !c2 || !c3) return evenFallback(F, f, pairs);
  /* E1: y^2 = prod (alpha_i x + beta_i)
   * E2: y^2 = prod (alpha_i + beta_i x) */
  let e1 = [F.ONE];
  let e2 = [F.ONE];
  const cs = [c1, c2, c3];
  for (let i = 0; i < 3; i++) {
    e1 = polyMul(F, e1, [cs[i].beta, cs[i].alpha]);
    e2 = polyMul(F, e2, [cs[i].alpha, cs[i].beta]);
  }
  const j1 = ellipticJFromCubic(F, e1);
  const j2 = ellipticJFromCubic(F, e2);
  if (!j1 || !j2) return evenFallback(F, f, pairs);
  return { j1, j2, s1: found.s1.x, s2: found.s2.x };
}

function evenFallback(F, f, pairs) {
  const model = evenModelFromPairs(F, f, pairs);
  if (!model) return null;
  return extractEllipticPair(F, model.poly);
}

/* ---- One Richelot step from a split curve model ---- */

function ensureDegree6Split(F, f) {
  const pts = weierstrassPoints(F, f);
  if (pts.length === 6) return { f, pts };
  /* Move a non-root to infinity's preimage so the model has 6 finite roots. */
  const els = F.ELEMENTS;
  for (let i = 0; i < els.length; i++) {
    const t = els[i];
    if (!F.isZero(polyEval(F, f, t))) {
      /* x = 1/(u) + t sends u=0 to infinity? Use x = t + 1/u:
       * mobius a=t, b=1, c=1, d=0: (t u + 1)/u. */
      const g = mobiusPoly(F, f, t, F.ONE, F.ONE, F.ZERO);
      const pts2 = weierstrassPoints(F, g);
      if (pts2.length === 6 && polyDeg(F, g) === 6) return { f: g, pts: pts2 };
    }
  }
  return { f, pts };
}

export function richelotNeighbors(F, f) {
  const model = ensureDegree6Split(F, f);
  const pts = model.pts;
  const ff = model.f;
  if (pts.length !== 6) {
    return { ok: false, reason: "roots", parts: [], pts };
  }
  const parts = partitions15(pts);
  const out = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const pairs = part.map((ij) => [pts[ij[0]], pts[ij[1]]]);
    const G1 = pairPoly(F, pairs[0][0], pairs[0][1]);
    const G2 = pairPoly(F, pairs[1][0], pairs[1][1]);
    const G3 = pairPoly(F, pairs[2][0], pairs[2][1]);
    const delta = det3(F, G1, G2, G3);
    if (F.isZero(delta)) {
      const prod = splitProduct(F, ff, pairs);
      out.push({
        split: true,
        delta,
        G: [G1, G2, G3],
        product: prod,
      });
    } else {
      const H1 = richelotDual(F, G2, G3, delta);
      const H2 = richelotDual(F, G3, G1, delta);
      const H3 = richelotDual(F, G1, G2, delta);
      let h = polyMul(F, polyMul(F, H1, H2), H3);
      /* The dual formulas produce a scalar; keep the polynomial. */
      h = polyTrim(F, h);
      out.push({
        split: false,
        delta,
        G: [G1, G2, G3],
        H: [H1, H2, H3],
        curve: h,
        smooth: squarefree(F, h) && polyDeg(F, h) >= 5,
      });
    }
  }
  return { ok: true, f: ff, pts, parts: out };
}

/* ---- Graph BFS ---- */

function layoutHash(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildGraph(p) {
  const F = makeFp2(p);
  const ssCache = new Map();
  const seed = chooseSeed(F);

  const jac = []; /* { key, f, inv, abs, pts } */
  const jacIndex = new Map();
  const prod = []; /* { key, j1, j2 } */
  const prodIndex = new Map();

  function addJac(f) {
    const model = ensureDegree6Split(F, f);
    const ff = model.f;
    if (model.pts.length !== 6) return -1;
    if (!isSuperspecial(F, ff) && !isSuperspecial(F, f)) return -1;
    const inv = igusaClebsch(F, ff);
    const abs = absoluteIgusa(F, inv);
    if (abs.kind === "singular") return -1;
    if (jacIndex.has(abs.key)) return jacIndex.get(abs.key);
    const id = jac.length;
    jacIndex.set(abs.key, id);
    jac.push({
      kind: "J",
      key: abs.key,
      f: ff,
      inv, abs,
      pts: model.pts,
    });
    return id;
  }

  function addProd(j1, j2) {
    const key = productKey(F, j1, j2);
    if (prodIndex.has(key)) return prodIndex.get(key);
    const id = prod.length;
    prodIndex.set(key, id);
    prod.push({ kind: "E", key, j1, j2 });
    return id;
  }

  const seedId = addJac(seed);
  if (seedId < 0) throw new Error("seed model failed p=" + p);

  /* Edges stored as undirected unique pairs with multiplicity and split flag.
   * During BFS we record directed Richelot outcomes, then symmetrize. */
  const directed = []; /* { fromJ, toKind, toId, split } */

  let qi = 0;
  const seenFail = [];
  while (qi < jac.length) {
    const node = jac[qi++];
    const nb = richelotNeighbors(F, node.f);
    if (!nb.ok || nb.parts.length !== 15) {
      seenFail.push({ key: node.key, reason: "parts " + (nb.parts && nb.parts.length) });
      continue;
    }
    node.f = nb.f;
    node.pts = nb.pts;
    node.parts = nb.parts.length;
    let splitCount = 0;
    for (let k = 0; k < nb.parts.length; k++) {
      const step = nb.parts[k];
      if (step.split) {
        splitCount++;
        if (!step.product) {
          seenFail.push({ key: node.key, reason: "split-recover" });
          continue;
        }
        const { j1, j2 } = step.product;
        if (!isSupersingularJ(F, j1, ssCache) || !isSupersingularJ(F, j2, ssCache)) {
          seenFail.push({
            key: node.key,
            reason: "not-ss-j " + F.key(j1) + " " + F.key(j2),
          });
        }
        const pid = addProd(j1, j2);
        directed.push({ fromJ: qi - 1, toKind: "E", toId: pid, split: true });
      } else {
        if (!step.smooth) {
          seenFail.push({ key: node.key, reason: "singular-dual" });
          continue;
        }
        const tid = addJac(step.curve);
        if (tid < 0) {
          seenFail.push({ key: node.key, reason: "neighbor-model" });
          continue;
        }
        directed.push({ fromJ: qi - 1, toKind: "J", toId: tid, split: false });
      }
    }
    node.splitCount = splitCount;
  }

  /* Compact vertex list: Jacobians first, then products. */
  const nJ = jac.length;
  const nE = prod.length;
  const n = nJ + nE;
  const verts = [];
  for (let i = 0; i < nJ; i++) {
    verts.push({
      id: i,
      kind: "J",
      key: jac[i].key,
      abs: jac[i].abs,
      splitCount: jac[i].splitCount || 0,
      parts: jac[i].parts || 0,
    });
  }
  for (let i = 0; i < nE; i++) {
    verts.push({
      id: nJ + i,
      kind: "E",
      key: prod[i].key,
      j1: prod[i].j1,
      j2: prod[i].j2,
    });
  }

  function vid(kind, id) { return kind === "J" ? id : nJ + id; }

  const adj = Array.from({ length: n }, () => []);
  const edgeMap = new Map();
  function addUndirected(u, v, split) {
    const a = Math.min(u, v), b = Math.max(u, v);
    const ek = a + "," + b + "," + (split ? 1 : 0);
    if (!edgeMap.has(ek)) {
      edgeMap.set(ek, { u: a, v: b, split: !!split, mult: 0 });
    }
    edgeMap.get(ek).mult++;
    adj[u].push({ to: v, split: !!split });
    if (u !== v) adj[v].push({ to: u, split: !!split });
  }

  for (let i = 0; i < directed.length; i++) {
    const e = directed[i];
    addUndirected(e.fromJ, vid(e.toKind, e.toId), e.split);
  }

  /* Graph distance from the Humbert wall. */
  const distH = new Int32Array(n);
  for (let i = 0; i < n; i++) distH[i] = 9999;
  const q = [];
  for (let i = 0; i < nE; i++) {
    distH[nJ + i] = 0;
    q.push(nJ + i);
  }
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    const du = distH[u];
    const nbrs = adj[u];
    for (let k = 0; k < nbrs.length; k++) {
      const v = nbrs[k].to;
      if (distH[v] > du + 1) {
        distH[v] = du + 1;
        q.push(v);
      }
    }
  }

  const edges = Array.from(edgeMap.values());
  let splitEdges = 0;
  for (let i = 0; i < edges.length; i++) if (edges[i].split) splitEdges++;

  /* 3D layout: products on the Humbert membrane, Jacobians in arches. */
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = verts[i];
    const hsh = layoutHash(v.key);
    const ang = ((hsh % 10000) / 10000) * Math.PI * 2;
    const radJ = 0.28 + ((hsh >>> 8) % 1000) / 1000 * 0.92;
    if (v.kind === "E") {
      const r = 0.35 + ((hsh >>> 4) % 1000) / 1000 * 0.85;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r * 0.92;
      const y = humbertHeight(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    } else {
      const d = Math.min(distH[i], 6);
      const side = ((hsh >>> 3) & 1) ? 1 : -1;
      const x = Math.cos(ang) * radJ * (0.72 + 0.08 * d);
      const z = Math.sin(ang) * radJ * (0.72 + 0.08 * d);
      const membrane = humbertHeight(x, z);
      const lift = 0.22 + 0.20 * d;
      pos[i * 3] = x;
      pos[i * 3 + 1] = membrane + side * lift;
      pos[i * 3 + 2] = z;
    }
  }

  return {
    p, F, n, nJ, nE, verts, edges, adj, distH, pos,
    splitEdges, directed: directed.length, fails: seenFail,
    seedKey: jac[0] ? jac[0].key : "",
  };
}

export function humbertHeight(x, z) {
  /* Schematic hyperbolic saddle used as a 3D embedding of the Humbert locus. */
  return 0.62 * (x * x - z * z) + 0.08 * Math.sin(2.6 * x) * Math.cos(2.2 * z);
}

export function walkInit(g, index) {
  const mass = new Float64Array(g.n);
  const i = ((index % g.n) + g.n) % g.n;
  mass[i] = 1;
  return mass;
}

export function walkStep(g, mass, lazy) {
  const n = g.n;
  const out = new Float64Array(n);
  const L = Math.min(0.95, Math.max(0, lazy));
  const stay = L;
  const go = 1 - L;
  for (let u = 0; u < n; u++) {
    const m = mass[u];
    if (m === 0) continue;
    out[u] += stay * m;
    const nbrs = g.adj[u];
    const deg = nbrs.length;
    if (deg === 0) {
      out[u] += go * m;
      continue;
    }
    const share = (go * m) / deg;
    for (let k = 0; k < deg; k++) out[nbrs[k].to] += share;
  }
  return out;
}

export function massSum(mass) {
  const acc = createKahanAccumulator(0);
  for (let i = 0; i < mass.length; i++) acc.add(mass[i]);
  return acc.value();
}

export function splitMass(g, mass) {
  const acc = createKahanAccumulator(0);
  for (let i = 0; i < g.n; i++) if (g.verts[i].kind === "E") acc.add(mass[i]);
  return acc.value();
}

/* Start vertex of a restored walk: the Top Igusa preset starts at a split. */
export const SPLIT_IMPULSE_VIEW = 4;
export function presetImpulse(g, view) {
  return (view | 0) === SPLIT_IMPULSE_VIEW ? firstProduct(g) : firstJacobian(g);
}

/* Deterministic walk from the preset impulse, as a restored viewer starts. */
export function canonicalWalk(g, lazy, steps, view, initial) {
  const start = presetImpulse(g, view == null ? 0 : view);
  let mass = initial || walkInit(g, start);
  for (let i = 0; i < steps; i++) mass = walkStep(g, mass, lazy);
  return { start, t: steps, massSum: massSum(mass), splitMass: splitMass(g, mass) };
}

export function firstJacobian(g) {
  for (let i = 0; i < g.n; i++) if (g.verts[i].kind === "J") return i;
  return 0;
}
export function firstProduct(g) {
  for (let i = 0; i < g.n; i++) if (g.verts[i].kind === "E") return i;
  return 0;
}

export {
  polyTrim, polyDeg, polyMul, polyEval, squarefree,
  richelotNeighbors as richelotFromCurve,
};
