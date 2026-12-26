/* v2.4.0 regression suite (static): progressive-disclosure console layout, ?level= surface
 * density via <details class="advanced-drawer">, (Toy) status pill guardrail,
 * doc-level.js on every hub, Booth Mode precedence CSS, precache, and the
 * single 2.4.1 / v66 / desync-v68 stamp.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

const HUBS = ["site/index.html", "site/learn/pqc.html", "site/findings.html", "site/research.html", "site/teach.html", "site/labs.html", "site/verify.html", "site/benchmarks.html"];

check("doc-level.js loads on every hub (directly, or via app.js on /)", () => {
  for (const h of HUBS) {
    const html = read(h);
    if (h === "site/index.html") {
      assert.ok(read("site/app.js").includes('import("./doc-level.js?v=66")'), "index loads doc-level via app.js");
      assert.ok(read("site/app.js").includes('import("./hub-console.js?v=66")'), "index loads hub-console via app.js");
    } else {
      assert.ok(html.includes('src="/doc-level.js?v=66"'), h + " loads doc-level.js");
    }
    assert.ok(html.includes('href="/hub-console.css?v=66"'), h + " loads hub-console.css");
  }
  for (const h of ["site/labs.html", "site/verify.html", "site/findings.html", "site/research.html", "site/learn/pqc.html"]) {
    assert.ok(read(h).includes('src="/hub-console.js?v=66"'), h + " loads hub-console.js");
  }
});

check("index hub console only mounts on the directory route (viewer shells untouched)", () => {
  const app = read("site/app.js");
  assert.ok(app.includes('if (path !== "/" && path !== "/index.html") return;'));
  assert.ok(app.includes('document.body.classList.contains("in-viewer")'));
  for (const slug of ["twin-spiral-kleinian-column", "multivariate-quadric-trapdoor"]) {
    assert.ok(!read("site/" + slug + ".html").includes("hub-console.js"), slug + " body must not load hub-console.js");
  }
});

check("doc-level.js drives drawers through el.open with Booth precedence", () => {
  const src = read("site/doc-level.js");
  assert.ok(src.includes("export function syncAdvancedDrawers"));
  assert.ok(src.includes('details.advanced-drawer'));
  assert.ok(/kind === "research" \? next === "research" : next !== "intuitive"/.test(src));
  assert.ok(src.includes("booth ? true"));
  assert.ok(src.includes("syncAdvancedDrawers(next);"));
});

check("hub-console.js: native drawers, moved nodes, (Toy) pills, no storage or innerHTML", () => {
  const src = read("site/hub-console.js");
  assert.ok(src.includes('d.className = "advanced-drawer"'));
  assert.ok(src.includes("d.appendChild(n)"), "nodes are moved, not cloned");
  assert.ok(!src.includes("cloneNode"), "no cloned controls");
  assert.ok(src.includes("Spec-Compliant (Toy)") && src.includes("Flaw Active (Toy)"));
  assert.ok(src.includes("Reduced-parameter toy model"));
  assert.ok(src.includes("Next step"));
  assert.ok(src.includes("What this page does"));
  for (const f of ["site/hub-console.js", "site/doc-level.js", "site/hub-console.css"]) {
    const t = read(f);
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(t), f + " uses storage");
    assert.ok(!/\.innerHTML\b|insertAdjacentHTML|\beval\(/.test(t), f + " uses unsafe HTML");
    for (let i = 0; i < t.length; i++) assert.ok(t.charCodeAt(i) < 128, f + " has non-ASCII byte");
  }
});

check("Booth Mode CSS precedence hides hub console chrome and drawer summaries", () => {
  const css = read("site/hub-console.css");
  assert.ok(/body\.pqc-booth \.hub-opener/.test(css));
  assert.ok(/body\.pqc-booth details\.advanced-drawer > summary/.test(css));
  assert.ok(css.includes('html[data-level="intuitive"] [data-for-level]'));
});

check("SW precaches hub console files; single 2.4.1 / v66 / desync-v68 stamp", () => {
  const sw = read("site/sw.js");
  assert.ok(sw.includes('const CACHE_NAME = "desync-v68";'));
  for (const p of ['"/hub-console.js?v=66"', '"/hub-console.css?v=66"', '"/doc-level.js?v=66"']) assert.ok(sw.includes(p), "precache missing " + p);
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "2.4.1");
  assert.equal(meta.assetVersion, "v66");
  assert.equal(meta.releaseStatus, "preview");
  assert.ok(read("site/fractals/engine.js").includes('export const ASSET_V = "66"'));
  assert.ok(read("work/test_deployed_acceptance.py").includes('assetVersion") == "v66"'));
  assert.ok(read("CHANGELOG.md").includes("## [2.4.1]"));
  assert.ok(existsSync(join(ROOT, "site/hub-console.js")));
});

check("v2.4.1 L1: print CSS hides hub opener and level bar", () => {
  const css = read("site/hub-console.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const hidden = new Set();
  for (const media of css.matchAll(/@media\s+print\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    for (const rule of media[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/(?:^|;)\s*display\s*:\s*none\s*(?:!important\s*)?(?:;|$)/.test(rule[2])) {
        for (const selector of rule[1].split(",")) hidden.add(selector.trim());
      }
    }
  }
  for (const selector of [".hub-opener", ".hub-level-bar", ".hub-next", ".hub-goals"]) {
    assert.ok(hidden.has(selector), "@media print hides " + selector);
  }
});

console.log("v2.4.0 static checks passed: " + passed);
