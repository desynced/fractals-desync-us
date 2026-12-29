#!/usr/bin/env node
/* Registry-driven save, share and replay contract for every entry.
 * Field declarations are read from each viewer module, so a new entry is
 * covered as soon as it is registered. The browser half lives in
 * work/test_state_replay_browser.py.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const load = (p) => import(pathToFileURL(path.join(ROOT, p)).href);

const failures = [];
let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log("PASS " + name);
  } catch (err) {
    failures.push(name);
    console.log("FAIL " + name + ": " + String((err && err.message) || err).split("\n").slice(0, 6).join(" | "));
  }
}

const registry = await load("site/fractals/registry.js");
const recipe = await load("site/fractals/recipe.js");
const hashState = await load("site/fractals/hash-state.js");
const kernels = await load("cli/kernels.mjs");
const snapshots = await load("site/fractals/snapshots.js");
const { viewerContract } = await load("work/replay_support.mjs");

function viewerSource(slug) {
  const dir = path.join(ROOT, "site/fractals", slug);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith(".js"))
    .map((f) => "site/fractals/" + slug + "/" + f)
    .filter((f) => read(f).includes("createHashState({"));
  assert.equal(hits.length, 1, "one viewer module declares hash state for " + slug);
  return read(hits[0]);
}

function declaredFields(slug) {
  const src = viewerSource(slug);
  const at = src.indexOf("fields: [", src.indexOf("createHashState({"));
  const block = src.slice(at, src.indexOf("]", src.lastIndexOf("{ key:", src.indexOf("})", at))));
  const out = [];
  for (const m of block.matchAll(/\{\s*key:\s*"([^"]+)",\s*hash:\s*"([^"]+)"([^\n]*)/g)) {
    const rest = m[3];
    const type = (rest.match(/type:\s*"([^"]+)"/) || [])[1] || "float";
    const num = (k) => { const v = rest.match(new RegExp(k + ":\\s*(-?[0-9.eExxa-fA-F]+)\\s*[,}]")); return v ? Number(v[1]) : null; };
    out.push({ key: m[1], hash: m[2], type, integer: type === "int", min: num("min"), max: num("max") });
  }
  return { src, fields: out };
}

const entries = registry.fractals.map((f) => Object.assign({ index: f.index, slug: f.slug }, declaredFields(f.slug)));
const specsOf = (e) => Object.fromEntries(e.fields.map((f) => [f.key, { type: f.type, integer: f.integer, min: f.min, max: f.max }]));
const isBool = (f) => f.type === "bool" || f.type === "invbool";

function sample(e, kind) {
  const p = {};
  for (const f of e.fields) {
    const lo = f.min == null ? 0 : f.min, hi = f.max == null ? lo + 3 : f.max;
    if (isBool(f)) p[f.key] = kind !== "min";
    else if (f.type === "color") p[f.key] = kind === "min" ? "#000000" : "#12AB34";
    else if (f.type === "str") p[f.key] = kind === "min" ? "" : "3,9";
    else if (kind === "min") p[f.key] = lo;
    else if (kind === "max") p[f.key] = hi;
    else if (f.integer) p[f.key] = Math.round((lo + hi) / 2);
    else p[f.key] = lo + (hi - lo) / (Math.E * 1.000000123);
  }
  return p;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "state-replay-"));
const cli = (...args) => spawnSync(process.execPath, [path.join(ROOT, "cli/fractals-cli.mjs"), ...args], { cwd: ROOT, encoding: "utf8" });
const tmpRecipe = (obj) => { const p = path.join(tmp, "r.json"); fs.writeFileSync(p, JSON.stringify(obj)); return p; };
const rejected = (r, what) => {
  assert.notEqual(r.status, 0, what + " was accepted");
  assert.ok(r.stderr.trim().length > 0, what + " gave no error text");
  assert.equal(r.stdout.trim(), "", what + " printed output");
};

try {
  await check("every registered entry declares viewer fields matching the recipe contract", () => {
    assert.ok(entries.length >= 18);
    assert.deepEqual(recipe.ENTRY_SLUGS.map((x) => x.slug), entries.map((e) => e.slug));
    for (const e of entries) {
      assert.ok(e.fields.length >= 8, e.slug + " fields parsed");
      const table = recipe.viewerFieldTypes && recipe.viewerFieldTypes(e.slug);
      assert.ok(table, "missing viewer field types for " + e.slug);
      const want = Object.fromEntries(e.fields.map((f) => [f.key, f.type]));
      const got = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.type]));
      assert.deepEqual(got, want, e.slug);
    }
  });

  await check("boolean viewer fields are never stored as numbers", () => {
    for (const e of entries) {
      for (const f of e.fields.filter(isBool)) {
        const num = new RegExp("(?:\\b" + f.key + ":\\s*[01](?=[,\\s}])|state\\." + f.key + "\\s*=\\s*[^;\\n]*(?:\\?\\s*1\\s*:\\s*0|\\|\\s*0|Number\\())");
        assert.ok(!num.test(e.src), e.slug + "." + f.key + " stores a number");
      }
    }
  });

  await check("recipe round trips at bounds and with high-precision values", () => {
    for (const e of entries) {
      const fieldSpecs = specsOf(e);
      for (const kind of ["min", "max", "mid"]) {
        const params = sample(e, kind);
        const r1 = recipe.buildRecipeObject({ slug: e.slug, params, seed: 3 });
        const p1 = recipe.parseRecipeJson(JSON.stringify(r1), { expectedSlug: e.slug, fieldSpecs });
        assert.ok(p1.ok, e.slug + " " + kind + ": " + p1.error);
        assert.deepEqual(p1.recipe.params, params, e.slug + " " + kind);
        const r2 = recipe.buildRecipeObject({ slug: e.slug, params: p1.recipe.params, seed: 3 });
        assert.equal(JSON.stringify(r2.params), JSON.stringify(r1.params));
      }
    }
  });

  await check("URL hash serialization is lossless for every numeric field", () => {
    for (const e of entries) {
      const fields = e.fields.map((f) => ({ key: f.key, hash: f.hash, type: f.type === "float" ? undefined : f.type, digits: 2 }));
      const defaults = sample(e, "min");
      for (const kind of ["max", "mid"]) {
        const want = sample(e, kind);
        const state = Object.assign({}, want);
        const hs = hashState.createHashState({ fields, defaults, getState: () => state });
        const q = hs.encode();
        hs.decode("#" + q);
        assert.deepEqual(state, want, e.slug + " " + kind);
        assert.equal(hs.encode(), q);
        hs.dispose();
      }
    }
    const exact = [7.5838967, 7.58 + 1e-12, 1 / 3, Math.PI, 1.234567890123e-7, -2.718281828459045, 123456.789012345];
    for (const v of exact) assert.equal(Number(hashState.fmtNum(v)), v);
    assert.equal(hashState.fmtNum(-0), "0");
  });

  await check("Entry 17 verdict survives hash and recipe round trips near the boundary", async () => {
    const { fheMetrics } = await load("site/fractals/fhe-noise-budget-cliff/math.js");
    const fields = [{ key: "depth", hash: "l", digits: 2, min: 0, max: 12 }, { key: "baseNoise", hash: "bn", digits: 2, min: 0.5, max: 12 }, { key: "bootstrap", hash: "bs", digits: 2, min: 0, max: 1 }];
    const defaults = { depth: 1.5, baseNoise: 2.4, bootstrap: 0 };
    const e = entries.find((x) => x.index === "17");
    const verdict = (s) => fheMetrics(s.depth, s.baseNoise, s.bootstrap).status;
    const state = Object.assign({}, defaults);
    const hs = hashState.createHashState({ fields, defaults, getState: () => state });
    const vals = [7.58, 7.5838967];
    for (let i = 0; i < 40; i++) vals.push(7.5 + i * 0.0071234567);
    for (const depth of vals) {
      const want = { depth, baseNoise: 0.5 + (depth - 7.5) * 1e-3, bootstrap: 1e-8 };
      Object.assign(state, want);
      hs.decode(hs.encode());
      assert.deepEqual(state, want);
      const r = recipe.parseRecipeJson(JSON.stringify(recipe.buildRecipeObject({ slug: e.slug, params: want })), { fieldSpecs: specsOf(e) });
      assert.equal(verdict(r.recipe.params), verdict(want));
    }
    hs.dispose();
  });

  await check("Entry 17 shader base-noise domain matches the declared field domain", () => {
    const e = entries.find((x) => x.index === "17");
    const f = e.fields.find((x) => x.key === "baseNoise");
    const m = e.src.match(/baseN\s*=\s*clamp\(\s*uParams\.y\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)/);
    assert.ok(m, "shader base noise clamp present");
    assert.deepEqual([Number(m[1]), Number(m[2])], [f.min, f.max]);
    const cpu = read("site/fractals/fhe-noise-budget-cliff/math.js");
    assert.ok(cpu.includes("0.5") && f.min === 0.5 && f.max === 12);
  });

  await check("multi-turn camera yaw wraps consistently on state, hash and recipe import", () => {
    const orbit = entries.filter((e) => e.fields.some((f) => f.key === "yawOff"));
    assert.ok(orbit.length >= 16);
    for (const e of orbit) {
      const f = e.fields.find((x) => x.key === "yawOff");
      assert.ok(Number.isFinite(f.min) && Number.isFinite(f.max), e.slug + " yaw bounds parsed");
      for (const raw of [f.max + 0.7, f.min - 2.2, 31.4, -77.7]) {
        const sameView = (v) => {
          assert.ok(v >= f.min && v <= f.max, e.slug + " wrapped yaw in range: " + v);
          const d = Math.atan2(Math.sin(v - raw), Math.cos(v - raw));
          assert.ok(Math.abs(d) < 1e-9, e.slug + " keeps orientation");
        };
        const state0 = { yawOff: 0 };
        let state = state0;
        const hs = hashState.createHashState({ fields: [f], defaults: { yawOff: 0 }, getState: () => state });
        state = hs.watch(state0);
        state.yawOff = raw;
        sameView(state.yawOff);
        const q = hs.encode();
        const v = state.yawOff;
        hs.decode(q);
        assert.equal(state.yawOff, v);
        hs.decode(f.hash + "=" + raw);
        sameView(state.yawOff);
        hs.dispose();
        const r = recipe.parseRecipeJson(JSON.stringify(recipe.buildRecipeObject({ slug: e.slug, params: { yawOff: raw } })), { fieldSpecs: specsOf(e) });
        assert.ok(r.ok, e.slug + ": " + r.error);
        sameView(r.recipe.params.yawOff);
      }
    }
  });

  await check("unknown and invalid recipe parameters are rejected for every entry", () => {
    for (const e of entries) {
      const fieldSpecs = specsOf(e);
      const bad = (params) => {
        const r = recipe.parseRecipeJson(JSON.stringify({ schema: recipe.RECIPE_SCHEMA, recipeSchemaVersion: 1, slug: e.slug, params }), { expectedSlug: e.slug, fieldSpecs });
        assert.equal(r.ok, false, e.slug + " accepted " + JSON.stringify(params));
        assert.ok(r.error);
      };
      bad({ notARealParam: 1 });
      for (const f of e.fields) {
        bad({ [f.key]: null });
        bad({ [f.key]: [1] });
        if (isBool(f)) { bad({ [f.key]: "false" }); bad({ [f.key]: 2 }); }
        else if (f.type === "color") bad({ [f.key]: "blue" });
        else if (f.type === "str") bad({ [f.key]: 4 });
        else {
          bad({ [f.key]: "1" });
          bad({ [f.key]: true });
          if (f.integer) bad({ [f.key]: (f.min || 0) + 0.25 });
          if (f.max != null && f.key !== "yawOff") bad({ [f.key]: f.max + 1 });
          if (f.min != null && f.key !== "yawOff") bad({ [f.key]: f.min - 1 });
        }
      }
      // Untyped specs in hash-state mean numbers.
      const untyped = Object.fromEntries(Object.entries(fieldSpecs).map(([k, s]) => [k, s.type === "float" ? Object.assign({}, s, { type: undefined }) : s]));
      const fl = e.fields.find((f) => f.type === "float");
      const u = recipe.parseRecipeJson({ recipeSchemaVersion: 1, slug: e.slug, params: { [fl.key]: "2" } }, { fieldSpecs: untyped });
      assert.equal(u.ok, false, e.slug + " untyped numeric spec accepted a string");
    }
    assert.ok(recipe.checkRecipeCombination, "cross-field validation present");
    assert.ok(recipe.checkRecipeCombination("fri-polynomial-folding", { foldFocus: 7 }, { nIdx: 1, bIdx: 1 }));
    assert.equal(recipe.checkRecipeCombination("fri-polynomial-folding", { foldFocus: 5 }, { nIdx: 1, bIdx: 1 }), null);
    assert.ok(recipe.checkRecipeCombination("twin-spiral-kleinian-column", { ss: 2 }, {}));
    assert.ok(recipe.checkRecipeCombination("henon-atanh-bifolium-totem", { ss: 3 }, {}));
    assert.equal(recipe.checkRecipeCombination("henon-atanh-bifolium-totem", { ss: 0 }, {}), null);
  });

  await check("legacy numeric 0/1 exports of Entries 02 and 07 migrate to booleans", () => {
    const cases = [["02", { cuts: 1 }], ["07", { babai: 0, spectral: 1 }]];
    for (const [idx, params] of cases) {
      const e = entries.find((x) => x.index === idx);
      const r = recipe.parseRecipeJson(JSON.stringify(recipe.buildRecipeObject({ slug: e.slug, params })), { fieldSpecs: specsOf(e) });
      assert.ok(r.ok, r.error);
      for (const k of Object.keys(params)) assert.equal(r.recipe.params[k], params[k] === 1);
      const other = recipe.parseRecipeJson({ recipeSchemaVersion: 1, slug: e.slug, params: { anim: 1 } }, { fieldSpecs: specsOf(e) });
      assert.equal(other.ok, false, "other booleans stay strict");
    }
  });

  await check("CLI rejects unknown and malformed parameters for every entry", () => {
    for (const k of kernels.CATALOG) {
      const first = k.params[0];
      rejected(cli("sweep", k.entry, "--param", first + "x", "--values", "1,2"), k.entry + " sweep typo");
      if (k.entry === "01" || k.entry === "11" || k.entry === "17") {
        rejected(cli("run", k.entry, "--param", first + "x=1"), k.entry + " run typo");
        rejected(cli("recipe", k.entry, "--param", first + "x=1"), k.entry + " recipe typo");
      }
    }
    rejected(cli("run", "01", "--param", "cx"), "run without value");
    rejected(cli("run", "01", "--param", "cx=abc"), "run text value");
    rejected(cli("run", "01", "--param", "cx="), "run empty value");
    rejected(cli("run", "01", "--param", "cx=0x1"), "run hex value");
    rejected(cli("run", "01", "--param", "cx=0.1", "--param", "cx=0.2"), "duplicate");
    rejected(cli("run", "01", "--seed", "abc"), "bad seed");
    rejected(cli("run", "11", "--param", "n=100"), "unsupported block length");
    rejected(cli("run", "09", "--param", "primeIndex=99"), "prime index out of range");
    rejected(cli("sweep", "17", "--param", "depth", "--values", "1,abc"), "bad sweep value");
    rejected(cli("sweep", "17", "--param", "baseNosie=1", "--param", "depth", "--values", "1,2"), "bad sweep base");
    rejected(cli("list", "--param", "depth=1"), "list --param");
    rejected(cli("verify", "01", "--param", "cx=1"), "verify --param");
    rejected(cli("run", "01", "--format", "xml"), "unknown format");
  });

  await check("CLI and browser recipe contracts agree for every kernel", async () => {
    assert.deepEqual(kernels.CATALOG.map((k) => k.slug), entries.map((e) => e.slug));
    for (const k of kernels.CATALOG) {
      const e = entries.find((x) => x.slug === k.slug);
      const fieldSpecs = specsOf(e);
      const aliases = (recipe.CLI_VIEWER_ALIASES || {})[k.slug] || [];
      const only = (recipe.CLI_ONLY_PARAMS || {})[k.slug] || [];
      // Resolve symbolic bounds so the sample is a state the viewer can export.
      const contract = await viewerContract(e.slug);
      const sampled = sample(Object.assign({}, e, { fields: contract.fields }), "mid");
      if ("ss" in sampled) sampled.ss = 4;
      const full = recipe.buildRecipeObject({ slug: e.slug, params: sampled, seed: 5 });
      const replay = cli("run", "--recipe", tmpRecipe(full));
      assert.equal(replay.status, 0, k.entry + " full browser export: " + replay.stderr);
      const params = {};
      for (const name of k.params) {
        const a = aliases.find((x) => x.cli === name);
        if (k.entry === "18" && name === "prime") { params.prime = 5; continue; }
        if (only.includes(name)) {
          assert.ok(!fieldSpecs[name], name + " marked CLI-only but present in viewer");
          const r = recipe.parseRecipeJson({ recipeSchemaVersion: 1, slug: e.slug, params: { [name]: 8 } }, { fieldSpecs });
          assert.equal(r.ok, false);
          assert.match(r.error, /CLI-only/);
          continue;
        }
        const vk = a ? a.viewer : name;
        assert.ok(fieldSpecs[vk], k.entry + " kernel parameter " + name + " has no viewer mapping");
        const s = fieldSpecs[vk];
        params[name] = a && a.table ? a.table[a.table.length - 1] : s.min != null && s.max != null ? (s.integer ? s.max : s.min + (s.max - s.min) / 3) : s.min != null ? s.min : 1;
      }
      const args = Object.entries(params).flatMap(([n, v]) => ["--param", n + "=" + v]);
      const made = cli("recipe", k.entry, ...args);
      assert.equal(made.status, 0, k.entry + ": " + made.stderr);
      const inBrowser = recipe.parseRecipeJson(made.stdout, { expectedSlug: e.slug, fieldSpecs });
      assert.ok(inBrowser.ok, k.entry + " CLI -> browser: " + inBrowser.error);
      const back = recipe.recipeToCliParams(recipe.buildRecipeObject({ slug: e.slug, params: inBrowser.recipe.params }));
      for (const [n, v] of Object.entries(params)) assert.equal(back[n], v, k.entry + " " + n + " survives CLI -> browser -> CLI");
      const cliSpecs = kernels.recipeFieldSpecs ? kernels.recipeFieldSpecs(k) : undefined;
      const name = k.params[0];
      for (const badValue of [true, "1", null]) {
        const r = recipe.buildRecipeObject({ slug: e.slug, params: { [name]: 1 } });
        r.params = r.state = { [name]: badValue };
        assert.equal(recipe.parseRecipeJson(JSON.stringify(r), { fieldSpecs: cliSpecs }).ok, false, k.entry + " CLI recipe value " + JSON.stringify(badValue));
        if (e.index === "01" && badValue === true) rejected(cli("run", "--recipe", tmpRecipe(r)), "CLI recipe boolean as number");
      }
      const stray = recipe.buildRecipeObject({ slug: e.slug, params: { strayParam: 1 } });
      assert.equal(recipe.parseRecipeJson(JSON.stringify(stray), { fieldSpecs: cliSpecs }).ok, false, k.entry + " unknown CLI recipe key");
      if (e.index === "17") rejected(cli("run", "--recipe", tmpRecipe(stray)), "unknown CLI recipe key");
    }
  });

  await check("named snapshots for Entries 15-18 carry the full viewer preset", async () => {
    for (const e of entries.filter((x) => Number(x.index) >= 15)) {
      const mod = await load("site/fractals/" + e.slug + "/math.js");
      assert.equal(typeof mod.viewPresetState, "function", e.slug + " shares presets");
      const shots = snapshots.snapshotsFor(e.slug);
      assert.ok(shots.length >= 3);
      for (const s of shots) {
        assert.deepEqual(s.state, mod.viewPresetState(s.state.view), e.slug + " " + s.id);
        for (const key of Object.keys(s.state)) assert.ok(e.fields.some((f) => f.key === key), key);
      }
      assert.ok(e.src.includes("Object.assign(state, viewPresetState("), e.slug + " viewer uses shared preset");
    }
  });

  await check("numeric controls only commit edited input", () => {
    const src = read("site/fractals/viewer-tools.js");
    const at = src.indexOf("const commitNumeric");
    assert.ok(at > 0, "commitNumeric present");
    assert.match(src.slice(at, at + 300), /if \(!dirty\)/);
  });

  await check("lineage map, preview grid and metadata shells cover every entry", () => {
    const edges = registry.LINEAGE_EDGES.concat(registry.LINEAGE_MAP_EXTRA_EDGES || []);
    for (const e of entries) {
      const n = registry.LINEAGE_NODES[e.index];
      assert.ok(n, "lineage node " + e.index);
      assert.ok(n.y + registry.LINEAGE_NODE.h <= registry.LINEAGE_VIEW.h);
      assert.ok(edges.some((x) => x.a === e.index || x.b === e.index), "lineage edge " + e.index);
    }
    const og = spawnSync("python3", ["-B", "-c", "import sys; sys.path.insert(0, 'work'); import make_og as m; m.check_registry_coverage(); n = " + entries.length + "; r = m.index_row_counts(n); assert sum(r) == n and max(r) <= 6"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(og.status, 0, og.stderr);
    const meta = spawnSync("python3", ["-B", "work/make_meta.py", "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(meta.status, 0, meta.stdout + meta.stderr);
    assert.ok(meta.stdout.includes(String(entries.length + 1) + " shells"), meta.stdout);
    const hub = read("site/hub-console.js");
    assert.ok(!/\?recipe=/.test(hub), "hub uses #recipe=");
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  console.log("FAILED " + failures.length + " of " + (passed + failures.length) + " state replay checks");
  process.exit(1);
}
console.log("PASS test_state_replay: " + passed + "/" + passed + " checks across " + entries.length + " entries");
