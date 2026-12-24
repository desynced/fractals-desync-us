#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-03-001 (Mandelbox DE reliability atlas).
Verifies B34 provenance, B36 canonical grid agreement, B37 dual-resolution (h and h/2)
refined Float64 finite-iteration ray comparison + RayStatus taxonomy, and includes an
independently coded 60-digit decimal.Decimal orbit evaluator on selected boundary fixtures.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import copy
from decimal import Decimal, localcontext
import json
import math
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp03-reference-recipe.json")

sys.path.insert(0, os.path.join(ROOT, "work"))
from py_recipe_provenance import (
    verify_report_provenance,
    run_provenance_negative_tests,
    is_canonical_number,
)

checks = 0

def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError(f"FAIL: {msg}")

def cmp_val(a, b, rtol=1e-10, atol=1e-12, label=""):
    if a is None or b is None:
        check(a is None and b is None, f"{label}: None mismatch ({a} vs {b})")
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

def mandelbox_f64(p, scale, max_iter):
    px, py, pz = p
    zx, zy, zz = px, py, pz
    dr = 1.0
    abs_s = abs(scale)
    escaped = False
    for _ in range(max_iter):
        if zx > 1.0: zx = 2.0 - zx
        elif zx < -1.0: zx = -2.0 - zx
        if zy > 1.0: zy = 2.0 - zy
        elif zy < -1.0: zy = -2.0 - zy
        if zz > 1.0: zz = 2.0 - zz
        elif zz < -1.0: zz = -2.0 - zz
        r2 = zx*zx + zy*zy + zz*zz
        if r2 < 0.25:
            zx *= 4.0; zy *= 4.0; zz *= 4.0; dr *= 4.0
        elif r2 < 1.0:
            tmp = 1.0 / r2
            zx *= tmp; zy *= tmp; zz *= tmp; dr *= tmp
        zx = scale * zx + px
        zy = scale * zy + py
        zz = scale * zz + pz
        dr = dr * abs_s + 1.0
        if zx*zx + zy*zy + zz*zz > 10000.0:
            escaped = True
            break
    r = math.sqrt(zx*zx + zy*zy + zz*zz)
    de = (r / abs(dr)) if escaped else 0.0
    return escaped, de

def mandelbox_decimal60(p, scale, max_iter):
    """Independent 60-digit decimal.Decimal Mandelbox orbit evaluator for boundary fixtures."""
    with localcontext() as ctx:
        ctx.prec = 60
        px, py, pz = Decimal(str(p[0])), Decimal(str(p[1])), Decimal(str(p[2]))
        s = Decimal(str(scale))
        abs_s = abs(s)
        zx, zy, zz = px, py, pz
        dr = Decimal(1)
        one = Decimal(1)
        neg_one = Decimal(-1)
        two = Decimal(2)
        neg_two = Decimal(-2)
        quarter = Decimal("0.25")
        four = Decimal(4)
        bail = Decimal(10000)
        escaped = False
        for _ in range(max_iter):
            if zx > one: zx = two - zx
            elif zx < neg_one: zx = neg_two - zx
            if zy > one: zy = two - zy
            elif zy < neg_one: zy = neg_two - zy
            if zz > one: zz = two - zz
            elif zz < neg_one: zz = neg_two - zz
            r2 = zx*zx + zy*zy + zz*zz
            if r2 < quarter:
                zx *= four; zy *= four; zz *= four; dr *= four
            elif r2 < one:
                tmp = one / r2
                zx *= tmp; zy *= tmp; zz *= tmp; dr *= tmp
            zx = s * zx + px
            zy = s * zy + py
            zz = s * zz + pz
            dr = dr * abs_s + one
            if zx*zx + zy*zy + zz*zz > bail:
                escaped = True
                break
        r = (zx*zx + zy*zy + zz*zz).sqrt()
        de = float(r / abs(dr)) if escaped else 0.0
        return escaped, de

def ray_single_pass(orig, d, scale, ref_max_iter, scan_steps):
    esc0, _ = mandelbox_f64(orig, scale, ref_max_iter)
    if not esc0:
        return "HIT", 0.0
    dt = 9.0 / float(scan_steps)
    prev_t = 0.0
    for i in range(1, scan_steps + 1):
        t = i * dt
        pt = (orig[0] + t*d[0], orig[1] + t*d[1], orig[2] + t*d[2])
        esc, _ = mandelbox_f64(pt, scale, ref_max_iter)
        if not esc:
            lo, hi = prev_t, t
            for _ in range(24):
                mid = 0.5 * (lo + hi)
                mp = (orig[0] + mid*d[0], orig[1] + mid*d[1], orig[2] + mid*d[2])
                mesc, _ = mandelbox_f64(mp, scale, ref_max_iter)
                if mesc: lo = mid
                else: hi = mid
            return "HIT", 0.5 * (lo + hi)
        prev_t = t
    return "NO_HIT_DETECTED", None

def ray_ref_dual(orig, d, scale, ref_max_iter, scan_steps=450):
    cs, cd = ray_single_pass(orig, d, scale, ref_max_iter, scan_steps)
    fs, fd = ray_single_pass(orig, d, scale, ref_max_iter, scan_steps * 2)
    dt_c = 9.0 / float(scan_steps)
    dist_dis = (cs == "HIT" and fs == "HIT" and abs(cd - fd) > dt_c)
    if cs != fs or dist_dis:
        return "UNRESOLVED", None, True
    return fs, fd, False

def march_f64(orig, d, scale, max_iter, fudge, max_steps=80):
    t = 0.0
    for _ in range(max_steps):
        pt = (orig[0] + t*d[0], orig[1] + t*d[1], orig[2] + t*d[2])
        esc, de = mandelbox_f64(pt, scale, max_iter)
        if (not esc) or de <= 0.001:
            return "HIT", t
        t += fudge * de
        if t > 9.0:
            return "NO_HIT_DETECTED", None
    return "STEP_BUDGET_EXHAUSTED", None


import struct

def f32(x):
    return struct.unpack("<f", struct.pack("<f", float(x)))[0]

def mandelbox_eval_f32(p, scale, max_iter):
    px, py, pz = f32(p[0]), f32(p[1]), f32(p[2])
    s = f32(scale)
    zx, zy, zz = px, py, pz
    dr = f32(1.0)
    abs_s = abs(s)
    min_r2 = f32(0.25)
    fix_r2 = f32(1.0)
    escaped = False
    for _ in range(max_iter):
        if zx > 1.0: zx = f32(2.0 - zx)
        elif zx < -1.0: zx = f32(-2.0 - zx)
        if zy > 1.0: zy = f32(2.0 - zy)
        elif zy < -1.0: zy = f32(-2.0 - zy)
        if zz > 1.0: zz = f32(2.0 - zz)
        elif zz < -1.0: zz = f32(-2.0 - zz)
        r2 = f32(f32(f32(zx * zx) + f32(zy * zy)) + f32(zz * zz))
        if r2 < min_r2:
            m = f32(fix_r2 / min_r2)
            zx, zy, zz, dr = f32(zx * m), f32(zy * m), f32(zz * m), f32(dr * m)
        elif r2 < fix_r2:
            m = f32(fix_r2 / r2)
            zx, zy, zz, dr = f32(zx * m), f32(zy * m), f32(zz * m), f32(dr * m)
        zx = f32(f32(s * zx) + px)
        zy = f32(f32(s * zy) + py)
        zz = f32(f32(s * zz) + pz)
        dr = f32(f32(dr * abs_s) + f32(1.0))
        nr2 = f32(f32(f32(zx * zx) + f32(zy * zy)) + f32(zz * zz))
        if not (math.isfinite(nr2) and math.isfinite(dr)):
            return "NONFINITE_VALUE", False, float("nan")
        if nr2 > 10000.0:
            escaped = True
            break
    r = math.sqrt(f32(f32(f32(zx * zx) + f32(zy * zy)) + f32(zz * zz)))
    de = f32(r / abs(dr)) if escaped else 0.0
    if not math.isfinite(de):
        return "NONFINITE_VALUE", escaped, float("nan")
    return "OK", escaped, de

def sphere_trace_f32(orig, d, scale, max_iter, max_steps=80):
    t = 0.0
    for step in range(max_steps):
        pt = (orig[0] + t * d[0], orig[1] + t * d[1], orig[2] + t * d[2])
        st, esc, de = mandelbox_eval_f32(pt, scale, max_iter)
        if st != "OK" or not math.isfinite(de):
            return "NONFINITE", None, "NONFINITE_VALUE"
        if (not esc) or de <= 0.001:
            return "HIT", t, "OK"
        t += de
        if not math.isfinite(t):
            return "NONFINITE", None, "NONFINITE_VALUE"
        if t > 9.0:
            return "NO_HIT_DETECTED", None, "OK"
    return "STEP_BUDGET_EXHAUSTED", None, "STEP_BUDGET_EXHAUSTED"

def paired_counts(rows, ka, kb):
    return (
        sum(1 for r in rows if (not r[ka]) and (not r[kb])),
        sum(1 for r in rows if (not r[ka]) and r[kb]),
        sum(1 for r in rows if r[ka] and (not r[kb])),
        sum(1 for r in rows if r[ka] and r[kb]),
    )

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
    with tempfile.TemporaryDirectory(prefix="exp03-py-") as tmpdir:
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

    # Higher-precision 60-digit Decimal boundary fixtures (B37)
    boundary_fixtures = [
        ((0.0, 0.0, 0.0), -2.0, 16, False),
        ((5.0, 0.0, 0.0), -2.0, 16, True),
        ((1.0001, 0.5, -0.25), -2.0, 16, None),
        ((0.75, 0.75, 0.75), 2.0, 16, None),
    ]
    for pt, sc, mi, exp_esc in boundary_fixtures:
        esc_dec, de_dec = mandelbox_decimal60(pt, sc, mi)
        esc_f64, de_f64 = mandelbox_f64(pt, sc, mi)
        if exp_esc is not None:
            check(esc_dec is exp_esc, f"Decimal60 fixture {pt} escaped={exp_esc}")
        check(esc_dec == esc_f64, f"Decimal60 vs Float64 escape agreement on {pt}")
        cmp_val(de_dec, de_f64, rtol=1e-11, atol=1e-12, label=f"Decimal60 vs Float64 DE {pt}")

    def verify_scientific(rep_obj):
        strat_buckets = {}
        for item, js_s in zip(expected_schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            scale = item["resolvedParams"]["scale"]
            fudge = item["resolvedParams"]["fudge"]
            max_iter = item["resolvedParams"]["maxIter"]
            hit_tol = item["resolvedParams"]["hitTol"]

            ox = (prng.next_int(201) - 100) / 100.0
            oy = (prng.next_int(201) - 100) / 100.0
            oz = (prng.next_int(201) - 100) / 100.0
            on = math.sqrt(ox*ox + oy*oy + oz*oz) or 1.0
            orig = (4.5*ox/on, 4.5*oy/on, 4.5*oz/on)
            tx = (prng.next_int(81) - 40) / 100.0
            ty = (prng.next_int(81) - 40) / 100.0
            tz = (prng.next_int(81) - 40) / 100.0
            dx, dy, dz = tx - orig[0], ty - orig[1], tz - orig[2]
            dn = math.sqrt(dx*dx + dy*dy + dz*dz)
            d = (dx/dn, dy/dn, dz/dn)

            rs, rd, rdis = ray_ref_dual(orig, d, scale, max_iter + 8)
            check(js_s["refRayStatus"] == rs, f"refRayStatus {js_s['refRayStatus']} == {rs}")
            check(js_s["refResolutionDisagrees"] == rdis, "refResolutionDisagrees matches")
            check(js_s["refHit"] == (rs == "HIT"), "refHit matches")
            cmp_val(rd, js_s["refDist"], rtol=1e-11, atol=1e-11, label="refDist")

            raw_s, raw_d = march_f64(orig, d, scale, max_iter, 1.0)
            fud_s, fud_d = march_f64(orig, d, scale, max_iter, fudge)
            check(js_s["rawMarchRayStatus"] == raw_s, "rawMarchRayStatus matches")
            check(js_s["fudgeMarchRayStatus"] == fud_s, "fudgeMarchRayStatus matches")

            def eval_dis(ms, md):
                if ms in ("NONFINITE", "STEP_BUDGET_EXHAUSTED"):
                    return True
                if rs in ("NONFINITE", "UNRESOLVED") or rs != ms:
                    return True
                if rs == "NO_HIT_DETECTED":
                    return False
                return abs(md - rd) > hit_tol

            raw_dis = eval_dis(raw_s, raw_d)
            fud_dis = eval_dis(fud_s, fud_d)
            f32_s, f32_d, f32_exec = sphere_trace_f32(orig, d, scale, max_iter)
            f32_dis = eval_dis(f32_s, f32_d)
            check(js_s["rawMarchDisagrees"] == raw_dis, "rawMarchDisagrees matches")
            check(js_s["fudgeMarchDisagrees"] == fud_dis, "fudgeMarchDisagrees matches")
            check(js_s["f32MarchRayStatus"] == f32_s, "f32MarchRayStatus matches")
            check(js_s["f32ExecutionStatus"] == f32_exec, "f32ExecutionStatus matches")
            check(js_s["f32MarchDisagrees"] == f32_dis, "f32MarchDisagrees matches")

            # B44: Independently reconstruct probe point and evaluate pointDeOvershoot in Python (never copy JS flag)
            py_overshoot = False
            if rs == "HIT" and rd is not None and rd > 0.1:
                offset = 0.08
                t_probe = rd - offset
                probe_pt = (orig[0] + t_probe * d[0], orig[1] + t_probe * d[1], orig[2] + t_probe * d[2])
                _, pde = mandelbox_f64(probe_pt, scale, max_iter)
                if math.isfinite(pde) and pde > offset:
                    py_overshoot = True
            check(js_s["pointDeOvershoot"] == py_overshoot, "B44 pointDeOvershoot independently verified")

            py_row = {
                "refRayStatus": rs,
                "refHit": (rs == "HIT"),
                "refResolutionDisagrees": rdis,
                "pointDeOvershoot": py_overshoot,
                "rawMarchRayStatus": raw_s,
                "fudgeMarchRayStatus": fud_s,
                "f32MarchRayStatus": f32_s,
                "rawMarchDisagrees": raw_dis,
                "fudgeMarchDisagrees": fud_dis,
                "f32MarchDisagrees": f32_dis,
            }
            strat_buckets.setdefault((scale, fudge), []).append(py_row)

        all_rows = [r for rows in strat_buckets.values() for r in rows]
        check(len(rep_obj["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat_buckets[(cell["scale"], cell["fudge"])]
            check(cell["n"] == len(rows), "cell n")
            for field in ("refHit", "refResolutionDisagrees", "pointDeOvershoot", "rawMarchDisagrees", "fudgeMarchDisagrees", "f32MarchDisagrees"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(k / len(rows), cell[field]["rate"], rtol=1e-12, atol=1e-15, label=f"{field}.rate")
                cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
                cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")
            for pname, ka, kb in (("rawDeVsFudgeDe", "rawMarchDisagrees", "fudgeMarchDisagrees"), ("f64VsF32", "rawMarchDisagrees", "f32MarchDisagrees")):
                pd = cell["pairedDiscordance"][pname]
                n00, n01, n10, n11 = paired_counts(rows, ka, kb)
                check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), f"paired {pname}")
                cmp_val((n10 - n01) / len(rows), pd["pairedRateDiff"], rtol=1e-12, atol=1e-15, label=f"paired {pname} diff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        check(pooled["refHitCount"] == sum(1 for r in all_rows if r["refHit"]), "pooled refHitCount")
        check(pooled["refUnresolvedCount"] == sum(1 for r in all_rows if r["refRayStatus"] == "UNRESOLVED"), "pooled refUnresolvedCount")
        check(pooled["pointDeOvershootCount"] == sum(1 for r in all_rows if r["pointDeOvershoot"]), "pooled pointDeOvershootCount")
        check(pooled["rawMarchDisagreeCount"] == sum(1 for r in all_rows if r["rawMarchDisagrees"]), "pooled rawMarchDisagreeCount")
        check(pooled["fudgeMarchDisagreeCount"] == sum(1 for r in all_rows if r["fudgeMarchDisagrees"]), "pooled fudgeMarchDisagreeCount")
        check(pooled["f32MarchDisagreeCount"] == sum(1 for r in all_rows if r["f32MarchDisagrees"]), "pooled f32MarchDisagreeCount")
        check(pooled["rawBudgetExhaustedCount"] == sum(1 for r in all_rows if r["rawMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled rawBudgetExhaustedCount")
        check(pooled["fudgeBudgetExhaustedCount"] == sum(1 for r in all_rows if r["fudgeMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled fudgeBudgetExhaustedCount")
        check(pooled["f32BudgetExhaustedCount"] == sum(1 for r in all_rows if r["f32MarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled f32BudgetExhaustedCount")

    verify_scientific(rep)

    def rebuild_exp03_summary(obj):
        for cell in obj["summary"]["stratified"]:
            crows = [r for r in obj["results"] if r["scale"] == cell["scale"] and r["fudge"] == cell["fudge"]]
            for field in ("refHit", "refResolutionDisagrees", "pointDeOvershoot", "rawMarchDisagrees", "fudgeMarchDisagrees", "f32MarchDisagrees"):
                k = sum(1 for r in crows if r[field])
                lo, hi = wilson95(k, len(crows))
                cell[field] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
            for pname, ka, kb in (("rawDeVsFudgeDe", "rawMarchDisagrees", "fudgeMarchDisagrees"), ("f64VsF32", "rawMarchDisagrees", "f32MarchDisagrees")):
                n00, n01, n10, n11 = paired_counts(crows, ka, kb)
                cell["pairedDiscordance"][pname] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
        obj["summary"]["pooledDescriptive"]["pointDeOvershootCount"] = sum(1 for r in obj["results"] if r["pointDeOvershoot"])
        obj["summary"]["pooledDescriptive"]["f32MarchDisagreeCount"] = sum(1 for r in obj["results"] if r["f32MarchDisagrees"])

    # B42 negative forged-outcome mutation test (f32MarchDisagrees) with full summary rebuild
    forged = copy.deepcopy(rep)
    forged["results"][0]["f32MarchDisagrees"] = not forged["results"][0]["f32MarchDisagrees"]
    rebuild_exp03_summary(forged)
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged f32MarchDisagrees mutation rejected despite full consistent summary rebuild")

    # B44 dedicated pointDeOvershoot forged-outcome mutation test with full summary rebuild
    forged_ov = copy.deepcopy(rep)
    forged_ov["results"][0]["pointDeOvershoot"] = not forged_ov["results"][0]["pointDeOvershoot"]
    rebuild_exp03_summary(forged_ov)
    forged_ov_rejected = False
    try:
        verify_scientific(forged_ov)
    except AssertionError:
        forged_ov_rejected = True
    check(forged_ov_rejected, "B44 forged pointDeOvershoot mutation rejected despite full consistent summary rebuild")

    # B36: Python vs CLI agreement on canonical hitTol
    for val, expected in [(0.0001, True), (0.02, True), (0.0010000000000001, False), (0.0001 + 0.0002, False)]:
        check(is_canonical_number(val, 0.0001, 0.1, 1000000) is expected, f"B36 py hitTol={val!r}")
        rec_c = copy.deepcopy(recipe)
        rec_c["parameters"]["hitTol"] = val
        rec_c["sweep"] = [{"name": "scale", "values": [-2.0]}, {"name": "fudge", "values": [0.5]}]
        rec_c["replicates"] = 1
        with tempfile.TemporaryDirectory() as td2:
            rp = os.path.join(td2, "rec.json")
            op = os.path.join(td2, "out.json")
            with open(rp, "w", encoding="utf-8") as f:
                json.dump(rec_c, f)
            p = subprocess.run(["node", CLI, "experiment", "run", "--recipe", rp, "--out", op], capture_output=True, text=True)
            check((p.returncode == 0) is expected, f"B36 CLI agrees with Python on hitTol={val!r}")

    print(f"PASS test_exp03_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
