#!/usr/bin/env python3
"""v2.5.0 browser acceptance for the Interactive PQC Decryption Workbench on /labs.

Checks in headless Chromium against local site/:
  - ?level=intuitive|practitioner|research drawer open states inside #decryptWorkbench.
  - Honest LWE and Honest HQC reach "Decrypted (Toy)".
  - Challenge 1 (zero-noise LWE) and Challenge 2 (leaky FO oracle, xr = 833) reach "Key Recovered (Toy)".
  - ?challenge= deep links load Mode A and Mode B challenges; Mode B links carry only { mode, seed }.
  - Print-only mode hides .hub-opener, .hub-level-bar, and #decryptWorkbench.
  - Zero horizontal overflow at 360, 768, 1440 px; zero page/console errors; zero storage writes.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import base64
import functools
import http.server
import json
import os
import socketserver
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


FAILS = []


def ok(cond, msg):
    if cond:
        print("ok - " + msg)
    else:
        FAILS.append(msg)
        print("FAIL - " + msg)


def b64url(obj):
    raw = json.dumps(obj, separators=(",", ":"), sort_keys=True).encode("ascii")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


DRAWERS = """() => [...document.querySelectorAll('#decryptWorkbench details.advanced-drawer')].map(d => [d.getAttribute('data-drawer'), d.open])"""
PILL = "() => document.getElementById('dwStatusPill').textContent"
OVERFLOW = "() => ({sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: window.innerWidth})"
STORAGE = """() => { let n = 0; try { n += localStorage.length + sessionStorage.length; } catch (e) { n += 0; } return n + (document.cookie ? 1 : 0); }"""


def main():
    from playwright.sync_api import sync_playwright

    handler = functools.partial(Quiet, directory=SITE)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % port

    with sync_playwright() as p:
        kwargs = {}
        if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
            kwargs["executable_path"] = "/usr/bin/google-chrome"
        browser = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"], **kwargs)

        def open_page(path, w=1440, h=900):
            ctx = browser.new_context(viewport={"width": w, "height": h})
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
            pg.goto(base + path, wait_until="load")
            pg.wait_for_selector("#decryptWorkbench[data-decrypt-ready]", timeout=10000)
            return ctx, pg, errs

        # Levels and drawer states.
        expect = {"intuitive": [False, False], "practitioner": [True, False], "research": [True, True]}
        for lv in ["intuitive", "practitioner", "research"]:
            ctx, pg, errs = open_page("/labs?level=" + lv)
            drawers = pg.evaluate(DRAWERS)
            ok(len(drawers) == 2 and [d[0] for d in drawers] == ["practitioner", "research"], "workbench has practitioner + research drawers at %s: %s" % (lv, drawers))
            ok([d[1] for d in drawers] == expect[lv], "workbench drawer states at level %s: %s" % (lv, drawers))
            ok(pg.evaluate(PILL) == "Locked (Toy)", "initial pill Locked (Toy) at %s" % lv)
            ok("(Toy)" in pg.evaluate(PILL), "pill carries (Toy) at %s" % lv)
            ok(pg.evaluate(STORAGE) == 0, "no storage used at %s" % lv)
            ok(not errs, "no errors at level %s: %s" % (lv, errs[:3]))
            ctx.close()

        # Honest modes.
        ctx, pg, errs = open_page("/labs?level=practitioner")
        pg.click("#dwLweStep1")
        pg.click("#dwLweStep2")
        pg.click("#dwLweStep3")
        pg.click("#dwLweAllBtn")
        ok(pg.evaluate(PILL) == "Decrypted (Toy)", "Honest LWE reaches Decrypted (Toy): %s" % pg.evaluate(PILL))
        strip = pg.locator("#dwDecoderStrip").inner_text()
        ok("[ P ]" in strip and "[ Q ]" in strip and "[ C ]" in strip and "[ ! ]" in strip, "decoder strip shows PQC!: %s" % strip.replace("\n", " "))
        pg.evaluate("() => { const s = document.getElementById('dwNoiseSlider'); s.value = '900'; s.dispatchEvent(new Event('input')); }")
        ok(pg.evaluate(PILL) == "Noise Overflow (Toy)", "noise injection 900 gives Noise Overflow (Toy): %s" % pg.evaluate(PILL))
        pg.evaluate("() => { const s = document.getElementById('dwNoiseSlider'); s.value = '0'; s.dispatchEvent(new Event('input')); }")
        pg.fill("#dwTamperInput", "40")
        pg.press("#dwTamperInput", "Tab")
        ok(pg.evaluate(PILL) == "FO Implicit Reject (Toy)", "tamper gives FO Implicit Reject (Toy): %s" % pg.evaluate(PILL))

        pg.click('.dw-tab[data-mode="hqc-honest"]')
        ok(pg.evaluate(PILL) == "Decrypted (Toy)", "Honest HQC reaches Decrypted (Toy): %s" % pg.evaluate(PILL))
        ok(pg.locator("#dwHqcTiles .dw-tile").count() == 15, "HQC shows 15 bit tiles")
        synd = pg.locator("#dwHqcSyndrome").inner_text()
        ok("Syndrome H c^T" in synd, "HQC syndrome readout: %s" % synd)

        # Challenge 1.
        pg.click('.dw-tab[data-mode="lwe-zero-noise"]')
        ok(pg.evaluate(PILL) == "Locked (Toy)", "Challenge 1 starts Locked (Toy)")
        for _ in range(4):
            pg.click("#dwC1StepBtn")
        pg.click("#dwC1DecryptBtn")
        ok(pg.evaluate(PILL) == "Key Recovered (Toy)", "Challenge 1 reaches Key Recovered (Toy): %s" % pg.evaluate(PILL))
        pg.click("#dwVerifyBtn")
        ok("Verified" in pg.locator("#dwSolutionStatus").inner_text(), "Challenge 1 solution verifies")
        rc = json.loads(pg.locator("#dwReceiptJson").text_content())
        ok(rc.get("verified") is True and rc.get("mode") == "lwe-zero-noise" and len(rc.get("solutionHash", "")) == 64, "Challenge 1 receipt: %s" % rc)

        # Challenge 2: xr = 833 oracle.
        pg.click('.dw-tab[data-mode="lwe-oracle-leak"]')
        for k in range(4):
            pg.select_option("#dwC2ProbeSelect", str(k))
            pg.click("#dwC2BinaryBtn")
        slots = pg.locator("#dwC2Slots").inner_text()
        ok("?" not in slots, "Challenge 2 recovers all 4 s_k slots: %s" % slots.replace("\n", " "))
        pg.click("#dwC2DecryptBtn")
        ok(pg.evaluate(PILL) == "Key Recovered (Toy)", "Challenge 2 reaches Key Recovered (Toy): %s" % pg.evaluate(PILL))
        log = pg.locator("#dwC2Log").inner_text()
        ok("delta_plus" in log and "833" in pg.locator("#dwPipeline").inner_text(), "Challenge 2 oracle log references xr = 833 boundary")
        pg.click("#dwVerifyBtn")
        ok("Verified" in pg.locator("#dwSolutionStatus").inner_text(), "Challenge 2 solution verifies")

        # Challenge 3 timing.
        pg.click('.dw-tab[data-mode="hqc-timing-oracle"]')
        ok(pg.locator("#dwC3Bars .dw-bar-row").count() >= 1, "Challenge 3 shows cycle-count bars")
        ok("cycles = 76" in pg.locator("#dwC3Readout").inner_text(), "Challenge 3 baseline cycles 76: %s" % pg.locator("#dwC3Readout").inner_text())
        ok(not errs, "workbench interactions no errors: %s" % errs[:3])
        ctx.close()

        # Deep links.
        param_b = b64url({"mode": "lwe-oracle-leak", "seed": 42})
        ctx, pg, errs = open_page("/labs?challenge=%s&level=practitioner#decryptWorkbench" % param_b)
        ok(pg.locator("#dwKpiMode").inner_text() == "lwe-oracle-leak", "Mode B deep link selects lwe-oracle-leak")
        ok("seed 42" in pg.locator("#dwLinkNote").inner_text(), "Mode B deep link note: %s" % pg.locator("#dwLinkNote").inner_text())
        ok(pg.locator('.dw-tab[data-mode="lwe-oracle-leak"]').get_attribute("aria-selected") == "true", "Mode B deep link tab selected")
        ok(not errs, "Mode B deep link no errors: %s" % errs[:3])
        ctx.close()

        param_a = b64url({"mode": "hqc-honest", "seed": 5, "plaintext": "Hi!"})
        ctx, pg, errs = open_page("/labs?challenge=%s#decryptWorkbench" % param_a)
        ok(pg.locator("#dwKpiMode").inner_text() == "hqc-honest", "Mode A deep link selects hqc-honest")
        strip = pg.locator("#dwDecoderStrip").inner_text()
        ok("[ H ]" in strip and "[ i ]" in strip and "[ ! ]" in strip, "Mode A deep link decodes custom plaintext Hi!: %s" % strip.replace("\n", " "))
        ctx.close()

        bad = b64url({"mode": "lwe-zero-noise", "seed": 5, "plaintext": "LEAK"})
        ctx, pg, errs = open_page("/labs?challenge=%s#decryptWorkbench" % bad)
        ok("rejected" in pg.locator("#dwLinkNote").inner_text(), "Mode B deep link with embedded plaintext rejected: %s" % pg.locator("#dwLinkNote").inner_text())
        ctx.close()

        # Copy link for Mode B carries only { mode, seed }.
        ctx, pg, errs = open_page("/labs?level=practitioner")
        pg.click('.dw-tab[data-mode="hqc-timing-oracle"]')
        pg.click("#dwCopyLinkBtn")
        pg.wait_for_function("() => document.getElementById('dwLinkOut').value.length > 0", timeout=5000)
        link = pg.locator("#dwLinkOut").input_value()
        ok("challenge=" in link and "#decryptWorkbench" in link, "copy link builds ?challenge= URL: %s" % link)
        if "challenge=" in link:
            payload = link.split("challenge=", 1)[1].split("&", 1)[0].split("#", 1)[0]
            payload += "=" * (-len(payload) % 4)
            decoded = json.loads(base64.urlsafe_b64decode(payload).decode("ascii"))
            ok(sorted(decoded.keys()) == ["mode", "seed"], "Mode B link payload only { mode, seed }: %s" % decoded)
        ctx.close()

        # Print-only mode.
        ctx, pg, errs = open_page("/labs?level=practitioner")
        pg.evaluate("() => { window.print = () => {}; }")
        pg.locator("#cheatPrintAllBtn").evaluate("(el) => el.click()")
        pg.emulate_media(media="print")
        for target in [".hub-opener", ".hub-level-bar", "#decryptWorkbench"]:
            disp = pg.locator(target).evaluate_all("(els) => els.map(el => getComputedStyle(el).display)")
            ok(len(disp) > 0 and all(v == "none" for v in disp), "print-only hides %s: %s" % (target, disp))
        ok(pg.locator(".cheat-sheet:visible").count() > 0, "print-only leaves cheat sheets printable")
        pg.emulate_media(media="screen")
        ok(not errs, "print check no errors: %s" % errs[:3])
        ctx.close()

        # Overflow across viewports and themes.
        for w, h in [(360, 780), (768, 1024), (1440, 900)]:
            for theme in ["terminal", "slate", "paper"]:
                ctx, pg, errs = open_page("/labs?level=research&theme=" + theme, w, h)
                for mode in ["lwe-honest", "hqc-honest", "lwe-zero-noise", "lwe-oracle-leak", "hqc-timing-oracle"]:
                    pg.click('.dw-tab[data-mode="%s"]' % mode)
                    ov = pg.evaluate(OVERFLOW)
                    ok(ov["sw"] <= ov["iw"] and ov["bw"] <= ov["iw"], "no horizontal overflow %dpx %s %s: %s" % (w, theme, mode, ov))
                ok(not errs, "no errors %dpx %s: %s" % (w, theme, errs[:3]))
                ctx.close()

        browser.close()
    httpd.shutdown()
    if FAILS:
        print("FAIL test_v25_browser: %d failures" % len(FAILS))
        sys.exit(1)
    print("PASS test_v25_browser")


if __name__ == "__main__":
    main()
