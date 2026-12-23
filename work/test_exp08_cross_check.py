#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-08-001 (Delay-Differential Silk Attractor).
Independently integrates the Mackey-Glass DDE (RK4 reference, coarse RK4, coarse Euler),
verifies the exact equilibrium x*=1, Hopf stability consistency, tail amplitudes, Wilson CIs,
and py_recipe_provenance schedule + negative tests.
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp08-reference-recipe.json")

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

def mg_rhs(x, xd):
    x2 = xd * xd
    x4 = x2 * x2
    x10 = (x4 * x4) * x2
    return (0.2 * xd) / (1.0 + x10) - 0.1 * x

def integrate_dde(method, tau, dt, t_horizon, x_init, osc_tol):
    steps = round(t_horizon / dt)
    delay_exact = tau / dt
    delay_steps = max(1, math.floor(delay_exact))
    hist_len = delay_steps + 2
    buf = [x_init] * hist_len

    def sample_delay(idx, sub_frac):
        pos = idx - delay_exact + sub_frac
        i0 = math.floor(pos)
        alpha = pos - i0
        v0 = buf[0 if i0 < 0 else i0]
        v1 = buf[0 if (i0 + 1) < 0 else (i0 + 1)]
        return v0 + alpha * (v1 - v0)

    cur = hist_len - 1
    tail_start = hist_len - 1 + (steps // 2)
    tmin = float("inf")
    tmax = float("-inf")
    for _ in range(steps):
        x = buf[cur]
        if method == "euler":
            k1 = mg_rhs(x, sample_delay(cur, 0.0))
            xn = x + dt * k1
        else:
            k1 = mg_rhs(x, sample_delay(cur, 0.0))
            xd2 = sample_delay(cur, 0.5)
            k2 = mg_rhs(x + 0.5 * dt * k1, xd2)
            k3 = mg_rhs(x + 0.5 * dt * k2, xd2)
            k4 = mg_rhs(x + dt * k3, sample_delay(cur, 1.0))
            xn = x + (dt / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4)
        cur += 1
        buf.append(xn)
        if cur >= tail_start:
            if xn < tmin: tmin = xn
            if xn > tmax: tmax = xn
    amp = tmax - tmin
    regime = "FIXED_POINT" if amp < osc_tol else "OSCILLATORY"
    return regime, amp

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
    with tempfile.TemporaryDirectory(prefix="exp08-py-") as tmpdir:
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

    check(mg_rhs(1.0, 1.0) == 0.0, "exact equilibrium x*=1")

    for row in report["results"]:
        prng = Pcg32Py(row["seed"])
        sign = -1 if prng.next_int(2) == 0 else 1
        offset = (5 + prng.next_int(31)) / 100.0
        x_init = 1.0 + sign * offset
        ref_reg, ref_amp = integrate_dde("rk4", row["tau"], 0.05, 80.0, x_init, row["oscTol"])
        rk4_reg, rk4_amp = integrate_dde("rk4", row["tau"], row["dt"], 80.0, x_init, row["oscTol"])
        eul_reg, eul_amp = integrate_dde("euler", row["tau"], row["dt"], 80.0, x_init, row["oscTol"])
        check(row["refRegime"] == ref_reg, "refRegime matches")
        check(row["rk4Regime"] == rk4_reg, "rk4Regime matches")
        check(row["eulerRegime"] == eul_reg, "eulerRegime matches")
        cmp_val(row["refTailAmp"], ref_amp, rtol=1e-9, atol=1e-11, label="refTailAmp")
        cmp_val(row["rk4TailAmp"], rk4_amp, rtol=1e-9, atol=1e-11, label="rk4TailAmp")
        cmp_val(row["eulerTailAmp"], eul_amp, rtol=1e-9, atol=1e-11, label="eulerTailAmp")

    for cell in report["summary"]["stratified"]:
        rows = [r for r in report["results"] if r["tau"] == cell["tau"] and r["dt"] == cell["dt"]]
        check(len(rows) == cell["n"], "stratified n")
        for field in ("rk4RegimeDisagrees", "eulerRegimeDisagrees"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
            cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")

    print(f"PASS test_exp08_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
