# v1.4 Experiment Engine and CLI Reference

Reference for the shared experiment engine added in v1.4 Packet P1 (passes P1a, P1b, and P1c) and hardened in Packet P1-Hardening (passes H1, H2, and H3a) on branch `v1.4-instrumentation`. It describes only what the code at commit `c8da2db` actually does.

Companion documents: [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md) (method cards, evidence manifest, reference dataset rules, and the index of the 14 planned research experiments), [ARCHITECTURE.md](ARCHITECTURE.md) (system and verification architecture), [VERIFICATION.md](VERIFICATION.md) (verification, reproducibility, and audit guide), and [ROADMAP.md](ROADMAP.md) (public v1.4 to v2.0 roadmap).

Status summary:

- The engine runs exactly one experiment: the deterministic smoke fixture `EXP-00-SMOKE`. It verifies the engine only and is never listed as a research result.
- The 14 research experiments `EXP-01-001` .. `EXP-14-001` are registered with status `NOT_IMPLEMENTED`. Running any of them returns an honest `NOT_IMPLEMENTED` report with zero samples. None of them has results.
- No measured research data appears in this document. Every command output and hash below was produced by running the command in a checkout of `c8da2db`. The hardening changed the `resultHash` layout (`hashSchemaVersion` 1, Section 5.3) and the Welford mean computation (Section 6), so some values differ from the pre-hardening P1c output.

All text is plain ASCII.

## 1. Module map

All engine modules are pure ES modules with bare relative imports. They run unchanged in Node, the browser main thread, and a module Web Worker.

| Module | Role |
|---|---|
| `site/fractals/experiments/registry.js` | Experiment IDs, statuses, scope tags, backends, default budgets, per-entry default recipe factories, registry-owned parameter and sweep validators, smoke fixture |
| `site/fractals/experiments/schema.js` | Strict recipe validation, structural report validation, and report integrity verification (`experimentSchemaVersion` 1) |
| `site/fractals/experiments/prng.js` | Portable deterministic PRNG and domain-separated per-sample seeds |
| `site/fractals/experiments/provenance.js` | Canonical JSON with cycle and depth guards, pure-JS SHA-256, `recipeHash`, versioned scientific hash payload (`hashSchemaVersion` 1) and deterministic `resultHash`, run manifest |
| `site/fractals/experiments/stats.js` | Welford summary, Kahan-Babuska-Neumaier sum, R-7 quantiles, Wilson interval, zero-failure bound, tolerance comparator |
| `site/fractals/experiments/runner.js` | Headless batch runner: preflight, lazy sweep indexing, time-bounded cooperative slicing, sampling, summary, report with authoritative provenance |
| `site/fractals/experiments/worker.js` | Module Worker entrypoint and main-thread client with run-ID guard, settle-once run records, and cancellation |
| `site/fractals/experiments/export.js` | JSON, RFC 4180 CSV, and LaTeX / PGFPlots exporters |
| `site/fractals/experiments/drawer.js` | Collapsible `[ experiment ]` viewer drawer |
| `site/research.html`, `site/research.js`, `site/research.css` | Directly routable `/research` portal scaffold |
| `cli/fractals-cli.mjs` | Additive `experiments` and `experiment` subcommands |

Shared dependencies reused by the engine: `site/fractals/registry.js` (directory entries), `site/fractals/numerical.js` (`kahanSum`), `site/fractals/citation-export.js` (`escapeLatex`), and `site/fractals/benchmarks.js` (P29 sub-resolution timing censoring).

Tests: `work/test_experiment_core.mjs` (P1a), `work/test_experiment_runner.mjs` (P1b), and `work/test_experiment_browser.py` (P1c); H1 to H3a added the hardening acceptance tests to these suites and to `work/test_benchmarks.mjs` and `work/test_build_meta.mjs`.

## 2. Registry (`registry.js`)

`EXPERIMENT_STATUSES` lists the seven report statuses: `PASS`, `FAIL`, `SKIPPED`, `UNSUPPORTED`, `NOT_IMPLEMENTED`, `INCONCLUSIVE`, `INCOMPLETE`.

Each research experiment record has these fields:

| Field | Meaning |
|---|---|
| `id` | Stable ID `EXP-<entryNumber>-001` |
| `entryNumber`, `entryId`, `slug`, `title`, `entryUrl` | Read from the directory registry `site/fractals/registry.js`, so the two registries cannot drift |
| `scopeTag` | One short tag describing the mathematical scope |
| `backends` | Backends planned for the experiment |
| `defaultBudget` | `maxSweepPoints` 10000, `maxSamples` 1000000, `maxReplicates` 1000, `maxWallMs` 120000 |
| `status` | `NOT_IMPLEMENTED` for every research experiment in this build |
| `isSmokeFixture` | `false` |
| `implementationVersion` | `0.0.0-not-implemented` for every research experiment (`1.0.0` for the smoke fixture); recorded as `manifest.experimentImplementationVersion` |
| `defaultRecipeVersion`, `defaultRecipe` | Versioned per-entry default recipe factory (`defaultRecipeVersion` 1) |
| `estimateWorkload` | Workload estimate hook used by the runner preflight (default: 512 estimated bytes per sample) |
| `paramsSchema`, `validateParams` | Registry-owned parameter descriptors and validator (empty for research experiments, so any parameter is rejected) |
| `validateSweep` | Smoke fixture only: requires a sweep axis named `x` with finite numeric values |
| `extensions.plannedPacket` | Packet assigned in Section 1.2 of the v1.4.0 implementation plan: `P2` for 03, 04, 07, 10, 12; `P3` for 09, 11, 13, 14; `P4` for 01, 02, 05, 06, 08 |

The `plannedPacket` values in `registry.js` match Section 1.2 of the v1.4.0 implementation plan (aligned in H2). See [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md) Section 5 for the table.

The smoke fixture `EXP-00-SMOKE`:

- `isSmokeFixture: true`, registry `status: "PASS"` (meaning the fixture is available), `extensions.plannedPacket: "P1"`.
- `backends: ["cpu-f64"]`, default budget as above except `maxWallMs` 30000.
- `definition.formula`: `y = x * x + 0.5 * u, u = nextFloat() from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)`, `definition.defaultSeed`: 12345.

Functions: `listResearchExperiments()` (14 records), `listAllExperiments({ includeSmoke })` (adds the smoke fixture when requested), `getExperimentById(id)`, and `createDefaultRecipe(experimentId)`.

### 2.1 Per-entry default recipes (B07)

Every one of the 15 registry entries (the smoke fixture and all 14 research experiments) owns a versioned `defaultRecipe()` factory. `createDefaultRecipe(experimentId)` calls it and returns a fresh recipe with a backend permitted by that entry, a compatible precision, valid parameters, valid sweep axes, the entry budget, and seed 12345. It throws `RangeError` for an unknown ID.

- `EXP-00-SMOKE`: `cpu-f64` / `float64`, 4 replicates, sweep `x` = [0, 0.25, 0.5, 0.75, 1], `parameters` `residualAtol` 1e-12 and `residualRtol` 0 (the default smoke recipe in Section 10.3).
- Research experiments: the entry's first listed backend with its default precision, 1 replicate, empty sweep (one sweep point), and the entry `defaultBudget`. `EXP-11-001` and `EXP-12-001` offer only `cpu-exact`, so their default recipes use `cpu-exact` / `exact`.

The `[ experiment ]` drawer and `/research` build presets with `createDefaultRecipe`, so running any of the 14 research presets returns `NOT_IMPLEMENTED` with 0 completed samples instead of a validation error. `experiments describe <id>` includes the entry's `defaultRecipe` in its JSON output.

## 3. Recipe and report schema (`schema.js`)

`EXPERIMENT_SCHEMA_VERSION` is 1. Validators are pure: inputs are never mutated. Each returns `{ ok: true, value }` with a normalized deep copy, or `{ ok: false, errors: [{ path, code, message }] }`. Unknown keys are rejected everywhere they are checked.

### 3.1 Recipe fields

| Key | Type and rule | Default when omitted |
|---|---|---|
| `experimentSchemaVersion` | Must be exactly 1 | Required |
| `experimentId` | Must be a registered ID (`EXP-00-SMOKE` or `EXP-01-001` .. `EXP-14-001`) | Required |
| `backend` | One of `cpu-f64`, `cpu-f32`, `webgl2-f32`, `cpu-exact`, `cpu-mpmath`; must be offered by the experiment | `cpu-f64` |
| `precision` | One of `float64`, `float32`, `exact`, `mpmath`; must be compatible with the backend | Backend default (`float64` for `cpu-f64`) |
| `seed` | Integer in [0, 4294967295] | 0 |
| `replicates` | Integer in [1, 100000] | 1 |
| `sweep` | Array of at most 16 axes `{ name, values }`; names match `^[A-Za-z_][A-Za-z0-9_.-]{0,63}$` and are unique; values are non-empty arrays of finite numbers or non-empty strings up to 128 chars | `[]` (one sweep point) |
| `parameters` | Object validated against the registry entry's `paramsSchema`; unknown parameter names are rejected with `UNKNOWN_PARAMETER` | `{}` |
| `budget` | Object with any of `maxSweepPoints`, `maxSamples`, `maxReplicates`, `maxWallMs` (positive integers within the per-field limits; may lower but not raise the entry's operational limits unless the caller is authorized, see below) | Experiment default budget |
| `extensions` | Optional object, reserved for v1.5+ | Absent |
| `adaptive` | Optional object with keys `enabled` (boolean), `strategy` (string), `maxRefinements` (integer 0 .. 1000000), `tolerance` (finite number >= 0); reserved for v1.5+ adaptive sweeps. `enabled: true` is rejected with `ADAPTIVE_NOT_IMPLEMENTED`; `enabled: false` or an absent `enabled` is accepted and preserved | Absent |
| `manifest` | Optional object, reserved for v1.5+ resumable run manifests | Absent |

Backend / precision compatibility (`BACKEND_PRECISIONS`): `cpu-f64` accepts `float64`; `cpu-f32` and `webgl2-f32` accept `float32`; `cpu-exact` accepts `exact`; `cpu-mpmath` accepts `mpmath` or `float64`.

Structural limits (`HARD_LIMITS`): 16 sweep axes, 1000000 sweep points, 100000 replicates, 1000000000 samples, 3600000 ms wall time, seed at most 4294967295.

Dedicated per-field budget limits (`BUDGET_FIELD_LIMITS`, B04): `maxSweepPoints` 1000000, `maxSamples` 1000000000, `maxReplicates` 100000, `maxWallMs` 3600000. A budget field above its own limit is rejected even with an authorized override.

Operational ceilings (B04): each registry entry's `defaultBudget` is its operational ceiling (`maxSweepPoints` 10000, `maxSamples` 1000000, `maxReplicates` 1000 for every entry; `maxWallMs` 120000 for research experiments and 30000 for the smoke fixture). An imported recipe may lower a budget field but may not raise it above the entry ceiling (`BUDGET_ABOVE_EXPERIMENT_LIMIT`), unless the validating caller passes `{ allowBudgetOverride: true }`, which still cannot exceed `BUDGET_FIELD_LIMITS`. The CLI, drawer, and `/research` never pass that option, so browser and CLI workloads stay within the conservative entry ceilings. Omitted budget fields are filled with the entry ceilings.

Budget checks during validation:

- The Cartesian product of all axis lengths (`sweepPointCount`) must not exceed `budget.maxSweepPoints` (`SWEEP_BUDGET_EXCEEDED`).
- `replicates` must not exceed `budget.maxReplicates` (`REPLICATE_BUDGET_EXCEEDED`). Verified: a smoke recipe with `"replicates": 1001` printed `invalid experiment recipe: [{"path":"$.replicates","code":"REPLICATE_BUDGET_EXCEEDED","message":"replicates 1001 exceeds maxReplicates 1000"}]` and exited 1.
- `sweepPointCount * replicates` must not exceed `budget.maxSamples` (`SAMPLE_BUDGET_EXCEEDED`).
- Parameters are checked by the entry's `validateParams`. The smoke fixture accepts only `residualAtol` and `residualRtol` (finite numbers >= 0); research experiments accept no parameters. The smoke fixture also requires a sweep axis named `x` with finite numeric values (`MISSING_SWEEP_AXIS`, `INVALID_SWEEP_VALUE`); no fallback `x` is substituted at execution time.
- JSON tree checks reject non-finite numbers, integers beyond `Number.MAX_SAFE_INTEGER`, sparse arrays, non-JSON values, cyclic references (`CYCLIC_REFERENCE`), and nesting deeper than 64 levels (`TOO_DEEP`). Once a structural error is found, normalization stops immediately and returns only the structural errors.
- Prototype safety (B03): normalized copies are built on `Object.create(null)` and every own key is defined as an own data property, so hostile keys (`__proto__`, `constructor`, `prototype`, `toString`, `hasOwnProperty`) are preserved without throwing or polluting `Object.prototype`. Dictionary lookups such as `BACKEND_PRECISIONS` use null-prototype copies and `Object.hasOwn()`.

The normalized recipe returned by validation contains the defaults filled in, plus a derived `sweepPointCount`.

### 3.2 Report structure fields

Allowed top-level keys: `experimentSchemaVersion`, `experimentId`, `status`, `recipe`, `recipeHash`, `resultHash`, `sweepPointCount`, `sampleCount`, `completedSamples`, `results`, `summary`, `warnings`, `errors`, `extensions`, `adaptive`, `manifest`, `generatedAt`, `elapsedMs`, `telemetry`.

`validateExperimentReportStructure(report)` (B01) checks only shape, types, and formats:

- `status` must be one of the seven statuses.
- `recipe` is required and is validated as a recipe; its `experimentId` must equal the report's `experimentId`.
- `recipeHash` and `resultHash` must be 64 lowercase hex characters or null. Both are required for `PASS` or `FAIL` reports.
- `completedSamples` must not exceed `sampleCount`.
- The smoke fixture cannot report `NOT_IMPLEMENTED`.
- `results` must be an array or object; `summary` and `telemetry` must be objects; `warnings` and `errors` must be arrays of strings.

The legacy name `validateExperimentReport(report)` remains as a wrapper around `validateExperimentReportStructure`. Structural validation alone does not prove that a report is genuine.

### 3.2.1 Report integrity (`verifyExperimentReportIntegrity`)

`verifyExperimentReportIntegrity(report)` (B01) runs structural validation first, then checks eight invariants:

1. `recipeHash` matches the canonical normalized recipe (without the derived `sweepPointCount`).
2. `resultHash` is present and matches the canonical scientific payload (`scientificHashPayload`, `hashSchemaVersion` 1).
3. `sampleCount === sweepPointCount * replicates`, and `sweepPointCount` matches the recipe sweep.
4. `completedSamples` equals the number of sample records (`results.length`).
5. Every sample identity is valid: `sweepIndex`, `replicateIndex`, `sampleIndex`, and `sweepIndexTuple` are validated non-bypassably (missing, `null`, non-array, wrong-length, non-integer, or out-of-range tuples fail structural validation (`validateExperimentReportStructure`) as well as integrity verification; an in-range `sweepIndexTuple` that is inconsistent with its `sweepIndex` passes structural validation and is caught by the integrity layer (`verifyExperimentReportIntegrity`)), `sampleIndex === sweepIndex * replicates + replicateIndex`, and no `sampleIndex` is duplicated.
6. `PASS` requires complete execution (`completedSamples === sampleCount > 0`, so a zero-sample `PASS` is rejected) and an implemented experiment (only `EXP-00-SMOKE` in this build).
7. Unimplemented (`NOT_IMPLEMENTED`) experiments are strictly constrained to status `NOT_IMPLEMENTED`, zero computed samples, and no fabricated summary metrics.
8. Experiment-specific verification is delegated to the registry-owned contract (`verifySample`, `verifySummary`, `sweepSchema`, `parameterSchema`, `metricSchema`). For `EXP-00-SMOKE`: expected sweep coordinates, derived sample seed (`deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)`), PRNG stream output `u`, kernel outputs (`y = x*x + 0.5*u`, residuals, harmonic), and summary statistics are reconstructed and checked; `PASS` requires a passing residual check. Validated normalized reports also pass round-trip revalidation cleanly.

The check is synchronous in Node and browsers. The CLI runs it in `experiment validate` and before `experiment export` (Section 10). Reproducibility is conditional on using the same implementation version (`experimentImplementationVersion`) and PRNG version (`prngVersion`) for deterministic completed computations. Hash integrity (`recipeHash`, `resultHash`) detects accidental corruption and inconsistent or forged payloads, but it is not cryptographic authenticity or a signature, because anyone can recompute both hashes.

### 3.3 Forward-compatibility slots

`extensions`, `adaptive`, and `manifest` are accepted and preserved on both recipes and reports for v1.5+ work (exact algebra, adaptive sweeps, resumable run manifests). Two behaviors apply in v1.4:
- `adaptive.enabled: true` is rejected with `ADAPTIVE_NOT_IMPLEMENTED` so a recipe cannot silently request adaptive execution that does not exist.
- Inactive `extensions` interaction with hashes and seeds: on a recipe, `recipe.extensions` is preserved in the canonical normalized recipe, so changing `recipe.extensions` changes `recipeHash`, which changes every derived sample seed (`deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)`), PRNG output, and `resultHash`. On a report, top-level `report.extensions` is excluded from `SCIENTIFIC_HASH_FIELDS` (it is in `NON_SCIENTIFIC_TOP_LEVEL_KEYS`) and does not affect `resultHash`.

## 4. Deterministic PRNG (`prng.js`)

- `createPrng(seed, stream)` builds a PCG-XSH-RR 32 (PCG32) generator. Seeds may be non-negative safe integers, bigints, or up to 16 hex characters. 64-bit arithmetic uses BigInt masked to 64 bits, so the stream is bit-identical in Node and browsers.
- Methods: `nextUint32()`, `nextFloat()` (uniform in [0, 1), `nextUint32() / 2^32`), `nextInt(bound)`, and `state()` (internal 64-bit state as 16 hex chars).
- `nextInt(bound)` returns an unbiased integer in [0, bound) by rejection sampling: values below `2^32 % bound` are discarded, which removes modulo bias. `bound` must be an integer in [1, 2^32].
- `deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)` returns a 16-char hex 64-bit seed. It hashes the domain-separated message `fractals-exp-sample-v1|recipe=<recipeHash>|sweep=<indices joined by comma>|rep=<replicateIndex>` with SHA-256, then mixes the first 64 digest bits through one SplitMix64 step.
- Because the seed depends only on the recipe hash, the sweep index tuple, and the replicate index, samples are identical regardless of evaluation order, chunking, or worker assignment. This is what makes reordered and browser/CLI runs comparable.

## 5. Provenance and hashes (`provenance.js`)

### 5.1 Canonical JSON

`canonicalJson(value)` serializes with recursively sorted object keys and no whitespace. Undefined object properties are omitted, as `JSON.stringify` does. It throws on NaN, Infinity, bigint, function, symbol, an undefined root, sparse array holes, and non-plain objects such as Date or Map. It also throws on cyclic references and on nesting deeper than `CANONICAL_MAX_DEPTH` (256) levels. `sha256Hex(input)` is a synchronous pure-JS SHA-256 over UTF-8 bytes, identical in Node and browsers on any origin (no WebCrypto secure-context requirement).

### 5.2 `recipeHash`

`recipeHash = sha256Hex(canonicalJson(normalized recipe without sweepPointCount))`.

The runner hashes the normalized recipe (defaults filled in) and drops the derived `sweepPointCount`. Consequence: hashing the recipe file as written gives a different value if the file omits defaulted fields. For the default smoke recipe, the file as written hashes to `c2e24a0b4d36494d2744a96ecf61b2e46b66b4e129e836a27272926da6bea569`, while the stored `recipeHash` is `4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889`, computed from this canonical string (defaults for `budget` filled in):

```text
{"backend":"cpu-f64","budget":{"maxReplicates":1000,"maxSamples":1000000,"maxSweepPoints":10000,"maxWallMs":30000},"experimentId":"EXP-00-SMOKE","experimentSchemaVersion":1,"parameters":{"residualAtol":1e-12,"residualRtol":0},"precision":"float64","replicates":4,"seed":12345,"sweep":[{"name":"x","values":[0,0.25,0.5,0.75,1]}]}
```

To recompute a `recipeHash`, hash the `recipe` object stored inside the report, which is already normalized.

### 5.3 Deterministic `resultHash` (versioned scientific payload)

Since H1 (B02), `resultHash = sha256Hex(canonicalJson(scientificHashPayload(report)))`. The report is never mutated. `scientificHashPayload(report)` builds an explicit, versioned payload on a null-prototype object:

`{ hashSchemaVersion, experimentSchemaVersion, experimentId, recipeHash, status, sweepPointCount, sampleCount, completedSamples, results, summary }`

with `HASH_SCHEMA_VERSION` = 1 (`hashSchemaVersion: 1`). Missing scientific fields are represented as `null`. `results` and `summary` are copied verbatim: nested content is never key-stripped.

Top-level keys excluded from the payload (`NON_SCIENTIFIC_TOP_LEVEL_KEYS`): `recipe` (bound separately through `recipeHash`), `resultHash`, `warnings`, `errors`, `extensions`, `adaptive`, `manifest`, `generatedAt`, `elapsedMs`, `telemetry`. These are excluded only at the top level of the report. A nested scientific property named `gpu`, `device`, `timestamp`, or `durationMs` inside `results` or `summary` is scientific content and changes `resultHash`. This replaces the pre-hardening recursive `stripVolatile()` behavior. `VOLATILE_RESULT_KEYS` is still exported for compatibility only and is not used to compute the hash.

So top-level wall-clock times, elapsed timings, telemetry, and the manifest stay in the raw report but never affect the hash. Changing only top-level runtime metadata leaves `resultHash` unchanged. Two runs of the same recipe on the same engine produce the same `resultHash` even though `generatedAt` and `elapsedMs` differ.

### 5.4 Run manifest and authoritative provenance (B10)

`createRunManifest(meta)` builds a separate volatile provenance object with `manifestVersion` 1 and the keys `runId`, `startedAt`, `finishedAt`, `elapsedMs`, `engine`, `engineVersion`, `experimentImplementationVersion`, `commit`, `dirty`, `build`, `assetVersion`, `releaseStatus`, `backend`, `precision`, `executionMode`, `prngVersion`, `hashSchemaVersion`, `userAgent`, `device`, `cancelled`, `annotations`, `notes`, plus optional `extensions`. Unknown keys are rejected. `executionMode` is `worker`, `inline`, `cli`, or null; `dirty` is a boolean or null. The runner stores it as `report.manifest`.

Authoritative execution facts are filled by the engine, not by the caller:

| Field | Source |
|---|---|
| `engine`, `engineVersion` | `fractals-experiments`, `runner-1` |
| `experimentImplementationVersion` | Registry `implementationVersion` (`1.0.0` for the smoke fixture, `0.0.0-not-implemented` for research experiments) |
| `backend`, `precision` | The normalized recipe |
| `executionMode` | `cli` for CLI runs, `worker` inside the Web Worker, `inline` for the browser inline fallback |
| `prngVersion` | `splitmix64-pcg32-v1` |
| `hashSchemaVersion` | 1 |
| `commit`, `dirty`, `assetVersion`, `releaseStatus`, `build` | CLI: full `git rev-parse HEAD`, `git status --porcelain` dirty flag, and `assetVersion`, `releaseStatus`, `version` from `site/build-meta.json`. Browser: `/build-meta.json` fetched once and cached in memory (`commit`, `assetVersion`, `releaseStatus`, `version` as `build`); `dirty` stays null |
| `cancelled` | True when the report status is `INCOMPLETE` |

Caller annotations go in `manifest.annotations` and never overwrite authoritative facts. A committed `site/build-meta.json` carries `commit: "stamped-at-deploy"`, so browser reports from an unstamped local checkout record that placeholder; deployed builds carry the stamped git SHA. The manifest example below was captured during v1.4 development against a v1.3.1 preview build. Its build identifiers are historical examples and do not describe the current deployment.

Verified manifest of the default smoke CLI run (timestamps and `elapsedMs` vary; `dirty` was `true` because the docs files were being edited in the working tree):

```json
{
  "manifestVersion": 1,
  "runId": null,
  "engine": "fractals-experiments",
  "engineVersion": "runner-1",
  "experimentImplementationVersion": "1.0.0",
  "commit": "c8da2dbff8e356919fab18c920723309969c3d2b",
  "dirty": true,
  "build": "1.3.1",
  "assetVersion": "v53",
  "releaseStatus": "preview",
  "backend": "cpu-f64",
  "precision": "float64",
  "executionMode": "cli",
  "prngVersion": "splitmix64-pcg32-v1",
  "hashSchemaVersion": 1,
  "userAgent": "Node.js/24",
  "device": null,
  "cancelled": false,
  "annotations": null,
  "notes": null
}
```

When a Worker run is cancelled, the client rebuilds the `INCOMPLETE` report with the original run's provenance options, so the cancelled report keeps the same build provenance (Section 8).

## 6. Statistics (`stats.js`)

Missing or non-finite input is reported explicitly (null fields plus `nonFiniteCount`), never replaced by fabricated values.

- `welfordSummary(values)`: online mean and variance. Returns `count`, `totalCount`, `nonFiniteCount`, `mean`, `sampleVariance` (n - 1), `populationVariance` (n), `sampleStd`, `min`, `max`, `ok`. Empty input or any non-finite value gives null statistics. Since H1 (B08) the values are scaled by the largest magnitude before accumulation and rescaled at the end, so extreme finite inputs near +/- `Number.MAX_VALUE` do not overflow; a statistic that is still not representable is `null` with `ok: false`. The scaled path can change the last bits of a result compared with the unscaled P1 computation.
- `kahanSumValues(values)`: Kahan-Babuska-Neumaier (KBN) compensated sum in `sum`, plus the classic Kahan sum from `numerical.js` in `kahanSum`. On the cancellation fixture `[1e16, 1, -1e16, 1]`, KBN returns 2 while classic Kahan returns 1. Classic Kahan drops the compensation term when a later addend is larger than the running sum; the Neumaier variant handles that case. Both values are reported so results can be cross-checked against existing modules. Verified: `kahanSumValues([1e16, 1, -1e16, 1])` gives `sum` 2 and `kahanSum` 1.
- `quantileR7(values, p)`: Hyndman-Fan type 7 quantile with linear interpolation, `h = (n - 1) * p`. Does not mutate the input. Since H1 it interpolates with the convex combination `a * (1 - frac) + b * frac` for opposite-signed endpoints, so large opposite-signed endpoints such as [`-Number.MAX_VALUE`, `Number.MAX_VALUE`] never overflow; an unrepresentable quantile is `null` with `ok: false`.
- `wilsonInterval(successes, n, z)`: Wilson score interval for binomial data; default `z` is 1.959963984540054. Endpoints are clamped to [0, 1], with `low = 0` when successes is 0 and `high = 1` when successes equals n. Since H1 a finite `z` whose square overflows returns `ok: false` with null endpoints instead of `ok: true`. Use only for justified independent Bernoulli trials.
- `zeroFailureUpperBound(n, alpha)`: exact one-sided upper bound `1 - alpha^(1/n)` on a failure probability after n trials with zero failures; default `alpha` 0.05. `ruleOfThree` returns `-ln(alpha) / n`, about 3/n. Since H1 the bound is evaluated as `-Math.expm1(Math.log(alpha) / n)`, which stays accurate when `alpha^(1/n)` rounds to 1. Verified for n = 1000: `bound` 0.002991249545095296 and `ruleOfThree` 0.0029957322735539907. Zero observed failures never means zero true probability.
- `compareResiduals(actual, reference, { atol, rtol })`: componentwise pass when `|actual - ref| <= atol + rtol * |ref|` for every component. Defaults `atol` 1e-9, `rtol` 1e-6. Returns `pass`, `count`, `failedCount`, `nonFiniteCount`, `maxAbsError`, `maxNormalizedRatio`, `maxNormalizedRatioDefined`, and `failedIndices`. Non-finite components count as failures. Since H1 (B08) each component is compared in scaled form (divided by a scale of at least `max(|actual|, |reference|, atol)`), so extreme magnitudes never overflow. Verified: `compareResiduals(Number.MAX_VALUE, -Number.MAX_VALUE, { atol: 0, rtol: 1.5 })` returns `pass: false`, `failedCount` 1, `maxNormalizedRatio` 1.3333333333333333, and `maxAbsError: null` (the difference is not representable). When a ratio is undefined (zero tolerance with nonzero error) it is `null` and `maxNormalizedRatioDefined` is false. No stats helper returns `ok: true` with a non-finite output.

## 7. Runner (`runner.js`)

Pipeline: validate recipe, budget preflight, memory and workload preflight (`preflightExperimentWorkload`), lazy deterministic Cartesian sweep indexing (last axis varies fastest), per-sample kernel with domain-separated seeds, time-bounded cooperative slicing, canonical-order assembly, summary statistics, and a structurally validated report with `recipeHash`, `resultHash`, and a separate authoritative run manifest.

`runExperiment(recipeInput, options)` returns a Promise of a schema-valid report. Options: `signal` (AbortSignal), `onProgress`, `chunkSize` (maximum samples per cooperative slice, default 256), `sliceBudgetMs` (time budget per slice, default 12), `maxEstimatedMemoryBytes` (preflight memory ceiling), `sampleOrder` (a permutation of sample indices, for testing only; it never changes results), `executionMode` (`worker`, `inline`, or `cli`), `runtimeProvenance` (authoritative build or git facts), `annotations` (caller annotations, stored separately), `manifest` (extra manifest metadata such as `runId` or `notes`), and `throwOnInvalidRecipe` (default true; false returns `{ ok: false, errors }`).

### 7.0 Sweep indexing and workload preflight (B04)

- `createSweepIndexer(sweep)` builds a lazy O(axes) Cartesian indexer: `at(sweepIndex)` returns the index tuple and axis values for one sweep point on demand, with the last axis varying fastest. `iterateSweep(sweep)` yields points lazily, and `expandSweep(sweep)` materializes all points only when a caller asks for them. The runner no longer allocates the full Cartesian product array up front.
- `preflightExperimentWorkload(recipe, exp, options)` runs before sample slots are allocated. It calls the entry's `estimateWorkload(recipe)` hook when present (default estimate: `sweepPointCount * replicates` samples at 512 estimated bytes per sample) and rejects the run with `WORKLOAD_BUDGET_EXCEEDED` when the hook reports `ok: false`, or with `MEMORY_BUDGET_EXCEEDED` when the estimated footprint exceeds the ceiling. Default ceilings (`DEFAULT_MAX_ESTIMATED_MEMORY_BYTES`): 64 MiB in the browser (window or Worker scope) and 128 MiB in Node.

Behavior by experiment:

- `EXP-00-SMOKE`: computes samples. Each sample records `sampleIndex`, `sweepIndex`, `sweepIndexTuple`, `replicateIndex`, `seed`, `x`, `u`, `harmonic` (`1 / (k + 1)` with `k = sweepIndex + replicateIndex`), `y`, `latticeResidual` (`y - x * x`), `harmonicResidual`, and `replicates`. The summary holds `count`, `mean`, `sampleVariance`, `sampleStd`, `min`, `max`, `sum` (KBN), `kahanSum` (classic), `q25`, `median`, `q75`, and `residualCheck` (lattice residual compared with `0.5 * u`; tolerances from `parameters.residualAtol` and `parameters.residualRtol`, defaults 1e-12 and 0). Status is `PASS` when the residual check passes, otherwise `FAIL`.
- `EXP-01-001` .. `EXP-14-001`: returns `NOT_IMPLEMENTED` with zero completed samples, the warning `<id> is registered but not implemented in this build; no samples were computed.`, and `summary: { implemented: false, plannedPacket: <registry value> }`. The recipe must be valid for that entry, so it cannot carry the smoke-only parameters `residualAtol` or `residualRtol`; the entry default recipe from `createDefaultRecipe(id)` is always valid.
- A backend other than `cpu-f64` on the smoke fixture returns `UNSUPPORTED`.

The default smoke recipe shared by the CLI, drawer, `/research`, and tests is `DEFAULT_SMOKE_RECIPE`; `getDefaultSmokeRecipe()` returns a mutable copy (shown in Section 10.3).

### 7.1 Cancellation, slicing, and deadlines (B05)

Since H2 the runner no longer uses fixed 256-sample-only chunking. Each cooperative slice processes at most `chunkSize` samples and stops early once `sliceBudgetMs` (about 12 ms by default) has elapsed; the runner then yields with `setTimeout(0)` so cancellation stays responsive. Inside a slice, `signal.aborted` and the wall-clock deadline `runDeadline = start + budget.maxWallMs` are checked every 16 samples.

Abort and deadline are checked at three points: before execution starts, during execution (inside slices and after each yield), and again before the final status is assigned. A final slice that finishes after `maxWallMs`, or after an abort, therefore cannot return `PASS`.

A cancelled run returns a schema-valid report with status `INCOMPLETE`, the partial samples computed so far (in canonical order), and a warning such as `run cancelled after <n> of <total> samples`. Exceeding `budget.maxWallMs` also returns `INCOMPLETE` with the warning `wall-clock budget maxWallMs <limit> exceeded after <n> of <total> samples`. A cancelled or timed-out run is never `PASS`. The partial count depends on machine speed and slice timing.

## 8. Worker client (`worker.js`)

`createExperimentWorkerClient(options)` wraps a module Worker. Options: `workerUrl`, `fallbackInline` (default true), and `workerFactory`.

- Run-ID guard: each run gets a monotonically increasing runId. Messages whose runId is not the active one are ignored and counted in `staleMessageCount`.
- Starting a new run cancels the active one.
- `dispose()` cancels any active run and terminates the worker, so no worker leaks.
- Settle-once records (B06): every run gets its own completion record that settles its Promise exactly once. Superseding an inline run aborts the old run and detaches it from `active`, so the old run settles its own Promise cleanly with its `INCOMPLETE` report while only the current generation updates progress and UI state; `Promise.allSettled` over both runs resolves both.
- Abort listeners are removed when a record settles, regardless of which generation is active.
- `postMessage()` of a run request is guarded: a synchronous structured-clone exception settles that run's Promise with a rejection instead of throwing into the caller. Inside the worker, a result that cannot be serialized is reported as an `error` message.

Cancellation semantics differ by mode:

| Mode | What cancel does | Partial samples in the `INCOMPLETE` report |
|---|---|---|
| Worker mode (browser) | Posts `cancel`, then immediately calls `worker.terminate()` for a synchronous stop | None: the terminated worker cannot return its partial samples, so the client builds an `INCOMPLETE` report with `results: []`, `completedSamples: 0`, and the warning `run cancelled; worker terminated`; `manifest.cancelled` is true and `resultHash` is recomputed. The original run's provenance options are reused, so the cancelled report keeps its authoritative provenance (`commit`, `assetVersion`, `executionMode`, and so on) |
| Direct runner or inline fallback (Node, or Worker unavailable) | Aborts the run's own AbortController; the runner stops cooperatively at its next in-slice check or slice boundary | Preserved: the runner returns the partial samples computed so far |

The `[ experiment ]` drawer and `/research` use the worker client, so in a browser with Worker support a cancelled run shows zero partial samples. The CLI runs the runner directly. A cancelled `NOT_IMPLEMENTED` or `UNSUPPORTED` run keeps that status.

## 9. Exports (`export.js`)

Each exporter calls `validateExperimentReport`, which is structural validation only. Integrity verification is enforced by the callers: the CLI runs `verifyExperimentReportIntegrity` before `experiment export`, and browser downloads export only reports produced by the engine in that session.

- `exportReportJson(report)`: validates the report, rejects NaN, Infinity, bigint, circular references, and other non-JSON values (`NonFiniteExportError`), and returns pretty 2-space JSON with a trailing newline.
- `exportReportCsv(report)`: RFC 4180 CSV with manifest header lines (`# experimentId`, `# status`, `# recipeHash`, `# resultHash`, `# completedSamples`, `# sampleCount`) preserved even on 0-row interrupted reports, followed by columns `experimentId`, `status`, `recipeHash`, `resultHash`, leading index columns, and remaining sample keys in first-seen order. Records end with CRLF. Leading sample columns, when present, are `sampleIndex`, `sweepIndex`, `replicateIndex`, and `sweepIndexTuple`, in that order. Object and array values are serialized as JSON before CSV escaping. Fields containing a double quote, comma, CR, or LF are enclosed in double quotes, with embedded double quotes doubled.
- `exportReportLatex(report, { maxRows })`: single-pass output with a compact wrapped summary table (`p{0.42\linewidth}p{0.50\linewidth}`, summarizing large arrays compactly instead of emitting multi-kilobyte single-cell JSON blobs), a per-sample table, and PGFPlots coordinates of a measured quantity (excluding swept input axes when picking the default y-metric, plotting against a 1D numeric swept axis when present or sample index otherwise, with wrapped coordinate lines). Text is escaped exactly once with `escapeLatex` from `citation-export.js`. Timing fields go through P29 sub-resolution censoring. Timing values below the applicable frame-clock resolution are rendered as `\textless{} timer res` and excluded from PGFPlots coordinates. LaTeX comments report censored timing values and omitted coordinates when applicable. Null or missing table cells render as `--`.
- BibTeX: `export.js` does not implement a BibTeX export in P1. Citation metadata lives in `CITATION.cff`.

## 10. CLI

The experiment subcommands are additive. Existing commands (`list`, `run`, `recipe`, `sweep`, `verify`) are unchanged, and the existing EPIPE handling on stdout is kept: piping into a closed pipe exits 0 (verified with `experiments list | head -c 50`).

```text
node cli/fractals-cli.mjs experiments list [--include-smoke]
node cli/fractals-cli.mjs experiments describe <id>
node cli/fractals-cli.mjs experiment run --recipe <file> [--out <file>]
node cli/fractals-cli.mjs experiment validate <report.json>
node cli/fractals-cli.mjs experiment export <report.json> --format csv|tex [--out <file>]
```

Exit codes: 0 on success; 1 on invalid input (invalid recipe, structurally invalid, tampered, or inconsistent report, unknown experiment ID); 2 on usage errors and unreadable files (missing argument, missing recipe file, unsupported export format). Diagnostics go to stderr.

Integrity (B01): both `experiment validate` and `experiment export` run `verifyExperimentReportIntegrity` (the eight invariants in Section 3.2.1), so a report that fails integrity is never exported. `validateExperimentReportStructure` is used only to choose the diagnostic prefix.

### 10.1 `experiments list`

Prints the 14 research experiments as JSON. `--include-smoke` appends `EXP-00-SMOKE`. Verified condensed output of `experiments list --include-smoke` (one line per experiment: id, entry, slug, scopeTag, status, plannedPacket, backends):

```text
EXP-01-001 01 twin-spiral-kleinian-column limit-set-geometry IMPLEMENTED P4 ["cpu-f64"] (planned: ["cpu-mpmath"])
EXP-02-001 02 henon-atanh-bifolium-totem orbit-dynamics IMPLEMENTED P4 ["cpu-f64"]
EXP-03-001 03 mandelbox-cathedral escape-time-distance IMPLEMENTED P2 ["cpu-f64"] (planned: ["webgl2-f32"])
EXP-04-001 04 quaternion-julia-4d escape-time-distance IMPLEMENTED P2 ["cpu-f64"] (planned: ["webgl2-f32"])
EXP-05-001 05 apollonian-crystal-tunnel sphere-inversion-geometry IMPLEMENTED P4 ["cpu-f64"] (planned: ["cpu-mpmath"])
EXP-06-001 06 hyperbolic-modular-honeycomb modular-group-geometry IMPLEMENTED P4 ["cpu-f64"] (planned: ["cpu-exact"])
EXP-07-001 07 lwe-lattice-horizon lattice-decoding IMPLEMENTED P2 ["cpu-exact","cpu-f64"]
EXP-08-001 08 delay-differential-silk-attractor delay-embedding-dynamics IMPLEMENTED P4 ["cpu-f64"]
EXP-09-001 09 supersingular-isogeny-expander isogeny-graph IMPLEMENTED P3 ["cpu-exact","cpu-f64"]
EXP-10-001 10 fricke-vogt-quasicrystal-cavity trace-map-surface IMPLEMENTED P2 ["cpu-f64"] (planned: ["cpu-mpmath"])
EXP-11-001 11 hqc-syndrome-decoding syndrome-decoding IMPLEMENTED P3 ["cpu-exact"]
EXP-12-001 12 fri-polynomial-folding polynomial-folding IMPLEMENTED P2 ["cpu-exact"]
EXP-13-001 13 genus2-richelot-humbert genus2-isogeny-graph IMPLEMENTED P3 ["cpu-exact","cpu-f64"]
EXP-14-001 14 multivariate-quadric-trapdoor multivariate-quadric IMPLEMENTED P3 ["cpu-exact","cpu-f64"]
EXP-00-SMOKE null null engine-smoke PASS P1 ["cpu-f64"]
```

### 10.2 `experiments describe <id>`

Prints one registry record as JSON, including the entry's `defaultRecipe` (and `definition` for the smoke fixture). Verified:

```bash
node cli/fractals-cli.mjs experiments describe EXP-09-001
```

```json
{
  "id": "EXP-09-001",
  "entryNumber": "09",
  "entryId": "supersingular-isogeny-expander",
  "slug": "supersingular-isogeny-expander",
  "title": "Supersingular Isogeny Expander",
  "entryUrl": "/supersingular-isogeny-expander",
  "scopeTag": "isogeny-graph",
  "backends": [
    "cpu-exact",
    "cpu-f64"
  ],
  "defaultBudget": {
    "maxSweepPoints": 10000,
    "maxSamples": 1000000,
    "maxReplicates": 1000,
    "maxWallMs": 120000
  },
  "status": "IMPLEMENTED",
  "isSmokeFixture": false,
  "extensions": {
    "plannedPacket": "P3"
  },
  "defaultRecipe": {
    "experimentSchemaVersion": 1,
    "experimentId": "EXP-09-001",
    "backend": "cpu-exact",
    "precision": "exact",
    "seed": 12345,
    "replicates": 4,
    "sweep": [
      { "name": "prime", "values": [47, 83, 131] },
      { "name": "walkSteps", "values": [2, 4, 8] }
    ],
    "parameters": {
      "startMode": "uniform",
      "tvThreshold": 0.15,
      "empiricalWalks": 64
    },
    "budget": {
      "maxSweepPoints": 10000,
      "maxSamples": 1000000,
      "maxReplicates": 1000,
      "maxWallMs": 120000
    }
  }
}
```

An unknown ID prints `unknown experiment <id>` to stderr and exits 1.

### 10.3 `experiment run --recipe <file> [--out <file>]`

Validates the recipe, runs it, and writes the JSON report to stdout or to `--out`. Save this default smoke recipe as `smoke-recipe.json`:

```json
{
  "experimentSchemaVersion": 1,
  "experimentId": "EXP-00-SMOKE",
  "backend": "cpu-f64",
  "precision": "float64",
  "seed": 12345,
  "replicates": 4,
  "sweep": [
    {
      "name": "x",
      "values": [
        0,
        0.25,
        0.5,
        0.75,
        1
      ]
    }
  ],
  "parameters": {
    "residualAtol": 1e-12,
    "residualRtol": 0
  }
}
```

```bash
node cli/fractals-cli.mjs experiment run --recipe smoke-recipe.json --out smoke-report.json
```

Verified result: exit 0. The report has `status` `PASS`, `sweepPointCount` 5, `sampleCount` 20, `completedSamples` 20, and:

```text
recipeHash  4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889
resultHash  698f5a1c61cf0a0b9667abd16477a03dbe6d174e4b8f573d0c7700d0667fa311
```

Verified summary of that run:

```json
{
  "count": 20,
  "mean": 0.6089757035544608,
  "sampleVariance": 0.14287983929398315,
  "sampleStd": 0.3779944963805467,
  "min": 0.11424854246433824,
  "max": 1.238506814930588,
  "sum": 12.179514071089216,
  "kahanSum": 12.179514071089216,
  "q25": 0.3064775056845974,
  "median": 0.46533978322986513,
  "q75": 0.9582166552136187,
  "residualCheck": {
    "pass": true,
    "count": 20,
    "failedCount": 0,
    "maxAbsError": 0,
    "atol": 1e-12,
    "rtol": 0
  }
}
```

These are smoke-fixture engine values, not research measurements. `generatedAt`, `elapsedMs`, and the manifest timestamps change between runs; the hashes do not. The `resultHash` differs from the pre-hardening value `dc7d3a1e...` because the hash now covers the versioned scientific payload with `hashSchemaVersion: 1`.

Running the first implemented research experiment (`EXP-07-001`, Entry 07 LWE Lattice Horizon) executes the exact BigInt rational (`cpu-exact`) and paired Float64 (`cpu-f64`) lattice decoding engine on the reviewed reference recipe (`work/fixtures/exp07-reference-recipe.json`, 48 samples):

```bash
node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp07-reference-recipe.json --out exp07-report.json
node cli/fractals-cli.mjs experiment validate exp07-report.json
node cli/fractals-cli.mjs experiment export exp07-report.json --format json --out exp07-export.json
node cli/fractals-cli.mjs experiment export exp07-report.json --format csv --out exp07-export.csv
node cli/fractals-cli.mjs experiment export exp07-report.json --format tex --out exp07-export.tex
python3 work/test_exp07_cross_check.py
```

Verified: exit 0, `status` `PASS`, `completedSamples` 48, `recipeHash` `fcdfd6af9c756b79145a749eb22280ce2cc52bc31574a033ee254c9a34c2f109`, `resultHash` `34a2e782dc022437036c96e4e2cd6aa3452f22f47a57d6be7743ee0778b1746a`, matching the browser Web Worker run in Entry 07's `[ experiment ]` drawer and on `/research` bit-for-bit. Scope honesty: `EXP-07-001` studies low-dimensional controlled integer lattice decoding (`d in 2..4`) and never claims to attack ML-KEM or infer production cryptographic security.

Running any of the 13 unimplemented research experiments (for example `EXP-08-001`, `EXP-11-001`, `EXP-12-001`) remains honest: exit 0, `status` `NOT_IMPLEMENTED`, `completedSamples` 0, summary `{"implemented": false, "plannedPacket": ...}`. Reusing the smoke recipe with only `experimentId` changed to an unimplemented experiment is rejected with `UNKNOWN_PARAMETER`.

Invalid recipes fail before any run. A smoke recipe with `"adaptive": {"enabled": true}` printed `invalid experiment recipe: [{"path":"$.adaptive.enabled","code":"ADAPTIVE_NOT_IMPLEMENTED",...}]` and exited 1. A smoke recipe with an extra `"bogus"` key printed `invalid experiment recipe: [{"path":"$.bogus","code":"UNKNOWN_KEY","message":"unknown key bogus"}]` and exited 1. A missing recipe file printed `cannot read recipe <path>: ENOENT` and exited 2.

### 10.4 `experiment validate <report.json>`

Runs `verifyExperimentReportIntegrity`: structural validation plus the eight integrity invariants (Section 3.2.1). Verified:

```bash
node cli/fractals-cli.mjs experiment validate smoke-report.json
```

```text
VALID  EXP-00-SMOKE  status PASS  recipeHash ok  resultHash ok  integrity ok
```

`EXP-07-001` (Packet P2, `IMPLEMENTED`) validates end-to-end with verified default reference hashes `recipeHash: fcdfd6af9c756b79145a749eb22280ce2cc52bc31574a033ee254c9a34c2f109` and `resultHash: 34a2e782dc022437036c96e4e2cd6aa3452f22f47a57d6be7743ee0778b1746a` (48 samples across 12 stratified cells, bit-exact CLI vs browser Web Worker parity); the remaining 13 unimplemented research IDs validate cleanly with `status NOT_IMPLEMENTED`.

Tampering is detected. After changing `summary.mean` in the smoke report to 0.5, validation printed `INVALID  integrity check failed [{"path":"$.resultHash","code":"RESULT_HASH_MISMATCH","message":"resultHash does not match the canonical scientific payload (expected 2739fe59ba017695de8065ea4d0ae1eeb5b908e039ff2db6bfaa43dfbb9c78f4)"},{"path":"$.summary.mean","code":"SUMMARY_INCONSISTENT","message":"summary mean does not match the sample records"}]` and exited 1. A forged `PASS` made by emptying `results` and setting `completedSamples` to 0 was rejected with `PASS_INCOMPLETE` (exit 1). Changing only top-level runtime metadata (`manifest.notes` and `generatedAt`) left the report valid, exit 0. A file that is not JSON printed `INVALID  report is not valid JSON` and exited 1.

### 10.5 `experiment export <report.json> --format csv|tex [--out <file>]`

Runs `verifyExperimentReportIntegrity` on the report, then writes CSV or LaTeX. A report that fails integrity is refused: exporting the tampered report above printed `INVALID  refusing to export: [...]` with the same errors as validation and exited 1. `--format json` is not accepted here (it printed `experiment export --format must be csv or tex` and exited 2); the JSON report is already produced by `experiment run`.

Verified first lines of `experiment export smoke-report.json --format csv` (CRLF line endings):

```text
experimentId,status,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple,seed,x,u,harmonic,y,latticeResidual,harmonicResidual,replicates
EXP-00-SMOKE,PASS,0,0,0,[0],c56a32ac9a2c9059,0,0.893250199733302,1,0.446625099866651,0.446625099866651,-0.553374900133349,4
```

Verified start of `experiment export smoke-report.json --format tex`:

```latex
% Experiment report EXP-00-SMOKE generated by fractals.desync.us experiments/export.js
% status: PASS
% recipeHash: 4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889
% resultHash: 698f5a1c61cf0a0b9667abd16477a03dbe6d174e4b8f573d0c7700d0667fa311
```

The LaTeX output continues with the summary table, the sample table, and a PGFPlots block `% PGFPlots coordinates: y by sample index`.

## 11. Browser surfaces

### 11.1 `/research` portal

- Directly routable at `/research` (also `/research.html`). No top navigation links point to it in P1; the page itself links out to the index, `/verify`, `/benchmarks`, `/labs`, and `/teach`.
- Lists the 14 registered research experiments as cards with their honest `NOT_IMPLEMENTED` badge, scope, planned backends, and a link to each entry.
- Smoke panel: `[ run smoke ]`, `[ cancel ]`, `[ download json ]`, `[ download csv ]`, a progress bar, a status badge, and the `resultHash`. The browser `resultHash` for the default smoke recipe must match the CLI result.
- Shows the build provenance stamp from `/build-meta.json` (same-origin fetch only). The same in-memory cached build metadata is attached to browser reports as authoritative provenance (`commit`, `assetVersion`, `releaseStatus`, `build`).
- Uses the Slate / Paper / Terminal document themes.

### 11.2 `[ experiment ]` viewer drawer

Mounted by `site/fractals/viewer-tools.js` in every viewer, next to `[ compare ]` when that row exists.

- The toggle button `[ experiment ]` carries `aria-expanded` (`false` when closed, `true` when open) and `aria-controls="experimentDrawer"`.
- Opening moves focus to the preset selector. `[ close ]` closes and returns focus to the toggle.
- Escape closes the open drawer only: the handler runs in the capture phase, calls `stopPropagation`, and returns focus to the toggle, so the app-level Escape handler (return to index) does not fire.
- Presets: `EXP-00-SMOKE` (default) and the current entry's registered research experiment, labeled with its `NOT_IMPLEMENTED` status. Each preset recipe comes from `createDefaultRecipe`, so research presets (including the `cpu-exact` entries 11 and 12) are valid recipes that return `NOT_IMPLEMENTED` with 0 completed samples.
- Buttons: `[ run ]`, `[ cancel ]`, `[ download json ]`, `[ download csv ]`, plus a progress bar, status badge (`role="status"`, `aria-live="polite"`), `resultHash`, and a detail line with completed / total samples and warnings.
- Runs execute in a module Web Worker through the worker client, so cancelling in the browser follows the worker termination semantics in Section 8.
- Touch: on coarse pointers or viewports up to 720 px wide, the toggle, drawer buttons, and preset select have `min-height` and `min-width` of 44 px.
- Reduced motion: under `prefers-reduced-motion: reduce`, the drawer transition is disabled.
- Independence: the drawer never reads or writes viewer uniforms, URL hash parameters, or recipe state, and never changes the Compare A/B snapshot. It only reads the URL path to label the current entry.
- Lifecycle: the worker client is disposed (terminating any worker) on the viewer's navigation AbortSignal, on `pagehide`, and on explicit unmount.

## 12. Storage, telemetry, and blocking guarantees

- Zero user-data storage: the experiment modules, drawer, and `/research` do not use cookies, `localStorage`, `sessionStorage`, IndexedDB, or analytics for user data. A source search of `site/fractals/experiments/` and `site/research.js` finds those names only in comments stating they are not used. Static site assets are cached by the browser-managed Cache Storage API in `site/sw.js` for offline classroom use.
- Zero telemetry: no experiment data leaves the device. Exports are local Blob downloads.
- Non-blocking: browser runs execute in a Web Worker. If Worker construction fails, the inline fallback yields between time-bounded slices, so cancellation stays responsive.
- Offline: `site/sw.js` precaches `/research`, `/research.html`, `research.js`, `research.css`, and all nine experiment modules for the zero-telemetry offline classroom mode.

## 12. Separated Verification Claims and Shared Formatting (`format.js`)

Both `/research` (`site/research.js`) and the viewer drawer (`site/fractals/experiments/drawer.js`) read registry counts, descriptions, unit of analysis, limitations, and verification metadata from `site/fractals/experiments/registry.js` and render summaries through `site/fractals/experiments/format.js`. Verification claims are separated into five explicit dimensions:

1. **Runtime parity**: Node CLI == Chromium == WebKit bit-for-bit on `recipeHash` and `resultHash` across all 15 recipes (14 research + 1 smoke).
2. **Independent Python reference**: Separate Python cross-checks (`work/test_exp01_cross_check.py` .. `work/test_exp14_cross_check.py`) recompute metrics, summaries, and invariants independently.
3. **Lean theorem scope**: Formal Lean 4 proofs in `lean/` cover exact algebraic identities for selected cryptographic entries only (plus SageMath cross-checks for 09 and 13); numerical geometry and dynamics studies do not claim Lean theorems.
4. **Local reproduction**: Published reference fixtures (`work/fixtures/exp01..14-reference-recipe.json`, aligned 14/14 with `createDefaultRecipe(id)`) run deterministically in a background Web Worker or Node CLI with zero telemetry.
5. **Archived evidence**: Published reference fixtures and SHA-256 hashes documented in `docs/EXPERIMENT-METHODS.md`.

## 13. Offline Classroom Bundle (`serve.py`)

`work/build_offline_bundle.py` packages `site/` together with a stdlib-only `serve.py` that resolves clean routes (`/teach` -> `/teach.html`, `/research` -> `/research.html`, all 18 viewer slugs, and directory indexes). Every entry in `site/sw.js` `PRECACHE` maps directly to an actual static file in `site/` (verified by `work/test_offline_bundle_serve.py` and `python3 work/build_offline_bundle.py --check`).
