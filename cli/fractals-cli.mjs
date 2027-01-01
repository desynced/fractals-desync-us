#!/usr/bin/env node
/* Headless math CLI for fractals.desync.us.
 * Zero DOM, zero WebGL, zero npm dependencies.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { spawnSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { statSync } from "node:fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { INVARIANTS, runAllInvariants, runInvariant } from "../site/fractals/invariants.js";
import { runPropertySweeps } from "../site/fractals/property-sweeps.js";
import { catalogRows, resolveEntry, runKernel, flattenRow, assertKernelParam, toKernelParams, recipeInputs, parseModelFlag, isModelFlag, checkSeed } from "./kernels.mjs";
import { buildRecipeObject, CLI_VIEWER_ALIASES, hasViewerSeed, VIEWER_SEED_DEFAULTS } from "../site/fractals/recipe.js";
import { listAllExperiments, getExperimentById, createDefaultRecipe } from "../site/fractals/experiments/registry.js";
import { validateExperimentReportStructure, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { exportReportCsv, exportReportLatex, exportReportJson } from "../site/fractals/experiments/export.js";
import {
  CUSTOM_ORIGIN, CUSTOM_RUNNER_VERSION, CUSTOM_RUNNER_HERMITE_VERSION, CUSTOM_RUNNER_VERSIONS,
  MG_HERMITE_METHOD_ID, MAX_RECIPE_BYTES, utf8ByteLength, runCustomRecipe, canonicalJson,
} from "../site/fractals/research/custom-runner-core.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readBuildMeta() {
  try {
    return JSON.parse(readFileSync(join(ROOT, "site/build-meta.json"), "utf8"));
  } catch (_) {
    return { assetVersion: "v57", commit: null };
  }
}

process.stdout.on("error", (err) => {
  if (err && (err.code === "EPIPE" || err.code === "EOF")) process.exit(0);
});

function printHelp() {
  const lines = [
    "fractals-cli - headless math engine for fractals.desync.us",
    "",
    "Usage:",
    "  node cli/fractals-cli.mjs list [--json]",
    "  node cli/fractals-cli.mjs run <entry> [--param key=val] [--recipe file.json] [--seed n] [--format json|csv]",
    "  node cli/fractals-cli.mjs recipe <entry> [--param key=val] [--seed n]",
    "  node cli/fractals-cli.mjs sweep <entry> --param name --from a --to b --steps n [--seed n] [--format csv|json]",
    "  node cli/fractals-cli.mjs sweep <entry> --param name --values v1,v2,... [--format csv|json]",
    "  node cli/fractals-cli.mjs verify [entry] [--profile quick|extended] [--seed n] [--json]",
    "  node cli/fractals-cli.mjs experiments list [--include-smoke]",
    "  node cli/fractals-cli.mjs experiments describe <id>",
    "  node cli/fractals-cli.mjs experiment run --recipe <file> [--out <file>]",
    "  node cli/fractals-cli.mjs experiment validate <report.json>",
    "  node cli/fractals-cli.mjs experiment export <report.json> --format json|csv|tex [--out <file>]",
    "  node cli/fractals-cli.mjs run-custom <recipe.json>",
    "  node cli/fractals-cli.mjs verify-receipt <receipt.json>",
    "  node cli/fractals-cli.mjs --verify-receipt <receipt.json>",
    "",
    "Entries accept 01..18 or a slug. Output is plain ASCII.",
    "resultScope is viewer when the row replays the viewer model, or diagnostic",
    "when the kernel is a separate probe. unmodeledViewerFields lists inputs it ignores.",
  ];
  process.stdout.write(lines.join("\n") + "\n");
}

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseDecimal(raw, label) {
  const s = raw == null ? "" : String(raw).trim();
  if (s === "") throw new Error("Empty value for " + label);
  const n = DECIMAL.test(s) ? Number(s) : NaN;
  if (!Number.isFinite(n)) throw new Error("Invalid numeric value for " + label + ": " + s);
  return n;
}

function parseFlagParams(entry, flags) {
  const out = {};
  for (const k of Object.keys(flags)) {
    assertKernelParam(entry, k);
    const typed = parseModelFlag(entry, k, flags[k]);
    out[k] = typed !== undefined ? typed : parseDecimal(flags[k], "parameter " + k);
  }
  return out;
}

// --seed and --param seed=n name the same input.
function takeFlagSeed(entry, flags, seed) {
  if (!hasViewerSeed(entry.slug) || flags.seed == null) return seed;
  const s = flags.seed;
  delete flags.seed;
  if (seed != null && seed !== s) throw new Error("Conflicting --seed (" + seed + ") and --param seed (" + s + ")");
  return s;
}

// Names that set the same kernel input (primary name and its alias).
function aliasesOf(entry, name) {
  if (entry.entry === "18" && (name === "prime" || name === "primeIdx")) return ["prime", "primeIdx"];
  for (const a of CLI_VIEWER_ALIASES[entry.slug] || []) if (a.cli === name || a.viewer === name) return [a.cli, a.viewer];
  return [name];
}

function dropAliases(entry, target, incoming) {
  for (const k of Object.keys(incoming)) for (const n of aliasesOf(entry, k)) delete target[n];
}

function parseArgs(argv) {
  const out = { _: [], param: {}, recipe: null, out: null, includeSmoke: false, values: null, json: false, format: null, seed: null, from: null, to: null, steps: null, sweepParam: null, profile: "quick" };
  out.seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--") && a !== "--param" && a !== "--help" && a !== "--verify-receipt") {
      if (out.seen.has(a)) throw new Error("Duplicate flag " + a);
      out.seen.add(a);
    }
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--verify-receipt") out._.push(a);
    else if (a === "--json") out.json = true;
    else if (a === "--format") out.format = argv[++i];
    else if (a === "--recipe") out.recipe = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--include-smoke") out.includeSmoke = true;
    else if (a === "--seed") out.seed = parseDecimal(argv[++i], "--seed");
    else if (a === "--profile") out.profile = String(argv[++i] || "quick");
    else if (a === "--from") out.from = parseDecimal(argv[++i], "--from");
    else if (a === "--to") out.to = parseDecimal(argv[++i], "--to");
    else if (a === "--steps") out.steps = parseDecimal(argv[++i], "--steps");
    else if (a === "--values") out.values = String(argv[++i] || "").split(",").map((s) => parseDecimal(s, "--values"));
    else if (a === "--param") {
      const raw = String(argv[++i] || "");
      if (!raw || raw.startsWith("--")) throw new Error("--param needs a value");
      const eq = raw.indexOf("=");
      if (eq >= 0) {
        const key = raw.slice(0, eq);
        if (!key) throw new Error("--param needs key=value (got " + raw + ")");
        if (Object.prototype.hasOwnProperty.call(out.param, key)) throw new Error("Duplicate --param " + key);
        Object.defineProperty(out.param, key, { value: raw.slice(eq + 1), enumerable: true, configurable: true, writable: true });
      } else {
        if (out.sweepParam !== null) throw new Error("--param needs key=value (got " + out.sweepParam + " and " + raw + ")");
        out.sweepParam = raw;
      }
    } else if (a.startsWith("-")) {
      throw new Error("unknown flag " + a);
    } else out._.push(a);
  }
  return out;
}

function csvEscape(v) {
  const s = v == null ? "" : String(v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function toCsv(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const lines = [cols.join(",")];
  for (let i = 0; i < rows.length; i++) {
    lines.push(cols.map((c) => csvEscape(rows[i][c])).join(","));
  }
  return lines.join("\n") + "\n";
}

function writeOut(text) {
  process.stdout.write(text);
}

function cmdList(opts) {
  const rows = catalogRows();
  if (opts.json) {
    writeOut(JSON.stringify(rows, null, 2) + "\n");
    return 0;
  }
  const invStrs = rows.map((r) => (r.invariants.length ? r.invariants.join(",") : "-"));
  const wEntry = Math.max(6, "ENTRY".length + 2, ...rows.map((r) => r.entry.length + 2));
  const wTrack = Math.max(11, "TRACK".length + 2, ...rows.map((r) => r.track.length + 2));
  const wKernel = Math.max(17, "KERNEL".length + 2, ...rows.map((r) => r.kernel.length + 2));
  const wInv = Math.max(27, "INVARIANTS".length + 2, ...invStrs.map((v) => v.length + 2));
  writeOut(
    "ENTRY".padEnd(wEntry) +
    "TRACK".padEnd(wTrack) +
    "KERNEL".padEnd(wKernel) +
    "INVARIANTS".padEnd(wInv) +
    "SLUG\n",
  );
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    writeOut(
      r.entry.padEnd(wEntry) +
      r.track.padEnd(wTrack) +
      r.kernel.padEnd(wKernel) +
      invStrs[i].padEnd(wInv) +
      r.slug + "\n",
    );
  }
  return 0;
}

function cmdRun(opts) {
  if (opts.sweepParam !== null) throw new Error("run --param needs key=value (got " + opts.sweepParam + ")");
  const explicitToken = opts._[1];
  let seed = opts.seed;
  let explicitEntry = null;
  if (explicitToken !== undefined && explicitToken !== null && String(explicitToken).trim() !== "") {
    explicitEntry = resolveEntry(explicitToken);
    if (!explicitEntry) throw new Error("unknown entry: " + String(explicitToken));
  }
  let recipeEntry = null;
  let params = {};
  let recipeSeed = null;
  if (opts.recipe !== null) {
    if (!opts.recipe) throw new Error("--recipe needs a file path");
    const inputs = recipeInputs(readCappedFile(opts.recipe, "recipe", MAX_RECIPE_BYTES), explicitEntry, explicitToken);
    for (const w of inputs.warnings) if (w.startsWith("legacy export")) process.stderr.write(w + "\n");
    recipeEntry = inputs.entry;
    params = inputs.params;
    recipeSeed = inputs.seed;
  }
  const entry = explicitEntry || recipeEntry;
  if (!entry) throw new Error("unknown entry");
  const flagInput = parseFlagParams(entry, opts.param);
  seed = takeFlagSeed(entry, flagInput, seed);
  if (seed == null && recipeSeed != null) seed = recipeSeed;
  const mapped = toKernelParams(entry, flagInput);
  dropAliases(entry, params, flagInput);
  Object.assign(params, mapped);
  const format = opts.format || "json";
  if (opts.json && format !== "json") throw new Error("--json conflicts with --format " + format);
  if (format !== "json" && format !== "csv") throw new Error("unknown --format " + format);
  const row = flattenRow(runKernel(entry, params, seed));
  if (format === "csv") writeOut(toCsv([row]));
  else writeOut(JSON.stringify(row, null, 2) + "\n");
  return 0;
}

function cmdRecipe(opts) {
  const entry = resolveEntry(opts._[1]);
  if (!entry) throw new Error("unknown entry");
  if (opts.sweepParam !== null) throw new Error("recipe --param needs key=value (got " + opts.sweepParam + ")");
  const params = parseFlagParams(entry, opts.param);
  let seed = takeFlagSeed(entry, params, opts.seed);
  if (seed == null) seed = hasViewerSeed(entry.slug) ? VIEWER_SEED_DEFAULTS[entry.slug] : 1;
  // Validate parameters against the kernel before emitting a recipe
  runKernel(entry, toKernelParams(entry, params), seed);
  const meta = readBuildMeta();
  const recipeParams = Object.assign({}, params);
  if (hasViewerSeed(entry.slug)) recipeParams.seed = seed;
  if (entry.entry === "18" && Object.prototype.hasOwnProperty.call(recipeParams, "prime") && Object.prototype.hasOwnProperty.call(recipeParams, "primeIdx")) {
    delete recipeParams.primeIdx;
  }
  for (const a of CLI_VIEWER_ALIASES[entry.slug] || []) {
    if (recipeParams[a.cli] != null && recipeParams[a.viewer] != null) delete recipeParams[a.cli];
  }
  const recipe = buildRecipeObject({
    slug: entry.slug,
    entry: entry.entry,
    params: recipeParams,
    seed: seed,
    assetVersion: meta.assetVersion || "v57",
    commit: meta.commit && meta.commit !== "stamped-at-deploy" ? meta.commit : null,
  });
  writeOut(JSON.stringify(recipe, null, 2) + "\n");
  return 0;
}

const MAX_SWEEP_STEPS = 10000;

// Use integer weights when decimal time endpoints and products are safe.
// A half-step such as 0.15 must give the same delay in either sweep direction.
function delayGrid(from, to, count) {
  if (from < 0.05 || to < 0.05) return null;
  const n = count - 1;
  for (let scale = 1; Number.isSafeInteger(n * scale); scale *= 10) {
    const a = Math.round(from * scale), b = Math.round(to * scale);
    if (!Number.isSafeInteger(n * Math.max(a, b))) break;
    if (a / scale === from && b / scale === to) {
      return Array.from({ length: count }, (_, i) => (a * (n - i) + b * i) / (n * scale));
    }
  }
  return null;
}

function sweepValues(opts, entry) {
  const hasRange = opts.from !== null || opts.to !== null || opts.steps !== null;
  if (opts.values && opts.values.length) {
    if (hasRange) throw new Error("sweep takes either --values or --from --to --steps, not both");
    if (opts.values.length > MAX_SWEEP_STEPS) {
      throw new Error("--values must list at most " + MAX_SWEEP_STEPS + " values (got " + opts.values.length + ")");
    }
    return opts.values.slice();
  }
  if (opts.from === null || opts.to === null || opts.steps === null) {
    throw new Error("sweep needs --values or --from --to --steps");
  }
  const steps = opts.steps;
  if (!Number.isInteger(steps) || steps < 1 || steps > MAX_SWEEP_STEPS) {
    throw new Error("--steps must be an integer in [1, " + MAX_SWEEP_STEPS + "] (got " + steps + ")");
  }
  if (steps === 1) return [opts.from];
  if (entry.entry === "08" && opts.sweepParam === "tau") {
    const grid = delayGrid(opts.from, opts.to, steps);
    if (grid) return grid;
  }
  const out = [];
  for (let i = 0; i < steps; i++) {
    // Preserve both user-supplied endpoints despite floating-point cancellation.
    out.push(i === 0 ? opts.from : i === steps - 1 ? opts.to : opts.from + (opts.to - opts.from) * (i / (steps - 1)));
  }
  return out;
}

function cmdSweep(opts) {
  const entry = resolveEntry(opts._[1]);
  if (!entry) throw new Error("unknown entry");
  const name = opts.sweepParam;
  if (!name) throw new Error("sweep needs --param name");
  assertKernelParam(entry, name);
  const format = opts.format || (opts.json ? "json" : "csv");
  if (opts.json && format !== "json") throw new Error("--json conflicts with --format " + format);
  if (format !== "json" && format !== "csv") throw new Error("unknown --format " + format);
  const spec = isModelFlag(entry, name);
  if (spec && spec.type === "str") throw new Error("sweep cannot vary the text parameter " + name);
  const flagInput = parseFlagParams(entry, opts.param);
  for (const k of Object.keys(flagInput)) {
    if (aliasesOf(entry, name).includes(k)) throw new Error("--param " + k + "=" + flagInput[k] + " conflicts with the swept parameter " + name);
  }
  const seed = takeFlagSeed(entry, flagInput, opts.seed);
  if (seed != null) checkSeed(entry, seed);
  if (hasViewerSeed(entry.slug) && name === "seed" && seed != null) throw new Error("--seed conflicts with a sweep over seed");
  const base = toKernelParams(entry, flagInput);
  dropAliases(entry, base, { [name]: 0 });
  const values = sweepValues(opts, entry);
  const runs = [];
  for (let i = 0; i < values.length; i++) {
    let v = values[i];
    if (spec && spec.type === "bool") {
      if (v !== 0 && v !== 1) throw new Error("sweep values for " + name + " must be 0 or 1 (got " + v + ")");
      v = v === 1;
    }
    const seedSweep = hasViewerSeed(entry.slug) && name === "seed";
    const params = seedSweep ? Object.assign({}, base) : Object.assign({}, base, toKernelParams(entry, { [name]: v }));
    if (seedSweep) checkSeed(entry, v);
    runs.push([params, seedSweep ? v : seed]);
  }
  const rows = [];
  for (let i = 0; i < values.length; i++) {
    const row = flattenRow(runKernel(entry, runs[i][0], runs[i][1]));
    row.sweepParam = name;
    row.sweepValue = values[i];
    rows.push(row);
  }
  if (format === "json") writeOut(JSON.stringify(rows, null, 2) + "\n");
  else writeOut(toCsv(rows));
  return 0;
}

function gitCommit() {
  try {
    const out = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" });
    if (out.status === 0) {
      const hash = String(out.stdout || "").trim();
      return hash || null;
    }
  } catch (_) {}
  return null;
}

function gitCommitFull() {
  try {
    const out = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" });
    if (out.status === 0) {
      const hash = String(out.stdout || "").trim();
      return hash || null;
    }
  } catch (_) {}
  return null;
}

function gitDirty() {
  try {
    const out = spawnSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" });
    if (out.status === 0) {
      return String(out.stdout || "").trim().length > 0;
    }
  } catch (_) {}
  return null;
}

function jsonSafe(v) {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  return v;
}

function cmdVerify(opts) {
  const profile = opts.profile === "extended" ? "extended" : "quick";
  if (opts.profile && opts.profile !== "quick" && opts.profile !== "extended") {
    throw new Error("profile must be quick or extended");
  }
  const seed = opts.seed == null ? 1 : opts.seed;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error("--seed must be an integer in [0, 4294967295] (got " + seed + ")");
  const t0 = Date.now();
  const token = opts._[1];
  let results;
  if (!token) {
    results = runAllInvariants();
  } else {
    const entry = resolveEntry(token);
    if (!entry) throw new Error("unknown entry");
    const ids = INVARIANTS.filter((inv) => inv.entry === entry.entry).map((inv) => inv.id);
    if (!ids.length) {
      results = [{
        ok: true, pass: true, skipped: true, id: entry.entry + "-no-invariant",
        detail: "no shared invariant for this entry", residual: 0, tolerance: 0, margin: null, durationMs: 0, seed: seed,
      }];
    } else {
      results = ids.map((id) => runInvariant(id));
    }
  }
  const sweep = runPropertySweeps({ profile: profile, seed: seed });
  let fail = 0;
  for (let i = 0; i < results.length; i++) if (!results[i].ok) fail += 1;
  if (!sweep.ok) fail += 1;
  const passed = results.filter((r) => r.ok).length + (sweep.ok ? 1 : 0);
  const total = results.length + 1;
  const durationMs = Date.now() - t0;
  if (opts.json) {
    const report = {
      profile: profile,
      seed: seed,
      commit: gitCommit(),
      durationMs: durationMs,
      passed: passed,
      total: total,
      ok: fail === 0,
      fail: fail,
      propertySweep: {
        profile: sweep.profile,
        seed: sweep.seed,
        passed: sweep.passed,
        total: sweep.total,
        ok: sweep.ok,
        durationMs: sweep.durationMs,
        checks: sweep.checks.map((c) => ({
          id: c.id,
          ok: !!c.ok,
          residual: jsonSafe(c.residual),
          tolerance: jsonSafe(c.tolerance),
          margin: jsonSafe(c.margin),
          detail: c.detail || "",
        })),
      },
      results: results.map((r) => ({
        id: r.id,
        entry: r.entry || "",
        name: r.name || "",
        ok: !!r.ok,
        pass: !!r.ok,
        detail: r.detail || "",
        residual: jsonSafe(r.residual),
        tolerance: jsonSafe(r.tolerance),
        margin: jsonSafe(r.margin),
        durationMs: jsonSafe(r.durationMs),
        seed: r.seed == null ? seed : r.seed,
      })),
    };
    writeOut(JSON.stringify(report, null, 2) + "\n");
  } else {
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const resid = r.residual == null ? "-" : String(r.residual);
      writeOut((r.ok ? "PASS" : "FAIL") + "  " + (r.id || "") + "  residual " + resid + "  " + (r.detail || "") + "\n");
    }
    writeOut((sweep.ok ? "PASS" : "FAIL") + "  property-sweep  " + sweep.passed + " / " + sweep.total + "  profile " + profile + "\n");
    writeOut((fail ? "FAIL " : "PASS ") + passed + " / " + total + "\n");
  }
  return fail ? 1 : 0;
}

function emitText(text, outPath) {
  if (outPath) writeFileSync(outPath, text);
  else writeOut(text);
}

function experimentSummary(e) {
  return {
    id: e.id,
    entryNumber: e.entryNumber,
    entryId: e.entryId,
    slug: e.slug,
    title: e.title,
    entryUrl: e.entryUrl,
    scopeTag: e.scopeTag,
    backends: e.backends.slice(),
    defaultBudget: Object.assign({}, e.defaultBudget),
    status: e.status,
    isSmokeFixture: e.isSmokeFixture,
    extensions: e.extensions ? Object.assign({}, e.extensions) : {},
  };
}

function cmdExperiments(opts) {
  const sub = opts._[1];
  if (sub === "list") {
    const rows = listAllExperiments({ includeSmoke: opts.includeSmoke }).map(experimentSummary);
    writeOut(JSON.stringify(rows, null, 2) + "\n");
    return 0;
  }
  if (sub === "describe") {
    const id = opts._[2];
    if (!id) throw new Error("experiments describe needs an experiment id");
    const e = getExperimentById(id);
    if (!e) {
      process.stderr.write("unknown experiment " + id + "\n");
      return 1;
    }
    const row = experimentSummary(e);
    if (e.definition) row.definition = JSON.parse(JSON.stringify(e.definition));
    row.defaultRecipe = createDefaultRecipe(e.id);
    writeOut(JSON.stringify(row, null, 2) + "\n");
    return 0;
  }
  throw new Error("experiments needs list or describe");
}

// Read a file only after its size is known to be within maxBytes, so an
// oversized file is rejected before it is loaded or parsed.
function readCappedFile(path, label, maxBytes) {
  let size;
  try {
    size = statSync(path).size;
  } catch (err) {
    throw new Error("cannot read " + label + " " + path + ": " + (err && err.code ? err.code : err));
  }
  if (size > maxBytes) throw new Error(label + " file exceeds size cap (" + maxBytes + " bytes)");
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    throw new Error("cannot read " + label + " " + path + ": " + (err && err.code ? err.code : err));
  }
  if (Buffer.byteLength(raw, "utf8") > maxBytes) throw new Error(label + " file exceeds size cap (" + maxBytes + " bytes)");
  return raw;
}

// Experiment recipes are small; reports carry full sample data, so they get a
// larger cap (the same one verify-receipt uses).
const MAX_EXPERIMENT_FILE_BYTES = MAX_RECIPE_BYTES * 64;

function readJsonFile(path, label, maxBytes) {
  return readCappedFile(path, label, maxBytes == null ? MAX_EXPERIMENT_FILE_BYTES : maxBytes);
}

async function cmdExperiment(opts) {
  const sub = opts._[1];
  if (sub === "run") {
    if (!opts.recipe) throw new Error("experiment run needs --recipe <file>");
    const raw = readJsonFile(opts.recipe, "recipe", MAX_RECIPE_BYTES);
    const meta = readBuildMeta();
    const res = await runExperiment(raw, {
      throwOnInvalidRecipe: false,
      executionMode: "cli",
      runtimeProvenance: {
        commit: gitCommitFull(),
        dirty: gitDirty(),
        assetVersion: meta && typeof meta.assetVersion === "string" ? meta.assetVersion : null,
        releaseStatus: meta && typeof meta.releaseStatus === "string" ? meta.releaseStatus : null,
        build: meta && typeof meta.version === "string" ? meta.version : null,
      },
    });
    if (res && res.ok === false) {
      process.stderr.write("invalid experiment recipe: " + JSON.stringify(res.errors) + "\n");
      return 1;
    }
    emitText(exportReportJson(res), opts.out);
    return 0;
  }
  if (sub === "validate") {
    const file = opts._[2];
    if (!file) throw new Error("experiment validate needs a report file");
    const raw = readJsonFile(file, "report");
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      process.stderr.write("INVALID  report is not valid JSON\n");
      return 1;
    }
    const v = verifyExperimentReportIntegrity(parsed);
    if (!v.ok) {
      const st = validateExperimentReportStructure(parsed);
      process.stderr.write((st.ok ? "INVALID  integrity check failed " : "INVALID  ") + JSON.stringify(v.errors) + "\n");
      return 1;
    }
    writeOut("VALID  " + parsed.experimentId + "  status " + parsed.status + "  recipeHash ok  resultHash ok  integrity ok\n");
    return 0;
  }
  if (sub === "export") {
    const file = opts._[2];
    if (!file) throw new Error("experiment export needs a report file");
    const fmt = opts.format;
    if (fmt !== "json" && fmt !== "csv" && fmt !== "tex") throw new Error("experiment export --format must be json, csv, or tex");
    const raw = readJsonFile(file, "report");
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      process.stderr.write("INVALID  report is not valid JSON\n");
      return 1;
    }
    const v = verifyExperimentReportIntegrity(parsed);
    if (!v.ok) {
      process.stderr.write("INVALID  refusing to export: " + JSON.stringify(v.errors) + "\n");
      return 1;
    }
    const text = fmt === "json"
      ? exportReportJson(parsed)
      : (fmt === "csv" ? exportReportCsv(parsed) : exportReportLatex(parsed));
    emitText(text, opts.out);
    return 0;
  }
  throw new Error("experiment needs run, validate, or export");
}

/* v2.3.0: re-run a Custom Recipe Runner receipt locally and compare hashes.
 * Accepted inputs:
 *   - a downloaded receipt that embeds its "recipe" (v2.3.0 download format)
 *   - { receipt: {...}, recipe: {...} } or { receipt: {...}, result: {...} }
 * Exit 0 on byte-for-byte match, 1 on mismatch, 2 on invalid schema or I/O. */
function isReceiptObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

function cmdRunCustom(file) {
  const fail = (msg, code) => { process.stderr.write("FAIL run-custom: " + msg + "\n"); return code; };
  if (!file) return fail("missing <recipe.json> path", 2);
  let size;
  try { size = statSync(file).size; } catch (err) { return fail("cannot read " + file + ": " + err.message, 2); }
  if (size > MAX_RECIPE_BYTES) return fail("file exceeds size cap (" + MAX_RECIPE_BYTES + " bytes)", 2);
  let raw;
  try { raw = readFileSync(file, "utf8"); } catch (err) { return fail("cannot read " + file + ": " + err.message, 2); }
  if (utf8ByteLength(raw) > MAX_RECIPE_BYTES) return fail("file exceeds size cap (" + MAX_RECIPE_BYTES + " bytes)", 2);
  let doc;
  try { doc = JSON.parse(raw); } catch (_) { return fail("invalid schema: not valid JSON", 2); }
  if (!isReceiptObject(doc)) return fail("invalid schema: top level must be a JSON object", 2);
  const run = runCustomRecipe(doc);
  if (!run.ok) return fail(run.status + ": " + run.errors.join("; "), run.status === "INVALID_RECIPE" ? 2 : 1);
  writeOut(JSON.stringify({ recipe: run.recipe, result: run.result, receipt: run.receipt }, null, 2) + "\n");
  return 0;
}

function extractRecipeFromResult(res) {
  const out = { kernel: res.kernel, params: res.params, label: res.label };
  if (res.runnerVersion !== undefined) out.runnerVersion = res.runnerVersion;
  if (res.methodId !== undefined) out.methodId = res.methodId;
  return out;
}

function cmdVerifyReceipt(file) {
  const fail = (msg, code) => { process.stdout.write("FAIL verify-receipt: " + msg + "\n"); return code; };
  if (!file) return fail("missing <receipt.json> path", 2);
  let size;
  try { size = statSync(file).size; } catch (err) { return fail("cannot read " + file + ": " + err.message, 2); }
  if (size > MAX_RECIPE_BYTES * 64) return fail("file exceeds size cap", 2);
  let raw;
  try { raw = readFileSync(file, "utf8"); } catch (err) { return fail("cannot read " + file + ": " + err.message, 2); }
  if (utf8ByteLength(raw) > MAX_RECIPE_BYTES * 64) return fail("file exceeds size cap", 2);
  let doc;
  try { doc = JSON.parse(raw); } catch (_) { return fail("invalid schema: not valid JSON", 2); }
  if (!isReceiptObject(doc)) return fail("invalid schema: top level must be a JSON object", 2);
  let receipt = doc;
  let recipe = null;
  let suppliedResult = undefined;
  const recipeSources = [];
  if (isReceiptObject(doc.receipt)) {
    const allowedTop = new Set(["receipt", "recipe", "result"]);
    for (const k of Object.keys(doc)) {
      if (!allowedTop.has(k)) return fail("invalid schema: ambiguous wrapper field " + JSON.stringify(k), 2);
    }
    receipt = doc.receipt;
    if (doc.recipe !== undefined) {
      if (!isReceiptObject(doc.recipe)) return fail("invalid schema: doc.recipe must be a JSON object", 2);
      recipeSources.push({ name: "doc.recipe", value: doc.recipe });
    }
    if (receipt.recipe !== undefined) {
      if (!isReceiptObject(receipt.recipe)) return fail("invalid schema: receipt.recipe must be a JSON object", 2);
      recipeSources.push({ name: "receipt.recipe", value: receipt.recipe });
    }
    if (doc.result !== undefined) {
      if (!isReceiptObject(doc.result)) return fail("invalid schema: doc.result must be a JSON object", 2);
      suppliedResult = doc.result;
      recipeSources.push({ name: "doc.result", value: extractRecipeFromResult(doc.result) });
    }
  } else {
    if (doc.recipe !== undefined) {
      if (!isReceiptObject(doc.recipe)) return fail("invalid schema: doc.recipe must be a JSON object", 2);
      recipeSources.push({ name: "doc.recipe", value: doc.recipe });
    }
    if (doc.result !== undefined) {
      if (!isReceiptObject(doc.result)) return fail("invalid schema: doc.result must be a JSON object", 2);
      suppliedResult = doc.result;
      recipeSources.push({ name: "doc.result", value: extractRecipeFromResult(doc.result) });
    }
  }
  for (const k of ["origin", "recipeId", "kernel", "recipeHash", "resultHash"]) {
    if (typeof receipt[k] !== "string") return fail("invalid schema: receipt." + k + " must be a string", 2);
  }
  if (receipt.origin !== CUSTOM_ORIGIN) return fail("invalid schema: receipt.origin must be \"" + CUSTOM_ORIGIN + "\"", 2);
  if (!/^[0-9a-f]{64}$/.test(receipt.recipeHash) || !/^[0-9a-f]{64}$/.test(receipt.resultHash)) {
    return fail("invalid schema: recipeHash and resultHash must be 64 lowercase hex characters", 2);
  }
  if (receipt.runnerVersion !== undefined && CUSTOM_RUNNER_VERSIONS.indexOf(receipt.runnerVersion) < 0) {
    return fail("invalid schema: receipt.runnerVersion " + JSON.stringify(receipt.runnerVersion) + " is not supported", 2);
  }
  if (receipt.methodId !== undefined) {
    if (typeof receipt.methodId !== "string") return fail("invalid schema: receipt.methodId must be a string", 2);
    if (receipt.runnerVersion !== CUSTOM_RUNNER_HERMITE_VERSION || receipt.kernel !== "entry-08" || receipt.methodId !== MG_HERMITE_METHOD_ID) {
      return fail("invalid schema: unsupported (kernel, runnerVersion, methodId) tuple", 2);
    }
  } else if (receipt.runnerVersion === CUSTOM_RUNNER_HERMITE_VERSION) {
    return fail("invalid schema: receipt.methodId required for runnerVersion 1.2.0", 2);
  }
  if (recipeSources.length === 0) {
    return fail("invalid schema: receipt does not carry its recipe (expected an embedded \"recipe\" object)", 2);
  }
  let canonicalFirst = null;
  let firstName = null;
  for (const src of recipeSources) {
    const rCheck = runCustomRecipe(src.value);
    if (!rCheck.ok) return fail("invalid schema: " + src.name + " rejected: " + rCheck.errors.join("; "), 2);
    const c = canonicalJson(rCheck.recipe);
    if (canonicalFirst === null) {
      canonicalFirst = c;
      firstName = src.name;
      recipe = src.value;
    } else if (c !== canonicalFirst) {
      return fail("recipe representation mismatch between " + firstName + " and " + src.name, 1);
    }
  }
  const run = runCustomRecipe(recipe);
  if (!run.ok) return fail("invalid schema: embedded recipe rejected: " + run.errors.join("; "), 2);
  const lines = [];
  const checks = [
    ["recipeHash", receipt.recipeHash, run.receipt.recipeHash],
    ["resultHash", receipt.resultHash, run.receipt.resultHash],
    ["recipeId", receipt.recipeId, run.receipt.recipeId],
    ["kernel", receipt.kernel, run.receipt.kernel],
  ];
  if (receipt.runnerVersion !== undefined) {
    checks.push(["runnerVersion", receipt.runnerVersion, run.receipt.runnerVersion]);
  }
  if (receipt.methodId !== undefined || run.receipt.methodId !== undefined) {
    checks.push(["methodId", receipt.methodId || "", run.receipt.methodId || ""]);
  }
  let replayOk = true;
  lines.push("verify-receipt: " + file);
  lines.push("  kernel       " + run.receipt.kernel);
  lines.push("  runnerVersion " + run.receipt.runnerVersion);
  if (run.receipt.methodId) lines.push("  methodId     " + run.receipt.methodId);
  lines.push("  recipeId     " + run.receipt.recipeId);
  for (const [name, claimed, actual] of checks) {
    const same = claimed === actual;
    if (!same) replayOk = false;
    lines.push("  " + (name.length >= 12 ? name + " " : name.padEnd(12)) + (same ? "MATCH   " : "MISMATCH") + "  claimed " + claimed + (same ? "" : "  recomputed " + actual));
  }
  lines.push("  receiptReplay  " + (replayOk ? "PASS" : "FAIL"));
  let dataOk = true;
  if (suppliedResult !== undefined) {
    const canonicalMatch = canonicalJson(suppliedResult) === canonicalJson(run.result);
    if (!canonicalMatch) dataOk = false;
    lines.push("  suppliedData   " + (canonicalMatch ? "MATCH   canonical submitted result matches replay byte-for-byte" : "MISMATCH  submitted result differs from canonical replay (rows, counts, order, or fields modified)"));
  } else {
    lines.push("  suppliedData   NOT_SUPPLIED (receipt replay only; no external result bundle was verified)");
  }
  const ok = replayOk && dataOk;
  lines.push(ok
    ? "PASS verify-receipt: " + (suppliedResult !== undefined ? "receipt replay and supplied result match byte-for-byte" : "recipeHash and resultHash match byte-for-byte (receipt replay only)")
    : "FAIL verify-receipt: " + (!replayOk ? "receipt does not match the locally recomputed run" : "supplied result bundle does not match the canonical replay"));
  process.stdout.write(lines.join("\n") + "\n");
  return ok ? 0 : 1;
}

const COMMAND_FLAGS = {
  list: ["--json"],
  run: ["--recipe", "--seed", "--format", "--json"],
  recipe: ["--seed"],
  sweep: ["--from", "--to", "--steps", "--values", "--seed", "--format", "--json"],
  verify: ["--profile", "--seed", "--json"],
  experiments: ["--include-smoke"],
  experiment: ["--recipe", "--out", "--format"],
  "run-custom": [],
  "verify-receipt": [],
  "--verify-receipt": [],
};
const SUBCOMMAND_FLAGS = {
  "experiments list": [["--include-smoke"], 2],
  "experiments describe": [[], 3],
  "experiment run": [["--recipe", "--out"], 2],
  "experiment validate": [[], 3],
  "experiment export": [["--format", "--out"], 3],
};
const COMMAND_ARGS = { list: 1, run: 2, recipe: 2, sweep: 2, verify: 2, experiments: 3, experiment: 3 };

function checkCommandFlags(cmd, opts) {
  if (!Object.prototype.hasOwnProperty.call(COMMAND_FLAGS, cmd)) return;
  const sub = cmd + " " + opts._[1];
  const allowed = Object.prototype.hasOwnProperty.call(SUBCOMMAND_FLAGS, sub) ? SUBCOMMAND_FLAGS[sub] : null;
  for (const f of opts.seen) {
    if (!COMMAND_FLAGS[cmd].includes(f)) throw new Error(cmd + " does not accept " + f);
    if (allowed && !allowed[0].includes(f)) throw new Error(sub + " does not accept " + f);
  }
  if (allowed && opts._.length > allowed[1]) throw new Error("unexpected argument for " + sub + ": " + opts._[allowed[1]]);
  if (opts.seen.has("--format") && !opts.format) throw new Error("--format needs a value");
  if (opts.seen.has("--out") && !opts.out) throw new Error("--out needs a value");
  if (opts.seen.has("--recipe") && !opts.recipe) throw new Error("--recipe needs a file path");
  const max = COMMAND_ARGS[cmd] || 2;
  if (opts._.length > max) throw new Error("unexpected argument for " + cmd + ": " + opts._[max]);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(String(err.message || err) + "\n");
    return 2;
  }
  if (opts.help || !opts._.length) {
    printHelp();
    return opts.help || !opts._.length ? 0 : 2;
  }
  const cmd = opts._[0];
  try {
    if (!["run", "recipe", "sweep"].includes(cmd) && (opts.sweepParam !== null || Object.keys(opts.param).length)) {
      throw new Error(cmd + " does not accept --param");
    }
    checkCommandFlags(cmd, opts);
    if (cmd === "run-custom") return cmdRunCustom(opts._[1]);
    if (cmd === "verify-receipt") return cmdVerifyReceipt(opts._[1]);
    if (cmd === "--verify-receipt") return cmdVerifyReceipt(opts._[1]);
    if (cmd === "experiments") return cmdExperiments(opts);
    if (cmd === "experiment") {
      return cmdExperiment(opts).catch((err) => {
        process.stderr.write(String(err && err.message ? err.message : err) + "\n");
        process.exitCode = 2;
        return 2;
      });
    }
    if (cmd === "list") return cmdList(opts);
    if (cmd === "run") return cmdRun(opts);
    if (cmd === "recipe") return cmdRecipe(opts);
    if (cmd === "sweep") return cmdSweep(opts);
    if (cmd === "verify") return cmdVerify(opts);
    printHelp();
    return 2;
  } catch (err) {
    process.stderr.write(String(err && err.message ? err.message : err) + "\n");
    return 2;
  }
}

const mainResult = main();
if (mainResult && typeof mainResult.then === "function") {
  mainResult.then((code) => { process.exitCode = code; });
} else {
  process.exitCode = mainResult;
}
