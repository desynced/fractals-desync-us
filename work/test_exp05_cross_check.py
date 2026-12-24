#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-05-001 (Apollonian Tunnel Soddy-Gossett).
Full-chain B42 + N18: original recipe -> py_recipe_provenance -> independent exact BigInt,
Float64, and Float32 sphere inversions with N18 status taxonomy -> independent stratified
Wilson 95% CIs & paired discordance -> forged-outcome negative mutation test.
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp05-reference-recipe.json")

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

def cmp_val(a, b, rtol=1e-7, atol=1e-12, label="val"):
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

PACKING_ROOTS = {
    "soddy": [-1, 3, 2, 2, 3],
    "nested": [-2, 7, 6, 3, 7],
}

def build_initial_packing(bends):
    r = [1.0 / b for b in bends]
    c0 = [0.0, 0.0, 0.0]
    d2 = -(r[0] + r[1])
    c1 = [d2, 0.0, 0.0]
    r02, r12 = r[0] + r[2], r[1] + r[2]
    x3 = (r02*r02 + d2*d2 - r12*r12) / (2.0 * d2)
    y3 = math.sqrt(r02*r02 - x3*x3)
    c2 = [x3, y3, 0.0]
    r03, r13, r23 = r[0] + r[3], r[1] + r[3], r[2] + r[3]
    x4 = (r03*r03 + d2*d2 - r13*r13) / (2.0 * d2)
    y4 = (r03*r03 + x3*x3 + y3*y3 - r23*r23 - 2.0*x3*x4) / (2.0 * y3)
    z4 = math.sqrt(max(0.0, r03*r03 - x4*x4 - y4*y4))
    c3 = [x4, y4, z4]
    r04, r14, r24, r34 = r[0] + r[4], r[1] + r[4], r[2] + r[4], r[3] + r[4]
    x5 = (r04*r04 + d2*d2 - r14*r14) / (2.0 * d2)
    y5 = (r04*r04 + x3*x3 + y3*y3 - r24*r24 - 2.0*x3*x5) / (2.0 * y3)
    z5 = math.sqrt(max(0.0, r04*r04 - x5*x5 - y5*y5))
    ep = abs((x5-x4)**2 + (y5-y4)**2 + (z5-z4)**2 - r34*r34)
    em = abs((x5-x4)**2 + (y5-y4)**2 + (-z5-z4)**2 - r34*r34)
    c4 = [x5, y5, z5 if ep <= em else -z5]
    return [c0, c1, c2, c3, c4], r

def solve4x4(A, rhs, use_f32):
    M = [[(f32(A[i][j]) if use_f32 else float(A[i][j])) for j in range(4)] + [f32(rhs[i]) if use_f32 else float(rhs[i])] for i in range(4)]
    eps = 1e-12 if use_f32 else 1e-18
    for col in range(4):
        piv = max(range(col, 4), key=lambda r: abs(M[r][col]))
        if not math.isfinite(M[piv][col]):
            return "NONFINITE", None
        if abs(M[piv][col]) < eps:
            return "SINGULAR_INVERSION", None
        M[col], M[piv] = M[piv], M[col]
        diag = M[col][col]
        for j in range(col, 5):
            M[col][j] = f32(M[col][j] / diag) if use_f32 else (M[col][j] / diag)
            if not math.isfinite(M[col][j]):
                return "NONFINITE", None
        for row in range(4):
            if row == col:
                continue
            fac = M[row][col]
            for j in range(col, 5):
                M[row][j] = f32(M[row][j] - f32(fac * M[col][j])) if use_f32 else (M[row][j] - fac * M[col][j])
                if not math.isfinite(M[row][j]):
                    return "NONFINITE", None
    return "VALID", [M[i][4] for i in range(4)]

def invert_step(c, r, k, use_f32):
    A, rhs = [], []
    for j in range(5):
        if j == k:
            continue
        cx, cy, cz = c[j]
        rj = r[j]
        if use_f32:
            cx, cy, cz, rj = f32(cx), f32(cy), f32(cz), f32(rj)
            n2 = f32(f32(f32(cx*cx) + f32(cy*cy)) + f32(cz*cz))
            rv = f32(f32(rj*rj) - n2)
            A.append([f32(-2*cx), f32(-2*cy), f32(-2*cz), f32(1)])
        else:
            n2 = cx*cx + cy*cy + cz*cz
            rv = rj*rj - n2
            A.append([-2*cx, -2*cy, -2*cz, 1.0])
        if not (math.isfinite(n2) and math.isfinite(rv)):
            return "NONFINITE"
        rhs.append(rv)
    st, sol = solve4x4(A, rhs, use_f32)
    if st != "VALID":
        return st
    ox, oy, oz, alpha = sol
    ckx, cky, ckz = c[k]
    rk = r[k]
    if use_f32:
        R2 = f32(f32(f32(f32(ox*ox) + f32(oy*oy)) + f32(oz*oz)) - alpha)
        dx, dy, dz = f32(f32(ckx) - ox), f32(f32(cky) - oy), f32(f32(ckz) - oz)
        rk = f32(rk)
        s = f32(f32(f32(f32(dx*dx) + f32(dy*dy)) + f32(dz*dz)) - f32(rk*rk))
        deg_eps = 1e-18
    else:
        R2 = ox*ox + oy*oy + oz*oz - alpha
        dx, dy, dz = ckx - ox, cky - oy, ckz - oz
        s = dx*dx + dy*dy + dz*dz - rk*rk
        deg_eps = 1e-30
    if not (math.isfinite(R2) and math.isfinite(s)):
        return "NONFINITE"
    if R2 <= 0:
        return "SINGULAR_INVERSION"
    if abs(s) < deg_eps:
        return "DEGENERATE_PLANE"
    if use_f32:
        sc = f32(R2 / s)
        nx, ny, nz, nr = f32(ox + f32(sc*dx)), f32(oy + f32(sc*dy)), f32(oz + f32(sc*dz)), f32(sc*rk)
    else:
        sc = R2 / s
        nx, ny, nz, nr = ox + sc*dx, oy + sc*dy, oz + sc*dz, sc*rk
    if not (math.isfinite(sc) and math.isfinite(nx) and math.isfinite(ny) and math.isfinite(nz) and math.isfinite(nr) and nr != 0):
        return "NONFINITE"
    c[k] = [nx, ny, nz]
    r[k] = nr
    return "VALID"

def measure_errors(c, r, b_ex):
    b = [1.0 / rv for rv in r]
    orient_dis = any((b[i] > 0 and b_ex[i] < 0) or (b[i] < 0 and b_ex[i] > 0) for i in range(5))
    sum_b = sum(b)
    sum_b2 = sum(x*x for x in b)
    soddy_rel = abs(sum_b*sum_b - 3.0*sum_b2) / (3.0*sum_b2)
    curv_rel = max(abs(b[i] - b_ex[i]) / abs(b_ex[i]) for i in range(5))
    tang_rel = 0.0
    for i in range(5):
        for j in range(i + 1, 5):
            d2 = sum((c[i][m] - c[j][m])**2 for m in range(3))
            t = abs(d2 - (r[i] + r[j])**2) / ((abs(r[i]) + abs(r[j]))**2)
            if t > tang_rel:
                tang_rel = t
    return ("ORIENTATION_DISAGREEMENT" if orient_dis else "VALID"), soddy_rel, curv_rel, tang_rel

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
    with tempfile.TemporaryDirectory(prefix="exp05-py-") as td:
        out_json = os.path.join(td, "report.json")
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json], check=True, cwd=ROOT)
        with open(out_json, "r", encoding="ascii") as fh:
            report = json.load(fh)

    rhash, expected_schedule = verify_report_provenance(recipe, report)
    check(rhash == report["recipeHash"], "B34 provenance recipeHash")
    neg_checks = run_provenance_negative_tests(recipe, report)
    check(neg_checks >= 5, f"B34 negative provenance tests ({neg_checks})")

    def verify_scientific(rep_obj):
        strat = {}
        for item, row in zip(expected_schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            packing = item["resolvedParams"]["packing"]
            depth = item["resolvedParams"]["depth"]
            tol = item["resolvedParams"]["tol"]
            word = []
            prev = -1
            for _ in range(depth):
                if prev < 0:
                    idx = prng.next_int(5)
                else:
                    rv = prng.next_int(4)
                    idx = rv + 1 if rv >= prev else rv
                word.append(idx)
                prev = idx

            b_ex = list(PACKING_ROOTS[packing])
            check(sum(b_ex)**2 - 3*sum(x*x for x in b_ex) == 0, "exact root Soddy residual == 0")
            for k in word:
                b_ex[k] = (sum(b_ex) - b_ex[k]) - b_ex[k]
                check(sum(b_ex)**2 - 3*sum(x*x for x in b_ex) == 0, "exact step Soddy residual == 0")
            check(row["exactMaxBendDigits"] == len(str(max(abs(b) for b in b_ex))), "exactMaxBendDigits")

            c0, r0 = build_initial_packing(PACKING_ROOTS[packing])
            py_row = {}
            for prefix, use_f32 in (("f64", False), ("f32", True)):
                cc = [[f32(v) for v in p] if use_f32 else list(p) for p in c0]
                rr = [f32(v) for v in r0] if use_f32 else list(r0)
                st = "VALID"
                for k in word:
                    st = invert_step(cc, rr, k, use_f32)
                    if st != "VALID":
                        break
                if st == "VALID":
                    st, sr, cr, tr = measure_errors(cc, rr, b_ex)
                    cmp_val(row[prefix + "SoddyRelErr"], sr, rtol=1e-6, atol=1e-12, label=prefix+"SoddyRelErr")
                    cmp_val(row[prefix + "CurvatureRelErr"], cr, rtol=1e-6, atol=1e-12, label=prefix+"CurvatureRelErr")
                    cmp_val(row[prefix + "TangencyRelErr"], tr, rtol=1e-6, atol=1e-12, label=prefix+"TangencyRelErr")
                    div = (st != "VALID") or (cr > tol) or (tr > tol)
                else:
                    div = True
                check(row[prefix + "ExecutionStatus"] == st, f"{prefix}ExecutionStatus matches ({st})")
                check(row[prefix + "Diverged"] == div, f"{prefix}Diverged matches")
                py_row[prefix + "Diverged"] = div
            strat.setdefault((packing, depth), []).append(py_row)

        all_rows = [r for rows in strat.values() for r in rows]
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat[(cell["packing"], cell["depth"])]
            check(len(rows) == cell["n"], "stratified n matches")
            for field in ("f64Diverged", "f32Diverged"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(cell[field]["rate"], k / len(rows), rtol=1e-12, atol=1e-12, label=f"{field}.rate")
                cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
                cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")
            pd = cell["pairedF32vsF64"]
            n00, n01, n10, n11 = paired_counts(rows, "f32Diverged", "f64Diverged")
            check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), "pairedF32vsF64")
            cmp_val(pd["pairedRateDiff"], (n10 - n01) / len(rows), rtol=1e-12, atol=1e-12, label="pairedRateDiff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        n_tot = len(all_rows)
        f64_c = sum(1 for r in all_rows if r["f64Diverged"])
        f32_c = sum(1 for r in all_rows if r["f32Diverged"])
        check(pooled["n"] == n_tot, "pooled n")
        check(pooled["f64DivergedCount"] == f64_c, "pooled f64DivergedCount")
        cmp_val(pooled["f64DivergedRate"], f64_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled f64DivergedRate")
        check(pooled["f32DivergedCount"] == f32_c, "pooled f32DivergedCount")
        cmp_val(pooled["f32DivergedRate"], f32_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled f32DivergedRate")

    verify_scientific(report)

    # B42 negative forged-outcome mutation test
    forged = copy.deepcopy(report)
    forged["results"][0]["f64Diverged"] = not forged["results"][0]["f64Diverged"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["packing"] == cell["packing"] and r["depth"] == cell["depth"]]
        k = sum(1 for r in crows if r["f64Diverged"])
        lo, hi = wilson95(k, len(crows))
        cell["f64Diverged"] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        n00, n01, n10, n11 = paired_counts(crows, "f32Diverged", "f64Diverged")
        cell["pairedF32vsF64"] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
    f64_fc = sum(1 for r in forged["results"] if r["f64Diverged"])
    forged["summary"]["pooledDescriptive"]["f64DivergedCount"] = f64_fc
    forged["summary"]["pooledDescriptive"]["f64DivergedRate"] = f64_fc / len(forged["results"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    print(f"PASS test_exp05_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
