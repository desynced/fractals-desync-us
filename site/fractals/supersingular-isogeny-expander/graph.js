/* Exact supersingular 2-isogeny graph G_2(F_{p^2}) for p = 11 (mod 12).
 * F_{p^2} = F_p[i] with i^2 = -1. Vertices are supersingular j-invariants.
 * Neighbors come from the classical modular polynomial Phi_2(X, Y).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const PRIMES = [419, 1019, 1787, 2531];

export function expectedVertexCount(p) {
  return Math.floor(p / 12) + 2;
}

/* |Aut(E)| = 6, 4, 2 for j = 0, j = 1728, and generic j. The Phi_2 walk is
 * 3-out-regular, and its stationary law on j-invariants is pi(j) ~ 1/|Aut|. */
export function autOrder(j, p) {
  if (!j || j.b !== 0) return 2;
  if (j.a === 0) return 6;
  const j1728 = ((1728 % p) + p) % p;
  if (j.a === j1728) return 4;
  return 2;
}

export function stationaryDist(g) {
  const pi = new Float64Array(g.n);
  let sum = 0;
  for (let i = 0; i < g.n; i++) {
    const w = 1 / autOrder(g.verts[i].j, g.p);
    pi[i] = w;
    sum += w;
  }
  const inv = 1 / sum;
  for (let i = 0; i < g.n; i++) pi[i] *= inv;
  return pi;
}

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

  return {
    p: P, q: Q,
    f, ZERO, ONE,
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
  const o = new Array(a.length + b.length - 1);
  for (let i = 0; i < o.length; i++) o[i] = F.ZERO;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) o[i + j] = F.add(o[i + j], F.mul(a[i], b[j]));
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
function linearRoot(F, lin) {
  const m = polyMonic(F, lin);
  return F.neg(m[0]);
}
function quadRoots(F, q) {
  const m = polyMonic(F, q);
  const b = m[1];
  const c = m[0];
  const disc = F.sub(F.sqr(b), F.scale(c, 4));
  const sd = F.sqrt(disc);
  if (!sd) return [];
  const inv2 = F.inv(F.fromInt(2));
  return [
    F.mul(F.sub(F.neg(b), sd), inv2),
    F.mul(F.add(F.neg(b), sd), inv2),
  ];
}
function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}
function polyPowMod(F, base, exp, modPoly) {
  let b = polyDivMod(F, base, modPoly).r;
  let acc = [F.ONE];
  let e = exp;
  while (e > 0) {
    if (e & 1) acc = polyDivMod(F, polyMul(F, acc, b), modPoly).r;
    b = polyDivMod(F, polyMul(F, b, b), modPoly).r;
    e = Math.floor(e / 2);
  }
  return acc;
}

function czRoots(F, f, rng) {
  f = polyMonic(F, f);
  const d = polyDeg(F, f);
  if (d <= 0) return [];
  if (d === 1) return [linearRoot(F, f)];
  if (d === 2) return quadRoots(F, f);
  const half = (F.q - 1) >> 1;
  for (let attempt = 0; attempt < 80; attempt++) {
    const a = F.f(rng() % F.p, rng() % F.p);
    const xpA = [a, F.ONE];
    const t = polyPowMod(F, xpA, half, f);
    const g1 = polyGcd(F, f, polySub(F, t, [F.ONE]));
    const dg1 = polyDeg(F, g1);
    if (dg1 > 0 && dg1 < d) {
      const other = polyDivMod(F, f, g1).q;
      return czRoots(F, g1, rng).concat(czRoots(F, other, rng));
    }
    const g2 = polyGcd(F, f, polyAdd(F, t, [F.ONE]));
    const dg2 = polyDeg(F, g2);
    if (dg2 > 0 && dg2 < d) {
      const other = polyDivMod(F, f, g2).q;
      return czRoots(F, g2, rng).concat(czRoots(F, other, rng));
    }
  }
  return [];
}

function cubicEval(F, A, B, C, y) {
  return F.add(F.add(F.mul(F.add(y, A), F.mul(y, y)), F.mul(B, y)), C);
}

/* Fast arithmetic in F[Y] / (Y^3 + A Y^2 + B Y + C). Polys are [c0, c1, c2]. */
function cAdd(F, u, v) { return [F.add(u[0], v[0]), F.add(u[1], v[1]), F.add(u[2], v[2])]; }
function cSub(F, u, v) { return [F.sub(u[0], v[0]), F.sub(u[1], v[1]), F.sub(u[2], v[2])]; }
function cMul(F, u, v, A, B, C) {
  const d0 = F.mul(u[0], v[0]);
  const d1 = F.add(F.mul(u[0], v[1]), F.mul(u[1], v[0]));
  const d2 = F.add(F.add(F.mul(u[0], v[2]), F.mul(u[1], v[1])), F.mul(u[2], v[0]));
  const d3 = F.add(F.mul(u[1], v[2]), F.mul(u[2], v[1]));
  const d4 = F.mul(u[2], v[2]);
  /* Y^3 = -A Y^2 - B Y - C; Y^4 = -A Y^3 - B Y^2 - C Y */
  const e0 = F.sub(d0, F.mul(C, d3));
  const e1 = F.sub(d1, F.mul(B, d3));
  const e2 = F.sub(d2, F.mul(A, d3));
  const Y4_0 = F.mul(C, A);
  const Y4_1 = F.sub(F.mul(B, A), C);
  const Y4_2 = F.sub(F.mul(A, A), B);
  return [
    F.add(e0, F.mul(d4, Y4_0)),
    F.add(e1, F.mul(d4, Y4_1)),
    F.add(e2, F.mul(d4, Y4_2)),
  ];
}
function cPow(F, base, exp, A, B, C) {
  let b = base;
  let acc = [F.ONE, F.ZERO, F.ZERO];
  let e = exp;
  while (e > 0) {
    if (e & 1) acc = cMul(F, acc, b, A, B, C);
    b = cMul(F, b, b, A, B, C);
    e = Math.floor(e / 2);
  }
  return acc;
}
function cEqConst(F, u, k) {
  return F.eq(u[0], k) && F.isZero(u[1]) && F.isZero(u[2]);
}

function cubicGcdDeg(F, A, B, C) {
  /* Euclidean algorithm for gcd(Y^3+A Y^2+B Y+C, 3 Y^2 + 2A Y + B). */
  let r0 = [C, B, A, F.ONE];
  let r1 = [B, F.scale(A, 2), F.fromInt(3)];
  function deg(p) {
    let d = p.length - 1;
    while (d > 0 && F.isZero(p[d])) d--;
    return F.isZero(p[0]) && d === 0 ? -1 : d;
  }
  function modp(a, b) {
    a = a.slice();
    const db = deg(b);
    if (db < 0) return a;
    const inv = F.inv(b[db]);
    for (let k = deg(a) - db; k >= 0; k--) {
      const coef = F.mul(a[k + db] || F.ZERO, inv);
      for (let j = 0; j <= db; j++) a[k + j] = F.sub(a[k + j] || F.ZERO, F.mul(coef, b[j]));
    }
    return a;
  }
  while (deg(r1) >= 0) {
    const r = modp(r0, r1);
    r0 = r1;
    r1 = r;
  }
  return deg(r0);
}

function linearFromQuadFactor(F, fQuad) {
  /* unused helper kept out of the hot path */
  return fQuad;
}

function solveQuadMod(F, b, c) {
  const disc = F.sub(F.sqr(b), F.scale(c, 4));
  const sd = F.sqrt(disc);
  if (!sd) return null;
  const inv2 = F.inv(F.fromInt(2));
  return [
    F.mul(F.sub(F.neg(b), sd), inv2),
    F.mul(F.add(F.neg(b), sd), inv2),
  ];
}

function czCubicRoots(F, A, B, C, rng) {
  const half = (F.q - 1) >> 1;
  for (let attempt = 0; attempt < 48; attempt++) {
    const a = F.f(rng() % F.p, rng() % F.p);
    const t = cPow(F, [a, F.ONE, F.ZERO], half, A, B, C);
    /* gcd(f, t-1) via evaluating? Use resultant-free split:
     * If t-1 is not constant and not a unit multiple of f, it shares a root.
     * Compute gcd of cubic f and quadratic/linear (t-1). */
    const tm1 = [F.sub(t[0], F.ONE), t[1], t[2]];
    const tp1 = [F.add(t[0], F.ONE), t[1], t[2]];
    const roots = splitBy(F, A, B, C, tm1) || splitBy(F, A, B, C, tp1);
    if (roots) return roots;
  }
  return null;
}

function splitBy(F, A, B, C, g) {
  /* If g shares a proper factor with f, recover roots. */
  const gd = F.isZero(g[2]) ? (F.isZero(g[1]) ? (F.isZero(g[0]) ? -1 : 0) : 1) : 2;
  if (gd <= 0) return null;
  /* gcd(f, g) by evaluating candidate roots of g, then verifying. */
  let cands = [];
  if (gd === 1) {
    cands = [F.neg(F.mul(g[0], F.inv(g[1])))];
  } else {
    const inv = F.inv(g[2]);
    const qb = F.mul(g[1], inv);
    const qc = F.mul(g[0], inv);
    const qr = solveQuadMod(F, qb, qc);
    if (!qr) return null;
    cands = qr;
  }
  const found = [];
  for (let i = 0; i < cands.length; i++) {
    if (F.isZero(cubicEval(F, A, B, C, cands[i]))) found.push(cands[i]);
  }
  if (found.length === 0 || found.length === 3) return null;
  if (found.length === 1) {
    const r = found[0];
    /* Deflate (Y-r) and solve the quadratic. */
    /* f = (Y-r)(Y^2 + (A+r) Y + (B + r(A+r))) */
    const A2 = F.add(A, r);
    const B2 = F.add(B, F.mul(r, A2));
    const qr = solveQuadMod(F, A2, B2);
    if (!qr) return null;
    return [r, qr[0], qr[1]];
  }
  if (found.length === 2) {
    const third = F.sub(F.neg(A), F.add(found[0], found[1]));
    return [found[0], found[1], third];
  }
  return null;
}

export function solveCubic(F, A, B, C) {
  /* Y^3 + A Y^2 + B Y + C = 0. Return 3 roots with multiplicity. */
  const rngFast = makeRng((F.p * 10007 + A.a * 97 + A.b * 13 + B.a * 7 + C.a + 19) >>> 0);
  const distinct = czCubicRoots(F, A, B, C, rngFast);
  if (distinct && distinct.length === 3 &&
      F.isZero(cubicEval(F, A, B, C, distinct[0])) &&
      F.isZero(cubicEval(F, A, B, C, distinct[1])) &&
      F.isZero(cubicEval(F, A, B, C, distinct[2])) &&
      !(F.eq(distinct[0], distinct[1]) || F.eq(distinct[0], distinct[2]) || F.eq(distinct[1], distinct[2]))) {
    return distinct;
  }

  const gd = cubicGcdDeg(F, A, B, C);
  let roots = [];
  if (gd >= 2) {
    const r = F.mul(F.neg(A), F.inv(F.fromInt(3)));
    roots = [r, r, r];
  } else if (gd === 1) {
    /* Double root is the unique root of gcd(f, f'). Recover via derivative quadratic. */
    const dfB = F.scale(A, 2);
    const dfC = B;
    /* Solve 3 Y^2 + 2A Y + B = 0, pick the root that also roots f. */
    const inv3 = F.inv(F.fromInt(3));
    const qb = F.mul(dfB, inv3);
    const qc = F.mul(dfC, inv3);
    const qr = solveQuadMod(F, qb, qc) || [];
    let r = null;
    for (let i = 0; i < qr.length; i++) {
      if (F.isZero(cubicEval(F, A, B, C, qr[i]))) { r = qr[i]; break; }
    }
    if (!r) {
      /* Fallback: Euclidean linear gcd. */
      const f = [C, B, A, F.ONE];
      const df = [B, F.scale(A, 2), F.fromInt(3)];
      const g = polyGcd(F, f, df);
      r = linearRoot(F, g);
    }
    const A2 = F.add(A, r);
    const B2 = F.add(B, F.mul(r, A2));
    /* After removing (Y-r)^2, remaining root is -A - 2r. */
    const s = F.sub(F.neg(A), F.scale(r, 2));
    roots = [r, r, s];
    void B2;
  } else {
    const rng = makeRng((F.p * 10007 + A.a * 97 + A.b * 13 + B.a * 7 + C.a + 19) >>> 0);
    roots = czCubicRoots(F, A, B, C, rng) || [];
  }

  if (roots.length !== 3 || roots.some((r) => !F.isZero(cubicEval(F, A, B, C, r)))) {
    throw new Error("cubic solve failed over F_p2");
  }
  return roots;
}

export function phi2Neighbors(F, j) {
  const j2 = F.sqr(j);
  const j3 = F.mul(j2, j);
  const A = F.add(F.sub(F.mul(F.fromInt(1488), j), j2), F.neg(F.fromInt(162000)));
  const B = F.add(F.add(F.mul(F.fromInt(1488), j2), F.mul(F.fromInt(40773375), j)), F.fromInt(8748000000));
  const C = F.sub(
    F.add(F.sub(j3, F.mul(F.fromInt(162000), j2)), F.mul(F.fromInt(8748000000), j)),
    F.fromInt(157464000000000)
  );
  return solveCubic(F, A, B, C);
}

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function buildGraph(p) {
  const t0 = nowMs();
  const F = makeFp2(p);
  const j1728 = F.fromInt(1728);
  const j0 = F.fromInt(0);
  const verts = [];
  const index = new Map();

  function vid(j) {
    const k = F.key(j);
    if (index.has(k)) return index.get(k);
    const id = verts.length;
    verts.push({
      id, j,
      re: j.a, im: j.b,
      spine: j.b === 0,
      conj: -1,
      neighbors: [-1, -1, -1],
      loop: false,
      loopCount: 0,
      multi: 1,
    });
    index.set(k, id);
    return id;
  }

  vid(j1728);
  const queue = [0];
  const queued = new Set([0]);
  for (let qh = 0; qh < queue.length; qh++) {
    const u = queue[qh];
    const nbrs = phi2Neighbors(F, verts[u].j);
    for (let k = 0; k < 3; k++) {
      const id = vid(nbrs[k]);
      verts[u].neighbors[k] = id;
      if (!queued.has(id)) {
        queued.add(id);
        queue.push(id);
      }
    }
  }

  for (let u = 0; u < verts.length; u++) {
    const jc = F.conj(verts[u].j);
    const cid = index.get(F.key(jc));
    verts[u].conj = cid == null ? u : cid;
  }

  for (let u = 0; u < verts.length; u++) {
    const nb = verts[u].neighbors;
    let loops = 0;
    const counts = new Map();
    for (let k = 0; k < 3; k++) {
      if (nb[k] === u) loops++;
      counts.set(nb[k], (counts.get(nb[k]) || 0) + 1);
    }
    verts[u].loop = loops > 0;
    verts[u].loopCount = loops;
    let maxM = 1;
    counts.forEach((c) => { if (c > maxM) maxM = c; });
    verts[u].multi = maxM;
  }

  const edges = [];
  const seen = new Set();
  for (let u = 0; u < verts.length; u++) {
    const counts = new Map();
    for (let k = 0; k < 3; k++) {
      const w = verts[u].neighbors[k];
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    counts.forEach((mult, w) => {
      if (w < u) return;
      const key = u + ":" + w;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({ u, w, mult, loop: u === w });
    });
  }

  const spine = [];
  for (let u = 0; u < verts.length; u++) if (verts[u].spine) spine.push(u);

  const layout = layoutGraph(verts, edges, spine);
  const graph = {
    p, F, verts, edges, spine,
    n: verts.length,
    j1728: index.get(F.key(j1728)),
    j0: index.has(F.key(j0)) ? index.get(F.key(j0)) : -1,
    layout,
    buildMs: nowMs() - t0,
  };
  graph.pi = stationaryDist(graph);
  return graph;
}

function layoutGraph(verts, edges, spine) {
  const n = verts.length;
  const pos = new Float32Array(n * 3);

  const Aapply = (x, y) => {
    for (let i = 0; i < n; i++) y[i] = 0;
    for (let u = 0; u < n; u++) {
      const nb = verts[u].neighbors;
      y[u] = x[nb[0]] + x[nb[1]] + x[nb[2]];
    }
  };
  function powerMode(deflate) {
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin((i + 1) * 1.713) + 0.31 * Math.cos((i + 3) * 0.917);
    for (let it = 0; it < 36; it++) {
      Aapply(x, y);
      let mean = 0;
      for (let i = 0; i < n; i++) mean += y[i];
      mean /= n;
      for (let i = 0; i < n; i++) y[i] -= mean;
      for (let d = 0; d < deflate.length; d++) {
        const m = deflate[d];
        let dot = 0;
        for (let i = 0; i < n; i++) dot += y[i] * m[i];
        for (let i = 0; i < n; i++) y[i] -= dot * m[i];
      }
      let nrm = 0;
      for (let i = 0; i < n; i++) nrm += y[i] * y[i];
      nrm = Math.sqrt(nrm) || 1;
      for (let i = 0; i < n; i++) x[i] = y[i] / nrm;
    }
    return x;
  }
  const mode1 = powerMode([]);
  const mode2 = powerMode([mode1]);
  const mode3 = powerMode([mode1, mode2]);

  const spineSorted = spine.slice().sort((a, b) => mode1[a] - mode1[b] || verts[a].re - verts[b].re);
  const spineSet = new Set(spine);
  for (let s = 0; s < spineSorted.length; s++) {
    const u = spineSorted[s];
    const t = spineSorted.length === 1 ? 0 : (s / (spineSorted.length - 1)) * 2 - 1;
    pos[u * 3] = 0;
    pos[u * 3 + 1] = t * 1.15;
    pos[u * 3 + 2] = 0.06 * Math.sin(s * 0.85);
  }

  const placed = new Set(spine);
  for (let u = 0; u < n; u++) {
    if (placed.has(u)) continue;
    const v = verts[u].conj;
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const rad = 0.62 + 0.48 * (0.5 + 0.5 * mode2[a]);
    const y = 0.95 * mode1[a];
    const z = 0.85 * mode3[a];
    const x = rad * (0.55 + 0.45 * Math.abs(mode2[a]));
    pos[a * 3] = x;
    pos[a * 3 + 1] = y;
    pos[a * 3 + 2] = z;
    if (b !== a) {
      pos[b * 3] = -x;
      pos[b * 3 + 1] = y;
      pos[b * 3 + 2] = z;
      placed.add(b);
    }
    placed.add(a);
  }

  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const vz = new Float32Array(n);
  const iters = n > 160 ? 16 : 22;
  for (let it = 0; it < iters; it++) {
    vx.fill(0); vy.fill(0); vz.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i * 3] - pos[j * 3];
        let dy = pos[i * 3 + 1] - pos[j * 3 + 1];
        let dz = pos[i * 3 + 2] - pos[j * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz + 1e-4;
        const inv = 0.016 / d2;
        dx *= inv; dy *= inv; dz *= inv;
        vx[i] += dx; vy[i] += dy; vz[i] += dz;
        vx[j] -= dx; vy[j] -= dy; vz[j] -= dz;
      }
    }
    for (let e = 0; e < edges.length; e++) {
      const edge = edges[e];
      if (edge.loop) continue;
      const i = edge.u, j = edge.w;
      let dx = pos[j * 3] - pos[i * 3];
      let dy = pos[j * 3 + 1] - pos[i * 3 + 1];
      let dz = pos[j * 3 + 2] - pos[i * 3 + 2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const rest = 0.40;
      const f = 0.09 * (dist - rest) * edge.mult;
      dx = dx / dist * f; dy = dy / dist * f; dz = dz / dist * f;
      vx[i] += dx; vy[i] += dy; vz[i] += dz;
      vx[j] -= dx; vy[j] -= dy; vz[j] -= dz;
    }
    const cool = 0.52 * (1 - it / iters) + 0.08;
    for (let i = 0; i < n; i++) {
      if (spineSet.has(i)) {
        pos[i * 3] = 0;
        pos[i * 3 + 1] += vy[i] * cool;
        pos[i * 3 + 2] += vz[i] * cool * 0.35;
      } else {
        pos[i * 3] += vx[i] * cool;
        pos[i * 3 + 1] += vy[i] * cool;
        pos[i * 3 + 2] += vz[i] * cool;
      }
    }
    for (let i = 0; i < n; i++) {
      const c = verts[i].conj;
      if (c > i) {
        const x = 0.5 * (Math.abs(pos[i * 3]) + Math.abs(pos[c * 3]));
        const y = 0.5 * (pos[i * 3 + 1] + pos[c * 3 + 1]);
        const z = 0.5 * (pos[i * 3 + 2] + pos[c * 3 + 2]);
        const sign = pos[i * 3] >= pos[c * 3] ? 1 : -1;
        pos[i * 3] = sign * Math.max(x, 0.08);
        pos[c * 3] = -sign * Math.max(x, 0.08);
        pos[i * 3 + 1] = y;
        pos[c * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        pos[c * 3 + 2] = z;
      }
    }
  }

  let cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
  cy /= n; cz /= n;
  let maxR = 1e-6;
  for (let i = 0; i < n; i++) {
    pos[i * 3 + 1] -= cy;
    pos[i * 3 + 2] -= cz;
    if (spineSet.has(i)) pos[i * 3] = 0;
    const r = Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (r > maxR) maxR = r;
  }
  const s = 1.62 / maxR;
  for (let i = 0; i < n * 3; i++) pos[i] *= s;
  for (const u of spine) pos[u * 3] = 0;
  return pos;
}

export function verifyGraph(g) {
  const { p, n, verts, spine } = g;
  const expect = expectedVertexCount(p);
  const errors = [];
  if (n !== expect) errors.push("vertex count " + n + " != " + expect);
  for (let u = 0; u < n; u++) {
    const nb = verts[u].neighbors;
    if (nb[0] < 0 || nb[1] < 0 || nb[2] < 0) errors.push("unfilled neighbors at " + u);
    if (nb.length !== 3) errors.push("degree != 3 at " + u);
    for (let k = 0; k < 3; k++) {
      const w = nb[k];
      if (w < 0 || w >= n) errors.push("neighbor oob at " + u);
      else if (!verts[w].neighbors.includes(u)) errors.push("missing dual edge " + u + "-" + w);
    }
  }
  if (spine.length <= 0) errors.push("empty F_p spine");
  if (g.j1728 < 0) errors.push("missing j=1728");
  if (g.j0 < 0) errors.push("missing j=0");
  return { ok: errors.length === 0, errors, n, expect, spine: spine.length };
}

export function incomingSlots(g) {
  const slots = Array.from({ length: g.n }, () => []);
  for (let u = 0; u < g.n; u++) {
    const nb = g.verts[u].neighbors;
    slots[nb[0]].push(u);
    slots[nb[1]].push(u);
    slots[nb[2]].push(u);
  }
  return slots;
}

export function walkStep(v, incoming, lazy, tmp) {
  const n = v.length;
  const L = lazy == null ? 0.18 : lazy;
  const out = tmp || new Float64Array(n);
  for (let u = 0; u < n; u++) {
    let sum = 0;
    const inn = incoming[u];
    for (let k = 0; k < inn.length; k++) sum += v[inn[k]];
    out[u] = (1 - L) * (sum / 3) + L * v[u];
  }
  return out;
}

export function totalVariation(v, pi) {
  const n = v.length;
  let s = 0;
  if (pi && pi.length === n) {
    for (let i = 0; i < n; i++) s += Math.abs(v[i] - pi[i]);
  } else {
    const u = 1 / n;
    for (let i = 0; i < n; i++) s += Math.abs(v[i] - u);
  }
  return 0.5 * s;
}

export function makeWalk(g, lazy) {
  const n = g.n;
  const v = new Float64Array(n);
  const tmp = new Float64Array(n);
  const incoming = incomingSlots(g);
  const pi = g.pi || stationaryDist(g);
  let t = 0;
  function tv() { return totalVariation(v, pi); }
  function drop(idx) {
    v.fill(0);
    v[idx | 0] = 1;
    t = 0;
  }
  function step() {
    walkStep(v, incoming, lazy, tmp);
    v.set(tmp);
    t += 1;
  }
  drop(g.j1728);
  return { v, tv, drop, step, t: () => t, n };
}

export function mixingReport(g, lazy, maxSteps) {
  const w = makeWalk(g, lazy);
  const start = w.tv();
  const series = [start];
  let mono = true;
  for (let i = 0; i < maxSteps; i++) {
    w.step();
    const tv = w.tv();
    if (tv > series[series.length - 1] + 1e-10) mono = false;
    series.push(tv);
  }
  let hit = -1;
  for (let i = 0; i < series.length; i++) {
    if (series[i] < 0.05) { hit = i; break; }
  }
  return { start, series, mono, hit, end: series[series.length - 1] };
}

export const LAB_BUILD = "v1.5.1 / ?v=56";

/* Deterministic CPU walk samples: exactly one row per iteration t = 0..k. */
export function walkSeries(g, lazy, impulse, steps) {
  const incoming = incomingSlots(g);
  const pi = g.pi || stationaryDist(g);
  const v = new Float64Array(g.n);
  const tmp = new Float64Array(g.n);
  let id = impulse == null ? g.j1728 : (impulse | 0);
  if (id < 0 || id >= g.n) id = g.j1728;
  v[id] = 1;
  const rows = [{ t: 0, TV: totalVariation(v, pi) }];
  const k = Math.max(0, steps | 0);
  const L = lazy == null ? 0.18 : lazy;
  for (let t = 1; t <= k; t++) {
    walkStep(v, incoming, L, tmp);
    v.set(tmp);
    rows.push({ t: t, TV: totalVariation(v, pi) });
  }
  return rows;
}

export function isogenyCsvFromRows(rows, meta) {
  const m = meta || {};
  const ver = m.version || LAB_BUILD;
  const lines = [
    "# Entry 09 supersingular isogeny expander",
    "# TV(t) uses the automorphism-weighted stationary distribution pi",
    "# pi(j) proportional to 1/|Aut(E_j)|; |Aut|=6 at j=0, 4 at j=1728, 2 otherwise",
    "# TV(t) = 0.5 * sum_v |mu_t(v) - pi(v)|",
    "# p " + (m.p == null ? "" : m.p),
    "# vertices " + (m.n == null ? "" : m.n),
    "# lazy " + (m.lazy == null ? "" : m.lazy),
    "# impulse " + (m.impulse == null ? "" : m.impulse),
    "# version " + ver,
    "t,TV",
  ];
  const src = rows || [];
  for (let i = 0; i < src.length; i++) {
    lines.push(src[i].t + "," + src[i].TV);
  }
  return lines.join("\n") + "\n";
}

export function isogenyWalkCsv(opts) {
  const o = opts || {};
  const g = o.graph || buildGraph(o.p);
  const lazy = o.lazy == null ? 0.18 : o.lazy;
  const impulse = o.impulse == null ? g.j1728 : o.impulse;
  const rows = o.rows || walkSeries(g, lazy, impulse, o.steps == null ? 0 : o.steps);
  return isogenyCsvFromRows(rows, {
    p: g.p,
    n: g.n,
    lazy: lazy,
    impulse: impulse,
    version: o.version,
  });
}
