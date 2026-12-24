#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-04-001 (Quaternion Julia noncommutative Jacobian).
Verifies B34 provenance, B36 canonical grid agreement, B37 dual-resolution decoupled ray
comparison + 60-digit decimal.Decimal boundary orbit fixtures, and B39 true 4x4 singular
values cross-checked against independent NumPy np.linalg.svd.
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

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp04-reference-recipe.json")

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

PRESETS = {
    "classic": (-0.2, 0.6, 0.2, 0.0),
    "spiral": (-0.4, 0.5, -0.2, 0.3),
    "dust": (0.28, 0.52, -0.15, 0.25),
}

def qmul(a, b):
    return (
        a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
        a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
        a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
        a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0],
    )

def L_plus_R(q):
    w, x, y, z = q
    L = np.array([[w,-x,-y,-z],[x,w,-z,y],[y,z,w,-x],[z,-y,x,w]], dtype=np.float64)
    R = np.array([[w,-x,-y,-z],[x,w,z,-y],[y,-z,w,x],[z,y,-x,w]], dtype=np.float64)
    return L + R

def quat_membership_f64(q0, c, max_iter):
    q = list(q0)
    for _ in range(max_iter):
        r2 = q[0]*q[0] + q[1]*q[1] + q[2]*q[2] + q[3]*q[3]
        if r2 > 16.0:
            return True
        q2 = qmul(q, q)
        q = [q2[i] + c[i] for i in range(4)]
    return (q[0]*q[0] + q[1]*q[1] + q[2]*q[2] + q[3]*q[3]) > 16.0

def quat_membership_decimal60(q0, c, max_iter):
    """Independent 60-digit decimal.Decimal Quaternion Julia orbit evaluator for boundary fixtures."""
    with localcontext() as ctx:
        ctx.prec = 60
        w, x, y, z = [Decimal(str(v)) for v in q0]
        cw, cx, cy, cz = [Decimal(str(v)) for v in c]
        two = Decimal(2)
        bail = Decimal(16)
        for _ in range(max_iter):
            if w*w + x*x + y*y + z*z > bail:
                return True
            nw = w*w - x*x - y*y - z*z + cw
            nx = two*w*x + cx
            ny = two*w*y + cy
            nz = two*w*z + cz
            w, x, y, z = nw, nx, ny, nz
        return (w*w + x*x + y*y + z*z) > bail

def ray_single_pass_4d(orig, d, c, ref_max_iter, scan_steps):
    if not quat_membership_f64(orig, c, ref_max_iter):
        return "HIT", 0.0
    dt = 6.0 / float(scan_steps)
    prev_t = 0.0
    for i in range(1, scan_steps + 1):
        t = i * dt
        pt = (orig[0]+t*d[0], orig[1]+t*d[1], orig[2]+t*d[2], orig[3]+t*d[3])
        if not quat_membership_f64(pt, c, ref_max_iter):
            lo, hi = prev_t, t
            for _ in range(24):
                mid = 0.5 * (lo + hi)
                mp = (orig[0]+mid*d[0], orig[1]+mid*d[1], orig[2]+mid*d[2], orig[3]+mid*d[3])
                if quat_membership_f64(mp, c, ref_max_iter):
                    lo = mid
                else:
                    hi = mid
            return "HIT", 0.5 * (lo + hi)
        prev_t = t
    return "NO_HIT_DETECTED", None

def ray_ref_dual_4d(orig, d, c, ref_max_iter, scan_steps=400):
    cs, cd = ray_single_pass_4d(orig, d, c, ref_max_iter, scan_steps)
    fs, fd = ray_single_pass_4d(orig, d, c, ref_max_iter, scan_steps * 2)
    dt_c = 6.0 / float(scan_steps)
    dist_dis = (cs == "HIT" and fs == "HIT" and abs(cd - fd) > dt_c)
    if cs != fs or dist_dis:
        return "UNRESOLVED", None, True
    return fs, fd, False


import struct

def f32(x):
    return struct.unpack("<f", struct.pack("<f", float(x)))[0]

def eval_quat_full_f64(q0, c, max_iter, d4):
    q = list(q0)
    J = np.eye(4, dtype=np.float64)
    d_sc = 1.0
    escaped = False
    for _ in range(max_iter):
        r2 = sum(v*v for v in q)
        if not math.isfinite(r2):
            return "NONFINITE_VALUE", False, float("nan"), float("nan"), "NONFINITE_VALUE"
        if r2 > 16.0:
            escaped = True
            break
        r = math.sqrt(r2)
        J = L_plus_R(q) @ J
        d_sc = 2.0 * r * d_sc
        q2 = qmul(q, q)
        q = [q2[i] + c[i] for i in range(4)]
        if not math.isfinite(d_sc):
            return "NONFINITE_VALUE", False, float("nan"), float("nan"), "NONFINITE_VALUE"
    r2 = sum(v*v for v in q)
    if not math.isfinite(r2):
        return "NONFINITE_VALUE", escaped, float("nan"), float("nan"), "NONFINITE_VALUE"
    if r2 > 16.0:
        escaped = True
    if not escaped:
        return "OK", False, 0.0, 0.0, "OK"
    r = math.sqrt(r2)
    lnr = math.log(r)
    de_sc = (0.5 * r * lnr) / d_sc
    jv = J @ np.array(d4, dtype=np.float64)
    jv_norm = float(np.linalg.norm(jv))
    if jv_norm > 0.0 and math.isfinite(jv_norm):
        de_jac = (0.5 * r * lnr) / jv_norm
        de_jac_status = "OK"
    else:
        de_jac = de_sc
        de_jac_status = "SCALAR_FALLBACK_SINGULAR_JV"
    return "OK", True, de_jac, de_sc, de_jac_status

def eval_quat_scalar_f32(q0, c, max_iter):
    w, x, y, z = f32(q0[0]), f32(q0[1]), f32(q0[2]), f32(q0[3])
    cw, cx, cy, cz = f32(c[0]), f32(c[1]), f32(c[2]), f32(c[3])
    d = f32(1.0)
    escaped = False
    for _ in range(max_iter):
        r2 = f32(f32(f32(w * w) + f32(x * x)) + f32(f32(y * y) + f32(z * z)))
        if not math.isfinite(r2):
            return "NONFINITE_VALUE", False, float("nan")
        if r2 > 16.0:
            escaped = True
            break
        d = f32(f32(2.0 * f32(math.sqrt(r2))) * d)
        nw = f32(f32(f32(f32(w * w) - f32(x * x)) - f32(f32(y * y) + f32(z * z))) + cw)
        nx = f32(f32(2.0 * f32(w * x)) + cx)
        ny = f32(f32(2.0 * f32(w * y)) + cy)
        nz = f32(f32(2.0 * f32(w * z)) + cz)
        if not (math.isfinite(nw) and math.isfinite(nx) and math.isfinite(ny) and math.isfinite(nz) and math.isfinite(d)):
            return "NONFINITE_VALUE", False, float("nan")
        w, x, y, z = nw, nx, ny, nz
    r2 = f32(f32(f32(w * w) + f32(x * x)) + f32(f32(y * y) + f32(z * z)))
    if not math.isfinite(r2):
        return "NONFINITE_VALUE", escaped, float("nan")
    if r2 > 16.0:
        escaped = True
    if not escaped:
        return "OK", False, 0.0
    r = f32(math.sqrt(r2))
    de = f32(f32(0.5 * f32(r * f32(math.log(r)))) / d)
    if not math.isfinite(de):
        return "NONFINITE_VALUE", True, float("nan")
    return "OK", True, de

def march_quat_ray(orig, d, c, max_iter, mode, max_steps=80):
    t = 0.0
    fallback_count = 0
    de_status = "OK"
    for _ in range(max_steps):
        pt = (orig[0] + t * d[0], orig[1] + t * d[1], orig[2] + t * d[2], orig[3] + t * d[3])
        if mode == "f32":
            st, esc, de = eval_quat_scalar_f32(pt, c, max_iter)
        else:
            st, esc, de_jac, de_sc, jst = eval_quat_full_f64(pt, c, max_iter, d)
            if mode == "jac" and jst == "SCALAR_FALLBACK_SINGULAR_JV":
                fallback_count += 1
                de_status = "SCALAR_FALLBACK_SINGULAR_JV"
            de = de_jac if mode == "jac" else de_sc
        if st != "OK" or not math.isfinite(de):
            return "NONFINITE", None, "NONFINITE_VALUE", "NONFINITE_VALUE", fallback_count
        if (not esc) or de <= 0.001:
            return "HIT", t, "OK", de_status, fallback_count
        t += de
        if not math.isfinite(t):
            return "NONFINITE", None, "NONFINITE_VALUE", "NONFINITE_VALUE", fallback_count
        if t > 6.0:
            return "NO_HIT_DETECTED", None, "OK", de_status, fallback_count
    return "STEP_BUDGET_EXHAUSTED", None, "STEP_BUDGET_EXHAUSTED", de_status, fallback_count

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
    with tempfile.TemporaryDirectory(prefix="exp04-py-") as tmpdir:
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
    for q0, preset, mi, exp_esc in [
        ((0.0, 0.0, 0.0, 0.0), "classic", 14, False),
        ((3.0, 0.0, 0.0, 0.0), "classic", 14, True),
        ((0.45, -0.35, 0.25, -0.25), "spiral", 14, None),
        ((0.35, 0.25, -0.15, 0.25), "dust", 14, None),
    ]:
        c = PRESETS[preset]
        esc_dec = quat_membership_decimal60(q0, c, mi)
        esc_f64 = quat_membership_f64(q0, c, mi)
        if exp_esc is not None:
            check(esc_dec is exp_esc, f"Decimal60 fixture {q0} escaped={exp_esc}")
        check(esc_dec == esc_f64, f"Decimal60 vs Float64 escape agreement on {q0}")

    def verify_scientific(rep_obj):
        strat_buckets = {}
        for item, js_s in zip(expected_schedule, rep_obj["results"]):
            prng = Pcg32Py(item["sampleSeed"])
            preset = item["resolvedParams"]["cPreset"]
            slice_z = item["resolvedParams"]["sliceZ"]
            max_iter = item["resolvedParams"]["maxIter"]
            c = PRESETS[preset]

            probe = [(prng.next_int(121) - 60) / 100.0 for _ in range(3)] + [slice_z]
            # Independent L(q) + R(q) Jacobian propagation + NumPy SVD cross-check (B39)
            q = list(probe)
            J = np.eye(4, dtype=np.float64)
            d_sc = 1.0
            for _ in range(5):
                r = math.sqrt(sum(v*v for v in q))
                J = L_plus_R(q) @ J
                d_sc = 2.0 * r * d_sc
                q2 = qmul(q, q)
                q = [q2[i] + c[i] for i in range(4)]

            col_norms = [float(np.linalg.norm(J[:, col])) for col in range(4)]
            col_stretch = (max(col_norms) / min(col_norms)) if min(col_norms) > 0 else None
            sv = np.linalg.svd(J, compute_uv=False)
            sigma_max = float(sv[0])
            sigma_min = float(sv[-1])
            cond_num = (sigma_max / sigma_min) if sigma_min > 0 else None
            overest = (d_sc / sigma_max) if sigma_max > 0 else None

            # B42: Independently verify central finite-difference Jacobian max error & fdJacobianVerified
            h_fd = 1e-6
            def iter5(p0):
                cur = list(p0)
                for _ in range(5):
                    q2_ = qmul(cur, cur)
                    cur = [q2_[idx] + c[idx] for idx in range(4)]
                return cur
            py_fd_max_err = 0.0
            for col in range(4):
                qp = list(probe); qp[col] += h_fd
                qm = list(probe); qm[col] -= h_fd
                fp = iter5(qp); fm = iter5(qm)
                for row in range(4):
                    fd_val = (fp[row] - fm[row]) / (2.0 * h_fd)
                    err = abs(fd_val - float(J[row, col]))
                    if err > py_fd_max_err:
                        py_fd_max_err = err
            py_fd_verified = py_fd_max_err <= 1e-4 * (1.0 + sigma_max)
            py_scalar_bound = sigma_max <= d_sc * (1.0 + 1e-11)
            check(py_scalar_bound, "true operator norm <= scalar bound")
            check(js_s["scalarBoundHolds"] == py_scalar_bound, "js scalarBoundHolds matches independent check")
            cmp_val(py_fd_max_err, js_s["fdJacobianMaxErr"], rtol=1e-2, atol=1e-8 * max(1.0, sigma_max), label="fdJacobianMaxErr")
            check(js_s["fdJacobianVerified"] == py_fd_verified, "js fdJacobianVerified matches independent FD check")
            cmp_val(col_stretch, js_s["columnStretchRatio"], rtol=1e-10, label="columnStretchRatio")
            cmp_val(sigma_max, js_s["sigmaMax"], rtol=1e-10, label="sigmaMax vs np.linalg.svd")
            gram_floor = 16.0 * float(np.finfo(np.float64).eps) * sigma_max * sigma_max
            if sigma_max > 0.0 and (sigma_min * sigma_min) <= gram_floor:
                check(js_s["sigmaMin"] is None and js_s["singularConditionNumber"] is None, "B46 SIGMA_MIN_UNRESOLVED below Gram floor")
            else:
                sv_rtol = max(1e-9, 1e-15 * (cond_num * cond_num)) if cond_num is not None else 1e-9
                cmp_val(sigma_min, js_s["sigmaMin"], rtol=sv_rtol, atol=1e-10 * max(1.0, sigma_max), label="sigmaMin vs np.linalg.svd")
                cmp_val(cond_num, js_s["singularConditionNumber"], rtol=sv_rtol, label="singularConditionNumber vs np.linalg.svd")
            cmp_val(overest, js_s["scalarOverestRatio"], rtol=1e-10, label="scalarOverestRatio")

            # Reproduce decoupled dual-resolution ray reference (B37)
            ow = (prng.next_int(201) - 100) / 100.0
            ox = (prng.next_int(201) - 100) / 100.0
            oy = (prng.next_int(201) - 100) / 100.0
            on = math.sqrt(ow*ow + ox*ox + oy*oy) or 1.0
            orig = (3.0*ow/on, 3.0*ox/on, 3.0*oy/on, slice_z)
            tw = (prng.next_int(61) - 30) / 100.0
            tx = (prng.next_int(61) - 30) / 100.0
            ty = (prng.next_int(61) - 30) / 100.0
            dw, dx, dy = tw - orig[0], tx - orig[1], ty - orig[2]
            dn = math.sqrt(dw*dw + dx*dx + dy*dy)
            d = (dw/dn, dx/dn, dy/dn, 0.0)

            rs, rd, rdis = ray_ref_dual_4d(orig, d, c, max_iter + 8)
            check(js_s["refRayStatus"] == rs, f"refRayStatus {js_s['refRayStatus']} == {rs}")
            check(js_s["refResolutionDisagrees"] == rdis, "refResolutionDisagrees matches")
            check(js_s["refHit"] == (rs == "HIT"), "refHit matches")
            cmp_val(rd, js_s["refDist"], rtol=1e-11, atol=1e-11, label="refDist")
            hit_tol = item["resolvedParams"]["hitTol"]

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

            jac_s, jac_d, _, jac_de_st, jac_fb_cnt = march_quat_ray(orig, d, c, max_iter, "jac")
            sca_s, sca_d, _, _, _ = march_quat_ray(orig, d, c, max_iter, "scalar")
            f32_s, f32_d, f32_exec, _, _ = march_quat_ray(orig, d, c, max_iter, "f32")
            jac_dis = eval_dis(jac_s, jac_d)
            sca_dis = eval_dis(sca_s, sca_d)
            f32_dis = eval_dis(f32_s, f32_d)
            check(js_s["jacMarchRayStatus"] == jac_s, "jacMarchRayStatus matches")
            check(js_s["scalarMarchRayStatus"] == sca_s, "scalarMarchRayStatus matches")
            check(js_s["f32MarchRayStatus"] == f32_s, "f32MarchRayStatus matches")
            check(js_s["f32ExecutionStatus"] == f32_exec, "f32ExecutionStatus matches")
            check(js_s["jacDeStatus"] == jac_de_st, "B42 jacDeStatus independently verified")
            check(js_s["jacScalarFallbackCount"] == jac_fb_cnt, "B42 jacScalarFallbackCount independently verified")
            check(js_s["jacMarchDisagrees"] == jac_dis, "jacMarchDisagrees matches")
            check(js_s["scalarMarchDisagrees"] == sca_dis, "scalarMarchDisagrees matches")
            check(js_s["f32MarchDisagrees"] == f32_dis, "f32MarchDisagrees matches")

            py_row = {
                "refRayStatus": rs,
                "refHit": (rs == "HIT"),
                "refResolutionDisagrees": rdis,
                "jacMarchRayStatus": jac_s,
                "scalarMarchRayStatus": sca_s,
                "f32MarchRayStatus": f32_s,
                "jacScalarFallbackCount": jac_fb_cnt,
                "jacMarchDisagrees": jac_dis,
                "scalarMarchDisagrees": sca_dis,
                "f32MarchDisagrees": f32_dis,
            }
            strat_buckets.setdefault((preset, slice_z), []).append(py_row)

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
            rows = strat_buckets[(cell["cPreset"], cell["sliceZ"])]
            check(cell["n"] == len(rows), "cell n")
            for field in ("refHit", "refResolutionDisagrees"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_val(k / len(rows), cell[field]["rate"], rtol=1e-12, atol=1e-15, label=f"{field}.rate")
                cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
                cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")
            for sfield, dfield in (("jacMarchRayStatus", "jacMarchDisagrees"), ("scalarMarchRayStatus", "scalarMarchDisagrees"), ("f32MarchRayStatus", "f32MarchDisagrees")):
                mb = py_method_block(rows, sfield, dfield)
                jmb = cell[dfield]
                for ck in ("total", "referenceUnresolved", "methodFailed", "eligibleComparison", "disagreementAmongEligible", "count", "estimateAvailable"):
                    check(jmb[ck] == mb[ck], f"{dfield}.{ck}")
                cmp_val(mb["rate"], jmb["rate"], rtol=1e-12, atol=1e-15, label=f"{dfield}.rate")
                cmp_val(mb["wilson95"]["low"], jmb["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{dfield}.low")
                cmp_val(mb["wilson95"]["high"], jmb["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{dfield}.high")
            for pname, ka, kb in (("jacVsScalar", "jacMarchDisagrees", "scalarMarchDisagrees"), ("scalarF64VsF32", "scalarMarchDisagrees", "f32MarchDisagrees")):
                pd = cell["pairedDiscordance"][pname]
                epd = py_paired_block(rows, ka, kb)
                for ck in ("total", "eligibleCount", "excludedCount", "excludedRefUnresolved", "excludedMethodFailed", "n00", "n01", "n10", "n11", "discordantCount", "estimateAvailable"):
                    check(pd[ck] == epd[ck], f"paired {pname}.{ck}")
                cmp_val(epd["pairedRateDiff"], pd["pairedRateDiff"], rtol=1e-12, atol=1e-15, label=f"paired {pname} diff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        check(pooled["refHitCount"] == sum(1 for r in all_rows if r["refHit"]), "pooled refHitCount")
        check(pooled["refUnresolvedCount"] == sum(1 for r in all_rows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE")), "pooled refUnresolvedCount")
        check(pooled["jacMarchDisagreeCount"] == sum(1 for r in all_rows if r["jacMarchDisagrees"] is True), "pooled jacMarchDisagreeCount")
        check(pooled["scalarMarchDisagreeCount"] == sum(1 for r in all_rows if r["scalarMarchDisagrees"] is True), "pooled scalarMarchDisagreeCount")
        check(pooled["f32MarchDisagreeCount"] == sum(1 for r in all_rows if r["f32MarchDisagrees"] is True), "pooled f32MarchDisagreeCount")
        check(pooled["jacScalarFallbackTotal"] == sum(r["jacScalarFallbackCount"] for r in all_rows), "pooled jacScalarFallbackTotal")
        check(pooled["jacBudgetExhaustedCount"] == sum(1 for r in all_rows if r["jacMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled jacBudgetExhaustedCount")
        check(pooled["scalarBudgetExhaustedCount"] == sum(1 for r in all_rows if r["scalarMarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled scalarBudgetExhaustedCount")
        check(pooled["f32BudgetExhaustedCount"] == sum(1 for r in all_rows if r["f32MarchRayStatus"] == "STEP_BUDGET_EXHAUSTED"), "pooled f32BudgetExhaustedCount")

    verify_scientific(rep)

    # Gate-A F04: Hand-constructed ray fixtures covering all 5 RayStatus values + 0-eligible cell in Python vs JS
    fixture_js4 = """
import { summarizeExp04 } from './site/fractals/experiments/entries/exp04_quat_julia.js';
const base = {
  cPreset: 'classic', sliceZ: 0.0, f64ExecutionStatus: 'OK', f32ExecutionStatus: 'OK',
  fdJacobianVerified: true, scalarBoundHolds: true, jacScalarFallbackCount: 0,
  columnStretchRatio: 1.5, singularConditionNumber: 2.0, scalarOverestRatio: 1.1,
  jacMarchError: null, scalarMarchError: null,
};
const rows = [
  { ...base, refRayStatus: 'HIT', refResolutionDisagrees: false, refHit: true, refDist: 1.8, jacMarchRayStatus: 'HIT', scalarMarchRayStatus: 'HIT', f32MarchRayStatus: 'HIT', jacMarchDisagrees: false, scalarMarchDisagrees: true, f32MarchDisagrees: false },
  { ...base, refRayStatus: 'NO_HIT_DETECTED', refResolutionDisagrees: false, refHit: false, refDist: null, jacMarchRayStatus: 'NO_HIT_DETECTED', scalarMarchRayStatus: 'STEP_BUDGET_EXHAUSTED', f32MarchRayStatus: 'NONFINITE', jacMarchDisagrees: false, scalarMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'UNRESOLVED', refResolutionDisagrees: true, refHit: false, refDist: null, jacMarchRayStatus: 'HIT', scalarMarchRayStatus: 'NO_HIT_DETECTED', f32MarchRayStatus: 'HIT', jacMarchDisagrees: null, scalarMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'NONFINITE', refResolutionDisagrees: false, refHit: false, refDist: null, jacMarchRayStatus: 'NONFINITE', scalarMarchRayStatus: 'HIT', f32MarchRayStatus: 'NO_HIT_DETECTED', jacMarchDisagrees: null, scalarMarchDisagrees: null, f32MarchDisagrees: null },
  { ...base, refRayStatus: 'HIT', refResolutionDisagrees: false, refHit: true, refDist: 1.2, jacMarchRayStatus: 'STEP_BUDGET_EXHAUSTED', scalarMarchRayStatus: 'HIT', f32MarchRayStatus: 'HIT', jacMarchDisagrees: null, scalarMarchDisagrees: false, f32MarchDisagrees: true },
];
const zeroRows = [rows[2], rows[3]];
console.log(JSON.stringify({ mixed: summarizeExp04(rows, {}), zero: summarizeExp04(zeroRows, {}) }));
"""
    fix_out4 = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", fixture_js4], cwd=ROOT, text=True))
    mc4 = fix_out4["mixed"]["stratified"][0]
    check(mc4["jacMarchDisagrees"]["referenceUnresolved"] == 2 and mc4["jacMarchDisagrees"]["methodFailed"] == 1 and mc4["jacMarchDisagrees"]["eligibleComparison"] == 2 and mc4["jacMarchDisagrees"]["disagreementAmongEligible"] == 0, "Gate-A F04 py fixture jac denominators")
    check(mc4["scalarMarchDisagrees"]["referenceUnresolved"] == 2 and mc4["scalarMarchDisagrees"]["methodFailed"] == 1 and mc4["scalarMarchDisagrees"]["eligibleComparison"] == 2 and mc4["scalarMarchDisagrees"]["disagreementAmongEligible"] == 1, "Gate-A F04 py fixture scalar denominators")
    check(mc4["pairedDiscordance"]["jacVsScalar"]["eligibleCount"] == 1 and mc4["pairedDiscordance"]["jacVsScalar"]["excludedCount"] == 4, "Gate-A F04 py fixture paired subset")
    zc4 = fix_out4["zero"]["stratified"][0]
    check(zc4["jacMarchDisagrees"]["eligibleComparison"] == 0 and zc4["jacMarchDisagrees"]["rate"] is None and zc4["jacMarchDisagrees"]["wilson95"]["low"] is None and zc4["jacMarchDisagrees"]["estimateAvailable"] is False, "Gate-A F04 py fixture 0-eligible unavailable estimate")

    # B46: Cross-check full-rank nearly singular matrix against NumPy np.linalg.svd
    ns_mat = np.array([[1.0, 1.0, 0.0, 0.0], [0.0, 1e-9, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0], [0.0, 0.0, 0.0, 1.0]], dtype=np.float64)
    ns_sv = np.linalg.svd(ns_mat, compute_uv=False)
    check(abs(float(ns_sv[-1]) - 7.071067811865475e-10) < 1e-14, f"B46 NumPy SVD confirms full-rank sigma_min ~= 7.0711e-10 (got {ns_sv[-1]})")
    js_svd_out = subprocess.check_output(
        ["node", "-e", "import('./site/fractals/experiments/entries/exp04_quat_julia.js').then(m => console.log(JSON.stringify(m.singularValues4x4([[1,1,0,0],[0,1e-9,0,0],[0,0,1,0],[0,0,0,1]]))))"],
        cwd=ROOT, text=True,
    )
    js_svd = json.loads(js_svd_out)
    check(js_svd["status"] == "SIGMA_MIN_UNRESOLVED", f"B46 JS classifies nearly singular matrix as SIGMA_MIN_UNRESOLVED (got {js_svd['status']})")
    check(js_svd["conditionNumber"] is None, "B46 JS sets unresolved conditionNumber to None")
    cmp_val(float(ns_sv[0]), js_svd["sigmaMax"], rtol=1e-12, label="B46 sigmaMax vs NumPy SVD")

    # B42 negative forged-outcome mutation test with full consistent summary rebuild
    forged = copy.deepcopy(rep)
    j_idx = next(i for i, r in enumerate(forged["results"]) if isinstance(r["jacMarchDisagrees"], bool))
    forged["results"][j_idx]["jacMarchDisagrees"] = not forged["results"][j_idx]["jacMarchDisagrees"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["cPreset"] == cell["cPreset"] and r["sliceZ"] == cell["sliceZ"]]
        ru = sum(1 for r in crows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
        mf = sum(1 for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r["jacMarchRayStatus"] in ("STEP_BUDGET_EXHAUSTED", "NONFINITE"))
        el = [r for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and r["jacMarchRayStatus"] not in ("STEP_BUDGET_EXHAUSTED", "NONFINITE")]
        ec = len(el)
        dis = sum(1 for r in el if r["jacMarchDisagrees"] is True)
        if ec == 0:
            cell["jacMarchDisagrees"] = {"total": len(crows), "referenceUnresolved": ru, "methodFailed": mf, "eligibleComparison": 0, "disagreementAmongEligible": 0, "count": 0, "rate": None, "wilson95": {"low": None, "high": None}, "estimateAvailable": False}
        else:
            lo, hi = wilson95(dis, ec)
            cell["jacMarchDisagrees"] = {"total": len(crows), "referenceUnresolved": ru, "methodFailed": mf, "eligibleComparison": ec, "disagreementAmongEligible": dis, "count": dis, "rate": dis / ec, "wilson95": {"low": lo, "high": hi}, "estimateAvailable": True}
        ex_ref = sum(1 for r in crows if r["refRayStatus"] in ("UNRESOLVED", "NONFINITE"))
        pel = [r for r in crows if r["refRayStatus"] not in ("UNRESOLVED", "NONFINITE") and isinstance(r["jacMarchDisagrees"], bool) and isinstance(r["scalarMarchDisagrees"], bool)]
        ex_meth = len(crows) - ex_ref - len(pel)
        n00, n01, n10, n11 = paired_counts(pel, "jacMarchDisagrees", "scalarMarchDisagrees")
        pec = len(pel)
        cell["pairedDiscordance"]["jacVsScalar"] = {"total": len(crows), "eligibleCount": pec, "excludedCount": ex_ref + ex_meth, "excludedRefUnresolved": ex_ref, "excludedMethodFailed": ex_meth, "n00": n00, "n01": n01, "n10": n10, "n11": n11, "discordantCount": n01 + n10, "discordanceRate": (n01 + n10) / pec if pec > 0 else None, "pairedRateDiff": (n10 - n01) / pec if pec > 0 else None, "estimateAvailable": pec > 0}
    forged["summary"]["pooledDescriptive"]["jacMarchDisagreeCount"] = sum(1 for r in forged["results"] if r["jacMarchDisagrees"] is True)
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    # B36: Python vs CLI agreement on canonical hitTol
    for val, expected in [(0.0001, True), (0.02, True), (0.0010000000000001, False), (0.0001 + 0.0002, False)]:
        check(is_canonical_number(val, 0.0001, 0.1, 1000000) is expected, f"B36 py hitTol={val!r}")
        rec_c = copy.deepcopy(recipe)
        rec_c["parameters"]["hitTol"] = val
        rec_c["sweep"] = [{"name": "cPreset", "values": ["classic"]}, {"name": "sliceZ", "values": [0.0]}]
        rec_c["replicates"] = 1
        with tempfile.TemporaryDirectory() as td2:
            rp = os.path.join(td2, "rec.json")
            op = os.path.join(td2, "out.json")
            with open(rp, "w", encoding="utf-8") as f:
                json.dump(rec_c, f)
            p = subprocess.run(["node", CLI, "experiment", "run", "--recipe", rp, "--out", op], capture_output=True, text=True)
            check((p.returncode == 0) is expected, f"B36 CLI agrees with Python on hitTol={val!r}")

    print(f"PASS test_exp04_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
