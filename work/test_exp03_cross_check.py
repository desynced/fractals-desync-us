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
                if rs in ("NONFINITE", "UNRESOLVED"):
                    return None
                if ms in ("NONFINITE", "STEP_BUDGET_EXHAUSTED"):
                    return None
                if rs != ms:
                    return True
                if rs == "NO_HIT_DETECTED":
                    return False
                return abs(md - rd) > hit_tol

            raw_dis = eval_dis(raw_s, raw_d)
            fud_dis = eval_dis(fud_s, fud_d)
            f32_s, f32_d, f32_exec = sphere_trace_f32(orig, d, scale, max_iter)
            f32_dis = eval_dis(f32_s, f32_d)
            check(js_s["rawMarchDisagrees"] is raw_dis, "rawMarchDisagrees matches")
            check(js_s["fudgeMarchDisagrees"] is fud_dis, "fudgeMarchDisagrees matches")
            check(js_s["f32MarchRayStatus"] == f32_s, "f32MarchRayStatus matches")
            check(js_s["f32ExecutionStatus"] == f32_exec, "f32ExecutionStatus matches")
            check(js_s["f32MarchDisagrees"] is f32_dis, "f32MarchDisagrees matches")

            # B44 + Gate-A F04: Independently reconstruct probe point and emit None when no eligible hit/probe ran
            py_overshoot = None
            if rs == "HIT" and rd is not None and rd > 0.1:
                offset = 0.08
                t_probe = rd - offset
                probe_pt = (orig[0] + t_probe * d[0], orig[1] + t_probe * d[1], orig[2] + t_probe * d[2])
                _, pde = mandelbox_f64(probe_pt, scale, max_iter)
                if math.isfinite(pde):
                    py_overshoot = bool(pde > offset)
            check(js_s["pointDeOvershoot"] is py_overshoot, "B44 pointDeOvershoot independently verified")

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

        def py_probe_block(rows, field):
            probes = [r[field] for r in rows if isinstance(r[field], bool)]
            pc = len(probes)
            k = sum(1 for v in probes if v)
            if pc == 0:
                return {"total": len(rows), "probeCount": 0, "excludedCount": len(rows), "count": 0, "rate": None, "wilson95": {"low": None, "high": None}, "estimateAvailable": False}
            lo, hi = wilson95(k, pc)
            return {"total": len(rows), "probeCount": pc, "excludedCount": len(rows) - pc, "count": k, "rate": k / pc, "wilson95": {"low": lo, "high": hi}, "estimateAvailable": True}

        def py_method_block(rows, sfield, dfield):
            ref_unres = sum(1 for r in rows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
            meth_fail = sum(1 for r in rows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r[sfield] in ("STEP_BUDGET_EXHAUSTED", "NONFINITE"))
            elig = [r for r in rows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r[sfield] not in ("STEP_BUDGET_EXHAUSTED", "NONFINITE")]
            ec = len(elig)
            dis = sum(1 for r in elig if r[dfield] is True)
            if ec == 0:
                return {"total": len(rows), "referenceUnresolved": ref_unres, "methodFailed": meth_fail, "eligibleComparison": 0, "disagreementAmongEligible": 0, "count": 0, "rate": None, "wilson95": {"low": None, "high": None}, "estimateAvailable": False}
            lo, hi = wilson95(dis, ec)
            return {"total": len(rows), "referenceUnresolved": ref_unres, "methodFailed": meth_fail, "eligibleComparison": ec, "disagreementAmongEligible": dis, "count": dis, "rate": dis / ec, "wilson95": {"low": lo, "high": hi}, "estimateAvailable": True}

        def py_paired_block(rows, ka, kb):
            ex_ref = sum(1 for r in rows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
            elig = [r for r in rows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and isinstance(r[ka], bool) and isinstance(r[kb], bool)]
            ex_meth = len(rows) - ex_ref - len(elig)
            n00, n01, n10, n11 = paired_counts(elig, ka, kb)
            ec = len(elig)
            return {
                "total": len(rows), "eligibleCount": ec, "excludedCount": ex_ref + ex_meth,
                "excludedRefUnresolved": ex_ref, "excludedMethodFailed": ex_meth,
                "n00": n00, "n01": n01, "n10": n10, "n11": n11,
                "discordantCount": n01 + n10,
                "discordanceRate": (n01 + n10) / ec if ec > 0 else None,
                "pairedRateDiff": (n10 - n01) / ec if ec > 0 else None,
                "estimateAvailable": ec > 0,
            }

        all_rows = [r for rows in strat_buckets.values() for r in rows]
        check(len(rep_obj["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat_buckets[(cell["scale"], cell["fudge"])]
            check(cell["n"] == len(rows), "cell n")
            for field in ("refHit", "refResolutionDisagrees"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(k / len(rows), cell[field]["rate"], rtol=1e-12, atol=1e-15, label=f"{field}.rate")
                cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
                cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")
            pb = py_probe_block(rows, "pointDeOvershoot")
            jpb = cell["pointDeOvershoot"]
            check(jpb["probeCount"] == pb["probeCount"] and jpb["excludedCount"] == pb["excludedCount"] and jpb["count"] == pb["count"], "pointDeOvershoot counts")
            check(jpb["estimateAvailable"] is pb["estimateAvailable"], "pointDeOvershoot estimateAvailable")
            cmp_val(pb["rate"], jpb["rate"], rtol=1e-12, atol=1e-15, label="pointDeOvershoot.rate")
            cmp_val(pb["wilson95"]["low"], jpb["wilson95"]["low"], rtol=1e-12, atol=1e-15, label="pointDeOvershoot.low")
            cmp_val(pb["wilson95"]["high"], jpb["wilson95"]["high"], rtol=1e-12, atol=1e-15, label="pointDeOvershoot.high")
            for sfield, dfield in (("rawMarchRayStatus", "rawMarchDisagrees"), ("fudgeMarchRayStatus", "fudgeMarchDisagrees"), ("f32MarchRayStatus", "f32MarchDisagrees")):
                mb = py_method_block(rows, sfield, dfield)
                jmb = cell[dfield]
                for ck in ("total", "referenceUnresolved", "methodFailed", "eligibleComparison", "disagreementAmongEligible", "count", "estimateAvailable"):
                    check(jmb[ck] == mb[ck], f"{dfield}.{ck}")
                cmp_val(mb["rate"], jmb["rate"], rtol=1e-12, atol=1e-15, label=f"{dfield}.rate")
                cmp_val(mb["wilson95"]["low"], jmb["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{dfield}.low")
                cmp_val(mb["wilson95"]["high"], jmb["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{dfield}.high")
            for pname, ka, kb in (("rawDeVsFudgeDe", "rawMarchDisagrees", "fudgeMarchDisagrees"), ("f64VsF32", "rawMarchDisagrees", "f32MarchDisagrees")):
                pd = cell["pairedDiscordance"][pname]
                epd = py_paired_block(rows, ka, kb)
                for ck in ("total", "eligibleCount", "excludedCount", "excludedRefUnresolved", "excludedMethodFailed", "n00", "n01", "n10", "n11", "discordantCount", "estimateAvailable"):
                    check(pd[ck] == epd[ck], f"paired {pname}.{ck}")
                cmp_val(epd["pairedRateDiff"], pd["pairedRateDiff"], rtol=1e-12, atol=1e-15, label=f"paired {pname} diff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        check(pooled["refHitCount"] == sum(1 for r in all_rows if r["refHit"]), "pooled refHitCount")
        check(pooled["refUnresolvedCount"] == sum(1 for r in all_rows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE")), "pooled refUnresolvedCount")
        check(pooled["pointDeProbeCount"] == sum(1 for r in all_rows if isinstance(r["pointDeOvershoot"], bool)), "pooled pointDeProbeCount")
        check(pooled["pointDeOvershootCount"] == sum(1 for r in all_rows if r["pointDeOvershoot"] is True), "pooled pointDeOvershootCount")
        check(pooled["rawMarchDisagreeCount"] == sum(1 for r in all_rows if r["rawMarchDisagrees"] is True), "pooled rawMarchDisagreeCount")
        check(pooled["fudgeMarchDisagreeCount"] == sum(1 for r in all_rows if r["fudgeMarchDisagrees"] is True), "pooled fudgeMarchDisagreeCount")
        check(pooled["f32MarchDisagreeCount"] == sum(1 for r in all_rows if r["f32MarchDisagrees"] is True), "pooled f32MarchDisagreeCount")
        check(pooled["rawBudgetExhaustedCount"] == sum(1 for r in all_rows if r["rawMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled rawBudgetExhaustedCount")
        check(pooled["fudgeBudgetExhaustedCount"] == sum(1 for r in all_rows if r["fudgeMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled fudgeBudgetExhaustedCount")
        check(pooled["f32BudgetExhaustedCount"] == sum(1 for r in all_rows if r["f32MarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled f32BudgetExhaustedCount")

    verify_scientific(rep)

    # Gate-A F04: Hand-constructed ray fixtures covering all 5 RayStatus values + 0-eligible cell in Python vs JS
    fixture_js = """
import { summarizeExp03 } from './site/fractals/experiments/entries/exp03_mandelbox.js';
const base = {
  scale: -2.0, fudge: 0.5, f64ExecutionStatus: 'OK', f32ExecutionStatus: 'OK',
  rawMarchError: null, fudgeMarchError: null, f32MarchError: null,
};
const rows = [
  { ...base, refRayStatus: 'HIT', refResolutionDisagrees: false, refHit: true, refDist: 2.0, pointDeOvershoot: true, rawMarchRayStatus: 'HIT', fudgeMarchRayStatus: 'HIT', f32MarchRayStatus: 'HIT', rawMarchDisagrees: false, fudgeMarchDisagrees: true, f32MarchDisagrees: false },
  { ...base, refRayStatus: 'NO_HIT_DETECTED', refResolutionDisagrees: false, refHit: false, refDist: null, pointDeOvershoot: null, rawMarchRayStatus: 'NO_HIT_DETECTED', fudgeMarchRayStatus: 'STEP_BUDGET_EXHAUSTED', f32MarchRayStatus: 'NONFINITE', rawMarchDisagrees: false, fudgeMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'UNRESOLVED', refResolutionDisagrees: true, refHit: false, refDist: null, pointDeOvershoot: null, rawMarchRayStatus: 'HIT', fudgeMarchRayStatus: 'NO_HIT_DETECTED', f32MarchRayStatus: 'HIT', rawMarchDisagrees: null, fudgeMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'NONFINITE', refResolutionDisagrees: false, refHit: false, refDist: null, pointDeOvershoot: null, rawMarchRayStatus: 'NONFINITE', fudgeMarchRayStatus: 'HIT', f32MarchRayStatus: 'NO_HIT_DETECTED', rawMarchDisagrees: null, fudgeMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'HIT', refResolutionDisagrees: false, refHit: true, refDist: 1.5, pointDeOvershoot: false, rawMarchRayStatus: 'STEP_BUDGET_EXHAUSTED', fudgeMarchRayStatus: 'HIT', f32MarchRayStatus: 'HIT', rawMarchDisagrees: null, fudgeMarchDisagrees: false, f32MarchDisagrees: true },
];
const zeroRows = [rows[2], rows[3]];
console.log(JSON.stringify({ mixed: summarizeExp03(rows, {}), zero: summarizeExp03(zeroRows, {}) }));
"""
    fix_out = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", fixture_js], cwd=ROOT, text=True))
    mc = fix_out["mixed"]["stratified"][0]
    check(mc["pointDeOvershoot"]["probeCount"] == 2 and mc["pointDeOvershoot"]["rate"] == 0.5, "Gate-A F04 py fixture probeCount=2, rate=0.5")
    check(mc["rawMarchDisagrees"]["referenceUnresolved"] == 2 and mc["rawMarchDisagrees"]["methodFailed"] == 1 and mc["rawMarchDisagrees"]["eligibleComparison"] == 2 and mc["rawMarchDisagrees"]["disagreementAmongEligible"] == 0, "Gate-A F04 py fixture raw denominators")
    check(mc["fudgeMarchDisagrees"]["referenceUnresolved"] == 2 and mc["fudgeMarchDisagrees"]["methodFailed"] == 1 and mc["fudgeMarchDisagrees"]["eligibleComparison"] == 2 and mc["fudgeMarchDisagrees"]["disagreementAmongEligible"] == 1, "Gate-A F04 py fixture fudge denominators")
    check(mc["pairedDiscordance"]["rawDeVsFudgeDe"]["eligibleCount"] == 1 and mc["pairedDiscordance"]["rawDeVsFudgeDe"]["excludedCount"] == 4, "Gate-A F04 py fixture paired subset")
    zc = fix_out["zero"]["stratified"][0]
    check(zc["rawMarchDisagrees"]["eligibleComparison"] == 0 and zc["rawMarchDisagrees"]["rate"] is None and zc["rawMarchDisagrees"]["wilson95"]["low"] is None and zc["rawMarchDisagrees"]["estimateAvailable"] is False, "Gate-A F04 py fixture 0-eligible unavailable estimate")

    def rebuild_exp03_summary(obj):
        for cell in obj["summary"]["stratified"]:
            crows = [r for r in obj["results"] if r["scale"] == cell["scale"] and r["fudge"] == cell["fudge"]]
            for field in ("refHit", "refResolutionDisagrees"):
                k = sum(1 for r in crows if r[field])
                lo, hi = wilson95(k, len(crows))
                cell[field] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
            probes = [r["pointDeOvershoot"] for r in crows if isinstance(r["pointDeOvershoot"], bool)]
            pc = len(probes)
            pk = sum(1 for v in probes if v)
            if pc == 0:
                cell["pointDeOvershoot"] = {"total": len(crows), "probeCount": 0, "excludedCount": len(crows), "count": 0, "rate": None, "wilson95": {"low": None, "high": None}, "estimateAvailable": False}
            else:
                lo, hi = wilson95(pk, pc)
                cell["pointDeOvershoot"] = {"total": len(crows), "probeCount": pc, "excludedCount": len(crows) - pc, "count": pk, "rate": pk / pc, "wilson95": {"low": lo, "high": hi}, "estimateAvailable": True}
            for sfield, dfield in (("rawMarchRayStatus", "rawMarchDisagrees"), ("fudgeMarchRayStatus", "fudgeMarchDisagrees"), ("f32MarchRayStatus", "f32MarchDisagrees")):
                ru = sum(1 for r in crows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
                mf = sum(1 for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r[sfield] in ("STEP_BUDGET_EXHAUSTED", "NONFINITE"))
                el = [r for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r[sfield] not in ("STEP_BUDGET_EXHAUSTED", "NONFINITE")]
                ec = len(el)
                dis = sum(1 for r in el if r[dfield] is True)
                if ec == 0:
                    cell[dfield] = {"total": len(crows), "referenceUnresolved": ru, "methodFailed": mf, "eligibleComparison": 0, "disagreementAmongEligible": 0, "count": 0, "rate": None, "wilson95": {"low": None, "high": None}, "estimateAvailable": False}
                else:
                    lo, hi = wilson95(dis, ec)
                    cell[dfield] = {"total": len(crows), "referenceUnresolved": ru, "methodFailed": mf, "eligibleComparison": ec, "disagreementAmongEligible": dis, "count": dis, "rate": dis / ec, "wilson95": {"low": lo, "high": hi}, "estimateAvailable": True}
            for pname, ka, kb in (("rawDeVsFudgeDe", "rawMarchDisagrees", "fudgeMarchDisagrees"), ("f64VsF32", "rawMarchDisagrees", "f32MarchDisagrees")):
                ex_ref = sum(1 for r in crows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
                el = [r for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and isinstance(r[ka], bool) and isinstance(r[kb], bool)]
                ex_meth = len(crows) - ex_ref - len(el)
                n00, n01, n10, n11 = paired_counts(el, ka, kb)
                ec = len(el)
                cell["pairedDiscordance"][pname] = {"total": len(crows), "eligibleCount": ec, "excludedCount": ex_ref + ex_meth, "excludedRefUnresolved": ex_ref, "excludedMethodFailed": ex_meth, "n00": n00, "n01": n01, "n10": n10, "n11": n11, "discordantCount": n01 + n10, "discordanceRate": (n01 + n10) / ec if ec > 0 else None, "pairedRateDiff": (n10 - n01) / ec if ec > 0 else None, "estimateAvailable": ec > 0}
        obj["summary"]["pooledDescriptive"]["pointDeProbeCount"] = sum(1 for r in obj["results"] if isinstance(r["pointDeOvershoot"], bool))
        obj["summary"]["pooledDescriptive"]["pointDeOvershootCount"] = sum(1 for r in obj["results"] if r["pointDeOvershoot"] is True)
        obj["summary"]["pooledDescriptive"]["f32MarchDisagreeCount"] = sum(1 for r in obj["results"] if r["f32MarchDisagrees"] is True)

    # B42 negative forged-outcome mutation test (f32MarchDisagrees) with full summary rebuild
    forged = copy.deepcopy(rep)
    f32_idx = next(i for i, r in enumerate(forged["results"]) if isinstance(r["f32MarchDisagrees"], bool))
    forged["results"][f32_idx]["f32MarchDisagrees"] = not forged["results"][f32_idx]["f32MarchDisagrees"]
    rebuild_exp03_summary(forged)
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged f32MarchDisagrees mutation rejected despite full consistent summary rebuild")

    # B44 dedicated pointDeOvershoot forged-outcome mutation test with full summary rebuild
    forged_ov = copy.deepcopy(rep)
    ov_idx = next(i for i, r in enumerate(forged_ov["results"]) if isinstance(r["pointDeOvershoot"], bool))
    forged_ov["results"][ov_idx]["pointDeOvershoot"] = not forged_ov["results"][ov_idx]["pointDeOvershoot"]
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
