#!/usr/bin/env python3
"""Independent Python (stdlib Fraction + NumPy) reference cross-check for EXP-07-001.

Re-implements the entire EXP-07-001 mathematical pipeline from first principles
without calling any JavaScript math helpers:
  - SplitMix64 + PCG32 deterministic per-sample PRNG
  - Exact unimodular shear generation and determinant / inverse over fractions.Fraction
  - Exact Frobenius condition number and orthogonality defect
  - Exact 2D Gauss reduction and higher-dim LLL reduction (delta = 3/4)
  - Exact basis-coordinate rounding, Babai nearest-plane, reduced Babai, and
    proven-complete bounded exact CVP sphere enumeration
  - Paired NumPy float64 diagnostic decoding check
  - End-to-end Node CLI verification (experiment run, validate, export json/csv/tex)

Run: python3 work/test_exp07_cross_check.py
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

import csv
import hashlib
import io
import json
import math
import os
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests

try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    np = None
    HAS_NUMPY = False

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "cli" / "fractals-cli.mjs"
FIXTURE = ROOT / "work" / "fixtures" / "exp07-reference-recipe.json"

MASK64 = (1 << 64) - 1
MASK32 = (1 << 32) - 1
SPLITMIX_GAMMA = 0x9E3779B97F4A7C15
PCG_MULT = 6364136223846793005
TWO32 = 1 << 32

checks = 0


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)


def eq(a, b, msg):
    global checks
    checks += 1
    if a != b:
        raise AssertionError(f"FAIL: {msg} (got {a!r}, expected {b!r})")


def near_rel(a, b, rtol, atol, msg):
    global checks
    checks += 1
    if not (math.isfinite(a) and math.isfinite(b)):
        raise AssertionError(f"FAIL: {msg} non-finite ({a!r}, {b!r})")
    tol = atol + rtol * abs(b)
    if abs(a - b) > tol:
        raise AssertionError(f"FAIL: {msg} (got {a}, expected {b}, tol={tol})")


# ------------------------------------------------------------ Independent PRNG (SplitMix64 + PCG32)

def splitmix64_next(state):
    s = (state + SPLITMIX_GAMMA) & MASK64
    z = s
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    z = z ^ (z >> 31)
    return s, z


def derive_sample_seed(recipe_hash, sweep_tuple, rep_idx):
    msg = f"fractals-exp-sample-v1|recipe={recipe_hash}|sweep={','.join(str(x) for x in sweep_tuple)}|rep={rep_idx}"
    digest = hashlib.sha256(msg.encode("utf-8")).hexdigest()
    _, mixed = splitmix64_next(int(digest[:16], 16))
    return f"{mixed:016x}"


class PCG32:
    def __init__(self, seed_hex, stream=1):
        seed64 = int(seed_hex, 16) & MASK64
        inc = ((stream << 1) | 1) & MASK64
        self.inc = inc
        self.state = 0
        self._step()
        self.state = (self.state + seed64) & MASK64
        self._step()

    def _step(self):
        old = self.state
        self.state = (old * PCG_MULT + self.inc) & MASK64
        return old

    def next_uint32(self):
        old = self._step()
        xorshifted = (((old >> 18) ^ old) >> 27) & MASK32
        rot = (old >> 59) & 31
        if rot == 0:
            return xorshifted
        return ((xorshifted >> rot) | ((xorshifted << (32 - rot)) & MASK32)) & MASK32

    def next_int(self, bound):
        if bound == TWO32:
            return self.next_uint32()
        threshold = TWO32 % bound
        while True:
            r = self.next_uint32()
            if r >= threshold:
                return r % bound


# ------------------------------------------------------------ Independent Exact Rational Lattice Engine

def round_half_up(r):
    # floor(r + 1/2)
    return math.floor(r + Fraction(1, 2))


def frac_sqrt_float(r):
    if r == 0:
        return 0.0
    bn = r.numerator.bit_length()
    bd = r.denominator.bit_length()
    k = (bn - bd) // 2
    if k > 0:
        scaled = float(Fraction(r.numerator, r.denominator << (2 * k)))
    elif k < 0:
        scaled = float(Fraction(r.numerator << (-2 * k), r.denominator))
    else:
        scaled = float(r)
    return math.sqrt(scaled) * (2.0 ** k)


def mat_vec_mul_int(B, z):
    d = len(B)
    out = [0] * d
    for j in range(d):
        zj = z[j]
        if zj == 0:
            continue
        col = B[j]
        for i in range(d):
            out[i] += col[i] * zj
    return out


def mat_mul_int(A, C):
    return [mat_vec_mul_int(A, col) for col in C]


def dot_int(u, v):
    return sum(a * b for a, b in zip(u, v))


def dot_frac(u, v):
    s = Fraction(0)
    for a, b in zip(u, v):
        s += a * b
    return s


def dist_sq_frac_int(y, v):
    s = Fraction(0)
    for yi, vi in zip(y, v):
        diff = yi - vi
        s += diff * diff
    return s


def mat_det_and_inv_exact(B):
    d = len(B)
    aug = [
        [Fraction(B[c][r]) for c in range(d)] + [Fraction(1 if r == c else 0) for c in range(d)]
        for r in range(d)
    ]
    det = Fraction(1)
    swaps = 0
    for col in range(d):
        pivot = next((r for r in range(col, d) if aug[r][col] != 0), -1)
        if pivot < 0:
            return 0, None
        if pivot != col:
            aug[col], aug[pivot] = aug[pivot], aug[col]
            swaps += 1
        pval = aug[col][col]
        det *= pval
        aug[col] = [x / pval for x in aug[col]]
        for r in range(d):
            if r == col or aug[r][col] == 0:
                continue
            f = aug[r][col]
            aug[r] = [aug[r][c] - f * aug[col][c] for c in range(2 * d)]
    if swaps % 2 == 1:
        det = -det
    inv = [[aug[r][d + c] for r in range(d)] for c in range(d)]
    return int(det), inv


def frobenius_cond_exact(B, Binv):
    nB2 = Fraction(sum(x * x for col in B for x in col))
    nBinv2 = sum(x * x for col in Binv for x in col)
    return frac_sqrt_float(nB2 * nBinv2)


def orthogonality_defect_exact(B, detB):
    prod = 1
    for col in B:
        prod *= dot_int(col, col)
    return frac_sqrt_float(Fraction(prod, detB * detB))


def get_base_lattice(dim, base_lattice):
    if base_lattice == "cubic":
        return [[1 if i == j else 0 for i in range(dim)] for j in range(dim)]
    if base_lattice == "sheared":
        if dim == 2:
            return [[2, 0], [1, 2]]
        if dim == 3:
            return [[2, 0, 0], [1, 2, 0], [1, 1, 2]]
        if dim == 4:
            return [[2, 0, 0, 0], [1, 2, 0, 0], [1, 1, 2, 0], [0, 1, 1, 2]]
    raise ValueError(f"unsupported base_lattice/dim: {base_lattice}/{dim}")


def generate_unimodular_shear(dim, skew, prng):
    perm = list(range(dim))
    for i in range(dim - 1, 0, -1):
        j = prng.next_int(i + 1)
        perm[i], perm[j] = perm[j], perm[i]
    P = []
    for j in range(dim):
        col = [0] * dim
        col[perm[j]] = 1 if prng.next_int(2) == 0 else -1
        P.append(col)
    if skew == 0:
        return P
    S = [[1 if i == j else 0 for i in range(dim)] for j in range(dim)]
    for _ in range(skew):
        for i in range(dim):
            for j in range(i + 1, dim):
                for k in range(dim):
                    S[j][k] += S[i][k]
        for i in range(dim):
            for j in range(i + 1, dim):
                for k in range(dim):
                    S[i][k] += S[j][k]
    return mat_mul_int(P, S)


def gram_schmidt_exact(B):
    d = len(B)
    Bstar = []
    Bstar_norm_sq = []
    mu = [[Fraction(0)] * d for _ in range(d)]
    for j in range(d):
        bj = [Fraction(x) for x in B[j]]
        v = list(bj)
        for i in range(j):
            m = dot_frac(bj, Bstar[i]) / Bstar_norm_sq[i]
            mu[j][i] = m
            if m != 0:
                v = [v[r] - m * Bstar[i][r] for r in range(d)]
        Bstar.append(v)
        Bstar_norm_sq.append(dot_frac(v, v))
    return Bstar, Bstar_norm_sq, mu


def gauss_reduce_2d_exact(B):
    R = [list(c) for c in B]
    while True:
        n0 = dot_int(R[0], R[0])
        n1 = dot_int(R[1], R[1])
        if n1 < n0:
            R[0], R[1] = R[1], R[0]
            n0, n1 = n1, n0
        q = round_half_up(Fraction(dot_int(R[0], R[1]), n0))
        if q == 0:
            break
        R[1] = [R[1][0] - q * R[0][0], R[1][1] - q * R[0][1]]
    return R, gram_schmidt_exact(R)


def lll_reduce_exact(B):
    d = len(B)
    R = [list(c) for c in B]
    gs = gram_schmidt_exact(R)
    k = 1
    while k < d:
        _, _, mu = gs
        for j in range(k - 1, -1, -1):
            m = mu[k][j]
            if abs(m) > Fraction(1, 2):
                q = round_half_up(m)
                if q != 0:
                    R[k] = [R[k][r] - q * R[j][r] for r in range(d)]
                    gs = gram_schmidt_exact(R)
                    _, _, mu = gs
        _, norms, mu = gs
        mkk1 = mu[k][k - 1]
        if norms[k] >= (Fraction(3, 4) - mkk1 * mkk1) * norms[k - 1]:
            k += 1
        else:
            R[k], R[k - 1] = R[k - 1], R[k]
            gs = gram_schmidt_exact(R)
            k = max(k - 1, 1)
    return R, gs


def reduce_basis_exact(B):
    return gauss_reduce_2d_exact(B) if len(B) == 2 else lll_reduce_exact(B)


def decode_rounding_exact(B, Binv, y):
    d = len(B)
    c = [Fraction(0)] * d
    for j in range(d):
        for i in range(d):
            c[i] += Binv[j][i] * y[j]
    z_hat = [round_half_up(x) for x in c]
    return mat_vec_mul_int(B, z_hat)


def decode_babai_exact(B, gs, y):
    d = len(B)
    Bstar, norms, _ = gs
    w = list(y)
    q = [0] * d
    for j in range(d - 1, -1, -1):
        cj = dot_frac(w, Bstar[j]) / norms[j]
        qj = round_half_up(cj)
        q[j] = qj
        if qj != 0:
            w = [w[r] - qj * B[j][r] for r in range(d)]
    return mat_vec_mul_int(B, q)


def decode_exact_cvp(Bred, gs, y, init_v):
    d = len(Bred)
    Bstar, norms, _ = gs
    best_v = list(init_v)
    best_d2 = dist_sq_frac_int(y, best_v)
    tie_count = 0
    coeffs = [0] * d

    def enum(k, w, acc):
        nonlocal best_v, best_d2, tie_count
        uk = dot_frac(w, Bstar[k]) / norms[k]
        rem = best_d2 - acc
        if rem < 0:
            return
        delta = rem / norms[k]
        m = 0 if delta == 0 else math.isqrt((delta.numerator + delta.denominator - 1) // delta.denominator)
        while m * m * delta.denominator < delta.numerator:
            m += 1
        center = round_half_up(uk)
        for step in range(m + 2):
            cands = [center] if step == 0 else [center + step, center - step]
            for ck in cands:
                diff = Fraction(ck) - uk
                next_acc = acc + diff * diff * norms[k]
                if next_acc > best_d2:
                    continue
                coeffs[k] = ck
                if k == 0:
                    v = mat_vec_mul_int(Bred, coeffs)
                    d2 = dist_sq_frac_int(y, v)
                    if d2 < best_d2:
                        best_v = v
                        best_d2 = d2
                        tie_count = 1
                    elif d2 == best_d2:
                        tie_count += 1
                        if v < best_v:
                            best_v = v
                else:
                    next_w = [w[r] - ck * Bred[k][r] for r in range(d)]
                    enum(k - 1, next_w, next_acc)

    enum(d - 1, y, Fraction(0))
    return best_v, best_d2, tie_count


def is_identity_int_mat(M):
    d = len(M)
    for c in range(d):
        for r in range(d):
            if M[c][r] != (1 if c == r else 0):
                return False
    return True


def decode_cvp_oracle_box_b0(B0, y):
    """Algorithmically independent exhaustive CVP oracle over B_0 using Cauchy-Schwarz bounds."""
    d = len(B0)
    _, B0inv = mat_det_and_inv_exact(B0)
    c = [Fraction(0)] * d
    for col in range(d):
        for row in range(d):
            c[row] += B0inv[col][row] * y[col]
    z_init = [round_half_up(x) for x in c]
    best_v = mat_vec_mul_int(B0, z_init)
    best_d2 = dist_sq_frac_int(y, best_v)
    tie_count = 0

    z_low = [0] * d
    z_high = [0] * d
    for row in range(d):
        row_norm_sq = sum(B0inv[col][row] * B0inv[col][row] for col in range(d))
        prod = row_norm_sq * best_d2
        m = 0 if prod == 0 else math.isqrt((prod.numerator + prod.denominator - 1) // prod.denominator)
        while m * m * prod.denominator < prod.numerator:
            m += 1
        fl = math.floor(c[row])
        z_low[row] = fl - m
        z_high[row] = fl + 1 + m

    z = [0] * d

    def scan(axis):
        nonlocal best_v, best_d2, tie_count
        if axis == d:
            v = mat_vec_mul_int(B0, z)
            d2 = dist_sq_frac_int(y, v)
            if d2 < best_d2:
                best_v = v
                best_d2 = d2
                tie_count = 1
            elif d2 == best_d2:
                tie_count += 1
                if v < best_v:
                    best_v = v
            return
        for zi in range(z_low[axis], z_high[axis] + 1):
            z[axis] = zi
            scan(axis + 1)

    scan(0)
    return best_v, best_d2, tie_count


def decode_cvp_oracle_b0(B0, y):
    if is_identity_int_mat(B0):
        d = len(B0)
        v = [0] * d
        tie_count = 1
        for i in range(d):
            fl = math.floor(y[i])
            frac = y[i] - fl
            twice = frac * 2
            if twice < 1:
                v[i] = fl
            elif twice > 1:
                v[i] = fl + 1
            else:
                v[i] = fl
                tie_count *= 2
        return v, dist_sq_frac_int(y, v), tie_count
    return decode_cvp_oracle_box_b0(B0, y)


def wilson_interval_95(k, n):
    """Independent Python Wilson 95% score interval matching site/fractals/experiments/stats.js."""
    if n <= 0:
        return 0.0, 1.0
    z = 1.959963984540054
    z2 = z * z
    p = k / n
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    return max(0.0, center - half), min(1.0, center + half)


def describe_noise_python(sigma, noise_dist):
    if sigma == 0:
        return 0.0, [0.0, 0.0]
    if noise_dist == "gaussian":
        sd = sigma * math.sqrt(1.0 - 1.0 / 1048576.0)
        b = sigma * 3069.0 / 512.0
        return sd, [-b, b]
    sd = sigma * math.sqrt((1.0 - 1.0 / 4194304.0) / 3.0)
    b = sigma * 2047.0 / 2048.0
    return sd, [-b, b]


VALID_F64_EXECUTION_STATUSES = {
    "NONE",
    "SINGULAR_F64_INVERSION",
    "GRAM_SCHMIDT_BREAKDOWN",
    "REDUCTION_ITERATION_LIMIT",
    "NONINTEGER_OUTPUT",
    "UNSAFE_INTEGER_OUTPUT",
}

VALID_F64_REASONS = {
    "NONE",
    "SINGULAR_F64_INVERSION",
    "GRAM_SCHMIDT_BREAKDOWN",
    "REDUCTION_ITERATION_LIMIT",
    "NONINTEGER_OUTPUT",
    "UNSAFE_INTEGER_OUTPUT",
    "DIFFERENT_LATTICE_POINT",
}


def numpy_f64_rounding_disagrees(B, y, v_exact):
    if not HAS_NUMPY:
        return None
    M = np.array(B, dtype=np.float64).T
    yf = np.array([float(x) for x in y], dtype=np.float64)
    try:
        Minv = np.linalg.inv(M)
    except np.linalg.LinAlgError:
        return 1
    z = np.floor(Minv @ yf + 0.5)
    if not np.all(np.isfinite(z)):
        return 1
    vf = M @ z
    if not np.all(np.isfinite(vf)):
        return 1
    for i, x in enumerate(vf):
        if abs(x - round(x)) > 1e-6 or int(round(x)) != v_exact[i]:
            return 1
    return 0


def paired_discordance_py(rows, key_a, key_b):
    n = len(rows)
    n00 = n01 = n10 = n11 = 0
    for r in rows:
        a = 1 if r[key_a] else 0
        b = 1 if r[key_b] else 0
        if a == 0 and b == 0:
            n00 += 1
        elif a == 0 and b == 1:
            n01 += 1
        elif a == 1 and b == 0:
            n10 += 1
        else:
            n11 += 1
    return {
        "n00": n00,
        "n01": n01,
        "n10": n10,
        "n11": n11,
        "discordantCount": n01 + n10,
        "discordanceRate": (n01 + n10) / n if n > 0 else 0.0,
        "pairedFailureRateDiff": (n10 - n01) / n if n > 0 else 0.0,
    }


# ------------------------------------------------------------ CLI + Cross-Check Runner

def run_cli(args):
    return subprocess.run(["node", str(CLI)] + args, cwd=str(ROOT), capture_output=True, text=True)


def verify_recipe_against_python(recipe, label, tmpdir, check_exports=True):
    rec_path = Path(tmpdir) / f"{label}-recipe.json"
    rep_path = Path(tmpdir) / f"{label}-report.json"
    rec_path.write_text(json.dumps(recipe, indent=2), encoding="utf-8")

    r_run = run_cli(["experiment", "run", "--recipe", str(rec_path), "--out", str(rep_path)])
    eq(r_run.returncode, 0, f"{label}: CLI experiment run exits 0 ({r_run.stderr})")

    r_val = run_cli(["experiment", "validate", str(rep_path)])
    eq(r_val.returncode, 0, f"{label}: CLI experiment validate exits 0 ({r_val.stderr})")
    ok("VALID" in r_val.stdout and "integrity ok" in r_val.stdout, f"{label}: CLI validate reports VALID + integrity ok")

    report = json.loads(rep_path.read_text(encoding="utf-8"))
    eq(report["status"], "PASS", f"{label}: report status PASS")
    _computed_hash, expected_schedule = verify_report_provenance(recipe, report)
    neg_passed = run_provenance_negative_tests(recipe, report)
    ok(neg_passed >= 5, f"{label}: provenance negative tests passed ({neg_passed})")
    samples = report["results"]
    ok(len(samples) > 0, f"{label}: non-empty sample results")

    # Cross-check every single sample from first principles + independent B_0 oracle
    counts = {
        "r_pf": 0, "b_pf": 0, "rb_pf": 0, "cvp_pf": 0,
        "r_cf": 0, "b_cf": 0, "rb_cf": 0, "cvp_cf": 0,
        "np_f64_r": 0,
    }
    py_cells = {}

    for exp_item, s in zip(expected_schedule, samples):
        rp = exp_item["resolvedParams"]
        seed_hex = exp_item["sampleSeed"]
        eq(s["seed"], seed_hex, f"{label}[{s['sampleIndex']}]: seed match")
        prng = PCG32(seed_hex)

        dim = rp.get("dim", 2)
        skew = rp["skew"]
        sigma = rp["sigma"]
        noise_dist = rp.get("noiseDistribution", "gaussian")
        base_lat = rp.get("baseLattice", "cubic")
        planted_bound = rp.get("plantedBound", 3)

        # N01 noise metadata
        exp_sd, exp_sup = describe_noise_python(sigma, noise_dist)
        near_rel(s["noiseStdDev"], exp_sd, 1e-12, 1e-15, f"{label}[{s['sampleIndex']}]: noiseStdDev")
        near_rel(s["noiseSupport"][0], exp_sup[0], 1e-12, 1e-15, f"{label}[{s['sampleIndex']}]: noiseSupport[0]")
        near_rel(s["noiseSupport"][1], exp_sup[1], 1e-12, 1e-15, f"{label}[{s['sampleIndex']}]: noiseSupport[1]")

        B0 = get_base_lattice(dim, base_lat)
        U = generate_unimodular_shear(dim, skew, prng)
        B = mat_mul_int(B0, U)
        detU, _ = mat_det_and_inv_exact(U)
        detB, Binv = mat_det_and_inv_exact(B)
        ok(detU in (-1, 1), f"{label}[{s['sampleIndex']}]: |det(U)| == 1")
        eq(s["detU"], detU, f"{label}[{s['sampleIndex']}]: detU match")
        eq(s["detB"], detB, f"{label}[{s['sampleIndex']}]: detB match")

        kappaF = frobenius_cond_exact(B, Binv)
        ortho_def = orthogonality_defect_exact(B, detB)
        near_rel(s["kappaF"], kappaF, 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: kappaF match")
        near_rel(s["orthogonalityDefect"], ortho_def, 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: orthogonalityDefect match")

        span = 2 * planted_bound + 1
        w_planted = [prng.next_int(span) - planted_bound for _ in range(dim)]
        v_planted = mat_vec_mul_int(B0, w_planted)

        if sigma == 0:
            e = [Fraction(0)] * dim
        else:
            sig_frac = Fraction(round(sigma * 1_000_000), 1_000_000)
            if noise_dist == "gaussian":
                e = []
                for _ in range(dim):
                    acc = sum(2 * prng.next_int(1024) - 1023 for _ in range(12))
                    e.append(sig_frac * Fraction(acc, 2048))
            else:
                e = [sig_frac * Fraction(2 * prng.next_int(2048) - 2047, 2048) for _ in range(dim)]

        y = [Fraction(v_planted[i]) + e[i] for i in range(dim)]

        gs_skew = gram_schmidt_exact(B)
        v_round = decode_rounding_exact(B, Binv, y)
        v_babai = decode_babai_exact(B, gs_skew, y)
        Bred, gs_red = reduce_basis_exact(B)
        _, Bred_inv = mat_det_and_inv_exact(Bred)
        red_kappa = frobenius_cond_exact(Bred, Bred_inv)
        near_rel(s["reducedKappaF"], red_kappa, 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: reducedKappaF match")

        v_red_babai = decode_babai_exact(Bred, gs_red, y)
        v_cvp, d2_cvp, tie_count = decode_exact_cvp(Bred, gs_red, y, v_red_babai)

        # B22: Independent Python B_0 exhaustive oracle verification on every sample!
        ora_v, ora_d2, ora_ties = decode_cvp_oracle_b0(B0, y)
        eq(v_cvp, ora_v, f"{label}[{s['sampleIndex']}]: Python CVP == independent B_0 oracle v")
        eq(d2_cvp, ora_d2, f"{label}[{s['sampleIndex']}]: Python CVP == independent B_0 oracle distSq")
        eq(tie_count, ora_ties, f"{label}[{s['sampleIndex']}]: Python CVP == independent B_0 oracle tieCount")

        d2_noise = dot_frac(e, e)
        d2_round = dist_sq_frac_int(y, v_round)
        d2_babai = dist_sq_frac_int(y, v_babai)
        d2_red = dist_sq_frac_int(y, v_red_babai)

        near_rel(s["cvpDist"], frac_sqrt_float(d2_cvp), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: cvpDist match")
        near_rel(s["roundingDist"], frac_sqrt_float(d2_round), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: roundingDist match")
        near_rel(s["babaiDist"], frac_sqrt_float(d2_babai), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: babaiDist match")
        near_rel(s["reducedBabaiDist"], frac_sqrt_float(d2_red), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: reducedBabaiDist match")

        # N02 Voronoi tie & optimality fields
        eq(s["plantedIsCvpOptimal"], d2_noise == d2_cvp, f"{label}[{s['sampleIndex']}]: plantedIsCvpOptimal")
        eq(s["cvpTieCount"], ora_ties, f"{label}[{s['sampleIndex']}]: cvpTieCount == B_0 oracle")
        eq(s["cvpUnique"], ora_ties == 1, f"{label}[{s['sampleIndex']}]: cvpUnique")
        eq(s["cvpOracleAgreed"], 1, f"{label}[{s['sampleIndex']}]: cvpOracleAgreed == 1")

        # N03 valid f64 reason codes
        ok(s["roundingF64Reason"] in VALID_F64_REASONS, f"{label}[{s['sampleIndex']}]: roundingF64Reason valid")
        ok(s["babaiF64Reason"] in VALID_F64_REASONS, f"{label}[{s['sampleIndex']}]: babaiF64Reason valid")
        ok(s["reducedBabaiF64Reason"] in VALID_F64_REASONS, f"{label}[{s['sampleIndex']}]: reducedBabaiF64Reason valid")
        # N03: execution status independent of output disagreement; NONE status implies NONE reason
        for dk in ("rounding", "babai", "reducedBabai"):
            st = s[dk + "F64ExecutionStatus"]
            ok(st in VALID_F64_EXECUTION_STATUSES, f"{label}[{s['sampleIndex']}]: {dk}F64ExecutionStatus valid")
            if st == "NONE":
                ok(s[dk + "F64Reason"] in ("NONE", "DIFFERENT_LATTICE_POINT"),
                   f"{label}[{s['sampleIndex']}]: {dk} clean execution only disagrees via DIFFERENT_LATTICE_POINT")
            if s[dk + "F64Disagree"] == 0:
                eq(s[dk + "F64Reason"], "NONE", f"{label}[{s['sampleIndex']}]: {dk} agreement implies reason NONE")

        r_pf = 0 if v_round == v_planted else 1
        b_pf = 0 if v_babai == v_planted else 1
        rb_pf = 0 if v_red_babai == v_planted else 1
        c_pf = 0 if v_cvp == v_planted else 1

        r_cf = 1 if d2_round > d2_cvp else 0
        b_cf = 1 if d2_babai > d2_cvp else 0
        rb_cf = 1 if d2_red > d2_cvp else 0
        c_cf = 0

        eq(s["roundingPlantedFail"], r_pf, f"{label}[{s['sampleIndex']}]: roundingPlantedFail")
        eq(s["babaiPlantedFail"], b_pf, f"{label}[{s['sampleIndex']}]: babaiPlantedFail")
        eq(s["reducedBabaiPlantedFail"], rb_pf, f"{label}[{s['sampleIndex']}]: reducedBabaiPlantedFail")
        eq(s["exactCvpPlantedFail"], c_pf, f"{label}[{s['sampleIndex']}]: exactCvpPlantedFail")
        eq(s["roundingCvpFail"], r_cf, f"{label}[{s['sampleIndex']}]: roundingCvpFail")
        eq(s["babaiCvpFail"], b_cf, f"{label}[{s['sampleIndex']}]: babaiCvpFail")
        eq(s["reducedBabaiCvpFail"], rb_cf, f"{label}[{s['sampleIndex']}]: reducedBabaiCvpFail")
        eq(s["exactCvpCvpFail"], c_cf, f"{label}[{s['sampleIndex']}]: exactCvpCvpFail")
        eq(s["disagreeRoundingVsBabai"], 0 if v_round == v_babai else 1, f"{label}[{s['sampleIndex']}]: disagreeRoundingVsBabai")
        eq(s["disagreeBabaiVsReduced"], 0 if v_babai == v_red_babai else 1, f"{label}[{s['sampleIndex']}]: disagreeBabaiVsReduced")
        eq(s["disagreeReducedVsCvp"], 0 if v_red_babai == v_cvp else 1, f"{label}[{s['sampleIndex']}]: disagreeReducedVsCvp")

        counts["r_pf"] += r_pf
        counts["b_pf"] += b_pf
        counts["rb_pf"] += rb_pf
        counts["cvp_pf"] += c_pf
        counts["r_cf"] += r_cf
        counts["b_cf"] += b_cf
        counts["rb_cf"] += rb_cf
        counts["cvp_cf"] += c_cf

        cell_key = (dim, base_lat, noise_dist, skew, sigma)
        py_cells.setdefault(cell_key, []).append(s)

        np_dis = numpy_f64_rounding_disagrees(B, y, v_round)
        if np_dis is not None:
            counts["np_f64_r"] += np_dis

    # N03: f64ExecutionStatusCounts recomputed independently per cell and pooled
    for dec_name in ("rounding", "babai", "reducedBabai"):
        pooled_exp = {}
        for smp in samples:
            st = smp[dec_name + "F64ExecutionStatus"]
            if st != "NONE":
                pooled_exp[st] = pooled_exp.get(st, 0) + 1
        eq(report["summary"]["pooledDescriptive"]["decoders"][dec_name]["f64ExecutionStatusCounts"], pooled_exp,
           f"{label}: pooled {dec_name} f64ExecutionStatusCounts")
        for cell in report["summary"]["stratified"]:
            rows_c = [smp for smp in samples if smp["dim"] == cell["dim"] and smp["baseLattice"] == cell["baseLattice"]
                      and smp["noiseDistribution"] == cell["noiseDistribution"] and smp["skew"] == cell["skew"]
                      and smp["sigma"] == cell["sigma"]]
            exp_c = {}
            for smp in rows_c:
                st = smp[dec_name + "F64ExecutionStatus"]
                if st != "NONE":
                    exp_c[st] = exp_c.get(st, 0) + 1
            eq(cell["decoders"][dec_name]["f64ExecutionStatusCounts"], exp_c,
               f"{label}[{cell['key']}]: {dec_name} f64ExecutionStatusCounts")

    # B22 renamed invariants
    inv = report["summary"]["invariants"]
    eq(inv["allCvpDistancesConsistent"], True, f"{label}: allCvpDistancesConsistent == True")
    eq(inv["allCvpOracleOptimal"], True, f"{label}: allCvpOracleOptimal == True")
    ok("allExactCvpOptimal" not in inv, f"{label}: old self-referential invariant key removed")

    # B23: Verify pooledDescriptive counts match & have NO pooled Wilson CIs
    pdec = report["summary"]["pooledDescriptive"]["decoders"]
    ok("cvpFailWilson95" not in pdec["rounding"], f"{label}: pooledDescriptive has no pooled Wilson CI")
    eq(pdec["rounding"]["plantedFailCount"], counts["r_pf"], f"{label}: pooled rounding plantedFailCount")
    eq(pdec["babai"]["plantedFailCount"], counts["b_pf"], f"{label}: pooled babai plantedFailCount")
    eq(pdec["reducedBabai"]["plantedFailCount"], counts["rb_pf"], f"{label}: pooled reducedBabai plantedFailCount")
    eq(pdec["exactCvp"]["plantedFailCount"], counts["cvp_pf"], f"{label}: pooled exactCvp plantedFailCount")
    eq(pdec["rounding"]["cvpFailCount"], counts["r_cf"], f"{label}: pooled rounding cvpFailCount")
    eq(pdec["babai"]["cvpFailCount"], counts["b_cf"], f"{label}: pooled babai cvpFailCount")
    eq(pdec["reducedBabai"]["cvpFailCount"], counts["rb_cf"], f"{label}: pooled reducedBabai cvpFailCount")
    eq(pdec["exactCvp"]["cvpFailCount"], counts["cvp_cf"], f"{label}: pooled exactCvp cvpFailCount")

    # B23: Independent Python recalculation of stratified per-cell stats, Wilson 95% CIs, and directional paired discordance
    strat = report["summary"]["stratified"]
    eq(len(strat), len(py_cells), f"{label}: stratified cell count matches Python grouping")
    for cell in strat:
        ckey = (cell["dim"], cell["baseLattice"], cell["noiseDistribution"], cell["skew"], cell["sigma"])
        ok(ckey in py_cells, f"{label}: stratified cell key {ckey} exists")
        rows = py_cells[ckey]
        n = len(rows)
        eq(cell["n"], n, f"{label}[{cell['key']}]: cell n")

        for dec_name, pf_k, cf_k in (
            ("rounding", "roundingPlantedFail", "roundingCvpFail"),
            ("babai", "babaiPlantedFail", "babaiCvpFail"),
            ("reducedBabai", "reducedBabaiPlantedFail", "reducedBabaiCvpFail"),
            ("exactCvp", "exactCvpPlantedFail", "exactCvpCvpFail"),
        ):
            pf_cnt = sum(r[pf_k] for r in rows)
            cf_cnt = sum(r[cf_k] for r in rows)
            dblock = cell["decoders"][dec_name]
            eq(dblock["plantedFailCount"], pf_cnt, f"{label}[{cell['key']}].{dec_name}.plantedFailCount")
            eq(dblock["cvpFailCount"], cf_cnt, f"{label}[{cell['key']}].{dec_name}.cvpFailCount")
            p_lo, p_hi = wilson_interval_95(pf_cnt, n)
            c_lo, c_hi = wilson_interval_95(cf_cnt, n)
            near_rel(dblock["plantedFailWilson95"]["low"], p_lo, 1e-12, 1e-12, f"{label}[{cell['key']}].{dec_name}.plantedFailWilson95.low")
            near_rel(dblock["plantedFailWilson95"]["high"], p_hi, 1e-12, 1e-12, f"{label}[{cell['key']}].{dec_name}.plantedFailWilson95.high")
            near_rel(dblock["cvpFailWilson95"]["low"], c_lo, 1e-12, 1e-12, f"{label}[{cell['key']}].{dec_name}.cvpFailWilson95.low")
            near_rel(dblock["cvpFailWilson95"]["high"], c_hi, 1e-12, 1e-12, f"{label}[{cell['key']}].{dec_name}.cvpFailWilson95.high")

        # Directional paired discordance (cvpFail & plantedFail)
        for cat_name, pairs in (
            ("cvpFail", [
                ("roundingVsBabai", "roundingCvpFail", "babaiCvpFail"),
                ("babaiVsReduced", "babaiCvpFail", "reducedBabaiCvpFail"),
                ("reducedVsCvp", "reducedBabaiCvpFail", "exactCvpCvpFail"),
            ]),
            ("plantedFail", [
                ("roundingVsBabai", "roundingPlantedFail", "babaiPlantedFail"),
                ("babaiVsReduced", "babaiPlantedFail", "reducedBabaiPlantedFail"),
                ("reducedVsCvp", "reducedBabaiPlantedFail", "exactCvpPlantedFail"),
            ]),
        ):
            for pname, ka, kb in pairs:
                exp_pd = paired_discordance_py(rows, ka, kb)
                got_pd = cell["pairedDiscordance"][cat_name][pname]
                eq(got_pd["n00"], exp_pd["n00"], f"{label}[{cell['key']}].{cat_name}.{pname}.n00")
                eq(got_pd["n01"], exp_pd["n01"], f"{label}[{cell['key']}].{cat_name}.{pname}.n01")
                eq(got_pd["n10"], exp_pd["n10"], f"{label}[{cell['key']}].{cat_name}.{pname}.n10")
                eq(got_pd["n11"], exp_pd["n11"], f"{label}[{cell['key']}].{cat_name}.{pname}.n11")
                near_rel(got_pd["pairedFailureRateDiff"], exp_pd["pairedFailureRateDiff"], 1e-12, 1e-12,
                         f"{label}[{cell['key']}].{cat_name}.{pname}.pairedFailureRateDiff")

    if check_exports:
        for fmt in ("json", "csv", "tex"):
            out_path = Path(tmpdir) / f"{label}-export.{fmt}"
            r_exp = run_cli(["experiment", "export", str(rep_path), "--format", fmt, "--out", str(out_path)])
            eq(r_exp.returncode, 0, f"{label}: CLI export --format {fmt} exits 0 ({r_exp.stderr})")
            raw = out_path.read_text(encoding="utf-8")
            if fmt == "json":
                parsed = json.loads(raw)
                eq(parsed["resultHash"], report["resultHash"], f"{label}: JSON export resultHash matches")
            elif fmt == "csv":
                ok("\r\n" in out_path.read_bytes().decode("ascii"), f"{label}: CSV uses RFC 4180 CRLF")
                manifest_lines = [ln for ln in raw.splitlines() if ln.startswith("# ")]
                ok(any(ln == f"# recipeHash,{report['recipeHash']}" for ln in manifest_lines), f"{label}: CSV manifest includes recipeHash")
                ok(any(ln == f"# resultHash,{report['resultHash']}" for ln in manifest_lines), f"{label}: CSV manifest includes resultHash")
                data_raw = "\r\n".join(ln for ln in raw.splitlines() if not ln.startswith("# "))
                rows_csv = list(csv.reader(io.StringIO(data_raw)))
                eq(len(rows_csv), len(samples) + 1, f"{label}: CSV row count == header + samples")
                ok("recipeHash" in rows_csv[0] and "resultHash" in rows_csv[0] and "kappaF" in rows_csv[0] and "roundingF64Reason" in rows_csv[0], f"{label}: CSV contains EXP-07-001 columns")
            elif fmt == "tex":
                ok("\\begin{table}" in raw and "\\begin{tikzpicture}" in raw, f"{label}: LaTeX has table + PGFPlots")
                ok("ylabel={kappaF}" in raw, f"{label}: PGFPlots plots kappaF")
                ok("pooledDescriptive.decoders.rounding.cvpFailCount" in raw, f"{label}: LaTeX summary includes pooledDescriptive")

    return report, counts


def verify_exact_voronoi_ties():
    """Verify exact Voronoi-boundary ties (cvpTieCount > 1, cvpUnique == False) in Python & Node."""
    for dim in (2, 3, 4):
        I = get_base_lattice(dim, "cubic")
        gs = gram_schmidt_exact(I)
        y_tie = [Fraction(1, 2)] * dim
        init_v = [1] * dim
        v_cvp, d2_cvp, ties = decode_exact_cvp(I, gs, y_tie, init_v)
        ora_v, ora_d2, ora_ties = decode_cvp_oracle_b0(I, y_tie)
        box_v, box_d2, box_ties = decode_cvp_oracle_box_b0(I, y_tie)
        expected_ties = 1 << dim
        eq(v_cvp, [0] * dim, f"tie-dim{dim}: lex-smallest [0..0]")
        eq(ties, expected_ties, f"tie-dim{dim}: sphere enum tieCount == 2^{dim}")
        eq(ora_v, v_cvp, f"tie-dim{dim}: cubic oracle agrees")
        eq(ora_ties, expected_ties, f"tie-dim{dim}: cubic oracle tieCount == 2^{dim}")
        eq(box_v, v_cvp, f"tie-dim{dim}: box oracle agrees")
        eq(box_ties, expected_ties, f"tie-dim{dim}: box oracle tieCount == 2^{dim}")
        eq(d2_cvp, Fraction(dim, 4), f"tie-dim{dim}: d^2 == {dim}/4")
        eq(ora_d2, d2_cvp, f"tie-dim{dim}: oracle d^2 match")
        eq(box_d2, d2_cvp, f"tie-dim{dim}: box oracle d^2 match")

    # Cross-check Node decodeExactCvp + decodeCvpOracleB0 on exact 2D/3D/4D ties
    js_probe = (
        "import { getBaseLattice, gramSchmidtExact, decodeExactCvp, decodeCvpOracleB0, rat } "
        "from './site/fractals/experiments/entries/exp07_lwe.js';"
        "const out = [2, 3, 4].map((d) => {"
        "  const I = getBaseLattice(d, 'cubic');"
        "  const y = Array.from({ length: d }, () => rat(1n, 2n));"
        "  const c = decodeExactCvp(I, gramSchmidtExact(I), y, Array(d).fill(1n));"
        "  const o = decodeCvpOracleB0(I, y);"
        "  return { d, v: c.v.map(Number), tieCount: c.tieCount, cvpUnique: c.tieCount === 1, oraTies: o.tieCount };"
        "});"
        "console.log(JSON.stringify(out));"
    )
    r = subprocess.run(["node", "--input-type=module", "-e", js_probe], cwd=str(ROOT), capture_output=True, text=True)
    eq(r.returncode, 0, f"Node exact Voronoi tie probe exited 0 ({r.stderr})")
    parsed = json.loads(r.stdout)
    for row in parsed:
        d = row["d"]
        eq(row["v"], [0] * d, f"Node tie-dim{d}: lex-smallest [0..0]")
        eq(row["tieCount"], 1 << d, f"Node tie-dim{d}: tieCount == 2^{d}")
        eq(row["cvpUnique"], False, f"Node tie-dim{d}: cvpUnique == False")
        eq(row["oraTies"], 1 << d, f"Node tie-dim{d}: oracle tieCount == 2^{d}")


def verify_strict_sigma_grid(tmpdir):
    """B24 strict canonical 6-decimal sigma grid: CLI must accept/reject the 6 counterexamples."""
    cases = [
        ("0.15", True),
        ("0.000001", True),
        ("0.0000005", False),
        ("1e-16", False),
        ("0.1500000000000001", False),
        (repr(0.1 + 0.2), False),
    ]
    for lit, accept in cases:
        rec = Path(tmpdir) / "b24-recipe.json"
        rec.write_text(
            '{"experimentSchemaVersion": 1, "experimentId": "EXP-07-001", "backend": "cpu-exact", '
            '"precision": "exact", "seed": 1, "replicates": 1, "sweep": [{"name": "sigma", "values": [' + lit + ']}], '
            '"parameters": {"dim": 2, "noiseDistribution": "gaussian", "plantedBound": 1, "baseLattice": "cubic"}}',
            encoding="utf-8",
        )
        out = Path(tmpdir) / "b24-report.json"
        r = run_cli(["experiment", "run", "--recipe", str(rec), "--out", str(out)])
        if accept:
            eq(r.returncode, 0, f"B24 strict grid: sigma {lit} accepted by CLI")
        else:
            ok(r.returncode != 0 and "6-decimal" in (r.stderr + r.stdout), f"B24 strict grid: sigma {lit} rejected by CLI")


def main():
    verify_exact_voronoi_ties()

    with tempfile.TemporaryDirectory(prefix="exp07-xcheck-") as tmpdir:
        verify_strict_sigma_grid(tmpdir)
        # 1. Reference 2D Gauss recipe (48 samples, cubic, gaussian)
        ref_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
        rep2d, _ = verify_recipe_against_python(ref_recipe, "ref-2d", tmpdir, check_exports=True)

        # 2. 3D LLL + non-cubic sheared base lattice (27 samples, sheared, gaussian)
        recipe_3d = {
            "experimentSchemaVersion": 1,
            "experimentId": "EXP-07-001",
            "backend": "cpu-exact",
            "precision": "exact",
            "seed": 9001,
            "replicates": 3,
            "sweep": [
                {"name": "skew", "values": [0, 1, 3]},
                {"name": "sigma", "values": [0, 0.2, 0.4]},
            ],
            "parameters": {
                "dim": 3,
                "noiseDistribution": "gaussian",
                "plantedBound": 2,
                "baseLattice": "sheared",
            },
        }
        rep3d, _ = verify_recipe_against_python(recipe_3d, "lll-3d", tmpdir, check_exports=True)

        # 3. 4D LLL + exact CVP verified against independent B_0 exhaustive box oracle (8 samples, sheared, gaussian)
        recipe_4d = {
            "experimentSchemaVersion": 1,
            "experimentId": "EXP-07-001",
            "backend": "cpu-exact",
            "precision": "exact",
            "seed": 4040,
            "replicates": 2,
            "sweep": [
                {"name": "skew", "values": [0, 2]},
                {"name": "sigma", "values": [0, 0.25]},
            ],
            "parameters": {
                "dim": 4,
                "noiseDistribution": "gaussian",
                "plantedBound": 1,
                "baseLattice": "sheared",
            },
        }
        rep4d, _ = verify_recipe_against_python(recipe_4d, "lll-4d", tmpdir, check_exports=False)

        # 4. Uniform noise + zero and near-zero sigma (0 and 0.000001) (12 samples, 3D cubic, uniform)
        recipe_unif = {
            "experimentSchemaVersion": 1,
            "experimentId": "EXP-07-001",
            "backend": "cpu-exact",
            "precision": "exact",
            "seed": 7777,
            "replicates": 2,
            "sweep": [
                {"name": "skew", "values": [0, 2]},
                {"name": "sigma", "values": [0, 0.000001, 0.4]},
            ],
            "parameters": {
                "dim": 3,
                "noiseDistribution": "uniform",
                "plantedBound": 2,
                "baseLattice": "cubic",
            },
        }
        rep_unif, _ = verify_recipe_against_python(recipe_unif, "unif-3d", tmpdir, check_exports=False)
        for s in rep_unif["results"]:
            if s["sigma"] == 0.000001:
                eq(s["exactCvpPlantedFail"], 0, "near-zero sigma=1e-6 exact CVP recovers planted point")
                eq(s["plantedIsCvpOptimal"], True, "near-zero sigma=1e-6 plantedIsCvpOptimal == True")

        # 5. Max supported skew (skew=24) + Float64 breakdown reason codes (4 samples, 2D cubic)
        recipe_hs = {
            "experimentSchemaVersion": 1,
            "experimentId": "EXP-07-001",
            "backend": "cpu-exact",
            "precision": "exact",
            "seed": 42,
            "replicates": 2,
            "sweep": [
                {"name": "skew", "values": [16, 24]},
                {"name": "sigma", "values": [0.2]},
            ],
            "parameters": {
                "dim": 2,
                "noiseDistribution": "gaussian",
                "plantedBound": 2,
                "baseLattice": "cubic",
            },
        }
        rep_hs, c_hs = verify_recipe_against_python(recipe_hs, "max-skew", tmpdir, check_exports=False)
        ok(rep_hs["summary"]["pooledDescriptive"]["pairedDisagreement"]["anyF64VsExact"]["count"] > 0,
           "max-skew: Node CLI detects cpu-f64 vs cpu-exact disagreement")
        ok(any(s["roundingF64Reason"] != "NONE" for s in rep_hs["results"]),
           "max-skew: Node CLI records non-NONE roundingF64Reason")
        if HAS_NUMPY:
            ok(c_hs["np_f64_r"] > 0, "max-skew: NumPy float64 also disagrees with exact at skew=16..24")

        total_samples = (
            len(rep2d["results"])
            + len(rep3d["results"])
            + len(rep4d["results"])
            + len(rep_unif["results"])
            + len(rep_hs["results"])
        )
        print(
            f"PASS test_exp07_cross_check.py: {total_samples} samples across 5 recipes "
            f"(2D Gauss, 3D LLL sheared, 4D LLL sheared + B0 oracle, 3D uniform + near-zero sigma, max-skew=24 F64) "
            f"+ 2D/3D/4D exact Voronoi ties + B24 strict sigma grid, {checks} independent Python"
            f"{'+NumPy' if HAS_NUMPY else ''} assertions passed"
        )


if __name__ == "__main__":
    main()
