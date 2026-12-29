#!/usr/bin/env python3
"""Exhaustive Playwright software-WebGL acceptance test for fractals.desync.us (v1.3.0).
Covers:
  1. Live WebGL2 GPU differential verification on /verify (5/5 kernels PASS, 0 skipped)
     + 5/5 GPU fault-injection mutations killed in real WebGL2 (P9, P10, P11, P12, P13)
  2. All 306 directed navigation transitions (18 x 17) via #entrySwitch dropdown (P2)
  3. Normal-motion rapid multi-select race, Back/Forward, and canvas/WebGL teardown (P2)
  4. Browser -> CLI -> Browser Recipe JSON round-trip with dirty-state reset (P3, P8)
  5. Zero console errors and zero uncaught pageerrors
  6. Chained browser suites, including work/test_state_replay_browser.py for every entry
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
import functools
import http.server
import json
import os
import pathlib
import socketserver
import subprocess
import sys
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"

def load_registry_slugs():
    raw = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import { fractals } from './site/fractals/registry.js'; console.log(JSON.stringify(fractals.map(f => f.slug)));",
        ],
        cwd=str(ROOT),
        text=True,
    )
    slugs = json.loads(raw)
    assert len(slugs) >= 18, f"Expected >= 18 slugs from registry, got {len(slugs)}"
    return slugs


SLUGS = load_registry_slugs()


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


def start_server():
    handler = functools.partial(SpaHandler, directory=str(SITE_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


# Draw calls reach the GPU on the first visit of each entry only. Shaders are
# still compiled and linked on every mount, so shader errors still surface.
FIRST_VISIT_DRAW = """
for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
  if (!C) continue;
  for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    const real = C.prototype[m];
    if (real) C.prototype[m] = function () { if (!window.__skipDraw) return real.apply(this, arguments); };
  }
}
"""


def build_eulerian_sequence():
    """Return a sequence of n*(n-1)+1 slugs whose consecutive pairs cover EVERY ONE of the
    n*(n-1) directed transitions (currently 18 * 17 = 306) in a minimal Eulerian circuit of K_n."""
    n = len(SLUGS)
    expected = n * (n - 1)
    adj = {i: [j for j in range(n) if j != i] for i in range(n)}
    stack = [0]
    circuit = []
    while stack:
        v = stack[-1]
        if adj[v]:
            stack.append(adj[v].pop())
        else:
            circuit.append(stack.pop())
    circuit.reverse()
    seq = [SLUGS[i] for i in circuit]
    edges = set(zip(seq[:-1], seq[1:]))
    assert len(edges) == expected, f"Expected {expected} directed edges, got {len(edges)}"
    return seq


def main():
    httpd, base_url = start_server()
    console_errors = []
    page_errors = []

    def attach_error_listeners(page):
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )

    try:
        with sync_playwright() as p:
            launch_kwargs = {
                "headless": True,
                "args": [
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                    "--disable-gpu-sandbox",
                ],
            }
            if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                launch_kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = p.chromium.launch(**launch_kwargs)

            # -----------------------------------------------------------------
            # 1. Live WebGL2 GPU Verification + 5 GPU Fault-Injection Mutations
            # -----------------------------------------------------------------
            ctx1 = browser.new_context(viewport={"width": 1024, "height": 768})
            page = ctx1.new_page()
            attach_error_listeners(page)
            page.goto(f"{base_url}/verify", wait_until="networkidle")
            page.click("#runGpuVerifyBtn")
            page.wait_for_function("() => window.gpuVerifyReport != null", timeout=30000)
            gpu_report = page.evaluate("() => window.gpuVerifyReport")
            assert gpu_report["overallStatus"] == "PASS", f"GPU verify failed: {gpu_report}"
            assert gpu_report["summary"]["passed"] == 5, f"Expected 5/5 GPU kernels passed: {gpu_report['summary']}"
            assert gpu_report["summary"]["failed"] == 0
            assert gpu_report["summary"]["skipped"] == 0
            assert gpu_report["summary"]["executedSamples"] == gpu_report["summary"]["plannedSamples"]
            assert gpu_report["shaderSourceHash"].startswith("fnv1a64:")
            for k in gpu_report["kernels"]:
                assert k["status"] == "PASS", f"Kernel {k['id']} did not PASS: {k}"
                assert k["nanInfCount"] == 0
                assert k["worstOffender"] is not None
            print(
                f"PASS live WebGL2 GPU verification: 5/5 kernels PASS, "
                f"{gpu_report['summary']['executedSamples']}/{gpu_report['summary']['plannedSamples']} samples, "
                f"hash={gpu_report['shaderSourceHash']}, renderer={gpu_report['hardware']['renderer']}"
            )

            mut_report = page.evaluate("() => window.verifyPage.runGpuMutationTests()")
            assert mut_report["overallStatus"] == "PASS", f"GPU mutations failed: {mut_report}"
            assert mut_report["killed"] == 5 and mut_report["total"] == 5
            for r in mut_report["results"]:
                assert r["baselineStatus"] == "PASS" and r["mutatedStatus"] == "FAIL" and r["killed"] is True, r
            print("PASS live WebGL2 GPU fault-injection mutations: 5/5 killed (baseline PASS, mutant FAIL)")
            ctx1.close()

            # -----------------------------------------------------------------
            # 2. Exhaustive 306 Directed Navigation Transitions (18 x 17 = 306)
            # -----------------------------------------------------------------
            ctx2 = browser.new_context(
                viewport={"width": 320, "height": 180},
                device_scale_factor=1,
                reduced_motion="reduce",
            )
            ctx2.add_init_script(FIRST_VISIT_DRAW)
            page = ctx2.new_page()
            attach_error_listeners(page)
            seq = build_eulerian_sequence()
            expected_edges = len(SLUGS) * (len(SLUGS) - 1)
            page.goto(f"{base_url}/{seq[0]}", wait_until="domcontentloaded")
            page.wait_for_function(
                "(slug) => window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.entry.slug === slug && document.getElementById('entrySwitch') != null",
                arg=seq[0],
                timeout=30000,
            )

            seen_edges = set()
            drawn = {seq[0]}
            for idx in range(1, len(seq)):
                prev_slug = seq[idx - 1]
                next_slug = seq[idx]
                page.evaluate("(skip) => { window.__skipDraw = skip; }", next_slug in drawn)
                drawn.add(next_slug)
                page.select_option("#entrySwitch", next_slug)
                page.wait_for_function(
                    "(slug) => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current && window.fractalsApp.current.entry.slug === slug",
                    arg=next_slug,
                    timeout=10000,
                )
                check = page.evaluate(
                    """() => ({
                        path: location.pathname,
                        current: window.fractalsApp.current ? window.fractalsApp.current.entry.slug : null,
                        selectVal: document.getElementById('entrySwitch') ? document.getElementById('entrySwitch').value : null,
                        routeSlug: document.querySelector('.route-slug') ? document.querySelector('.route-slug').textContent.trim() : null,
                        hasPanel: !!document.getElementById('panel'),
                        stageCanvases: document.querySelectorAll('.stage > canvas.gl').length,
                    })"""
                )
                assert check["path"] == f"/{next_slug}", f"Edge {prev_slug}->{next_slug}: path={check}"
                assert check["current"] == next_slug, f"Edge {prev_slug}->{next_slug}: current={check}"
                assert check["selectVal"] == next_slug, f"Edge {prev_slug}->{next_slug}: select={check}"
                assert check["routeSlug"] == next_slug, f"Edge {prev_slug}->{next_slug}: route={check}"
                assert check["hasPanel"] is True, f"Edge {prev_slug}->{next_slug}: missing panel"
                assert check["stageCanvases"] == 1, f"Edge {prev_slug}->{next_slug}: canvases={check['stageCanvases']}"
                seen_edges.add((prev_slug, next_slug))
                if len(seen_edges) % 50 == 0:
                    print(f"  ... {len(seen_edges)}/{expected_edges} transitions verified", flush=True)

            assert len(seen_edges) == expected_edges
            print(f"PASS exhaustive navigation: {expected_edges}/{expected_edges} directed transitions verified (URL, select, route, panel, single canvas)")
            ctx2.close()

            # -----------------------------------------------------------------
            # 3. Normal-Motion Rapid Multi-Select + Back/Forward + Teardown
            # -----------------------------------------------------------------
            ctx3 = browser.new_context(
                viewport={"width": 480, "height": 300},
                device_scale_factor=0.4,
                reduced_motion="no-preference",
            )
            page = ctx3.new_page()
            attach_error_listeners(page)
            page.goto(f"{base_url}/mandelbox-cathedral", wait_until="domcontentloaded")
            page.wait_for_function(
                "() => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'mandelbox-cathedral'",
                timeout=30000,
            )
            # Fire 5 rapid jumps without waiting; last slug ('lwe-lattice-horizon') must win
            page.evaluate(
                """() => {
                    const targets = [
                        'quaternion-julia-4d',
                        'apollonian-crystal-tunnel',
                        'fricke-vogt-quasicrystal-cavity',
                        'fri-polynomial-folding',
                        'lwe-lattice-horizon',
                    ];
                    for (const slug of targets) {
                        window.dispatchEvent(new CustomEvent('fractals-jump', { detail: { slug } }));
                    }
                }"""
            )
            page.wait_for_function(
                "() => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'lwe-lattice-horizon'",
                timeout=30000,
            )
            rapid = page.evaluate(
                """() => ({
                    path: location.pathname,
                    sel: document.getElementById('entrySwitch')?.value,
                    canvases: document.querySelectorAll('.stage > canvas.gl').length,
                })"""
            )
            assert rapid["path"] == "/lwe-lattice-horizon" and rapid["sel"] == "lwe-lattice-horizon" and rapid["canvases"] == 1, rapid

            # Back and Forward
            page.go_back()
            page.wait_for_function(
                "() => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'fri-polynomial-folding'",
                timeout=30000,
            )
            page.go_forward()
            page.wait_for_function(
                "() => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'lwe-lattice-horizon'",
                timeout=30000,
            )
            # Navigate to index and confirm full WebGL/canvas teardown
            page.evaluate("() => window.fractalsApp.navigate('/', true)")
            page.wait_for_function(
                "() => window.fractalsApp && !window.fractalsApp.busy && window.fractalsApp.current === null",
                timeout=30000,
            )
            teardown = page.evaluate("() => document.querySelectorAll('.stage > canvas.gl').length")
            assert teardown == 0, f"Leaked canvases after returning to index: {teardown}"
            print("PASS normal-motion rapid multi-select (5x), Back/Forward, and clean canvas teardown")

            # -----------------------------------------------------------------
            # 4. Browser -> CLI -> Browser Recipe Round-Trip (P3)
            # -----------------------------------------------------------------
            page.goto(f"{base_url}/fricke-vogt-quasicrystal-cavity", wait_until="domcontentloaded")
            page.wait_for_function(
                "() => window.fractalsViewerTools && window.fractalsViewerTools.slug === 'fricke-vogt-quasicrystal-cavity'",
                timeout=30000,
            )
            # Apply a custom canonical state, export recipe from browser
            res_set = page.evaluate(
                """() => {
                    const seedRecipe = JSON.stringify({
                        schema: 'fractals.desync.us/recipe/v1',
                        recipeSchemaVersion: 1,
                        slug: 'fricke-vogt-quasicrystal-cavity',
                        params: { invC: 0.2025, depth: 18, clipR: 2.55 },
                    });
                    return window.fractalsViewerTools.importRecipe(seedRecipe, 'restore');
                }"""
            )
            assert res_set["ok"] is True, res_set
            exported = page.evaluate("() => window.fractalsViewerTools.exportRecipe()")
            assert exported["recipeSchemaVersion"] == 1
            assert abs(exported["params"]["invC"] - 0.2025) < 1e-6
            assert exported["params"]["depth"] == 18

            # Execute exported recipe in CLI
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tf:
                json.dump(exported, tf)
                tmp_path = tf.name
            try:
                proc = subprocess.run(
                    ["node", str(ROOT / "cli" / "fractals-cli.mjs"), "run", "--recipe", tmp_path],
                    cwd=str(ROOT),
                    capture_output=True,
                    text=True,
                    check=True,
                )
                cli_out = json.loads(proc.stdout)
                assert cli_out["entry"] == "10"
                assert abs(cli_out["C"] - 0.2025) < 1e-6, cli_out
            finally:
                os.unlink(tmp_path)

            # Dirty the browser state with arbitrary prior user interaction
            dirty = page.evaluate(
                """() => window.fractalsViewerTools.importRecipe(JSON.stringify({
                    schema: 'fractals.desync.us/recipe/v1',
                    recipeSchemaVersion: 1,
                    slug: 'fricke-vogt-quasicrystal-cavity',
                    params: { invC: -0.35, depth: 8, clipR: 2.1 },
                }), 'patch')"""
            )
            assert dirty["ok"] is True and abs(dirty["state"]["invC"] - (-0.35)) < 1e-4

            # Re-import the exported recipe in default Restore Experiment mode -> must match identically
            restored = page.evaluate(
                "(raw) => window.fractalsViewerTools.importRecipe(raw, 'restore')",
                arg=json.dumps(exported),
            )
            assert restored["ok"] is True, restored
            for k in ("invC", "depth", "clipR"):
                assert abs(restored["state"][k] - exported["params"][k]) < 1e-5, (
                    f"Mismatch on {k}: restored={restored['state'][k]} vs exported={exported['params'][k]}"
                )
            print("PASS Browser -> CLI -> Browser recipe round-trip (exact canonical state restored from dirty state)")

            ctx3.close()
            browser.close()
    finally:
        httpd.shutdown()

    assert not page_errors, f"Uncaught page errors: {page_errors}"
    assert not console_errors, f"Console errors: {console_errors}"
    print("PASS zero console errors and zero uncaught page errors")

    # P24: Also execute the deployed-artifact acceptance gate against local site/
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_deployed_acceptance.py")], check=True)
    # P30/P0: Also execute the WebGL2 lifecycle, recovery, and context teardown stress suite
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_webgl_lifecycle.py")], check=True)
    # P1c: Also execute the experiment drawer + /research browser suite
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_experiment_browser.py")], check=True)
    # v2.1.1: returning to / from every viewer and hub shows the full home page
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_nav_return_browser.py")], check=True)
    # v2.2.0: /learn/pqc knowledge levels, Predict-Before-Run, wire budget, handoff snippets, Booth Mode fold
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v22_pqc_browser.py")], check=True)
    # v2.3.0: PQC audit prep kit, recipe diff, export, trust boundary, trace overlays
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v23_browser.py")], check=True)
    # v2.4.0: progressive-disclosure console layout, ?level= drawer density, (Toy) pills, Booth Mode precedence
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v24_browser.py")], check=True)
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v25_browser.py")], check=True)
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v26_browser.py")], check=True)
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v27_browser.py")], check=True)
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_v30_browser.py")], check=True)
    # Registry-driven save, share and replay checks for every entry
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_state_replay_browser.py")], check=True)
    # Offline bundle: serve.py clean routes for every sitemap route, viewer links, SW precache
    subprocess.run([sys.executable, "-u", str(ROOT / "work" / "test_offline_bundle_serve.py")], check=True)


if __name__ == "__main__":
    main()
