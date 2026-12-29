#!/usr/bin/env python3
"""Viewer result, input, playback and interaction checks run inside
work/test_state_replay_browser.py. REPLAY_SEED and REPLAY_BROWSER_BUDGET
change the randomized cases.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
import json
import os
import pathlib
import random
import struct
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEED = int(os.environ.get("REPLAY_SEED", "20261228"))
BUDGET = max(1, int(os.environ.get("REPLAY_BROWSER_BUDGET", "1")))

WATCH = r"""
(() => {
  const P = WebGL2RenderingContext.prototype;
  const names = new WeakMap();
  const want = new Set(['uCamPos', 'uCamZ', 'uMVP', 'uParams']);
  const loc = P.getUniformLocation;
  P.getUniformLocation = function (p, n) {
    const r = loc.apply(this, arguments);
    if (r && want.has(n)) names.set(r, n);
    return r;
  };
  window.__u = {};
  const wrap = (m, f) => { const o = P[m]; P[m] = function (l) { const n = names.get(l); if (n) window.__u[n] = f(arguments); return o.apply(this, arguments); }; };
  wrap('uniform3f', (a) => [a[1], a[2], a[3]]);
  wrap('uniform1f', (a) => [a[1]]);
  wrap('uniform4f', (a) => [a[1], a[2], a[3], a[4]]);
  wrap('uniformMatrix4fv', (a) => Array.from(a[2]));
  const raf = window.requestAnimationFrame.bind(window);
  let skew = 0;
  window.requestAnimationFrame = (fn) => raf((t) => fn(t + skew));
  const W = 24;
  window.__live = {
    // Run pending frame callbacks of the current frame cycle in one go.
    frame() { return new Promise((r) => raf(() => r())); },
    settleGlide(ms) { skew += ms; },
    paint() { window.fractalsApp.current.instance.render(); },
    cam() {
      this.paint();
      const u = window.__u;
      if (u.uCamPos || u.uCamZ) return u.uCamPos || u.uCamZ;
      if (!u.uMVP) return null;
      // Depth and view rows stay fixed when the dynamic render size changes.
      return [2, 3, 6, 7, 10, 11, 14, 15].map((i) => u.uMVP[i]);
    },
    hudText() { const b = document.querySelector('#telemetryBar'); return b ? b.textContent : ''; },
    hud() { this.paint(); return this.hudText(); },
    telemetryOn() { const tb = document.querySelector('#teleToggle'); if (tb && !tb.checked) tb.click(); },
    openPanel() { const c = document.querySelector('#collapseBtn'); if (c && c.getAttribute('aria-expanded') === 'false') c.click(); },
    setPlay(on) { if (window.__rt.state().anim !== on) (document.querySelector('#playBtn') || document.querySelector('#anim')).click(); },
    async clock() {
      const h = await window.__rt.hs();
      if (!h.pausedClock) return 0;
      const s = h.getState(), a = s.anim, paused = h.writesPaused();
      h.pauseWrites(true);
      s.anim = false;
      const c = h.pausedClock();
      s.anim = a;
      h.pauseWrites(paused);
      return c;
    },
    async capture(entry) {
      let live = null;
      if (entry === '09') {
        const h = window.supersingularExpander;
        if (h.step() !== 0) h.dropImpulse(h.impulse(), false);
        while (h.step() < W) h.stepWalk();
        live = { p: h.p(), vertices: h.n(), tvStep: h.step(), tv: h.tv(), spine: h.spineCount() };
      }
      if (entry === '11') {
        const h = window.hqcSyndromeDecoding, d = h.decoder();
        while (d.iter < 48 && d.status !== 'LOCKED') h.stepOnce();
        const x = h.telemetry();
        let sw = 0; for (const b of d.s) sw += b ? 1 : 0;
        live = { n: x.n, wt: x.t, iter: x.iter, residual: x.sres, err: x.err, status: x.status, syndromeWeight: sw, decoder: d.decoder, alpha: d.alpha };
      }
      if (entry === '12') {
        const i = window.friPolynomialFolding.instance();
        live = { N: i.N, B: i.B, D: i.D, R: i.R, apexStd: i.apexStd, status: i.status, seed: i.seed, highDegree: i.highDegree,
          alphaPhase: i.alphaPhase, querySeed: i.querySeed, queries: i.queries.join(','), queryErr: i.queryErr,
          fraudLeaves: i.frauds.map((f) => f.index).join(',') };
      }
      if (entry === '13') {
        const h = window.genus2RichelotHumbert;
        if (h.step() !== 0) h.dropImpulse(h.impulse(), false);
        while (h.step() < W) h.stepWalk();
        live = { p: h.p(), nJ: h.nJ(), nE: h.nE(), splitEdges: h.splitEdges(), impulse: h.impulse(), walkStep: h.step(), mass: h.mass(), splitMass: h.splitMass() };
      }
      if (entry === '14') {
        const x = window.uovMayoQuadric.telemetry();
        live = { secretMOO: x.secretMOO, publicMOO: x.publicMOO, hiddenMOO: x.hiddenMOO, oilResidual: x.oilResidual, mqDegree: x.mqDegree,
          rank: x.mqRank, schematicOilWidth: x.schematicOilWidth, oilDimInteger: x.oilDimInteger,
          linearResidual: Number.isFinite(x.linearResidual) ? x.linearResidual : null };
      }
      this.telemetryOn();
      const hud = this.hud();
      const recipe = await window.fractalsViewerTools.exportRecipe();
      return { entry, recipe, live, hud, params4: window.__u.uParams || null };
    },
  };
})();
"""

RESULTS = r"""
async (plan) => {
  const t = window.__rt, L = window.__live, cases = [], bad = [];
  for (const s of plan.states) {
    const r = t.imp(t.rec(s.state));
    if (!r.ok) { bad.push([s.label, r.error]); continue; }
    const d = t.diff(s.state, t.state());
    if (Object.keys(d).length) bad.push([s.label, 'import changed', d]);
    const c = await L.capture(plan.entry); c.label = s.label; cases.push(c);
  }
  const seg = [...document.querySelectorAll('#viewSeg [data-view], #presetSeg [data-preset], #camSeg [data-cam]')];
  if (seg.length !== plan.presets.length) bad.push(['preset count', seg.length, plan.presets.length]);
  const skip = ['zoom', 'qual', 'anim', 'cycle', 'yawOff', 'pitchOff', 'panX', 'panY', 'zFree'];
  for (let i = 0; i < Math.min(seg.length, plan.presets.length); i++) {
    t.imp(t.rec(plan.states[0].state));
    seg[i].click();
    const d = t.diff(plan.presets[i], t.state());
    for (const k of skip) delete d[k];
    if (Object.keys(d).length) bad.push(['preset ' + i, d]);
    const c = await L.capture(plan.entry); c.label = 'preset ' + i; cases.push(c);
  }
  return { cases, bad };
}
"""

INPUTS = r"""
async () => {
  const t = window.__rt, hs = await t.hs(), bad = [];
  const base = Object.assign({}, t.state(), { anim: false });
  const w = document.querySelector('#paramWarn');
  const warn = () => (w && !w.hidden ? w.textContent : '');
  let cur = null;
  const reset = () => {
    const d = Object.keys(t.diff(base, t.state()));
    if (d.length === 1 && cur && d[0] === cur.dataset.numFor) {
      const v = d[0] === 'primeIdx' ? [2, 3, 5][base.primeIdx] : base[d[0]];
      cur.focus();
      cur.value = String(v);
      cur.dispatchEvent(new Event('input', { bubbles: true }));
      cur.dispatchEvent(new Event('change', { bubbles: true }));
      cur.blur();
    }
    if (Object.keys(t.diff(base, t.state())).length) t.imp(t.rec(base));
    if (w) { w.hidden = true; w.textContent = ''; }
  };
  const setText = (n, s) => { n.value = s; n.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (n, k) => n.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  let count = 0;
  for (const n of document.querySelectorAll('[data-num-for]')) {
    const k = n.dataset.numFor, f = hs.fields.find((x) => x.key === k);
    if (!f) continue;
    count++;
    cur = n;
    const lo = Number(n.min), hi = Number(n.max), int = f.type === 'int';
    const short = (v) => String(Number(v.toPrecision(2)));
    const mid = int ? Math.round(lo + (hi - lo) / 3) : Number((lo + (hi - lo) * 0.413).toPrecision(2));
    const texts = k === 'primeIdx' ? ['2.5', '2', '3.5', '4', '9']
      : [String(mid), String((mid | 0) + 0.5), String(Math.ceil(hi * 2 + 3)) + (int ? '' : '.5'), '-' + short(Math.abs(lo) + 1)];
    for (const text of texts) {
      const run = (how) => {
        reset();
        n.focus();
        if (how === 'type' || how === 'enter') {
          for (let i = 1; i <= text.length; i++) { key(n, text[i - 1]); setText(n, text.slice(0, i)); }
        } else if (how === 'paste') {
          n.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', data: text, bubbles: true }));
          setText(n, text);
        } else {
          n.value = text;
        }
        if (how === 'enter') key(n, 'Enter');
        else { n.dispatchEvent(new Event('change', { bubbles: true })); n.blur(); }
        return { state: t.state(), shown: n.value, valid: n.validity.valid, warn: warn() };
      };
      const a = run('type');
      for (const how of ['paste', 'enter', 'script']) {
        const b = run(how);
        if (JSON.stringify(a) !== JSON.stringify(b)) {
          bad.push([k, text, how, t.diff(a.state, b.state), [a.shown, a.warn], [b.shown, b.warn]]);
          break;
        }
      }
      reset();
      n.focus();
      for (let i = 1; i <= text.length; i++) { key(n, text[i - 1]); setText(n, text.slice(0, i)); }
      key(n, 'Escape');
      const d = t.diff(base, t.state());
      if (Object.keys(d).length || warn()) bad.push([k, text, 'escape', d, warn()]);
    }
  }
  reset();
  return { count, bad };
}
"""

AGREE = r"""
async (entry) => {
  const t = window.__rt, hs = await t.hs(), L = window.__live, bad = [];
  await L.frame();
  hs.flush();
  const st = t.state();
  const fromUrl = hs.captureHash(location.hash);
  delete fromUrl.vm;
  const d = t.diff(st, fromUrl);
  if (Object.keys(d).length) bad.push(['url', d]);
  for (const n of document.querySelectorAll('[data-num-for]')) {
    const k = n.dataset.numFor;
    if (typeof st[k] !== 'number') continue;
    const want = k === 'primeIdx' ? [2, 3, 5][st[k]] : st[k];
    if (Number(n.value) !== want) bad.push(['control ' + k, n.value, want]);
  }
  const pb = document.querySelector('#playBtn');
  if (pb && /pause/i.test(pb.textContent) !== !!st.anim) bad.push(['play control', pb.textContent, st.anim]);
  L.telemetryOn();
  const shown = L.hudText();
  const fresh = L.hud();
  if (!['09', '11', '13'].includes(entry) && shown !== fresh) bad.push(['stale hud', shown, fresh]);
  const c = await L.capture(entry);
  const de = t.diff(st, c.recipe.params);
  if (Object.keys(de).length) bad.push(['export', de]);
  return { bad, c };
}
"""

SNAP = r"""
async () => {
  const h = await window.__rt.hs(), L = window.__live;
  const cam = L.cam();
  const rec = await window.fractalsViewerTools.exportRecipe();
  return { state: window.__rt.state(), cam, rec, clock: h.pausedClock ? h.pausedClock() : 0 };
}
"""

RECEIVED = r"""
async (rec) => {
  const t = window.__rt, h = await t.hs();
  let o = { ok: true };
  if (rec) { t.imp(t.rec({ anim: false })); o = t.imp(rec); }
  return { ok: o.ok, error: o.error || null, state: t.state(), cam: window.__live.cam(), clock: h.pausedClock ? h.pausedClock() : 0 };
}
"""


SETTLE = "async (n) => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); }"


READOUTS = r"""
() => {
  const bad = [];
  let count = 0;
  const snap = () => JSON.stringify(window.__rt.state());
  for (const el of document.querySelectorAll('[data-val]')) {
    const k = el.getAttribute('data-val');
    const num = document.querySelector('input.num-input[data-num-for="' + k + '"]');
    if (!num) { bad.push([k, 'no numeric box']); continue; }
    count++;
    const before = snap();
    el.click();
    const inp = el.querySelector('input.val-input');
    const pre = inp ? inp.value : null;
    if (pre === null || pre === '' || Math.abs(Number(pre) - Number(num.value)) > 1e-9) bad.push([k, 'prefill', pre, num.value, el.textContent]);
    if (inp) inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    if (el.querySelector('input.val-input')) bad.push([k, 'inline input left open']);
    if (snap() !== before) bad.push([k, 'state changed on unchanged Enter', before, snap()]);
  }
  return { bad, count };
}
"""

READOUT_TYPE = r"""
([k, text]) => {
  const el = document.querySelector('[data-val="' + k + '"]');
  el.click();
  const inp = el.querySelector('input.val-input');
  inp.value = text;
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const w = document.querySelector('#paramWarn');
  return { primeIdx: window.__rt.state().primeIdx, label: el.textContent, warn: w && !w.hidden ? w.textContent : '', open: !!el.querySelector('input.val-input') };
}
"""

class Worker:
    def __init__(self):
        self.p = subprocess.Popen(["node", "work/replay_worker.mjs"], cwd=str(ROOT), stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def ask(self, **q):
        self.p.stdin.write(json.dumps(q) + "\n")
        self.p.stdin.flush()
        out = json.loads(self.p.stdout.readline())
        if isinstance(out, dict) and "error" in out:
            raise RuntimeError(out["error"])
        return out

    def close(self):
        self.p.stdin.close()
        self.p.wait(timeout=10)


SHADER4 = {
    "15": lambda s: [s["depth"], s["forsReuse"], s["avalanche"], s["spread"]],
    "16": lambda s: [s["skew"], s["sigma"], s["ortho"], s["rings"]],
    "17": lambda s: [s["depth"], s["baseNoise"], s["bootstrap"], s["modRing"]],
    "18": lambda s: [[2, 3, 5][s["primeIdx"]], s["bend"], s["depth"], s["blend"]],
}


def cli(*args):
    return subprocess.run(["node", "cli/fractals-cli.mjs", *args], cwd=str(ROOT), capture_output=True, text=True, check=True).stdout


def diff(a, b, skip=()):
    return {k: (a.get(k), b.get(k)) for k in set(a) | set(b) if k not in skip and a.get(k) != b.get(k)}


class Suite:
    def __init__(self, browser, base, scripts, check, errors):
        self.base, self.check, self.errors = base, check, errors
        self.w = Worker()
        self.plan = self.w.ask(op="plan", seed=SEED, budget=BUDGET)
        self.rand = random.Random(SEED)
        self.counts = {"results": 0, "inputs": 0, "steps": 0, "playback": 0}
        self.ctx = browser.new_context(viewport={"width": 320, "height": 400}, service_workers="block",
                                       reduced_motion="reduce", permissions=["clipboard-read", "clipboard-write"])
        for s in list(scripts) + [WATCH]:
            self.ctx.add_init_script(s)
        self.rp = self.ctx.new_page()
        self.rp.set_default_timeout(45000)
        self.rp.on("pageerror", lambda e: errors.append(str(e)))

    def close(self):
        self.ctx.close()
        self.w.close()

    def results(self, tag, cases):
        for c, bad in zip(cases, self.w.ask(op="results", cases=cases)):
            params = c["recipe"]["params"]
            self.check("%s result %s" % (tag, c.get("label", "")), not bad, "REPLAY_SEED=%d %s %s" % (SEED, bad[:3], json.dumps(params)))
            f = SHADER4.get(c["entry"])
            if f:
                self.check("%s shader inputs %s" % (tag, c.get("label", "")), c["params4"] == f(params), (c["params4"], f(params)))
        self.counts["results"] += len(cases)

    def go(self, page, path, slug):
        page.goto("about:blank")
        page.goto(self.base + path, wait_until="domcontentloaded")
        self.ready(page, slug)

    def remount(self, page, path, slug):
        """Open a URL in a newly mounted viewer, as a fresh load would."""
        page.evaluate("""async ([p, n]) => {
          (await window.__rt.hs()).flush();
          window.__u = {};
          const done = window.fractalsApp.remount();
          history.replaceState(history.state, '', p);
          await done;
          for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
        }""", [path, 3 if page is self.rp else 0])

    def ready(self, page, slug):
        page.wait_for_function("(s) => !!window.fractalsViewerTools && window.fractalsViewerTools.slug === s && !!window.fractalsApp.current && !window.fractalsApp.busy", arg=slug)
        if page is self.rp:
            # Let the deferred reduced-motion defaults run.
            page.evaluate(SETTLE, 3)

    def copied(self, page, sel, prefix):
        page.evaluate("() => navigator.clipboard.writeText('')")
        page.eval_on_selector(sel, "b => b.click()")
        for _ in range(100):
            text = page.evaluate("navigator.clipboard.readText()")
            if text.startswith(prefix):
                return text
            page.wait_for_timeout(10)
        return ""

    def capture(self, page, idx, label):
        c = page.evaluate("(e) => window.__live.capture(e)", idx)
        c["label"] = label
        return c

    def entry(self, page, slug):
        plan = self.plan[slug]
        idx = plan["entry"]
        tag = idx + " " + slug
        if page.url.split("#")[0] == self.base + "/" + slug:
            self.remount(page, "/" + slug, slug)
        else:
            self.go(page, "/" + slug, slug)
        r = page.evaluate(RESULTS, plan)
        page.evaluate(SETTLE, 3)
        self.check(tag + " viewer result states", not r["bad"], r["bad"][:3])
        self.results(tag, r["cases"])
        page.evaluate("() => window.__live.openPanel()")
        start = dict(plan["states"][0]["state"])
        if idx == "08":
            start["density"] = 0.2  # fewer strands keep the repeated rebuilds cheap
        page.evaluate("(s) => window.__rt.imp(window.__rt.rec(s))", start)
        i = page.evaluate(INPUTS)
        self.check(tag + " typed, pasted and scripted input agree", not i["bad"], i["bad"][:2])
        self.counts["inputs"] += i["count"]
        self.regressions(page, slug, idx, tag)
        self.readouts(page, slug, idx, tag)
        self.sequence(page, slug, idx, tag)
        self.playback(page, slug, idx, tag, plan)

    def regressions(self, page, slug, idx, tag):
        ev = page.evaluate
        if idx == "11":
            ev("() => window.__rt.imp(window.__rt.rec({anim: false, seed: 42}))")
            c = self.capture(page, idx, "seed 42")
            self.check(tag + " seed 42 export", c["recipe"]["seed"] == 42 and c["recipe"]["params"]["seed"] == 42 and c["live"]["syndromeWeight"] == 14, c["live"])
            ev("() => window.__rt.imp(window.__rt.rec({anim: false, errT: 1}))")
            locked = self.capture(page, idx, "locked")
            ev("() => { const s = document.querySelector('[data-range=alpha]'); s.value = 0.6; s.dispatchEvent(new Event('input', {bubbles: true})); }")
            restarted = ev("() => window.hqcSyndromeDecoding.telemetry()")
            a = self.capture(page, idx, "alpha after a finished run")
            page.eval_on_selector('#decSeg [data-dec="1"]', "b => b.click()")
            b = self.capture(page, idx, "decoder after a finished run")
            self.check(tag + " alpha restarts decoding", restarted["iter"] == 0 and (locked["live"]["status"] != "LOCKED" or restarted["status"] != "LOCKED"), restarted)
            self.results(tag, [c, a, b])
            # A run ends at LOCKED or 48 iterations, as the CLI replay does. Playing
            # on, or pressing Step, must not carry the decoder past that end.
            tel = "() => { const x = window.hqcSyndromeDecoding.telemetry(); return [x.iter, x.sres, x.err, x.status]; }"
            ev("() => window.__rt.imp(window.__rt.rec({anim: false, nIdx: 1, errT: 38, decoder: 0, alpha: 0.8, stepRate: 1.15, seed: 99}))")
            ev("() => window.__live.setPlay(true)")
            played = []
            for _ in range(600):
                page.wait_for_timeout(25)
                played.append(ev(tel))
                if played[-1][0] >= 48 or played[-1][3] == "LOCKED":
                    break
            page.wait_for_timeout(1500)
            after_play = ev(tel)
            ev("() => window.__live.setPlay(false)")
            for _ in range(5):
                ev("() => window.hqcSyndromeDecoding.stepOnce()")
            after_steps = ev(tel)
            end_play = self.capture(page, idx, "played to the end of the run")
            self.check(tag + " playback stops at the end of the run", max(t[0] for t in played + [after_play]) <= 48 and after_play[0] == 48, (max(t[0] for t in played), after_play))
            self.check(tag + " Step does not go past the end of the run", after_steps == after_play, (after_play, after_steps))
            self.results(tag, [end_play])
        if idx == "12":
            seen, cases = [], []
            for n in (0, 2, 0):
                page.eval_on_selector('#viewSeg [data-view="%d"]' % n, "b => b.click()")
                cases.append(self.capture(page, idx, "preset sequence %d" % n))
                seen.append(cases[-1]["live"]["status"])
            self.check(tag + " preset verdicts", seen == ["ACCEPT", "REJECT", "ACCEPT"], seen)
            ev("() => window.__rt.imp(window.__rt.rec({anim: false, fraudOn: true, fraudIdx: 100}))")
            cases.append(self.capture(page, idx, "fraud"))
            page.eval_on_selector('#nSeg [data-n="0"]', "b => b.click()")
            cases.append(self.capture(page, idx, "fraud after shrinking N"))
            self.results(tag, cases)
        if idx in ("11", "12"):
            args = ["--param", "t=6", "--param", "n=101"] if idx == "11" else ["--param", "N=128", "--param", "B=4", "--param", "highDegree=true"]
            o = ev("(r) => window.__rt.imp(r)", cli("recipe", idx, "--seed", "42", *args))
            c = self.capture(page, idx, "CLI import")
            self.check(tag + " CLI seed reaches viewer", o["ok"] and c["recipe"]["seed"] == 42 and c["recipe"]["params"]["seed"] == 42, o)
            o = ev("(r) => window.__rt.imp(r)", {"recipeSchemaVersion": 1, "entry": idx, "seed": 99, "params": {}})
            self.check(tag + " top-level seed reaches viewer", o["ok"] and ev("window.__rt.state().seed") == 99, o)
            self.results(tag, [c])
        if idx in ("09", "13"):
            ev("() => window.__rt.imp(window.__rt.rec({anim: false}))")
            self.capture(page, idx, "walk")
            step = ev("""(e) => { const s = document.querySelector('[data-range=lazy]'); s.value = 0.4; s.dispatchEvent(new Event('input', {bubbles: true}));
              return (e === '09' ? window.supersingularExpander : window.genus2RichelotHumbert).step(); }""", idx)
            self.check(tag + " lazy restarts the walk", step == 0, step)
            self.results(tag, [self.capture(page, idx, "lazy after walking")])
        if idx in ("01", "04", "10", "11"):
            ev("() => document.querySelector('#modeViewSeg [data-vismode=\"1\"]').click()")
            copied = json.loads(self.copied(page, "#recipeBtn", "{") or "{}")
            o = ev("(r) => window.__rt.imp(r)", copied)
            self.check(tag + " copied recipe restores", o["ok"] and not diff(copied.get("params", {}), ev("window.__rt.state()")), o)
            ev("() => document.querySelector('#modeViewSeg [data-vismode=\"0\"]').click()")
        if idx >= "15":
            ov = ev("() => { window.__live.openPanel(); const p = document.querySelector('#panelBody'); return [p.scrollWidth, p.clientWidth]; }")
            self.check(tag + " 320px panel fits", ov[0] <= ov[1] + 1, ov)
        if idx == "17":
            for how in ("key", "button"):
                page.eval_on_selector('#viewSeg [data-view="0"]', "b => b.click()")
                page.eval_on_selector("#snapshotSeg [data-snapshot=detail]", "b => b.click()")
                page.wait_for_timeout(40)
                if how == "key":
                    ev("() => document.activeElement && document.activeElement.blur()")
                    page.keyboard.press("v")
                    want = 1
                else:
                    page.eval_on_selector('#viewSeg [data-view="4"]', "b => b.click()")
                    want = 4
                page.wait_for_timeout(800)
                got = ev("async () => { const h = await window.__rt.hs(); return [window.__rt.state().view, h.captureHash(location.hash).view, h.writesPaused()]; }")
                self.check(tag + " glide cancelled by " + how, got == [want, want, False], got)
        if idx == "18":
            self.remount(page, "/" + slug + "#pr=2", slug)
            ev(SETTLE, 3)
            ev("() => { window.__live.setPlay(false); window.__live.openPanel(); }")
            box = page.locator("[data-num-for=primeIdx]")
            for how in ("fill", "type", "paste", "enter", "escape"):
                box.focus()
                box.select_text()
                if how == "fill":
                    box.fill("2.5")
                elif how == "paste":
                    ev("() => navigator.clipboard.writeText('2.5')")
                    page.keyboard.press("Control+V")
                else:
                    box.press_sequentially("2.5")
                seen = box.input_value()
                box.press({"escape": "Escape", "enter": "Enter"}.get(how, "Tab"))
                got = ev("() => { const w = document.querySelector('#paramWarn'); return [window.__rt.state().primeIdx, w && !w.hidden ? w.textContent : '']; }")
                ok = seen == "2.5" and got[0] == 2 and box.input_value() == "5" and bool(got[1]) == (how != "escape")
                self.check(tag + " prime 2.5 via " + how, ok, [seen, got, box.input_value()])

    def recipe_bytes(self, page, slug, tag):
        """Recipe size limits count UTF-8 bytes on viewer paste, viewer file import and custom runner import."""
        ev = page.evaluate
        units = (("ASCII", " "), ("2-byte", "\u00e9"), ("3-byte", "\u20ac"), ("4-byte", "\U0001f600"))
        build = """([text, field, unit, target]) => {
          const o = JSON.parse(text); o[field] = '';
          o[field] = unit === ' ' ? '' : unit.repeat(8);
          const t = JSON.stringify(o);
          const n = new TextEncoder().encode(t).length;
          return t + ' '.repeat(target - n);
        }"""
        nbytes = "async (t) => new TextEncoder().encode(t).length"
        status = "() => { const s = document.querySelector('#recipeStatus'); return s ? s.textContent : ''; }"

        def paste(text):
            ev("""(t) => { window.__live.openPanel(); const b = document.querySelector('#importRecipeBtn'); const box = document.querySelector('#recipeImportBox');
              if (box && box.hidden && b) b.click(); document.querySelector('#recipeJsonText').value = t; document.querySelector('#applyRecipeBtn').click(); }""", text)
            page.wait_for_timeout(50)
            return ev(status)

        def upload(selector, text):
            page.set_input_files(selector, {"name": "recipe.json", "mimeType": "application/json", "buffer": text.encode("utf-8")})
            page.wait_for_timeout(250)

        good = ev("async () => JSON.stringify(await window.fractalsViewerTools.exportRecipe())")
        for name, unit in units:
            for target in (16384, 16385):
                want = target == 16384
                text = ev(build, [good, "hash", unit, target])
                assert ev(nbytes, text) == target
                st = paste(text)
                ok = ("exceeds 16384 bytes" not in st) and ("Error" not in st) if want else "exceeds 16384 bytes" in st
                self.check(tag + " viewer paste " + name + " recipe of " + str(target) + " bytes is " + ("accepted" if want else "rejected"), ok, st)
                ev("() => { const s = document.querySelector('#recipeStatus'); if (s) s.textContent = ''; }")
                upload("#importRecipeFile", text)
                st = ev(status)
                ok = ("exceeds 16384 bytes" not in st) and ("Error" not in st) if want else "exceeds 16384 bytes" in st
                self.check(tag + " viewer file import " + name + " recipe of " + str(target) + " bytes is " + ("accepted" if want else "rejected"), ok, st)
        # Custom runner on /research: pasted text and file import.
        page.goto(self.base + "/research", wait_until="domcontentloaded")
        page.wait_for_selector("#customRecipeJson", state="attached")
        cgood = json.dumps({"kernel": "entry-01", "params": {}, "label": ""})
        cstatus = "() => { const s = document.querySelector('#customStatus'); const e = document.querySelector('#customErrors'); return (s ? s.textContent : '') + ' | ' + (e && !e.hidden ? e.textContent : ''); }"
        for name, unit in units:
            for target in (16384, 16385):
                want = target == 16384
                text = ev(build, [cgood, "label", unit, target])
                assert ev(nbytes, text) == target
                ev("(t) => { document.querySelector('#customRecipeJson').value = t; document.querySelector('#customImportBtn').click(); }", text)
                page.wait_for_timeout(50)
                st = ev(cstatus)
                rejected = "exceeds " in st and "bytes" in st
                ok = (not rejected and "INVALID" not in st) if want else rejected
                self.check("research custom runner paste " + name + " recipe of " + str(target) + " bytes is " + ("accepted" if want else "rejected"), ok, st)
                upload("#customImportFile", text)
                st = ev(cstatus)
                rejected = "exceeds " in st and "bytes" in st
                ok = (not rejected and "INVALID" not in st) if want else rejected
                self.check("research custom runner file import " + name + " recipe of " + str(target) + " bytes is " + ("accepted" if want else "rejected"), ok, st)
        self.go(page, "/" + slug, slug)

    def readouts(self, page, slug, idx, tag):
        """Inline readout edits prefill and judge the value the numeric box shows."""
        ev = page.evaluate
        ev("() => window.__live.openPanel()")
        r = ev(READOUTS)
        self.check(tag + " inline readouts prefill the numeric-box value and keep state on Enter", not r["bad"], r["bad"][:3])
        self.counts["readouts"] = self.counts.get("readouts", 0) + r["count"]
        if idx == "18":
            for typed, want, rejected in (("2", 0, False), ("3", 1, False), ("5", 2, False), ("4", 1, True),
                                          ("1", 1, True), ("0", 1, True), ("2.5", 1, True), ("abc", 1, False), ("", 1, False)):
                self.remount(page, "/" + slug, slug)
                ev(SETTLE, 3)
                ev("() => window.__live.openPanel()")
                got = ev(READOUT_TYPE, ["primeIdx", typed])
                ok = got["primeIdx"] == want and got["label"] == "p=" + str([2, 3, 5][want]) and (not rejected or "must be 2, 3, or 5" in got["warn"])
                self.check(tag + " inline prime readout typed " + repr(typed), ok, got)
        if idx == "12":
            for h, want in (("#n=0&fr=1&fi=100", 36), ("#n=0&fr=1&fi=64", 0), ("#n=1&fr=1&fi=200", 72)):
                self.remount(page, "/" + slug + h, slug)
                ev(SETTLE, 3)
                st = ev("() => window.__rt.state()")
                self.check(tag + " old link " + h + " opens at the wrapped leaf and exports a recipe the CLI accepts",
                           st["fraudIdx"] == want and st["fraudOn"] is True, st)
            self.remount(page, "/" + slug + "#n=1&fr=1&fi=100", slug)
            ev(SETTLE, 3)
            page.eval_on_selector('#nSeg [data-n="0"]', "b => b.click()")
            c = self.capture(page, idx, "fraud leaf dropped after shrinking N")
            self.results(tag, [c])
            good = ev("async () => JSON.stringify(await window.fractalsViewerTools.exportRecipe())")
            padded = ev("(g) => { const a = window.__rt.imp(g + ' '.repeat(16384 - g.length)); const b = window.__rt.imp(g + ' '.repeat(16385 - g.length)); return [a, b]; }", good)
            self.check(tag + " recipe import accepts 16384 bytes and rejects 16385 bytes", padded[0]["ok"] and not padded[1]["ok"] and "exceeds 16384 bytes" in str(padded[1]["error"]), padded)
            self.recipe_bytes(page, slug, tag)
            o = ev("(r) => window.__rt.imp(r)", {"recipeSchemaVersion": 1, "entry": "12", "seed": 7,
                                              "params": {"nIdx": 0, "fraudOn": True, "fraudIdx": 100}})
            self.check(tag + " recipe import rejects fraudIdx outside N", (not o["ok"]) and "outside N=64" in str(o["error"]), o)

    def sequence(self, page, slug, idx, tag):
        rnd, ev = self.rand, page.evaluate
        actions = ["preset", "type", "drag", "snapshot", "pause", "link", "reload", "export", "import", "mode"]
        order = []
        for _ in range(BUDGET):
            order += rnd.sample(actions, len(actions))
        cases, history = [], []
        for a in order:
            history.append(a)
            why = lambda x="": "REPLAY_SEED=%d %s %s" % (SEED, history, x)
            if a == "preset":
                n = rnd.randrange(len(self.plan[slug]["presets"]))
                page.eval_on_selector_all("#viewSeg [data-view], #presetSeg [data-preset], #camSeg [data-cam]", "(bs, i) => bs[i].click()", n)
            elif a == "type":
                ctl = [c for c in ev("() => [...document.querySelectorAll('[data-num-for]')].map((n) => [n.dataset.numFor, Number(n.min), Number(n.max), n.step])")
                       if c[0] not in ("speed", "animSpeed", "stepRate")]
                k, lo, hi, step = rnd.choice(ctl)
                if k == "primeIdx":
                    v = rnd.choice(["2", "3", "5", "2.5", "4"])
                elif step == "1":
                    v = str(rnd.randint(int(lo), int(min(hi, lo + 500)))) + (".5" if rnd.random() < 0.3 else "")
                else:
                    v = format(lo + rnd.random() * (hi - lo), ".10g")
                history[-1] = "type %s=%s" % (k, v)
                ev("""async () => { for (let i = 0; i < 2; i++) await window.__live.frame(); window.__live.openPanel(); }""")
                box = page.locator('[data-num-for="%s"]' % k)
                box.focus()
                box.select_text()
                if rnd.random() < 0.5:
                    page.keyboard.type(v)
                else:
                    box.fill(v)
                if rnd.random() < 0.5:
                    page.keyboard.press("Tab")
                else:
                    box.blur()
            elif a == "drag":
                page.eval_on_selector("#hideBtn", "h => h.click()")
                x = 120 + rnd.randrange(60)
                page.mouse.move(x, 240)
                page.mouse.down()
                dx = rnd.choice([-40, 40])
                page.mouse.move(x + dx, 230, steps=2)
                page.wait_for_timeout(80)
                page.mouse.move(x + dx, 230)
                page.mouse.up()
                # Wait until the camera has stopped moving.
                ev("""async () => { let last = ''; for (let i = 0; i < 120; i++) { await new Promise((r) => setTimeout(r, 30)); const s = JSON.stringify(window.__rt.state()); if (s === last) return; last = s; } }""")
                page.eval_on_selector("#showBtn", "h => h.click()")
            elif a == "snapshot":
                snaps = ev("() => [...document.querySelectorAll('#snapshotSeg [data-snapshot]')].map((b) => b.dataset.snapshot)")
                if snaps:
                    page.eval_on_selector('#snapshotSeg [data-snapshot="%s"]' % rnd.choice(snaps), "b => b.click()")
                    ev("""async () => { const h = await window.__rt.hs();
                      while (h.writesPaused()) { await window.__live.frame(); window.__live.settleGlide(240); } }""")
            elif a == "pause":
                ev("() => window.__live.setPlay(true)")
                page.wait_for_timeout(50)
                ev("() => window.__live.setPlay(false)")
            elif a == "link":
                ev("() => window.__live.setPlay(false)")
                before = ev("window.__rt.state()")
                link = self.copied(page, "#copyBtn, #linkBtn, #shareBtn", self.base)
                self.remount(page, link[len(self.base):], slug)
                self.check(tag + " sequence link", not diff(before, ev("window.__rt.state()")), why(diff(before, ev("window.__rt.state()"))))
            elif a == "reload":
                ev("async () => { window.__live.setPlay(false); (await window.__rt.hs()).flush(); }")
                before = ev("window.__rt.state()")
                page.reload(wait_until="domcontentloaded")
                self.ready(page, slug)
                self.check(tag + " sequence reload", not diff(before, ev("window.__rt.state()")), why(diff(before, ev("window.__rt.state()"))))
            elif a == "export":
                rec = ev("window.fractalsViewerTools.exportRecipe()")
                ev("() => window.__rt.imp(window.__rt.rec({anim: false}))")
                o = ev("(r) => window.__rt.imp(r)", rec)
                self.check(tag + " sequence export", o["ok"] and not diff(rec["params"], ev("window.__rt.state()")), why(o))
            elif a == "import":
                s = rnd.choice(self.plan[slug]["states"])["state"]
                o = ev("(s) => window.__rt.imp(window.__rt.rec(s), 'patch')", {k: v for k, v in s.items() if k not in ("fraudOn", "fraudIdx", "fraudList", "nIdx", "bIdx", "foldFocus")})
                self.check(tag + " sequence import", o["ok"], why(o))
            elif a == "mode":
                picked = ev("""(r) => {
                  const segs = [...document.querySelectorAll('#panelBody [id$=Seg]')].filter((s) => !/^(view|preset|cam|snapshot|qual|modeView)/.test(s.id) && s.querySelector('button'));
                  if (!segs.length) return '';
                  const s = segs[Math.floor(r * segs.length)], b = [...s.querySelectorAll('button')];
                  b[Math.floor(r * 7919) % b.length].click();
                  return s.id;
                }""", rnd.random())
                history[-1] = "mode " + picked
            res = ev(AGREE, idx)
            self.check(tag + " sequence after " + a, not res["bad"], why(res["bad"][:2]))
            c = res["c"]
            c["label"] = "sequence " + history[-1]
            cases.append(c)
            self.counts["steps"] += 1
        self.results(tag, cases)

    def playback(self, page, slug, idx, tag, plan):
        for sender_rm, sp in ((False, page), (True, self.rp)):
            self.remount(sp, "/" + slug, slug)
            self.check("%s initial playback reduced=%s" % (tag, sender_rm), sp.evaluate("window.__rt.state().anim") == (not sender_rm))
            sp.evaluate("() => window.__live.setPlay(true)")
            if plan["clock"]:
                sp.evaluate("async () => { const t0 = performance.now(); while ((await window.__live.clock()) <= 0.02 && performance.now() - t0 < 5000) await new Promise(requestAnimationFrame); }")
            made = {}
            for playing in (False, True):
                sp.evaluate("(on) => window.__live.setPlay(on)", playing)
                snap = sp.evaluate(SNAP)
                link = self.copied(sp, "#copyBtn, #linkBtn, #shareBtn", self.base)
                self.check(tag + " play control reduced=%s" % sender_rm, snap["state"]["anim"] == playing, snap["state"])
                if plan["clock"] and not playing:
                    self.check(tag + " clock recorded", snap["clock"] > 0 and "clk=" in link and snap["rec"].get("clock") == snap["clock"],
                               [link, snap["rec"].get("clock"), snap["clock"]])
                made[playing] = (link, snap)
            sp.evaluate("() => window.__live.setPlay(false)")
            cases = []
            for recv_rm, rp in ((False, page), (True, self.rp)):
                if recv_rm and not sender_rm:
                    self.go(rp, "/" + slug, slug)
                    self.check(tag + " initial playback reduced=True", rp.evaluate("window.__rt.state().anim") is False)
                    cyc = rp.evaluate("window.__rt.cycle()")
                    self.check(tag + " reduced-motion default round trip", cyc["ok"], cyc.get("error"))
                for playing, (link, snap) in made.items():
                    want = playing and not recv_rm
                    lab = "%s playback sender=%s receiver=%s playing=%s" % (tag, "reduced" if sender_rm else "normal", "reduced" if recv_rm else "normal", playing)
                    self.remount(rp, link[len(self.base):], slug)
                    for kind in ("link", "recipe"):
                        got = rp.evaluate(RECEIVED, snap["rec"] if kind == "recipe" else None)
                        self.check(lab + " " + kind, got["ok"] and got["state"]["anim"] == want, [got["error"], got["state"]["anim"]])
                        # A playing link with every value at its default has no hash and opens as a fresh page.
                        fresh = kind == "link" and recv_rm and "#" not in link
                        other = diff(snap["state"], got["state"], ("anim", "speed", "breath") if fresh else ("anim",))
                        self.check(lab + " " + kind + " state", not other, other)
                        if plan["clock"] and not playing:
                            self.check(lab + " " + kind + " camera", bool(got["cam"]) and got["cam"] == snap["cam"] and got["clock"] == snap["clock"], [snap["cam"], got["cam"], got["clock"]])
                    if recv_rm and not playing:
                        res = rp.evaluate(AGREE, idx)
                        self.check(lab + " agreement", not res["bad"], res["bad"][:2])
                        res["c"]["label"] = "reduced motion"
                        cases.append(res["c"])
                    self.counts["playback"] += 1
            self.results(tag, cases)
        rp = self.rp
        self.remount(rp, "/" + slug, slug)
        before = rp.evaluate("window.__rt.state()")
        rp.evaluate("() => { window.__live.setPlay(true); document.querySelector('#resetAllBtn, #resetBtn').click(); }")
        d = diff(before, rp.evaluate("window.__rt.state()"))
        self.check(tag + " full reset keeps reduced-motion defaults", not d, d)
        if idx >= "15":
            rp.evaluate("() => window.__live.setPlay(true)")
            moving = rp.evaluate("window.__rt.state()")
            rp.evaluate("() => window.__live.setPlay(false)")
            rp.eval_on_selector("#resetBtn", "b => b.click()")
            c0 = rp.evaluate("window.__live.cam()")
            rp.wait_for_timeout(120)
            c1 = rp.evaluate("window.__live.cam()")
            self.check(tag + " reduced-motion play and reset", moving["anim"] and moving["speed"] > 0 and not rp.evaluate("window.__rt.state().anim") and c0 == c1, [moving, c0, c1])
            for s in rp.evaluate("() => [...document.querySelectorAll('#snapshotSeg [data-snapshot]')].map((b) => b.dataset.snapshot)"):
                rp.eval_on_selector('#viewSeg [data-view="2"]', "b => b.click()")
                rp.eval_on_selector('#snapshotSeg [data-snapshot="%s"]' % s, "b => b.click()")
                a = rp.evaluate("window.__rt.state()")
                rp.eval_on_selector('#viewSeg [data-view="%d"]' % a["view"], "b => b.click()")
                d = diff(a, rp.evaluate("window.__rt.state()"))
                self.check(tag + " snapshot %s equals its preset" % s, not d, d)
            dims = []
            for on in (True, False):
                rp.evaluate("(on) => window.__live.setPlay(on)", on)
                with rp.expect_download() as dl:
                    rp.eval_on_selector("#shotBtn", "b => b.click()")
                dims.append(struct.unpack(">II", pathlib.Path(dl.value.path()).read_bytes()[16:24]))
            self.check(tag + " PNG size independent of motion", dims[0] == dims[1] == (640, 800), dims)
