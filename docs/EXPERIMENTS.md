# v1.4 Experiment Engine and CLI Reference

Reference for the shared experiment engine added in v1.4 Packet P1 (passes P1a, P1b, and P1c) on branch `v1.4-instrumentation`. It describes only what the code at commit `a417094` actually does.

Companion document: [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md) (method cards, evidence manifest, reference dataset rules, and the index of the 14 planned research experiments).

Status summary:

- The engine runs exactly one experiment: the deterministic smoke fixture `EXP-00-SMOKE`. It verifies the engine only and is never listed as a research result.
- The 14 research experiments `EXP-01-001` .. `EXP-14-001` are registered with status `NOT_IMPLEMENTED`. Running any of them returns an honest `NOT_IMPLEMENTED` report with zero samples. None of them has results.
- No measured research data appears in this document. Every command output and hash below was produced by running the command in a clean checkout of `a417094`.

All text is plain ASCII.

## 1. Module map

All engine modules are pure ES modules with bare relative imports. They run unchanged in Node, the browser main thread, and a module Web Worker.

| Module | Role |
|---|---|
| `site/fractals/experiments/registry.js` | Experiment IDs, statuses, scope tags, backends, default budgets, smoke fixture |
| `site/fractals/experiments/schema.js` | Strict recipe and report validation (`experimentSchemaVersion` 1) |
| `site/fractals/experiments/prng.js` | Portable deterministic PRNG and domain-separated per-sample seeds |
| `site/fractals/experiments/provenance.js` | Canonical JSON, pure-JS SHA-256, `recipeHash`, deterministic `resultHash`, run manifest |
| `site/fractals/experiments/stats.js` | Welford summary, Kahan-Babuska-Neumaier sum, R-7 quantiles, Wilson interval, zero-failure bound, tolerance comparator |
| `site/fractals/experiments/runner.js` | Headless batch runner: preflight, sweep expansion, sampling, summary, report |
| `site/fractals/experiments/worker.js` | Module Worker entrypoint and main-thread client with run-ID guard and cancellation |
| `site/fractals/experiments/export.js` | JSON, RFC 4180 CSV, and LaTeX / PGFPlots exporters |
| `site/fractals/experiments/drawer.js` | Collapsible `[ experiment ]` viewer drawer |
| `site/research.html`, `site/research.js`, `site/research.css` | Directly routable `/research` portal scaffold |
| `cli/fractals-cli.mjs` | Additive `experiments` and `experiment` subcommands |

Shared dependencies reused by the engine: `site/fractals/registry.js` (directory entries), `site/fractals/numerical.js` (`kahanSum`), `site/fractals/citation-export.js` (`escapeLatex`), and `site/fractals/benchmarks.js` (P29 sub-resolution timing censoring).

Tests: `work/test_experiment_core.mjs` (P1a), `work/test_experiment_runner.mjs` (P1b), and `work/test_experiment_browser.py` (P1c).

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
| `extensions.plannedPacket` | `P2` for `EXP-09-001`, `P5` for `EXP-07-001`, `later` for the other twelve |

Note: the `plannedPacket` values stored in `registry.js` do not match the packet table in Section 1.2 of the v1.4 implementation plan (which places 07, 12, 10, 03, and 04 in P2; 09, 13, 11, and 14 in P3; and 01, 02, 05, 06, and 08 in P4). This document reports the registry values as they are. See [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md) for both mappings side by side.

The smoke fixture `EXP-00-SMOKE`:

- `isSmokeFixture: true`, registry `status: "PASS"` (meaning the fixture is available), `extensions.plannedPacket: "P1"`.
- `backends: ["cpu-f64"]`, default budget as above except `maxWallMs` 30000.
- `definition.formula`: `y = x * x + 0.5 * u, u = nextFloat() from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)`, `definition.defaultSeed`: 12345.

Functions: `listResearchExperiments()` (14 records), `listAllExperiments({ includeSmoke })` (adds the smoke fixture when requested), and `getExperimentById(id)`.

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
| `parameters` | Object (free-form JSON) | `{}` |
| `budget` | Object with any of `maxSweepPoints`, `maxSamples`, `maxReplicates`, `maxWallMs` (positive integers within hard limits) | Experiment default budget |
| `extensions` | Optional object, reserved for v1.5+ | Absent |
| `adaptive` | Optional object with keys `enabled` (boolean), `strategy` (string), `maxRefinements` (integer 0 .. 1000000), `tolerance` (finite number >= 0); reserved for v1.5+ adaptive sweeps | Absent |
| `manifest` | Optional object, reserved for v1.5+ resumable run manifests | Absent |

Backend / precision compatibility (`BACKEND_PRECISIONS`): `cpu-f64` accepts `float64`; `cpu-f32` and `webgl2-f32` accept `float32`; `cpu-exact` accepts `exact`; `cpu-mpmath` accepts `mpmath` or `float64`.

Hard limits (`HARD_LIMITS`): 16 sweep axes, 1000000 sweep points, 100000 replicates, 1000000000 samples, 3600000 ms wall time, seed at most 4294967295.

Budget checks during validation:

- The Cartesian product of all axis lengths (`sweepPointCount`) must not exceed `budget.maxSweepPoints` (`SWEEP_BUDGET_EXCEEDED`).
- `sweepPointCount * replicates` must not exceed `budget.maxSamples` (`SAMPLE_BUDGET_EXCEEDED`).
- JSON tree checks reject non-finite numbers, integers beyond `Number.MAX_SAFE_INTEGER`, sparse arrays, non-JSON values, and nesting deeper than 64 levels.

The normalized recipe returned by validation contains the defaults filled in, plus a derived `sweepPointCount`.

### 3.2 Report fields

Allowed top-level keys: `experimentSchemaVersion`, `experimentId`, `status`, `recipe`, `recipeHash`, `resultHash`, `sweepPointCount`, `sampleCount`, `completedSamples`, `results`, `summary`, `warnings`, `errors`, `extensions`, `adaptive`, `manifest`, `generatedAt`, `elapsedMs`, `telemetry`.

Rules:

- `status` must be one of the seven statuses.
- `recipe` is required and is validated as a recipe; its `experimentId` must equal the report's `experimentId`.
- `recipeHash` and `resultHash` must be 64 lowercase hex characters or null. Both are required for `PASS` or `FAIL` reports.
- `completedSamples` must not exceed `sampleCount`.
- The smoke fixture cannot report `NOT_IMPLEMENTED`.
- `results` must be an array or object; `summary` and `telemetry` must be objects; `warnings` and `errors` must be arrays of strings.

### 3.3 Forward-compatibility slots

`extensions`, `adaptive`, and `manifest` are accepted and preserved on both recipes and reports but have no effect in v1.4. They are reserved for v1.5+ work (exact algebra, adaptive sweeps, resumable run manifests).

## 4. Deterministic PRNG (`prng.js`)

- `createPrng(seed, stream)` builds a PCG-XSH-RR 32 (PCG32) generator. Seeds may be non-negative safe integers, bigints, or up to 16 hex characters. 64-bit arithmetic uses BigInt masked to 64 bits, so the stream is bit-identical in Node and browsers.
- Methods: `nextUint32()`, `nextFloat()` (uniform in [0, 1), `nextUint32() / 2^32`), `nextInt(bound)`, and `state()` (internal 64-bit state as 16 hex chars).
- `nextInt(bound)` returns an unbiased integer in [0, bound) by rejection sampling: values below `2^32 % bound` are discarded, which removes modulo bias. `bound` must be an integer in [1, 2^32].
- `deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)` returns a 16-char hex 64-bit seed. It hashes the domain-separated message `fractals-exp-sample-v1|recipe=<recipeHash>|sweep=<indices joined by comma>|rep=<replicateIndex>` with SHA-256, then mixes the first 64 digest bits through one SplitMix64 step.
- Because the seed depends only on the recipe hash, the sweep index tuple, and the replicate index, samples are identical regardless of evaluation order, chunking, or worker assignment. This is what makes reordered and browser/CLI runs comparable.

## 5. Provenance and hashes (`provenance.js`)

### 5.1 Canonical JSON

`canonicalJson(value)` serializes with recursively sorted object keys and no whitespace. Undefined object properties are omitted, as `JSON.stringify` does. It throws on NaN, Infinity, bigint, function, symbol, an undefined root, sparse array holes, and non-plain objects such as Date or Map. `sha256Hex(input)` is a synchronous pure-JS SHA-256 over UTF-8 bytes, identical in Node and browsers on any origin (no WebCrypto secure-context requirement).

### 5.2 `recipeHash`

`recipeHash = sha256Hex(canonicalJson(normalized recipe without sweepPointCount))`.

The runner hashes the normalized recipe (defaults filled in) and drops the derived `sweepPointCount`. Consequence: hashing the recipe file as written gives a different value if the file omits defaulted fields. For the default smoke recipe, the file as written hashes to `c2e24a0b4d36494d2744a96ecf61b2e46b66b4e129e836a27272926da6bea569`, while the stored `recipeHash` is `4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889`, computed from this canonical string (defaults for `budget` filled in):

```text
{"backend":"cpu-f64","budget":{"maxReplicates":1000,"maxSamples":1000000,"maxSweepPoints":10000,"maxWallMs":30000},"experimentId":"EXP-00-SMOKE","experimentSchemaVersion":1,"parameters":{"residualAtol":1e-12,"residualRtol":0},"precision":"float64","replicates":4,"seed":12345,"sweep":[{"name":"x","values":[0,0.25,0.5,0.75,1]}]}
```

To recompute a `recipeHash`, hash the `recipe` object stored inside the report, which is already normalized.

### 5.3 Deterministic `resultHash`

`resultHash = sha256Hex(canonicalJson(report with volatile keys removed at every depth))`. The report is never mutated.

`VOLATILE_RESULT_KEYS`: `manifest`, `runManifest`, `runId`, `timestamp`, `timestamps`, `createdAt`, `startedAt`, `finishedAt`, `completedAt`, `generatedAt`, `elapsedMs`, `wallMs`, `durationMs`, `telemetry`, `device`, `deviceInfo`, `gpu`, `gpuInfo`, `userAgent`, `resultHash`, `deterministicResultHash`.

So wall-clock times, elapsed timings, device or GPU telemetry, user agent, and the manifest stay in the raw report but never affect the hash. Two runs of the same recipe on the same engine produce the same `resultHash` even though `generatedAt` and `elapsedMs` differ.

### 5.4 Run manifest

`createRunManifest(meta)` builds a separate volatile provenance object with `manifestVersion` 1 and the keys `runId`, `startedAt`, `finishedAt`, `elapsedMs`, `engine`, `engineVersion`, `commit`, `build`, `backend`, `precision`, `userAgent`, `device`, `cancelled`, `notes`, plus optional `extensions`. Unknown keys are rejected. The runner stores it as `report.manifest`; in the CLI, `runId`, `commit`, and `build` are null unless a caller supplies them.

## 6. Statistics (`stats.js`)

Missing or non-finite input is reported explicitly (null fields plus `nonFiniteCount`), never replaced by fabricated values.

- `welfordSummary(values)`: online mean and variance. Returns `count`, `totalCount`, `nonFiniteCount`, `mean`, `sampleVariance` (n - 1), `populationVariance` (n), `sampleStd`, `min`, `max`. Empty input or any non-finite value gives null statistics.
- `kahanSumValues(values)`: Kahan-Babuska-Neumaier (KBN) compensated sum in `sum`, plus the classic Kahan sum from `numerical.js` in `kahanSum`. On the cancellation fixture `[1e16, 1, -1e16, 1]`, KBN returns 2 while classic Kahan returns 1. Classic Kahan drops the compensation term when a later addend is larger than the running sum; the Neumaier variant handles that case. Both values are reported so results can be cross-checked against existing modules. Verified: `kahanSumValues([1e16, 1, -1e16, 1])` gives `sum` 2 and `kahanSum` 1.
- `quantileR7(values, p)`: Hyndman-Fan type 7 quantile with linear interpolation, `h = (n - 1) * p`. Does not mutate the input.
- `wilsonInterval(successes, n, z)`: Wilson score interval for binomial data; default `z` is 1.959963984540054. Endpoints are clamped to [0, 1], with `low = 0` when successes is 0 and `high = 1` when successes equals n. Use only for justified independent Bernoulli trials.
- `zeroFailureUpperBound(n, alpha)`: exact one-sided upper bound `1 - alpha^(1/n)` on a failure probability after n trials with zero failures; default `alpha` 0.05. `ruleOfThree` returns `-ln(alpha) / n`, about 3/n. Verified for n = 1000: `bound` 0.0029912495450953314 and `ruleOfThree` 0.0029957322735539907. Zero observed failures never means zero true probability.
- `compareResiduals(actual, reference, { atol, rtol })`: componentwise pass when `|actual - ref| <= atol + rtol * |ref|` for every component. Defaults `atol` 1e-9, `rtol` 1e-6. Returns `pass`, `count`, `failedCount`, `nonFiniteCount`, `maxAbsError`, `maxNormalizedRatio`, and `failedIndices`. Non-finite components count as failures.

## 7. Runner (`runner.js`)

Pipeline: validate recipe, budget preflight, deterministic Cartesian sweep expansion (last axis varies fastest), per-sample kernel with domain-separated seeds, canonical-order assembly, summary statistics, and a validated report with `recipeHash`, `resultHash`, and a separate run manifest.

`runExperiment(recipeInput, options)` returns a Promise of a schema-valid report. Options: `signal` (AbortSignal), `onProgress`, `chunkSize` (default 256), `sampleOrder` (a permutation of sample indices, for testing only; it never changes results), `manifest` (extra manifest metadata), and `throwOnInvalidRecipe` (default true; false returns `{ ok: false, errors }`).

Behavior by experiment:

- `EXP-00-SMOKE`: computes samples. Each sample records `sampleIndex`, `sweepIndex`, `sweepIndexTuple`, `replicateIndex`, `seed`, `x`, `u`, `harmonic` (`1 / (k + 1)` with `k = sweepIndex + replicateIndex`), `y`, `latticeResidual` (`y - x * x`), `harmonicResidual`, and `replicates`. The summary holds `count`, `mean`, `sampleVariance`, `sampleStd`, `min`, `max`, `sum` (KBN), `kahanSum` (classic), `q25`, `median`, `q75`, and `residualCheck` (lattice residual compared with `0.5 * u`; tolerances from `parameters.residualAtol` and `parameters.residualRtol`, defaults 1e-12 and 0). Status is `PASS` when the residual check passes, otherwise `FAIL`.
- `EXP-01-001` .. `EXP-14-001`: returns `NOT_IMPLEMENTED` with zero completed samples, the warning `<id> is registered but not implemented in this build; no samples were computed.`, and `summary: { implemented: false, plannedPacket: <registry value> }`.
- A backend other than `cpu-f64` on the smoke fixture returns `UNSUPPORTED`.

The default smoke recipe shared by the CLI, drawer, `/research`, and tests is `DEFAULT_SMOKE_RECIPE`; `getDefaultSmokeRecipe()` returns a mutable copy (shown in Section 10.3).

### 7.1 Cancellation and budgets

The runner checks `options.signal` between chunks of samples and yields cooperatively with `setTimeout(0)`, so an abort settles well under 250 ms. A cancelled run returns a schema-valid report with status `INCOMPLETE`, the partial samples computed so far (in canonical order), and a warning such as `run cancelled after <n> of <total> samples`. Exceeding `budget.maxWallMs` also returns `INCOMPLETE`. A cancelled or timed-out run is never `PASS`.

Verified example (direct runner call, AbortSignal fired after 5 ms, 400 sweep values x 50 replicates): status `INCOMPLETE`, 256 of 20000 samples completed, warning `run cancelled after 256 of 20000 samples`. The partial count depends on machine speed and chunk timing.

## 8. Worker client (`worker.js`)

`createExperimentWorkerClient(options)` wraps a module Worker. Options: `workerUrl`, `fallbackInline` (default true), and `workerFactory`.

- Run-ID guard: each run gets a monotonically increasing runId. Messages whose runId is not the active one are ignored and counted in `staleMessageCount`.
- Starting a new run cancels the active one.
- `dispose()` cancels any active run and terminates the worker, so no worker leaks.

Cancellation semantics differ by mode:

| Mode | What cancel does | Partial samples in the `INCOMPLETE` report |
|---|---|---|
| Worker mode (browser) | Posts `cancel`, then immediately calls `worker.terminate()` for a synchronous stop | None: the terminated worker cannot return its partial samples, so the client builds an `INCOMPLETE` report with `results: []`, `completedSamples: 0`, and the warning `run cancelled; worker terminated`; `manifest.cancelled` is true and `resultHash` is recomputed |
| Direct runner or inline fallback (Node, or Worker unavailable) | Aborts the run's own AbortController; the runner stops cooperatively at the next chunk boundary | Preserved: the runner returns the partial samples computed so far |

The `[ experiment ]` drawer and `/research` use the worker client, so in a browser with Worker support a cancelled run shows zero partial samples. The CLI runs the runner directly.

## 9. Exports (`export.js`)

- `exportReportJson(report)`: validates the report, rejects NaN, Infinity, bigint, circular references, and other non-JSON values (`NonFiniteExportError`), and returns pretty 2-space JSON with a trailing newline.
- `exportReportCsv(report)`: RFC 4180 CSV of per-sample results. Records end with CRLF. Columns are `experimentId`, `status`, then `sampleIndex`, `sweepIndex`, `replicateIndex`, `sweepIndexTuple` when present, then remaining sample keys in first-seen order. Fields containing quotes, commas, CR, or LF are quoted, and quotes are doubled. Array values such as `sweepIndexTuple` are written as JSON and therefore quoted.
- `exportReportLatex(report, { maxRows })`: single-pass output with a summary table, a per-sample table, and PGFPlots coordinates of `y` by sample index (or the first numeric non-index field). Text is escaped exactly once with `escapeLatex` from `citation-export.js`. Timing fields (`frameMs`, `medianMs`, `p95Ms`, `p99Ms`, and similar) go through the P29 sub-resolution censoring from `benchmarks.js`: values below the frame-clock resolution print as `\textless{} timer res` and are left out of PGFPlots coordinates, with a comment counting censored or omitted values. Null or missing cells print as `--`.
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

Exit codes: 0 on success; 1 on invalid input (invalid recipe, invalid or tampered report, unknown experiment ID); 2 on usage errors and unreadable files (missing argument, missing recipe file, unsupported export format). Diagnostics go to stderr. Note: `experiment export` checks the report schema but does not recompute `resultHash`; run `experiment validate` to check the hash (verified: exporting a report whose `summary.mean` was edited still exited 0).

### 10.1 `experiments list`

Prints the 14 research experiments as JSON. `--include-smoke` appends `EXP-00-SMOKE`. Verified condensed output of `experiments list --include-smoke` (one line per experiment: id, entry, slug, scopeTag, status, plannedPacket):

```text
EXP-01-001 01 twin-spiral-kleinian-column limit-set-geometry NOT_IMPLEMENTED later
EXP-02-001 02 henon-atanh-bifolium-totem orbit-dynamics NOT_IMPLEMENTED later
EXP-03-001 03 mandelbox-cathedral escape-time-distance NOT_IMPLEMENTED later
EXP-04-001 04 quaternion-julia-4d escape-time-distance NOT_IMPLEMENTED later
EXP-05-001 05 apollonian-crystal-tunnel sphere-inversion-geometry NOT_IMPLEMENTED later
EXP-06-001 06 hyperbolic-modular-honeycomb modular-group-geometry NOT_IMPLEMENTED later
EXP-07-001 07 lwe-lattice-horizon lattice-decoding NOT_IMPLEMENTED P5
EXP-08-001 08 delay-differential-silk-attractor delay-embedding-dynamics NOT_IMPLEMENTED later
EXP-09-001 09 supersingular-isogeny-expander isogeny-graph NOT_IMPLEMENTED P2
EXP-10-001 10 fricke-vogt-quasicrystal-cavity trace-map-surface NOT_IMPLEMENTED later
EXP-11-001 11 hqc-syndrome-decoding syndrome-decoding NOT_IMPLEMENTED later
EXP-12-001 12 fri-polynomial-folding polynomial-folding NOT_IMPLEMENTED later
EXP-13-001 13 genus2-richelot-humbert genus2-isogeny-graph NOT_IMPLEMENTED later
EXP-14-001 14 multivariate-quadric-trapdoor multivariate-quadric NOT_IMPLEMENTED later
EXP-00-SMOKE None None engine-smoke PASS P1
```

### 10.2 `experiments describe <id>`

Prints one registry record as JSON, including `definition` for the smoke fixture. Verified:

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
  "status": "NOT_IMPLEMENTED",
  "isSmokeFixture": false,
  "extensions": {
    "plannedPacket": "P2"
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
resultHash  dc7d3a1e198079a7654613a48bd92f9d0c996f014fc1af4102d75f747cf82ac3
```

Verified summary of that run:

```json
{
  "count": 20,
  "mean": 0.6089757035544607,
  "sampleVariance": 0.14287983929398318,
  "sampleStd": 0.3779944963805468,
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

These are smoke-fixture engine values, not research measurements. `generatedAt`, `elapsedMs`, and the manifest timestamps change between runs; the hashes do not. A second run of the same recipe reproduced the same `resultHash`.

Running a research experiment is honest about its status. With the same recipe but `"experimentId": "EXP-07-001"`:

```bash
node cli/fractals-cli.mjs experiment run --recipe research-recipe.json --out research-report.json
```

Verified: exit 0, `status` `NOT_IMPLEMENTED`, `completedSamples` 0, warning `EXP-07-001 is registered but not implemented in this build; no samples were computed.`, summary `{"implemented": false, "plannedPacket": "P5"}`.

Invalid recipes fail before any run. A smoke recipe with an extra `"bogus"` key printed `invalid experiment recipe: [{"path":"$.bogus","code":"UNKNOWN_KEY","message":"unknown key bogus"}]` and exited 1. A missing recipe file printed `cannot read recipe <path>: ENOENT` and exited 2.

### 10.4 `experiment validate <report.json>`

Checks the report against the schema and, when a `resultHash` is recorded, recomputes it. Verified:

```bash
node cli/fractals-cli.mjs experiment validate smoke-report.json
```

```text
VALID  EXP-00-SMOKE  status PASS  resultHash ok
```

`research-report.json` (the `NOT_IMPLEMENTED` report) also validated: `VALID  EXP-07-001  status NOT_IMPLEMENTED  resultHash ok`.

Tampering is detected. After changing `summary.mean` in the smoke report to 0.5, validation printed `INVALID  resultHash mismatch: stored dc7d3a1e198079a7654613a48bd92f9d0c996f014fc1af4102d75f747cf82ac3 computed ef9aba5604a3e3f7f2c9e4b51f47e9a08434e85870471cb8f332bcbc07c83d80` and exited 1. A file that is not JSON printed `INVALID  report is not valid JSON` and exited 1.

### 10.5 `experiment export <report.json> --format csv|tex [--out <file>]`

Validates the report, then writes CSV or LaTeX. `--format json` is not accepted here (it printed `experiment export --format must be csv or tex` and exited 2); the JSON report is already produced by `experiment run`.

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
% resultHash: dc7d3a1e198079a7654613a48bd92f9d0c996f014fc1af4102d75f747cf82ac3
```

The LaTeX output continues with the summary table, the sample table, and a PGFPlots block `% PGFPlots coordinates: y by sample index`.

## 11. Browser surfaces

### 11.1 `/research` portal

- Directly routable at `/research` (also `/research.html`). No top navigation links point to it in P1; the page itself links out to the index, `/verify`, `/benchmarks`, `/labs`, and `/teach`.
- Lists the 14 registered research experiments as cards with their honest `NOT_IMPLEMENTED` badge, scope, planned backends, and a link to each entry.
- Smoke panel: `[ run smoke ]`, `[ cancel ]`, `[ download json ]`, `[ download csv ]`, a progress bar, a status badge, and the `resultHash`. The browser `resultHash` for the default smoke recipe must match the CLI result.
- Shows the build provenance stamp from `/build-meta.json` (same-origin fetch only).
- Uses the Slate / Paper / Terminal document themes.

### 11.2 `[ experiment ]` viewer drawer

Mounted by `site/fractals/viewer-tools.js` in every viewer, next to `[ compare ]` when that row exists.

- The toggle button `[ experiment ]` carries `aria-expanded` (`false` when closed, `true` when open) and `aria-controls="experimentDrawer"`.
- Opening moves focus to the preset selector. `[ close ]` closes and returns focus to the toggle.
- Escape closes the open drawer only: the handler runs in the capture phase, calls `stopPropagation`, and returns focus to the toggle, so the app-level Escape handler (return to index) does not fire.
- Presets: `EXP-00-SMOKE` (default) and the current entry's registered research experiment, labeled with its `NOT_IMPLEMENTED` status.
- Buttons: `[ run ]`, `[ cancel ]`, `[ download json ]`, `[ download csv ]`, plus a progress bar, status badge (`role="status"`, `aria-live="polite"`), `resultHash`, and a detail line with completed / total samples and warnings.
- Runs execute in a module Web Worker through the worker client, so cancelling in the browser follows the worker termination semantics in Section 8.
- Touch: on coarse pointers or viewports up to 720 px wide, the toggle, drawer buttons, and preset select have `min-height` and `min-width` of 44 px.
- Reduced motion: under `prefers-reduced-motion: reduce`, the drawer transition is disabled.
- Independence: the drawer never reads or writes viewer uniforms, URL hash parameters, or recipe state, and never changes the Compare A/B snapshot. It only reads the URL path to label the current entry.
- Lifecycle: the worker client is disposed (terminating any worker) on the viewer's navigation AbortSignal, on `pagehide`, and on explicit unmount.

## 12. Storage, telemetry, and blocking guarantees

- Zero storage: the experiment modules, drawer, and `/research` do not use `localStorage`, `sessionStorage`, cookies, or IndexedDB. A source search of `site/fractals/experiments/` and `site/research.js` finds those names only in comments stating they are not used.
- Zero telemetry: no experiment data leaves the device. Exports are local Blob downloads.
- Non-blocking: browser runs execute in a Web Worker. If Worker construction fails, the inline fallback yields between chunks, so cancellation stays responsive.
- Offline: `site/sw.js` precaches `/research`, `/research.html`, `research.js`, `research.css`, and all nine experiment modules for the zero-telemetry offline classroom mode.
