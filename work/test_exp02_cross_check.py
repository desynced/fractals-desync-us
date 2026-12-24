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

    strat_buckets = {}
    for item, js_s in zip(expected_schedule, rep["results"]):
        prng = Pcg32Py(item["sampleSeed"])
        regime = item["resolvedParams"]["regime"]
        eps_exp = item["resolvedParams"]["epsExp"]
        max_iter = item["resolvedParams"]["maxIter"]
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

        # Independent cmath.atanh principal-branch jump check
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
        check(js_s["initialBranchCutStraddle"] == (regime == "branch-cut" and at_jump > 0.8 * math.pi), "initialBranchCutStraddle matches cmath")
        check(js_s["escapeClassificationDisagrees"] == (esc_p != esc_m), "escapeClassificationDisagrees matches cmath")
        check(js_s["precisionDisagrees"] == (js_s["f64Disagrees"] or js_s["f32Disagrees"]), "precisionDisagrees consistent")

        strat_buckets.setdefault((regime, eps_exp), []).append(js_s)

    check(len(rep["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
    for cell in rep["summary"]["stratified"]:
        rows = strat_buckets[(cell["regime"], cell["epsExp"])]
        check(cell["n"] == len(rows), "cell n matches")
        for field in ("initialBranchCutStraddle", "escapeClassificationDisagrees", "precisionDisagrees", "f64Disagrees", "f32Disagrees"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
            cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")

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
