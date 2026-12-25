#!/usr/bin/env python3
"""v2.1.1 navigation regression: returning to the index from every viewer.

Checks, in headless Chromium against local site/:
  A. Direct load of each of the 14 viewer URLs, then the viewer's <- index
     button: URL becomes / and the home page shows the same elements as a
     direct load of / (silo nav, Start Here, flagship link, theme toggle,
     skip link, PQC Academy link, cards).
  B. Direct load of /supersingular-isogeny-expander, then browser Back after
     returning with <- index, and / -> viewer card -> browser Back.
  C. genus-2 history case: / -> isogeny card -> <- index -> genus-2 card ->
     <- index must land on / and not on the isogeny expander.
  D. Reading hubs: the Explore link points at / and loads the full home page.
Lean: one browser, DOM clicks, fixed short waits, no screenshot retries.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import os
import sys
import threading
import functools
import http.server
import socketserver

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")

SLUGS = [
    "twin-spiral-kleinian-column", "henon-atanh-bifolium-totem", "mandelbox-cathedral", "quaternion-julia-4d",
    "apollonian-crystal-tunnel", "hyperbolic-modular-honeycomb", "lwe-lattice-horizon", "delay-differential-silk-attractor",
    "supersingular-isogeny-expander", "fricke-vogt-quasicrystal-cavity", "hqc-syndrome-decoding", "fri-polynomial-folding",
    "genus2-richelot-humbert", "multivariate-quadric-trapdoor",
]
HUBS = ["/findings", "/research", "/teach", "/learn/pqc", "/learn/investigate/entry-04/", "/labs", "/verify", "/benchmarks"]

SNAP = """() => {
  const vis = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return 'MISSING';
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return (s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0) ? 'visible' : 'hidden';
  };
  const out = { path: location.pathname };
  for (const sel of ['.silo-nav', '.silo-nav a[href="/findings"]', '.dir-start-here', '.dir-flagship', '.index-theme-toggle', '.skip-link', '.dir-foot a[href="/learn/pqc"]', '#dirFilters', '#dirViews', '#citeBtn', '.dir-progress-toggle']) out[sel] = vis(sel);
  out.h1 = (document.getElementById('dirTitle') || {}).textContent || '';
  out.bodyClass = document.body.className.replace(/\\bready\\b/, '').trim();
  out.cards = document.querySelectorAll('#dirGroups a.card').length;
  out.indexHidden = document.getElementById('index') ? document.getElementById('index').hidden : null;
  out.sheets = Array.from(document.styleSheets).map(s => (s.href || '').replace(/^https?:\\/\\/[^/]+/, '').replace(/\\?v=\\d+/, '')).sort().join(',');
  return out;
}"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def translate_path(self, path):
        p = super().translate_path(path)
        if not os.path.exists(p) and not os.path.splitext(p)[1]:
            if os.path.exists(p + ".html"):
                return p + ".html"
        return p


def click_back(page):
    for _ in range(40):
        if page.evaluate("() => !!document.querySelector('#stage .back-btn')"):
            break
        page.wait_for_timeout(250)
    else:
        raise AssertionError("back button not found at " + page.url)
    try:
        page.evaluate("() => { document.querySelector('#stage .back-btn').click(); }")
    except Exception:
        pass  # a history navigation can destroy the execution context
    for _ in range(24):
        page.wait_for_timeout(250)
        try:
            if not page.evaluate("() => document.body.classList.contains('in-viewer')"):
                break
        except Exception:
            pass
    page.wait_for_timeout(400)


def main():
    from playwright.sync_api import sync_playwright

    httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Handler, directory=SITE))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % port
    failures = []
    errors = []
    try:
        with sync_playwright() as p:
            kwargs = {"args": ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"]}
            if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = p.chromium.launch(**kwargs)

            def new_page():
                ctx = browser.new_context(viewport={"width": 1280, "height": 860})
                pg = ctx.new_page()
                pg.on("pageerror", lambda e: errors.append(str(e)))
                return ctx, pg

            ctx, pg = new_page()
            pg.goto(base + "/", wait_until="load")
            pg.wait_for_timeout(1200)
            home = pg.evaluate(SNAP)
            ctx.close()
            for sel in ['.silo-nav', '.dir-start-here', '.dir-flagship', '.index-theme-toggle', '.skip-link']:
                assert home[sel] == 'visible', "baseline home missing " + sel

            def compare(label, snap):
                diffs = [k for k in home if k != 'path' and snap.get(k) != home[k]]
                if snap.get('path') != '/' or diffs:
                    failures.append("%s: path=%s diffs=%s" % (label, snap.get('path'), {k: (home[k], snap.get(k)) for k in diffs}))
                    print("FAIL " + failures[-1])
                else:
                    print("PASS " + label)

            # A: direct viewer load -> <- index
            for slug in SLUGS:
                ctx, pg = new_page()
                pg.goto(base + "/" + slug, wait_until="load")
                pg.wait_for_timeout(1500)
                click_back(pg)
                compare("direct /%s -> <- index shows full home" % slug, pg.evaluate(SNAP))
                ctx.close()

            # B: browser Back
            ctx, pg = new_page()
            pg.goto(base + "/", wait_until="load")
            pg.wait_for_timeout(1000)
            pg.goto(base + "/supersingular-isogeny-expander", wait_until="load")
            pg.wait_for_timeout(1500)
            pg.go_back()
            pg.wait_for_timeout(1500)
            compare("home -> direct isogeny load -> browser Back", pg.evaluate(SNAP))
            ctx.close()

            ctx, pg = new_page()
            pg.goto(base + "/", wait_until="load")
            pg.wait_for_timeout(1000)
            pg.evaluate("() => { document.querySelector('a.card[href=\"/supersingular-isogeny-expander\"]').click(); }")
            pg.wait_for_timeout(1800)
            pg.go_back()
            pg.wait_for_timeout(1500)
            compare("home -> isogeny card -> browser Back", pg.evaluate(SNAP))
            ctx.close()

            # C: genus-2 history case
            ctx, pg = new_page()
            pg.goto(base + "/", wait_until="load")
            pg.wait_for_timeout(1000)
            pg.evaluate("() => { document.querySelector('a.card[href=\"/supersingular-isogeny-expander\"]').click(); }")
            pg.wait_for_timeout(1800)
            click_back(pg)
            pg.evaluate("() => { document.querySelector('a.card[href=\"/genus2-richelot-humbert\"]').click(); }")
            pg.wait_for_timeout(1800)
            click_back(pg)
            compare("home -> isogeny -> <- index -> genus-2 -> <- index lands on home", pg.evaluate(SNAP))
            ctx.close()

            ctx, pg = new_page()
            pg.goto(base + "/", wait_until="load")
            pg.wait_for_timeout(1000)
            pg.evaluate("() => { document.querySelector('a.card[href=\"/genus2-richelot-humbert\"]').click(); }")
            pg.wait_for_timeout(1800)
            click_back(pg)
            compare("home -> genus-2 card -> <- index lands on home", pg.evaluate(SNAP))
            ctx.close()

            # D: hubs
            for hub in HUBS:
                ctx, pg = new_page()
                pg.goto(base + hub, wait_until="load")
                pg.wait_for_timeout(800)
                hrefs = pg.evaluate("() => Array.from(document.querySelectorAll('.silo-nav a')).map(a => a.getAttribute('href'))")
                if not hrefs or hrefs[0] != "/":
                    failures.append("hub %s Explore link is %r" % (hub, hrefs[:1]))
                    print("FAIL " + failures[-1])
                pg.goto(base + "/", wait_until="load")
                pg.wait_for_timeout(1000)
                compare("hub %s -> Explore / shows full home" % hub, pg.evaluate(SNAP))
                ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    if errors:
        print("FAIL page errors: %r" % errors[:5])
        failures.append("page errors")
    if failures:
        print("FAIL test_nav_return_browser: %d failure(s)" % len(failures))
        sys.exit(1)
    print("PASS test_nav_return_browser: all viewer and hub returns show the full home page")


if __name__ == "__main__":
    main()
