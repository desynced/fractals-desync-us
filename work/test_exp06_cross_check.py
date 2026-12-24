#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-06-001 (Hyperbolic H3 Picard Group).
Full-chain B42 + B40 + N19: original recipe -> py_recipe_provenance -> independent exact
PSL(2, Z[i]), Float64, and Float32 group actions with full Picard fundamental domain
(removing U = diag(i, -i)) -> independent stratified Wilson 95% CIs & paired discordance
-> forged-outcome negative mutation test.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import copy
import json
import math
import os
import struct
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp06-reference-recipe.json")

checks = 0
def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)

def f32(x):
    try:
        return struct.unpack("<f", struct.pack("<f", float(x)))[0]
    except OverflowError:
        return math.copysign(float("inf"), x)

def cmp_val(a, b, rtol=1e-9, atol=1e-12, label="val"):
    if a is None or b is None:
        check(a is None and b is None, f"{label}: None mismatch {a!r} vs {b!r}")
        return
    check((a == 0.0) == (b == 0.0), f"{label}: zero vs nonzero mismatch {a!r} vs {b!r}")
    if a == 0.0:
        return
    if abs(a - b) <= atol:
        return
    rel = abs(a - b) / max(abs(a), abs(b))
    check(rel <= rtol, f"{label}: rel diff {rel} > {rtol} ({a!r} vs {b!r})")

MASK64 = (1 << 64) - 1
PCG_MULT = 6364136223846793005
TWO32 = 4294967296

class Pcg32Py:
    def __init__(self, seed_hex: str, stream: int = 1):
        seed64 = int(seed_hex, 16) & MASK64
        self.inc = ((stream << 1) | 1) & MASK64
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
    def next_int(self, bound: int) -> int:
        if bound == TWO32:
            return self.next_uint32()
        thresh = TWO32 % bound
        while True:
            r = self.next_uint32()
            if r >= thresh:
                return r % bound

GEN_EX = [
    ((1,0),(1,0),(0,0),(1,0)),
    ((1,0),(-1,0),(0,0),(1,0)),
    ((1,0),(0,1),(0,0),(1,0)),
    ((1,0),(0,-1),(0,0),(1,0)),
    ((0,0),(-1,0),(1,0),(0,0)),
    ((0,0),(1,0),(-1,0),(0,0)),
    ((0,1),(0,0),(0,0),(0,-1)),
    ((0,-1),(0,0),(0,0),(0,1)),
]
GEN_INV = [1, 0, 3, 2, 5, 4, 7, 6]
RELATOR = [4, 0, 4, 0, 4, 0]

def gadd(u, v): return (u[0]+v[0], u[1]+v[1])
def gmul(u, v): return (u[0]*v[0] - u[1]*v[1], u[0]*v[1] + u[1]*v[0])

def mat_mul_ex(A, B):
    return (
        gadd(gmul(A[0], B[0]), gmul(A[1], B[2])),
        gadd(gmul(A[0], B[1]), gmul(A[1], B[3])),
        gadd(gmul(A[2], B[0]), gmul(A[3], B[2])),
        gadd(gmul(A[2], B[1]), gmul(A[3], B[3])),
    )

def in_picard_domain_exact(xn, yn, tn, d):
    if d <= 0 or tn <= 0:
        return False
    if not (xn > 0 or (xn == 0 and yn >= 0)):
        return False
    return 2*abs(xn) <= d and 2*abs(yn) <= d and (xn*xn + yn*yn + tn*tn >= d*d)

def in_picard_domain_f64(p):
    x, y, t = p
    return t > 0 and (x > 0 or (x == 0 and y >= 0)) and abs(x) <= 0.5 and abs(y) <= 0.5 and (x*x + y*y + t*t >= 1.0)

def in_picard_domain_f32(p):
    x, y, t = f32(p[0]), f32(p[1]), f32(p[2])
    r2 = f32(f32(f32(x*x) + f32(y*y)) + f32(t*t))
    return t > f32(0) and (x > f32(0) or (x == f32(0) and y >= f32(0))) and abs(x) <= f32(0.5) and abs(y) <= f32(0.5) and r2 >= f32(1.0)

def apply_f64(g, p):
    a, b, c, d = [complex(z[0], z[1]) for z in g]
    z = complex(p[0], p[1])
    t = p[2]
    azb = a * z + b
    czd = c * z + d
    denom = abs(czd)**2 + (abs(c)**2) * t * t
    if not math.isfinite(denom):
        return "NONFINITE_VALUE", None
    if denom == 0.0:
        return "ZERO_DENOM", None
    zp = (azb * czd.conjugate() + a * c.conjugate() * t * t) / denom
    tp = t / denom
    if not (math.isfinite(zp.real) and math.isfinite(zp.imag) and math.isfinite(tp)):
        return "NONFINITE_VALUE", None
    return "OK", [zp.real, zp.imag, tp]

def cmul32(u, v):
    return (f32(f32(u[0]*v[0]) - f32(u[1]*v[1])), f32(f32(u[0]*v[1]) + f32(u[1]*v[0])))

def cadd32(u, v):
    return (f32(u[0] + v[0]), f32(u[1] + v[1]))

def apply_f32(g, p):
    x, y, t = f32(p[0]), f32(p[1]), f32(p[2])
    M = [(f32(z[0]), f32(z[1])) for z in g]
    azb = cadd32(cmul32(M[0], (x, y)), M[1])
    czd = cadd32(cmul32(M[2], (x, y)), M[3])
    c2 = f32(f32(M[2][0]*M[2][0]) + f32(M[2][1]*M[2][1]))
    t2 = f32(t*t)
    denom = f32(f32(f32(czd[0]*czd[0]) + f32(czd[1]*czd[1])) + f32(c2*t2))
    if not math.isfinite(denom):
        return "NONFINITE_VALUE", None
    if denom == 0.0:
        return "ZERO_DENOM", None
    t1 = cmul32(azb, (czd[0], f32(-czd[1])))
    ac = cmul32(M[0], (M[2][0], f32(-M[2][1])))
    nx = f32(f32(t1[0] + f32(ac[0]*t2)) / denom)
    ny = f32(f32(t1[1] + f32(ac[1]*t2)) / denom)
    nt = f32(t / denom)
    if not (math.isfinite(nx) and math.isfinite(ny) and math.isfinite(nt)):
        return "NONFINITE_VALUE", None
    return "OK", [nx, ny, nt]

def wilson95(k, n):
    if n == 0:
        return 0.0, 1.0
    z = 1.959963984540054
    z2 = z * z
    p = k / n
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    return max(0.0, center - half), min(1.0, center + half)

def paired_counts(rows, ka, kb):
    return (
        sum(1 for r in rows if (not r[ka]) and (not r[kb])),
        sum(1 for r in rows if (not r[ka]) and r[kb]),
        sum(1 for r in rows if r[ka] and (not r[kb])),
        sum(1 for r in rows if r[ka] and r[kb]),
    )

def main():
    with open(FIXTURE, "r", encoding="ascii") as fh:
        recipe = json.load(fh)
    with tempfile.TemporaryDirectory(prefix="exp06-py-") as td:
        out_json = os.path.join(td, "report.json")
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json], check=True, cwd=ROOT)
        with open(out_json, "r", encoding="ascii") as fh:
            report = json.load(fh)

    rhash, expected_schedule = verify_report_provenance(recipe, report)
    check(rhash == report["recipeHash"], "B34 provenance recipeHash")
    neg_checks = run_provenance_negative_tests(recipe, report)
    check(neg_checks >= 5, f"B34 negative provenance tests ({neg_checks})")

    # B40 Picard counterexample in Python
    check(in_picard_domain_exact(1, 1, 8, 4) is True, "B40 (1/4, 1/4, 2) in full PSL(2, Z[i]) F")
    check(in_picard_domain_exact(-1, -1, 8, 4) is False, "B40 (-1/4, -1/4, 2) excluded from F")

    def verify_scientific(rep_obj):
        strat = {}
        for item, row in zip(expected_schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            region = item["resolvedParams"]["region"]
            wlen = item["resolvedParams"]["wordLen"]
            tol = item["resolvedParams"]["driftTol"]
            den = 1000000
            if region == "interior":
                xn = 100000 + prng.next_int(250001)
                yn = prng.next_int(600001) - 300000
                tn = 1200000 + prng.next_int(800001)
            else:
                xn = 499999
                yn = prng.next_int(200001) - 100000
                rem = den*den - xn*xn - yn*yn
                t_est = math.isqrt(rem)
                if t_est * t_est < rem:
                    t_est += 1
                tn = t_est + 1

            w_seq = []
            prev = -1
            for _ in range(wlen):
                g = prng.next_int(8)
                if prev >= 0 and g == GEN_INV[prev]:
                    g = (g + 1) % 8
                w_seq.append(g)
                prev = g
            w_inv = [GEN_INV[g] for g in reversed(w_seq)]
            full_seq = w_seq + RELATOR + w_inv

            M = ((1,0),(0,0),(0,0),(1,0))
            for g in full_seq:
                M = mat_mul_ex(GEN_EX[g], M)
            check(M in (((1,0),(0,0),(0,0),(1,0)), ((-1,0),(0,0),(0,0),(-1,0))), "exact W*R*W^-1 = +-I")
            ex_in = in_picard_domain_exact(xn, yn, tn, den)
            check(row["exactInDomain"] == ex_in, "exactInDomain matches")

            p0 = [xn / den, yn / den, tn / den]
            p64 = list(p0)
            st64 = "OK"
            for g in full_seq:
                st64, p64 = apply_f64(GEN_EX[g], p64)
                if st64 != "OK":
                    break
            tf64 = (st64 != "OK")
            mis64 = (not tf64) and (in_picard_domain_f64(p64) != ex_in)
            drift64 = math.sqrt(sum((p64[i] - p0[i])**2 for i in range(3))) if not tf64 else None
            div64 = tf64 or (drift64 > tol) or mis64

            p32 = [f32(p0[0]), f32(p0[1]), f32(p0[2])]
            st32 = "OK"
            for g in full_seq:
                st32, p32 = apply_f32(GEN_EX[g], p32)
                if st32 != "OK":
                    break
            tf32 = (st32 != "OK")
            mis32 = (not tf32) and (in_picard_domain_f32(p32) != ex_in)
            drift32 = math.sqrt(sum((p32[i] - p0[i])**2 for i in range(3))) if not tf32 else None
            div32 = tf32 or (drift32 > tol) or mis32

            check(row["f64TrajectoryFailed"] == tf64, "f64TrajectoryFailed")
            check(row["f32TrajectoryFailed"] == tf32, "f32TrajectoryFailed")
            check(row["f64DomainMisclassified"] == mis64, "f64DomainMisclassified")
            check(row["f32DomainMisclassified"] == mis32, "f32DomainMisclassified")
            check(row["f64Diverged"] == div64, "f64Diverged")
            check(row["f32Diverged"] == div32, "f32Diverged")
            cmp_val(row["f64PointDrift"], drift64, rtol=1e-7, atol=1e-12, label="f64PointDrift")
            cmp_val(row["f32PointDrift"], drift32, rtol=1e-5, atol=1e-7, label="f32PointDrift")

            strat.setdefault((region, wlen), []).append({
                "f64TrajectoryFailed": tf64,
                "f32TrajectoryFailed": tf32,
                "f64DomainMisclassified": mis64,
                "f32DomainMisclassified": mis32,
                "f64Diverged": div64,
                "f32Diverged": div32,
            })

        all_rows = [r for rows in strat.values() for r in rows]
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat[(cell["region"], cell["wordLen"])]
            check(len(rows) == cell["n"], "stratified n")
            for field in ("f64TrajectoryFailed", "f32TrajectoryFailed", "f64DomainMisclassified", "f32DomainMisclassified", "f64Diverged", "f32Diverged"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(cell[field]["rate"], k / len(rows), rtol=1e-12, atol=1e-12, label=f"{field}.rate")
                cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
                cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")
            pd = cell["pairedF32vsF64Misclass"]
            n00, n01, n10, n11 = paired_counts(rows, "f32DomainMisclassified", "f64DomainMisclassified")
            check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), "pairedF32vsF64Misclass")
            cmp_val(pd["pairedRateDiff"], (n10 - n01) / len(rows), rtol=1e-12, atol=1e-12, label="pairedRateDiff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        n_tot = len(all_rows)
        check(pooled["n"] == n_tot, "pooled n")
        for fld, ck, rk in (
            ("f64TrajectoryFailed", "f64TrajectoryFailedCount", "f64TrajectoryFailedRate"),
            ("f32TrajectoryFailed", "f32TrajectoryFailedCount", "f32TrajectoryFailedRate"),
            ("f64DomainMisclassified", "f64DomainMisclassifiedCount", "f64DomainMisclassifiedRate"),
            ("f32DomainMisclassified", "f32DomainMisclassifiedCount", "f32DomainMisclassifiedRate"),
            ("f64Diverged", "f64DivergedCount", "f64DivergedRate"),
            ("f32Diverged", "f32DivergedCount", "f32DivergedRate"),
        ):
            cnt = sum(1 for r in all_rows if r[fld])
            check(pooled[ck] == cnt, f"pooled {ck}")
            cmp_val(pooled[rk], cnt / n_tot, rtol=1e-12, atol=1e-12, label=f"pooled {rk}")

    verify_scientific(report)

    # B42 negative forged-outcome mutation test
    forged = copy.deepcopy(report)
    forged["results"][0]["f32DomainMisclassified"] = not forged["results"][0]["f32DomainMisclassified"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["region"] == cell["region"] and r["wordLen"] == cell["wordLen"]]
        k = sum(1 for r in crows if r["f32DomainMisclassified"])
        lo, hi = wilson95(k, len(crows))
        cell["f32DomainMisclassified"] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        n00, n01, n10, n11 = paired_counts(crows, "f32DomainMisclassified", "f64DomainMisclassified")
        cell["pairedF32vsF64Misclass"] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
    f32_mc = sum(1 for r in forged["results"] if r["f32DomainMisclassified"])
    forged["summary"]["pooledDescriptive"]["f32DomainMisclassifiedCount"] = f32_mc
    forged["summary"]["pooledDescriptive"]["f32DomainMisclassifiedRate"] = f32_mc / len(forged["results"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    print(f"PASS test_exp06_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
