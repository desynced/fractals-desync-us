#!/usr/bin/env python3
"""Independent first-principles Python reference cross-check for EXP-11-001
(HQC / Quasi-Cyclic Syndrome Decoding).

Re-implements from scratch without importing any JavaScript code:
  1. Exact SplitMix64 / PCG32 deterministic PRNG matching site/fractals/experiments/prng.js
     so tap generation and planted errors are independently reconstructed from sampleSeed.
  2. Exact GF(2) quasi-cyclic parity-check matrix H = [rot(h) | I_n] and dense row-by-row
     syndrome s = H e^T mod 2.
  3. Independent exhaustive bounded-weight ML syndrome oracle via itertools.combinations.
  4. Independent Gallager bit-flipping and normalized min-sum BP decoders.
  5. Independent recalculation of stratified per-cell Wilson 95% CIs, directional paired
     discordance (n00, n01, n10, n11, pairedFailureRateDiff), and descriptive pooled counts.
  6. Strict CLI parameter rejection (even hWeight, off-grid bpAlpha/llrScale, invalid n/w).

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from __future__ import annotations

import hashlib
import itertools
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "cli" / "fractals-cli.mjs"
FIXTURE = ROOT / "work" / "fixtures" / "exp11-reference-recipe.json"
WILSON_Z = 1.959963984540054
MASK64 = (1 << 64) - 1
MASK32 = (1 << 32) - 1


def splitmix64(x: int) -> int:
    z = (x + 0x9E3779B97F4A7C15) & MASK64
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    return (z ^ (z >> 31)) & MASK64


class Pcg32:
    """Matches site/fractals/experiments/prng.js createPrng(hexSeed)."""

    def __init__(self, hex_seed: str):
        seed64 = int(hex_seed, 16) & MASK64
        self.inc = 3  # (1 << 1) | 1
        self.state = 0
        self.next_u32()
        self.state = (self.state + seed64) & MASK64
        self.next_u32()

    def next_u32(self) -> int:
        old = self.state
        self.state = (old * 6364136223846793005 + self.inc) & MASK64
        xorshifted = (((old >> 18) ^ old) >> 27) & MASK32
        rot = (old >> 59) & 31
        if rot == 0:
            return xorshifted
        return ((xorshifted >> rot) | ((xorshifted << (32 - rot)) & MASK32)) & MASK32

    def next_float(self) -> float:
        return self.next_u32() / 4294967296.0


def build_qc_H_py(n: int, taps: list[int]) -> list[int]:
    """Return 2n column bitmasks of H = [rot(h) | I_n]."""
    cols = []
    for j in range(n):
        m = 0
        for t in taps:
            m |= 1 << ((t + j) % n)
        cols.append(m)
    for j in range(n):
        cols.append(1 << j)
    return cols


def syndrome_py(col_masks: list[int], bits: list[int]) -> int:
    s = 0
    for j, b in enumerate(bits):
        if b:
            s ^= col_masks[j]
    return s


def ml_oracle_py(col_masks: list[int], target: int, max_w: int):
    cols = len(col_masks)
    if target == 0:
        return 0, 1, [0] * cols
    for w in range(1, max_w + 1):
        ties = 0
        best = None
        for comb in itertools.combinations(range(cols), w):
            m = 0
            for idx in comb:
                m ^= col_masks[idx]
            if m == target:
                ties += 1
                if best is None:
                    best = comb
        if ties > 0:
            bits = [0] * cols
            for idx in best:
                bits[idx] = 1
            return w, ties, bits
    raise AssertionError("ML oracle found no solution up to planted weight")


def gallager_py(col_masks: list[int], n: int, h_w: int, target: int, max_iter: int):
    cols = 2 * n
    e_hat = [0] * cols
    res = target
    iters = 0
    while res != 0 and iters < max_iter:
        best_v = -1
        best_score = 0
        best_upc = -1
        for v in range(cols):
            deg = h_w if v < n else 1
            upc = (col_masks[v] & res).bit_count()
            score = 2 * upc - deg
            if score > best_score or (score > 0 and score == best_score and upc > best_upc):
                best_score = score
                best_upc = upc
                best_v = v
        if best_v < 0:
            return e_hat, iters, False, "STALLED_NO_IMPROVEMENT"
        iters += 1
        e_hat[best_v] ^= 1
        res ^= col_masks[best_v]
    ok = (res == 0)
    return e_hat, iters, ok, ("OK" if ok else "MAX_ITERATIONS")


def splitmix64_next(state: int) -> int:
    s = (state + 0x9E3779B97F4A7C15) & MASK64
    z = s
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    z = z ^ (z >> 31)
    return z & MASK64


def derive_sample_seed_py(recipe_hash: str, sweep_tuple: list[int], rep: int) -> str:
    msg = (
        f"fractals-exp-sample-v1|recipe={recipe_hash}"
        f"|sweep={','.join(str(x) for x in sweep_tuple)}|rep={rep}"
    )
    digest = hashlib.sha256(msg.encode("utf-8")).hexdigest()
    mixed = splitmix64_next(int(digest[:16], 16))
    return f"{mixed:016x}"


def bp_min_sum_py(cols: list[int], n: int, syn: int, bp_alpha: float, llr_scale: float, max_iter: int):
    num_cols = 2 * n
    s_bits = [(syn >> c) & 1 for c in range(n)]
    edges_by_c = [[] for _ in range(n)]
    edges_by_v = [[] for _ in range(num_cols)]
    num_edges = 0
    for c in range(n):
        for v in range(num_cols):
            if (cols[v] >> c) & 1:
                ei = num_edges
                num_edges += 1
                edges_by_c[c].append(ei)
                edges_by_v[v].append(ei)

    q_msg = [float(llr_scale)] * num_edges
    r_msg = [0.0] * num_edges
    e_hat = [0] * num_cols
    if syn == 0:
        return e_hat, 0, True, "OK"

    iters = 0
    non_finite = False
    syn_ok = False
    for it in range(1, max_iter + 1):
        iters = it
        for c in range(n):
            es = edges_by_c[c]
            syn_sign = -1.0 if s_bits[c] else 1.0
            for i in range(len(es)):
                sign = syn_sign
                min_mag = float("inf")
                for j in range(len(es)):
                    if i == j:
                        continue
                    q = q_msg[es[j]]
                    if not math.isfinite(q):
                        non_finite = True
                        break
                    if q < 0.0:
                        sign = -sign
                    mag = abs(q)
                    if mag < min_mag:
                        min_mag = mag
                if non_finite:
                    break
                val = bp_alpha * sign * min_mag
                if not math.isfinite(val):
                    non_finite = True
                r_msg[es[i]] = val
            if non_finite:
                break
        if non_finite:
            break

        for v in range(num_cols):
            es = edges_by_v[v]
            total = float(llr_scale)
            for ei in es:
                total += r_msg[ei]
            if not math.isfinite(total):
                non_finite = True
                break
            e_hat[v] = 1 if total < 0.0 else 0
            for ei in es:
                q = total - r_msg[ei]
                q_msg[ei] = max(-64.0, min(64.0, q))
        if non_finite:
            break

        if syndrome_py(cols, e_hat) == syn:
            syn_ok = True
            break

    if non_finite:
        status = "NONFINITE_LLR"
    elif not syn_ok:
        status = "MAX_ITERATIONS" if iters >= max_iter else "SYNDROME_MISMATCH"
    else:
        status = "OK"
    return e_hat, iters, syn_ok, status


def wilson_95(k: int, n: int):
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    z2 = WILSON_Z * WILSON_Z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (WILSON_Z / denom) * math.sqrt((p * (1.0 - p)) / n + z2 / (4.0 * n * n))
    return (max(0.0, center - half), min(1.0, center + half))


def run_cli_recipe(recipe: dict, expect_ok: bool = True):
    with tempfile.TemporaryDirectory(prefix="exp11-py-") as td:
        rec_path = Path(td) / "recipe.json"
        out_path = Path(td) / "report.json"
        rec_path.write_text(json.dumps(recipe), encoding="utf-8")
        proc = subprocess.run(
            ["node", str(CLI), "experiment", "run", "--recipe", str(rec_path), "--out", str(out_path)],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if expect_ok:
            assert proc.returncode == 0, f"CLI failed: {proc.stderr} {proc.stdout}"
            return json.loads(out_path.read_text(encoding="utf-8"))
        assert proc.returncode != 0, f"expected CLI rejection for {recipe}"
        return proc.stderr + proc.stdout


def verify_report(original_recipe: dict, rep: dict) -> int:
    checks = 0
    assert rep["experimentId"] == "EXP-11-001"
    assert rep["status"] == "PASS"
    _computed_hash, expected_schedule = verify_report_provenance(original_recipe, rep)
    checks += run_provenance_negative_tests(original_recipe, rep)
    samples = rep["results"]

    indep_rows = []
    for exp_item, s in zip(expected_schedule, samples):
        rp = exp_item["resolvedParams"]
        expected_seed = exp_item["sampleSeed"]
        assert s["seed"] == expected_seed, (s["seed"], expected_seed)
        prng = Pcg32(expected_seed)
        n = rp["n"]
        hw = rp.get("hWeight", 5)
        w = rp["errorWeight"]
        max_iter = rp.get("maxIter", 20)
        bp_alpha = rp.get("bpAlpha", 0.75)
        llr_scale = rp.get("llrScale", 2.0)
        taps = [0]
        used = {0}
        while len(taps) < hw:
            idx = int(prng.next_float() * n) % n
            if idx not in used:
                used.add(idx)
                taps.append(idx)
        taps.sort()

        cols = build_qc_H_py(n, taps)
        planted = [0] * (2 * n)
        chosen = 0
        while chosen < w:
            idx = int(prng.next_float() * (2 * n)) % (2 * n)
            if planted[idx] == 0:
                planted[idx] = 1
                chosen += 1

        syn = syndrome_py(cols, planted)
        assert s["syndromeWeight"] == syn.bit_count()
        assert s["syndromeExact"] is True
        assert s["circulantDegreesExact"] is True

        min_w, ties, ml_best = ml_oracle_py(cols, syn, w)
        assert s["minWeightFound"] == min_w
        assert s["mlTieCount"] == ties
        assert s["mlUnique"] == (ties == 1)
        assert s["plantedIsMlOptimal"] == (w == min_w)
        assert s["mlPlantedFail"] == (ml_best != planted)
        assert s["mlMlFail"] is False

        g_bits, g_iters, g_ok, g_status = gallager_py(cols, n, hw, syn, max_iter)
        assert s["gallagerIters"] == g_iters
        assert s["gallagerWeight"] == sum(g_bits)
        assert s["gallagerSyndromeFail"] == (not g_ok)
        assert s["gallagerPlantedFail"] == (g_bits != planted)
        assert s["gallagerMlFail"] == ((not g_ok) or (sum(g_bits) > min_w))
        assert s["gallagerExecutionStatus"] == g_status
        assert s["gallagerOutputDisagreesWithMl"] == (g_bits != ml_best)

        b_bits, b_iters, b_ok, b_status = bp_min_sum_py(cols, n, syn, bp_alpha, llr_scale, max_iter)
        b_weight = sum(b_bits)
        b_syn_fail = not b_ok
        b_planted_fail = b_bits != planted
        b_ml_fail = b_syn_fail or (b_weight > min_w)
        assert s["bpIters"] == b_iters, (s["bpIters"], b_iters)
        assert s["bpWeight"] == b_weight
        assert s["bpSyndromeFail"] == b_syn_fail
        assert s["bpPlantedFail"] == b_planted_fail
        assert s["bpMlFail"] == b_ml_fail
        assert s["bpExecutionStatus"] == b_status
        assert s["bpOutputDisagreesWithMl"] == (b_bits != ml_best)
        assert s["decodersBoundedByMlWeight"] is True

        indep_rows.append({
            "key": f"n={n}|hW={hw}|w={w}|alpha={s['bpAlpha']}|llr={s['llrScale']}|iter={s['maxIter']}",
            "mlPlantedFail": ml_best != planted,
            "mlMlFail": False,
            "gallagerSyndromeFail": not g_ok,
            "gallagerPlantedFail": g_bits != planted,
            "gallagerMlFail": (not g_ok) or (sum(g_bits) > min_w),
            "bpSyndromeFail": b_syn_fail,
            "bpPlantedFail": b_planted_fail,
            "bpMlFail": b_ml_fail,
        })
        checks += 1

    # Independently verify stratified Wilson 95% CIs & directional paired discordance from indep_rows
    by_cell: dict[str, list] = {}
    for r in indep_rows:
        by_cell.setdefault(r["key"], []).append(r)

    summary = rep["summary"]
    assert summary["count"] == len(samples)
    assert summary["cellCount"] == len(by_cell)
    for cell in summary["stratified"]:
        rows = by_cell[cell["key"]]
        cn = len(rows)
        assert cell["n"] == cn
        for dec_key, prefix in (("gallager", "gallager"), ("minSumBp", "bp"), ("exactMl", "ml")):
            for metric, mfield in (("plantedFail", "PlantedFail"), ("mlFail", "MlFail")):
                k = sum(1 for r in rows if r[prefix + mfield])
                lo, hi = wilson_95(k, cn)
                blk = cell["decoders"][dec_key][metric]
                assert blk["count"] == k
                assert abs(blk["rate"] - (k / cn)) < 1e-15
                assert abs(blk["wilson95"]["low"] - lo) < 1e-12
                assert abs(blk["wilson95"]["high"] - hi) < 1e-12
        for cat, suffix in (("mlFail", "MlFail"), ("plantedFail", "PlantedFail")):
            for pkey, (pa, pb) in (
                ("gallagerVsBp", ("gallager", "bp")),
                ("gallagerVsMl", ("gallager", "ml")),
                ("bpVsMl", ("bp", "ml")),
            ):
                fa, fb = pa + suffix, pb + suffix
                n00 = sum(1 for r in rows if (not r[fa]) and (not r[fb]))
                n01 = sum(1 for r in rows if (not r[fa]) and r[fb])
                n10 = sum(1 for r in rows if r[fa] and (not r[fb]))
                n11 = sum(1 for r in rows if r[fa] and r[fb])
                blk = cell["pairedDiscordance"][cat][pkey]
                assert (blk["n00"], blk["n01"], blk["n10"], blk["n11"]) == (n00, n01, n10, n11)
                assert abs(blk["pairedFailureRateDiff"] - ((n10 - n01) / cn)) < 1e-15
        checks += 1

    # Independently verify pooled descriptive counts from indep_rows
    pd = summary["pooledDescriptive"]["decoders"]
    assert pd["exactMl"]["plantedFailCount"] == sum(1 for r in indep_rows if r["mlPlantedFail"])
    assert pd["exactMl"]["mlFailCount"] == sum(1 for r in indep_rows if r["mlMlFail"])
    assert pd["gallager"]["syndromeFailCount"] == sum(1 for r in indep_rows if r["gallagerSyndromeFail"])
    assert pd["gallager"]["plantedFailCount"] == sum(1 for r in indep_rows if r["gallagerPlantedFail"])
    assert pd["gallager"]["mlFailCount"] == sum(1 for r in indep_rows if r["gallagerMlFail"])
    assert pd["minSumBp"]["syndromeFailCount"] == sum(1 for r in indep_rows if r["bpSyndromeFail"])
    assert pd["minSumBp"]["plantedFailCount"] == sum(1 for r in indep_rows if r["bpPlantedFail"])
    assert pd["minSumBp"]["mlFailCount"] == sum(1 for r in indep_rows if r["bpMlFail"])
    checks += 1

    return checks


def main() -> int:
    total_checks = 0
    default_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
    rep_def = run_cli_recipe(default_recipe, expect_ok=True)
    total_checks += verify_report(default_recipe, rep_def)

    # Secondary recipe: smaller n=11, hWeight=3, w=1..3 (higher tie/failure density)
    small_recipe = {
        "experimentSchemaVersion": 1,
        "experimentId": "EXP-11-001",
        "backend": "cpu-exact",
        "precision": "exact",
        "seed": 99,
        "replicates": 3,
        "sweep": [{"name": "n", "values": [11]}, {"name": "errorWeight", "values": [1, 2, 3]}],
        "parameters": {"hWeight": 3, "bpAlpha": 0.625, "llrScale": 1.5, "maxIter": 16},
    }
    rep_small = run_cli_recipe(small_recipe, expect_ok=True)
    total_checks += verify_report(small_recipe, rep_small)

    # Strict parameter rejections
    bad_recipes = [
        ("even hWeight=4", {**default_recipe, "parameters": {**default_recipe["parameters"], "hWeight": 4}}),
        ("off-grid bpAlpha=0.7500005", {**default_recipe, "parameters": {**default_recipe["parameters"], "bpAlpha": 0.7500005}}),
        ("non-canonical bpAlpha=0.1+0.2", {**default_recipe, "parameters": {**default_recipe["parameters"], "bpAlpha": 0.1 + 0.2}}),
        ("off-grid llrScale=2.0000001", {**default_recipe, "parameters": {**default_recipe["parameters"], "llrScale": 2.0000001}}),
        ("out-of-range n=5", {**default_recipe, "sweep": [{"name": "n", "values": [5]}, {"name": "errorWeight", "values": [1]}]}),
        ("out-of-range w=5", {**default_recipe, "sweep": [{"name": "n", "values": [13]}, {"name": "errorWeight", "values": [5]}]}),
    ]
    for label, brec in bad_recipes:
        err = run_cli_recipe(brec, expect_ok=False)
        assert len(err) > 0, f"expected error for {label}"
        total_checks += 1

    print(f"PASS test_exp11_cross_check.py ({total_checks} checks across 2 recipes + 6 strict rejections)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

