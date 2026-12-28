#!/usr/bin/env python3
"""Playwright WebGL2 regression suite for v3.0.0 Entries 15-18.
Covers:
  - ART pause/resume and prefers-reduced-motion initial load (no accum.draw crash)
  - HUD and paired numeric input synchronization on preset selection
  - Recipe export -> CLI replay (Entry 17 baseNoise, Entry 18 primeIdx->p=5)
  - Recipe restore slider sync, Copy Link URL freshness, same-page hash navigation
  - Entry 18 WebGL2 float-framebuffer CPU vs GPU tropical ridge agreement (incl. exact ties)
  - Entry 18 continuous Blend control across interior values (0.05..0.95)
  - Keyboard zoom settle (GPU stops drawing when idle) + URL hash update + Entry 18 prime numeric display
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
from test_browser_acceptance import start_server  # noqa: E402

SLUGS = {
    15: "slh-dsa-hypertree",
    16: "falcon-fndsa-lattice",
    17: "fhe-noise-budget-cliff",
    18: "tropical-padic-tree",
}

WATCH_JS = """
const gl = WebGL2RenderingContext.prototype;
const getLoc = gl.getUniformLocation, u = gl.uniform4f, d = gl.drawArrays;
const locs = new WeakSet();
window.__draws = 0;
gl.getUniformLocation = function(p, n) {
  const r = getLoc.apply(this, arguments);
  if (n === 'uParams' && r) locs.add(r);
  return r;
};
gl.uniform4f = function(loc, ...a) {
  if (locs.has(loc)) window.__params4 = a;
  return u.apply(this, arguments);
};
gl.drawArrays = function() {
  window.__draws++;
  return d.apply(this, arguments);
};
"""


def main():
    httpd, base_url = start_server()
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as td:
            launch_kwargs = {
                "headless": True,
                "args": [
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                    "--disable-gpu-sandbox",
                ],
            }
            if not os.path.exists(pw.chromium.executable_path) and os.path.exists("/usr/bin/google-chrome"):
                launch_kwargs["executable_path"] = "/usr/bin/google-chrome"
            browser = pw.chromium.launch(**launch_kwargs)

            # 1. Viewer lifecycle, HUD sync, recipe restore, Copy Link, hashchange, pause/resume, reduced motion
            ctx = browser.new_context(
                viewport={"width": 385, "height": 404},
                service_workers="block",
                permissions=["clipboard-read", "clipboard-write"],
            )
            page = ctx.new_page()
            page.add_init_script(WATCH_JS)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            def read_state():
                return page.evaluate(
                    """() => ({
                        hash: location.hash,
                        inputs: [...document.querySelectorAll('#panel input[type=range]')].slice(0, 4).map(x => +x.value),
                        numeric: [...document.querySelectorAll('#panel .num-input')].slice(0, 4).map(x => +x.value),
                        hud: document.querySelector('#telemetryBar')?.textContent || '',
                        shader: window.__params4,
                        draws: window.__draws,
                    })"""
                )

            for num, slug in SLUGS.items():
                errors.clear()
                page.emulate_media(reduced_motion="no-preference")
                page.goto(f"{base_url}/{slug}", wait_until="domcontentloaded")
                page.wait_for_selector('#viewSeg [data-view="3"]', state="attached")
                page.wait_for_timeout(400)
                page.eval_on_selector('#viewSeg [data-view="3"]', "b => b.click()")
                page.wait_for_timeout(550)
                st = read_state()
                assert st["shader"] and st["draws"] > 0, f"Entry {num} did not draw preset 3: {st}"

                if num == 15:
                    assert "leaves=64" in st["hud"], st["hud"]
                elif num == 16:
                    assert "defect-1=" in st["hud"] and "anisotropy=" in st["hud"], st["hud"]
                elif num == 17:
                    assert "L=10.8" in st["hud"], st["hud"]
                    assert st["numeric"] == st["inputs"], st
                    with page.expect_download() as dl:
                        page.eval_on_selector("#exportRecipeBtn", "b => b.click()")
                    rec_path = pathlib.Path(td) / "entry17.json"
                    dl.value.save_as(rec_path)
                    raw17 = rec_path.read_text()
                    row17 = json.loads(
                        subprocess.check_output(
                            ["node", "cli/fractals-cli.mjs", "run", "17", "--recipe", str(rec_path)],
                            cwd=str(ROOT),
                            text=True,
                        )
                    )
                    target_ratio = 4.8 * (2.15 ** 10.8) / 2048.0
                    assert math.isclose(row17["ratio"], target_ratio, rel_tol=1e-9), (row17, target_ratio)

                    page.eval_on_selector('#viewSeg [data-view="0"]', "b => b.click()")
                    page.wait_for_timeout(350)
                    page.eval_on_selector("#importRecipeBtn", "b => b.click()")
                    page.eval_on_selector("#recipeJsonText", "(x, v) => x.value = v", raw17)
                    page.eval_on_selector("#applyRecipeBtn", "b => b.click()")
                    page.wait_for_timeout(350)
                    snap = read_state()
                    assert snap["inputs"] == [10.8, 4.8, 0, 1.1], snap

                    page.eval_on_selector('#viewSeg [data-view="4"]', "b => b.click()")
                    page.wait_for_timeout(350)
                    page.eval_on_selector("#copyBtn", "b => b.click()")
                    page.wait_for_timeout(200)
                    copied = page.evaluate("navigator.clipboard.readText()").split("#")[-1]
                    assert "bs=0.92" in copied and "l=10.8" in copied, copied

                    page.evaluate("location.hash = '#v=2&l=8'")
                    page.wait_for_timeout(350)
                    snap2 = read_state()
                    assert snap2["inputs"][0] == 8 and snap2["shader"][0] == 8, snap2
                elif num == 18:
                    assert "p=5" in st["hud"], st["hud"]
                    assert st["numeric"][0] == 5, st
                    with page.expect_download() as dl:
                        page.eval_on_selector("#exportRecipeBtn", "b => b.click()")
                    rec_path = pathlib.Path(td) / "entry18.json"
                    dl.value.save_as(rec_path)
                    row18 = json.loads(
                        subprocess.check_output(
                            ["node", "cli/fractals-cli.mjs", "run", "18", "--recipe", str(rec_path)],
                            cwd=str(ROOT),
                            text=True,
                        )
                    )
                    assert row18["prime"] == 5 and row18["treeNodes"] == 937, row18

                # ART pause and resume
                page.evaluate("document.activeElement && document.activeElement.blur()")
                page.keyboard.press("Space")
                page.wait_for_timeout(350)
                page.keyboard.press("Space")
                page.wait_for_timeout(300)
                d0 = read_state()["draws"]
                page.wait_for_timeout(650)
                d1 = read_state()["draws"]
                assert not errors and d1 > d0, f"Entry {num} pause/resume failed: errors={errors}, {d0}->{d1}"

                # Reduced motion initial load
                page.goto("about:blank")
                errors.clear()
                page.emulate_media(reduced_motion="reduce")
                page.goto(f"{base_url}/{slug}", wait_until="domcontentloaded")
                page.wait_for_selector('#viewSeg [data-view="3"]', state="attached")
                page.wait_for_timeout(400)
                assert not errors and read_state()["draws"] > 0, f"Entry {num} reduced-motion failed: {errors}"
                page.goto("about:blank")

            ctx.close()
            print("PASS v3.0 viewers: pause/resume, reduced-motion, HUD/input sync, recipe restore, Copy Link, hashchange, CLI replay")

            # 2. Entry 18 WebGL2 float framebuffer CPU vs GPU tropical ridge agreement & continuous Blend
            ctx2 = browser.new_context(viewport={"width": 320, "height": 320}, service_workers="block")
            p2 = ctx2.new_page()
            src18 = (ROOT / "site/fractals/tropical-padic-tree/tropical.js").read_text()
            terms = src18[src18.index("float x = p.x, z = p.z;") : src18.index("float ySurf =")]
            points = [[0.13, 0.1, 1.0], [0.5, -0.05, 0.0], [0.42, -0.31, 0.35]]
            cpu_out = json.loads(
                subprocess.check_output(
                    [
                        "node",
                        "--input-type=module",
                        "-e",
                        f"import {{tropicalPoly}} from './site/fractals/tropical-padic-tree/math.js';"
                        f"console.log(JSON.stringify({json.dumps(points)}.map(x => tropicalPoly(...x))));",
                    ],
                    cwd=str(ROOT),
                    text=True,
                )
            )
            gpu_out = p2.evaluate(
                r"""([body, pts]) => {
                    const c = document.createElement('canvas'); c.width = c.height = 1;
                    const g = c.getContext('webgl2');
                    if (!g.getExtension('EXT_color_buffer_float')) throw Error('Need float renderbuffer');
                    const pg = g.createProgram();
                    function sh(kind, s) {
                        const o = g.createShader(kind); g.shaderSource(o, s); g.compileShader(o);
                        if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o));
                        g.attachShader(pg, o);
                    }
                    sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(0,0,0,1);gl_PointSize=1.;}');
                    sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\nuniform vec3 test;out vec4 fragColor;\nvoid main(){vec3 p=vec3(test.x,0.,test.y);float bend=test.z;\n' + body + '\nfragColor=vec4(m1,m1-m2,ridge,t0==m1?0.:(t1==m1?1.:(t2==m1?2.:(t3==m1?3.:4.))));}');
                    g.linkProgram(pg);
                    if (!g.getProgramParameter(pg, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(pg));
                    g.useProgram(pg);
                    g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer());
                    g.bindTexture(g.TEXTURE_2D, g.createTexture());
                    const tex = g.getParameter(g.TEXTURE_BINDING_2D);
                    g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, 1, 1);
                    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
                    return pts.map(pt => {
                        g.uniform3fv(g.getUniformLocation(pg, 'test'), pt);
                        g.drawArrays(g.POINTS, 0, 1);
                        const a = new Float32Array(4);
                        g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, a);
                        return Array.from(a);
                    });
                }""",
                [terms, points],
            )
            for pt, a, z in zip(points, cpu_out, gpu_out):
                assert abs(a["value"] - z[0]) < 1e-5, (pt, a, z)
                assert abs(a["ridgeGap"] - z[1]) < 1e-5, (pt, a, z)
                assert a["activeFace"] == int(round(z[3])), (pt, a, z)

            p2.goto(f"{base_url}/tropical-padic-tree", wait_until="domcontentloaded")
            p2.wait_for_selector("#blend", state="attached")
            p2.keyboard.press("m")
            p2.keyboard.press("Space")
            p2.eval_on_selector('#qualSeg [data-qual="1"]', "e => e.click()")
            p2.wait_for_timeout(600)
            blend_res = p2.evaluate(
                """() => {
                    const s = document.querySelector('#blend');
                    const cv = [...document.querySelectorAll('canvas')].find(c => c.getContext('webgl2'));
                    const g = cv.getContext('webgl2');
                    const w0 = cv.width, h0 = cv.height;
                    let prev = null;
                    return [0.05, 0.05, 0.15, 0.52, 0.85, 0.95].map(b => {
                        s.value = String(b);
                        s.dispatchEvent(new Event('input', { bubbles: true }));
                        const w = cv.width, h = cv.height;
                        const px = new Uint8Array(w * h * 4);
                        g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
                        let changed = null;
                        if (prev && w === w0 && h === h0 && px.length === prev.length) {
                            changed = 0;
                            for (let j = 0; j < px.length; j += 4) {
                                if (px[j] !== prev[j] || px[j+1] !== prev[j+1] || px[j+2] !== prev[j+2]) changed++;
                            }
                        }
                        prev = px;
                        return [b, w, h, changed, w === w0 && h === h0];
                    });
                }"""
            )
            assert all(r[4] for r in blend_res), f"Canvas dimensions drifted during blend check: {blend_res}"
            assert blend_res[1][3] == 0, f"Repeated 0.05 -> 0.05 negative control changed pixels: {blend_res}"
            assert blend_res[2][3] > 0 and blend_res[3][3] > 0 and blend_res[4][3] > 0 and blend_res[5][3] > 0, blend_res
            ctx2.close()
            print("PASS Entry 18 WebGL2 float framebuffer CPU/GPU ridge parity and continuous blend")

            # 3. Keyboard zoom settles cleanly and commits URL hash + prime numeric control shows actual prime
            ctx3 = browser.new_context(viewport={"width": 320, "height": 400}, service_workers="block")
            p3 = ctx3.new_page()
            p3.add_init_script(WATCH_JS)
            p3.goto(f"{base_url}/tropical-padic-tree", wait_until="domcontentloaded")
            p3.wait_for_selector("#primeIdx", state="attached")
            p3.wait_for_timeout(400)
            p3.keyboard.press("m")
            p3.keyboard.press("Space")
            p3.wait_for_timeout(900)
            info_a = p3.evaluate(
                """() => ({
                    draws: window.__draws,
                    hash: location.hash,
                    primeVal: document.querySelector('[data-val=primeIdx]').textContent,
                    primeNum: document.querySelector('[data-num-for=primeIdx]')?.value,
                    primeMax: document.querySelector('[data-num-for=primeIdx]')?.max,
                })"""
            )
            assert info_a["primeVal"] == "p=3" and info_a["primeNum"] == "3" and info_a["primeMax"] == "5", info_a
            p3.keyboard.down("ArrowUp")
            p3.wait_for_timeout(650)
            p3.keyboard.up("ArrowUp")
            p3.wait_for_timeout(1200)
            d_after = p3.evaluate("() => ({ draws: window.__draws, hash: location.hash })")
            p3.wait_for_timeout(1000)
            d_later = p3.evaluate("() => ({ draws: window.__draws, hash: location.hash })")
            assert d_after["draws"] == d_later["draws"], (d_after, d_later)
            assert d_later["hash"] != info_a["hash"], (info_a, d_later)
            ctx3.close()
            print("PASS keyboard zoom settles cleanly, writes URL hash, and prime numeric control shows actual prime")

            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
