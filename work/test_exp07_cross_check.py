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
    coeffs = [0] * d

    def enum(k, w, acc):
        nonlocal best_v, best_d2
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
                    if d2 < best_d2 or (d2 == best_d2 and v < best_v):
                        best_v = v
                        best_d2 = d2
                else:
                    next_w = [w[r] - ck * Bred[k][r] for r in range(d)]
                    enum(k - 1, next_w, next_acc)

    enum(d - 1, y, Fraction(0))
    return best_v, best_d2


def numpy_f64_rounding_disagrees(B, y, v_exact):
    if not HAS_NUMPY:
        return None
    # B is column-major list of columns -> standard matrix M has columns B[j]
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


# ------------------------------------------------------------ CLI + Cross-Check Runner

def run_cli(args):
    return subprocess.run(["node", str(CLI)] + args, cwd=str(ROOT), capture_output=True, text=True)


def verify_recipe_against_python(recipe, label, tmpdir):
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
    recipe_hash = report["recipeHash"]
    samples = report["results"]
    ok(len(samples) > 0, f"{label}: non-empty sample results")

    # Cross-check every single sample from first principles
    counts = {
        "r_pf": 0, "b_pf": 0, "rb_pf": 0, "cvp_pf": 0,
        "r_cf": 0, "b_cf": 0, "rb_cf": 0, "cvp_cf": 0,
        "np_f64_r": 0,
    }
    for s in samples:
        seed_hex = derive_sample_seed(recipe_hash, s["sweepIndexTuple"], s["replicateIndex"])
        eq(s["seed"], seed_hex, f"{label}[{s['sampleIndex']}]: seed match")
        prng = PCG32(seed_hex)

        dim = s["dim"]
        skew = s["skew"]
        sigma = s["sigma"]
        noise_dist = s["noiseDistribution"]
        base_lat = s["baseLattice"]
        planted_bound = recipe.get("parameters", {}).get("plantedBound", 3)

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
        v_cvp, d2_cvp = decode_exact_cvp(Bred, gs_red, y, v_red_babai)

        d2_round = dist_sq_frac_int(y, v_round)
        d2_babai = dist_sq_frac_int(y, v_babai)
        d2_red = dist_sq_frac_int(y, v_red_babai)

        near_rel(s["cvpDist"], frac_sqrt_float(d2_cvp), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: cvpDist match")
        near_rel(s["roundingDist"], frac_sqrt_float(d2_round), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: roundingDist match")
        near_rel(s["babaiDist"], frac_sqrt_float(d2_babai), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: babaiDist match")
        near_rel(s["reducedBabaiDist"], frac_sqrt_float(d2_red), 1e-12, 1e-12, f"{label}[{s['sampleIndex']}]: reducedBabaiDist match")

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

        np_dis = numpy_f64_rounding_disagrees(B, y, v_round)
        if np_dis is not None:
            counts["np_f64_r"] += np_dis

    # Verify summary failure counts match independent Python tallies
    dec = report["summary"]["decoders"]
    eq(dec["rounding"]["plantedFailCount"], counts["r_pf"], f"{label}: summary rounding plantedFailCount")
    eq(dec["babai"]["plantedFailCount"], counts["b_pf"], f"{label}: summary babai plantedFailCount")
    eq(dec["reducedBabai"]["plantedFailCount"], counts["rb_pf"], f"{label}: summary reducedBabai plantedFailCount")
    eq(dec["exactCvp"]["plantedFailCount"], counts["cvp_pf"], f"{label}: summary exactCvp plantedFailCount")
    eq(dec["rounding"]["cvpFailCount"], counts["r_cf"], f"{label}: summary rounding cvpFailCount")
    eq(dec["babai"]["cvpFailCount"], counts["b_cf"], f"{label}: summary babai cvpFailCount")
    eq(dec["reducedBabai"]["cvpFailCount"], counts["rb_cf"], f"{label}: summary reducedBabai cvpFailCount")
    eq(dec["exactCvp"]["cvpFailCount"], counts["cvp_cf"], f"{label}: summary exactCvp cvpFailCount")

    # Verify CLI export in all 3 formats: json, csv, tex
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
            rows = list(csv.reader(io.StringIO(raw)))
            eq(len(rows), len(samples) + 1, f"{label}: CSV row count == header + samples")
            ok("kappaF" in rows[0] and "roundingCvpFail" in rows[0], f"{label}: CSV contains EXP-07-001 columns")
        elif fmt == "tex":
            ok("\\begin{table}" in raw and "\\begin{tikzpicture}" in raw, f"{label}: LaTeX has table + PGFPlots")
            ok("ylabel={kappaF}" in raw, f"{label}: PGFPlots plots kappaF")
            ok("decoders.rounding.cvpFailCount" in raw, f"{label}: LaTeX summary table includes decoder metrics")

    return report, counts


def main():
    with tempfile.TemporaryDirectory(prefix="exp07-xcheck-") as tmpdir:
        # 1. Reference 2D recipe (48 samples)
        ref_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
        rep2d, c2d = verify_recipe_against_python(ref_recipe, "ref-2d", tmpdir)

        # 2. 3D LLL + non-cubic sheared base lattice (27 samples)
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
        rep3d, c3d = verify_recipe_against_python(recipe_3d, "lll-3d", tmpdir)

        # 3. High-skew Float64 breakdown case (6 samples)
        recipe_hs = {
            "experimentSchemaVersion": 1,
            "experimentId": "EXP-07-001",
            "backend": "cpu-exact",
            "precision": "exact",
            "seed": 42,
            "replicates": 3,
            "sweep": [
                {"name": "skew", "values": [16, 20]},
                {"name": "sigma", "values": [0.2]},
            ],
            "parameters": {
                "dim": 2,
                "noiseDistribution": "gaussian",
                "plantedBound": 2,
                "baseLattice": "cubic",
            },
        }
        rep_hs, c_hs = verify_recipe_against_python(recipe_hs, "high-skew", tmpdir)
        ok(rep_hs["summary"]["pairedDisagreement"]["anyF64VsExact"]["count"] > 0,
           "high-skew: Node CLI detects cpu-f64 vs cpu-exact disagreement")
        if HAS_NUMPY:
            ok(c_hs["np_f64_r"] > 0, "high-skew: NumPy float64 also disagrees with exact at kappaF > 1e13")

        total_samples = len(rep2d["results"]) + len(rep3d["results"]) + len(rep_hs["results"])
        print(
            f"PASS test_exp07_cross_check.py: {total_samples} samples across 3 recipes "
            f"(2D Gauss, 3D LLL sheared, high-skew F64), {checks} independent Python"
            f"{'+NumPy' if HAS_NUMPY else ''} assertions passed"
        )


if __name__ == "__main__":
    main()
