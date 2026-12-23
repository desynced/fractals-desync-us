#!/usr/bin/env python3
"""Independent first-principles Python reference cross-check for EXP-12-001
(ZK-STARK / FRI Polynomial Folding over exact F_p).

Re-implements from scratch without importing any JavaScript code:
  1. Exact PCG32 deterministic PRNG matching site/fractals/experiments/prng.js.
  2. Primitive N-th root of unity omega in F_p^* with exact order verification.
  3. Exact F_p Reed-Solomon evaluation and coefficient-domain polynomial folding
     c_{r+1}[j] = c_r[2j] + beta_r * c_r[2j+1] mod p cross-checked against
     evaluation-domain 2-to-1 butterfly folding.
  4. Independent exact inverse DFT over F_p verifying low-degree membership.
  5. Independent FRI query verification, exact rational soundness bound
     (fractions.Fraction), stratified Wilson 95% CIs, and directional paired discordance.
  6. Strict CLI parameter rejection (non-prime, non-2-adic prime, invalid N/rateDenom).

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from __future__ import annotations

import hashlib
import json
import math
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "cli" / "fractals-cli.mjs"
FIXTURE = ROOT / "work" / "fixtures" / "exp12-reference-recipe.json"
WILSON_Z = 1.959963984540054
MASK64 = (1 << 64) - 1
MASK32 = (1 << 32) - 1
TWO32 = 1 << 32


class Pcg32:
    def __init__(self, hex_seed: str):
        seed64 = int(hex_seed, 16) & MASK64
        self.inc = 3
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

    def next_int(self, bound: int) -> int:
        if bound == TWO32:
            return self.next_u32()
        threshold = TWO32 % bound
        while True:
            r = self.next_u32()
            if r >= threshold:
                return r % bound


def eval_horner(coeffs: list[int], x: int, p: int) -> int:
    acc = 0
    for c in reversed(coeffs):
        acc = (acc * x + c) % p
    return acc


def butterfly_fold(layer: list[int], omega: int, beta: int, p: int) -> list[int]:
    m = len(layer)
    h = m // 2
    inv2 = (p + 1) // 2
    out = []
    x = 1
    for i in range(h):
        y0, y1 = layer[i], layer[i + h]
        fe = ((y0 + y1) * inv2) % p
        fo = ((y0 - y1) * inv2 * pow(x, -1, p)) % p
        out.append((fe + beta * fo) % p)
        x = (x * omega) % p
    return out


def coeff_fold(coeffs: list[int], beta: int, p: int) -> list[int]:
    nxt = max(1, len(coeffs) // 2)
    return [(coeffs[2 * j] + beta * coeffs[2 * j + 1]) % p for j in range(nxt)]


def inverse_dft_low_degree(evals: list[int], omega: int, deg_bound: int, p: int) -> bool:
    n = len(evals)
    inv_n = pow(n, -1, p)
    inv_om = pow(omega, -1, p)
    for m in range(deg_bound, n):
        step = pow(inv_om, m, p)
        w = 1
        s = 0
        for v in evals:
            s = (s + v * w) % p
            w = (w * step) % p
        if (s * inv_n) % p != 0:
            return False
    return True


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
    with tempfile.TemporaryDirectory(prefix="exp12-py-") as td:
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
        assert proc.returncode != 0, f"expected CLI failure for {recipe}"
        return proc.stderr + proc.stdout


def verify_report(original_recipe: dict, rep: dict) -> int:
    checks = 0
    assert rep["experimentId"] == "EXP-12-001"
    assert rep["status"] == "PASS"
    _computed_hash, expected_schedule = verify_report_provenance(original_recipe, rep)
    checks += run_provenance_negative_tests(original_recipe, rep)
    samples = rep["results"]

    indep_rows = []
    for exp_item, s in zip(expected_schedule, samples):
        rp = exp_item["resolvedParams"]
        expected_seed = exp_item["sampleSeed"]
        assert s["seed"] == expected_seed, (s["seed"], expected_seed)
        p = rp.get("prime", 65537)
        N = rp["domainSize"]
        rate_denom = rp.get("rateDenom", 4)
        k = rp["corruptionCount"]
        q_count = rp.get("queryCount", 4)
        mode = rp.get("mode", "point-corrupt")
        d = N // rate_denom
        R = int(round(math.log2(d)))
        om = s["omega"]
        assert pow(om, N, p) == 1 and pow(om, N // 2, p) == p - 1
        assert s["rootOrderExact"] is True

        prng = Pcg32(expected_seed)
        coeffs = [prng.next_int(p) for _ in range(d)]
        dom0 = [pow(om, i, p) for i in range(N)]
        honest0 = [eval_horner(coeffs, x, p) for x in dom0]
        betas = [1 + prng.next_int(p - 1) for _ in range(R)]

        # Cross-check butterfly folding vs coefficient-domain folding
        cur_b = list(honest0)
        cur_c = list(coeffs)
        om_r = om
        M = N
        honest_layers = [cur_b]
        for r in range(R):
            cur_b = butterfly_fold(cur_b, om_r, betas[r], p)
            cur_c = coeff_fold(cur_c, betas[r], p)
            om_r = (om_r * om_r) % p
            M //= 2
            dom_r = [pow(om_r, i, p) for i in range(M)]
            eval_c = [eval_horner(cur_c, x, p) for x in dom_r]
            assert cur_b == eval_c, "butterfly != coeff oracle"
            honest_layers.append(cur_b)
        assert len(set(honest_layers[-1])) == 1
        assert s["coeffOracleMatch"] is True
        assert s["honestTerminalConstant"] is True

        # Reconstruct liveEval0 (B27 explicit high-degree mode, zero silent clamping)
        live0 = list(honest0)
        if mode == "high-degree":
            assert k == 0
            hc = 1 + prng.next_int(p - 1)
            for i in range(N):
                live0[i] = (live0[i] + hc * pow(dom0[i], d, p)) % p
        elif k > 0:
            used = set()
            while len(used) < k:
                idx = prng.next_int(N)
                if idx not in used:
                    used.add(idx)
                    delta = 1 + prng.next_int(p - 1)
                    live0[idx] = (live0[idx] + delta) % p

        ham = sum(1 for a, b in zip(live0, honest0) if a != b)
        assert s["plantedHammingDistance"] == ham
        assert abs(s["relativeDistance"] - (ham / N)) < 1e-15

        low_deg = inverse_dft_low_degree(live0, om, d, p)
        alt_cw = (ham > 0) and low_deg
        assert s["inverseNttLowDegree"] == low_deg
        assert s["landedOnAlternateCodeword"] == alt_cw
        assert s["exactDegreeReject"] == (not low_deg)

        # B28: exact first-fold mismatch count M across all H = N/2 coset pairs
        half_n = N // 2
        inv2 = (p + 1) // 2
        live_fold1 = butterfly_fold(live0, om, betas[0], p)
        mismatch_m = sum(1 for j in range(half_n) if live_fold1[j] != honest_layers[1][j])
        assert s["firstFoldMismatchCount"] == mismatch_m

        # Verify simulated random queries
        q_fail = 0
        q1_rej = False
        for q in range(s["queryCount"]):
            idx = prng.next_int(half_n)
            if live_fold1[idx] != honest_layers[1][idx]:
                q_fail += 1
                if q == 0:
                    q1_rej = True
        assert s["queriesFailedCount"] == q_fail
        assert s["singleQueryReject"] == q1_rej
        assert s["multiQueryReject"] == (q_fail > 0)

        # B28: exact rational conditional acceptance/rejection ((H - M) / H)^Q
        cond_acc = Fraction(half_n - mismatch_m, half_n) ** q_count
        cond_rej = Fraction(1) - cond_acc
        assert s["conditionalAcceptanceRational"] == f"{cond_acc.numerator}/{cond_acc.denominator}"
        assert s["conditionalRejectionRational"] == f"{cond_rej.numerator}/{cond_rej.denominator}"
        assert prob_close(s["conditionalAcceptanceProbability"], float(cond_acc))
        assert prob_close(s["conditionalRejectionProbability"], float(cond_rej))

        indep_rows.append({
            "key": f"N={N}|rhoInv={rate_denom}|k={k}|Q={q_count}|mode={mode}|p={p}",
            "singleQueryReject": q1_rej,
            "multiQueryReject": q_fail > 0,
            "exactDegreeReject": not low_deg,
            "landedOnAlternateCodeword": alt_cw,
        })
        checks += 1

    # Stratified Wilson 95% CIs & directional paired discordance from indep_rows
    by_cell: dict[str, list] = {}
    for r in indep_rows:
        by_cell.setdefault(r["key"], []).append(r)

    summary = rep["summary"]
    assert summary["cellCount"] == len(by_cell)
    for cell in summary["stratified"]:
        rows = by_cell[cell["key"]]
        cn = len(rows)
        for field in ("singleQueryReject", "multiQueryReject", "exactDegreeReject"):
            cnt = sum(1 for r in rows if r[field])
            lo, hi = wilson_95(cnt, cn)
            assert cell[field]["count"] == cnt
            assert abs(cell[field]["wilson95"]["low"] - lo) < 1e-12
            assert abs(cell[field]["wilson95"]["high"] - hi) < 1e-12
        for dkey, (fa, fb) in (
            ("singleQueryVsMultiQuery", ("singleQueryReject", "multiQueryReject")),
            ("exactDegreeVsMultiQuery", ("exactDegreeReject", "multiQueryReject")),
        ):
            n00 = sum(1 for r in rows if (not r[fa]) and (not r[fb]))
            n01 = sum(1 for r in rows if (not r[fa]) and r[fb])
            n10 = sum(1 for r in rows if r[fa] and (not r[fb]))
            n11 = sum(1 for r in rows if r[fa] and r[fb])
            blk = cell["pairedDiscordance"][dkey]
            assert (blk["n00"], blk["n01"], blk["n10"], blk["n11"]) == (n00, n01, n10, n11)
            assert abs(blk["pairedRateDiff"] - ((n10 - n01) / cn)) < 1e-15
        checks += 1

    # Pooled descriptive counts from indep_rows
    pd = summary["pooledDescriptive"]
    assert pd["singleQueryRejectCount"] == sum(1 for r in indep_rows if r["singleQueryReject"])
    assert pd["multiQueryRejectCount"] == sum(1 for r in indep_rows if r["multiQueryReject"])
    assert pd["exactDegreeRejectCount"] == sum(1 for r in indep_rows if r["exactDegreeReject"])
    assert pd["alternateCodewordCount"] == sum(1 for r in indep_rows if r["landedOnAlternateCodeword"])
    checks += 1
    return checks


def prob_close(a: float, b: float, rel_tol: float = 1e-12) -> bool:
    if (a == 0.0) != (b == 0.0):
        return False
    if a == b:
        return True
    return abs(a - b) <= rel_tol * max(abs(a), abs(b))


def verify_counterexamples_py() -> int:
    # B35: tiny positive probability 2^-80 vs 0 distinction
    tiny_acc = Fraction(32 - 31, 32) ** 16
    assert tiny_acc.numerator == 1 and tiny_acc.denominator == 1208925819614629174706176
    assert float(tiny_acc) == 2.0 ** -80 and float(tiny_acc) > 0.0
    assert not prob_close(0.0, float(tiny_acc))
    assert prob_close(float(tiny_acc), 2.0 ** -80)
    assert not prob_close(2.0 ** -80, 2.0 ** -79)
    assert prob_close(0.0, 0.0)

    # B28 counterexample: F_257, N=16, f=0, beta=1, corruption at x=-1 -> M=0, conditional acceptance = 1
    p, N, H = 257, 16, 8
    om = 2  # primitive 16th root of unity in F_257 (2^8 = 256 = -1 mod 257)
    assert pow(om, N, p) == 1 and pow(om, H, p) == p - 1
    dom0 = [pow(om, i, p) for i in range(N)]
    assert dom0[0] == 1 and dom0[H] == p - 1
    honest0 = [0] * N
    live0 = [0] * N
    live0[H] = 7
    f_honest = butterfly_fold(honest0, om, 1, p)
    f_live = butterfly_fold(live0, om, 1, p)
    m_cancel = sum(1 for a, b in zip(f_honest, f_live) if a != b)
    assert m_cancel == 0
    assert (Fraction(H - m_cancel, H) ** 4) == Fraction(1, 1)

    # B29 alternate codeword: F_257, N=16, d=4, g(x) = (x-1)(x-2)(x-4) has 13 corruptions and is low-degree
    g_eval = [((x - 1) * (x - 2) * (x - 4)) % p for x in dom0]
    assert sum(1 for v in g_eval if v != 0) == 13
    assert inverse_dft_low_degree(g_eval, om, 4, p) is True
    return 2


def main() -> int:
    total = 0
    default_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
    total += verify_report(default_recipe, run_cli_recipe(default_recipe, expect_ok=True))

    # Secondary recipe: p=257, rateDenom=8, explicit high-degree mode (corruptionCount=[0])
    sec_recipe = {
        "experimentSchemaVersion": 1,
        "experimentId": "EXP-12-001",
        "backend": "cpu-exact",
        "precision": "exact",
        "seed": 55,
        "replicates": 2,
        "sweep": [{"name": "domainSize", "values": [32]}, {"name": "corruptionCount", "values": [0]}],
        "parameters": {"prime": 257, "rateDenom": 8, "queryCount": 3, "mode": "high-degree"},
    }
    total += verify_report(sec_recipe, run_cli_recipe(sec_recipe, expect_ok=True))

    total += verify_counterexamples_py()

    # Strict parameter & B27 Cartesian sweep rejections
    bad_recipes = [
        ("non-prime 259", {**default_recipe, "parameters": {**default_recipe["parameters"], "prime": 259}}),
        ("non-2-adic prime 263", {**default_recipe, "parameters": {**default_recipe["parameters"], "prime": 263}}),
        ("non-power-of-2 domainSize 24", {**default_recipe, "sweep": [{"name": "domainSize", "values": [24]}, {"name": "corruptionCount", "values": [0]}]}),
        ("invalid rateDenom 6", {**default_recipe, "parameters": {**default_recipe["parameters"], "rateDenom": 6}}),
        ("B27 prime=337 domainSize=32", {**default_recipe, "parameters": {**default_recipe["parameters"], "prime": 337}, "sweep": [{"name": "domainSize", "values": [32]}, {"name": "corruptionCount", "values": [0]}]}),
        ("B27 corruptionCount>=domainSize", {**default_recipe, "sweep": [{"name": "domainSize", "values": [16]}, {"name": "corruptionCount", "values": [16]}]}),
        ("B27 high-degree nonzero corruption", {**default_recipe, "parameters": {**default_recipe["parameters"], "mode": "high-degree"}, "sweep": [{"name": "domainSize", "values": [32]}, {"name": "corruptionCount", "values": [4]}]}),
    ]
    for label, brec in bad_recipes:
        err = run_cli_recipe(brec, expect_ok=False)
        assert len(err) > 0, f"expected rejection for {label}"
        total += 1

    print(f"PASS test_exp12_cross_check.py ({total} checks across 2 recipes + 4 strict rejections)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
