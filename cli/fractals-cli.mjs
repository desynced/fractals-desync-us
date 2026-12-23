#!/usr/bin/env node
/* Headless math CLI for fractals.desync.us.
 * Zero DOM, zero WebGL, zero npm dependencies.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { spawnSync } from "child_process";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { INVARIANTS, runAllInvariants, runInvariant } from "../site/fractals/invariants.js";
import { runPropertySweeps } from "../site/fractals/property-sweeps.js";
import { catalogRows, resolveEntry, runKernel, flattenRow } from "./kernels.mjs";
import { buildRecipeObject, parseRecipeJson, recipeToCliParams } from "../site/fractals/recipe.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readBuildMeta() {
  try {
    return JSON.parse(readFileSync(join(ROOT, "site/build-meta.json"), "utf8"));
  } catch (_) {
    return { assetVersion: "v48", commit: null };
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
    "",
    "Entries accept 01..14 or a slug. Output is plain ASCII.",
  ];
  process.stdout.write(lines.join("\n") + "\n");
}

function parseArgs(argv) {
  const out = { _: [], param: {}, recipe: null, values: null, json: false, format: null, seed: null, from: null, to: null, steps: null, sweepParam: null, profile: "quick" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--json") out.json = true;
    else if (a === "--format") out.format = argv[++i];
    else if (a === "--recipe") out.recipe = argv[++i];
    else if (a === "--seed") out.seed = Number(argv[++i]);
    else if (a === "--profile") out.profile = String(argv[++i] || "quick");
    else if (a === "--from") out.from = Number(argv[++i]);
    else if (a === "--to") out.to = Number(argv[++i]);
    else if (a === "--steps") out.steps = Number(argv[++i]);
    else if (a === "--values") out.values = String(argv[++i] || "").split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--param") {
      const raw = String(argv[++i] || "");
      const eq = raw.indexOf("=");
      if (eq >= 0) out.param[raw.slice(0, eq)] = raw.slice(eq + 1);
      else out.sweepParam = raw;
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
  writeOut("ENTRY  TRACK      KERNEL           INVARIANTS                 SLUG\n");
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const inv = r.invariants.length ? r.invariants.join(",") : "-";
    writeOut(
      r.entry.padEnd(6) +
      r.track.padEnd(11) +
      r.kernel.padEnd(17) +
      inv.padEnd(27) +
      r.slug + "\n",
    );
  }
  return 0;
}

function cmdRun(opts) {
  let entryToken = opts._[1];
  let params = Object.assign({}, opts.param);
  let seed = opts.seed;
  if (opts.recipe) {
    const raw = readFileSync(opts.recipe, "utf8");
    const parsed = parseRecipeJson(raw);
    if (!parsed.ok) throw new Error(parsed.error);
    if (!entryToken) entryToken = parsed.recipe.slug;
    params = Object.assign({}, recipeToCliParams(parsed.recipe), params);
    if (seed == null && parsed.recipe.seed != null) seed = parsed.recipe.seed;
  }
  const entry = resolveEntry(entryToken);
  if (!entry) throw new Error("unknown entry");
  const row = flattenRow(runKernel(entry, params, seed));
  const format = opts.format || (opts.json ? "json" : "json");
  if (format === "csv") writeOut(toCsv([row]));
  else writeOut(JSON.stringify(row, null, 2) + "\n");
  return 0;
}

function cmdRecipe(opts) {
  const entry = resolveEntry(opts._[1]);
  if (!entry) throw new Error("unknown entry");
  const params = {};
  Object.keys(opts.param).forEach((k) => {
    const v = opts.param[k];
    const n = Number(v);
    params[k] = Number.isFinite(n) && String(v).trim() !== "" ? n : v;
  });
  const meta = readBuildMeta();
  const recipe = buildRecipeObject({
    slug: entry.slug,
    entry: entry.entry,
    params: params,
    seed: opts.seed == null ? 1 : opts.seed,
    assetVersion: meta.assetVersion || "v48",
    commit: meta.commit && meta.commit !== "stamped-at-deploy" ? meta.commit : null,
  });
  writeOut(JSON.stringify(recipe, null, 2) + "\n");
  return 0;
}

function sweepValues(opts) {
  if (opts.values && opts.values.length) return opts.values.map(Number);
  const steps = Math.max(1, Math.round(opts.steps || 0));
  if (!Number.isFinite(opts.from) || !Number.isFinite(opts.to) || steps < 1) {
    throw new Error("sweep needs --values or --from --to --steps");
  }
  if (steps === 1) return [opts.from];
  const out = [];
  for (let i = 0; i < steps; i++) out.push(opts.from + (opts.to - opts.from) * (i / (steps - 1)));
  return out;
}

function cmdSweep(opts) {
  const entry = resolveEntry(opts._[1]);
  if (!entry) throw new Error("unknown entry");
  const name = opts.sweepParam || Object.keys(opts.param)[0];
  if (!name) throw new Error("sweep needs --param name");
  const values = sweepValues(opts);
  const rows = [];
  for (let i = 0; i < values.length; i++) {
    const params = Object.assign({}, opts.param);
    params[name] = values[i];
    const row = flattenRow(runKernel(entry, params, opts.seed));
    row.sweepParam = name;
    row.sweepValue = values[i];
    rows.push(row);
  }
  const format = opts.format || (opts.json ? "json" : "csv");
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
  const seed = opts.seed == null || !Number.isFinite(opts.seed) ? 1 : (opts.seed >>> 0);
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

process.exitCode = main();
