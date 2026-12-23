#!/usr/bin/env node
/* Syntax gate for EVERY .js file under site/ (P17).
 * Uses `node --input-type=module --check` for ES modules and `node --check`
 * for classic scripts (e.g. site/sw.js). Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "../site");

// Classic (non-ESM) scripts served without type="module"
const CLASSIC_SCRIPTS = new Set(["sw.js"]);

function walkJs(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkJs(full, out);
    } else if (ent.isFile() && ent.name.endsWith(".js")) {
      out.push(full);
    }
  }
  return out;
}

const files = walkJs(SITE_DIR);
if (files.length === 0) {
  console.error("FAIL check_js_syntax: no .js files found under " + SITE_DIR);
  process.exit(1);
}

let failures = 0;
let esmCount = 0;
let classicCount = 0;

for (const absPath of files) {
  const relPath = path.relative(SITE_DIR, absPath).split(path.sep).join("/");
  const isClassic = CLASSIC_SCRIPTS.has(relPath);
  let res;
  if (isClassic) {
    classicCount += 1;
    res = spawnSync(process.execPath, ["--check", absPath], { encoding: "utf8" });
  } else {
    esmCount += 1;
    const src = fs.readFileSync(absPath, "utf8");
    res = spawnSync(process.execPath, ["--input-type=module", "--check"], {
      input: src,
      encoding: "utf8",
    });
  }
  if (res.status !== 0) {
    failures += 1;
    console.error("SYNTAX FAIL [" + (isClassic ? "classic" : "esm") + "] site/" + relPath);
    if (res.stderr) console.error(res.stderr.trim());
  }
}

if (failures > 0) {
  console.error("FAIL check_js_syntax: " + failures + " of " + files.length + " file(s) failed syntax validation");
  process.exit(1);
}

console.log(
  "PASS check_js_syntax: " + files.length + " JS files validated (" + esmCount + " ESM + " + classicCount + " classic)"
);
