#!/usr/bin/env python3
"""Deployed-artifact browser acceptance gate for fractals.desync.us (P24).
Runs identically against either:
  - A live immutable Cloudflare Pages preview URL (--base-url https://...)
  - Local static site/ server (when --base-url is omitted, e.g. in CI)

Verifies in real Playwright Chromium/SwiftShader:
  1. Zero uncaught pageerrors and zero console errors across all tested pages.
  2. Valid /build-meta.json (matching --expected-commit when provided).
  3. /benchmarks: clicks [ run benchmark suite ] (Quick preset), waits for completion,
     asserts populated numeric rows (P50/P95/P99, renderedPixels, numericallySampledPixels,
     channelsVerified, distinct CPU/GPU residuals, status) and valid downloadable JSON.
  4. /verify: clicks RUN ALL (7/7 PASS), clicks [ verify my gpu ] (5/5 PASS,
     maxNormalizedRatio <= 1.0), asserts Lean links point to blob/<commitSHA>/lean/...
     and NEVER /tree/main/.
  5. Viewer: opens /mandelbox-cathedral, switches via #entrySwitch dropdown to
     lwe-lattice-horizon, opens Snapshot A / Live B Compare Mode cleanly and verifies
     frozen Snapshot A + Live B WebGL2 labels & canvas.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
import argparse
import functools
import http.server
import json
import os
import pathlib
import socketserver
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"


class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean == "/":
            return str(SITE_DIR / "index.html")
        candidate = SITE_DIR / clean.lstrip("/")
        if candidate.is_file():
            return str(candidate)
        html_cand = SITE_DIR / (clean.lstrip("/") + ".html")
        if html_cand.is_file():
            return str(html_cand)
        return str(SITE_DIR / "index.html")


def start_local_server():
    handler = functools.partial(SpaHandler, directory=str(SITE_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def main():
    parser = argparse.ArgumentParser(description="Deployed-artifact Playwright acceptance gate")
    parser.add_argument("--base-url", default="", help="Base URL of deployed preview (omit for local site/)")
    parser.add_argument("--expected-commit", default="", help="Expected git commit SHA in /build-meta.json and Lean links")
    parser.add_argument("--expected-release-status", default="", choices=["", "preview", "release"], help="Expected releaseStatus in /build-meta.json")
    parser.add_argument("--include-scientific", action="store_true", help="Also execute and validate the Scientific (200-pass) benchmark preset")
    args = parser.parse_args()

    httpd = None
    base_url = args.base_url.strip().rstrip("/")
    if not base_url:
        httpd, base_url = start_local_server()
        print(f"Serving local site/ at {base_url}")
    else:
        print(f"Testing deployed artifact at {base_url}")

    try:
        with sync_playwright() as p:
            launch_kwargs = {
                "headless": True,
                "args": [
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                    "--disable-gpu-sandbox",
                ],
            }
            if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                launch_kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = p.chromium.launch(**launch_kwargs)
            context = browser.new_context(
                viewport={"width": 1280, "height": 800},
                accept_downloads=True,
            )
            # 1. Verify /build-meta.json via browser HTTP client
            meta_resp = context.request.get(f"{base_url}/build-meta.json", headers={"Cache-Control": "no-cache"})
            assert meta_resp.status == 200, f"Expected HTTP 200 for /build-meta.json, got {meta_resp.status}"
            meta = meta_resp.json()
            assert isinstance(meta, dict), "build-meta.json must be a JSON object"
            commit = meta.get("commit") or meta.get("gitCommit") or ""
            print(f"build-meta.json: assetVersion={meta.get('assetVersion')} commit={commit}")
            if args.expected_commit:
                assert commit == args.expected_commit, (
                    f"/build-meta.json commit mismatch: got {commit!r}, expected {args.expected_commit!r}"
                )
            # P28: explicit release provenance fields
            for key in ("releaseStatus", "version", "conceptDoi", "versionDoi"):
                assert key in meta, f"/build-meta.json missing {key}"
            release_status = meta.get("releaseStatus")
            assert release_status in ("preview", "release"), f"releaseStatus invalid: {release_status!r}"
            assert meta.get("version") == "3.0.5", f"version mismatch: {meta.get('version')!r}"
            assert meta.get("assetVersion") == "v78", f"assetVersion mismatch: {meta.get('assetVersion')!r}"
            assert meta.get("conceptDoi") == "10.5281/zenodo.25496500", f"conceptDoi mismatch: {meta.get('conceptDoi')!r}"
            assert meta.get("versionDoi") is None or isinstance(meta.get("versionDoi"), str), "versionDoi must be null or a string"
            if args.expected_release_status:
                assert release_status == args.expected_release_status, (
                    f"releaseStatus mismatch: got {release_status!r}, expected {args.expected_release_status!r}"
                )
            print(f"  PASS build-meta provenance: releaseStatus={release_status} version={meta.get('version')} "
                  f"conceptDoi={meta.get('conceptDoi')} versionDoi={meta.get('versionDoi')}")
            context.grant_permissions(["clipboard-read", "clipboard-write"], origin=base_url)
            page = context.new_page()
            page_errors = []
            console_errors = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

            # 2. /benchmarks acceptance
            print("Step 1/3: /benchmarks interactive run + JSON download...")
            page.goto(f"{base_url}/benchmarks", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#runBenchBtn", timeout=15000)
            page.select_option("#benchPreset", "quick")
            page.click("#runBenchBtn")
            page.wait_for_function(
                "() => !!window.benchmarkReport && !document.getElementById('downloadBenchBtn').disabled",
                timeout=120000,
            )
            bench_report = page.evaluate("() => window.benchmarkReport")
            assert bench_report["summary"]["totalRecipes"] == 5, "Expected 5 benchmark recipes"
            assert bench_report["summary"]["failed"] == 0, f"Benchmark failures: {bench_report['summary']}"
            bench_summary = bench_report["summary"]
            assert bench_summary["completed"] == 5, f"Expected 5 completed workloads: {bench_summary}"
            assert bench_summary["gpuPassed"] == 5, f"Expected 5 GPU PASS rows: {bench_summary}"
            assert bench_summary["gpuFailed"] == 0 and bench_summary["cpuOnly"] == 0 and bench_summary["unverified"] == 0 and bench_summary["errors"] == 0, f"Unexpected summary: {bench_summary}"
            bench_progress = page.inner_text("#benchProgress").strip()
            assert bench_progress.startswith("5/5 GPU PASS"), f"Summary UI text unexpected: {bench_progress}"
            for r in bench_report["results"]:
                assert r["gpuExecuted"] is True, f"GPU not executed for {r['id']}"
                assert r["renderedPixels"] == 16384, f"Expected 16384 renderedPixels for {r['id']}"
                assert r["numericallySampledPixels"] == 256, f"Expected 256 sampled pixels for {r['id']}"
                assert r["channelsVerified"] == 1, f"Expected 1 verified channel for {r['id']}"
                assert r["gpuVerificationStatus"] == "PASS", f"GPU status not PASS for {r['id']}: {r['gpuVerificationStatus']}"
                assert r["medianFrameMs"] is not None and r["p95FrameMs"] is not None and r["p99FrameMs"] is not None
                assert r["cpuRepeatabilityResidual"] == 0
                assert r["gpuCpuAgreementResidual"] is not None and r["gpuCpuAgreementResidual"] <= r["tolResidual"]
                assert isinstance(r["recipe"]["cpuSamples"], int) and r["recipe"]["cpuSamples"] > 0
                assert isinstance(r["cpuBatches"], int) and r["cpuBatches"] >= 1, f"cpuBatches missing for {r['id']}"
                assert r["cpuElapsedMs"] > 0 and r["cpuTimingStatus"] == "OK", f"CPU timing status for {r['id']}: {r['cpuTimingStatus']}"
                assert isinstance(r["cpuOpsPerSec"], (int, float)) and r["cpuOpsPerSec"] > 0

            # Verify DOM rows populated
            dom_rows = page.evaluate("""() => {
                return Array.from(document.querySelectorAll('#benchTable tbody tr')).map(tr => ({
                    id: tr.getAttribute('data-id'),
                    p50: tr.querySelector('[data-col="p50"]').textContent.trim(),
                    p95: tr.querySelector('[data-col="p95"]').textContent.trim(),
                    p99: tr.querySelector('[data-col="p99"]').textContent.trim(),
                    status: tr.querySelector('[data-col="status"]').textContent.trim(),
                }));
            }""")
            assert len(dom_rows) == 5, f"Expected 5 DOM benchmark rows, got {len(dom_rows)}"
            dom_titles = page.evaluate("() => Array.from(document.querySelectorAll('#benchTable tbody tr td:nth-child(2) a')).map(a => a.textContent.trim())")
            assert "Unimodular Shear Lattice - Basis-Coordinate Rounding Residual" in dom_titles, f"Entry 07 label missing: {dom_titles}"
            assert not any("Babai" in t for t in dom_titles), f"Stale Babai label: {dom_titles}"
            for dr in dom_rows:
                assert dr["p50"] != "-" and dr["p95"] != "-" and dr["p99"] != "-", f"Unpopulated row: {dr}"
                assert dr["status"] == "PASS", f"DOM row status not PASS: {dr}"

            # Trigger downloadable JSON and validate it parses cleanly
            with page.expect_download(timeout=15000) as dl_info:
                page.click("#downloadBenchBtn")
            dl = dl_info.value
            dl_path = dl.path()
            assert dl_path is not None, "Benchmark JSON download path missing"
            dl_json = json.loads(pathlib.Path(dl_path).read_text(encoding="utf-8"))
            assert dl_json["kind"] == "fractals-hardware-benchmark"
            assert len(dl_json["results"]) == 5
            print("  PASS /benchmarks: 5/5 PASS, P50/P95/P99 populated, JSON download valid")

            if args.include_scientific:
                print("Step 1b/3: /benchmarks Scientific preset (200 GPU passes + adaptive CPU check)...")
                page.evaluate("() => { window.benchmarkReport = null; }")
                page.select_option("#benchPreset", "scientific")
                page.click("#runBenchBtn")
                page.wait_for_function(
                    "() => !!window.benchmarkReport && window.benchmarkReport.preset === 'scientific' && !document.getElementById('downloadBenchBtn').disabled",
                    timeout=180000,
                )
                sci_report = page.evaluate("() => window.benchmarkReport")
                sci_summary = sci_report["summary"]
                assert sci_summary["totalRecipes"] == 5, f"Scientific totalRecipes: {sci_summary}"
                assert sci_summary["completed"] == 5 and sci_summary["gpuPassed"] == 5, f"Scientific summary: {sci_summary}"
                assert sci_summary["gpuFailed"] == 0 and sci_summary["cpuOnly"] == 0 and sci_summary["unverified"] == 0 and sci_summary["errors"] == 0, f"Scientific unexpected summary: {sci_summary}"
                for r in sci_report["results"]:
                    assert r["sampleCount"] == 200 and r["recipe"]["gpuPasses"] == 200, (
                        f"Scientific expected 200 measured GPU passes for {r['id']}: sampleCount={r['sampleCount']} gpuPasses={r['recipe']['gpuPasses']}"
                    )
                    assert r["cpuTotalOps"] == r["cpuBaseOps"] * r["cpuBatches"], (
                        f"Scientific cpuTotalOps mismatch for {r['id']}: {r['cpuTotalOps']} != {r['cpuBaseOps']} * {r['cpuBatches']}"
                    )
                    if r["cpuOpsPerSec"] is not None and r["cpuTimingStatus"] != "BELOW_TIMER_RESOLUTION":
                        expected_ops = r["cpuTotalOps"] / (r["cpuElapsedMs"] / 1000.0)
                        rel_diff = abs(r["cpuOpsPerSec"] - expected_ops) / max(expected_ops, 1.0)
                        assert rel_diff <= 1e-6, (
                            f"Scientific cpuOpsPerSec mismatch for {r['id']}: got {r['cpuOpsPerSec']}, expected {expected_ops} (rel={rel_diff})"
                        )
                    q_sum = int(r["validTimerQueries"]) + int(r["disjointQueries"]) + int(r["unavailableQueries"])
                    if r["timerExtensionAvailable"] and not r["usedFrameClockFallback"]:
                        assert q_sum == 200, f"Scientific timer queries must sum to 200 for {r['id']}: {q_sum}"
                    else:
                        assert r["usedFrameClockFallback"] is True, f"Expected frame-clock fallback flag for {r['id']}"
                print("  PASS /benchmarks (Scientific): 5/5 GPU PASS, 200 passes/recipe, adaptive CPU & timer query counts reconciled")

            # 3. /verify acceptance (7/7 CPU invariants, 5/5 GPU kernels, maxNormalizedRatio <= 1.0, pinned Lean links)
            print("Step 2/3: /verify RUN ALL + GPU verify + commit-pinned Lean links...")
            page.goto(f"{base_url}/verify", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#runAllBtn", timeout=15000)
            page.click("#runAllBtn")
            page.wait_for_function("() => Array.isArray(window.verifyResults) && window.verifyResults.length >= 8", timeout=30000)
            inv_results = page.evaluate("() => window.verifyResults")
            cpu_inv = [r for r in inv_results if r["id"] != "gpu-webgl2-readback"]
            assert len(cpu_inv) == 11, f"Expected 11 CPU invariants, got {len(cpu_inv)}"
            assert all(r["ok"] for r in inv_results), f"Failed invariants: {[r for r in inv_results if not r['ok']]}"

            page.click("#runGpuVerifyBtn")
            page.wait_for_function("() => !!window.gpuVerifyReport", timeout=30000)
            gpu_report = page.evaluate("() => window.gpuVerifyReport")
            assert gpu_report["overallStatus"] == "PASS", f"GPU verify status: {gpu_report['overallStatus']}"
            assert gpu_report["summary"]["passed"] == 5 and gpu_report["summary"]["skipped"] == 0
            for k in gpu_report["kernels"]:
                assert k["status"] == "PASS", f"GPU kernel failed: {k['id']}"
                ratio = k.get("maxNormalizedRatio")
                assert isinstance(ratio, (int, float)) and ratio <= 1.0, (
                    f"Kernel {k['id']} maxNormalizedRatio invalid: {ratio}"
                )
                dom_ratio = page.locator(f'[data-gpu-ratio="{k["id"]}"]').text_content().strip()
                assert dom_ratio != "-" and dom_ratio != "", f"Missing DOM ratio for {k['id']}"

            # Verify Lean links are commit-pinned and NEVER /tree/main/
            lean_links = page.evaluate("""() => {
                return Array.from(document.querySelectorAll('a[data-gh-path]')).map(a => ({
                    path: a.getAttribute('data-gh-path'),
                    href: a.getAttribute('href') || '',
                }));
            }""")
            lean_paths = {x["path"]: x["href"] for x in lean_links}
            assert "lean/FractalsProofs.lean" in lean_paths, "Missing lean/FractalsProofs.lean link"
            assert "lean/AxiomAudit.lean" in lean_paths, "Missing lean/AxiomAudit.lean link"
            for lp, href in lean_paths.items():
                assert "/tree/main/" not in href, f"Lean link {lp} still points to /tree/main/: {href}"
                if args.expected_commit:
                    expected_sub = f"/blob/{args.expected_commit}/{lp}"
                    assert expected_sub in href, f"Lean link {lp} not pinned to {expected_sub}: {href}"
            print(f"  PASS /verify: 11/11 invariants PASS, 5/5 GPU PASS (all maxNormalizedRatio <= 1.0), Lean links pinned")

            # P28: /verify BibTeX must follow build-meta releaseStatus
            bib = None
            try:
                page.click("#copyBibtexBtn", timeout=10000)
                page.wait_for_timeout(500)
                bib = page.evaluate("() => navigator.clipboard.readText()")
            except Exception as exc:  # clipboard unavailable: fall back to module call
                print(f"  clipboard read unavailable ({exc}); checking buildBibtex via module import")
            if not bib or "@software" not in bib:
                bib = page.evaluate("""async (meta) => {
                    const mod = await import('/fractals/citation-export.js');
                    return mod.buildBibtex(mod.bibtexOptionsFromMeta(meta));
                }""", meta)
            assert "@software" in bib, f"/verify BibTeX not produced: {bib!r}"
            expected_ver = meta["version"]
            if release_status == "release":
                assert f"version      = {{{expected_ver}}}" in bib, f"release BibTeX must show version {expected_ver}: {bib}"
                assert "unreleased" not in bib, f"release BibTeX must not say unreleased: {bib}"
            else:
                assert "unreleased-preview" in bib, f"preview BibTeX must say unreleased-preview: {bib}"
                assert f"version      = {{{expected_ver}}}" not in bib, f"preview BibTeX must not claim archived {expected_ver}: {bib}"
            print(f"  PASS /verify BibTeX reflects releaseStatus={release_status}")

            # 4. Viewer + Dropdown + Snapshot A / Live B Compare Mode (use compact viewport for fast SwiftShader)
            print("Step 3/3: Viewer load + dropdown switch + Snapshot A / Live B Compare Mode...")
            v_ctx = browser.new_context(viewport={"width": 1024, "height": 640}, device_scale_factor=0.4)
            v_page = v_ctx.new_page()
            v_page.on("pageerror", lambda err: page_errors.append(str(err)))
            v_page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            v_page.goto(f"{base_url}/mandelbox-cathedral", wait_until="networkidle", timeout=30000)
            v_page.wait_for_selector("#entrySwitch", timeout=20000)
            v_page.wait_for_selector("#compareModeBtn", state="attached", timeout=20000)
            v_page.select_option("#entrySwitch", "lwe-lattice-horizon")
            v_page.wait_for_function(
                "() => location.pathname.endsWith('/lwe-lattice-horizon') && document.getElementById('entrySwitch') && document.getElementById('entrySwitch').value === 'lwe-lattice-horizon'",
                timeout=20000,
            )
            v_page.wait_for_selector("#compareModeBtn", state="attached", timeout=20000)
            if not v_page.locator("#compareModeBtn").is_visible():
                v_page.click("#collapseBtn")
            v_page.wait_for_selector("#compareModeBtn", state="visible", timeout=20000)
            # The viewer panel slides in (transform transition); wait until it has stopped
            # moving so Playwright's stability check does not time out on slow CI runners.
            v_page.wait_for_function(
                """() => {
                    const b = document.getElementById('compareModeBtn');
                    if (!b) return false;
                    const r = b.getBoundingClientRect();
                    const key = [r.x, r.y, r.width, r.height].map(v => v.toFixed(2)).join(',');
                    const prev = window.__cmpBtnRect;
                    if (!prev || prev.key !== key) {
                        window.__cmpBtnRect = { key, t: performance.now() };
                        return false;
                    }
                    return performance.now() - prev.t >= 250;
                }""",
                timeout=20000,
                polling=100,
            )
            # Bounding-box stability was verified above; force=True avoids SwiftShader rAF starvation in Playwright's stability loop.
            v_page.click("#compareModeBtn", force=True)
            v_page.wait_for_selector("#compareOverlay", timeout=15000)
            # Wait a few frames for initial Snapshot A capture
            v_page.wait_for_timeout(400)
            cmp_info = v_page.evaluate("""() => {
                const ov = document.getElementById('compareOverlay');
                const tagA = ov ? ov.querySelector('.compare-tag-a') : null;
                const tagB = ov ? ov.querySelector('.compare-tag-b') : null;
                const cA = ov ? ov.querySelector('canvas.compare-canvas-a') : null;
                return {
                    mode: ov ? ov.getAttribute('data-compare-mode') : null,
                    tagAText: tagA ? tagA.textContent : '',
                    tagAMode: tagA ? tagA.getAttribute('data-side-mode') : '',
                    tagBText: tagB ? tagB.textContent : '',
                    tagBMode: tagB ? tagB.getAttribute('data-side-mode') : '',
                    canvasAWidth: cA ? cA.width : 0,
                };
            }""")
            assert cmp_info["mode"] == "snapshot-a-live-b", f"Unexpected compare mode: {cmp_info}"
            assert "frozen 2D" in cmp_info["tagAText"] and cmp_info["tagAMode"] == "frozen-2d-snapshot", f"Tag A mismatch: {cmp_info}"
            assert "WebGL2" in cmp_info["tagBText"] and cmp_info["tagBMode"] == "live-webgl2", f"Tag B mismatch: {cmp_info}"
            assert cmp_info["canvasAWidth"] > 0, f"Snapshot A canvas not captured: {cmp_info}"
            # force=True: same SwiftShader rAF starvation workaround as compareModeBtn above.
            v_page.click('[data-cmp="exit"]', force=True)
            v_page.wait_for_function("() => !document.getElementById('compareOverlay')", timeout=10000)
            v_ctx.close()
            print("  PASS Viewer: dropdown switch + Snapshot A (frozen 2D) / Live B (WebGL2) compare verified")

            assert len(page_errors) == 0, f"Uncaught page errors: {page_errors}"
            assert len(console_errors) == 0, f"Console errors: {console_errors}"

            browser.close()
        print("PASS test_deployed_acceptance.py: 0 pageerrors, 0 console errors, all release gates verified")
    finally:
        if httpd is not None:
            httpd.shutdown()


if __name__ == "__main__":
    main()
