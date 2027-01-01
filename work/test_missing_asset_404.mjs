#!/usr/bin/env node
/* Regression test: missing files and unknown paths must return HTTP 404, never
 * the homepage with HTTP 200. Checks site/_redirects and site/404.html, then,
 * when wrangler is available, serves site/ with "wrangler pages dev" and checks
 * every sitemap route, clean URL, trailing-slash form and /methods redirect.
 * Set WRANGLER_BIN to a wrangler executable; otherwise "npx --no-install wrangler"
 * is tried. Without wrangler the local server checks are skipped.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "site");
let passed = 0;
function ok(name) { passed += 1; console.log("ok   " + name); }

const redirectLines = fs.readFileSync(path.join(SITE, "_redirects"), "utf8")
  .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const rules = redirectLines.map((l) => l.split(/\s+/));

assert.deepEqual(rules.filter((r) => r[2] === "200"), [], "_redirects must not rewrite any path with status 200");
assert.deepEqual(rules.filter((r) => r[0].includes("*") || r[0].includes(":")), [], "_redirects must not contain splat or placeholder catch-alls");
ok("_redirects has no 200 rewrite or catch-all");

for (const from of ["/methods", "/methods/"]) {
  assert.ok(rules.some((r) => r[0] === from && r[1] === "/verify" && r[2] === "301"), from + " 301 to /verify");
}
ok("/methods and /methods/ still redirect to /verify");

const notFoundPath = path.join(SITE, "404.html");
assert.ok(fs.existsSync(notFoundPath), "site/404.html must exist so unmatched paths return 404");
const notFound = fs.readFileSync(notFoundPath, "utf8");
assert.match(notFound, /<meta name="robots" content="noindex">/);
assert.ok(!/<script/i.test(notFound), "404.html must not load scripts");
assert.ok(!/<(?:link|script)[^>]+(?:href|src)="https?:/i.test(notFound), "404.html must not load third-party assets");
for (const b of fs.readFileSync(notFoundPath)) assert.ok(b < 128, "404.html must be plain ASCII");
ok("site/404.html exists, is noindex, loads no scripts, and is plain ASCII");

const sitemap = fs.readFileSync(path.join(SITE, "sitemap.xml"), "utf8");
const routes = [...sitemap.matchAll(/<loc>https:\/\/fractals\.desync\.us([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
assert.equal(routes.length, 29, "sitemap route count");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on("error", reject);
  });
}

function wranglerCommand() {
  if (process.env.WRANGLER_BIN && fs.existsSync(process.env.WRANGLER_BIN)) return [process.env.WRANGLER_BIN, []];
  const probe = spawnSync("npx", ["--no-install", "wrangler", "--version"], { encoding: "utf8", timeout: 30000 });
  if (probe.status === 0) return ["npx", ["--no-install", "wrangler"]];
  return null;
}

async function get(base, p, redirect = "manual") {
  const res = await fetch(base + p, { redirect, headers: { Origin: "https://fractals.desync.us" } });
  const body = await res.text();
  return { status: res.status, type: res.headers.get("content-type") || "", cc: res.headers.get("cache-control") || "", location: res.headers.get("location") || "", body };
}

const wr = wranglerCommand();
if (!wr) {
  console.log("skip local wrangler pages dev checks (wrangler not available)");
} else {
  const port = await freePort();
  const base = "http://127.0.0.1:" + port;
  const child = spawn(wr[0], [...wr[1], "pages", "dev", SITE, "--port", String(port), "--ip", "127.0.0.1"], {
    cwd: ROOT,
    env: { ...process.env, WRANGLER_CACHE_DIR: process.env.WRANGLER_CACHE_DIR || "/tmp/wrangler-cache", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // own process group so wrangler and its workerd child stop together
  });
  let log = "";
  child.stdout.on("data", (d) => { log += d; });
  child.stderr.on("data", (d) => { log += d; });
  try {
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      try { const r = await fetch(base + "/"); ready = r.status === 200; } catch (_) { await new Promise((r) => setTimeout(r, 500)); }
    }
    assert.ok(ready, "wrangler pages dev started\n" + log);

    for (const route of routes) {
      let r = await get(base, route);
      if (r.status === 308 || r.status === 301) r = await get(base, route, "follow");
      assert.equal(r.status, 200, route + " status " + r.status);
      assert.match(r.type, /text\/html/, route + " content type " + r.type);
    }
    ok("all " + routes.length + " sitemap routes return 200 HTML");

    for (const route of routes) {
      if (route === "/") continue;
      const slash = route.endsWith("/") ? route.slice(0, -1) : route + "/";
      const r = await get(base, slash);
      assert.ok([200, 301, 308].includes(r.status), slash + " status " + r.status);
      const followed = await get(base, slash, "follow");
      assert.equal(followed.status, 200, slash + " followed status");
      assert.ok(!/404 \/ page not found/.test(followed.body), slash + " must not land on 404.html");
    }
    ok("trailing-slash and no-slash forms of every sitemap route still resolve");

    for (const file of fs.readdirSync(SITE).filter((n) => n.endsWith(".html") && n !== "index.html" && n !== "404.html")) {
      const r = await get(base, "/" + file, "follow");
      assert.equal(r.status, 200, "/" + file);
    }
    ok(".html paths still resolve");

    for (const p of ["/methods", "/methods/"]) {
      const r = await get(base, p);
      assert.equal(r.status, 301, p);
      assert.equal(r.location, "/verify", p + " location " + r.location);
    }
    ok("/methods redirects answer 301 to /verify");

    const missing = [
      "/fractals/tropical-padic-tree/math-missing.js?v=79",
      "/fractals/tropical-padic-tree/does-not-exist.js",
      "/fractals/mandelbox-cathedral/missing.css?v=79",
      "/missing-script.js",
      "/fractals/registry-missing.json",
      "/no-such-page",
      "/fractals/nope/",
      "/learn/investigate/entry-99/",
    ];
    for (const p of missing) {
      const r = await get(base, p);
      assert.equal(r.status, 404, p + " must return 404, got " + r.status + " " + r.type);
      assert.ok(!/fractals\.desync\.us index|id="index"/.test(r.body) || /404 \/ page not found/.test(r.body), p + " served the homepage");
      assert.match(r.body, /404 \/ page not found/, p + " should serve 404.html");
      assert.match(r.cc, /no-store/, p + " 404 Cache-Control should be no-store, got " + r.cc);
    }
    ok("missing scripts, styles, data and unknown paths return 404 with Cache-Control no-store");

    const real = await get(base, "/fractals/tropical-padic-tree/math.js?v=79");
    assert.equal(real.status, 200);
    assert.match(real.type, /javascript/, "real module content type " + real.type);
    ok("real module files still return 200 JavaScript");
  } finally {
    try { process.kill(-child.pid, "SIGTERM"); } catch (_) { child.kill("SIGTERM"); }
    await new Promise((r) => setTimeout(r, 500));
    try { process.kill(-child.pid, "SIGKILL"); } catch (_) {}
  }
}

console.log("PASS test_missing_asset_404: " + passed + " checks");
process.exit(0);
