#!/usr/bin/env python3
"""v2.2.0 browser acceptance for /learn/pqc knowledge levels and handoff.

Checks in headless Chromium against local site/:
  - ?level=intuitive|practitioner|research sets data-level on <html>, shows only
    the matching [data-for-level] copy, sets aria-pressed, updates the URL with
    history.replaceState (keeping ?theme= and the hash), and propagates ?level=
    alongside ?theme= on internal hub links. Invalid ?level= falls back to
    practitioner.
  - Predict-Before-Run on all 5 labs: click gives inline feedback and leaves
    lab controls enabled.
  - Hybrid Wire-Budget exact byte numbers and the MTU marker.
  - Copy Handoff Snippet on all 5 labs: Failure Mode, Admin Gate, Engineer
    Proof with live ?recipe= or #demo-lab2, Hybrid Rollback, "Copied!".
  - Booth Mode /learn/pqc#demo keeps the lab canvas above the fold at 360,
    768, and 1440 px widths.
  - Zero page errors and zero console errors.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import functools
import http.server
import os
import socketserver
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


def main():
    from playwright.sync_api import sync_playwright

    handler = functools.partial(Quiet, directory=SITE)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % port
    errors = []
    try:
        with sync_playwright() as p:
            kwargs = {"args": ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"]}
            if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = p.chromium.launch(**kwargs)
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
            page.on("console", lambda m: errors.append("console: %s" % m.text) if m.type == "error" else None)

            def visible_levels():
                return page.evaluate(
                    """() => Array.from(document.querySelectorAll('#pqcLabPanel1 [data-for-level]'))
                        .filter((n) => getComputedStyle(n).display !== 'none')
                        .map((n) => n.getAttribute('data-for-level'))"""
                )

            # Level from URL
            for lv in ["intuitive", "practitioner", "research"]:
                page.goto(base + "/learn/pqc?theme=paper&level=" + lv)
                page.wait_for_selector("#pqcLabPanel1 [data-for-level]", state="attached")
                assert page.evaluate("document.documentElement.dataset.level") == lv, lv
                assert visible_levels() == [lv], (lv, visible_levels())
                pressed = page.evaluate(
                    "() => Array.from(document.querySelectorAll('[data-level-set]')).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-level-set'))"
                )
                assert pressed == [lv], (lv, pressed)
                hrefs = page.evaluate(
                    "() => Array.from(document.querySelectorAll('header a[href], .pqc-booth-links a[href]')).map((a) => a.getAttribute('href'))"
                )
                hub = [h for h in hrefs if h.startswith("/") and not h.startswith("/learn/pqc#")]
                assert hub, hrefs
                for h in hub:
                    assert "level=" + lv in h, ("level not propagated", h)
                    assert "theme=paper" in h, ("theme lost", h)
            page.goto(base + "/learn/pqc?level=bogus")
            page.wait_for_selector("[data-level-set]", state="attached")
            assert page.evaluate("document.documentElement.dataset.level") == "practitioner"
            page.goto(base + "/learn/pqc?theme=terminal#stage-2")
            page.wait_for_selector("[data-level-set]", state="attached")
            assert page.evaluate("document.documentElement.dataset.level") == "practitioner"
            assert "level=" not in page.url, page.url
            # Toggle click: replaceState keeps theme and hash
            page.click('[data-level-set="research"]')
            url = page.url
            assert "level=research" in url and "theme=terminal" in url and url.endswith("#stage-2"), url
            assert page.evaluate("document.documentElement.dataset.level") == "research"
            assert visible_levels() == ["research"]
            page.click('[data-level-set="intuitive"]')
            assert "level=intuitive" in page.url and "level=research" not in page.url
            dyn = page.evaluate(
                "() => Array.from(document.querySelectorAll('#pqcStages a[href^='/'], #scope a[href^='/']')).map((a) => a.getAttribute('href'))"
            )
            for h in dyn:
                if h.startswith("/learn/pqc#"):
                    continue
                assert "level=intuitive" in h, ("dynamic link missing level", h)
            # Keyboard: toggle buttons are focusable
            page.focus('[data-level-set="practitioner"]')
            page.keyboard.press("Enter")
            assert page.evaluate("document.documentElement.dataset.level") == "practitioner"
            print("PASS ?level= switching, data-level, visibility, aria-pressed, replaceState, theme+level propagation")

            # Predict-before-run
            page.goto(base + "/learn/pqc")
            page.wait_for_selector('[data-predict="lab1"]')
            for i, lab in enumerate(["lab1", "lab2", "lab3", "lab4", "lab5"], 1):
                page.click("#pqcTab%d" % i)
                box = '[data-predict="%s"]' % lab
                page.click(box + ' [data-predict-choice="a"]')
                assert "Not quite" in page.text_content(box + " [data-predict-feedback]"), lab
                page.click(box + ' [data-predict-choice="b"]')
                assert page.text_content(box + " [data-predict-feedback]").startswith("Correct."), lab
                assert page.get_attribute(box + ' [data-predict-choice="b"]', "aria-pressed") == "true"
                disabled = page.evaluate(
                    "(sel) => Array.from(document.querySelectorAll(sel + ' button, ' + sel + ' input')).some((n) => n.disabled)",
                    '[data-lab-panel="%s"] .pqc-lab-controls' % lab,
                )
                assert not disabled, lab + " controls blocked"
                page.click('[data-lab-panel="%s"] [data-seg-flaw="%d"]' % (lab, i))
                assert page.get_attribute('[data-lab-panel="%s"] [data-seg-flaw="%d"]' % (lab, i), "aria-pressed") == "true"
            print("PASS Predict-Before-Run inline feedback on all 5 labs, controls stay enabled")

            # Wire budget
            rows = page.evaluate(
                """() => Object.fromEntries(Array.from(document.querySelectorAll('[data-wire-row]')).map((r) => [r.getAttribute('data-wire-row'),
                    [r.getAttribute('data-pk'), r.getAttribute('data-payload'), r.getAttribute('data-chain')].map(Number)]))"""
            )
            assert rows == {
                "kem-classical": [32, 32, 64],
                "kem-hybrid": [1216, 1120, 2336],
                "kem-pqc": [1184, 1088, 2272],
                "sig-classical": [64, 64, 384],
                "sig-hybrid": [2016, 3373, 16167],
                "sig-pqc": [1952, 3309, 15783],
                "sig-slh": [32, 7856, 23664],
            }, rows
            for metric in ["pk", "payload", "chain"]:
                page.click('[data-wire-metric="%s"]' % metric)
                assert page.get_attribute("[data-wire-bars]", "data-wire-metric-shown") == metric
                bars = page.evaluate(
                    """() => Array.from(document.querySelectorAll('[data-wire-bar-row]')).map((r) => [r.getAttribute('data-wire-bar-row'), r.querySelector('.pqc-wire-val').textContent])"""
                )
                assert len(bars) == 7, bars
                idx = {"pk": 0, "payload": 1, "chain": 2}[metric]
                for name, txt in bars:
                    assert txt.replace(",", "").startswith(str(rows[name][idx]) + " B"), (metric, name, txt)
                assert page.evaluate("document.querySelectorAll('.pqc-wire-mtu').length") == 7
            print("PASS Hybrid Wire-Budget exact FIPS bytes and MTU marker on all 3 metrics")

            # Handoff snippets
            for i, lab in enumerate(["lab1", "lab2", "lab3", "lab4", "lab5"], 1):
                page.click("#pqcTab%d" % i)
                sel = '[data-handoff-lab="%s"]' % lab
                page.click('[data-lab-panel="%s"] [data-seg-flaw="%d"]' % (lab, i))
                page.click(sel)
                page.wait_for_function(
                    "(sel) => document.querySelector(sel).parentNode.querySelector('[data-handoff-status]').textContent.length > 0",
                    arg=sel,
                )
                status = page.text_content('[data-lab-panel="%s"] [data-handoff-status]' % lab)
                assert status == "Copied!", (lab, status)
                clip = page.evaluate("navigator.clipboard.readText()")
                for f in ["- Failure Mode: ", "- Admin Gate: ", "- Engineer Proof: ", "- Hybrid Rollback: "]:
                    assert f in clip, (lab, f, clip)
                assert all(ord(c) < 128 for c in clip), lab
                if lab == "lab2":
                    assert "/learn/pqc#demo-lab2" in clip, clip
                    assert "Rejection Loop OFF" in clip, clip
                else:
                    assert "/research?recipe=" in clip and "#customRunnerSection" in clip, clip
                    assert "live state: PQC Failure Lab" in clip, clip
                print("  handoff %s ok" % lab)
            # Live state changes the recipe link
            page.click("#pqcTab3")
            page.click('[data-handoff-lab="lab3"]')
            page.wait_for_function('''() => document.querySelector('[data-lab-panel="lab3"] [data-handoff-status]').textContent === 'Copied!' ''')
            before = page.evaluate("navigator.clipboard.readText()")
            page.evaluate("() => { const s = document.querySelector('[data-lab3-w]'); s.value = '7'; s.dispatchEvent(new Event('input', { bubbles: true })); }")
            page.evaluate('''() => { document.querySelector('[data-lab-panel="lab3"] [data-handoff-status]').textContent = ''; }''')
            page.click('[data-handoff-lab="lab3"]')
            page.wait_for_function('''() => document.querySelector('[data-lab-panel="lab3"] [data-handoff-status]').textContent === 'Copied!' ''')
            after = page.evaluate("navigator.clipboard.readText()")
            assert before != after and "w=7" in after, (before, after)
            print("PASS Copy Handoff Snippet on all 5 labs with live state and Copied! feedback")

            # Booth mode fold
            for w, h in [(360, 740), (768, 1024), (1440, 900)]:
                page.set_viewport_size({"width": w, "height": h})
                page.goto(base + "/learn/pqc?level=research#demo")
                page.wait_for_selector("body.pqc-booth [data-lab1-canvas]")
                page.wait_for_timeout(300)
                m = page.evaluate(
                    """() => { const c = document.querySelector('[data-lab-panel="lab1"] canvas'); const r = c.getBoundingClientRect();
                       return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, h: r.height, scrollY: window.scrollY }; }"""
                )
                assert m["h"] > 50, m
                assert m["bottom"] <= h, ("booth canvas below fold", w, h, m)
                hidden = page.evaluate(
                    """() => ['.pqc-hybrid-strip', '.pqc-level-bar', '[data-predict="lab1"]', '#wireBudget'].every((s) => getComputedStyle(document.querySelector(s)).display === 'none')
                       && Array.from(document.querySelectorAll('[data-for-level]')).every((n) => getComputedStyle(n).display === 'none')"""
                )
                assert hidden, "booth extras visible at %d" % w
                print("PASS Booth Mode canvas above fold at %dx%d: top %.0f bottom %.0f" % (w, h, m["top"], m["bottom"]))
            browser.close()
    finally:
        httpd.shutdown()
    assert not errors, errors
    print("PASS zero page errors and zero console errors")


if __name__ == "__main__":
    main()
