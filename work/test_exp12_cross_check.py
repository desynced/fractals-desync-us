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

import json
import math
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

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


def verify_report(rep: dict) -> int:
    checks = 0
    assert rep["experimentId"] == "EXP-12-001"
    assert rep["status"] == "PASS"
    samples = rep["results"]
    assert len(samples) > 0

    for s in samples:
        p = s["prime"]
        N = s["domainSize"]
        rate_denom = s["rateDenom"]
        d = N // rate_denom
        R = int(round(math.log2(d)))
        om = s["omega"]
        assert pow(om, N, p) == 1 and pow(om, N // 2, p) == p - 1
        assert s["rootOrderExact"] is True

        prng = Pcg32(s["seed"])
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

        # Reconstruct liveEval0
        live0 = list(honest0)
        k = s["corruptionCount"]
        if k > 0:
            if s["mode"] == "high-degree":
                hc = 1 + prng.next_int(p - 1)
                for i in range(N):
                    live0[i] = (live0[i] + hc * pow(dom0[i], d, p)) % p
            else:
                used = set()
                while len(used) < k:
                    idx = prng.next_int(N)
                    if idx not in used:
                        used.add(idx)
                        delta = 1 + prng.next_int(p - 1)
                        live0[idx] = (live0[idx] + delta) % p

        ham = sum(1 for a, b in zip(live0, honest0) if a != b)
        assert s["exactHammingDistance"] == ham
        assert abs(s["relativeDistance"] - (ham / N)) < 1e-15

        low_deg = inverse_dft_low_degree(live0, om, d, p)
        assert s["inverseNttLowDegree"] == low_deg
        assert s["exactDegreeReject"] == (not low_deg)

        # Verify queries
        half_n = N // 2
        inv2 = (p + 1) // 2
        q_fail = 0
        q1_rej = False
        for q in range(s["queryCount"]):
            idx = prng.next_int(half_n)
            x = dom0[idx]
            y0, y1 = live0[idx], live0[idx + half_n]
            fe = ((y0 + y1) * inv2) % p
            fo = ((y0 - y1) * inv2 * pow(x, -1, p)) % p
            nxt = (fe + betas[0] * fo) % p
            if nxt != honest_layers[1][idx]:
                q_fail += 1
                if q == 0:
                    q1_rej = True
        assert s["queriesFailedCount"] == q_fail
        assert s["singleQueryReject"] == q1_rej
        assert s["multiQueryReject"] == (q_fail > 0)

        # Exact rational soundness bound
        udr = Fraction(rate_denom - 1, 2 * rate_denom)
        delta_f = Fraction(ham, N)
        bound = float((Fraction(1) - min(delta_f, udr)) ** s["queryCount"])
        assert abs(s["soundnessBoundExact"] - bound) < 1e-12
        checks += 1

    # Stratified Wilson 95% CIs & directional paired discordance
    by_cell: dict[str, list] = {}
    for s in samples:
        key = f"N={s['domainSize']}|rhoInv={s['rateDenom']}|k={s['corruptionCount']}|Q={s['queryCount']}|mode={s['mode']}|p={s['prime']}"
        by_cell.setdefault(key, []).append(s)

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
    return checks


def main() -> int:
    total = 0
    default_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
    total += verify_report(run_cli_recipe(default_recipe, expect_ok=True))

    # Secondary recipe: p=257, rateDenom=8, high-degree mode
    total += verify_report(
        run_cli_recipe(
            {
                "experimentSchemaVersion": 1,
                "experimentId": "EXP-12-001",
                "backend": "cpu-exact",
                "precision": "exact",
                "seed": 55,
                "replicates": 2,
                "sweep": [{"name": "domainSize", "values": [32]}, {"name": "corruptionCount", "values": [0, 1]}],
                "parameters": {"prime": 257, "rateDenom": 8, "queryCount": 3, "mode": "high-degree"},
            },
            expect_ok=True,
        )
    )

    # Strict parameter rejections
    bad_recipes = [
        ("non-prime 259", {**default_recipe, "parameters": {**default_recipe["parameters"], "prime": 259}}),
        ("non-2-adic prime 263", {**default_recipe, "parameters": {**default_recipe["parameters"], "prime": 263}}),
        ("non-power-of-2 domainSize 24", {**default_recipe, "sweep": [{"name": "domainSize", "values": [24]}, {"name": "corruptionCount", "values": [0]}]}),
        ("invalid rateDenom 6", {**default_recipe, "parameters": {**default_recipe["parameters"], "rateDenom": 6}}),
    ]
    for label, brec in bad_recipes:
        err = run_cli_recipe(brec, expect_ok=False)
        assert len(err) > 0, f"expected rejection for {label}"
        total += 1

    print(f"PASS test_exp12_cross_check.py ({total} checks across 2 recipes + 4 strict rejections)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
