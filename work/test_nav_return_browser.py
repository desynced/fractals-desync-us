#!/usr/bin/env python3
"""v2.1.1 navigation regression: returning to the index from every viewer.

Checks, in headless Chromium against local site/:
  A. Direct load of each of the 18 viewer URLs, then the viewer's <- index
     button: URL becomes / and the home page shows the same elements as a
     direct load of / (silo nav, Start Here, flagship link, theme toggle,
     skip link, PQC Academy link, cards).
  B. Direct load of /supersingular-isogeny-expander, then browser Back after
     returning with <- index, and / -> viewer card -> browser Back.
  C. genus-2 history case: / -> isogeny card -> <- index -> genus-2 card ->
     <- index must land on / and not on the isogeny expander.
  D. Reading hubs: the Explore link points at / and loads the full home page.
Lean: one browser, one page, DOM clicks, waits on DOM state only, no fixed
sleeps and no screenshot retries.
Speed: the <- index button is wired only after the viewer compiles its
WebGL2 shaders, and SwiftShader shader compilation costs seconds per viewer.
This test checks navigation and the home DOM, not pixels, so an init script
makes shader compilation and program linking report success immediately.
The real viewer modules, back-button bindings, and app router still run.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import os
import sys
import time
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
    "slh-dsa-hypertree", "falcon-fndsa-lattice", "fhe-noise-budget-cliff", "tropical-padic-tree",
]
HUBS = ["/findings", "/research", "/teach", "/learn/pqc", "/learn/investigate/entry-04/", "/labs", "/verify", "/benchmarks"]

# Skip the slow SwiftShader shader compile/link work; report success so each
# viewer finishes mount() and binds its <- index button right away.
SKIP_SHADER_COMPILE = r'''
(() => {
  for (const C of [self.WebGL2RenderingContext, self.WebGLRenderingContext]) {
    if (!C) continue;
    const P = C.prototype;
    P.compileShader = function () {};
    P.linkProgram = function () {};
    const gsp = P.getShaderParameter;
    P.getShaderParameter = function (s, k) { return k === 0x8B81 ? true : gsp.call(this, s, k); };
    const gpp = P.getProgramParameter;
    P.getProgramParameter = function (p, k) { return k === 0x8B82 ? true : gpp.call(this, p, k); };
  }
})();
'''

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

HOME_READY = "() => location.pathname === '/' && !document.body.classList.contains('in-viewer') && document.querySelectorAll('#dirGroups a.card').length === 18 && !!document.querySelector('.silo-nav')"


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def translate_path(self, path):
        p = super().translate_path(path)
        if not os.path.exists(p) and not os.path.splitext(p)[1]:
            if os.path.exists(p + ".html"):
                return p + ".html"
        return p


def wait_home(page):
    page.wait_for_function(HOME_READY, timeout=20000)


def open_url(page, url):
    page.goto(url, wait_until="domcontentloaded", timeout=30000)


def wait_back(page):
    page.wait_for_selector("#stage .back-btn", state="attached", timeout=20000)


def click_back(page):
    wait_back(page)
    try:
        page.evaluate("() => { document.querySelector('#stage .back-btn').click(); }")
    except Exception:
        pass  # a history navigation can destroy the execution context
    wait_home(page)


def click_card(page, slug):
    sel = 'a.card[href="/%s"]' % slug
    page.wait_for_selector(sel, state="visible", timeout=20000)
    page.evaluate("(s) => { document.querySelector(s).click(); }", sel)
    page.wait_for_function("(s) => location.pathname === '/' + s && !!document.querySelector('#stage .back-btn')", arg=slug, timeout=20000)


def main():
    from playwright.sync_api import sync_playwright

    started = time.time()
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
            ctx = browser.new_context(viewport={"width": 1280, "height": 860})
            ctx.add_init_script(SKIP_SHADER_COMPILE)
            pg = ctx.new_page()
            pg.set_default_timeout(20000)
            pg.on("pageerror", lambda e: errors.append(str(e)))

            open_url(pg, base + "/")
            wait_home(pg)
            home = pg.evaluate(SNAP)
            for sel in ['.silo-nav', '.dir-start-here', '.dir-flagship', '.index-theme-toggle', '.skip-link']:
                assert home[sel] == 'visible', "baseline home missing " + sel
            assert home['cards'] == 18, "baseline home card count %r" % home['cards']

            def compare(label, snap):
                diffs = [k for k in home if k != 'path' and snap.get(k) != home[k]]
                if snap.get('path') != '/' or diffs:
                    failures.append("%s: path=%s diffs=%s" % (label, snap.get('path'), {k: (home[k], snap.get(k)) for k in diffs}))
                    print("FAIL " + failures[-1], flush=True)
                else:
                    print("PASS " + label, flush=True)

            # A: direct viewer load -> <- index
            for slug in SLUGS:
                open_url(pg, base + "/" + slug)
                click_back(pg)
                compare("direct /%s -> <- index shows full home" % slug, pg.evaluate(SNAP))

            # B: browser Back
            open_url(pg, base + "/")
            wait_home(pg)
            open_url(pg, base + "/supersingular-isogeny-expander")
            wait_back(pg)
            pg.go_back(wait_until="domcontentloaded")
            wait_home(pg)
            compare("home -> direct isogeny load -> browser Back", pg.evaluate(SNAP))

            open_url(pg, base + "/")
            wait_home(pg)
            click_card(pg, "supersingular-isogeny-expander")
            pg.go_back(wait_until="domcontentloaded")
            wait_home(pg)
            compare("home -> isogeny card -> browser Back", pg.evaluate(SNAP))

            # C: genus-2 history case
            open_url(pg, base + "/")
            wait_home(pg)
            click_card(pg, "supersingular-isogeny-expander")
            click_back(pg)
            click_card(pg, "genus2-richelot-humbert")
            click_back(pg)
            compare("home -> isogeny -> <- index -> genus-2 -> <- index lands on home", pg.evaluate(SNAP))

            open_url(pg, base + "/")
            wait_home(pg)
            click_card(pg, "genus2-richelot-humbert")
            click_back(pg)
            compare("home -> genus-2 card -> <- index lands on home", pg.evaluate(SNAP))

            # D: hubs
            for hub in HUBS:
                open_url(pg, base + hub)
                pg.wait_for_selector(".silo-nav a", state="attached", timeout=20000)
                hrefs = pg.evaluate("() => Array.from(document.querySelectorAll('.silo-nav a')).map(a => a.getAttribute('href'))")
                if not hrefs or hrefs[0] != "/":
                    failures.append("hub %s Explore link is %r" % (hub, hrefs[:1]))
                    print("FAIL " + failures[-1], flush=True)
                open_url(pg, base + "/")
                wait_home(pg)
                compare("hub %s -> Explore / shows full home" % hub, pg.evaluate(SNAP))
            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    if errors:
        print("FAIL page errors: %r" % errors[:5])
        failures.append("page errors")
    elapsed = time.time() - started
    if failures:
        print("FAIL test_nav_return_browser: %d failure(s) in %.1fs" % (len(failures), elapsed))
        sys.exit(1)
    print("PASS test_nav_return_browser: all viewer and hub returns show the full home page (%.1fs)" % elapsed)


if __name__ == "__main__":
    main()
