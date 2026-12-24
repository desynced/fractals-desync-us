#!/usr/bin/env python3
"""Independent full-chain Python cross-check for EXP-01-001 (Kleinian SL(2, Z[i])).
Uses exact Python arbitrary-precision integers + struct float32 + py_recipe_provenance.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import copy
import json
import math
import os
import struct
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests, is_canonical_number

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp01-reference-recipe.json")

checks = 0
def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)

def f32(x: float) -> float:
    return struct.unpack("<f", struct.pack("<f", x))[0]

def cmp_prob_or_val(a, b, rtol=1e-12, label="val"):
    if a is None or b is None:
        check(a is None and b is None, f"{label}: None mismatch {a!r} vs {b!r}")
        return
    check((a == 0.0) == (b == 0.0), f"{label}: zero vs nonzero mismatch {a!r} vs {b!r}")
    if a == 0.0:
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

# Exact Gaussian integer SL(2, Z[i])
def gi_add(a, b): return (a[0] + b[0], a[1] + b[1])
def gi_sub(a, b): return (a[0] - b[0], a[1] - b[1])
def gi_mul(a, b): return (a[0]*b[0] - a[1]*b[1], a[0]*b[1] + a[1]*b[0])
def gi_neg(a): return (-a[0], -a[1])
def gi_conj(a): return (a[0], -a[1])
def gi_norm_sq(a): return a[0]*a[0] + a[1]*a[1]

GENS = [
    (1, (((0,0), (-1,0)), ((1,0), (0,0)))),
    (0, (((0,0), (1,0)), ((-1,0), (0,0)))),
    (3, (((1,0), (1,0)), ((0,0), (1,0)))),
    (2, (((1,0), (-1,0)), ((0,0), (1,0)))),
    (5, (((1,0), (0,1)), ((0,0), (1,0)))),
    (4, (((1,0), (0,-1)), ((0,0), (1,0)))),
    (7, (((1,0), (0,0)), ((1,0), (1,0)))),
    (6, (((1,0), (0,0)), ((-1,0), (1,0)))),
    (9, (((1,0), (0,0)), ((0,1), (1,0)))),
    (8, (((1,0), (0,0)), ((0,-1), (1,0)))),
    (11, (((2,0), (1,0)), ((1,0), (1,0)))),
    (10, (((1,0), (-1,0)), ((-1,0), (2,0)))),
    (13, (((1,1), (0,1)), ((0,-1), (1,-1)))),
    (12, (((1,-1), (0,-1)), ((0,1), (1,1)))),
    (15, (((3,0), (2,0)), ((1,0), (1,0)))),
    (14, (((1,0), (-2,0)), ((-1,0), (3,0)))),
    (17, (((2,1), (2,0)), ((2,0), (2,-1)))),
    (16, (((2,-1), (-2,0)), ((-2,0), (2,1)))),
]
RELATORS = [
    [0, 0],
    [0, 2, 0, 2, 0, 2],
    [2, 4, 3, 5],
    [0, 6, 1, 2],
    [6, 8, 7, 9],
    [0, 8, 1, 4],
]

def sl2_mul_exact(A, B):
    return (
        (gi_add(gi_mul(A[0][0], B[0][0]), gi_mul(A[0][1], B[1][0])),
         gi_add(gi_mul(A[0][0], B[0][1]), gi_mul(A[0][1], B[1][1]))),
        (gi_add(gi_mul(A[1][0], B[0][0]), gi_mul(A[1][1], B[1][0])),
         gi_add(gi_mul(A[1][0], B[0][1]), gi_mul(A[1][1], B[1][1]))),
    )

def sl2_det_exact(M):
    return gi_sub(gi_mul(M[0][0], M[1][1]), gi_mul(M[0][1], M[1][0]))

def psl2_eq(A, B):
    if A == B:
        return True
    negB = ((gi_neg(B[0][0]), gi_neg(B[0][1])), (gi_neg(B[1][0]), gi_neg(B[1][1])))
    return A == negB

def eval_word_exact(word):
    acc = (((1,0), (0,0)), ((0,0), (1,0)))
    for g in word:
        acc = sl2_mul_exact(acc, GENS[g][1])
    return acc

def mobius_exact(M, pRe, pIm, qDen):
    p = (pRe, pIm)
    q = (qDen, 0)
    num = gi_add(gi_mul(M[0][0], p), gi_mul(M[0][1], q))
    denC = gi_add(gi_mul(M[1][0], p), gi_mul(M[1][1], q))
    dNorm = gi_norm_sq(denC)
    if dNorm == 0:
        return None
    prod = gi_mul(num, gi_conj(denC))
    return (prod[0], prod[1], dNorm)

def eval_word_float(word, use_f32):
    def add(a, b):
        return (f32(a[0] + b[0]), f32(a[1] + b[1])) if use_f32 else (a[0] + b[0], a[1] + b[1])
    def mul(a, b):
        if use_f32:
            return (f32(f32(a[0]*b[0]) - f32(a[1]*b[1])), f32(f32(a[0]*b[1]) + f32(a[1]*b[0])))
        return (a[0]*b[0] - a[1]*b[1], a[0]*b[1] + a[1]*b[0])
    acc = (((1.0, 0.0), (0.0, 0.0)), ((0.0, 0.0), (1.0, 0.0)))
    non_fin = False
    for g in word:
        gm = GENS[g][1]
        G = tuple(tuple((f32(float(x[0])), f32(float(x[1]))) if use_f32 else (float(x[0]), float(x[1])) for x in row) for row in gm)
        nxt = (
            (add(mul(acc[0][0], G[0][0]), mul(acc[0][1], G[1][0])),
             add(mul(acc[0][0], G[0][1]), mul(acc[0][1], G[1][1]))),
            (add(mul(acc[1][0], G[0][0]), mul(acc[1][1], G[1][0])),
             add(mul(acc[1][0], G[0][1]), mul(acc[1][1], G[1][1]))),
        )
        for row in nxt:
            for c in row:
                if not (math.isfinite(c[0]) and math.isfinite(c[1])):
                    non_fin = True
        acc = nxt
        if non_fin:
            break
    return acc, non_fin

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
    # Verify all generators have det=1 and all relators are +/-I
    I = (((1,0), (0,0)), ((0,0), (1,0)))
    for idx, (_, gm) in enumerate(GENS):
        check(sl2_det_exact(gm) == (1, 0), f"gen {idx} det == 1")
    for idx, rel in enumerate(RELATORS):
        M = eval_word_exact(rel)
        check(psl2_eq(M, I), f"relator {idx} == +/-I")

    with tempfile.TemporaryDirectory(prefix="exp01-py-") as tmpdir:
        out_json = os.path.join(tmpdir, "report.json")
        subprocess.run(
            ["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json],
            check=True, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        with open(FIXTURE, "r", encoding="ascii") as f:
            recipe = json.load(f)
        with open(out_json, "r", encoding="ascii") as f:
            rep = json.load(f)

    # B34: Independent provenance + schedule verification + negative tests
    computed_rhash, expected_schedule = verify_report_provenance(recipe, rep)
    check(computed_rhash == rep["recipeHash"], "B34 provenance verified")
    neg_count = run_provenance_negative_tests(recipe, rep)
    check(neg_count >= 5, f"B34 negative provenance tests ({neg_count})")

    check(rep["status"] == "PASS", f"report status PASS, got {rep['status']}")

    # Full-chain independent reproduction of every sample from expected_schedule
    def verify_scientific(rep_obj):
        strat_buckets = {}
        for item, js_s in zip(expected_schedule, rep_obj["results"]):
            py_row = {}
            prng = Pcg32Py(item["sampleSeed"])
            wl = item["resolvedParams"]["wordLength"]
            rc = item["resolvedParams"]["relatorCount"]
            tol = item["resolvedParams"]["driftTol"]

            word = []
            for _ in range(wl):
                g = prng.next_int(len(GENS))
                if word and GENS[word[-1]][0] == g:
                    g = (g + 2) % len(GENS)
                word.append(g)
            equiv = list(word)
            for _ in range(rc):
                rel = RELATORS[prng.next_int(len(RELATORS))]
                conj = prng.next_int(len(GENS))
                conj_inv = GENS[conj][0]
                block = [conj] + rel + [conj_inv]
                pos = prng.next_int(len(equiv) + 1)
                equiv[pos:pos] = block

            pRe = prng.next_int(13) - 6
            pIm = prng.next_int(13) - 6
            if pRe == 0 and pIm == 0:
                pRe = 3
            qDen = 8

            m1 = eval_word_exact(word)
            m2 = eval_word_exact(equiv)
            check(sl2_det_exact(m1) == (1, 0) and sl2_det_exact(m2) == (1, 0), "py exact det == 1")
            check(psl2_eq(m1, m2), "py exact PSL(2, Z[i]) equivalence")
            w1 = mobius_exact(m1, pRe, pIm, qDen)
            w2 = mobius_exact(m2, pRe, pIm, qDen)
            if w1 is None or w2 is None:
                pRe += 1
                pIm += 2
                w1 = mobius_exact(m1, pRe, pIm, qDen)
                w2 = mobius_exact(m2, pRe, pIm, qDen)
            check(w1 is not None and w2 is not None and w1[0]*w2[2] == w2[0]*w1[2] and w1[1]*w2[2] == w2[1]*w1[2], "py exact Mobius equiv")
            check(js_s["exactDetOne"] is True and js_s["exactPslEquiv"] is True and js_s["exactMobiusEquiv"] is True, "js exact flags true")
            check(js_s["equivWordLength"] == len(equiv), "equivWordLength matches")

            # Verify Float64 & Float32 execution status and drift
            ex_re = w1[0] / w1[2]
            ex_im = w1[1] / w1[2]
            for use_f32, prefix in [(False, "f64"), (True, "f32")]:
                M1f, nf1 = eval_word_float(word, use_f32)
                M2f, nf2 = eval_word_float(equiv, use_f32)
                if nf1 or nf2:
                    check(js_s[prefix + "ExecutionStatus"] == "NONFINITE_VALUE", f"{prefix} NONFINITE_VALUE")
                    check(js_s[prefix + "Disagrees"] is True, f"{prefix} disagrees on nonfinite")
                    continue
                check(js_s[prefix + "ExecutionStatus"] == "OK", f"{prefix} OK")
                # Recompute exactDrift and equivDrift
                def mob_f(M):
                    z0 = (f32(pRe / qDen), f32(pIm / qDen)) if use_f32 else (pRe / qDen, pIm / qDen)
                    if use_f32:
                        a00z = (f32(f32(M[0][0][0]*z0[0]) - f32(M[0][0][1]*z0[1])), f32(f32(M[0][0][0]*z0[1]) + f32(M[0][0][1]*z0[0])))
                        num = (f32(a00z[0] + M[0][1][0]), f32(a00z[1] + M[0][1][1]))
                        a10z = (f32(f32(M[1][0][0]*z0[0]) - f32(M[1][0][1]*z0[1])), f32(f32(M[1][0][0]*z0[1]) + f32(M[1][0][1]*z0[0])))
                        den = (f32(a10z[0] + M[1][1][0]), f32(a10z[1] + M[1][1][1]))
                        d2 = f32(f32(den[0]*den[0]) + f32(den[1]*den[1]))
                        return (f32(f32(f32(num[0]*den[0]) + f32(num[1]*den[1])) / d2),
                                f32(f32(f32(num[1]*den[0]) - f32(num[0]*den[1])) / d2))
                    num = (M[0][0][0]*z0[0] - M[0][0][1]*z0[1] + M[0][1][0], M[0][0][0]*z0[1] + M[0][0][1]*z0[0] + M[0][1][1])
                    den = (M[1][0][0]*z0[0] - M[1][0][1]*z0[1] + M[1][1][0], M[1][0][0]*z0[1] + M[1][0][1]*z0[0] + M[1][1][1])
                    d2 = den[0]*den[0] + den[1]*den[1]
                    return ((num[0]*den[0] + num[1]*den[1]) / d2, (num[1]*den[0] - num[0]*den[1]) / d2)
                wf1 = mob_f(M1f)
                wf2 = mob_f(M2f)
                ex1 = math.sqrt((wf1[0] - ex_re)**2 + (wf1[1] - ex_im)**2)
                ex2 = math.sqrt((wf2[0] - ex_re)**2 + (wf2[1] - ex_im)**2)
                eqd = math.sqrt((wf1[0] - wf2[0])**2 + (wf1[1] - wf2[1])**2)
                exd = max(ex1, ex2)
                cmp_prob_or_val(exd, js_s[prefix + "ExactDrift"], 1e-11, f"{prefix}ExactDrift")
                cmp_prob_or_val(eqd, js_s[prefix + "EquivDrift"], 1e-11, f"{prefix}EquivDrift")
                def det_err(M):
                    if use_f32:
                        ad = (f32(f32(M[0][0][0]*M[1][1][0]) - f32(M[0][0][1]*M[1][1][1])), f32(f32(M[0][0][0]*M[1][1][1]) + f32(M[0][0][1]*M[1][1][0])))
                        bc = (f32(f32(M[0][1][0]*M[1][0][0]) - f32(M[0][1][1]*M[1][0][1])), f32(f32(M[0][1][0]*M[1][0][1]) + f32(M[0][1][1]*M[1][0][0])))
                        d = (f32(ad[0] - bc[0]), f32(ad[1] - bc[1]))
                    else:
                        ad = (M[0][0][0]*M[1][1][0] - M[0][0][1]*M[1][1][1], M[0][0][0]*M[1][1][1] + M[0][0][1]*M[1][1][0])
                        bc = (M[0][1][0]*M[1][0][0] - M[0][1][1]*M[1][0][1], M[0][1][0]*M[1][0][1] + M[0][1][1]*M[1][0][0])
                        d = (ad[0] - bc[0], ad[1] - bc[1])
                    return math.sqrt((d[0] - 1.0)**2 + d[1]**2)
                detd = max(det_err(M1f), det_err(M2f))
                cmp_prob_or_val(detd, js_s[prefix + "DetDrift"], 1e-11, f"{prefix}DetDrift")
                dis_flag = (detd > tol or exd > tol or eqd > tol)
                py_row[prefix + "Disagrees"] = dis_flag
                check(js_s[prefix + "Disagrees"] == dis_flag, f"{prefix}Disagrees match")

            key = (wl, rc)
            strat_buckets.setdefault(key, []).append(py_row)

        # Verify stratified Wilson 95% CIs, rates, paired discordance, and pooledDescriptive (B42)
        all_rows = [r for rows in strat_buckets.values() for r in rows]
        check(len(rep_obj["summary"]["stratified"]) == len(strat_buckets), "stratified cell count matches")
        for cell in rep_obj["summary"]["stratified"]:
            rows = strat_buckets[(cell["wordLength"], cell["relatorCount"])]
            check(cell["n"] == len(rows), "cell n matches")
            for field in ("f64Disagrees", "f32Disagrees"):
                k = sum(1 for r in rows if r[field])
                lo, hi = wilson95(k, len(rows))
                check(cell[field]["count"] == k, f"{field} count")
                cmp_prob_or_val(k / len(rows), cell[field]["rate"], 1e-12, f"{field}.rate")
                cmp_prob_or_val(lo, cell[field]["wilson95"]["low"], 1e-12, f"{field}.low")
                cmp_prob_or_val(hi, cell[field]["wilson95"]["high"], 1e-12, f"{field}.high")
            n00 = sum(1 for r in rows if (not r["f64Disagrees"]) and (not r["f32Disagrees"]))
            n01 = sum(1 for r in rows if (not r["f64Disagrees"]) and r["f32Disagrees"])
            n10 = sum(1 for r in rows if r["f64Disagrees"] and (not r["f32Disagrees"]))
            n11 = sum(1 for r in rows if r["f64Disagrees"] and r["f32Disagrees"])
            pd = cell["pairedDiscordance"]["f64VsF32"]
            check((pd["n00"], pd["n01"], pd["n10"], pd["n11"]) == (n00, n01, n10, n11), "paired discordance exact")
            cmp_prob_or_val((n10 - n01) / len(rows), pd["pairedRateDiff"], 1e-12, "pairedRateDiff")
        pooled = rep_obj["summary"]["pooledDescriptive"]
        check(pooled["f64DisagreeCount"] == sum(1 for r in all_rows if r["f64Disagrees"]), "pooled f64DisagreeCount")
        check(pooled["f32DisagreeCount"] == sum(1 for r in all_rows if r["f32Disagrees"]), "pooled f32DisagreeCount")
        check(pooled["f64ExecutionFailureCount"] == sum(1 for s in rep_obj["results"] if s["f64ExecutionStatus"] != "OK"), "pooled f64ExecutionFailureCount")
        check(pooled["f32ExecutionFailureCount"] == sum(1 for s in rep_obj["results"] if s["f32ExecutionStatus"] != "OK"), "pooled f32ExecutionFailureCount")

    verify_scientific(rep)

    # B42 negative forged-outcome mutation test: mutate f64Disagrees + recompute summary consistently -> must reject
    forged = copy.deepcopy(rep)
    forged["results"][0]["f64Disagrees"] = not forged["results"][0]["f64Disagrees"]
    for cell in forged["summary"]["stratified"]:
        crows = [r for r in forged["results"] if r["wordLength"] == cell["wordLength"] and r["relatorCount"] == cell["relatorCount"]]
        k = sum(1 for r in crows if r["f64Disagrees"])
        lo, hi = wilson95(k, len(crows))
        cell["f64Disagrees"] = {"count": k, "rate": k / len(crows), "wilson95": {"low": lo, "high": hi}}
        n00 = sum(1 for r in crows if (not r["f64Disagrees"]) and (not r["f32Disagrees"]))
        n01 = sum(1 for r in crows if (not r["f64Disagrees"]) and r["f32Disagrees"])
        n10 = sum(1 for r in crows if r["f64Disagrees"] and (not r["f32Disagrees"]))
        n11 = sum(1 for r in crows if r["f64Disagrees"] and r["f32Disagrees"])
        cell["pairedDiscordance"]["f64VsF32"] = {"n00": n00, "n01": n01, "n10": n10, "n11": n11, "pairedRateDiff": (n10 - n01) / len(crows)}
    forged["summary"]["pooledDescriptive"]["f64DisagreeCount"] = sum(1 for r in forged["results"] if r["f64Disagrees"])
    forged_rejected = False
    try:
        verify_scientific(forged)
    except AssertionError:
        forged_rejected = True
    check(forged_rejected, "B42 forged-outcome mutation rejected despite consistent summary")

    # B36: Python vs CLI agreement on canonical-grid acceptance/rejection
    b36_cases = [
        (0.000001, True),
        (0.0001, True),
        (0.001, True),
        (0.01, True),
        (0.0010000000000001, False),
        (0.0001 + 0.0002, False),
        (0.0000005, False),
        (0.0000015, False),
        (0.0100001, False),
    ]
    for val, expected in b36_cases:
        check(is_canonical_number(val, 0.000001, 0.01, 1000000) is expected, f"B36 py is_canonical_number({val!r})")
        bad_rec = copy.deepcopy(recipe)
        bad_rec["parameters"]["driftTol"] = val
        bad_rec["sweep"] = [{"name": "wordLength", "values": [8]}, {"name": "relatorCount", "values": [1]}]
        bad_rec["replicates"] = 1
        with tempfile.TemporaryDirectory() as td2:
            rp = os.path.join(td2, "rec.json")
            op = os.path.join(td2, "out.json")
            with open(rp, "w", encoding="utf-8") as f:
                json.dump(bad_rec, f)
            p = subprocess.run(["node", CLI, "experiment", "run", "--recipe", rp, "--out", op], capture_output=True, text=True)
            check((p.returncode == 0) is expected, f"B36 CLI agrees with Python on driftTol={val!r}")
    check(is_canonical_number(0.1 + 0.2, 0.0, 1.0, 1000000) is False, "B36 py rejects 0.1+0.2")
    check(is_canonical_number(-0.0, -1.0, 1.0, 1000000) is False, "B36 py rejects -0.0")

    print(f"PASS test_exp01_cross_check.py ({checks} checks)")

if __name__ == "__main__":
    main()
