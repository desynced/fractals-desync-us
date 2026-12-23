#!/usr/bin/env python3
"""Independent first-principles Python reference cross-check for EXP-09-001
(Supersingular Isogeny Expander).

Verifies from scratch using exact Python integers, fractions.Fraction, and NumPy:
  1. Exact F_{p^2} = F_p[i]/(i^2 + 1) arithmetic for p = 3 (mod 4).
  2. Independent supersingular j-invariant enumeration via Hasse invariant
     H_p(lambda) = sum_{k=0}^{(p-1)/2} C((p-1)/2, k)^2 lambda^k = 0 in Legendre form.
  3. Independent 2-isogeny adjacency matrix via Velu's explicit formulas on short
     Weierstrass curves E_j / <(r, 0)>, cross-checked against Phi_2(X, Y) = 0.
  4. Exact Eichler-Deuring mass formula sum_j 1/|Aut(E_j)/{+-1}| = (p - 1)/12.
  5. Exact Aut-weighted stationary law pi(j), exact pi-reversibility, and exact
     t-step rational Markov walk TV_aut(t), TV_unif(t), and L2_pi(t).
  6. Independent NumPy symmetric eigensolver (np.linalg.eigh) spectral radius
     lambda* vs Ramanujan bound 2*sqrt(2)/3.
  7. Independent recalculation of stratified per-cell summary stats, Wilson 95%
     CIs, directional paired discordance, and descriptive pooled counts.
  8. Strict CLI parameter rejection for invalid primes and off-grid tvThreshold.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from __future__ import annotations

import hashlib
import json
import math
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "cli" / "fractals-cli.mjs"
FIXTURE = ROOT / "work" / "fixtures" / "exp09-reference-recipe.json"
RAMANUJAN_BOUND = (2.0 * math.sqrt(2.0)) / 3.0
WILSON_Z = 1.959963984540054


# ---- Exact F_{p^2} = F_p[i] / (i^2 + 1) arithmetic ----

class Fp2:
    def __init__(self, p: int):
        assert p >= 11 and p % 4 == 3
        self.p = p
        self.q = p * p
        self.zero = (0, 0)
        self.one = (1, 0)
        self._ts_ready = False

    def el(self, a: int, b: int = 0) -> tuple[int, int]:
        return (a % self.p, b % self.p)

    def add(self, x, y):
        return ((x[0] + y[0]) % self.p, (x[1] + y[1]) % self.p)

    def sub(self, x, y):
        return ((x[0] - y[0]) % self.p, (x[1] - y[1]) % self.p)

    def neg(self, x):
        return ((-x[0]) % self.p, (-x[1]) % self.p)

    def mul(self, x, y):
        p = self.p
        return ((x[0] * y[0] - x[1] * y[1]) % p, (x[0] * y[1] + x[1] * y[0]) % p)

    def sqr(self, x):
        return self.mul(x, x)

    def scale(self, x, k: int):
        p = self.p
        return ((x[0] * k) % p, (x[1] * k) % p)

    def inv(self, x):
        p = self.p
        norm = (x[0] * x[0] + x[1] * x[1]) % p
        assert norm != 0
        ni = pow(norm, p - 2, p)
        return ((x[0] * ni) % p, (-x[1] * ni) % p)

    def div(self, x, y):
        return self.mul(x, self.inv(y))

    def pow(self, x, e: int):
        acc = self.one
        base = x
        while e > 0:
            if e & 1:
                acc = self.mul(acc, base)
            base = self.sqr(base)
            e >>= 1
        return acc

    def is_square(self, x) -> bool:
        if x == self.zero:
            return True
        return self.pow(x, (self.q - 1) // 2) == self.one

    def sqrt_fp(self, a: int):
        p = self.p
        a %= p
        if a == 0:
            return 0
        if pow(a, (p - 1) // 2, p) != 1:
            return None
        return pow(a, (p + 1) // 4, p)

    def sqrt(self, x):
        if x == self.zero:
            return self.zero
        if not self.is_square(x):
            return None
        if x[1] == 0:
            s = self.sqrt_fp(x[0])
            if s is not None:
                return (s, 0)
            t = self.sqrt_fp(-x[0])
            return (0, t) if t is not None else None
        if not self._ts_ready:
            q1 = self.q - 1
            s = 0
            while (q1 & 1) == 0:
                q1 >>= 1
                s += 1
            z = (1, 1)
            probe = 1
            while self.is_square(z):
                probe += 1
                z = (probe % self.p, 1)
            self._ts_s = s
            self._ts_t = q1
            self._ts_z = z
            self._ts_ready = True
        m = self._ts_s
        c = self.pow(self._ts_z, self._ts_t)
        r = self.pow(x, (self._ts_t + 1) // 2)
        tt = self.pow(x, self._ts_t)
        while tt != self.one:
            i = 1
            tmp = self.sqr(tt)
            while tmp != self.one:
                tmp = self.sqr(tmp)
                i += 1
            b = self.pow(c, 1 << (m - i - 1))
            r = self.mul(r, b)
            c = self.sqr(b)
            tt = self.mul(tt, c)
            m = i
        return r


def poly_trim(F: Fp2, a: list):
    n = len(a)
    while n > 1 and a[n - 1] == F.zero:
        n -= 1
    return a[: max(1, n)]


def poly_deg(F: Fp2, a: list) -> int:
    t = poly_trim(F, a)
    return -1 if len(t) == 1 and t[0] == F.zero else len(t) - 1


def poly_monic(F: Fp2, a: list):
    t = poly_trim(F, a)
    lc = t[-1]
    if lc == F.zero or lc == F.one:
        return t
    inv_lc = F.inv(lc)
    return [F.mul(c, inv_lc) for c in t]


def poly_sub(F: Fp2, a: list, b: list):
    n = max(len(a), len(b))
    out = [F.sub(a[i] if i < len(a) else F.zero, b[i] if i < len(b) else F.zero) for i in range(n)]
    return poly_trim(F, out)


def poly_mul(F: Fp2, a: list, b: list):
    out = [F.zero] * (len(a) + len(b) - 1)
    for i, ai in enumerate(a):
        if ai == F.zero:
            continue
        for j, bj in enumerate(b):
            out[i + j] = F.add(out[i + j], F.mul(ai, bj))
    return poly_trim(F, out)


def poly_divmod(F: Fp2, a: list, b: list):
    aa = poly_trim(F, a)
    bb = poly_trim(F, b)
    db = poly_deg(F, bb)
    da = poly_deg(F, aa)
    if da < db:
        return [F.zero], aa
    q = [F.zero] * (da - db + 1)
    r = list(aa)
    inv_lc = F.inv(bb[db])
    for k in range(da - db, -1, -1):
        coef = F.mul(r[k + db], inv_lc)
        q[k] = coef
        if coef != F.zero:
            for j in range(db + 1):
                r[k + j] = F.sub(r[k + j], F.mul(coef, bb[j]))
    return poly_trim(F, q), poly_trim(F, r)


def poly_gcd(F: Fp2, a: list, b: list):
    x = poly_trim(F, a)
    y = poly_trim(F, b)
    while poly_deg(F, y) >= 0:
        _, r = poly_divmod(F, x, y)
        x, y = y, r
    return poly_monic(F, x)


def poly_eval(F: Fp2, a: list, x):
    acc = F.zero
    for c in reversed(a):
        acc = F.add(F.mul(acc, x), c)
    return acc


def poly_powmod(F: Fp2, base: list, exp: int, modp: list):
    _, b = poly_divmod(F, base, modp)
    acc = [F.one]
    while exp > 0:
        if exp & 1:
            _, acc = poly_divmod(F, poly_mul(F, acc, b), modp)
        _, b = poly_divmod(F, poly_mul(F, b, b), modp)
        exp >>= 1
    return acc


def poly_roots_mult(F: Fp2, poly: list) -> list:
    cur = poly_monic(F, poly)
    roots = []
    half = (F.q - 1) // 2
    rng_state = 1234567

    def next_rand():
        nonlocal rng_state
        rng_state = (rng_state * 1103515245 + 12345) & 0x7FFFFFFF
        return rng_state

    def split_sf(sf):
        f = poly_monic(F, sf)
        d = poly_deg(F, f)
        if d <= 0:
            return []
        if d == 1:
            return [F.neg(f[0])]
        if d == 2:
            b, c = f[1], f[0]
            disc = F.sub(F.sqr(b), F.scale(c, 4))
            sd = F.sqrt(disc)
            assert sd is not None
            inv2 = F.inv(F.el(2))
            return [F.mul(F.sub(F.neg(b), sd), inv2), F.mul(F.add(F.neg(b), sd), inv2)]
        for _ in range(256):
            a = F.el(next_rand(), next_rand())
            lin = [a, F.one]
            g0 = poly_gcd(F, lin, f)
            if poly_deg(F, g0) == 1:
                r = F.neg(g0[0])
                q, _ = poly_divmod(F, f, g0)
                return [r] + split_sf(q)
            pwr = poly_powmod(F, lin, half, f)
            g = poly_gcd(F, poly_sub(F, pwr, [F.one]), f)
            dg = poly_deg(F, g)
            if 0 < dg < d:
                q, _ = poly_divmod(F, f, g)
                return split_sf(g) + split_sf(q)
        raise RuntimeError("failed to split polynomial")

    while poly_deg(F, cur) > 0:
        d = poly_deg(F, cur)
        if d == 1:
            roots.append(F.neg(cur[0]))
            break
        deriv = [F.scale(cur[i], i) for i in range(1, len(cur))]
        g = poly_gcd(F, cur, poly_trim(F, deriv or [F.zero]))
        sf, _ = poly_divmod(F, cur, g)
        for r in split_sf(sf):
            lin = [F.neg(r), F.one]
            while poly_deg(F, cur) > 0 and poly_eval(F, cur, r) == F.zero:
                roots.append(r)
                cur, _ = poly_divmod(F, cur, lin)
    return roots


def build_independent_graph_py(p: int):
    """Build the supersingular graph purely from Hasse invariant + Velu 2-isogenies."""
    F = Fp2(p)
    m = (p - 1) // 2
    coeffs = [F.el((math.comb(m, k) % p) ** 2) for k in range(m + 1)]
    lambdas = poly_roots_mult(F, coeffs)
    assert len(lambdas) == m
    j_set = set()
    c256 = F.el(256)
    for lam in lambdas:
        lam2 = F.sqr(lam)
        num_base = F.add(F.sub(lam2, lam), F.one)
        num = F.mul(c256, F.mul(F.sqr(num_base), num_base))
        den = F.mul(lam2, F.sqr(F.sub(lam, F.one)))
        j_set.add(F.div(num, den))
    verts = sorted(j_set)
    n = len(verts)
    expected_n = (p // 12) + (1 if p % 4 == 3 else 0) + (1 if p % 3 == 2 else 0)
    assert n == expected_n, f"p={p}: got {n}, expected {expected_n}"

    idx_by_j = {v: i for i, v in enumerate(verts)}
    j1728 = F.el(1728)
    adj = [[0] * n for _ in range(n)]
    for u, ju in enumerate(verts):
        if ju == F.zero:
            A, B = F.zero, F.one
        elif ju == j1728:
            A, B = F.one, F.zero
        else:
            k = F.div(ju, F.sub(j1728, ju))
            A, B = F.scale(k, 3), F.scale(k, 2)
        roots = poly_roots_mult(F, [B, A, F.zero, F.one])
        assert len(roots) == 3
        for r in roots:
            t = F.add(F.scale(F.sqr(r), 3), A)
            w = F.mul(r, t)
            Ap = F.sub(A, F.scale(t, 5))
            Bp = F.sub(B, F.scale(w, 7))
            a3 = F.mul(F.sqr(Ap), Ap)
            b2 = F.sqr(Bp)
            jp = F.div(F.mul(j1728, F.scale(a3, 4)), F.add(F.scale(a3, 4), F.scale(b2, 27)))
            assert jp in idx_by_j
            adj[u][idx_by_j[jp]] += 1
        # Cross-check against Phi_2(ju, Y) = 0 for every neighbor
        for v in range(n):
            if adj[u][v] > 0:
                jv = verts[v]
                j2, y2 = F.sqr(ju), F.sqr(jv)
                val = F.add(F.mul(j2, ju), F.mul(y2, jv))
                val = F.sub(val, F.mul(j2, y2))
                val = F.add(val, F.scale(F.add(F.mul(j2, jv), F.mul(ju, y2)), 1488))
                val = F.sub(val, F.scale(F.add(j2, y2), 162000))
                val = F.add(val, F.scale(F.mul(ju, jv), 40773375))
                val = F.add(val, F.scale(F.add(ju, jv), 8748000000))
                val = F.sub(val, F.el(157464000000000))
                assert val == F.zero, f"Phi_2(ju, jv) != 0 for p={p}"

    half_orders = []
    for ju in verts:
        if ju[1] == 0 and ju[0] == 0:
            half_orders.append(3)
        elif ju[1] == 0 and ju[0] == (1728 % p):
            half_orders.append(2)
        else:
            half_orders.append(1)

    weights = [Fraction(1, h) for h in half_orders]
    total_mass = sum(weights)
    assert total_mass == Fraction(p - 1, 12), f"mass mismatch for p={p}: {total_mass}"

    pi = [w / total_mass for w in weights]
    P = [[Fraction(adj[u][v], 3) for v in range(n)] for u in range(n)]
    for u in range(n):
        assert sum(P[u]) == 1
        for v in range(n):
            assert pi[u] * P[u][v] == pi[v] * P[v][u], f"reversibility failed at p={p}"

    # Independent NumPy symmetric eigensolver
    pi_f = np.array([float(x) for x in pi], dtype=np.float64)
    P_f = np.array([[float(x) for x in row] for row in P], dtype=np.float64)
    sq = np.sqrt(pi_f)
    S = (sq[:, None] * P_f) / sq[None, :]
    S = 0.5 * (S + S.T)
    eigs = np.sort(np.linalg.eigvalsh(S))[::-1]
    assert abs(eigs[0] - 1.0) < 1e-12
    lam_star = float(np.max(np.abs(eigs[1:])))
    assert lam_star <= RAMANUJAN_BOUND + 1e-11, f"Ramanujan violated for p={p}: {lam_star}"

    adj_list = [[v for v in range(n) for _ in range(adj[u][v])] for u in range(n)]
    return {
        "p": p,
        "verts": verts,
        "n": n,
        "half_orders": half_orders,
        "adj": adj,
        "adj_list": adj_list,
        "pi": pi,
        "P": P,
        "lam_star": lam_star,
    }


MASK64 = (1 << 64) - 1
SPLITMIX_GAMMA = 0x9E3779B97F4A7C15
PCG_MULT = 6364136223846793005
TWO32 = 4294967296


def splitmix64_next(state: int) -> int:
    s = (state + SPLITMIX_GAMMA) & MASK64
    z = s
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    z = z ^ (z >> 31)
    return z & MASK64


def derive_sample_seed_py(recipe_hash: str, sweep_tuple: list[int], rep: int) -> str:
    msg = (
        f"fractals-exp-sample-v1|recipe={recipe_hash}"
        f"|sweep={','.join(str(x) for x in sweep_tuple)}|rep={rep}"
    )
    digest = hashlib.sha256(msg.encode("utf-8")).hexdigest()
    mixed = splitmix64_next(int(digest[:16], 16))
    return f"{mixed:016x}"


class Pcg32Py:
    def __init__(self, seed_hex: str, stream: int = 1):
        seed64 = int(seed_hex, 16) & MASK64
        inc = ((stream << 1) | 1) & MASK64
        self.inc = inc
        self.state = 0
        self._step()
        self.state = (self.state + seed64) & MASK64
        self._step()

    def _step(self) -> int:
        old = self.state
        self.state = (old * PCG_MULT + self.inc) & MASK64
        return old

    def next_uint32(self) -> int:
        old = self._step()
        xorshifted = (((old >> 18) ^ old) >> 27) & 0xFFFFFFFF
        rot = (old >> 59) & 31
        if rot == 0:
            return xorshifted
        return ((xorshifted >> rot) | ((xorshifted << (32 - rot)) & 0xFFFFFFFF)) & 0xFFFFFFFF

    def next_float(self) -> float:
        return self.next_uint32() / TWO32


def exact_walk_py(g, start_vertex: int, steps: int):
    n = g["n"]
    cur = [Fraction(1 if i == start_vertex else 0) for i in range(n)]
    P = g["P"]
    for _ in range(steps):
        nxt = [Fraction(0)] * n
        for u in range(n):
            if cur[u] == 0:
                continue
            for v in range(n):
                if P[u][v] != 0:
                    nxt[v] += cur[u] * P[u][v]
        cur = nxt
    pi = g["pi"]
    unif = Fraction(1, n)
    tv_aut = sum(abs(cur[i] - pi[i]) for i in range(n)) / 2
    tv_unif = sum(abs(cur[i] - unif) for i in range(n)) / 2
    l2_sq = sum((cur[i] - pi[i]) ** 2 / pi[i] for i in range(n))
    return cur, tv_aut, tv_unif, math.sqrt(float(l2_sq))


def f64_walk_py(g, start_vertex: int, steps: int):
    n = g["n"]
    cur = [0.0] * n
    cur[start_vertex] = 1.0
    for _ in range(steps):
        nxt = [0.0] * n
        for u in range(n):
            c = cur[u]
            if c == 0.0:
                continue
            share = c / 3.0
            for v in g["adj_list"][u]:
                nxt[v] += share
        cur = nxt
    pi_f = [float(x) for x in g["pi"]]
    tv_f64 = 0.5 * sum(abs(cur[i] - pi_f[i]) for i in range(n))
    return cur, tv_f64


def wilson_95(k: int, n: int):
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    z2 = WILSON_Z * WILSON_Z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (WILSON_Z / denom) * math.sqrt((p * (1.0 - p)) / n + z2 / (4.0 * n * n))
    return (max(0.0, center - half), min(1.0, center + half))


def run_cli_recipe(recipe: dict, expect_ok: bool = True):
    with tempfile.TemporaryDirectory(prefix="exp09-py-") as td:
        rec_path = Path(td) / "recipe.json"
        out_path = Path(td) / "report.json"
        rec_path.write_text(json.dumps(recipe), encoding="utf-8")
        proc = subprocess.run(
            ["node", str(CLI), "experiment", "run", "--recipe", str(rec_path), "--out", str(out_path)],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if expect_ok:
            assert proc.returncode == 0, f"CLI run failed: {proc.stderr} {proc.stdout}"
            return json.loads(out_path.read_text(encoding="utf-8"))
        assert proc.returncode != 0, f"expected CLI failure for recipe {recipe}"
        return proc.stderr + proc.stdout


def verify_report(original_recipe: dict, rep: dict, graph_cache: dict) -> int:
    checks = 0
    assert rep["experimentId"] == "EXP-09-001"
    assert rep["status"] == "PASS"
    _computed_hash, expected_schedule = verify_report_provenance(original_recipe, rep)
    checks += run_provenance_negative_tests(original_recipe, rep)
    samples = rep["results"]

    # Independently derive full sample outcomes from original recipe -> seed -> PRNG -> graph/walk/thresholds (B34)
    indep_rows = []
    for exp_item, s in zip(expected_schedule, samples):
        rp = exp_item["resolvedParams"]
        p = rp["prime"]
        walk_steps = rp["walkSteps"]
        start_mode = rp.get("startMode", "uniform")
        tv_threshold = rp.get("tvThreshold", 0.15)
        emp_walks = rp.get("empiricalWalks", 64)
        if p not in graph_cache:
            graph_cache[p] = build_independent_graph_py(p)
        g = graph_cache[p]
        n = g["n"]
        expected_seed = exp_item["sampleSeed"]
        assert s["seed"] == expected_seed, (s["seed"], expected_seed)
        prng = Pcg32Py(expected_seed)

        if start_mode == "exceptional":
            exc = [i for i in range(n) if g["half_orders"][i] > 1]
            pool = exc if exc else [0]
            u = pool[int(math.floor(prng.next_float() * len(pool))) % len(pool)]
        else:
            u = int(math.floor(prng.next_float() * n)) % n
        assert s["startVertex"] == u, (s["startVertex"], u)
        assert s["vertexCount"] == n
        assert s["expectedVertexCount"] == n
        assert s["startJKey"] == f"{g['verts'][u][0]},{g['verts'][u][1]}"
        assert s["startAutHalfOrder"] == g["half_orders"][u]
        assert s["massFormulaExact"] is True
        assert s["hasseOracleMatch"] is True
        assert s["veluOracleMatch"] is True
        assert s["piReversibleExact"] is True
        assert s["ramanujanSatisfied"] is True
        assert s["jacobiConverged"] is True
        assert abs(s["lambdaStar"] - g["lam_star"]) < 1e-11, (s["lambdaStar"], g["lam_star"])

        exact_dist, tv_aut_rat, tv_unif_rat, l2_pi = exact_walk_py(g, u, walk_steps)
        assert abs(s["tvAutExact"] - float(tv_aut_rat)) < 1e-13, (s["tvAutExact"], float(tv_aut_rat))
        assert abs(s["tvUnifExact"] - float(tv_unif_rat)) < 1e-13, (s["tvUnifExact"], float(tv_unif_rat))
        assert abs(s["l2PiExact"] - l2_pi) < 1e-12, (s["l2PiExact"], l2_pi)
        assert s["exactWithinRamanujanBound"] is True

        # N08: independent Float64 walk & coordinate-wise probability residual
        f64_dist, tv_f64 = f64_walk_py(g, u, walk_steps)
        max_coord = max(abs(f64_dist[i] - float(exact_dist[i])) for i in range(n))
        assert abs(s["tvAutF64"] - tv_f64) < 1e-13
        assert abs(s["maxCoordProbResidual"] - max_coord) < 1e-13

        # Independent empirical Monte Carlo walks from the same PRNG stream
        counts = [0] * n
        for _ in range(emp_walks):
            cur = u
            for _step in range(walk_steps):
                choice = int(math.floor(prng.next_float() * 3)) % 3
                cur = g["adj_list"][cur][choice]
            counts[cur] += 1
        # Refinement B: exact rational empirical TV from count / empiricalWalks
        emp_tv_aut_rat = sum(abs(Fraction(counts[i], emp_walks) - g["pi"][i]) for i in range(n)) / 2
        emp_tv_unif_rat = sum(abs(Fraction(counts[i], emp_walks) - Fraction(1, n)) for i in range(n)) / 2
        assert abs(s["empTvAut"] - float(emp_tv_aut_rat)) < 1e-13
        assert abs(s["empTvUnif"] - float(emp_tv_unif_rat)) < 1e-13

        # N07 + Refinement B: exact rational threshold comparisons
        tv_thresh_rat = Fraction(round(tv_threshold * 1_000_000), 1_000_000)
        aut_within = tv_aut_rat <= tv_thresh_rat
        unif_within = tv_unif_rat <= tv_thresh_rat
        emp_within = emp_tv_aut_rat <= tv_thresh_rat
        emp_beats = emp_tv_aut_rat < emp_tv_unif_rat
        assert s["autWithinThreshold"] is aut_within
        assert s["unifWithinThreshold"] is unif_within
        assert s["empWithinThreshold"] is emp_within
        assert s["empBeatsUnif"] is emp_beats

        indep_rows.append({
            "key": f"p={p}|t={walk_steps}|start={start_mode}|tv={tv_threshold}|walks={emp_walks}",
            "autWithinThreshold": aut_within,
            "unifWithinThreshold": unif_within,
            "empWithinThreshold": emp_within,
            "empBeatsUnif": emp_beats,
        })
        checks += 1

    # Independently recompute stratified summary & Wilson 95% CIs + paired discordance from indep_rows
    by_cell: dict[str, list] = {}
    for r in indep_rows:
        by_cell.setdefault(r["key"], []).append(r)

    summary = rep["summary"]
    assert summary["count"] == len(samples)
    assert summary["cellCount"] == len(by_cell)
    for cell in summary["stratified"]:
        rows = by_cell[cell["key"]]
        n = len(rows)
        assert cell["n"] == n
        for field in ("autWithinThreshold", "unifWithinThreshold", "empWithinThreshold", "empBeatsUnif"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson_95(k, n)
            assert cell[field]["count"] == k
            assert abs(cell[field]["rate"] - (k / n)) < 1e-15
            assert abs(cell[field]["wilson95"]["low"] - lo) < 1e-12
            assert abs(cell[field]["wilson95"]["high"] - hi) < 1e-12
        for dkey, (fa, fb) in (
            ("autVsUnifThreshold", ("autWithinThreshold", "unifWithinThreshold")),
            ("exactVsEmpThreshold", ("autWithinThreshold", "empWithinThreshold")),
        ):
            n00 = sum(1 for r in rows if (not r[fa]) and (not r[fb]))
            n01 = sum(1 for r in rows if (not r[fa]) and r[fb])
            n10 = sum(1 for r in rows if r[fa] and (not r[fb]))
            n11 = sum(1 for r in rows if r[fa] and r[fb])
            blk = cell["pairedDiscordance"][dkey]
            assert (blk["n00"], blk["n01"], blk["n10"], blk["n11"]) == (n00, n01, n10, n11)
            assert abs(blk["pairedRateDiff"] - ((n10 - n01) / n)) < 1e-15
        checks += 1

    # Pooled descriptive counts from independently derived rows
    pd = summary["pooledDescriptive"]
    assert pd["autWithinThresholdCount"] == sum(1 for r in indep_rows if r["autWithinThreshold"])
    assert pd["unifWithinThresholdCount"] == sum(1 for r in indep_rows if r["unifWithinThreshold"])
    assert pd["empWithinThresholdCount"] == sum(1 for r in indep_rows if r["empWithinThreshold"])
    assert pd["empBeatsUnifCount"] == sum(1 for r in indep_rows if r["empBeatsUnif"])
    assert summary["invariants"]["allJacobiConverged"] is True
    checks += 1
    return checks


def main() -> int:
    graph_cache = {}
    total_checks = 0

    # 1. Default reference recipe (p = 47, 83, 131; t = 2, 4, 8)
    default_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
    rep_def = run_cli_recipe(default_recipe, expect_ok=True)
    total_checks += verify_report(default_recipe, rep_def, graph_cache)

    # 2. p = 7 (mod 12) primes (only j=1728 exceptional, j=0 ordinary) + tiny p=11 (|V|=2)
    mod7_recipe = {
        "experimentSchemaVersion": 1,
        "experimentId": "EXP-09-001",
        "backend": "cpu-exact",
        "precision": "exact",
        "seed": 77,
        "replicates": 3,
        "sweep": [{"name": "prime", "values": [11, 19, 43]}, {"name": "walkSteps", "values": [1, 5]}],
        "parameters": {"startMode": "exceptional", "tvThreshold": 0.1, "empiricalWalks": 32},
    }
    rep_mod7 = run_cli_recipe(mod7_recipe, expect_ok=True)
    total_checks += verify_report(mod7_recipe, rep_mod7, graph_cache)

    # 3. Strict CLI parameter rejection (B24 + prime validation)
    bad_recipes = [
        ("composite prime 15", {**default_recipe, "sweep": [{"name": "prime", "values": [15]}, {"name": "walkSteps", "values": [2]}]}),
        ("p = 1 mod 4 (13)", {**default_recipe, "sweep": [{"name": "prime", "values": [13]}, {"name": "walkSteps", "values": [2]}]}),
        ("off-grid tvThreshold 0.0000005", {**default_recipe, "parameters": {"startMode": "uniform", "tvThreshold": 0.0000005, "empiricalWalks": 32}}),
        ("non-canonical 0.1+0.2", {**default_recipe, "parameters": {"startMode": "uniform", "tvThreshold": 0.1 + 0.2, "empiricalWalks": 32}}),
        ("walkSteps 0", {**default_recipe, "sweep": [{"name": "prime", "values": [47]}, {"name": "walkSteps", "values": [0]}]}),
    ]
    for label, brec in bad_recipes:
        err = run_cli_recipe(brec, expect_ok=False)
        assert len(err) > 0, f"expected error message for {label}"
        total_checks += 1

    print(f"PASS test_exp09_cross_check.py ({total_checks} checks across {len(graph_cache)} primes: {sorted(graph_cache)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
