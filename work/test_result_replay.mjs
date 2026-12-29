#!/usr/bin/env node
/* Result replay, seeded differential and CLI contract checks for every entry.
 * REPLAY_SEED and REPLAY_BUDGET change the randomized run.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, read, load, viewerContract } from "./replay_support.mjs";
import { makeOracles, compareRow, rng32, presetState } from "./result_oracle.mjs";

const SEED = Number(process.env.REPLAY_SEED || 20261228) >>> 0;
const BUDGET = Math.max(1, Number(process.env.REPLAY_BUDGET || 24) | 0);
const failures = [];
let passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("PASS " + name); }
  catch (err) { failures.push(name); console.log("FAIL " + name + ": " + String((err && err.message) || err).split("\n").slice(0, 8).join(" | ")); }
}

const registry = await load("site/fractals/registry.js");
const recipe = await load("site/fractals/recipe.js");
const hashState = await load("site/fractals/hash-state.js");
const kernels = await load("cli/kernels.mjs");
const oracles = await makeOracles(load);
const contracts = [];
for (const f of registry.fractals) contracts.push(Object.assign({ entry: f.index }, await viewerContract(f.slug)));
const byId = (id) => contracts.find((c) => c.entry === id);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "result-replay-"));
const cli = (...args) => spawnSync(process.execPath, [path.join(ROOT, "cli/fractals-cli.mjs"), ...args.map(String)], { cwd: ROOT, encoding: "utf8" });
const file = (obj) => { const p = path.join(tmp, "r.json"); fs.writeFileSync(p, typeof obj === "string" ? obj : JSON.stringify(obj)); return p; };
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
const no = (r, what) => { assert.notEqual(r.status, 0, what + " accepted: " + r.stdout.slice(0, 200)); assert.ok(r.stderr.trim(), what); assert.equal(r.stdout.trim(), "", what); };

function exportOf(c, state) {
  return JSON.stringify(recipe.buildRecipeObject({ slug: c.slug, state: state }));
}
function replay(c, raw) {
  if (kernels.replayRecipe) return kernels.replayRecipe(raw);
  const k = kernels.resolveEntry(c.entry);
  const r = recipe.parseRecipeJson(raw, { fieldSpecs: kernels.recipeFieldSpecs(k) });
  if (!r.ok) throw new Error(r.error);
  return kernels.flattenRow(kernels.runKernel(k, recipe.recipeToCliParams(r.recipe), r.recipe.seed));
}
function compare(c, state) {
  const want = oracles[c.entry](state);
  const bad = compareRow(want, replay(c, exportOf(c, state)));
  assert.equal(bad.length, 0, c.entry + " " + bad.join("; ") + " state " + JSON.stringify(state));
}
const specsOf = (c) => Object.fromEntries(c.fields.map((f) => [f.key, f]));
const isBool = (f) => f.type === "bool" || f.type === "invbool";
const isNum = (f) => f.type === "int" || f.type === "float";
const PRESENTATION = new Set(["pal", "qual", "zoom", "yawOff", "pitchOff", "panX", "panY", "zFree", "speed", "animSpeed", "stepRate"]);

function domain(c, f) {
  if (f.key === "ss") return c.entry === "01" ? [1, 4] : [0, 1, 4];
  if (f.max - f.min > 64) return [f.min, f.min + 1, 42, Math.floor((f.min + f.max) / 2), f.max];
  return Array.from({ length: f.max - f.min + 1 }, (_, i) => f.min + i);
}
function legal(c, s) {
  if (c.entry === "12") {
    const N = [64, 128, 256][s.nIdx], B = [2, 4, 8][s.bIdx];
    s.foldFocus = Math.min(s.foldFocus, Math.log2(N / B));
    if (s.fraudList) s.fraudList = s.fraudList.split(",").map((x) => Number(x) % N).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).join(",");
    // The viewer wraps a single fraud leaf into N when it loads, so an
    // exported recipe never carries fraudIdx >= N while the fraud is on.
    else if (s.fraudOn && s.fraudIdx >= N) s.fraudIdx = s.fraudIdx % N;
  }
  return s;
}

// The viewer's declared hash fields and its afterDecode hook.
function hashOptions(c, st) {
  const fields = c.fields.map((f) => Object.assign({}, f));
  const afterDecode = (map) => {
    for (const f of fields) if (f.fallback && !(f.hash in map)) { const v = f.fallback(st); if (v != null) st[f.key] = v; }
  };
  return { fields, afterDecode };
}
function hashRoundTrip(c, state) {
  const st = Object.assign({}, state);
  const hs = hashState.createHashState(Object.assign(hashOptions(c, st), { defaults: c.defaults, getState: () => st }));
  const q = hs.encode();
  hs.decode(q);
  hs.dispose();
  assert.deepEqual(st, state, c.entry + " hash " + q);
  return st;
}

// Stroke through the same validation the browser import uses.
function browserImport(c, raw) {
  const r = recipe.parseRecipeJson(raw, { expectedSlug: c.slug, fieldSpecs: specsOf(c) });
  assert.ok(r.ok, r.error);
  const dest = recipe.applyRecipeToState(c.defaults, c.defaults, r.recipe.params, "restore");
  if (r.viewerSeed != null) dest.seed = r.viewerSeed;
  return dest;
}

try {
  await check("reported regressions replay the viewer result", () => {
    const legacyExport = (c, over) => {
      const st = Object.assign({}, c.defaults, { anim: false }, over);
      return { schema: recipe.RECIPE_SCHEMA, recipeSchemaVersion: 1, entry: c.entry, slug: c.slug, seed: 1, params: st, state: Object.assign({}, st) };
    };
    const h = byId("11"), f = byId("12");
    const seeded = legacyExport(h, { seed: 42 });
    let r = ok(cli("run", "--recipe", file(seeded)));
    const forced = ok(cli("run", "--recipe", file(seeded), "--seed", 42));
    assert.deepEqual([forced.seed, forced.n, forced.t, forced.wt, forced.syndromeWeight], [42, 101, 6, 6, 14]);
    assert.deepEqual([r.seed, r.n, r.t, r.wt, r.syndromeWeight], [42, 101, 6, 6, 14]);
    assert.equal(browserImport(h, seeded).seed, 42);
    r = ok(cli("run", "--recipe", file(seeded), "--seed", 9));
    assert.equal(r.seed, 9, "explicit --seed overrides");
    const rows = ok(cli("sweep", "11", "--param", "t", "--values", "0,1,6", "--format", "json"));
    assert.deepEqual(rows.map((x) => [x.sweepValue, x.t, x.wt]), [[0, 0, 0], [1, 1, 1], [6, 6, 6]]);
    const rows2 = ok(cli("sweep", "11", "--param", "errT", "--values", "0,1", "--format", "json"));
    assert.deepEqual(rows2.map((x) => x.wt), [0, 1]);
    const fr = legacyExport(f, { seed: 42 });
    r = ok(cli("run", "--recipe", file(fr)));
    assert.deepEqual(compareRow(oracles["12"](fr.params), r), []);
    const preset = (i) => legacyExport(f, Object.assign(presetState(f, i), { seed: 1, anim: false }));
    const verdicts = [0, 2, 0].map((i) => replay(f, JSON.stringify(preset(i))).status);
    assert.deepEqual(verdicts, ["ACCEPT", "REJECT", "ACCEPT"]);
    assert.equal(ok(cli("run", "--recipe", file(preset(2)))).status, "REJECT");
    const lwe = byId("07");
    for (const skew of [1e-6, 0.01, 0.05765559948049486, 0.1, 0.2]) compare(lwe, Object.assign({}, lwe.defaults, { skew }));
  });

  await check("seed handling agrees in both directions and conflicts are rejected", () => {
    for (const id of ["11", "12"]) {
      const c = byId(id);
      const ex = JSON.parse(exportOf(c, Object.assign({}, c.defaults, { seed: 42 })));
      assert.equal(ex.seed, 42);
      assert.equal(ex.state.seed, 42);
      const made = ok(cli("recipe", id, "--seed", 42));
      assert.equal(made.seed, 42);
      const back = browserImport(c, made);
      assert.equal(back.seed, 42);
      assert.deepEqual(compareRow(oracles[id](back), replay(c, exportOf(c, back))), []);
      assert.equal(ok(cli("recipe", id)).seed, c.defaults.seed);
      assert.equal(ok(cli("run", id)).seed, c.defaults.seed);
      assert.equal(ok(cli("run", id, "--param", "seed=17")).seed, 17);
      no(cli("run", id, "--seed", 5, "--param", "seed=6"), id + " conflicting flags");
      const top = { recipeSchemaVersion: 1, entry: id, seed: 42, params: {} };
      assert.equal(replay(c, JSON.stringify(top)).seed, 42);
      assert.equal(browserImport(c, top).seed, 42);
      assert.equal(replay(c, JSON.stringify({ recipeSchemaVersion: 1, entry: id, params: {} })).seed, c.defaults.seed);
      for (const bad of [
        { recipeSchemaVersion: 1, entry: id, seed: 1, params: { seed: 42 } },
        Object.assign({}, ex, { seed: 7 }),
        { recipeSchemaVersion: 1, entry: id, seed: 0, params: {} },
        { recipeSchemaVersion: 1, entry: id, params: { seed: 0 } },
      ]) assert.equal(recipe.parseRecipeJson(bad).ok, false, JSON.stringify(bad));
      const sw = ok(cli("sweep", id, "--param", "seed", "--values", "3,42", "--format", "json"));
      assert.deepEqual(sw.map((x) => x.seed), [3, 42]);
    }
    for (const s of ["3.7", "-1", "4294967297"]) for (const id of ["01", "11"]) no(cli("run", id, "--seed", s), id + " seed " + s);
    assert.equal(recipe.parseRecipeJson({ recipeSchemaVersion: 1, entry: "01", seed: 2.5, params: {} }).ok, false);
    assert.equal(ok(cli("run", "08", "--seed", 0)).seed, 0, "zero seed where allowed");
  });

  await check("CLI input tables match every viewer declaration", () => {
    assert.equal(contracts.length, kernels.CATALOG.length);
    for (const c of contracts) {
      const fields = specsOf(c);
      for (const [k, m] of Object.entries(kernels.MODEL_INPUTS[c.entry] || {})) {
        const f = fields[k];
        assert.ok(f, c.entry + " " + k + " is a viewer field");
        assert.equal(m.type, f.type, c.entry + " " + k + " type");
        assert.equal(m.def, c.defaults[k], c.entry + " " + k + " default");
        if (isNum(f)) assert.deepEqual([m.min, m.max], [f.min, f.max], c.entry + " " + k + " bounds");
      }
      const ints = Object.fromEntries(c.fields.filter((f) => f.integer).map((f) => [f.key, [f.min, f.max]]));
      assert.deepEqual(kernels.DISCRETE_DOMAINS[c.entry], ints, c.entry + " discrete domains");
      const scope = kernels.RESULT_SCOPE[c.entry];
      assert.equal(scope.scope === "diagnostic", recipe.DIAGNOSTIC_CLI_ENTRIES.includes(c.entry), c.entry);
      for (const k of scope.unmodeled) assert.ok(fields[k], c.entry + " unmodeled " + k);
      if ("seed" in c.defaults) assert.equal(recipe.VIEWER_SEED_DEFAULTS[c.slug], c.defaults.seed);
      assert.equal(recipe.hasViewClock(c.slug), c.src.includes("clock: { get: () => simTime"), c.entry + " clock");
      const row = replay(c, exportOf(c, c.defaults));
      assert.equal(row.resultScope, scope.scope);
      assert.equal(row.unmodeledViewerFields, scope.unmodeled.join(" "));
    }
  });

  await check("every preset, mode and range endpoint replays the viewer result", () => {
    for (const c of contracts) {
      compare(c, Object.assign({}, c.defaults));
      const inProcess = replay(c, exportOf(c, c.defaults));
      const viaCli = ok(cli("run", "--recipe", file(exportOf(c, c.defaults))));
      assert.deepEqual(viaCli, JSON.parse(JSON.stringify(inProcess)), c.entry + " CLI command");
      assert.deepEqual(compareRow(oracles[c.entry](c.defaults), viaCli), [], c.entry + " CLI");
      c.presets.forEach((_, i) => compare(c, legal(c, presetState(c, i))));
      for (const f of c.fields) {
        if (PRESENTATION.has(f.key) || f.type === "color") continue;
        let vals;
        if (isBool(f)) vals = [true, false];
        else if (f.type === "str") vals = ["", "0", "3,9,40"];
        else if (f.integer) vals = domain(c, f);
        else vals = [f.min, f.max].concat(f.min <= 0 && f.max >= 0 ? [0] : []);
        for (const v of vals) compare(c, legal(c, Object.assign({}, c.defaults, { [f.key]: v, anim: false })));
      }
    }
  });

  await check("seeded differential replay (REPLAY_SEED=" + SEED + ", REPLAY_BUDGET=" + BUDGET + ")", () => {
    const rand = rng32(SEED);
    const draw = (c, f, mode) => {
      if (isBool(f)) return rand() < 0.5;
      if (f.type === "color") return "#" + Math.floor(rand() * 0xffffff).toString(16).padStart(6, "0").toUpperCase();
      if (f.type === "str") return rand() < 0.5 ? "" : [0, 1, 2].map(() => Math.floor(rand() * 64)).join(",");
      if (f.integer) {
        if (f.key === "ss") { const d = domain(c, f); return d[Math.floor(rand() * d.length)]; }
        if (mode === 1) return rand() < 0.5 ? f.min : f.max;
        if (mode === 2) return Math.min(f.max, Math.max(f.min, 0));
        return f.min + Math.floor(rand() * (f.max - f.min + 1));
      }
      const lo = f.min == null ? -50 : f.min, hi = f.max == null ? 50 : f.max;
      if (mode === 1) return rand() < 0.5 ? lo : hi;
      if (mode === 2) return Math.min(hi, Math.max(lo, 0));
      if (mode === 3) return lo + Math.min(1, rand() + 1e-13 * Math.PI) * (hi - lo);
      if (mode === 4) return rand() < 0.5 ? lo + (hi - lo) * 1e-9 * rand() : hi - (hi - lo) * 1e-9 * rand();
      return lo + rand() * (hi - lo);
    };
    let n = 0;
    for (const c of contracts) {
      for (let i = 0; i < BUDGET; i++) {
        const mode = i % 6 === 5 ? 0 : i % 6;
        const base = i % 6 === 5 ? presetState(c, Math.floor(rand() * c.presets.length)) : Object.assign({}, c.defaults);
        const state = Object.assign({}, base);
        for (const f of c.fields) {
          if (i % 6 === 5 && rand() < 0.6) continue;
          state[f.key] = draw(c, f, i % 4 === 3 && !isBool(f) && rand() < 0.3 ? (i + f.key.length) % 5 : mode);
        }
        legal(c, state);
        const run = (s) => {
          const back = browserImport(c, exportOf(c, hashRoundTrip(c, s)));
          assert.deepEqual(back, s, c.entry + " browser import");
          compare(c, back);
        };
        try { run(state); }
        catch (err) {
          // Shrink to the fields needed to reproduce.
          let min = Object.assign({}, state);
          for (const k of Object.keys(state)) {
            const trial = Object.assign({}, min, { [k]: c.defaults[k] });
            try { run(legal(c, Object.assign({}, trial))); } catch (_) { min = trial; }
          }
          const diff = Object.fromEntries(Object.entries(min).filter(([k, v]) => v !== c.defaults[k]));
          throw new Error("REPLAY_SEED=" + SEED + " case " + i + " entry " + c.entry + " recipe " + JSON.stringify({ recipeSchemaVersion: 1, entry: c.entry, params: diff }) + " :: " + String(err.message).split(" state ")[0]);
        }
        n++;
      }
    }
    console.log("  compared " + n + " randomized recipes");
  });

  await check("discrete inputs outside their domain are rejected", () => {
    for (const c of contracts) {
      for (const f of c.fields.filter((x) => x.integer)) {
        for (const v of [f.min - 1, f.max + 1, f.min + 0.5]) {
          assert.throws(() => replay(c, JSON.stringify({ recipeSchemaVersion: 1, entry: c.entry, params: { [f.key]: v } })), undefined, c.entry + " " + f.key + "=" + v);
        }
      }
      const k = kernels.resolveEntry(c.entry);
      for (const name of kernels.kernelParamNames(k)) {
        const dom = kernels.DISCRETE_DOMAINS[c.entry][name];
        if (dom) {
          assert.throws(() => kernels.runKernel(k, kernels.toKernelParams(k, { [name]: dom[1] + 1 }), 1), undefined, c.entry + " --param " + name);
          assert.throws(() => kernels.runKernel(k, kernels.toKernelParams(k, { [name]: dom[0] + 0.5 }), 1));
        }
        if (kernels.BUDGETS[c.entry] && kernels.BUDGETS[c.entry][0] === name) {
          assert.throws(() => kernels.runKernel(k, { [name]: 0 }, 1));
          assert.throws(() => kernels.runKernel(k, { [name]: 8.5 }, 1));
        }
      }
    }
    for (const [id, k, v] of [["11", "nIdx", 42], ["12", "nIdx", 99], ["12", "bIdx", -1], ["09", "prime", 99], ["13", "prime", 99], ["17", "depth", 13], ["18", "primeIdx", 3], ["01", "ss", 2], ["02", "ss", 3]]) {
      no(cli("run", "--recipe", file({ recipeSchemaVersion: 1, entry: id, params: { [k]: v } })), id + " " + k);
    }
    for (const [id, kv] of [["11", "t=0.5"], ["11", "t=49"], ["11", "errT=-1"], ["12", "N=65"], ["12", "B=3"], ["12", "highDegree=maybe"], ["12", "fraudList=1,x"], ["12", "fraudList=200"], ["11", "decoder=2"], ["17", "depht=1"], ["18", "prime=4"]]) {
      no(cli("recipe", id, "--param", kv), id + " " + kv);
    }
    no(cli("sweep", "12", "--param", "N", "--values", "64,65,128"), "sweep N");
    no(cli("sweep", "12", "--param", "B", "--values", "2,3,4"), "sweep B");
    no(cli("run", "11", "--param", "t=0.5"), "run t=0.5");
    assert.equal(replay(byId("11"), JSON.stringify({ recipeSchemaVersion: 1, entry: "11", params: { errT: 0 } })).wt, 0);
    assert.equal(ok(cli("run", "12", "--param", "highDegree=true")).status, "REJECT");
    assert.equal(ok(cli("run", "12", "--param", "fraudList=3,9")).fraudLeaves, "3,9");
  });

  await check("malformed sweep configurations and unsupported flags are rejected", () => {
    const range = ["sweep", "17", "--param", "depth", "--from", 1, "--to", 3];
    assert.deepEqual(ok(cli(...range, "--steps", 3, "--format", "json")).map((r) => r.depth), [1, 2, 3]);
    for (const s of [0, -1, 2.4, 100000]) no(cli(...range, "--steps", s), "steps " + s);
    no(cli(...range), "missing steps");
    no(cli("sweep", "17", "--param", "depth", "--from", 1, "--steps", 2), "missing to");
    const list = ["sweep", "17", "--param", "depth", "--values", "1,2"];
    no(cli(...list, "--from", 2, "--to", 3, "--steps", 2), "values plus range");
    no(cli(...list, "--steps", 2), "values plus steps");
    no(cli(...list, "--recipe", "missing.json"), "sweep recipe");
    no(cli(...list, "--param", "depth=4"), "sweep base on swept parameter");
    no(cli("sweep", "17", "--param", "depth=4", "--values", "1,2"), "sweep without a name");
    no(cli("sweep", "11", "--param", "t", "--param", "errT=3", "--values", "1"), "alias on swept parameter");
    no(cli("sweep", "11", "--param", "seed", "--seed", 4, "--values", "1,2"), "seed sweep with --seed");
    no(cli(...list, "--json", "--format", "csv"), "conflicting format");
    no(cli("run", "17", "--from", 1), "run --from");
    no(cli("recipe", "17", "--recipe", "x.json"), "recipe --recipe");
    no(cli("list", "--seed", 2), "list --seed");
    no(cli("run", "17", "--seed", 2, "--seed", 3), "duplicate flag");
    no(cli("run", "17", "18"), "extra argument");
    no(cli("experiment", "validate", "x.json", "--out", "y.json"), "validate --out");
    assert.deepEqual(ok(cli(...list, "--param", "baseNoise=0.5", "--format", "json")).map((r) => r.baseNoise), [0.5, 0.5]);
    const bools = ok(cli("sweep", "12", "--param", "highDegree", "--values", "0,1", "--format", "json"));
    assert.deepEqual(bools.map((r) => r.status), ["ACCEPT", "REJECT"]);
  });

  await check("Entry 13 reports a measured walk mass", async () => {
    const g2 = await load("site/fractals/genus2-richelot-humbert/richelot.js");
    const k = kernels.resolveEntry("13");
    const row = kernels.runKernel(k, { primeIndex: 0 }, 1);
    const g = g2.buildGraph(row.p);
    let m = g2.walkInit(g, g2.firstJacobian(g));
    for (let i = 0; i < row.walkStep; i++) m = g2.walkStep(g, m, row.lazy);
    assert.equal(row.mass, g2.massSum(m));
    assert.ok(Math.abs(row.mass - 1) < 1e-12);
    assert.ok(!/\? 1 : 1/.test(read("cli/kernels.mjs")));
    // A perturbed vector shows the reported total is measured, not assumed.
    const bent = Float64Array.from(g2.walkInit(g, g2.firstJacobian(g)), (x) => x * 0.75);
    assert.equal(g2.canonicalWalk(g, 0.16, 5, 0, bent).massSum, 0.75);
    const c = byId("13");
    c.presets.forEach((p, i) => assert.equal(g2.presetImpulse(g, i) === g2.firstProduct(g), p.impulse === "split"));
    assert.ok(c.src.includes("dropImpulse(presetImpulse(graph, state.view), false)"));
  });

  await check("shader parameter clamps match the declared viewer domains", () => {
    let checked = 0;
    for (const c of contracts) {
      const p4 = c.src.match(/const p4 = \[([^\n]*)\];/);
      if (!p4) continue;
      const names = [...p4[1].matchAll(/state\.([A-Za-z0-9]+)/g)].map((m) => m[1]);
      const fields = specsOf(c);
      for (const m of c.src.matchAll(/clamp\(\s*uParams\.([xyzw])\s*,\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*\)/g)) {
        const f = fields[names["xyzw".indexOf(m[1])]];
        assert.deepEqual([Number(m[2]), Number(m[3])], [f.min, f.max], c.entry + " shader clamp for " + f.key);
        checked++;
      }
    }
    assert.ok(checked >= 14, "shader clamps found: " + checked);
  });

  await check("model reference fixtures for Entries 15 to 18", async () => {
    const slh = await load("site/fractals/slh-dsa-hypertree/math.js");
    const tp = await load("site/fractals/tropical-padic-tree/math.js");
    const grid = (id, over) => compare(byId(id), Object.assign({}, byId(id).defaults, over));
    for (const skew of [0, 0.12, 0.35, 0.75, 1, 1.85, 2.2]) for (const sigma of [0.35, 1.15, 2.4]) grid("16", { skew, sigma });
    for (const baseNoise of [0.5, 0.8, 1, 1.1, 2.4, 3.2, 4.8, 12]) for (const bootstrap of [0, 0.1, 0.5, 0.92, 1]) {
      for (const depth of [0, 1, 4, 7.58, 7.5838967, 7.583897, 7.6, 8, 10.8, 11, 12]) grid("17", { depth, baseNoise, bootstrap });
    }
    for (const primeIdx of [0, 1, 2]) for (let depth = 2; depth <= 6; depth++) for (const bend of [-1, -0.25, 0, 0.35, 0.72, 1]) grid("18", { primeIdx, depth, bend });
    const back = browserImport(byId("18"), ok(cli("recipe", "18", "--param", "prime=5", "--param", "depth=5")));
    assert.equal(back.primeIdx, 2);
    assert.equal(oracles["18"](back).treeNodes, 4687);
    // Older partial exports and alias conflicts.
    const part = (id, params) => JSON.stringify({ schema: recipe.RECIPE_SCHEMA, recipeSchemaVersion: 1, entry: id, seed: 1, params, state: params });
    assert.equal(replay(byId("18"), part("18", { view: 3, primeIdx: 2, bend: -0.25, depth: 4, blend: 0.82, zoom: 0.96, pal: 1, qual: 0 })).prime, 5);
    const old17 = replay(byId("17"), part("17", { view: 3, depth: 10.8, baseNoise: 4.8, bootstrap: 0, modRing: 1.1, zoom: 1, pal: 3, qual: 0 }));
    assert.deepEqual([old17.depth, old17.baseNoise, old17.bootstrap], [10.8, 4.8, 0]);
    no(cli("run", "--recipe", file(part("18", { primeIdx: 0, prime: 5 }))), "alias conflict");
    for (const v of [true, false, "8", "abc"]) no(cli("run", "17", "--recipe", file(part("17", { depth: v }))), "typed depth " + v);
    for (let d = 2; d <= 6; d++) {
      const leaves = Array.from({ length: 1 << d }, (_, i) => slh.wotsChain(0x51a70000 + i * 17, 4));
      const root = slh.merkleRoot(leaves);
      leaves.forEach((l, i) => {
        const p = slh.merkleAuthPath(leaves, i);
        assert.equal(p.length, d);
        assert.ok(slh.verifyMerklePath(l, p, root));
        assert.ok(!slh.verifyMerklePath(l, p, root ^ 1));
      });
    }
    for (const p of [2, 3, 5]) for (let a = -300; a <= 300; a++) {
      let k = 0;
      if (a !== 0) while (a % p ** (k + 1) === 0) k++;
      assert.equal(tp.padicValuation(a, p), a === 0 ? Infinity : k);
    }
  });

  await check("paused playback and the view clock survive links and recipes", () => {
    for (const c of contracts) {
      const fields = c.fields.map((f) => ({ key: f.key, hash: f.hash, type: f.type === "float" ? undefined : f.type, min: f.min, max: f.max }));
      const af = c.fields.find((f) => f.key === "anim");
      for (const senderReduced of [false, true]) for (const playing of [false, true]) for (const receiverReduced of [false, true]) {
        let t1 = 0, t2 = 0;
        const clocked = recipe.hasViewClock(c.slug);
        const s1 = Object.assign({}, c.defaults, { anim: playing });
        const a = hashState.createHashState({ fields, defaults: Object.assign({}, c.defaults, { anim: !senderReduced }), getState: () => s1, reducedMotion: senderReduced,
          clock: clocked ? { get: () => t1, set: (v) => { t1 = v; } } : undefined });
        t1 = 3.25;
        const q = a.encode();
        if (!playing) assert.ok(q.split("&").some((kv) => kv.startsWith(af.hash + "=")), c.entry + " paused state written: " + q);
        const s2 = Object.assign({}, c.defaults);
        const b = hashState.createHashState({ fields, defaults: Object.assign({}, c.defaults, { anim: !receiverReduced }), getState: () => s2, reducedMotion: receiverReduced,
          clock: clocked ? { get: () => t2, set: (v) => { t2 = v; } } : undefined });
        b.decode(q);
        assert.equal(s2.anim, playing && !receiverReduced, c.entry + " receiver playback");
        if (clocked && !playing) {
          assert.equal(t2, 3.25);
          const r = recipe.parseRecipeJson(JSON.stringify(recipe.buildRecipeObject({ slug: c.slug, state: s1, clock: a.pausedClock() })));
          assert.equal(r.recipe.clock, 3.25);
        }
        if (clocked && playing) assert.ok(!q.includes("clk="));
        a.dispose(); b.dispose();
      }
      const bad = recipe.parseRecipeJson({ recipeSchemaVersion: 1, entry: c.entry, params: {}, clock: recipe.hasViewClock(c.slug) ? -1 : 2 });
      assert.equal(bad.ok, false, c.entry + " invalid clock");
    }
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failures.length) { console.log("FAILED " + failures.length + " of " + (passed + failures.length) + " result replay checks"); process.exit(1); }
console.log("PASS " + passed + " result replay checks");
