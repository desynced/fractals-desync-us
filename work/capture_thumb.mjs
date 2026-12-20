/* Single lean headless mount + 1440x900 thumbnail capture for Entry 07.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "site/fractals/hyperbolic-modular-honeycomb");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const URL = process.env.FRACTAL_URL || "http://127.0.0.1:8765/hyperbolic-modular-honeycomb";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-gpu-sandbox",
    "--use-gl=angle",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--window-size=1440,900",
  ],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto(URL, { waitUntil: "networkidle0", timeout: 30000 });
  await page.waitForFunction(() => window.hyperbolicHoneycomb && window.fractalsApp, { timeout: 15000 });
  await page.evaluate(() => {
    const app = window.fractalsApp;
    const inst = app && app.current && app.current.instance;
    if (inst && inst.setUIVisible) inst.setUIVisible(false);
    const h = window.hyperbolicHoneycomb;
    const resetBtn = document.querySelector("#resetViewBtn");
    if (resetBtn) resetBtn.click();
    if (h && h.state) {
      h.state.anim = false;
      h.state.speed = 0;
    }
    if (h && h.render) h.render();
  });
  await new Promise((r) => setTimeout(r, 350));
  await page.evaluate(() => {
    const canvas = document.querySelector("#stage canvas.gl");
    canvas.width = 1440;
    canvas.height = 900;
    window.hyperbolicHoneycomb.render({ tile: true });
  });
  const report = await page.evaluate(() => {
    const err = document.querySelector("#stage .error");
    const h = window.hyperbolicHoneycomb;
    return {
      errorHidden: !err || err.hidden,
      errorText: err ? (err.textContent || "") : "",
      glError: h && h.glError ? h.glError() : -1,
      canvasW: document.querySelector("#stage canvas.gl") && document.querySelector("#stage canvas.gl").width,
      canvasH: document.querySelector("#stage canvas.gl") && document.querySelector("#stage canvas.gl").height,
    };
  });
  const dataUrl = await page.evaluate(() => {
    const canvas = document.querySelector("#stage canvas.gl");
    return canvas.toDataURL("image/png");
  });
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  const pngPath = path.join(OUT_DIR, "thumb.png");
  fs.writeFileSync(pngPath, Buffer.from(b64, "base64"));
  const viewerShot = path.join("/tmp", "honeycomb-viewer.png");
  await page.screenshot({ path: viewerShot, type: "png" });
  console.log(JSON.stringify({ report, errors, pngPath, viewerShot }, null, 2));
  if (!report.errorHidden || report.errorText || report.glError !== 0) process.exit(2);
} finally {
  await browser.close();
}
