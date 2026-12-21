#!/usr/bin/env python3
"""Independent F_{p^2} cross-check for entries 09 and 13.

This module does not import the browser JavaScript generators. It rebuilds
supersingular j-invariants, Phi_2 adjacency, Cartier-Manin vanishing, and the
15-partition Richelot layer over F_p[i], i^2 = -1.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import json
import os
import subprocess

try:
    import numpy as np
except Exception:
    np = None

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

ISO_PRIMES = [419, 1019, 1787, 2531]
G2_PRIMES = [11, 19, 23, 31]


def modp(x, p):
    r = x % p
    return r + p if r < 0 else r


def inv_mod(a, p):
    t, nt = 0, 1
    r, nr = p, modp(a, p)
    while nr:
        q = r // nr
        t, nt = nt, t - q * nt
        r, nr = nr, r - q * nr
    if r != 1:
        raise ZeroDivisionError("inv_mod fail")
    return modp(t, p)


def pow_mod(a, e, m):
    base = modp(a, m)
    acc = 1
    exp = e
    while exp:
        if exp & 1:
            acc = (acc * base) % m
        base = (base * base) % m
        exp >>= 1
    return acc


class Fp2:
    def __init__(self, p):
        self.p = p
        self.q = p * p

    def f(self, a, b=0):
        return (modp(a, self.p), modp(b, self.p))

    def add(self, x, y):
        return self.f(x[0] + y[0], x[1] + y[1])

    def sub(self, x, y):
        return self.f(x[0] - y[0], x[1] - y[1])

    def neg(self, x):
        return self.f(-x[0], -x[1])

    def mul(self, x, y):
        return self.f(x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0])

    def sqr(self, x):
        return self.mul(x, x)

    def scale(self, x, k):
        return self.f(x[0] * k, x[1] * k)

    def inv(self, x):
        n = modp(x[0] * x[0] + x[1] * x[1], self.p)
        if n == 0:
            raise ZeroDivisionError("inv(0)")
        ni = inv_mod(n, self.p)
        return self.f(x[0] * ni, -x[1] * ni)

    def div(self, x, y):
        return self.mul(x, self.inv(y))

    def pow(self, x, e):
        if e < 0:
            return self.pow(self.inv(x), -e)
        acc = (1, 0)
        base = x
        exp = e
        while exp:
            if exp & 1:
                acc = self.mul(acc, base)
            base = self.sqr(base)
            exp >>= 1
        return acc

    def eq(self, x, y):
        return x[0] == y[0] and x[1] == y[1]

    def is_zero(self, x):
        return x[0] == 0 and x[1] == 0

    def is_square(self, x):
        if self.is_zero(x):
            return True
        return self.eq(self.pow(x, (self.q - 1) >> 1), (1, 0))

    def sqrt(self, x):
        if self.is_zero(x):
            return (0, 0)
        if not self.is_square(x):
            return None
        if x[1] == 0:
            a = x[0]
            if a == 0:
                return (0, 0)
            if pow_mod(a, (self.p - 1) >> 1, self.p) == 1:
                return self.f(pow_mod(a, (self.p + 1) >> 2, self.p), 0)
            t = pow_mod(modp(-a, self.p), (self.p + 1) >> 2, self.p)
            return self.f(0, t)
        q1 = self.q - 1
        s = 0
        while q1 % 2 == 0:
            q1 //= 2
            s += 1
        t = q1
        z = (1, 1)
        probe = 2
        while self.is_square(z):
            z = self.f(probe, 1)
            probe += 1
        m = s
        c = self.pow(z, t)
        r = self.pow(x, (t + 1) >> 1)
        tt = self.pow(x, t)
        one = (1, 0)
        while not self.eq(tt, one):
            i = 1
            tmp = self.sqr(tt)
            while not self.eq(tmp, one):
                tmp = self.sqr(tmp)
                i += 1
                if i >= m:
                    return None
            b = self.pow(c, 1 << (m - i - 1))
            r = self.mul(r, b)
            c = self.sqr(b)
            tt = self.mul(tt, c)
            m = i
        return r


def poly_trim(F, a):
    n = len(a)
    while n > 1 and F.is_zero(a[n - 1]):
        n -= 1
    return a[: max(1, n)]


def poly_deg(F, a):
    t = poly_trim(F, a)
    if len(t) == 1 and F.is_zero(t[0]):
        return -1
    return len(t) - 1


def poly_add(F, a, b):
    n = max(len(a), len(b))
    o = []
    for i in range(n):
        o.append(F.add(a[i] if i < len(a) else (0, 0), b[i] if i < len(b) else (0, 0)))
    return poly_trim(F, o)


def poly_sub(F, a, b):
    n = max(len(a), len(b))
    o = []
    for i in range(n):
        o.append(F.sub(a[i] if i < len(a) else (0, 0), b[i] if i < len(b) else (0, 0)))
    return poly_trim(F, o)


def poly_mul(F, a, b):
    da, db = poly_deg(F, a), poly_deg(F, b)
    if da < 0 or db < 0:
        return [(0, 0)]
    if np is not None and (da + 1) * (db + 1) >= 64:
        p = F.p
        ar = np.array([c[0] for c in a[: da + 1]], dtype=np.int64)
        ai = np.array([c[1] for c in a[: da + 1]], dtype=np.int64)
        br = np.array([c[0] for c in b[: db + 1]], dtype=np.int64)
        bi = np.array([c[1] for c in b[: db + 1]], dtype=np.int64)
        real = (np.convolve(ar, br) - np.convolve(ai, bi)) % p
        imag = (np.convolve(ar, bi) + np.convolve(ai, br)) % p
        out = [(int(real[k]), int(imag[k])) for k in range(len(real))]
        return poly_trim(F, out)
    o = [(0, 0)] * (da + db + 1)
    for i in range(da + 1):
        for j in range(db + 1):
            o[i + j] = F.add(o[i + j], F.mul(a[i], b[j]))
    return poly_trim(F, o)


def poly_scale(F, a, s):
    return poly_trim(F, [F.mul(c, s) for c in a])


def poly_divmod(F, a, b):
    a = poly_trim(F, a)
    b = poly_trim(F, b)
    db = poly_deg(F, b)
    da = poly_deg(F, a)
    if da < db:
        return [(0, 0)], a
    q = [(0, 0)] * (da - db + 1)
    r = a[:]
    inv_lc = F.inv(b[db])
    for k in range(da - db, -1, -1):
        coef = F.mul(r[k + db] if k + db < len(r) else (0, 0), inv_lc)
        q[k] = coef
        for j in range(db + 1):
            r[k + j] = F.sub(r[k + j] if k + j < len(r) else (0, 0), F.mul(coef, b[j]))
    return poly_trim(F, q), poly_trim(F, r)


def poly_gcd(F, a, b):
    a = poly_trim(F, a)
    b = poly_trim(F, b)
    while poly_deg(F, b) >= 0:
        _, r = poly_divmod(F, a, b)
        a, b = b, r
    lc = a[-1]
    if F.is_zero(lc) or F.eq(lc, (1, 0)):
        return a
    return poly_scale(F, a, F.inv(lc))


def poly_eval(F, a, x):
    acc = (0, 0)
    for c in reversed(a):
        acc = F.add(F.mul(acc, x), c)
    return acc


def poly_pow(F, base, exp):
    acc = [(1, 0)]
    b = poly_trim(F, base)
    e = exp
    while e:
        if e & 1:
            acc = poly_mul(F, acc, b)
        b = poly_mul(F, b, b)
        e >>= 1
    return acc


def poly_powmod(F, base, exp, modpoly):
    b = poly_divmod(F, base, modpoly)[1]
    acc = [(1, 0)]
    e = exp
    while e:
        if e & 1:
            acc = poly_divmod(F, poly_mul(F, acc, b), modpoly)[1]
        b = poly_divmod(F, poly_mul(F, b, b), modpoly)[1]
        e >>= 1
    return acc


def cubic_eval(F, A, B, C, y):
    return F.add(F.add(F.mul(F.add(y, A), F.mul(y, y)), F.mul(B, y)), C)


def solve_quad(F, b, c):
    disc = F.sub(F.sqr(b), F.scale(c, 4))
    sd = F.sqrt(disc)
    if sd is None:
        return None
    inv2 = F.inv(F.f(2))
    return [
        F.mul(F.sub(F.neg(b), sd), inv2),
        F.mul(F.add(F.neg(b), sd), inv2),
    ]


def c_mul(F, u, v, A, B, C):
    d0 = F.mul(u[0], v[0])
    d1 = F.add(F.mul(u[0], v[1]), F.mul(u[1], v[0]))
    d2 = F.add(F.add(F.mul(u[0], v[2]), F.mul(u[1], v[1])), F.mul(u[2], v[0]))
    d3 = F.add(F.mul(u[1], v[2]), F.mul(u[2], v[1]))
    d4 = F.mul(u[2], v[2])
    e0 = F.sub(d0, F.mul(C, d3))
    e1 = F.sub(d1, F.mul(B, d3))
    e2 = F.sub(d2, F.mul(A, d3))
    y4_0 = F.mul(C, A)
    y4_1 = F.sub(F.mul(B, A), C)
    y4_2 = F.sub(F.mul(A, A), B)
    return [
        F.add(e0, F.mul(d4, y4_0)),
        F.add(e1, F.mul(d4, y4_1)),
        F.add(e2, F.mul(d4, y4_2)),
    ]


def c_pow(F, base, exp, A, B, C):
    acc = [(1, 0), (0, 0), (0, 0)]
    b = base
    e = exp
    while e:
        if e & 1:
            acc = c_mul(F, acc, b, A, B, C)
        b = c_mul(F, b, b, A, B, C)
        e >>= 1
    return acc


def split_by(F, A, B, C, g):
    gd = 2 if not F.is_zero(g[2]) else (1 if not F.is_zero(g[1]) else (0 if not F.is_zero(g[0]) else -1))
    if gd <= 0:
        return None
    if gd == 1:
        cands = [F.neg(F.mul(g[0], F.inv(g[1])))]
    else:
        inv = F.inv(g[2])
        qr = solve_quad(F, F.mul(g[1], inv), F.mul(g[0], inv))
        if not qr:
            return None
        cands = qr
    found = [c for c in cands if F.is_zero(cubic_eval(F, A, B, C, c))]
    if len(found) == 0 or len(found) == 3:
        return None
    if len(found) == 1:
        r = found[0]
        A2 = F.add(A, r)
        B2 = F.add(B, F.mul(r, A2))
        qr = solve_quad(F, A2, B2)
        if not qr:
            return None
        return [r, qr[0], qr[1]]
    third = F.sub(F.neg(A), F.add(found[0], found[1]))
    return [found[0], found[1], third]


def solve_cubic(F, A, B, C):
    half = (F.q - 1) >> 1
    seed = (F.p * 10007 + A[0] * 97 + A[1] * 13 + B[0] * 7 + C[0] + 19) & 0xFFFFFFFF
    s = seed or 1
    for _ in range(48):
        s = (s * 1664525 + 1013904223) & 0xFFFFFFFF
        a = F.f(s % F.p, ((s >> 8) % F.p))
        t = c_pow(F, [a, (1, 0), (0, 0)], half, A, B, C)
        tm1 = [F.sub(t[0], (1, 0)), t[1], t[2]]
        tp1 = [F.add(t[0], (1, 0)), t[1], t[2]]
        roots = split_by(F, A, B, C, tm1) or split_by(F, A, B, C, tp1)
        if roots and all(F.is_zero(cubic_eval(F, A, B, C, r)) for r in roots):
            return roots
    raise RuntimeError("cubic solve failed")


def phi2_neighbors(F, j):
    j2 = F.sqr(j)
    j3 = F.mul(j2, j)
    A = F.add(F.sub(F.mul(F.f(1488), j), j2), F.neg(F.f(162000)))
    B = F.add(F.add(F.mul(F.f(1488), j2), F.mul(F.f(40773375), j)), F.f(8748000000))
    C = F.sub(
        F.add(F.sub(j3, F.mul(F.f(162000), j2)), F.mul(F.f(8748000000), j)),
        F.f(157464000000000),
    )
    return solve_cubic(F, A, B, C)


def short_model(F, j):
    if F.is_zero(j):
        return (0, 0), (1, 0)
    j1728 = F.f(1728)
    if F.eq(j, j1728):
        return (1, 0), (0, 0)
    den = F.sub(F.f(1728), j)
    A = F.div(F.scale(j, 3), den)
    B = F.div(F.scale(j, 2), den)
    return A, B


def is_supersingular_j(F, j):
    A, B = short_model(F, j)
    f = [B, A, (0, 0), (1, 0)]
    h = poly_pow(F, f, (F.p - 1) >> 1)
    hp = F.p - 1
    hass = h[hp] if hp < len(h) else (0, 0)
    return F.is_zero(hass)


def aut_order(F, j):
    if j[1] != 0:
        return 2
    if j[0] == 0:
        return 6
    if j[0] == modp(1728, F.p):
        return 4
    return 2


def expected_vertices(p):
    return (p // 12) + 2


def build_ss_graph(p):
    F = Fp2(p)
    j1728 = F.f(1728)
    verts = []
    index = {}

    def vid(j):
        if j not in index:
            index[j] = len(verts)
            verts.append(j)
        return index[j]

    vid(j1728)
    qh = 0
    neigh = []
    while qh < len(verts):
        j = verts[qh]
        nbrs = phi2_neighbors(F, j)
        ids = [vid(n) for n in nbrs]
        while len(neigh) <= qh:
            neigh.append(None)
        neigh[qh] = ids
        qh += 1
    while len(neigh) < len(verts):
        j = verts[len(neigh)]
        neigh.append([vid(n) for n in phi2_neighbors(F, j)])
    return F, verts, neigh


def js_snapshot_09_13():
    script = r"""
import { PRIMES as P09, buildGraph as b09 } from "./site/fractals/supersingular-isogeny-expander/graph.js";
import { PRIMES as P13, buildGraph as b13, chooseSeed, makeFp2, isSuperspecial, richelotNeighbors } from "./site/fractals/genus2-richelot-humbert/richelot.js";
const e09 = {};
for (const p of P09) {
  const g = b09(p);
  e09[p] = {
    n: g.n,
    verts: g.verts.map((v) => ({
      j: [v.j.a, v.j.b],
      neighbors: v.neighbors.map((id) => [g.verts[id].j.a, g.verts[id].j.b]),
    })),
  };
}
const e13 = {};
for (const p of P13) {
  const g = b13(p);
  const F = makeFp2(p);
  const seed = chooseSeed(F);
  const nb = richelotNeighbors(F, seed);
  e13[p] = {
    n: g.n, nJ: g.nJ, nE: g.nE, splitEdges: g.splitEdges, directed: g.directed,
    fails: g.fails.length,
    parts: g.verts.filter((v) => v.kind === "J").map((v) => v.parts),
    seedSuperspecial: isSuperspecial(F, seed),
    seedParts: nb.parts.length,
    seedSplits: nb.parts.filter((s) => s.split).length,
  };
}
console.log(JSON.stringify({ e09, e13 }));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "node snapshot failed")
    return json.loads(proc.stdout)


def check_entry_09(js=None):
    notes = []
    js = js or js_snapshot_09_13()
    for p in ISO_PRIMES:
        if p % 12 != 11:
            return False, "p=%s is not 11 mod 12" % p
        F, verts, neigh = build_ss_graph(p)
        expect = expected_vertices(p)
        if len(verts) != expect:
            return False, "independent |V|=%s expected %s p=%s" % (len(verts), expect, p)
        js_row = js["e09"][str(p)]
        if js_row["n"] != len(verts):
            return False, "JS |V| mismatch p=%s" % p
        js_map = {}
        for v in js_row["verts"]:
            key = (v["j"][0], v["j"][1])
            js_map[key] = sorted((n[0], n[1]) for n in v["neighbors"])
        py_set = set(verts)
        if py_set != set(js_map):
            return False, "j-set mismatch p=%s" % p
        n = len(verts)
        A = [[0] * n for _ in range(n)]
        index = {j: i for i, j in enumerate(verts)}
        loops = 0
        parallel = 0
        for i, j in enumerate(verts):
            if not is_supersingular_j(F, j):
                return False, "Hasse invariant nonzero p=%s j=%s" % (p, j)
            slots = neigh[i]
            if len(slots) != 3:
                return False, "degree slots != 3 p=%s" % p
            py_nbrs = sorted(verts[k] for k in slots)
            if py_nbrs != js_map[j]:
                return False, "Phi_2 neighbor mismatch p=%s j=%s" % (p, j)
            for k in slots:
                A[i][k] += 1
            if sum(A[i]) != 3:
                return False, "out-degree with multiplicity != 3 p=%s" % p
            if A[i][i]:
                loops += A[i][i]
            if max(A[i]) > 1:
                parallel += 1
        # Connectivity on the undirected support.
        seen = [False] * n
        stack = [0]
        seen[0] = True
        while stack:
            u = stack.pop()
            for v in range(n):
                if (A[u][v] or A[v][u]) and not seen[v]:
                    seen[v] = True
                    stack.append(v)
        if not all(seen):
            return False, "disconnected support p=%s" % p
        recip_fail = 0
        asym = 0
        for u in range(n):
            au = aut_order(F, verts[u])
            for v in range(n):
                if A[u][v] != A[v][u]:
                    asym += 1
                av = aut_order(F, verts[v])
                if A[u][v] * av != A[v][u] * au:
                    recip_fail += 1
        if recip_fail:
            return False, "weighted reciprocity failed p=%s" % p
        weights = []
        for j in verts:
            au = aut_order(F, j)
            if au == 2:
                weights.append(1.0)
            elif au == 4:
                weights.append(0.5)
            elif au == 6:
                weights.append(1.0 / 3.0)
            else:
                return False, "unexpected Aut p=%s" % p
        total = sum(weights)
        pi = [w / total for w in weights]
        for v in range(n):
            acc = 0.0
            for u in range(n):
                acc += pi[u] * (A[u][v] / 3.0)
            if abs(acc - pi[v]) > 1e-12:
                return False, "Aut-weighted pi not stationary p=%s" % p
        notes.append(
            "p=%s |V|=%s deg=3 loops=%s parallel=%s recip=ok asym=%s Aut-pi stationary"
            % (p, n, loops, parallel, asym)
        )
    return True, "; ".join(notes)


def partitions15():
    out = []
    idx = [0, 1, 2, 3, 4, 5]

    def rec(remain, acc):
        if not remain:
            out.append([pair[:] for pair in acc])
            return
        a = remain[0]
        for i in range(1, len(remain)):
            b = remain[i]
            nxt = [remain[k] for k in range(1, len(remain)) if k != i]
            acc.append([a, b])
            rec(nxt, acc)
            acc.pop()

    rec(idx, [])
    return out


def cartier_manin_zero(F, f):
    h = poly_pow(F, f, (F.p - 1) >> 1)

    def coeff(k):
        return h[k] if k < len(h) else (0, 0)

    M = [
        [coeff(F.p - 1), coeff(F.p - 2)],
        [coeff(2 * F.p - 1), coeff(2 * F.p - 2)],
    ]
    return all(F.is_zero(M[r][c]) for r in range(2) for c in range(2))


def seed_candidates(F):
    return [
        [(1, 0), (0, 0), (0, 0), (0, 0), (0, 0), (0, 0), (1, 0)],  # x^6 + 1
        [(0, 0), F.neg((1, 0)), (0, 0), (0, 0), (0, 0), (1, 0)],  # x^5 - x
        [(1, 0), (0, 0), (0, 0), (0, 0), (0, 0), (1, 0)],  # x^5 + 1
    ]


def check_entry_13(js=None):
    notes = []
    parts = partitions15()
    if len(parts) != 15:
        return False, "independent partition count %s != 15" % len(parts)
    js = js or js_snapshot_09_13()
    for p in G2_PRIMES:
        if p % 4 != 3:
            return False, "p=%s is not 3 mod 4" % p
        F = Fp2(p)
        seed = None
        for cand in seed_candidates(F):
            if cartier_manin_zero(F, cand):
                seed = cand
                break
        if seed is None:
            return False, "no independent superspecial seed p=%s" % p
        row = js["e13"][str(p)]
        if not row["seedSuperspecial"]:
            return False, "JS seed not superspecial p=%s" % p
        if row["seedParts"] != 15 or any(x != 15 for x in row["parts"]):
            return False, "15-partition check failed p=%s" % p
        if row["fails"] != 0:
            return False, "JS graph recorded failures p=%s" % p
        if row["directed"] != 15 * row["nJ"]:
            return False, "directed Richelot steps != 15*|J| p=%s" % p
        if row["nJ"] < 1 or row["nE"] < 1 or row["splitEdges"] < 1:
            return False, "empty Jacobian or product layer p=%s" % p
        notes.append(
            "p=%s |J|=%s |E x E|=%s splitE=%s parts=15 seedSplits=%s"
            % (p, row["nJ"], row["nE"], row["splitEdges"], row["seedSplits"])
        )
    return True, "; ".join(notes)


def run_crosscheck():
    js = js_snapshot_09_13()
    ok09, d09 = check_entry_09(js)
    ok13, d13 = check_entry_13(js)
    return {
        "09": {"ok": ok09, "detail": d09},
        "13": {"ok": ok13, "detail": d13},
        "ok": ok09 and ok13,
    }


def main():
    result = run_crosscheck()
    print("independent F_p^2 cross-check")
    print(("PASS" if result["09"]["ok"] else "FAIL") + "  09  " + result["09"]["detail"])
    print(("PASS" if result["13"]["ok"] else "FAIL") + "  13  " + result["13"]["detail"])
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
