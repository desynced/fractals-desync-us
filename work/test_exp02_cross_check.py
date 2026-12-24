#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-02-001 (Henon-Atanh Bifolium).
Uses Python cmath.atanh (algorithmically independent of JS algebraic series & BigInt 2^80),
plus py_recipe_provenance full-chain schedule & statistics verification.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import cmath
import copy
import json
import math
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests, is_canonical_number

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp02-reference-recipe.json")

checks = 0
def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)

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

def run_orbit_cmath(x0, y0, max_iter):
    a, b, c = 0.65, 0.30, 1.25
    x, y = x0, y0
    trace = []
    escaped = False
    esc_step = max_iter
    for k in range(max_iter):
        nx = c - a * cmath.atanh(x) + y
        ny = b * x
        x, y = nx, ny
        trace.append(x)
        if x.real * x.real + x.imag * x.imag > 64.0:
            escaped = True
            esc_step = k + 1
            break
    return escaped, esc_step, trace


import struct

def f32(x):
    return struct.unpack("<f", struct.pack("<f", float(x)))[0]

def paired_counts(rows, ka, kb):
    n00 = sum(1 for r in rows if (not r[ka]) and (not r[kb]))
    n01 = sum(1 for r in rows if (not r[ka]) and r[kb])
    n10 = sum(1 for r in rows if r[ka] and (not r[kb]))
    n11 = sum(1 for r in rows if r[ka] and r[kb])
    return (n00, n01, n10, n11)

def run_orbit_float(z0, y0, max_iter, use_f32):
    a = f32(0.65) if use_f32 else 0.65
    b = f32(0.30) if use_f32 else 0.30
    cr = f32(1.25) if use_f32 else 1.25
    ci = f32(0.0) if use_f32 else 0.0
    xr = f32(z0.real) if use_f32 else float(z0.real)
    xi = f32(z0.imag) if use_f32 else float(z0.imag)
    yr = f32(y0.real) if use_f32 else float(y0.real)
    yi = f32(y0.imag) if use_f32 else float(y0.imag)
    trace = []
    escaped = False
    for _ in range(max_iter):
        at = cmath.atanh(complex(xr, xi))
        atr = f32(at.real) if use_f32 else at.real
        ati = f32(at.imag) if use_f32 else at.imag
        if use_f32:
            nxr = f32(f32(cr - f32(a * atr)) + yr)
            nxi = f32(f32(ci - f32(a * ati)) + yi)
            nyr = f32(b * xr)
            nyi = f32(b * xi)
            r2 = f32(f32(nxr * nxr) + f32(nxi * nxi))
        else:
            nxr = cr - a * atr + yr
            nxi = ci - a * ati + yi
            nyr = b * xr
            nyi = b * xi
            r2 = nxr * nxr + nxi * nxi
        if not (math.isfinite(nxr) and math.isfinite(nxi) and math.isfinite(r2)):
            return "NONFINITE_VALUE", False, trace
        xr, xi, yr, yi = nxr, nxi, nyr, nyi
        trace.append(complex(xr, xi))
        if r2 > 64.0:
            escaped = True
            break
    return "OK", escaped, trace

def wilson95(k, n):
    if n == 0:
        return (0.0, 0.0)
    z = 1.959963984540054
    p = k / n
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p)) / n + z2 / (4.0 * n * n))
    return (max(0.0, center - half), min(1.0, center + half))

def main():
    with tempfile.TemporaryDirectory(prefix="exp02-py-") as tmpdir:
        out_json = os.path.join(tmpdir, "report.json")
        subprocess.run(
            ["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json],
            check=True, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        with open(FIXTURE, "r", encoding="ascii") as f:
            recipe = json.load(f)
        with open(out_json, "r", encoding="ascii") as f:
            rep = json.load(f)

    computed_rhash, expected_schedule = verify_report_provenance(recipe, rep)
    check(computed_rhash == rep["recipeHash"], "B34 provenance verified")
    neg_count = run_provenance_negative_tests(recipe, rep)
    check(neg_count >= 5, f"B34 negative provenance tests ({neg_count})")
    check(rep["status"] == "PASS", f"report status PASS, got {rep['status']}")

    def verify_scientific(rep_obj):
        strat_buckets = {}
        for item, js_s in zip(expected_schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            regime = item["resolvedParams"]["regime"]
            eps_exp = item["resolvedParams"]["epsExp"]
            max_iter = item["resolvedParams"]["maxIter"]
            drift_tol = item["resolvedParams"]["driftTol"]
            eps = 10.0 ** (-eps_exp)

            if regime == "branch-cut":
                sign = 1 if prng.next_int(2) == 0 else -1
                base_re = sign * (115 + prng.next_int(121)) / 100.0
                base_im = 0.0
            else:
                base_re = (prng.next_int(131) - 65) / 100.0
                base_im = (35 + prng.next_int(41)) / 100.0
            y0_re = (prng.next_int(41) - 20) / 100.0
            y0_im = (prng.next_int(41) - 20) / 100.0

            z_plus = complex(base_re, base_im + eps)
            z_minus = complex(base_re, base_im - eps)
            y0 = complex(y0_re, y0_im)

            at_jump = abs(cmath.atanh(z_plus).imag - cmath.atanh(z_minus).imag)
            if regime == "branch-cut":
                check(at_jump > 0.8 * math.pi, f"cmath branch-cut jump {at_jump}")
            else:
                check(at_jump < 0.1, f"cmath smooth jump {at_jump}")
            check(js_s["refBranchJumpConfirmed"] is True, "js refBranchJumpConfirmed")

            esc_p, _, tr_p = run_orbit_cmath(z_plus, y0, max_iter)
            esc_m, _, tr_m = run_orbit_cmath(z_minus, y0, max_iter)
            check(js_s["refEscapedPlus"] == esc_p, "refEscapedPlus matches cmath")
            check(js_s["refEscapedMinus"] == esc_m, "refEscapedMinus matches cmath")
            check(js_s["refPlusStatus"] == "OK" and js_s["refMinusStatus"] == "OK", "ref statuses OK")
            pair_gap = max((abs(a - b) for a, b in zip(tr_p, tr_m)), default=0.0)
            cmp_val(at_jump, js_s["branchJumpMagnitude"], rtol=1e-7, atol=1e-9, label="branchJumpMagnitude")
            cmp_val(pair_gap, js_s["finiteOrbitSeparation"], rtol=1e-7, atol=1e-9, label="finiteOrbitSeparation")

            # Independent Float64 & Float32 execution (B42)
            st64_p, esc64_p, tr64_p = run_orbit_float(z_plus, y0, max_iter, False)
            st64_m, esc64_m, tr64_m = run_orbit_float(z_minus, y0, max_iter, False)
            drift64 = max(
                max((abs(a - b) for a, b in zip(tr64_p, tr_p)), default=0.0),
                max((abs(a - b) for a, b in zip(tr64_m, tr_m)), default=0.0),
            )
            f64_dis = (st64_p != "OK" or st64_m != "OK" or esc64_p != esc_p or esc64_m != esc_m or drift64 > drift_tol)

            st32_p, esc32_p, tr32_p = run_orbit_float(z_plus, y0, max_iter, True)
            st32_m, esc32_m, tr32_m = run_orbit_float(z_minus, y0, max_iter, True)
            drift32 = max(
                max((abs(a - b) for a, b in zip(tr32_p, tr_p)), default=0.0),
                max((abs(a - b) for a, b in zip(tr32_m, tr_m)), default=0.0),
            )
            f32_dis = (st32_p != "OK" or st32_m != "OK" or esc32_p != esc_p or esc32_m != esc_m or drift32 > drift_tol)

            # B38 finish: pure input-coordinate geometry for initialBranchCutStraddle
            init_straddle = (abs(base_re) >= 1.0 and ((z_plus.imag > 0.0 and z_minus.imag < 0.0) or (z_plus.imag < 0.0 and z_minus.imag > 0.0)))
            esc_dis = (esc_p != esc_m)
            prec_dis = (f64_dis or f32_dis)

            check(js_s["initialBranchCutStraddle"] == init_straddle, "initialBranchCutStraddle matches")
            check(js_s["escapeClassificationDisagrees"] == esc_dis, "escapeClassificationDisagrees matches")
            check(js_s["f64Disagrees"] == f64_dis, "f64Disagrees matches independent Float64")
            check(js_s["f32Disagrees"] == f32_dis, "f32Disagrees matches independent Float32")
            check(js_s["precisionDisagrees"] == prec_dis, "precisionDisagrees matches")

            py_row = {
                "initialBranchCutStraddle": init_straddle,
                "escapeClassificationDisagrees": esc_dis,
                "precisionDisagrees": prec_dis,
                "f64Disagrees": f64_dis,
                "f32Disagrees": f32_dis,
            }
            strat_buckets.setdefault((regime, eps_exp), []).append(py_row)

        all_rows = [r for rows in strat_buckets.values() for r in rows]
        check(len(rep_obj["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat_buckets[(cell["regime"], cell["epsExp"])]
            check(cell["n"] == len(rows), "cell n matches")
            for field in ("initialBranchCutStraddle", "escapeClassificationDisagrees", "precisionDisagrees", "f64Disagrees", "f32Disagrees"):
                eval_rows = [r for r in rows if r[field] is not None] if field == "escapeClassificationDisagrees" else rows
                k = sum(1 for r in eval_rows if r[field])
                lo, hi = wilson95(k, len(eval_rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(k / len(eval_rows) if eval_rows else 0.0, cell[field]["rate"], rtol=1e-12, atol=1e-15, label=f"{field}.rate")
                cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
                cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")
                if field == "escapeClassificationDisagrees":
                    check(cell[field]["resolvedCount"] == len(eval_rows), "escape resolvedCount")
                    check(cell[field]["unresolvedCount"] == len(rows) - len(eval_rows), "escape unresolvedCount")
            for pname, ka, kb in (
                ("f64VsF32", "f64Disagrees", "f32Disagrees"),
                ("branchStraddleVsPrecision", "initialBranchCutStraddle", "precisionDisagrees"),
                ("escapeDisagreeVsPrecision", "escapeClassificationDisagrees", "precisionDisagrees"),
            ):
                eval_rows = [r for r in rows if r[ka] is not None and r[kb] is not None]
                pd = cell["pairedDiscordance"][pname]
                n00, n01, n10, n11 = paired_counts(eval_rows, ka, kb)
                check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), f"paired {pname}")
                cmp_val((n10 - n01) / len(eval_rows) if eval_rows else 0.0, pd["pairedRateDiff"], rtol=1e-12, atol=1e-15, label=f"paired {pname} diff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        check(pooled["initialBranchCutStraddleCount"] == sum(1 for r in all_rows if r["initialBranchCutStraddle"]), "pooled straddle")
        check(pooled["escapeClassificationDisagreesCount"] == sum(1 for r in all_rows if r["escapeClassificationDisagrees"] is True), "pooled esc dis")
        check(pooled["escapeClassificationUnresolvedCount"] == sum(1 for r in all_rows if r["escapeClassificationDisagrees"] is None), "pooled esc unres")
        check(pooled["precisionDisagreesCount"] == sum(1 for r in all_rows if r["precisionDisagrees"]), "pooled prec dis")
        check(pooled["f64DisagreeCount"] == sum(1 for r in all_rows if r["f64Disagrees"]), "pooled f64 dis")
        check(pooled["f32DisagreeCount"] == sum(1 for r in all_rows if r["f32Disagrees"]), "pooled f32 dis")
        check(pooled["f64ExecutionFailureCount"] == sum(1 for s in rep_obj["results"] if s["f64ExecutionStatus"] != "OK"), "pooled f64 exec fail")
        check(pooled["f32ExecutionFailureCount"] == sum(1 for s in rep_obj["results"] if s["f32ExecutionStatus"] != "OK"), "pooled f32 exec fail")

    verify_scientific(rep)

    # B42 negative forged-outcome mutation test
    forged = copy.deepcopy(rep)
    forged["results"][0]["f32Disagrees"] = not forged["results"][0]["f32Disagrees"]
    forged["results"][0]["precisionDisagrees"] = forged["results"][0]["f64Disagrees"] or forged["results"][0]["f32Disagrees"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["regime"] == cell["regime"] and r["epsExp"] == cell["epsExp"]]
        for field in ("f32Disagrees", "precisionDisagrees"):
            k = sum(1 for r in crows if r[field])
            lo, hi = wilson95(k, len(crows))
            cell[field] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        for pname, ka, kb in (
            ("f64VsF32", "f64Disagrees", "f32Disagrees"),
            ("branchStraddleVsPrecision", "initialBranchCutStraddle", "precisionDisagrees"),
            ("escapeDisagreeVsPrecision", "escapeClassificationDisagrees", "precisionDisagrees"),
        ):
            erows = [r for r in crows if r[ka] is not None and r[kb] is not None]
            n00, n01, n10, n11 = paired_counts(erows, ka, kb)
            blk = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(erows) if erows else 0.0}
            if pname == "escapeDisagreeVsPrecision":
                blk["resolvedCount"] = len(erows)
                blk["unresolvedCount"] = len(crows) - len(erows)
            cell["pairedDiscordance"][pname] = blk
    forged["summary"]["pooledDescriptive"]["f32DisagreeCount"] = sum(1 for r in forged["results"] if r["f32Disagrees"])
    forged["summary"]["pooledDescriptive"]["precisionDisagreesCount"] = sum(1 for r in forged["results"] if r["precisionDisagrees"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    # B36: Python vs CLI agreement on canonical-grid acceptance/rejection
    for val, expected in [(0.000001, True), (0.001, True), (0.1, True), (0.0010000000000001, False), (0.0001 + 0.0002, False), (0.0000005, False)]:
        check(is_canonical_number(val, 0.000001, 0.1, 1000000) is expected, f"B36 py is_canonical_number({val!r})")
        rec_c = copy.deepcopy(recipe)
        rec_c["parameters"]["driftTol"] = val
        rec_c["sweep"] = [{"name": "regime", "values": ["branch-cut"]}, {"name": "epsExp", "values": [3]}]
        rec_c["replicates"] = 1
        with tempfile.TemporaryDirectory() as td2:
            rp = os.path.join(td2, "rec.json")
            op = os.path.join(td2, "out.json")
            with open(rp, "w", encoding="utf-8") as f:
                json.dump(rec_c, f)
            p = subprocess.run(["node", CLI, "experiment", "run", "--recipe", rp, "--out", op], capture_output=True, text=True)
            check((p.returncode == 0) is expected, f"B36 CLI agrees with Python on driftTol={val!r}")

    print(f"PASS test_exp02_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
