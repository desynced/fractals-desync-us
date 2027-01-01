// Drawer provenance accepts only metadata for the mounted bundle.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const drawer = read("site/fractals/experiments/drawer.js");
const tools = read("site/fractals/viewer-tools.js");
const { ASSET_V } = await import(pathToFileURL(path.join(root, "site/fractals/a11y.js")).href);
const expected = "v" + ASSET_V;
const meta = JSON.parse(read("site/build-meta.json"));
assert.equal(expected, meta.assetVersion);

const call = tools.match(/mountExperimentDrawer\(host, (\{[^\n]*\})\);/);
assert.ok(call, "viewer tools mounts the drawer");
const options = vm.runInNewContext("(" + call[1] + ")", { slug: "test", signal: null, ASSET_V });
assert.equal(options.assetVersion, expected);
assert.ok(drawer.includes("loadBuildProvenance(runController.signal, options.assetVersion)"));

const callers = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else if (ent.name.endsWith(".js")) {
      const src = fs.readFileSync(full, "utf8");
      for (const m of src.matchAll(/(?<!function )mountExperimentDrawer\(([^\n]*)/g)) {
        callers.push(path.relative(root, full));
        assert.ok(m[1].includes('assetVersion: "v" + ASSET_V'), "drawer caller must pass assetVersion: " + m[1]);
      }
    }
  }
}
walk(path.join(root, "site"));
assert.deepEqual(callers, ["site/fractals/viewer-tools.js"]);

const start = drawer.indexOf("function loadBuildProvenance(");
const end = drawer.indexOf("\n/*", start);
assert.ok(start >= 0);
let depth = 0;
let stop = -1;
for (let i = drawer.indexOf("{", start); i < drawer.length; i++) {
  if (drawer[i] === "{") depth++;
  if (drawer[i] === "}") {
    depth--;
    if (depth === 0) { stop = i + 1; break; }
  }
}
assert.ok(stop > start);

async function run(response) {
  const context = vm.createContext({
    AbortController,
    setTimeout,
    clearTimeout,
    PROVENANCE_FETCH_TIMEOUT_MS: 2500,
    fetch: async (url) => {
      assert.equal(url, "/build-meta.json");
      if (response instanceof Error) throw response;
      if (response === "missing") return { ok: false, json: async () => null };
      return { ok: true, json: async () => response };
    },
  });
  vm.runInContext("let cachedBuildProvenance = null;\n" + drawer.slice(start, stop), context);
  return async (version = options.assetVersion) => JSON.parse(JSON.stringify(await context.loadBuildProvenance(null, version)));
}

const empty = { commit: null, assetVersion: null, releaseStatus: null, build: null };
const good = { commit: "a".repeat(40), assetVersion: expected, releaseStatus: "release", version: "3.0.5" };
const want = { commit: good.commit, assetVersion: expected, releaseStatus: "release", build: "3.0.5" };

const matching = await run(good);
assert.deepEqual(await matching(), want);
assert.deepEqual(await matching(), want);
console.log("ok   matching metadata keeps provenance");

const mismatch = await run({ ...good, assetVersion: "v999999" });
assert.deepEqual(await mismatch(), empty);
console.log("ok   mismatched metadata omits provenance");

for (const response of ["missing", null, new Error("offline"), {}]) {
  const missing = await run(response);
  assert.deepEqual(await missing(), empty);
}
const noVersion = await run(good);
assert.deepEqual(await noVersion(null), empty);
console.log("ok   missing metadata omits provenance");
