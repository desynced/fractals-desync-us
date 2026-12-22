#!/usr/bin/env node
/* Headless math CLI for fractals.desync.us.
 * Zero DOM, zero WebGL, zero npm dependencies.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { INVARIANTS, runAllInvariants, runInvariant } from "../site/fractals/invariants.js";
import { catalogRows, resolveEntry, runKernel, flattenRow } from "./kernels.mjs";

function printHelp() {
  const lines = [
    "fractals-cli - headless math engine for fractals.desync.us",
    "",
    "Usage:",
    "  node cli/fractals-cli.mjs list [--json]",
    "  node cli/fractals-cli.mjs run <entry> [--param key=val] [--seed n] [--format json|csv]",
    "  node cli/fractals-cli.mjs sweep <entry> --param name --from a --to b --steps n [--seed n] [--format csv|json]",
    "  node cli/fractals-cli.mjs sweep <entry> --param name --values v1,v2,... [--format csv|json]",
    "  node cli/fractals-cli.mjs verify [entry] [--json]",
    "",
    "Entries accept 01..14 or a slug. Output is plain ASCII.",
  ];
  process.stdout.write(lines.join("\n") + "\n");
}

function parseArgs(argv) {
  const out = { _: [], param: {}, values: null, json: false, format: null, seed: null, from: null, to: null, steps: null, sweepParam: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--json") out.json = true;
    else if (a === "--format") out.format = argv[++i];
    else if (a === "--seed") out.seed = Number(argv[++i]);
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
  const entry = resolveEntry(opts._[1]);
  if (!entry) throw new Error("unknown entry");
  const row = flattenRow(runKernel(entry, opts.param, opts.seed));
  const format = opts.format || (opts.json ? "json" : "json");
  if (format === "csv") writeOut(toCsv([row]));
  else writeOut(JSON.stringify(row, null, 2) + "\n");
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

function cmdVerify(opts) {
  const token = opts._[1];
  let results;
  if (!token) {
    results = runAllInvariants();
  } else {
    const entry = resolveEntry(token);
    if (!entry) throw new Error("unknown entry");
    const ids = INVARIANTS.filter((inv) => inv.entry === entry.entry).map((inv) => inv.id);
    if (!ids.length) {
      results = [{ ok: true, skipped: true, id: entry.entry + "-no-invariant", detail: "no shared invariant for this entry" }];
    } else {
      results = ids.map((id) => runInvariant(id));
    }
  }
  let fail = 0;
  for (let i = 0; i < results.length; i++) if (!results[i].ok) fail += 1;
  if (opts.json) {
    writeOut(JSON.stringify({ ok: fail === 0, fail: fail, results: results }, null, 2) + "\n");
  } else {
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      writeOut((r.ok ? "PASS" : "FAIL") + "  " + (r.id || "") + "  " + (r.detail || "") + "\n");
    }
    writeOut((fail ? "FAIL " : "PASS ") + (results.length - fail) + " / " + results.length + "\n");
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
