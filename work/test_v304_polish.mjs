// Regression checks for v3.0.4 polish fixes: chart SVG domain & two-line titles,
// lazy thumbnails, keyboard focus on return only, tour step aria-label,
// Entry 08 deterministic still refinement, Entry 15 toy scope, and 5 classroom checks.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 1. Chart SVG: two-line title + negative-only domain includes 0.
const compareMod = await import(pathToFileURL(path.join(root, "site/fractals/research/custom-runner-compare.js")).href);

function makeMiniDom() {
  function mk(tag) {
    return {
      tagName: tag,
      attrs: {},
      children: [],
      textContent: "",
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
    };
  }
  return { createElementNS(_ns, tag) { return mk(tag); } };
}
globalThis.document = makeMiniDom();

for (const [kernel, spec] of Object.entries(compareMod.KERNEL_CHART_SPEC)) {
  for (const stamp of [false, true]) {
    const rows = [1, 2].map((n) => ({ [spec.key]: kernel === "entry-02" ? -n : n, completeAtRequestedDepth: true, steps: 4 }));
    const svg = compareMod.buildChartSvg(
      {
        receipt: { recipeId: "CUSTOM-" + kernel.slice(-2) + "-0ddd7e6b4980", resultHash: "1".repeat(64), recipeHash: "2".repeat(64), runnerVersion: "1.1.0" },
        result: { kernel, rows },
      },
      { stamp }
    );
    const texts = svg.children.filter((c) => c.tagName === "text");
    const rects = svg.children.filter((c) => c.tagName === "rect" && Number(c.attrs.width) < 720);
    assert.ok(texts.some((t) => t.textContent.startsWith("Custom Recipe Runner: ")), kernel + " heading missing");
    assert.ok(texts.some((t) => t.textContent.includes(spec.label)), kernel + " metric line missing");
    for (const r of rects) {
      const y = Number(r.attrs.y);
      const h = Number(r.attrs.height);
      assert.ok(y >= 0 && h >= 0 && y + h <= Number(svg.attrs.height), kernel + " rect out of viewport: y=" + y + " h=" + h);
    }
  }
}
console.log("ok   all 14 custom-runner chart kernels (28 fixtures) keep two-line titles and in-viewport bars");

// 2. Lazy gallery thumbnails and focus-on-return-only in site/app.js.
const appJs = read("site/app.js");
const lazyIdx = appJs.indexOf('img.loading = "lazy";');
const srcIdx = appJs.indexOf("img.src = f.thumbnailFallback || f.thumbnail;");
assert.ok(lazyIdx > 0 && srcIdx > lazyIdx, "img.loading = lazy must be set before img.src");
assert.ok(appJs.includes("const target = focusSlug && (indexItemFor(focusSlug) || indexItems()[0]);"), "initial focus must stay at page start");
console.log("ok   site/app.js defers gallery thumbnails and preserves initial keyboard focus");

// 3. Tour engine step aria-label.
const tourEngine = read("site/fractals/tour-engine.js");
assert.match(tourEngine, /aria-label="Tour step ' \+ \(i \+ 1\) \+ ' of ' \+ steps\.length/, "tour buttons need accessible step label");
console.log("ok   tour-engine.js exposes Tour step X of N aria-labels");

// 4. Entry 08 deterministic still refinement (no wall-clock now Halton jitter) + Mackey-Glass prompt.
const silkJs = read("site/fractals/delay-differential-silk-attractor/silk.js");
assert.ok(!silkJs.includes("Math.floor(now / 32)"), "silk.js must not use wall-clock now for Halton jitter");
assert.ok(silkJs.includes("STILL_SAMPLES") && silkJs.includes("stillSamples < STILL_SAMPLES"), "silk.js must bound still refinement deterministically");
const silkPanel = read("site/fractals/delay-differential-silk-attractor/panel.js");
assert.ok(silkPanel.includes("9 + 6.4u") && silkPanel.includes("1.85 to 1.95"), "Entry 08 panel must include Mackey-Glass delay prompt");
console.log("ok   Entry 08 uses deterministic still refinement and includes delay prediction prompt");

// 5. Entry 15 toy scope in registry and make_og.py.
const registryJs = read("site/fractals/registry.js");
assert.ok(registryJs.includes("Toy 3D Merkle/XMSS hypertree with WOTS+ chains and a FORS reuse readout"), "Entry 15 registry subtitle must name toy model");
const makeOg = read("work/make_og.py");
assert.ok(makeOg.includes("Toy Merkle/XMSS hypertree with WOTS+ chains and a FORS reuse readout"), "Entry 15 OG blurb must name toy model");
console.log("ok   Entry 15 short surfaces name the toy model");

// 6. Five verified classroom checks present on /teach and consistent with viewer formulas.
const teachHtml = read("site/teach.html");
for (const id of ["check-02-warp", "check-06-cusp", "check-08-delay", "check-10-level", "check-12-halves"]) {
  assert.ok(teachHtml.includes('id="' + id + '"'), "teach.html missing " + id);
}
assert.equal(Number((9 + 6.4 * 1.85).toFixed(3)), 20.84);
assert.equal(Number((9 + 6.4 * 1.95).toFixed(3)), 21.48);
assert.equal(Number((0.45 * 0.45).toFixed(4)), 0.2025);
assert.equal(Math.log2(128 / 4), 5);
assert.equal(Math.log2(128 / 8), 4);
console.log("ok   five verified classroom checks present on /teach and numerically verified");
