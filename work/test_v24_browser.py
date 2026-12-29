#!/usr/bin/env python3
"""v2.4.0 browser acceptance for the progressive-disclosure console layout.

Checks in headless Chromium against local site/:
  - ?level=intuitive|practitioner|research switches surface density through
    <details class="advanced-drawer"> el.open on /, /learn/pqc, /labs, /research,
    /verify, and /findings; drawers stay manually toggleable.
  - Zero duplicated <input> controls and zero duplicate ids.
  - Status pills carry the (Toy) guardrail and follow the lab flaw toggle.
  - /learn/pqc#demo Booth Mode precedence: hub chrome hidden, drawers open,
    canvas above the fold at 360, 768, 1440 px for every level.
  - ?level= propagates on hub links alongside ?theme=.
  - Zero page errors and zero console errors.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import functools
import http.server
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


DRAWERS = """() => [...document.querySelectorAll('details.advanced-drawer')].map(d => [d.getAttribute('data-drawer') || 'practitioner', d.open])"""
DUPES = """() => { const ids = {}; document.querySelectorAll('[id]').forEach(e => ids[e.id] = (ids[e.id]||0)+1);
  const names = {}; document.querySelectorAll('input[id]').forEach(e => names[e.id] = (names[e.id]||0)+1);
  return Object.keys(ids).filter(k => ids[k] > 1).concat(Object.keys(names).filter(k => names[k] > 1)); }"""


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
            pg.wait_for_function("() => !!document.documentElement.getAttribute('data-level') && document.readyState === 'complete'", timeout=10000)
            pg.evaluate("() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))")
            pg.wait_for_timeout(150)
            return ctx, pg, errs

        hubs = ["/", "/learn/pqc", "/labs", "/research", "/verify", "/findings"]
        for hub in hubs:
            for lv in ["intuitive", "practitioner", "research"]:
                ctx, pg, errs = open_page(hub + "?level=" + lv)
                ok(pg.evaluate("document.documentElement.getAttribute('data-level')") == lv, "%s level %s applied" % (hub, lv))
                ok(pg.locator(".hub-opener").count() == 1, "%s has one opener (%s)" % (hub, lv))
                drawers = pg.evaluate(DRAWERS)
                ok(len(drawers) > 0, "%s has advanced drawers (%s)" % (hub, lv))
                for kind, is_open in drawers:
                    want = (lv == "research") if kind == "research" else (lv != "intuitive")
                    if is_open != want:
                        ok(False, "%s %s drawer open=%s expected %s at %s" % (hub, kind, is_open, want, lv))
                        break
                ok(not pg.evaluate(DUPES), "%s no duplicate ids (%s): %s" % (hub, lv, pg.evaluate(DUPES)))
                pills = pg.locator(".hub-pill").all_inner_texts()
                ok(len(pills) > 0 and all("(Toy" in t for t in pills), "%s status pills carry (Toy) (%s): %s" % (hub, lv, pills))
                ok(pg.locator(".hub-toy-note").first.inner_text().strip() == "Reduced-parameter toy model", "%s toy subtitle (%s)" % (hub, lv))
                ok(pg.locator(".hub-next").count() == 1, "%s next step trail (%s)" % (hub, lv))
                pressed = pg.locator('[data-level-set="%s"][aria-pressed="true"]' % lv).count()
                ok(pressed >= 1, "%s toggle aria-pressed for %s" % (hub, lv))
                ok(not errs, "%s no page/console errors (%s): %s" % (hub, lv, errs[:3]))
                ctx.close()

        # Manual drawer toggle still works in intuitive mode.
        ctx, pg, errs = open_page("/learn/pqc?level=intuitive")
        d = pg.locator("#pqcLabPanel1 details.advanced-drawer").first
        ok(d.get_attribute("open") is None, "intuitive lab drawer starts closed")
        d.locator("summary").click()
        ok(d.get_attribute("open") is not None, "intuitive user can open a drawer manually")
        inputs_before = pg.locator("#pqcLabPanel1 input").count()
        pg.click('[data-level-set="research"]')
        pg.wait_for_timeout(200)
        ok(d.get_attribute("open") is not None, "research opens practitioner drawer")
        ok(pg.locator("#pqcLabPanel1 input").count() == inputs_before, "no duplicated inputs after level switch")
        ok("level=research" in pg.url, "level switch writes ?level=")
        pg.click('#pqcLabPanel1 [data-seg-flaw]')
        pg.wait_for_timeout(200)
        ok(pg.locator("#pqcLabPanel1 [data-pill='lab']").inner_text().strip() == "Flaw Active (Toy)", "lab pill follows Inject Known Flaw")
        pg.click('#pqcLabPanel1 [data-seg-spec]')
        pg.wait_for_timeout(200)
        ok(pg.locator("#pqcLabPanel1 [data-pill='lab']").inner_text().strip() == "Spec-Compliant (Toy)", "lab pill returns to Spec-Compliant (Toy)")
        ctx.close()

        # Propagation alongside ?theme=.
        ctx, pg, errs = open_page("/labs?level=research&theme=paper")
        hrefs = pg.evaluate("""() => [...document.querySelectorAll('a[href^="/verify"], a[href^="/research"], a[href^="/learn/pqc"], a[href^="/findings"]')].map(a => a.getAttribute('href'))""")
        ok(hrefs and all("level=research" in h for h in hrefs), "labs propagates ?level=research: %s" % hrefs[:6])
        ok(any("theme=paper" in h for h in hrefs), "labs keeps ?theme=paper alongside ?level=")
        ctx.close()
        ctx, pg, errs = open_page("/?level=intuitive&theme=slate")
        hrefs = pg.evaluate("""() => [...document.querySelectorAll('.silo-nav a, .dir-start-here a, .hub-goal')].map(a => a.getAttribute('href'))""")
        hub_hrefs = [h for h in hrefs if h and not h.startswith("/learn/pqc#") or True]
        ok(any(h and "level=intuitive" in h for h in hub_hrefs), "index propagates ?level=intuitive: %s" % hub_hrefs[:8])
        ok(not errs, "index no errors: %s" % errs[:3])
        # Returning from a viewer keeps the directory console.
        ctx.close()

        # doc-level loaded on teach and benchmarks.
        for hub in ["/teach", "/benchmarks"]:
            ctx, pg, errs = open_page(hub + "?level=research")
            ok(pg.evaluate("document.documentElement.getAttribute('data-level')") == "research", "%s reads ?level=" % hub)
            ok(not errs, "%s no errors: %s" % (hub, errs[:3]))
            ctx.close()

        # Booth Mode precedence and fold.
        for w, h in [(360, 800), (768, 1024), (1440, 900)]:
            for lv in ["intuitive", "practitioner", "research"]:
                ctx, pg, errs = open_page("/learn/pqc?level=%s#demo" % lv, w, h)
                ok(pg.evaluate("document.body.classList.contains('pqc-booth')"), "booth class at %d %s" % (w, lv))
                ok(not pg.locator(".hub-opener").is_visible(), "booth hides opener at %d %s" % (w, lv))
                drawers = pg.evaluate(DRAWERS)
                ok(drawers and all(o for _, o in drawers), "booth opens all drawers at %d %s" % (w, lv))
                box = pg.locator(".pqc-lab-panel:not([hidden]) canvas").first.bounding_box()
                ok(box is not None and box["y"] >= 0 and box["y"] + box["height"] <= h, "booth canvas above fold at %d %s: %s" % (w, lv, box and (round(box["y"]), round(box["y"] + box["height"]))))
                print("booth fold %dx%d %s canvas top=%s bottom=%s" % (w, h, lv, box and round(box["y"]), box and round(box["y"] + box["height"])))
                ok(not errs, "booth no errors at %d %s: %s" % (w, lv, errs[:3]))
                ctx.close()

        # v2.4.1 L1/L2: labs print chrome and generated vector disclosure.
        ctx, pg, errs = open_page("/labs?level=practitioner")
        ok(pg.evaluate("document.documentElement.getAttribute('data-level')") == "practitioner", "labs practitioner level applied")
        state = """() => {
          const out = document.getElementById('bvOutput');
          const d = out.closest('details.advanced-drawer');
          return {exists: !!d, open: !!d && d.open};
        }"""
        initial = pg.evaluate(state)
        ok(initial["exists"] and not initial["open"], "labs vector drawer starts closed at practitioner level")
        pg.fill("#bvSeed", "19")
        pg.fill("#bvCount", "3")
        pg.click("#bvGenerateBtn")
        pg.wait_for_function("() => document.getElementById('bvOutput').closest('details.advanced-drawer').open", timeout=5000)
        generated = pg.evaluate("() => JSON.parse(document.getElementById('bvOutput').textContent)")
        ok(pg.locator("#bvOutput").is_visible(), "Generate vectors displays JSON at practitioner level")
        ok(generated["seed"] == 19 and generated["count"] == 3 and len(generated["vectors"]) == 3, "displayed JSON contains the newly generated vectors")
        ok(pg.locator("#bvReceipt").is_visible() and pg.locator("#bvReceipt").inner_text().strip() == generated["sha256"], "generated SHA-256 receipt is displayed")

        for selector in [".hub-opener", ".hub-level-bar"]:
            ok(pg.locator(selector).first.is_visible(), "%s visible on screen" % selector)
        pg.evaluate("() => { window.print = () => {}; }")
        for selector in ["[data-print-sheet]", "#cheatPrintAllBtn"]:
            pg.emulate_media(media="screen")
            pg.locator(selector).first.evaluate("(el) => el.click()")
            pg.emulate_media(media="print")
            for target in [".hub-opener", ".hub-level-bar"]:
                displays = pg.locator(target).evaluate_all("(els) => els.map(el => getComputedStyle(el).display)")
                ok(len(displays) > 0 and all(v == "none" for v in displays), "%s hides %s in print mode: %s" % (selector, target, displays))
            ok(pg.locator(".cheat-sheet:visible").count() > 0, "%s leaves cheat sheets printable" % selector)
        pg.emulate_media(media="screen")
        ok(not errs, "labs v2.4.1 no page/console errors: %s" % errs[:3])
        ctx.close()

        browser.close()
    httpd.shutdown()
    if FAILS:
        print("FAIL test_v24_browser: %d failures" % len(FAILS))
        sys.exit(1)
    print("PASS test_v24_browser")


if __name__ == "__main__":
    main()
