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

def cmath_atanh_status(z):
    """Independent atanh evaluation status: poles z = +-1 are ATANH_EVAL_FAILURE."""
    if not (math.isfinite(z.real) and math.isfinite(z.imag)):
        return "NONFINITE_VALUE", None
    if z.imag == 0.0 and (z.real == 1.0 or z.real == -1.0):
        return "ATANH_EVAL_FAILURE", None
    try:
        w = cmath.atanh(z)
    except ValueError:
        return "ATANH_EVAL_FAILURE", None
    except (OverflowError, ZeroDivisionError):
        return "NONFINITE_VALUE", None
    if not (math.isfinite(w.real) and math.isfinite(w.imag)):
        return "NONFINITE_VALUE", None
    return "OK", w

def run_orbit_cmath(x0, y0, max_iter):
    a, b, c = 0.65, 0.30, 1.25
    x, y = x0, y0
    trace = []
    escaped = False
    esc_step = max_iter
    if not all(math.isfinite(v) for v in (x.real, x.imag, y.real, y.imag)):
        return "NONFINITE_VALUE", escaped, esc_step, trace
    for k in range(max_iter):
        st, at = cmath_atanh_status(x)
        if st != "OK":
            return st, False, k, trace
        nx = c - a * at + y
        ny = b * x
        if not all(math.isfinite(v) for v in (nx.real, nx.imag, ny.real, ny.imag)):
            return "NONFINITE_VALUE", False, k, trace
        x, y = nx, ny
        trace.append(x)
        if x.real * x.real + x.imag * x.imag > 64.0:
            escaped = True
            esc_step = k + 1
            break
    return "OK", escaped, esc_step, trace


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
    esc_step = max_iter
    if not all(math.isfinite(v) for v in (xr, xi, yr, yi)):
        return "NONFINITE_VALUE", False, 0, trace
    for k in range(max_iter):
        st, at = cmath_atanh_status(complex(xr, xi))
        if st != "OK":
            return st, False, k, trace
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
        if not all(math.isfinite(v) for v in (nxr, nxi, nyr, nyi, r2)):
            return "NONFINITE_VALUE", False, k, trace
        xr, xi, yr, yi = nxr, nxi, nyr, nyi
        trace.append(complex(xr, xi))
        if r2 > 64.0:
            escaped = True
            esc_step = k + 1
            break
    return "OK", escaped, esc_step, trace

def compare_against_ref_py(ref, flt, drift_tol):
    """Python mirror of compareOrbitAgainstRef() semantics for an independently executed pair.
    ref/flt are (status, escaped, escape_step, trace). Returns (executionStatus, disagrees)."""
    ref_st, ref_esc, ref_step, ref_tr = ref
    flt_st, flt_esc, flt_step, flt_tr = flt
    if ref_st != "OK":
        return ref_st, True
    if flt_st != "OK":
        return flt_st, True
    max_dist = 0.0
    for a, b in zip(ref_tr, flt_tr):
        d = abs(b - a)
        if not math.isfinite(d):
            return "NONFINITE_VALUE", True
        if d > max_dist:
            max_dist = d
    esc_dis = (ref_esc != flt_esc) or (ref_step != flt_step)
    return "OK", (esc_dis or max_dist > drift_tol)

def pair_execution_status(st_plus, st_minus):
    return st_plus if st_plus != "OK" else st_minus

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

            ref_p = run_orbit_cmath(z_plus, y0, max_iter)
            ref_m = run_orbit_cmath(z_minus, y0, max_iter)
            rst_p, esc_p, _, tr_p = ref_p
            rst_m, esc_m, _, tr_m = ref_m
            check(js_s["refEscapedPlus"] == esc_p, "refEscapedPlus matches cmath")
            check(js_s["refEscapedMinus"] == esc_m, "refEscapedMinus matches cmath")
            check(js_s["refPlusStatus"] == rst_p and js_s["refMinusStatus"] == rst_m, "ref statuses match independent cmath")
            pair_gap = max((abs(a - b) for a, b in zip(tr_p, tr_m)), default=0.0)
            cmp_val(at_jump, js_s["branchJumpMagnitude"], rtol=1e-7, atol=1e-9, label="branchJumpMagnitude")
            cmp_val(pair_gap, js_s["finiteOrbitSeparation"], rtol=1e-7, atol=1e-9, label="finiteOrbitSeparation")

            # Independent Float64 & Float32 execution (B42)
            f64_p = run_orbit_float(z_plus, y0, max_iter, False)
            f64_m = run_orbit_float(z_minus, y0, max_iter, False)
            c64_p = compare_against_ref_py(ref_p, f64_p, drift_tol)
            c64_m = compare_against_ref_py(ref_m, f64_m, drift_tol)
            f64_dis = c64_p[1] or c64_m[1]
            # B42b: execution status derived from Python's independently executed orbit pair
            f64_exec = pair_execution_status(c64_p[0], c64_m[0])

            f32_p = run_orbit_float(z_plus, y0, max_iter, True)
            f32_m = run_orbit_float(z_minus, y0, max_iter, True)
            c32_p = compare_against_ref_py(ref_p, f32_p, drift_tol)
            c32_m = compare_against_ref_py(ref_m, f32_m, drift_tol)
            f32_dis = c32_p[1] or c32_m[1]
            f32_exec = pair_execution_status(c32_p[0], c32_m[0])

            # B38 finish: pure input-coordinate geometry for initialBranchCutStraddle
            init_straddle = (abs(base_re) >= 1.0 and ((z_plus.imag > 0.0 and z_minus.imag < 0.0) or (z_plus.imag < 0.0 and z_minus.imag > 0.0)))
            # B38 finish: reference execution failure yields unresolved (None), never True.
            esc_dis = None if (rst_p != "OK" or rst_m != "OK") else (esc_p != esc_m)
            prec_dis = (f64_dis or f32_dis)

            check(js_s["initialBranchCutStraddle"] == init_straddle, "initialBranchCutStraddle matches")
            check(js_s["escapeClassificationDisagrees"] is esc_dis, "escapeClassificationDisagrees matches")
            check(js_s["f64ExecutionStatus"] == f64_exec, "B42b f64ExecutionStatus matches independent derivation")
            check(js_s["f32ExecutionStatus"] == f32_exec, "B42b f32ExecutionStatus matches independent derivation")
            check(js_s["f64Disagrees"] == f64_dis, "f64Disagrees matches independent Float64")
            check(js_s["f32Disagrees"] == f32_dis, "f32Disagrees matches independent Float32")
            check(js_s["precisionDisagrees"] == prec_dis, "precisionDisagrees matches")

            py_row = {
                "initialBranchCutStraddle": init_straddle,
                "escapeClassificationDisagrees": esc_dis,
                "precisionDisagrees": prec_dis,
                "f64Disagrees": f64_dis,
                "f32Disagrees": f32_dis,
                "f64ExecutionStatus": f64_exec,
                "f32ExecutionStatus": f32_exec,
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
        # B42b: pooled execution-failure counts from Python's independently derived records
        check(pooled["f64ExecutionFailureCount"] == sum(1 for r in all_rows if r["f64ExecutionStatus"] != "OK"), "B42b pooled f64 exec fail (independent)")
        check(pooled["f32ExecutionFailureCount"] == sum(1 for r in all_rows if r["f32ExecutionStatus"] != "OK"), "B42b pooled f32 exec fail (independent)")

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


    def rejected(fn, *args):
        try:
            fn(*args)
        except AssertionError:
            return True
        return False

    # B42b forged execution-status mutations with regenerated pooled failure counts
    for field, pooled_field, forged_status in (
        ("f64ExecutionStatus", "f64ExecutionFailureCount", "ATANH_EVAL_FAILURE"),
        ("f32ExecutionStatus", "f32ExecutionFailureCount", "NONFINITE_VALUE"),
        ("f32ExecutionStatus", "f32ExecutionFailureCount", "ATANH_EVAL_FAILURE"),
    ):
        forged_st = copy.deepcopy(rep)
        forged_st["results"][0][field] = forged_status
        forged_st["summary"]["pooledDescriptive"][pooled_field] = sum(
            1 for srow in forged_st["results"] if srow[field] != "OK"
        )
        check(
            rejected(verify_scientific, forged_st),
            "B42b forged " + field + "=" + forged_status + " rejected despite regenerated " + pooled_field,
        )

    # B42b failed/unresolved-orbit fixtures evaluated through the JS orbit and comparison
    # functions and independently derived in Python.
    # Each fixture: (label, ref z+, ref z-, float z+, float z-, y0, expect_ref_fail)
    nan = float("nan")
    fixtures = [
        ("ref-plus-pole", (1.0, 0.0), (1.5, -0.001), (1.0, 0.0), (1.5, -0.001), (0.0, 0.0), True),
        ("ref-minus-pole", (1.5, 0.001), (-1.0, 0.0), (1.5, 0.001), (-1.0, 0.0), (0.1, -0.1), True),
        ("float-plus-pole-ref-ok", (1.5, 0.001), (1.5, -0.001), (1.0, 0.0), (1.5, -0.001), (0.0, 0.0), False),
        ("float-nonfinite", (1.5, 0.001), (1.5, -0.001), (nan, 0.0), (1.5, -0.001), (0.0, 0.0), False),
    ]
    js_fixture_src = """
const m = await import(process.argv[1]);
const fx = JSON.parse(process.argv[2]);
const O = 1n << 80n;
const fp = (v) => BigInt(Math.round(v * 1048576)) * (O / 1048576n);
const dec = (v) => (v === "NaN" ? NaN : v === "Infinity" ? Infinity : v === "-Infinity" ? -Infinity : v);
const out = [];
for (const f of fx) {
  const [zp, zm, flp, flm, y0] = [f[1], f[2], f[3], f[4], f[5]].map((p) => [dec(p[0]), dec(p[1])]);
  const rp = m.runOrbitBigInt(fp(zp[0]), fp(zp[1]), fp(y0[0]), fp(y0[1]), 14);
  const rm = m.runOrbitBigInt(fp(zm[0]), fp(zm[1]), fp(y0[0]), fp(y0[1]), 14);
  const rec = { refPlusStatus: rp.status, refMinusStatus: rm.status,
    escapeClassificationDisagrees: (rp.status !== "OK" || rm.status !== "OK") ? null : (rp.escaped !== rm.escaped) };
  for (const [tag, useF32] of [["f64", false], ["f32", true]]) {
    const cp = m.compareOrbitAgainstRef(rp, m.runOrbitFloat(flp[0], flp[1], y0[0], y0[1], 14, useF32), 0.001);
    const cm = m.compareOrbitAgainstRef(rm, m.runOrbitFloat(flm[0], flm[1], y0[0], y0[1], 14, useF32), 0.001);
    rec[tag + "ExecutionStatus"] = cp.executionStatus !== "OK" ? cp.executionStatus : cm.executionStatus;
    rec[tag + "Disagrees"] = cp.disagrees || cm.disagrees;
  }
  out.push(rec);
}
console.log(JSON.stringify(out));
"""
    def enc(v):
        if isinstance(v, float) and not math.isfinite(v):
            return "NaN" if math.isnan(v) else ("Infinity" if v > 0 else "-Infinity")
        return v
    fx_payload = json.dumps([[f[0]] + [[enc(a), enc(b)] for (a, b) in f[1:6]] + [f[6]] for f in fixtures])
    js_fx = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", js_fixture_src,
         os.path.join(ROOT, "site", "fractals", "experiments", "entries", "exp02_henon_atanh.js"), fx_payload],
        cwd=ROOT, text=True,
    ))
    fx_records = []
    for f, jr in zip(fixtures, js_fx):
        label, zp, zm, flp, flm, y0, expect_ref_fail = f
        y0c = complex(*y0)
        py_rp = run_orbit_cmath(complex(*zp), y0c, 14)
        py_rm = run_orbit_cmath(complex(*zm), y0c, 14)
        check(jr["refPlusStatus"] == py_rp[0] and jr["refMinusStatus"] == py_rm[0], "B42b fixture " + label + ": ref statuses")
        py_esc = None if (py_rp[0] != "OK" or py_rm[0] != "OK") else (py_rp[1] != py_rm[1])
        check(jr["escapeClassificationDisagrees"] is py_esc, "B42b fixture " + label + ": escapeClassificationDisagrees")
        if expect_ref_fail:
            check(py_esc is None, "B42b fixture " + label + ": reference failure yields unresolved escape comparison (None)")
            check("ATANH_EVAL_FAILURE" in (py_rp[0], py_rm[0]), "B42b fixture " + label + ": reference hits ATANH_EVAL_FAILURE")
        rec = {"escapeClassificationDisagrees": py_esc}
        for tag, use32 in (("f64", False), ("f32", True)):
            cp = compare_against_ref_py(py_rp, run_orbit_float(complex(*flp), y0c, 14, use32), 0.001)
            cm = compare_against_ref_py(py_rm, run_orbit_float(complex(*flm), y0c, 14, use32), 0.001)
            st = pair_execution_status(cp[0], cm[0])
            check(jr[tag + "ExecutionStatus"] == st, "B42b fixture " + label + ": " + tag + "ExecutionStatus")
            check(jr[tag + "Disagrees"] == (cp[1] or cm[1]), "B42b fixture " + label + ": " + tag + "Disagrees")
            rec[tag + "ExecutionStatus"] = st
        if expect_ref_fail:
            check(rec["f64ExecutionStatus"] == "ATANH_EVAL_FAILURE" and rec["f32ExecutionStatus"] == "ATANH_EVAL_FAILURE",
                  "B42b fixture " + label + ": reference failure propagates to execution status")
        else:
            check(rec["f64ExecutionStatus"] != "OK" or rec["f32ExecutionStatus"] != "OK",
                  "B42b fixture " + label + ": float execution failure detected")
            check(py_esc is not None, "B42b fixture " + label + ": float-only failure leaves escape comparison resolved")
        fx_records.append(rec)
    fx_unresolved = sum(1 for r in fx_records if r["escapeClassificationDisagrees"] is None)
    fx_f64_fail = sum(1 for r in fx_records if r["f64ExecutionStatus"] != "OK")
    fx_f32_fail = sum(1 for r in fx_records if r["f32ExecutionStatus"] != "OK")
    check(fx_unresolved == 2, "B42b fixture unresolved escape count == 2")
    check(fx_f64_fail == 4 and fx_f32_fail == 4, "B42b fixture execution failure counts")
    check(
        all(jr["escapeClassificationDisagrees"] is None for jr, f in zip(js_fx, fixtures) if f[6]),
        "B42b JS reference execution failure reports escapeClassificationDisagrees null, not true",
    )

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
