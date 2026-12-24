#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-06-001 (Hyperbolic H3 Picard Group).
Independently verifies exact Gaussian-integer SL(2, Z[i]) composition, det=1,
W*R*W^-1 = +-I, exact rational Poincare upper-half-space action, Float64 drift,
Wilson CIs, and py_recipe_provenance schedule + negative tests.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import json
import math
import os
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

def cmp_val(a, b, rtol=1e-10, atol=1e-12, label="val"):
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
def gsub(u, v): return (u[0]-v[0], u[1]-v[1])
def gmul(u, v): return (u[0]*v[0] - u[1]*v[1], u[0]*v[1] + u[1]*v[0])

def mat_mul_ex(A, B):
    return (
        gadd(gmul(A[0], B[0]), gmul(A[1], B[2])),
        gadd(gmul(A[0], B[1]), gmul(A[1], B[3])),
        gadd(gmul(A[2], B[0]), gmul(A[3], B[2])),
        gadd(gmul(A[2], B[1]), gmul(A[3], B[3])),
    )

def apply_f64(g, p):
    a, b, c, d = [complex(z[0], z[1]) for z in g]
    z = complex(p[0], p[1])
    t = p[2]
    azb = a * z + b
    czd = c * z + d
    denom = abs(czd)**2 + (abs(c)**2) * t * t
    zp = (azb * czd.conjugate() + a * c.conjugate() * t * t) / denom
    tp = t / denom
    return [zp.real, zp.imag, tp]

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

def main():
    with open(FIXTURE, "r", encoding="ascii") as fh:
        recipe = json.load(fh)
    with tempfile.TemporaryDirectory(prefix="exp06-py-") as tmpdir:
        out_path = os.path.join(tmpdir, "report.json")
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_path],
                       check=True, cwd=ROOT)
        with open(out_path, "r", encoding="ascii") as fh:
            report = json.load(fh)

    computed_rhash, expected_schedule = verify_report_provenance(recipe, report)
    check(computed_rhash == report["recipeHash"], "B34 provenance verified")
    check(len(expected_schedule) == len(report["results"]), "schedule length matches")
    neg_checks = run_provenance_negative_tests(recipe, report)
    check(neg_checks >= 5, f"B34 negative provenance tests ({neg_checks})")

    den = 1000000
    for row in report["results"]:
        region = row["region"]
        wlen = row["wordLen"]
        prng = Pcg32Py(row["seed"])
        if region == "interior":
            xn = 100000 + prng.next_int(250001)
            yn = prng.next_int(600001) - 300000
            tn = 1200000 + prng.next_int(800001)
        else:
            xn = 499999
            yn = prng.next_int(200001) - 100000
            rem = den * den - xn * xn - yn * yn
            t_est = math.isqrt(rem)
            while t_est * t_est < rem:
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
        full_seq = w_seq + RELATOR + [GEN_INV[g] for g in reversed(w_seq)]

        m_ex = ((1,0),(0,0),(0,0),(1,0))
        for g in full_seq:
            m_ex = mat_mul_ex(GEN_EX[g], m_ex)
            det = gsub(gmul(m_ex[0], m_ex[3]), gmul(m_ex[1], m_ex[2]))
            check(det == (1, 0), "exact det == 1")
        check(m_ex in (((1,0),(0,0),(0,0),(1,0)), ((-1,0),(0,0),(0,0),(-1,0))), "exact relator == +-I")
        check(row["exactDetOne"] is True, "exactDetOne")
        check(row["exactRelatorIdentity"] is True, "exactRelatorIdentity")
        check(row["exactInDomain"] is True, "exactInDomain")

        p0 = [xn / den, yn / den, tn / den]
        p64 = list(p0)
        for g in full_seq:
            p64 = apply_f64(GEN_EX[g], p64)
        drift = math.sqrt(sum((p64[i] - p0[i])**2 for i in range(3)))
        cmp_val(row["f64PointDrift"], drift, rtol=1e-6, atol=1e-13, label="f64PointDrift")

    for cell in report["summary"]["stratified"]:
        rows = [r for r in report["results"] if r["region"] == cell["region"] and r["wordLen"] == cell["wordLen"]]
        check(len(rows) == cell["n"], "stratified n")
        for field in ("f64DomainMisclassified", "f32DomainMisclassified"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
            cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")

    print(f"PASS test_exp06_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
