#!/usr/bin/env python3
"""Playwright regression stress test for WebGL2 context teardown & recovery (P30).

Covers the full cross-page WebGL2 lifecycle sequence:
  1. Repeated /verify GPU runs (2x [ verify my gpu ] + [ RUN ALL ])
  2. /benchmarks Quick + Scientific preset runs
  3. Navigate to Entry 07 (/lwe-lattice-horizon)
  4. Switch across heavy 3D viewers (03, 04, 05, 07, 10)
  5. Open and exit Snapshot A / Live B Compare Mode
  6. Synthetic WEBGL_lose_context (loseContext -> restoreContext) recovery

Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import argparse
import functools
import os
import http.server
import socketserver
import sys
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        clean = self.path.split("?", 1)[0]
        if clean != "/" and not clean.endswith(".html") and "." not in clean.rsplit("/", 1)[-1]:
            candidate = SITE / (clean.lstrip("/") + ".html")
            if candidate.is_file():
                qs = ("?" + self.path.split("?", 1)[1]) if "?" in self.path else ""
                self.path = clean + ".html" + qs
        return super().do_GET()


def start_local_server():
    handler = functools.partial(QuietHandler, directory=str(SITE))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, f"http://127.0.0.1:{port}"


def check_active_viewer_gl(page, label):
    info = page.evaluate("""() => {
        const app = window.fractalsApp;
        const cur = app && app.current;
        const canvas = cur && cur.instance && cur.instance.canvas;
        if (!canvas) return { ok: false, reason: "no canvas" };
        const gl = canvas.getContext("webgl2");
        if (!gl) return { ok: false, reason: "no webgl2 context" };
        const lost = gl.isContextLost();
        return {
            ok: !lost && canvas.width > 0 && canvas.height > 0,
            lost,
            width: canvas.width,
            height: canvas.height,
            slug: cur.entry && cur.entry.slug,
            glLostAttr: (document.getElementById("stage") && document.getElementById("stage").dataset.glLost) || ""
        };
    }""")
    assert info["ok"], f"[{label}] Active viewer WebGL2 check failed: {info}"
    return info


def run_stress(base_url):
    base = base_url.rstrip("/")
    page_errors = []
    console_errors = []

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
        # Desktop layout at a reduced pixel ratio keeps software WebGL2 fast.
        context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=0.3)
        page = context.new_page()
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )

        # 1. Repeated /verify GPU runs (2x GPU verify + 2x RUN ALL including gpu-webgl2-readback)
        print("1/8 /verify repeated GPU differential + readback runs...")
        page.goto(f"{base}/verify", wait_until="load")
        for run_idx in range(2):
            page.click("#runAllBtn")
            page.wait_for_function(
                "() => document.querySelectorAll('#invTable [data-status]').length >= 8 && Array.from(document.querySelectorAll('#invTable [data-status]')).every(el => el.textContent.trim() !== 'idle')",
                timeout=30000,
            )
            page.click("#runGpuVerifyBtn")
            page.wait_for_function(
                "() => window.gpuVerifyReport && window.gpuVerifyReport.overallStatus === 'PASS'",
                timeout=30000,
            )
            rep = page.evaluate("() => window.gpuVerifyReport")
            assert rep["summary"]["passed"] == 5 and rep["summary"]["failed"] == 0, f"Verify run {run_idx + 1} failed: {rep['summary']}"
        print("    PASS 2x /verify RUN ALL + 2x GPU differential (5/5 PASS each)")

        # 2. /benchmarks Quick + Scientific
        print("2/8 /benchmarks Quick + Scientific runs...")
        page.goto(f"{base}/benchmarks", wait_until="load")
        for preset_id, expected_samples in [("quick", 30), ("scientific", 200)]:
            page.select_option("#benchPreset", preset_id)
            page.evaluate("() => { window.benchmarkReport = null; }")
            page.click("#runBenchBtn")
            page.wait_for_function(
                f"() => window.benchmarkReport && window.benchmarkReport.preset === '{preset_id}' && window.benchmarkReport.results && window.benchmarkReport.results.length === 5",
                timeout=120000,
            )
            brep = page.evaluate("() => window.benchmarkReport")
            assert brep["summary"]["gpuPassed"] == 5, f"Benchmark {preset_id} gpuPassed != 5: {brep['summary']}"
            assert brep["results"][0]["sampleCount"] == expected_samples, f"Benchmark {preset_id} sampleCount mismatch"
        print("    PASS /benchmarks Quick (30 passes) + Scientific (200 passes), 5/5 GPU PASS each")

        # 3. Navigate to Entry 07 (/lwe-lattice-horizon)
        print("3/8 Navigate to Entry 07 (/lwe-lattice-horizon)...")
        entry07_url = f"{base}/lwe-lattice-horizon"
        page.goto(entry07_url, wait_until="load")
        page.wait_for_function("() => window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'lwe-lattice-horizon'", timeout=20000)
        page.wait_for_timeout(400)
        info07 = check_active_viewer_gl(page, "Entry 07 initial")
        print(f"    PASS Entry 07 live ({info07['width']}x{info07['height']})")

        # 4. Switch across heavy 3D viewers (03, 04, 05, 07, 10)
        print("4/8 Switch across heavy 3D viewers (03, 04, 05, 07, 10)...")
        heavy_slugs = [
            "mandelbox-cathedral",
            "quaternion-julia-4d",
            "apollonian-crystal-tunnel",
            "lwe-lattice-horizon",
            "fricke-vogt-quasicrystal-cavity",
        ]
        for slug in heavy_slugs:
            page.evaluate(
                "(s) => window.dispatchEvent(new CustomEvent('fractals-jump', { detail: { slug: s } }))",
                slug,
            )
            page.wait_for_function(
                "(s) => window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.entry.slug === s",
                arg=slug,
                timeout=20000,
            )
            page.wait_for_timeout(350)
            info = check_active_viewer_gl(page, f"switch->{slug}")
            assert info["slug"] == slug
        print("    PASS all 5 heavy 3D viewers mounted and rendered cleanly")

        # 5. Open and exit Snapshot A / Live B Compare Mode
        print("5/8 Open and exit Snapshot A / Live B Compare Mode...")
        compare_btn = page.locator("#compareToggleBtn, [data-compare-toggle], button:has-text('Compare')").first
        assert compare_btn.count() > 0, "Compare Mode toggle button not found"
        compare_btn.click()
        page.wait_for_timeout(500)
        compare_active = page.evaluate("() => Boolean(document.querySelector('.compare-overlay, .compare-split, [data-compare-active=\"1\"]') || document.body.classList.contains('in-compare'))")
        assert compare_active, "Compare Mode did not activate"
        compare_btn.click()
        page.wait_for_timeout(400)
        check_active_viewer_gl(page, "after Compare Mode exit")
        print("    PASS Compare Mode opened and exited cleanly")

        # 6. Synthetic WEBGL_lose_context -> restoreContext recovery
        print("6/8 Synthetic WEBGL_lose_context loss + restore recovery...")
        lost_ok = page.evaluate("""() => {
            const cur = window.fractalsApp && window.fractalsApp.current;
            const canvas = cur && cur.instance && cur.instance.canvas;
            if (!canvas) return { ok: false, reason: "no canvas" };
            const gl = canvas.getContext("webgl2");
            if (!gl) return { ok: false, reason: "no gl" };
            const ext = gl.getExtension("WEBGL_lose_context");
            if (!ext) return { ok: false, reason: "no WEBGL_lose_context" };
            window.__testPrevCanvas = canvas;
            window.__testLoseExt = ext;
            ext.loseContext();
            return { ok: true, lostNow: gl.isContextLost() };
        }""")
        assert lost_ok["ok"], f"Failed to trigger synthetic loseContext: {lost_ok}"
        page.wait_for_function(
            "() => document.getElementById('stage') && document.getElementById('stage').dataset.glLost === '1'",
            timeout=10000,
        )
        page.wait_for_timeout(200)
        page.evaluate("() => { if (window.__testLoseExt) window.__testLoseExt.restoreContext(); }")
        page.wait_for_function(
            """() => {
                const st = document.getElementById('stage');
                const cur = window.fractalsApp && window.fractalsApp.current;
                const c = cur && cur.instance && cur.instance.canvas;
                if (!st || !c) return false;
                const gl = c.getContext('webgl2');
                return st.dataset.glLost !== '1' && c !== window.__testPrevCanvas && gl && !gl.isContextLost() && c.width > 0 && c.height > 0;
            }""",
            timeout=15000,
        )
        page.wait_for_timeout(400)
        recovered = check_active_viewer_gl(page, "after synthetic restore")
        print(f"    PASS synthetic context loss + restore recovered cleanly ({recovered['slug']} {recovered['width']}x{recovered['height']})")

        # 7. Mid-benchmark route navigation / abort cleanup -> viewer still renders cleanly
        print("7/8 Mid-benchmark route navigation / abort cleanup...")
        page.goto(f"{base}/benchmarks", wait_until="load")
        page.wait_for_selector("#runBenchBtn")
        page.select_option("#benchPreset", "scientific")
        page.click("#runBenchBtn")
        page.wait_for_timeout(300)
        page.goto(f"{base}/mandelbox-cathedral", wait_until="load")
        page.wait_for_function(
            "() => window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.entry.slug === 'mandelbox-cathedral'",
            timeout=20000,
        )
        page.wait_for_timeout(400)
        info_mid = check_active_viewer_gl(page, "after mid-benchmark navigation")
        print(f"    PASS mid-benchmark navigation torn down cleanly ({info_mid['slug']} {info_mid['width']}x{info_mid['height']})")

        # 8. Repeated Compare Mode (2x) + rapid viewer switches
        print("8/8 Repeated Compare Mode (2x) + rapid viewer switches...")
        for cycle in range(2):
            cbtn = page.locator("#compareToggleBtn, [data-compare-toggle], button:has-text('Compare')").first
            assert cbtn.count() > 0, f"Compare toggle missing on cycle {cycle}"
            cbtn.click()
            page.wait_for_timeout(300)
            cbtn.click()
            page.wait_for_timeout(250)
        for slug in ["quaternion-julia-4d", "lwe-lattice-horizon", "fricke-vogt-quasicrystal-cavity"]:
            page.evaluate(
                "(s) => window.dispatchEvent(new CustomEvent('fractals-jump', { detail: { slug: s } }))",
                slug,
            )
            page.wait_for_function(
                "(s) => window.fractalsApp && window.fractalsApp.current && window.fractalsApp.current.entry.slug === s",
                arg=slug,
                timeout=20000,
            )
            page.wait_for_timeout(150)
        final_info = check_active_viewer_gl(page, "after repeated compare + rapid switch")
        print(f"    PASS repeated Compare Mode + rapid switch clean ({final_info['slug']} {final_info['width']}x{final_info['height']})")

        browser.close()

    assert len(page_errors) == 0, f"Unexpected page errors: {page_errors}"
    assert len(console_errors) == 0, f"Unexpected console errors: {console_errors}"
    print("PASS test_webgl_lifecycle.py: 0 page errors, 0 console errors")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default=None, help="Deployed or local base URL to test")
    args = parser.parse_args()
    httpd = None
    try:
        if args.base_url:
            base_url = args.base_url
        else:
            httpd, base_url = start_local_server()
        run_stress(base_url)
    finally:
        if httpd:
            httpd.shutdown()


if __name__ == "__main__":
    main()
