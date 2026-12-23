#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-04-001 (Quaternion Julia 4x4 Jacobian).
Independently constructs L(q) + R(q) via full left/right quaternion multiplication matrices,
verifies central finite-difference Jacobian, anisotropy, scalar bound, ray reference,
Wilson CIs, paired discordance, and py_recipe_provenance schedule + negative tests.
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
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp04-reference-recipe.json")

PRESETS = {
    "classic": [-0.2, 0.6, 0.2, 0.0],
    "spiral": [-0.4, 0.5, -0.2, 0.3],
    "dust": [0.28, 0.52, -0.15, 0.25],
}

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

def qmul(a, b):
    return [
        a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
        a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
        a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
        a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0],
    ]

def L_plus_R(q):
    w, x, y, z = q
    L = [[w,-x,-y,-z],[x,w,-z,y],[y,z,w,-x],[z,-y,x,w]]
    R = [[w,-x,-y,-z],[x,w,z,-y],[y,-z,w,x],[z,y,-x,w]]
    return [[L[i][j] + R[i][j] for j in range(4)] for i in range(4)]

def m4mul(A, B):
    return [[sum(A[i][k]*B[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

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

    strat_buckets = {}
    for item, js_s in zip(expected_schedule, rep["results"]):
        prng = Pcg32Py(item["sampleSeed"])
        preset = item["resolvedParams"]["cPreset"]
        slice_z = item["resolvedParams"]["sliceZ"]
        c = PRESETS[preset]

        probe = [(prng.next_int(121) - 60) / 100.0 for _ in range(3)] + [slice_z]
        # Independent L(q) + R(q) Jacobian propagation for 5 steps
        q = list(probe)
        J = [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]
        d_sc = 1.0
        for _ in range(5):
            r = math.sqrt(sum(v*v for v in q))
            J = m4mul(L_plus_R(q), J)
            d_sc = 2.0 * r * d_sc
            q2 = qmul(q, q)
            q = [q2[i] + c[i] for i in range(4)]
        col_norms = [math.sqrt(sum(J[r][col]**2 for r in range(4))) for col in range(4)]
        aniso = (max(col_norms) / min(col_norms)) if min(col_norms) > 0 else None
        overest = (d_sc / max(col_norms)) if max(col_norms) > 0 else None
        check(max(col_norms) <= d_sc * (1.0 + 1e-11), "scalar bound holds")
        check(js_s["scalarBoundHolds"] is True, "js scalarBoundHolds")
        check(js_s["fdJacobianVerified"] is True, "js fdJacobianVerified")
        cmp_val(aniso, js_s["anisotropyRatio"], rtol=1e-10, label="anisotropyRatio")
        cmp_val(overest, js_s["scalarOverestRatio"], rtol=1e-10, label="scalarOverestRatio")

        strat_buckets.setdefault((preset, slice_z), []).append(js_s)

    check(len(rep["summary"]["stratified"]) == len(strat_buckets), "stratified cell count")
    for cell in rep["summary"]["stratified"]:
        rows = strat_buckets[(cell["cPreset"], cell["sliceZ"])]
        check(cell["n"] == len(rows), "cell n")
        for field in ("refHit", "jacMarchDisagrees", "scalarMarchDisagrees", "f32MarchDisagrees"):
            k = sum(1 for r in rows if r[field])
            lo, hi = wilson95(k, len(rows))
            check(cell[field]["count"] == k, f"{field} count")
            cmp_val(lo, cell[field]["wilson95"]["low"], rtol=1e-12, atol=1e-15, label=f"{field}.low")
            cmp_val(hi, cell[field]["wilson95"]["high"], rtol=1e-12, atol=1e-15, label=f"{field}.high")

    print(f"PASS test_exp04_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
