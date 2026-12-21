#!/usr/bin/env python3
"""Independent Python reference verifier for fractals.desync.us flagship invariants.

Uses NumPy when installed, with a pure-Python fallback. Optional SymPy is used
only if present; the Fricke-Vogt identity is also checked by polynomial
expansion so SymPy is not required.

Cross-checks 07, 09, 10, 11, 12, 13, and 14 independently from the browser JS.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import json
import math
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

try:
    import numpy as np
except Exception:
    np = None

try:
    import sympy as sp
except Exception:
    sp = None


def u32(x):
    return x & 0xFFFFFFFF


def i32(x):
    x = u32(x)
    return x - 0x100000000 if x >= 0x80000000 else x


def imul(a, b):
    return i32(i32(a) * i32(b))


def mulberry32(seed):
    a = u32(seed)

    def rng():
        nonlocal a
        a = u32(a + 0x6D2B79F5)
        t = imul(a ^ (a >> 15), 1 | a)
        t = i32(t + imul(t ^ (u32(t) >> 7), 61 | t)) ^ t
        return u32(t ^ (u32(t) >> 14)) / 4294967296.0

    return rng


def mat3_mul(a, b):
    o = [0.0] * 9
    for c in range(3):
        for r in range(3):
            o[c * 3 + r] = (
                a[0 * 3 + r] * b[c * 3 + 0]
                + a[1 * 3 + r] * b[c * 3 + 1]
                + a[2 * 3 + r] * b[c * 3 + 2]
            )
    return o


def mat3_transpose(a):
    return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]


def det3(m):
    return (
        m[0] * (m[4] * m[8] - m[7] * m[5])
        - m[3] * (m[1] * m[8] - m[7] * m[2])
        + m[6] * (m[1] * m[5] - m[4] * m[2])
    )


def max_abs_diff(a, b):
    return max(abs(a[i] - b[i]) for i in range(min(len(a), len(b))))


def identity3():
    return [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]


def build_lwe_basis(s):
    U = [1.0, 0.0, 0.0, 0.62 * s, 1.0, 0.0, 0.34 * s, 0.52 * s, 1.0]
    L = [1.0, 0.28 * s, -0.18 * s, 0.0, 1.0, 0.32 * s, 0.0, 0.0, 1.0]
    Uinv = [
        1.0, 0.0, 0.0,
        -0.62 * s, 1.0, 0.0,
        -0.34 * s + 0.3224 * s * s, -0.52 * s, 1.0,
    ]
    Linv = [
        1.0, -0.28 * s, 0.18 * s + 0.0896 * s * s,
        0.0, 1.0, -0.32 * s,
        0.0, 0.0, 1.0,
    ]
    return mat3_mul(U, L), mat3_mul(Linv, Uinv)


def check_07():
    worst_det = 0.0
    worst_orth = 0.0
    for skew in (0.0, 0.45, 1.2, 1.8):
        B, Binv = build_lwe_basis(skew)
        if np is not None:
            Bm = np.array(B, dtype=np.float64).reshape(3, 3, order="F")
            d = float(np.linalg.det(Bm))
        else:
            d = det3(B)
        worst_det = max(worst_det, abs(d - 1.0))
        Bstar = mat3_transpose(Binv)
        prod = mat3_mul(mat3_transpose(B), Bstar)
        worst_orth = max(worst_orth, max_abs_diff(prod, identity3()))
        recon = mat3_mul(Binv, B)
        worst_orth = max(worst_orth, max_abs_diff(recon, identity3()))
    ok = worst_det < 1e-12 and worst_orth < 1e-12
    return {
        "id": "07-lwe-unimodular-dual",
        "ok": ok,
        "detail": "det err %s, orth err %s" % (worst_det, worst_orth),
        "evaluation": "exact algebraic identity det(B)=1 and B^T B*=I; finite-precision float64 check",
    }


def fricke_I(x, y, z):
    return x * x + y * y + z * z - 2.0 * x * y * z - 1.0


def trace_map(x, y, z):
    return y, z, 2.0 * y * z - x


def poly_add(a, b):
    out = dict(a)
    for k, v in b.items():
        out[k] = out.get(k, 0) + v
        if out[k] == 0:
            del out[k]
    return out


def poly_mul(a, b):
    out = {}
    for ka, va in a.items():
        for kb, vb in b.items():
            key = tuple(ka[i] + kb[i] for i in range(3))
            out[key] = out.get(key, 0) + va * vb
            if out[key] == 0:
                del out[key]
    return out


def poly_scale(a, s):
    return {k: v * s for k, v in a.items() if v * s != 0}


def check_10():
    # Exact polynomial identity I(T(x,y,z)) - I(x,y,z) = 0 over Z[x,y,z].
    x = {(1, 0, 0): 1}
    y = {(0, 1, 0): 1}
    z = {(0, 0, 1): 1}
    one = {(0, 0, 0): 1}

    def I_of(px, py, pz):
        return poly_add(
            poly_add(
                poly_add(poly_mul(px, px), poly_mul(py, py)),
                poly_mul(pz, pz),
            ),
            poly_add(poly_scale(poly_mul(poly_mul(px, py), pz), -2), poly_scale(one, -1)),
        )

    I0 = I_of(x, y, z)
    # T(x,y,z) = (y, z, 2yz - x)
    two_yz_minus_x = poly_add(poly_scale(poly_mul(y, z), 2), poly_scale(x, -1))
    IT = I_of(y, z, two_yz_minus_x)
    diff = poly_add(IT, poly_scale(I0, -1))
    symbolic_ok = len(diff) == 0

    sympy_ok = True
    if sp is not None:
        sx, sy, sz = sp.symbols("x y z")
        I = sx**2 + sy**2 + sz**2 - 2 * sx * sy * sz - 1
        IT_s = I.subs({sx: sy, sy: sz, sz: 2 * sy * sz - sx}, simultaneous=True)
        sympy_ok = sp.expand(IT_s - I) == 0

    samples = [
        (0.2, -0.3, 0.4),
        (0.8, 0.8, 0.8),
        (-0.7, 0.5, 0.15),
        (0.0, 0.0, 0.0),
        (0.4, -0.8, 0.6),
        (0.33, 0.33, 0.33),
    ]
    worst = 0.0
    for x0, y0, z0 in samples:
        i0 = fricke_I(x0, y0, z0)
        x, y, z = x0, y0, z0
        for _ in range(3):
            x, y, z = trace_map(x, y, z)
            worst = max(worst, abs(fricke_I(x, y, z) - i0))
    ok = symbolic_ok and sympy_ok and worst < 1e-12
    return {
        "id": "10-fricke-trace-map",
        "ok": ok,
        "detail": "poly residual terms %d, max |I(T)-I| = %s" % (len(diff), worst),
        "evaluation": "exact algebraic identity I(T(x))=I(x); finite-precision float64 samples",
    }


def well_spread_taps(n, d):
    taps = []
    used = [0] * n
    for k in range(d):
        t = int(round((k * n) / d)) % n
        if k & 1:
            t = (t + 1 + ((k * 3) % 5)) % n
        guard = 0
        while used[t] and guard < n:
            t = (t + 1) % n
            guard += 1
        used[t] = 1
        taps.append(t)
    taps.sort()
    return taps


def hqc_syndrome(n, taps, e):
    d = len(taps)
    s = [0] * n
    for c in range(n):
        bit = e[n + c] & 1
        for k in range(d):
            bit ^= e[(c + taps[k]) % n] & 1
        s[c] = bit
    return s


def hqc_dense_syndrome(n, h, e):
    s = [0] * n
    for c in range(n):
        bit = e[n + c] & 1
        for v in range(n):
            if h[(v - c + n) % n]:
                bit ^= e[v] & 1
        s[c] = bit
    return s


def hamming_weight(v):
    return sum(1 for x in v if x & 1)


def random_error(length, t, seed):
    rng = mulberry32(seed)
    idx = list(range(length))
    e = [0] * length
    for i in range(t):
        j = i + int(math.floor(rng() * (length - i)))
        idx[i], idx[j] = idx[j], idx[i]
        e[idx[i]] = 1
    return e


def hqc_tanner(n, taps):
    d = len(taps)
    d1 = d + 1
    edge_var = []
    var_edges = [[] for _ in range(2 * n)]
    e = 0
    for c in range(n):
        nbr = [(c + taps[k]) % n for k in range(d)] + [n + c]
        for v in nbr:
            edge_var.append(v)
            var_edges[v].append(e)
            e += 1
    return d1, edge_var, var_edges


def hqc_decode_minsum(n, taps, e, max_iters=32, alpha=0.80):
    s = hqc_syndrome(n, taps, e)
    t = hamming_weight(e)
    length = 2 * n
    p = min(0.49, max(1e-6, max(t, 1) / max(length, 1)))
    L0 = math.log((1.0 - p) / p)
    d1, edge_var, var_edges = hqc_tanner(n, taps)
    n_edge = n * d1
    q = [L0] * n_edge
    r = [0.0] * n_edge
    ehat = [0] * length
    for it in range(max_iters):
        for c in range(n):
            base = c * d1
            syn_sign = -1.0 if s[c] else 1.0
            for i in range(d1):
                prod = syn_sign
                mn = 1e9
                for j in range(d1):
                    if j == i:
                        continue
                    qv = q[base + j]
                    prod *= -1.0 if qv < 0 else 1.0
                    a = abs(qv)
                    if a < mn:
                        mn = a
                r[base + i] = alpha * prod * mn
        L = [0.0] * length
        for v in range(length):
            acc = L0
            for ei in var_edges[v]:
                acc += r[ei]
            L[v] = acc
            ehat[v] = 1 if acc < 0 else 0
        for v in range(length):
            edges = var_edges[v]
            total = 0.0
            for ei in edges:
                total += r[ei]
            for ei in edges:
                q[ei] = L0 + (total - r[ei])
        hs = hqc_syndrome(n, taps, ehat)
        sres = [(hs[c] ^ s[c]) & 1 for c in range(n)]
        if hamming_weight(sres) == 0:
            return True, it + 1, ehat
    return False, max_iters, ehat


def check_11():
    notes = []
    block_lengths = (67, 101, 139, 199)
    seeds = (1, 3, 4, 7, 11)
    known = []
    for n in block_lengths:
        taps = well_spread_taps(n, 7)
        h = [0] * n
        for t in taps:
            h[t] = 1
        # Known unit error on a systematic bit and a parity bit.
        for pos in (0, 3, n, n + 5):
            e = [0] * (2 * n)
            e[pos] = 1
            s = hqc_syndrome(n, taps, e)
            dense = hqc_dense_syndrome(n, h, e)
            if s != dense:
                return {"id": "11-hqc-syndrome-decode", "ok": False, "detail": "dense mismatch n=%d pos=%d" % (n, pos)}
            if hamming_weight(s) == 0:
                return {"id": "11-hqc-syndrome-decode", "ok": False, "detail": "zero syndrome for unit error n=%d" % n}
            known.append((n, pos, hamming_weight(s)))
        # Linearity: s(e1+e2) = s(e1)+s(e2)
        e1 = [0] * (2 * n)
        e2 = [0] * (2 * n)
        e1[1] = 1
        e2[n + 2] = 1
        e3 = [(e1[i] ^ e2[i]) for i in range(2 * n)]
        s1 = hqc_syndrome(n, taps, e1)
        s2 = hqc_syndrome(n, taps, e2)
        s3 = hqc_syndrome(n, taps, e3)
        if s3 != [((s1[i] + s2[i]) & 1) for i in range(n)]:
            return {"id": "11-hqc-syndrome-decode", "ok": False, "detail": "syndrome not linear n=%d" % n}
        for seed in seeds:
            e = random_error(2 * n, 6, seed + n)
            if hamming_weight(e) != 6:
                return {"id": "11-hqc-syndrome-decode", "ok": False, "detail": "wt(e)!=6 n=%d seed=%d" % (n, seed)}
            s = hqc_syndrome(n, taps, e)
            dense = hqc_dense_syndrome(n, h, e)
            if s != dense:
                return {"id": "11-hqc-syndrome-decode", "ok": False, "detail": "dense H mismatch n=%d seed=%d" % (n, seed)}
            ok, iters, ehat = hqc_decode_minsum(n, taps, e, 32)
            if not ok:
                return {
                    "id": "11-hqc-syndrome-decode",
                    "ok": False,
                    "detail": "decode failed n=%d seed=%d" % (n, seed),
                }
            notes.append("n=%d seed=%d iters=%d" % (n, seed, iters))
    return {
        "id": "11-hqc-syndrome-decode",
        "ok": True,
        "detail": "linear syndrome and clean decode; " + "; ".join(notes[:6]),
        "evaluation": "exact GF(2) identity s = H e^T; iterative decoder is exact bit arithmetic",
        "known": known[:4],
    }


def cis(theta):
    return complex(math.cos(theta), math.sin(theta))


def domain_point(M, j):
    a = (2.0 * math.pi * (j % M)) / M
    return complex(math.cos(a), math.sin(a))


def eval_poly(coeffs, x):
    acc = 0j
    for ck in reversed(coeffs):
        acc = acc * x + ck
    return acc


def random_poly(degree, seed):
    rng = mulberry32(seed)
    D = max(0, int(degree))
    coeffs = []
    for k in range(D + 1):
        mag = 0.16 + 0.52 * rng()
        ph = rng() * math.pi * 2
        coeffs.append(complex(mag * math.cos(ph), mag * math.sin(ph)))
    coeffs[0] += complex(0.42, 0.11)
    if D >= 1:
        coeffs[D] += complex(0.18, -0.09)
    return coeffs


def evaluate_on_roots(coeffs, N):
    return [eval_poly(coeffs, domain_point(N, j)) for j in range(N)]


def fold_layer(evals, M, alpha):
    half = M >> 1
    nxt = [0j] * half
    for j in range(half):
        fx = evals[j]
        fnx = evals[j + half]
        x = domain_point(M, j)
        even = 0.5 * (fx + fnx)
        diff = 0.5 * (fx - fnx)
        odd = diff * x.conjugate()
        nxt[j] = even + alpha * odd
    return nxt


def fold_rounds(N, B):
    r = 0
    x = N // B
    while x > 1:
        x >>= 1
        r += 1
    return r


def alpha_list(phase, rounds):
    return [cis(phase + r * 1.17) for r in range(rounds)]


def complex_std(evals):
    n = len(evals)
    if not n:
        return 0.0
    mu = sum(evals) / n
    acc = sum(abs(z - mu) ** 2 for z in evals)
    return math.sqrt(acc / n)


def apply_fraud(evals, index, amp, N, B):
    out = list(evals)
    k = index % len(out)
    a = amp * (2.0 * N / B)
    out[k] = out[k] + complex(a, 0.37 * a)
    return out


def fri_apex_std(N, B, seed, high_degree, frauds, alpha_phase=0.70):
    D = (N // B) - 1
    R = fold_rounds(N, B)
    coeffs = random_poly(D, seed)
    if high_degree:
        coeffs = list(coeffs) + [complex(0.62, -0.27 * 0.62)]
    ev = evaluate_on_roots(coeffs, N)
    for fr in frauds:
        ev = apply_fraud(ev, fr[0], fr[1], N, B)
    alphas = alpha_list(alpha_phase, R)
    M = N
    for r in range(R):
        ev = fold_layer(ev, M, alphas[r])
        M >>= 1
    return complex_std(ev), D, R


def check_12():
    fixtures = []
    # Honest constant apex across domain sizes and blowups.
    for N, B, seed in (
        (64, 4, 7),
        (128, 4, 7),
        (256, 4, 7),
        (128, 2, 7),
        (128, 8, 7),
        (64, 2, 11),
        (256, 8, 19),
    ):
        std, D, R = fri_apex_std(N, B, seed, False, [])
        fixtures.append(("honest", N, B, seed, std))
        if not (std < 1e-11):
            return {"id": "12-fri-honest-vs-corrupt", "ok": False, "detail": "honest std %s N=%d B=%d" % (std, N, B)}
    # Multi-fraud and high-degree cheats.
    fraud_cases = [
        (128, 4, 7, [(3, 0.85)]),
        (128, 4, 7, [(11, 0.85)]),
        (128, 4, 7, [(3, 0.85), (40, 0.55)]),
        (64, 4, 5, [(1, 0.90)]),
        (256, 4, 9, [(17, 0.70)]),
    ]
    for N, B, seed, frauds in fraud_cases:
        std, D, R = fri_apex_std(N, B, seed, False, frauds)
        fixtures.append(("fraud", N, B, seed, std))
        if not (std > 1e-2):
            return {"id": "12-fri-honest-vs-corrupt", "ok": False, "detail": "fraud std %s N=%d" % (std, N)}
    for N, B, seed in ((64, 4, 7), (128, 4, 7), (256, 2, 3)):
        std, D, R = fri_apex_std(N, B, seed, True, [])
        fixtures.append(("highdeg", N, B, seed, std))
        if not (std > 1e-2):
            return {"id": "12-fri-honest-vs-corrupt", "ok": False, "detail": "high-degree std %s N=%d B=%d" % (std, N, B)}
    honest = fixtures[1][4]
    fraud = fixtures[7][4]
    return {
        "id": "12-fri-honest-vs-corrupt",
        "ok": True,
        "detail": "honest std %s, fraud std %s, fixtures %d" % (honest, fraud, len(fixtures)),
        "evaluation": "exact degree-halving fold; finite-precision IEEE-754 complex apex std",
    }


def mat4_identity():
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def mat4_mul(a, b):
    o = [0.0] * 16
    for c in range(4):
        for r in range(4):
            o[c * 4 + r] = (
                a[0 * 4 + r] * b[c * 4 + 0]
                + a[1 * 4 + r] * b[c * 4 + 1]
                + a[2 * 4 + r] * b[c * 4 + 2]
                + a[3 * 4 + r] * b[c * 4 + 3]
            )
    return o


def mat4_vec(a, x):
    return [
        a[0] * x[0] + a[4] * x[1] + a[8] * x[2] + a[12] * x[3],
        a[1] * x[0] + a[5] * x[1] + a[9] * x[2] + a[13] * x[3],
        a[2] * x[0] + a[6] * x[1] + a[10] * x[2] + a[14] * x[3],
        a[3] * x[0] + a[7] * x[1] + a[11] * x[2] + a[15] * x[3],
    ]


def givens(i, j, theta):
    g = mat4_identity()
    c = math.cos(theta)
    s = math.sin(theta)
    g[i * 4 + i] = c
    g[j * 4 + j] = c
    g[j * 4 + i] = s
    g[i * 4 + j] = -s
    return g


def twist_matrix(theta):
    t = float(theta) or 0.0
    T = mat4_identity()
    T = mat4_mul(givens(0, 2, t), T)
    T = mat4_mul(givens(1, 3, 0.72 * t), T)
    T = mat4_mul(givens(0, 3, 0.38 * t), T)
    T = mat4_mul(givens(1, 2, 0.27 * t), T)
    return T


CENTRAL = [
    {
        "A": [
            0.92, 0.18, 0.58, 0.08,
            0.18, -0.64, -0.12, 0.36,
            0.58, -0.12, 0.00, 0.00,
            0.08, 0.36, 0.00, 0.00,
        ],
        "b": [0.10, -0.06, 0.00, 0.00],
        "c": 0.0,
    },
    {
        "A": [
            0.22, 0.48, 0.10, 0.62,
            0.48, 0.30, -0.54, 0.14,
            0.10, -0.54, 0.00, 0.00,
            0.62, 0.14, 0.00, 0.00,
        ],
        "b": [-0.08, 0.12, 0.00, 0.00],
        "c": 0.0,
    },
    {
        "A": [
            0.40, -0.16, -0.44, 0.20,
            -0.16, 0.18, 0.28, 0.50,
            -0.44, 0.28, 0.00, 0.00,
            0.20, 0.50, 0.00, 0.00,
        ],
        "b": [0.04, 0.05, 0.00, 0.00],
        "c": 0.0,
    },
]


def eval_form(form, u):
    Au = mat4_vec(form["A"], u)
    return (
        u[0] * Au[0] + u[1] * Au[1] + u[2] * Au[2] + u[3] * Au[3]
        + form["b"][0] * u[0] + form["b"][1] * u[1] + form["b"][2] * u[2] + form["b"][3] * u[3]
        + form["c"]
    )


def eval_central(u):
    return [eval_form(f, u) for f in CENTRAL]


def secret_oil_oil_norm():
    acc = 0.0
    for f in CENTRAL:
        A = f["A"]
        acc += A[2 * 4 + 2] ** 2 + A[2 * 4 + 3] ** 2 + A[3 * 4 + 2] ** 2 + A[3 * 4 + 3] ** 2
    return math.sqrt(acc)


def check_14():
    secret = secret_oil_oil_norm()
    if secret != 0.0:
        return {"id": "14-uov-oil-restriction", "ok": False, "detail": "secret |M_OO| = %s" % secret}
    oils = [
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
        [0.0, 0.0, 0.6, -0.8],
        [0.0, 0.0, -1.1, 0.35],
    ]
    for o in oils:
        f = eval_central(o)
        n = math.sqrt(f[0] ** 2 + f[1] ** 2 + f[2] ** 2)
        if n > 1e-14:
            return {"id": "14-uov-oil-restriction", "ok": False, "detail": "F(o) residual %s" % n}
        # U^T P_i U = 0 on the secret Oil basis: quadratic form on Oil is 0.
        for i, form in enumerate(CENTRAL):
            # restriction of A to Oil coordinates (indices 2,3)
            A = form["A"]
            oo = abs(A[2 * 4 + 2]) + abs(A[2 * 4 + 3]) + abs(A[3 * 4 + 2]) + abs(A[3 * 4 + 3])
            if oo != 0.0:
                return {"id": "14-uov-oil-restriction", "ok": False, "detail": "Oil block nonzero form %d" % i}
    worst = 0.0
    for th in (0.0, 0.35, 0.85, 1.25):
        T = twist_matrix(th)
        # Invert T by solving; use numpy if present, else Gauss-Jordan.
        if np is not None:
            Tm = np.array(T, dtype=np.float64).reshape(4, 4, order="F")
            Tinvm = np.linalg.inv(Tm)
            Tinv = Tinvm.flatten(order="F").tolist()
        else:
            Tinv = invert4(T)
        for o in oils:
            x = mat4_vec(Tinv, o)
            u = mat4_vec(T, x)
            p = eval_central(u)
            worst = max(worst, math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2))
    ok = worst < 1e-12
    return {
        "id": "14-uov-oil-restriction",
        "ok": ok,
        "detail": "max Oil residual %s" % worst,
        "evaluation": "exact algebraic identity U^T P_i U = 0 and |M_OO|=0; finite-precision float64 residual",
    }


def invert4(m):
    a = list(m)
    inv = mat4_identity()
    for i in range(4):
        piv = i
        best = abs(a[i * 4 + i])
        for r in range(i + 1, 4):
            v = abs(a[i * 4 + r])
            if v > best:
                best = v
                piv = r
        if best < 1e-14:
            raise RuntimeError("singular twist")
        if piv != i:
            for c in range(4):
                a[c * 4 + i], a[c * 4 + piv] = a[c * 4 + piv], a[c * 4 + i]
                inv[c * 4 + i], inv[c * 4 + piv] = inv[c * 4 + piv], inv[c * 4 + i]
        diag = a[i * 4 + i]
        for c in range(4):
            a[c * 4 + i] /= diag
            inv[c * 4 + i] /= diag
        for r in range(4):
            if r == i:
                continue
            f = a[i * 4 + r]
            for c in range(4):
                a[c * 4 + r] -= f * a[c * 4 + i]
                inv[c * 4 + r] -= f * inv[c * 4 + i]
    return inv


def node_json(script):
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "node failed")
    return json.loads(proc.stdout)


def check_09():
    script = r"""
import { PRIMES, expectedVertexCount, buildGraph, verifyGraph } from "./site/fractals/supersingular-isogeny-expander/graph.js";
const out = [];
for (const p of PRIMES) {
  const g = buildGraph(p);
  const filled = g.verts.map((v) => (v.neighbors || []).filter((x) => x >= 0).length);
  const slots = g.verts.map((v) => (v.neighbors || []).length);
  out.push({
    p,
    n: g.n,
    expect: expectedVertexCount(p),
    filled,
    slots,
    verifyOk: !!(verifyGraph(g) && verifyGraph(g).ok),
  });
}
console.log(JSON.stringify(out));
"""
    rows = node_json(script)
    notes = []
    for row in rows:
        if row["n"] != row["expect"]:
            return {"id": "09-phi2-vertex-degree", "ok": False, "detail": "p=%s |V|=%s expected %s" % (row["p"], row["n"], row["expect"])}
        if not row["verifyOk"]:
            return {"id": "09-phi2-vertex-degree", "ok": False, "detail": "verifyGraph failed p=%s" % row["p"]}
        if any(s != 3 for s in row["slots"]) or any(f != 3 for f in row["filled"]):
            return {"id": "09-phi2-vertex-degree", "ok": False, "detail": "degree multiplicity != 3 p=%s" % row["p"]}
        # Independent Python check of the classical vertex-count formula.
        if row["n"] != (row["p"] // 12) + 2:
            return {"id": "09-phi2-vertex-degree", "ok": False, "detail": "formula mismatch p=%s" % row["p"]}
        notes.append("p=%s |V|=%s deg=3" % (row["p"], row["n"]))
    sys.path.insert(0, os.path.join(ROOT, "notebooks"))
    from fp2_isogeny_crosscheck import check_entry_09
    ok_ind, detail_ind = check_entry_09()
    if not ok_ind:
        return {"id": "09-phi2-vertex-degree", "ok": False, "detail": "independent F_p^2 check: " + detail_ind}
    return {
        "id": "09-phi2-vertex-degree",
        "ok": True,
        "detail": "; ".join(notes) + " | independent: " + detail_ind,
        "evaluation": "exact integer |V| = floor(p/12)+2 for live primes p == 11 (mod 12); general count floor(p/12)+e_2+e_3; degree multiplicity sum = 3; independent F_p^2 Phi_2 rebuild with weighted reciprocity",
    }


def check_13():
    script = r"""
import { PRIMES, buildGraph, walkInit, walkStep, massSum, firstJacobian } from "./site/fractals/genus2-richelot-humbert/richelot.js";
const out = [];
for (const p of PRIMES) {
  const g = buildGraph(p);
  let mass = walkInit(g, firstJacobian(g));
  const sums = [massSum(mass)];
  for (let t = 0; t < 24; t++) {
    mass = walkStep(g, mass, 0.18);
    sums.push(massSum(mass));
  }
  out.push({ p, n: g.n, sums });
}
console.log(JSON.stringify(out));
"""
    rows = node_json(script)
    worst = 0.0
    for row in rows:
        for s in row["sums"]:
            worst = max(worst, abs(float(s) - 1.0))
        if row["n"] <= 0:
            return {"id": "13-richelot-mass", "ok": False, "detail": "empty graph p=%s" % row["p"]}
    ok = worst < 1e-12
    if not ok:
        return {
            "id": "13-richelot-mass",
            "ok": False,
            "detail": "max |sum(mu) - 1| = %s" % worst,
            "evaluation": "exact probability conservation sum(mu)=1; finite-precision float64 walk mass",
        }
    sys.path.insert(0, os.path.join(ROOT, "notebooks"))
    from fp2_isogeny_crosscheck import check_entry_13
    ok_ind, detail_ind = check_entry_13()
    return {
        "id": "13-richelot-mass",
        "ok": ok_ind,
        "detail": "max |sum(mu) - 1| = %s | independent fixtures: %s" % (worst, detail_ind),
        "evaluation": "exact probability conservation sum(mu)=1; finite-precision float64 walk mass; independent 15-partition and Cartier-Manin seed fixtures",
    }


CHECKS = [check_07, check_09, check_10, check_11, check_12, check_13, check_14]


def run_all():
    results = []
    for fn in CHECKS:
        try:
            results.append(fn())
        except Exception as exc:
            results.append({"id": fn.__name__, "ok": False, "detail": str(exc)})
    return results


def main():
    print("backend: numpy=%s sympy=%s" % ("yes" if np is not None else "no", "yes" if sp is not None else "no"))
    results = run_all()
    fail = 0
    for r in results:
        status = "PASS" if r.get("ok") else "FAIL"
        if not r.get("ok"):
            fail += 1
        print("%s  %s  %s" % (status, r.get("id"), r.get("detail", "")))
    if fail:
        print("FAIL %d / %d" % (fail, len(results)))
        return 1
    print("PASS %d / %d" % (len(results), len(results)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
