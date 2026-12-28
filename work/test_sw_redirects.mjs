#!/usr/bin/env node
/* Regression test: site/sw.js never caches or serves a Response with
 * redirected === true (iOS Safari rejects navigation responses served by a
 * service worker when they carry redirections). Simulates Cloudflare Pages,
 * which answers every .html path with a 308 to its clean route.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(ROOT, "site/sw.js"), "utf8");

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok   " + name);
}

// Minimal Response stand-in with a redirected flag (Node's Response.redirected is always false).
class FakeResponse {
  constructor(body, init = {}, redirected = false, url = "") {
    if (body instanceof ArrayBuffer) body = new TextDecoder().decode(body);
    else if (ArrayBuffer.isView(body)) body = new TextDecoder().decode(body);
    this._body = body == null ? "" : String(body);
    this.status = init.status === undefined ? 200 : init.status;
    this.statusText = init.statusText || "";
    this.headers = new Headers(init.headers || {});
    this.redirected = redirected;
    this.type = init.type || "default";
    this.ok = this.status >= 200 && this.status < 300;
    this.url = url;
    this._used = false;
  }
  clone() {
    if (this._used) throw new TypeError("body already consumed");
    return new FakeResponse(this._body, { status: this.status, statusText: this.statusText, headers: this.headers, type: this.type }, this.redirected, this.url);
  }
  async arrayBuffer() {
    if (this._used) throw new TypeError("body already consumed");
    this._used = true;
    return new TextEncoder().encode(this._body).buffer;
  }
  async text() { return new TextDecoder().decode(await this.arrayBuffer()); }
}
FakeResponse.error = () => { const r = new FakeResponse("", { status: 0 }); r.type = "error"; r.ok = false; return r; };

function makeEnv() {
  const listeners = {};
  const stores = new Map();
  const keyOf = (k) => (typeof k === "string" ? new URL(k, "https://fractals.desync.us").pathname + new URL(k, "https://fractals.desync.us").search : new URL(k.url).pathname + new URL(k.url).search);
  const caches = {
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return {
        put: async (k, res) => { m.set(keyOf(k), res); },
        match: async (k) => { const hit = m.get(keyOf(k)); return hit ? hit.clone() : undefined; },
        addAll: async (paths) => { for (const p of paths) { const res = await netFetch(p); if (!res.ok) throw new Error("addAll " + p); m.set(keyOf(p), res); } },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (k) => stores.delete(k),
  };
  const fetches = [];
  let inFlight = 0;
  let maxInFlight = 0;
  // Cloudflare Pages model: .html paths 308 to the clean route; fetch follows and
  // returns the final 200 with redirected === true and type === "basic".
  async function netFetch(req) {
    inFlight++;
    if (inFlight > maxInFlight) maxInFlight = inFlight;
    try {
      await Promise.resolve();
      const raw = typeof req === "string" ? req : req.url;
      const url = new URL(raw, "https://fractals.desync.us");
      fetches.push(url.pathname);
      const redirected = url.pathname.endsWith(".html") && url.pathname !== "/index.html" ? true : url.pathname === "/learn/investigate/entry-04";
      return new FakeResponse("body of " + url.pathname, { status: 200, headers: { "content-type": "text/html" }, type: "basic" }, redirected, url.pathname);
    } finally {
      inFlight--;
    }
  }
  const self = {
    location: new URL("https://fractals.desync.us/sw.js"),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const ctx = vm.createContext({ self, caches, fetch: netFetch, Response: FakeResponse, Headers, URL, AbortController, setTimeout, clearTimeout, Promise, Error, TypeError });
  vm.runInContext(src, ctx);
  return { listeners, stores, fetches, getMaxInFlight: () => maxInFlight };
}

async function install(env) {
  let p;
  env.listeners.install({ waitUntil: (x) => { p = x; } });
  await p;
}

async function navigate(env, pathname, mode = "navigate") {
  let p;
  const req = { method: "GET", url: "https://fractals.desync.us" + pathname, mode };
  env.listeners.fetch({ request: req, respondWith: (x) => { p = x; } });
  return p ? await p : null;
}

const cacheName = (src.match(/const CACHE_NAME = "([^"]+)"/) || [])[1];

await check("install precaches every entry without redirected === true", async () => {
  const env = makeEnv();
  await install(env);
  const store = env.stores.get(cacheName);
  assert.ok(store && store.size > 50, "precached entries " + (store && store.size));
  const bad = [...store.entries()].filter(([, res]) => res.redirected).map(([k]) => k);
  assert.deepEqual(bad, [], "redirected responses cached during install");
  assert.ok(store.has("/findings.html"), "findings.html precached");
  assert.equal(await store.get("/findings.html").clone().text(), "body of /findings.html", "body preserved");
  assert.equal(store.get("/findings.html").headers.get("content-type"), "text/html", "headers preserved");
  assert.ok(env.getMaxInFlight() <= 12, "install concurrency bounded (max " + env.getMaxInFlight() + ")");
});

await check("clean-route navigation served from precached .html fallback is not redirected", async () => {
  const env = makeEnv();
  await install(env);
  for (const route of ["/findings", "/research", "/teach", "/labs", "/verify", "/benchmarks", "/learn/pqc", "/learn/investigate/entry-04/", "/quaternion-julia-4d"]) {
    const res = await navigate(env, route);
    assert.ok(res, "response for " + route);
    assert.equal(res.redirected, false, route + " served redirected response");
    assert.equal(res.status, 200);
  }
});

await check("navigation to a .html path whose network response is redirected is cleaned before serving and caching", async () => {
  const env = makeEnv();
  await install(env);
  const res = await navigate(env, "/findings.html?fresh=1");
  assert.equal(res.redirected, false);
  assert.equal(await res.clone().text(), "body of /findings.html", "served body readable (no double-consumed stream)");
  await new Promise((r) => setTimeout(r, 10));
  const store = env.stores.get(cacheName);
  const bad = [...store.entries()].filter(([, r]) => r.redirected).map(([k]) => k);
  assert.deepEqual(bad, [], "redirected responses cached during fetch");
  // M1-new: redirected basic response MUST actually be cached (even though cleanResponse produces type "default").
  assert.ok(store.has("/findings.html"), "redirected basic response was cached under canonical path");
  assert.ok(!store.has("/findings.html?fresh=1"), "user query params must not persist in Cache Storage");
  const again = await navigate(env, "/findings.html?fresh=1");
  assert.equal(again.redirected, false, "cached hit served redirected");
});

await check("build-meta network-first path never serves or caches redirected responses", async () => {
  const env = makeEnv();
  await install(env);
  const res = await navigate(env, "/build-meta.json", "cors");
  assert.ok(res && res.redirected === false);
});

await check("legacy redirected cache entries are cleaned when served", async () => {
  const env = makeEnv();
  await install(env);
  const store = env.stores.get(cacheName);
  store.set("/findings.html", new FakeResponse("legacy", { status: 200 }, true));
  const res = await navigate(env, "/findings");
  assert.equal(res.redirected, false, "legacy redirected cache hit served as-is");
  assert.equal(await res.text(), "legacy");
});

await check("sw.js source no longer uses cache.addAll", () => {
  assert.ok(!/cache\.addAll\(/.test(src));
  assert.ok(src.includes("function cleanResponse(res)"));
});

await check("P2-03: unrecognized paths and extra query parameters never persist in Cache Storage", async () => {
  const env = makeEnv();
  await install(env);
  const store = env.stores.get(cacheName);
  const initialKeys = new Set(store.keys());

  // Unrecognized paths and extra query params must be ignored by SW (respondWith not called)
  for (const badPath of [
    "/unknown-route?secret=1",
    "/nonexistent.json?note=abc",
    "/app.js?v=70&extra=secret",
    "/app.js?v=999",
    "/build-meta.json?leak=1",
  ]) {
    const res = await navigate(env, badPath, "cors");
    assert.equal(res, null, badPath + " must bypass SW cache");
  }
  await new Promise((r) => setTimeout(r, 10));
  for (const k of store.keys()) {
    assert.ok(initialKeys.has(k), "unexpected key written to Cache Storage: " + k);
    assert.ok(!k.includes("secret") && !k.includes("leak") && !k.includes("note="), "user parameter leaked into Cache Storage: " + k);
  }

  // Known clean route with legacy query param serves canonical precached HTML without storing query
  const hit = await navigate(env, "/labs?level=practitioner&challenge=abc");
  assert.ok(hit && hit.status === 200 && hit.redirected === false);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!store.has("/labs?level=practitioner&challenge=abc"), "query string must not be cached");
  assert.ok(store.has("/labs.html"), "canonical /labs.html remains cached");
});

console.log("PASS test_sw_redirects: " + passed + " checks");
