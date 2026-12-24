#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-08-001 (Delay-Differential Silk Attractor).
Full-chain B42 + B41 + N20: original recipe -> py_recipe_provenance -> independent RK4
(h, h/2, h/4, h/8 convergence ladder + dtRef=0.05) and Forward Euler DDE integration ->
independent stratified Wilson 95% CIs & paired discordance -> forged-outcome negative test.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import copy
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

def cmp_val(a, b, rtol=1e-9, atol=1e-11, label="val"):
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
    return (0.2 * xd) / (1.0 + xd**10) - 0.1 * x

def integrate_dde(method, tau, dt, t_horizon, x_init, osc_tol):
    steps = round(t_horizon / dt)
    delay_steps_exact = tau / dt
    delay_steps = max(1, math.floor(delay_steps_exact))
    hist_len = delay_steps + 2
    buf = [x_init] * hist_len + [None] * (steps + 2)

    def sample_delay(idx, sub_frac):
        pos = idx - delay_steps_exact + sub_frac
        i0 = math.floor(pos)
        alpha = pos - i0
        v0 = buf[0 if i0 < 0 else i0]
        if alpha == 0.0:
            return v0
        v1 = buf[0 if (i0 + 1) < 0 else (i0 + 1)]
        return v0 + alpha * (v1 - v0)

    cur = hist_len - 1
    tail_start = hist_len - 1 + (steps // 2)
    tmin = float("inf")
    tmax = float("-inf")
    for _ in range(steps):
        x = buf[cur]
        if abs(x) > 100.0:
            return "BLOWUP", "BLOWUP", None
        if method == "euler":
            xn = x + dt * mg_rhs(x, sample_delay(cur, 0.0))
        else:
            k1 = mg_rhs(x, sample_delay(cur, 0.0))
            xd2 = sample_delay(cur, 0.5)
            k2 = mg_rhs(x + 0.5 * dt * k1, xd2)
            k3 = mg_rhs(x + 0.5 * dt * k2, xd2)
            k4 = mg_rhs(x + dt * k3, sample_delay(cur, 1.0))
            xn = x + (dt / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4)
        if not math.isfinite(xn):
            return "NONFINITE_VALUE", "BLOWUP", None
        if abs(xn) > 100.0:
            return "BLOWUP", "BLOWUP", None
        cur += 1
        buf[cur] = xn
        if cur >= tail_start:
            if xn < tmin: tmin = xn
            if xn > tmax: tmax = xn
    amp = tmax - tmin
    return "OK", ("FIXED_POINT" if amp < osc_tol else "OSCILLATORY"), amp

def wilson95(k, n):
    if n == 0:
        return 0.0, 1.0
    z = 1.959963984540054
    z2 = z * z
    p = k / n
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    low = 0.0 if k == 0 else max(0.0, center - half)
    high = 1.0 if k == n else min(1.0, center + half)
    return low, high

# B42a: analytical local Hopf classification derived independently in Python.
PY_MG_HOPF_TAU_C = math.acos(-0.25) / math.sqrt(0.15)
HOPF_NEAR_BAND = 0.5  # documented near-Hopf exclusion half-width around tau_c

def classify_linear_hopf(tau):
    if tau < PY_MG_HOPF_TAU_C - HOPF_NEAR_BAND:
        return "LOCALLY_STABLE"
    if tau > PY_MG_HOPF_TAU_C + HOPF_NEAR_BAND:
        return "LOCALLY_UNSTABLE"
    return "NEAR_HOPF_THRESHOLD"

def derive_ref_matches_hopf(stability, ref_status, ref_regime):
    # Empirical observation: None inside the near-Hopf exclusion band.
    if stability == "LOCALLY_STABLE":
        return ref_status == "OK" and ref_regime == "FIXED_POINT"
    if stability == "LOCALLY_UNSTABLE":
        return ref_status == "OK" and ref_regime == "OSCILLATORY"
    return None

def abs_diff_or_none(a, b):
    return abs(a - b) if (a is not None and b is not None) else None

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
    with tempfile.TemporaryDirectory(prefix="exp08-py-") as td:
        out_json = os.path.join(td, "report.json")
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json], check=True, cwd=ROOT)
        with open(out_json, "r", encoding="ascii") as fh:
            report = json.load(fh)

    rhash, expected_schedule = verify_report_provenance(recipe, report)
    check(rhash == report["recipeHash"], "B34 provenance recipeHash")
    neg_checks = run_provenance_negative_tests(recipe, report)
    check(neg_checks >= 5, f"B34 negative provenance tests ({neg_checks})")
    check(mg_rhs(1.0, 1.0) == 0.0, "exact equilibrium x*=1")

    # B41 dt = tau regression in Python
    st_eq, _, amp_eq = integrate_dde("rk4", 1, 1.0, 80.0, 1.2, 0.02)
    check(st_eq == "OK" and math.isfinite(amp_eq), "B41 dt == tau RK4 OK in Python")

    def verify_scientific(rep_obj, schedule=None):
        schedule = expected_schedule if schedule is None else schedule
        strat = {}
        for item, row in zip(schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            tau = item["resolvedParams"]["tau"]
            dt = item["resolvedParams"]["dt"]
            osc_tol = item["resolvedParams"]["oscTol"]
            sign = -1 if prng.next_int(2) == 0 else 1
            offset = (5 + prng.next_int(31)) / 100.0
            x_init = 1.0 + sign * offset

            ref_st, ref_reg, ref_amp = integrate_dde("rk4", tau, 0.05, 80.0, x_init, osc_tol)
            rk4_st, rk4_reg, rk4_amp = integrate_dde("rk4", tau, dt, 80.0, x_init, osc_tol)
            _, _, rk4_h2 = integrate_dde("rk4", tau, dt / 2.0, 80.0, x_init, osc_tol)
            _, _, rk4_h4 = integrate_dde("rk4", tau, dt / 4.0, 80.0, x_init, osc_tol)
            _, _, rk4_h8 = integrate_dde("rk4", tau, dt / 8.0, 80.0, x_init, osc_tol)
            eul_st, eul_reg, eul_amp = integrate_dde("euler", tau, dt, 80.0, x_init, osc_tol)

            rk4_dis = (rk4_st != "OK") or (rk4_reg != ref_reg)
            eul_dis = (eul_st != "OK") or (eul_reg != ref_reg)

            check(row["refRegime"] == ref_reg, "refRegime matches")
            check(row["rk4Regime"] == rk4_reg, "rk4Regime matches")
            check(row["eulerRegime"] == eul_reg, "eulerRegime matches")
            check(row["rk4ExecutionStatus"] == rk4_st, "rk4ExecutionStatus")
            check(row["eulerExecutionStatus"] == eul_st, "eulerExecutionStatus")
            check(row["rk4RegimeDisagrees"] == rk4_dis, "rk4RegimeDisagrees")
            check(row["eulerRegimeDisagrees"] == eul_dis, "eulerRegimeDisagrees")
            cmp_val(row["refTailAmp"], ref_amp, label="refTailAmp")
            cmp_val(row["rk4TailAmp"], rk4_amp, label="rk4TailAmp")
            cmp_val(row["rk4TailAmpH2"], rk4_h2, label="rk4TailAmpH2")
            cmp_val(row["rk4TailAmpH4"], rk4_h4, label="rk4TailAmpH4")
            cmp_val(row["rk4TailAmpH8"], rk4_h8, label="rk4TailAmpH8")
            cmp_val(row["eulerTailAmp"], eul_amp, label="eulerTailAmp")
            amp_fb = not (ref_amp is not None and ref_amp > 1e-6)
            check(row["ampErrFallbackToAbs"] == amp_fb, "B45 ampErrFallbackToAbs matches")

            # B42a: independent analytical Hopf classification and empirical agreement
            hopf_cls = classify_linear_hopf(tau)
            hopf_match = derive_ref_matches_hopf(hopf_cls, ref_st, ref_reg)
            check(row["linearHopfStability"] == hopf_cls, f"B42a linearHopfStability matches Python ({hopf_cls})")
            check(row["refMatchesLinearHopf"] is hopf_match, f"B42a refMatchesLinearHopf matches Python derivation ({hopf_match!r})")

            # B42a: amplitude-error values from Python's reconstructed amplitudes
            check(row["ampErrFallbackToAbs"] == amp_fb, "B45 ampErrFallbackToAbs matches (recheck)")
            amp_denom = 1.0 if amp_fb else ref_amp
            rk4_err = abs(rk4_amp - ref_amp) / amp_denom if (ref_amp is not None and rk4_amp is not None) else None
            eul_err = abs(eul_amp - ref_amp) / amp_denom if (ref_amp is not None and eul_amp is not None) else None
            cmp_val(row["rk4AmpRelErr"], rk4_err, label="B42a rk4AmpRelErr" + (" (absolute-error fallback)" if amp_fb else ""))
            cmp_val(row["eulerAmpRelErr"], eul_err, label="B42a eulerAmpRelErr" + (" (absolute-error fallback)" if amp_fb else ""))

            # B42a: convergence-ladder differences from Python's reconstructed ladder amplitudes
            cmp_val(row["rk4LadderDiffH1H2"], abs_diff_or_none(rk4_amp, rk4_h2), label="B42a rk4LadderDiffH1H2")
            cmp_val(row["rk4LadderDiffH2H4"], abs_diff_or_none(rk4_h2, rk4_h4), label="B42a rk4LadderDiffH2H4")
            cmp_val(row["rk4LadderDiffH4H8"], abs_diff_or_none(rk4_h4, rk4_h8), label="B42a rk4LadderDiffH4H8")

            strat.setdefault((tau, dt), []).append({
                "rk4RegimeDisagrees": rk4_dis,
                "eulerRegimeDisagrees": eul_dis,
                "linearHopfStability": hopf_cls,
                "refMatchesLinearHopf": hopf_match,
            })

        all_rows = [r for rows in strat.values() for r in rows]
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat[(cell["tau"], cell["dt"])]
            check(len(rows) == cell["n"], "stratified n")
            for field in ("rk4RegimeDisagrees", "eulerRegimeDisagrees"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(cell[field]["rate"], k / len(rows), rtol=1e-12, atol=1e-12, label=f"{field}.rate")
                cmp_val(cell[field]["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label=f"{field}.low")
                cmp_val(cell[field]["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label=f"{field}.high")
            hopf_rows = [r for r in rows if r["refMatchesLinearHopf"] is not None]
            hopf_matched = sum(1 for r in hopf_rows if r["refMatchesLinearHopf"] is True)
            eha = cell["empiricalHopfAgreement"]
            check(cell["linearHopfStability"] == rows[0]["linearHopfStability"], "B42a stratified linearHopfStability")
            check(eha["observedCount"] == len(hopf_rows), "B42a stratified Hopf observedCount")
            check(eha["matchedCount"] == hopf_matched, "B42a stratified Hopf matchedCount")
            cmp_val(eha["rate"], (hopf_matched / len(hopf_rows)) if hopf_rows else None, rtol=1e-12, atol=1e-12, label="B42a stratified Hopf rate")
            if "wilson95" in eha:
                lo, hi = wilson95(hopf_matched, len(hopf_rows))
                cmp_val(eha["wilson95"]["low"], lo, rtol=1e-12, atol=1e-12, label="B42a stratified Hopf wilson low")
                cmp_val(eha["wilson95"]["high"], hi, rtol=1e-12, atol=1e-12, label="B42a stratified Hopf wilson high")
            pd = cell["pairedEulerVsRk4"]
            n00, n01, n10, n11 = paired_counts(rows, "eulerRegimeDisagrees", "rk4RegimeDisagrees")
            check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), "pairedEulerVsRk4")
            cmp_val(pd["pairedRateDiff"], (n10 - n01) / len(rows), rtol=1e-12, atol=1e-12, label="pairedRateDiff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        n_tot = len(all_rows)
        rk4_c = sum(1 for r in all_rows if r["rk4RegimeDisagrees"])
        eul_c = sum(1 for r in all_rows if r["eulerRegimeDisagrees"])
        hopf_obs = sum(1 for r in all_rows if r["refMatchesLinearHopf"] is not None)
        hopf_m = sum(1 for r in all_rows if r["refMatchesLinearHopf"] is True)
        check(pooled["n"] == n_tot, "pooled n")
        check(pooled["hopfObservedCount"] == hopf_obs, "pooled hopfObservedCount")
        check(pooled["hopfMatchCount"] == hopf_m, "pooled hopfMatchCount")
        cmp_val(pooled["hopfMatchRate"], (hopf_m / hopf_obs) if hopf_obs > 0 else None, rtol=1e-12, atol=1e-12, label="pooled hopfMatchRate")
        check(pooled["rk4DisagreeCount"] == rk4_c, "pooled rk4DisagreeCount")
        cmp_val(pooled["rk4DisagreeRate"], rk4_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled rk4DisagreeRate")
        check(pooled["eulerDisagreeCount"] == eul_c, "pooled eulerDisagreeCount")
        cmp_val(pooled["eulerDisagreeRate"], eul_c / n_tot, rtol=1e-12, atol=1e-12, label="pooled eulerDisagreeRate")

    verify_scientific(report)

    # B45: Independently verify MG_HOPF_TAU_C against math.acos(-0.25) / math.sqrt(0.15)
    js_tau_c = float(subprocess.check_output(
        ["node", "-e", "import('./site/fractals/experiments/entries/exp08_dde_silk.js').then(m => console.log(m.MG_HOPF_TAU_C))"],
        cwd=ROOT, text=True,
    ).strip())
    py_tau_c = math.acos(-0.25) / math.sqrt(0.15)
    cmp_val(js_tau_c, py_tau_c, rtol=1e-14, atol=1e-14, label="B45 MG_HOPF_TAU_C vs acos(-0.25)/sqrt(0.15)")

    # B42 negative forged-outcome mutation test with full consistent summary rebuild
    forged = copy.deepcopy(report)
    forged["results"][0]["eulerRegimeDisagrees"] = not forged["results"][0]["eulerRegimeDisagrees"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["tau"] == cell["tau"] and r["dt"] == cell["dt"]]
        k = sum(1 for r in crows if r["eulerRegimeDisagrees"])
        lo, hi = wilson95(k, len(crows))
        cell["eulerRegimeDisagrees"] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        n00, n01, n10, n11 = paired_counts(crows, "eulerRegimeDisagrees", "rk4RegimeDisagrees")
        cell["pairedEulerVsRk4"] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
    eul_fc = sum(1 for r in forged["results"] if r["eulerRegimeDisagrees"])
    forged["summary"]["pooledDescriptive"]["eulerDisagreeCount"] = eul_fc
    forged["summary"]["pooledDescriptive"]["eulerDisagreeRate"] = eul_fc / len(forged["results"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")


    # B42a extended fixture: tau = 1 (absolute-error fallback), tau = 4 (stable but oscillatory),
    # tau = 5 (near-Hopf exclusion band, refMatchesLinearHopf = None), tau = 6 and 30 (unstable).
    ext_recipe = copy.deepcopy(recipe)
    ext_recipe["sweep"] = [{"name": "tau", "values": [1, 4, 5, 6, 30]}, {"name": "dt", "values": [1, 0.5, 0.25]}]
    ext_recipe["replicates"] = 6
    with tempfile.TemporaryDirectory(prefix="exp08-ext-") as td3:
        rp = os.path.join(td3, "rec.json")
        op = os.path.join(td3, "out.json")
        with open(rp, "w", encoding="ascii") as f:
            json.dump(ext_recipe, f)
        subprocess.run(["node", CLI, "experiment", "run", "--recipe", rp, "--out", op], check=True, cwd=ROOT)
        with open(op, "r", encoding="ascii") as fh:
            ext_report = json.load(fh)
    _, ext_schedule = verify_report_provenance(ext_recipe, ext_report)
    verify_scientific(ext_report, ext_schedule)
    ext_rows = ext_report["results"]
    check(any(r["tau"] == 5 and r["refMatchesLinearHopf"] is None for r in ext_rows), "B42a near-Hopf fixture yields null agreement")
    check(any(r["refMatchesLinearHopf"] is False for r in ext_rows), "B42a fixture yields a false agreement")
    check(any(r["ampErrFallbackToAbs"] is True for r in ext_rows), "B42a fixture exercises absolute-error fallback")

    def rebuild_hopf_summary(forged_rep):
        for cell in forged_rep["summary"]["stratified"]:
            crows = [r for r in forged_rep["results"] if r["tau"] == cell["tau"] and r["dt"] == cell["dt"]]
            hrows = [r for r in crows if r["refMatchesLinearHopf"] is not None]
            hm = sum(1 for r in hrows if r["refMatchesLinearHopf"] is True)
            cell["empiricalHopfAgreement"] = {
                "observedCount": len(hrows),
                "matchedCount": hm,
                "rate": (hm / len(hrows)) if hrows else None,
            }
        obs = sum(1 for r in forged_rep["results"] if r["refMatchesLinearHopf"] is not None)
        mat = sum(1 for r in forged_rep["results"] if r["refMatchesLinearHopf"] is True)
        pooled_f = forged_rep["summary"]["pooledDescriptive"]
        pooled_f["hopfObservedCount"] = obs
        pooled_f["hopfMatchCount"] = mat
        pooled_f["hopfMatchRate"] = (mat / obs) if obs > 0 else None

    def rejected(fn, *args):
        try:
            fn(*args)
        except AssertionError:
            return True
        return False

    # B42a forged-Hopf-outcome mutation: flip a true agreement to false, rebuild all Hopf summaries.
    forged_hopf = copy.deepcopy(ext_report)
    idx_true = next(i for i, r in enumerate(forged_hopf["results"]) if r["refMatchesLinearHopf"] is True)
    forged_hopf["results"][idx_true]["refMatchesLinearHopf"] = False
    rebuild_hopf_summary(forged_hopf)
    check(rejected(verify_scientific, forged_hopf, ext_schedule), "B42a forged Hopf outcome (true->false) rejected despite consistent summary")

    # B42a forged-Hopf-outcome mutation: claim agreement inside the near-Hopf exclusion band.
    forged_near = copy.deepcopy(ext_report)
    idx_null = next(i for i, r in enumerate(forged_near["results"]) if r["refMatchesLinearHopf"] is None)
    forged_near["results"][idx_null]["refMatchesLinearHopf"] = True
    rebuild_hopf_summary(forged_near)
    check(rejected(verify_scientific, forged_near, ext_schedule), "B42a forged Hopf outcome (null->true) rejected despite consistent summary")

    # B42a forged amplitude-error and ladder-difference mutations must be rejected.
    forged_amp = copy.deepcopy(report)
    forged_amp["results"][0]["rk4AmpRelErr"] = forged_amp["results"][0]["rk4AmpRelErr"] + 0.01
    check(rejected(verify_scientific, forged_amp), "B42a forged rk4AmpRelErr rejected")
    forged_lad = copy.deepcopy(report)
    forged_lad["results"][0]["rk4LadderDiffH2H4"] = forged_lad["results"][0]["rk4LadderDiffH2H4"] + 0.01
    check(rejected(verify_scientific, forged_lad), "B42a forged rk4LadderDiffH2H4 rejected")

    print(f"PASS test_exp08_cross_check.py ({checks} checks, neg={neg_checks})")

if __name__ == "__main__":
    main()
