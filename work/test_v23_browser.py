#!/usr/bin/env python3
"""v2.3.0 browser acceptance for the PQC audit prep kit.

Checks in headless Chromium against local site/:
  - L1 inline recipe link follows the live Lab 1 state; L3 "(in MTU band)" label.
  - /research ?recipeA=&recipeB= side-by-side diff, Delta Recovery, Copy Diff Link,
    invalid recipe rejection, level-aware takeaway, clean-by-default SVG/PNG export
    and the opt-in receipt stamp.
  - /verify Trust-Boundary Card theorem switching and Proved / Outside flags.
  - /learn/pqc trace overlays (Labs 1-3), failure classes table, term cards, and
    Booth Mode canvas above the fold at 360, 768, 1440 px.
  - /labs cheat sheets, Spot the PQC Bug cards and links, boundary vector generator
    determinism and download.
  - Zero page errors and zero console errors.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import functools
import http.server
import json
import os
import socketserver
import subprocess
import sys
import threading

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        full = super().translate_path(clean)
        if not os.path.exists(full) and not clean.endswith("/") and os.path.exists(full + ".html"):
            return full + ".html"
        if os.path.isdir(full) and os.path.exists(os.path.join(full, "index.html")):
            return os.path.join(full, "index.html")
        return full


def recipes():
    code = (
        'import("./site/fractals/research/custom-runner-core.js").then(m=>{'
        'const a=m.encodeRecipeToUrlParam({kernel:"entry-11",params:{errorWeight:1,samples:128}});'
        'const b=m.encodeRecipeToUrlParam({kernel:"entry-11",params:{errorWeight:3,samples:128}});'
        'console.log(JSON.stringify({a,b}));})'
    )
    out = subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def main():
    from playwright.sync_api import sync_playwright

    handler = functools.partial(Quiet, directory=SITE)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % port
    P = recipes()
    errors = []
    checks = 0

    def ok(cond, msg):
        nonlocal checks
        if not cond:
            raise AssertionError(msg)
        checks += 1

    try:
        with sync_playwright() as p:
            kwargs = {}
            if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = p.chromium.launch(**kwargs)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

            # L1 + L3
            pg.goto(base + "/learn/pqc")
            pg.wait_for_timeout(700)
            sel = '[data-lab-panel="lab1"] [data-recipe-link]'
            h0 = pg.get_attribute(sel, "href")
            pg.click('[data-seg-flaw="1"]')
            pg.wait_for_timeout(300)
            h1 = pg.get_attribute(sel, "href")
            ok(h0 != h1 and "recipe=" in h1 and "#customRunnerSection" in h1, "L1 inline recipe link did not follow the live Lab 1 state")
            ok("(in MTU band)" in pg.inner_text("[data-wire-bars]"), "L3 in MTU band label missing")

            # trace overlays
            for n in (1, 2, 3):
                pg.click("#pqcTab%d" % n)
                pg.click('[data-seg-spec="%d"]' % n)
                pg.wait_for_timeout(200)
                pg.wait_for_timeout(200)
                o = '[data-trace-overlay="lab%d"]' % n
                ok(pg.get_attribute(o, "data-trace-mode") == "constant", "lab %d trace should start constant-time" % n)
                pg.click('[data-seg-flaw="%d"]' % n)
                pg.wait_for_timeout(300)
                ok(pg.get_attribute(o, "data-trace-mode") == "leaky", "lab %d trace should turn leaky with the flaw" % n)
                ok(pg.locator(o + " .pqc-trace-spike").count() > 0, "lab %d leaky trace has no spikes or early exit" % n)
            ok(pg.locator("#failureClasses tbody tr").count() == 5, "failure classes table should have 5 rows")
            ok(pg.locator("#termCards details.pqc-term").count() == 6, "term cards should have 6 terms")
            pg.locator("#termCards details.pqc-term").first.locator("summary").click()
            ok(pg.locator("#termCards details.pqc-term").first.get_attribute("open") is not None, "term card opens")

            # Booth Mode fold
            for w, h in ((360, 800), (768, 1024), (1440, 900)):
                pg.set_viewport_size({"width": w, "height": h})
                pg.goto(base + "/learn/pqc#demo")
                pg.reload()
                pg.wait_for_timeout(700)
                pg.wait_for_selector("body.pqc-booth [data-lab1-canvas]")
                m = pg.evaluate("""() => { const c = document.querySelector('[data-lab-panel="lab1"] canvas'); const r = c.getBoundingClientRect(); return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, h: r.height }; }""")
                ok(m["h"] > 0 and m["top"] >= 0 and m["bottom"] <= h + 1, "Booth Mode canvas not above the fold at %d: %s" % (w, m))
                print("booth fold %dpx: canvas top %.0f bottom %.0f (viewport %d)" % (w, m["top"], m["bottom"], h))
                ok(not pg.locator("#failureClasses").is_visible(), "failure classes visible in Booth Mode")
            pg.set_viewport_size({"width": 1440, "height": 900})

            # /research diff
            pg.goto(base + "/research?recipeA=%s&recipeB=%s" % (P["a"], P["b"]))
            pg.wait_for_timeout(700)
            ok(pg.get_attribute("#recipeDiffSection", "data-diff-status") == "OK", "diff did not run")
            ok(pg.locator('[data-diff-col="A"]').count() == 1 and pg.locator('[data-diff-col="B"]').count() == 1, "side-by-side columns missing")
            row = pg.locator('#recipeDiffDeltas tr[data-delta-key="recovered"]')
            ok(row.count() == 1 and "Delta Recovery" in row.inner_text(), "Delta Recovery row missing")
            cells = row.locator("td").all_inner_texts()
            ok(cells[2].startswith("-"), "Delta Recovery should be negative, got %s" % cells)
            pg.context.grant_permissions(["clipboard-read", "clipboard-write"])
            pg.click("#recipeDiffCopyBtn")
            pg.wait_for_timeout(300)
            ok(pg.inner_text("#recipeDiffCopyStatus") in ("Copied!",) or pg.inner_text("#recipeDiffCopyStatus").startswith("Link:"), "Copy Diff Link feedback missing")
            pg.goto(base + "/research?recipeA=zzz&recipeB=%s" % P["b"])
            pg.wait_for_timeout(500)
            ok(pg.get_attribute("#recipeDiffSection", "data-diff-status") == "INVALID", "invalid recipeA not rejected")

            takes = {}
            for lvl in ("intuitive", "practitioner", "research"):
                pg.goto(base + "/research?level=" + lvl)
                pg.wait_for_timeout(500)
                ok(pg.get_attribute("html", "data-level") == lvl, "research data-level " + lvl)
                pg.click("#customRunBtn")
                pg.wait_for_selector("#customTakeaway:not([hidden])", timeout=10000)
                takes[lvl] = pg.inner_text("#customTakeaway")
                ok("(" + lvl + ")" in takes[lvl], "takeaway level label " + lvl)
            ok(len(set(takes.values())) == 3, "takeaways should differ by level")

            ok(not pg.is_checked("#customStampOpt"), "stamp checkbox must be unchecked by default")
            with pg.expect_download() as d:
                pg.click("#customExportSvgBtn")
            svg = open(d.value.path(), encoding="utf-8").read()
            ok("<svg" in svg and "fractals.desync.us" not in svg and "resultHash" not in svg, "default SVG export must be clean")
            pg.check("#customStampOpt")
            with pg.expect_download() as d:
                pg.click("#customExportSvgBtn")
            svg2 = open(d.value.path(), encoding="utf-8").read()
            ok("fractals.desync.us" in svg2 and "resultHash" in svg2 and "CUSTOM-" in svg2, "stamped SVG missing receipt stamp")
            with pg.expect_download() as d:
                pg.click("#customExportPngBtn")
            png = open(d.value.path(), "rb").read()
            ok(png[:8] == b"\x89PNG\r\n\x1a\n", "PNG export is not a PNG")

            # /verify trust card
            pg.goto(base + "/verify")
            pg.wait_for_timeout(600)
            ok(pg.get_attribute("#trustBoundaryCard", "data-trust-shown") == "gf2_syndrome_linear", "trust card default theorem")
            pg.click("#trustTabUov")
            ok(pg.get_attribute("#trustBoundaryCard", "data-trust-shown") == "uov_oil_vanishes", "trust card switch")
            ok("uov_oil_vanishes" in pg.inner_text("[data-trust-lean]"), "trust card Lean source")
            outside = pg.inner_text("[data-trust-outside]")
            for s in ("Constant-time", "Memory safety", "PRNG entropy", "Float32"):
                ok(s in outside, "outside-the-proof flag missing: " + s)

            # /labs
            pg.goto(base + "/labs")
            pg.wait_for_timeout(700)
            ok(pg.locator(".cheat-sheet").count() == 4, "4 cheat sheets")
            ok(pg.locator(".spot-card").count() == 5, "5 spot-the-bug cards")
            ok(pg.locator(".spot-card details.instructor-key").count() == 5, "instructor keys")
            for a in pg.locator("[data-spot-recipe]").all():
                ok("recipe=" in (a.get_attribute("href") or "") and "#customRunnerSection" in (a.get_attribute("href") or ""), "spot card recipe link not wired")
            r1 = pg.inner_text("#bvReceipt")
            ok(len(r1) == 64, "boundary vector receipt missing")
            pg.select_option("#bvFamily", "hqc")
            pg.click("#bvGenerateBtn")
            r2 = pg.inner_text("#bvReceipt")
            pg.click("#bvGenerateBtn")
            ok(r2 != r1 and r2 == pg.inner_text("#bvReceipt") and len(r2) == 64, "boundary vectors not deterministic")
            with pg.expect_download() as d:
                pg.click("#bvDownloadBtn")
            doc = json.load(open(d.value.path(), encoding="utf-8"))
            ok(doc["sha256"] == r2 and doc["family"] == "hqc", "downloaded vectors receipt mismatch")
            pg.emulate_media(media="print")
            ok(pg.locator("#cheatMlKem").is_visible(), "cheat sheet visible in print media")
            pg.emulate_media(media="screen")

            browser.close()
    finally:
        httpd.shutdown()

    if errors:
        print("FAIL page/console errors: " + "; ".join(errors))
        return 1
    print("PASS test_v23_browser: %d checks, zero page or console errors" % checks)
    return 0


if __name__ == "__main__":
    sys.exit(main())
