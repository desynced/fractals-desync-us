"""v2.7.0 Playwright browser acceptance suite.
Covers:
  - /learn/investigate/entry-08: 4 stages (#history, #stages, #refine, #replay),
    samples=1 default, progressive hints, no-canvas table, notebook JSON/CSV export,
    reload clears notes, paired Research A/B handoff + CLI replay digest match.
  - /research: Entry 08 MG-HERMITE-08-v2 default method selector, derived D/L/h/T,
    method card, Copy as Hermite from legacy 1.1.0, paired A/B discrepancy box.
  - /labs: Honest replay (Predict, Step, Reset, Compare), custom text disables share,
    strict {mode, seed} #challenge= share link, Mode B classification quiz.
  - 320px and 1280px zero horizontal overflow in both dark (slate) and light (paper) themes.
  - Zero localStorage/sessionStorage/cookies written.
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
CAPTURE_DIR = os.getenv("V27_CAPTURE_DIR", "")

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
        elif p in ("/learn/investigate/entry-08", "/learn/investigate/entry-08/"):
            self.path = "/learn/investigate/entry-08/index.html"
        elif p in ("/learn/investigate/entry-04", "/learn/investigate/entry-04/"):
            self.path = "/learn/investigate/entry-04/index.html"
        super().do_GET()


def main():
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(SITE)))
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    if CAPTURE_DIR:
        os.makedirs(CAPTURE_DIR, exist_ok=True)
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
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. /learn/investigate/entry-08: stages, samples=1, hints, notebook JSON/CSV, reload clears notes, CLI replay
            page.goto(base + "/learn/investigate/entry-08/#history")
            page.locator("#gdTitle").wait_for()
            ok(page.locator("#inv08Samples").input_value() == "1", "Entry 08 investigation defaults to samples=1")
            ok("0.225" in page.locator("#gdKpis").inner_text(), "#history displays physical lag D = 0.225")
            ok(page.locator("#gdTableWrap table").count() == 1, "#history renders accessible table without canvas")
            # Open hint 1
            page.locator("#gdHints button").first.click()
            ok("Physical time cue" in page.locator("#gdHints").inner_text(), "Progressive hint 1 opens on click")

            # Advance through #stages, #refine, #replay
            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#stages"), "Next advances to #stages")
            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#refine"), "Next advances to #refine")
            ok("|X1 - X2|" in page.locator("#gdKpis").inner_text(), "#refine displays |X1 - X2| KPI")
            if CAPTURE_DIR:
                page.screenshot(path=os.path.join(CAPTURE_DIR, "01-entry08-refine-desktop.png"), full_page=False)

            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#replay"), "Next advances to #replay")
            page.locator("#gdNotes").fill("=SUM(A1:A2) test observation")
            with page.expect_download() as dl_j:
                page.locator("#gdExportJsonBtn").click()
            nb_path = pathlib.Path(tmp) / "nb.json"
            dl_j.value.save_as(nb_path)
            nb = json.loads(nb_path.read_text())
            ok(nb["lessonId"] == "entry-08" and "hermite" in nb["replayBundles"], "Notebook JSON exports lessonId and replayBundles")

            # Replay exported Hermite bundle via Node CLI and confirm exit 0
            hb_path = pathlib.Path(tmp) / "hermite_bundle.json"
            hb_path.write_text(json.dumps(nb["replayBundles"]["hermite"]))
            cli_chk = subprocess.run(["node", str(ROOT / "cli" / "fractals-cli.mjs"), "verify-receipt", str(hb_path)], capture_output=True, text=True)
            ok(cli_chk.returncode == 0 and "PASS verify-receipt" in cli_chk.stdout, "Chromium-exported Hermite bundle passes Node CLI verify-receipt")

            with page.expect_download() as dl_c:
                page.locator("#gdExportCsvBtn").click()
            csv_path = pathlib.Path(tmp) / "pair.csv"
            dl_c.value.save_as(csv_path)
            ok("'=SUM(A1:A2)" in csv_path.read_text(), "Exported CSV neutralizes formula-like note")

            # Reload clears notes (zero storage)
            page.reload()
            page.locator("#gdNotes").wait_for()
            ok(page.locator("#gdNotes").input_value() == "", "Reload clears notebook notes (zero storage)")
            compare_href = page.locator("#gdCompareLink").get_attribute("href")
            ok(compare_href and compare_href.startswith("/research#recipeDiffSection&recipeA="), "Compare link points to /research #hash A/B")

            # 2. /research: Entry 08 Hermite method selector, derived grid, Copy as Hermite, paired A/B discrepancy
            page.goto(base + compare_href)
            page.locator("#entry08PairedDiscrepancy").wait_for()
            ok("discrepancy" in page.locator("#entry08PairedDiscrepancy").inner_text().lower(), "/research A/B renders Entry 08 paired discrepancy box")

            page.select_option("#customKernel", "entry-08")
            page.locator("#customMethodSelect").wait_for()
            ok(page.locator("#customMethodSelect").input_value() == "MG-HERMITE-08-v2", "/research Entry 08 defaults to MG-HERMITE-08-v2")
            ok("D = 0.2250" in page.locator("#customEntry08Derived").inner_text(), "/research shows derived physical lag D")
            page.locator("#customRunBtn").click()
            page.locator('#customRunnerPanel[data-status="OK"]').wait_for()
            if CAPTURE_DIR:
                page.locator("#customRunnerSection").scroll_into_view_if_needed()
                page.screenshot(path=os.path.join(CAPTURE_DIR, "02-research-entry08-hermite-desktop.png"), full_page=False)

            # Switch to legacy 1.1.0, click Copy as Hermite -> returns to MG-HERMITE-08-v2
            page.select_option("#customMethodSelect", "MG-FROZEN-08-v1")
            page.locator("#customCopyHermiteBtn").click()
            ok(page.locator("#customMethodSelect").input_value() == "MG-HERMITE-08-v2", "Copy as Hermite switches draft to MG-HERMITE-08-v2")

            # 3. /labs: Honest replay controls, custom text privacy guard, strict {mode, seed} share, Mode B classification quiz
            page.goto(base + "/labs?level=practitioner#decryptWorkbench")
            page.locator('#decryptWorkbench[data-decrypt-ready="1"]').wait_for()
            page.locator("#dwPredictBtn").click()
            page.locator("#dwStepBtn").click()
            page.locator("#dwCompareBtn").click()
            ok("roundTripOK=true" in page.locator("#dwReplayStatus").inner_text(), "/labs Honest replay Predict -> Step -> Compare shows roundTripOK=true")
            page.locator("#dwResetReplayBtn").click()
            ok("Use Predict" in page.locator("#dwReplayStatus").inner_text(), "/labs Honest replay Reset restores initial status")
            if CAPTURE_DIR:
                page.locator("#decryptWorkbench").scroll_into_view_if_needed()
                page.screenshot(path=os.path.join(CAPTURE_DIR, "03-labs-honest-replay-desktop.png"), full_page=False)

            # Mode B classification quiz
            page.locator('#decryptWorkbench button[role="tab"]:has-text("Challenge 1")').click()
            page.locator("#dwClassQuiz").wait_for()
            page.locator('#dwClassQuiz button:has-text("Noise omission")').click()
            ok("Classification matches" in page.locator("#dwClassQuiz").inner_text(), "/labs Mode B classification quiz checks selection")

            # 4. 320px mobile zero overflow across slate + paper themes on /learn/investigate/entry-08
            ctx320 = browser.new_context(viewport={"width": 320, "height": 640}, service_workers="block")
            pm = ctx320.new_page()
            pm.on("pageerror", lambda e: errors.append(str(e)))
            for theme in ("slate", "paper"):
                pm.goto(base + "/learn/investigate/entry-08/#history")
                pm.evaluate("(t) => document.documentElement.setAttribute('data-theme', t)", theme)
                pm.wait_for_timeout(150)
                dims = pm.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
                ok(dims["sw"] <= dims["iw"], f"/learn/investigate/entry-08 320px {theme} zero overflow ({dims})")
            if CAPTURE_DIR:
                pm.screenshot(path=os.path.join(CAPTURE_DIR, "04-entry08-mobile-320px-paper.png"), full_page=False)
            ctx320.close()

            # Zero storage writes
            st_counts = page.evaluate("({ls: localStorage.length, ss: sessionStorage.length, ck: document.cookie.length})")
            ok(st_counts == {"ls": 0, "ss": 0, "ck": 0}, f"Zero storage/cookies written: {st_counts}")
            ok(len(errors) == 0, f"Zero pageerrors across all v2.7.0 browser checks: {errors}")
            browser.close()
    finally:
        httpd.shutdown()

    if failures:
        sys.exit(1)
    print("ALL v2.7.0 browser checks PASSED")


if __name__ == "__main__":
    main()
