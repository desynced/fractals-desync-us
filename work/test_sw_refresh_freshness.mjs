// Guard the service worker refresh path and the bare module cache keys.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sw = fs.readFileSync(path.join(root, "site/sw.js"), "utf8");
const engine = fs.readFileSync(path.join(root, "site/fractals/engine.js"), "utf8");
const asset = /export const ASSET_V = "(\d+)"/.exec(engine);
assert.ok(asset, "ASSET_V missing");
assert.equal(asset[1], "80");
assert.match(sw, /const CACHE_NAME = "desync-v83";/);
assert.match(sw, /cache:\s*"no-store"/);
const refresh = sw.slice(sw.indexOf("const canonicalUrl"));
assert.match(refresh, /cache:\s*"no-store"/, "background refresh must bypass the HTTP cache");
assert.ok(sw.includes('"/fractals/registry.js"'), "bare registry.js missing from precache");
assert.ok(sw.includes('"/fractals/citation-export.js"'), "bare citation-export.js missing from precache");
assert.ok(sw.includes('"/fractals/registry.js?v=80"'), "versioned registry.js missing from precache");
assert.ok(sw.includes('"/fractals/citation-export.js?v=80"'), "versioned citation-export.js missing from precache");
assert.match(sw, /key\.indexOf\("desync-"\) === 0 && key !== CACHE_NAME/);
console.log("PASS service worker refresh bypasses HTTP cache and precaches bare registry.js and citation-export.js");
