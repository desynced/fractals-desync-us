/* v2.3.0 regression suite (static + unit): L1-L3 polish, CLI verify-receipt,
 * offline bundle SHA256SUMS.txt, /research compare/takeaway/export, /verify
 * Trust-Boundary Card, /learn/pqc trace overlay, failure classes, term cards,
 * /labs audit prep kit, precache, and the single 2.3.0 stamp.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "assert";
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { console.log("FAIL " + name); console.log(String(e && e.stack || e)); process.exitCode = 1; }
}

await check("L1: inline recipe links sync with liveLabRecipe in draw()", () => {
  const js = read("site/learn/pqc-failure-labs.js");
  assert.ok(js.includes("function syncInlineRecipeLink(panel, lab)"));
  for (const lab of ["lab1", "lab3", "lab4", "lab5"]) assert.ok(js.includes('syncInlineRecipeLink(panel, "' + lab + '")'), lab);
});

await check("L2: Lab 1 and Lab 4 Engineer proof separates Inject Known Flaw from the /research receipt", () => {
  for (const f of ["site/learn/pqc.html", "site/learn/pqc-failure-labs.js"]) {
    const t = read(f);
    assert.ok(t.includes("click Inject Known Flaw in Lab 1") && t.includes("verify the Entry 07 SHA-256 receipt"), f + " lab1");
    assert.ok(t.includes("click Inject Known Flaw in Lab 4") && t.includes("verify the Entry 13 SHA-256 receipt"), f + " lab4");
  }
});

await check("L3: wire budget labels the 1,200-1,460 B band", () => {
  assert.ok(read("site/learn/pqc-failure-labs.js").includes('(v >= WIRE_MTU_LOW ? " (in MTU band)" : "")'));
});

await check("CLI verify-receipt: match, alias, tampered hash, invalid schema", async () => {
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const os = await import("os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v23-receipt-"));
  const run = core.runCustomRecipe({ kernel: "entry-14", params: { whip: 0 } });
  const cli = path.join(ROOT, "cli/fractals-cli.mjs");
  const call = (args) => spawnSync(process.execPath, [cli].concat(args), { encoding: "utf8" });
  try {
    const good = path.join(tmp, "good.json");
    fs.writeFileSync(good, JSON.stringify(Object.assign({}, run.receipt, { recipe: run.recipe })));
    assert.equal(call(["verify-receipt", good]).status, 0);
    assert.equal(call(["--verify-receipt", good]).status, 0);
    const t = Object.assign({}, run.receipt, { recipe: run.recipe });
    t.recipeHash = "f".repeat(64);
    const bad = path.join(tmp, "bad.json");
    fs.writeFileSync(bad, JSON.stringify(t));
    assert.equal(call(["verify-receipt", bad]).status, 1);
    const inv = path.join(tmp, "inv.json");
    fs.writeFileSync(inv, JSON.stringify({ hello: "world" }));
    assert.equal(call(["verify-receipt", inv]).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.ok(read("site/fractals/research/custom-runner-ui.js").includes("recipe: lastRun.recipe"), "downloaded receipt embeds recipe");
});

await check("v2.4.1 L3: CLI verify-receipt rejects oversized files before reading", async () => {
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const os = await import("os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v241-receipt-"));
  const cli = path.join(ROOT, "cli/fractals-cli.mjs");
  try {
    const cap = core.MAX_RECIPE_BYTES * 64;
    const big = path.join(tmp, "oversized.json");
    const log = path.join(tmp, "reads.log");
    const preload = path.join(tmp, "trace-reads.cjs");
    fs.writeFileSync(preload, [
      'const fs = require("fs");',
      'const original = fs.readFileSync;',
      'fs.readFileSync = function(file, ...args) {',
      '  if (typeof file === "string" && file === process.env.RECEIPT_TRACE_FILE) fs.appendFileSync(process.env.RECEIPT_TRACE_LOG, "read\\n");',
      '  return original.call(this, file, ...args);',
      '};',
      'require("module").syncBuiltinESMExports();',
      ''
    ].join("\n"));
    const call = (command, file) => {
      fs.writeFileSync(log, "");
      const res = spawnSync(process.execPath, ["--require", preload, cli, command, file], {
        encoding: "utf8",
        env: Object.assign({}, process.env, { RECEIPT_TRACE_FILE: file, RECEIPT_TRACE_LOG: log }),
        timeout: 20000,
      });
      return { res, reads: fs.readFileSync(log, "utf8") };
    };
    fs.writeFileSync(big, "");
    fs.truncateSync(big, cap + 1);
    for (const command of ["verify-receipt", "--verify-receipt"]) {
      const { res, reads } = call(command, big);
      assert.equal(res.status, 2, res.stdout + res.stderr);
      assert.ok(res.stdout.includes("FAIL verify-receipt: file exceeds size cap"), res.stdout + res.stderr);
      assert.equal(reads, "", "oversized receipt must not be read");
    }
    const missing = call("verify-receipt", path.join(tmp, "missing.json"));
    assert.equal(missing.res.status, 2);
    assert.ok(missing.res.stdout.includes("FAIL verify-receipt: cannot read"));
    assert.equal(missing.res.stderr, "");
    assert.equal(missing.reads, "");

    const run = core.runCustomRecipe({ kernel: "entry-14", params: { whip: 0 } });
    const json = JSON.stringify(Object.assign({}, run.receipt, { recipe: run.recipe }));
    const exact = path.join(tmp, "exact.json");
    fs.writeFileSync(exact, json + " ".repeat(cap - Buffer.byteLength(json)));
    const boundary = call("verify-receipt", exact);
    assert.equal(boundary.res.status, 0, boundary.res.stdout + boundary.res.stderr);
    assert.equal(boundary.reads, "read\n", "read tracing detects a receipt read at the cap");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

await check("offline bundle writes SHA256SUMS.txt and AIRGAPPED-README.txt", async () => {
  const os = await import("os");
  const crypto = await import("crypto");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v23-bundle-"));
  try {
    const out = path.join(tmp, "offline-bundle.zip");
    const r = spawnSync("python3", [path.join(ROOT, "work/build_offline_bundle.py"), "--out", out], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const sums = fs.readFileSync(path.join(tmp, "SHA256SUMS.txt"), "utf8").trim();
    const digest = crypto.createHash("sha256").update(fs.readFileSync(out)).digest("hex");
    assert.equal(sums, digest + "  offline-bundle.zip");
    const readme = fs.readFileSync(path.join(tmp, "AIRGAPPED-README.txt"), "utf8");
    assert.ok(readme.includes("sha256sum -c SHA256SUMS.txt") && readme.includes("python3 -m http.server"));
    const z = spawnSync("unzip", ["-l", out], { encoding: "utf8" });
    assert.ok(z.stdout.includes("AIRGAPPED-README.txt"));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

await check("/research compare, takeaway, and clean-by-default export wiring", () => {
  const html = read("site/research.html");
  assert.ok(html.includes('id="recipeDiffSection"'));
  assert.ok(html.includes("custom-runner-compare.js?v=66"));
  assert.ok(html.includes('src="/doc-level.js?v=66"'));
  const js = read("site/fractals/research/custom-runner-compare.js");
  for (const s of ["recipeA", "recipeB", "decodeRecipeFromUrlParam", "Delta Recovery", "Delta Max Residual", "Delta Stretch Ratio", "recipeDiffCopyBtn", "Include receipt stamp in bottom margin", "buildTakeaway", "intuitive", "research"]) {
    assert.ok(js.includes(s), "compare js missing " + s);
  }
  assert.ok(js.includes('{ type: "checkbox", id: idPrefix + "StampOpt" }'), "stamp checkbox exists");
  assert.ok(!/StampOpt[^}]*checked/.test(js), "stamp checkbox must be unchecked by default");
  assert.ok(read("site/fractals/research/custom-runner-ui.js").includes("fractals:custom-run"));
});

await check("compare diff deltas and level takeaways are deterministic", async () => {
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const cmp = await import("../site/fractals/research/custom-runner-compare.js").catch(() => null);
  // The browser module touches document on import only when document exists; in Node it must import cleanly.
  assert.ok(cmp, "custom-runner-compare.js imports in Node");
  const a = core.runCustomRecipe({ kernel: "entry-11", params: { errorWeight: 1, samples: 128 } });
  const b = core.runCustomRecipe({ kernel: "entry-11", params: { errorWeight: 3, samples: 128 } });
  const rows = cmp.diffRuns(a, b);
  const rec = rows.find((r) => r.name === "Delta Recovery");
  assert.ok(rec && rec.delta === rec.b - rec.a && rec.delta < 0);
  const t1 = cmp.buildTakeaway(a, "intuitive");
  const t2 = cmp.buildTakeaway(a, "research");
  assert.ok(t1 && t2 && t1 !== t2 && t2.includes(a.receipt.resultHash.slice(0, 16)));
  assert.ok(cmp.chartSeries(a).values.length > 0);
});

await check("/verify Trust-Boundary Card", () => {
  const html = read("site/verify.html");
  assert.ok(html.includes('id="trustBoundaryCard"'));
  assert.ok(html.includes('data-trust-theorem="gf2"') && html.includes('data-trust-theorem="uov"'));
  assert.ok(html.includes("Outside the proof") && html.includes("<h3>Proved</h3>"));
  assert.ok(html.includes("verify-trust.js?v=66"));
  const js = read("site/verify-trust.js");
  for (const s of ["gf2_syndrome_linear", "uov_oil_vanishes", "Constant-time execution", "Memory safety", "PRNG entropy", "Float32 rendering"]) assert.ok(js.includes(s), s);
  const lean = read("lean/FractalsProofs.lean");
  assert.ok(lean.includes("theorem gf2_syndrome_linear") && lean.includes("theorem uov_oil_vanishes"));
});

await check("/learn/pqc trace overlay, failure classes table, term cards", () => {
  const html = read("site/learn/pqc.html");
  for (const n of [1, 2, 3]) assert.ok(html.includes('data-trace-overlay="lab' + n + '"'), "overlay lab" + n);
  assert.ok(html.includes("deterministic toy timing model"));
  assert.ok(html.includes('id="failureClasses"'));
  for (const n of [1, 2, 3, 4, 5]) assert.ok(html.includes('href="/learn/pqc#demo-lab' + n + '"'), "lab link " + n);
  for (const e of ["/lwe-lattice-horizon", "/hqc-syndrome-decoding", "/genus2-richelot-humbert", "/multivariate-quadric-trapdoor"]) {
    assert.ok(html.includes('href="' + e + '"'), e);
    assert.ok(fs.existsSync(path.join(ROOT, "site" + e + ".html")), e + " page exists");
  }
  assert.ok(html.includes('id="termCards"'));
  for (const t of ["Voronoi cell", "Syndrome", "Implicit rejection", "Jacobian", "Oil subspace", "Barrett reduction"]) {
    assert.ok(html.includes("<summary>" + t + "</summary>"), t);
  }
  const css = read("site/learn/pqc.css");
  assert.ok(/body\.pqc-booth \.pqc-trace/.test(css) && css.includes("body.pqc-booth .pqc-failclasses"));
});

await check("/labs audit prep kit: cheat sheets, spot-the-bug cards, boundary vectors", async () => {
  const html = read("site/labs.html");
  assert.equal((html.match(/data-cheat-sheet=/g) || []).length, 4);
  for (const t of ["ML-KEM (FIPS 203)", "ML-DSA (FIPS 204)", "SLH-DSA (FIPS 205)", "<h4>HQC</h4>"]) assert.ok(html.includes(t), t);
  assert.ok(html.includes("@media print"));
  assert.equal((html.match(/data-spot-card=/g) || []).length, 5);
  assert.equal((html.match(/<details class="instructor-key">/g) || []).length >= 5, true);
  assert.ok(html.includes('id="boundaryVectors"') && html.includes("Complementary to NIST ACVP"));
  assert.ok(html.includes("not a replacement for official ACVP validation"));
  assert.ok(html.includes("labs-audit-kit.js?v=66"));
});

await check("boundary vector generator is deterministic with a verifiable SHA-256 receipt", async () => {
  const gen = await import("../site/labs-audit-kit.js");
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const crypto = await import("crypto");
  for (const fam of Object.keys(gen.VECTOR_FAMILIES)) {
    const a = gen.generateBoundaryVectors(fam, 7, 12);
    const b = gen.generateBoundaryVectors(fam, 7, 12);
    assert.deepEqual(a, b, fam + " deterministic");
    assert.equal(a.vectors.length, 12);
    const body = Object.assign({}, a);
    delete body.sha256;
    assert.equal(crypto.createHash("sha256").update(core.canonicalJson(body)).digest("hex"), a.sha256, fam + " receipt");
    assert.ok(a.framing.includes("Complementary to NIST ACVP"));
  }
  const mk = gen.generateBoundaryVectors("ml-kem", 7, 12);
  assert.ok(mk.vectors.some((v) => !v.inRange), "includes out-of-range coefficients");
  assert.ok(mk.vectors.some((v) => v.nearHalfQ), "includes q/2 edges");
  const uov = gen.generateBoundaryVectors("uov", 7, 12);
  assert.ok(uov.vectors.some((v) => !v.invertible), "includes rank-deficient mixing");
});

await check("SW precaches new v2.3.0 files; single 2.3.0 / v66 / desync-v68 stamp", () => {
  const sw = read("site/sw.js");
  for (const f of ["custom-runner-compare.js", "verify-trust.js", "labs-audit-kit.js"]) assert.ok(sw.includes(f), "precached " + f);
  assert.ok(sw.includes('const CACHE_NAME = "desync-v68";'));
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "2.4.1");
  assert.equal(meta.assetVersion, "v66");
  assert.equal(meta.releaseStatus, "preview");
  assert.ok(read("work/test_deployed_acceptance.py").includes('assetVersion") == "v66"'));
  assert.ok(read("CHANGELOG.md").includes("## [2.3.0]"));
});

await check("new v2.3.0 files: plain ASCII, no storage, no innerHTML", () => {
  for (const f of ["site/fractals/research/custom-runner-compare.js", "site/verify-trust.js", "site/labs-audit-kit.js", "site/verify.html", "site/labs.html", "site/research.html", "site/learn/pqc.html"]) {
    const t = read(f);
    assert.ok(!/[^\x00-\x7F]/.test(t), f + " has non-ASCII");
    assert.ok(!/(localStorage|sessionStorage)\s*[.\[=]|document\.cookie\s*=/.test(t), f + " uses storage");
    if (f.endsWith(".js")) assert.ok(!/\.innerHTML\b|insertAdjacentHTML|\beval\(/.test(t), f + " unsafe HTML");
  }
});

console.log("v2.3.0 checks passed: " + passed);
