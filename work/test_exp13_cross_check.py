#!/usr/bin/env python3
"""Independent first-principles Python reference cross-check for EXP-13-001
(Genus-2 Superspecial Richelot (2,2)-Isogenies & Humbert Slice).

Re-implements from scratch without importing any JavaScript code:
  1. Exact F_{p^2} = F_p[i]/(i^2 + 1) arithmetic for p = 3 (mod 4).
  2. Exact Cartier-Manin matrix M_p(f) = 0 superspeciality verification.
  3. All 15 unordered (2,2)-partitions of the 6 Weierstrass points in P^1(F_{p^2}).
  4. Exact Richelot determinant delta, Humbert-split detection (delta == 0),
     independent linear-dependence check, and dual-Richelot round-trip Phi_hat(Phi(C)).
  5. Independent recalculation of stratified per-cell Wilson 95% CIs, directional
     paired discordance (n00, n01, n10, n11, pairedRateDiff), and descriptive pooled counts.
  6. Strict CLI parameter rejection (unsupported primes, off-grid splitThreshold, invalid walkSteps).

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from __future__ import annotations

import hashlib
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
FIXTURE = ROOT / "work" / "fixtures" / "exp13-reference-recipe.json"
WILSON_Z = 1.959963984540054


class Fp2:
    def __init__(self, p: int):
        self.p = p
        self.zero = (0, 0)
        self.one = (1, 0)
        self.elements = [(a, b) for a in range(p) for b in range(p)]

    def add(self, x, y):
        return ((x[0] + y[0]) % self.p, (x[1] + y[1]) % self.p)

    def sub(self, x, y):
        return ((x[0] - y[0]) % self.p, (x[1] - y[1]) % self.p)

    def neg(self, x):
        return ((-x[0]) % self.p, (-x[1]) % self.p)

    def mul(self, x, y):
        p = self.p
        return ((x[0] * y[0] - x[1] * y[1]) % p, (x[0] * y[1] + x[1] * y[0]) % p)

    def scale(self, x, k: int):
        return ((x[0] * k) % self.p, (x[1] * k) % self.p)

    def inv(self, x):
        p = self.p
        norm = (x[0] * x[0] + x[1] * x[1]) % p
        assert norm != 0
        ni = pow(norm, p - 2, p)
        return ((x[0] * ni) % p, (-x[1] * ni) % p)


def poly_trim(F: Fp2, a: list):
    n = len(a)
    while n > 1 and a[n - 1] == F.zero:
        n -= 1
    return a[: max(1, n)]


def poly_deg(F: Fp2, a: list) -> int:
    t = poly_trim(F, a)
    return -1 if len(t) == 1 and t[0] == F.zero else len(t) - 1


def poly_sub(F: Fp2, a: list, b: list):
    n = max(len(a), len(b))
    return poly_trim(F, [F.sub(a[i] if i < len(a) else F.zero, b[i] if i < len(b) else F.zero) for i in range(n)])


def poly_mul(F: Fp2, a: list, b: list):
    out = [F.zero] * (len(a) + len(b) - 1)
    for i, ai in enumerate(a):
        if ai == F.zero:
            continue
        for j, bj in enumerate(b):
            out[i + j] = F.add(out[i + j], F.mul(ai, bj))
    return poly_trim(F, out)


def poly_deriv(F: Fp2, a: list):
    if len(a) <= 1:
        return [F.zero]
    return poly_trim(F, [F.scale(a[i], i) for i in range(1, len(a))])


def poly_eval(F: Fp2, a: list, x):
    acc = F.zero
    for c in reversed(a):
        acc = F.add(F.mul(acc, x), c)
    return acc


def poly_pow(F: Fp2, base: list, exp: int):
    b = poly_trim(F, base)
    acc = [F.one]
    while exp > 0:
        if exp & 1:
            acc = poly_mul(F, acc, b)
        b = poly_mul(F, b, b)
        exp >>= 1
    return acc


def is_superspecial_py(F: Fp2, f: list) -> bool:
    p = F.p
    h = poly_pow(F, f, (p - 1) // 2)
    c = lambda k: h[k] if k < len(h) else F.zero
    return c(p - 1) == F.zero and c(p - 2) == F.zero and c(2 * p - 1) == F.zero and c(2 * p - 2) == F.zero


def weierstrass_pts_py(F: Fp2, f: list):
    pts = [x for x in F.elements if poly_eval(F, f, x) == F.zero]
    if poly_deg(F, f) == 5:
        pts.append(None)  # point at infinity
    return pts


def partitions15_py():
    out = []
    def rec(rem, acc):
        if not rem:
            out.append([tuple(p) for p in acc])
            return
        a = rem[0]
        for i in range(1, len(rem)):
            nxt = [rem[k] for k in range(1, len(rem)) if k != i]
            rec(nxt, acc + [(a, rem[i])])
    rec([0, 1, 2, 3, 4, 5], [])
    return out


def pair_poly_py(F: Fp2, p, q):
    if p is not None and q is not None:
        return [F.mul(p, q), F.neg(F.add(p, q)), F.one]
    fin = q if p is None else p
    return [F.neg(fin), F.one]


def as_quad3_py(F: Fp2, g: list):
    t = poly_trim(F, g)
    return [t[i] if i < len(t) else F.zero for i in range(3)]


def det3_py(F: Fp2, G1, G2, G3):
    a, b, c = as_quad3_py(F, G1), as_quad3_py(F, G2), as_quad3_py(F, G3)
    t1 = F.mul(a[0], F.sub(F.mul(b[1], c[2]), F.mul(b[2], c[1])))
    t2 = F.mul(a[1], F.sub(F.mul(b[0], c[2]), F.mul(b[2], c[0])))
    t3 = F.mul(a[2], F.sub(F.mul(b[0], c[1]), F.mul(b[1], c[0])))
    return F.add(F.sub(t1, t2), t3)


def dual_quad_py(F: Fp2, Gj, Gk, delta):
    num = poly_sub(F, poly_mul(F, poly_deriv(F, Gj), Gk), poly_mul(F, Gj, poly_deriv(F, Gk)))
    inv_d = F.inv(delta)
    return poly_trim(F, [F.mul(c, inv_d) for c in num])


MASK64 = (1 << 64) - 1
SPLITMIX_GAMMA = 0x9E3779B97F4A7C15
PCG_MULT = 6364136223846793005
TWO32 = 4294967296


def splitmix64_next(state: int) -> int:
    s = (state + SPLITMIX_GAMMA) & MASK64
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


def pt_key(pt) -> str:
    return "INF" if pt is None else f"{pt[0]},{pt[1]}"


def part_key_py(pts, part) -> str:
    return "/".join(sorted("+".join(sorted([pt_key(pts[i]), pt_key(pts[j])])) for (i, j) in part))


PARTS_15_PY = partitions15_py()


def enum_partitions_py(F: Fp2, f: list):
    pts = weierstrass_pts_py(F, f)
    assert len(pts) == 6
    out = []
    for idx, part in enumerate(PARTS_15_PY):
        G1 = pair_poly_py(F, pts[part[0][0]], pts[part[0][1]])
        G2 = pair_poly_py(F, pts[part[1][0]], pts[part[1][1]])
        G3 = pair_poly_py(F, pts[part[2][0]], pts[part[2][1]])
        d = det3_py(F, G1, G2, G3)
        if d == F.zero:
            out.append({"idx": idx, "is_split": True, "codomain_f": None, "dual_key": None})
        else:
            H1 = dual_quad_py(F, G2, G3, d)
            H2 = dual_quad_py(F, G3, G1, d)
            H3 = dual_quad_py(F, G1, G2, d)
            f_cod = poly_mul(F, poly_mul(F, H1, H2), H3)
            assert is_superspecial_py(F, f_cod)
            dd = det3_py(F, H1, H2, H3)
            assert dd != F.zero
            K1 = dual_quad_py(F, H2, H3, dd)
            K2 = dual_quad_py(F, H3, H1, dd)
            K3 = dual_quad_py(F, H1, H2, dd)
            back_pts = weierstrass_pts_py(F, poly_mul(F, poly_mul(F, K1, K2), K3))
            assert set(back_pts) == set(pts)
            h_keys = []
            for H in (H1, H2, H3):
                roots = weierstrass_pts_py(F, H)
                if poly_deg(F, H) == 1:
                    roots.append(None)
                h_keys.append("+".join(sorted(pt_key(r) for r in roots)))
            dual_key = "/".join(sorted(h_keys))
            out.append({"idx": idx, "is_split": False, "codomain_f": f_cod, "dual_key": dual_key})
    return pts, out


def verify_seed_py(p: int):
    F = Fp2(p)
    cands = [
        [F.one, F.zero, F.zero, F.zero, F.zero, F.zero, F.one],
        [F.zero, F.neg(F.one), F.zero, F.zero, F.zero, F.one],
        [F.one, F.zero, F.zero, F.zero, F.zero, F.one],
    ]
    seed = None
    for cand in cands:
        if is_superspecial_py(F, cand) and len(weierstrass_pts_py(F, cand)) == 6:
            seed = cand
            break
    assert seed is not None, f"no superspecial seed for p={p}"
    pts, parts = enum_partitions_py(F, seed)
    assert len(parts) == 15
    split_count = sum(1 for br in parts if br["is_split"])
    return {"F": F, "seed_f": seed, "seed_pts": pts, "seed_parts": parts, "split_count": split_count}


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
    with tempfile.TemporaryDirectory(prefix="exp13-py-") as td:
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


def verify_report(original_recipe: dict, rep: dict, seed_cache: dict) -> int:
    checks = 0
    assert rep["experimentId"] == "EXP-13-001"
    assert rep["status"] == "PASS"
    _computed_hash, expected_schedule = verify_report_provenance(original_recipe, rep)
    checks += run_provenance_negative_tests(original_recipe, rep)
    samples = rep["results"]

    part_cache = {}
    indep_rows = []
    for exp_item, s in zip(expected_schedule, samples):
        rp = exp_item["resolvedParams"]
        p = rp["prime"]
        walk_steps = rp["walkSteps"]
        split_threshold = rp.get("splitThreshold", 0.25)
        if p not in seed_cache:
            seed_cache[p] = verify_seed_py(p)
        b = seed_cache[p]
        F = b["F"]
        expected_seed = exp_item["sampleSeed"]
        assert s["seed"] == expected_seed, (s["seed"], expected_seed)
        prng = Pcg32Py(expected_seed)

        split_count = b["split_count"]
        assert s["seedSuperspecial"] is True
        assert s["seedPartitionCount"] == 15
        assert s["seedSplitCount"] == split_count
        assert s["seedSmoothCount"] == 15 - split_count
        thr_int = round(split_threshold * 1_000_000)
        exceeds = (split_count * 1_000_000) >= (thr_int * 15)
        assert s["seedExceedsThreshold"] is exceeds

        verified_smooth = 15 - split_count
        na_split = split_count

        def get_parts(f_poly):
            fkey = (p, tuple(f_poly))
            if fkey not in part_cache:
                part_cache[fkey] = enum_partitions_py(F, f_poly)
            return part_cache[fkey]

        # Independently reproduce Policy 1: uniform15 walk
        cur_f = b["seed_f"]
        cur_parts = b["seed_parts"]
        u_step1_hit = False
        u_hit = False
        u_steps = 0
        for step in range(1, walk_steps + 1):
            u_steps = step
            ch = cur_parts[prng.next_int(15)]
            if ch["is_split"]:
                na_split += 1
                if step == 1:
                    u_step1_hit = True
                u_hit = True
                break
            verified_smooth += 1
            cur_f = ch["codomain_f"]
            if step < walk_steps:
                _, cur_parts = get_parts(cur_f)

        # Independently reproduce Policy 2: strict nonBacktracking14 walk
        cur_f = b["seed_f"]
        cur_pts = b["seed_pts"]
        cur_parts = b["seed_parts"]
        prev_dual = None
        nb_hit = False
        nb_steps = 0
        dual_matches = 0
        for step in range(1, walk_steps + 1):
            nb_steps = step
            if prev_dual is not None:
                matches = 0
                pool = []
                for i, br in enumerate(cur_parts):
                    if part_key_py(cur_pts, PARTS_15_PY[i]) == prev_dual:
                        matches += 1
                    else:
                        pool.append(br)
                assert matches == 1 and len(pool) == 14
                dual_matches += matches
            else:
                pool = cur_parts
            ch = pool[prng.next_int(len(pool))]
            if ch["is_split"]:
                na_split += 1
                nb_hit = True
                break
            verified_smooth += 1
            prev_dual = ch["dual_key"]
            cur_f = ch["codomain_f"]
            if step < walk_steps:
                cur_pts, cur_parts = get_parts(cur_f)

        assert s["uniformStep1HitHumbert"] is u_step1_hit
        assert s["uniformHitHumbert"] is u_hit
        assert s["uniformStepsTaken"] == u_steps
        assert s["nonBacktrackingHitHumbert"] is nb_hit
        assert s["nonBacktrackingStepsTaken"] == nb_steps
        assert s["dualPartitionMatchCount"] == dual_matches
        assert s["nonBacktrackingPolicyValid"] is True
        assert s["verifiedSmoothBranchCount"] == verified_smooth
        assert s["naSplitBranchCount"] == na_split
        assert s["linDepOracleMatch"] is True
        assert s["dualRoundTripMatch"] is True
        assert s["allCodomainsSuperspecial"] is True

        indep_rows.append({
            "key": f"p={p}|t={walk_steps}|thr={split_threshold}",
            "seedExceedsThreshold": exceeds,
            "uniformStep1HitHumbert": u_step1_hit,
            "uniformHitHumbert": u_hit,
            "nonBacktrackingHitHumbert": nb_hit,
            "verifiedSmoothBranchCount": verified_smooth,
            "naSplitBranchCount": na_split,
        })
        checks += 1

    by_cell: dict[str, list] = {}
    for r in indep_rows:
        by_cell.setdefault(r["key"], []).append(r)

    summary = rep["summary"]
    assert summary["cellCount"] == len(by_cell)
    for cell in summary["stratified"]:
        rows = by_cell[cell["key"]]
        cn = len(rows)
        # Refinement A: seedExceedsThreshold is deterministic per (prime, seedCurve) with no Wilson CI
        det_block = cell["seedExceedsThreshold"]
        assert det_block["deterministic"] is True
        assert "wilson95" not in det_block
        assert det_block["value"] is rows[0]["seedExceedsThreshold"]
        assert all(r["seedExceedsThreshold"] is det_block["value"] for r in rows)

        for cfield, sfield in (
            ("uniformStep1Hit", "uniformStep1HitHumbert"),
            ("uniformHitHumbert", "uniformHitHumbert"),
            ("nonBacktrackingHitHumbert", "nonBacktrackingHitHumbert"),
        ):
            k = sum(1 for r in rows if r[sfield])
            lo, hi = wilson_95(k, cn)
            assert cell[cfield]["count"] == k
            assert abs(cell[cfield]["wilson95"]["low"] - lo) < 1e-12
            assert abs(cell[cfield]["wilson95"]["high"] - hi) < 1e-12
        for dkey, (fa, fb) in (
            ("uniformVsNonBacktracking", ("uniformHitHumbert", "nonBacktrackingHitHumbert")),
            ("step1VsWalk", ("uniformStep1HitHumbert", "uniformHitHumbert")),
        ):
            n00 = sum(1 for r in rows if (not r[fa]) and (not r[fb]))
            n01 = sum(1 for r in rows if (not r[fa]) and r[fb])
            n10 = sum(1 for r in rows if r[fa] and (not r[fb]))
            n11 = sum(1 for r in rows if r[fa] and r[fb])
            blk = cell["pairedDiscordance"][dkey]
            assert (blk["n00"], blk["n01"], blk["n10"], blk["n11"]) == (n00, n01, n10, n11)
            assert abs(blk["pairedRateDiff"] - ((n10 - n01) / cn)) < 1e-15
        checks += 1

    pd = summary["pooledDescriptive"]
    assert pd["seedExceedsThresholdCount"] == sum(1 for r in indep_rows if r["seedExceedsThreshold"])
    assert pd["verifiedSmoothBranchTotal"] == sum(r["verifiedSmoothBranchCount"] for r in indep_rows)
    assert pd["naSplitBranchTotal"] == sum(r["naSplitBranchCount"] for r in indep_rows)
    assert pd["uniformStep1HitCount"] == sum(1 for r in indep_rows if r["uniformStep1HitHumbert"])
    assert pd["uniformHitCount"] == sum(1 for r in indep_rows if r["uniformHitHumbert"])
    assert pd["nonBacktrackingHitCount"] == sum(1 for r in indep_rows if r["nonBacktrackingHitHumbert"])
    checks += 1
    return checks


def curve_key_py(pts) -> str:
    return "|".join(sorted(pt_key(x) for x in pts))


def forward_dual_kernel_py(F: Fp2, source_f: list, forward_idx: int):
    """Recompute (G_1, G_2, G_3) -> (H_1, H_2, H_3) for (source curve, forward partition)."""
    src_pts = weierstrass_pts_py(F, source_f)
    assert len(src_pts) == 6
    part = PARTS_15_PY[forward_idx]
    G = [pair_poly_py(F, src_pts[part[k][0]], src_pts[part[k][1]]) for k in range(3)]
    d = det3_py(F, G[0], G[1], G[2])
    if d == F.zero:
        return None
    H = [
        dual_quad_py(F, G[1], G[2], d),
        dual_quad_py(F, G[2], G[0], d),
        dual_quad_py(F, G[0], G[1], d),
    ]
    h_keys = []
    for h in H:
        roots = weierstrass_pts_py(F, h)
        if poly_deg(F, h) == 1:
            roots.append(None)
        h_keys.append("+".join(sorted(pt_key(r) for r in roots)))
    cod_pts = weierstrass_pts_py(F, poly_mul(F, poly_mul(F, H[0], H[1]), H[2]))
    return {"dual_key": "/".join(sorted(h_keys)), "cod_pts": cod_pts, "src_pts": src_pts}


def endpoint_returns_to_py(F: Fp2, cur_pts, part_idx: int, source_key: str) -> bool:
    """Endpoint-only round-trip: apply Richelot to the partition on the current curve."""
    part = PARTS_15_PY[part_idx]
    H = [pair_poly_py(F, cur_pts[part[k][0]], cur_pts[part[k][1]]) for k in range(3)]
    dd = det3_py(F, H[0], H[1], H[2])
    if dd == F.zero:
        return False
    K = [
        dual_quad_py(F, H[1], H[2], dd),
        dual_quad_py(F, H[2], H[0], dd),
        dual_quad_py(F, H[0], H[1], dd),
    ]
    back = weierstrass_pts_py(F, poly_mul(F, poly_mul(F, K[0], K[1]), K[2]))
    return len(back) == 6 and curve_key_py(back) == source_key


def nb_filter_kernel_bound_py(F: Fp2, cur_f: list, cert: dict, prev_source_f, prev_forward_idx) -> list:
    """Independent B31 non-backtracking filter bound to the actual forward kernel.
    Returns the list of remaining partition indices, or raises AssertionError (fail closed)."""
    assert isinstance(cert, dict), "missing certificate"
    for fld in ("source_key", "codomain_key", "dual_key"):
        assert isinstance(cert.get(fld), str) and cert.get(fld), f"missing {fld}"
    dk = cert["dual_key"].split("/")
    assert len(dk) == 3 and all(len(x.split("+")) == 2 and all(x.split("+")) for x in dk), "malformed dual key"
    assert prev_source_f is not None, "missing preceding source curve"
    assert isinstance(prev_forward_idx, int) and 0 <= prev_forward_idx < 15, "missing forward index"
    assert cert.get("part_idx") == prev_forward_idx, "cert.part_idx != forward index"
    fwd = forward_dual_kernel_py(F, prev_source_f, prev_forward_idx)
    assert fwd is not None, "forward partition split"
    assert curve_key_py(fwd["src_pts"]) == cert["source_key"], "source key mismatch"
    cur_pts = weierstrass_pts_py(F, cur_f)
    assert curve_key_py(cur_pts) == cert["codomain_key"], "codomain key mismatch"
    assert curve_key_py(fwd["cod_pts"]) == curve_key_py(cur_pts), "forward codomain mismatch"
    expected = fwd["dual_key"]
    assert cert["dual_key"] == expected, "dual key is not the actual dual kernel"
    keys = [part_key_py(cur_pts, PARTS_15_PY[i]) for i in range(15)]
    matched = [i for i in range(15) if keys[i] == expected]
    assert len(matched) == 1, "matchCount != 1"
    remaining = [i for i in range(15) if keys[i] != expected]
    assert len(remaining) == 14, "filtered != 14"
    assert endpoint_returns_to_py(F, cur_pts, matched[0], cert["source_key"]), "endpoint round trip failed"
    return remaining


def verify_parallel_edge_p11_py() -> int:
    checks = 0
    F = Fp2(11)
    seed = verify_seed_py(11)["seed_f"]
    assert seed == [F.one, F.zero, F.zero, F.zero, F.zero, F.zero, F.one], "seed must be y^2 = x^6 + 1"
    checks += 1
    _, seed_parts = enum_partitions_py(F, seed)
    br_a = seed_parts[3]
    assert not br_a["is_split"]
    curve_a = br_a["codomain_f"]
    a_pts = weierstrass_pts_py(F, curve_a)
    assert sorted(a_pts) == sorted([(1, 1), (1, 10), (6, 3), (6, 5), (6, 6), (6, 8)])
    checks += 1
    _, a_parts = enum_partitions_py(F, curve_a)
    br_b = a_parts[4]
    assert not br_b["is_split"]
    curve_b = br_b["codomain_f"]
    b_pts = weierstrass_pts_py(F, curve_b)
    assert sorted(b_pts) == sorted([(5, 3), (5, 5), (5, 6), (5, 8), (10, 1), (10, 10)])
    checks += 1
    a_key = curve_key_py(a_pts)
    returning = [i for i in range(15) if endpoint_returns_to_py(F, b_pts, i, a_key)]
    assert returning == [4, 10], f"expected partitions 4 and 10 to return to Curve A, got {returning}"
    checks += 1
    kernel = forward_dual_kernel_py(F, curve_a, 4)
    key4 = part_key_py(b_pts, PARTS_15_PY[4])
    key10 = part_key_py(b_pts, PARTS_15_PY[10])
    assert kernel["dual_key"] == key10 and kernel["dual_key"] != key4, "only partition 10 is the dual kernel"
    assert curve_key_py(kernel["cod_pts"]) == curve_key_py(b_pts)
    checks += 1
    cert = {"source_key": a_key, "codomain_key": curve_key_py(b_pts), "dual_key": key10, "part_idx": 4}
    remaining = nb_filter_kernel_bound_py(F, curve_b, cert, curve_a, 4)
    assert len(remaining) == 14 and 10 not in remaining and 4 in remaining
    checks += 1

    def rejected(cur_f, c, src, idx) -> bool:
        try:
            nb_filter_kernel_bound_py(F, cur_f, c, src, idx)
        except AssertionError:
            return True
        return False

    assert rejected(curve_b, {**cert, "dual_key": key4}, curve_a, 4), "parallel partition 4 must be rejected"
    checks += 1
    assert rejected(curve_b, cert, curve_a, 3), "mutated forward index must be rejected"
    checks += 1
    other = next(br["idx"] for br in a_parts if not br["is_split"] and br["idx"] != 4)
    assert rejected(curve_b, {**cert, "part_idx": other}, curve_a, other), "jointly mutated forward index must be rejected"
    checks += 1
    assert rejected(curve_b, cert, None, 4) and rejected(curve_b, cert, curve_a, None)
    checks += 1
    return checks


def main() -> int:
    seed_cache = {}
    total = 0
    default_recipe = json.loads(FIXTURE.read_text(encoding="utf-8"))
    total += verify_report(default_recipe, run_cli_recipe(default_recipe, expect_ok=True), seed_cache)

    # Secondary recipe: p=31 (x^5 - x seed)
    sec_recipe = {
        "experimentSchemaVersion": 1,
        "experimentId": "EXP-13-001",
        "backend": "cpu-exact",
        "precision": "exact",
        "seed": 42,
        "replicates": 2,
        "sweep": [{"name": "prime", "values": [31]}, {"name": "walkSteps", "values": [1, 2]}],
        "parameters": {"splitThreshold": 0.2},
    }
    total += verify_report(sec_recipe, run_cli_recipe(sec_recipe, expect_ok=True), seed_cache)

    # Strict parameter rejections
    bad_recipes = [
        ("unsupported prime 13", {**default_recipe, "sweep": [{"name": "prime", "values": [13]}, {"name": "walkSteps", "values": [1]}]}),
        ("composite 15", {**default_recipe, "sweep": [{"name": "prime", "values": [15]}, {"name": "walkSteps", "values": [1]}]}),
        ("off-grid splitThreshold 0.2500005", {**default_recipe, "parameters": {"splitThreshold": 0.2500005}}),
        ("non-canonical 0.1+0.2", {**default_recipe, "parameters": {"splitThreshold": 0.1 + 0.2}}),
        ("walkSteps 0", {**default_recipe, "sweep": [{"name": "prime", "values": [11]}, {"name": "walkSteps", "values": [0]}]}),
    ]
    for label, brec in bad_recipes:
        err = run_cli_recipe(brec, expect_ok=False)
        assert len(err) > 0, f"expected error for {label}"
        total += 1

    parallel_checks = verify_parallel_edge_p11_py()
    total += parallel_checks

    print(f"PASS test_exp13_cross_check.py ({total} checks across primes {sorted(seed_cache)} + 5 strict rejections + {parallel_checks} B31 p=11 parallel-edge checks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
