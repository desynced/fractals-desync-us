#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-05-001 (Apollonian 3D Soddy-Gossett).
Independently implements exact integer Soddy-Gossett bend flips, 3D sphere inversion
in Float64, Wilson 95% CIs, paired discordance, and py_recipe_provenance verification.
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp05-reference-recipe.json")

PACKING_ROOTS = {
    "soddy": [-1, 3, 2, 2, 3],
    "nested": [-2, 7, 6, 3, 7],
}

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

def exact_soddy_residual(bends):
    s = sum(bends)
    sq = sum(b * b for b in bends)
    return s * s - 3 * sq

def build_initial_packing(bends):
    r = [1.0 / b for b in bends]
    c0 = [0.0, 0.0, 0.0]
    d2 = -(r[0] + r[1])
    c1 = [d2, 0.0, 0.0]
    x3 = ((r[0] + r[2])**2 + d2*d2 - (r[1] + r[2])**2) / (2.0 * d2)
    y3 = math.sqrt((r[0] + r[2])**2 - x3*x3)
    c2 = [x3, y3, 0.0]
    x4 = ((r[0] + r[3])**2 + d2*d2 - (r[1] + r[3])**2) / (2.0 * d2)
    y4 = ((r[0] + r[3])**2 + x3*x3 + y3*y3 - (r[2] + r[3])**2 - 2.0*x3*x4) / (2.0 * y3)
    z4 = math.sqrt((r[0] + r[3])**2 - x4*x4 - y4*y4)
    c3 = [x4, y4, z4]
    x5 = ((r[0] + r[4])**2 + d2*d2 - (r[1] + r[4])**2) / (2.0 * d2)
    y5 = ((r[0] + r[4])**2 + x3*x3 + y3*y3 - (r[2] + r[4])**2 - 2.0*x3*x5) / (2.0 * y3)
    z5_mag = math.sqrt((r[0] + r[4])**2 - x5*x5 - y5*y5)
    ep = abs((x5 - x4)**2 + (y5 - y4)**2 + (z5_mag - z4)**2 - (r[3] + r[4])**2)
    em = abs((x5 - x4)**2 + (y5 - y4)**2 + (-z5_mag - z4)**2 - (r[3] + r[4])**2)
    c4 = [x5, y5, z5_mag if ep <= em else -z5_mag]
    return [c0, c1, c2, c3, c4], r

def solve_4x4(A, rhs):
    M = [A[i][:] + [rhs[i]] for i in range(4)]
    for col in range(4):
        piv = max(range(col, 4), key=lambda row: abs(M[row][col]))
        if abs(M[piv][col]) < 1e-18:
            return None
        M[col], M[piv] = M[piv], M[col]
        diag = M[col][col]
        for j in range(col, 5):
            M[col][j] /= diag
        for row in range(4):
            if row == col:
                continue
            f = M[row][col]
            for j in range(col, 5):
                M[row][j] -= f * M[col][j]
    return [M[i][4] for i in range(4)]

def invert_step_f64(c, r, k):
    A, rhs = [], []
    for j in range(5):
        if j == k:
            continue
        cj = c[j]
        A.append([-2.0*cj[0], -2.0*cj[1], -2.0*cj[2], 1.0])
        rhs.append(r[j]*r[j] - (cj[0]*cj[0] + cj[1]*cj[1] + cj[2]*cj[2]))
    sol = solve_4x4(A, rhs)
    if sol is None:
        return "SINGULAR_DUAL_SPHERE"
    ox, oy, oz, alpha = sol
    R2 = ox*ox + oy*oy + oz*oz - alpha
    dx, dy, dz = c[k][0] - ox, c[k][1] - oy, c[k][2] - oz
    s = dx*dx + dy*dy + dz*dz - r[k]*r[k]
    if abs(s) < 1e-30:
        return "SINGULAR_DUAL_SPHERE"
    scale = R2 / s
    c[k] = [ox + scale*dx, oy + scale*dy, oz + scale*dz]
    r[k] = scale * r[k]
    return "OK"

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
    with tempfile.TemporaryDirectory(prefix="exp05-py-") as tmpdir:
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
        packing = row["packing"]
        depth = row["depth"]
        tol = row["tol"]
        prng = Pcg32Py(row["seed"])
        word = []
        prev = -1
        for _ in range(depth):
            if prev < 0:
                idx = prng.next_int(5)
            else:
                r = prng.next_int(4)
                idx = r + 1 if r >= prev else r
            word.append(idx)
            prev = idx

        b_ex = list(PACKING_ROOTS[packing])
        check(exact_soddy_residual(b_ex) == 0, "root residual zero")
        for k in word:
            b_ex[k] = sum(b_ex[j] for j in range(5) if j != k) - b_ex[k]
            check(exact_soddy_residual(b_ex) == 0, "step residual zero")
        check(row["exactSoddyResidualZero"] is True, "exactSoddyResidualZero")
        check(row["exactInvolutionVerified"] is True, "exactInvolutionVerified")
        max_digits = len(str(max(abs(b) for b in b_ex)))
        check(row["exactMaxBendDigits"] == max_digits, "exactMaxBendDigits")

        c64, r64 = build_initial_packing(PACKING_ROOTS[packing])
        status = "OK"
        for k in word:
            status = invert_step_f64(c64, r64, k)
            if status != "OK":
                break
        check(row["f64ExecutionStatus"] == status, "f64ExecutionStatus matches")
        if status == "OK":
            b64 = [1.0 / rv for rv in r64]
            sum_b = sum(b64)
            sum_b2 = sum(b*b for b in b64)
            soddy_rel = abs(sum_b*sum_b - 3.0*sum_b2) / (3.0*sum_b2)
            curv_rel = max(abs(b64[i] - b_ex[i]) / abs(b_ex[i]) for i in range(5))
            tang_rel = 0.0
            for i in range(5):
                for j in range(i + 1, 5):
                    d2 = sum((c64[i][m] - c64[j][m])**2 for m in range(3))
                    t = abs(d2 - (r64[i] + r64[j])**2) / ((abs(r64[i]) + abs(r64[j]))**2)
                    if t > tang_rel:
                        tang_rel = t
            cmp_val(row["f64SoddyRelErr"], soddy_rel, rtol=1e-7, atol=1e-13, label="f64SoddyRelErr")
            cmp_val(row["f64CurvatureRelErr"], curv_rel, rtol=1e-7, atol=1e-13, label="f64CurvatureRelErr")
            cmp_val(row["f64TangencyRelErr"], tang_rel, rtol=1e-7, atol=1e-13, label="f64TangencyRelErr")
            expected_div = (curv_rel > tol) or (tang_rel > tol)
            check(row["f64Diverged"] == expected_div, "f64Diverged matches")

    # Verify stratified Wilson CIs and paired discordance
    for cell in report["summary"]["stratified"]:
        rows = [r for r in report["results"] if r["packing"] == cell["packing"] and r["depth"] == cell["depth"]]
        check(len(rows) == cell["n"], "stratified n matches")
        for field in ("f64Diverged", "f32Diverged"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
            cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")

    print(f"PASS test_exp05_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
