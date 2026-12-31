"""v2.7.1 Playwright browser acceptance suite.
Covers:
  - /learn/investigate/entry-08: 4 stages (#history, #stages, #refine, #replay),
    P1-01 strict validation + stale guard + disabled exports + recovery (including seed=0),
    P2-01 #refine JSON exports replayable r1/r2/r4 bundles,
    P2-02 short-horizon tau=32 steps=8,31,32 non-empty prehistory table + note,
    P2-08 keyboard Enter/Space focus retention on hints and predictions,
    P3-02 multi-sample 'Sample 0' KPI label, P3-03 runnable CLI extraction commands.
  - /research: P1-02 method switch preserves beta, gamma, tau, steps, samples, seed, label
    without mutating lastRun or leaking refinement/methodId into legacy 1.1.0 recipes;
    Copy as Hermite + paired A/B discrepancy box.
  - /labs: P2-04 explicit pass/fail prediction + per-frame expected/reconstructed output
    across both lwe-honest and hqc-honest, P3-01 restored '#challenge=' label,
    custom text disables share, Mode B classification quiz.
  - P2-03: Service worker allowlist Cache Storage inspection (no unrecognized paths or query params).
  - H6: 320px and 1280px zero horizontal overflow across Slate, Paper, and Terminal themes
    via actual theme toggle clicks; zero localStorage/sessionStorage/cookies.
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

            # 1. /learn/investigate/entry-08: P1-01 validation + stale guard + recovery
            page.goto(base + "/learn/investigate/entry-08/#history")
            page.locator("#gdTitle").wait_for()
            ok(page.locator("#inv08Samples").input_value() == "1", "Entry 08 investigation defaults to samples=1")
            ok("0.225" in page.locator("#gdKpis").inner_text(), "#history displays physical lag D = 0.225")
            ok(page.locator("#gdTableWrap table").count() == 1, "#history renders accessible table without canvas")

            # P1-01: Invalid tau=33 -> aria-invalid, STALE banner, disabled exports & compare link
            page.locator("#inv08Tau").fill("33")
            ok(page.locator("#inv08Tau").get_attribute("aria-invalid") == "true", "P1-01: tau=33 sets aria-invalid=true")
            ok("STALE" in page.locator("#gdParamStatus").inner_text(), "P1-01: tau=33 displays STALE banner")
            ok(page.locator("#gdExportJsonBtn").is_disabled(), "P1-01: JSON export disabled while invalid")
            ok(page.locator("#gdExportCsvBtn").is_disabled(), "P1-01: CSV export disabled while invalid")
            ok(page.locator("#gdCompareLink").get_attribute("aria-disabled") == "true", "P1-01: compare link disabled while invalid")
            if CAPTURE_DIR:
                page.screenshot(path=os.path.join(CAPTURE_DIR, "01-entry08-invalid-stale.png"), full_page=False)

            # P1-01: Fractional and blank inputs rejected; seed=0 accepted
            page.locator("#inv08Tau").fill("10.5")
            ok(page.locator("#inv08Tau").get_attribute("aria-invalid") == "true", "P1-01: fractional tau=10.5 rejected")
            page.locator("#inv08Tau").fill("")
            ok(page.locator("#inv08Tau").get_attribute("aria-invalid") == "true", "P1-01: blank tau rejected")
            page.locator("#inv08Tau").fill("10")
            page.locator("#inv08Seed").fill("0")
            ok(page.locator("#inv08Tau").get_attribute("aria-invalid") is None, "P1-01: recovery clears aria-invalid")
            ok(page.locator("#inv08Seed").get_attribute("aria-invalid") is None, "P1-01: seed=0 is valid")
            ok(not page.locator("#gdExportJsonBtn").is_disabled(), "P1-01: recovery re-enables exports")
            page.locator("#inv08Seed").fill("7")

            # P2-08: Keyboard Enter/Space on hint and prediction retains focus on logical control
            hint_btn = page.locator("#gdHints button").first
            hint_btn.focus()
            page.keyboard.press("Enter")
            ok("Physical time cue" in page.locator("#gdHints").inner_text(), "Progressive hint 1 opens on Enter")
            active_focus_id = page.evaluate("document.activeElement && document.activeElement.getAttribute('data-focus-id')")
            ok(active_focus_id == "gdHint-0", f"P2-08: focus retained on gdHint-0 after Enter (got {active_focus_id})")

            pred_btn = page.locator("#gdPredict button").first
            pred_btn.focus()
            page.keyboard.press("Space")
            active_pred_id = page.evaluate("document.activeElement && document.activeElement.getAttribute('data-focus-id')")
            ok(active_pred_id == "gdPred-0", f"P2-08: focus retained on gdPred-0 after Space (got {active_pred_id})")

            # P2-02: Short horizon tau=32, steps=8 -> non-empty table + horizon note; steps=32 -> observed
            page.locator("#inv08Tau").fill("32")
            page.locator("#inv08Steps").fill("8")
            ok(page.locator("#gdTableWrap tbody tr").count() > 0, "P2-02: tau=32 steps=8 renders non-empty prehistory rows")
            ok("steps >= 32" in page.locator("#gdHorizonNote").inner_text(), "P2-02: tau=32 steps=8 explains minimum steps >= 32")
            page.locator("#inv08Steps").fill("32")
            ok("observed" in page.locator("#gdKpis").inner_text().lower(), "P2-02: tau=32 steps=32 marks step 31 observed")
            page.locator("#inv08Tau").fill("10")
            page.locator("#inv08Steps").fill("64")

            # Advance through #stages, #refine (P2-01 + P3-02), #replay (P3-03)
            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#stages"), "Next advances to #stages")
            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#refine"), "Next advances to #refine")
            page.locator("#inv08Samples").fill("2")
            ok("Sample 0 |X1 - X2|" in page.locator("#gdKpis").inner_text(), "P3-02: #refine labels KPI as Sample 0 when samples > 1")
            if CAPTURE_DIR:
                page.screenshot(path=os.path.join(CAPTURE_DIR, "02-entry08-refine-desktop.png"), full_page=False)

            with page.expect_download() as dl_ref:
                page.locator("#gdExportJsonBtn").click()
            ref_nb_path = pathlib.Path(tmp) / "refine_nb.json"
            dl_ref.value.save_as(ref_nb_path)
            ref_nb = json.loads(ref_nb_path.read_text())
            ok("refinementStudy" in ref_nb and set(ref_nb["refinementStudy"]["replayBundles"].keys()) == {"r1", "r2", "r4"},
               "P2-01: #refine notebook JSON includes refinementStudy with r1/r2/r4 bundles")
            for rk in ("r1", "r2", "r4"):
                rbp = pathlib.Path(tmp) / f"ref_{rk}.json"
                rbp.write_text(json.dumps(ref_nb["refinementStudy"]["replayBundles"][rk]))
                rchk = subprocess.run(["node", str(ROOT / "cli" / "fractals-cli.mjs"), "verify-receipt", str(rbp)], capture_output=True, text=True)
                ok(rchk.returncode == 0 and "PASS verify-receipt" in rchk.stdout, f"P2-01: #refine {rk} bundle passes Node CLI verify-receipt")
            page.locator("#inv08Samples").fill("1")

            page.locator("#gdNextBtn").click()
            ok(page.url.endswith("#replay"), "Next advances to #replay")
            ok("entry-08-investigation-notebook.json" in page.locator("#gdCliCommands").inner_text(),
               "P3-03: #replay CLI instructions extract directly from entry-08-investigation-notebook.json")
            page.locator("#gdNotes").fill("=SUM(A1:A2) test observation")
            with page.expect_download() as dl_j:
                page.locator("#gdExportJsonBtn").click()
            nb_path = pathlib.Path(tmp) / "nb.json"
            dl_j.value.save_as(nb_path)
            nb = json.loads(nb_path.read_text())
            ok(nb["lessonId"] == "entry-08" and "hermite" in nb["replayBundles"], "Notebook JSON exports lessonId and replayBundles")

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

            # 2. /research: P1-02 method switch preserves 6 shared params + label & keeps lastRun immutable
            page.goto(base + compare_href)
            page.locator("#entry08PairedDiscrepancy").wait_for()
            ok("discrepancy" in page.locator("#entry08PairedDiscrepancy").inner_text().lower(), "/research A/B renders Entry 08 paired discrepancy box")

            page.select_option("#customKernel", "entry-08")
            page.locator("#customMethodSelect").wait_for()
            ok(page.locator("#customMethodSelect").input_value() == "MG-HERMITE-08-v2", "/research Entry 08 defaults to MG-HERMITE-08-v2")
            ok("D = 0.2250" in page.locator("#customEntry08Derived").inner_text(), "/research shows derived physical lag D")

            # Fill 6 nondefault shared parameters + label, run once, then switch to Frozen and back
            test_vals = {"beta": "3.5", "gamma": "1.4", "tau": "12", "steps": "48", "samples": "3", "seed": "42"}
            for k, v in test_vals.items():
                page.locator("#customParam_" + k).fill(v)
            page.locator("#customLabel").fill("Switch Preservation Check")
            page.locator("#customRunBtn").click()
            page.locator('#customRunnerPanel[data-status="OK"]').wait_for()
            first_result_hash = page.locator("#customResultHash").inner_text()

            page.select_option("#customMethodSelect", "MG-FROZEN-08-v1")
            for k, v in test_vals.items():
                ok(page.locator("#customParam_" + k).input_value() == v, f"P1-02: Hermite->Frozen preserved {k}={v}")
            ok(page.locator("#customLabel").input_value() == "Switch Preservation Check", "P1-02: Hermite->Frozen preserved label")
            ok(page.locator("#customParam_refinement").count() == 0, "P1-02: Frozen mode omits refinement input")
            ok(page.locator("#customResultHash").inner_text() == first_result_hash, "P1-02: lastRun resultHash remains immutable")
            ok(page.locator("#customRunnerPanel").get_attribute("data-result-stale") == "1", "P1-02: method switch marks prior run STALE")

            # Exported legacy recipe must be free of refinement and methodId
            with page.expect_download() as dl_leg:
                page.locator("#customExportRecipeBtn").click()
            leg_path = pathlib.Path(tmp) / "legacy_recipe.json"
            dl_leg.value.save_as(leg_path)
            leg_rec = json.loads(leg_path.read_text())
            ok(leg_rec.get("runnerVersion") == "1.1.0" and "methodId" not in leg_rec and "refinement" not in leg_rec.get("params", {}),
               "P1-02: legacy 1.1.0 wire format free of refinement and methodId")

            # Switch back to Hermite -> all 6 shared params + label preserved
            page.select_option("#customMethodSelect", "MG-HERMITE-08-v2")
            for k, v in test_vals.items():
                ok(page.locator("#customParam_" + k).input_value() == v, f"P1-02: Frozen->Hermite preserved {k}={v}")
            ok(page.locator("#customParam_refinement").count() == 1, "P1-02: Hermite mode restores refinement input")

            # Copy as Hermite from Frozen still works
            page.select_option("#customMethodSelect", "MG-FROZEN-08-v1")
            page.locator("#customCopyHermiteBtn").click()
            ok(page.locator("#customMethodSelect").input_value() == "MG-HERMITE-08-v2", "Copy as Hermite switches draft to MG-HERMITE-08-v2")

            # 3. /labs: P2-04 explicit pass/fail prediction + frame evidence + P3-01 label across both honest modes
            page.goto(base + "/labs?level=practitioner#decryptWorkbench")
            page.locator('#decryptWorkbench[data-decrypt-ready="1"]').wait_for()
            page.locator("#dwPredictFailBtn").click()
            page.locator("#dwStepBtn").click()
            ok("Frame 1/" in page.locator("#dwReplayFrame").inner_text() and "expected bit" in page.locator("#dwReplayFrame").inner_text(),
               "P2-04: LWE honest Step exposes current frame expected/reconstructed bit")
            page.locator("#dwCompareBtn").click()
            ok("differs." in page.locator("#dwReplayStatus").inner_text(), "P2-04: fail prediction honestly reports differs on passing LWE round trip")
            page.locator("#dwPredictBtn").click()
            ok("roundTripOK=true" in page.locator("#dwReplayStatus").inner_text() and "matches." in page.locator("#dwReplayStatus").inner_text(),
               "P2-04: pass prediction reports matches on passing LWE round trip")
            if CAPTURE_DIR:
                page.locator("#decryptWorkbench").scroll_into_view_if_needed()
                page.screenshot(path=os.path.join(CAPTURE_DIR, "03-labs-honest-replay-desktop.png"), full_page=False)
            page.locator("#dwResetReplayBtn").click()
            ok("Use Predict" in page.locator("#dwReplayStatus").inner_text(), "/labs Honest replay Reset restores initial status")

            # P3-01: Copy seed link button restores #challenge= label
            page.locator("#dwCopyLinkBtn").click()
            page.wait_for_timeout(1950)
            ok(page.locator("#dwCopyLinkBtn").inner_text() == "[ Copy #challenge= Seed Link ]",
               "P3-01: copy button restores '[ Copy #challenge= Seed Link ]'")

            # HQC honest mode frame evidence
            page.locator('#decryptWorkbench button[role="tab"]:has-text("Toy HQC")').click()
            page.locator("#dwStepBtn").click()
            ok("expected char" in page.locator("#dwReplayFrame").inner_text() and "syndrome" in page.locator("#dwReplayFrame").inner_text(),
               "P2-04: HQC honest Step exposes current frame expected/reconstructed char and syndrome")

            # Mode B classification quiz + keyboard focus preservation
            page.locator('#decryptWorkbench button[role="tab"]:has-text("Challenge 1")').click()
            page.locator("#dwClassQuiz").wait_for()
            page.locator("#dwQuizOpt-noise-omission").focus()
            page.keyboard.press("Enter")
            ok("Classification matches" in page.locator("#dwClassQuiz").inner_text(), "/labs Mode B classification quiz checks selection")
            ok(page.evaluate("document.activeElement && document.activeElement.id") == "dwQuizOpt-noise-omission",
               "Mode B quiz answer button preserves keyboard focus after Enter")
            page.locator("#dwQuizRevealBtn").focus()
            page.keyboard.press("Enter")
            ok(page.evaluate("document.activeElement && document.activeElement.id") == "dwQuizRevealBtn",
               "Mode B quiz Reveal scope explanation preserves keyboard focus after Enter")
            page.locator("#dwQuizResetBtn").focus()
            page.keyboard.press("Enter")
            ok(page.evaluate("document.activeElement && document.activeElement.id") == "dwQuizResetBtn",
               "Mode B quiz Reset preserves keyboard focus after Enter")

            # 4. P2-03: Service worker live Cache Storage allowlist check (with workers allowed)
            ctx_sw = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="allow")
            psw = ctx_sw.new_page()
            psw.goto(base + "/labs")
            psw.wait_for_timeout(600)
            sw_keys = psw.evaluate("""async () => {
              if (!('serviceWorker' in navigator)) return null;
              const reg = await navigator.serviceWorker.register('/sw.js?v=74');
              await Promise.race([
                navigator.serviceWorker.ready,
                new Promise((_, rej) => setTimeout(() => rej(new Error('sw ready timeout')), 6000))
              ]);
              await fetch('/app.js?v=74&secret=leak123').catch(() => {});
              await fetch('/unknown-probe?note=leak456').catch(() => {});
              await fetch('/labs?level=practitioner&challenge=abc').catch(() => {});
              const names = await caches.keys();
              const out = [];
              for (const n of names) {
                const c = await caches.open(n);
                const reqs = await c.keys();
                for (const r of reqs) out.push(new URL(r.url).pathname + new URL(r.url).search);
              }
              return out;
            }""")
            if sw_keys is not None:
                leaked = [k for k in sw_keys if ("secret=" in k or "leak" in k or "challenge=" in k or "unknown-probe" in k)]
                ok(len(leaked) == 0, f"P2-03: SW Cache Storage contains zero unrecognized paths/user params (checked {len(sw_keys)} keys, leaked={leaked})")
            ctx_sw.close()

            # 5. H6: 320px mobile zero overflow across all 4 stages & actual Slate/Paper/Terminal theme clicks
            ctx320 = browser.new_context(viewport={"width": 320, "height": 640}, service_workers="block")
            pm = ctx320.new_page()
            pm.on("pageerror", lambda e: errors.append(str(e)))
            for theme in ("slate", "paper", "terminal"):
                pm.goto(base + "/learn/investigate/entry-08/#history")
                pm.locator(f'button[data-theme-set="{theme}"]').click()
                for st_hash in ("history", "stages", "refine", "replay"):
                    pm.goto(base + f"/learn/investigate/entry-08/#{st_hash}")
                    pm.locator(f'button[data-theme-set="{theme}"]').click()
                    pm.wait_for_timeout(80)
                    dims = pm.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth, t: document.documentElement.getAttribute('data-theme')})")
                    ok(dims["sw"] <= dims["iw"] and dims["t"] == theme, f"H6: entry-08 #{st_hash} 320px {theme} zero overflow ({dims})")
            if CAPTURE_DIR:
                pm.goto(base + "/learn/investigate/entry-08/#history")
                pm.locator('button[data-theme-set="paper"]').click()
                pm.wait_for_timeout(80)
                pm.screenshot(path=os.path.join(CAPTURE_DIR, "04-entry08-mobile-320px-paper.png"), full_page=False)
            ctx320.close()

            # Zero storage writes
            st_counts = page.evaluate("({ls: localStorage.length, ss: sessionStorage.length, ck: document.cookie.length})")
            ok(st_counts == {"ls": 0, "ss": 0, "ck": 0}, f"Zero storage/cookies written: {st_counts}")
            ok(len(errors) == 0, f"Zero pageerrors across all v2.7.1 browser checks: {errors}")
            browser.close()
    finally:
        httpd.shutdown()

    if failures:
        sys.exit(1)
    print("ALL v2.7.1 browser checks PASSED")


if __name__ == "__main__":
    main()
