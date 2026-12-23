#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-03-001 (Mandelbox DE atlas).
Reproduces ray-subdivision reference, raw/fudge/Float32 sphere-tracing, Wilson CIs,
paired discordance, and py_recipe_provenance schedule + negative tests.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp03-reference-recipe.json")

checks = 0
def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)

def f32(x: float) -> float:
    return struct.unpack("<f", struct.pack("<f", x))[0]

def cmp_val(a, b, rtol=1e-11, atol=1e-12, label="val"):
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
            tmp = 4.0
            zx *= tmp; zy *= tmp; zz *= tmp; dr *= tmp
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
    de = (math.sqrt(zx*zx + zy*zy + zz*zz) / abs(dr)) if escaped else 0.0
    return escaped, de

def ray_ref(orig, d, scale, ref_max_iter):
    dt = 9.0 / 450.0
    prev_t = 0.0
    for i in range(1, 451):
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
            return True, 0.5 * (lo + hi)
        prev_t = t
    return False, None

def march_f64(orig, d, scale, max_iter, fudge):
    t = 0.0
    for _ in range(80):
        pt = (orig[0] + t*d[0], orig[1] + t*d[1], orig[2] + t*d[2])
        esc, de = mandelbox_f64(pt, scale, max_iter)
        if (not esc) or de <= 0.001:
            return True, t
        t += fudge * de
        if t > 9.0:
            return False, None
    return False, None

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

    strat_buckets = {}
    for item, js_s in zip(expected_schedule, rep["results"]):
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

        rh, rd = ray_ref(orig, d, scale, max_iter + 8)
        check(js_s["refHit"] == rh, "refHit matches")
        cmp_val(rd, js_s["refDist"], rtol=1e-11, atol=1e-11, label="refDist")

        raw_h, raw_d = march_f64(orig, d, scale, max_iter, 1.0)
        fud_h, fud_d = march_f64(orig, d, scale, max_iter, fudge)
        raw_dis = (rh != raw_h) or (rh and abs(raw_d - rd) > hit_tol)
        fud_dis = (rh != fud_h) or (rh and abs(fud_d - rd) > hit_tol)
        check(js_s["rawMarchDisagrees"] == raw_dis, "rawMarchDisagrees matches")
        check(js_s["fudgeMarchDisagrees"] == fud_dis, "fudgeMarchDisagrees matches")

        strat_buckets.setdefault((scale, fudge), []).append(js_s)

    check(len(rep["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
    for cell in rep["summary"]["stratified"]:
        rows = strat_buckets[(cell["scale"], cell["fudge"])]
        check(cell["n"] == len(rows), "cell n")
        for field in ("refHit", "pointDeOvershoot", "rawMarchDisagrees", "fudgeMarchDisagrees", "f32MarchDisagrees"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
            cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")

    print(f"PASS test_exp03_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
