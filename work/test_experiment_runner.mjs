/* Deterministic Node tests for v1.4 Packet P1b: experiment runner, worker
 * client, exporters, and the additive CLI experiment subcommands.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  runExperiment, getDefaultSmokeRecipe, DEFAULT_SMOKE_RECIPE, expandSweep,
  createSweepIndexer, iterateSweep, preflightExperimentWorkload, ExperimentRecipeError,
} from "../site/fractals/experiments/runner.js";
import { createExperimentWorkerClient, isWorkerScope } from "../site/fractals/experiments/worker.js";
import {
  exportReportJson, exportReportCsv, exportReportLatex, csvEscapeField, NonFiniteExportError,
} from "../site/fractals/experiments/export.js";
import { validateExperimentReport, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";
import { listResearchExperiments, listAllExperiments, createDefaultRecipe, getExperimentById } from "../site/fractals/experiments/registry.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "cli", "fractals-cli.mjs");
const TMP = mkdtempSync(join(tmpdir(), "p1b-"));

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.equal(a, b, msg); }

function bigSmokeRecipe() {
  const r = getDefaultSmokeRecipe();
  const xs = [];
  for (let i = 0; i < 40; i++) xs.push(i / 39);
  r.sweep = [{ name: "x", values: xs }];
  r.replicates = 25; // 1000 samples
  return r;
}

function shuffled(n, seed) {
  const a = Array.from({ length: n }, (_, i) => i);
  let s = seed >>> 0;
  for (let i = n - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ------------------------------------------------------------ sweep expansion
{
  const pts = expandSweep([{ name: "a", values: [1, 2] }, { name: "b", values: [10, 20, 30] }]);
  eq(pts.length, 6, "cartesian size");
  eq(JSON.stringify(pts.map((p) => [p.values.a, p.values.b])), JSON.stringify([[1, 10], [1, 20], [1, 30], [2, 10], [2, 20], [2, 30]]), "last axis fastest");
  eq(JSON.stringify(pts[4].indexTuple), "[1,1]", "index tuple");
  eq(expandSweep([]).length, 1, "empty sweep is one point");
}

// ------------------------------------------------------------ smoke baseline
const base = await runExperiment(getDefaultSmokeRecipe());
eq(base.status, "PASS", "smoke passes");
ok(validateExperimentReport(base).ok, "smoke report schema valid");
eq(base.completedSamples, 20, "default smoke has 20 samples");
eq(base.resultHash, computeDeterministicResultHash(base), "resultHash matches recomputation");
ok(base.manifest && base.manifest.cancelled === false, "manifest present and not cancelled");
eq(base.results[3].sampleIndex, 3, "canonical sample order");
ok(Math.abs(base.results[5].latticeResidual - 0.5 * base.results[5].u) <= 1e-15, "lattice residual = 0.5 u");
ok(DEFAULT_SMOKE_RECIPE.experimentId === "EXP-00-SMOKE", "canonical smoke recipe id");
{
  const copy = getDefaultSmokeRecipe();
  copy.seed = 1;
  eq(DEFAULT_SMOKE_RECIPE.seed, 12345, "default recipe copy is independent");
}

// ------------------------------------------------------------ order independence
{
  const recipe = bigSmokeRecipe();
  const fwd = await runExperiment(recipe, { chunkSize: 256 });
  const n = fwd.sampleCount;
  eq(n, 1000, "1000 samples");
  const rev = Array.from({ length: n }, (_, i) => n - 1 - i);
  const variants = [
    await runExperiment(recipe, { chunkSize: 1 }),
    await runExperiment(recipe, { chunkSize: 7, sampleOrder: rev }),
    await runExperiment(recipe, { chunkSize: 333, sampleOrder: shuffled(n, 42) }),
    await runExperiment(recipe, { chunkSize: 5000, sampleOrder: shuffled(n, 7) }),
  ];
  for (const v of variants) {
    eq(v.status, "PASS", "variant passes");
    eq(v.resultHash, fwd.resultHash, "resultHash identical across order/chunking");
    eq(JSON.stringify(v.summary), JSON.stringify(fwd.summary), "summary bit-identical");
    eq(JSON.stringify(v.results), JSON.stringify(fwd.results), "results bit-identical canonical order");
  }
  let threw = false;
  try { await runExperiment(recipe, { sampleOrder: [0, 0] }); } catch (e) { threw = e instanceof RangeError; }
  ok(threw, "invalid sampleOrder rejected");
}

// ------------------------------------------------------------ cancellation
{
  const recipe = bigSmokeRecipe();
  recipe.replicates = 200;
  recipe.budget = { maxSamples: 100000 };
  const ac = new AbortController();
  let progressCalls = 0;
  const p = runExperiment(recipe, {
    chunkSize: 64,
    onProgress: () => { progressCalls++; if (progressCalls === 3) ac.abort(); },
    signal: ac.signal,
  });
  const tAbort = await new Promise((resolve) => {
    const iv = setInterval(() => { if (ac.signal.aborted) { clearInterval(iv); resolve(performance.now()); } }, 0);
  });
  const rep = await p;
  const settleMs = performance.now() - tAbort;
  ok(settleMs < 250, "cancellation settles < 250 ms (got " + settleMs.toFixed(2) + ")");
  eq(rep.status, "INCOMPLETE", "cancelled run is INCOMPLETE");
  ok(rep.status !== "PASS", "cancelled run never PASS");
  ok(rep.completedSamples > 0 && rep.completedSamples < rep.sampleCount, "partial samples kept");
  eq(rep.results.length, rep.completedSamples, "results length = completedSamples");
  ok(validateExperimentReport(rep).ok, "partial report schema valid");
  eq(rep.resultHash, computeDeterministicResultHash(rep), "partial resultHash valid");
  ok(rep.manifest.cancelled === true, "manifest records cancellation");
  console.log("cancellation settle ms: " + settleMs.toFixed(2) + ", completed " + rep.completedSamples + "/" + rep.sampleCount);

  const pre = new AbortController();
  pre.abort();
  const rep2 = await runExperiment(recipe, { signal: pre.signal });
  eq(rep2.status, "INCOMPLETE", "pre-aborted signal is INCOMPLETE");
  eq(rep2.completedSamples, 0, "pre-aborted run has no samples");
}

// ------------------------------------------------------------ EXP-07-001 IMPLEMENTED; other 13 NOT_IMPLEMENTED
for (const e of listResearchExperiments()) {
  const rep = await runExperiment({ experimentSchemaVersion: 1, experimentId: e.id, backend: e.backends[0] });
  if (e.id === "EXP-01-001" || e.id === "EXP-02-001" || e.id === "EXP-03-001" || e.id === "EXP-04-001" || e.id === "EXP-05-001" || e.id === "EXP-06-001" || e.id === "EXP-07-001" || e.id === "EXP-08-001" || e.id === "EXP-09-001" || e.id === "EXP-10-001" || e.id === "EXP-11-001" || e.id === "EXP-12-001" || e.id === "EXP-13-001" || e.id === "EXP-14-001") {
    eq(rep.status, "PASS", e.id + " is PASS");
    ok(rep.completedSamples > 0, e.id + " computed samples");
  } else {
    eq(rep.status, "NOT_IMPLEMENTED", e.id + " is NOT_IMPLEMENTED");
    eq(rep.completedSamples, 0, e.id + " computed no samples");
  }
  ok(validateExperimentReport(rep).ok, e.id + " report schema valid");
}
{
  let err = null;
  try { await runExperiment({ experimentSchemaVersion: 1, experimentId: "EXP-99-001" }); } catch (e) { err = e; }
  ok(err instanceof ExperimentRecipeError, "unknown experiment rejected");
  const soft = await runExperiment({ experimentSchemaVersion: 2 }, { throwOnInvalidRecipe: false });
  ok(soft.ok === false && Array.isArray(soft.errors), "soft invalid recipe result");
}

// ------------------------------------------------------------ worker client guard
{
  eq(isWorkerScope(), false, "node is not a worker scope");
  const made = [];
  function fakeFactory() {
    const w = {
      posted: [], terminated: false, onmessage: null, onerror: null,
      postMessage(m) { this.posted.push(m); },
      terminate() { this.terminated = true; },
    };
    made.push(w);
    return w;
  }
  const client = createExperimentWorkerClient({ workerFactory: fakeFactory });
  const progress = [];
  const p1 = client.run(getDefaultSmokeRecipe(), { onProgress: (x) => progress.push(x) });
  const id1 = client.activeRunId;
  const w1 = made[0];
  eq(w1.posted[0].type, "run", "run message posted");
  eq(w1.posted[0].runId, id1, "run message carries runId");
  client._deliverForTest({ type: "progress", runId: id1 + 100, progress: { completedSamples: 1 } });
  client._deliverForTest({ type: "result", runId: id1 - 1, report: { stale: true } });
  eq(progress.length, 0, "stale progress ignored");
  eq(client.staleMessageCount, 2, "stale messages counted");
  client._deliverForTest({ type: "progress", runId: id1, progress: { completedSamples: 5 } });
  eq(progress.length, 1, "active progress delivered");
  client._deliverForTest({ type: "result", runId: id1, report: base });
  eq((await p1).resultHash, base.resultHash, "active result delivered");

  const p2 = client.run(getDefaultSmokeRecipe());
  const id2 = client.activeRunId;
  ok(id2 > id1, "runId increases monotonically");
  client._deliverForTest({ type: "result", runId: id1, report: { late: true } });
  eq(client.activeRunId, id2, "late result from old run ignored");
  const w2 = made[made.length - 1];
  const t0 = performance.now();
  client.cancel();
  const r2 = await p2;
  ok(performance.now() - t0 < 250, "worker cancel settles < 250 ms");
  eq(r2.status, "INCOMPLETE", "worker cancel yields INCOMPLETE");
  ok(w2.terminated, "cancel terminates worker");
  ok(!client.hasWorker, "no worker retained after cancel");
  ok(validateExperimentReport(r2).ok, "cancel report schema valid");
  eq(r2.resultHash, computeDeterministicResultHash(r2), "cancel report hash consistent");

  const p3 = client.run(getDefaultSmokeRecipe());
  const w3 = made[made.length - 1];
  ok(w3 !== w2, "new worker created after cancel");
  client.dispose();
  const r3 = await p3;
  eq(r3.status, "INCOMPLETE", "dispose cancels active run as INCOMPLETE");
  ok(w3.terminated, "dispose terminates worker");
  ok(client.disposed, "client disposed");
  let rejected = false;
  try { await client.run(getDefaultSmokeRecipe()); } catch (_) { rejected = true; }
  ok(rejected, "run after dispose rejected");

  // Inline fallback (no Worker in Node).
  const inline = createExperimentWorkerClient();
  const ri = await inline.run(getDefaultSmokeRecipe());
  eq(ri.resultHash, base.resultHash, "inline fallback matches direct runner");
  const ac = new AbortController();
  const pc = inline.run(bigSmokeRecipe(), { chunkSize: 8, signal: ac.signal });
  setTimeout(() => ac.abort(), 0);
  const rc = await pc;
  eq(rc.status, "INCOMPLETE", "inline fallback abort yields INCOMPLETE");
  inline.dispose();
}

// ------------------------------------------------------------ exports
{
  const json = exportReportJson(base);
  eq(JSON.stringify(JSON.parse(json)), JSON.stringify(base), "JSON round-trip");
  ok(json.includes("\n  \"experimentSchemaVersion\""), "JSON pretty printed with 2 spaces");
  for (const bad of [NaN, Infinity, -Infinity]) {
    const r = JSON.parse(JSON.stringify(base));
    r.summary.mean = bad === bad && bad !== Infinity && bad !== -Infinity ? bad : null;
    r.results[0].y = null;
    // Inject the non-finite value after serialization so it is a real number.
    r.summary.extra = bad;
    let threw = false;
    try { exportReportJson(r, { validate: false }); } catch (e) { threw = e instanceof NonFiniteExportError; }
    ok(threw, "JSON export rejects " + String(bad));
    let threw2 = false;
    try { exportReportCsv(r); } catch (e) { threw2 = e instanceof NonFiniteExportError; }
    ok(threw2, "CSV export rejects " + String(bad));
  }

  eq(csvEscapeField("plain"), "plain", "csv plain");
  eq(csvEscapeField("a,b"), '"a,b"', "csv comma quoted");
  eq(csvEscapeField('say "hi"'), '"say ""hi"""', "csv quote doubled");
  eq(csvEscapeField("l1\nl2"), '"l1\nl2"', "csv LF quoted");
  eq(csvEscapeField("l1\rl2"), '"l1\rl2"', "csv CR quoted");
  const tricky = JSON.parse(JSON.stringify(base));
  tricky.results[0].label = 'a,b "c"\r\nd';
  tricky.results[1].label = "x";
  const csv = exportReportCsv(tricky);
  ok(csv.includes('"a,b ""c""\r\nd"'), "csv quotes commas, quotes, CR, LF");
  ok(csv.includes("\r\n"), "csv uses CRLF");
  const csvLines = csv.split("\r\n");
  ok(csvLines[0].startsWith("# experimentId,"), "csv manifest includes experimentId");
  ok(csvLines[1].startsWith("# status,"), "csv manifest includes status");
  ok(csvLines[2] === "# recipeHash," + tricky.recipeHash, "csv manifest includes recipeHash");
  ok(csvLines[3] === "# resultHash," + tricky.resultHash, "csv manifest includes resultHash");
  const header = csvLines[6].split(",");
  eq(header.slice(0, 8).join(","), "experimentId,status,recipeHash,resultHash,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple", "csv deterministic leading columns");
  eq(exportReportCsv(tricky), csv, "csv deterministic");

  // Gate B Finding 11: 0-row interrupted report preserves manifest metadata in CSV
  const interrupted = JSON.parse(JSON.stringify(base));
  interrupted.status = "INCOMPLETE";
  interrupted.completedSamples = 0;
  interrupted.results = [];
  const csvEmpty = exportReportCsv(interrupted);
  ok(csvEmpty.includes("# status,INCOMPLETE"), "0-row interrupted CSV preserves status manifest");
  ok(csvEmpty.includes("# recipeHash," + interrupted.recipeHash), "0-row interrupted CSV preserves recipeHash");
  ok(csvEmpty.includes("# resultHash," + interrupted.resultHash), "0-row interrupted CSV preserves resultHash");
  ok(csvEmpty.includes("# completedSamples,0"), "0-row interrupted CSV preserves completedSamples=0");

  const tex0 = exportReportLatex(base);
  ok(tex0.includes("\\begin{tabular}"), "latex table present");
  ok(tex0.includes("\\addplot"), "pgfplots present");
  ok(tex0.includes("ylabel={y}"), "pgfplots default plots measured quantity y, not swept input x");
  ok(tex0.includes("xlabel={x}"), "pgfplots uses 1D swept input x as xlabel");

  // Gate B Finding 11: TeX summary wraps/compacts large arrays (never 8,533-char single-cell blob)
  const bulky = JSON.parse(JSON.stringify(base));
  bulky.summary.stratified = Array.from({ length: 120 }, (_, idx) => ({
    cell: idx, alpha: idx * 0.1, rate: 0.25, note: "x".repeat(40),
  }));
  const texBulky = exportReportLatex(bulky);
  const maxTexLineLen = Math.max(...texBulky.split("\n").map((l) => l.length));
  ok(maxTexLineLen < 220, "TeX lines stay compact and wrapped (max=" + maxTexLineLen + ")");
  ok(texBulky.includes("120 entries"), "TeX compacts large summary object arrays");

  const special = JSON.parse(JSON.stringify(base));
  special.results[0].label = "\\ % _ & # $ { } ^ ~";
  special.summary["note_x"] = "100% & \\done";
  const tex = exportReportLatex(special);
  ok(tex.includes("\\textbackslash{} \\% \\_ \\& \\# \\$ \\{ \\} \\textasciicircum{} \\textasciitilde{}"), "all special chars escaped once");
  ok(tex.includes("note\\_x & 100\\% \\& \\textbackslash{}done"), "summary key and value escaped once");
  ok(!tex.includes("\\textbackslash\\textbackslash"), "no double-escaped backslash");
  ok(!tex.includes("\\\\{"), "no double-escaped braces");

  const timing = JSON.parse(JSON.stringify(base));
  timing.telemetry = { frameClockResMs: 0.1, gpuMedianMs: 0.5 };
  timing.results.forEach((s, i) => { s.frameMs = i === 0 ? 0 : (i === 1 ? 0.005 : 1.234); });
  timing.summary.medianFrameMs = 0.005;
  const texT = exportReportLatex(timing);
  const lines = texT.split("\n");
  const row0 = lines.find((l) => l.startsWith("0 & 0 & 0 &"));
  const row1 = lines.find((l) => l.startsWith("1 & 0 & 1 &"));
  const row2 = lines.find((l) => l.startsWith("2 & 0 & 2 &"));
  ok(row0 && row0.includes("\\textless{} timer res"), "zero frame timing censored");
  ok(row1 && row1.includes("\\textless{} timer res"), "0.005 ms below 0.1 ms resolution censored");
  ok(row2 && row2.includes("1.23"), "above-resolution timing printed");
  ok(lines.some((l) => l.startsWith("medianFrameMs & \\textless{} timer res")), "summary timing censored");
  eq(timing.results[1].frameMs, 0.005, "raw timing preserved in report object");
}

// ------------------------------------------------------------ CLI
function cli(args) {
  return spawnSync(process.execPath, [CLI].concat(args), { cwd: ROOT, encoding: "utf8" });
}
{
  const list = cli(["experiments", "list"]);
  eq(list.status, 0, "experiments list exit 0");
  const rows = JSON.parse(list.stdout);
  eq(rows.length, 14, "experiments list has 14 entries");
  eq(rows[0].id, "EXP-01-001", "first id");
  const listS = JSON.parse(cli(["experiments", "list", "--include-smoke"]).stdout);
  eq(listS.length, 15, "include-smoke adds smoke fixture");

  const desc = cli(["experiments", "describe", "EXP-01-001"]);
  eq(desc.status, 0, "describe exit 0");
  eq(JSON.parse(desc.stdout).id, "EXP-01-001", "describe id");
  ok(cli(["experiments", "describe", "EXP-99-001"]).status !== 0, "describe unknown non-zero");

  const recipePath = join(TMP, "smoke-recipe.json");
  writeFileSync(recipePath, JSON.stringify(getDefaultSmokeRecipe()));
  const outPath = join(TMP, "smoke-report.json");
  const run = cli(["experiment", "run", "--recipe", recipePath, "--out", outPath]);
  eq(run.status, 0, "experiment run exit 0: " + run.stderr);
  const rep = JSON.parse(readFileSync(outPath, "utf8"));
  eq(rep.status, "PASS", "cli smoke PASS");
  eq(rep.resultHash, base.resultHash, "cli result equals direct runner (browser/CLI equivalence)");
  const runStdout = cli(["experiment", "run", "--recipe", recipePath]);
  eq(JSON.parse(runStdout.stdout).resultHash, base.resultHash, "cli stdout report");

  eq(cli(["experiment", "validate", outPath]).status, 0, "validate valid report");
  const tampered = JSON.parse(readFileSync(outPath, "utf8"));
  tampered.results[0].y = tampered.results[0].y + 0.001;
  const tamperedPath = join(TMP, "tampered.json");
  writeFileSync(tamperedPath, JSON.stringify(tampered));
  ok(cli(["experiment", "validate", tamperedPath]).status !== 0, "validate tampered result fails");
  const tampered2 = JSON.parse(readFileSync(outPath, "utf8"));
  tampered2.resultHash = "0".repeat(64);
  const tampered2Path = join(TMP, "tampered2.json");
  writeFileSync(tampered2Path, JSON.stringify(tampered2));
  ok(cli(["experiment", "validate", tampered2Path]).status !== 0, "validate tampered resultHash fails");

  const csvOut = cli(["experiment", "export", outPath, "--format", "csv"]);
  eq(csvOut.status, 0, "export csv exit 0");
  eq(csvOut.stdout, exportReportCsv(rep), "cli csv equals module csv");
  const texPath = join(TMP, "smoke.tex");
  const texOut = cli(["experiment", "export", outPath, "--format", "tex", "--out", texPath]);
  eq(texOut.status, 0, "export tex exit 0");
  eq(readFileSync(texPath, "utf8"), exportReportLatex(rep), "cli tex equals module tex");
  ok(cli(["experiment", "export", outPath, "--format", "pdf"]).status !== 0, "bad format non-zero");

  const badRecipe = join(TMP, "bad.json");
  writeFileSync(badRecipe, JSON.stringify({ experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE", bogus: 1 }));
  ok(cli(["experiment", "run", "--recipe", badRecipe]).status !== 0, "invalid recipe non-zero");
  const ni = join(TMP, "ni.json");
  writeFileSync(ni, JSON.stringify({ experimentSchemaVersion: 1, experimentId: "EXP-10-001" }));
  const niRun = cli(["experiment", "run", "--recipe", ni]);
  eq(niRun.status, 0, "not implemented recipe runs");
  eq(JSON.parse(niRun.stdout).status, "PASS", "cli reports PASS for EXP-10-001");

  // Existing commands still work.
  eq(cli(["list"]).status, 0, "legacy list");
  eq(cli(["list", "--json"]).status, 0, "legacy list json");
  eq(cli(["run", "01", "--format", "json"]).status, 0, "legacy run");
  eq(cli(["recipe", "03"]).status, 0, "legacy recipe");
  eq(cli(["sweep", "02", "--param", "gain", "--from", "0", "--to", "1", "--steps", "3"]).status, 0, "legacy sweep");
  eq(cli(["sweep", "02", "--param", "a", "--from", "0", "--to", "1", "--steps", "3"]).status, 2, "sweep rejects an unknown parameter");
  const ver = cli(["verify", "--json"]);
  ok(ver.status === 0 || ver.status === 1, "legacy verify runs");
  eq(cli(["--help"]).status, 0, "legacy help");
  eq(cli(["bogus"]).status, 2, "unknown command exit 2");
  eq(cli(["list", "--bogus"]).status, 2, "unknown flag exit 2");
}


// ------------------------------------------------------------ H2 B04 lazy sweep & memory preflight
{
  const axes = [{ name: "a", values: [1, 2, 3] }, { name: "b", values: [10, 20] }];
  const idx = createSweepIndexer(axes);
  eq(idx.count, 6, "B04 lazy indexer count");
  eq(JSON.stringify(idx.at(4).indexTuple), "[2,0]", "B04 lazy indexer tuple");
  eq(idx.at(4).values.a, 3, "B04 lazy indexer value a");
  eq(idx.at(4).values.b, 10, "B04 lazy indexer value b");
  const iterated = Array.from(iterateSweep(axes));
  eq(JSON.stringify(iterated), JSON.stringify(expandSweep(axes)), "B04 iterateSweep matches expandSweep");

  // Preflight memory ceiling rejects oversized workload before execution
  const r = getDefaultSmokeRecipe();
  const soft = await runExperiment(r, { throwOnInvalidRecipe: false, maxEstimatedMemoryBytes: 64 });
  eq(soft.ok, false, "B04 preflight memory ceiling rejects oversized run");
  eq(soft.errors[0].code, "MEMORY_BUDGET_EXCEEDED", "B04 memory budget error code");

  // Experiment-specific estimateWorkload hook is respected
  const customPreflight = preflightExperimentWorkload(
    { sweepPointCount: 5, replicates: 4 },
    { estimateWorkload: () => ({ ok: false, code: "CUSTOM_WORKLOAD", reason: "too heavy" }) },
  );
  eq(customPreflight.ok, false, "B04 custom estimateWorkload rejection");
  eq(customPreflight.code, "CUSTOM_WORKLOAD", "B04 custom workload code");
}

// ------------------------------------------------------------ H2 B05 final-chunk wall-clock timeout cannot return PASS
{
  const r = bigSmokeRecipe();
  r.replicates = 200; // 8000 samples
  r.budget = { maxSamples: 100000, maxWallMs: 1 };
  const rep = await runExperiment(r, { chunkSize: 10000, sliceBudgetMs: 1000 });
  eq(rep.status, "INCOMPLETE", "B05 wall-clock timeout returns INCOMPLETE, never PASS");
  ok(rep.status !== "PASS", "B05 timed-out run cannot be PASS");
  ok(rep.warnings.some((w) => w.includes("maxWallMs")), "B05 timeout warning recorded");
  ok(verifyExperimentReportIntegrity(rep).ok, "B05 timed-out report passes integrity check");
}

// ------------------------------------------------------------ H2 B06 worker client: superseded inline settlement & postMessage guard
{
  const inline = createExperimentWorkerClient({ fallbackInline: true, workerFactory: () => null });
  const slow = bigSmokeRecipe();
  slow.replicates = 200; // 8000 samples
  slow.budget = { maxSamples: 100000 };
  const pOld = inline.run(slow, { chunkSize: 32 });
  const pNew = inline.run(getDefaultSmokeRecipe());
  const settled = await Promise.allSettled([pOld, pNew]);
  eq(settled[0].status, "fulfilled", "B06 superseded inline run settles cleanly");
  eq(settled[0].value.status, "INCOMPLETE", "B06 superseded inline run settles as INCOMPLETE");
  eq(settled[1].status, "fulfilled", "B06 superseding inline run settles cleanly");
  eq(settled[1].value.status, "PASS", "B06 superseding inline run returns PASS");
  inline.dispose();

  // Guard worker.postMessage synchronous exception (e.g. DataCloneError)
  const throwingClient = createExperimentWorkerClient({
    workerFactory: () => ({
      onmessage: null,
      onerror: null,
      postMessage() { throw new Error("DataCloneError: simulated non-cloneable payload"); },
      terminate() {},
    }),
  });
  let postErr = null;
  try { await throwingClient.run(getDefaultSmokeRecipe()); } catch (e) { postErr = e; }
  ok(postErr && /DataCloneError/.test(postErr.message), "B06 postMessage throw settles run Promise cleanly");
  eq(throwingClient.activeRunId, null, "B06 activeRunId cleared after postMessage throw");
  throwingClient.dispose();
}

// ------------------------------------------------------------ H2 B07 per-entry default recipes & Section 1.2 plannedPacket alignment
{
  const expectedPackets = {
    "01": "P4", "02": "P4", "03": "P2", "04": "P2", "05": "P4",
    "06": "P4", "07": "P2", "08": "P4", "09": "P3", "10": "P2",
    "11": "P3", "12": "P2", "13": "P3", "14": "P3",
  };
  for (const exp of listAllExperiments({ includeSmoke: true })) {
    const rec = createDefaultRecipe(exp.id);
    eq(rec.experimentId, exp.id, "B07 defaultRecipe id matches " + exp.id);
    const rep = await runExperiment(rec);
    ok(verifyExperimentReportIntegrity(rep).ok, "B07 defaultRecipe report passes full integrity for " + exp.id);
    if (exp.isSmokeFixture) {
      eq(rep.status, "PASS", "B07 smoke defaultRecipe returns PASS");
    } else if (exp.implemented) {
      eq(rep.status, "PASS", "B07 " + exp.id + " defaultRecipe returns PASS");
      ok(rep.completedSamples > 0, "B07 " + exp.id + " computes samples");
      eq(exp.extensions.plannedPacket, expectedPackets[exp.entryNumber], "B07 " + exp.id + " plannedPacket matches Section 1.2");
    } else {
      eq(rep.status, "NOT_IMPLEMENTED", "B07 " + exp.id + " defaultRecipe returns NOT_IMPLEMENTED (not schema error)");
      eq(rep.completedSamples, 0, "B07 " + exp.id + " computes 0 samples");
      eq(exp.extensions.plannedPacket, expectedPackets[exp.entryNumber], "B07 " + exp.id + " plannedPacket matches Section 1.2");
    }
  }
  const hqcRecipe = createDefaultRecipe("EXP-11-001");
  eq(hqcRecipe.backend, "cpu-exact", "B07 HQC default recipe uses cpu-exact");
  eq(hqcRecipe.precision, "exact", "B07 HQC default recipe uses exact precision");
  const friRecipe = createDefaultRecipe("EXP-12-001");
  eq(friRecipe.backend, "cpu-exact", "B07 FRI default recipe uses cpu-exact");
  eq(friRecipe.precision, "exact", "B07 FRI default recipe uses exact precision");
}

// ------------------------------------------------------------ H2 B10 authoritative provenance & cancelled worker provenance preservation
{
  // Caller annotations cannot overwrite authoritative execution facts
  const rep = await runExperiment(getDefaultSmokeRecipe(), {
    executionMode: "inline",
    runtimeProvenance: { commit: "deadbeef", dirty: false, assetVersion: "v57", releaseStatus: "preview" },
    annotations: { engineVersion: "forged-999", executionMode: "forged", callerTag: "unit-test" },
  });
  eq(rep.manifest.engineVersion, "runner-1", "B10 authoritative engineVersion preserved");
  eq(rep.manifest.experimentImplementationVersion, "1.0.0", "B10 authoritative implementationVersion present");
  eq(rep.manifest.executionMode, "inline", "B10 authoritative executionMode preserved");
  eq(rep.manifest.commit, "deadbeef", "B10 runtimeProvenance commit attached");
  eq(rep.manifest.dirty, false, "B10 runtimeProvenance dirty attached");
  eq(rep.manifest.assetVersion, "v57", "B10 runtimeProvenance assetVersion attached");
  eq(rep.manifest.releaseStatus, "preview", "B10 runtimeProvenance releaseStatus attached");
  eq(rep.manifest.prngVersion, "splitmix64-pcg32-v1", "B10 prngVersion attached");
  eq(rep.manifest.hashSchemaVersion, 1, "B10 hashSchemaVersion attached");
  eq(rep.manifest.annotations.callerTag, "unit-test", "B10 caller annotations stored separately");

  // Cancelled worker report preserves authoritative provenance
  const fakeWorkerClient = createExperimentWorkerClient({
    workerFactory: () => ({ onmessage: null, onerror: null, postMessage() {}, terminate() {} }),
  });
  const pCancel = fakeWorkerClient.run(getDefaultSmokeRecipe(), {
    runtimeProvenance: { commit: "cafe0123", assetVersion: "v57", releaseStatus: "preview" },
    annotations: { note: "cancel-test" },
  });
  fakeWorkerClient.cancel();
  const cRep = await pCancel;
  eq(cRep.status, "INCOMPLETE", "B10 cancelled worker report is INCOMPLETE");
  eq(cRep.manifest.executionMode, "worker", "B10 cancelled worker report preserves executionMode worker");
  eq(cRep.manifest.commit, "cafe0123", "B10 cancelled worker report preserves commit");
  eq(cRep.manifest.assetVersion, "v57", "B10 cancelled worker report preserves assetVersion");
  eq(cRep.manifest.annotations.note, "cancel-test", "B10 cancelled worker report preserves annotations");
  fakeWorkerClient.dispose();

  // CLI run attaches real git commit, dirty boolean, and executionMode cli
  const cliTmp = mkdtempSync(join(tmpdir(), "p1-h2-cli-"));
  const cliRecPath = join(cliTmp, "smoke.json");
  writeFileSync(cliRecPath, JSON.stringify(getDefaultSmokeRecipe()));
  const cliOut = spawnSync(process.execPath, [CLI, "experiment", "run", "--recipe", cliRecPath], { encoding: "utf8" });
  eq(cliOut.status, 0, "B10 CLI smoke run exit 0");
  const cliRep = JSON.parse(cliOut.stdout);
  eq(cliRep.manifest.executionMode, "cli", "B10 CLI executionMode is cli");
  ok(typeof cliRep.manifest.commit === "string" && /^[0-9a-f]{40}$/i.test(cliRep.manifest.commit), "B10 CLI commit is real 40-char git SHA");
  ok(typeof cliRep.manifest.dirty === "boolean", "B10 CLI dirty is boolean");
  rmSync(cliTmp, { recursive: true, force: true });
}

// ------------------------------------- P1-Hardening H3a acceptance audit (CLI)
{
  const cloneR = (o) => JSON.parse(JSON.stringify(o));
  const writeRep = (name, rep) => { const f = join(TMP, name); writeFileSync(f, JSON.stringify(rep)); return f; };
  const goodPath = writeRep("h3a-good.json", base);
  eq(cli(["experiment", "validate", goodPath]).status, 0, "H3a baseline report validates");

  // Acceptance 1: forged PASS with zero samples rejected by CLI validate and export
  const forged = cloneR(base);
  forged.results = [];
  forged.completedSamples = 0;
  forged.summary = {};
  forged.resultHash = computeDeterministicResultHash(forged);
  const forgedPath = writeRep("h3a-forged-pass.json", forged);
  ok(!verifyExperimentReportIntegrity(forged).ok, "H3a forged zero-sample PASS rejected by verifyExperimentReportIntegrity");
  const fv = cli(["experiment", "validate", forgedPath]);
  ok(fv.status !== 0, "H3a CLI validate rejects forged zero-sample PASS");
  ok(fv.stderr.includes("PASS_INCOMPLETE"), "H3a CLI validate reports PASS_INCOMPLETE: " + fv.stderr.trim());
  for (const fmt of ["csv", "tex"]) {
    const fe = cli(["experiment", "export", forgedPath, "--format", fmt]);
    ok(fe.status !== 0, "H3a CLI export " + fmt + " rejects forged zero-sample PASS");
    eq(fe.stdout, "", "H3a CLI export " + fmt + " emits nothing for forged report");
  }

  // Acceptance 4: incorrect recipeHash rejected by CLI validate and export
  const badRh = cloneR(base);
  badRh.recipeHash = (badRh.recipeHash[0] === "0" ? "1" : "0") + badRh.recipeHash.slice(1);
  badRh.resultHash = computeDeterministicResultHash(badRh);
  const badRhPath = writeRep("h3a-bad-recipe-hash.json", badRh);
  const bv = cli(["experiment", "validate", badRhPath]);
  ok(bv.status !== 0, "H3a CLI validate rejects incorrect recipeHash");
  ok(bv.stderr.includes("RECIPE_HASH_MISMATCH"), "H3a CLI validate reports RECIPE_HASH_MISMATCH: " + bv.stderr.trim());
  for (const fmt of ["csv", "tex"]) {
    const be = cli(["experiment", "export", badRhPath, "--format", fmt]);
    ok(be.status !== 0, "H3a CLI export " + fmt + " rejects incorrect recipeHash");
    eq(be.stdout, "", "H3a CLI export " + fmt + " emits nothing for incorrect recipeHash");
  }
  const tamperedRecipe = cloneR(base);
  tamperedRecipe.recipe.seed = tamperedRecipe.recipe.seed + 1;
  const trPath = writeRep("h3a-tampered-recipe.json", tamperedRecipe);
  ok(cli(["experiment", "validate", trPath]).status !== 0, "H3a CLI validate rejects recipe edited after hashing");
  ok(cli(["experiment", "export", trPath, "--format", "csv"]).status !== 0, "H3a CLI export rejects recipe edited after hashing");

  // Acceptance 5: prototype-sensitive keys through the CLI without throwing or polluting
  for (const k of ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]) {
    const txt = JSON.stringify(base);
    const hostilePath = join(TMP, "h3a-hostile-report.json");
    writeFileSync(hostilePath, txt.slice(0, -1) + "," + JSON.stringify(k) + ":{\"polluted\":true}}");
    const hv = cli(["experiment", "validate", hostilePath]);
    ok(hv.status !== 0 && !/TypeError|is not a function/.test(hv.stderr), "H3a CLI validate rejects hostile report key cleanly: " + k);
    ok(cli(["experiment", "export", hostilePath, "--format", "csv"]).status !== 0, "H3a CLI export rejects hostile report key: " + k);
    const rtxt = JSON.stringify(getDefaultSmokeRecipe());
    const hostileRecipe = join(TMP, "h3a-hostile-recipe.json");
    writeFileSync(hostileRecipe, rtxt.slice(0, -1) + "," + JSON.stringify(k) + ":{\"polluted\":true}}");
    const hr = cli(["experiment", "run", "--recipe", hostileRecipe]);
    ok(hr.status !== 0 && !/TypeError|is not a function/.test(hr.stderr), "H3a CLI run rejects hostile recipe key cleanly: " + k);
  }
  eq({}.polluted, undefined, "H3a Object.prototype not polluted via CLI");

  // Acceptance 12: adaptive.enabled true rejected by the CLI runner
  const adaptiveRecipe = join(TMP, "h3a-adaptive.json");
  const ar = getDefaultSmokeRecipe();
  ar.adaptive = { enabled: true };
  writeFileSync(adaptiveRecipe, JSON.stringify(ar));
  const adaptiveRun = cli(["experiment", "run", "--recipe", adaptiveRecipe]);
  ok(adaptiveRun.status !== 0, "H3a CLI run rejects adaptive.enabled true");
  ok((adaptiveRun.stderr + adaptiveRun.stdout).includes("ADAPTIVE_NOT_IMPLEMENTED"), "H3a CLI reports ADAPTIVE_NOT_IMPLEMENTED");
}
console.log("H3a acceptance 1/4/5/12 CLI integrity: ok");

// Acceptance 7: final-chunk wall-clock timeout is INCOMPLETE with a wall-clock warning
{
  const r = bigSmokeRecipe();
  r.replicates = 200;
  r.budget = { maxSamples: 100000, maxWallMs: 1 };
  const rep = await runExperiment(r, { chunkSize: 100000, sliceBudgetMs: 60000 });
  eq(rep.status, "INCOMPLETE", "H3a single final chunk exceeding maxWallMs is INCOMPLETE");
  ok(rep.warnings.some((w) => /wall-clock budget maxWallMs/.test(w)), "H3a wall-clock deadline warning recorded: " + JSON.stringify(rep.warnings));
  ok(verifyExperimentReportIntegrity(rep).ok, "H3a timed-out report passes integrity");
  const f = join(TMP, "h3a-timeout.json");
  writeFileSync(f, JSON.stringify(rep));
  eq(cli(["experiment", "validate", f]).status, 0, "H3a CLI validates honest timed-out INCOMPLETE report");
  const forgedPass = JSON.parse(JSON.stringify(rep));
  forgedPass.status = "PASS";
  forgedPass.resultHash = computeDeterministicResultHash(forgedPass);
  const fp = join(TMP, "h3a-timeout-forged.json");
  writeFileSync(fp, JSON.stringify(forgedPass));
  ok(cli(["experiment", "validate", fp]).status !== 0, "H3a CLI rejects timed-out report relabeled PASS");
}
console.log("H3a acceptance 7 final-chunk timeout: ok");

// Acceptance 8: superseded inline runs settle, and only the latest generation reports progress
{
  const inline = createExperimentWorkerClient({ fallbackInline: true, workerFactory: () => null });
  const slow = bigSmokeRecipe();
  slow.replicates = 200;
  slow.budget = { maxSamples: 100000 };
  let oldProgress = 0;
  let newProgress = 0;
  const pOld = inline.run(slow, { chunkSize: 8, onProgress: () => { oldProgress++; } });
  const oldBefore = oldProgress;
  const pNew = inline.run(getDefaultSmokeRecipe(), { onProgress: () => { newProgress++; } });
  eq(inline.activeRunId, inline.lastRunId, "H3a superseding run is the active generation");
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("H3a superseded inline runs hung")), 20000));
  const settled = await Promise.race([Promise.allSettled([pOld, pNew]), timeout]);
  await new Promise((res) => setTimeout(res, 30));
  eq(settled[0].status, "fulfilled", "H3a superseded inline run Promise settles");
  eq(settled[0].value.status, "INCOMPLETE", "H3a superseded inline run is INCOMPLETE");
  eq(settled[1].status, "fulfilled", "H3a latest inline run Promise settles");
  eq(settled[1].value.status, "PASS", "H3a latest inline run is PASS");
  ok(oldBefore >= 0 && oldProgress === oldBefore, "H3a superseded generation stops emitting progress (" + oldBefore + " -> " + oldProgress + ")");
  ok(newProgress >= 1, "H3a latest generation emits progress");
  eq(inline.activeRunId, null, "H3a no active run after both settle");
  inline.dispose();
}
console.log("H3a acceptance 8 superseded inline settlement: ok");

// Acceptance 13: CLI reports carry real implementation provenance
{
  const recipePath = join(TMP, "h3a-prov-recipe.json");
  writeFileSync(recipePath, JSON.stringify(getDefaultSmokeRecipe()));
  const out = cli(["experiment", "run", "--recipe", recipePath]);
  eq(out.status, 0, "H3a CLI provenance run exit 0");
  const rep = JSON.parse(out.stdout);
  const m = rep.manifest;
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  eq(m.executionMode, "cli", "H3a CLI executionMode cli");
  eq(m.commit, head, "H3a CLI commit equals git rev-parse HEAD");
  eq(typeof m.dirty, "boolean", "H3a CLI dirty boolean");
  eq(m.hashSchemaVersion, 1, "H3a CLI hashSchemaVersion 1");
  eq(m.engineVersion, "runner-1", "H3a CLI engineVersion");
  eq(m.prngVersion, "splitmix64-pcg32-v1", "H3a CLI prngVersion");
  ok(typeof m.experimentImplementationVersion === "string" && m.experimentImplementationVersion.length > 0, "H3a CLI experimentImplementationVersion");
  eq(m.backend, "cpu-f64", "H3a CLI backend");
  eq(m.precision, "float64", "H3a CLI precision");
  const niPath = join(TMP, "h3a-prov-ni.json");
  writeFileSync(niPath, JSON.stringify(createDefaultRecipe("EXP-10-001")));
  const niRep = JSON.parse(cli(["experiment", "run", "--recipe", niPath]).stdout);
  eq(niRep.status, "PASS", "H3a CLI default EXP-10-001 PASS");
  eq(niRep.manifest.commit, head, "H3a CLI NOT_IMPLEMENTED report carries real commit");
  eq(niRep.manifest.executionMode, "cli", "H3a CLI NOT_IMPLEMENTED executionMode cli");
}
console.log("H3a acceptance 13 CLI provenance: ok");

// ======================================================== Pass H4 B03/B04 polish
{
  // B03 polish: createSweepIndexer uses Object.create(null) so __proto__ cannot hit prototype setters
  const protoIdx = createSweepIndexer([{ name: "__proto__", values: [{ polluted: true }, 42] }]);
  const pt0 = protoIdx.at(0);
  eq(Object.getPrototypeOf(pt0.values), null, "H4 B03 sweep values has null prototype");
  ok(Object.hasOwn(pt0.values, "__proto__"), "H4 B03 __proto__ stored as own property");
  eq(pt0.values["__proto__"].polluted, true, "H4 B03 __proto__ value preserved safely");
  eq({}.polluted, undefined, "H4 B03 Object.prototype not polluted by __proto__ sweep axis");

  const emptyIdx = createSweepIndexer([]);
  eq(Object.getPrototypeOf(emptyIdx.at(0).values), null, "H4 B03 empty sweep values has null prototype");

  // Registry-owned sweepSchema axis enforcement
  assert.throws(
    () => createSweepIndexer([{ name: "unlisted", values: [1] }], {
      sweepSchema: { allowAdditionalAxes: false, axes: { x: { type: "number" } } },
    }),
    RangeError,
    "H4 B03 createSweepIndexer rejects unlisted axis when sweepSchema disallows additional axes",
  );

  // Recipe validation rejects prototype-polluting sweep axis names
  for (const badAxis of ["__proto__", "constructor", "prototype"]) {
    const rBad = getDefaultSmokeRecipe();
    rBad.sweep.push({ name: badAxis, values: [1] });
    const rv = await runExperiment(rBad, { throwOnInvalidRecipe: false });
    eq(rv.ok, false, "H4 B03 recipe rejects sweep axis name " + badAxis);
    ok(rv.errors.some((e) => e.code === "INVALID_AXIS_NAME"), "H4 B03 " + badAxis + " gets INVALID_AXIS_NAME");
  }

  // B04 polish: invalid/negative/non-finite/throwing estimateWorkload() fails closed
  const badEstimators = [
    ["returns null", () => null],
    ["returns primitive", () => 123],
    ["throws", () => { throw new Error("boom"); }],
    ["negative bytes", () => ({ ok: true, estimatedBytes: -1, estimatedSamples: 1 })],
    ["NaN bytes", () => ({ ok: true, estimatedBytes: NaN, estimatedSamples: 1 })],
    ["Infinity bytes", () => ({ ok: true, estimatedBytes: Infinity, estimatedSamples: 1 })],
    ["string bytes", () => ({ ok: true, estimatedBytes: "100", estimatedSamples: 1 })],
    ["missing bytes", () => ({ ok: true, estimatedSamples: 1 })],
    ["negative samples", () => ({ ok: true, estimatedBytes: 100, estimatedSamples: -5 })],
    ["NaN samples", () => ({ ok: true, estimatedBytes: 100, estimatedSamples: NaN })],
    ["non-boolean ok", () => ({ ok: "yes", estimatedBytes: 100, estimatedSamples: 1 })],
  ];
  for (const [label, fn] of badEstimators) {
    const pf = preflightExperimentWorkload({ sweepPointCount: 5, replicates: 4 }, { estimateWorkload: fn });
    eq(pf.ok, false, "H4 B04 fail-closed estimateWorkload (" + label + ")");
    eq(pf.code, "INVALID_WORKLOAD_ESTIMATE", "H4 B04 error code INVALID_WORKLOAD_ESTIMATE (" + label + ")");
  }
}
console.log("H4 B03/B04 sweep indexer & fail-closed preflight: ok");

// ======================================================== Pass H5 B16 & B17
{
  // B16: pre-aborted external AbortSignal settles BEFORE Worker creation or dispatch
  let workerCreated = 0;
  let postCount = 0;
  const preClient = createExperimentWorkerClient({
    workerFactory: () => {
      workerCreated++;
      return { postMessage() { postCount++; }, terminate() {} };
    },
  });
  const preAc = new AbortController();
  preAc.abort();
  const preStarted = "2026-12-23T08:00:00.000Z";
  const preRep = await preClient.run(getDefaultSmokeRecipe(), {
    signal: preAc.signal,
    startedAt: preStarted,
    runtimeProvenance: { commit: "b".repeat(40), dirty: false },
  });
  eq(workerCreated, 0, "H5 B16 pre-aborted signal never constructs Worker");
  eq(postCount, 0, "H5 B16 pre-aborted signal never dispatches postMessage");
  eq(preRep.status, "INCOMPLETE", "H5 B16 pre-aborted signal settles INCOMPLETE");
  eq(preRep.manifest.incompleteReason, "cancelled", "H5 B16 pre-aborted incompleteReason cancelled");
  eq(preRep.manifest.cancelled, true, "H5 B16 pre-aborted cancelled true");
  eq(preRep.manifest.startedAt, preStarted, "H5 B16 pre-aborted preserves original startedAt");
  eq(preRep.manifest.commit, "b".repeat(40), "H5 B16 pre-aborted preserves provenance commit");
  ok(verifyExperimentReportIntegrity(preRep).ok, "H5 B16 pre-aborted synthetic report passes integrity");
  preClient.dispose();

  // B16: worker identity + generation guard ignores messages from foreign/stale worker
  let mockW = null;
  const idClient = createExperimentWorkerClient({
    workerFactory: () => {
      mockW = { postMessage() {}, terminate() {} };
      return mockW;
    },
  });
  const pId = idClient.run(getDefaultSmokeRecipe(), { workerTimeoutMs: 5000 });
  const foreignWorker = { postMessage() {}, terminate() {} };
  idClient._deliverFromWorkerForTest(foreignWorker, { type: "result", runId: idClient.activeRunId, report: { status: "PASS" } });
  ok(idClient.staleMessageCount >= 1, "H5 B16 foreign worker message ignored and counted as stale");
  ok(idClient.activeRunId !== null, "H5 B16 run remains active after foreign worker message");
  idClient.cancel();
  const idRep = await pId;
  eq(idRep.status, "INCOMPLETE", "H5 B16 cancelled run settles INCOMPLETE");
  idClient.dispose();

  // B17: Deterministic injected-clock tests covering deadline exceeded at all 5 points:
  //   (a) before first sample
  //   (b) during sampling
  //   (c) after last sample
  //   (d) during finalization (after summarization)
  //   (e) before publication (after initial hash/manifest)
  const makeWallRecipe = (maxWallMs) => {
    const r = getDefaultSmokeRecipe();
    r.sweep = [{ name: "x", values: [0, 0.5, 1] }];
    r.replicates = 2; // 6 samples total, single chunk
    r.budget = { maxWallMs };
    return r;
  };
  const makeSeqClock = (times) => {
    let i = 0;
    return () => {
      const v = i < times.length ? times[i] : times[times.length - 1];
      i++;
      return v;
    };
  };

  // (a) before first sample: call 0 = t0 (0), call 1 = phase (a) check (100 >= 50)
  const repA = await runExperiment(makeWallRecipe(50), { nowMs: makeSeqClock([0, 100, 100]) });
  eq(repA.status, "INCOMPLETE", "H5 B17(a) before first sample -> INCOMPLETE");
  eq(repA.completedSamples, 0, "H5 B17(a) 0 samples completed");
  eq(repA.manifest.incompleteReason, "timeout", "H5 B17(a) incompleteReason timeout");
  eq(repA.manifest.cancelled, false, "H5 B17(a) timeout not conflated with cancelled");
  ok(verifyExperimentReportIntegrity(repA).ok, "H5 B17(a) report passes integrity");

  // (b) during sampling: call 0 = t0 (0), call 1 = phase (a) (1), call 2 = sliceStart (2),
  //     call 3 = sample 1 check (3), call 4 = sample 2 check (100 > 50)
  const repB = await runExperiment(makeWallRecipe(50), { nowMs: makeSeqClock([0, 1, 2, 3, 100, 100]) });
  eq(repB.status, "INCOMPLETE", "H5 B17(b) during sampling -> INCOMPLETE");
  ok(repB.completedSamples > 0 && repB.completedSamples < 6, "H5 B17(b) partial samples: " + repB.completedSamples);
  eq(repB.manifest.incompleteReason, "timeout", "H5 B17(b) incompleteReason timeout");
  eq(repB.manifest.cancelled, false, "H5 B17(b) cancelled false");
  ok(verifyExperimentReportIntegrity(repB).ok, "H5 B17(b) report passes integrity");

  // (c) after last sample: 6 samples in 1 slice -> calls:
  //     0:t0, 1:phase(a), 2:sliceStart, 3..7:in-loop checks (5 checks for inSlice=1..5), 8:phase(c) (100 > 50)
  const repC = await runExperiment(makeWallRecipe(50), { nowMs: makeSeqClock([0, 1, 2, 3, 4, 5, 6, 7, 100, 100]) });
  eq(repC.status, "INCOMPLETE", "H5 B17(c) after last sample -> INCOMPLETE");
  eq(repC.completedSamples, 6, "H5 B17(c) all 6 samples computed but deadline missed after last sample");
  eq(repC.manifest.incompleteReason, "timeout", "H5 B17(c) incompleteReason timeout");
  eq(repC.manifest.cancelled, false, "H5 B17(c) cancelled false");
  ok(verifyExperimentReportIntegrity(repC).ok, "H5 B17(c) report passes integrity");

  // (d) during finalization (after summarization): call 8 = phase(c) (8 <= 50), call 9 = phase(d) (100 > 50)
  const repD = await runExperiment(makeWallRecipe(50), { nowMs: makeSeqClock([0, 1, 2, 3, 4, 5, 6, 7, 8, 100, 100]) });
  eq(repD.status, "INCOMPLETE", "H5 B17(d) during finalization -> INCOMPLETE");
  eq(repD.completedSamples, 6, "H5 B17(d) all 6 samples computed, timed out during finalization");
  ok(repD.warnings.some((w) => w.includes("during finalization")), "H5 B17(d) warning notes finalization timeout");
  eq(repD.manifest.incompleteReason, "timeout", "H5 B17(d) incompleteReason timeout");
  eq(repD.manifest.cancelled, false, "H5 B17(d) cancelled false");
  ok(verifyExperimentReportIntegrity(repD).ok, "H5 B17(d) report passes integrity");

  // (e) before publication: call 9 = phase(d) (9 <= 50), call 10 = finalize elapsedMs (10), call 11 = pre-publish check (100 > 50)
  const repE = await runExperiment(makeWallRecipe(50), { nowMs: makeSeqClock([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100, 100]) });
  eq(repE.status, "INCOMPLETE", "H5 B17(e) before publication -> downgraded from PASS to INCOMPLETE");
  eq(repE.completedSamples, 6, "H5 B17(e) all 6 samples computed, downgraded before publication");
  ok(repE.warnings.some((w) => w.includes("before publication")), "H5 B17(e) warning notes pre-publication timeout");
  eq(repE.manifest.incompleteReason, "timeout", "H5 B17(e) incompleteReason timeout");
  eq(repE.manifest.cancelled, false, "H5 B17(e) cancelled false");
  ok(verifyExperimentReportIntegrity(repE).ok, "H5 B17(e) downgraded report rehashed and passes integrity");

  // B17: Supervisory Worker timeout outside the Worker terminates hung Worker cleanly
  let terminatedHung = false;
  const supClient = createExperimentWorkerClient({
    workerFactory: () => ({
      postMessage() { /* simulate hung worker that never replies */ },
      terminate() { terminatedHung = true; },
    }),
  });
  const supStarted = "2026-12-23T08:05:00.000Z";
  const supRep = await supClient.run(getDefaultSmokeRecipe(), {
    workerTimeoutMs: 40,
    startedAt: supStarted,
    runtimeProvenance: { commit: "c".repeat(40), dirty: false },
  });
  eq(terminatedHung, true, "H5 B17 supervisory timeout terminated hung Worker");
  eq(supRep.status, "INCOMPLETE", "H5 B17 supervisory timeout settles INCOMPLETE");
  eq(supRep.manifest.incompleteReason, "timeout", "H5 B17 supervisory timeout incompleteReason timeout");
  eq(supRep.manifest.cancelled, false, "H5 B17 supervisory timeout cancelled false");
  eq(supRep.manifest.startedAt, supStarted, "H5 B17 supervisory timeout preserves original startedAt");
  eq(supRep.manifest.commit, "c".repeat(40), "H5 B17 supervisory timeout preserves provenance");
  ok(verifyExperimentReportIntegrity(supRep).ok, "H5 B17 supervisory timeout report passes integrity");
  supClient.dispose();
}
console.log("H5 B16/B17 lifecycle, 5-phase injected clock & supervisory timeout: ok");

// ======================================================== Pass H6 B19, B20, B21
{
  const { snapshotRecipeForDispatch, buildSyntheticIncompleteReport } = await import("../site/fractals/experiments/worker.js");

  // ---- B19: original recipe validated BEFORE any snapshot/clone
  const mkBad = (mutate) => { const r = getDefaultSmokeRecipe(); mutate(r); return r; };
  const badCases = [
    ["unknown top-level key with undefined value", mkBad((r) => { r.unknownField = undefined; }), "NON_JSON_VALUE"],
    ["NaN inside extensions", mkBad((r) => { r.extensions = { bad: NaN }; }), "NON_FINITE_NUMBER"],
    ["Infinity inside extensions", mkBad((r) => { r.extensions = { bad: Infinity }; }), "NON_FINITE_NUMBER"],
    ["-Infinity inside extensions", mkBad((r) => { r.extensions = { nested: { bad: -Infinity } }; }), "NON_FINITE_NUMBER"],
    ["undefined value inside extensions", mkBad((r) => { r.extensions = { missing: undefined }; }), "NON_JSON_VALUE"],
    ["sparse sweep values array", mkBad((r) => { const v = [0, 0.5, 1]; delete v[1]; r.sweep = [{ name: "x", values: v }]; }), "SPARSE_ARRAY"],
    ["cyclic extensions", mkBad((r) => { const c = { a: 1 }; c.self = c; r.extensions = c; }), "CYCLIC_REFERENCE"],
  ];
  const errSig = (e) => JSON.stringify((e && e.errors ? e.errors : []).map((x) => [x.path, x.code]));
  for (const [label, bad, code] of badCases) {
    let directErr = null;
    try { await runExperiment(bad); } catch (e) { directErr = e; }
    ok(directErr instanceof ExperimentRecipeError, "H6 B19 direct runExperiment rejects " + label);
    ok(directErr && directErr.errors.some((x) => x.code === code), "H6 B19 direct rejection code " + code + " for " + label);

    let posted = 0;
    let created = 0;
    const c = createExperimentWorkerClient({
      workerFactory: () => { created++; return { postMessage() { posted++; }, terminate() {} }; },
    });
    let workerErr = null;
    try { await c.run(bad); } catch (e) { workerErr = e; }
    ok(workerErr instanceof ExperimentRecipeError, "H6 B19 worker client rejects " + label);
    eq(errSig(workerErr), errSig(directErr), "H6 B19 worker rejection identical to direct rejection for " + label);
    eq(posted, 0, "H6 B19 invalid recipe never dispatched to Worker for " + label);
    eq(created, 0, "H6 B19 invalid recipe never constructs Worker for " + label);
    c.dispose();

    const inlineC = createExperimentWorkerClient({ fallbackInline: true, workerFactory: () => null });
    let inlineErr = null;
    try { await inlineC.run(bad); } catch (e) { inlineErr = e; }
    eq(errSig(inlineErr), errSig(directErr), "H6 B19 inline fallback rejection identical to direct for " + label);
    inlineC.dispose();

    const pre = new AbortController();
    pre.abort();
    const preC = createExperimentWorkerClient({ workerFactory: () => ({ postMessage() {}, terminate() {} }) });
    let preErr = null;
    try { await preC.run(bad, { signal: pre.signal }); } catch (e) { preErr = e; }
    eq(errSig(preErr), errSig(directErr), "H6 B19 pre-aborted invalid recipe rejected identically for " + label);
    preC.dispose();

    let synthErr = null;
    try { await buildSyntheticIncompleteReport(bad, {}); } catch (e) { synthErr = e; }
    ok(synthErr && synthErr.errors && synthErr.errors.some((x) => x.code === code), "H6 B19 synthetic report builder rejects " + label);
  }

  // Reverse-mutation demonstration: the old JSON round-trip snapshot hid these defects.
  const undefRecipe = mkBad((r) => { r.unknownField = undefined; });
  ok(!Object.hasOwn(JSON.parse(JSON.stringify(undefRecipe)), "unknownField"), "H6 B19 reverse check: JSON round trip drops undefined unknown key");
  const nanRecipe = mkBad((r) => { r.extensions = { bad: NaN }; });
  eq(JSON.parse(JSON.stringify(nanRecipe)).extensions.bad, null, "H6 B19 reverse check: JSON round trip turns NaN into null");

  // Snapshot is the validated normalized recipe without derived sweepPointCount, detached from input.
  const good = getDefaultSmokeRecipe();
  const snap = snapshotRecipeForDispatch(good);
  ok(!Object.hasOwn(snap, "sweepPointCount"), "H6 B19 snapshot omits derived sweepPointCount");
  good.replicates = 99;
  ok(snap.replicates !== 99, "H6 B19 snapshot detached from caller recipe");
  const snapRep = await runExperiment(snap);
  eq(snapRep.status, "PASS", "H6 B19 normalized snapshot runs cleanly through runExperiment");
  eq(snapRep.resultHash, (await runExperiment(getDefaultSmokeRecipe())).resultHash, "H6 B19 snapshot preserves resultHash");

  // Invalid recipe does not supersede an active run.
  let term = 0;
  const keep = createExperimentWorkerClient({ workerFactory: () => ({ postMessage() {}, terminate() { term++; } }) });
  const pKeep = keep.run(getDefaultSmokeRecipe(), { workerTimeoutMs: 5000 });
  const keepId = keep.activeRunId;
  let invErr = null;
  try { await keep.run(undefRecipe); } catch (e) { invErr = e; }
  ok(invErr instanceof ExperimentRecipeError, "H6 B19 invalid recipe rejected while another run is active");
  eq(keep.activeRunId, keepId, "H6 B19 invalid recipe does not supersede the active run");
  eq(term, 0, "H6 B19 invalid recipe does not terminate the active Worker");
  keep.cancel();
  await pKeep;
  keep.dispose();

  // Browser entrypoints (drawer, /research) must not JSON-clone caller recipes before validation.
  const drawerSrc = readFileSync(join(ROOT, "site/fractals/experiments/drawer.js"), "utf8");
  const researchSrc = readFileSync(join(ROOT, "site/research.js"), "utf8");
  const workerSrc = readFileSync(join(ROOT, "site/fractals/experiments/worker.js"), "utf8");
  for (const [name, src] of [["drawer.js", drawerSrc], ["research.js", researchSrc], ["worker.js", workerSrc]]) {
    ok(!/JSON\.parse\(JSON\.stringify\((p|o)\s*(&&\s*o)?\.recipe\)\)/.test(src), "H6 B19 " + name + " does not JSON-clone caller recipe");
    ok(!/recipeSnapshot = JSON\.parse\(JSON\.stringify\(recipe\)\)/.test(src), "H6 B19 " + name + " does not JSON-clone recipe before validation");
    ok(!/safeCloneRecipe/.test(src), "H6 B19 " + name + " has no pre-validation safeCloneRecipe");
  }
  ok(drawerSrc.includes("snapshotRecipeForDispatch(recipe)") && researchSrc.includes("snapshotRecipeForDispatch(recipe)"),
    "H6 B19 drawer and /research snapshot through validated snapshotRecipeForDispatch");
  ok(drawerSrc.includes("activeRunCleanup") && (researchSrc.includes("activeRunCleanup") || researchSrc.includes("slot.cleanup")),
    "H6 B19 superseded drawer and /research runs release external abort listeners");
  ok(researchSrc.includes("createPortalExecutionController"),
    "B25 /research uses headless per-slot execution controller");

  // ---- B20: 6th injected-clock test, deadline exceeded after validation before publication
  const makeWallRecipe6 = (maxWallMs) => {
    const r = getDefaultSmokeRecipe();
    r.sweep = [{ name: "x", values: [0, 0.5, 1] }];
    r.replicates = 2;
    r.budget = { maxWallMs };
    return r;
  };
  const makeSeqClock6 = (times) => {
    let i = 0;
    return () => { const v = i < times.length ? times[i] : times[times.length - 1]; i++; return v; };
  };
  // calls: 0:t0, 1:phase(a), 2:sliceStart, 3..7:in-slice checks, 8:phase(c), 9:phase(d),
  //        10:finalize elapsed (10 <= 50), 11:post-validation elapsed refresh (100 > 50), 12:publication check
  const repF = await runExperiment(makeWallRecipe6(50), { nowMs: makeSeqClock6([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100, 100]) });
  eq(repF.status, "INCOMPLETE", "H6 B20(f) deadline exceeded after validation -> INCOMPLETE");
  eq(repF.completedSamples, 6, "H6 B20(f) all samples computed");
  ok(repF.warnings.some((w) => w.includes("after validation")), "H6 B20(f) warning notes post-validation timeout");
  eq(repF.manifest.incompleteReason, "timeout", "H6 B20(f) incompleteReason timeout");
  eq(repF.manifest.cancelled, false, "H6 B20(f) cancelled false");
  ok(repF.elapsedMs >= 100, "H6 B20(f) elapsedMs includes post-validation time: " + repF.elapsedMs);
  eq(repF.manifest.elapsedMs, repF.elapsedMs, "H6 B20(f) manifest elapsedMs matches report");
  ok(validateExperimentReport(repF).ok, "H6 B20(f) downgraded report structurally valid");
  ok(verifyExperimentReportIntegrity(repF).ok, "H6 B20(f) downgraded report rehashed and passes integrity");

  // Control: same clock positions but post-validation refresh still within budget stays PASS,
  // and elapsedMs reflects the post-validation refresh rather than the pre-validation value.
  const repCtl = await runExperiment(makeWallRecipe6(50), { nowMs: makeSeqClock6([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21]) });
  eq(repCtl.status, "PASS", "H6 B20 control within budget stays PASS");
  eq(repCtl.elapsedMs, 20, "H6 B20 elapsedMs updated after validation (got " + repCtl.elapsedMs + ")");
  eq(repCtl.manifest.elapsedMs, 20, "H6 B20 manifest elapsedMs updated after validation");
  ok(verifyExperimentReportIntegrity(repCtl).ok, "H6 B20 control passes integrity");

  // Boundary: validation itself pushing elapsed exactly to maxWallMs is not overdue (> deadline),
  // matching the existing strict '>' publication check.
  const repEq = await runExperiment(makeWallRecipe6(50), { nowMs: makeSeqClock6([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 50, 50]) });
  eq(repEq.status, "PASS", "H6 B20 elapsed exactly maxWallMs after validation stays PASS");

  // ---- B21: failed metadata fetch { commit: null, ... } is not authoritative
  const failedFetch = { commit: null, assetVersion: null, releaseStatus: null, build: null };
  const rNull = await runExperiment(getDefaultSmokeRecipe(), { runtimeProvenance: failedFetch });
  eq(rNull.manifest.provenanceTrust, "unknown", "H6 B21 failed metadata fetch provenanceTrust unknown");
  eq(rNull.manifest.authoritative, false, "H6 B21 failed metadata fetch authoritative false");
  eq(rNull.manifest.commitSource, "none", "H6 B21 failed metadata fetch commitSource none");
  eq(rNull.manifest.commit, null, "H6 B21 failed metadata fetch commit null");
  const rEmpty = await runExperiment(getDefaultSmokeRecipe(), { runtimeProvenance: { commit: "", dirty: null } });
  eq(rEmpty.manifest.provenanceTrust, "unknown", "H6 B21 empty runtime commit provenanceTrust unknown");
  eq(rEmpty.manifest.authoritative, false, "H6 B21 empty runtime commit authoritative false");
  const rNullCaller = await runExperiment(getDefaultSmokeRecipe(), { runtimeProvenance: failedFetch, manifest: { commit: "deadbeef" } });
  eq(rNullCaller.manifest.provenanceTrust, "self-reported", "H6 B21 null runtime commit falls back to caller self-reported");
  eq(rNullCaller.manifest.authoritative, false, "H6 B21 caller fallback authoritative false");
  const rGood = await runExperiment(getDefaultSmokeRecipe(), { runtimeProvenance: { commit: "a".repeat(40), dirty: false } });
  eq(rGood.manifest.provenanceTrust, "authoritative", "H6 B21 valid runtime commit remains authoritative");
  eq(rGood.manifest.authoritative, true, "H6 B21 valid runtime commit authoritative true");

  // B21: synthetic cancelled reports record actual elapsed time from original run start
  const synthStartMs = performance.now() - 250;
  const synthMono = await buildSyntheticIncompleteReport(getDefaultSmokeRecipe(), {
    startedAt: new Date(Date.now() - 250).toISOString(),
    startedAtMs: synthStartMs,
    incompleteReason: "cancelled",
  });
  eq(synthMono.status, "INCOMPLETE", "H6 B21 synthetic cancelled report INCOMPLETE");
  ok(synthMono.elapsedMs >= 250, "H6 B21 synthetic report elapsedMs from original monotonic start >= 250 (got " + synthMono.elapsedMs + ")");
  ok(synthMono.manifest.elapsedMs >= 250, "H6 B21 synthetic manifest elapsedMs from original start >= 250");
  ok(verifyExperimentReportIntegrity(synthMono).ok, "H6 B21 synthetic report passes integrity");

  const synthIso = await buildSyntheticIncompleteReport(getDefaultSmokeRecipe(), {
    startedAt: new Date(Date.now() - 400).toISOString(),
    incompleteReason: "cancelled",
  });
  ok(synthIso.elapsedMs >= 390, "H6 B21 synthetic report elapsedMs from original startedAt ISO >= 390 (got " + synthIso.elapsedMs + ")");

  // Worker client cancel path: synthetic report carries elapsed from the client run start.
  const cancelClient = createExperimentWorkerClient({ workerFactory: () => ({ postMessage() {}, terminate() {} }) });
  const pCancel = cancelClient.run(getDefaultSmokeRecipe(), { workerTimeoutMs: 5000 });
  await new Promise((res) => setTimeout(res, 60));
  cancelClient.cancel();
  const cancelRep = await pCancel;
  eq(cancelRep.status, "INCOMPLETE", "H6 B21 client cancel settles INCOMPLETE");
  ok(cancelRep.elapsedMs >= 50, "H6 B21 client cancel synthetic elapsedMs from run start >= 50 (got " + cancelRep.elapsedMs + ")");
  eq(cancelRep.manifest.elapsedMs, cancelRep.elapsedMs, "H6 B21 client cancel manifest elapsedMs matches report");
  cancelClient.dispose();

  // Pre-aborted dispatch with an explicit original start in the past.
  const preC2 = createExperimentWorkerClient({ workerFactory: () => ({ postMessage() {}, terminate() {} }) });
  const preAc2 = new AbortController();
  preAc2.abort();
  const preRep2 = await preC2.run(getDefaultSmokeRecipe(), { signal: preAc2.signal, startedAtMs: performance.now() - 120 });
  ok(preRep2.elapsedMs >= 120, "H6 B21 pre-aborted synthetic elapsedMs from original start >= 120 (got " + preRep2.elapsedMs + ")");
  ok(preRep2.elapsedMs >= 0, "H6 B21 synthetic elapsedMs non-negative");
  preC2.dispose();

  // H6 sign-off fix 1: placeholder commit ("stamped-at-deploy") is NOT treated as authoritative commit provenance.
  const rPlaceholderOnly = await runExperiment(getDefaultSmokeRecipe(), {
    runtimeProvenance: { commit: "stamped-at-deploy" },
  });
  eq(rPlaceholderOnly.manifest.commitSource, "none", "H6 sign-off: placeholder commitSource is none");
  eq(rPlaceholderOnly.manifest.provenanceTrust, "unknown", "H6 sign-off: placeholder-only provenanceTrust is unknown");
  eq(rPlaceholderOnly.manifest.authoritative, false, "H6 sign-off: placeholder-only authoritative is false");

  const rPlaceholderWithMeta = await runExperiment(getDefaultSmokeRecipe(), {
    runtimeProvenance: { commit: "stamped-at-deploy", assetVersion: "v57", releaseStatus: "preview" },
  });
  eq(rPlaceholderWithMeta.manifest.commitSource, "none", "H6 sign-off: placeholder commit with valid metadata still has commitSource none");
  eq(rPlaceholderWithMeta.manifest.provenanceTrust, "authoritative", "H6 sign-off: valid runtime metadata keeps provenanceTrust authoritative");

  const rValidSha = await runExperiment(getDefaultSmokeRecipe(), {
    runtimeProvenance: { commit: "0123456789abcdef0123456789abcdef01234567" },
  });
  eq(rValidSha.manifest.commitSource, "runtime-provenance", "H6 sign-off: 40-char hex SHA has commitSource runtime-provenance");
  eq(rValidSha.manifest.provenanceTrust, "authoritative", "H6 sign-off: 40-char hex SHA provenanceTrust authoritative");
  eq(rValidSha.manifest.authoritative, true, "H6 sign-off: 40-char hex SHA authoritative true");

  // H6 sign-off fix 2: drawer.js dispose() invokes and clears activeRunCleanup.
  const drawerDisposeSrc = readFileSync(join(ROOT, "site", "fractals", "experiments", "drawer.js"), "utf8");
  const disposeIdx = drawerDisposeSrc.indexOf("function dispose()");
  ok(disposeIdx > 0, "H6 sign-off: drawer.js defines dispose()");
  const disposeBody = drawerDisposeSrc.slice(disposeIdx, disposeIdx + 900);
  ok(disposeBody.includes("activeRunCleanup"), "H6 sign-off: drawer.js dispose() invokes activeRunCleanup");
}
console.log("H6 B19/B20/B21 recipe snapshot, post-validation deadline & provenance: ok");

rmSync(TMP, { recursive: true, force: true });

// ---------- Gate A Finding 01: Backend provenance, CLI/Worker rejection, & concrete executor dispatch ----------
{
  // Unavailable backends (webgl2-f32, cpu-mpmath, unknown) rejected in runExperiment, CLI, and Worker client
  const badBackends = [
    { id: "EXP-03-001", backend: "webgl2-f32", precision: "float32" },
    { id: "EXP-01-001", backend: "cpu-mpmath", precision: "mpmath" },
    { id: "EXP-03-001", backend: "nonexistent-backend", precision: "float64" },
  ];
  for (const bb of badBackends) {
    const rec = Object.assign({}, createDefaultRecipe(bb.id), { backend: bb.backend, precision: bb.precision });
    let directRejected = false;
    try { await runExperiment(rec); } catch (e) { directRejected = e instanceof ExperimentRecipeError; }
    ok(directRejected, "Gate-A F01: runExperiment rejects unavailable backend " + bb.backend);

    const wClient = createExperimentWorkerClient({ fallbackInline: true, workerFactory: () => null });
    let workerRejected = false;
    try { await wClient.run(rec); } catch (e) { workerRejected = e instanceof ExperimentRecipeError; }
    ok(workerRejected, "Gate-A F01: worker client rejects unavailable backend " + bb.backend);
    wClient.dispose();

    const gateTmp = mkdtempSync(join(tmpdir(), "gate-a-"));
    try {
      const rp = join(gateTmp, "bad-backend-" + bb.backend + ".json");
      const op = join(gateTmp, "bad-backend-" + bb.backend + "-out.json");
      writeFileSync(rp, JSON.stringify(rec));
      const cliRes = cli(["experiment", "run", "--recipe", rp, "--out", op]);
      ok(cliRes.status !== 0, "Gate-A F01: CLI rejects unavailable backend " + bb.backend);
    } finally {
      rmSync(gateTmp, { recursive: true, force: true });
    }
  }

  // Unavailable concrete executor returns UNSUPPORTED with 0 completed samples
  const smokeRec = getDefaultSmokeRecipe();
  const unavailRep = await runExperiment(smokeRec, {
    executor: {
      backend: "cpu-f64",
      defaultPrecision: "float64",
      implementationVersion: "1.0.0",
      isAvailable: () => false,
      executeSample: () => { throw new Error("should not execute"); },
      summarize: () => ({}),
    },
  });
  eq(unavailRep.status, "UNSUPPORTED", "Gate-A F01: unavailable concrete executor returns UNSUPPORTED");
  eq(unavailRep.completedSamples, 0, "Gate-A F01: UNSUPPORTED report has 0 completedSamples");
  eq(unavailRep.results.length, 0, "Gate-A F01: UNSUPPORTED report has 0 results");

  // Direct concrete executor dispatch & provenance reporting
  let execCalls = 0;
  const baseExp03 = createDefaultRecipe("EXP-03-001");
  baseExp03.sweep = [{ name: "scale", values: [-2.0] }, { name: "fudge", values: [0.5] }];
  baseExp03.replicates = 1;
  const realExp03 = getExperimentById("EXP-03-001");
  const realExec = realExp03.executors["cpu-f64"];
  const dispatched = await runExperiment(baseExp03, {
    executionMode: "cli",
    executor: {
      backend: realExec.backend,
      defaultPrecision: realExec.defaultPrecision,
      implementationVersion: "1.4.0-exec-test",
      isAvailable: () => true,
      executeSample: (ctx) => { execCalls++; return realExec.executeSample(ctx); },
      summarize: realExec.summarize,
      evaluateStatus: realExec.evaluateStatus,
      reportProvenance: (rec, mode) => ({
        backend: "cpu-f64",
        precision: rec.precision,
        implementationVersion: "1.4.0-exec-test",
        executionMode: mode,
      }),
    },
  });
  eq(execCalls, 1, "Gate-A F01: concrete executor executeSample dispatched directly");
  eq(dispatched.status, "PASS", "Gate-A F01: concrete executor dispatch completes PASS");
  eq(dispatched.manifest.backend, "cpu-f64", "Gate-A F01: manifest.backend reported by executor");
  eq(dispatched.manifest.precision, "float64", "Gate-A F01: manifest.precision reported by executor");
  eq(dispatched.manifest.experimentImplementationVersion, "1.4.0-exec-test", "Gate-A F01: manifest.experimentImplementationVersion reported by executor");
  eq(dispatched.manifest.executionMode, "cli", "Gate-A F01: manifest.executionMode reported by executor");
  // Cleanup audit: executor reportProvenance takes precision from executor metadata, not recipe.precision
  const provFromExec = realExec.reportProvenance({ precision: "float32" }, "cli");
  eq(provFromExec.precision, "float64", "executor reportProvenance uses executor precision, not recipe.precision");
  eq(realExec.precision, "float64", "executor exposes precision metadata");

  // Cleanup audit: invalid or mismatched options.executor returns UNSUPPORTED with 0 samples
  const badExecRep = await runExperiment(smokeRec, { executor: { backend: "cpu-f64" } });
  eq(badExecRep.status, "UNSUPPORTED", "invalid injected executor returns UNSUPPORTED");
  eq(badExecRep.completedSamples, 0, "invalid injected executor has 0 completedSamples");
  const mismatchExecRep = await runExperiment(smokeRec, {
    executor: {
      backend: "cpu-exact",
      executeSample: () => { throw new Error("should not execute"); },
      summarize: () => ({}),
    },
  });
  eq(mismatchExecRep.status, "UNSUPPORTED", "mismatched backend injected executor returns UNSUPPORTED");
  eq(mismatchExecRep.completedSamples, 0, "mismatched backend injected executor has 0 completedSamples");

  // Cleanup audit: exportReportLatex plots a genuine measured column (never a recipe parameter or swept axis) on all 15 default recipes
  {
    const { exportReportLatex } = await import("../site/fractals/experiments/export.js");
    const allIds = ["EXP-00-SMOKE", ...Array.from({ length: 14 }, (_, i) => "EXP-" + String(i + 1).padStart(2, "0") + "-001")];
    for (const id of allIds) {
      const defRec = createDefaultRecipe(id);
      const rep = await runExperiment(defRec);
      const tex = exportReportLatex(rep);
      const ym = tex.match(/ylabel=\{([^}]+)\}/);
      ok(!!ym, id + " TeX export contains ylabel");
      const plottedKey = ym[1].replace(/\\_/g, "_");
      const paramKeys = Object.keys(defRec.parameters || {});
      const sweptKeys = (defRec.sweep || []).map((a) => a.name);
      ok(!paramKeys.includes(plottedKey), id + " TeX ylabel (" + plottedKey + ") is not a recipe parameter");
      ok(!sweptKeys.includes(plottedKey), id + " TeX ylabel (" + plottedKey + ") is not a swept axis");
      ok(rep.results.some((r) => typeof r[plottedKey] === "number" && Number.isFinite(r[plottedKey])),
        id + " TeX ylabel (" + plottedKey + ") is a measured finite numeric sample column");
    }
  }
}
console.log("Gate A Finding 01 CLI/Worker/executor checks: ok");

console.log("test_experiment_runner: " + checks + " checks passed");







