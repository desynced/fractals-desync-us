/* Build-meta, asset-version, and commit-bound exact-version DOI manifest checks. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "work", "stamp_build_meta.mjs");
const ARCHIVED_V131_COMMIT = "ba2ec9b6cd28ba417e722370ceaef58c1b2487c5";
const MISMATCHED_COMMIT = "1111111111111111111111111111111111111111";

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

// 4. Positive control (B12): release build with --version-doi manifest and matching archived commit resolves v1.3.1 DOI
const rel131Match = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "manifest", "--commit", ARCHIVED_V131_COMMIT,
]);
assert.equal(rel131Match.status, 0, "release 1.3.1 manifest dry-run with matching commit failed: " + rel131Match.stdout + rel131Match.stderr);
const rel131MatchMeta = JSON.parse(rel131Match.stdout.trim());
assert.equal(rel131MatchMeta.releaseStatus, "release");
assert.equal(rel131MatchMeta.commit, ARCHIVED_V131_COMMIT);
assert.equal(rel131MatchMeta.versionDoi, "10.5281/zenodo.25551215");
assert.equal(rel131MatchMeta.conceptDoi, "10.5281/zenodo.25496500");

// 5. Negative control (B12): release build with --version-doi manifest on mismatched commit MUST NOT attach archived DOI
const rel131Mismatch = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "manifest", "--commit", MISMATCHED_COMMIT,
]);
assert.equal(rel131Mismatch.status, 0, "release 1.3.1 manifest dry-run with mismatched commit failed");
const rel131MismatchMeta = JSON.parse(rel131Mismatch.stdout.trim());
assert.equal(rel131MismatchMeta.versionDoi, null, "mismatched commit must fall back to null versionDoi (concept DOI only)");
assert.equal(rel131MismatchMeta.conceptDoi, "10.5281/zenodo.25496500");

// 6. Negative control (B12): --strict-doi fails on commit mismatch
const strictMismatch = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "manifest", "--strict-doi", "--commit", MISMATCHED_COMMIT,
]);
assert.notEqual(strictMismatch.status, 0, "--strict-doi must fail on version DOI commit mismatch");

// 7. Negative control (B12): explicit --version-doi fails on commit mismatch against manifest record
const explicitMismatch = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "10.5281/zenodo.25551215", "--commit", MISMATCHED_COMMIT,
]);
assert.notEqual(explicitMismatch.status, 0, "explicit --version-doi must fail when commit disagrees with manifest record");

// 8. Negative control: unarchived future version MUST NOT inherit previous version DOI
const rel140 = run(["--stamp", "--dry-run", "--release-status", "release", "--version", "1.4.0", "--version-doi", "manifest"]);
assert.equal(rel140.status, 0, "release 1.4.0 manifest dry-run failed");
const rel140Meta = JSON.parse(rel140.stdout.trim());
assert.equal(rel140Meta.versionDoi, null, "unarchived 1.4.0 must keep versionDoi null");

// 9. Negative control (B12 H5): explicit wrong DOI at the right archived commit MUST fail
const explicitWrongDoi = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "10.5281/zenodo.99999999", "--commit", ARCHIVED_V131_COMMIT,
]);
assert.notEqual(explicitWrongDoi.status, 0, "explicit wrong --version-doi at matching commit must fail");

// 10. Negative control (B12 H5): explicit DOI for an unarchived version MUST fail
const explicitUnarchived = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.4.0", "--version-doi", "10.5281/zenodo.25551215", "--commit", ARCHIVED_V131_COMMIT,
]);
assert.notEqual(explicitUnarchived.status, 0, "explicit --version-doi for unarchived version must fail");

// 11. Positive control (B12 H5): explicit matching DOI at matching archived commit succeeds
const explicitMatch = run([
  "--stamp", "--dry-run", "--release-status", "release",
  "--version", "1.3.1", "--version-doi", "10.5281/zenodo.25551215", "--commit", ARCHIVED_V131_COMMIT,
]);
assert.equal(explicitMatch.status, 0, "explicit matching --version-doi at archived commit must succeed");
assert.equal(JSON.parse(explicitMatch.stdout.trim()).versionDoi, "10.5281/zenodo.25551215");

console.log("PASS build-meta DOI manifest, commit-bound provenance & preview-vs-release checks");
