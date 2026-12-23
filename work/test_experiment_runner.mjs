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
  runExperiment, getDefaultSmokeRecipe, DEFAULT_SMOKE_RECIPE, expandSweep, ExperimentRecipeError,
} from "../site/fractals/experiments/runner.js";
import { createExperimentWorkerClient, isWorkerScope } from "../site/fractals/experiments/worker.js";
import {
  exportReportJson, exportReportCsv, exportReportLatex, csvEscapeField, NonFiniteExportError,
} from "../site/fractals/experiments/export.js";
import { validateExperimentReport } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";
import { listResearchExperiments } from "../site/fractals/experiments/registry.js";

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

// ------------------------------------------------------------ NOT_IMPLEMENTED
for (const e of listResearchExperiments()) {
  const rep = await runExperiment({ experimentSchemaVersion: 1, experimentId: e.id, backend: e.backends[0] });
  eq(rep.status, "NOT_IMPLEMENTED", e.id + " is NOT_IMPLEMENTED");
  eq(rep.completedSamples, 0, e.id + " computed no samples");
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
  const header = csv.split("\r\n")[0].split(",");
  eq(header.slice(0, 6).join(","), "experimentId,status,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple", "csv deterministic leading columns");
  eq(exportReportCsv(tricky), csv, "csv deterministic");

  const tex0 = exportReportLatex(base);
  ok(tex0.includes("\\begin{tabular}"), "latex table present");
  ok(tex0.includes("\\addplot"), "pgfplots present");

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
  writeFileSync(ni, JSON.stringify({ experimentSchemaVersion: 1, experimentId: "EXP-07-001" }));
  const niRun = cli(["experiment", "run", "--recipe", ni]);
  eq(niRun.status, 0, "not implemented recipe runs");
  eq(JSON.parse(niRun.stdout).status, "NOT_IMPLEMENTED", "cli reports NOT_IMPLEMENTED");

  // Existing commands still work.
  eq(cli(["list"]).status, 0, "legacy list");
  eq(cli(["list", "--json"]).status, 0, "legacy list json");
  eq(cli(["run", "01", "--format", "json"]).status, 0, "legacy run");
  eq(cli(["recipe", "03"]).status, 0, "legacy recipe");
  eq(cli(["sweep", "02", "--param", "a", "--from", "0", "--to", "1", "--steps", "3"]).status, 0, "legacy sweep");
  const ver = cli(["verify", "--json"]);
  ok(ver.status === 0 || ver.status === 1, "legacy verify runs");
  eq(cli(["--help"]).status, 0, "legacy help");
  eq(cli(["bogus"]).status, 2, "unknown command exit 2");
  eq(cli(["list", "--bogus"]).status, 2, "unknown flag exit 2");
}

rmSync(TMP, { recursive: true, force: true });
console.log("test_experiment_runner: " + checks + " checks passed");
