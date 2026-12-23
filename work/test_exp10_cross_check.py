#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-10-001 (Fricke-Vogt Surface).
Independently computes exact rational Fricke-Vogt invariant I(x,y,z) = x^2+y^2+z^2-xyz-2
using Python fractions.Fraction, direct 2x2 transfer-matrix products over Fibonacci word W_7,
Float64 trace-map escape vs spectral classification, Wilson CIs, and py_recipe_provenance.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
from fractions import Fraction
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp10-reference-recipe.json")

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

def fib_word(order):
    w = "A"
    for _ in range(1, order):
        w = "".join("AB" if c == "A" else "A" for c in w)
    return w

W7 = fib_word(7)

def transfer_trace_exact(E, lam):
    m00, m01, m10, m11 = Fraction(1), Fraction(0), Fraction(0), Fraction(1)
    for ch in W7:
        d = E if ch == "A" else (E - lam)
        m00, m01, m10, m11 = d * m00 - m10, d * m01 - m11, m00, m01
    return m00 + m11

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
    with tempfile.TemporaryDirectory(prefix="exp10-py-") as tmpdir:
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

    for row in report["results"]:
        lam_int = row["lambdaVal"]
        steps = row["escapeSteps"]
        rad = row["escapeRadius"]
        prng = Pcg32Py(row["seed"])
        p_min = -40
        p_max = 40 + 20 * lam_int
        p_num = p_min + prng.next_int(p_max - p_min + 1)
        E = Fraction(p_num, 20)
        lam = Fraction(lam_int, 1)

        x, y, z = E - lam, E, E * (E - lam) - 2
        inv0 = lam * lam + 2
        check(x*x + y*y + z*z - x*y*z - 2 == inv0, "initial invariant exact")
        tr5 = None
        for k in range(1, max(5, steps) + 1):
            x, y, z = y, z, y * z - x
            check(x*x + y*y + z*z - x*y*z - 2 == inv0, "step invariant exact")
            if k == 5:
                tr5 = z
        t_mat = transfer_trace_exact(E, lam)
        check(t_mat == tr5, "independent transfer matrix trace == trace map x_7")
        in_spec = abs(t_mat) <= 2
        check(row["exactInSpectrum"] == in_spec, "exactInSpectrum matches")

        ef = p_num / 20.0
        xf, yf, zf = ef - lam_int, ef, ef * (ef - lam_int) - 2.0
        inv_f = float(lam_int * lam_int + 2)
        bounded = abs(xf) <= rad and abs(yf) <= rad and abs(zf) <= rad
        max_drift = 0.0
        for _ in range(steps):
            xf, yf, zf = yf, zf, yf * zf - xf
            if abs(xf) > rad or abs(yf) > rad or abs(zf) > rad:
                bounded = False
            inv_cur = xf*xf + yf*yf + zf*zf - xf*yf*zf - 2.0
            d = abs(inv_cur - inv_f) / abs(inv_f)
            if d > max_drift:
                max_drift = d
        check(row["f64TraceBounded"] == bounded, "f64TraceBounded matches")
        check(row["f64SpectralDisagree"] == (bounded != in_spec), "f64SpectralDisagree matches")
        cmp_val(row["f64InvariantDrift"], max_drift, rtol=1e-7, atol=1e-13, label="f64InvariantDrift")

    for cell in report["summary"]["stratified"]:
        rows = [r for r in report["results"] if r["lambdaVal"] == cell["lambdaVal"] and r["escapeSteps"] == cell["escapeSteps"]]
        check(len(rows) == cell["n"], "stratified n")
        for field in ("f64SpectralDisagree", "f32SpectralDisagree"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
            cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")

    print(f"PASS test_exp10_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
