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

    strat_buckets = {}
    for item, js_s in zip(expected_schedule, rep["results"]):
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

        check(sigma_max <= d_sc * (1.0 + 1e-11), "true operator norm <= scalar bound")
        check(js_s["scalarBoundHolds"] is True, "js scalarBoundHolds")
        check(js_s["fdJacobianVerified"] is True, "js fdJacobianVerified")
        cmp_val(col_stretch, js_s["columnStretchRatio"], rtol=1e-10, label="columnStretchRatio")
        cmp_val(sigma_max, js_s["sigmaMax"], rtol=1e-10, label="sigmaMax vs np.linalg.svd")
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

        strat_buckets.setdefault((preset, slice_z), []).append(js_s)

    check(len(rep["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
    for cell in rep["summary"]["stratified"]:
        rows = strat_buckets[(cell["cPreset"], cell["sliceZ"])]
        check(cell["n"] == len(rows), "cell n")
        for field in ("refHit", "refResolutionDisagrees", "jacMarchDisagrees", "scalarMarchDisagrees", "f32MarchDisagrees"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
            cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")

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
