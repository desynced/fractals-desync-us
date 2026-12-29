/* Startup, CLI scope, range parity and shader parity checks for Entries 15-18.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fractals } from "../site/fractals/registry.js";
import { RESULT_SCOPE, CATALOG, MODEL_INPUTS } from "../cli/kernels.mjs";
import * as fal from "../site/fractals/falcon-fndsa-lattice/math.js";
import * as fhe from "../site/fractals/fhe-noise-budget-cliff/math.js";
import * as trop from "../site/fractals/tropical-padic-tree/math.js";
import { MATH_SCOPE } from "../site/fractals/math-scope.js";
import * as slh from "../site/fractals/slh-dsa-hypertree/math.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let passed = 0, failed = 0;
const notes = [];
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok  ", name); }
  catch (e) { failed++; console.log("FAIL", name, "-", String(e.message).split("\n")[0].slice(0, 240)); }
}

async function viewerModule(slug) {
  const dir = "site/fractals/" + slug;
  for (const g of fs.readdirSync(path.join(ROOT, dir))) {
    if (!g.endsWith(".js")) continue;
    const m = await import(path.join(ROOT, dir, g));
    if (m.DEFAULTS) return { mod: m, dir };
  }
  throw new Error("no DEFAULTS for " + slug);
}
async function presetsOf(slug, mod, dir) {
  if (mod.VIEW_PRESETS) return mod.VIEW_PRESETS;
  for (const g of fs.readdirSync(path.join(ROOT, dir))) {
    if (!g.endsWith(".js")) continue;
    const m = await import(path.join(ROOT, dir, g));
    if (m.VIEW_PRESETS) return m.VIEW_PRESETS;
  }
  return null;
}

await check("startup state equals the active view preset for every entry that has view presets", async () => {
  let withPresets = 0;
  const mismatches = [];
  for (const e of fractals) {
    const { mod, dir } = await viewerModule(e.slug);
    const presets = await presetsOf(e.slug, mod, dir);
    if (!presets) { notes.push(e.slug + ": no view presets"); continue; }
    withPresets++;
    const D = mod.DEFAULTS;
    const key = "view" in D ? "view" : ("preset" in D ? "preset" : "mode");
    const P = presets[D[key] ?? 0];
    const diffs = Object.keys(P).filter((k) => k in D && JSON.stringify(D[k]) !== JSON.stringify(P[k]))
      .map((k) => k + " default " + D[k] + " preset " + P[k]);
    if (diffs.length) mismatches.push(e.slug + ": " + diffs.join("; "));
  }
  assert.ok(withPresets >= 15, "entries with presets " + withPresets);
  assert.deepEqual(mismatches, []);
});

await check("RESULT_SCOPE lists viewer fields that shape the image but are not CLI inputs", async () => {
  const pure = new Set(["view", "zoom", "yawOff", "pitchOff", "anim", "speed", "pal", "qual", "cam", "stepRate", "autoImpulse"]);
  const expect = {
    "09": ["curve", "glow", "spine"],
    "11": ["ball", "chords"],
    "12": ["foldFocus", "butterflies", "queriesOn"],
    "13": ["glow", "opacity", "wall", "splitHi"],
    "14": ["glass", "reveal", "q3", "view"],
    "15": ["spread"],
    "16": ["ortho", "rings"],
    "17": ["modRing"],
    "18": ["blend"],
  };
  for (const [id, list] of Object.entries(expect)) {
    assert.deepEqual([...RESULT_SCOPE[id].unmodeled].sort(), [...list].sort(), "entry " + id + " unmodeled");
    const row = CATALOG.find((c) => c.entry === id);
    const { mod } = await viewerModule(row.slug);
    const inputs = new Set([...(row.params || []), ...Object.keys(MODEL_INPUTS[id] || {})]);
    for (const k of list) {
      assert.ok(k in mod.DEFAULTS, id + " viewer field " + k);
      assert.ok(!inputs.has(k), id + " " + k + " is a CLI input");
      assert.ok(!pure.has(k) || k === "view", id + " " + k + " is a pure display field");
    }
    // Every non-pure viewer field is either a CLI input or listed as unmodeled.
    const aliases = { primeIdx: "prime", nIdx: "N", bIdx: "B", prime: "primeIndex", errT: "t" };
    for (const k of Object.keys(mod.DEFAULTS)) {
      if (pure.has(k) && !(id === "14" && k === "view")) continue;
      const cli = (id === "11" && k === "nIdx") ? "n" : (aliases[k] || k);
      assert.ok(inputs.has(k) || inputs.has(cli) || list.includes(k), id + " viewer field " + k + " is neither a CLI input nor unmodeled");
    }
  }
  assert.ok(/avalanche is echoed but changes no computed metric/.test(RESULT_SCOPE["15"].note), "entry 15 note explains avalanche");
});

await check("Entry 15 HUD labels the root bit-flip rate distinctly from the avalanche slider", () => {
  const v = read("site/fractals/slh-dsa-hypertree/hypertree.js");
  assert.ok(v.includes('"  rootFlip=" + (m.rootAvalanche * 100)'), "HUD rootFlip");
  assert.ok(!v.includes('"  avalanche=" + (m.rootAvalanche'), "HUD no longer says avalanche for the root flip rate");
  assert.ok(read("work/replay_worker.mjs").includes('"rootFlip=" + (r.rootAvalanche'));
});

await check("Entry 15 shader uses the CPU FORS exposure formula", () => {
  const v = read("site/fractals/slh-dsa-hypertree/hypertree.js");
  assert.ok(!/forsReuse \* 0\.92/.test(v), "old linear highlight removed");
  assert.ok(/forsExposed = 1\.0 - pow\(1\.0 - exp2\(-floor\(depth \+ 0\.5\)\), forsSigs\)/.test(v), "GLSL exposure formula");
  assert.ok(/step\(1\.0 - forsExposed, pathId\)/.test(v), "highlight threshold is 1 - exposure");
});

await check("math.js ranges and defaults match the sliders, hash links and CLI", async () => {
  const hash = async (slug) => {
    const { mod, dir } = await viewerModule(slug);
    const src = fs.readdirSync(path.join(ROOT, dir)).filter((g) => g.endsWith(".js")).map((g) => read(dir + "/" + g)).join("\n");
    const fields = {};
    for (const m of src.matchAll(/\{ key: "(\w+)", hash: "\w+", type: "(?:float|int)", min: (-?[\d.]+), max: (-?[\d.]+)/g)) fields[m[1]] = [Number(m[2]), Number(m[3])];
    return { D: mod.DEFAULTS, fields };
  };
  const f16 = await hash("falcon-fndsa-lattice");
  assert.deepEqual(f16.fields.skew, [0, 2.2]);
  assert.deepEqual(f16.fields.sigma, [0.35, 2.4]);
  assert.equal(fal.ntruToyBasis(9).skew, 2.2);
  assert.equal(fal.ntruToyBasis(-1).skew, 0);
  assert.equal(fal.falconMetrics(0.12, 9).sigma, 2.4);
  assert.equal(fal.falconMetrics(0.12, 0).sigma, 0.35);
  assert.equal(fal.falconMetrics().skew, f16.D.skew);
  assert.equal(fal.falconMetrics().sigma, f16.D.sigma);
  assert.equal(fal.ntruToyBasis().skew, f16.D.skew);
  const f17 = await hash("fhe-noise-budget-cliff");
  assert.deepEqual(f17.fields.depth, [0, 12]);
  assert.deepEqual(f17.fields.baseNoise, [0.5, 12]);
  assert.equal(fhe.fheNoiseAtDepth(40, 2.4).depth, 12);
  assert.equal(fhe.fheNoiseAtDepth(2, 40).noise, 12 * Math.pow(2.15, 2));
  assert.equal(fhe.fheMetrics().depth, f17.D.depth);
  assert.equal(fhe.fheMetrics(undefined, undefined).noise, f17.D.baseNoise * Math.pow(2.15, f17.D.depth));
  assert.equal(f17.D.depth, 1.5);
  assert.equal(f17.D.baseNoise, 2.4);
  const f18 = await hash("tropical-padic-tree");
  assert.deepEqual(f18.fields.bend, [-1, 1]);
  assert.equal(trop.tropicalPoly(0.42, -0.31, 5).value, trop.tropicalPoly(0.42, -0.31, 1).value);
  assert.equal(trop.tropicalPoly(0.42, -0.31, -5).value, trop.tropicalPoly(0.42, -0.31, -1).value);
  assert.ok(read("site/fractals/tropical-padic-tree/tropical.js").includes("float bend = clamp(uParams.y, -1.0, 1.0);"));
  const cli = read("cli/kernels.mjs");
  assert.ok(cli.includes('strictNum(p.skew, 0.12, "Entry 16 skew", { min: 0, max: 2.2 })'));
  assert.ok(cli.includes('strictNum(p.sigma, 1.15, "Entry 16 sigma", { min: 0.35, max: 2.4 })'));
  assert.ok(cli.includes('strictNum(p.depth, 1.5, "Entry 17 depth", { min: 0, max: 12 })'));
  assert.ok(cli.includes('strictNum(p.baseNoise, 2.4, "Entry 17 baseNoise", { min: 0.5, max: 12 })'));
  assert.ok(cli.includes('strictNum(p.bend, 0.35, "Entry 18 bend", { min: -1, max: 1 })'));
});

await check("Entry 16 shader shell follows sigma up to the slider maximum 2.4", () => {
  const v = read("site/fractals/falcon-fndsa-lattice/falcon.js");
  assert.ok(v.includes("float rShell = 0.26 + 0.14 * clamp(sigma, 0.35, 2.4);"));
});

await check("math-scope states the schematic differences plainly", () => {
  const s = (slug) => JSON.stringify(MATH_SCOPE[slug]);
  assert.ok(/4\^d/.test(s("slh-dsa-hypertree")) && /2\^d/.test(s("slh-dsa-hypertree")), "15 fold tips vs leaves");
  assert.ok(/cubic grid/.test(s("falcon-fndsa-lattice")) && /not the 2D/.test(s("falcon-fndsa-lattice")), "16 cubic grid");
  assert.ok(/0\.65/.test(s("fhe-noise-budget-cliff")) && /smooth/.test(s("fhe-noise-budget-cliff")), "17 ramp");
  assert.ok(!/q\/2|\\frac\{q\}\{2\}/.test(s("fhe-noise-budget-cliff")), "17 mathml no q/2");
  assert.ok(/every level/.test(s("tropical-padic-tree")) && /\(0\.42, -0\.31\)/.test(s("tropical-padic-tree")), "18 fold and sample point");
});

for (const n of notes) console.log("note", n);
console.log((failed ? "FAIL" : "PASS") + " test_v30_shader_parity (" + passed + " passed, " + failed + " failed)");
if (failed) process.exit(1);
