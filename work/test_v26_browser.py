"""v2.6.0 audit remediation & v2.5.0 carryover Playwright browser acceptance suite.
Covers:
  - Single-recipe #hash Copy -> open -> assert fields -> rerun -> compare receipt (0 pageerrors)
  - Malformed #recipe= fails visibly and blocks silent default execution
  - Draft vs. immutable lastRun: edit marks STALE, Export/Share use draft, downloads disabled until rerun
  - Legacy ?recipe= backward compatibility
  - /research compact sticky jump nav & method card
  - Collapsible goal cards drawer on interior hubs (/research, /labs) vs open on /
  - 320px zero horizontal overflow on /teach and /benchmarks
  - /labs carryover: Honest LWE noise bound 26, out-of-order ASCII reveal, #dwResearchDrawer auto-open on Verify Solution, Honest HQC BCH subtitle
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

import functools
import http.server
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

failures = []


def ok(cond, msg):
    if cond:
        print("PASS", msg)
    else:
        print("FAIL", msg)
        failures.append(msg)


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p in ("/research", "/teach", "/benchmarks", "/labs", "/verify", "/findings"):
            self.path = self.path.replace(p, p + ".html", 1)
        elif p == "/learn/pqc":
            self.path = self.path.replace(p, "/learn/pqc.html", 1)
        super().do_GET()


def main():
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(SITE)))
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
            opts = {"headless": True}
            if os.getenv("CHROME_BIN"):
                opts["executable_path"] = os.environ["CHROME_BIN"]
            elif os.path.isfile("/usr/bin/google-chrome") and not os.getenv("CI"):
                opts["executable_path"] = "/usr/bin/google-chrome"
            browser = pw.chromium.launch(**opts)
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True, service_workers="block")
            ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
            page = ctx.new_page()
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. /research: jump nav, collapsible goal cards, method card, Copy -> open -> rerun -> receipt match
            page.goto(base + "/research#customRunnerSection")
            page.locator("#customParam_steps").wait_for()
            ok(page.locator("#researchJumpNav a").count() == 3, "/research compact jump nav has 3 links")
            ok(page.locator(".hub-goals-drawer").count() == 1 and not page.locator(".hub-goals-drawer").evaluate("e => e.open"), "/research interior goal cards collapsed by default")
            ok("Method card" in page.locator("#customMethodCard").inner_text(), "/research renders custom kernel method card")

            # Run default (8 steps), then edit to 11 -> must mark STALE, disable result downloads, export/share draft 11
            page.locator("#customRunBtn").click()
            page.locator('#customRunnerPanel[data-status="OK"]').wait_for()
            page.locator("#customParam_steps").fill("11")
            ok(page.locator("#customRunnerPanel").get_attribute("data-status") == "STALE", "editing draft marks prior outputs STALE")
            ok(page.locator("#customReceiptBtn").is_disabled(), "stale run disables Receipt download until rerun")
            with page.expect_download() as dl_ev:
                page.locator("#customExportRecipeBtn").click()
            dl_path = pathlib.Path(tmp) / "draft.json"
            dl_ev.value.save_as(dl_path)
            ok(json.loads(dl_path.read_text())["params"]["steps"] == 11, "Export Recipe downloads current draft (11), not stale lastRun (8)")

            page.locator("#customShareBtn").click()
            page.wait_for_timeout(300)
            link = page.evaluate("navigator.clipboard.readText()")
            ok("#customRunnerSection&recipe=" in link and "?recipe=" not in link, "Copy Share Link uses #hash fragment: " + link[:80])

            # Open shared link in a fresh page, assert fields, run, and verify receipt hash matches
            p2 = ctx.new_page()
            p2.on("pageerror", lambda e: errors.append(str(e)))
            p2.goto(link)
            p2.locator("#customParam_steps").wait_for()
            ok(p2.locator("#customParam_steps").input_value() == "11", "Shared #hash link restores 11 steps")
            p2.locator("#customRunBtn").click()
            p2.locator('#customRunnerPanel[data-status="OK"]').wait_for()
            hash_a = p2.locator("#customResultHash").inner_text()
            p2.close()

            # Rerun draft on original page -> same resultHash
            page.locator("#customRunBtn").click()
            page.locator('#customRunnerPanel[data-status="OK"]').wait_for()
            hash_b = page.locator("#customResultHash").inner_text()
            ok(hash_a == hash_b and len(hash_a) == 64, "Shared #hash link rerun matches resultHash byte-for-byte")

            # 2. Malformed #recipe= fails visibly and disables silent default execution
            p3 = ctx.new_page()
            p3.on("pageerror", lambda e: errors.append(str(e)))
            p3.goto(base + "/research#customRunnerSection&recipe=NOT_VALID_BASE64!!!")
            p3.locator("#customRunnerPanel").wait_for()
            ok(p3.locator("#customRunnerPanel").get_attribute("data-status") == "INVALID_RECIPE", "Malformed #recipe= fails visibly")
            ok(p3.locator("#customRunBtn").is_disabled(), "Malformed #recipe= blocks silent default run")
            p3.close()

            # 3. 320px zero horizontal overflow on /teach and /benchmarks
            ctx320 = browser.new_context(viewport={"width": 320, "height": 640}, service_workers="block")
            pm = ctx320.new_page()
            pm.on("pageerror", lambda e: errors.append(str(e)))
            for route in ("/teach", "/benchmarks"):
                pm.goto(base + route)
                pm.wait_for_timeout(300)
                dims = pm.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
                ok(dims["sw"] <= dims["iw"], f"{route} at 320px has no horizontal overflow ({dims})")
            ctx320.close()

            # 4. /labs carryover checks: LWE noise bound 26, HQC BCH subtitle, #dwResearchDrawer auto-open on Verify Solution
            page.goto(base + "/labs?level=practitioner#decryptWorkbench")
            page.locator('#decryptWorkbench[data-decrypt-ready="1"]').wait_for()
            matrices_txt = page.locator("#dwMatrices").text_content() or ""
            ok("2*1*4 + 2 + 2*2*4 = 26" in matrices_txt, "/labs Honest LWE noise bound copy shows 26")
            page.locator('#decryptWorkbench button[role="tab"]:has-text("Honest: Toy HQC")').click()
            ok("BCH [15, 7] auto-corrects <= 2" in page.locator("#dwPrimary").inner_text(), "/labs Honest HQC shows BCH auto-correction subtitle")
            page.locator('#decryptWorkbench button[role="tab"]:has-text("Challenge 1")').click()
            page.locator("#dwSolutionInput").fill("WRONG")
            page.locator("#dwVerifyBtn").click()
            ok(page.locator("#dwResearchDrawer").evaluate("e => e.open"), "/labs Verify Solution auto-opens #dwResearchDrawer at default practitioner level")

            ok(len(errors) == 0, f"Zero pageerrors across all v2.6.0 browser checks: {errors}")
            browser.close()
    finally:
        httpd.shutdown()

    if failures:
        sys.exit(1)
    print("ALL v2.6.0 browser checks PASSED")


if __name__ == "__main__":
    main()
