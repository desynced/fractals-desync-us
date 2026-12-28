/* v2.7.0 repository-wide ASCII and brand hygiene guard.
 * Scans every tracked text file (with explicit binary exclusions) for non-ASCII
 * bytes (> 0x7F) and forbidden third-party brand names.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico",
  ".woff", ".woff2", ".ttf", ".otf",
  ".pdf", ".zip", ".gz", ".tar", ".bin",
  ".olean", ".ilean", ".wasm",
]);

const BRAND_RE = new RegExp("\\b(" + "uni" + "fi|" + "ubi" + "quiti)\\b", "i");

const ls = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "buffer" });
assert.equal(ls.status, 0, "git ls-files failed");
const files = ls.stdout.toString("utf8").split("\0").filter(Boolean);

const nonAscii = [];
const brandHits = [];
let scanned = 0;

for (const rel of files) {
  const ext = path.extname(rel).toLowerCase();
  if (BINARY_EXTS.has(ext)) continue;
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const buf = fs.readFileSync(full);
  scanned++;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] > 0x7f) {
      nonAscii.push(rel + " (byte 0x" + buf[i].toString(16) + " at offset " + i + ")");
      break;
    }
  }
  const text = buf.toString("utf8");
  if (BRAND_RE.test(text)) {
    brandHits.push(rel);
  }
}

assert.deepEqual(nonAscii, [], "Non-ASCII bytes found in tracked text files: " + nonAscii.join(", "));
assert.deepEqual(brandHits, [], "Forbidden third-party brand names found: " + brandHits.join(", "));
console.log("PASS test_v27_ascii (scanned " + scanned + " tracked text files: 0 non-ASCII, 0 brand hits)");
