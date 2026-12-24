#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-10-001 (Fricke-Vogt Surface).
Full-chain B42 + N21: original recipe -> py_recipe_provenance -> exact Fraction
Fricke-Vogt invariant, exact finite-time escape, period-21 transfer-matrix band,
independent Float64 & Float32 trace maps -> independent stratified Wilson 95% CIs
& paired discordance -> forged-outcome negative mutation test.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import copy
from fractions import Fraction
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp10-reference-recipe.json")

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

def fib_word(order):
    w = "A"
    for _ in range(1, order):
        w = "".join("AB" if ch == "A" else "A" for ch in w)
    return w

W7 = fib_word(7)
assert len(W7) == 21

def transfer_trace_exact(E: Fraction, lam: Fraction) -> Fraction:
    m00, m01, m10, m11 = Fraction(1), Fraction(0), Fraction(0), Fraction(1)
    for ch in W7:
        d = E if ch == "A" else (E - lam)
        m00, m01, m10, m11 = d * m00 - m10, d * m01 - m11, m00, m01
    return m00 + m11

def eval_trace_f64(x0, y0, z0, steps, rad, exact_inv):
    x, y, z = float(x0), float(y0), float(z0)
    bounded = abs(x) <= rad and abs(y) <= rad and abs(z) <= rad
    max_drift = 0.0
    for _ in range(steps):
        x, y, z = y, z, y * z - x
        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
            return "NONFINITE_VALUE", False, None
        if abs(x) > rad or abs(y) > rad or abs(z) > rad:
            bounded = False
        inv = x*x + y*y + z*z - x*y*z - 2.0
        if not math.isfinite(inv):
            return "NONFINITE_VALUE", False, None
        d = abs(inv - exact_inv) / abs(exact_inv)
        if not math.isfinite(d):
            return "NONFINITE_VALUE", False, None
        if d > max_drift:
            max_drift = d
    return "OK", bounded, max_drift

def eval_trace_f32(x0, y0, z0, steps, rad, exact_inv):
    x, y, z = f32(x0), f32(y0), f32(z0)
    r32 = f32(rad)
    bounded = abs(x) <= r32 and abs(y) <= r32 and abs(z) <= r32
    max_drift = 0.0
    for _ in range(steps):
        nx, ny = y, z
        nz = f32(f32(y * z) - x)
        if not (math.isfinite(nx) and math.isfinite(ny) and math.isfinite(nz)):
            return "NONFINITE_VALUE", False, None
        x, y, z = nx, ny, nz
        if abs(x) > r32 or abs(y) > r32 or abs(z) > r32:
            bounded = False
        inv = f32(f32(f32(f32(f32(x*x) + f32(y*y)) + f32(z*z)) - f32(f32(x*y)*z)) - f32(2.0))
        if not math.isfinite(inv):
            return "NONFINITE_VALUE", False, None
        d = abs(inv - exact_inv) / abs(exact_inv)
        if not math.isfinite(d):
            return "NONFINITE_VALUE", False, None
        if d > max_drift:
            max_drift = d
    return "OK", bounded, max_drift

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
    with tempfile.TemporaryDirectory(prefix="exp10-py-") as td:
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
            lam_int = item["resolvedParams"]["lambdaVal"]
            steps = item["resolvedParams"]["escapeSteps"]
            rad = item["resolvedParams"]["escapeRadius"]
            r_ex = Fraction(round(rad * 1000), 1000)

            p_min, p_max = -40, 40 + 20 * lam_int
            p_num = p_min + prng.next_int(p_max - p_min + 1)
            E = Fraction(p_num, 20)
            lam = Fraction(lam_int)
            x, y, z = E - lam, E, E * (E - lam) - 2
            inv0 = lam * lam + 2
            check(x*x + y*y + z*z - x*y*z - 2 == inv0, "initial invariant exact")
            ex_bounded = (abs(x) <= r_ex and abs(y) <= r_ex and abs(z) <= r_ex)
            tr5 = None
            for k in range(1, max(5, steps) + 1):
                x, y, z = y, z, y * z - x
                check(x*x + y*y + z*z - x*y*z - 2 == inv0, "step invariant exact")
                if k <= steps and (abs(x) > r_ex or abs(y) > r_ex or abs(z) > r_ex):
                    ex_bounded = False
                if k == 5:
                    tr5 = z
            t_mat = transfer_trace_exact(E, lam)
            check(t_mat == tr5, "independent transfer matrix trace == trace map x_7")
            in_band = abs(t_mat) <= 2

            ef = p_num / 20.0
            xf, yf, zf = ef - lam_int, ef, ef * (ef - lam_int) - 2.0
            inv_f = float(lam_int * lam_int + 2)
            st64, b64, d64 = eval_trace_f64(xf, yf, zf, steps, rad, inv_f)
            st32, b32, d32 = eval_trace_f32(xf, yf, zf, steps, rad, inv_f)

            f64_pdis = (st64 != "OK") or (b64 != ex_bounded)
            f32_pdis = (st32 != "OK") or (b32 != ex_bounded)
            ex_fvp = (ex_bounded != in_band)
            f64_bdis = (st64 != "OK") or (b64 != in_band)
            f32_bdis = (st32 != "OK") or (b32 != in_band)

            check(row["exactInPeriodic21Band"] == in_band, "exactInPeriodic21Band matches")
            check(row["exactTraceBounded"] == ex_bounded, "exactTraceBounded matches")
            check(row["f64TraceBounded"] == b64, "f64TraceBounded matches")
            check(row["f32TraceBounded"] == b32, "f32TraceBounded matches")
            check(row["f64PrecisionDisagree"] == f64_pdis, "f64PrecisionDisagree matches")
            check(row["f32PrecisionDisagree"] == f32_pdis, "f32PrecisionDisagree matches")
            check(row["exactFiniteVsPeriodic21Disagree"] == ex_fvp, "exactFiniteVsPeriodic21Disagree matches")
            check(row["f64Periodic21Disagree"] == f64_bdis, "f64Periodic21Disagree matches")
            check(row["f32Periodic21Disagree"] == f32_bdis, "f32Periodic21Disagree matches")
            cmp_val(row["f64InvariantDrift"], d64, rtol=1e-7, atol=1e-13, label="f64InvariantDrift")
            cmp_val(row["f32InvariantDrift"], d32, rtol=1e-5, atol=1e-7, label="f32InvariantDrift")

            strat.setdefault((lam_int, steps), []).append({
                "exactInPeriodic21Band": in_band,
                "f64PrecisionDisagree": f64_pdis,
                "f32PrecisionDisagree": f32_pdis,
                "exactFiniteVsPeriodic21Disagree": ex_fvp,
                "f64Periodic21Disagree": f64_bdis,
                "f32Periodic21Disagree": f32_bdis,
            })

        all_rows = [r for rows in strat.values() for r in rows]
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat[(cell["lambdaVal"], cell["escapeSteps"])]
            check(len(rows) == cell["n"], "stratified n")
            check("exactInSpectrum" not in cell, "B43 stale exactInSpectrum absent")
            for field in ("exactInPeriodic21Band", "f64PrecisionDisagree", "f32PrecisionDisagree", "exactFiniteVsPeriodic21Disagree", "f64Periodic21Disagree", "f32Periodic21Disagree"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(cell[field]["rate"], k / len(rows), rtol=1e-12, atol=1e-12, label=f"{field}.rate")
                cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
                cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")
            pd = cell["pairedF32vsF64"]
            n00, n01, n10, n11 = paired_counts(rows, "f32Periodic21Disagree", "f64Periodic21Disagree")
            check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), "pairedF32vsF64")
            cmp_val(pd["pairedRateDiff"], (n10 - n01) / len(rows), rtol=1e-12, atol=1e-12, label="pairedRateDiff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        n_tot = len(all_rows)
        f64_c = sum(1 for r in all_rows if r["f64Periodic21Disagree"])
        f32_c = sum(1 for r in all_rows if r["f32Periodic21Disagree"])
        check(pooled["n"] == n_tot, "pooled n")
        check(pooled["f64DisagreeCount"] == f64_c, "pooled f64DisagreeCount")
        cmp_val(pooled["f64DisagreeRate"], f64_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled f64DisagreeRate")
        check(pooled["f32DisagreeCount"] == f32_c, "pooled f32DisagreeCount")
        cmp_val(pooled["f32DisagreeRate"], f32_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled f32DisagreeRate")

    verify_scientific(report)

    # B43 mixed in-band + out-of-band energy fixture independently verified in Python
    mixed_rec = copy.deepcopy(recipe)
    mixed_rec["sweep"] = [{"name": "lambdaVal", "values": [1]}, {"name": "escapeSteps", "values": [8]}]
    mixed_rec["replicates"] = 12
    with tempfile.TemporaryDirectory() as td_mix:
        mp = os.path.join(td_mix, "mixed_rec.json")
        mo = os.path.join(td_mix, "mixed_out.json")
        with open(mp, "w", encoding="ascii") as f:
            json.dump(mixed_rec, f)
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", mp, "--out", mo], check=True, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        with open(mo, "r", encoding="ascii") as f:
            mrep = json.load(f)
    _, m_sched = verify_report_provenance(mixed_rec, mrep)
    m_in_band = 0
    for m_item, m_row in zip(m_sched, mrep["results"]):
        pr = Pcg32Py(m_item["sampleSeed"])
        p_num = -40 + pr.next_int(101)
        E_q = Fraction(p_num, 20)
        lam_q = Fraction(1, 1)
        tr_q = transfer_trace_exact(E_q, lam_q)
        ib = abs(tr_q) <= 2
        check(m_row["exactInPeriodic21Band"] == ib, "B43 mixed fixture exactInPeriodic21Band sample matches")
        if ib:
            m_in_band += 1
    check(0 < m_in_band < 12, f"B43 mixed fixture has nonzero in-band and out-of-band samples ({m_in_band}/12)")
    mcell = mrep["summary"]["stratified"][0]["exactInPeriodic21Band"]
    mlo, mhi = wilson95(m_in_band, 12)
    check(mcell["count"] == m_in_band, "B43 mixed fixture count matches")
    cmp_val(mcell["rate"], m_in_band / 12.0, rtol=1e-12, atol=1e-12, label="B43 mixed fixture rate")
    cmp_val(mcell["wilson95"]["low"], mlo, rtol=1e-12, atol=1e-12, label="B43 mixed fixture wilson low")
    cmp_val(mcell["wilson95"]["high"], mhi, rtol=1e-12, atol=1e-12, label="B43 mixed fixture wilson high")

    # B42 negative forged-outcome mutation test with full consistent summary rebuild
    forged = copy.deepcopy(report)
    forged["results"][0]["f64Periodic21Disagree"] = not forged["results"][0]["f64Periodic21Disagree"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["lambdaVal"] == cell["lambdaVal"] and r["escapeSteps"] == cell["escapeSteps"]]
        k = sum(1 for r in crows if r["f64Periodic21Disagree"])
        lo, hi = wilson95(k, len(crows))
        cell["f64Periodic21Disagree"] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        n00, n01, n10, n11 = paired_counts(crows, "f32Periodic21Disagree", "f64Periodic21Disagree")
        cell["pairedF32vsF64"] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
    f64_fc = sum(1 for r in forged["results"] if r["f64Periodic21Disagree"])
    forged["summary"]["pooledDescriptive"]["f64DisagreeCount"] = f64_fc
    forged["summary"]["pooledDescriptive"]["f64DisagreeRate"] = f64_fc / len(forged["results"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    print(f"PASS test_exp10_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
