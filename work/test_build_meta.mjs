/* Build-meta, asset-version, and exact-version DOI manifest checks. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "work", "stamp_build_meta.mjs");

function run(args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

// 1. Committed tree check
const chk = run(["--check"]);
process.stdout.write(chk.stdout || "");
process.stderr.write(chk.stderr || "");
if (chk.status !== 0) process.exit(chk.status || 1);

// 2. Preview build with --version-doi manifest MUST keep versionDoi null
const prevManifest = run(["--stamp", "--dry-run", "--release-status", "preview", "--version-doi", "manifest"]);
assert.equal(prevManifest.status, 0, "preview manifest dry-run failed: " + prevManifest.stdout + prevManifest.stderr);
const prevMeta = JSON.parse(prevManifest.stdout.trim());
assert.equal(prevMeta.releaseStatus, "preview");
assert.equal(prevMeta.versionDoi, null, "preview build must never stamp a version DOI");

// 3. Negative control: preview build MUST reject explicit --version-doi
const prevReject = run(["--stamp", "--dry-run", "--release-status", "preview", "--version-doi", "10.5281/zenodo.25551215"]);
assert.notEqual(prevReject.status, 0, "preview build must reject explicit version DOI");

// 4. Release build with --version-doi manifest resolves exact archived v1.3.1 DOI
const rel131 = run(["--stamp", "--dry-run", "--release-status", "release", "--version", "1.3.1", "--version-doi", "manifest"]);
assert.equal(rel131.status, 0, "release 1.3.1 manifest dry-run failed");
const rel131Meta = JSON.parse(rel131.stdout.trim());
assert.equal(rel131Meta.releaseStatus, "release");
assert.equal(rel131Meta.versionDoi, "10.5281/zenodo.25551215");

// 5. Negative control: unarchived future version MUST NOT inherit previous version DOI
const rel140 = run(["--stamp", "--dry-run", "--release-status", "release", "--version", "1.4.0", "--version-doi", "manifest"]);
assert.equal(rel140.status, 0, "release 1.4.0 manifest dry-run failed");
const rel140Meta = JSON.parse(rel140.stdout.trim());
assert.equal(rel140Meta.versionDoi, null, "unarchived 1.4.0 must keep versionDoi null");

console.log("PASS build-meta DOI manifest & preview-vs-release provenance checks");
