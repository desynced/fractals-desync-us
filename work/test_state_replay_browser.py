#!/usr/bin/env python3
"""Registry-driven save, share and replay regression suite for every entry.

For each entry in site/fractals/registry.js:
  - untouched export -> import -> export is lossless, then at both bounds,
    with high-precision values, with toggled checkboxes and after large orbit
  - Copy Link -> fresh reopen and same-page hash change keep exact state
  - focus / Tab / blur on every numeric control without editing changes nothing
  - unknown or invalid recipe parameters are rejected without changing state
  - CLI <-> browser recipe replay agrees for every CLI kernel parameter
Plus Entry 17 base noise below 1.0 reaching the WebGL2 output.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
import json
import math
import os
import pathlib
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "work"))
from test_browser_acceptance import start_server, SLUGS  # noqa: E402
from replay_browser_checks import Suite, WATCH, SEED  # noqa: E402

FAILURES = []


def check(name, ok, detail=""):
    if not ok:
        FAILURES.append(name + ": " + str(detail)[:400])
        print("FAIL", name, str(detail)[:400], flush=True)


def node_eval(src):
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", src], cwd=str(ROOT), text=True))


def cli(*args):
    return subprocess.run(["node", "cli/fractals-cli.mjs", *args], cwd=str(ROOT), capture_output=True, text=True)


HELPERS = r"""
window.addEventListener('pointerdown', (e) => { window.__pid = e.pointerId; }, true);
window.__rt = {
  async hs() {
    const v = document.querySelector('script[src*="app.js"]').src.split('v=')[1];
    const m = await import('/fractals/hash-state.js?v=' + v);
    return m.getActiveHashState();
  },
  state() { return window.fractalsViewerTools.readMath(); },
  imp(r, mode) {
    try {
      const o = window.fractalsViewerTools.importRecipe(typeof r === 'string' ? r : JSON.stringify(r), mode || 'restore');
      return { ok: !!o.ok, error: o.error || null };
    } catch (e) { return { ok: false, error: 'EXC ' + e }; }
  },
  rec(params) {
    return { schema: 'fractals.desync.us/recipe/v1', recipeSchemaVersion: 1, slug: window.fractalsViewerTools.slug, params };
  },
  diff(a, b) {
    const d = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!Object.is(a[k], b[k])) d[k] = [a[k], b[k]];
    return d;
  },
  async cycle() {
    const before = this.state();
    const r1 = await window.fractalsViewerTools.exportRecipe();
    const first = this.imp(r1);
    if (!first.ok) return { ok: false, error: first.error };
    const r2 = await window.fractalsViewerTools.exportRecipe();
    const d1 = this.diff(before, r1.params), d2 = this.diff(r1.params, r2.params);
    const ok = !Object.keys(d1).length && !Object.keys(d2).length && JSON.stringify(r1.params) === JSON.stringify(r2.params);
    return { ok, error: ok ? null : JSON.stringify([d1, d2]), recipe: r2 };
  },
};
"""

NO_DRAW = r"""
for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
  if (!C) continue;
  const P = C.prototype;
  for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    if (P[m]) P[m] = function () {};
  }
  // Shaders are compiled by the navigation and lifecycle suites.
  P.compileShader = function () {};
  P.linkProgram = function () {};
  const gsp = P.getShaderParameter, gpp = P.getProgramParameter;
  P.getShaderParameter = function (s, k) { return k === 0x8B81 ? true : gsp.call(this, s, k); };
  P.getProgramParameter = function (p, k) { return k === 0x8B82 ? true : gpp.call(this, p, k); };
  P.getUniformLocation = function () { return {}; };
  P.getAttribLocation = function () { return 0; };
  for (const m of Object.getOwnPropertyNames(P)) if (m.startsWith('uniform')) P[m] = function () {};
}
"""

CASES = r"""
async () => {
  const t = window.__rt, hs = await t.hs();
  const out = [];
  const base = t.state();
  const mk = (kind) => {
    const p = Object.assign({}, hs.defaults);
    for (const f of hs.fields) {
      const ty = f.type || 'float', k = f.key;
      if (ty === 'bool' || ty === 'invbool') { if (kind === 'max') p[k] = !hs.defaults[k]; continue; }
      if (ty === 'color') { if (kind === 'max') p[k] = '#12AB34'; continue; }
      if (ty === 'str') continue;
      const lo = f.min == null ? -3.5 : f.min, hi = f.max == null ? 7.25 : f.max;
      if (kind === 'min') p[k] = lo;
      else if (kind === 'max') p[k] = hi;
      else if (ty === 'int') p[k] = Math.min(hi, Math.round(lo + (hi - lo) / 3)) ;
      else p[k] = lo + (hi - lo) * (Math.PI / 7 + 1.23456789e-7);
    }
    if ('ss' in p) p.ss = 1;
    // High render quality is covered by the hash check below without drawing it.
    if ('qual' in p && kind === 'max') p.qual = 1;
    if ('fraudOn' in p) {
      p.fraudOn = false; p.fraudList = '';
      const rounds = Math.log2([64, 128, 256][p.nIdx] / [2, 4, 8][p.bIdx]);
      p.foldFocus = Math.min(p.foldFocus, rounds);
    }
    p.anim = false;
    if ('cycle' in p) p.cycle = false;
    return p;
  };
  for (const kind of ['min', 'max', 'mid']) {
    const want = mk(kind);
    const r = t.imp(t.rec(want));
    if (!r.ok) { out.push([kind, false, r.error]); continue; }
    const got = t.state();
    const d = t.diff(want, got);
    out.push([kind + ' applied exactly', !Object.keys(d).length, JSON.stringify(d)]);
    const c = await t.cycle();
    out.push([kind + ' export/import/export', c.ok, c.error]);
    const h = hs.encode();
    const replay = hs.captureHash(h);
    delete replay.vm;
    const dh = t.diff(got, replay);
    out.push([kind + ' hash round trip', !Object.keys(dh).length, h + ' ' + JSON.stringify(dh)]);
  }
  // Omitted defaults that a preset would otherwise rewrite.
  for (const f of hs.fields) {
    if (!['view', 'preset'].includes(f.key)) continue;
    for (let i = f.min; i <= f.max; i++) {
      const p = Object.assign({}, hs.defaults, { [f.key]: i, anim: false });
      if ('qual' in p) p.qual = 1;
      if ('fraudOn' in p) p.fraudOn = false;
      t.imp(t.rec(p));
      const got = t.state();
      const replay = hs.captureHash(hs.encode());
      delete replay.vm;
      const dh = t.diff(got, replay);
      if (Object.keys(dh).length) out.push([f.key + ' ' + i + ' with defaults', false, JSON.stringify(dh)]);
    }
  }
  if ('fraudOn' in base) {
    t.imp(t.rec({ anim: false, fraudOn: true, fraudIdx: 17 }));
    const c = await t.cycle();
    out.push(['fraudOn round trip', c.ok, c.error]);
    const s0 = JSON.stringify(t.state());
    const oob = t.imp(t.rec({nIdx: 2, bIdx: 2, foldFocus: 7}));
    out.push(['foldFocus beyond fold rounds rejected', !oob.ok && JSON.stringify(t.state()) === s0, JSON.stringify(oob)]);
  }
  if ('qual' in base) {
    const st = hs.getState(), keep = st.qual;
    st.qual = 2;
    const r2 = hs.captureHash(hs.encode()).qual;
    st.qual = keep;
    out.push(['qual max hash', r2 === 2, r2]);
  }
  const mid = mk('mid');
  if ('qual' in mid) mid.qual = 1;
  t.imp(t.rec(mid));
  return { out, mid: t.state(), fields: hs.fields.map(f => ({ key: f.key, hash: f.hash, type: f.type || 'float', min: f.min, max: f.max })), defaults: hs.defaults };
}
"""

INVALID = r"""
async (fields) => {
  const t = window.__rt, bad = [];
  const before = JSON.stringify(t.state()), hash = location.hash;
  const tryBad = (label, params) => {
    const r = t.imp(t.rec(params));
    if (r.ok || String(r.error).startsWith('EXC') || JSON.stringify(t.state()) !== before || location.hash !== hash) bad.push([label, r]);
  };
  tryBad('unknown', { notARealParam: 1 });
  for (const f of fields) {
    const k = f.key, ty = f.type;
    tryBad(k + ' null', { [k]: null });
    if (ty === 'bool' || ty === 'invbool') {
      tryBad(k + ' string', { [k]: 'true' });
      tryBad(k + ' 2', { [k]: 2 });
    } else if (ty === 'color') tryBad(k + ' color', { [k]: 'red' });
    else if (ty === 'str') tryBad(k + ' num', { [k]: 5 });
    else {
      tryBad(k + ' string', { [k]: String(f.min == null ? 1 : f.min) });
      tryBad(k + ' bool', { [k]: true });
      if (ty === 'int') tryBad(k + ' frac', { [k]: (f.min || 0) + 0.5 });
      if (f.max != null && k !== 'yawOff') tryBad(k + ' high', { [k]: f.max + 1 });
      if (f.min != null && k !== 'yawOff') tryBad(k + ' low', { [k]: f.min - 1 });
    }
  }
  const r = t.rec({ [fields[0].key]: before && t.state()[fields[0].key] });
  r.state = { [fields[0].key]: 'x' };
  const c = t.imp(r);
  if (c.ok || JSON.stringify(t.state()) !== before) bad.push(['conflict', c]);
  return bad;
}
"""

UNTOUCHED = r"""
async () => {
  const t = window.__rt, hs = await t.hs();
  hs.flush();
  const nums = [...document.querySelectorAll('[data-num-for]')];
  const bad = [];
  const col = document.querySelector('#collapseBtn');
  if (col && col.getAttribute('aria-expanded') === 'false') col.click();
  for (const n of nums) {
    const s0 = JSON.stringify(t.state()), h0 = hs.encode();
    if (!n.validity.valid) bad.push([n.dataset.numFor, 'invalid control', n.value, n.min, n.max, n.step]);
    n.focus();
    n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
    n.blur();
    const s1 = JSON.stringify(t.state()), h1 = hs.encode();
    if (s0 !== s1 || h0 !== h1) bad.push([n.dataset.numFor, t.diff(JSON.parse(s0), JSON.parse(s1))]);
  }
  hs.flush();
  return { count: nums.length, bad };
}
"""

EDIT = r"""
async () => {
  const t = window.__rt, hs = await t.hs(), bad = [];
  for (const n of document.querySelectorAll('[data-num-for]')) {
    const k = n.dataset.numFor, f = hs.fields.find(x => x.key === k);
    if (!f || k === 'primeIdx' || k === 'foldFocus') continue;
    const lo = Number(n.min), hi = Number(n.max);
    const cur = t.state()[k];
    const sl = document.querySelector('[data-range="' + k + '"]') || document.getElementById(k);
    let want = f.type === 'int' ? (cur < hi ? cur + 1 : cur - 1) : Number((lo + (hi - lo) * 0.61234567).toFixed(9));
    if (want > hi) want = hi;
    n.focus();
    n.value = String(want);
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
    n.blur();
    if (t.state()[k] !== want) bad.push([k, want, t.state()[k]]);
    if (sl && sl.getAttribute('step') === 'any') bad.push([k, 'slider step left as any']);
  }
  return bad;
}
"""


READBACK = r"""
async ([k, vals]) => {
  const t = window.__rt, cv = document.querySelector('canvas.gl'), gl = cv.getContext('webgl2');
  const w = cv.width, h = cv.height, hs = await t.hs();
  const draw = async (v) => {
    t.imp(t.rec({ anim: false, [k]: v }));
    const rec = await window.fractalsViewerTools.exportRecipe();
    hs.setClock(0);
    window.fractalsApp.current.instance.render();
    const a = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
    return { a, rec, got: t.state()[k] };
  };
  const count = (x, y) => { let d = 0; for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2]) d++; return d; };
  const one = await draw(vals[0]), two = await draw(vals[1]);
  t.imp(one.rec);
  window.fractalsApp.current.instance.render();
  const back = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, back);
  return { applied: [one.got, two.got], size: cv.width === w && cv.height === h, same: count(one.a, back), diff: count(one.a, two.a), err: gl.getError() };
}
"""


def main():
    meta = node_eval(
        "import {fractals} from './site/fractals/registry.js';"
        "import {CATALOG} from './cli/kernels.mjs';"
        "const r = await import('./site/fractals/recipe.js');"
        "console.log(JSON.stringify({entries: fractals.map(f=>({index:f.index,slug:f.slug})), catalog: CATALOG,"
        "aliases: r.CLI_VIEWER_ALIASES||{}, only: r.CLI_ONLY_PARAMS||{}}))"
    )
    only = os.environ.get("REPLAY_ONLY")
    httpd, base = start_server()
    counts = {"entries": 0, "controls": 0, "cli": 0}
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as td:
            kw = {"headless": True, "args": ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"]}
            if not os.path.exists(pw.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                kw["executable_path"] = "/usr/bin/google-chrome"
            browser = pw.chromium.launch(**kw)
            ctx = browser.new_context(viewport={"width": 320, "height": 400}, service_workers="block",
                                      reduced_motion="no-preference", permissions=["clipboard-read", "clipboard-write"])
            ctx.add_init_script(HELPERS)
            # State checks do not read pixels, so skip shader compilation and GPU draw submission.
            ctx.add_init_script(NO_DRAW)
            ctx.add_init_script(WATCH)
            suite = Suite(browser, base, (HELPERS, NO_DRAW), check, [])
            page = ctx.new_page()
            page.set_default_timeout(45000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            def go(path, slug):
                page.goto("about:blank")
                page.goto(base + path, wait_until="domcontentloaded")
                page.wait_for_function("(s) => !!window.fractalsViewerTools && window.fractalsViewerTools.slug === s", arg=slug)
                page.wait_for_timeout(120)

            def share():
                page.eval_on_selector("#copyBtn, #linkBtn, #shareBtn", "b => b.click()")
                page.wait_for_timeout(80)
                return page.evaluate("navigator.clipboard.readText()")

            entries = {e["slug"]: e["index"] for e in meta["entries"]}
            for slug in SLUGS:
                idx = entries[slug]
                if only and idx not in only.split(","):
                    continue
                tag = idx + " " + slug
                if os.environ.get("REPLAY_TRACE"):
                    print("entry", tag, flush=True)
                go("/" + slug, slug)
                page.evaluate("(r) => window.__rt.imp(r, 'patch')", {"schema": "fractals.desync.us/recipe/v1", "recipeSchemaVersion": 1, "slug": slug, "params": {"anim": False}})

                c = page.evaluate("window.__rt.cycle()")
                check(tag + " untouched round trip", c["ok"], c["error"])
                with page.expect_download() as dl:
                    page.eval_on_selector("#exportRecipeBtn", "b => b.click()")
                blob = pathlib.Path(dl.value.path()).read_bytes()
                page.evaluate("() => { document.querySelector('#recipeStatus').textContent = ''; }")
                page.set_input_files("#importRecipeFile", files=[{"name": slug + "-recipe.json", "mimeType": "application/json", "buffer": blob}])
                page.wait_for_function("() => !!document.querySelector('#recipeStatus').textContent")
                status = page.evaluate("() => document.querySelector('#recipeStatus').textContent")
                check(tag + " downloaded recipe restores", status.startswith("Restored") and json.loads(blob)["params"] == page.evaluate("window.__rt.state()"), status)
                u = page.evaluate(UNTOUCHED)
                counts["controls"] += u["count"]
                check(tag + " untouched controls", not u["bad"], u["bad"])

                boxes = page.evaluate("() => [...document.querySelectorAll('#panel input[type=checkbox]')].filter(b => !/tele/i.test(b.id)).map(b => b.id)")
                for b in boxes:
                    page.eval_on_selector("#" + b, "e => e.click()")
                    c = page.evaluate("window.__rt.cycle()")
                    check(tag + " checkbox " + b, c["ok"], c["error"])
                    page.eval_on_selector("#" + b, "e => e.click()")

                kern0 = next((k for k in meta["catalog"] if k["slug"] == slug), None)
                res = page.evaluate(CASES)
                for name, ok, detail in res["out"]:
                    check(tag + " " + name, ok, detail)
                fields, mid = res["fields"], res["mid"]

                bad = page.evaluate(INVALID, fields)
                check(tag + " invalid rejected atomically", not bad, bad[:3])
                u = page.evaluate(UNTOUCHED)
                check(tag + " untouched high-precision controls", not u["bad"], u["bad"])
                first = page.locator("[data-num-for]").first
                if first.count():
                    s0 = page.evaluate("window.__rt.state()")
                    first.focus()
                    page.keyboard.press("Tab")
                    check(tag + " real Tab", page.evaluate("window.__rt.state()") == s0)

                # Copy Link -> fresh page, then same-page hash navigation.
                link = share()
                check(tag + " copy link", link.startswith(base + "/" + slug), link)
                go(link[len(base):], slug)
                re_state = page.evaluate("window.__rt.state()")
                check(tag + " reopened link exact", re_state == mid, {k: (v, re_state.get(k)) for k, v in mid.items() if re_state.get(k) != v})
                if kern0:
                    same = node_eval(
                        "import {resolveEntry, runKernel} from './cli/kernels.mjs';"
                        "import {recipeToCliParams} from './site/fractals/recipe.js';"
                        "const [slug, a, b] = " + json.dumps([slug, mid, re_state]) + ";"
                        "const run = (p) => JSON.stringify(runKernel(resolveEntry(slug), recipeToCliParams({slug, params: p}), 1));"
                        "console.log(JSON.stringify(run(a) === run(b)))"
                    )
                    check(tag + " verdict after reopen", same is True)
                frag = link.split("#", 1)[1] if "#" in link else ""
                page.evaluate("() => window.__rt.imp(window.__rt.rec({anim: false}))")
                page.evaluate("(h) => { location.hash = h; }", frag)
                page.wait_for_timeout(150)
                check(tag + " same-page hashchange exact", page.evaluate("window.__rt.state()") == mid)

                e = page.evaluate(EDIT)
                check(tag + " typed values stay exact", not e, e)

                # Large camera rotation in both directions.
                yawf = next((f for f in fields if f["key"] == "yawOff"), None)
                panf = next((f for f in fields if f["key"] == "panX"), None)
                page.evaluate("() => { const p = {anim: false}; if ('qual' in window.__rt.state()) p.qual = 1; window.__rt.imp(window.__rt.rec(p)); }")
                if yawf or panf:
                    page.eval_on_selector("#hideBtn", "h => h.click()")
                    page.wait_for_timeout(60)
                    y = 245
                    for direction in (1, -1):
                        page.mouse.move(150, y)
                        page.mouse.down()
                        page.evaluate("""(dx) => {
                          const id = window.__pid;
                          const target = document.querySelector('canvas');
                          target.dispatchEvent(new PointerEvent('pointermove', {pointerId: id, clientX: 150 + dx, clientY: 245, bubbles: true, buttons: 1, isPrimary: true, pointerType: 'mouse'}));
                          target.dispatchEvent(new PointerEvent('pointermove', {pointerId: id, clientX: 151 + dx, clientY: 245, bubbles: true, buttons: 1, isPrimary: true, pointerType: 'mouse'}));
                        }""", 2600 * direction if direction > 0 else -5200)
                        page.mouse.up()
                        key = (yawf or panf)["key"]
                        val = page.evaluate("(k) => window.__rt.state()[k]", key)
                        check(tag + " drag moved camera", val != 0, val)
                        c = page.evaluate("window.__rt.cycle()")
                        check(tag + " orbit round trip %d" % direction, c["ok"], c["error"])
                        replay = page.evaluate("async (k) => { const h = await window.__rt.hs(); return [window.__rt.state()[k], h.captureHash(h.encode())[k]]; }", key)
                        check(tag + " orbit hash %d" % direction, replay[0] == replay[1], replay)
                    if yawf:
                        for raw in (yawf["max"] + 1.3, yawf["min"] - 2.1, 40.0, -55.5):
                            r = page.evaluate("(v) => { const o = window.__rt.imp(window.__rt.rec({anim: false, yawOff: v})); return [o, window.__rt.state().yawOff]; }", raw)
                            ok = r[0]["ok"] and abs(math.remainder(r[1] - raw, 2 * math.pi)) < 1e-9
                            check(tag + " legacy yaw %s" % raw, ok, r)

                # CLI <-> browser replay.
                kern = kern0
                if kern:
                    fmap = {f["key"]: f for f in fields}
                    amap = {a["cli"]: a for a in meta["aliases"].get(slug, [])}
                    params = {}
                    expect = {}
                    for k in kern["params"]:
                        if slug == "tropical-padic-tree" and k == "prime":
                            params[k], expect["primeIdx"] = 5, 2
                            continue
                        a = amap.get(k)
                        vk = a["viewer"] if a else k
                        if vk not in fmap:
                            check(tag + " kernel param " + k + " declared CLI-only", k in meta["only"].get(slug, []))
                            r = cli("recipe", idx, "--param", "%s=8" % k)
                            check(tag + " CLI-only recipe " + k, r.returncode == 0, r.stderr)
                            o = page.evaluate("(r) => window.__rt.imp(r)", r.stdout)
                            check(tag + " CLI-only rejected in viewer " + k, not o["ok"] and "CLI-only" in str(o["error"]), o)
                            continue
                        f = fmap[vk]
                        if a and a.get("table"):
                            ci = len(a["table"]) - 1
                            params[k], expect[vk] = a["table"][ci], ci
                        elif f["type"] == "int":
                            v = f["max"]
                            if k == "maxIter":
                                v = f["min"]
                            params[k] = expect[vk] = v
                        else:
                            lo, hi = f["min"], f["max"]
                            params[k] = expect[vk] = lo + (hi - lo) * 0.31415926535
                    args = [x for k, v in params.items() for x in ("--param", "%s=%r" % (k, v) if isinstance(v, float) else "%s=%d" % (k, v))]
                    r = cli("recipe", idx, *args)
                    check(tag + " CLI recipe", r.returncode == 0, r.stderr)
                    if r.returncode == 0:
                        o = page.evaluate("(r) => window.__rt.imp(r)", r.stdout)
                        st = page.evaluate("window.__rt.state()")
                        got = {k: st.get(k) for k in expect}
                        check(tag + " CLI -> browser", o["ok"] and got == expect, [o, got, expect])
                        exported = page.evaluate("window.fractalsViewerTools.exportRecipe()")
                        p_b = pathlib.Path(td) / "b.json"
                        p_c = pathlib.Path(td) / "c.json"
                        p_b.write_text(json.dumps(exported))
                        p_c.write_text(r.stdout)
                        rb = cli("run", "--recipe", str(p_b))
                        rc = cli("run", "--recipe", str(p_c))
                        check(tag + " browser -> CLI", rb.returncode == 0 and rc.returncode == 0, rb.stderr + rc.stderr)
                        if rb.returncode == 0 and rc.returncode == 0:
                            jb, jc = json.loads(rb.stdout), json.loads(rc.stdout)
                            skip = ("reliabilityStatus", "reliabilityMetricKind", "heuristicNumericalSensitivity", "frobeniusConditionNumber")
                            d = {k: (jb.get(k), jc.get(k)) for k in set(jb) | set(jc) if k not in skip and jb.get(k) != jc.get(k)}
                            check(tag + " CLI replay agrees", not d, d)
                        counts["cli"] += 1
                suite.entry(page, slug)
                counts["entries"] += 1

            suite_counts = dict(suite.counts)
            check("no page errors in reduced-motion checks", not suite.errors, suite.errors[:5])
            suite.close()

            if not only or "17" in only.split(","):
                ctx.close()
                page = browser.new_context(viewport={"width": 320, "height": 400}, service_workers="block",
                                           reduced_motion="no-preference", permissions=["clipboard-read", "clipboard-write"]).new_page()
                page.context.add_init_script(HELPERS)
                page.set_default_timeout(45000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                slug = "fhe-noise-budget-cliff"
                go("/" + slug + "#an=0&vm=1", slug)
                page.eval_on_selector('#qualSeg [data-qual="1"]', "b => b.click()")
                page.wait_for_timeout(500)
                rows = page.evaluate(r"""() => {
                  const cv = document.querySelector('canvas.gl'), gl = cv.getContext('webgl2');
                  let first;
                  const change = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); };
                  change('#depth', 10);
                  return [0.5, 0.5, 0.6, 0.8, 1.0].map(v => {
                    change('#baseNoise', v);
                    const a = new Uint8Array(cv.width * cv.height * 4);
                    gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, a);
                    let diff = 0;
                    if (!first) first = a;
                    for (let j = 0; j < a.length; j += 4) if (a[j] !== first[j] || a[j+1] !== first[j+1] || a[j+2] !== first[j+2]) diff++;
                    return [v, window.__rt.state().baseNoise, cv.width, cv.height, diff, gl.getError()];
                  });
                }""")
                check("17 base noise applied", all(r[0] == r[1] for r in rows), rows)
                check("17 stable frames", rows[1][4] == 0 and all(r[2:4] == rows[0][2:4] and r[5] == 0 for r in rows), rows)
                check("17 distinct sub-1 renders", rows[2][4] > 0 and rows[3][4] > 0 and rows[4][4] > 0, rows)

                go("/" + slug, slug)
                page.evaluate("() => window.__rt.imp(window.__rt.rec({anim: false, depth: 7.5838967}))")
                hud = page.locator("#telemetryBar").text_content()
                link = share()
                go(link[len(base):], slug)
                check("17 exact share", page.evaluate("window.__rt.state().depth") == 7.5838967 and hud == page.locator("#telemetryBar").text_content() and "CLEAN" in hud, link)

            # Shader readback near the range limits: a replayed recipe draws the
            # same frame and distinct parameter values draw distinct frames.
            if not only:
                page.set_viewport_size({"width": 160, "height": 200})
                pick = suite.rand
                go("/supersingular-isogeny-expander#anim=0", "supersingular-isogeny-expander")
                lazy = pick.choice([0.0, 0.85, round(pick.random() * 0.85, 6)])
                g = page.evaluate("""async (lazy) => {
                  const t = window.__rt, h = window.supersingularExpander;
                  t.imp(t.rec({ anim: false, prime: 0, lazy }));
                  if (h.step() !== 0) h.dropImpulse(h.impulse(), false);
                  while (h.step() < 24) h.stepWalk();
                  const gpu = h.gpuProb(), pi = h.graph().pi;
                  let tv = 0;
                  if (gpu) for (let i = 0; i < gpu.length; i++) tv += Math.abs(gpu[i] - pi[i]) / 2;
                  return { gpu: !!gpu, tv, err: h.glError() };
                }""", lazy)
                row = json.loads(cli("run", "09", "--param", "primeIndex=0", "--param", "lazy=%r" % lazy).stdout)
                check("09 GPU diffusion readback agrees with CLI TV", g["gpu"] and g["err"] == 0 and abs(g["tv"] - row["tv"]) < 1e-4, [SEED, lazy, g, row["tv"]])
                for idx, keys in (("15", ("forsReuse", "avalanche")), ("16", ("skew", "sigma")), ("18", ("bend",))):
                    slug = next(s for s in SLUGS if entries[s] == idx)
                    go("/" + slug + "#an=0&vm=1", slug)
                    for k in keys:
                        f = page.evaluate("async (k) => (await window.__rt.hs()).fields.filter((x) => x.key === k).map((x) => [x.min, x.max])[0]", k)
                        span = f[1] - f[0]
                        vals = [f[0] + span * (0.01 + 0.08 * pick.random()), f[1] - span * (0.01 + 0.08 * pick.random())]
                        r = page.evaluate(READBACK, [k, vals])
                        check("%s %s shader readback" % (idx, k), r["size"] and r["err"] == 0 and r["same"] == 0 and r["diff"] > 0 and r["applied"] == vals, [SEED, vals, r])

            check("no page errors", not errors, errors[:5])
            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()
    if FAILURES:
        print("FAILED", len(FAILURES), "replay checks")
        sys.exit(1)
    print("PASS result replay in the browser: %(results)d results, %(inputs)d input controls, %(steps)d interaction steps, %(playback)d playback cases" % suite_counts, "seed", SEED)
    print("PASS state replay: %(entries)d entries, %(controls)d numeric controls, %(cli)d CLI kernels; Entry 17 sub-1 noise render" % counts)


if __name__ == "__main__":
    main()
