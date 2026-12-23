/* Stamp or check fractals.desync.us build provenance. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const META = join(SITE, "build-meta.json");
const ENGINE = join(SITE, "fractals", "engine.js");
const STAMPED = "stamped-at-deploy";

function fail(msg) {
  console.log("FAIL " + msg);
  process.exit(1);
}

function readAssetV() {
  const text = readFileSync(ENGINE, "utf8");
  const m = text.match(/export const ASSET_V = "(\d+)"/);
  if (!m) fail("engine.js ASSET_V missing");
  return m[1];
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, out);
    else out.push(path);
  }
}

function htmlVersions() {
  const files = [];
  walk(SITE, files);
  const found = new Set();
  for (const path of files) {
    if (!/\.(html|js|css)$/.test(path)) continue;
    const text = readFileSync(path, "utf8");
    const re = /(?:href|src)="[^"]*\?v=(\d+)"/g;
    let m;
    while ((m = re.exec(text))) found.add(m[1]);
    const re2 = /from\s+["'][^"']*\?v=(\d+)["']/g;
    while ((m = re2.exec(text))) found.add(m[1]);
  }
  return found;
}

function git(args) {
  const out = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (out.status !== 0) return null;
  return String(out.stdout || "").trim() || null;
}

const CONCEPT_DOI = "10.5281/zenodo.25496500";
const RELEASE_VERSION = "1.3.1";

// Release status: explicit --release-status preview|release wins; otherwise the
// checked-out branch decides (main -> release, any other branch or detached HEAD -> preview).
function resolveReleaseStatus(branch) {
  const args = process.argv.slice(2);
  let explicit = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--release-status") explicit = args[i + 1];
    else if (args[i].startsWith("--release-status=")) explicit = args[i].slice("--release-status=".length);
  }
  if (explicit !== null) {
    if (explicit !== "preview" && explicit !== "release") fail("--release-status must be preview or release, got " + explicit);
    return explicit;
  }
  return branch === "main" ? "release" : "preview";
}

function resolveVersionDoi() {
  const args = process.argv.slice(2);
  let explicit = undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--version-doi") explicit = args[i + 1];
    else if (args[i].startsWith("--version-doi=")) explicit = args[i].slice("--version-doi=".length);
  }
  if (explicit === undefined) return null;
  const trimmed = String(explicit || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return null;
  if (!/^10\.\d{4,9}\/\S+$/.test(trimmed)) {
    fail("--version-doi must be a valid DOI (10.xxxx/...) or null, got " + trimmed);
  }
  return trimmed;
}

function check() {
  const assetV = readAssetV();
  const meta = JSON.parse(readFileSync(META, "utf8"));
  const expect = "v" + assetV;
  if (meta.assetVersion !== expect) {
    fail("build-meta assetVersion " + meta.assetVersion + " != " + expect);
  }
  const versions = htmlVersions();
  if (versions.size !== 1 || !versions.has(assetV)) {
    fail("query strings disagree with ASSET_V " + assetV + ": " + Array.from(versions).join(","));
  }
  const commit = meta.commit != null ? meta.commit : meta.gitCommit;
  if (commit !== STAMPED && commit !== null) {
    fail("committed build-meta commit must be stamped-at-deploy or null, got " + commit);
  }
  if (meta.gitCommit && meta.gitCommit !== STAMPED && meta.gitCommit !== commit) {
    fail("gitCommit disagrees with commit");
  }
  if (typeof commit === "string" && /^[0-9a-f]{7,40}$/i.test(commit)) {
    fail("committed build-meta carries a commit hash");
  }
  if (meta.releaseStatus !== "preview" && meta.releaseStatus !== "release") {
    fail("build-meta releaseStatus must be preview or release, got " + meta.releaseStatus);
  }
  if (meta.version !== RELEASE_VERSION) fail("build-meta version must be " + RELEASE_VERSION + ", got " + meta.version);
  if (meta.conceptDoi !== CONCEPT_DOI) fail("build-meta conceptDoi must be " + CONCEPT_DOI + ", got " + meta.conceptDoi);
  if (!("versionDoi" in meta)) fail("build-meta versionDoi field missing");
  console.log("PASS stamp check asset " + expect + " commit " + String(commit));
}

function stamp() {
  const meta = JSON.parse(readFileSync(META, "utf8"));
  const sha = git(["rev-parse", "HEAD"]);
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!sha) fail("git rev-parse HEAD unavailable");
  meta.commit = sha;
  meta.gitCommit = sha;
  meta.branch = branch;
  meta.builtAt = new Date().toISOString();
  meta.assetVersion = "v" + readAssetV();
  meta.releaseStatus = resolveReleaseStatus(branch);
  meta.version = RELEASE_VERSION;
  meta.conceptDoi = CONCEPT_DOI;
  meta.versionDoi = resolveVersionDoi();
  writeFileSync(META, JSON.stringify(meta, null, 2) + "\n");
  console.log("stamped " + sha + " on " + branch + " releaseStatus " + meta.releaseStatus + " versionDoi " + String(meta.versionDoi));
}

const arg = process.argv[2] || "--check";
if (arg === "--check") check();
else if (arg === "--stamp") stamp();
else fail("usage: node work/stamp_build_meta.mjs --check|--stamp [--release-status preview|release] [--version-doi <doi|null>]");
