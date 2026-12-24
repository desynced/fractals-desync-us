#!/usr/bin/env python3
"""Shared independent Python recipe provenance & schedule verifier (B34).

Independently loads/canonicalizes the original input recipe JSON (without
trusting rep["recipeHash"]), computes SHA-256 recipeHash, enumerates the exact
Cartesian sweep coordinates and replicate indices, derives every replicate's
expected sampleSeed, resolves fixed + sweep parameters, enforces strict 1-to-1
ordered alignment against rep["results"], and provides negative provenance
self-tests rejecting tampered recipeHash, missing, duplicated, reordered, and
substituted samples.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
from typing import Any

MASK64 = (1 << 64) - 1
SPLITMIX_GAMMA = 0x9E3779B97F4A7C15

DEFAULT_BUDGET = {
    "maxSweepPoints": 10000,
    "maxSamples": 20000,
    "maxReplicates": 1000,
    "maxWallMs": 120000,
}

DEFAULT_PRECISION_BY_BACKEND = {
    "cpu-f64": "float64",
    "cpu-f32": "float32",
    "webgl2-f32": "float32",
    "cpu-exact": "exact",
    "cpu-mpmath": "mpmath",
}


class ProvenanceError(AssertionError):
    """Raised when report recipe provenance or sample schedule verification fails."""

    def __init__(self, code: str, message: str):
        self.code = code
        super().__init__(f"{code}: {message}")


def _format_js_number(val: int | float) -> str:
    """Format int/float identically to ECMA-262 JSON.stringify."""
    if isinstance(val, bool):
        return "true" if val else "false"
    if isinstance(val, int):
        return str(val)
    if not math.isfinite(val):
        raise ValueError(f"canonical_json: non-finite float {val!r}")
    if val == 0.0:
        return "0"
    if val.is_integer() and abs(val) < 1e21:
        return str(int(val))
    s = repr(val)
    if "e" not in s and "E" not in s:
        return s
    # Python uses scientific notation for < 1e-4, whereas JS uses decimal down to 1e-6
    # and omits leading zeros in scientific exponents (e.g. 1e-7, 1e+21).
    sign = "-" if val < 0 else ""
    mant, exp_str = s.lstrip("-").lower().split("e")
    exp = int(exp_str)
    digits = mant.replace(".", "")
    frac_len = len(mant.split(".")[1]) if "." in mant else 0
    # Decimal point position relative to digits[0]
    pos = len(digits) - frac_len + exp
    if -6 <= exp < 0:
        zeros = "0" * (-pos)
        return f"{sign}0.{zeros}{digits}".rstrip("0").rstrip(".")
    if 0 <= exp < 21:
        if pos >= len(digits):
            return f"{sign}{digits}{'0' * (pos - len(digits))}"
        return f"{sign}{digits[:pos]}.{digits[pos:]}".rstrip("0").rstrip(".")
    exp_sign = "+" if exp >= 0 else "-"
    return f"{sign}{mant}e{exp_sign}{abs(exp)}"


def canonical_json(value: Any) -> str:
    """Deterministic canonical JSON matching site/fractals/experiments/provenance.js."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return _format_js_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonical_json(x) for x in value) + "]"
    if isinstance(value, dict):
        parts = []
        for k in sorted(value.keys()):
            parts.append(json.dumps(k, ensure_ascii=False) + ":" + canonical_json(value[k]))
        return "{" + ",".join(parts) + "}"
    raise TypeError(f"canonical_json: unsupported type {type(value).__name__}")


def normalize_recipe_for_hash(recipe: dict) -> dict:
    """Independently normalize a raw input recipe JSON matching schema.js."""
    if not isinstance(recipe, dict):
        raise ProvenanceError("INVALID_RECIPE", "recipe must be a dict")
    backend = recipe.get("backend", "cpu-f64")
    precision = recipe.get("precision", DEFAULT_PRECISION_BY_BACKEND.get(backend, "float64"))
    seed = recipe.get("seed", 0)
    replicates = recipe.get("replicates", 1)
    sweep = copy.deepcopy(recipe.get("sweep", []))
    parameters = copy.deepcopy(recipe.get("parameters", {}))
    budget = dict(DEFAULT_BUDGET)
    raw_budget = recipe.get("budget")
    if isinstance(raw_budget, dict):
        for k in DEFAULT_BUDGET:
            if k in raw_budget and raw_budget[k] is not None:
                budget[k] = raw_budget[k]

    out: dict[str, Any] = {
        "experimentSchemaVersion": recipe.get("experimentSchemaVersion", 1),
        "experimentId": recipe["experimentId"],
        "backend": backend,
        "precision": precision,
        "seed": seed,
        "replicates": replicates,
        "sweep": sweep,
        "parameters": parameters,
        "budget": budget,
    }
    for slot in ("extensions", "adaptive", "manifest"):
        if slot in recipe and recipe[slot] is not None:
            out[slot] = copy.deepcopy(recipe[slot])
    return out


def compute_recipe_hash(recipe: dict) -> str:
    """Independently compute SHA-256 of the canonical normalized recipe JSON."""
    normalized = normalize_recipe_for_hash(recipe)
    return hashlib.sha256(canonical_json(normalized).encode("utf-8")).hexdigest()


def _splitmix64_value(state: int) -> int:
    s = (state + SPLITMIX_GAMMA) & MASK64
    z = s
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    return (z ^ (z >> 31)) & MASK64


def derive_sample_seed(recipe_hash: str, sweep_index_tuple: list[int] | tuple[int, ...], replicate_index: int) -> str:
    """Independently derive the 16-hex-char per-sample seed matching prng.js."""
    msg = (
        f"fractals-exp-sample-v1|recipe={recipe_hash}"
        f"|sweep={','.join(str(i) for i in sweep_index_tuple)}"
        f"|rep={replicate_index}"
    )
    digest = hashlib.sha256(msg.encode("utf-8")).hexdigest()
    mixed = _splitmix64_value(int(digest[:16], 16))
    return f"{mixed:016x}"


def enumerate_expected_schedule(recipe: dict, computed_recipe_hash: str) -> list[dict]:
    """Enumerate expected Cartesian sweep points (last axis fastest) and replicates."""
    normalized = normalize_recipe_for_hash(recipe)
    axes = normalized["sweep"]
    replicates = int(normalized["replicates"])
    fixed_params = dict(normalized["parameters"])

    # Cartesian sweep tuples (last axis varies fastest, matching runner.js)
    if not axes:
        sweep_points: list[tuple[int, list[int], dict[str, Any]]] = [(0, [], {})]
    else:
        lengths = [len(ax["values"]) for ax in axes]
        total_pts = 1
        for L in lengths:
            total_pts *= L
        strides = [1] * len(axes)
        for a in range(len(axes) - 2, -1, -1):
            strides[a] = strides[a + 1] * lengths[a + 1]
        sweep_points = []
        for s_idx in range(total_pts):
            rem = s_idx
            idx_tuple = []
            vals = {}
            for a, ax in enumerate(axes):
                coord = rem // strides[a]
                rem = rem % strides[a]
                idx_tuple.append(coord)
                vals[ax["name"]] = ax["values"][coord]
            sweep_points.append((s_idx, idx_tuple, vals))

    schedule: list[dict] = []
    sample_index = 0
    for s_idx, idx_tuple, sweep_vals in sweep_points:
        for rep_idx in range(replicates):
            sample_seed = derive_sample_seed(computed_recipe_hash, idx_tuple, rep_idx)
            resolved = dict(fixed_params)
            resolved.update(sweep_vals)
            schedule.append({
                "sampleIndex": sample_index,
                "sweepIndex": s_idx,
                "sweepIndexTuple": list(idx_tuple),
                "replicateIndex": rep_idx,
                "replicates": replicates,
                "sampleSeed": sample_seed,
                "sweepValues": dict(sweep_vals),
                "parameters": dict(fixed_params),
                "resolvedParams": resolved,
            })
            sample_index += 1
    return schedule


def _values_equal(a: Any, b: Any) -> bool:
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    return a == b


def verify_report_provenance(
    original_recipe: dict,
    rep: dict,
    sweep_field_map: dict[str, str] | None = None,
) -> tuple[str, list[dict]]:
    """Independently verify recipeHash, sample count, ordering, seeds, and parameters.

    Returns (computed_recipe_hash, expected_schedule) derived solely from
    original_recipe so callers feed reconstructed inputs into math checks.
    """
    computed_recipe_hash = compute_recipe_hash(original_recipe)
    if rep.get("recipeHash") != computed_recipe_hash:
        raise ProvenanceError(
            "RECIPE_HASH_MISMATCH",
            f"expected {computed_recipe_hash}, got {rep.get('recipeHash')!r}",
        )

    expected_schedule = enumerate_expected_schedule(original_recipe, computed_recipe_hash)
    samples = rep.get("results")
    if not isinstance(samples, list):
        raise ProvenanceError("INVALID_RESULTS", "rep['results'] must be a list")

    expected_count = len(expected_schedule)
    if len(samples) != expected_count:
        raise ProvenanceError(
            "SAMPLE_COUNT_MISMATCH",
            f"expected {expected_count} samples, got {len(samples)}",
        )
    if rep.get("sampleCount") != expected_count:
        raise ProvenanceError(
            "SAMPLE_COUNT_FIELD_MISMATCH",
            f"rep['sampleCount']={rep.get('sampleCount')!r} != {expected_count}",
        )
    if rep.get("completedSamples") != expected_count:
        raise ProvenanceError(
            "COMPLETED_SAMPLES_MISMATCH",
            f"rep['completedSamples']={rep.get('completedSamples')!r} != {expected_count}",
        )

    field_map = sweep_field_map or {}
    seen_identities: set[tuple] = set()
    for i, (exp, s) in enumerate(zip(expected_schedule, samples)):
        if not isinstance(s, dict):
            raise ProvenanceError("INVALID_SAMPLE", f"sample[{i}] is not a dict")
        ident = (
            s.get("sampleIndex"),
            s.get("sweepIndex"),
            tuple(s.get("sweepIndexTuple", [])),
            s.get("replicateIndex"),
            s.get("seed"),
        )
        if ident in seen_identities:
            raise ProvenanceError("DUPLICATE_SAMPLE", f"duplicate sample identity at index {i}: {ident}")
        seen_identities.add(ident)

        if s.get("sampleIndex") != exp["sampleIndex"]:
            raise ProvenanceError(
                "SAMPLE_ORDER_MISMATCH",
                f"sample[{i}].sampleIndex={s.get('sampleIndex')!r} != {exp['sampleIndex']}",
            )
        if s.get("sweepIndex") != exp["sweepIndex"]:
            raise ProvenanceError(
                "SWEEP_INDEX_MISMATCH",
                f"sample[{i}].sweepIndex={s.get('sweepIndex')!r} != {exp['sweepIndex']}",
            )
        if list(s.get("sweepIndexTuple", [])) != exp["sweepIndexTuple"]:
            raise ProvenanceError(
                "SWEEP_TUPLE_MISMATCH",
                f"sample[{i}].sweepIndexTuple={s.get('sweepIndexTuple')!r} != {exp['sweepIndexTuple']}",
            )
        if s.get("replicateIndex") != exp["replicateIndex"]:
            raise ProvenanceError(
                "REPLICATE_INDEX_MISMATCH",
                f"sample[{i}].replicateIndex={s.get('replicateIndex')!r} != {exp['replicateIndex']}",
            )
        if s.get("seed") != exp["sampleSeed"]:
            raise ProvenanceError(
                "SAMPLE_SEED_MISMATCH",
                f"sample[{i}].seed={s.get('seed')!r} != {exp['sampleSeed']}",
            )
        for ax_name, ax_val in exp["sweepValues"].items():
            target_field = field_map.get(ax_name, ax_name)
            if target_field in s and not _values_equal(s[target_field], ax_val):
                raise ProvenanceError(
                    "SWEEP_VALUE_MISMATCH",
                    f"sample[{i}].{target_field}={s[target_field]!r} != {ax_val!r}",
                )
        for p_name, p_val in exp["parameters"].items():
            target_field = field_map.get(p_name, p_name)
            if target_field in s and not _values_equal(s[target_field], p_val):
                raise ProvenanceError(
                    "PARAMETER_VALUE_MISMATCH",
                    f"sample[{i}].{target_field}={s[target_field]!r} != {p_val!r}",
                )

    return computed_recipe_hash, expected_schedule


def _assert_rejected(fn, label: str) -> None:
    try:
        fn()
    except ProvenanceError:
        return
    raise AssertionError(f"Expected ProvenanceError for negative test: {label}")


def run_provenance_negative_tests(
    original_recipe: dict,
    rep: dict,
    sweep_field_map: dict[str, str] | None = None,
) -> int:
    """Verify rejection of tampered recipeHash, missing, duplicated, reordered, and substituted samples."""
    checks = 0
    # 1. Tampered recipeHash
    bad_hash = copy.deepcopy(rep)
    h0 = bad_hash["recipeHash"]
    bad_hash["recipeHash"] = ("0" if h0[0] != "0" else "1") + h0[1:]
    _assert_rejected(lambda: verify_report_provenance(original_recipe, bad_hash, sweep_field_map), "tampered recipeHash")
    checks += 1

    # 2. Missing sample
    missing = copy.deepcopy(rep)
    missing["results"] = missing["results"][:-1]
    _assert_rejected(lambda: verify_report_provenance(original_recipe, missing, sweep_field_map), "missing sample")
    checks += 1

    # 3a. Duplicated sample (preserving length by overwriting sample 1 with sample 0)
    if len(rep["results"]) >= 2:
        dup_same_len = copy.deepcopy(rep)
        dup_same_len["results"][1] = copy.deepcopy(dup_same_len["results"][0])
        _assert_rejected(
            lambda: verify_report_provenance(original_recipe, dup_same_len, sweep_field_map),
            "duplicated sample (same length)",
        )
        checks += 1

    # 3b. Duplicated sample (appending extra copy)
    dup_extra = copy.deepcopy(rep)
    dup_extra["results"].append(copy.deepcopy(dup_extra["results"][0]))
    _assert_rejected(lambda: verify_report_provenance(original_recipe, dup_extra, sweep_field_map), "duplicated sample (extra)")
    checks += 1

    # 4. Reordered samples (swapping sample 0 and sample 1)
    if len(rep["results"]) >= 2:
        reordered = copy.deepcopy(rep)
        reordered["results"][0], reordered["results"][1] = reordered["results"][1], reordered["results"][0]
        _assert_rejected(lambda: verify_report_provenance(original_recipe, reordered, sweep_field_map), "reordered samples")
        checks += 1

    # 5a. Substituted sampleSeed
    sub_seed = copy.deepcopy(rep)
    s0 = sub_seed["results"][0]["seed"]
    sub_seed["results"][0]["seed"] = ("0" if s0[0] != "0" else "1") + s0[1:]
    _assert_rejected(lambda: verify_report_provenance(original_recipe, sub_seed, sweep_field_map), "substituted sampleSeed")
    checks += 1

    # 5b. Substituted sweep parameter value (keeping seed/index intact)
    axes = original_recipe.get("sweep", [])
    field_map = sweep_field_map or {}
    if axes:
        ax0_name = axes[0]["name"]
        target_field = field_map.get(ax0_name, ax0_name)
        if target_field in rep["results"][0]:
            sub_param = copy.deepcopy(rep)
            orig_val = sub_param["results"][0][target_field]
            sub_param["results"][0][target_field] = (orig_val + 1) if isinstance(orig_val, (int, float)) else (str(orig_val) + "_tampered")
            _assert_rejected(
                lambda: verify_report_provenance(original_recipe, sub_param, sweep_field_map),
                f"substituted sweep parameter {target_field}",
            )
            checks += 1

    return checks


def is_canonical_number(x, min_v, max_v, scale):
    """Strict IEEE-754 canonical decimal grid predicate matching JS isCanonicalNumber (B36)."""
    import math
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return False
    xf = float(x)
    if not math.isfinite(xf):
        return False
    if xf == 0.0 and math.copysign(1.0, xf) < 0.0:
        return False
    if not isinstance(min_v, (int, float)) or not math.isfinite(float(min_v)):
        return False
    if not isinstance(max_v, (int, float)) or not math.isfinite(float(max_v)):
        return False
    if isinstance(scale, bool) or not isinstance(scale, int) or scale <= 0 or scale > (1 << 53) - 1:
        return False
    if xf < min_v or xf > max_v:
        return False
    # JS Math.round rounds half toward +infinity: floor(v + 0.5)
    scaled = math.floor(xf * scale + 0.5)
    if abs(scaled) > (1 << 53) - 1:
        return False
    return xf == (scaled / scale)
