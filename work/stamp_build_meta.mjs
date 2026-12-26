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
const DOI_MANIFEST = join(ROOT, "work", "release-dois.json");
const STAMPED = "stamped-at-deploy";
const DOI_RE = /^10\.\d{4,9}\/\S+$/;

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
const RELEASE_VERSION = "2.4.0";

function readArgValue(flag) {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag) return args[i + 1];
    if (args[i].startsWith(flag + "=")) return args[i].slice(flag.length + 1);
  }
  return undefined;
}

function hasFlag(flag) {
  return process.argv.slice(2).includes(flag);
}

function loadDoiManifest() {
  const manifest = JSON.parse(readFileSync(DOI_MANIFEST, "utf8"));
  if (manifest.schemaVersion !== 1) fail("release-dois.json schemaVersion must be 1");
  if (manifest.conceptDoi !== CONCEPT_DOI) fail("release-dois.json conceptDoi mismatch");
  if (!manifest.versions || typeof manifest.versions !== "object") fail("release-dois.json versions missing");
  for (const [ver, entry] of Object.entries(manifest.versions)) {
    if (!/^\d+\.\d+\.\d+$/.test(ver)) fail("release-dois.json invalid semver key: " + ver);
    if (!entry || typeof entry.versionDoi !== "string" || !DOI_RE.test(entry.versionDoi)) {
      fail("release-dois.json invalid versionDoi for " + ver);
    }
    if (typeof entry.commit !== "string" || !/^[0-9a-f]{40}$/i.test(entry.commit)) {
      fail("release-dois.json invalid commit SHA for " + ver);
    }
  }
  return manifest;
}

// Release status: explicit --release-status preview|release wins; otherwise the
// checked-out branch decides (main -> release, any other branch or detached HEAD -> preview).
function resolveReleaseStatus(branch) {
  const explicit = readArgValue("--release-status");
  if (explicit !== undefined) {
    if (explicit !== "preview" && explicit !== "release") fail("--release-status must be preview or release, got " + explicit);
    return explicit;
  }
  return branch === "main" ? "release" : "preview";
}

function resolveVersionDoi(releaseStatus, version, manifest, currentCommit) {
  const explicit = readArgValue("--version-doi");
  if (explicit === undefined) return null;
  const trimmed = String(explicit || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return null;
  const rec = manifest && manifest.versions ? manifest.versions[version] : null;
  const normalizedCommit = typeof currentCommit === "string" ? currentCommit.trim().toLowerCase() : "";
  if (trimmed.toLowerCase() === "manifest") {
    // Preview builds never masquerade as archived releases.
    if (releaseStatus !== "release") return null;
    if (!rec || typeof rec.versionDoi !== "string" || typeof rec.commit !== "string") return null;
    // B12: Bind archived version DOI strictly to commit agreement.
    if (!normalizedCommit || rec.commit.toLowerCase() !== normalizedCommit) {
      if (hasFlag("--strict-doi")) {
        fail("version DOI commit mismatch for " + version + ": manifest has " + rec.commit + ", current commit is " + (currentCommit || "null"));
      }
      return null;
    }
    return rec.versionDoi;
  }
  if (!DOI_RE.test(trimmed)) {
    fail("--version-doi must be a valid DOI (10.xxxx/...), manifest, or null, got " + trimmed);
  }
  if (releaseStatus !== "release") {
    fail("--version-doi cannot be set on a preview build; preview must keep versionDoi null");
  }
  // B12: Explicit --version-doi overrides must pass the same manifest
  // version/DOI/commit consistency checks as automatic manifest lookup.
  if (!rec || typeof rec.versionDoi !== "string" || typeof rec.commit !== "string") {
    fail("explicit --version-doi rejected: version " + version + " is not archived in release-dois.json");
  }
  if (trimmed !== rec.versionDoi) {
    fail("explicit --version-doi mismatch for " + version + ": manifest has " + rec.versionDoi + ", got " + trimmed);
  }
  if (!normalizedCommit || rec.commit.toLowerCase() !== normalizedCommit) {
    fail("explicit --version-doi commit mismatch for " + version + ": manifest has " + rec.commit + ", current commit is " + (currentCommit || "null"));
  }
  return trimmed;
}

function check() {
  const assetV = readAssetV();
  const meta = JSON.parse(readFileSync(META, "utf8"));
  const manifest = loadDoiManifest();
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
  if (meta.releaseStatus === "preview" && meta.versionDoi !== null) {
    fail("build-meta preview build must keep versionDoi null");
  }
  if (meta.version !== RELEASE_VERSION) fail("build-meta version must be " + RELEASE_VERSION + ", got " + meta.version);
  if (meta.conceptDoi !== CONCEPT_DOI) fail("build-meta conceptDoi must be " + CONCEPT_DOI + ", got " + meta.conceptDoi);
  if (!("versionDoi" in meta)) fail("build-meta versionDoi field missing");
  if (meta.versionDoi !== null) {
    if (typeof meta.versionDoi !== "string" || !DOI_RE.test(meta.versionDoi)) {
      fail("build-meta versionDoi must be null or a valid DOI, got " + String(meta.versionDoi));
    }
    if (meta.releaseStatus !== "release") {
      fail("build-meta versionDoi requires releaseStatus release");
    }
    const rec = manifest.versions[meta.version];
    if (!rec || rec.versionDoi !== meta.versionDoi) {
      fail("build-meta versionDoi does not match manifest record for version " + meta.version);
    }
    if (typeof commit !== "string" || rec.commit.toLowerCase() !== commit.toLowerCase()) {
      fail("build-meta versionDoi requires commit agreement with manifest commit " + rec.commit);
    }
  }
  console.log("PASS stamp check asset " + expect + " commit " + String(commit) + " manifestVersions " + Object.keys(manifest.versions).length);
}

function stamp() {
  const meta = JSON.parse(readFileSync(META, "utf8"));
  const manifest = loadDoiManifest();
  const dryRun = hasFlag("--dry-run");
  const commitOverride = readArgValue("--commit");
  if (commitOverride !== undefined) {
    if (!dryRun) fail("--commit override is only permitted with --dry-run");
    if (!/^[0-9a-f]{40}$/i.test(commitOverride)) fail("--commit must be a 40-char hex SHA, got " + commitOverride);
  }
  const sha = commitOverride || git(["rev-parse", "HEAD"]);
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!sha) fail("git rev-parse HEAD unavailable");
  const version = readArgValue("--version") || RELEASE_VERSION;
  const releaseStatus = resolveReleaseStatus(branch);
  const versionDoi = resolveVersionDoi(releaseStatus, version, manifest, sha);
  meta.commit = sha;
  meta.gitCommit = sha;
  meta.branch = branch;
  meta.builtAt = new Date().toISOString();
  meta.assetVersion = "v" + readAssetV();
  meta.releaseStatus = releaseStatus;
  meta.version = version;
  meta.conceptDoi = CONCEPT_DOI;
  meta.versionDoi = versionDoi;
  if (dryRun) {
    console.log(JSON.stringify(meta));
    return;
  }
  writeFileSync(META, JSON.stringify(meta, null, 2) + "\n");
  console.log("stamped " + sha + " on " + branch + " releaseStatus " + meta.releaseStatus + " versionDoi " + String(meta.versionDoi));
}

const arg = process.argv[2] || "--check";
if (arg === "--check") check();
else if (arg === "--stamp") stamp();
else fail("usage: node work/stamp_build_meta.mjs --check|--stamp [--release-status preview|release] [--version-doi <doi|manifest|null>] [--version <semver>] [--strict-doi] [--commit <sha> --dry-run] [--dry-run]");
