#!/usr/bin/env node
/* Line-oriented replay helper for the browser replay suite. Reads one JSON
 * request per line and answers with CLI results and viewer-side expectations.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import readline from "node:readline";
import { load, viewerContract } from "./replay_support.mjs";
import { makeOracles, compareRow, presetState, rng32 } from "./result_oracle.mjs";

const registry = await load("site/fractals/registry.js");
const recipe = await load("site/fractals/recipe.js");
const kernels = await load("cli/kernels.mjs");
const oracles = await makeOracles(load);
const hud = {};
// Exponent-form HUD values. Engines round the last bits differently, so
// these accept the same rounding as the numeric comparison.
const sci = (label, x, digits = 3, residual = false) => ({ label, x: Number(x) || 0, digits, residual });
// Entry 14 UMU and |P(T^-1 o)| are residuals that should be zero. Browser and Node
// math differ only in rounding noise (around 1e-16), so both readouts count as
// equal when both are below this bound. A residual of real size is still
// compared by its printed digits.
const RESIDUAL_BOUND = 1e-12;
function hasSci(text, { label, x, digits, residual }) {
  const at = text.indexOf(label);
  if (at < 0) return false;
  const m = text.slice(at + label.length).match(/^-?[0-9.]+e[-+][0-9]+/);
  if (!m || m[0].split(".")[1].indexOf("e") !== digits) return false;
  const v = Number(m[0]);
  if (v === x) return true;
  if (residual) {
    if (Math.abs(v) < RESIDUAL_BOUND && Math.abs(x) < RESIDUAL_BOUND) return true;
  } else if (Math.abs(v - x) < 1e-12) return true;
  if (v === 0 || x === 0) return false;
  const unit = 10 ** (Math.floor(Math.log10(Math.abs(v))) - digits);
  return Math.abs(v - x) <= 0.51 * unit;
}

function replay(raw) {
  if (kernels.replayRecipe) return kernels.replayRecipe(raw);
  const head = recipe.parseRecipeJson(raw);
  if (!head.ok) throw new Error(head.error);
  const k = kernels.resolveEntry(head.recipe.entry);
  const r = recipe.parseRecipeJson(raw, { fieldSpecs: kernels.recipeFieldSpecs(k) });
  if (!r.ok) throw new Error(r.error);
  return kernels.flattenRow(kernels.runKernel(k, recipe.recipeToCliParams(r.recipe), r.recipe.seed));
}

// HUD fragments that a CLI row implies.
Object.assign(hud, {
  "07": (r) => ["sigma " + r.sigma.toFixed(2), "skew " + r.skew.toFixed(2), "||B||_F " + r.specB.toFixed(3), "s1(B) " + r.specBPower.toFixed(3), "q " + r.modQ.toFixed(2)],
  "09": (r) => ["p " + r.p + " ", "|V| " + r.vertices + " ", "log2(p) " + r.log2p.toFixed(2), "step " + r.tvStep + " ", "TV " + r.tv.toFixed(4), "lazy " + r.lazy.toFixed(2), "spine " + r.spine],
  "11": (r) => ["n " + r.n + " ", "t " + r.wt + " ", "iter " + r.iter + " ", "|s_res| " + r.residual + " ", "err " + r.err + " ", r.status],
  "12": (r) => ["N " + r.N + " ", "deg <= " + r.D + " ", "rho 1/" + r.B + " ", "rounds " + r.R + " ", sci("apex std ", r.apexStd), "  " + r.status],
  "13": (r) => ["p " + r.p + " ", "|J| " + r.nJ + " ", "|E x E| " + r.nE + " ", "split edges " + r.splitEdges + " ", "t " + r.walkStep + " ", "H_1 mass " + (100 * r.splitMass).toFixed(1) + "%", "sum " + r.mass.toFixed(6)],
  "14": (r) => [sci("|M_OO| sec ", r.secretMOO), sci("pub ", r.publicMOO), sci("UMU ", r.hiddenMOO, 3, true), sci("|P(T^-1 o)| ", r.oilResidual, 3, true), "MQ deg " + r.mqDegree + " ", "sampled rank " + r.rank + " ", "width " + r.schematicOilWidth.toFixed(2), "dim(O) " + r.oilDimInteger],
  "15": (r) => ["d=" + r.depth + " ", "leaves=" + r.leaves + " ", "root=0x" + r.rootHex, "auth=" + (r.authOk ? "OK" : "FAIL"), "rootFlip=" + (r.rootAvalanche * 100).toFixed(0) + "%", "FORS_exposed=" + (r.forsExposed * 100).toFixed(1) + "%"],
  "16": (r) => ["q=" + r.q, "intDet=" + r.det, "defect-1=" + (r.orthogonalityDefect - 1).toFixed(3), "anisotropy=" + r.anisotropy.toFixed(3)],
  "17": (r) => ["budget=" + r.budgetBits.toFixed(2) + "b", "noise/(Q/(2t))=" + r.ratio.toFixed(2), "rt=" + (r.roundTripOk ? "OK" : "FAIL"), "decode=" + r.status],
  "18": (r) => ["p=" + r.prime + " ", "deg=" + r.branchDegree + " ", "abstractNodes=" + r.treeNodes + " ", "ridgeGap=" + r.ridgeGap.toFixed(3), "ultrametric=" + (r.ultrametricOk ? "OK" : "FAIL")],
});

// Repeated states in one run reuse the CLI row.
const seen = new Map();
function cached(raw) {
  if (!seen.has(raw)) seen.set(raw, replay(raw));
  return seen.get(raw);
}

function results(cases) {
  return cases.map((c) => {
    try {
      const raw = JSON.stringify(c.recipe);
      const row = cached(raw);
      const st = c.recipe.params;
      const bad = compareRow(oracles[c.entry](st), row);
      if (c.live) for (const k of Object.keys(c.live)) {
        const want = row[k], got = c.live[k];
        if (typeof want === "number" && typeof got === "number" ? Math.abs(want - got) > 1e-9 * Math.max(1, Math.abs(want)) : want !== got) bad.push("viewer " + k + "=" + got + " CLI=" + want);
      }
      if (c.hud !== undefined && hud[c.entry]) {
        for (const frag of hud[c.entry](row)) if (!(typeof frag === "string" ? String(c.hud).includes(frag) : hasSci(String(c.hud), frag))) bad.push("HUD lacks " + JSON.stringify(frag) + " in " + JSON.stringify(c.hud));
      }
      return bad;
    } catch (err) {
      return ["replay failed: " + String(err.message || err)];
    }
  });
}

async function plan(seed, budget) {
  const rand = rng32(seed >>> 0);
  const out = {};
  for (const f of registry.fractals) {
    const c = await viewerContract(f.slug);
    const k = kernels.resolveEntry(f.index);
    const names = new Set(kernels.kernelParamNames(k));
    for (const a of recipe.CLI_VIEWER_ALIASES[f.slug] || []) names.add(a.viewer);
    const fields = c.fields.filter((x) => names.has(x.key));
    if (c.fields.some((x) => x.key === "seed") && !fields.some((x) => x.key === "seed")) fields.push(c.fields.find((x) => x.key === "seed"));
    const legal = (s) => {
      if (f.index === "12") {
        const N = [64, 128, 256][s.nIdx];
        s.foldFocus = Math.min(s.foldFocus, Math.log2(N / [2, 4, 8][s.bIdx]));
        if (s.fraudList) s.fraudList = [...new Set(s.fraudList.split(",").map((x) => Number(x) % N))].sort((a, b) => a - b).join(",");
        else if (s.fraudOn) s.fraudList = String(s.fraudIdx % N);
        s.fraudOn = !!s.fraudList;
        if (s.fraudList) s.fraudIdx = Number(s.fraudList.split(",")[0]);
      }
      s.anim = false;
      if ("qual" in s) s.qual = 1;
      if ("cycle" in s) s.cycle = false;
      return s;
    };
    const states = [{ label: "default", state: legal(Object.assign({}, c.defaults)) }];
    const lo = Object.assign({}, c.defaults), hi = Object.assign({}, c.defaults);
    for (const x of fields) {
      if (x.key === "seed" || x.key === "querySeed") { lo.seed = x.key === "seed" ? 42 : lo.seed; hi[x.key] = x.key === "seed" ? 4294967295 : 12345; continue; }
      if (x.type === "bool") { lo[x.key] = false; hi[x.key] = true; }
      else if (x.type === "str") { lo[x.key] = ""; hi[x.key] = "2,7,90"; }
      else { lo[x.key] = Math.min(x.max, Math.max(x.min, 0)); hi[x.key] = x.max; }
    }
    states.push({ label: "low", state: legal(lo) }, { label: "high", state: legal(hi) });
    for (let i = 0; i < budget; i++) {
      const s = Object.assign({}, c.defaults);
      for (const x of fields) {
        if (x.type === "bool") s[x.key] = rand() < 0.5;
        else if (x.type === "str") s[x.key] = rand() < 0.5 ? "" : String(Math.floor(rand() * 64));
        else if (x.integer) s[x.key] = x.min + Math.floor(rand() * (x.max - x.min + 1));
        else s[x.key] = x.min + rand() * (x.max - x.min);
      }
      states.push({ label: "random " + i, state: legal(s) });
    }
    out[f.slug] = { entry: f.index, states, presets: c.presets.map((_, i) => presetState(c, i)), clock: !!(recipe.hasViewClock && recipe.hasViewClock(f.slug)) };
  }
  return out;
}

const rl = readline.createInterface({ input: process.stdin });
for await (const line of rl) {
  let ans;
  try {
    const q = JSON.parse(line);
    if (q.op === "plan") ans = await plan(q.seed, q.budget);
    else ans = results(q.cases);
  } catch (err) { ans = { error: String(err.stack || err) }; }
  process.stdout.write(JSON.stringify(ans) + "\n");
}
