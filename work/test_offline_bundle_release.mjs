// Verify offline bundle --release stamps build-meta.json inside the zip without modifying site/.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const metaPath = path.join(root, "site", "build-meta.json");
const beforeMeta = fs.readFileSync(metaPath, "utf8");
const diskMeta = JSON.parse(beforeMeta);
const fakeSha = "a".repeat(40);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fractals-bundle-rel-"));
const zipPath = path.join(tmpDir, "offline-bundle.zip");

try {
  const build = spawnSync(
    "python3",
    ["work/build_offline_bundle.py", "--release", "--commit", fakeSha, "--branch", "main", "--out", zipPath],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(build.status, 0, "release bundle build failed: " + build.stdout + build.stderr);

  // Disk build-meta.json must remain untouched (preview / stamped-at-deploy).
  const afterMeta = fs.readFileSync(metaPath, "utf8");
  assert.equal(afterMeta, beforeMeta, "site/build-meta.json must not be modified on disk");

  // Inspect build-meta.json inside the zip using python3 zipfile.
  const readZip = spawnSync(
    "python3",
    ["-c", "import sys, zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.read('build-meta.json').decode('utf-8'))", zipPath],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(readZip.status, 0, readZip.stderr);
  const zipMeta = JSON.parse(readZip.stdout);
  assert.equal(zipMeta.releaseStatus, "release");
  assert.equal(zipMeta.commit, fakeSha);
  assert.equal(zipMeta.gitCommit, fakeSha);
  assert.equal(zipMeta.version, diskMeta.version);
  assert.equal(zipMeta.assetVersion, diskMeta.assetVersion);
  assert.equal(zipMeta.branch, "main");
  assert.ok(typeof zipMeta.builtAt === "string" && zipMeta.builtAt.length > 10);
  console.log("ok   release offline bundle stamps build-meta.json in zip without dirtying site/");

  // Verify SHA256SUMS.txt was generated and matches.
  const sums = fs.readFileSync(path.join(tmpDir, "SHA256SUMS.txt"), "utf8").trim();
  assert.match(sums, /^[0-9a-f]{64}  offline-bundle.zip$/);
  console.log("ok   release offline bundle writes valid SHA256SUMS.txt");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
