/* v2.1.1 index return regression (static).
 * 1. Every viewer page shell (/<slug>.html) must carry exactly the same <body>
 *    as site/index.html, so returning to / inside a directly opened viewer
 *    document shows the full home page (silo nav, Start Here, flagship link,
 *    theme toggle, skip link, PQC Academy link).
 * 2. Every viewer module binds the <- index back button exactly once, so one
 *    click never runs history.back() twice (genus-2 bug).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fractals } from "../site/fractals/registry.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const SLUGS = [
  "twin-spiral-kleinian-column", "henon-atanh-bifolium-totem", "mandelbox-cathedral", "quaternion-julia-4d",
  "apollonian-crystal-tunnel", "hyperbolic-modular-honeycomb", "lwe-lattice-horizon", "delay-differential-silk-attractor",
  "supersingular-isogeny-expander", "fricke-vogt-quasicrystal-cavity", "hqc-syndrome-decoding", "fri-polynomial-folding",
  "genus2-richelot-humbert", "multivariate-quadric-trapdoor",
  "slh-dsa-hypertree", "falcon-fndsa-lattice", "fhe-noise-budget-cliff", "tropical-padic-tree",
];
assert.deepEqual(SLUGS, fractals.map((f) => f.slug));

const bodyOf = (html) => html.slice(html.indexOf("<body"));
const index = readFileSync(join(SITE, "index.html"), "utf8");
const indexBody = bodyOf(index);
for (const marker of ['class="silo-nav"', 'class="dir-start-here"', 'class="dir-flagship"', "index-theme-toggle", 'class="skip-link"', 'href="/learn/pqc">PQC Academy']) {
  assert.ok(indexBody.includes(marker), "index is missing " + marker);
}
let n = 0;
for (const slug of SLUGS) {
  const html = readFileSync(join(SITE, slug + ".html"), "utf8");
  assert.equal(bodyOf(html), indexBody, slug + ".html body differs from site/index.html (stale index shell)");
  assert.ok(html.includes('/silo-nav.css?v=73'), slug + ".html does not load silo-nav.css?v=73");
  assert.ok(html.includes('<link rel="canonical" href="https://fractals.desync.us/' + slug + '">'), slug + " canonical changed");
  n++;
}
assert.equal(n, 18);

let modules = 0;
for (const slug of SLUGS) {
  const dir = join(SITE, "fractals", slug);
  let binds = 0;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".js")) continue;
    const src = readFileSync(join(dir, f), "utf8");
    for (const line of src.split("\n")) {
      if (line.includes("opts.onBack") && line.includes('"click"')) binds++;
    }
  }
  assert.equal(binds, 1, slug + " binds the back button " + binds + " times");
  modules++;
}
assert.equal(modules, 18);
console.log("PASS test_index_return: " + n + "/" + SLUGS.length + " viewer shells match the index, " + modules + "/" + SLUGS.length + " viewers bind <- index once");
