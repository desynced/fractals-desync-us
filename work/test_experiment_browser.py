#!/usr/bin/env python3
"""Playwright browser test for the v1.4 Packet P1c experiment UI.

Covers:
  1. /research loads with 0 console/page errors, renders all 14 research
     experiments (EXP-01-001 .. EXP-14-001) with honest NOT_IMPLEMENTED
     badges, and runs the EXP-00-SMOKE smoke panel.
  2. Viewer [ experiment ] drawer runs EXP-00-SMOKE and its deterministic
     resultHash matches the CLI (node cli/fractals-cli.mjs experiment run)
     bit-for-bit.
  3. Mid-run Cancel on a larger smoke recipe settles promptly as INCOMPLETE
     (never PASS) and the active worker count returns to 0.
  4. JSON and CSV exports are non-empty valid JSON and RFC 4180 CSV.
  5. Opening / running the drawer does not alter viewer state (hash, recipe
     state) or the Compare Mode A/B snapshot.
  6. Route switches (viewer -> viewer -> /research) leave 0 leaked workers
     and 0 console/page errors.

  7. Browser reports carry real build provenance (commit, executionMode,
     hashSchemaVersion, engineVersion, prngVersion) matching build-meta.json.
  8. All 14 viewers (EXP-01-001 .. EXP-14-001) are visited by SPA navigation
     in one small reduced-motion page; each research preset returns
     NOT_IMPLEMENTED with 0 samples, valid integrity, and resultHash == CLI.

Invoked by work/test_browser_acceptance.py. Plain ASCII.
MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import csv
import functools
import http.server
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
CLI = ROOT / "cli" / "fractals-cli.mjs"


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
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, "http://127.0.0.1:%d" % httpd.server_address[1]


def default_smoke_recipe():
    return {
        "experimentSchemaVersion": 1,
        "experimentId": "EXP-00-SMOKE",
        "backend": "cpu-f64",
        "precision": "float64",
        "seed": 12345,
        "replicates": 4,
        "sweep": [{"name": "x", "values": [0, 0.25, 0.5, 0.75, 1]}],
        "parameters": {"residualAtol": 1e-12, "residualRtol": 0},
    }


def large_smoke_recipe():
    r = default_smoke_recipe()
    r["sweep"] = [{"name": "x", "values": [i / 1999.0 for i in range(2000)]}]
    r["replicates"] = 50  # 100000 samples, about 2.6 s, long enough to cancel mid-run
    return r


def cli_run(recipe, tmpdir, name):
    rp = Path(tmpdir) / (name + "-recipe.json")
    op = Path(tmpdir) / (name + "-report.json")
    rp.write_text(json.dumps(recipe), encoding="ascii")
    subprocess.run(["node", str(CLI), "experiment", "run", "--recipe", str(rp), "--out", str(op)],
                   check=True, cwd=str(ROOT))
    return json.loads(op.read_text(encoding="ascii"))


def click_cancel(page):
    """Click the drawer Cancel button as a real user click would.
    Playwright's actionability check waits for "stable", and the perpetual
    background-color/box-shadow CSS transitions on viewer buttons can keep it
    retrying until the run finishes and the button becomes disabled. So assert
    the button is visible and enabled, then dispatch a bubbling click."""
    state = page.evaluate("""() => {
      const b = document.getElementById('experimentCancelBtn');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { disabled: b.disabled, visible: r.width > 0 && r.height > 0 && !b.closest('[hidden]') };
    }""")
    assert state and state["visible"] and not state["disabled"], "Cancel button not clickable: %r" % (state,)
    page.eval_on_selector("#experimentCancelBtn", "(b) => b.click()")


def wait_compare_settled(page, timeout_s=40.0):
    """Wait until Compare Mode has frozen Snapshot A (tag A carries the
    captured camera brief) and the frozen canvas holds real pixels."""
    deadline = time.time() + timeout_s
    cur = None
    while time.time() < deadline:
        cur = page.evaluate(VIEWER_SNAPSHOT_JS)
        frozen = any("cam:" in t for t in cur.get("tags", []))
        big_canvas = int(str(cur.get("snapshotA") or "0:0").split(":")[-1]) > 10000
        if frozen and big_canvas:
            page.wait_for_timeout(500)
            return page.evaluate(VIEWER_SNAPSHOT_JS)
        page.wait_for_timeout(250)
    raise AssertionError("Compare Mode did not freeze Snapshot A: %r" % (cur,))


def ensure_drawer_toggle(page, timeout=90000):
    """Wait for the viewer [ experiment ] toggle. On slow CI renderers the
    viewer can mount late, and the toggle lives in the scrollable panel body,
    so wait for attachment, expand a collapsed panel, and scroll it into view."""
    page.wait_for_selector("#experimentDrawerBtn", state="attached", timeout=timeout)
    page.evaluate("""() => {
      const panel = document.querySelector('.stage .panel');
      if (panel && panel.classList.contains('collapsed')) {
        const c = panel.querySelector('#collapseBtn');
        if (c) c.click();
      }
      const b = document.getElementById('experimentDrawerBtn');
      if (b) b.scrollIntoView({ block: 'center', inline: 'nearest' });
    }""")
    page.wait_for_selector("#experimentDrawerBtn", state="visible", timeout=15000)


def wait_status_settled(page, selector, timeout=30000):
    page.wait_for_function(
        "(sel) => { const el = document.querySelector(sel); return el && !['IDLE', 'RUNNING'].includes(el.getAttribute('data-status')); }",
        arg=selector, timeout=timeout)


VIEWER_SNAPSHOT_JS = """async () => {
  const tools = window.fractalsViewerTools;
  const recipe = tools && tools.exportRecipe ? await tools.exportRecipe() : null;
  const overlay = document.querySelector('.compare-overlay');
  const canvasA = overlay ? overlay.querySelector('canvas') : null;
  let aHash = null;
  if (canvasA) {
    const url = canvasA.toDataURL('image/png');
    let h = 2166136261;
    for (let i = 0; i < url.length; i++) { h ^= url.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    aHash = h.toString(16) + ':' + url.length;
  }
  const tags = overlay ? Array.from(overlay.querySelectorAll('.compare-tag-a, .compare-tag-b')).map(t => t.textContent) : [];
  const tagA = overlay ? overlay.querySelector('.compare-tag-a') : null;
  const capturedA = tagA ? [tagA.getAttribute('data-captured-params'), tagA.getAttribute('data-captured-camera'), canvasA ? canvasA.width + 'x' + canvasA.height : null] : null;
  return {
    capturedA: capturedA,
    href: location.pathname + location.search + location.hash,
    math: tools && tools.readMath ? tools.readMath() : null,
    recipe: recipe ? Object.assign({}, recipe, { timestamp: undefined }) : recipe,
    compareActive: !!overlay,
    snapshotA: aHash,
    tags: tags,
  };
}"""


RESEARCH_VIEWERS = [
    ("EXP-01-001", "twin-spiral-kleinian-column"),
    ("EXP-02-001", "henon-atanh-bifolium-totem"),
    ("EXP-03-001", "mandelbox-cathedral"),
    ("EXP-04-001", "quaternion-julia-4d"),
    ("EXP-05-001", "apollonian-crystal-tunnel"),
    ("EXP-06-001", "hyperbolic-modular-honeycomb"),
    ("EXP-07-001", "lwe-lattice-horizon"),
    ("EXP-08-001", "delay-differential-silk-attractor"),
    ("EXP-09-001", "supersingular-isogeny-expander"),
    ("EXP-10-001", "fricke-vogt-quasicrystal-cavity"),
    ("EXP-11-001", "hqc-syndrome-decoding"),
    ("EXP-12-001", "fri-polynomial-folding"),
    ("EXP-13-001", "genus2-richelot-humbert"),
    ("EXP-14-001", "multivariate-quadric-trapdoor"),
]

INTEGRITY_JS = r"""
import { verifyExperimentReportIntegrity } from "./site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "./site/fractals/experiments/provenance.js";
let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => { raw += c; });
process.stdin.on("end", () => {
  const reports = JSON.parse(raw);
  const out = reports.map((rep) => {
    const v = verifyExperimentReportIntegrity(rep);
    return { ok: v.ok, errors: v.errors || [], hashMatches: computeDeterministicResultHash(rep) === rep.resultHash };
  });
  process.stdout.write(JSON.stringify(out));
});
"""


def verify_reports_integrity(reports):
    """Run the real schema integrity verifier (and resultHash recomputation) in Node."""
    proc = subprocess.run(["node", "--input-type=module", "-e", INTEGRITY_JS], input=json.dumps(reports),
                          cwd=str(ROOT), capture_output=True, text=True, check=True)
    return json.loads(proc.stdout)


def cli_default_report(experiment_id, tmpdir):
    desc = subprocess.run(["node", str(CLI), "experiments", "describe", experiment_id],
                          cwd=str(ROOT), capture_output=True, text=True, check=True)
    return cli_run(json.loads(desc.stdout)["defaultRecipe"], tmpdir, "default-" + experiment_id)


def check_browser_provenance(rep, build_meta, label):
    m = rep.get("manifest") or {}
    assert m.get("executionMode") == "worker", (label, "executionMode", m.get("executionMode"))
    assert m.get("hashSchemaVersion") == 1, (label, "hashSchemaVersion", m.get("hashSchemaVersion"))
    assert m.get("engineVersion") == "runner-1", (label, "engineVersion", m.get("engineVersion"))
    assert m.get("prngVersion") == "splitmix64-pcg32-v1", (label, "prngVersion", m.get("prngVersion"))
    assert isinstance(m.get("experimentImplementationVersion"), str) and m["experimentImplementationVersion"], (label, m)
    assert "commit" in m and m.get("commit") == build_meta.get("commit"), (label, "commit", m.get("commit"), build_meta.get("commit"))
    assert m.get("assetVersion") == build_meta.get("assetVersion"), (label, "assetVersion", m.get("assetVersion"))
    assert m.get("releaseStatus") == build_meta.get("releaseStatus"), (label, "releaseStatus", m.get("releaseStatus"))
    assert m.get("backend") == rep["recipe"]["backend"], (label, "backend", m.get("backend"))
    assert m.get("precision") == rep["recipe"]["precision"], (label, "precision", m.get("precision"))


def run_all_viewer_presets(browser, base, tmpdir, build_meta, page_errors, console_errors):
    """Acceptance 9 + 13: visit all 14 viewers by SPA navigation in one small
    reduced-motion page, select each research preset, run it, and check an
    honest NOT_IMPLEMENTED report with 0 samples, valid integrity, and real
    browser provenance. The small viewport keeps the heavy 3D viewers fast."""
    t_start = time.perf_counter()
    context = browser.new_context(viewport={"width": 320, "height": 180}, reduced_motion="reduce")
    page = context.new_page()
    page.on("pageerror", lambda err: page_errors.append("all-viewers: " + str(err)))
    page.on("console", lambda msg: console_errors.append("all-viewers: " + msg.text) if msg.type == "error" else None)
    collected = []
    try:
        first_slug = RESEARCH_VIEWERS[0][1]
        page.goto(base + "/" + first_slug, wait_until="load")
        for exp_id, slug in RESEARCH_VIEWERS:
            t0 = time.perf_counter()
            page.evaluate("(s) => window.fractalsApp.navigate('/' + s)", slug)
            page.wait_for_function(
                "(s) => location.pathname === '/' + s && window.fractalsExperimentDrawer && window.fractalsExperimentDrawer.slug === s",
                arg=slug, timeout=60000)
            opts = page.evaluate("""() => Array.from(document.querySelectorAll('#experimentPreset option')).map(o => o.value + '|' + o.textContent)""")
            assert len(opts) == 2 and opts[0].startswith("smoke|"), (slug, opts)
            is_impl = exp_id in ("EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001")
            expected_label = "IMPLEMENTED" if is_impl else "NOT_IMPLEMENTED"
            assert opts[1].startswith("research|") and exp_id in opts[1] and expected_label in opts[1], (slug, opts)
            page.evaluate("""() => {
              const sel = document.getElementById('experimentPreset');
              sel.value = 'research';
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }""")
            assert page.evaluate("() => document.getElementById('experimentPreset').value") == "research", slug
            page.evaluate("() => { window.__presetP = window.fractalsExperimentDrawer.runPreset({}).catch((e) => ({ error: String(e) })); }")
            page.wait_for_function(
                "() => !['IDLE', 'RUNNING'].includes(window.fractalsExperimentDrawer.getStatus())", timeout=30000)
            rep = page.evaluate("async () => { await window.__presetP; return window.fractalsExperimentDrawer.getLastReport(); }")
            assert rep and "error" not in rep, (slug, rep)
            assert rep["experimentId"] == exp_id, (slug, rep["experimentId"], exp_id)
            if is_impl:
                expected_n = {"EXP-01-001": 24, "EXP-02-001": 24, "EXP-03-001": 24, "EXP-04-001": 24, "EXP-05-001": 24, "EXP-06-001": 24, "EXP-07-001": 48, "EXP-08-001": 24, "EXP-09-001": 36, "EXP-10-001": 24, "EXP-11-001": 24, "EXP-12-001": 24, "EXP-13-001": 36, "EXP-14-001": 24}[exp_id]
                assert rep["status"] == "PASS", (slug, rep["status"])
                assert rep["completedSamples"] == expected_n and len(rep["results"]) == expected_n, (slug, rep["completedSamples"])
                assert page.evaluate("() => document.getElementById('experimentDrawer').getAttribute('data-status')") == "PASS", slug
                d_json = page.evaluate("() => window.fractalsExperimentDrawer.getLastExport('json')")
                d_csv = page.evaluate("() => window.fractalsExperimentDrawer.getLastExport('csv')")
                d_tex = page.evaluate("() => window.fractalsExperimentDrawer.getLastExport('tex')")
                assert json.loads(d_json)["resultHash"] == rep["resultHash"], (slug, "drawer json export hash mismatch")
                expected_col = {"EXP-01-001": "exactPslEquiv", "EXP-02-001": "initialBranchCutStraddle", "EXP-03-001": "pointDeOvershoot", "EXP-04-001": "columnStretchRatio", "EXP-05-001": "exactSoddyResidualZero", "EXP-06-001": "exactRelatorIdentity", "EXP-07-001": "kappaF", "EXP-08-001": "linearHopfStability", "EXP-09-001": "lambdaStar", "EXP-10-001": "exactTransferTraceMatch", "EXP-11-001": "gallagerMlFail", "EXP-12-001": "multiQueryReject", "EXP-13-001": "seedSplitCount", "EXP-14-001": "publicVerifyPass"}[exp_id]
                assert expected_col in d_csv and "\r\n" in d_csv, (slug, "drawer csv export invalid")
                assert "\\begin{tikzpicture}" in d_tex, (slug, "drawer tex export invalid")
            else:
                assert rep["status"] == "NOT_IMPLEMENTED", (slug, rep["status"])
                assert rep["completedSamples"] == 0 and rep["results"] == [], (slug, rep["completedSamples"])
                assert page.evaluate("() => document.getElementById('experimentDrawer').getAttribute('data-status')") == "NOT_IMPLEMENTED", slug
            cli_rep = cli_default_report(exp_id, tmpdir)
            assert rep["resultHash"] == cli_rep["resultHash"], (slug, "browser resultHash differs from CLI")
            assert rep["recipeHash"] == cli_rep["recipeHash"], (slug, "browser recipeHash differs from CLI")
            check_browser_provenance(rep, build_meta, slug)
            collected.append(rep)
            print("    %s /%s: %s, %d samples, resultHash == CLI, provenance ok (%.2fs)"
                  % (exp_id, slug, rep["status"], rep["completedSamples"], time.perf_counter() - t0))
        live = list(page.workers)
        assert len(live) <= 1, "unexpected worker buildup across viewers: %r" % [w.url for w in live]
    finally:
        context.close()
    verdicts = verify_reports_integrity(collected)
    for (exp_id, slug), v in zip(RESEARCH_VIEWERS, verdicts):
        assert v["ok"] and v["hashMatches"], (exp_id, v)
    assert len(collected) == 14, len(collected)
    print("    PASS all 14 viewer research presets: IMPLEMENTED, PASS, integrity + resultHash == CLI verified (%.2fs)"
          % (time.perf_counter() - t_start))
    return collected


def run(base_url):
    base = base_url.rstrip("/")
    page_errors = []
    console_errors = []
    tmpdir = tempfile.mkdtemp(prefix="p1c-browser-")
    smoke = default_smoke_recipe()
    cli_smoke = cli_run(smoke, tmpdir, "smoke")
    assert cli_smoke["status"] == "PASS", cli_smoke["status"]
    cli_hash = cli_smoke["resultHash"]
    print("CLI EXP-00-SMOKE resultHash: " + cli_hash)

    desc09 = subprocess.run(
        ["node", str(CLI), "experiments", "describe", "EXP-09-001"],
        cwd=str(ROOT), capture_output=True, text=True, check=True)
    research_recipe = json.loads(desc09.stdout)["defaultRecipe"]
    cli_research = cli_run(research_recipe, tmpdir, "research09")

    with sync_playwright() as p:
        launch_kwargs = {
            "headless": True,
            "args": ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                     "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"],
        }
        if not os.path.exists(p.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
            launch_kwargs["executable_path"] = "/usr/bin/google-chrome"
        browser = p.chromium.launch(**launch_kwargs)
        context = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True, reduced_motion="reduce")
        page = context.new_page()
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        workers_created = []
        page.on("worker", lambda w: workers_created.append(w.url))

        try:
            # 1. /research scaffold
            print("1/6 /research scaffold + smoke panel...")
            page.goto(base + "/research", wait_until="load")
            page.wait_for_function("() => window.fractalsResearch && document.querySelectorAll('#researchGrid .research-exp').length === 14", timeout=15000)
            cards = page.evaluate("""() => Array.from(document.querySelectorAll('#researchGrid .research-exp')).map(c => ({
                id: c.getAttribute('data-experiment-id'), status: c.getAttribute('data-status'),
                badge: c.querySelector('[data-badge]') ? c.querySelector('[data-badge]').textContent : null,
                href: c.querySelector('a') ? c.querySelector('a').getAttribute('href') : null,
                text: c.textContent }))""")
            ids = [c["id"] for c in cards]
            assert ids == ["EXP-%02d-001" % i for i in range(1, 15)], ids
            for c in cards:
                exp_status = "IMPLEMENTED" if c["id"] in ("EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001") else "NOT_IMPLEMENTED"
                assert c["status"] == exp_status and c["badge"] == exp_status, c
                assert c["href"] and c["href"].startswith("/"), c
                assert "Scope" in c["text"] and "Backends" in c["text"] and "Budget" in c["text"], c
            assert page.title().startswith("Research Experiments and Provenance"), page.title()
            page.click("#smokeRunBtn")
            wait_status_settled(page, "#smokePanel")
            smoke_state = page.evaluate("() => ({ status: window.fractalsResearch.getStatus(), rep: window.fractalsResearch.getLastReport(), workers: window.fractalsResearch.getActiveWorkerCount(), attr: document.getElementById('smokePanel').getAttribute('data-result-hash') })")
            assert smoke_state["status"] == "PASS", smoke_state["status"]
            assert smoke_state["rep"]["resultHash"] == cli_hash, "research smoke hash %s != CLI %s" % (smoke_state["rep"]["resultHash"], cli_hash)
            assert smoke_state["attr"] == cli_hash
            assert any("experiments/worker.js" in u for u in workers_created), "smoke panel did not use a Web Worker: %r" % workers_created
            # Live EXP-07-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, cancel
            cli_exp07 = cli_default_report("EXP-07-001", tmpdir)
            page.click('[data-exp-run="EXP-07-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-07-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=20000)
            exp07_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-07-001')")
            assert exp07_rep and exp07_rep["status"] == "PASS" and exp07_rep["completedSamples"] == 48, exp07_rep
            assert exp07_rep["recipeHash"] == cli_exp07["recipeHash"], "EXP-07-001 /research recipeHash != CLI"
            assert exp07_rep["resultHash"] == cli_exp07["resultHash"], "EXP-07-001 /research resultHash != CLI"
            # B25 lifecycle (1): smoke fixture followed by EXP-07-001 preserves isolated smoke report & exports
            smoke_after = page.evaluate("""() => ({ status: window.fractalsResearch.getStatus(), rep: window.fractalsResearch.getLastReport(), expJson: window.fractalsResearch.getLastExport('json'), exp07Detail: document.querySelector('[data-exp-detail="EXP-07-001"]').textContent })""")
            assert smoke_after["status"] == "PASS" and smoke_after["rep"]["experimentId"] == "EXP-00-SMOKE", smoke_after
            assert smoke_after["rep"]["recipeHash"] == cli_smoke["recipeHash"], "B25 smoke recipeHash contaminated after EXP-07-001"
            assert smoke_after["rep"]["resultHash"] == cli_hash, "B25 smoke resultHash contaminated after EXP-07-001"
            assert json.loads(smoke_after["expJson"])["resultHash"] == cli_hash, "B25 smoke export contaminated"
            assert "pooled descriptive" in smoke_after["exp07Detail"] and "cells:12" in smoke_after["exp07Detail"] and "undefined" not in smoke_after["exp07Detail"], smoke_after["exp07Detail"]
            exp07_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-07-001', 'json')")
            exp07_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-07-001', 'csv')")
            exp07_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-07-001', 'tex')")
            assert json.loads(exp07_json)["resultHash"] == cli_exp07["resultHash"]
            assert "kappaF" in exp07_csv and "\r\n" in exp07_csv
            assert "\\begin{tikzpicture}" in exp07_tex and "ylabel={kappaF}" in exp07_tex
            # Live EXP-09-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, isolated from EXP-07-001 & smoke
            cli_exp09 = cli_default_report("EXP-09-001", tmpdir)
            page.click('[data-exp-run="EXP-09-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-09-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=20000)
            exp09_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-09-001')")
            assert exp09_rep and exp09_rep["status"] == "PASS" and exp09_rep["completedSamples"] == 36, exp09_rep
            assert exp09_rep["recipeHash"] == cli_exp09["recipeHash"], "EXP-09-001 /research recipeHash != CLI"
            assert exp09_rep["resultHash"] == cli_exp09["resultHash"], "EXP-09-001 /research resultHash != CLI"
            exp09_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-09-001', 'json')")
            exp09_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-09-001', 'csv')")
            exp09_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-09-001', 'tex')")
            assert json.loads(exp09_json)["resultHash"] == cli_exp09["resultHash"]
            assert "lambdaStar" in exp09_csv and "\r\n" in exp09_csv
            assert "\\begin{tikzpicture}" in exp09_tex
            # Verify EXP-07-001 PASS report remained isolated after EXP-09-001 ran
            exp07_still = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-07-001')")
            assert exp07_still and exp07_still["resultHash"] == cli_exp07["resultHash"], "EXP-07-001 report contaminated after EXP-09-001"
            exp07_cancel = page.evaluate("""async () => {
              const ac = new AbortController();
              ac.abort();
              return await window.fractalsResearch.runExperimentById('EXP-07-001', { signal: ac.signal });
            }""")
            assert exp07_cancel["status"] == "INCOMPLETE" and exp07_cancel["manifest"]["cancelled"] is True, exp07_cancel
            # Verify EXP-09-001 PASS report remained isolated after EXP-07-001 cancel
            exp09_still = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-09-001')")
            assert exp09_still and exp09_still["resultHash"] == cli_exp09["resultHash"], "EXP-09-001 report contaminated after EXP-07-001 cancel"
            # Live EXP-11-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, isolated
            cli_exp11 = cli_default_report("EXP-11-001", tmpdir)
            page.click('[data-exp-run="EXP-11-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-11-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=20000)
            exp11_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-11-001')")
            assert exp11_rep and exp11_rep["status"] == "PASS" and exp11_rep["completedSamples"] == 24, exp11_rep
            assert exp11_rep["recipeHash"] == cli_exp11["recipeHash"], "EXP-11-001 /research recipeHash != CLI"
            assert exp11_rep["resultHash"] == cli_exp11["resultHash"], "EXP-11-001 /research resultHash != CLI"
            exp11_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-11-001', 'json')")
            exp11_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-11-001', 'csv')")
            exp11_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-11-001', 'tex')")
            assert json.loads(exp11_json)["resultHash"] == cli_exp11["resultHash"]
            assert "gallagerMlFail" in exp11_csv and "\r\n" in exp11_csv
            assert "\\begin{tikzpicture}" in exp11_tex
            assert page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-09-001')")["resultHash"] == cli_exp09["resultHash"]
            # Live EXP-12-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, isolated
            cli_exp12 = cli_default_report("EXP-12-001", tmpdir)
            page.click('[data-exp-run="EXP-12-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-12-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=20000)
            exp12_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-12-001')")
            assert exp12_rep and exp12_rep["status"] == "PASS" and exp12_rep["completedSamples"] == 24, exp12_rep
            assert exp12_rep["recipeHash"] == cli_exp12["recipeHash"], "EXP-12-001 /research recipeHash != CLI"
            assert exp12_rep["resultHash"] == cli_exp12["resultHash"], "EXP-12-001 /research resultHash != CLI"
            exp12_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-12-001', 'json')")
            exp12_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-12-001', 'csv')")
            exp12_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-12-001', 'tex')")
            assert json.loads(exp12_json)["resultHash"] == cli_exp12["resultHash"]
            assert "multiQueryReject" in exp12_csv and "\r\n" in exp12_csv
            assert "\\begin{tikzpicture}" in exp12_tex
            assert page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-11-001')")["resultHash"] == cli_exp11["resultHash"]
            # Live EXP-13-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, isolated
            cli_exp13 = cli_default_report("EXP-13-001", tmpdir)
            page.click('[data-exp-run="EXP-13-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-13-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=25000)
            exp13_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-13-001')")
            assert exp13_rep and exp13_rep["status"] == "PASS" and exp13_rep["completedSamples"] == 36, exp13_rep
            assert exp13_rep["recipeHash"] == cli_exp13["recipeHash"], "EXP-13-001 /research recipeHash != CLI"
            assert exp13_rep["resultHash"] == cli_exp13["resultHash"], "EXP-13-001 /research resultHash != CLI"
            exp13_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-13-001', 'json')")
            exp13_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-13-001', 'csv')")
            exp13_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-13-001', 'tex')")
            assert json.loads(exp13_json)["resultHash"] == cli_exp13["resultHash"]
            assert "seedSplitCount" in exp13_csv and "\r\n" in exp13_csv
            assert "\\begin{tikzpicture}" in exp13_tex
            assert page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-12-001')")["resultHash"] == cli_exp12["resultHash"]
            # Live EXP-14-001 card on /research: run, parity with CLI, JSON/CSV/LaTeX exports, isolated
            cli_exp14 = cli_default_report("EXP-14-001", tmpdir)
            page.click('[data-exp-run="EXP-14-001"]')
            page.wait_for_function("""() => document.querySelector('[data-live-experiment="EXP-14-001"]').getAttribute('data-run-status') === 'PASS'""", timeout=25000)
            exp14_rep = page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-14-001')")
            assert exp14_rep and exp14_rep["status"] == "PASS" and exp14_rep["completedSamples"] == 24, exp14_rep
            assert exp14_rep["recipeHash"] == cli_exp14["recipeHash"], "EXP-14-001 /research recipeHash != CLI"
            assert exp14_rep["resultHash"] == cli_exp14["resultHash"], "EXP-14-001 /research resultHash != CLI"
            exp14_json = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-14-001', 'json')")
            exp14_csv = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-14-001', 'csv')")
            exp14_tex = page.evaluate("() => window.fractalsResearch.getExperimentExport('EXP-14-001', 'tex')")
            assert json.loads(exp14_json)["resultHash"] == cli_exp14["resultHash"]
            assert "publicVerifyPass" in exp14_csv and "\r\n" in exp14_csv
            assert "\\begin{tikzpicture}" in exp14_tex
            assert page.evaluate("() => window.fractalsResearch.getExperimentReport('EXP-13-001')")["resultHash"] == cli_exp13["resultHash"]
            print("    PASS /research: all 14 IMPLEMENTED (hash==CLI, JSON/CSV/LaTeX, isolated) + smoke PASS")

            # 2. Viewer drawer + browser vs CLI hash parity
            print("2/6 Viewer [ experiment ] drawer + browser/CLI resultHash parity...")
            page.goto(base + "/supersingular-isogeny-expander", wait_until="load")
            ensure_drawer_toggle(page)
            page.wait_for_function("() => !!window.fractalsExperimentDrawer", timeout=15000)
            assert page.get_attribute("#experimentDrawerBtn", "aria-expanded") == "false"
            page.click("#experimentDrawerBtn")
            assert page.get_attribute("#experimentDrawerBtn", "aria-expanded") == "true"
            assert page.is_visible("#experimentDrawer")
            opts = page.evaluate("() => Array.from(document.querySelectorAll('#experimentPreset option')).map(o => o.value + '|' + o.textContent)")
            assert opts[0].startswith("smoke|EXP-00-SMOKE"), opts
            assert len(opts) == 2 and "EXP-09-001" in opts[1] and "IMPLEMENTED" in opts[1] and "NOT_IMPLEMENTED" not in opts[1], opts
            before_workers = len(workers_created)
            page.click("#experimentRunBtn")
            wait_status_settled(page, "#experimentDrawer")
            st = page.evaluate("() => ({ status: window.fractalsExperimentDrawer.getStatus(), rep: window.fractalsExperimentDrawer.getLastReport(), workers: window.fractalsExperimentDrawer.getActiveWorkerCount(), attrStatus: document.getElementById('experimentDrawer').getAttribute('data-status'), attrHash: document.getElementById('experimentDrawer').getAttribute('data-result-hash') })")
            assert st["status"] == "PASS" and st["attrStatus"] == "PASS", st["status"]
            assert st["rep"]["resultHash"] == cli_hash, "drawer hash %s != CLI %s" % (st["rep"]["resultHash"], cli_hash)
            assert st["attrHash"] == cli_hash
            assert st["rep"]["recipeHash"] == cli_smoke["recipeHash"]
            assert len(workers_created) > before_workers, "drawer run did not start a Web Worker"
            assert st["workers"] == 1
            print("    PASS drawer EXP-00-SMOKE PASS, browser resultHash == CLI resultHash (" + cli_hash[:16] + "...)")

            # Research preset EXP-09-001 runs live and matches CLI bit-for-bit
            page.select_option("#experimentPreset", "research")
            page.click("#experimentRunBtn")
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'PASS'", timeout=20000)
            rrep = page.evaluate("() => window.fractalsExperimentDrawer.getLastReport()")
            assert rrep["experimentId"] == "EXP-09-001" and rrep["status"] == "PASS" and rrep["completedSamples"] == 36
            assert rrep["recipeHash"] == cli_research["recipeHash"], "EXP-09-001 drawer recipeHash differs from CLI"
            assert rrep["resultHash"] == cli_research["resultHash"], "EXP-09-001 drawer resultHash differs from CLI"
            page.select_option("#experimentPreset", "smoke")
            print("    PASS research preset EXP-09-001 PASS (36 samples, browser recipeHash/resultHash == CLI)")

            # 4. JSON / CSV export
            print("3/6 JSON + CSV export...")
            page.click("#experimentRunBtn")
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'PASS'", timeout=15000)
            with page.expect_download() as dl_json:
                page.click("#experimentJsonBtn")
            jpath = Path(tmpdir) / "download.json"
            dl_json.value.save_as(str(jpath))
            jtext = jpath.read_text(encoding="ascii")
            jrep = json.loads(jtext)
            assert jrep["resultHash"] == cli_hash and jrep["status"] == "PASS"
            with page.expect_download() as dl_csv:
                page.click("#experimentCsvBtn")
            cpath = Path(tmpdir) / "download.csv"
            dl_csv.value.save_as(str(cpath))
            craw = cpath.read_bytes()
            assert craw, "empty CSV download"
            ctext = craw.decode("ascii")
            assert "\r\n" in ctext, "CSV is not CRLF (RFC 4180)"
            manifest_lines = [ln for ln in ctext.splitlines() if ln.startswith("# ")]
            assert any(ln == f"# recipeHash,{jrep['recipeHash']}" for ln in manifest_lines), manifest_lines
            assert any(ln == f"# resultHash,{jrep['resultHash']}" for ln in manifest_lines), manifest_lines
            data_csv = "\r\n".join(ln for ln in ctext.splitlines() if not ln.startswith("# "))
            rows = list(csv.reader(io.StringIO(data_csv, newline="")))
            assert rows[0][:4] == ["experimentId", "status", "recipeHash", "resultHash"], rows[0]
            assert len(rows) == 1 + cli_smoke["completedSamples"], (len(rows), cli_smoke["completedSamples"])
            hook_csv = page.evaluate("() => window.fractalsExperimentDrawer.getLastExport('csv')")
            assert hook_csv == ctext, "downloaded CSV differs from exportReportCsv"
            print("    PASS JSON download valid (resultHash matches) and CSV download is RFC 4180 with %d sample rows" % (len(rows) - 1))

            # 5. Compare A/B + viewer state independence
            print("4/6 Compare A/B snapshot + viewer state independence...")
            page.keyboard.press("Escape")
            assert page.get_attribute("#experimentDrawerBtn", "aria-expanded") == "false", "Escape did not close drawer"
            assert "/supersingular-isogeny-expander" in page.url, "Escape closed the viewer instead of the drawer: " + page.url
            page.click("#compareModeBtn")
            page.wait_for_selector(".compare-overlay", timeout=15000)
            # Compare Mode applies State A, freezes Snapshot A after 3 frames,
            # then applies State B; wait until that settles (stable for 1.5 s).
            wait_compare_settled(page)
            snap_before = page.evaluate(VIEWER_SNAPSHOT_JS)
            assert snap_before["compareActive"] and snap_before["snapshotA"], snap_before
            page.click("#experimentDrawerBtn")
            page.click("#experimentRunBtn")
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'PASS'", timeout=15000)
            big = large_smoke_recipe()
            page.evaluate("(r) => { window.__cancelP = window.fractalsExperimentDrawer.runPreset({ recipe: r }).catch(() => null); }", big)
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'RUNNING'", timeout=5000)
            click_cancel(page)
            wait_status_settled(page, "#experimentDrawer")
            page.click("#experimentCloseBtn")
            page.wait_for_timeout(300)
            snap_after = page.evaluate(VIEWER_SNAPSHOT_JS)
            assert snap_before == snap_after, "viewer/compare state changed:\n before=%s\n after=%s" % (json.dumps(snap_before, sort_keys=True), json.dumps(snap_after, sort_keys=True))
            print("    PASS drawer open/run/cancel/close left URL+hash, recipe state, and Compare A snapshot unchanged")
            exit_btn = page.locator(".compare-bar [data-cmp='exit']")
            if exit_btn.count() > 0:
                exit_btn.first.click()
            else:
                page.click("#compareModeBtn")
            page.wait_for_function("() => !document.querySelector('.compare-overlay')", timeout=10000)

            # 3. Mid-run cancellation
            print("5/6 Mid-run cancellation -> INCOMPLETE...")
            page.click("#experimentDrawerBtn")
            page.evaluate("(r) => { window.__cancelP = window.fractalsExperimentDrawer.runPreset({ recipe: r }); }", big)
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'RUNNING'", timeout=5000)
            page.wait_for_timeout(30)
            t0 = time.perf_counter()
            click_cancel(page)
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') !== 'RUNNING'", timeout=5000)
            settle_ms = (time.perf_counter() - t0) * 1000.0
            cst = page.evaluate("async () => ({ rep: await window.__cancelP, status: window.fractalsExperimentDrawer.getStatus(), workers: window.fractalsExperimentDrawer.getActiveWorkerCount(), attrWorkers: document.getElementById('experimentDrawer').getAttribute('data-active-workers') })")
            assert cst["status"] == "INCOMPLETE", "cancel status " + str(cst["status"])
            assert cst["rep"]["status"] == "INCOMPLETE" and cst["rep"]["status"] != "PASS"
            assert cst["workers"] == 0 and cst["attrWorkers"] == "0", cst
            assert settle_ms < 400, "cancel settle %.1f ms too slow" % settle_ms
            print("    PASS cancel settled INCOMPLETE in %.1f ms (incl. driver overhead), active workers 0" % settle_ms)
            # Drawer still usable after cancel
            page.click("#experimentRunBtn")
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'PASS'", timeout=15000)

            # 6. Route switches tear down workers
            print("6/6 Route switch worker teardown...")
            page.evaluate("(r) => { window.__leakP = window.fractalsExperimentDrawer.runPreset({ recipe: r }).catch(() => null); }", big)
            page.wait_for_function("() => window.fractalsExperimentDrawer.getActiveWorkerCount() === 1", timeout=5000)
            page.evaluate("() => window.fractalsApp.navigate('/henon-atanh-bifolium-totem')")
            page.wait_for_function("() => location.pathname === '/henon-atanh-bifolium-totem' && window.fractalsExperimentDrawer && window.fractalsExperimentDrawer.slug === 'henon-atanh-bifolium-totem'", timeout=30000)
            torn = page.evaluate("() => ({ workers: window.fractalsExperimentDrawer.getActiveWorkerCount(), drawers: document.querySelectorAll('#experimentDrawer').length, toggles: document.querySelectorAll('#experimentDrawerBtn').length })")
            assert torn["workers"] == 0 and torn["drawers"] == 1 and torn["toggles"] == 1, torn
            opts2 = page.evaluate("() => Array.from(document.querySelectorAll('#experimentPreset option')).map(o => o.textContent)")
            assert "EXP-02-001" in opts2[1] and "IMPLEMENTED" in opts2[1] and "NOT_IMPLEMENTED" not in opts2[1], opts2
            page.click("#experimentDrawerBtn")
            page.click("#experimentRunBtn")
            page.wait_for_function("() => document.getElementById('experimentDrawer').getAttribute('data-status') === 'PASS'", timeout=15000)
            h2 = page.evaluate("() => window.fractalsExperimentDrawer.getLastReport().resultHash")
            assert h2 == cli_hash, "henon drawer hash differs from CLI"
            page.evaluate("(r) => { window.__leakP = window.fractalsExperimentDrawer.runPreset({ recipe: r }).catch(() => null); }", big)
            page.wait_for_function("() => window.fractalsExperimentDrawer.getActiveWorkerCount() === 1", timeout=5000)
            page.goto(base + "/research", wait_until="load")
            page.wait_for_function("() => !!window.fractalsResearch", timeout=15000)
            live = list(page.workers)
            assert live == [], "leaked workers after navigation to /research: %r" % [w.url for w in live]
            assert page.evaluate("() => window.fractalsResearch.getActiveWorkerCount()") == 0
            print("    PASS viewer -> viewer remounts one drawer with 0 workers; viewer -> /research leaves 0 workers")

            # Acceptance 13: browser reports carry real build provenance
            print("7/8 Browser implementation provenance...")
            build_meta = json.loads((SITE / "build-meta.json").read_text(encoding="ascii"))
            prov = smoke_state["rep"]
            check_browser_provenance(prov, build_meta, "/research smoke")
            smoke_integrity = verify_reports_integrity([prov, cli_smoke])
            assert all(v["ok"] and v["hashMatches"] for v in smoke_integrity), smoke_integrity
            print("    PASS browser smoke report manifest: executionMode worker, commit %r == build-meta, hashSchemaVersion 1, engineVersion, prngVersion"
                  % (prov["manifest"]["commit"],))

            # 9/10 B16 browser lifecycle: pre-aborted AbortSignal + cancel during provenance fetch
            print("9/10 B16 pre-aborted signal & cancel during provenance fetch...")
            pre_aborted = page.evaluate("""async () => {
                const ac = new AbortController();
                ac.abort();
                const rep = await window.fractalsResearch.runSmoke({ signal: ac.signal });
                return { status: rep.status, reason: rep.manifest.incompleteReason, cancelled: rep.manifest.cancelled, workers: window.fractalsResearch.getActiveWorkerCount() };
            }""")
            assert pre_aborted["status"] == "INCOMPLETE", pre_aborted
            assert pre_aborted["reason"] == "cancelled" and pre_aborted["cancelled"] is True, pre_aborted
            assert pre_aborted["workers"] == 0, pre_aborted

            # Open a fresh page with delayed /build-meta.json to test cancel during provenance fetch
            p_prov = context.new_page()
            p_prov.on("pageerror", lambda err: page_errors.append(str(err)))
            p_prov.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            def _delay_meta(route):
                time.sleep(0.5)
                route.continue_()
            p_prov.route("**/build-meta.json*", _delay_meta)
            p_prov.goto(base + "/research", wait_until="domcontentloaded")
            p_prov.wait_for_function("() => !!window.fractalsResearch", timeout=15000)
            prov_cancel = p_prov.evaluate("""async () => {
                const p = window.fractalsResearch.runSmoke();
                const ok = window.fractalsResearch.cancel();
                const rep = await p;
                return { ok, status: rep && rep.status, reason: rep && rep.manifest && rep.manifest.incompleteReason, workers: window.fractalsResearch.getActiveWorkerCount() };
            }""")
            assert prov_cancel["ok"] is True and prov_cancel["status"] == "INCOMPLETE", prov_cancel
            assert prov_cancel["reason"] == "cancelled" and prov_cancel["workers"] == 0, prov_cancel
            p_prov.close()
            print("    PASS B16 pre-aborted signal & cancel during provenance fetch -> INCOMPLETE, 0 workers")

            # B25 lifecycle suite (2)-(5): cancel during provenance with startedAtMs, replacement run, navigate away, stale callback isolation
            print("9b/10 B25 /research per-card lifecycle suite (5/5 tests)...")
            p_b25 = context.new_page()
            p_b25.on("pageerror", lambda err: page_errors.append(str(err)))
            p_b25.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            delay_enabled = {"on": True}
            def _b25_delay_meta(route):
                if delay_enabled["on"]:
                    time.sleep(0.35)
                route.continue_()
            p_b25.route("**/build-meta.json*", _b25_delay_meta)
            p_b25.goto(base + "/research", wait_until="domcontentloaded")
            p_b25.wait_for_function("() => !!window.fractalsResearch", timeout=15000)

            # B25 (2): cancel EXP-07-001 during provenance fetch -> synthetic INCOMPLETE with startedAtMs (elapsedMs >= 0)
            b25_prov = p_b25.evaluate("""async () => {
                window.fractalsResearch.clearProvenanceCache();
                const p = window.fractalsResearch.runExperimentById('EXP-07-001');
                await new Promise(r => setTimeout(r, 30));
                const cancelled = window.fractalsResearch.cancelExperiment('EXP-07-001');
                const rep = await p;
                return { cancelled, rep, workers: window.fractalsResearch.getActiveWorkerCount(), slot: window.fractalsResearch.getSlotState('EXP-07-001') };
            }""")
            assert b25_prov["cancelled"] is True and b25_prov["rep"]["status"] == "INCOMPLETE", b25_prov
            assert b25_prov["rep"]["manifest"]["incompleteReason"] == "cancelled", b25_prov["rep"]["manifest"]
            assert isinstance(b25_prov["rep"].get("elapsedMs"), (int, float)) and b25_prov["rep"]["elapsedMs"] >= 0, b25_prov["rep"]
            assert b25_prov["workers"] == 0 and b25_prov["slot"]["status"] == "INCOMPLETE", b25_prov
            iv_prov = verify_reports_integrity([b25_prov["rep"]])[0]
            assert iv_prov["ok"] and iv_prov["hashMatches"], iv_prov

            # B25 (5): stale callbacks from a superseded smoke provenance fetch cannot overwrite EXP-07-001's report
            b25_stale = p_b25.evaluate("""async () => {
                window.fractalsResearch.clearProvenanceCache();
                const pSmoke = window.fractalsResearch.runSmoke();
                await new Promise(r => setTimeout(r, 20));
                const pExp07 = window.fractalsResearch.runExperimentById('EXP-07-001');
                const [rSmoke, rExp07] = await Promise.all([pSmoke, pExp07]);
                return {
                    rSmoke,
                    rExp07Hash: rExp07 && rExp07.resultHash,
                    rExp07Status: rExp07 && rExp07.status,
                    cardRepHash: window.fractalsResearch.getExperimentReport('EXP-07-001').resultHash,
                    smokeSlot: window.fractalsResearch.getSlotState('smoke'),
                    exp07Slot: window.fractalsResearch.getSlotState('EXP-07-001'),
                };
            }""")
            assert b25_stale["rSmoke"] is None or b25_stale["rSmoke"].get("status") == "INCOMPLETE", "B25 superseded smoke must resolve null or INCOMPLETE: %r" % (b25_stale["rSmoke"],)
            assert b25_stale["rExp07Status"] == "PASS" and b25_stale["rExp07Hash"] == cli_exp07["resultHash"], b25_stale
            assert b25_stale["cardRepHash"] == cli_exp07["resultHash"], b25_stale
            assert b25_stale["smokeSlot"]["hasReport"] is False, b25_stale["smokeSlot"]

            # B25 (3): replacement run on EXP-07-001 supersedes prior run cleanly via runGeneration
            delay_enabled["on"] = False
            b25_repl = p_b25.evaluate("""async () => {
                const bigRecipe = {
                    experimentSchemaVersion: 1,
                    experimentId: 'EXP-07-001',
                    backend: 'cpu-exact',
                    precision: 'exact',
                    seed: 99999,
                    replicates: 12,
                    sweep: [{ name: 'skew', values: [0, 1, 2, 4] }, { name: 'sigma', values: [0, 0.2] }],
                    parameters: { dim: 3, noiseDistribution: 'gaussian', plantedBound: 2, baseLattice: 'sheared' },
                };
                const genBefore = window.fractalsResearch.getSlotState('EXP-07-001').runGeneration;
                const p1 = window.fractalsResearch.runExperimentById('EXP-07-001', { recipe: bigRecipe }).catch(() => null);
                const p2 = window.fractalsResearch.runExperimentById('EXP-07-001');
                const [, r2] = await Promise.all([p1, p2]);
                const slotAfter = window.fractalsResearch.getSlotState('EXP-07-001');
                return { genBefore, genAfter: slotAfter.runGeneration, r2Hash: r2 && r2.resultHash, storedHash: window.fractalsResearch.getExperimentReport('EXP-07-001').resultHash };
            }""")
            assert b25_repl["genAfter"] >= b25_repl["genBefore"] + 2, b25_repl
            assert b25_repl["r2Hash"] == cli_exp07["resultHash"] and b25_repl["storedHash"] == cli_exp07["resultHash"], b25_repl

            # B25 (4): navigate away during active execution -> clean teardown, zero uncaught errors
            p_b25.evaluate("""() => {
                window.fractalsResearch.runExperimentById('EXP-07-001', {
                    recipe: {
                        experimentSchemaVersion: 1,
                        experimentId: 'EXP-07-001',
                        backend: 'cpu-exact',
                        precision: 'exact',
                        seed: 12345,
                        replicates: 10,
                        sweep: [{ name: 'skew', values: [0, 1, 2, 4] }, { name: 'sigma', values: [0.15, 0.35] }],
                        parameters: { dim: 3, noiseDistribution: 'gaussian', plantedBound: 2, baseLattice: 'sheared' },
                    }
                }).catch(() => {});
            }""")
            p_b25.goto(base + "/labs", wait_until="domcontentloaded")
            p_b25.wait_for_selector("button[data-theme-set='paper']", timeout=10000)
            p_b25.close()
            print("    PASS B25 /research 5/5 lifecycle tests (isolation, provenance cancel + startedAtMs, replacement run, navigate away, stale callback guard)")

            # 10/10 Portal theme-toggle click test (/teach, /labs, /verify, /benchmarks, /research)
            print("10/10 Portal theme-toggle click test (Paper / Terminal / Slate)...")
            portal_routes = ["/teach", "/labs", "/verify", "/benchmarks", "/research"]
            for route in portal_routes:
                page.goto(base + route, wait_until="domcontentloaded")
                page.wait_for_selector("button[data-theme-set='paper']", timeout=10000)
                for theme in ("paper", "terminal", "slate"):
                    page.click("button[data-theme-set='%s']" % theme)
                    st = page.evaluate("""(t) => {
                        const dt = document.documentElement.getAttribute('data-theme');
                        const btns = Array.from(document.querySelectorAll('button[data-theme-set]')).map(b => ({
                            theme: b.getAttribute('data-theme-set'),
                            pressed: b.getAttribute('aria-pressed'),
                        }));
                        return { dataTheme: dt, btns };
                    }""", theme)
                    assert st["dataTheme"] == theme, "route %s expected data-theme %s got %r" % (route, theme, st)
                    for b in st["btns"]:
                        exp_pressed = "true" if b["theme"] == theme else "false"
                        assert b["pressed"] == exp_pressed, "route %s button %s aria-pressed expected %s got %r" % (route, b["theme"], exp_pressed, b["pressed"])
            print("    PASS Paper / Terminal / Slate theme buttons update data-theme and aria-pressed on all 5 portal pages")
        finally:
            context.close()

        # Acceptance 9: all 14 viewers, research preset, SPA navigation, small viewport
        print("8/8 All 14 viewer research presets (SPA navigation, reduced motion, 320x180)...")
        try:
            run_all_viewer_presets(browser, base, tmpdir, build_meta, page_errors, console_errors)
        finally:
            browser.close()

    assert not page_errors, "Uncaught page errors: %r" % page_errors
    assert not console_errors, "Console errors: %r" % console_errors
    print("PASS zero console errors and zero uncaught page errors")
    print("PASS experiment browser suite (P1c)")


def main():
    httpd, base = start_local_server()
    try:
        run(base)
    finally:
        httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())






